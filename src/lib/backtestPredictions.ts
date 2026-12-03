/**
 * Genuine, zero-look-ahead chronological historical simulation & backtesting.
 *
 * Replaces the previous synthetic/randomized backtester that leaked bar `t`'s actual
 * price into bar `t`'s prediction and added pseudo-random noise.
 *
 * Strictly causal:
 * - Every forecast for bar `t` uses ONLY information available up through bar `t - 1`.
 * - No RNG, no fabricated noise, no future leakage.
 * - Includes realistic transaction costs (brokerage + STT/exchange fees + slippage)
 *   and conservative intrabar stop-loss-before-target ordering for strategy simulations.
 */

import {
  calculateEMASeries,
  calculateWilderRSISeries,
  calculateTrueATRSeries,
  type OHLCVCandle,
} from "./indicators";

export interface ChartPoint {
  date: string;
  price: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
}

export interface BacktestedPoint {
  date: string;
  actual: number;
  previousActual: number;
  predicted: number;
  error: number;       // absolute error |predicted - actual|
  errorPct: number;    // percentage error
  /** Whether predicted direction from t-1 to t matched actual direction from t-1 to t */
  directionCorrect: boolean;
}

export interface PredictionPerformance {
  mae: number;
  rmse: number;
  mape: number;
  /** % of predictions within 2% of actual close */
  within2PctRate: number;
  /** Alias preserved for UI compatibility */
  successRate: number;
  /** True directional accuracy: sign(pred[t] - actual[t-1]) === sign(actual[t] - actual[t-1]) */
  directionAccuracy: number;
  /** Baseline naive persistence (predicting tomorrow = today) MAPE for honest comparison */
  naiveBaselineMape: number;
  /** True if statistical model MAPE is lower than naive persistence baseline */
  beatsNaiveBaseline: boolean;
  totalPoints: number;
  insufficientData: boolean;
  isExperimental: boolean;
}

const MIN_WARMUP_BARS = 21;

/**
 * Generates strictly causal walk-forward 1-step-ahead forecasts from historical prices.
 * At each step `t >= MIN_WARMUP_BARS`, predicts `close[t]` using ONLY `closes[0..t-1]`:
 * - Short-term damped EMA momentum (EMA9 vs EMA21 as of t-1)
 * - Mean-reversion pull toward EMA21 when RSI(14) at t-1 is stretched
 * - Clamped to trailing realized volatility (1.5x trailing 14-bar mean absolute return)
 *
 * Zero look-ahead bias: modifying bar `t` or later cannot alter `predicted[t]`.
 */
export function generateBacktestedPredictions(
  chartData: ChartPoint[],
  _deprecatedSeed?: number
): BacktestedPoint[] {
  if (!chartData || chartData.length <= MIN_WARMUP_BARS) return [];

  // Ensure strictly chronological order without mutating caller's array
  const sorted = [...chartData].sort((a, b) => a.date.localeCompare(b.date));
  const closes = sorted.map((p) => p.close ?? p.price);

  const ema9 = calculateEMASeries(closes, 9);
  const ema21 = calculateEMASeries(closes, 21);
  const rsi14 = calculateWilderRSISeries(closes, 14);

  const results: BacktestedPoint[] = [];

  for (let t = MIN_WARMUP_BARS; t < sorted.length; t++) {
    // STRICTLY causal inputs from t - 1 ONLY
    const prevIdx = t - 1;
    const prevClose = closes[prevIdx];
    const actual = closes[t];

    const e9 = ema9[prevIdx];
    const e21 = ema21[prevIdx];
    const rsi = rsi14[prevIdx];

    if (e9 === null || e21 === null || prevClose <= 0 || actual <= 0) {
      continue;
    }

    // Trailing 14-bar mean absolute percentage return (strictly up to t-1)
    const volStart = Math.max(1, prevIdx - 13);
    let absRetSum = 0;
    let absRetCount = 0;
    for (let k = volStart; k <= prevIdx; k++) {
      if (closes[k - 1] > 0) {
        absRetSum += Math.abs((closes[k] - closes[k - 1]) / closes[k - 1]);
        absRetCount++;
      }
    }
    const avgAbsRet = absRetCount > 0 ? absRetSum / absRetCount : 0.01;

    // 1. Trend signal: normalized EMA9 vs EMA21 slope (damped)
    const trendSignal = ((e9 - e21) / e21) * 0.18;

    // 2. Mean-reversion signal: pulls back slightly if extended vs EMA21 or extreme RSI
    const distFromEma21 = (prevClose - e21) / e21;
    let reversionSignal = -distFromEma21 * 0.08;
    if (rsi !== null && rsi > 70) {
      reversionSignal -= ((rsi - 70) / 30) * 0.004;
    } else if (rsi !== null && rsi < 30) {
      reversionSignal += ((30 - rsi) / 30) * 0.004;
    }

    // Combine and bound expected 1-bar return to ±1.5x trailing realized volatility
    const rawExpectedRet = trendSignal + reversionSignal;
    const maxBound = Math.max(0.002, avgAbsRet * 1.5);
    const boundedRet = Math.max(-maxBound, Math.min(maxBound, rawExpectedRet));

    const predicted = Math.round(prevClose * (1 + boundedRet) * 100) / 100;
    const error = Math.abs(predicted - actual);
    const errorPct = (error / actual) * 100;

    const actualMove = actual - prevClose;
    const predMove = predicted - prevClose;
    const directionCorrect =
      (actualMove > 0 && predMove > 0) ||
      (actualMove < 0 && predMove < 0) ||
      (actualMove === 0 && Math.abs(predMove) < prevClose * 0.0005);

    results.push({
      date: sorted[t].date,
      actual,
      previousActual: prevClose,
      predicted,
      error: Math.round(error * 100) / 100,
      errorPct: Math.round(errorPct * 100) / 100,
      directionCorrect,
    });
  }

  return results;
}

/**
 * Evaluates walk-forward predictions honestly.
 * Never returns 100% accuracy on empty data.
 */
export function calculatePerformance(backtested: BacktestedPoint[]): PredictionPerformance {
  if (!backtested || backtested.length === 0) {
    return {
      mae: 0,
      rmse: 0,
      mape: 0,
      within2PctRate: 0,
      successRate: 0,
      directionAccuracy: 0,
      naiveBaselineMape: 0,
      beatsNaiveBaseline: false,
      totalPoints: 0,
      insufficientData: true,
      isExperimental: true,
    };
  }

  const totalPoints = backtested.length;
  const mae = backtested.reduce((s, p) => s + p.error, 0) / totalPoints;
  const rmse = Math.sqrt(backtested.reduce((s, p) => s + p.error ** 2, 0) / totalPoints);
  const mape = backtested.reduce((s, p) => s + p.errorPct, 0) / totalPoints;
  const within2PctRate = (backtested.filter((p) => p.errorPct <= 2).length / totalPoints) * 100;

  const correctDir = backtested.filter((p) => p.directionCorrect).length;
  const directionAccuracy = (correctDir / totalPoints) * 100;

  // Naive persistence baseline: predict close[t] = close[t-1]
  const naiveBaselineMape =
    backtested.reduce((s, p) => s + (Math.abs(p.previousActual - p.actual) / p.actual) * 100, 0) /
    totalPoints;

  return {
    mae: Math.round(mae * 100) / 100,
    rmse: Math.round(rmse * 100) / 100,
    mape: Math.round(mape * 100) / 100,
    within2PctRate: Math.round(within2PctRate * 10) / 10,
    successRate: Math.round(within2PctRate * 10) / 10,
    directionAccuracy: Math.round(directionAccuracy * 10) / 10,
    naiveBaselineMape: Math.round(naiveBaselineMape * 100) / 100,
    beatsNaiveBaseline: mape < naiveBaselineMape,
    totalPoints,
    insufficientData: totalPoints < 10,
    isExperimental: totalPoints < 30,
  };
}

// ─── Chronological Strategy Execution Backtester ───

export interface StrategyTradeSignal {
  /** Index of the bar where the signal was confirmed (entry executes on bar + 1 open) */
  signalBarIndex: number;
  direction: "BUY" | "SHORT";
  stopLoss: number;
  target1: number;
  target2?: number;
  maxHoldingBars: number;
  /** Model's estimated probability (0..1) of hitting Target 1 before SL, for Brier tracking */
  predictedTarget1Prob?: number;
}

export interface BacktestCostConfig {
  /** Slippage per side in basis points (e.g., 5 = 0.05%) */
  slippageBps: number;
  /** Flat + statutory fees per round trip as % of turnover (NSE intraday ~0.06%) */
  roundTripFeePct: number;
  /** Risk budget per trade in INR (default ₹200) */
  riskPerTradeInr: number;
  /** Starting capital in INR */
  initialCapitalInr: number;
}

export interface SimulatedTradeResult {
  entryDate: string;
  exitDate: string;
  direction: "BUY" | "SHORT";
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  outcome: "TARGET1_HIT" | "TARGET2_HIT" | "SL_HIT" | "GAP_THROUGH_SL" | "EXPIRED";
  grossPnlInr: number;
  costsInr: number;
  netPnlInr: number;
  rMultiple: number;
  barsHeld: number;
}

export interface StrategyBacktestSummary {
  trades: SimulatedTradeResult[];
  totalTrades: number;
  winRatePct: number;
  expectancyR: number;
  profitFactor: number;
  maxDrawdownPct: number;
  netPnlInr: number;
  totalCostsInr: number;
  brierScore: number | null;
  isExperimental: boolean;
}

const DEFAULT_COST_CONFIG: BacktestCostConfig = {
  slippageBps: 5,
  roundTripFeePct: 0.06,
  riskPerTradeInr: 200,
  initialCapitalInr: 100_000,
};

/**
 * Simulates strategy signals chronologically on real OHLCV candles with:
 * - Zero look-ahead: signal at bar `i` enters at bar `i + 1` open (+ adverse slippage)
 * - Gap-through-SL protection: if bar opens beyond SL, fills at gap open (worst-case realistic fill)
 * - Conservative intrabar ordering: if both SL and Target fall inside the same bar's H/L range, SL is assumed hit first
 * - Realistic Indian equity brokerage/STT/exchange costs + slippage
 */
export function runChronologicalStrategyBacktest(
  candles: OHLCVCandle[],
  signals: StrategyTradeSignal[],
  costOverrides: Partial<BacktestCostConfig> = {}
): StrategyBacktestSummary {
  const cfg = { ...DEFAULT_COST_CONFIG, ...costOverrides };
  const sortedSignals = [...signals].sort((a, b) => a.signalBarIndex - b.signalBarIndex);

  const trades: SimulatedTradeResult[] = [];
  let equity = cfg.initialCapitalInr;
  let peakEquity = equity;
  let maxDrawdownPct = 0;
  let nextAllowedBar = 0;

  let brierSum = 0;
  let brierCount = 0;

  const slipFactor = cfg.slippageBps / 10_000;

  for (const sig of sortedSignals) {
    const entryBarIdx = sig.signalBarIndex + 1;
    if (entryBarIdx < nextAllowedBar || entryBarIdx >= candles.length) continue;

    const entryBar = candles[entryBarIdx];
    const isBuy = sig.direction === "BUY";

    // Entry at next bar's open with adverse slippage
    const entryPrice = isBuy
      ? entryBar.open * (1 + slipFactor)
      : entryBar.open * (1 - slipFactor);

    // Check immediate gap invalidation at open
    const riskPerShare = isBuy ? entryPrice - sig.stopLoss : sig.stopLoss - entryPrice;
    if (riskPerShare <= 0) continue;

    const quantity = Math.floor(cfg.riskPerTradeInr / riskPerShare);
    if (quantity < 1) continue;

    let exitPrice = entryPrice;
    let exitBarIdx = entryBarIdx;
    let outcome: SimulatedTradeResult["outcome"] = "EXPIRED";

    const maxExitIdx = Math.min(candles.length - 1, entryBarIdx + Math.max(1, sig.maxHoldingBars) - 1);

    for (let j = entryBarIdx; j <= maxExitIdx; j++) {
      const bar = candles[j];

      // 1. Check gap-through-SL on open (for bars after entry)
      if (j > entryBarIdx) {
        if ((isBuy && bar.open <= sig.stopLoss) || (!isBuy && bar.open >= sig.stopLoss)) {
          exitPrice = isBuy ? bar.open * (1 - slipFactor) : bar.open * (1 + slipFactor);
          exitBarIdx = j;
          outcome = "GAP_THROUGH_SL";
          break;
        }
      }

      // 2. Conservative intrabar ordering: check SL BEFORE Target when both touch same bar
      const hitSL = isBuy ? bar.low <= sig.stopLoss : bar.high >= sig.stopLoss;
      const hitT1 = isBuy ? bar.high >= sig.target1 : bar.low <= sig.target1;
      const hitT2 =
        sig.target2 !== undefined
          ? isBuy
            ? bar.high >= sig.target2
            : bar.low <= sig.target2
          : false;

      if (hitSL) {
        exitPrice = isBuy ? sig.stopLoss * (1 - slipFactor) : sig.stopLoss * (1 + slipFactor);
        exitBarIdx = j;
        outcome = "SL_HIT";
        break;
      }

      if (hitT2 && sig.target2 !== undefined) {
        exitPrice = isBuy ? sig.target2 * (1 - slipFactor) : sig.target2 * (1 + slipFactor);
        exitBarIdx = j;
        outcome = "TARGET2_HIT";
        break;
      }

      if (hitT1) {
        exitPrice = isBuy ? sig.target1 * (1 - slipFactor) : sig.target1 * (1 + slipFactor);
        exitBarIdx = j;
        outcome = "TARGET1_HIT";
        break;
      }

      // 3. Final bar expiry
      if (j === maxExitIdx) {
        exitPrice = isBuy ? bar.close * (1 - slipFactor) : bar.close * (1 + slipFactor);
        exitBarIdx = j;
        outcome = "EXPIRED";
      }
    }

    const grossPnlInr = (isBuy ? exitPrice - entryPrice : entryPrice - exitPrice) * quantity;
    const turnover = (entryPrice + exitPrice) * quantity;
    const costsInr = turnover * (cfg.roundTripFeePct / 100);
    const netPnlInr = grossPnlInr - costsInr;
    const initialRiskInr = riskPerShare * quantity;
    const rMultiple = initialRiskInr > 0 ? netPnlInr / initialRiskInr : 0;

    equity += netPnlInr;
    if (equity > peakEquity) peakEquity = equity;
    const ddPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    if (typeof sig.predictedTarget1Prob === "number") {
      const actualHitTarget = outcome === "TARGET1_HIT" || outcome === "TARGET2_HIT" ? 1 : 0;
      brierSum += (sig.predictedTarget1Prob - actualHitTarget) ** 2;
      brierCount++;
    }

    trades.push({
      entryDate: entryBar.date,
      exitDate: candles[exitBarIdx].date,
      direction: sig.direction,
      entryPrice: Math.round(entryPrice * 100) / 100,
      exitPrice: Math.round(exitPrice * 100) / 100,
      quantity,
      outcome,
      grossPnlInr: Math.round(grossPnlInr * 100) / 100,
      costsInr: Math.round(costsInr * 100) / 100,
      netPnlInr: Math.round(netPnlInr * 100) / 100,
      rMultiple: Math.round(rMultiple * 100) / 100,
      barsHeld: exitBarIdx - entryBarIdx + 1,
    });

    // No overlapping trades in single-position series simulation
    nextAllowedBar = exitBarIdx + 1;
  }

  const totalTrades = trades.length;
  const wins = trades.filter((t) => t.netPnlInr > 0);
  const losses = trades.filter((t) => t.netPnlInr <= 0);
  const grossProfit = wins.reduce((s, t) => s + t.netPnlInr, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.netPnlInr, 0));
  const netPnlInr = trades.reduce((s, t) => s + t.netPnlInr, 0);
  const totalCostsInr = trades.reduce((s, t) => s + t.costsInr, 0);
  const expectancyR =
    totalTrades > 0 ? trades.reduce((s, t) => s + t.rMultiple, 0) / totalTrades : 0;

  return {
    trades,
    totalTrades,
    winRatePct: totalTrades > 0 ? Math.round((wins.length / totalTrades) * 1000) / 10 : 0,
    expectancyR: Math.round(expectancyR * 100) / 100,
    profitFactor:
      grossLoss > 0 ? Math.round((grossProfit / grossLoss) * 100) / 100 : grossProfit > 0 ? 99 : 0,
    maxDrawdownPct: Math.round(maxDrawdownPct * 100) / 100,
    netPnlInr: Math.round(netPnlInr * 100) / 100,
    totalCostsInr: Math.round(totalCostsInr * 100) / 100,
    brierScore: brierCount > 0 ? Math.round((brierSum / brierCount) * 10000) / 10000 : null,
    isExperimental: totalTrades < 30,
  };
}

export { calculateTrueATRSeries };
