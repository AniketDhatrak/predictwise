/**
 * Single Source of Truth: Automated 15-Minute NSE Intraday Prediction Scheduler & Causal Outcome Evaluator
 *
 * Phase 0 & Phase 1 Reliability Architecture:
 * - Node scheduler is the SOLE forecasting scheduler (Supabase Edge Function scheduler retired).
 * - Replaces the old 25-symbol cap with `PredictionPriorityQueue` (Watchlist priority 100 >
 *   Missed-slot recovery 80 > Tracked 50), deterministic retry/backoff, quota pacing, and zero silent drops.
 * - Enforces one prediction per symbol per 15m slot via idempotency key (`symbol:date:SCHEDULED_15M:slot`).
 * - Stuck-job watchdog recovers wedged `RUNNING` jobs cleanly; stuck-tick watchdog releases wedged ticks.
 * - Exposes tracked, queued, retrying, failed, stuck-recovered, data-delay, and missed symbols transparently.
 */

import { fetchVerifiedOhlcv } from "./intradayProvider";
import { fetchNseMarketBreadth } from "./mcpClient";
import { fetchVerifiedLiveNews } from "./newsEngine";
import {
  predictionStore,
  type ImmutablePredictionStore,
  type TrackedSymbolEntry,
  type MissedIntervalLog,
  type SchedulerJobLogEntry,
  type StorageBackendMode,
  type StorageHealthReport,
} from "./predictionStore";
import {
  PREDICTION_MODEL_VERSION,
  generateCausal15MinSnapshot,
  evaluateSnapshotOutcome,
  getActiveNse15MinSlot,
  formatIstHHMM,
  type PredictionSnapshotRecord,
  type PredictionOutcomeRecord,
} from "../src/lib/predictionSnapshotEngine";
import {
  PredictionPriorityQueue,
  type QueueSnapshotView,
} from "../src/lib/schedulerQueue";
import {
  analyzeUniversalStock,
  type MarketContextSnapshot,
} from "../src/lib/intradayEngine";
import { detectMarketRegimeFromCandles, getIstDateKey } from "../src/lib/indicators";
import { isNineThirtyMarketScanWindow } from "../src/lib/intradayAlertEngine";

export type SchedulerHealthStatus = "HEALTHY" | "DEGRADED" | "ERROR";

export interface SchedulerStatus {
  running: boolean;
  healthStatus: SchedulerHealthStatus;
  isSingleSourceOfTruth: true;
  modelVersion: string;
  storageBackend: StorageBackendMode;
  storageHealth: StorageHealthReport;
  lastTickAt: string | null;
  lastSlotExecuted: string | null;
  activeMarketSlotIst: string | null;
  trackedSymbolCount: number;
  watchlistSymbolCount: number;
  queuedCount: number;
  missedUnrecoveredCount: number;
  failedJobCount: number;
  stuckJobsRecoveredCount: number;
  consecutiveTickFailures: number;
  maxDataDelayMs: number | null;
  inFlight: boolean;
  lastError: string | null;
  queue: QueueSnapshotView;
  trackedSymbols: TrackedSymbolEntry[];
  missedSlots: MissedIntervalLog[];
  recentJobLogs: SchedulerJobLogEntry[];
}

export interface CaptureSnapshotResult {
  ok: boolean;
  inserted?: boolean;
  snapshot?: PredictionSnapshotRecord;
  outcome?: PredictionOutcomeRecord;
  blockedReason?: string;
}

export interface SchedulerTickSummary {
  activeSlot: string | null;
  evaluatedCount: number;
  enqueuedCount: number;
  processedCount: number;
  succeededCount: number;
  skippedIdempotentCount: number;
  blockedCount: number;
  retriedCount: number;
  failedExhaustedCount: number;
  stuckRecoveredCount: number;
  error: string | null;
}

export interface SchedulerTickDeps {
  nowMs?: number;
  store?: ImmutablePredictionStore;
  queue?: PredictionPriorityQueue;
  maxJobsPerTick?: number;
  stuckJobTimeoutMs?: number;
  fetchMarketContext?: () => Promise<MarketContextSnapshot>;
  captureSnapshot?: (params: {
    symbol: string;
    name?: string;
    sector?: string;
    triggerType: "SCHEDULED_15M" | "ON_DEMAND";
    slotTimeIstOverride?: string;
    marketContext?: MarketContextSnapshot;
  }) => Promise<CaptureSnapshotResult>;
  evaluatePending?: () => Promise<{ evaluated: number; stillPending: number }>;
  updateGlobalState?: boolean;
}

const STUCK_TICK_WATCHDOG_MS = 180_000; // 3 minutes max per tick lock
const STUCK_JOB_WATCHDOG_MS = 90_000; // 90 seconds max per single symbol job

const schedulerQueue = new PredictionPriorityQueue({
  maxJobsPerMinute: 40,
  maxAttempts: 3,
  baseBackoffMs: 1_500,
});

const schedulerState = {
  running: false,
  lastTickAt: null as string | null,
  lastSlotExecuted: null as string | null,
  activeMarketSlotIst: null as string | null,
  inFlight: false,
  inFlightStartedAtMs: null as number | null,
  lastError: null as string | null,
  stuckJobsRecoveredCount: 0,
  consecutiveTickFailures: 0,
  failedJobCount: 0,
  maxDataDelayMs: null as number | null,
};

let tickInterval: ReturnType<typeof setInterval> | null = null;
let nineThirtyScanHandler: ((nowMs: number) => Promise<void>) | null = null;
let tradingAgentsOutcomeHandler: ((nowMs: number) => Promise<void>) | null = null;

export function registerNineThirtyScanHandler(handler: (nowMs: number) => Promise<void>): void {
  nineThirtyScanHandler = handler;
}

export function registerTradingAgentsOutcomeHandler(handler: (nowMs: number) => Promise<void>): void {
  tradingAgentsOutcomeHandler = handler;
}

async function fetchLiveMarketContext(): Promise<MarketContextSnapshot> {
  const [niftyRes, bankRes, vixRes, breadthRes] = await Promise.allSettled([
    fetchVerifiedOhlcv("^NSEI", "1d", "2mo"),
    fetchVerifiedOhlcv("^NSEBANK", "1d", "2mo"),
    fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo"),
    fetchNseMarketBreadth(),
  ]);

  const niftyChangePct =
    niftyRes.status === "fulfilled" && niftyRes.value.quote ? niftyRes.value.quote.changePct : 0;
  const bankNiftyChangePct =
    bankRes.status === "fulfilled" && bankRes.value.quote ? bankRes.value.quote.changePct : 0;
  const vixLevel =
    vixRes.status === "fulfilled" && vixRes.value.quote ? vixRes.value.quote.price : null;

  let adv = 0;
  let dec = 0;
  if (breadthRes.status === "fulfilled" && breadthRes.value.data) {
    const b = breadthRes.value.data as Record<string, unknown>;
    adv = Number(b.advances ?? b.advancers ?? 0) || 0;
    dec = Number(b.declines ?? b.decliners ?? 0) || 0;
  }

  const regime =
    niftyRes.status === "fulfilled" && niftyRes.value.candles.length >= 25
      ? detectMarketRegimeFromCandles(niftyRes.value.candles)
      : "unknown";

  return {
    niftyChangePct,
    bankNiftyChangePct,
    vixLevel,
    breadthAdvancers: adv,
    breadthDecliners: dec,
    regime,
  };
}

/**
 * Generates & persists one immutable snapshot for a single symbol using ONLY verified fully closed candles
 * up to the current timestamp (never future data), recording full provenance timestamps and modelVersion.
 */
export async function captureImmutableSnapshotForSymbol(params: {
  symbol: string;
  name?: string;
  sector?: string;
  triggerType: "SCHEDULED_15M" | "ON_DEMAND";
  slotTimeIstOverride?: string;
  marketContext?: MarketContextSnapshot;
  store?: ImmutablePredictionStore;
}): Promise<CaptureSnapshotResult> {
  const store = params.store ?? predictionStore;
  const sym = params.symbol.trim().toUpperCase();
  const entry = store.registerTrackedSymbol(sym, params.name, params.sector);

  const [ohlcv, marketContext, newsRes] = await Promise.all([
    fetchVerifiedOhlcv(sym, "5m", "5d"),
    params.marketContext ? Promise.resolve(params.marketContext) : fetchLiveMarketContext(),
    fetchVerifiedLiveNews(false).catch(() => null),
  ]);

  const matchedNewsItems = (newsRes?.events ?? [])
    .filter(
      (evt) =>
        evt.directSymbols.includes(sym) ||
        evt.indirectSymbols.includes(sym) ||
        evt.beneficiaries.includes(sym) ||
        evt.negativelyAffected.includes(sym)
    )
    .slice(0, 5)
    .map((evt) => ({
      headline: evt.headline,
      priority: evt.priority,
      expectedDirection: evt.expectedDirection,
      materialityScore: evt.materialityScore,
      publishedAt: evt.publishedAt,
      source: evt.source,
    }));

  if (!ohlcv.candles.length) {
    return {
      ok: false,
      blockedReason: `No verified closed 5m OHLCV candles available for ${sym}.`,
    };
  }

  if (typeof ohlcv.delayMs === "number" && Number.isFinite(ohlcv.delayMs)) {
    schedulerState.maxDataDelayMs =
      schedulerState.maxDataDelayMs === null
        ? ohlcv.delayMs
        : Math.max(schedulerState.maxDataDelayMs, ohlcv.delayMs);
  }

  const lastBar = ohlcv.candles[ohlcv.candles.length - 1];
  const nowMs = Date.now();
  const asOfMs = params.triggerType === "SCHEDULED_15M" ? nowMs : lastBar.timestamp;
  const sessionDateIst = getIstDateKey(asOfMs);
  const slotTimeIst = params.slotTimeIstOverride ?? formatIstHHMM(asOfMs);

  const idempotencyKey =
    params.triggerType === "ON_DEMAND"
      ? `${sym}:${sessionDateIst}:ONDEMAND:${Date.now()}`
      : `${sym}:${sessionDateIst}:SCHEDULED_15M:${slotTimeIst}`;

  if (params.triggerType === "SCHEDULED_15M" && store.hasIdempotencyKey(idempotencyKey)) {
    return { ok: true, inserted: false };
  }

  const isStale = ohlcv.integrity.isStale;

  const analysis = analyzeUniversalStock(
    {
      symbol: sym,
      name: entry.name,
      sector: entry.sector,
      candles: ohlcv.candles,
      isStale: isStale || ohlcv.signalsDisabled,
      isDelayed: ohlcv.isDelayed,
      nowMs: asOfMs,
    },
    marketContext
  );

  const topSignal = analysis.executableSignals[0] ?? analysis.watchingSignals[0] ?? null;
  const versionNumber = store.getNextVersionNumber(sym, sessionDateIst);

  const sessionCandlesForGap = ohlcv.candles.filter(
    (c) => getIstDateKey(c.timestamp) === sessionDateIst
  );
  let sessionMissingBars = 0;
  for (let i = 1; i < sessionCandlesForGap.length; i++) {
    const gap = sessionCandlesForGap[i].timestamp - sessionCandlesForGap[i - 1].timestamp;
    if (gap > 5 * 60_000 * 1.5 && gap < 3 * 3600_000) {
      sessionMissingBars += Math.max(0, Math.round(gap / (5 * 60_000)) - 1);
    }
  }

  const gen = generateCausal15MinSnapshot({
    symbol: sym,
    name: entry.name,
    sector: entry.sector,
    candles: ohlcv.candles,
    marketContext,
    dataSource: ohlcv.source,
    isStale,
    asOfMs,
    versionNumber,
    triggerType: params.triggerType,
    slotTimeIstOverride: slotTimeIst,
    bestStrategyId: topSignal?.strategyId ?? "COMPOSITE_INTRADAY",
    bestStrategyName: topSignal?.strategyName ?? "Multi-Factor Causal OHLCV (15m)",
    extraFlags: [
      ...analysis.flags,
      ...(ohlcv.formingCandleDropped ? ["FORMING_CANDLE_EXCLUDED"] : []),
    ],
    modelVersion: PREDICTION_MODEL_VERSION,
    receivedAt: ohlcv.receivedAt,
    delayMs: ohlcv.delayMs,
    missingCandleCount: sessionMissingBars,
    liveQuotePrice: ohlcv.quote?.price ?? null,
    liveQuoteTimestamp: ohlcv.quote?.quoteTimestamp ?? null,
    enforceClosedCandlesOnly: false, // Already strictly filtered by fetchVerifiedOhlcv
    candleIntervalMs: 5 * 60_000,
    newsItems: matchedNewsItems,
  });

  if (!gen.ok || !gen.snapshot) {
    if (params.triggerType === "SCHEDULED_15M") {
      store.logMissedInterval(sym, sessionDateIst, slotTimeIst, gen.blockedReason ?? "Blocked");
    }
    return { ok: false, blockedReason: gen.blockedReason };
  }

  const saved = store.appendSnapshot(gen.snapshot);
  const outcome = store.recordOutcome(
    evaluateSnapshotOutcome(saved.snapshot, ohlcv.candles, nowMs)
  );

  return {
    ok: true,
    inserted: saved.inserted,
    snapshot: saved.snapshot,
    outcome,
  };
}

/**
 * Strictly causal walk-forward 15-minute pass over verified closed 5m OHLCV candles from
 * the latest trading session. Zero look-ahead.
 */
export async function runCausalSession15mBackfill(
  symbol: string,
  name?: string,
  sector?: string
): Promise<{
  ok: boolean;
  sessionDateIst: string | null;
  createdCount: number;
  evaluatedCount: number;
  message: string;
}> {
  const sym = symbol.trim().toUpperCase();
  const entry = predictionStore.registerTrackedSymbol(sym, name, sector);

  const [ohlcv, marketContext] = await Promise.all([
    fetchVerifiedOhlcv(sym, "5m", "5d"),
    fetchLiveMarketContext(),
  ]);

  if (ohlcv.candles.length < 25) {
    return {
      ok: false,
      sessionDateIst: null,
      createdCount: 0,
      evaluatedCount: 0,
      message: `Insufficient verified closed 5m candles (${ohlcv.candles.length}) for causal session analysis.`,
    };
  }

  const lastCandle = ohlcv.candles[ohlcv.candles.length - 1];
  const latestSessionIst = getIstDateKey(lastCandle.timestamp);

  const sessionCandles = ohlcv.candles.filter(
    (c) => getIstDateKey(c.timestamp) === latestSessionIst
  );

  const slotCandles = sessionCandles.filter((c) => {
    const hhmm = formatIstHHMM(c.timestamp);
    const [h, m] = hhmm.split(":").map(Number);
    const totalMins = h * 60 + m;
    return totalMins >= 9 * 60 + 30 && totalMins <= 15 * 60 + 15 && m % 15 === 0;
  });

  if (slotCandles.length === 0) {
    return {
      ok: false,
      sessionDateIst: latestSessionIst,
      createdCount: 0,
      evaluatedCount: 0,
      message: `No 15-minute aligned verified 5m bars found in session ${latestSessionIst}.`,
    };
  }

  let createdCount = 0;
  let evaluatedCount = 0;
  let skippedExistingCount = 0;
  let lastBlockedReason: string | null = null;
  const nowMs = Date.now();

  let sessionMissingBars = 0;
  for (let i = 1; i < sessionCandles.length; i++) {
    const gap = sessionCandles[i].timestamp - sessionCandles[i - 1].timestamp;
    if (gap > 5 * 60_000 * 1.5 && gap < 3 * 3600_000) {
      sessionMissingBars += Math.max(0, Math.round(gap / (5 * 60_000)) - 1);
    }
  }

  for (const slotBar of slotCandles) {
    const slotTimeIst = formatIstHHMM(slotBar.timestamp);
    const idempotencyKey = `${sym}:${latestSessionIst}:CAUSAL_BACKFILL:${slotTimeIst}`;
    if (predictionStore.hasIdempotencyKey(idempotencyKey)) {
      skippedExistingCount++;
      continue;
    }

    const causalSlice = ohlcv.candles.filter((c) => c.timestamp <= slotBar.timestamp);
    if (causalSlice.length < 15) continue;

    const analysis = analyzeUniversalStock(
      {
        symbol: sym,
        name: entry.name,
        sector: entry.sector,
        candles: causalSlice,
        isStale: false,
        isDelayed: ohlcv.isDelayed,
        nowMs: slotBar.timestamp,
      },
      marketContext
    );

    const topSignal = analysis.executableSignals[0] ?? analysis.watchingSignals[0] ?? null;
    const versionNumber = predictionStore.getNextVersionNumber(sym, latestSessionIst);

    const gen = generateCausal15MinSnapshot({
      symbol: sym,
      name: entry.name,
      sector: entry.sector,
      candles: causalSlice,
      marketContext,
      dataSource: ohlcv.source,
      isStale: false,
      asOfMs: slotBar.timestamp,
      versionNumber,
      triggerType: "CAUSAL_BACKFILL",
      slotTimeIstOverride: slotTimeIst,
      bestStrategyId: topSignal?.strategyId ?? "COMPOSITE_INTRADAY",
      bestStrategyName: topSignal?.strategyName ?? "Multi-Factor Causal OHLCV (15m)",
      extraFlags: analysis.flags,
      modelVersion: PREDICTION_MODEL_VERSION,
      receivedAt: ohlcv.receivedAt,
      delayMs: ohlcv.delayMs,
      missingCandleCount: sessionMissingBars,
      liveQuotePrice: slotBar.close,
      liveQuoteTimestamp: new Date(slotBar.timestamp).toISOString(),
      enforceClosedCandlesOnly: false,
    });

    if (!gen.ok || !gen.snapshot) {
      lastBlockedReason = gen.blockedReason ?? "Blocked by data quality gate";
      continue;
    }

    const saved = predictionStore.appendSnapshot(gen.snapshot);
    if (saved.inserted) {
      createdCount++;
    }

    const outcome = evaluateSnapshotOutcome(saved.snapshot, ohlcv.candles, nowMs);
    predictionStore.recordOutcome(outcome);
    if (outcome.completed) evaluatedCount++;
  }

  if (createdCount === 0 && skippedExistingCount === 0 && lastBlockedReason) {
    return {
      ok: false,
      sessionDateIst: latestSessionIst,
      createdCount: 0,
      evaluatedCount: 0,
      message: lastBlockedReason,
    };
  }

  return {
    ok: true,
    sessionDateIst: latestSessionIst,
    createdCount,
    evaluatedCount,
    message:
      createdCount > 0
        ? `Generated ${createdCount} strictly causal 15-minute snapshots for ${sym} on verified session ${latestSessionIst} (${evaluatedCount} evaluated).`
        : `All 15-minute causal snapshots for ${sym} on session ${latestSessionIst} are already persisted (immutable).`,
  };
}

/**
 * Evaluates all PENDING prediction snapshots whose 15-minute horizon has elapsed,
 * strictly using verified actual OHLCV candles from `(generatedAt, horizonEnd]`.
 */
export async function evaluatePendingPredictionOutcomes(symbolFilter?: string): Promise<{
  evaluated: number;
  stillPending: number;
}> {
  const pending = predictionStore.getPendingSnapshots(symbolFilter);
  if (pending.length === 0) return { evaluated: 0, stillPending: 0 };

  const bySymbol = new Map<string, PredictionSnapshotRecord[]>();
  for (const snap of pending) {
    const list = bySymbol.get(snap.symbol) ?? [];
    list.push(snap);
    bySymbol.set(snap.symbol, list);
  }

  let evaluated = 0;
  let stillPending = 0;
  const nowMs = Date.now();

  for (const [sym, snaps] of bySymbol.entries()) {
    try {
      const ohlcv = await fetchVerifiedOhlcv(sym, "5m", "5d");
      for (const snap of snaps) {
        const outcome = evaluateSnapshotOutcome(snap, ohlcv.candles, nowMs);
        predictionStore.recordOutcome(outcome);
        if (outcome.completed) evaluated++;
        else stillPending++;
      }
    } catch {
      stillPending += snaps.length;
    }
  }

  return { evaluated, stillPending };
}

/**
 * Executes a single deterministic scheduler tick.
 * Accepts optional dependency overrides so integration tests can verify the REAL scheduler
 * queue draining, idempotency, retries, missed-slot recovery, and stuck-job watchdog.
 */
export async function runSchedulerTickOnce(deps: SchedulerTickDeps = {}): Promise<SchedulerTickSummary> {
  const nowMs = deps.nowMs ?? Date.now();
  const store = deps.store ?? predictionStore;
  const queue = deps.queue ?? schedulerQueue;
  const maxJobsPerTick = deps.maxJobsPerTick ?? 15;
  const stuckJobTimeoutMs = deps.stuckJobTimeoutMs ?? STUCK_JOB_WATCHDOG_MS;
  const fetchContext = deps.fetchMarketContext ?? fetchLiveMarketContext;
  const captureFn =
    deps.captureSnapshot ??
    ((p) =>
      captureImmutableSnapshotForSymbol({
        ...p,
        store,
      }));
  const evaluateFn = deps.evaluatePending ?? (() => evaluatePendingPredictionOutcomes());
  const updateGlobal = deps.updateGlobalState ?? (deps.store === undefined && deps.queue === undefined);

  const summary: SchedulerTickSummary = {
    activeSlot: null,
    evaluatedCount: 0,
    enqueuedCount: 0,
    processedCount: 0,
    succeededCount: 0,
    skippedIdempotentCount: 0,
    blockedCount: 0,
    retriedCount: 0,
    failedExhaustedCount: 0,
    stuckRecoveredCount: 0,
    error: null,
  };

  if (updateGlobal) {
    schedulerState.lastTickAt = new Date(nowMs).toISOString();
  }

  try {
    // 0. Stuck-job watchdog: recover any jobs wedged in RUNNING beyond timeout
    const recoveredStuck = queue.recoverStuckJobs(stuckJobTimeoutMs, nowMs);
    for (const r of recoveredStuck) {
      summary.stuckRecoveredCount++;
      if (updateGlobal) schedulerState.stuckJobsRecoveredCount++;
      const errMsg = `Stuck job watchdog recovered job after ${Math.round(r.stuckDurationMs / 1000)}s`;
      store.recordJobLog({
        jobKey: r.job.id,
        symbol: r.job.symbol,
        sessionDateIst: r.job.sessionDateIst,
        slotTimeIst: r.job.slotTimeIst,
        triggerType: "STUCK_JOB_WATCHDOG",
        status: r.exhausted ? "FAILED" : "RETRY_SCHEDULED",
        attempt: r.job.attempts,
        modelVersion: PREDICTION_MODEL_VERSION,
        latencyMs: r.stuckDurationMs,
        errorMessage: errMsg,
      });
      if (r.exhausted) {
        summary.failedExhaustedCount++;
        if (updateGlobal) schedulerState.failedJobCount++;
        store.logMissedInterval(r.job.symbol, r.job.sessionDateIst, r.job.slotTimeIst, errMsg);
      }
    }

    const activeSlot = getActiveNse15MinSlot(nowMs);
    const tracked = store.getTrackedSymbols().filter((t) => t.autoSchedule15m);
    const activeSlotLabel = activeSlot ? `${activeSlot.sessionDateIst} ${activeSlot.slotTimeIst} IST` : null;
    summary.activeSlot = activeSlotLabel;

    if (updateGlobal) {
      schedulerState.activeMarketSlotIst = activeSlotLabel;
    }

    // 1. Always evaluate any elapsed pending snapshots first
    const evalRes = await evaluateFn();
    summary.evaluatedCount = evalRes.evaluated;

    // 1b. Phase 9: Mandatory 9:30 AM IST Daily Market Scan (idempotent per NSE trading day)
    if (updateGlobal && nineThirtyScanHandler && isNineThirtyMarketScanWindow(nowMs).inWindow) {
      try {
        await nineThirtyScanHandler(nowMs);
      } catch (err) {
        console.error(
          `[PredictWise Scheduler] 9:30 AM Daily Market Scan failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    // 1c. Phase 2 TradingAgents: Settle elapsed pending multi-agent decisions & append causal lessons
    if (updateGlobal && tradingAgentsOutcomeHandler) {
      try {
        await tradingAgentsOutcomeHandler(nowMs);
      } catch (err) {
        console.error(
          `[PredictWise Scheduler] TradingAgents outcome settlement failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    // 2. During NSE market hours (09:15–15:15 IST), enqueue ALL tracked symbols (watchlist first)
    //    plus unrecovered missed slots from today's session — zero silent drops!
    if (activeSlot) {
      for (const symEntry of tracked) {
        const key = `${symEntry.symbol}:${activeSlot.sessionDateIst}:SCHEDULED_15M:${activeSlot.slotTimeIst}`;
        if (store.hasIdempotencyKey(key)) continue;
        const { enqueued } = queue.enqueue({
          symbol: symEntry.symbol,
          name: symEntry.name,
          sector: symEntry.sector,
          sessionDateIst: activeSlot.sessionDateIst,
          slotTimeIst: activeSlot.slotTimeIst,
          isWatchlist: symEntry.isWatchlist,
          reason: "SCHEDULED_15M",
          nowMs,
        });
        if (enqueued) summary.enqueuedCount++;
      }

      // Enqueue unrecovered missed slots from today's session for recovery (priority 80)
      const todaysMissed = store
        .getMissedIntervals(undefined, false)
        .filter((m) => m.sessionDateIst === activeSlot.sessionDateIst);
      for (const m of todaysMissed) {
        const key = `${m.symbol}:${m.sessionDateIst}:SCHEDULED_15M:${m.slotTimeIst}`;
        if (store.hasIdempotencyKey(key)) {
          store.markMissedSlotRecovered(m.id);
          continue;
        }
        const entry = tracked.find((t) => t.symbol === m.symbol);
        const { enqueued } = queue.enqueue({
          symbol: m.symbol,
          name: entry?.name ?? m.symbol,
          sector: entry?.sector ?? "NSE",
          sessionDateIst: m.sessionDateIst,
          slotTimeIst: m.slotTimeIst,
          isWatchlist: entry?.isWatchlist ?? false,
          reason: "MISSED_SLOT_RECOVERY",
          nowMs,
        });
        if (enqueued) summary.enqueuedCount++;
      }

      // 3. Drain ready jobs up to quota & per-tick budget
      let drained = 0;
      let sharedContext: MarketContextSnapshot | null = null;
      while (drained < maxJobsPerTick) {
        const claimNowMs = deps.nowMs !== undefined ? nowMs + drained : Date.now();
        const job = queue.claimNextReadyJob(claimNowMs);
        if (!job) break;
        drained++;
        summary.processedCount++;

        const jobStart = Date.now();
        try {
          if (!sharedContext) {
            sharedContext = await fetchContext();
          }

          const res = await captureFn({
            symbol: job.symbol,
            name: job.name,
            sector: job.sector,
            triggerType: "SCHEDULED_15M",
            slotTimeIstOverride: job.slotTimeIst,
            marketContext: sharedContext,
          });

          const latencyMs = Math.max(0, Date.now() - jobStart);
          const finishNowMs = deps.nowMs !== undefined ? claimNowMs + 1 : Date.now();

          if (res.ok) {
            queue.markSucceeded(job.id, latencyMs, finishNowMs);
            if (job.reason === "MISSED_SLOT_RECOVERY") {
              store.markMissedSlotRecovered(
                `${job.symbol}:${job.sessionDateIst}:${job.slotTimeIst}`
              );
            }
            if (res.inserted) {
              summary.succeededCount++;
            } else {
              summary.skippedIdempotentCount++;
            }
            store.recordJobLog({
              jobKey: job.id,
              symbol: job.symbol,
              sessionDateIst: job.sessionDateIst,
              slotTimeIst: job.slotTimeIst,
              triggerType: job.reason,
              status: res.inserted ? "COMPLETED" : "SKIPPED_IDEMPOTENT",
              attempt: job.attempts,
              modelVersion: PREDICTION_MODEL_VERSION,
              latencyMs,
              errorMessage: null,
            });
            if (updateGlobal) {
              schedulerState.lastSlotExecuted = `${job.sessionDateIst} ${job.slotTimeIst} IST`;
            }
          } else {
            // Deterministic gate block (e.g., stale or missing candles) — remove from active retry loop and log missed slot
            queue.markSucceeded(job.id, latencyMs, finishNowMs);
            summary.blockedCount++;
            store.logMissedInterval(
              job.symbol,
              job.sessionDateIst,
              job.slotTimeIst,
              res.blockedReason ?? "Blocked by data integrity gate"
            );
            store.recordJobLog({
              jobKey: job.id,
              symbol: job.symbol,
              sessionDateIst: job.sessionDateIst,
              slotTimeIst: job.slotTimeIst,
              triggerType: job.reason,
              status: "BLOCKED",
              attempt: job.attempts,
              modelVersion: PREDICTION_MODEL_VERSION,
              latencyMs,
              errorMessage: res.blockedReason ?? "Data quality block",
            });
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : "Scheduler fetch failed";
          const latencyMs = Math.max(0, Date.now() - jobStart);
          const failNowMs = deps.nowMs !== undefined ? claimNowMs + 1 : Date.now();
          const failureResult = queue.markFailed(job.id, errMsg, latencyMs, failNowMs);
          store.recordJobLog({
            jobKey: job.id,
            symbol: job.symbol,
            sessionDateIst: job.sessionDateIst,
            slotTimeIst: job.slotTimeIst,
            triggerType: job.reason,
            status: failureResult.exhausted ? "FAILED" : "RETRY_SCHEDULED",
            attempt: job.attempts,
            modelVersion: PREDICTION_MODEL_VERSION,
            latencyMs,
            errorMessage: errMsg,
          });
          if (failureResult.exhausted) {
            summary.failedExhaustedCount++;
            if (updateGlobal) schedulerState.failedJobCount++;
            store.logMissedInterval(
              job.symbol,
              job.sessionDateIst,
              job.slotTimeIst,
              `Failed after ${job.attempts} attempts: ${errMsg}`
            );
          } else {
            summary.retriedCount++;
          }
        }
      }
    }

    if (updateGlobal) {
      schedulerState.lastError = null;
      schedulerState.consecutiveTickFailures = 0;
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    summary.error = errMsg;
    if (updateGlobal) {
      schedulerState.lastError = errMsg;
      schedulerState.consecutiveTickFailures++;
    }
    console.error(`[PredictWise Scheduler] Tick failed: ${errMsg}`);
  }

  return summary;
}

/**
 * Scheduled heartbeat tick (every 30s) with stuck-tick watchdog.
 */
async function runSchedulerTick() {
  const nowMs = Date.now();
  if (schedulerState.inFlight) {
    if (
      schedulerState.inFlightStartedAtMs !== null &&
      nowMs - schedulerState.inFlightStartedAtMs > STUCK_TICK_WATCHDOG_MS
    ) {
      console.error(
        `[PredictWise Scheduler] Stuck-tick watchdog releasing wedged lock after ${Math.round((nowMs - schedulerState.inFlightStartedAtMs) / 1000)}s`
      );
      schedulerState.inFlight = false;
      schedulerState.inFlightStartedAtMs = null;
      schedulerState.lastError = "Stuck scheduler tick watchdog released lock";
    } else {
      return;
    }
  }

  schedulerState.inFlight = true;
  schedulerState.inFlightStartedAtMs = nowMs;
  try {
    await runSchedulerTickOnce({ nowMs, updateGlobalState: true });
  } finally {
    schedulerState.inFlight = false;
    schedulerState.inFlightStartedAtMs = null;
  }
}

export function startPredictionScheduler() {
  if (schedulerState.running) return;
  schedulerState.running = true;
  setTimeout(() => {
    void runSchedulerTick();
  }, 6_000);
  tickInterval = setInterval(() => {
    void runSchedulerTick();
  }, 30_000);
}

export function stopPredictionScheduler() {
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
  schedulerState.running = false;
}

export function getSchedulerStatus(): SchedulerStatus {
  const trackedSymbols = predictionStore.getTrackedSymbols();
  const missedSlots = predictionStore.getMissedIntervals(undefined, false);
  const queueView = schedulerQueue.getSnapshotView(Date.now());
  const storageHealth = predictionStore.getStorageHealth();

  let healthStatus: SchedulerHealthStatus = "HEALTHY";
  if (schedulerState.consecutiveTickFailures >= 3 || storageHealth.healthStatus === "OFFLINE") {
    healthStatus = "ERROR";
  } else if (
    schedulerState.lastError !== null ||
    schedulerState.consecutiveTickFailures > 0 ||
    schedulerState.stuckJobsRecoveredCount > 0 ||
    missedSlots.length > 0 ||
    storageHealth.healthStatus === "DEGRADED"
  ) {
    healthStatus = "DEGRADED";
  }

  return {
    running: schedulerState.running,
    healthStatus,
    isSingleSourceOfTruth: true,
    modelVersion: PREDICTION_MODEL_VERSION,
    storageBackend: storageHealth.mode,
    storageHealth,
    lastTickAt: schedulerState.lastTickAt,
    lastSlotExecuted: schedulerState.lastSlotExecuted,
    activeMarketSlotIst: schedulerState.activeMarketSlotIst,
    trackedSymbolCount: trackedSymbols.length,
    watchlistSymbolCount: trackedSymbols.filter((t) => t.isWatchlist).length,
    queuedCount: queueView.queuedCount + queueView.retryingCount + queueView.runningCount,
    missedUnrecoveredCount: missedSlots.length,
    failedJobCount: schedulerState.failedJobCount,
    stuckJobsRecoveredCount: schedulerState.stuckJobsRecoveredCount,
    consecutiveTickFailures: schedulerState.consecutiveTickFailures,
    maxDataDelayMs: schedulerState.maxDataDelayMs,
    inFlight: schedulerState.inFlight,
    lastError: schedulerState.lastError,
    queue: queueView,
    trackedSymbols,
    missedSlots: missedSlots.slice(0, 50),
    recentJobLogs: predictionStore.getJobLogs(25),
  };
}
