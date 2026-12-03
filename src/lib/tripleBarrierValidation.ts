/**
 * Phase 7 — Triple-Barrier Labeling & Expanding Purged/Embargoed Walk-Forward Validation
 *
 * Implements López de Prado's financial ML labeling and leakage-free validation methodology
 * adapted clean-room for Indian NSE intraday equity trading (Groww costs + slippage):
 *
 * 1. Volatility-Adjusted Triple-Barrier Labeling (`labelTripleBarrier`):
 *    - Upper profit-taking barrier: `entryPrice +/- ptAtrMult * ATR(14)`
 *    - Lower stop-loss barrier:     `entryPrice -/+ slAtrMult * ATR(14)`
 *    - Vertical time-expiry barrier: `maxHoldingBars` closed candles
 *    - Conservative SL-before-TP tie-break when both barriers touch inside the same candle
 *    - Adverse gap-through-SL fill at bar open
 *    - Records exact `[eventStartIndex, eventEndIndex]` span for purging overlapping labels
 *
 * 2. Expanding Chronological Purged + Embargoed Walk-Forward Validation (`runPurgedWalkForwardValidation`):
 *    - Multiple expanding chronological folds (no random k-fold shuffling ever)
 *    - Purging: drops any TRAIN label whose `eventEndIndex >= testStartIndex`
 *    - Embargo: enforces `embargoBars` gap between folds to eliminate autocorrelation spillover
 *    - Exact Groww brokerage, statutory taxes, slippage, and ₹2,500 / ₹50 capital/risk caps
 *    - Explicit leakage-audit verification + survivorship & multiple-testing disclosures
 */

import {
  type OHLCVCandle,
  calculateTrueATR,
  detectMarketRegimeFromCandles,
} from "./indicators";
import {
  DEFAULT_RISK_CONFIG,
  estimateIndianIntradayCosts,
  type RiskConfig,
} from "./riskEngine";
import {
  extractCausalFeatureRowV2,
  type CausalFeatureRowV2,
} from "./featureEngineeringPipeline";
import { fitL2LogisticRegression } from "./walkForwardEngine";

export type TripleBarrierOutcome =
  | "UPPER_TARGET_FIRST"
  | "STOP_LOSS_FIRST"
  | "GAP_THROUGH_STOP"
  | "TIME_EXPIRED_PROFIT"
  | "TIME_EXPIRED_LOSS"
  | "SIDEWAYS_EXPIRED"
  | "INVALIDATED_SETUP";

export interface TripleBarrierConfig {
  ptAtrMult: number; // default 1.8x ATR(14)
  slAtrMult: number; // default 1.1x ATR(14)
  maxHoldingBars: number; // vertical barrier (default 8 bars = 40 mins on 5m)
  sidewaysDeadbandPct: number; // default 0.15% deadband on time expiry
}

export const DEFAULT_TRIPLE_BARRIER_CONFIG: TripleBarrierConfig = {
  ptAtrMult: 1.8,
  slAtrMult: 1.1,
  maxHoldingBars: 8,
  sidewaysDeadbandPct: 0.15,
};

export interface TripleBarrierEvent {
  symbol: string;
  direction: "BUY" | "SHORT";
  signalBarIndex: number;
  entryBarIndex: number;
  exitBarIndex: number;
  signalTsMs: number;
  entryTsMs: number;
  exitTsMs: number;
  entryPrice: number;
  upperBarrier: number;
  stopLossBarrier: number;
  exitPrice: number;
  atr14AtSignal: number;
  outcome: TripleBarrierOutcome;
  /** +1 directional/target win, -1 stop/loss, 0 sideways expiry */
  labelClass: 1 | 0 | -1;
  actualDirection: "UP" | "DOWN" | "SIDEWAYS";
  quantity: number;
  grossPnlInr: number;
  costsInr: number;
  netPnlInr: number;
  rMultiple: number;
  holdingBars: number;
  mfePct: number;
  maePct: number;
  regimeAtSignal: string;
  featureRow: CausalFeatureRowV2;
}

export interface PurgedWalkForwardFoldResult {
  foldIndex: number;
  trainRawCount: number;
  purgedTrainCount: number;
  embargoedCount: number;
  trainEffectiveCount: number;
  testCount: number;
  trainMaxExitTsMs: number | null;
  testMinSignalTsMs: number | null;
  zeroOverlapVerified: boolean;
  testWinRatePct: number;
  testExpectancyInr: number;
  testNetPnlInr: number;
  testBrierScore: number | null;
}

export interface PurgedWalkForwardReport {
  runId: string;
  generatedAt: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  symbols: string[];
  barrierConfig: TripleBarrierConfig;
  numFolds: number;
  embargoBars: number;
  totalLabeledEvents: number;
  totalPurgedAcrossFolds: number;
  totalEmbargoedAcrossFolds: number;
  allFoldsZeroOverlapVerified: boolean;
  folds: PurgedWalkForwardFoldResult[];
  /** Aggregate strictly out-of-sample test metrics across all expanding folds */
  aggregateOos: {
    sampleSize: number;
    winCount: number;
    lossCount: number;
    sidewaysCount: number;
    winRatePct: number;
    expectancyInr: number;
    totalGrossPnlInr: number;
    totalCostsInr: number;
    totalNetPnlInr: number;
    profitFactor: number | null;
    maxDrawdownInr: number;
    sharpeRatio: number | null;
    brierScore: number | null;
    logLoss: number | null;
    outcomeDistribution: Record<TripleBarrierOutcome, number>;
  };
  /** Evaluated OOS prediction rows suitable for Phase 8 calibration & 12-dim breakdown */
  oosEvaluatedPredictions: Array<{
    symbol: string;
    sector: string;
    timestampMs: number;
    direction: "BUY" | "SHORT";
    predictedDirection: "UP" | "DOWN" | "SIDEWAYS";
    actualDirection: "UP" | "DOWN" | "SIDEWAYS";
    predictedProbWin: number;
    actualWin: boolean;
    netPnlInr: number;
    grossPnlInr: number;
    costsInr: number;
    rMultiple: number;
    regime: string;
    strategyId: string;
    pattern: string;
    rvol: number | null;
    atrPct: number | null;
    hasNewsCatalyst: boolean;
    horizonLabel: string;
  }>;
  biasAndLeakageDisclosures: string[];
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function r4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function sizeUnderRiskCaps(
  entryPrice: number,
  stopLoss: number,
  direction: "BUY" | "SHORT",
  riskConfig: RiskConfig
): number {
  const riskPerShare = Math.abs(entryPrice - stopLoss);
  if (!Number.isFinite(entryPrice) || entryPrice <= 0 || riskPerShare <= 0) return 0;
  let qty = Math.min(
    Math.floor(riskConfig.capital / entryPrice),
    Math.floor(riskConfig.maxRiskPerTrade / riskPerShare)
  );
  while (qty > 0) {
    const slCosts = estimateIndianIntradayCosts(entryPrice, stopLoss, qty, direction, riskConfig);
    if (qty * riskPerShare + slCosts.totalCosts <= riskConfig.maxRiskPerTrade) return qty;
    qty -= 1;
  }
  return 0;
}

/**
 * Labels a single intraday setup at `signalBarIndex` using volatility-adjusted Triple-Barrier Method.
 * Entry is strictly at next candle open `candles[signalBarIndex + 1].open`.
 */
export function labelTripleBarrier(params: {
  symbol: string;
  candles: OHLCVCandle[];
  signalBarIndex: number;
  direction: "BUY" | "SHORT";
  config?: Partial<TripleBarrierConfig>;
  riskConfig?: RiskConfig;
}): TripleBarrierEvent | null {
  const { symbol, candles, signalBarIndex, direction } = params;
  const cfg: TripleBarrierConfig = { ...DEFAULT_TRIPLE_BARRIER_CONFIG, ...(params.config ?? {}) };
  const riskConfig = params.riskConfig ?? DEFAULT_RISK_CONFIG;

  const entryIdx = signalBarIndex + 1;
  if (signalBarIndex < 20 || entryIdx >= candles.length) return null;

  const causalSlice = candles.slice(0, signalBarIndex + 1);
  const atr14 = calculateTrueATR(causalSlice, 14);
  if (atr14 === null || atr14 <= 0) return null;

  const featureRow = extractCausalFeatureRowV2({
    symbol,
    candles,
    signalBarIndex,
    includeCandlestickPatterns: true,
  });
  if (!featureRow) return null;

  const entryBar = candles[entryIdx];
  const entryPrice = entryBar.open;
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) return null;

  const upperBarrier =
    direction === "BUY"
      ? r2(entryPrice + atr14 * cfg.ptAtrMult)
      : r2(entryPrice - atr14 * cfg.ptAtrMult);
  const stopLossBarrier =
    direction === "BUY"
      ? r2(entryPrice - atr14 * cfg.slAtrMult)
      : r2(entryPrice + atr14 * cfg.slAtrMult);

  if (
    (direction === "BUY" && (stopLossBarrier >= entryPrice || upperBarrier <= entryPrice)) ||
    (direction === "SHORT" && (stopLossBarrier <= entryPrice || upperBarrier >= entryPrice))
  ) {
    return null;
  }

  const quantity = sizeUnderRiskCaps(entryPrice, stopLossBarrier, direction, riskConfig);
  if (quantity <= 0) return null;

  const maxExitIdx = Math.min(candles.length - 1, entryIdx + Math.max(1, cfg.maxHoldingBars) - 1);
  let exitIdx = maxExitIdx;
  let exitPrice = candles[maxExitIdx].close;
  let outcome: TripleBarrierOutcome = "SIDEWAYS_EXPIRED";

  let maxFav = 0;
  let maxAdv = 0;

  for (let i = entryIdx; i <= maxExitIdx; i++) {
    const bar = candles[i];
    if (direction === "BUY") {
      maxFav = Math.max(maxFav, ((bar.high - entryPrice) / entryPrice) * 100);
      maxAdv = Math.max(maxAdv, ((entryPrice - bar.low) / entryPrice) * 100);

      if (bar.open <= stopLossBarrier) {
        outcome = "GAP_THROUGH_STOP";
        exitPrice = bar.open;
        exitIdx = i;
        break;
      }
      // Conservative stop-before-target tie-break when both touch in same bar
      if (bar.low <= stopLossBarrier) {
        outcome = "STOP_LOSS_FIRST";
        exitPrice = stopLossBarrier;
        exitIdx = i;
        break;
      }
      if (bar.high >= upperBarrier) {
        outcome = "UPPER_TARGET_FIRST";
        exitPrice = upperBarrier;
        exitIdx = i;
        break;
      }
    } else {
      maxFav = Math.max(maxFav, ((entryPrice - bar.low) / entryPrice) * 100);
      maxAdv = Math.max(maxAdv, ((bar.high - entryPrice) / entryPrice) * 100);

      if (bar.open >= stopLossBarrier) {
        outcome = "GAP_THROUGH_STOP";
        exitPrice = bar.open;
        exitIdx = i;
        break;
      }
      if (bar.high >= stopLossBarrier) {
        outcome = "STOP_LOSS_FIRST";
        exitPrice = stopLossBarrier;
        exitIdx = i;
        break;
      }
      if (bar.low <= upperBarrier) {
        outcome = "UPPER_TARGET_FIRST";
        exitPrice = upperBarrier;
        exitIdx = i;
        break;
      }
    }
  }

  const rawMovePct = ((exitPrice - entryPrice) / entryPrice) * 100;
  const signedMovePct = direction === "BUY" ? rawMovePct : -rawMovePct;

  if (outcome === "SIDEWAYS_EXPIRED") {
    if (Math.abs(rawMovePct) < cfg.sidewaysDeadbandPct) {
      outcome = "SIDEWAYS_EXPIRED";
    } else if (signedMovePct > 0) {
      outcome = "TIME_EXPIRED_PROFIT";
    } else {
      outcome = "TIME_EXPIRED_LOSS";
    }
  }

  const grossPnlInr = r2(
    direction === "BUY" ? (exitPrice - entryPrice) * quantity : (entryPrice - exitPrice) * quantity
  );
  const costs = estimateIndianIntradayCosts(entryPrice, exitPrice, quantity, direction, riskConfig);
  const netPnlInr = r2(grossPnlInr - costs.totalCosts);
  const riskInr = Math.max(1, quantity * Math.abs(entryPrice - stopLossBarrier));
  const rMultiple = r2(netPnlInr / riskInr);

  const labelClass: 1 | 0 | -1 =
    outcome === "UPPER_TARGET_FIRST" || (outcome === "TIME_EXPIRED_PROFIT" && netPnlInr > 0)
      ? 1
      : outcome === "SIDEWAYS_EXPIRED"
        ? 0
        : -1;

  const actualDirection: "UP" | "DOWN" | "SIDEWAYS" =
    Math.abs(rawMovePct) < cfg.sidewaysDeadbandPct
      ? "SIDEWAYS"
      : rawMovePct > 0
        ? "UP"
        : "DOWN";

  const regimeAtSignal =
    causalSlice.length >= 25 ? detectMarketRegimeFromCandles(causalSlice) : "unknown";

  return {
    symbol: symbol.trim().toUpperCase(),
    direction,
    signalBarIndex,
    entryBarIndex: entryIdx,
    exitBarIndex: exitIdx,
    signalTsMs: candles[signalBarIndex].timestamp,
    entryTsMs: entryBar.timestamp,
    exitTsMs: candles[exitIdx].timestamp,
    entryPrice: r2(entryPrice),
    upperBarrier,
    stopLossBarrier,
    exitPrice: r2(exitPrice),
    atr14AtSignal: r4(atr14),
    outcome,
    labelClass,
    actualDirection,
    quantity,
    grossPnlInr,
    costsInr: costs.totalCosts,
    netPnlInr,
    rMultiple,
    holdingBars: exitIdx - entryIdx + 1,
    mfePct: r2(maxFav),
    maePct: r2(maxAdv),
    regimeAtSignal,
    featureRow,
  };
}

/**
 * Purges any training events whose holding interval `[signalTsMs, exitTsMs]` overlaps
 * with the test window `[testStartTsMs, testEndTsMs]` and enforces an embargo window
 * around the test boundary to prevent overlapping-label and autocorrelation contamination.
 */
export function purgeAndEmbargoTrainingEvents(params: {
  trainEvents: TripleBarrierEvent[];
  testStartTsMs: number;
  embargoMs: number;
}): {
  cleanTrainEvents: TripleBarrierEvent[];
  purgedCount: number;
  embargoedCount: number;
} {
  const { trainEvents, testStartTsMs, embargoMs } = params;
  const cleanTrainEvents: TripleBarrierEvent[] = [];
  let purgedCount = 0;
  let embargoedCount = 0;

  for (const ev of trainEvents) {
    // Purge: label exit extends into or beyond the test window start
    if (ev.exitTsMs >= testStartTsMs) {
      purgedCount += 1;
      continue;
    }
    // Embargo: label exit sits too close to the test boundary
    if (embargoMs > 0 && ev.exitTsMs > testStartTsMs - embargoMs) {
      embargoedCount += 1;
      continue;
    }
    cleanTrainEvents.push(ev);
  }

  return { cleanTrainEvents, purgedCount, embargoedCount };
}

/**
 * Runs Expanding Chronological Purged + Embargoed Walk-Forward Validation
 * across multiple NSE equity OHLCV series using Triple-Barrier labels and Groww execution costs.
 */
export function runPurgedWalkForwardValidation(params: {
  series: Array<{ symbol: string; sector?: string; candles: OHLCVCandle[] }>;
  timeframe?: "1m" | "5m" | "15m" | "1d";
  barrierConfig?: Partial<TripleBarrierConfig>;
  riskConfig?: RiskConfig;
  numFolds?: number;
  embargoBars?: number;
  barStride?: number;
}): PurgedWalkForwardReport {
  const timeframe = params.timeframe ?? "5m";
  const barrierConfig: TripleBarrierConfig = {
    ...DEFAULT_TRIPLE_BARRIER_CONFIG,
    ...(params.barrierConfig ?? {}),
  };
  const riskConfig = params.riskConfig ?? DEFAULT_RISK_CONFIG;
  const numFolds = Math.max(2, Math.min(6, params.numFolds ?? 3));
  const embargoBars = Math.max(1, params.embargoBars ?? 3);
  const stride = Math.max(1, params.barStride ?? 3);

  const barMs =
    timeframe === "1m"
      ? 60_000
      : timeframe === "15m"
        ? 15 * 60_000
        : timeframe === "1d"
          ? 86_400_000
          : 5 * 60_000;
  const embargoMs = embargoBars * barMs;

  const sectorBySym = new Map<string, string>();
  const allEvents: TripleBarrierEvent[] = [];

  for (const item of params.series) {
    const sym = item.symbol.trim().toUpperCase();
    sectorBySym.set(sym, item.sector ?? "NSE Equity");
    const candles = item.candles;
    if (candles.length < 50) continue;

    const maxSigIdx = candles.length - barrierConfig.maxHoldingBars - 2;
    for (let i = 30; i <= maxSigIdx; i += stride) {
      // Determine causal directional proposal from short-term EMA/VWAP trend so each bar generates 1 realistic setup
      const slice = candles.slice(0, i + 1);
      const curr = slice[slice.length - 1];
      const prev5 = slice[slice.length - 6];
      const direction: "BUY" | "SHORT" = curr.close >= prev5.close ? "BUY" : "SHORT";
      const ev = labelTripleBarrier({
        symbol: sym,
        candles,
        signalBarIndex: i,
        direction,
        config: barrierConfig,
        riskConfig,
      });
      if (ev) allEvents.push(ev);
    }
  }

  // Chronologically sort all events by signal timestamp
  allEvents.sort((a, b) => a.signalTsMs - b.signalTsMs);

  const folds: PurgedWalkForwardFoldResult[] = [];
  const oosEvaluatedPredictions: PurgedWalkForwardReport["oosEvaluatedPredictions"] = [];
  const outcomeDistribution: Record<TripleBarrierOutcome, number> = {
    UPPER_TARGET_FIRST: 0,
    STOP_LOSS_FIRST: 0,
    GAP_THROUGH_STOP: 0,
    TIME_EXPIRED_PROFIT: 0,
    TIME_EXPIRED_LOSS: 0,
    SIDEWAYS_EXPIRED: 0,
    INVALIDATED_SETUP: 0,
  };

  let totalPurged = 0;
  let totalEmbargoed = 0;
  let aggWins = 0;
  let aggLosses = 0;
  let aggSideways = 0;
  let aggGross = 0;
  let aggCosts = 0;
  let aggNet = 0;
  let grossWinSum = 0;
  let grossLossSum = 0;
  let equity = 0;
  let peak = 0;
  let maxDd = 0;
  let brierSum = 0;
  let logLossSum = 0;
  const netReturns: number[] = [];

  if (allEvents.length >= (numFolds + 1) * 4) {
    // Expanding walk-forward: initial train occupies first 40%, remaining 60% split into `numFolds` contiguous test blocks
    const initialTrainCount = Math.floor(allEvents.length * 0.4);
    const remaining = allEvents.length - initialTrainCount;
    const foldSize = Math.max(3, Math.floor(remaining / numFolds));

    for (let f = 0; f < numFolds; f++) {
      const testStartIdx = initialTrainCount + f * foldSize;
      const testEndIdx = f === numFolds - 1 ? allEvents.length : Math.min(allEvents.length, testStartIdx + foldSize);
      if (testStartIdx >= allEvents.length || testEndIdx <= testStartIdx) break;

      const rawTrain = allEvents.slice(0, testStartIdx);
      const testEvents = allEvents.slice(testStartIdx, testEndIdx);
      const testStartTsMs = testEvents[0].signalTsMs;

      const { cleanTrainEvents, purgedCount, embargoedCount } = purgeAndEmbargoTrainingEvents({
        trainEvents: rawTrain,
        testStartTsMs,
        embargoMs,
      });
      totalPurged += purgedCount;
      totalEmbargoed += embargoedCount;

      const trainMaxExitTsMs =
        cleanTrainEvents.length > 0
          ? Math.max(...cleanTrainEvents.map((e) => e.exitTsMs))
          : null;
      const zeroOverlapVerified = trainMaxExitTsMs === null || trainMaxExitTsMs < testStartTsMs;

      // Fit L2 Logistic model strictly on purged+embargoed expanding training fold
      const trainX = cleanTrainEvents.map((e) => e.featureRow.vector);
      const trainY = cleanTrainEvents.map((e) => (e.netPnlInr > 0 ? 1 : 0));
      const model = fitL2LogisticRegression(trainX, trainY, {
        learningRate: 0.07,
        l2Lambda: 0.25,
        epochs: 140,
      });

      let foldWins = 0;
      let foldNet = 0;
      let foldBrierSum = 0;

      for (const ev of testEvents) {
        const pWin = Math.max(0.05, Math.min(0.95, model.predictProba(ev.featureRow.vector)));
        const actualWin = ev.netPnlInr > 0;
        const y = actualWin ? 1 : 0;

        if (actualWin) foldWins++;
        foldNet += ev.netPnlInr;
        foldBrierSum += (pWin - y) ** 2;

        outcomeDistribution[ev.outcome] += 1;
        if (ev.outcome === "SIDEWAYS_EXPIRED") aggSideways++;
        if (actualWin) aggWins++;
        else aggLosses++;

        aggGross += ev.grossPnlInr;
        aggCosts += ev.costsInr;
        aggNet += ev.netPnlInr;
        netReturns.push(ev.netPnlInr);
        if (ev.netPnlInr > 0) grossWinSum += ev.netPnlInr;
        else if (ev.netPnlInr < 0) grossLossSum += Math.abs(ev.netPnlInr);

        equity += ev.netPnlInr;
        if (equity > peak) peak = equity;
        if (peak - equity > maxDd) maxDd = peak - equity;

        brierSum += (pWin - y) ** 2;
        logLossSum += -(y * Math.log(pWin) + (1 - y) * Math.log(1 - pWin));

        const predDir: "UP" | "DOWN" | "SIDEWAYS" =
          pWin < 0.45 ? "SIDEWAYS" : ev.direction === "BUY" ? "UP" : "DOWN";

        oosEvaluatedPredictions.push({
          symbol: ev.symbol,
          sector: sectorBySym.get(ev.symbol) ?? "NSE Equity",
          timestampMs: ev.signalTsMs,
          direction: ev.direction,
          predictedDirection: predDir,
          actualDirection: ev.actualDirection,
          predictedProbWin: r4(pWin),
          actualWin,
          netPnlInr: ev.netPnlInr,
          grossPnlInr: ev.grossPnlInr,
          costsInr: ev.costsInr,
          rMultiple: ev.rMultiple,
          regime: ev.regimeAtSignal,
          strategyId: "TRIPLE_BARRIER_L2_WALKFORWARD",
          pattern: ev.featureRow.values.breakout_10bar_flag !== 0 ? "BREAKOUT_10BAR" : "TREND_CONTINUATION",
          rvol: ev.featureRow.values.rvol_20 ?? null,
          atrPct: ev.featureRow.values.atr14_pct ?? null,
          hasNewsCatalyst: (ev.featureRow.values.news_materiality_norm ?? 0) > 0,
          horizonLabel: `${barrierConfig.maxHoldingBars}x${timeframe}`,
        });
      }

      folds.push({
        foldIndex: f + 1,
        trainRawCount: rawTrain.length,
        purgedTrainCount: purgedCount,
        embargoedCount,
        trainEffectiveCount: cleanTrainEvents.length,
        testCount: testEvents.length,
        trainMaxExitTsMs,
        testMinSignalTsMs: testStartTsMs,
        zeroOverlapVerified,
        testWinRatePct: testEvents.length > 0 ? r2((foldWins / testEvents.length) * 100) : 0,
        testExpectancyInr: testEvents.length > 0 ? r2(foldNet / testEvents.length) : 0,
        testNetPnlInr: r2(foldNet),
        testBrierScore: testEvents.length > 0 ? r4(foldBrierSum / testEvents.length) : null,
      });
    }
  }

  const n = oosEvaluatedPredictions.length;
  let sharpeRatio: number | null = null;
  if (n >= 5) {
    const mean = netReturns.reduce((s, v) => s + v, 0) / n;
    const variance = netReturns.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
    const std = Math.sqrt(variance);
    sharpeRatio = std > 1e-6 ? r2((mean / std) * Math.sqrt(Math.min(252, n))) : 0;
  }

  return {
    runId: `pwf-${Date.now()}`,
    generatedAt: new Date().toISOString(),
    timeframe,
    symbols: params.series.map((s) => s.symbol.trim().toUpperCase()),
    barrierConfig,
    numFolds: folds.length,
    embargoBars,
    totalLabeledEvents: allEvents.length,
    totalPurgedAcrossFolds: totalPurged,
    totalEmbargoedAcrossFolds: totalEmbargoed,
    allFoldsZeroOverlapVerified: folds.length > 0 && folds.every((f) => f.zeroOverlapVerified),
    folds,
    aggregateOos: {
      sampleSize: n,
      winCount: aggWins,
      lossCount: aggLosses,
      sidewaysCount: aggSideways,
      winRatePct: n > 0 ? r2((aggWins / n) * 100) : 0,
      expectancyInr: n > 0 ? r2(aggNet / n) : 0,
      totalGrossPnlInr: r2(aggGross),
      totalCostsInr: r2(aggCosts),
      totalNetPnlInr: r2(aggNet),
      profitFactor: grossLossSum > 0 ? r2(grossWinSum / grossLossSum) : grossWinSum > 0 ? 99 : null,
      maxDrawdownInr: r2(maxDd),
      sharpeRatio,
      brierScore: n > 0 ? r4(brierSum / n) : null,
      logLoss: n > 0 ? r4(logLossSum / n) : null,
      outcomeDistribution,
    },
    oosEvaluatedPredictions,
    biasAndLeakageDisclosures: [
      "Zero look-ahead & zero overlapping-label contamination: all training labels exiting on or after test fold start are purged, plus embargo gap enforced.",
      "Conservative execution: next-candle open entry, stop-loss-before-target same-bar tie-break, adverse gap fills, and exact Groww intraday brokerage/taxes/slippage.",
      "Survivorship bias disclosure: evaluated symbols come from the currently active liquid NSE universe; delisted historical constituents are not included.",
      "Multiple-testing disclosure: parameter sweeps across many strategies inflate apparent Sharpe unless held-out OOS sample N >= 30 across multiple regimes.",
    ],
  };
}
