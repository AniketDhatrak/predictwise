/**
 * Context Token Budgeting, Pointer Compaction & Unified LLM Recovery Policy
 *
 * Clean-room adaptation of verified TauricResearch/TradingAgents v1.0.1
 * (`src/agents/budget.ts` & `src/agents/recovery.ts`) tailored for PredictWise's
 * NSE multi-specialist pipeline.
 *
 * Pure module (zero network calls, zero filesystem I/O) — fully unit-testable.
 */

export interface EvidencePromptEntry {
  id: string;
  category: string;
  source: string;
  dataTimestamp: string;
  summary: string;
  verifiedMetrics: Record<string, unknown>;
}

export interface CompactPromptResult {
  prompt: string;
  originalTokens: number;
  estimatedTokens: number;
  compacted: boolean;
  compactedIds: string[];
}

export type RecoveryErrorCategory =
  | "NONE"
  | "NO_KEY"
  | "NON_RETRYABLE_AUTH_OR_MODEL"
  | "RATE_LIMIT_OR_TRANSIENT"
  | "CONTEXT_OVERFLOW"
  | "BLANK_OR_TRUNCATED_OUTPUT"
  | "TIMEOUT"
  | "UNKNOWN";

export interface RecoveryAttemptContext {
  attempt: number;
  maxOutputTokens: number;
  compactMode: boolean;
}

export interface RecoveryTelemetry {
  attempts: number;
  succeeded: boolean;
  compactedOnOverflow: boolean;
  raisedTokenCeiling: boolean;
  finalMaxOutputTokens: number;
  lastErrorCategory: RecoveryErrorCategory;
  lastErrorMessage: string | null;
}

export interface CitationFilterResult {
  validIds: string[];
  rejectedIds: string[];
  usedFallback: boolean;
}

/**
 * Conservative token estimator (~2 chars/token) tuned for dense numeric tables,
 * NSE symbols, timestamps, and JSON payloads where naive 4-chars/token heuristics
 * routinely underestimate prompt size.
 */
export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 2);
}

/**
 * Classifies an LLM provider error string into an actionable recovery category.
 */
export function classifyRecoveryError(message: string): RecoveryErrorCategory {
  if (!message) return "UNKNOWN";
  if (message.includes("NO_LLM_PROVIDER_KEY_CONFIGURED")) return "NO_KEY";
  if (/(401|403|404|API_KEY_INVALID|INVALID_API_KEY|NOT_FOUND|PERMISSION_DENIED)/i.test(message)) {
    return "NON_RETRYABLE_AUTH_OR_MODEL";
  }
  if (/(context_length_exceeded|maximum context length|context window|prompt is too long|token limit|413|too many tokens)/i.test(message)) {
    return "CONTEXT_OVERFLOW";
  }
  if (/(blank|empty|truncated|unexpected end of json|unterminated string|invalid structured llm output|json\.parse)/i.test(message)) {
    return "BLANK_OR_TRUNCATED_OUTPUT";
  }
  if (/(timed out|timeout|aborted|abort)/i.test(message)) {
    return "TIMEOUT";
  }
  if (/(429|rate limit|quota|500|502|503|504|overloaded|temporarily unavailable|econnreset|fetch failed|network)/i.test(message)) {
    return "RATE_LIMIT_OR_TRANSIENT";
  }
  return "UNKNOWN";
}

function formatFullEvidenceEntry(entry: EvidencePromptEntry): string {
  const metricsJson = JSON.stringify(entry.verifiedMetrics);
  return `[${entry.id}] (${entry.category} · ${entry.source} · ${entry.dataTimestamp})\nSummary: ${entry.summary}\nMetrics: ${metricsJson}`;
}

function formatPointerCompactedEntry(entry: EvidencePromptEntry): string {
  // Preserve citation pointer, timestamp, and concise summary while replacing verbose nested metric tables
  // with top-level scalar pointers so specialists never lose factual grounding.
  const scalarPairs: string[] = [];
  for (const [k, v] of Object.entries(entry.verifiedMetrics)) {
    if (v === null || typeof v === "number" || typeof v === "boolean") {
      scalarPairs.push(`${k}=${String(v)}`);
    } else if (typeof v === "string" && v.length <= 40) {
      scalarPairs.push(`${k}=${v}`);
    }
    if (scalarPairs.length >= 6) break;
  }
  const shortSummary =
    entry.summary.length > 160 ? `${entry.summary.slice(0, 157)}...` : entry.summary;
  const pointerMetrics = scalarPairs.length > 0 ? scalarPairs.join(", ") : "see_summary_pointer";
  return `[${entry.id}] (${entry.category} · ${entry.dataTimestamp}) ${shortSummary} | ptr{${pointerMetrics}}`;
}

/**
 * Builds a specialist prompt under a strict input-token budget using pointer compaction:
 * - Never drops header/playbook/baseline instructions or evidence citation IDs (`e1..eN`).
 * - Compacts largest raw metric payloads first into `eN` scalar pointers when over budget.
 */
export function compactEvidencePrompt(params: {
  headerLines: string[];
  entries: EvidencePromptEntry[];
  footerLines: string[];
  maxInputTokens: number;
  forceCompact?: boolean;
}): CompactPromptResult {
  const { headerLines, entries, footerLines, maxInputTokens, forceCompact = false } = params;

  const assemble = (formattedEntries: string[]): string =>
    [
      ...headerLines,
      "<verified_evidence_store>",
      formattedEntries.join("\n\n"),
      "</verified_evidence_store>",
      ...footerLines,
    ].join("\n");

  const fullFormatted = entries.map(formatFullEvidenceEntry);
  const fullPrompt = assemble(fullFormatted);
  const originalTokens = estimateTokenCount(fullPrompt);

  if (!forceCompact && originalTokens <= maxInputTokens) {
    return {
      prompt: fullPrompt,
      originalTokens,
      estimatedTokens: originalTokens,
      compacted: false,
      compactedIds: [],
    };
  }

  // Sort entry indices by serialized length descending so largest raw payloads compact first
  const currentFormatted = [...fullFormatted];
  const compactedIds: string[] = [];
  const sortedIndices = entries
    .map((_, idx) => ({ idx, len: fullFormatted[idx].length }))
    .sort((a, b) => b.len - a.len);

  for (const { idx } of sortedIndices) {
    currentFormatted[idx] = formatPointerCompactedEntry(entries[idx]);
    compactedIds.push(entries[idx].id);
    if (!forceCompact) {
      const candidate = assemble(currentFormatted);
      const tokens = estimateTokenCount(candidate);
      if (tokens <= maxInputTokens) {
        return {
          prompt: candidate,
          originalTokens,
          estimatedTokens: tokens,
          compacted: true,
          compactedIds,
        };
      }
    }
  }

  const finalPrompt = assemble(currentFormatted);
  return {
    prompt: finalPrompt,
    originalTokens,
    estimatedTokens: estimateTokenCount(finalPrompt),
    compacted: true,
    compactedIds,
  };
}

/**
 * Strictly validates LLM-returned evidence citation IDs against the immutable EvidenceStore allowlist.
 * Any fabricated or out-of-scope ID is rejected and recorded.
 */
export function filterValidEvidenceCitations(
  citedIds: unknown,
  allowedIds: string[],
  fallbackIds: string[]
): CitationFilterResult {
  const allowedSet = new Set(allowedIds);
  const validIds: string[] = [];
  const rejectedIds: string[] = [];
  const seen = new Set<string>();

  if (Array.isArray(citedIds)) {
    for (const raw of citedIds) {
      const id = String(raw ?? "").trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (allowedSet.has(id)) {
        validIds.push(id);
      } else {
        rejectedIds.push(id);
      }
    }
  }

  if (validIds.length === 0) {
    const safeFallback = fallbackIds.filter((id) => allowedSet.has(id));
    return {
      validIds: safeFallback.length > 0 ? safeFallback : allowedIds.slice(0, 1),
      rejectedIds,
      usedFallback: true,
    };
  }

  return {
    validIds,
    rejectedIds,
    usedFallback: false,
  };
}

/**
 * Executes an LLM specialist call with TradingAgents-inspired recovery:
 * 1. Transient / rate-limit errors -> bounded backoff retry.
 * 2. Blank or truncated structured output -> single regeneration retry with raised token ceiling.
 * 3. Context overflow -> one-shot pointer compaction retry (`compactMode = true`).
 * 4. Auth / missing key / timeout -> immediate non-retryable exit for clean deterministic fallback.
 */
export async function executeWithRecoveryPolicy<T>(
  operation: (ctx: RecoveryAttemptContext) => Promise<T>,
  options?: {
    maxAttempts?: number;
    initialMaxOutputTokens?: number;
    raisedMaxOutputTokens?: number;
    baseBackoffMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
  }
): Promise<{ ok: true; value: T; telemetry: RecoveryTelemetry } | { ok: false; telemetry: RecoveryTelemetry }> {
  const maxAttempts = Math.max(1, Math.min(4, options?.maxAttempts ?? 3));
  let currentMaxOutputTokens = options?.initialMaxOutputTokens ?? 512;
  const raisedCeiling = options?.raisedMaxOutputTokens ?? 900;
  const baseBackoffMs = options?.baseBackoffMs ?? 150;
  const sleepFn =
    options?.sleepFn ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let compactMode = false;
  let compactedOnOverflow = false;
  let raisedTokenCeiling = false;
  let lastErrorCategory: RecoveryErrorCategory = "NONE";
  let lastErrorMessage: string | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const value = await operation({
        attempt,
        maxOutputTokens: currentMaxOutputTokens,
        compactMode,
      });
      return {
        ok: true,
        value,
        telemetry: {
          attempts: attempt,
          succeeded: true,
          compactedOnOverflow,
          raisedTokenCeiling,
          finalMaxOutputTokens: currentMaxOutputTokens,
          lastErrorCategory: "NONE",
          lastErrorMessage: null,
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const category = classifyRecoveryError(msg);
      lastErrorCategory = category;
      lastErrorMessage = msg;

      if (
        category === "NO_KEY" ||
        category === "NON_RETRYABLE_AUTH_OR_MODEL" ||
        category === "TIMEOUT" ||
        attempt >= maxAttempts
      ) {
        return {
          ok: false,
          telemetry: {
            attempts: attempt,
            succeeded: false,
            compactedOnOverflow,
            raisedTokenCeiling,
            finalMaxOutputTokens: currentMaxOutputTokens,
            lastErrorCategory,
            lastErrorMessage,
          },
        };
      }

      if (category === "CONTEXT_OVERFLOW" && !compactMode) {
        compactMode = true;
        compactedOnOverflow = true;
        continue;
      }

      if (category === "BLANK_OR_TRUNCATED_OUTPUT" && currentMaxOutputTokens < raisedCeiling) {
        currentMaxOutputTokens = raisedCeiling;
        raisedTokenCeiling = true;
        continue;
      }

      if (category === "RATE_LIMIT_OR_TRANSIENT") {
        const delayMs = baseBackoffMs * attempt;
        if (delayMs > 0) await sleepFn(delayMs);
        continue;
      }

      // Unknown error: allow at most 1 retry, then exit cleanly
      if (attempt >= 2) {
        return {
          ok: false,
          telemetry: {
            attempts: attempt,
            succeeded: false,
            compactedOnOverflow,
            raisedTokenCeiling,
            finalMaxOutputTokens: currentMaxOutputTokens,
            lastErrorCategory,
            lastErrorMessage,
          },
        };
      }
    }
  }

  return {
    ok: false,
    telemetry: {
      attempts: maxAttempts,
      succeeded: false,
      compactedOnOverflow,
      raisedTokenCeiling,
      finalMaxOutputTokens: currentMaxOutputTokens,
      lastErrorCategory,
      lastErrorMessage,
    },
  };
}
