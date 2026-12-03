/**
 * Phase 6 — Historical Outcome-Based Learning, Attribution & Versioned Validation Engine
 *
 * Strictly zero-leakage, statistically disciplined learning system:
 * 1. Persists full 26-field prediction snapshots (never evaluates old predictions using current price alone).
 * 2. Evaluates each prediction strictly against chronological FUTURE OHLCV candles after predictionTimestamp,
 *    computing all 12 metrics: directionCorrect, targetReached, stopLossReached (conservative SL-before-T1 tie-break),
 *    MFE%, MAE%, actualMovePct, predictedVsActualDiffPct, pricePathErrorPct, timeToTargetMins,
 *    timeToInvalidationMins, riskRewardOutcomeR, and expiredWithoutResolution.
 * 3. Computes 13-dimension accuracy attribution (Stock, Pattern, Technical Setup, Strategy, AI Model,
 *    Time of Day, Market Regime, Probability Range, News Type, Sector, BUY, SHORT, SIDEWAYS) with 95% Wilson CIs.
 * 4. Runs strict chronological Train (65%) vs Validation (35%) learning cycles (Platt calibration + bounded
 *    L2 analyst/pattern weight optimization) with hard minimum sample guardrail (N >= 30) and Champion-vs-Challenger
 *    version gating: if the candidate performs worse on held-out chronological validation, it is REJECTED and
 *    never auto-deployed.
 */

import type { OHLCVCandle } from "./indicators";
import { computeWilsonConfidenceInterval } from "./phase5Engine";
import {
  DEFAULT_ANALYST_WEIGHTS,
  type AnalystWeightConfig,
  type AnalystStance,
  type RiskVerdictLabel,
} from "./multiAiConsensusEngine";

export type LearningDirection = "BUY" | "SHORT" | "SIDEWAYS";
export type IstTimeBucket =
  | "09:15-10:15 (Open)"
  | "10:15-12:00 (Mid-Morning)"
  | "12:00-14:00 (Midday)"
  | "14:00-15:15 (Closing)"
  | "OFF_HOURS";

export interface LearningPredictionRecord {
  id: string;
  symbol: string;
  sector: string;
  predictionTimestamp: string;
  predictionTimestampMs: number;
  sessionTimeBucket: IstTimeBucket;
  priceAtPrediction: number;
  dataSnapshot: {
    vwap: number | null;
    atr14: number | null;
    relativeVolume: number | null;
  };
  indicators: {
    rsi14: number | null;
    adx14: number | null;
    ema9: number | null;
    ema20: number | null;
    macdHist: number | null;
  };
  pattern: string;
  patternStage: "CONFIRMED" | "FORMING" | "FAILED" | "COMPLETED" | "NONE";
  technicalSetup: string;
  strategyId: string;
  predictedDirection: LearningDirection;
  probabilityPct: number; // 0-100
  expectedRange: { low: number; high: number };
  entry: number;
  stopLoss: number;
  target1: number;
  target2: number;
  riskReward: number;
  newsCatalyst: string;
  newsType: string;
  aiModelOutputs: {
    technicalAi: AnalystStance;
    newsAi: AnalystStance;
    marketAi: AnalystStance;
    patternAi: AnalystStance;
    riskAi: RiskVerdictLabel;
  };
  modelDisagreementPct: number; // 0-100 (100 - agreementPct)
  finalPrediction: string;
  modelVersion: string;
  strategyVersion: string;
  marketRegime: string;
  outcomeHorizonMins: number;
  dataSource: string;
  dataQuality: "VERIFIED_OHLCV" | "STALE_OR_DELAYED" | "INSUFFICIENT_DATA";
  status: "PENDING" | "EVALUATED" | "EXPIRED";
  outcome: EvaluatedLearningOutcome | null;
}

export interface EvaluatedLearningOutcome {
  evaluatedAt: string;
  candlesInspected: number;
  directionCorrect: boolean;
  targetReached: "NONE" | "TARGET_1" | "TARGET_2";
  stopLossReached: boolean;
  mfePct: number;
  maePct: number;
  actualMovePct: number;
  predictedMovePct: number;
  predictedVsActualDiffPct: number;
  pricePathErrorPct: number;
  timeToTargetMins: number | null;
  timeToInvalidationMins: number | null;
  riskRewardOutcomeR: number;
  expiredWithoutResolution: boolean;
  endPrice: number;
}

export interface AccuracyBucketStats {
  key: string;
  sampleSize: number;
  wins: number;
  accuracyPct: number;
  wilsonLowerPct: number;
  wilsonUpperPct: number;
  brierScore: number | null;
  avgRealizedR: number;
  avgMfePct: number;
  avgMaePct: number;
  isReliable: boolean; // sampleSize >= 15
  statusLabel: "VALIDATED" | "LOW_SAMPLE_EXPERIMENTAL" | "UNBACKTESTED";
}

export interface MultiDimensionalAccuracyReport {
  totalPredictions: number;
  evaluatedCount: number;
  pendingCount: number;
  overall: AccuracyBucketStats;
  byStock: AccuracyBucketStats[];
  byPattern: AccuracyBucketStats[];
  byTechnicalSetup: AccuracyBucketStats[];
  byStrategy: AccuracyBucketStats[];
  byAiModel: AccuracyBucketStats[];
  byTimeOfDay: AccuracyBucketStats[];
  byMarketRegime: AccuracyBucketStats[];
  byProbabilityRange: AccuracyBucketStats[];
  byNewsType: AccuracyBucketStats[];
  bySector: AccuracyBucketStats[];
  byDirection: {
    BUY: AccuracyBucketStats;
    SHORT: AccuracyBucketStats;
    SIDEWAYS: AccuracyBucketStats;
  };
}

export interface LearnedCalibrationState {
  activeModelVersion: string;
  strategyVersion: string;
  updatedAt: string;
  analystWeights: AnalystWeightConfig;
  plattA: number; // logit calibration slope (default 1.0)
  plattB: number; // logit calibration intercept (default 0.0)
  patternReliabilityMap: Record<string, { sampleSize: number; winRatePct: number; weightMultiplier: number }>;
  timeOfDayBiasMap: Record<string, { sampleSize: number; winRatePct: number; cautionFlag: boolean }>;
  minRecommendedRR: number;
}

export interface ModelVersionAuditEntry {
  version: string;
  testedAt: string;
  trainSamples: number;
  validationSamples: number;
  trainWindowEndIso: string | null;
  validationWindowStartIso: string | null;
  championValBrier: number;
  candidateValBrier: number;
  championValAccuracyPct: number;
  candidateValAccuracyPct: number;
  championValAvgR: number;
  candidateValAvgR: number;
  promoted: boolean;
  status: "PROMOTED_NEW_CHAMPION" | "REJECTED_WORSE_THAN_CHAMPION" | "INSUFFICIENT_SAMPLE_NO_UPDATE";
  reason: string;
}

export const INITIAL_LEARNING_STATE: LearnedCalibrationState = {
  activeModelVersion: "pw-learn-v1.0.0",
  strategyVersion: "pw-strat-v1.0.0",
  updatedAt: new Date(0).toISOString(),
  analystWeights: { ...DEFAULT_ANALYST_WEIGHTS },
  plattA: 1.0,
  plattB: 0.0,
  patternReliabilityMap: {},
  timeOfDayBiasMap: {},
  minRecommendedRR: 1.5,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function classifyIstTimeBucket(timestampMs: number): IstTimeBucket {
  const ist = new Date(timestampMs + 5.5 * 3600_000);
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (mins >= 9 * 60 + 15 && mins < 10 * 60 + 15) return "09:15-10:15 (Open)";
  if (mins >= 10 * 60 + 15 && mins < 12 * 60) return "10:15-12:00 (Mid-Morning)";
  if (mins >= 12 * 60 && mins < 14 * 60) return "12:00-14:00 (Midday)";
  if (mins >= 14 * 60 && mins <= 15 * 60 + 30) return "14:00-15:15 (Closing)";
  return "OFF_HOURS";
}

function probRangeBucket(probPct: number): string {
  if (probPct < 45) return "< 45%";
  if (probPct < 55) return "45% – 55%";
  if (probPct < 65) return "55% – 65%";
  if (probPct < 75) return "65% – 75%";
  return "75%+";
}

// ---------------------------------------------------------------------------
// 1. Strictly Causal Future-Candle Outcome Evaluation (Zero Look-Ahead)
// ---------------------------------------------------------------------------

export function evaluatePredictionAgainstFutureCandles(
  record: LearningPredictionRecord,
  allCandles: OHLCVCandle[],
  nowMs = Date.now()
): EvaluatedLearningOutcome | null {
  const startMs = record.predictionTimestampMs;
  const horizonEndMs = startMs + Math.max(15, record.outcomeHorizonMins) * 60_000;

  // STRICT CAUSALITY: only inspect candles strictly AFTER predictionTimestamp and within horizon
  const futureCandles = allCandles
    .filter((c) => c.timestamp > startMs && c.timestamp <= horizonEndMs)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (futureCandles.length === 0) return null;

  const entry = record.entry > 0 ? record.entry : record.priceAtPrediction;
  const riskDist = Math.max(0.01, Math.abs(entry - record.stopLoss));
  const isBuy = record.predictedDirection === "BUY";
  const isShort = record.predictedDirection === "SHORT";
  const isSideways = record.predictedDirection === "SIDEWAYS";

  let maxFav = 0;
  let maxAdv = 0;
  let stopLossReached = false;
  let targetReached: EvaluatedLearningOutcome["targetReached"] = "NONE";
  let timeToTargetMins: number | null = null;
  let timeToInvalidationMins: number | null = null;
  let resolved = false;
  let realizedR = 0;

  // Expected midpoint price for path-error comparison
  const expectedMid = (record.expectedRange.low + record.expectedRange.high) / 2;
  let pathErrSum = 0;

  for (let i = 0; i < futureCandles.length; i++) {
    const c = futureCandles[i];
    const elapsedMins = Math.max(1, Math.round((c.timestamp - startMs) / 60_000));
    const frac = (i + 1) / futureCandles.length;
    const expectedStepPx = entry + (expectedMid - entry) * frac;
    pathErrSum += entry > 0 ? (Math.abs(c.close - expectedStepPx) / entry) * 100 : 0;

    if (isBuy) {
      const favPct = ((c.high - entry) / entry) * 100;
      const advPct = ((entry - c.low) / entry) * 100;
      maxFav = Math.max(maxFav, favPct);
      maxAdv = Math.max(maxAdv, advPct);

      if (!resolved) {
        const hitSL = c.low <= record.stopLoss;
        const hitT1 = c.high >= record.target1;
        const hitT2 = c.high >= record.target2;
        // STRICT CONSERVATIVE RULE: if both SL and Target hit in same bar -> SL wins!
        if (hitSL) {
          stopLossReached = true;
          timeToInvalidationMins = elapsedMins;
          realizedR = -1.0;
          resolved = true;
        } else if (hitT2) {
          targetReached = "TARGET_2";
          timeToTargetMins = elapsedMins;
          realizedR = round2((record.target2 - entry) / riskDist);
          resolved = true;
        } else if (hitT1) {
          targetReached = "TARGET_1";
          timeToTargetMins = elapsedMins;
          realizedR = round2((record.target1 - entry) / riskDist);
          resolved = true;
        }
      }
    } else if (isShort) {
      const favPct = ((entry - c.low) / entry) * 100;
      const advPct = ((c.high - entry) / entry) * 100;
      maxFav = Math.max(maxFav, favPct);
      maxAdv = Math.max(maxAdv, advPct);

      if (!resolved) {
        const hitSL = c.high >= record.stopLoss;
        const hitT1 = c.low <= record.target1;
        const hitT2 = c.low <= record.target2;
        if (hitSL) {
          stopLossReached = true;
          timeToInvalidationMins = elapsedMins;
          realizedR = -1.0;
          resolved = true;
        } else if (hitT2) {
          targetReached = "TARGET_2";
          timeToTargetMins = elapsedMins;
          realizedR = round2((entry - record.target2) / riskDist);
          resolved = true;
        } else if (hitT1) {
          targetReached = "TARGET_1";
          timeToTargetMins = elapsedMins;
          realizedR = round2((entry - record.target1) / riskDist);
          resolved = true;
        }
      }
    } else {
      // SIDEWAYS: favorable = staying inside expectedRange, adverse = breaking outside
      const devPct = (Math.abs(c.close - entry) / entry) * 100;
      maxAdv = Math.max(maxAdv, devPct);
    }
  }

  const lastBar = futureCandles[futureCandles.length - 1];
  const horizonComplete = nowMs >= horizonEndMs || lastBar.timestamp >= horizonEndMs - 5 * 60_000;
  if (!resolved && !horizonComplete) {
    // Still actively open within horizon
    return null;
  }

  const endPrice = lastBar.close;
  const actualMovePct = entry > 0 ? round2(((endPrice - entry) / entry) * 100) : 0;
  const predictedMovePct =
    entry > 0
      ? round2(
          isBuy
            ? ((record.target1 - entry) / entry) * 100
            : isShort
              ? ((record.target1 - entry) / entry) * 100
              : 0
        )
      : 0;

  if (!resolved) {
    realizedR = isBuy
      ? round2((endPrice - entry) / riskDist)
      : isShort
        ? round2((entry - endPrice) / riskDist)
        : 0;
  }

  const directionCorrect = isBuy
    ? targetReached !== "NONE" || (!stopLossReached && actualMovePct > 0.15)
    : isShort
      ? targetReached !== "NONE" || (!stopLossReached && actualMovePct < -0.15)
      : isSideways
        ? endPrice >= record.expectedRange.low && endPrice <= record.expectedRange.high
        : false;

  return {
    evaluatedAt: new Date(nowMs).toISOString(),
    candlesInspected: futureCandles.length,
    directionCorrect,
    targetReached,
    stopLossReached,
    mfePct: round2(maxFav),
    maePct: round2(maxAdv),
    actualMovePct,
    predictedMovePct,
    predictedVsActualDiffPct: round2(actualMovePct - predictedMovePct),
    pricePathErrorPct: round2(pathErrSum / futureCandles.length),
    timeToTargetMins,
    timeToInvalidationMins,
    riskRewardOutcomeR: round2(realizedR),
    expiredWithoutResolution: !resolved,
    endPrice: round2(endPrice),
  };
}

// ---------------------------------------------------------------------------
// 2. 13-Dimension Accuracy Attribution Matrix
// ---------------------------------------------------------------------------

function summarizeBucket(
  key: string,
  items: Array<{ win: boolean; probPct: number; realizedR: number; mfePct: number; maePct: number }>
): AccuracyBucketStats {
  const n = items.length;
  if (n === 0) {
    return {
      key,
      sampleSize: 0,
      wins: 0,
      accuracyPct: 0,
      wilsonLowerPct: 0,
      wilsonUpperPct: 0,
      brierScore: null,
      avgRealizedR: 0,
      avgMfePct: 0,
      avgMaePct: 0,
      isReliable: false,
      statusLabel: "UNBACKTESTED",
    };
  }
  const wins = items.filter((i) => i.win).length;
  const wilson = computeWilsonConfidenceInterval(wins, n);
  const brier =
    items.reduce((sum, i) => {
      const p = clamp(i.probPct / 100, 0.01, 0.99);
      const y = i.win ? 1 : 0;
      return sum + (p - y) ** 2;
    }, 0) / n;

  return {
    key,
    sampleSize: n,
    wins,
    accuracyPct: round2((wins / n) * 100),
    wilsonLowerPct: round2(wilson.ciLowPct ?? 0),
    wilsonUpperPct: round2(wilson.ciHighPct ?? 0),
    brierScore: round4(brier),
    avgRealizedR: round2(items.reduce((s, i) => s + i.realizedR, 0) / n),
    avgMfePct: round2(items.reduce((s, i) => s + i.mfePct, 0) / n),
    avgMaePct: round2(items.reduce((s, i) => s + i.maePct, 0) / n),
    isReliable: n >= 15,
    statusLabel: n >= 15 ? "VALIDATED" : "LOW_SAMPLE_EXPERIMENTAL",
  };
}

function groupByDimension(
  evaluated: LearningPredictionRecord[],
  keyFn: (r: LearningPredictionRecord) => string
): AccuracyBucketStats[] {
  const map = new Map<
    string,
    Array<{ win: boolean; probPct: number; realizedR: number; mfePct: number; maePct: number }>
  >();

  for (const rec of evaluated) {
    if (!rec.outcome) continue;
    const k = keyFn(rec) || "Unknown";
    const arr = map.get(k) ?? [];
    arr.push({
      win: rec.outcome.directionCorrect,
      probPct: rec.probabilityPct,
      realizedR: rec.outcome.riskRewardOutcomeR,
      mfePct: rec.outcome.mfePct,
      maePct: rec.outcome.maePct,
    });
    map.set(k, arr);
  }

  return Array.from(map.entries())
    .map(([k, rows]) => summarizeBucket(k, rows))
    .sort((a, b) => b.sampleSize - a.sampleSize || b.accuracyPct - a.accuracyPct);
}

export function computeMultiDimensionalAccuracy(
  records: LearningPredictionRecord[]
): MultiDimensionalAccuracyReport {
  const evaluated = records.filter((r) => r.status === "EVALUATED" && r.outcome !== null);
  const toRow = (r: LearningPredictionRecord) => ({
    win: Boolean(r.outcome?.directionCorrect),
    probPct: r.probabilityPct,
    realizedR: r.outcome?.riskRewardOutcomeR ?? 0,
    mfePct: r.outcome?.mfePct ?? 0,
    maePct: r.outcome?.maePct ?? 0,
  });

  // Per-AI-Model attribution: score each analyst when it took a directional stance
  const aiModelDefs: Array<{
    key: string;
    extract: (r: LearningPredictionRecord) => AnalystStance;
  }> = [
    { key: "Technical AI", extract: (r) => r.aiModelOutputs.technicalAi },
    { key: "News AI", extract: (r) => r.aiModelOutputs.newsAi },
    { key: "Market AI", extract: (r) => r.aiModelOutputs.marketAi },
    { key: "Pattern AI", extract: (r) => r.aiModelOutputs.patternAi },
  ];

  const byAiModel: AccuracyBucketStats[] = aiModelDefs.map(({ key, extract }) => {
    const rows: Array<{ win: boolean; probPct: number; realizedR: number; mfePct: number; maePct: number }> = [];
    for (const r of evaluated) {
      if (!r.outcome) continue;
      const st = extract(r);
      if (st !== "BULLISH" && st !== "BEARISH") continue;
      const actualUp = r.outcome.actualMovePct > 0.1;
      const actualDown = r.outcome.actualMovePct < -0.1;
      const analystWin = (st === "BULLISH" && actualUp) || (st === "BEARISH" && actualDown);
      rows.push({
        win: analystWin,
        probPct: r.probabilityPct,
        realizedR: r.outcome.riskRewardOutcomeR,
        mfePct: r.outcome.mfePct,
        maePct: r.outcome.maePct,
      });
    }
    return summarizeBucket(key, rows);
  });

  // Risk AI attribution: how often Risk AI REJECTED a trade that actually hit SL / failed
  const riskRows = evaluated
    .filter((r) => r.aiModelOutputs.riskAi === "REJECTED" && r.outcome)
    .map((r) => ({
      win: Boolean(r.outcome?.stopLossReached || !r.outcome?.directionCorrect),
      probPct: 65,
      realizedR: r.outcome?.stopLossReached ? 1 : -0.5,
      mfePct: r.outcome?.mfePct ?? 0,
      maePct: r.outcome?.maePct ?? 0,
    }));
  byAiModel.push(summarizeBucket("Risk AI (Veto Accuracy)", riskRows));

  return {
    totalPredictions: records.length,
    evaluatedCount: evaluated.length,
    pendingCount: records.filter((r) => r.status === "PENDING").length,
    overall: summarizeBucket("All Evaluated Predictions", evaluated.map(toRow)),
    byStock: groupByDimension(evaluated, (r) => r.symbol),
    byPattern: groupByDimension(evaluated, (r) => r.pattern),
    byTechnicalSetup: groupByDimension(evaluated, (r) => r.technicalSetup),
    byStrategy: groupByDimension(evaluated, (r) => r.strategyId),
    byAiModel,
    byTimeOfDay: groupByDimension(evaluated, (r) => r.sessionTimeBucket),
    byMarketRegime: groupByDimension(evaluated, (r) => r.marketRegime),
    byProbabilityRange: groupByDimension(evaluated, (r) => probRangeBucket(r.probabilityPct)),
    byNewsType: groupByDimension(evaluated, (r) => r.newsType || "No Catalyst"),
    bySector: groupByDimension(evaluated, (r) => r.sector),
    byDirection: {
      BUY: summarizeBucket(
        "BUY",
        evaluated.filter((r) => r.predictedDirection === "BUY").map(toRow)
      ),
      SHORT: summarizeBucket(
        "SHORT",
        evaluated.filter((r) => r.predictedDirection === "SHORT").map(toRow)
      ),
      SIDEWAYS: summarizeBucket(
        "SIDEWAYS",
        evaluated.filter((r) => r.predictedDirection === "SIDEWAYS").map(toRow)
      ),
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Strict Chronological Train / Validation Learning & Champion-Challenger Gate
// ---------------------------------------------------------------------------

function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

function logit(p: number): number {
  const c = clamp(p, 0.02, 0.98);
  return Math.log(c / (1 - c));
}

function applyPlattCalibration(probPct: number, plattA: number, plattB: number): number {
  const z = plattA * logit(probPct / 100) + plattB;
  return clamp(sigmoid(z), 0.05, 0.92);
}

/**
 * Fits L2-regularized Platt scaling (a * logit(p) + b) strictly on training samples.
 */
function fitPlattParameters(
  train: LearningPredictionRecord[]
): { plattA: number; plattB: number } {
  let a = 1.0;
  let b = 0.0;
  const lr = 0.08;
  const l2 = 0.05;

  for (let iter = 0; iter < 120; iter++) {
    let gradA = 0;
    let gradB = 0;
    for (const r of train) {
      const y = r.outcome?.directionCorrect ? 1 : 0;
      const x = logit(r.probabilityPct / 100);
      const pred = sigmoid(a * x + b);
      const err = pred - y;
      gradA += err * x;
      gradB += err;
    }
    gradA = gradA / train.length + l2 * (a - 1.0);
    gradB = gradB / train.length + l2 * b;
    a = clamp(a - lr * gradA, 0.35, 1.65);
    b = clamp(b - lr * gradB, -0.8, 0.8);
  }
  return { plattA: round4(a), plattB: round4(b) };
}

function scoreStateOnValidation(
  val: LearningPredictionRecord[],
  state: LearnedCalibrationState
): { brier: number; accuracyPct: number; avgR: number } {
  if (val.length === 0) return { brier: 1, accuracyPct: 0, avgR: 0 };

  let brierSum = 0;
  let wins = 0;
  let rSum = 0;

  for (const rec of val) {
    if (!rec.outcome) continue;
    const baseCal = applyPlattCalibration(rec.probabilityPct, state.plattA, state.plattB);
    // Blend with learned pattern reliability if available
    const patEntry = state.patternReliabilityMap[rec.pattern];
    const adjProb = patEntry
      ? clamp(baseCal * 0.8 + (patEntry.winRatePct / 100) * 0.2, 0.05, 0.92)
      : baseCal;

    const y = rec.outcome.directionCorrect ? 1 : 0;
    brierSum += (adjProb - y) ** 2;
    if (y === 1) wins++;
    rSum += rec.outcome.riskRewardOutcomeR;
  }

  return {
    brier: round4(brierSum / val.length),
    accuracyPct: round2((wins / val.length) * 100),
    avgR: round2(rSum / val.length),
  };
}

function bumpMinorVersion(ver: string): string {
  const m = ver.match(/^(.+-v)(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return `${ver}.1`;
  return `${m[1]}${m[2]}.${Number(m[3]) + 1}.0`;
}

/**
 * Runs a strictly chronological Train (65%) / Validation (35%) learning update.
 * - Hard guardrail: requires >= 30 evaluated records (never overfits tiny samples!).
 * - Never evaluates on training records.
 * - Never auto-deploys if candidate Brier score on held-out validation is worse than champion.
 */
export function runChronologicalLearningCycle(params: {
  records: LearningPredictionRecord[];
  currentState: LearnedCalibrationState;
  nowMs?: number;
  minTotalSamples?: number;
}): {
  nextState: LearnedCalibrationState;
  auditEntry: ModelVersionAuditEntry;
} {
  const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
  const minSamples = params.minTotalSamples ?? 30;
  const evaluated = params.records
    .filter((r) => r.status === "EVALUATED" && r.outcome !== null)
    .sort((a, b) => a.predictionTimestampMs - b.predictionTimestampMs);

  const candidateVersion = bumpMinorVersion(params.currentState.activeModelVersion);

  if (evaluated.length < minSamples) {
    const auditEntry: ModelVersionAuditEntry = {
      version: candidateVersion,
      testedAt: nowIso,
      trainSamples: 0,
      validationSamples: 0,
      trainWindowEndIso: null,
      validationWindowStartIso: null,
      championValBrier: 0,
      candidateValBrier: 0,
      championValAccuracyPct: 0,
      candidateValAccuracyPct: 0,
      championValAvgR: 0,
      candidateValAvgR: 0,
      promoted: false,
      status: "INSUFFICIENT_SAMPLE_NO_UPDATE",
      reason: `Blocked anti-overfitting gate: only ${evaluated.length}/${minSamples} evaluated out-of-sample predictions exist. Confidence and weights remain unchanged.`,
    };
    return { nextState: params.currentState, auditEntry };
  }

  // Strict chronological 65% train / 35% held-out validation split (ZERO leakage!)
  const splitIdx = Math.floor(evaluated.length * 0.65);
  const train = evaluated.slice(0, splitIdx);
  const val = evaluated.slice(splitIdx);

  // Fit Platt calibration parameters strictly on TRAIN
  const { plattA, plattB } = fitPlattParameters(train);

  // Learn bounded analyst weights strictly from TRAIN attribution
  const trainAttr = computeMultiDimensionalAccuracy(train);
  const analystMap = new Map(trainAttr.byAiModel.map((b) => [b.key, b]));
  const rawW = (key: string, prior: number) => {
    const b = analystMap.get(key);
    if (!b || b.sampleSize < 8) return prior;
    // Smooth shrinkage toward prior to prevent overfitting
    const empEdge = clamp((b.accuracyPct - 35) / 40, 0.35, 1.45);
    return prior * 0.5 + prior * empEdge * 0.5;
  };
  const wTech = rawW("Technical AI", DEFAULT_ANALYST_WEIGHTS.technical);
  const wNews = rawW("News AI", DEFAULT_ANALYST_WEIGHTS.news);
  const wMkt = rawW("Market AI", DEFAULT_ANALYST_WEIGHTS.market);
  const wPat = rawW("Pattern AI", DEFAULT_ANALYST_WEIGHTS.pattern);
  const wTotal = wTech + wNews + wMkt + wPat;

  const patternReliabilityMap: LearnedCalibrationState["patternReliabilityMap"] = {};
  for (const pat of trainAttr.byPattern) {
    if (pat.sampleSize >= 5) {
      patternReliabilityMap[pat.key] = {
        sampleSize: pat.sampleSize,
        winRatePct: pat.accuracyPct,
        weightMultiplier: round2(clamp(pat.accuracyPct / 52, 0.55, 1.35)),
      };
    }
  }

  const timeOfDayBiasMap: LearnedCalibrationState["timeOfDayBiasMap"] = {};
  for (const tod of trainAttr.byTimeOfDay) {
    if (tod.sampleSize >= 5) {
      timeOfDayBiasMap[tod.key] = {
        sampleSize: tod.sampleSize,
        winRatePct: tod.accuracyPct,
        cautionFlag: tod.accuracyPct < 45 || tod.avgRealizedR < 0,
      };
    }
  }

  const candidateState: LearnedCalibrationState = {
    activeModelVersion: candidateVersion,
    strategyVersion: params.currentState.strategyVersion,
    updatedAt: nowIso,
    analystWeights: {
      technical: round4(wTech / wTotal),
      news: round4(wNews / wTotal),
      market: round4(wMkt / wTotal),
      pattern: round4(wPat / wTotal),
      riskPenaltyMultiplier: 1.0,
      source: "HISTORICALLY_CALIBRATED",
      sampleSize: evaluated.length,
    },
    plattA,
    plattB,
    patternReliabilityMap,
    timeOfDayBiasMap,
    minRecommendedRR: trainAttr.overall.avgRealizedR < 0 ? 1.8 : 1.5,
  };

  // Evaluate BOTH Champion and Candidate strictly on held-out chronological VALIDATION set
  const champScore = scoreStateOnValidation(val, params.currentState);
  const candScore = scoreStateOnValidation(val, candidateState);

  // Strict promotion gate: Candidate MUST improve Brier score by >= 0.002 on held-out validation
  const promoted = candScore.brier < champScore.brier - 0.002;

  const auditEntry: ModelVersionAuditEntry = {
    version: candidateVersion,
    testedAt: nowIso,
    trainSamples: train.length,
    validationSamples: val.length,
    trainWindowEndIso: train[train.length - 1]?.predictionTimestamp ?? null,
    validationWindowStartIso: val[0]?.predictionTimestamp ?? null,
    championValBrier: champScore.brier,
    candidateValBrier: candScore.brier,
    championValAccuracyPct: champScore.accuracyPct,
    candidateValAccuracyPct: candScore.accuracyPct,
    championValAvgR: champScore.avgR,
    candidateValAvgR: candScore.avgR,
    promoted,
    status: promoted ? "PROMOTED_NEW_CHAMPION" : "REJECTED_WORSE_THAN_CHAMPION",
    reason: promoted
      ? `Candidate ${candidateVersion} improved held-out chronological validation Brier score (${champScore.brier.toFixed(4)} → ${candScore.brier.toFixed(4)}) across N=${val.length} future samples and was promoted.`
      : `Candidate ${candidateVersion} did not beat active champion ${params.currentState.activeModelVersion} on held-out validation (${candScore.brier.toFixed(4)} vs ${champScore.brier.toFixed(4)} Brier). Auto-deployment blocked.`,
  };

  return {
    nextState: promoted ? candidateState : params.currentState,
    auditEntry,
  };
}
