/**
 * Phase 13 — Isolated Quant / ML Integration Architecture Bridge
 *
 * Architectural Justification (Node/TypeScript Clean-Room + Optional Isolated Python Microservice):
 * - PredictWise runs on a single Express/TypeScript server with one unified scheduler
 *   and zero duplicate prediction engines.
 * - Forcing Python libraries (TA-Lib C bindings, PyTorch, Numba, River) directly into a
 *   Node.js process via child_process spawning causes cold-start latency, fragile native builds,
 *   memory bloat, and non-deterministic crashes.
 * - Therefore:
 *   1. Production deterministic indicators, candlestick patterns, 36-feature extraction,
 *      regime filtering, risk sizing, and multi-agent synthesis run natively in-process
 *      in zero-dependency TypeScript (`PRODUCTION` lane).
 *   2. Heavy offline/challenger ML workloads may optionally be delegated over a versioned
 *      HTTP contract (`v1`) to an isolated Python Quant/ML microservice configured strictly
 *      via server-side env vars (`QUANT_SERVICE_URL`, `QUANT_SERVICE_TOKEN`).
 *   3. When the optional external service is unconfigured, times out, returns invalid schema,
 *      or fails, PredictWise degrades safely and transparently to the in-process TypeScript
 *      quant engines without crashing or fabricating data.
 */

import crypto from "node:crypto";
import { z } from "zod";

export const QUANT_API_CONTRACT_VERSION = "v1" as const;

export type QuantExecutionLane = "PRODUCTION" | "RESEARCH";

export interface QuantServiceConfig {
  serviceUrl: string | null;
  serviceToken: string | null;
  timeoutMs: number;
  maxRetries: number;
  retryBaseDelayMs: number;
  maxDataAgeMs: number;
  rateLimitPerMinute: number;
}

export interface QuantServiceHealth {
  contractVersion: typeof QUANT_API_CONTRACT_VERSION;
  architectureMode: "IN_PROCESS_TS_ONLY" | "HYBRID_REMOTE_QUANT_SERVICE";
  externalServiceConfigured: boolean;
  authConfigured: boolean;
  remoteReachable: boolean;
  remoteStatus: "NOT_CONFIGURED" | "HEALTHY" | "DEGRADED_FALLBACK_ACTIVE";
  activeFallback: "IN_PROCESS_DETERMINISTIC_TS";
  productionLane: {
    engine: string;
    modelVersion: string;
    mlAutoPromotionAllowed: false;
  };
  researchLane: {
    isolatedFromProduction: true;
    allowedCapabilities: string[];
  };
  guardrails: {
    versionedContract: true;
    strictSchemaValidation: true;
    serviceToServiceAuth: boolean;
    timeoutMs: number;
    maxRetries: number;
    maxDataAgeMs: number;
    rateLimitPerMinute: number;
  };
  lastError: string | null;
  checkedAt: string;
}

// Strict versioned response schema for external Quant/ML microservice predictions
export const quantExternalPredictionResponseSchema = z.object({
  contractVersion: z.literal(QUANT_API_CONTRACT_VERSION),
  lane: z.enum(["PRODUCTION", "RESEARCH"]),
  modelId: z.string().min(1).max(80),
  modelVersion: z.string().min(1).max(60),
  featureVersion: z.string().min(1).max(60),
  symbol: z.string().min(1).max(25),
  asOfTimestampMs: z.number().int().positive(),
  probabilities: z
    .object({
      up: z.number().min(0).max(1),
      down: z.number().min(0).max(1),
      sideways: z.number().min(0).max(1),
    })
    .refine(
      (p) => Math.abs(p.up + p.down + p.sideways - 1) <= 0.03,
      "Probabilities must sum to ~1.0"
    ),
  calibrationStatus: z.enum(["CALIBRATED", "EXPERIMENTAL", "UNCALIBRATED", "SAMPLE_TOO_SMALL"]),
  expectedNetEdgePct: z.number().min(-50).max(50).nullable(),
});

export type QuantExternalPredictionResponse = z.infer<
  typeof quantExternalPredictionResponseSchema
>;

export interface QuantExternalPredictionRequest {
  contractVersion: typeof QUANT_API_CONTRACT_VERSION;
  lane: QuantExecutionLane;
  symbol: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  asOfTimestampMs: number;
  featureVersion: string;
  features: Record<string, number | null>;
}

export interface QuantInvocationResult<T> {
  ok: boolean;
  source: "REMOTE_QUANT_SERVICE" | "IN_PROCESS_TS_FALLBACK";
  lane: QuantExecutionLane;
  contractVersion: typeof QUANT_API_CONTRACT_VERSION;
  attempts: number;
  latencyMs: number;
  data: T | null;
  fallbackReason: string | null;
}

/**
 * Validates that a server-configured QUANT_SERVICE_URL is safe to call:
 * - Strictly requires `http:` or `https:` scheme.
 * - Unconditionally blocks cloud metadata IPs (`169.254.169.254`, `metadata.google.internal`).
 * - Allows loopback (`localhost` / `127.0.0.1`) ONLY for server-side env config of a local
 *   Python sidecar; blocks non-loopback raw link-local/0.0.0.0 targets.
 */
export function isSafeQuantServiceUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0 || rawUrl.length > 512) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return false;
  if (
    host === "metadata.google.internal" ||
    host === "0.0.0.0" ||
    host.startsWith("169.254.") ||
    host.startsWith("fe80:")
  ) {
    return false;
  }
  return true;
}

/**
 * Constant-time SHA-256 verification for service-to-service `X-Quant-Service-Token`.
 */
export function verifyQuantServiceToken(
  provided: string | undefined | null,
  expected: string | undefined | null
): boolean {
  const cleanExpected = (expected ?? "").trim();
  const cleanProvided = (provided ?? "").trim();
  if (!cleanExpected || !cleanProvided) return false;
  const a = crypto.createHash("sha256").update(cleanProvided, "utf8").digest();
  const b = crypto.createHash("sha256").update(cleanExpected, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies that request/response market data timestamps are fresh within `maxDataAgeMs`
 * and never in the future beyond small clock skew (60s).
 */
export function validateQuantDataFreshness(
  asOfTimestampMs: number,
  nowMs: number,
  maxDataAgeMs: number
): { fresh: boolean; ageMs: number; reason: string | null } {
  if (!Number.isFinite(asOfTimestampMs) || asOfTimestampMs <= 0) {
    return { fresh: false, ageMs: Infinity, reason: "Invalid or missing asOfTimestampMs." };
  }
  const ageMs = nowMs - asOfTimestampMs;
  if (ageMs < -60_000) {
    return {
      fresh: false,
      ageMs,
      reason: `Timestamp is ${Math.abs(Math.round(ageMs / 1000))}s in the future (clock skew / leakage guard).`,
    };
  }
  if (ageMs > maxDataAgeMs) {
    return {
      fresh: false,
      ageMs,
      reason: `Data age ${Math.round(ageMs / 1000)}s exceeds max freshness limit ${Math.round(maxDataAgeMs / 1000)}s.`,
    };
  }
  return { fresh: true, ageMs, reason: null };
}

export function loadQuantServiceConfigFromEnv(): QuantServiceConfig {
  const rawUrl = (process.env.QUANT_SERVICE_URL ?? "").trim();
  const rawToken = (process.env.QUANT_SERVICE_TOKEN ?? "").trim();
  return {
    serviceUrl: rawUrl && isSafeQuantServiceUrl(rawUrl) ? rawUrl.replace(/\/+$/, "") : null,
    serviceToken: rawToken || null,
    timeoutMs: Math.min(15_000, Math.max(500, Number(process.env.QUANT_SERVICE_TIMEOUT_MS) || 3500)),
    maxRetries: Math.min(3, Math.max(0, Number(process.env.QUANT_SERVICE_MAX_RETRIES) || 1)),
    retryBaseDelayMs: 150,
    maxDataAgeMs: 15 * 60_000, // 15 minutes max freshness for intraday inference
    rateLimitPerMinute: 60,
  };
}

export class QuantServiceBridge {
  private readonly config: QuantServiceConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly recentCallTimestamps: number[] = [];
  private lastError: string | null = null;
  private lastRemoteHealthy = false;
  private lastCheckedAt: string | null = null;

  constructor(
    config: QuantServiceConfig = loadQuantServiceConfigFromEnv(),
    fetchImpl: typeof fetch = fetch
  ) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  private checkInternalRateLimit(nowMs: number): boolean {
    const windowStart = nowMs - 60_000;
    while (
      this.recentCallTimestamps.length > 0 &&
      this.recentCallTimestamps[0] < windowStart
    ) {
      this.recentCallTimestamps.shift();
    }
    if (this.recentCallTimestamps.length >= this.config.rateLimitPerMinute) {
      return false;
    }
    this.recentCallTimestamps.push(nowMs);
    return true;
  }

  /**
   * Calls optional remote Quant/ML microservice `/v1/predict` with:
   * - Data freshness validation before and after call
   * - Internal rate limit protection
   * - Versioned contract (`v1`) & `X-Quant-Service-Token` auth header
   * - Per-attempt AbortController timeout + bounded retry on transient failures
   * - Strict Zod response schema validation
   * - Guaranteed safe fallback (`fallbackFn`) when remote service is unconfigured or fails
   */
  async invokeExternalPrediction(params: {
    request: QuantExternalPredictionRequest;
    fallbackFn: () => QuantExternalPredictionResponse;
    nowMs?: number;
  }): Promise<QuantInvocationResult<QuantExternalPredictionResponse>> {
    const nowMs = params.nowMs ?? Date.now();
    const startedAt = Date.now();

    // 1. Validate request data freshness before doing any inference
    const freshness = validateQuantDataFreshness(
      params.request.asOfTimestampMs,
      nowMs,
      this.config.maxDataAgeMs
    );
    if (!freshness.fresh) {
      this.lastError = freshness.reason;
      return {
        ok: false,
        source: "IN_PROCESS_TS_FALLBACK",
        lane: params.request.lane,
        contractVersion: QUANT_API_CONTRACT_VERSION,
        attempts: 0,
        latencyMs: Date.now() - startedAt,
        data: null,
        fallbackReason: `Stale or invalid input blocked: ${freshness.reason}`,
      };
    }

    // 2. If no remote service URL is configured, immediately run clean in-process TS engine
    if (!this.config.serviceUrl) {
      const localData = params.fallbackFn();
      return {
        ok: true,
        source: "IN_PROCESS_TS_FALLBACK",
        lane: params.request.lane,
        contractVersion: QUANT_API_CONTRACT_VERSION,
        attempts: 0,
        latencyMs: Date.now() - startedAt,
        data: localData,
        fallbackReason: "QUANT_SERVICE_URL not configured — running in-process TypeScript quant engine.",
      };
    }

    // 3. Enforce outbound service-to-service rate limit
    if (!this.checkInternalRateLimit(nowMs)) {
      const localData = params.fallbackFn();
      const reason = `Quant service outbound rate limit (${this.config.rateLimitPerMinute}/min) reached — using safe TS fallback.`;
      this.lastError = reason;
      return {
        ok: true,
        source: "IN_PROCESS_TS_FALLBACK",
        lane: params.request.lane,
        contractVersion: QUANT_API_CONTRACT_VERSION,
        attempts: 0,
        latencyMs: Date.now() - startedAt,
        data: localData,
        fallbackReason: reason,
      };
    }

    // 4. Attempt versioned remote call with timeout & bounded retries
    const endpoint = `${this.config.serviceUrl}/${QUANT_API_CONTRACT_VERSION}/predict`;
    const maxAttempts = this.config.maxRetries + 1;
    let lastFailure = "Unknown remote error";

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "X-Quant-Contract-Version": QUANT_API_CONTRACT_VERSION,
          "X-Quant-Lane": params.request.lane,
        };
        if (this.config.serviceToken) {
          headers["X-Quant-Service-Token"] = this.config.serviceToken;
        }

        const resp = await this.fetchImpl(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify(params.request),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!resp.ok) {
          lastFailure = `Remote quant service HTTP ${resp.status}`;
          // Only retry 5xx/429 transient errors
          if (resp.status >= 500 || resp.status === 429) {
            if (attempt < maxAttempts) {
              await new Promise((r) => setTimeout(r, this.config.retryBaseDelayMs * attempt));
              continue;
            }
          }
          break;
        }

        const rawJson: unknown = await resp.json();
        const parsed = quantExternalPredictionResponseSchema.safeParse(rawJson);
        if (!parsed.success) {
          lastFailure = `Remote quant response failed strict ${QUANT_API_CONTRACT_VERSION} schema validation.`;
          break; // Never retry schema contract violations
        }

        // Verify returned data freshness & symbol integrity
        if (parsed.data.symbol.toUpperCase() !== params.request.symbol.toUpperCase()) {
          lastFailure = `Remote quant response symbol mismatch (${parsed.data.symbol} != ${params.request.symbol}).`;
          break;
        }
        const respFreshness = validateQuantDataFreshness(
          parsed.data.asOfTimestampMs,
          nowMs,
          this.config.maxDataAgeMs
        );
        if (!respFreshness.fresh) {
          lastFailure = `Remote quant response failed freshness check: ${respFreshness.reason}`;
          break;
        }

        this.lastRemoteHealthy = true;
        this.lastError = null;
        this.lastCheckedAt = new Date(nowMs).toISOString();

        return {
          ok: true,
          source: "REMOTE_QUANT_SERVICE",
          lane: parsed.data.lane,
          contractVersion: QUANT_API_CONTRACT_VERSION,
          attempts: attempt,
          latencyMs: Date.now() - startedAt,
          data: parsed.data,
          fallbackReason: null,
        };
      } catch (err) {
        clearTimeout(timer);
        lastFailure =
          err instanceof Error && err.name === "AbortError"
            ? `Remote quant service timed out after ${this.config.timeoutMs}ms`
            : err instanceof Error
              ? err.message
              : String(err);
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, this.config.retryBaseDelayMs * attempt));
        }
      }
    }

    // 5. Safe graceful fallback to in-process deterministic TypeScript engine
    this.lastRemoteHealthy = false;
    this.lastError = lastFailure;
    this.lastCheckedAt = new Date(nowMs).toISOString();

    const fallbackData = params.fallbackFn();
    return {
      ok: true,
      source: "IN_PROCESS_TS_FALLBACK",
      lane: params.request.lane,
      contractVersion: QUANT_API_CONTRACT_VERSION,
      attempts: maxAttempts,
      latencyMs: Date.now() - startedAt,
      data: fallbackData,
      fallbackReason: `${lastFailure} — degraded safely to in-process TypeScript quant engine.`,
    };
  }

  async checkHealth(nowMs: number = Date.now()): Promise<QuantServiceHealth> {
    if (this.config.serviceUrl) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(2000, this.config.timeoutMs));
      try {
        const headers: Record<string, string> = {
          "X-Quant-Contract-Version": QUANT_API_CONTRACT_VERSION,
        };
        if (this.config.serviceToken) {
          headers["X-Quant-Service-Token"] = this.config.serviceToken;
        }
        const resp = await this.fetchImpl(
          `${this.config.serviceUrl}/${QUANT_API_CONTRACT_VERSION}/health`,
          { method: "GET", headers, signal: controller.signal }
        );
        clearTimeout(timer);
        this.lastRemoteHealthy = resp.ok;
        this.lastError = resp.ok ? null : `Remote health check HTTP ${resp.status}`;
      } catch (err) {
        clearTimeout(timer);
        this.lastRemoteHealthy = false;
        this.lastError = err instanceof Error ? err.message : String(err);
      }
      this.lastCheckedAt = new Date(nowMs).toISOString();
    } else {
      this.lastRemoteHealthy = false;
      this.lastCheckedAt = new Date(nowMs).toISOString();
    }

    return {
      contractVersion: QUANT_API_CONTRACT_VERSION,
      architectureMode: this.config.serviceUrl
        ? "HYBRID_REMOTE_QUANT_SERVICE"
        : "IN_PROCESS_TS_ONLY",
      externalServiceConfigured: Boolean(this.config.serviceUrl),
      authConfigured: Boolean(this.config.serviceToken),
      remoteReachable: this.lastRemoteHealthy,
      remoteStatus: !this.config.serviceUrl
        ? "NOT_CONFIGURED"
        : this.lastRemoteHealthy
          ? "HEALTHY"
          : "DEGRADED_FALLBACK_ACTIVE",
      activeFallback: "IN_PROCESS_DETERMINISTIC_TS",
      productionLane: {
        engine: "PredictWise Deterministic Causal Rule + Technical Setup Engine (Node/TS)",
        modelVersion: "pw-causal-15m-v2.1",
        mlAutoPromotionAllowed: false,
      },
      researchLane: {
        isolatedFromProduction: true,
        allowedCapabilities: [
          "Phase 5 Causal 36-Feature Pipeline & Ablation",
          "Phase 6 Multi-Tier ML Benchmark (Linear / RF / GBDT / AR / River Shadow)",
          "Phase 7 ATR Triple-Barrier & Purged Walk-Forward Validation",
          "Phase 8 3-Class Calibration & 12-Dimension Attribution",
          "Phase 11 9-Role Multi-Agent Research Synthesis",
          "Phase 12 Continuous Learning & 7-Gate Champion/Challenger Evaluation",
          "Phase 14 17-Point Pre-Production Evidence Gate",
        ],
      },
      guardrails: {
        versionedContract: true,
        strictSchemaValidation: true,
        serviceToServiceAuth: Boolean(this.config.serviceToken),
        timeoutMs: this.config.timeoutMs,
        maxRetries: this.config.maxRetries,
        maxDataAgeMs: this.config.maxDataAgeMs,
        rateLimitPerMinute: this.config.rateLimitPerMinute,
      },
      lastError: this.lastError,
      checkedAt: this.lastCheckedAt,
    };
  }
}

export const quantServiceBridge = new QuantServiceBridge();
