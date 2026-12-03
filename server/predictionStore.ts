/**
 * Append-Only Durable Store for Immutable Prediction Snapshots, Causal Outcomes,
 * Tracked Symbols (with Watchlist Priority), Missed Slots, Scheduler Job Logs & Model Versions.
 *
 * Phase 0 & Phase 1 Persistence Architecture:
 * - Supabase is PRIMARY when `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are configured:
 *   all 6 tables (`prediction_snapshots`, `prediction_outcomes`, `tracked_symbols`,
 *   `prediction_missed_slots`, `scheduler_job_logs`, `model_versions`) are read back on startup
 *   via `initialize()` and written durably to Supabase.
 * - Local JSON (`data/*.json`) is strictly DEV-ONLY (`NODE_ENV !== "production"` when Supabase
 *   service-role credentials are absent).
 * - Persistence failures are NEVER silently ignored: every read/write error is tracked, logged,
 *   and surfaced honestly via `getStorageHealth()` and `verifyPersistenceHealth()`.
 * - Forecasts remain strictly immutable & append-only with one-prediction-per-symbol-per-slot idempotency.
 */

import fs from "node:fs";
import path from "node:path";
import {
  PREDICTION_MODEL_VERSION,
  type PredictionSnapshotRecord,
  type PredictionOutcomeRecord,
  type SnapshotWithOutcome,
} from "../src/lib/predictionSnapshotEngine";

export interface TrackedSymbolEntry {
  symbol: string;
  name: string;
  sector: string;
  addedAt: string;
  lastAnalysedAt: string;
  autoSchedule15m: boolean;
  isWatchlist: boolean;
  priority: number;
}

export interface MissedIntervalLog {
  id: string;
  symbol: string;
  sessionDateIst: string;
  slotTimeIst: string;
  reason: string;
  recordedAt: string;
  recovered: boolean;
  recoveredAt: string | null;
}

export interface SchedulerJobLogEntry {
  id: string;
  jobKey: string;
  symbol: string;
  sessionDateIst: string;
  slotTimeIst: string;
  triggerType: string;
  status: "COMPLETED" | "SKIPPED_IDEMPOTENT" | "RETRY_SCHEDULED" | "FAILED" | "BLOCKED";
  attempt: number;
  modelVersion: string;
  latencyMs: number | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface ModelVersionRecord {
  version: string;
  engineType: string;
  calibrationStatus: "UNBACKTESTED" | "EXPERIMENTAL" | "PROVISIONAL" | "CALIBRATED";
  description: string;
  createdAt: string;
}

export type StorageBackendMode = "supabase" | "dev-local-json" | "memory-ephemeral";
export type PersistenceHealthStatus = "HEALTHY" | "DEGRADED" | "OFFLINE" | "DEV_LOCAL_ONLY";

export interface StorageHealthReport {
  mode: StorageBackendMode;
  healthStatus: PersistenceHealthStatus;
  supabaseConfigured: boolean;
  supabaseHydrated: boolean;
  supabaseReachable: boolean;
  localJsonDevOnly: boolean;
  localFallbackDevOnly: boolean;
  writeSuccessCount: number;
  writeFailureCount: number;
  lastWriteAt: string | null;
  lastWriteError: string | null;
  lastReadAt: string | null;
  lastReadError: string | null;
  lastVerifiedAt: string | null;
  lastHydrationError: string | null;
  localWriteError: string | null;
  counts: {
    snapshots: number;
    outcomes: number;
    trackedSymbols: number;
    missedSlots: number;
    jobLogs: number;
    modelVersions: number;
  };
}

export interface PredictionStoreOptions {
  dataDir?: string;
  persistLocal?: boolean;
  disableSupabase?: boolean;
  supabaseConfigOverride?: { url: string; key: string } | null;
  fetchImpl?: typeof fetch;
  seedDefaults?: boolean;
  silentLogs?: boolean;
}

interface SupabaseOpResult<T = unknown> {
  ok: boolean;
  status?: number;
  error?: string;
  data?: T;
}

function getEnvSupabaseConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

function rowToSnapshot(row: Record<string, unknown>): PredictionSnapshotRecord {
  const generatedAt = String(row.generated_at ?? new Date().toISOString());
  const horizonStartAt = String(row.horizon_start_at ?? generatedAt);
  const horizonEndAt = String(row.horizon_end_at ?? generatedAt);
  const rawDir = String(row.direction ?? "NEUTRAL").toUpperCase();
  const direction: PredictionSnapshotRecord["direction"] =
    rawDir === "BULLISH" || rawDir === "BEARISH" ? rawDir : "NEUTRAL";

  return Object.freeze({
    id: String(row.id),
    idempotencyKey: String(row.idempotency_key),
    modelVersion: String(row.model_version ?? PREDICTION_MODEL_VERSION),
    versionNumber: Number(row.version_number ?? 1),
    symbol: String(row.symbol).toUpperCase(),
    name: String(row.name ?? row.symbol),
    sector: String(row.sector ?? "NSE"),
    sessionDateIst: String(row.session_date_ist),
    slotTimeIst: String(row.slot_time_ist),
    triggerType: (row.trigger_type as PredictionSnapshotRecord["triggerType"]) ?? "SCHEDULED_15M",
    generatedAt,
    generatedAtMs: Date.parse(generatedAt) || Date.now(),
    horizonMinutes: 15,
    horizonStartAt,
    horizonEndAt,
    horizonEndMs: Date.parse(horizonEndAt) || Date.now(),
    startPrice: Number(row.start_price ?? 0),
    targetPrice: Number(row.target_price ?? 0),
    expectedRangeLow: Number(row.expected_range_low ?? 0),
    expectedRangeHigh: Number(row.expected_range_high ?? 0),
    projectedPath: Array.isArray(row.projected_path_json)
      ? (row.projected_path_json as PredictionSnapshotRecord["projectedPath"])
      : [],
    direction,
    probabilityPct: Number(row.probability_pct ?? 50),
    confidenceScore: Number(row.confidence_score ?? 0),
    strategyId: String(row.strategy_id ?? "COMPOSITE_INTRADAY") as PredictionSnapshotRecord["strategyId"],
    strategyName: String(row.strategy_name ?? "Multi-Factor Causal OHLCV"),
    indicators: (row.indicators_json as PredictionSnapshotRecord["indicators"]) ?? {
      rsi14: null,
      ema9: null,
      ema20: null,
      vwap: null,
      atr14: null,
      relativeVolume: null,
      macdHistogram: null,
      trendBias: "NEUTRAL",
    },
    technicalSetup: row.technical_setup ? String(row.technical_setup) : undefined,
    detectedPattern: (row.detected_pattern_json as PredictionSnapshotRecord["detectedPattern"]) ?? undefined,
    marketContext: (row.market_context_json as PredictionSnapshotRecord["marketContext"]) ?? {
      niftyChangePct: 0,
      bankNiftyChangePct: 0,
      vixLevel: null,
      regime: "unknown",
    },
    newsContext: (row.news_context_json as PredictionSnapshotRecord["newsContext"]) ?? undefined,
    aiAnalysis: (row.ai_analysis_json as PredictionSnapshotRecord["aiAnalysis"]) ?? undefined,
    dataSource: String(row.data_source ?? "Yahoo Finance OHLCV"),
    dataTimestamp: String(row.data_timestamp ?? generatedAt),
    receivedAt: String(row.received_at ?? generatedAt),
    lastCompletedCandleAt: row.last_completed_candle_at
      ? String(row.last_completed_candle_at)
      : String(row.data_timestamp ?? generatedAt),
    delayMs: Number(row.delay_ms ?? 0),
    missingCandleCount: Number(row.missing_candle_count ?? 0),
    liveQuotePrice: row.live_quote_price != null ? Number(row.live_quote_price) : null,
    liveQuoteTimestamp: row.live_quote_timestamp ? String(row.live_quote_timestamp) : null,
    dataQualityFlags: Array.isArray(row.data_quality_flags) ? (row.data_quality_flags as string[]) : [],
    rationale: String(row.rationale ?? ""),
  });
}

function rowToOutcome(row: Record<string, unknown>): PredictionOutcomeRecord {
  return {
    snapshotId: String(row.snapshot_id),
    symbol: String(row.symbol).toUpperCase(),
    sessionDateIst: String(row.session_date_ist),
    slotTimeIst: String(row.slot_time_ist),
    status: (row.status as PredictionOutcomeRecord["status"]) ?? "PENDING",
    completed: Boolean(row.completed),
    evaluatedAt: String(row.evaluated_at ?? new Date().toISOString()),
    actualEndPrice: row.actual_end_price != null ? Number(row.actual_end_price) : null,
    actualHighInHorizon: row.actual_high_in_horizon != null ? Number(row.actual_high_in_horizon) : null,
    actualLowInHorizon: row.actual_low_in_horizon != null ? Number(row.actual_low_in_horizon) : null,
    actualMovePct: row.actual_move_pct != null ? Number(row.actual_move_pct) : null,
    predictedMovePct: Number(row.predicted_move_pct ?? 0),
    actualPath: Array.isArray(row.actual_path_json)
      ? (row.actual_path_json as PredictionOutcomeRecord["actualPath"])
      : [],
    priceErrorInr: row.price_error_inr != null ? Number(row.price_error_inr) : null,
    priceErrorPct: row.price_error_pct != null ? Number(row.price_error_pct) : null,
    pathMaePct: row.path_mae_pct != null ? Number(row.path_mae_pct) : null,
    directionCorrect: row.direction_correct != null ? Boolean(row.direction_correct) : null,
    withinExpectedRange: row.within_expected_range != null ? Boolean(row.within_expected_range) : null,
    brierScore: row.brier_score != null ? Number(row.brier_score) : null,
    notes: String(row.notes ?? ""),
  };
}

export class ImmutablePredictionStore {
  private readonly dataDir: string;
  private readonly snapshotsFile: string;
  private readonly outcomesFile: string;
  private readonly trackedFile: string;
  private readonly missedFile: string;
  private readonly jobLogsFile: string;
  private readonly modelVersionsFile: string;
  private readonly persistLocalOverride?: boolean;
  private readonly disableSupabase: boolean;
  private readonly supabaseConfigOverride?: { url: string; key: string } | null;
  private readonly fetchImpl: typeof fetch;
  private readonly seedDefaults: boolean;
  private readonly silentLogs: boolean;
  private loggedErrorKeys = new Set<string>();

  private snapshots: PredictionSnapshotRecord[] = [];
  private snapshotByIdempotencyKey = new Map<string, PredictionSnapshotRecord>();
  private outcomes = new Map<string, PredictionOutcomeRecord>();
  private trackedSymbols = new Map<string, TrackedSymbolEntry>();
  private missedSlots: MissedIntervalLog[] = [];
  private jobLogs: SchedulerJobLogEntry[] = [];
  private modelVersions = new Map<string, ModelVersionRecord>();
  private initialized = false;
  private supabaseHydrated = false;
  private supabaseReachable = false;
  private lastHydrationError: string | null = null;
  private writeSuccessCount = 0;
  private writeFailureCount = 0;
  private lastWriteAt: string | null = null;
  private lastWriteError: string | null = null;
  private lastReadAt: string | null = null;
  private lastReadError: string | null = null;
  private lastVerifiedAt: string | null = null;
  private localWriteError: string | null = null;
  private pendingWrites = new Set<Promise<unknown>>();

  constructor(options: PredictionStoreOptions = {}) {
    this.dataDir = options.dataDir ?? path.resolve(process.cwd(), "data");
    this.snapshotsFile = path.join(this.dataDir, "prediction_snapshots.json");
    this.outcomesFile = path.join(this.dataDir, "prediction_outcomes.json");
    this.trackedFile = path.join(this.dataDir, "tracked_symbols.json");
    this.missedFile = path.join(this.dataDir, "prediction_missed_slots.json");
    this.jobLogsFile = path.join(this.dataDir, "scheduler_job_logs.json");
    this.modelVersionsFile = path.join(this.dataDir, "model_versions.json");
    this.persistLocalOverride = options.persistLocal;
    this.disableSupabase = Boolean(options.disableSupabase);
    this.supabaseConfigOverride = options.supabaseConfigOverride;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.seedDefaults = options.seedDefaults ?? true;
    this.silentLogs = Boolean(options.silentLogs);

    this.registerDefaultModelVersion();
    if (this.isDevLocalJsonAllowed()) {
      this.hydrateFromDevLocalJson();
    }
    if (this.seedDefaults) {
      this.ensureDefaultTrackedSymbols();
    }
  }

  private getSupabaseConfig(): { url: string; key: string } | null {
    if (this.disableSupabase) return null;
    if (this.supabaseConfigOverride !== undefined) return this.supabaseConfigOverride;
    return getEnvSupabaseConfig();
  }

  private isDevLocalJsonAllowed(): boolean {
    if (this.getSupabaseConfig() !== null) return false;
    if (this.persistLocalOverride !== undefined) return this.persistLocalOverride;
    return process.env.NODE_ENV !== "production";
  }

  private ensureDataDir() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }

  private readJsonSafe<T>(filePath: string, fallback: T): T {
    try {
      if (!fs.existsSync(filePath)) return fallback;
      const raw = fs.readFileSync(filePath, "utf8");
      if (!raw.trim()) return fallback;
      this.lastReadAt = new Date().toISOString();
      return JSON.parse(raw) as T;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastReadError = `Local JSON read failed (${path.basename(filePath)}): ${msg}`;
      console.error(`[PredictWise Store] ${this.lastReadError}`);
      return fallback;
    }
  }

  private writeJsonAtomic(filePath: string, payload: unknown): boolean {
    if (!this.isDevLocalJsonAllowed()) return false;
    try {
      this.ensureDataDir();
      const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), "utf8");
      fs.renameSync(tmpPath, filePath);
      this.writeSuccessCount++;
      this.lastWriteAt = new Date().toISOString();
      this.localWriteError = null;
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.writeFailureCount++;
      this.localWriteError = `Local JSON write failed (${path.basename(filePath)}): ${msg}`;
      this.lastWriteError = this.localWriteError;
      console.error(`[PredictWise Store] ${this.localWriteError}`);
      return false;
    }
  }

  private trackAsyncWrite(promise: Promise<unknown>) {
    this.pendingWrites.add(promise);
    void promise.finally(() => {
      this.pendingWrites.delete(promise);
    });
  }

  /**
   * Waits for all in-flight async persistence writes to settle (useful in tests & graceful shutdown).
   */
  async flushPendingWrites(): Promise<void> {
    if (this.pendingWrites.size === 0) return;
    await Promise.allSettled(Array.from(this.pendingWrites));
  }

  private logStoreError(message: string, dedupKey?: string) {
    if (this.silentLogs) return;
    if (dedupKey) {
      if (this.loggedErrorKeys.has(dedupKey)) return;
      this.loggedErrorKeys.add(dedupKey);
    }
    const isMissingRelation = /relation\s+.*does\s+not\s+exist|42P01|PGRST205/i.test(message);
    if (isMissingRelation) {
      console.warn(`[PredictWise Store] ${message} (run Supabase SQL migrations to enable cloud persistence)`);
    } else {
      console.error(`[PredictWise Store] ${message}`);
    }
  }

  private async supabaseSelect<T = Record<string, unknown>>(
    table: string,
    query = "select=*&limit=2000"
  ): Promise<SupabaseOpResult<T[]>> {
    const cfg = this.getSupabaseConfig();
    if (!cfg) return { ok: false, error: "Supabase not configured" };
    try {
      const res = await this.fetchImpl(`${cfg.url}/rest/v1/${table}?${query}`, {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        const error = `Supabase SELECT ${table} failed (HTTP ${res.status}): ${bodyText.slice(0, 180) || res.statusText}`;
        this.lastReadError = error;
        this.logStoreError(error, `select:${table}:${res.status}`);
        return { ok: false, status: res.status, error };
      }
      const data = (await res.json()) as T[];
      this.lastReadAt = new Date().toISOString();
      return { ok: true, status: res.status, data };
    } catch (err) {
      const error = `Supabase SELECT ${table} network error: ${err instanceof Error ? err.message : String(err)}`;
      this.lastReadError = error;
      this.supabaseReachable = false;
      this.logStoreError(error, `select-net:${table}`);
      return { ok: false, error };
    }
  }

  private async supabaseWrite(
    table: string,
    row: Record<string, unknown>,
    prefer = "resolution=ignore-duplicates",
    onConflict?: string
  ): Promise<SupabaseOpResult> {
    const cfg = this.getSupabaseConfig();
    if (!cfg) return { ok: false, error: "Supabase not configured" };
    try {
      const conflictParam = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : "";
      const res = await this.fetchImpl(`${cfg.url}/rest/v1/${table}${conflictParam}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          Prefer: prefer,
        },
        body: JSON.stringify(row),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        const error = `Supabase WRITE ${table} failed (HTTP ${res.status}): ${bodyText.slice(0, 180) || res.statusText}`;
        this.writeFailureCount++;
        this.lastWriteError = error;
        this.logStoreError(error, `write:${table}:${res.status}`);
        return { ok: false, status: res.status, error };
      }
      this.writeSuccessCount++;
      this.supabaseReachable = true;
      this.lastWriteAt = new Date().toISOString();
      this.lastWriteError = null;
      return { ok: true, status: res.status };
    } catch (err) {
      const error = `Supabase WRITE ${table} network error: ${err instanceof Error ? err.message : String(err)}`;
      this.writeFailureCount++;
      this.lastWriteError = error;
      this.supabaseReachable = false;
      this.logStoreError(error, `write-net:${table}`);
      return { ok: false, error };
    }
  }

  private async supabasePatch(
    table: string,
    filterQuery: string,
    patch: Record<string, unknown>
  ): Promise<SupabaseOpResult> {
    const cfg = this.getSupabaseConfig();
    if (!cfg) return { ok: false, error: "Supabase not configured" };
    try {
      const res = await this.fetchImpl(`${cfg.url}/rest/v1/${table}?${filterQuery}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        const error = `Supabase PATCH ${table} failed (HTTP ${res.status}): ${bodyText.slice(0, 180) || res.statusText}`;
        this.writeFailureCount++;
        this.lastWriteError = error;
        this.logStoreError(error, `patch:${table}:${res.status}`);
        return { ok: false, status: res.status, error };
      }
      this.writeSuccessCount++;
      this.supabaseReachable = true;
      this.lastWriteAt = new Date().toISOString();
      this.lastWriteError = null;
      return { ok: true, status: res.status };
    } catch (err) {
      const error = `Supabase PATCH ${table} network error: ${err instanceof Error ? err.message : String(err)}`;
      this.writeFailureCount++;
      this.lastWriteError = error;
      this.supabaseReachable = false;
      this.logStoreError(error, `patch-net:${table}`);
      return { ok: false, error };
    }
  }

  private registerDefaultModelVersion() {
    if (!this.modelVersions.has(PREDICTION_MODEL_VERSION)) {
      this.modelVersions.set(PREDICTION_MODEL_VERSION, {
        version: PREDICTION_MODEL_VERSION,
        engineType: "rule-causal-15m",
        calibrationStatus: "UNBACKTESTED",
        description:
          "Phase 1 closed-candle causal 15m forecast engine (Node single scheduler; UNBACKTESTED until Phase 3 walk-forward validation)",
        createdAt: new Date().toISOString(),
      });
    }
  }

  private ensureDefaultTrackedSymbols() {
    if (this.trackedSymbols.size > 0) return;
    const defaults: Array<[string, string, string, boolean]> = [
      ["RELIANCE", "Reliance Industries", "Energy", true],
      ["TCS", "Tata Consultancy Services", "IT", true],
      ["HDFCBANK", "HDFC Bank", "Banking", true],
      ["INFY", "Infosys", "IT", false],
      ["ICICIBANK", "ICICI Bank", "Banking", false],
      ["SBIN", "State Bank of India", "Banking", true],
      ["BEL", "Bharat Electronics", "Defence", true],
    ];
    const nowIso = new Date().toISOString();
    for (const [symbol, name, sector, isWatchlist] of defaults) {
      this.trackedSymbols.set(symbol, {
        symbol,
        name,
        sector,
        addedAt: nowIso,
        lastAnalysedAt: nowIso,
        autoSchedule15m: true,
        isWatchlist,
        priority: isWatchlist ? 100 : 50,
      });
    }
    this.persistTracked();
  }

  private hydrateFromDevLocalJson() {
    try {
      this.ensureDataDir();
    } catch (err) {
      this.localWriteError = err instanceof Error ? err.message : String(err);
      return;
    }

    const loadedSnapshots = this.readJsonSafe<PredictionSnapshotRecord[]>(this.snapshotsFile, []);
    this.snapshots = loadedSnapshots.map((s) =>
      Object.freeze({
        ...s,
        modelVersion: s.modelVersion ?? PREDICTION_MODEL_VERSION,
        receivedAt: s.receivedAt ?? s.generatedAt,
        lastCompletedCandleAt: s.lastCompletedCandleAt ?? s.dataTimestamp ?? s.generatedAt,
        delayMs: typeof s.delayMs === "number" ? s.delayMs : 0,
        missingCandleCount: typeof s.missingCandleCount === "number" ? s.missingCandleCount : 0,
        liveQuotePrice: typeof s.liveQuotePrice === "number" ? s.liveQuotePrice : null,
        liveQuoteTimestamp: s.liveQuoteTimestamp ?? null,
      })
    );
    for (const s of this.snapshots) {
      this.snapshotByIdempotencyKey.set(s.idempotencyKey, s);
    }

    const loadedOutcomes = this.readJsonSafe<Record<string, PredictionOutcomeRecord>>(this.outcomesFile, {});
    for (const [k, v] of Object.entries(loadedOutcomes)) {
      this.outcomes.set(k, v);
    }

    const loadedTracked = this.readJsonSafe<Array<Partial<TrackedSymbolEntry>>>(this.trackedFile, []);
    for (const entry of loadedTracked) {
      if (!entry.symbol) continue;
      const sym = entry.symbol.toUpperCase();
      const isWatchlist = Boolean(entry.isWatchlist);
      this.trackedSymbols.set(sym, {
        symbol: sym,
        name: entry.name || sym,
        sector: entry.sector || "NSE",
        addedAt: entry.addedAt || new Date().toISOString(),
        lastAnalysedAt: entry.lastAnalysedAt || new Date().toISOString(),
        autoSchedule15m: entry.autoSchedule15m ?? true,
        isWatchlist,
        priority: typeof entry.priority === "number" ? entry.priority : isWatchlist ? 100 : 50,
      });
    }

    const loadedMissed = this.readJsonSafe<Array<Partial<MissedIntervalLog>>>(this.missedFile, []);
    this.missedSlots = loadedMissed
      .filter((m): m is Partial<MissedIntervalLog> & { id: string; symbol: string } =>
        Boolean(m.id && m.symbol)
      )
      .map((m) => ({
        id: m.id,
        symbol: m.symbol.toUpperCase(),
        sessionDateIst: m.sessionDateIst || "",
        slotTimeIst: m.slotTimeIst || "",
        reason: m.reason || "Missed slot",
        recordedAt: m.recordedAt || new Date().toISOString(),
        recovered: Boolean(m.recovered),
        recoveredAt: m.recoveredAt ?? null,
      }));

    this.jobLogs = this.readJsonSafe<SchedulerJobLogEntry[]>(this.jobLogsFile, []);

    const loadedModels = this.readJsonSafe<ModelVersionRecord[]>(this.modelVersionsFile, []);
    for (const mv of loadedModels) {
      if (mv.version) this.modelVersions.set(mv.version, mv);
    }
    this.registerDefaultModelVersion();
  }

  /**
   * Startup hydration: when Supabase is configured, reads back ALL persisted tables
   * (snapshots, outcomes, tracked symbols, missed slots, job logs, model versions)
   * as the primary source of truth and verifies actual reachability.
   */
  async initialize(): Promise<{
    mode: StorageBackendMode;
    healthStatus: PersistenceHealthStatus;
    hydratedSnapshots: number;
    hydratedOutcomes: number;
    hydratedTracked: number;
    hydratedMissed: number;
    hydratedJobLogs: number;
    hydratedModelVersions: number;
  }> {
    if (this.initialized) {
      return {
        mode: this.getStorageMode(),
        healthStatus: this.getStorageHealth().healthStatus,
        hydratedSnapshots: this.snapshots.length,
        hydratedOutcomes: this.outcomes.size,
        hydratedTracked: this.trackedSymbols.size,
        hydratedMissed: this.missedSlots.length,
        hydratedJobLogs: this.jobLogs.length,
        hydratedModelVersions: this.modelVersions.size,
      };
    }
    this.initialized = true;

    const cfg = this.getSupabaseConfig();
    if (cfg) {
      try {
        const [snapsRes, outsRes, trackedRes, missedRes, jobsRes, modelsRes] = await Promise.all([
          this.supabaseSelect("prediction_snapshots", "select=*&order=generated_at.asc&limit=5000"),
          this.supabaseSelect("prediction_outcomes", "select=*&limit=5000"),
          this.supabaseSelect("tracked_symbols", "select=*&limit=1000"),
          this.supabaseSelect("prediction_missed_slots", "select=*&order=recorded_at.desc&limit=500"),
          this.supabaseSelect("scheduler_job_logs", "select=*&order=created_at.desc&limit=500"),
          this.supabaseSelect("model_versions", "select=*&limit=100"),
        ]);

        const snaps = snapsRes.ok ? snapsRes.data ?? [] : null;
        const outs = outsRes.ok ? outsRes.data ?? [] : null;
        const tracked = trackedRes.ok ? trackedRes.data ?? [] : null;
        const missed = missedRes.ok ? missedRes.data ?? [] : null;
        const jobs = jobsRes.ok ? jobsRes.data ?? [] : null;
        const models = modelsRes.ok ? modelsRes.data ?? [] : null;

        if (snaps) {
          this.snapshots = [];
          this.snapshotByIdempotencyKey.clear();
          for (const row of snaps) {
            const snap = rowToSnapshot(row);
            this.snapshots.push(snap);
            this.snapshotByIdempotencyKey.set(snap.idempotencyKey, snap);
          }
        }
        if (outs) {
          this.outcomes.clear();
          for (const row of outs) {
            const out = rowToOutcome(row);
            this.outcomes.set(out.snapshotId, out);
          }
        }
        if (tracked && tracked.length > 0) {
          this.trackedSymbols.clear();
          for (const row of tracked) {
            const sym = String(row.symbol ?? "").toUpperCase();
            if (!sym) continue;
            const isWatchlist = Boolean(row.is_watchlist);
            this.trackedSymbols.set(sym, {
              symbol: sym,
              name: String(row.name ?? sym),
              sector: String(row.sector ?? "NSE"),
              addedAt: String(row.added_at ?? new Date().toISOString()),
              lastAnalysedAt: String(row.last_analysed_at ?? new Date().toISOString()),
              autoSchedule15m: row.auto_schedule_15m !== false,
              isWatchlist,
              priority: Number(row.priority ?? (isWatchlist ? 100 : 50)),
            });
          }
        }
        if (missed) {
          this.missedSlots = missed.map((row) => ({
            id: String(row.id),
            symbol: String(row.symbol).toUpperCase(),
            sessionDateIst: String(row.session_date_ist),
            slotTimeIst: String(row.slot_time_ist),
            reason: String(row.reason ?? "Missed"),
            recordedAt: String(row.recorded_at ?? new Date().toISOString()),
            recovered: Boolean(row.recovered),
            recoveredAt: row.recovered_at ? String(row.recovered_at) : null,
          }));
        }
        if (jobs) {
          this.jobLogs = jobs.map((row) => ({
            id: String(row.id),
            jobKey: String(row.job_key ?? row.job_id ?? row.id),
            symbol: String(row.symbol).toUpperCase(),
            sessionDateIst: String(row.session_date_ist),
            slotTimeIst: String(row.slot_time_ist),
            triggerType: String(row.trigger_type ?? row.reason ?? "SCHEDULED_15M"),
            status: (row.status as SchedulerJobLogEntry["status"]) ?? "COMPLETED",
            attempt: Number(row.attempt ?? 1),
            modelVersion: String(row.model_version ?? PREDICTION_MODEL_VERSION),
            latencyMs: row.latency_ms != null ? Number(row.latency_ms) : null,
            errorMessage: row.error_message
              ? String(row.error_message)
              : row.error
                ? String(row.error)
                : null,
            createdAt: String(row.created_at ?? row.recorded_at ?? new Date().toISOString()),
          }));
        }
        if (models) {
          for (const row of models) {
            const v = String(row.version ?? "");
            if (!v) continue;
            this.modelVersions.set(v, {
              version: v,
              engineType: String(row.engine_type ?? "rule-causal-15m"),
              calibrationStatus:
                ((row.calibration_status ?? row.validation_status) as ModelVersionRecord["calibrationStatus"]) ??
                "UNBACKTESTED",
              description: String(row.description ?? ""),
              createdAt: String(row.created_at ?? row.deployed_at ?? new Date().toISOString()),
            });
          }
        }

        const failedTables: string[] = [];
        if (!snapsRes.ok) failedTables.push("prediction_snapshots");
        if (!outsRes.ok) failedTables.push("prediction_outcomes");
        if (!trackedRes.ok) failedTables.push("tracked_symbols");
        if (!missedRes.ok) failedTables.push("prediction_missed_slots");
        if (!jobsRes.ok) failedTables.push("scheduler_job_logs");
        if (!modelsRes.ok) failedTables.push("model_versions");

        this.supabaseHydrated = failedTables.length === 0;
        this.supabaseReachable = Boolean(snaps || outs || tracked || models);
        this.lastVerifiedAt = new Date().toISOString();
        this.lastHydrationError =
          failedTables.length === 0
            ? null
            : `Supabase table check failed for: ${failedTables.join(", ")}. Apply latest migrations.`;

        // Ensure current model version is registered in Supabase when reachable
        const currentMv = this.modelVersions.get(PREDICTION_MODEL_VERSION);
        if (currentMv && this.supabaseReachable) {
          this.trackAsyncWrite(
            this.supabaseWrite(
              "model_versions",
              {
                version: currentMv.version,
                engine_type: currentMv.engineType,
                calibration_status: currentMv.calibrationStatus,
                validation_status: currentMv.calibrationStatus,
                description: currentMv.description,
                created_at: currentMv.createdAt,
              },
              "resolution=ignore-duplicates",
              "version"
            )
          );
        }
      } catch (err) {
        this.supabaseHydrated = false;
        this.supabaseReachable = false;
        this.lastHydrationError = err instanceof Error ? err.message : String(err);
      }
    }

    if (this.seedDefaults) {
      this.ensureDefaultTrackedSymbols();
    }

    return {
      mode: this.getStorageMode(),
      healthStatus: this.getStorageHealth().healthStatus,
      hydratedSnapshots: this.snapshots.length,
      hydratedOutcomes: this.outcomes.size,
      hydratedTracked: this.trackedSymbols.size,
      hydratedMissed: this.missedSlots.length,
      hydratedJobLogs: this.jobLogs.length,
      hydratedModelVersions: this.modelVersions.size,
    };
  }

  /**
   * Actively verifies database connectivity or local disk read/write accessibility.
   * Never reports HEALTHY solely because environment variables exist.
   */
  async verifyPersistenceHealth(): Promise<StorageHealthReport> {
    const cfg = this.getSupabaseConfig();
    if (cfg) {
      const probe = await this.supabaseSelect("model_versions", "select=version&limit=1");
      this.supabaseReachable = probe.ok;
      this.lastVerifiedAt = new Date().toISOString();
      if (probe.ok) {
        this.lastReadError = null;
      } else {
        this.lastReadError = probe.error ?? "Supabase health probe failed";
      }
      return this.getStorageHealth();
    }

    if (this.isDevLocalJsonAllowed()) {
      try {
        this.ensureDataDir();
        const probeFile = path.join(this.dataDir, `.healthcheck.${process.pid}.tmp`);
        const stamp = new Date().toISOString();
        fs.writeFileSync(probeFile, stamp, "utf8");
        const readBack = fs.readFileSync(probeFile, "utf8");
        fs.unlinkSync(probeFile);
        if (readBack !== stamp) {
          this.localWriteError = "Local JSON health probe read/write mismatch";
        } else {
          this.localWriteError = null;
        }
        this.lastVerifiedAt = stamp;
      } catch (err) {
        this.localWriteError = err instanceof Error ? err.message : String(err);
        this.lastVerifiedAt = new Date().toISOString();
      }
      return this.getStorageHealth();
    }

    this.lastVerifiedAt = new Date().toISOString();
    return this.getStorageHealth();
  }

  getStorageMode(): StorageBackendMode {
    if (this.getSupabaseConfig()) return "supabase";
    if (this.isDevLocalJsonAllowed()) return "dev-local-json";
    return "memory-ephemeral";
  }

  getStorageHealth(): StorageHealthReport {
    const supabaseConfigured = this.getSupabaseConfig() !== null;
    const localJsonDevOnly = this.isDevLocalJsonAllowed();
    let healthStatus: PersistenceHealthStatus;

    if (supabaseConfigured) {
      if (!this.supabaseReachable) {
        healthStatus = "OFFLINE";
      } else if (this.lastHydrationError || this.lastWriteError || this.lastReadError) {
        healthStatus = "DEGRADED";
      } else {
        healthStatus = "HEALTHY";
      }
    } else if (localJsonDevOnly) {
      healthStatus = this.localWriteError || this.lastReadError ? "DEGRADED" : "DEV_LOCAL_ONLY";
    } else {
      healthStatus = "OFFLINE";
    }

    return {
      mode: this.getStorageMode(),
      healthStatus,
      supabaseConfigured,
      supabaseHydrated: this.supabaseHydrated,
      supabaseReachable: this.supabaseReachable,
      localJsonDevOnly,
      localFallbackDevOnly: localJsonDevOnly,
      writeSuccessCount: this.writeSuccessCount,
      writeFailureCount: this.writeFailureCount,
      lastWriteAt: this.lastWriteAt,
      lastWriteError: this.lastWriteError,
      lastReadAt: this.lastReadAt,
      lastReadError: this.lastReadError,
      lastVerifiedAt: this.lastVerifiedAt,
      lastHydrationError: this.lastHydrationError,
      localWriteError: this.localWriteError,
      counts: {
        snapshots: this.snapshots.length,
        outcomes: this.outcomes.size,
        trackedSymbols: this.trackedSymbols.size,
        missedSlots: this.missedSlots.length,
        jobLogs: this.jobLogs.length,
        modelVersions: this.modelVersions.size,
      },
    };
  }

  private persistSnapshots() {
    this.writeJsonAtomic(this.snapshotsFile, this.snapshots);
  }

  private persistOutcomes() {
    const obj: Record<string, PredictionOutcomeRecord> = {};
    for (const [k, v] of this.outcomes.entries()) {
      obj[k] = v;
    }
    this.writeJsonAtomic(this.outcomesFile, obj);
  }

  private persistTracked() {
    this.writeJsonAtomic(this.trackedFile, Array.from(this.trackedSymbols.values()));
  }

  private persistMissed() {
    this.writeJsonAtomic(this.missedFile, this.missedSlots.slice(-500));
  }

  private persistJobLogs() {
    this.writeJsonAtomic(this.jobLogsFile, this.jobLogs.slice(-500));
  }

  private persistModelVersions() {
    this.writeJsonAtomic(this.modelVersionsFile, Array.from(this.modelVersions.values()));
  }

  registerModelVersion(record: ModelVersionRecord): ModelVersionRecord {
    this.modelVersions.set(record.version, record);
    this.persistModelVersions();
    if (this.getSupabaseConfig()) {
      this.trackAsyncWrite(
        this.supabaseWrite(
          "model_versions",
          {
            version: record.version,
            engine_type: record.engineType,
            calibration_status: record.calibrationStatus,
            validation_status: record.calibrationStatus,
            description: record.description,
            created_at: record.createdAt,
          },
          "resolution=merge-duplicates",
          "version"
        )
      );
    }
    return record;
  }

  getModelVersions(): ModelVersionRecord[] {
    return Array.from(this.modelVersions.values());
  }

  registerTrackedSymbol(
    symbol: string,
    name?: string,
    sector?: string,
    options?: { isWatchlist?: boolean; autoSchedule15m?: boolean }
  ): TrackedSymbolEntry {
    const sym = symbol.trim().toUpperCase();
    const nowIso = new Date().toISOString();
    const existing = this.trackedSymbols.get(sym);
    const isWatchlist = options?.isWatchlist ?? existing?.isWatchlist ?? false;
    const updated: TrackedSymbolEntry = {
      symbol: sym,
      name: name || existing?.name || sym,
      sector: sector || existing?.sector || "NSE",
      addedAt: existing?.addedAt || nowIso,
      lastAnalysedAt: nowIso,
      autoSchedule15m: options?.autoSchedule15m ?? existing?.autoSchedule15m ?? true,
      isWatchlist,
      priority: isWatchlist ? 100 : 50,
    };
    this.trackedSymbols.set(sym, updated);
    this.persistTracked();

    if (this.getSupabaseConfig()) {
      this.trackAsyncWrite(
        this.supabaseWrite(
          "tracked_symbols",
          {
            symbol: updated.symbol,
            name: updated.name,
            sector: updated.sector,
            last_analysed_at: updated.lastAnalysedAt,
            auto_schedule_15m: updated.autoSchedule15m,
            is_watchlist: updated.isWatchlist,
            priority: updated.priority,
          },
          "resolution=merge-duplicates",
          "symbol"
        )
      );
    }

    return updated;
  }

  setWatchlistStatus(symbol: string, isWatchlist: boolean): TrackedSymbolEntry {
    const sym = symbol.trim().toUpperCase();
    const existing = this.trackedSymbols.get(sym);
    return this.registerTrackedSymbol(sym, existing?.name, existing?.sector, {
      isWatchlist,
      autoSchedule15m: existing?.autoSchedule15m ?? true,
    });
  }

  getTrackedSymbols(): TrackedSymbolEntry[] {
    return Array.from(this.trackedSymbols.values()).sort((a, b) => {
      if (a.isWatchlist !== b.isWatchlist) return a.isWatchlist ? -1 : 1;
      if (a.priority !== b.priority) return b.priority - a.priority;
      return b.lastAnalysedAt.localeCompare(a.lastAnalysedAt);
    });
  }

  getNextVersionNumber(symbol: string, sessionDateIst: string): number {
    const sym = symbol.trim().toUpperCase();
    const matching = this.snapshots.filter(
      (s) => s.symbol === sym && s.sessionDateIst === sessionDateIst
    );
    return matching.length + 1;
  }

  hasIdempotencyKey(key: string): boolean {
    return this.snapshotByIdempotencyKey.has(key);
  }

  /**
   * Append-only immutable insert. Never overwrites or modifies an existing snapshot.
   * Enforces one prediction per symbol per slot via idempotency key.
   */
  appendSnapshot(snapshot: PredictionSnapshotRecord): {
    inserted: boolean;
    snapshot: PredictionSnapshotRecord;
  } {
    const existing = this.snapshotByIdempotencyKey.get(snapshot.idempotencyKey);
    if (existing) {
      return { inserted: false, snapshot: existing };
    }

    const frozen = Object.freeze({ ...snapshot });
    this.snapshots.push(frozen);
    this.snapshotByIdempotencyKey.set(frozen.idempotencyKey, frozen);
    this.persistSnapshots();

    if (this.getSupabaseConfig()) {
      this.trackAsyncWrite(
        this.supabaseWrite(
          "prediction_snapshots",
          {
            id: frozen.id,
            idempotency_key: frozen.idempotencyKey,
            model_version: frozen.modelVersion,
            version_number: frozen.versionNumber,
            symbol: frozen.symbol,
            name: frozen.name,
            sector: frozen.sector,
            session_date_ist: frozen.sessionDateIst,
            slot_time_ist: frozen.slotTimeIst,
            trigger_type: frozen.triggerType,
            generated_at: frozen.generatedAt,
            horizon_minutes: frozen.horizonMinutes,
            horizon_start_at: frozen.horizonStartAt,
            horizon_end_at: frozen.horizonEndAt,
            start_price: frozen.startPrice,
            target_price: frozen.targetPrice,
            expected_range_low: frozen.expectedRangeLow,
            expected_range_high: frozen.expectedRangeHigh,
            projected_path_json: frozen.projectedPath,
            direction: frozen.direction,
            probability_pct: frozen.probabilityPct,
            confidence_score: frozen.confidenceScore,
            strategy_id: frozen.strategyId,
            strategy_name: frozen.strategyName,
            indicators_json: frozen.indicators,
            market_context_json: frozen.marketContext,
            data_source: frozen.dataSource,
            data_timestamp: frozen.dataTimestamp,
            received_at: frozen.receivedAt,
            last_completed_candle_at: frozen.lastCompletedCandleAt,
            delay_ms: frozen.delayMs,
            missing_candle_count: frozen.missingCandleCount,
            live_quote_price: frozen.liveQuotePrice,
            live_quote_timestamp: frozen.liveQuoteTimestamp,
            data_quality_flags: frozen.dataQualityFlags,
            rationale: frozen.rationale,
          },
          "resolution=ignore-duplicates",
          "idempotency_key"
        )
      );
    }

    return { inserted: true, snapshot: frozen };
  }

  /**
   * Records or updates an outcome record ONLY in the separate outcomes table.
   * Once terminal (`CORRECT`, `PARTIALLY_CORRECT`, `INCORRECT`, `EXPIRED`), it is locked.
   */
  recordOutcome(outcome: PredictionOutcomeRecord): PredictionOutcomeRecord {
    const existing = this.outcomes.get(outcome.snapshotId);
    if (existing && existing.completed && existing.status !== "PENDING") {
      return existing;
    }

    this.outcomes.set(outcome.snapshotId, outcome);
    this.persistOutcomes();

    if (this.getSupabaseConfig()) {
      this.trackAsyncWrite(
        this.supabaseWrite(
          "prediction_outcomes",
          {
            snapshot_id: outcome.snapshotId,
            symbol: outcome.symbol,
            session_date_ist: outcome.sessionDateIst,
            slot_time_ist: outcome.slotTimeIst,
            status: outcome.status,
            completed: outcome.completed,
            evaluated_at: outcome.evaluatedAt,
            actual_end_price: outcome.actualEndPrice,
            actual_high_in_horizon: outcome.actualHighInHorizon,
            actual_low_in_horizon: outcome.actualLowInHorizon,
            actual_move_pct: outcome.actualMovePct,
            predicted_move_pct: outcome.predictedMovePct,
            actual_path_json: outcome.actualPath,
            price_error_inr: outcome.priceErrorInr,
            price_error_pct: outcome.priceErrorPct,
            path_mae_pct: outcome.pathMaePct,
            direction_correct: outcome.directionCorrect,
            within_expected_range: outcome.withinExpectedRange,
            brier_score: outcome.brierScore,
            notes: outcome.notes,
          },
          "resolution=merge-duplicates",
          "snapshot_id"
        )
      );
    }

    return outcome;
  }

  logMissedInterval(symbol: string, sessionDateIst: string, slotTimeIst: string, reason: string) {
    const sym = symbol.trim().toUpperCase();
    const id = `${sym}:${sessionDateIst}:${slotTimeIst}`;
    const existing = this.missedSlots.find((m) => m.id === id);
    if (existing) {
      existing.reason = reason;
      this.persistMissed();
      if (this.getSupabaseConfig()) {
        this.trackAsyncWrite(
          this.supabasePatch("prediction_missed_slots", `id=eq.${encodeURIComponent(id)}`, {
            reason,
          })
        );
      }
      return;
    }
    const entry: MissedIntervalLog = {
      id,
      symbol: sym,
      sessionDateIst,
      slotTimeIst,
      reason,
      recordedAt: new Date().toISOString(),
      recovered: false,
      recoveredAt: null,
    };
    this.missedSlots.push(entry);
    this.persistMissed();

    if (this.getSupabaseConfig()) {
      this.trackAsyncWrite(
        this.supabaseWrite(
          "prediction_missed_slots",
          {
            id: entry.id,
            symbol: entry.symbol,
            session_date_ist: entry.sessionDateIst,
            slot_time_ist: entry.slotTimeIst,
            reason: entry.reason,
            recorded_at: entry.recordedAt,
            recovered: false,
          },
          "resolution=merge-duplicates",
          "id"
        )
      );
    }
  }

  markMissedSlotRecovered(id: string): boolean {
    const entry = this.missedSlots.find((m) => m.id === id);
    if (!entry) return false;
    entry.recovered = true;
    entry.recoveredAt = new Date().toISOString();
    this.persistMissed();

    if (this.getSupabaseConfig()) {
      this.trackAsyncWrite(
        this.supabasePatch("prediction_missed_slots", `id=eq.${encodeURIComponent(id)}`, {
          recovered: true,
          recovered_at: entry.recoveredAt,
        })
      );
    }
    return true;
  }

  getMissedIntervals(symbol?: string, includeRecovered = false): MissedIntervalLog[] {
    const sym = symbol?.trim().toUpperCase();
    return this.missedSlots
      .filter((m) => {
        if (sym && m.symbol !== sym) return false;
        if (!includeRecovered && m.recovered) return false;
        return true;
      })
      .slice(-100)
      .reverse();
  }

  recordJobLog(entry: Omit<SchedulerJobLogEntry, "id" | "createdAt">): SchedulerJobLogEntry {
    const nowIso = new Date().toISOString();
    const full: SchedulerJobLogEntry = {
      ...entry,
      id: `${entry.jobKey}:${entry.attempt}:${Date.now()}`,
      createdAt: nowIso,
    };
    this.jobLogs.unshift(full);
    if (this.jobLogs.length > 500) this.jobLogs.length = 500;
    this.persistJobLogs();

    if (this.getSupabaseConfig()) {
      this.trackAsyncWrite(
        this.supabaseWrite("scheduler_job_logs", {
          id: full.id,
          job_id: full.jobKey,
          job_key: full.jobKey,
          symbol: full.symbol,
          session_date_ist: full.sessionDateIst,
          slot_time_ist: full.slotTimeIst,
          reason: full.triggerType,
          trigger_type: full.triggerType,
          status: full.status,
          attempt: full.attempt,
          model_version: full.modelVersion,
          latency_ms: full.latencyMs,
          error: full.errorMessage,
          error_message: full.errorMessage,
          recorded_at: full.createdAt,
          created_at: full.createdAt,
        })
      );
    }

    return full;
  }

  getJobLogs(limit = 50): SchedulerJobLogEntry[] {
    return this.jobLogs.slice(0, Math.max(1, Math.min(200, limit)));
  }

  getSnapshots(filter?: {
    symbol?: string;
    sessionDateIst?: string;
    triggerType?: string;
  }): PredictionSnapshotRecord[] {
    const sym = filter?.symbol?.trim().toUpperCase();
    return this.snapshots
      .filter((s) => {
        if (sym && s.symbol !== sym) return false;
        if (filter?.sessionDateIst && filter.sessionDateIst !== "ALL" && s.sessionDateIst !== filter.sessionDateIst) {
          return false;
        }
        if (filter?.triggerType && filter.triggerType !== "ALL" && s.triggerType !== filter.triggerType) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.generatedAtMs - b.generatedAtMs);
  }

  getPendingSnapshots(symbol?: string): PredictionSnapshotRecord[] {
    const sym = symbol?.trim().toUpperCase();
    return this.snapshots.filter((s) => {
      if (sym && s.symbol !== sym) return false;
      const out = this.outcomes.get(s.id);
      return !out || !out.completed || out.status === "PENDING";
    });
  }

  getSessionsForSymbol(symbol?: string): string[] {
    const sym = symbol?.trim().toUpperCase();
    const dates = new Set<string>();
    for (const s of this.snapshots) {
      if (!sym || s.symbol === sym) {
        dates.add(s.sessionDateIst);
      }
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }

  getSnapshotsWithOutcomes(filter?: {
    symbol?: string;
    sessionDateIst?: string;
    triggerType?: string;
  }): SnapshotWithOutcome[] {
    const snaps = this.getSnapshots(filter);
    return snaps.map((snapshot) => {
      const existing = this.outcomes.get(snapshot.id);
      if (existing) {
        return { snapshot, outcome: existing };
      }
      const fallbackPending: PredictionOutcomeRecord = {
        snapshotId: snapshot.id,
        symbol: snapshot.symbol,
        sessionDateIst: snapshot.sessionDateIst,
        slotTimeIst: snapshot.slotTimeIst,
        status: "PENDING",
        completed: false,
        evaluatedAt: snapshot.generatedAt,
        actualEndPrice: null,
        actualHighInHorizon: null,
        actualLowInHorizon: null,
        actualMovePct: null,
        predictedMovePct:
          snapshot.startPrice > 0
            ? Math.round(((snapshot.targetPrice - snapshot.startPrice) / snapshot.startPrice) * 10000) / 100
            : 0,
        actualPath: [],
        priceErrorInr: null,
        priceErrorPct: null,
        pathMaePct: null,
        directionCorrect: null,
        withinExpectedRange: null,
        brierScore: null,
        notes: "Awaiting post-generation candles within 15m horizon.",
      };
      return { snapshot, outcome: fallbackPending };
    });
  }
}

export const predictionStore = new ImmutablePredictionStore();
