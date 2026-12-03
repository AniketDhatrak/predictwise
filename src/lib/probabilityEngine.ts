/**
 * Evidence-Based Statistical Outcome Probability & Calibration Engine.
 *
 * CRITICAL PRINCIPLE:
 * - Never uses LLM-generated confidence as a statistical probability.
 * - Computes mutually exclusive probabilities over a defined horizon that sum to 100%:
 *     1. P(Target 1 only before SL & before expiry)
 *     2. P(Target 2 before SL & before expiry)
 *     3. P(SL hit before Target 1)
 *     4. P(Neither Target 1 nor SL reached before expiry)
 *   And exposes P(Target 1 before SL) = P(T1 only) + P(T2 before SL).
 * - Marks all probabilities `EXPERIMENTAL` until empirical sample size >= 30.
 * - Tracks Brier score, Log Loss, Win Rate, Expectancy, Profit Factor, Max Drawdown,
 *   and automatically downgrades or disables deteriorating strategies.
 */

export interface MutuallyExclusiveTradeProbabilities {
  /** Cumulative P(T1 reached before SL) = probT1OnlyBeforeSL + probT2BeforeSL */
  probTarget1BeforeSL: number;
  /** P(T1 reached before SL, but NOT T2 before expiry/trailing stop) */
  probT1OnlyBeforeSL: number;
  /** P(T2 reached before SL) */
  probTarget2BeforeSL: number;
  /** P(SL reached before Target 1) */
  probSLBeforeTarget1: number;
  /** P(Neither Target 1 nor SL reached before signal expiry) */
  probNeitherBeforeExpiry: number;
  /** Sum verification (always 100.0) */
  totalPct: number;
  horizonLabel: string;
  sampleSize: number;
  isExperimental: boolean;
  calibrationStatus: "UNBACKTESTED" | "EXPERIMENTAL" | "PROVISIONAL" | "CALIBRATED";
  methodology: string;
}

export interface NewsDirectionalProbabilities {
  bullishPct: number;
  bearishPct: number;
  neutralPct: number;
  horizonLabel: string;
  sampleSize: number;
  isExperimental: boolean;
  basis: string;
}

export interface StatisticalFeatureInputs {
  /** Distance from entry to Stop-Loss in ATR units */
  slDistanceAtr: number;
  /** Distance from entry to Target 1 in ATR units */
  t1DistanceAtr: number;
  /** Distance from entry to Target 2 in ATR units */
  t2DistanceAtr: number;
  /** Estimated bars remaining until expiry */
  barsToExpiry: number;
  /** Empirical win rate of this strategy in resolved outcomes (0..1), if available */
  historicalWinRate?: number | null;
  /** Number of historical resolved samples for this strategy / analogue group */
  sampleSize: number;
  /** Trend & VWAP alignment score (-1 to +1, where +1 is aligned with trade direction) */
  trendAlignment: number;
  /** Relative volume confirmation (e.g. 1.5x average volume) */
  relativeVolume: number | null;
  /** Market & sector regime alignment (-1 to +1) */
  regimeAlignment: number;
  /** Horizon description */
  horizonLabel?: string;
}

export interface ResolvedOutcomeRecord {
  id: string;
  strategy: string;
  modelVersion: string;
  symbol: string;
  direction: "BUY" | "SHORT";
  predictedProbWin: number; // 0..1
  actualWin: boolean;
  netPnlInr: number;
  grossPnlInr: number;
  costsInr: number;
  resolvedAt: string;
  horizon: string;
}

export interface CalibrationMetrics {
  sampleSize: number;
  isExperimental: boolean;
  winRatePct: number;
  brierScore: number | null;
  logLoss: number | null;
  expectancyInr: number;
  profitFactor: number | null;
  maxDrawdownInr: number;
  totalGrossPnlInr: number;
  totalNetPnlInr: number;
  totalCostsInr: number;
  strategyHealth: "ACTIVE" | "UNBACKTESTED" | "EXPERIMENTAL" | "DOWNGRADED" | "DISABLED";
  healthReason: string;
  calibrationBins: Array<{
    bucketLabel: string;
    predictedAvgPct: number;
    observedWinRatePct: number;
    count: number;
  }>;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Standard normal CDF approximation (Abramowitz & Stegun) for barrier hitting estimates.
 */
function normalCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const prob =
    d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - prob : prob;
}

/**
 * Computes conservative, evidence-based mutually exclusive probabilities from:
 * 1. Barrier geometry (random-walk baseline P(T1 before SL) = SL / (SL + T1))
 * 2. Finite-horizon expiry survival probability (based on ATR diffusion over `barsToExpiry`)
 * 3. Bounded empirical shrinkage toward historical base rate when sampleSize > 0
 * 4. Small bounded feature tilt (max ±8% total so probabilities are NEVER fabricated as 85-95%)
 */
export function computeTradeOutcomeProbabilities(
  input: StatisticalFeatureInputs
): MutuallyExclusiveTradeProbabilities {
  const slAtr = Math.max(0.25, input.slDistanceAtr);
  const t1Atr = Math.max(0.35, input.t1DistanceAtr);
  const t2Atr = Math.max(t1Atr + 0.25, input.t2DistanceAtr);
  const bars = Math.max(2, input.barsToExpiry);

  // 1. Diffusion-based probability that EITHER barrier (SL or T1) is touched before expiry
  // Expected range scale over `bars` is ~ sqrt(bars) * ATR
  const horizonVol = Math.sqrt(bars) * 0.95;
  const minBarrier = Math.min(slAtr, t1Atr);
  const touchProb = clamp(2 * (1 - normalCdf(minBarrier / Math.max(0.35, horizonVol))), 0.35, 0.94);
  const pNeither = clamp(1 - touchProb, 0.06, 0.55);

  // 2. Zero-drift barrier baseline: P(T1 before SL | barrier hit) = sl / (sl + t1)
  const zeroDriftT1GivenTouch = slAtr / (slAtr + t1Atr);

  // 3. Modest, bounded feature drift (strictly capped at ±0.08 so model cannot fabricate high certainty)
  const volBoost = input.relativeVolume !== null ? clamp((input.relativeVolume - 1.0) * 0.025, -0.02, 0.03) : 0;
  const featureTilt = clamp(
    input.trendAlignment * 0.035 + input.regimeAlignment * 0.025 + volBoost,
    -0.08,
    0.08
  );

  let conditionalT1 = clamp(zeroDriftT1GivenTouch + featureTilt, 0.12, 0.68);

  // 4. Bayesian shrinkage toward empirical observed win rate when resolved samples exist
  const n = Math.max(0, Math.floor(input.sampleSize));
  if (typeof input.historicalWinRate === "number" && Number.isFinite(input.historicalWinRate) && n > 0) {
    const priorWeight = 20; // Equivalent to 20 pseudo-observations
    const empirical = clamp(input.historicalWinRate, 0.05, 0.85);
    conditionalT1 = (priorWeight * conditionalT1 + n * empirical) / (priorWeight + n);
  }

  // Cap upper bound realistically — genuine intraday setups rarely exceed ~65% T1-before-SL at >=1.5R
  conditionalT1 = clamp(conditionalT1, 0.1, 0.68);

  const pActive = 1 - pNeither;
  const pT1BeforeSL = pActive * conditionalT1;
  const pSLBeforeT1 = pActive * (1 - conditionalT1);

  // Conditional probability of continuing from T1 to T2 without hitting trailing/original SL
  const extraT2Dist = Math.max(0.2, t2Atr - t1Atr);
  const t2Continuation = clamp(slAtr / (slAtr + extraT2Dist * 1.15), 0.18, 0.62);
  const pT2BeforeSL = pT1BeforeSL * t2Continuation;
  const pT1OnlyBeforeSL = pT1BeforeSL - pT2BeforeSL;

  // Convert to percentages summing strictly to 100.0
  const rawP2 = Math.round(pT2BeforeSL * 1000) / 10;
  const rawP1Only = Math.round(pT1OnlyBeforeSL * 1000) / 10;
  const rawPSL = Math.round(pSLBeforeT1 * 1000) / 10;
  const rawPNeither = Math.round((100 - rawP2 - rawP1Only - rawPSL) * 10) / 10;

  const probTarget2BeforeSL = Math.max(1, rawP2);
  const probT1OnlyBeforeSL = Math.max(1, rawP1Only);
  const probSLBeforeTarget1 = Math.max(1, rawPSL);
  const probNeitherBeforeExpiry = Math.max(0, Math.round((100 - probTarget2BeforeSL - probT1OnlyBeforeSL - probSLBeforeTarget1) * 10) / 10);
  const probTarget1BeforeSL = Math.round((probT1OnlyBeforeSL + probTarget2BeforeSL) * 10) / 10;

  const calibrationStatus =
    n >= 50 ? "CALIBRATED" : n >= 30 ? "PROVISIONAL" : n > 0 ? "EXPERIMENTAL" : "UNBACKTESTED";

  return {
    probTarget1BeforeSL,
    probT1OnlyBeforeSL,
    probTarget2BeforeSL,
    probSLBeforeTarget1,
    probNeitherBeforeExpiry,
    totalPct: Math.round((probT1OnlyBeforeSL + probTarget2BeforeSL + probSLBeforeTarget1 + probNeitherBeforeExpiry) * 10) / 10,
    horizonLabel: input.horizonLabel ?? "Same-session intraday (by 15:15 IST)",
    sampleSize: n,
    isExperimental: n < 30,
    calibrationStatus,
    methodology:
      n >= 30
        ? `Empirical Bayesian shrinkage (N=${n}) over ATR barrier geometry & regime features`
        : n === 0
          ? "UNBACKTESTED (N=0 out-of-sample trades): ATR barrier diffusion prior only — no stored walk-forward backtest"
          : `EXPERIMENTAL (N=${n} < 30): ATR barrier diffusion prior with bounded trend/volume adjustment`,
  };
}

/**
 * Separate directional probabilities for News / Event analysis (never conflated with trade target probabilities).
 */
export function computeNewsDirectionalProbabilities(
  analogueReturnsPct: number[],
  horizonLabel = "Next-session EOD"
): NewsDirectionalProbabilities {
  const n = analogueReturnsPct.length;
  if (n === 0) {
    return {
      bullishPct: 33.3,
      bearishPct: 33.3,
      neutralPct: 33.4,
      horizonLabel,
      sampleSize: 0,
      isExperimental: true,
      basis: "No verified historical analogues available — uniform uninformative prior",
    };
  }

  // Threshold ±0.5% defines meaningful directional reaction vs neutral noise
  let bull = 0;
  let bear = 0;
  let neut = 0;
  for (const r of analogueReturnsPct) {
    if (r > 0.5) bull++;
    else if (r < -0.5) bear++;
    else neut++;
  }

  // Laplace smoothing with alpha = 1 per class to avoid extreme 0%/100% on small N
  const denom = n + 3;
  const bullishPct = Math.round(((bull + 1) / denom) * 1000) / 10;
  const bearishPct = Math.round(((bear + 1) / denom) * 1000) / 10;
  const neutralPct = Math.round((100 - bullishPct - bearishPct) * 10) / 10;

  return {
    bullishPct,
    bearishPct,
    neutralPct,
    horizonLabel,
    sampleSize: n,
    isExperimental: n < 30,
    basis: `Laplace-smoothed empirical distribution across ${n} historical analogues`,
  };
}

/**
 * Computes full out-of-sample calibration & trading performance metrics from resolved outcomes.
 * Automatically marks strategies `DOWNGRADED` or `DISABLED` when performance deteriorates.
 */
export function computeCalibrationMetrics(records: ResolvedOutcomeRecord[]): CalibrationMetrics {
  const n = records.length;
  if (n === 0) {
    return {
      sampleSize: 0,
      isExperimental: true,
      winRatePct: 0,
      brierScore: null,
      logLoss: null,
      expectancyInr: 0,
      profitFactor: null,
      maxDrawdownInr: 0,
      totalGrossPnlInr: 0,
      totalNetPnlInr: 0,
      totalCostsInr: 0,
      strategyHealth: "UNBACKTESTED",
      healthReason: "UNBACKTESTED: No stored out-of-sample resolved trades (N=0). Minimum 30 resolved trades required for calibration.",
      calibrationBins: [],
    };
  }

  let wins = 0;
  let brierSum = 0;
  let logLossSum = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let totalGrossPnlInr = 0;
  let totalNetPnlInr = 0;
  let totalCostsInr = 0;

  // Equity curve for max drawdown (chronological)
  const chronological = [...records].sort((a, b) => a.resolvedAt.localeCompare(b.resolvedAt));
  let equity = 0;
  let peak = 0;
  let maxDrawdownInr = 0;

  const binDefs = [
    { label: "0–35%", min: 0, max: 0.35 },
    { label: "35–50%", min: 0.35, max: 0.5 },
    { label: "50–65%", min: 0.5, max: 0.65 },
    { label: "65–100%", min: 0.65, max: 1.01 },
  ];
  const bins = binDefs.map((b) => ({ ...b, predSum: 0, winCount: 0, count: 0 }));

  for (const r of chronological) {
    const y = r.actualWin ? 1 : 0;
    const p = clamp(r.predictedProbWin, 0.01, 0.99);
    if (r.actualWin) wins++;

    brierSum += (p - y) ** 2;
    logLossSum += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));

    totalGrossPnlInr += r.grossPnlInr;
    totalNetPnlInr += r.netPnlInr;
    totalCostsInr += r.costsInr;

    if (r.netPnlInr > 0) grossProfit += r.netPnlInr;
    else grossLoss += Math.abs(r.netPnlInr);

    equity += r.netPnlInr;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDrawdownInr) maxDrawdownInr = dd;

    const bin = bins.find((b) => p >= b.min && p < b.max);
    if (bin) {
      bin.predSum += p;
      bin.winCount += y;
      bin.count++;
    }
  }

  const winRatePct = Math.round((wins / n) * 1000) / 10;
  const brierScore = Math.round((brierSum / n) * 10000) / 10000;
  const logLoss = Math.round((logLossSum / n) * 10000) / 10000;
  const expectancyInr = Math.round((totalNetPnlInr / n) * 100) / 100;
  const profitFactor =
    grossLoss > 0
      ? Math.round((grossProfit / grossLoss) * 100) / 100
      : grossProfit > 0
        ? 99.9
        : 0;

  // Automatic strategy health evaluation
  let strategyHealth: CalibrationMetrics["strategyHealth"] = "ACTIVE";
  let healthReason = "Out-of-sample expectancy and calibration within acceptable bounds.";

  if (n < 30) {
    strategyHealth = "EXPERIMENTAL";
    healthReason = `Sample size N=${n} < 30; statistics are provisional and marked EXPERIMENTAL.`;
  } else if (expectancyInr < 0 && brierScore > 0.28) {
    strategyHealth = "DISABLED";
    healthReason = `Negative net expectancy (₹${expectancyInr}/trade) and poor Brier calibration (${brierScore}) over N=${n} trades.`;
  } else if (expectancyInr <= 0 || (profitFactor !== null && profitFactor < 1.05) || brierScore > 0.25) {
    strategyHealth = "DOWNGRADED";
    healthReason = `Deteriorating performance (Expectancy ₹${expectancyInr}, PF ${profitFactor}, Brier ${brierScore}). Weight reduced.`;
  }

  return {
    sampleSize: n,
    isExperimental: n < 30,
    winRatePct,
    brierScore,
    logLoss,
    expectancyInr,
    profitFactor,
    maxDrawdownInr: Math.round(maxDrawdownInr * 100) / 100,
    totalGrossPnlInr: Math.round(totalGrossPnlInr * 100) / 100,
    totalNetPnlInr: Math.round(totalNetPnlInr * 100) / 100,
    totalCostsInr: Math.round(totalCostsInr * 100) / 100,
    strategyHealth,
    healthReason,
    calibrationBins: bins
      .filter((b) => b.count > 0)
      .map((b) => ({
        bucketLabel: b.label,
        predictedAvgPct: Math.round((b.predSum / b.count) * 1000) / 10,
        observedWinRatePct: Math.round((b.winCount / b.count) * 1000) / 10,
        count: b.count,
      })),
  };
}
