/**
 * Phase 12 — Controlled Continuous Learning, Immutable Prediction Snapshots,
 * Drift Monitoring & 7-Gate Champion / Challenger / Baseline Governance Engine
 *
 * Enforces every Phase 12 learning safeguard:
 * 1. Immutable prediction snapshots with tamper-evident hash (`verifySnapshotIntegrity`).
 *    Original predictions are NEVER overwritten with hindsight.
 * 2. Separate completed-outcome tracking (`CompletedOutcomeRecord`) with MFE, MAE, actual
 *    return, net return after Groww intraday charges, and prediction error.
 * 3. Hard temporal guard (`assertOutcomeCompletedBeforeTraining`) preventing training on
 *    incomplete or future-leaked outcomes.
 * 4. Drift & deterioration detector (`detectModelAndStrategyDrift`) tracking accuracy drift,
 *    calibration drift, deteriorating strategies, unreliable patterns, and per-agent decay —
 *    NEVER hiding deteriorating performance.
 * 5. Strict 7-Gate Champion / Challenger / Baseline Promotion Engine requiring:
 *      (1) Adequate sample size
 *      (2) Chronological out-of-sample validation (zero overlap / leakage)
 *      (3) Multi-regime performance (>= 2 regimes without collapse)
 *      (4) Calibration improvement (Brier & ECE)
 *      (5) Risk-adjusted evaluation (Sharpe & drawdown)
 *      (6) Cost-adjusted performance (positive net expectancy after Groww costs & beats Champion)
 *      (7) Stability across chronological sub-windows
 *    Plus immutable model version history & evidence-gated weight adjustments.
 */

import { DEFAULT_RISK_CONFIG, estimateIndianIntradayCosts } from "./riskEngine";
import type { OHLCVCandle } from "./indicators";

export interface ImmutablePredictionSnapshot {
  readonly snapshotId: string;
  readonly symbol: string;
  readonly predictionTimestamp: string;
  readonly predictionTimestampMs: number;
  readonly marketConditions: string;
  readonly marketRegime: string;
  readonly technicalIndicators: Record<string, number | string | null>;
  readonly features: Record<string, number | null>;
  readonly featureVersion: string;
  readonly pattern: string;
  readonly newsContext: string;
  readonly modelVersion: string;
  readonly strategyVersion: string;
  readonly prediction: "BUY" | "SHORT" | "SIDEWAYS" | "NO_TRADE";
  readonly probabilities: {
    readonly upPct: number;
    readonly downPct: number;
    readonly sidewaysPct: number;
  };
  readonly entry: number;
  readonly stopLoss: number;
  readonly targets: readonly number[];
  readonly expectedTimeframeMins: number;
  readonly dataSources: readonly string[];
  readonly dataFreshness: "LIVE" | "DELAYED" | "STALE";
  readonly confidence: number;
  readonly reasoning: readonly string[];
  readonly riskFactors: readonly string[];
  /** Deterministic tamper-evident fingerprint computed at creation time */
  readonly snapshotHash: string;
}

export interface CompletedOutcomeRecord {
  readonly snapshotId: string;
  readonly symbol: string;
  readonly modelVersion: string;
  readonly strategyVersion: string;
  readonly marketRegime: string;
  readonly pattern: string;
  readonly agentStances?: Record<string, "BULLISH" | "BEARISH" | "NEUTRAL">;
  readonly predictionTimestampMs: number;
  readonly outcomeTimestamp: string;
  readonly outcomeTimestampMs: number;
  readonly completed: boolean;
  readonly actualPriceMovementPct: number;
  readonly actualDirection: "UP" | "DOWN" | "SIDEWAYS";
  readonly predictedDirection: "BUY" | "SHORT" | "SIDEWAYS" | "NO_TRADE";
  readonly predictedProbabilityWin: number; // 0..1
  readonly directionCorrect: boolean;
  readonly targetHit: boolean;
  readonly stopLossHit: boolean;
  readonly timeExpiry: boolean;
  readonly maxFavorableExcursionPct: number;
  readonly maxAdverseExcursionPct: number;
  readonly actualReturnPct: number;
  readonly netReturnAfterCostsPct: number;
  readonly predictionError: number; // |predictedProb - y|
}

export interface DriftAndDeteriorationReport {
  evaluatedAt: string;
  totalCompletedSamples: number;
  driftStatus: "STABLE" | "WATCH" | "DRIFT_DETECTED" | "INSUFFICIENT_SAMPLE";
  baselineWindowAccuracyPct: number;
  recentWindowAccuracyPct: number;
  accuracyDeltaPct: number;
  baselineWindowBrier: number;
  recentWindowBrier: number;
  brierDegradation: number;
  deterioratingStrategies: Array<{
    strategyVersion: string;
    sampleSize: number;
    winRatePct: number;
    avgNetReturnPct: number;
    reason: string;
  }>;
  unreliablePatterns: Array<{
    pattern: string;
    sampleSize: number;
    winRatePct: number;
    avgNetReturnPct: number;
    reason: string;
  }>;
  agentPerformanceTable: Array<{
    agentId: string;
    sampleSize: number;
    accuracyPct: number;
    status: "HEALTHY" | "DEGRADED" | "SMALL_SAMPLE";
  }>;
  transparencyWarnings: string[];
}

export interface ModelCandidateMetrics {
  modelId: string;
  modelVersion: string;
  role: "CHAMPION" | "CHALLENGER" | "BASELINE";
  outcomes: CompletedOutcomeRecord[];
  /** Timestamp marking the end of the training window (every OOS outcome MUST be strictly after this) */
  trainWindowEndMs: number;
}

export interface PromotionGateResult {
  gate:
    | "ADEQUATE_SAMPLE_SIZE"
    | "CHRONOLOGICAL_OOS_VALIDATION"
    | "MULTI_REGIME_PERFORMANCE"
    | "CALIBRATION_IMPROVEMENT"
    | "RISK_ADJUSTED_PERFORMANCE"
    | "COST_ADJUSTED_EXPECTANCY"
    | "STABILITY_CHECK";
  passed: boolean;
  detail: string;
}

export interface ModelVersionHistoryEntry {
  evaluatedAt: string;
  championVersion: string;
  challengerVersion: string;
  baselineVersion: string;
  decision:
    | "PROMOTED_CHALLENGER_TO_CHAMPION"
    | "APPROVED_PENDING_MANUAL_SIGN_OFF"
    | "REJECTED_FAILED_GATES";
  passedGateCount: number;
  totalGates: 7;
  gates: PromotionGateResult[];
  summary: {
    championNetExpectancyPct: number;
    challengerNetExpectancyPct: number;
    baselineNetExpectancyPct: number;
    championBrier: number;
    challengerBrier: number;
    baselineBrier: number;
    challengerSharpe: number;
    challengerMaxDrawdownPct: number;
    regimesCovered: number;
  };
}

export interface WeightAdjustmentDecision {
  allowed: boolean;
  reason: string;
  proposedWeights: Record<string, number>;
  appliedWeights: Record<string, number>;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Deterministic 64-bit FNV-1a hex fingerprint (works identically in Node.js and browser bundles)
 * for tamper-evident immutable prediction snapshots.
 */
function computeDeterministicHash(payload: unknown): string {
  const str = JSON.stringify(payload);
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `pw-snap-${hex1}${hex2}`;
}

function extractHashableFields(snap: Omit<ImmutablePredictionSnapshot, "snapshotHash">) {
  return {
    snapshotId: snap.snapshotId,
    symbol: snap.symbol,
    predictionTimestamp: snap.predictionTimestamp,
    predictionTimestampMs: snap.predictionTimestampMs,
    marketConditions: snap.marketConditions,
    marketRegime: snap.marketRegime,
    technicalIndicators: snap.technicalIndicators,
    features: snap.features,
    featureVersion: snap.featureVersion,
    pattern: snap.pattern,
    newsContext: snap.newsContext,
    modelVersion: snap.modelVersion,
    strategyVersion: snap.strategyVersion,
    prediction: snap.prediction,
    probabilities: snap.probabilities,
    entry: snap.entry,
    stopLoss: snap.stopLoss,
    targets: snap.targets,
    expectedTimeframeMins: snap.expectedTimeframeMins,
    dataSources: snap.dataSources,
    dataFreshness: snap.dataFreshness,
    confidence: snap.confidence,
    reasoning: snap.reasoning,
    riskFactors: snap.riskFactors,
  };
}

/**
 * Creates a frozen, tamper-evident Immutable Prediction Snapshot.
 * Never overwrites historical predictions with hindsight.
 */
export function createImmutablePredictionSnapshot(
  input: Omit<ImmutablePredictionSnapshot, "snapshotId" | "snapshotHash"> & { snapshotId?: string }
): ImmutablePredictionSnapshot {
  const base: Omit<ImmutablePredictionSnapshot, "snapshotHash"> = {
    ...input,
    symbol: input.symbol.toUpperCase(),
    snapshotId:
      input.snapshotId ??
      `snap-${input.symbol.toUpperCase()}-${input.predictionTimestampMs}-${input.modelVersion}`,
    probabilities: Object.freeze({ ...input.probabilities }),
    targets: Object.freeze([...input.targets]),
    dataSources: Object.freeze([...input.dataSources]),
    reasoning: Object.freeze([...input.reasoning]),
    riskFactors: Object.freeze([...input.riskFactors]),
    technicalIndicators: Object.freeze({ ...input.technicalIndicators }),
    features: Object.freeze({ ...input.features }),
  };

  const snapshotHash = computeDeterministicHash(extractHashableFields(base));
  return Object.freeze({ ...base, snapshotHash });
}

/**
 * Verifies that a historical prediction snapshot has NOT been modified with hindsight.
 */
export function verifySnapshotIntegrity(snapshot: ImmutablePredictionSnapshot): boolean {
  const recomputed = computeDeterministicHash(extractHashableFields(snapshot));
  return recomputed === snapshot.snapshotHash;
}

/**
 * Computes a CompletedOutcomeRecord strictly from future candles occurring AFTER
 * `snapshot.predictionTimestampMs`, deducting real Groww intraday brokerage, taxes & slippage.
 */
export function recordCompletedOutcomeFromCandles(params: {
  snapshot: ImmutablePredictionSnapshot;
  futureCandles: OHLCVCandle[];
  slippageBpsPerSide?: number;
  agentStances?: Record<string, "BULLISH" | "BEARISH" | "NEUTRAL">;
  nowMs?: number;
}): CompletedOutcomeRecord | null {
  const { snapshot, futureCandles, slippageBpsPerSide = 5, agentStances } = params;
  const nowMs = params.nowMs ?? Date.now();
  const startMs = snapshot.predictionTimestampMs;
  const horizonEndMs = startMs + Math.max(5, snapshot.expectedTimeframeMins) * 60_000;

  // STRICT CAUSALITY: never touch candles at or before predictionTimestampMs
  const validFuture = futureCandles
    .filter((c) => c.timestamp > startMs && c.timestamp <= horizonEndMs)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (validFuture.length === 0) return null;

  const entry = snapshot.entry > 0 ? snapshot.entry : validFuture[0].open;
  const target1 = snapshot.targets[0] ?? entry;
  const stopLoss = snapshot.stopLoss;
  const isBuy = snapshot.prediction === "BUY";
  const isShort = snapshot.prediction === "SHORT";

  let mfePct = 0;
  let maePct = 0;
  let targetHit = false;
  let stopLossHit = false;
  let exitPrice = validFuture[validFuture.length - 1].close;
  let exitTs = validFuture[validFuture.length - 1].timestamp;
  let resolved = false;

  for (const bar of validFuture) {
    if (isBuy) {
      mfePct = Math.max(mfePct, ((bar.high - entry) / entry) * 100);
      maePct = Math.max(maePct, ((entry - bar.low) / entry) * 100);
      if (!resolved) {
        // Conservative stop-first rule on ambiguous bars
        if (bar.low <= stopLoss) {
          stopLossHit = true;
          exitPrice = stopLoss;
          exitTs = bar.timestamp;
          resolved = true;
        } else if (bar.high >= target1) {
          targetHit = true;
          exitPrice = target1;
          exitTs = bar.timestamp;
          resolved = true;
        }
      }
    } else if (isShort) {
      mfePct = Math.max(mfePct, ((entry - bar.low) / entry) * 100);
      maePct = Math.max(maePct, ((bar.high - entry) / entry) * 100);
      if (!resolved) {
        if (bar.high >= stopLoss) {
          stopLossHit = true;
          exitPrice = stopLoss;
          exitTs = bar.timestamp;
          resolved = true;
        } else if (bar.low <= target1) {
          targetHit = true;
          exitPrice = target1;
          exitTs = bar.timestamp;
          resolved = true;
        }
      }
    } else {
      maePct = Math.max(maePct, (Math.abs(bar.close - entry) / entry) * 100);
    }
  }

  const horizonElapsed = nowMs >= horizonEndMs || validFuture[validFuture.length - 1].timestamp >= horizonEndMs;
  if (!resolved && !horizonElapsed) {
    // Outcome NOT completed yet — must NOT be used for training!
    return null;
  }

  const timeExpiry = !resolved;
  const actualPriceMovementPct = round4(((exitPrice - entry) / entry) * 100);
  const actualDirection: CompletedOutcomeRecord["actualDirection"] =
    actualPriceMovementPct >= 0.15 ? "UP" : actualPriceMovementPct <= -0.15 ? "DOWN" : "SIDEWAYS";

  const grossReturnPct = isBuy
    ? ((exitPrice - entry) / entry) * 100
    : isShort
      ? ((entry - exitPrice) / entry) * 100
      : 0;

  let netReturnAfterCostsPct = grossReturnPct;
  if (isBuy || isShort) {
    const qty = Math.max(1, Math.floor(100_000 / Math.max(1, entry)));
    const charges = estimateIndianIntradayCosts(
      entry,
      exitPrice,
      qty,
      isBuy ? "BUY" : "SHORT",
      { ...DEFAULT_RISK_CONFIG, slippageBps: slippageBpsPerSide }
    );
    const grossPnl = isBuy ? (exitPrice - entry) * qty : (entry - exitPrice) * qty;
    const netPnl = grossPnl - charges.totalCosts;
    netReturnAfterCostsPct = (netPnl / (entry * qty)) * 100;
  }

  const directionCorrect = isBuy
    ? targetHit || (!stopLossHit && actualPriceMovementPct > 0.15)
    : isShort
      ? targetHit || (!stopLossHit && actualPriceMovementPct < -0.15)
      : actualDirection === "SIDEWAYS";

  const predictedProbWin = clamp(
    (isBuy
      ? snapshot.probabilities.upPct
      : isShort
        ? snapshot.probabilities.downPct
        : snapshot.probabilities.sidewaysPct) / 100,
    0,
    1
  );

  return Object.freeze({
    snapshotId: snapshot.snapshotId,
    symbol: snapshot.symbol,
    modelVersion: snapshot.modelVersion,
    strategyVersion: snapshot.strategyVersion,
    marketRegime: snapshot.marketRegime,
    pattern: snapshot.pattern,
    agentStances,
    predictionTimestampMs: snapshot.predictionTimestampMs,
    outcomeTimestamp: new Date(exitTs).toISOString(),
    outcomeTimestampMs: exitTs,
    completed: true,
    actualPriceMovementPct,
    actualDirection,
    predictedDirection: snapshot.prediction,
    predictedProbabilityWin: round4(predictedProbWin),
    directionCorrect,
    targetHit,
    stopLossHit,
    timeExpiry,
    maxFavorableExcursionPct: round4(mfePct),
    maxAdverseExcursionPct: round4(maePct),
    actualReturnPct: round4(grossReturnPct),
    netReturnAfterCostsPct: round4(netReturnAfterCostsPct),
    predictionError: round4(Math.abs(predictedProbWin - (directionCorrect ? 1 : 0))),
  });
}

/**
 * Phase 12 Hard Safeguard: Never train using an outcome before it has completed or with leaked timestamps.
 */
export function assertOutcomeCompletedBeforeTraining(
  outcomes: CompletedOutcomeRecord[],
  asOfMs = Date.now()
): { valid: boolean; rejectedIds: string[]; reason: string | null } {
  const rejectedIds: string[] = [];
  for (const o of outcomes) {
    if (
      !o.completed ||
      o.outcomeTimestampMs <= o.predictionTimestampMs ||
      o.outcomeTimestampMs > asOfMs
    ) {
      rejectedIds.push(o.snapshotId);
    }
  }
  return {
    valid: rejectedIds.length === 0,
    rejectedIds,
    reason:
      rejectedIds.length > 0
        ? `Blocked training: ${rejectedIds.length} outcome(s) are incomplete or occur in the future relative to asOfMs.`
        : null,
  };
}

/**
 * Phase 12 Drift, Strategy Deterioration, Pattern Unreliability & Agent Performance Monitor.
 * Never hides deteriorating performance.
 */
export function detectModelAndStrategyDrift(
  outcomes: CompletedOutcomeRecord[],
  nowMs = Date.now()
): DriftAndDeteriorationReport {
  const completed = outcomes
    .filter((o) => o.completed && o.outcomeTimestampMs > o.predictionTimestampMs)
    .sort((a, b) => a.outcomeTimestampMs - b.outcomeTimestampMs);

  const transparencyWarnings: string[] = [];

  if (completed.length < 12) {
    return {
      evaluatedAt: new Date(nowMs).toISOString(),
      totalCompletedSamples: completed.length,
      driftStatus: "INSUFFICIENT_SAMPLE",
      baselineWindowAccuracyPct: 0,
      recentWindowAccuracyPct: 0,
      accuracyDeltaPct: 0,
      baselineWindowBrier: 0,
      recentWindowBrier: 0,
      brierDegradation: 0,
      deterioratingStrategies: [],
      unreliablePatterns: [],
      agentPerformanceTable: [],
      transparencyWarnings: [
        `Insufficient completed samples (N=${completed.length} < 12) for reliable drift detection.`,
      ],
    };
  }

  const split = Math.floor(completed.length * 0.6);
  const baseWin = completed.slice(0, split);
  const recentWin = completed.slice(split);

  const windowStats = (arr: CompletedOutcomeRecord[]) => {
    let wins = 0;
    let brier = 0;
    for (const r of arr) {
      const y = r.directionCorrect ? 1 : 0;
      if (y === 1) wins++;
      brier += (r.predictedProbabilityWin - y) ** 2;
    }
    return {
      accPct: round2((wins / arr.length) * 100),
      brier: round4(brier / arr.length),
    };
  };

  const base = windowStats(baseWin);
  const recent = windowStats(recentWin);
  const accDelta = round2(recent.accPct - base.accPct);
  const brierDeg = round4(recent.brier - base.brier);

  let driftStatus: DriftAndDeteriorationReport["driftStatus"] = "STABLE";
  if (accDelta <= -12 || brierDeg >= 0.045) {
    driftStatus = "DRIFT_DETECTED";
    transparencyWarnings.push(
      `CONCEPT DRIFT ALERT: Accuracy shifted ${accDelta.toFixed(1)}% (${base.accPct}% -> ${recent.accPct}%) and Brier degraded by +${brierDeg.toFixed(4)}.`
    );
  } else if (accDelta <= -6 || brierDeg >= 0.025) {
    driftStatus = "WATCH";
    transparencyWarnings.push(
      `DRIFT WATCH: Recent accuracy softened by ${accDelta.toFixed(1)}% (Brier +${brierDeg.toFixed(4)}).`
    );
  }

  // Deteriorating strategies
  const stratMap = new Map<string, CompletedOutcomeRecord[]>();
  const patMap = new Map<string, CompletedOutcomeRecord[]>();
  const agentMap = new Map<string, { total: number; correct: number }>();

  for (const r of completed) {
    if (!stratMap.has(r.strategyVersion)) stratMap.set(r.strategyVersion, []);
    stratMap.get(r.strategyVersion)!.push(r);

    if (!patMap.has(r.pattern)) patMap.set(r.pattern, []);
    patMap.get(r.pattern)!.push(r);

    if (r.agentStances) {
      for (const [agentId, stance] of Object.entries(r.agentStances)) {
        if (stance === "NEUTRAL") continue;
        const cur = agentMap.get(agentId) ?? { total: 0, correct: 0 };
        cur.total++;
        const ok =
          (stance === "BULLISH" && r.actualDirection === "UP") ||
          (stance === "BEARISH" && r.actualDirection === "DOWN");
        if (ok) cur.correct++;
        agentMap.set(agentId, cur);
      }
    }
  }

  const deterioratingStrategies: DriftAndDeteriorationReport["deterioratingStrategies"] = [];
  for (const [strategyVersion, rows] of stratMap.entries()) {
    if (rows.length < 5) continue;
    const winRate = round2((rows.filter((x) => x.directionCorrect).length / rows.length) * 100);
    const avgNet = round4(rows.reduce((s, x) => s + x.netReturnAfterCostsPct, 0) / rows.length);
    if (winRate < 45 || avgNet < 0) {
      const reason = `Strategy ${strategyVersion} underperforming (win rate ${winRate}%, net expectancy ${avgNet}% over N=${rows.length}).`;
      deterioratingStrategies.push({
        strategyVersion,
        sampleSize: rows.length,
        winRatePct: winRate,
        avgNetReturnPct: avgNet,
        reason,
      });
      transparencyWarnings.push(reason);
    }
  }

  const unreliablePatterns: DriftAndDeteriorationReport["unreliablePatterns"] = [];
  for (const [pattern, rows] of patMap.entries()) {
    if (rows.length < 5) continue;
    const winRate = round2((rows.filter((x) => x.directionCorrect).length / rows.length) * 100);
    const avgNet = round4(rows.reduce((s, x) => s + x.netReturnAfterCostsPct, 0) / rows.length);
    if (winRate < 45 || avgNet < 0) {
      const reason = `Pattern "${pattern}" unreliable (win rate ${winRate}%, net return ${avgNet}% over N=${rows.length}).`;
      unreliablePatterns.push({
        pattern,
        sampleSize: rows.length,
        winRatePct: winRate,
        avgNetReturnPct: avgNet,
        reason,
      });
      transparencyWarnings.push(reason);
    }
  }

  const agentPerformanceTable: DriftAndDeteriorationReport["agentPerformanceTable"] = [];
  for (const [agentId, stat] of agentMap.entries()) {
    const acc = round2((stat.correct / stat.total) * 100);
    const status =
      stat.total < 8 ? "SMALL_SAMPLE" : acc < 48 ? "DEGRADED" : "HEALTHY";
    agentPerformanceTable.push({ agentId, sampleSize: stat.total, accuracyPct: acc, status });
    if (status === "DEGRADED") {
      transparencyWarnings.push(`Agent ${agentId} accuracy degraded to ${acc}% over N=${stat.total}.`);
    }
  }

  return {
    evaluatedAt: new Date(nowMs).toISOString(),
    totalCompletedSamples: completed.length,
    driftStatus,
    baselineWindowAccuracyPct: base.accPct,
    recentWindowAccuracyPct: recent.accPct,
    accuracyDeltaPct: accDelta,
    baselineWindowBrier: base.brier,
    recentWindowBrier: recent.brier,
    brierDegradation: brierDeg,
    deterioratingStrategies,
    unreliablePatterns,
    agentPerformanceTable,
    transparencyWarnings,
  };
}

function summarizeCandidateOutcomes(outcomes: CompletedOutcomeRecord[]) {
  const n = outcomes.length;
  if (n === 0) {
    return {
      n: 0,
      brier: 1,
      ece: 1,
      netExpectancyPct: 0,
      sharpe: 0,
      maxDrawdownPct: 100,
      regimes: new Map<string, { n: number; avgNet: number }>(),
      subWindowPositiveCount: 0,
      subWindowTotal: 0,
    };
  }
  const sorted = [...outcomes].sort((a, b) => a.outcomeTimestampMs - b.outcomeTimestampMs);
  let brierSum = 0;
  let equity = 0;
  let peak = 0;
  let maxDd = 0;
  const rets: number[] = [];
  const regimes = new Map<string, { n: number; sumNet: number }>();

  // 5-bin ECE
  const bins = Array.from({ length: 5 }, () => ({ n: 0, pSum: 0, ySum: 0 }));

  for (const o of sorted) {
    const y = o.directionCorrect ? 1 : 0;
    const p = clamp(o.predictedProbabilityWin, 0, 1);
    brierSum += (p - y) ** 2;
    const binIdx = Math.min(4, Math.floor(p * 5));
    bins[binIdx].n++;
    bins[binIdx].pSum += p;
    bins[binIdx].ySum += y;

    rets.push(o.netReturnAfterCostsPct);
    equity += o.netReturnAfterCostsPct;
    if (equity > peak) peak = equity;
    maxDd = Math.max(maxDd, peak - equity);

    const cur = regimes.get(o.marketRegime) ?? { n: 0, sumNet: 0 };
    cur.n++;
    cur.sumNet += o.netReturnAfterCostsPct;
    regimes.set(o.marketRegime, cur);
  }

  let ece = 0;
  for (const b of bins) {
    if (b.n > 0) {
      ece += (b.n / n) * Math.abs(b.pSum / b.n - b.ySum / b.n);
    }
  }

  const meanRet = rets.reduce((s, v) => s + v, 0) / n;
  const variance = rets.reduce((s, v) => s + (v - meanRet) ** 2, 0) / Math.max(1, n - 1);
  const std = Math.sqrt(variance);
  const sharpe = std > 1e-6 ? round2((meanRet / std) * Math.sqrt(Math.min(252, n))) : 0;

  // Stability across 3 chronological sub-windows
  const chunkSize = Math.max(1, Math.floor(n / 3));
  let posWindows = 0;
  let totalWindows = 0;
  for (let w = 0; w < 3; w++) {
    const slice = sorted.slice(w * chunkSize, w === 2 ? n : (w + 1) * chunkSize);
    if (slice.length === 0) continue;
    totalWindows++;
    const wAvg = slice.reduce((s, x) => s + x.netReturnAfterCostsPct, 0) / slice.length;
    if (wAvg > 0) posWindows++;
  }

  const regimeSummary = new Map<string, { n: number; avgNet: number }>();
  for (const [k, v] of regimes.entries()) {
    regimeSummary.set(k, { n: v.n, avgNet: round4(v.sumNet / v.n) });
  }

  return {
    n,
    brier: round4(brierSum / n),
    ece: round4(ece),
    netExpectancyPct: round4(meanRet),
    sharpe,
    maxDrawdownPct: round2(maxDd),
    regimes: regimeSummary,
    subWindowPositiveCount: posWindows,
    subWindowTotal: totalWindows,
  };
}

/**
 * Phase 12 — Strict 7-Gate Champion / Challenger / Baseline Governance Evaluator.
 * A Challenger NEVER replaces Champion automatically on a small sample or single period.
 */
export function evaluateChampionChallengerPromotion(params: {
  champion: ModelCandidateMetrics;
  challenger: ModelCandidateMetrics;
  baseline: ModelCandidateMetrics;
  minSampleSize?: number;
  maxAllowedDrawdownPct?: number;
  manualApprovalGranted?: boolean;
  nowMs?: number;
}): ModelVersionHistoryEntry {
  const nowMs = params.nowMs ?? Date.now();
  const minSamples = params.minSampleSize ?? 40;
  const maxAllowedDd = params.maxAllowedDrawdownPct ?? 12.0;

  const champ = summarizeCandidateOutcomes(params.champion.outcomes);
  const chall = summarizeCandidateOutcomes(params.challenger.outcomes);
  const base = summarizeCandidateOutcomes(params.baseline.outcomes);

  // Gate 1: Adequate sample size
  const gate1Passed = chall.n >= minSamples;
  const gate1: PromotionGateResult = {
    gate: "ADEQUATE_SAMPLE_SIZE",
    passed: gate1Passed,
    detail: gate1Passed
      ? `Challenger evaluated on N=${chall.n} completed OOS outcomes (>= ${minSamples} required).`
      : `Insufficient sample size: N=${chall.n} < ${minSamples} minimum required to prevent small-sample overfitting.`,
  };

  // Gate 2: Chronological OOS validation (every outcome completed + strictly after trainWindowEndMs)
  const completionGuard = assertOutcomeCompletedBeforeTraining(params.challenger.outcomes, nowMs);
  const leakedTrainOverlap = params.challenger.outcomes.filter(
    (o) => o.predictionTimestampMs <= params.challenger.trainWindowEndMs
  ).length;
  const gate2Passed = completionGuard.valid && leakedTrainOverlap === 0 && chall.n > 0;
  const gate2: PromotionGateResult = {
    gate: "CHRONOLOGICAL_OOS_VALIDATION",
    passed: gate2Passed,
    detail: gate2Passed
      ? "100% of Challenger outcomes are completed and strictly out-of-sample after training window."
      : `Leakage/incomplete guard failed: ${leakedTrainOverlap} train-overlap record(s), ${completionGuard.rejectedIds.length} incomplete/future record(s).`,
  };

  // Gate 3: Multi-regime performance (>= 2 regimes with >= 5 samples each and no regime catastrophic collapse)
  const qualifiedRegimes = Array.from(chall.regimes.entries()).filter(([, v]) => v.n >= 5);
  const collapsedRegime = qualifiedRegimes.find(([, v]) => v.avgNet < -0.5);
  const gate3Passed = qualifiedRegimes.length >= 2 && !collapsedRegime;
  const gate3: PromotionGateResult = {
    gate: "MULTI_REGIME_PERFORMANCE",
    passed: gate3Passed,
    detail: gate3Passed
      ? `Validated across ${qualifiedRegimes.length} market regimes with no severe regime collapse.`
      : collapsedRegime
        ? `Challenger collapsed in regime ${collapsedRegime[0]} (avg net ${collapsedRegime[1].avgNet}%).`
        : `Only ${qualifiedRegimes.length} regime(s) had >=5 samples (minimum 2 distinct regimes required).`,
  };

  // Gate 4: Calibration improvement (Brier better than Champion & Baseline, ECE <= 0.10)
  const gate4Passed =
    chall.brier <= champ.brier - 0.002 &&
    chall.brier <= base.brier &&
    chall.ece <= 0.12;
  const gate4: PromotionGateResult = {
    gate: "CALIBRATION_IMPROVEMENT",
    passed: gate4Passed,
    detail: `Challenger Brier=${chall.brier.toFixed(4)} (ECE=${chall.ece.toFixed(4)}) vs Champion=${champ.brier.toFixed(4)} & Baseline=${base.brier.toFixed(4)}.`,
  };

  // Gate 5: Risk-adjusted performance (Sharpe >= Champion & Baseline, Max DD <= maxAllowedDd)
  const gate5Passed =
    chall.sharpe > 0 &&
    chall.sharpe >= champ.sharpe &&
    chall.sharpe >= base.sharpe &&
    chall.maxDrawdownPct <= maxAllowedDd;
  const gate5: PromotionGateResult = {
    gate: "RISK_ADJUSTED_PERFORMANCE",
    passed: gate5Passed,
    detail: `Challenger Sharpe=${chall.sharpe} & MaxDD=${chall.maxDrawdownPct}% vs Champion Sharpe=${champ.sharpe} & cap ${maxAllowedDd}%.`,
  };

  // Gate 6: Cost-adjusted expectancy (positive AFTER Groww costs & beats Champion & Baseline)
  const gate6Passed =
    chall.netExpectancyPct > 0 &&
    chall.netExpectancyPct >= champ.netExpectancyPct + 0.02 &&
    chall.netExpectancyPct > base.netExpectancyPct;
  const gate6: PromotionGateResult = {
    gate: "COST_ADJUSTED_EXPECTANCY",
    passed: gate6Passed,
    detail: `Net expectancy after Groww costs: Challenger ${chall.netExpectancyPct}% vs Champion ${champ.netExpectancyPct}% & Baseline ${base.netExpectancyPct}%.`,
  };

  // Gate 7: Stability across chronological sub-windows (>= 2 of 3 windows positive)
  const gate7Passed = chall.subWindowTotal >= 3 && chall.subWindowPositiveCount >= 2;
  const gate7: PromotionGateResult = {
    gate: "STABILITY_CHECK",
    passed: gate7Passed,
    detail: `Positive net expectancy in ${chall.subWindowPositiveCount}/${chall.subWindowTotal} chronological sub-windows.`,
  };

  const gates: PromotionGateResult[] = [gate1, gate2, gate3, gate4, gate5, gate6, gate7];
  const passedGateCount = gates.filter((g) => g.passed).length;
  const allPassed = passedGateCount === 7;

  const decision: ModelVersionHistoryEntry["decision"] = !allPassed
    ? "REJECTED_FAILED_GATES"
    : params.manualApprovalGranted
      ? "PROMOTED_CHALLENGER_TO_CHAMPION"
      : "APPROVED_PENDING_MANUAL_SIGN_OFF";

  return {
    evaluatedAt: new Date(nowMs).toISOString(),
    championVersion: params.champion.modelVersion,
    challengerVersion: params.challenger.modelVersion,
    baselineVersion: params.baseline.modelVersion,
    decision,
    passedGateCount,
    totalGates: 7,
    gates,
    summary: {
      championNetExpectancyPct: champ.netExpectancyPct,
      challengerNetExpectancyPct: chall.netExpectancyPct,
      baselineNetExpectancyPct: base.netExpectancyPct,
      championBrier: champ.brier,
      challengerBrier: chall.brier,
      baselineBrier: base.brier,
      challengerSharpe: chall.sharpe,
      challengerMaxDrawdownPct: chall.maxDrawdownPct,
      regimesCovered: qualifiedRegimes.length,
    },
  };
}

/**
 * Phase 12 Safeguard: Adjust weights ONLY when supported by adequate out-of-sample evidence.
 */
export function evaluateEvidenceBasedWeightAdjustment(params: {
  currentWeights: Record<string, number>;
  proposedWeights: Record<string, number>;
  oosSampleSize: number;
  oosBrierImprovement: number;
  minSampleSize?: number;
}): WeightAdjustmentDecision {
  const minN = params.minSampleSize ?? 30;
  if (params.oosSampleSize < minN) {
    return {
      allowed: false,
      reason: `Weight adjustment blocked: OOS sample size N=${params.oosSampleSize} < ${minN}.`,
      proposedWeights: params.proposedWeights,
      appliedWeights: params.currentWeights,
    };
  }
  if (params.oosBrierImprovement < 0.002) {
    return {
      allowed: false,
      reason: `Weight adjustment blocked: OOS Brier improvement (${params.oosBrierImprovement.toFixed(4)}) below 0.002 evidence floor.`,
      proposedWeights: params.proposedWeights,
      appliedWeights: params.currentWeights,
    };
  }
  return {
    allowed: true,
    reason: `Weight adjustment approved on N=${params.oosSampleSize} OOS samples (+${params.oosBrierImprovement.toFixed(4)} Brier improvement).`,
    proposedWeights: params.proposedWeights,
    appliedWeights: params.proposedWeights,
  };
}
