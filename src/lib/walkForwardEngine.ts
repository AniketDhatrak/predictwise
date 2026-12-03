/**
 * Phase 3: Chronological Walk-Forward Backtest & Baseline/Model Validation Engine
 *
 * Guarantees:
 * - Strictly chronological Train (50%) -> Validation (20%) -> Out-of-Sample Test (30%) splits.
 *   Zero random shuffling, zero look-ahead leakage.
 * - Realistic Groww execution model:
 *     * Next-candle open entry (`candles[i + 1].open`) + adverse slippage (default 5 bps/side)
 *     * Conservative stop-before-target tie-break when BOTH SL and Target touch in one candle
 *     * Gap-through-SL fills at adverse bar open (+ slippage)
 *     * Exact Groww intraday brokerage (0.05% capped at ₹20/order) + STT + NSE txn + SEBI + stamp duty + 18% GST
 *     * Strict ₹2,500 capital / ₹50 max risk per trade sizing cap (skips setups that cannot fit cap)
 * - Baselines first:
 *     1. Persistence baseline (continuation of last closed candle direction)
 *     2. EMA Trend baseline (EMA9 > EMA20 long / < short)
 *     3. Current Rule Engine (all 7 deterministic intraday strategies)
 *     4. Regularized L2 Logistic Regression (fitted ONLY on Train split, threshold tuned ONLY on
 *        Validation split, evaluated strictly out-of-sample on Test split)
 * - LightGBM/XGBoost policy: explicitly gated — NOT added unless Logistic Regression first beats
 *   all baselines out-of-sample after Groww costs with N >= 30 resolved test trades.
 * - Auto-disable policy: any strategy with negative out-of-sample net expectancy after costs
 *   is automatically flagged `AUTO_DISABLED` so live scanning blocks it (`NO TRADE`).
 */

import {
  type OHLCVCandle,
  calculateEMA,
  calculateTrueATR,
} from "./indicators";
import {
  DEFAULT_RISK_CONFIG,
  estimateIndianIntradayCosts,
  type RiskConfig,
} from "./riskEngine";
import {
  STRATEGY_META,
  type StrategyId,
  type MarketContextSnapshot,
  extractIntradayFeatures,
  evaluateStrategiesForSymbol,
} from "./intradayEngine";
import { computeTradeOutcomeProbabilities } from "./probabilityEngine";
import {
  extractSignalTimeFeatures,
  buildModelFeatureVector,
  MODEL_FEATURE_NAMES,
  type MarketRegimeBucket,
  type SignalFeatureOutcomeRecord,
  type SignalOutcomeLabel,
  type ValidationModelId,
} from "./featureDataset";

export interface ReliabilityDiagramBin {
  bucketLabel: string;
  rangeMinPct: number;
  rangeMaxPct: number;
  predictedMeanPct: number;
  observedWinRatePct: number;
  count: number;
}

export interface WalkForwardMetricBlock {
  key: string;
  label: string;
  sampleSize: number;
  winCount: number;
  lossCount: number;
  expiredCount: number;
  winRatePct: number;
  expectancyInr: number;
  totalGrossPnlInr: number;
  totalCostsInr: number;
  totalNetPnlInr: number;
  profitFactor: number | null;
  maxDrawdownInr: number;
  brierScore: number | null;
  logLoss: number | null;
  reliabilityBins: ReliabilityDiagramBin[];
  status: "UNBACKTESTED" | "EXPERIMENTAL" | "VALIDATED" | "AUTO_DISABLED";
  autoDisabled: boolean;
  statusReason: string;
}

export interface ModelComparisonRow extends WalkForwardMetricBlock {
  modelId: ValidationModelId;
  selectedThreshold: number | null;
  beatsAllBaselinesAfterCosts: boolean;
}

export interface LogisticModelSummary {
  trainedOnSamples: number;
  validatedOnSamples: number;
  testedOnSamples: number;
  selectedProbThreshold: number;
  validationNetPnlInr: number;
  featureWeights: Array<{ feature: string; weight: number }>;
  bias: number;
  beatsBaselinesOutOfSample: boolean;
  gatingVerdict: string;
}

export interface WalkForwardValidationReport {
  runId: string;
  createdAt: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  symbols: string[];
  riskConfigUsed: {
    capital: number;
    maxRiskPerTrade: number;
    dailyLossLimit: number;
    slippageBps: number;
    brokeragePct: number;
    brokeragePerOrderCap: number;
  };
  splitSummary: {
    totalBarsEvaluated: number;
    trainBars: number;
    validationBars: number;
    testBars: number;
    trainRatio: number;
    validationRatio: number;
    testRatio: number;
    trainWindowStartIso: string | null;
    trainWindowEndIso: string | null;
    validationWindowStartIso: string | null;
    validationWindowEndIso: string | null;
    testWindowStartIso: string | null;
    testWindowEndIso: string | null;
  };
  /** Out-of-sample Test split comparison of Baselines vs Logistic Regression */
  modelComparison: ModelComparisonRow[];
  /** Out-of-sample Test split breakdown for all 7 rule strategies */
  byStrategy: WalkForwardMetricBlock[];
  /** Out-of-sample Test split breakdown by market regime */
  byRegime: WalkForwardMetricBlock[];
  /** Overall out-of-sample Test reliability diagram for the Current Rule Engine */
  overallReliabilityBins: ReliabilityDiagramBin[];
  /** Strategies automatically disabled due to negative out-of-sample net expectancy after Groww costs */
  autoDisabledStrategies: StrategyId[];
  logisticSummary: LogisticModelSummary;
  /** Immutable signal-time feature & outcome rows generated across splits (for dataset logging) */
  loggedRecords: SignalFeatureOutcomeRecord[];
  /** Honest summary disclaimer */
  honestyNotice: string;
}

interface SimulatedCandidateTrade {
  symbol: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  strategyId: StrategyId | ValidationModelId;
  modelId: ValidationModelId;
  direction: "BUY" | "SHORT";
  signalBarIndex: number;
  signalTsMs: number;
  entryTsMs: number;
  entryPrice: number;
  stopLoss: number;
  target1: number;
  predictedProbWin: number;
  outcome: SignalOutcomeLabel;
  actualWin: boolean;
  quantity: number;
  grossPnlInr: number;
  costsInr: number;
  netPnlInr: number;
  rMultiple: number;
  exitTsMs: number;
  regime: MarketRegimeBucket;
  splitBucket: "TRAIN" | "VALIDATION" | "TEST";
  record: SignalFeatureOutcomeRecord;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function sigmoid(z: number): number {
  const clamped = Math.max(-20, Math.min(20, z));
  return 1 / (1 + Math.exp(-clamped));
}

/**
 * Computes conservative position size respecting ₹2,500 capital and ₹50 max risk per trade
 * INCLUDING estimated Groww brokerage, statutory taxes, and slippage at stop-loss.
 * Returns 0 if even 1 share exceeds the ₹50 risk cap or ₹2,500 capital cap.
 */
function sizePositionUnderCaps(
  entryPrice: number,
  stopLoss: number,
  direction: "BUY" | "SHORT",
  riskConfig: RiskConfig
): number {
  const riskPerShare = Math.abs(entryPrice - stopLoss);
  if (!Number.isFinite(entryPrice) || entryPrice <= 0 || riskPerShare <= 0) return 0;

  const maxByCapital = Math.floor(riskConfig.capital / entryPrice);
  const maxByRisk = Math.floor(riskConfig.maxRiskPerTrade / riskPerShare);
  let qty = Math.min(maxByCapital, maxByRisk);

  while (qty > 0) {
    const slCosts = estimateIndianIntradayCosts(entryPrice, stopLoss, qty, direction, riskConfig);
    if (qty * riskPerShare + slCosts.totalCosts <= riskConfig.maxRiskPerTrade) {
      return qty;
    }
    qty -= 1;
  }
  return 0;
}

/**
 * Simulates a single trade starting at `candles[signalBarIndex + 1].open` with:
 * - Next-candle open entry
 * - Adverse gap-through-SL fill
 * - Conservative stop-before-target tie-break when BOTH SL and T1 touch in the same candle
 * - Exact Groww brokerage, taxes, and slippage deducted
 */
export function simulateNextCandleTrade(params: {
  candles: OHLCVCandle[];
  signalBarIndex: number;
  direction: "BUY" | "SHORT";
  stopLoss: number;
  target1: number;
  maxHoldingBars: number;
  riskConfig: RiskConfig;
}): {
  entryTsMs: number;
  entryPrice: number;
  exitTsMs: number;
  exitPrice: number;
  outcome: Exclude<SignalOutcomeLabel, "PENDING">;
  actualWin: boolean;
  quantity: number;
  grossPnlInr: number;
  costsInr: number;
  netPnlInr: number;
  rMultiple: number;
} | null {
  const { candles, signalBarIndex, direction, stopLoss, target1, maxHoldingBars, riskConfig } = params;
  const entryIdx = signalBarIndex + 1;
  if (entryIdx >= candles.length) return null;

  const entryBar = candles[entryIdx];
  const entryPrice = entryBar.open;
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) return null;

  // Validate directional geometry relative to actual next-candle open
  if (direction === "BUY" && (stopLoss >= entryPrice || target1 <= entryPrice)) return null;
  if (direction === "SHORT" && (stopLoss <= entryPrice || target1 >= entryPrice)) return null;

  const quantity = sizePositionUnderCaps(entryPrice, stopLoss, direction, riskConfig);
  if (quantity <= 0) return null;

  const riskPerShare = Math.abs(entryPrice - stopLoss);
  const lastHoldIdx = Math.min(candles.length - 1, entryIdx + Math.max(1, maxHoldingBars) - 1);

  let outcome: Exclude<SignalOutcomeLabel, "PENDING"> = "EXPIRED";
  let exitPrice = candles[lastHoldIdx].close;
  let exitTsMs = candles[lastHoldIdx].timestamp;

  for (let i = entryIdx; i <= lastHoldIdx; i++) {
    const bar = candles[i];
    if (direction === "BUY") {
      if (bar.open <= stopLoss) {
        outcome = "GAP_THROUGH_SL";
        exitPrice = bar.open;
        exitTsMs = bar.timestamp;
        break;
      }
      const hitSL = bar.low <= stopLoss;
      const hitT1 = bar.high >= target1;
      // Conservative stop-before-target rule when BOTH touch in the same bar
      if (hitSL) {
        outcome = "SL_HIT";
        exitPrice = stopLoss;
        exitTsMs = bar.timestamp;
        break;
      }
      if (hitT1) {
        outcome = "WIN_T1";
        exitPrice = target1;
        exitTsMs = bar.timestamp;
        break;
      }
    } else {
      if (bar.open >= stopLoss) {
        outcome = "GAP_THROUGH_SL";
        exitPrice = bar.open;
        exitTsMs = bar.timestamp;
        break;
      }
      const hitSL = bar.high >= stopLoss;
      const hitT1 = bar.low <= target1;
      if (hitSL) {
        outcome = "SL_HIT";
        exitPrice = stopLoss;
        exitTsMs = bar.timestamp;
        break;
      }
      if (hitT1) {
        outcome = "WIN_T1";
        exitPrice = target1;
        exitTsMs = bar.timestamp;
        break;
      }
    }
  }

  const grossPnlInr = round2(
    direction === "BUY" ? (exitPrice - entryPrice) * quantity : (entryPrice - exitPrice) * quantity
  );
  const costs = estimateIndianIntradayCosts(entryPrice, exitPrice, quantity, direction, riskConfig);
  const netPnlInr = round2(grossPnlInr - costs.totalCosts);
  const riskInr = Math.max(1, quantity * riskPerShare);
  const rMultiple = round2(netPnlInr / riskInr);

  return {
    entryTsMs: entryBar.timestamp,
    entryPrice: round2(entryPrice),
    exitTsMs,
    exitPrice: round2(exitPrice),
    outcome,
    actualWin: netPnlInr > 0,
    quantity,
    grossPnlInr,
    costsInr: costs.totalCosts,
    netPnlInr,
    rMultiple,
  };
}

/**
 * Computes full validation metrics including Brier score, Log Loss, Profit Factor,
 * Max Drawdown, and 5-bin Reliability Diagram.
 */
export function computeWalkForwardMetricBlock(params: {
  key: string;
  label: string;
  trades: Array<{
    predictedProbWin: number;
    actualWin: boolean;
    outcome: SignalOutcomeLabel;
    grossPnlInr: number;
    costsInr: number;
    netPnlInr: number;
  }>;
  autoDisableThresholdMinSamples?: number;
}): WalkForwardMetricBlock {
  const { key, label, trades, autoDisableThresholdMinSamples = 5 } = params;
  const n = trades.length;

  const emptyBins: ReliabilityDiagramBin[] = [
    { bucketLabel: "0–20%", rangeMinPct: 0, rangeMaxPct: 20, predictedMeanPct: 10, observedWinRatePct: 0, count: 0 },
    { bucketLabel: "20–40%", rangeMinPct: 20, rangeMaxPct: 40, predictedMeanPct: 30, observedWinRatePct: 0, count: 0 },
    { bucketLabel: "40–60%", rangeMinPct: 40, rangeMaxPct: 60, predictedMeanPct: 50, observedWinRatePct: 0, count: 0 },
    { bucketLabel: "60–80%", rangeMinPct: 60, rangeMaxPct: 80, predictedMeanPct: 70, observedWinRatePct: 0, count: 0 },
    { bucketLabel: "80–100%", rangeMinPct: 80, rangeMaxPct: 100, predictedMeanPct: 90, observedWinRatePct: 0, count: 0 },
  ];

  if (n === 0) {
    return {
      key,
      label,
      sampleSize: 0,
      winCount: 0,
      lossCount: 0,
      expiredCount: 0,
      winRatePct: 0,
      expectancyInr: 0,
      totalGrossPnlInr: 0,
      totalCostsInr: 0,
      totalNetPnlInr: 0,
      profitFactor: null,
      maxDrawdownInr: 0,
      brierScore: null,
      logLoss: null,
      reliabilityBins: emptyBins,
      status: "UNBACKTESTED",
      autoDisabled: false,
      statusReason: "UNBACKTESTED: 0 out-of-sample test trades in this bucket.",
    };
  }

  let winCount = 0;
  let lossCount = 0;
  let expiredCount = 0;
  let totalGross = 0;
  let totalCosts = 0;
  let totalNet = 0;
  let grossWins = 0;
  let grossLosses = 0;
  let equity = 0;
  let peak = 0;
  let maxDd = 0;
  let brierSum = 0;
  let logLossSum = 0;

  const binAcc = [
    { label: "0–20%", min: 0, max: 0.2, predSum: 0, winSum: 0, count: 0 },
    { label: "20–40%", min: 0.2, max: 0.4, predSum: 0, winSum: 0, count: 0 },
    { label: "40–60%", min: 0.4, max: 0.6, predSum: 0, winSum: 0, count: 0 },
    { label: "60–80%", min: 0.6, max: 0.8, predSum: 0, winSum: 0, count: 0 },
    { label: "80–100%", min: 0.8, max: 1.01, predSum: 0, winSum: 0, count: 0 },
  ];

  for (const t of trades) {
    if (t.outcome === "EXPIRED") expiredCount++;
    if (t.actualWin) winCount++;
    else lossCount++;

    totalGross += t.grossPnlInr;
    totalCosts += t.costsInr;
    totalNet += t.netPnlInr;

    if (t.netPnlInr > 0) grossWins += t.netPnlInr;
    else if (t.netPnlInr < 0) grossLosses += Math.abs(t.netPnlInr);

    equity += t.netPnlInr;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDd) maxDd = dd;

    const p = Math.max(0.01, Math.min(0.99, t.predictedProbWin));
    const y = t.actualWin ? 1 : 0;
    brierSum += (p - y) ** 2;
    logLossSum += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));

    const bin = binAcc.find((b) => p >= b.min && p < b.max) ?? binAcc[binAcc.length - 1];
    bin.count++;
    bin.predSum += p;
    bin.winSum += y;
  }

  const expectancyInr = round2(totalNet / n);
  const winRatePct = Math.round((winCount / n) * 1000) / 10;
  const profitFactor =
    grossLosses > 0 ? round2(grossWins / grossLosses) : grossWins > 0 ? 99 : 0;
  const brierScore = round4(brierSum / n);
  const logLoss = round4(logLossSum / n);

  const reliabilityBins: ReliabilityDiagramBin[] = binAcc.map((b) => ({
    bucketLabel: b.label,
    rangeMinPct: Math.round(b.min * 100),
    rangeMaxPct: Math.min(100, Math.round(b.max * 100)),
    predictedMeanPct: b.count > 0 ? Math.round((b.predSum / b.count) * 1000) / 10 : Math.round(((b.min + Math.min(1, b.max)) / 2) * 100),
    observedWinRatePct: b.count > 0 ? Math.round((b.winSum / b.count) * 1000) / 10 : 0,
    count: b.count,
  }));

  const negativeExpectancyDisable = n >= autoDisableThresholdMinSamples && expectancyInr < 0;
  const status: WalkForwardMetricBlock["status"] = negativeExpectancyDisable
    ? "AUTO_DISABLED"
    : n < 30
      ? "EXPERIMENTAL"
      : "VALIDATED";

  const statusReason = negativeExpectancyDisable
    ? `AUTO-DISABLED: Negative out-of-sample net expectancy (₹${expectancyInr.toFixed(2)}/trade after Groww costs across N=${n}).${n < 30 ? " (Small sample N<30)" : ""}`
    : n < 30
      ? `EXPERIMENTAL (N=${n} < 30): Out-of-sample expectancy ₹${expectancyInr.toFixed(2)}/trade; more data required for full statistical validation.`
      : `VALIDATED (N=${n} >= 30): Positive out-of-sample net expectancy ₹${expectancyInr.toFixed(2)}/trade (PF ${profitFactor ?? 0}, Brier ${brierScore}).`;

  return {
    key,
    label,
    sampleSize: n,
    winCount,
    lossCount,
    expiredCount,
    winRatePct,
    expectancyInr,
    totalGrossPnlInr: round2(totalGross),
    totalCostsInr: round2(totalCosts),
    totalNetPnlInr: round2(totalNet),
    profitFactor,
    maxDrawdownInr: round2(maxDd),
    brierScore,
    logLoss,
    reliabilityBins,
    status,
    autoDisabled: negativeExpectancyDisable,
    statusReason,
  };
}

/**
 * Pure TypeScript L2-Regularized Logistic Regression (deterministic batch gradient descent).
 * Standardizes features strictly using TRAIN-set mean/std (zero leakage from val/test).
 */
export function fitL2LogisticRegression(
  trainX: number[][],
  trainY: number[],
  options: { learningRate?: number; l2Lambda?: number; epochs?: number } = {}
): {
  weights: number[];
  bias: number;
  means: number[];
  stds: number[];
  predictProba: (x: number[]) => number;
} {
  const numFeatures = trainX[0]?.length ?? MODEL_FEATURE_NAMES.length;
  const lr = options.learningRate ?? 0.08;
  const l2 = options.l2Lambda ?? 0.15;
  const epochs = options.epochs ?? 220;

  const means = new Array<number>(numFeatures).fill(0);
  const stds = new Array<number>(numFeatures).fill(1);

  if (trainX.length === 0) {
    const zeroW = new Array<number>(numFeatures).fill(0);
    return {
      weights: zeroW,
      bias: 0,
      means,
      stds,
      predictProba: () => 0.5,
    };
  }

  for (let j = 0; j < numFeatures; j++) {
    let sum = 0;
    for (let i = 0; i < trainX.length; i++) sum += trainX[i][j] ?? 0;
    means[j] = sum / trainX.length;

    let varSum = 0;
    for (let i = 0; i < trainX.length; i++) {
      const diff = (trainX[i][j] ?? 0) - means[j];
      varSum += diff * diff;
    }
    const sd = Math.sqrt(varSum / trainX.length);
    stds[j] = sd > 1e-6 ? sd : 1;
  }

  const normX = trainX.map((row) =>
    row.map((v, j) => Math.max(-5, Math.min(5, ((v ?? 0) - means[j]) / stds[j])))
  );

  const weights = new Array<number>(numFeatures).fill(0);
  const posRate = trainY.reduce((a, b) => a + b, 0) / Math.max(1, trainY.length);
  const clampedPos = Math.max(0.05, Math.min(0.95, posRate));
  let bias = Math.log(clampedPos / (1 - clampedPos));

  const n = normX.length;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW = new Array<number>(numFeatures).fill(0);
    let gradB = 0;

    for (let i = 0; i < n; i++) {
      let z = bias;
      for (let j = 0; j < numFeatures; j++) {
        z += weights[j] * normX[i][j];
      }
      const err = sigmoid(z) - trainY[i];
      gradB += err;
      for (let j = 0; j < numFeatures; j++) {
        gradW[j] += err * normX[i][j];
      }
    }

    bias -= lr * (gradB / n);
    for (let j = 0; j < numFeatures; j++) {
      weights[j] -= lr * (gradW[j] / n + (l2 / n) * weights[j]);
    }
  }

  const predictProba = (rawX: number[]): number => {
    let z = bias;
    for (let j = 0; j < numFeatures; j++) {
      const nv = Math.max(-5, Math.min(5, ((rawX[j] ?? 0) - means[j]) / stds[j]));
      z += weights[j] * nv;
    }
    return Math.max(0.03, Math.min(0.92, sigmoid(z)));
  };

  return { weights, bias, means, stds, predictProba };
}

/**
 * Generates strictly chronological candidate trades across a symbol's closed candle history
 * for Baseline 1 (Persistence), Baseline 2 (EMA Trend), and Baseline 3 (Current 7-Strategy Rule Engine).
 */
function generateChronologicalCandidatesForSymbol(params: {
  symbol: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  candles: OHLCVCandle[];
  riskConfig: RiskConfig;
  trainRatio: number;
  valRatio: number;
}): {
  persistenceTrades: SimulatedCandidateTrade[];
  emaTrendTrades: SimulatedCandidateTrade[];
  ruleEngineTrades: SimulatedCandidateTrade[];
  trainEndIdx: number;
  valEndIdx: number;
} {
  const { symbol, timeframe, candles, riskConfig, trainRatio, valRatio } = params;
  const n = candles.length;
  const warmup = 28;
  const maxHoldingBars = timeframe === "1d" ? 5 : timeframe === "15m" ? 10 : 12;

  const usable = Math.max(0, n - warmup - 2);
  const trainEndIdx = warmup + Math.floor(usable * trainRatio);
  const valEndIdx = warmup + Math.floor(usable * (trainRatio + valRatio));

  const bucketFor = (idx: number): "TRAIN" | "VALIDATION" | "TEST" =>
    idx < trainEndIdx ? "TRAIN" : idx < valEndIdx ? "VALIDATION" : "TEST";

  const persistenceTrades: SimulatedCandidateTrade[] = [];
  const emaTrendTrades: SimulatedCandidateTrade[] = [];
  const ruleEngineTrades: SimulatedCandidateTrade[] = [];

  // Cooldown bar index per strategy so overlapping duplicate entries aren't double-counted
  const nextAllowedBar = new Map<string, number>();
  const nowIso = new Date().toISOString();

  const pushSimulated = (
    targetList: SimulatedCandidateTrade[],
    modelId: ValidationModelId,
    strategyId: StrategyId | ValidationModelId,
    barIdx: number,
    direction: "BUY" | "SHORT",
    stopLoss: number,
    target1: number,
    predictedProbWin: number
  ) => {
    const cooldownKey = `${modelId}:${strategyId}`;
    if (barIdx < (nextAllowedBar.get(cooldownKey) ?? 0)) return;

    const features = extractSignalTimeFeatures({
      candles,
      signalBarIndex: barIdx,
      direction,
      stopLoss,
      target1,
    });
    if (!features) return;

    const sim = simulateNextCandleTrade({
      candles,
      signalBarIndex: barIdx,
      direction,
      stopLoss,
      target1,
      maxHoldingBars,
      riskConfig,
    });
    if (!sim) return;

    // Prevent overlapping position in same strategy until after exit bar
    const exitBarIdx = candles.findIndex((c) => c.timestamp >= sim.exitTsMs);
    nextAllowedBar.set(cooldownKey, exitBarIdx > barIdx ? exitBarIdx + 1 : barIdx + 2);

    const splitBucket = bucketFor(barIdx);
    const sigCandle = candles[barIdx];
    const id = `wf-${symbol}-${timeframe}-${modelId}-${strategyId}-${sigCandle.timestamp}`;

    const record: SignalFeatureOutcomeRecord = {
      id,
      symbol,
      timeframe,
      strategyId,
      modelId,
      direction,
      regime: features.regime,
      signalTsMs: sigCandle.timestamp,
      signalTimeIso: new Date(sigCandle.timestamp).toISOString(),
      entryTsMs: sim.entryTsMs,
      entryPrice: sim.entryPrice,
      stopLoss: round2(stopLoss),
      target1: round2(target1),
      predictedProbWin: round4(predictedProbWin),
      features,
      outcome: sim.outcome,
      actualWin: sim.actualWin,
      quantity: sim.quantity,
      grossPnlInr: sim.grossPnlInr,
      costsInr: sim.costsInr,
      netPnlInr: sim.netPnlInr,
      rMultiple: sim.rMultiple,
      exitTsMs: sim.exitTsMs,
      splitBucket,
      loggedAt: nowIso,
    };

    targetList.push({
      symbol,
      timeframe,
      strategyId,
      modelId,
      direction,
      signalBarIndex: barIdx,
      signalTsMs: sigCandle.timestamp,
      entryTsMs: sim.entryTsMs,
      entryPrice: sim.entryPrice,
      stopLoss: round2(stopLoss),
      target1: round2(target1),
      predictedProbWin: round4(predictedProbWin),
      outcome: sim.outcome,
      actualWin: sim.actualWin,
      quantity: sim.quantity,
      grossPnlInr: sim.grossPnlInr,
      costsInr: sim.costsInr,
      netPnlInr: sim.netPnlInr,
      rMultiple: sim.rMultiple,
      exitTsMs: sim.exitTsMs,
      regime: features.regime,
      splitBucket,
      record,
    });
  };

  for (let i = warmup; i < n - 2; i++) {
    const slice = candles.slice(0, i + 1);
    const bar = slice[slice.length - 1];
    const atr = calculateTrueATR(slice, 14);
    if (!atr || atr <= 0) continue;

    // 1. Baseline 1: Persistence (last closed candle body direction, 1.0 ATR SL / 1.6 ATR T1)
    if (Math.abs(bar.close - bar.open) >= atr * 0.25) {
      const dir: "BUY" | "SHORT" = bar.close > bar.open ? "BUY" : "SHORT";
      const sl = dir === "BUY" ? bar.close - atr * 1.0 : bar.close + atr * 1.0;
      const t1 = dir === "BUY" ? bar.close + atr * 1.6 : bar.close - atr * 1.6;
      // Zero-drift barrier prior = SL / (SL + T1) = 1.0 / 2.6 = 0.3846
      pushSimulated(persistenceTrades, "BASELINE_PERSISTENCE", "BASELINE_PERSISTENCE", i, dir, sl, t1, 0.385);
    }

    // 2. Baseline 2: EMA Trend (EMA9 vs EMA20 crossover / aligned pullback)
    const closes = slice.map((c) => c.close);
    const ema9 = calculateEMA(closes, 9);
    const ema20 = calculateEMA(closes, 20);
    if (ema9 !== null && ema20 !== null) {
      const spread = (ema9 - ema20) / atr;
      if (Math.abs(spread) >= 0.2) {
        const dir: "BUY" | "SHORT" = spread > 0 ? "BUY" : "SHORT";
        const sl = dir === "BUY" ? bar.close - atr * 1.1 : bar.close + atr * 1.1;
        const t1 = dir === "BUY" ? bar.close + atr * 1.75 : bar.close - atr * 1.75;
        pushSimulated(emaTrendTrades, "BASELINE_EMA_TREND", "BASELINE_EMA_TREND", i, dir, sl, t1, 0.41);
      }
    }

    // 3. Baseline 3: Current 7-Strategy Rule Engine (strictly causal slice `[0..i]`)
    const { candles: sanitizedCandles, features } = extractIntradayFeatures({
      symbol,
      name: symbol,
      sector: "NSE",
      candles: slice,
      isStale: false,
      nowMs: bar.timestamp,
    });
    if (features.hasCompleteOhlcv && features.atr14) {
      const causalContext: MarketContextSnapshot = {
        niftyChangePct: 0,
        bankNiftyChangePct: 0,
        vixLevel: null,
        breadthAdvancers: 0,
        breadthDecliners: 0,
        regime: "unknown",
      };
      const rawCandidates = evaluateStrategiesForSymbol(sanitizedCandles, features, causalContext);
      for (const cand of rawCandidates) {
        if (cand.isInvalidated) continue;
        const riskDist = Math.abs(cand.entryPrice - cand.stopLoss);
        if (riskDist <= 0) continue;
        const t1 =
          cand.direction === "BUY"
            ? round2(cand.entryPrice + riskDist * 1.6)
            : round2(cand.entryPrice - riskDist * 1.6);
        const t2 =
          cand.direction === "BUY"
            ? round2(cand.entryPrice + riskDist * 2.5)
            : round2(cand.entryPrice - riskDist * 2.5);

        const probs = computeTradeOutcomeProbabilities({
          slDistanceAtr: riskDist / features.atr14,
          t1DistanceAtr: Math.abs(t1 - cand.entryPrice) / features.atr14,
          t2DistanceAtr: Math.abs(t2 - cand.entryPrice) / features.atr14,
          barsToExpiry: maxHoldingBars,
          sampleSize: 0,
          trendAlignment:
            features.ema9 !== null && features.ema20 !== null
              ? (cand.direction === "BUY" ? (features.ema9 > features.ema20 ? 0.5 : -0.4) : (features.ema9 < features.ema20 ? 0.5 : -0.4))
              : 0,
          relativeVolume: features.relativeVolume,
          regimeAlignment: 0,
        });

        pushSimulated(
          ruleEngineTrades,
          "CURRENT_RULE_ENGINE",
          cand.strategyId,
          i,
          cand.direction,
          cand.stopLoss,
          t1,
          probs.probTarget1BeforeSL / 100
        );
      }
    }
  }

  return {
    persistenceTrades,
    emaTrendTrades,
    ruleEngineTrades,
    trainEndIdx,
    valEndIdx,
  };
}

/**
 * Runs a full chronological Walk-Forward Backtest across one or more symbols' stored closed candles.
 */
export function runChronologicalWalkForwardValidation(params: {
  series: Array<{ symbol: string; candles: OHLCVCandle[] }>;
  timeframe: "1m" | "5m" | "15m" | "1d";
  riskConfig?: RiskConfig;
  trainRatio?: number;
  validationRatio?: number;
}): WalkForwardValidationReport {
  const riskConfig = params.riskConfig ?? DEFAULT_RISK_CONFIG;
  const trainRatio = params.trainRatio ?? 0.5;
  const validationRatio = params.validationRatio ?? 0.2;
  const testRatio = Math.max(0.1, round2(1 - trainRatio - validationRatio));

  const allPersistence: SimulatedCandidateTrade[] = [];
  const allEmaTrend: SimulatedCandidateTrade[] = [];
  const allRuleEngine: SimulatedCandidateTrade[] = [];

  let totalBars = 0;
  let trainBars = 0;
  let valBars = 0;
  let testBars = 0;
  let trainMinTs = Infinity;
  let trainMaxTs = 0;
  let valMinTs = Infinity;
  let valMaxTs = 0;
  let testMinTs = Infinity;
  let testMaxTs = 0;

  const symbolsIncluded: string[] = [];

  for (const item of params.series) {
    const sorted = [...item.candles].sort((a, b) => a.timestamp - b.timestamp);
    if (sorted.length < 40) continue;
    symbolsIncluded.push(item.symbol.toUpperCase());

    const res = generateChronologicalCandidatesForSymbol({
      symbol: item.symbol.toUpperCase(),
      timeframe: params.timeframe,
      candles: sorted,
      riskConfig,
      trainRatio,
      valRatio: validationRatio,
    });

    totalBars += sorted.length;
    trainBars += res.trainEndIdx;
    valBars += Math.max(0, res.valEndIdx - res.trainEndIdx);
    testBars += Math.max(0, sorted.length - res.valEndIdx);

    if (sorted[0]) trainMinTs = Math.min(trainMinTs, sorted[0].timestamp);
    if (sorted[res.trainEndIdx - 1]) trainMaxTs = Math.max(trainMaxTs, sorted[res.trainEndIdx - 1].timestamp);
    if (sorted[res.trainEndIdx]) valMinTs = Math.min(valMinTs, sorted[res.trainEndIdx].timestamp);
    if (sorted[res.valEndIdx - 1]) valMaxTs = Math.max(valMaxTs, sorted[res.valEndIdx - 1].timestamp);
    if (sorted[res.valEndIdx]) testMinTs = Math.min(testMinTs, sorted[res.valEndIdx].timestamp);
    if (sorted[sorted.length - 1]) testMaxTs = Math.max(testMaxTs, sorted[sorted.length - 1].timestamp);

    allPersistence.push(...res.persistenceTrades);
    allEmaTrend.push(...res.emaTrendTrades);
    allRuleEngine.push(...res.ruleEngineTrades);
  }

  // Fit L2 Logistic Regression strictly on chronological TRAIN candidates (rule engine + EMA candidates for richer feature coverage)
  const mlPool = [...allRuleEngine, ...allEmaTrend].sort((a, b) => a.signalTsMs - b.signalTsMs);
  const mlTrain = mlPool.filter((t) => t.splitBucket === "TRAIN");
  const mlVal = mlPool.filter((t) => t.splitBucket === "VALIDATION");
  const mlTest = mlPool.filter((t) => t.splitBucket === "TEST");

  const trainX = mlTrain.map((t) => buildModelFeatureVector(t.record.features));
  const trainY = mlTrain.map((t) => (t.actualWin ? 1 : 0));
  const fittedLogReg = fitL2LogisticRegression(trainX, trainY);

  // Calibrate entry threshold strictly on VALIDATION split (never touching TEST!)
  const candidateThresholds = [0.35, 0.4, 0.45, 0.5, 0.55];
  let bestThreshold = 0.45;
  let bestValNetPnl = -Infinity;

  for (const th of candidateThresholds) {
    const valTaken = mlVal.filter(
      (t) => fittedLogReg.predictProba(buildModelFeatureVector(t.record.features)) >= th
    );
    const valPnl = valTaken.reduce((s, t) => s + t.netPnlInr, 0);
    if (valTaken.length >= 2 && valPnl > bestValNetPnl) {
      bestValNetPnl = valPnl;
      bestThreshold = th;
    }
  }
  if (!Number.isFinite(bestValNetPnl)) {
    bestValNetPnl = 0;
  }

  // Evaluate Logistic Regression strictly out-of-sample on TEST split
  const logRegTestTrades: SimulatedCandidateTrade[] = mlTest
    .map((t) => {
      const predProb = fittedLogReg.predictProba(buildModelFeatureVector(t.record.features));
      return {
        ...t,
        modelId: "LOGISTIC_REGRESSION" as const,
        predictedProbWin: round4(predProb),
      };
    })
    .filter((t) => t.predictedProbWin >= bestThreshold);

  // Out-of-sample TEST split metrics for the 3 baselines + Logistic Regression
  const persistenceTest = allPersistence.filter((t) => t.splitBucket === "TEST");
  const emaTrendTest = allEmaTrend.filter((t) => t.splitBucket === "TEST");
  const ruleEngineTest = allRuleEngine.filter((t) => t.splitBucket === "TEST");

  const mPersistence = computeWalkForwardMetricBlock({
    key: "BASELINE_PERSISTENCE",
    label: "Baseline 1: Persistence (Last Bar Continuation)",
    trades: persistenceTest,
  });
  const mEmaTrend = computeWalkForwardMetricBlock({
    key: "BASELINE_EMA_TREND",
    label: "Baseline 2: EMA 9/20 Trend",
    trades: emaTrendTest,
  });
  const mRuleEngine = computeWalkForwardMetricBlock({
    key: "CURRENT_RULE_ENGINE",
    label: "Baseline 3: Current 7-Strategy Rule Engine",
    trades: ruleEngineTest,
  });
  const mLogReg = computeWalkForwardMetricBlock({
    key: "LOGISTIC_REGRESSION",
    label: `Model 4: L2 Logistic Regression (p >= ${(bestThreshold * 100).toFixed(0)}%)`,
    trades: logRegTestTrades,
  });

  const bestBaselineExpectancy = Math.max(
    mPersistence.sampleSize > 0 ? mPersistence.expectancyInr : -Infinity,
    mEmaTrend.sampleSize > 0 ? mEmaTrend.expectancyInr : -Infinity,
    mRuleEngine.sampleSize > 0 ? mRuleEngine.expectancyInr : -Infinity
  );

  const logisticBeatsBaselines =
    mLogReg.sampleSize >= 30 &&
    mLogReg.expectancyInr > 0 &&
    mLogReg.expectancyInr > bestBaselineExpectancy;

  const modelComparison: ModelComparisonRow[] = [
    { ...mPersistence, modelId: "BASELINE_PERSISTENCE", selectedThreshold: null, beatsAllBaselinesAfterCosts: false },
    { ...mEmaTrend, modelId: "BASELINE_EMA_TREND", selectedThreshold: null, beatsAllBaselinesAfterCosts: false },
    { ...mRuleEngine, modelId: "CURRENT_RULE_ENGINE", selectedThreshold: null, beatsAllBaselinesAfterCosts: false },
    {
      ...mLogReg,
      modelId: "LOGISTIC_REGRESSION",
      selectedThreshold: bestThreshold,
      beatsAllBaselinesAfterCosts: logisticBeatsBaselines,
    },
  ];

  // Per-strategy out-of-sample TEST breakdown across ALL 7 rule strategies
  const allStrategyIds = Object.keys(STRATEGY_META) as StrategyId[];
  const byStrategy: WalkForwardMetricBlock[] = allStrategyIds.map((sid) => {
    const stratTrades = ruleEngineTest.filter((t) => t.strategyId === sid);
    return computeWalkForwardMetricBlock({
      key: sid,
      label: STRATEGY_META[sid].name,
      trades: stratTrades,
      autoDisableThresholdMinSamples: 5,
    });
  });

  const autoDisabledStrategies = byStrategy
    .filter((b) => b.autoDisabled)
    .map((b) => b.key as StrategyId);

  // Per-regime out-of-sample TEST breakdown (Rule Engine)
  const regimes: MarketRegimeBucket[] = ["trending_up", "trending_down", "sideways", "high_volatility"];
  const byRegime: WalkForwardMetricBlock[] = regimes.map((reg) => {
    const regTrades = ruleEngineTest.filter((t) => t.regime === reg);
    return computeWalkForwardMetricBlock({
      key: reg,
      label: reg.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      trades: regTrades,
      autoDisableThresholdMinSamples: 5,
    });
  });

  const logisticSummary: LogisticModelSummary = {
    trainedOnSamples: mlTrain.length,
    validatedOnSamples: mlVal.length,
    testedOnSamples: logRegTestTrades.length,
    selectedProbThreshold: bestThreshold,
    validationNetPnlInr: round2(bestValNetPnl),
    featureWeights: MODEL_FEATURE_NAMES.map((name, idx) => ({
      feature: name,
      weight: round4(fittedLogReg.weights[idx] ?? 0),
    })).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)),
    bias: round4(fittedLogReg.bias),
    beatsBaselinesOutOfSample: logisticBeatsBaselines,
    gatingVerdict: logisticBeatsBaselines
      ? `Logistic Regression beat all 3 baselines out-of-sample after Groww costs (N=${mLogReg.sampleSize}, ₹${mLogReg.expectancyInr.toFixed(2)}/trade). Eligible for optional LightGBM/XGBoost benchmarking in future iterations.`
      : `LightGBM / XGBoost NOT added: Logistic Regression has NOT yet beaten all 3 baselines out-of-sample after Groww costs with N >= 30 (currently N=${mLogReg.sampleSize}, net expectancy ₹${mLogReg.expectancyInr.toFixed(2)}/trade vs best baseline ₹${Number.isFinite(bestBaselineExpectancy) ? bestBaselineExpectancy.toFixed(2) : "0.00"}/trade).`,
  };

  // Collect signal-time logged dataset records (cap to most recent 400 per run for compact persistence)
  const loggedRecords = [...allRuleEngine, ...allEmaTrend]
    .sort((a, b) => b.signalTsMs - a.signalTsMs)
    .slice(0, 400)
    .map((t) => t.record);

  const runId = `wf-${params.timeframe}-${Date.now()}`;

  return {
    runId,
    createdAt: new Date().toISOString(),
    timeframe: params.timeframe,
    symbols: symbolsIncluded,
    riskConfigUsed: {
      capital: riskConfig.capital,
      maxRiskPerTrade: riskConfig.maxRiskPerTrade,
      dailyLossLimit: riskConfig.dailyLossLimit,
      slippageBps: riskConfig.slippageBps,
      brokeragePct: riskConfig.brokeragePct,
      brokeragePerOrderCap: riskConfig.brokeragePerOrderCap,
    },
    splitSummary: {
      totalBarsEvaluated: totalBars,
      trainBars,
      validationBars: valBars,
      testBars,
      trainRatio,
      validationRatio,
      testRatio,
      trainWindowStartIso: Number.isFinite(trainMinTs) ? new Date(trainMinTs).toISOString() : null,
      trainWindowEndIso: trainMaxTs > 0 ? new Date(trainMaxTs).toISOString() : null,
      validationWindowStartIso: Number.isFinite(valMinTs) ? new Date(valMinTs).toISOString() : null,
      validationWindowEndIso: valMaxTs > 0 ? new Date(valMaxTs).toISOString() : null,
      testWindowStartIso: Number.isFinite(testMinTs) ? new Date(testMinTs).toISOString() : null,
      testWindowEndIso: testMaxTs > 0 ? new Date(testMaxTs).toISOString() : null,
    },
    modelComparison,
    byStrategy,
    byRegime,
    overallReliabilityBins: mRuleEngine.reliabilityBins,
    autoDisabledStrategies,
    logisticSummary,
    loggedRecords,
    honestyNotice:
      mRuleEngine.sampleSize < 30
        ? `EXPERIMENTAL: Out-of-sample test set has N=${mRuleEngine.sampleSize} rule-engine trades (< 30 minimum). Ingest deeper candle history before treating metrics as statistically validated.`
        : `Chronological out-of-sample validation complete (N=${mRuleEngine.sampleSize} test trades) with Groww costs, 5 bps/side slippage, next-candle open entry, and stop-before-target tie-break.`,
  };
}
