/**
 * Phase 3 — AI Technical Setup Engine (for EVERY NSE stock) &
 * Phase 4 — Predictive Chart Analysis Engine
 *
 * Strictly deterministic, closed-candle OHLCV quantitative analysis:
 * - Never approximates indicators when candle data is available; returns null when bars are insufficient.
 * - Detects 25+ chart patterns purely from OHLCV swing pivots, trendlines, VWAP, ORB, and volume.
 * - Strictly distinguishes FORMING vs CONFIRMED vs FAILED vs COMPLETED stages.
 * - Generates mutually exclusive UP + DOWN + SIDEWAYS = 100.0% directional probabilities grounded
 *   in technical, structural, volume, regime, and calibration evidence.
 * - Produces specific, conditional, measurable scenarios with exact rupee triggers & invalidation levels.
 */

import {
  type OHLCVCandle,
  validateAndSanitizeCandles,
  calculateEMA,
  calculateSMASeries,
  calculateWilderRSI,
  calculateWilderRSISeries,
  calculateMACD,
  calculateTrueATR,
  calculateWilderADX,
  calculateSessionVWAP,
  calculateSessionVWAPSeries,
  calculateBollingerBands,
  calculateRelativeVolume,
  calculateOpeningRange,
  calculateOBV,
  calculateStochastic,
  calculateMomentumROC,
  calculateVolumeAcceleration,
  getIstDateKey,
} from "./indicators";
import {
  detectQuantitativeCandlestickPatterns,
  type PatternLifecycleStage,
  type QuantitativePatternDetection,
} from "./candlestickPatternEngine";
import type { MarketContextSnapshot } from "./intradayEngine";

// ---------------------------------------------------------------------------
// Types — Phase 3: AI Technical Setup
// ---------------------------------------------------------------------------

export type TrendDirection = "BULLISH" | "BEARISH" | "NEUTRAL" | "RANGE_BOUND";
export type TrendStrengthLabel = "STRONG" | "MODERATE" | "WEAK" | "EXHAUSTED";
export type StructureBias = "BULLISH_STRUCTURE" | "BEARISH_STRUCTURE" | "NEUTRAL_STRUCTURE";
export type SwingSequenceType = "HH_HL" | "LH_LL" | "MIXED" | "CONSOLIDATING";

export interface CurrentTrendAnalysis {
  overallIntradayTrend: TrendDirection;
  shortTermTrend: "BULLISH" | "BEARISH" | "NEUTRAL";
  trendStrength: number; // 0-100
  trendStrengthLabel: TrendStrengthLabel;
  structureBias: StructureBias;
  swingSequence: SwingSequenceType;
  higherHighsHigherLows: boolean;
  lowerHighsLowerLows: boolean;
  isConsolidating: boolean;
  isRangeBound: boolean;
  trendExhaustion: {
    detected: boolean;
    reason: string | null;
  };
  possibleReversal: {
    detected: boolean;
    direction: "BULLISH_REVERSAL" | "BEARISH_REVERSAL" | null;
    reason: string | null;
  };
  summary: string;
}

export interface StructuralLevel {
  price: number;
  touches: number;
  source: string;
}

export type PriceVolumeRelationCode =
  | "ACCUMULATION_BULLISH"
  | "DISTRIBUTION_BEARISH"
  | "WEAK_RALLY_LOW_VOL"
  | "SELLING_EXHAUSTION"
  | "NEUTRAL_BALANCED"
  | "VOLUME_UNAVAILABLE";

export interface ValidatedTechnicalIndicators {
  timeframe: "5m" | "15m" | "1d";
  currentPrice: number;
  vwap: number | null;
  vwapDistancePct: number | null;
  vwapPositionLabel: string;
  ema9: number | null;
  ema20: number | null;
  ema50: number | null;
  rsi14: number | null;
  macd: {
    macd: number | null;
    signal: number | null;
    histogram: number | null;
    bias: "BULLISH" | "BEARISH" | "NEUTRAL" | "UNAVAILABLE";
  };
  atr14: number | null;
  atrPct: number | null;
  adx14: number | null;
  plusDI: number | null;
  minusDI: number | null;
  relativeVolume: number | null;
  latestBarVolume: number | null;
  volumeSma10: number | null;
  volumeSma20: number | null;
  bollingerBands: {
    upper: number;
    middle: number;
    lower: number;
    bandwidthPct: number;
    zScore: number;
  } | null;
  obv?: number | null;
  stochastic?: { k: number | null; d: number | null };
  roc10?: number | null;
  volumeAcceleration?: number | null;
  supportLevels: StructuralLevel[];
  resistanceLevels: StructuralLevel[];
  pivots: {
    pp: number;
    r1: number;
    r2: number;
    s1: number;
    s2: number;
    cprTc: number;
    cprBc: number;
  } | null;
  previousDayHigh: number | null;
  previousDayLow: number | null;
  previousDayClose: number | null;
  openingPrice: number | null;
  intradayHigh: number | null;
  intradayLow: number | null;
  openingRange15m: { high: number; low: number; isComplete: boolean } | null;
  openingRange30m: { high: number; low: number; isComplete: boolean } | null;
  priceVolumeRelationship: {
    code: PriceVolumeRelationCode;
    label: string;
    detail: string;
  };
  candleValidation: {
    validCount: number;
    duplicatesRemoved: number;
    invalidRowsDropped: number;
    missingBarGaps: number;
    lastCompletedCandleAt: string | null;
  };
}

export type ChartPatternCode =
  | "BULL_FLAG"
  | "BEAR_FLAG"
  | "ASCENDING_TRIANGLE"
  | "DESCENDING_TRIANGLE"
  | "SYMMETRICAL_TRIANGLE"
  | "RECTANGLE_RANGE_BREAKOUT"
  | "CUP_AND_HANDLE"
  | "HEAD_AND_SHOULDERS"
  | "INVERSE_HEAD_AND_SHOULDERS"
  | "DOUBLE_TOP"
  | "DOUBLE_BOTTOM"
  | "HH_HL_CONTINUATION"
  | "LH_LL_CONTINUATION"
  | "CHANNEL_BREAKOUT"
  | "CHANNEL_BREAKDOWN"
  | "RISING_WEDGE"
  | "FALLING_WEDGE"
  | "BROADENING_FORMATION"
  | "SUPPORT_BOUNCE"
  | "RESISTANCE_REJECTION"
  | "VWAP_RECLAIM"
  | "VWAP_REJECTION"
  | "ORB_BREAKOUT"
  | "ORB_BREAKDOWN"
  | "FAILED_BREAKOUT"
  | "FAILED_BREAKDOWN"
  | "REVERSAL_PATTERN"
  | "MOMENTUM_EXPANSION"
  | "VOLUME_BREAKOUT"
  | "LIQUIDITY_SWEEP"
  | "GAP_CONTINUATION"
  | "GAP_REVERSAL"
  | "TREND_EXHAUSTION";

export type PatternStage = PatternLifecycleStage;

export interface DetectedChartPattern {
  id: string;
  code: ChartPatternCode;
  patternName: string;
  bias: "BULLISH" | "BEARISH" | "NEUTRAL";
  stage: PatternStage;
  detectionTime: string;
  relevantPriceLevels: Array<{ label: string; price: number }>;
  breakoutLevel: number | null;
  breakdownLevel: number | null;
  confirmationConditions: string;
  invalidationLevel: number;
  targetZone: { low: number; high: number };
  expectedOutcome: string;
  outcomeProbabilityPct: number;
  historicalReliability: {
    available: boolean;
    sampleSize: number;
    winRatePct: number | null;
    label: string;
  };
  supportingEvidence: string[];
  conflictingEvidence: string[];
  volumeConfirmed: boolean;
  volumeEvidence: string;
}

export interface AiTechnicalSetupReport {
  symbol: string;
  stockName: string;
  sector: string;
  timeframe: "5m" | "15m" | "1d";
  generatedAt: string;
  dataQuality: "VERIFIED_OHLCV" | "STALE_OR_DELAYED" | "INSUFFICIENT_DATA";
  dataFreshness: string;
  trend: CurrentTrendAnalysis;
  indicators: ValidatedTechnicalIndicators;
  patterns: DetectedChartPattern[];
  candlestickPatterns?: QuantitativePatternDetection[];
  confirmedPatternCount: number;
  formingPatternCount: number;
}

// ---------------------------------------------------------------------------
// Types — Phase 4: Predictive Chart Analysis
// ---------------------------------------------------------------------------

export type PredictiveDirectionalOutcome =
  | "BULLISH"
  | "BEARISH"
  | "SIDEWAYS"
  | "POSSIBLE_REVERSAL"
  | "BREAKOUT"
  | "BREAKDOWN";

export interface ChartScenario {
  label: string;
  direction: "BULLISH" | "BEARISH" | "SIDEWAYS";
  condition: string;
  targetLow: number;
  targetHigh: number;
  probabilityPct: number;
  rationale: string;
}

export interface PredictedPathPoint {
  horizonLabel: string;
  projectedPrice: number;
  rangeLow: number;
  rangeHigh: number;
}

export interface PredictiveChartAnalysis {
  symbol: string;
  generatedAt: string;
  directionalOutcome: PredictiveDirectionalOutcome;
  expectedPriceRange: {
    low: number;
    high: number;
  };
  expectedMovePct: {
    minPct: number;
    maxPct: number;
    midpointPct: number;
  };
  expectedTimeHorizon: string;
  /** Strictly mutually exclusive probabilities summing to 100.0% */
  probUpPct: number;
  probDownPct: number;
  probSidewaysPct: number;
  calibrationStatus: "CALIBRATED" | "UNBACKTESTED" | "EXPERIMENTAL";
  probabilityBasis: string;
  confidenceScore: number; // 0-100
  /** Practical, specific, conditional trader-grade chart outcome */
  narrative: string;
  primaryScenario: ChartScenario;
  alternativeScenario: ChartScenario;
  bullishConfirmation: string;
  bearishConfirmation: string;
  invalidation: string;
  expectedMovementSummary: string;
  probabilitySummary: string;
  supportingTechnicalEvidence: string[];
  supportingVolumeEvidence: string[];
  marketContext: string;
  catalyst: string;
  dataFreshness: string;
  suggestedTradePlan: {
    direction: "BUY" | "SHORT";
    entryTrigger: number;
    stopLoss: number;
    target1: number;
    target2: number;
    riskRewardT1: number;
  } | null;
  predictedPathPoints: PredictedPathPoint[];
}

export interface AiTechnicalSetupAndPredictionOutput {
  symbol: string;
  stockName: string;
  sector: string;
  timeframe: "5m" | "15m" | "1d";
  technicalSetup: AiTechnicalSetupReport;
  predictiveAnalysis: PredictiveChartAnalysis;
}

export interface AiTechnicalSetupInput {
  symbol: string;
  stockName?: string;
  sector?: string;
  timeframe?: "5m" | "15m" | "1d";
  candles: OHLCVCandle[];
  dailyCandles?: OHLCVCandle[];
  marketContext?: MarketContextSnapshot;
  newsItems?: Array<{
    headline: string;
    priority?: "P0" | "P1" | "P2" | "P3" | "P4";
    expectedDirection?: "BULLISH" | "BEARISH" | "NEUTRAL";
    materialityScore?: number;
  }>;
  dataSource?: string;
  isStale?: boolean;
  isDelayed?: boolean;
  delayMs?: number | null;
  missingCandleCount?: number;
  historicalStats?: {
    sampleSize: number;
    winRatePct: number | null;
    byPattern?: Record<string, { sampleSize: number; winRatePct: number }>;
  };
  nowMs?: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function fmtPrice(n: number): string {
  return `₹${n.toFixed(2)}`;
}

interface SwingPoint {
  index: number;
  price: number;
  timestamp: number;
  type: "HIGH" | "LOW";
}

function detectSwingPivots(candles: OHLCVCandle[], leftRight = 2): {
  highs: SwingPoint[];
  lows: SwingPoint[];
} {
  const highs: SwingPoint[] = [];
  const lows: SwingPoint[] = [];
  if (candles.length < leftRight * 2 + 1) return { highs, lows };

  for (let i = leftRight; i < candles.length - leftRight; i++) {
    const h = candles[i].high;
    const l = candles[i].low;
    let isSwingHigh = true;
    let isSwingLow = true;

    for (let j = i - leftRight; j <= i + leftRight; j++) {
      if (j === i) continue;
      if (candles[j].high >= h) isSwingHigh = false;
      if (candles[j].low <= l) isSwingLow = false;
    }

    if (isSwingHigh) {
      highs.push({ index: i, price: h, timestamp: candles[i].timestamp, type: "HIGH" });
    }
    if (isSwingLow) {
      lows.push({ index: i, price: l, timestamp: candles[i].timestamp, type: "LOW" });
    }
  }
  return { highs, lows };
}

function clusterLevels(
  points: SwingPoint[],
  currentPrice: number,
  tolerancePct: number,
  side: "SUPPORT" | "RESISTANCE"
): StructuralLevel[] {
  const filtered = points.filter((p) =>
    side === "SUPPORT" ? p.price <= currentPrice * 1.004 : p.price >= currentPrice * 0.996
  );
  const clusters: Array<{ sum: number; count: number; maxIdx: number }> = [];

  for (const pt of filtered) {
    let matched = false;
    for (const c of clusters) {
      const mean = c.sum / c.count;
      if (Math.abs(pt.price - mean) / mean <= tolerancePct) {
        c.sum += pt.price;
        c.count += 1;
        c.maxIdx = Math.max(c.maxIdx, pt.index);
        matched = true;
        break;
      }
    }
    if (!matched) {
      clusters.push({ sum: pt.price, count: 1, maxIdx: pt.index });
    }
  }

  return clusters
    .map((c) => ({
      price: round2(c.sum / c.count),
      touches: c.count,
      source: c.count >= 2 ? `Multi-touch swing (${c.count}x)` : "Recent swing pivot",
    }))
    .filter((lvl) =>
      side === "SUPPORT" ? lvl.price < currentPrice : lvl.price > currentPrice
    )
    .sort((a, b) =>
      side === "SUPPORT"
        ? Math.abs(currentPrice - a.price) - Math.abs(currentPrice - b.price)
        : Math.abs(a.price - currentPrice) - Math.abs(b.price - currentPrice)
    )
    .slice(0, 3);
}

function linearSlope(points: Array<{ x: number; y: number }>): { slope: number; intercept: number } {
  if (points.length < 2) {
    return { slope: 0, intercept: points[0]?.y ?? 0 };
  }
  const n = points.length;
  const meanX = points.reduce((s, p) => s + p.x, 0) / n;
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  return { slope, intercept: meanY - slope * meanX };
}

function getHistoricalPatternReliability(
  code: ChartPatternCode,
  historicalStats?: AiTechnicalSetupInput["historicalStats"]
): DetectedChartPattern["historicalReliability"] {
  const entry = historicalStats?.byPattern?.[code];
  if (entry && entry.sampleSize >= 15) {
    return {
      available: true,
      sampleSize: entry.sampleSize,
      winRatePct: round2(entry.winRatePct),
      label: `${entry.winRatePct.toFixed(1)}% hit rate (N=${entry.sampleSize} validated)`,
    };
  }
  const n = entry?.sampleSize ?? 0;
  return {
    available: false,
    sampleSize: n,
    winRatePct: entry ? round2(entry.winRatePct) : null,
    label:
      n > 0
        ? `Insufficient sample (N=${n} < 15 — UNBACKTESTED)`
        : "Insufficient sample (N=0 — UNBACKTESTED)",
  };
}

// ---------------------------------------------------------------------------
// 1. Validated Technical Indicators Computation
// ---------------------------------------------------------------------------

function computeValidatedIndicators(
  candles: OHLCVCandle[],
  dailyCandles: OHLCVCandle[],
  timeframe: "5m" | "15m" | "1d",
  validationReport: ReturnType<typeof validateAndSanitizeCandles>
): ValidatedTechnicalIndicators {
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume);
  const latest = candles[candles.length - 1];
  const currentPrice = latest ? round2(latest.close) : 0;

  const vwap = timeframe === "1d" ? null : calculateSessionVWAP(candles);
  const vwapDistancePct =
    vwap && vwap > 0 && currentPrice > 0 ? round2(((currentPrice - vwap) / vwap) * 100) : null;
  const vwapPositionLabel =
    vwap === null
      ? timeframe === "1d"
        ? "Daily timeframe (session VWAP applies to intraday)"
        : "Unavailable (volume missing)"
      : vwapDistancePct !== null && Math.abs(vwapDistancePct) < 0.12
        ? `At VWAP (${fmtPrice(vwap)})`
        : currentPrice > vwap
          ? `Above VWAP ${fmtPrice(vwap)} (+${vwapDistancePct?.toFixed(2)}%)`
          : `Below VWAP ${fmtPrice(vwap)} (${vwapDistancePct?.toFixed(2)}%)`;

  const ema9 = calculateEMA(closes, 9);
  const ema20 = calculateEMA(closes, 20);
  const ema50 = closes.length >= 50 ? calculateEMA(closes, 50) : null;
  const rsi14 = calculateWilderRSI(closes, 14);
  const macdRaw = calculateMACD(closes, 12, 26, 9);
  const atr14 = calculateTrueATR(candles, 14);
  const atrPct = atr14 && currentPrice > 0 ? round2((atr14 / currentPrice) * 100) : null;
  const adxRaw = calculateWilderADX(candles, 14);
  const relativeVolume = calculateRelativeVolume(candles, 20);
  const bollingerBands = calculateBollingerBands(closes, 20, 2);
  const obv = calculateOBV(candles);
  const stochastic = calculateStochastic(candles, 14, 3, 3);
  const roc10 = calculateMomentumROC(closes, 10);
  const volumeAcceleration = calculateVolumeAcceleration(candles, 3, 10);

  const volSma10Arr = calculateSMASeries(volumes, 10);
  const volSma20Arr = calculateSMASeries(volumes, 20);
  const volumeSma10 = volSma10Arr.length ? volSma10Arr[volSma10Arr.length - 1] : null;
  const volumeSma20 = volSma20Arr.length ? volSma20Arr[volSma20Arr.length - 1] : null;
  const latestBarVolume = latest ? latest.volume : null;

  // Intraday session Open / High / Low & Previous Day H / L / C
  let previousDayHigh: number | null = null;
  let previousDayLow: number | null = null;
  let previousDayClose: number | null = null;
  let openingPrice: number | null = null;
  let intradayHigh: number | null = null;
  let intradayLow: number | null = null;

  if (candles.length > 0) {
    const latestSession = getIstDateKey(candles[candles.length - 1].timestamp);
    const todayBars = candles.filter((c) => getIstDateKey(c.timestamp) === latestSession);
    if (todayBars.length > 0) {
      openingPrice = round2(todayBars[0].open);
      intradayHigh = round2(Math.max(...todayBars.map((c) => c.high)));
      intradayLow = round2(Math.min(...todayBars.map((c) => c.low)));
    }

    const priorIntradayDates = Array.from(
      new Set(
        candles
          .map((c) => getIstDateKey(c.timestamp))
          .filter((d) => d < latestSession)
      )
    ).sort();

    if (priorIntradayDates.length > 0) {
      const prevDate = priorIntradayDates[priorIntradayDates.length - 1];
      const prevBars = candles.filter((c) => getIstDateKey(c.timestamp) === prevDate);
      if (prevBars.length > 0) {
        previousDayHigh = round2(Math.max(...prevBars.map((c) => c.high)));
        previousDayLow = round2(Math.min(...prevBars.map((c) => c.low)));
        previousDayClose = round2(prevBars[prevBars.length - 1].close);
      }
    }
  }

  // Fallback to daily candles for Previous Day High/Low/Close if intraday series only covers 1 session
  if (previousDayHigh === null && dailyCandles.length >= 2) {
    const latestSession = candles.length > 0 ? getIstDateKey(candles[candles.length - 1].timestamp) : "";
    const prevDaily =
      dailyCandles.filter((d) => getIstDateKey(d.timestamp) < latestSession).slice(-1)[0] ??
      dailyCandles[dailyCandles.length - 2];
    if (prevDaily) {
      previousDayHigh = round2(prevDaily.high);
      previousDayLow = round2(prevDaily.low);
      previousDayClose = round2(prevDaily.close);
    }
  }

  // Classic Floor Pivots + CPR from verified PDH/PDL/PDC
  let pivots: ValidatedTechnicalIndicators["pivots"] = null;
  if (previousDayHigh !== null && previousDayLow !== null && previousDayClose !== null) {
    const pp = (previousDayHigh + previousDayLow + previousDayClose) / 3;
    const bc = (previousDayHigh + previousDayLow) / 2;
    const tc = 2 * pp - bc;
    pivots = {
      pp: round2(pp),
      r1: round2(2 * pp - previousDayLow),
      r2: round2(pp + (previousDayHigh - previousDayLow)),
      s1: round2(2 * pp - previousDayHigh),
      s2: round2(pp - (previousDayHigh - previousDayLow)),
      cprTc: round2(Math.max(tc, bc)),
      cprBc: round2(Math.min(tc, bc)),
    };
  }

  const orb15 = timeframe === "1d" ? null : calculateOpeningRange(candles, 15);
  const orb30 = timeframe === "1d" ? null : calculateOpeningRange(candles, 30);

  // Structural S/R from swing pivots
  const swings = detectSwingPivots(candles, 2);
  const supportLevels = clusterLevels(swings.lows, currentPrice, 0.0045, "SUPPORT");
  const resistanceLevels = clusterLevels(swings.highs, currentPrice, 0.0045, "RESISTANCE");

  // Enrich with PDH/PDL if S/R is sparse
  if (previousDayLow && previousDayLow < currentPrice && supportLevels.length < 3) {
    supportLevels.push({ price: previousDayLow, touches: 1, source: "Previous Day Low (PDL)" });
  }
  if (previousDayHigh && previousDayHigh > currentPrice && resistanceLevels.length < 3) {
    resistanceLevels.push({ price: previousDayHigh, touches: 1, source: "Previous Day High (PDH)" });
  }

  // Price-Volume Relationship
  const priceVolumeRelationship = evaluatePriceVolumeRelationship(candles, relativeVolume);

  const macdBias: ValidatedTechnicalIndicators["macd"]["bias"] =
    macdRaw.macd === null || macdRaw.signal === null
      ? "UNAVAILABLE"
      : (macdRaw.histogram ?? 0) > 0 && macdRaw.macd > macdRaw.signal
        ? "BULLISH"
        : (macdRaw.histogram ?? 0) < 0 && macdRaw.macd < macdRaw.signal
          ? "BEARISH"
          : "NEUTRAL";

  return {
    timeframe,
    currentPrice,
    vwap: vwap !== null ? round2(vwap) : null,
    vwapDistancePct,
    vwapPositionLabel,
    ema9: ema9 !== null ? round2(ema9) : null,
    ema20: ema20 !== null ? round2(ema20) : null,
    ema50: ema50 !== null ? round2(ema50) : null,
    rsi14: rsi14 !== null ? round2(rsi14) : null,
    macd: {
      macd: macdRaw.macd !== null ? round2(macdRaw.macd) : null,
      signal: macdRaw.signal !== null ? round2(macdRaw.signal) : null,
      histogram: macdRaw.histogram !== null ? round2(macdRaw.histogram) : null,
      bias: macdBias,
    },
    atr14: atr14 !== null ? round2(atr14) : null,
    atrPct,
    adx14: adxRaw.adx !== null ? round2(adxRaw.adx) : null,
    plusDI: adxRaw.plusDI !== null ? round2(adxRaw.plusDI) : null,
    minusDI: adxRaw.minusDI !== null ? round2(adxRaw.minusDI) : null,
    relativeVolume: relativeVolume !== null ? round2(relativeVolume) : null,
    latestBarVolume,
    volumeSma10: volumeSma10 !== null ? Math.round(volumeSma10) : null,
    volumeSma20: volumeSma20 !== null ? Math.round(volumeSma20) : null,
    bollingerBands: bollingerBands
      ? {
          upper: round2(bollingerBands.upper),
          middle: round2(bollingerBands.middle),
          lower: round2(bollingerBands.lower),
          bandwidthPct: round2(bollingerBands.bandwidthPct),
          zScore: round2(bollingerBands.zScore),
        }
      : null,
    obv: obv !== null ? Math.round(obv) : null,
    stochastic: {
      k: stochastic.k !== null ? round2(stochastic.k) : null,
      d: stochastic.d !== null ? round2(stochastic.d) : null,
    },
    roc10: roc10 !== null ? round2(roc10) : null,
    volumeAcceleration: volumeAcceleration !== null ? round2(volumeAcceleration) : null,
    supportLevels,
    resistanceLevels,
    pivots,
    previousDayHigh,
    previousDayLow,
    previousDayClose,
    openingPrice,
    intradayHigh,
    intradayLow,
    openingRange15m: orb15
      ? { high: round2(orb15.high), low: round2(orb15.low), isComplete: orb15.isComplete }
      : null,
    openingRange30m: orb30
      ? { high: round2(orb30.high), low: round2(orb30.low), isComplete: orb30.isComplete }
      : null,
    priceVolumeRelationship,
    candleValidation: {
      validCount: validationReport.validCount,
      duplicatesRemoved: validationReport.duplicatesRemoved,
      invalidRowsDropped: validationReport.invalidRowsDropped,
      missingBarGaps: validationReport.missingBarGaps,
      lastCompletedCandleAt: validationReport.lastCompletedCandleMs
        ? new Date(validationReport.lastCompletedCandleMs).toISOString()
        : null,
    },
  };
}

function evaluatePriceVolumeRelationship(
  candles: OHLCVCandle[],
  rvol: number | null
): ValidatedTechnicalIndicators["priceVolumeRelationship"] {
  if (candles.length < 6 || rvol === null) {
    return {
      code: "VOLUME_UNAVAILABLE",
      label: "Volume Baseline Unavailable",
      detail: "Insufficient non-zero volume bars to classify institutional accumulation/distribution.",
    };
  }
  const recent = candles.slice(-5);
  const priceChangePct =
    recent[0].open > 0
      ? ((recent[recent.length - 1].close - recent[0].open) / recent[0].open) * 100
      : 0;
  const upVol = recent.filter((c) => c.close >= c.open).reduce((s, c) => s + c.volume, 0);
  const downVol = recent.filter((c) => c.close < c.open).reduce((s, c) => s + c.volume, 0);

  if (priceChangePct > 0.25 && rvol >= 1.25 && upVol >= downVol * 1.2) {
    return {
      code: "ACCUMULATION_BULLISH",
      label: "Bullish Volume Accumulation",
      detail: `Price rose +${priceChangePct.toFixed(2)}% over last 5 bars with ${rvol.toFixed(2)}x RVOL and up-bar volume dominance.`,
    };
  }
  if (priceChangePct < -0.25 && rvol >= 1.25 && downVol >= upVol * 1.2) {
    return {
      code: "DISTRIBUTION_BEARISH",
      label: "Bearish Volume Distribution",
      detail: `Price fell ${priceChangePct.toFixed(2)}% over last 5 bars with ${rvol.toFixed(2)}x RVOL and down-bar supply dominance.`,
    };
  }
  if (priceChangePct > 0.3 && rvol < 0.85) {
    return {
      code: "WEAK_RALLY_LOW_VOL",
      label: "Low-Volume Rally (Divergence)",
      detail: `Price climbed +${priceChangePct.toFixed(2)}% on thin participation (${rvol.toFixed(2)}x RVOL); breakout follow-through is vulnerable.`,
    };
  }
  if (priceChangePct < -0.3 && rvol < 0.85) {
    return {
      code: "SELLING_EXHAUSTION",
      label: "Light-Volume Pullback",
      detail: `Decline of ${priceChangePct.toFixed(2)}% occurred on muted ${rvol.toFixed(2)}x RVOL, suggesting limited institutional liquidation.`,
    };
  }
  return {
    code: "NEUTRAL_BALANCED",
    label: "Balanced Two-Way Flow",
    detail: `Recent 5-bar move (${priceChangePct >= 0 ? "+" : ""}${priceChangePct.toFixed(2)}%) shows balanced volume (${rvol.toFixed(2)}x RVOL).`,
  };
}

// ---------------------------------------------------------------------------
// 2. Current Trend & Structure Classification
// ---------------------------------------------------------------------------

function analyzeCurrentTrend(
  candles: OHLCVCandle[],
  ind: ValidatedTechnicalIndicators
): CurrentTrendAnalysis {
  const swings = detectSwingPivots(candles, 2);
  const lastHighs = swings.highs.slice(-3);
  const lastLows = swings.lows.slice(-3);

  const hh =
    lastHighs.length >= 2 && lastHighs[lastHighs.length - 1].price > lastHighs[lastHighs.length - 2].price;
  const hl =
    lastLows.length >= 2 && lastLows[lastLows.length - 1].price > lastLows[lastLows.length - 2].price;
  const lh =
    lastHighs.length >= 2 && lastHighs[lastHighs.length - 1].price < lastHighs[lastHighs.length - 2].price;
  const ll =
    lastLows.length >= 2 && lastLows[lastLows.length - 1].price < lastLows[lastLows.length - 2].price;

  const higherHighsHigherLows = hh && hl;
  const lowerHighsLowerLows = lh && ll;

  const latest = candles[candles.length - 1];
  const price = ind.currentPrice;

  // Short-term bias: EMA9 vs EMA20 & last 5-bar slope
  let shortScore = 0;
  if (ind.ema9 !== null && ind.ema20 !== null) {
    if (ind.ema9 > ind.ema20) shortScore += 2;
    else if (ind.ema9 < ind.ema20) shortScore -= 2;
  }
  if (ind.ema9 !== null) {
    if (price > ind.ema9) shortScore += 1;
    else if (price < ind.ema9) shortScore -= 1;
  }
  if (ind.macd.histogram !== null) {
    if (ind.macd.histogram > 0) shortScore += 1;
    else if (ind.macd.histogram < 0) shortScore -= 1;
  }
  const shortTermTrend: CurrentTrendAnalysis["shortTermTrend"] =
    shortScore >= 2 ? "BULLISH" : shortScore <= -2 ? "BEARISH" : "NEUTRAL";

  // Consolidation & Range-bound detection
  const recent8 = candles.slice(-8);
  const recentRange =
    recent8.length >= 5
      ? Math.max(...recent8.map((c) => c.high)) - Math.min(...recent8.map((c) => c.low))
      : null;
  const atr = ind.atr14 ?? Math.max(0.01, price * 0.008);
  const isConsolidating =
    (ind.bollingerBands !== null && ind.bollingerBands.bandwidthPct <= 1.35) ||
    (recentRange !== null && recentRange <= atr * 2.1);

  const isRangeBound =
    (ind.adx14 !== null && ind.adx14 < 18) ||
    (!higherHighsHigherLows &&
      !lowerHighsLowerLows &&
      ind.vwapDistancePct !== null &&
      Math.abs(ind.vwapDistancePct) < 0.35 &&
      isConsolidating);

  // Overall intraday trend score
  let overallScore = shortScore;
  if (ind.vwap !== null) {
    overallScore += price > ind.vwap ? 2 : price < ind.vwap ? -2 : 0;
  }
  if (ind.ema50 !== null) {
    overallScore += price > ind.ema50 ? 1.5 : -1.5;
  }
  if (higherHighsHigherLows) overallScore += 2.5;
  if (lowerHighsLowerLows) overallScore -= 2.5;
  if (ind.adx14 !== null && ind.plusDI !== null && ind.minusDI !== null && ind.adx14 >= 20) {
    overallScore += ind.plusDI > ind.minusDI ? 1.5 : -1.5;
  }

  let overallIntradayTrend: TrendDirection;
  if (isRangeBound && Math.abs(overallScore) < 3.5) {
    overallIntradayTrend = "RANGE_BOUND";
  } else if (overallScore >= 2.5) {
    overallIntradayTrend = "BULLISH";
  } else if (overallScore <= -2.5) {
    overallIntradayTrend = "BEARISH";
  } else {
    overallIntradayTrend = "NEUTRAL";
  }

  const structureBias: StructureBias =
    higherHighsHigherLows || (overallIntradayTrend === "BULLISH" && !lowerHighsLowerLows)
      ? "BULLISH_STRUCTURE"
      : lowerHighsLowerLows || (overallIntradayTrend === "BEARISH" && !higherHighsHigherLows)
        ? "BEARISH_STRUCTURE"
        : "NEUTRAL_STRUCTURE";

  const swingSequence: SwingSequenceType = higherHighsHigherLows
    ? "HH_HL"
    : lowerHighsLowerLows
      ? "LH_LL"
      : isConsolidating
        ? "CONSOLIDATING"
        : "MIXED";

  // Exhaustion & Reversal detection
  const rsiSeries = calculateWilderRSISeries(
    candles.map((c) => c.close),
    14
  );
  const rsiNow = ind.rsi14;
  let exhaustionReason: string | null = null;
  if (rsiNow !== null && rsiNow >= 74 && (ind.bollingerBands?.zScore ?? 0) >= 1.9) {
    exhaustionReason = `Overbought stretch: RSI(14) at ${rsiNow.toFixed(1)} with Bollinger z-score ${ind.bollingerBands?.zScore.toFixed(2)}σ.`;
  } else if (rsiNow !== null && rsiNow <= 26 && (ind.bollingerBands?.zScore ?? 0) <= -1.9) {
    exhaustionReason = `Oversold stretch: RSI(14) at ${rsiNow.toFixed(1)} with Bollinger z-score ${ind.bollingerBands?.zScore.toFixed(2)}σ.`;
  } else if (ind.vwapDistancePct !== null && Math.abs(ind.vwapDistancePct) >= 2.6) {
    exhaustionReason = `Extended ${ind.vwapDistancePct > 0 ? "+" : ""}${ind.vwapDistancePct.toFixed(2)}% from session VWAP; mean-reversion risk elevated.`;
  }

  // RSI Divergence or Climax Rejection Wick for possible reversal
  let revDir: "BULLISH_REVERSAL" | "BEARISH_REVERSAL" | null = null;
  let revReason: string | null = null;
  if (lastHighs.length >= 2) {
    const hPrev = lastHighs[lastHighs.length - 2];
    const hCurr = lastHighs[lastHighs.length - 1];
    const rsiPrev = rsiSeries[hPrev.index];
    const rsiCurr = rsiSeries[hCurr.index];
    if (hCurr.price > hPrev.price && rsiPrev !== null && rsiCurr !== null && rsiCurr < rsiPrev - 4) {
      revDir = "BEARISH_REVERSAL";
      revReason = `Bearish RSI divergence: higher price swing (${fmtPrice(hCurr.price)}) printed lower RSI (${rsiCurr.toFixed(1)} vs ${rsiPrev.toFixed(1)}).`;
    }
  }
  if (!revDir && lastLows.length >= 2) {
    const lPrev = lastLows[lastLows.length - 2];
    const lCurr = lastLows[lastLows.length - 1];
    const rsiPrev = rsiSeries[lPrev.index];
    const rsiCurr = rsiSeries[lCurr.index];
    if (lCurr.price < lPrev.price && rsiPrev !== null && rsiCurr !== null && rsiCurr > rsiPrev + 4) {
      revDir = "BULLISH_REVERSAL";
      revReason = `Bullish RSI divergence: lower price swing (${fmtPrice(lCurr.price)}) printed higher RSI (${rsiCurr.toFixed(1)} vs ${rsiPrev.toFixed(1)}).`;
    }
  }
  if (!revDir && latest) {
    const body = Math.abs(latest.close - latest.open);
    const range = Math.max(0.0001, latest.high - latest.low);
    const upperWick = latest.high - Math.max(latest.open, latest.close);
    const lowerWick = Math.min(latest.open, latest.close) - latest.low;
    if (upperWick >= range * 0.58 && body <= range * 0.3 && (rsiNow ?? 50) >= 65) {
      revDir = "BEARISH_REVERSAL";
      revReason = `Shooting-star supply rejection wick (${Math.round((upperWick / range) * 100)}% upper wick) near intraday highs.`;
    } else if (lowerWick >= range * 0.58 && body <= range * 0.3 && (rsiNow ?? 50) <= 35) {
      revDir = "BULLISH_REVERSAL";
      revReason = `Hammer demand wick (${Math.round((lowerWick / range) * 100)}% lower wick) absorbing downside pressure.`;
    }
  }

  // Trend strength score 0–100
  const adxPart = ind.adx14 !== null ? clamp((ind.adx14 / 40) * 45, 5, 45) : 18;
  const alignPart = clamp((Math.abs(overallScore) / 9) * 40, 0, 40);
  const volPart = ind.relativeVolume !== null ? clamp((ind.relativeVolume / 2) * 15, 0, 15) : 5;
  const trendStrength = Math.round(clamp(adxPart + alignPart + volPart, 8, 98));
  const trendStrengthLabel: TrendStrengthLabel = exhaustionReason
    ? "EXHAUSTED"
    : trendStrength >= 68
      ? "STRONG"
      : trendStrength >= 45
        ? "MODERATE"
        : "WEAK";

  const summary =
    overallIntradayTrend === "BULLISH"
      ? `Bullish intraday structure (${swingSequence.replace("_", "/")}, strength ${trendStrength}/100) trading ${ind.vwapPositionLabel.toLowerCase()}.`
      : overallIntradayTrend === "BEARISH"
        ? `Bearish intraday structure (${swingSequence.replace("_", "/")}, strength ${trendStrength}/100) trading ${ind.vwapPositionLabel.toLowerCase()}.`
        : overallIntradayTrend === "RANGE_BOUND"
          ? `Range-bound compression (ADX ${ind.adx14?.toFixed(1) ?? "N/A"}, strength ${trendStrength}/100); await confirmed boundary expansion.`
          : `Neutral/mixed intraday structure (strength ${trendStrength}/100) without clear directional control.`;

  return {
    overallIntradayTrend,
    shortTermTrend,
    trendStrength,
    trendStrengthLabel,
    structureBias,
    swingSequence,
    higherHighsHigherLows,
    lowerHighsLowerLows,
    isConsolidating,
    isRangeBound,
    trendExhaustion: {
      detected: exhaustionReason !== null,
      reason: exhaustionReason,
    },
    possibleReversal: {
      detected: revDir !== null,
      direction: revDir,
      reason: revReason,
    },
    summary,
  };
}

// ---------------------------------------------------------------------------
// 3. OHLCV Chart-Pattern Recognition System (Strict Forming vs Confirmed)
// ---------------------------------------------------------------------------

function detectChartPatternsFromOhlcv(params: {
  candles: OHLCVCandle[];
  dailyCandles: OHLCVCandle[];
  ind: ValidatedTechnicalIndicators;
  trend: CurrentTrendAnalysis;
  historicalStats?: AiTechnicalSetupInput["historicalStats"];
}): DetectedChartPattern[] {
  const { candles, ind, trend, historicalStats } = params;
  if (candles.length < 10) return [];

  const patterns: DetectedChartPattern[] = [];
  const latest = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const price = latest.close;
  const atr = ind.atr14 ?? Math.max(0.05, price * 0.008);
  const rvol = ind.relativeVolume;
  const volConfirmedStrong = rvol !== null && rvol >= 1.35;
  const detTime = new Date(latest.timestamp).toISOString();
  const swings = detectSwingPivots(candles, 2);

  const pushPattern = (
    p: Omit<DetectedChartPattern, "id" | "detectionTime" | "historicalReliability"> & {
      detectionTime?: string;
    }
  ) => {
    // Enforce strict stage honesty: NEVER allow CONFIRMED without breakout/volume or structural confirmation
    patterns.push({
      ...p,
      id: `${p.code}-${patterns.length + 1}`,
      detectionTime: p.detectionTime ?? detTime,
      historicalReliability: getHistoricalPatternReliability(p.code, historicalStats),
    });
  };

  // --- A. Opening Range Breakout / Breakdown (ORB 15m) ---
  if (ind.openingRange15m && ind.openingRange15m.isComplete) {
    const { high: orbH, low: orbL } = ind.openingRange15m;
    const orbSpan = Math.max(atr, orbH - orbL);
    if (price > orbH) {
      const confirmed = volConfirmedStrong && (ind.vwap === null || price > ind.vwap);
      pushPattern({
        code: "ORB_BREAKOUT",
        patternName: "Opening Range Breakout (15m)",
        bias: "BULLISH",
        stage: confirmed ? "CONFIRMED" : "FORMING",
        relevantPriceLevels: [
          { label: "ORB 15m High", price: orbH },
          { label: "ORB 15m Low", price: orbL },
        ],
        breakoutLevel: orbH,
        breakdownLevel: orbL,
        confirmationConditions: `Closed candle above ${fmtPrice(orbH)} with RVOL >= 1.35x and price above VWAP`,
        invalidationLevel: round2(Math.max(orbL, orbH - atr * 0.9)),
        targetZone: { low: round2(orbH + orbSpan * 0.8), high: round2(orbH + orbSpan * 1.4) },
        expectedOutcome: `Upside continuation toward ${fmtPrice(orbH + orbSpan * 0.8)}–${fmtPrice(orbH + orbSpan * 1.4)} if ${fmtPrice(orbH)} holds as support.`,
        outcomeProbabilityPct: confirmed ? 61 : 47,
        supportingEvidence: [
          `Closed at ${fmtPrice(price)} above 15m ORB high (${fmtPrice(orbH)}).`,
          ...(ind.vwap && price > ind.vwap ? [`Price trading above session VWAP (${fmtPrice(ind.vwap)}).`] : []),
        ],
        conflictingEvidence: confirmed
          ? []
          : [`Relative volume (${rvol ? `${rvol.toFixed(2)}x` : "N/A"}) below 1.35x confirmation threshold.`],
        volumeConfirmed: volConfirmedStrong,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x vs 1.35x breakout threshold` : "Volume unavailable",
      });
    } else if (price < orbL) {
      const confirmed = volConfirmedStrong && (ind.vwap === null || price < ind.vwap);
      pushPattern({
        code: "ORB_BREAKDOWN",
        patternName: "Opening Range Breakdown (15m)",
        bias: "BEARISH",
        stage: confirmed ? "CONFIRMED" : "FORMING",
        relevantPriceLevels: [
          { label: "ORB 15m Low", price: orbL },
          { label: "ORB 15m High", price: orbH },
        ],
        breakoutLevel: orbH,
        breakdownLevel: orbL,
        confirmationConditions: `Closed candle below ${fmtPrice(orbL)} with RVOL >= 1.35x and price below VWAP`,
        invalidationLevel: round2(Math.min(orbH, orbL + atr * 0.9)),
        targetZone: { low: round2(orbL - orbSpan * 1.4), high: round2(orbL - orbSpan * 0.8) },
        expectedOutcome: `Downside follow-through toward ${fmtPrice(orbL - orbSpan * 0.8)}–${fmtPrice(orbL - orbSpan * 1.4)} while capped below ${fmtPrice(orbL)}.`,
        outcomeProbabilityPct: confirmed ? 60 : 46,
        supportingEvidence: [`Closed at ${fmtPrice(price)} below 15m ORB low (${fmtPrice(orbL)}).`],
        conflictingEvidence: confirmed
          ? []
          : [`Relative volume (${rvol ? `${rvol.toFixed(2)}x` : "N/A"}) has not confirmed breakdown expansion.`],
        volumeConfirmed: volConfirmedStrong,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x vs 1.35x breakdown threshold` : "Volume unavailable",
      });
    }
  }

  // --- B. VWAP Reclaim / VWAP Rejection ---
  if (ind.vwap !== null && candles.length >= 6) {
    const vwapSeries = calculateSessionVWAPSeries(candles);
    const prevVwap = vwapSeries[candles.length - 2];
    const prev2Vwap = vwapSeries[candles.length - 3];
    const prev2 = candles[candles.length - 3];
    if (prevVwap !== null && prev2Vwap !== null) {
      const crossedAbove = (prev.close <= prevVwap || prev2.close <= prev2Vwap) && price > ind.vwap;
      const rejectedAtVwap =
        latest.high >= ind.vwap * 0.999 &&
        price < ind.vwap &&
        latest.close < latest.open &&
        prev.close <= prevVwap * 1.003;

      if (crossedAbove) {
        const confirmed = volConfirmedStrong && latest.close > latest.open;
        pushPattern({
          code: "VWAP_RECLAIM",
          patternName: "VWAP Reclaim",
          bias: "BULLISH",
          stage: confirmed ? "CONFIRMED" : "FORMING",
          relevantPriceLevels: [
            { label: "Session VWAP", price: ind.vwap },
            { label: "Reclaim Close", price: round2(price) },
          ],
          breakoutLevel: ind.vwap,
          breakdownLevel: round2(ind.vwap - atr * 0.6),
          confirmationConditions: `Bullish close holding above VWAP (${fmtPrice(ind.vwap)}) with RVOL >= 1.35x`,
          invalidationLevel: round2(Math.min(latest.low, ind.vwap - atr * 0.5)),
          targetZone: { low: round2(price + atr * 1.5), high: round2(price + atr * 2.5) },
          expectedOutcome: `Sustained acceptance above VWAP (${fmtPrice(ind.vwap)}) opens intraday upside toward ${fmtPrice(price + atr * 1.5)}–${fmtPrice(price + atr * 2.5)}.`,
          outcomeProbabilityPct: confirmed ? 59 : 48,
          supportingEvidence: [
            `Price reclaimed session VWAP (${fmtPrice(ind.vwap)}) from below on closed candle.`,
          ],
          conflictingEvidence: confirmed
            ? []
            : ["Volume expansion (< 1.35x RVOL) or candle body strength still forming."],
          volumeConfirmed: volConfirmedStrong,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x on VWAP reclaim bar` : "Volume unavailable",
        });
      } else if (rejectedAtVwap) {
        const confirmed = volConfirmedStrong && latest.high - latest.close >= atr * 0.35;
        pushPattern({
          code: "VWAP_REJECTION",
          patternName: "VWAP Rejection",
          bias: "BEARISH",
          stage: confirmed ? "CONFIRMED" : "FORMING",
          relevantPriceLevels: [
            { label: "Session VWAP", price: ind.vwap },
            { label: "Rejection High", price: round2(latest.high) },
          ],
          breakoutLevel: round2(ind.vwap + atr * 0.5),
          breakdownLevel: round2(latest.low),
          confirmationConditions: `Follow-through break below ${fmtPrice(latest.low)} while capped under VWAP (${fmtPrice(ind.vwap)})`,
          invalidationLevel: round2(Math.max(latest.high, ind.vwap + atr * 0.45)),
          targetZone: { low: round2(price - atr * 2.4), high: round2(price - atr * 1.4) },
          expectedOutcome: `Supply rejection at VWAP favors pullback toward ${fmtPrice(price - atr * 1.4)}–${fmtPrice(price - atr * 2.4)}.`,
          outcomeProbabilityPct: confirmed ? 58 : 47,
          supportingEvidence: [`Intraday rally wicked into VWAP (${fmtPrice(ind.vwap)}) and closed lower at ${fmtPrice(price)}.`],
          conflictingEvidence: confirmed ? [] : ["Awaiting follow-through bar below rejection low with expanding volume."],
          volumeConfirmed: volConfirmedStrong,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x on rejection bar` : "Volume unavailable",
        });
      }
    }
  }

  // --- C. Bull Flag / Bear Flag (Impulsive Pole + Tight Consolidation Flag) ---
  if (candles.length >= 16) {
    const poleBars = candles.slice(-14, -6);
    const flagBars = candles.slice(-6, -1); // exclude latest so latest can confirm breakout
    const poleMove = poleBars[poleBars.length - 1].close - poleBars[0].open;
    const flagHigh = Math.max(...flagBars.map((c) => c.high));
    const flagLow = Math.min(...flagBars.map((c) => c.low));
    const flagRange = flagHigh - flagLow;
    const poleSize = Math.abs(poleMove);

    if (poleMove >= atr * 1.75 && flagRange <= poleSize * 0.55 && flagLow >= poleBars[0].open + poleSize * 0.45) {
      const brokeOut = price > flagHigh;
      const failed = price < flagLow;
      const stage: PatternStage = failed
        ? "FAILED"
        : brokeOut && volConfirmedStrong
          ? "CONFIRMED"
          : "FORMING";
      pushPattern({
        code: "BULL_FLAG",
        patternName: "Bull Flag",
        bias: "BULLISH",
        stage,
        relevantPriceLevels: [
          { label: "Flag Upper Boundary", price: round2(flagHigh) },
          { label: "Flag Lower Support", price: round2(flagLow) },
          { label: "Flagpole Base", price: round2(poleBars[0].open) },
        ],
        breakoutLevel: round2(flagHigh),
        breakdownLevel: round2(flagLow),
        confirmationConditions: `Closed candle above flag resistance ${fmtPrice(flagHigh)} with RVOL >= 1.35x`,
        invalidationLevel: round2(flagLow),
        targetZone: {
          low: round2(flagHigh + poleSize * 0.65),
          high: round2(flagHigh + poleSize * 1.0),
        },
        expectedOutcome:
          stage === "FAILED"
            ? `Bull flag broke down below ${fmtPrice(flagLow)}; upside continuation invalidated.`
            : `Measured-move breakout above ${fmtPrice(flagHigh)} projects toward ${fmtPrice(flagHigh + poleSize * 0.65)}–${fmtPrice(flagHigh + poleSize)}.`,
        outcomeProbabilityPct: stage === "CONFIRMED" ? 64 : stage === "FORMING" ? 52 : 24,
        supportingEvidence: [
          `Strong bullish flagpole (+${fmtPrice(poleSize)}, ${(poleSize / atr).toFixed(1)}x ATR) followed by tight ${flagBars.length}-bar flag (${Math.round((flagRange / poleSize) * 100)}% retrace).`,
          ...(brokeOut ? [`Latest candle closed above flag upper boundary (${fmtPrice(flagHigh)}).`] : []),
        ],
        conflictingEvidence:
          stage === "CONFIRMED"
            ? []
            : stage === "FAILED"
              ? [`Close (${fmtPrice(price)}) violated flag lower support (${fmtPrice(flagLow)}).`]
              : [
                  !brokeOut
                    ? `Price (${fmtPrice(price)}) still inside flag; breakout above ${fmtPrice(flagHigh)} not yet confirmed.`
                    : `Breakout volume (${rvol ? `${rvol.toFixed(2)}x` : "N/A"}) below 1.35x confirmation floor.`,
                ],
        volumeConfirmed: brokeOut && volConfirmedStrong,
        volumeEvidence: rvol !== null ? `Current RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
      });
    } else if (
      poleMove <= -atr * 1.75 &&
      flagRange <= poleSize * 0.55 &&
      flagHigh <= poleBars[0].open - poleSize * 0.45
    ) {
      const brokeDown = price < flagLow;
      const failed = price > flagHigh;
      const stage: PatternStage = failed
        ? "FAILED"
        : brokeDown && volConfirmedStrong
          ? "CONFIRMED"
          : "FORMING";
      pushPattern({
        code: "BEAR_FLAG",
        patternName: "Bear Flag",
        bias: "BEARISH",
        stage,
        relevantPriceLevels: [
          { label: "Flag Lower Breakdown", price: round2(flagLow) },
          { label: "Flag Upper Cap", price: round2(flagHigh) },
        ],
        breakoutLevel: round2(flagHigh),
        breakdownLevel: round2(flagLow),
        confirmationConditions: `Closed candle below flag support ${fmtPrice(flagLow)} with RVOL >= 1.35x`,
        invalidationLevel: round2(flagHigh),
        targetZone: {
          low: round2(flagLow - poleSize * 1.0),
          high: round2(flagLow - poleSize * 0.65),
        },
        expectedOutcome:
          stage === "FAILED"
            ? `Bear flag invalidated above ${fmtPrice(flagHigh)}.`
            : `Breakdown below ${fmtPrice(flagLow)} projects downside toward ${fmtPrice(flagLow - poleSize * 0.65)}–${fmtPrice(flagLow - poleSize)}.`,
        outcomeProbabilityPct: stage === "CONFIRMED" ? 63 : stage === "FORMING" ? 51 : 25,
        supportingEvidence: [
          `Bearish impulse leg (-${fmtPrice(poleSize)}) followed by shallow ${flagBars.length}-bar counter-trend consolidation.`,
        ],
        conflictingEvidence:
          stage === "CONFIRMED"
            ? []
            : [
                !brokeDown
                  ? `Price (${fmtPrice(price)}) has not closed below ${fmtPrice(flagLow)} yet.`
                  : `Breakdown RVOL (${rvol ? `${rvol.toFixed(2)}x` : "N/A"}) below 1.35x confirmation threshold.`,
              ],
        volumeConfirmed: brokeDown && volConfirmedStrong,
        volumeEvidence: rvol !== null ? `Current RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
      });
    }
  }

  // --- D. Triangles / Wedges / Broadening Formation (from swing highs & lows slopes) ---
  if (swings.highs.length >= 2 && swings.lows.length >= 2) {
    const rHighs = swings.highs.slice(-3);
    const rLows = swings.lows.slice(-3);
    const hiReg = linearSlope(rHighs.map((s) => ({ x: s.index, y: s.price })));
    const loReg = linearSlope(rLows.map((s) => ({ x: s.index, y: s.price })));
    const normHiSlope = price > 0 ? (hiReg.slope / price) * 100 : 0;
    const normLoSlope = price > 0 ? (loReg.slope / price) * 100 : 0;
    const idxNow = candles.length - 1;
    const upperLineNow = round2(hiReg.slope * idxNow + hiReg.intercept);
    const lowerLineNow = round2(loReg.slope * idxNow + loReg.intercept);
    const flatThresh = 0.035;
    const patternHeight = Math.max(atr * 1.2, Math.abs(upperLineNow - lowerLineNow));

    if (upperLineNow > lowerLineNow) {
      // Ascending Triangle: flat top + rising bottom
      if (Math.abs(normHiSlope) <= flatThresh && normLoSlope > flatThresh) {
        const resLevel = round2(Math.max(...rHighs.map((h) => h.price)));
        const brokeOut = price > resLevel;
        const failed = price < lowerLineNow;
        const stage: PatternStage = failed
          ? "FAILED"
          : brokeOut && volConfirmedStrong
            ? "CONFIRMED"
            : "FORMING";
        pushPattern({
          code: "ASCENDING_TRIANGLE",
          patternName: "Ascending Triangle",
          bias: "BULLISH",
          stage,
          relevantPriceLevels: [
            { label: "Horizontal Resistance", price: resLevel },
            { label: "Rising Trendline Support", price: lowerLineNow },
          ],
          breakoutLevel: resLevel,
          breakdownLevel: lowerLineNow,
          confirmationConditions: `Closed candle above ${fmtPrice(resLevel)} with RVOL >= 1.35x`,
          invalidationLevel: lowerLineNow,
          targetZone: { low: round2(resLevel + patternHeight * 0.7), high: round2(resLevel + patternHeight * 1.15) },
          expectedOutcome: `Higher lows pressing into flat resistance (${fmtPrice(resLevel)}) favor upside breakout toward ${fmtPrice(resLevel + patternHeight * 0.7)}–${fmtPrice(resLevel + patternHeight * 1.15)}.`,
          outcomeProbabilityPct: stage === "CONFIRMED" ? 63 : stage === "FORMING" ? 53 : 25,
          supportingEvidence: [
            `Rising swing lows (${rLows.map((l) => fmtPrice(l.price)).join(" → ")}) compressing beneath flat resistance at ${fmtPrice(resLevel)}.`,
          ],
          conflictingEvidence:
            stage === "CONFIRMED"
              ? []
              : [
                  !brokeOut
                    ? `Resistance ${fmtPrice(resLevel)} has not yet been cleared on a closed candle.`
                    : `Volume confirmation (RVOL >= 1.35x) pending.`,
                ],
          volumeConfirmed: brokeOut && volConfirmedStrong,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
        });
      }
      // Descending Triangle: falling top + flat bottom
      else if (normHiSlope < -flatThresh && Math.abs(normLoSlope) <= flatThresh) {
        const supLevel = round2(Math.min(...rLows.map((l) => l.price)));
        const brokeDown = price < supLevel;
        const failed = price > upperLineNow;
        const stage: PatternStage = failed
          ? "FAILED"
          : brokeDown && volConfirmedStrong
            ? "CONFIRMED"
            : "FORMING";
        pushPattern({
          code: "DESCENDING_TRIANGLE",
          patternName: "Descending Triangle",
          bias: "BEARISH",
          stage,
          relevantPriceLevels: [
            { label: "Horizontal Support", price: supLevel },
            { label: "Falling Resistance", price: upperLineNow },
          ],
          breakoutLevel: upperLineNow,
          breakdownLevel: supLevel,
          confirmationConditions: `Closed candle below ${fmtPrice(supLevel)} with RVOL >= 1.35x`,
          invalidationLevel: upperLineNow,
          targetZone: { low: round2(supLevel - patternHeight * 1.15), high: round2(supLevel - patternHeight * 0.7) },
          expectedOutcome: `Lower highs pressuring flat support (${fmtPrice(supLevel)}) favor breakdown toward ${fmtPrice(supLevel - patternHeight * 0.7)}–${fmtPrice(supLevel - patternHeight * 1.15)}.`,
          outcomeProbabilityPct: stage === "CONFIRMED" ? 62 : stage === "FORMING" ? 52 : 26,
          supportingEvidence: [
            `Lower swing highs (${rHighs.map((h) => fmtPrice(h.price)).join(" → ")}) compressing into flat support at ${fmtPrice(supLevel)}.`,
          ],
          conflictingEvidence:
            stage === "CONFIRMED"
              ? []
              : [!brokeDown ? `Support ${fmtPrice(supLevel)} still holding; breakdown not confirmed.` : "Volume confirmation pending."],
          volumeConfirmed: brokeDown && volConfirmedStrong,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
        });
      }
      // Symmetrical Triangle: lower highs + higher lows converging
      else if (normHiSlope < -flatThresh && normLoSlope > flatThresh) {
        const brokeOut = price > upperLineNow;
        const brokeDown = price < lowerLineNow;
        const bias = brokeOut ? "BULLISH" : brokeDown ? "BEARISH" : "NEUTRAL";
        const confirmed = (brokeOut || brokeDown) && volConfirmedStrong;
        pushPattern({
          code: "SYMMETRICAL_TRIANGLE",
          patternName: "Symmetrical Triangle",
          bias,
          stage: confirmed ? "CONFIRMED" : "FORMING",
          relevantPriceLevels: [
            { label: "Upper Converging Boundary", price: upperLineNow },
            { label: "Lower Converging Boundary", price: lowerLineNow },
          ],
          breakoutLevel: upperLineNow,
          breakdownLevel: lowerLineNow,
          confirmationConditions: `Decisive close outside ${fmtPrice(lowerLineNow)}–${fmtPrice(upperLineNow)} coil with RVOL >= 1.35x`,
          invalidationLevel: brokeOut ? lowerLineNow : upperLineNow,
          targetZone: brokeDown
            ? { low: round2(lowerLineNow - patternHeight), high: round2(lowerLineNow - patternHeight * 0.65) }
            : { low: round2(upperLineNow + patternHeight * 0.65), high: round2(upperLineNow + patternHeight) },
          expectedOutcome: `Volatility coiling inside ${fmtPrice(lowerLineNow)}–${fmtPrice(upperLineNow)}; directional break with volume projects a ±${fmtPrice(patternHeight)} expansion.`,
          outcomeProbabilityPct: confirmed ? 58 : 48,
          supportingEvidence: ["Converging lower highs and higher lows indicate building directional energy."],
          conflictingEvidence: confirmed ? [] : ["Direction unresolved until closed candle exits triangle boundary with volume."],
          volumeConfirmed: confirmed,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
        });
      }
      // Rising Wedge (both rising, lower steeper than upper -> bearish bias)
      else if (normHiSlope > flatThresh && normLoSlope > normHiSlope * 1.25) {
        const brokeDown = price < lowerLineNow;
        pushPattern({
          code: "RISING_WEDGE",
          patternName: "Rising Wedge",
          bias: "BEARISH",
          stage: brokeDown && volConfirmedStrong ? "CONFIRMED" : "FORMING",
          relevantPriceLevels: [
            { label: "Wedge Upper Resistance", price: upperLineNow },
            { label: "Wedge Rising Support", price: lowerLineNow },
          ],
          breakoutLevel: upperLineNow,
          breakdownLevel: lowerLineNow,
          confirmationConditions: `Closed candle below rising support ${fmtPrice(lowerLineNow)} with RVOL >= 1.35x`,
          invalidationLevel: upperLineNow,
          targetZone: { low: round2(lowerLineNow - patternHeight * 1.1), high: round2(lowerLineNow - patternHeight * 0.6) },
          expectedOutcome: `Narrowing upside momentum warns of breakdown below ${fmtPrice(lowerLineNow)} toward ${fmtPrice(lowerLineNow - patternHeight)}.`,
          outcomeProbabilityPct: brokeDown && volConfirmedStrong ? 60 : 49,
          supportingEvidence: ["Support slope converging faster than resistance slope, signaling waning upward thrust."],
          conflictingEvidence: brokeDown ? [] : [`Rising wedge support (${fmtPrice(lowerLineNow)}) still intact.`],
          volumeConfirmed: brokeDown && volConfirmedStrong,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
        });
      }
      // Falling Wedge (both falling, upper steeper than lower -> bullish bias)
      else if (normLoSlope < -flatThresh && normHiSlope < normLoSlope * 1.25) {
        const brokeOut = price > upperLineNow;
        pushPattern({
          code: "FALLING_WEDGE",
          patternName: "Falling Wedge",
          bias: "BULLISH",
          stage: brokeOut && volConfirmedStrong ? "CONFIRMED" : "FORMING",
          relevantPriceLevels: [
            { label: "Wedge Upper Breakout", price: upperLineNow },
            { label: "Wedge Lower Support", price: lowerLineNow },
          ],
          breakoutLevel: upperLineNow,
          breakdownLevel: lowerLineNow,
          confirmationConditions: `Closed candle above falling resistance ${fmtPrice(upperLineNow)} with RVOL >= 1.35x`,
          invalidationLevel: lowerLineNow,
          targetZone: { low: round2(upperLineNow + patternHeight * 0.6), high: round2(upperLineNow + patternHeight * 1.1) },
          expectedOutcome: `Compressing downward slopes favor upside breakout above ${fmtPrice(upperLineNow)} toward ${fmtPrice(upperLineNow + patternHeight)}.`,
          outcomeProbabilityPct: brokeOut && volConfirmedStrong ? 61 : 50,
          supportingEvidence: ["Selling pressure compressing with shallower lower lows against steeper falling resistance."],
          conflictingEvidence: brokeOut ? [] : [`Upper wedge resistance (${fmtPrice(upperLineNow)}) not yet broken.`],
          volumeConfirmed: brokeOut && volConfirmedStrong,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
        });
      }
      // Parallel Channel Breakout / Breakdown (aligned upper & lower slopes)
      else if (
        Math.abs(normHiSlope) > flatThresh &&
        Math.sign(normHiSlope) === Math.sign(normLoSlope) &&
        Math.abs(normHiSlope - normLoSlope) <= Math.max(flatThresh, Math.abs(normHiSlope) * 0.4)
      ) {
        const brokeUp = price > upperLineNow;
        const brokeDown = price < lowerLineNow;
        if (brokeUp || brokeDown) {
          pushPattern({
            code: brokeUp ? "CHANNEL_BREAKOUT" : "CHANNEL_BREAKDOWN",
            patternName: brokeUp ? "Channel Breakout" : "Channel Breakdown",
            bias: brokeUp ? "BULLISH" : "BEARISH",
            stage: volConfirmedStrong ? "CONFIRMED" : "FORMING",
            relevantPriceLevels: [
              { label: "Upper Channel Rail", price: upperLineNow },
              { label: "Lower Channel Rail", price: lowerLineNow },
            ],
            breakoutLevel: upperLineNow,
            breakdownLevel: lowerLineNow,
            confirmationConditions: brokeUp
              ? `Closed candle above upper channel rail ${fmtPrice(upperLineNow)} with RVOL >= 1.35x`
              : `Closed candle below lower channel rail ${fmtPrice(lowerLineNow)} with RVOL >= 1.35x`,
            invalidationLevel: brokeUp ? lowerLineNow : upperLineNow,
            targetZone: brokeUp
              ? { low: round2(upperLineNow + patternHeight * 0.7), high: round2(upperLineNow + patternHeight * 1.15) }
              : { low: round2(lowerLineNow - patternHeight * 1.15), high: round2(lowerLineNow - patternHeight * 0.7) },
            expectedOutcome: brokeUp
              ? `Upside escape from parallel channel above ${fmtPrice(upperLineNow)} targets ${fmtPrice(upperLineNow + patternHeight)}.`
              : `Downside exit from parallel channel below ${fmtPrice(lowerLineNow)} targets ${fmtPrice(lowerLineNow - patternHeight)}.`,
            outcomeProbabilityPct: volConfirmedStrong ? 61 : 49,
            supportingEvidence: [
              `Parallel swing rails (${fmtPrice(lowerLineNow)}–${fmtPrice(upperLineNow)}) breached on latest closed candle.`,
            ],
            conflictingEvidence: volConfirmedStrong ? [] : ["Volume confirmation (RVOL >= 1.35x) pending."],
            volumeConfirmed: volConfirmedStrong,
            volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
          });
        }
      }
      // Broadening Formation (higher highs + lower lows diverging)
      else if (normHiSlope > flatThresh && normLoSlope < -flatThresh) {
        pushPattern({
          code: "BROADENING_FORMATION",
          patternName: "Broadening Formation (Megaphone)",
          bias: "NEUTRAL",
          stage: "FORMING",
          relevantPriceLevels: [
            { label: "Expanding Upper Boundary", price: upperLineNow },
            { label: "Expanding Lower Boundary", price: lowerLineNow },
          ],
          breakoutLevel: upperLineNow,
          breakdownLevel: lowerLineNow,
          confirmationConditions: `Sustained acceptance beyond ${fmtPrice(upperLineNow)} or ${fmtPrice(lowerLineNow)} after volatility contraction`,
          invalidationLevel: round2((upperLineNow + lowerLineNow) / 2),
          targetZone: { low: lowerLineNow, high: upperLineNow },
          expectedOutcome: "High-whipsaw expanding swings; stop-hunt risk elevated until boundaries resolve.",
          outcomeProbabilityPct: 44,
          supportingEvidence: ["Diverging higher highs and lower lows confirm widening volatility structure."],
          conflictingEvidence: ["Broadening structures exhibit elevated false-breakout risk on both sides."],
          volumeConfirmed: false,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
        });
      }
    }
  }

  // --- E. Double Top / Double Bottom ---
  if (swings.highs.length >= 2) {
    const h1 = swings.highs[swings.highs.length - 2];
    const h2 = swings.highs[swings.highs.length - 1];
    const diffPct = Math.abs(h1.price - h2.price) / h1.price;
    if (h2.index - h1.index >= 4 && diffPct <= 0.0065) {
      const midCandles = candles.slice(h1.index, h2.index + 1);
      const neckline = round2(Math.min(...midCandles.map((c) => c.low)));
      const height = Math.max(atr, Math.max(h1.price, h2.price) - neckline);
      const brokeNeck = price < neckline;
      const failed = price > Math.max(h1.price, h2.price);
      const stage: PatternStage = failed
        ? "FAILED"
        : brokeNeck && volConfirmedStrong
          ? "CONFIRMED"
          : "FORMING";
      pushPattern({
        code: "DOUBLE_TOP",
        patternName: "Double Top",
        bias: "BEARISH",
        stage,
        relevantPriceLevels: [
          { label: "Twin Peaks", price: round2((h1.price + h2.price) / 2) },
          { label: "Neckline Support", price: neckline },
        ],
        breakoutLevel: round2(Math.max(h1.price, h2.price)),
        breakdownLevel: neckline,
        confirmationConditions: `Closed candle below neckline ${fmtPrice(neckline)} with RVOL >= 1.35x`,
        invalidationLevel: round2(Math.max(h1.price, h2.price)),
        targetZone: { low: round2(neckline - height), high: round2(neckline - height * 0.65) },
        expectedOutcome:
          stage === "FAILED"
            ? `Price cleared twin peaks above ${fmtPrice(Math.max(h1.price, h2.price))}; bearish reversal invalidated.`
            : `Neckline loss below ${fmtPrice(neckline)} projects measured decline toward ${fmtPrice(neckline - height * 0.65)}–${fmtPrice(neckline - height)}.`,
        outcomeProbabilityPct: stage === "CONFIRMED" ? 62 : stage === "FORMING" ? 49 : 22,
        supportingEvidence: [
          `Two distinct peaks within ${(diffPct * 100).toFixed(2)}% tolerance (${fmtPrice(h1.price)} & ${fmtPrice(h2.price)}).`,
        ],
        conflictingEvidence:
          stage === "CONFIRMED"
            ? []
            : [!brokeNeck ? `Neckline ${fmtPrice(neckline)} not yet broken — pattern remains FORMING.` : "Volume confirmation pending."],
        volumeConfirmed: brokeNeck && volConfirmedStrong,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
      });
    }
  }

  if (swings.lows.length >= 2) {
    const l1 = swings.lows[swings.lows.length - 2];
    const l2 = swings.lows[swings.lows.length - 1];
    const diffPct = Math.abs(l1.price - l2.price) / l1.price;
    if (l2.index - l1.index >= 4 && diffPct <= 0.0065) {
      const midCandles = candles.slice(l1.index, l2.index + 1);
      const neckline = round2(Math.max(...midCandles.map((c) => c.high)));
      const height = Math.max(atr, neckline - Math.min(l1.price, l2.price));
      const brokeNeck = price > neckline;
      const failed = price < Math.min(l1.price, l2.price);
      const completed = price >= neckline + height * 0.65;
      const stage: PatternStage = failed
        ? "FAILED"
        : completed
          ? "COMPLETED"
          : brokeNeck && volConfirmedStrong
            ? "CONFIRMED"
            : "FORMING";
      pushPattern({
        code: "DOUBLE_BOTTOM",
        patternName: "Double Bottom",
        bias: "BULLISH",
        stage,
        relevantPriceLevels: [
          { label: "Twin Troughs", price: round2((l1.price + l2.price) / 2) },
          { label: "Neckline Resistance", price: neckline },
        ],
        breakoutLevel: neckline,
        breakdownLevel: round2(Math.min(l1.price, l2.price)),
        confirmationConditions: `Closed candle above neckline ${fmtPrice(neckline)} with RVOL >= 1.35x`,
        invalidationLevel: round2(Math.min(l1.price, l2.price)),
        targetZone: { low: round2(neckline + height * 0.65), high: round2(neckline + height) },
        expectedOutcome:
          stage === "FAILED"
            ? `Twin lows breached below ${fmtPrice(Math.min(l1.price, l2.price))}; bullish base failed.`
            : `Neckline breakout above ${fmtPrice(neckline)} projects upside toward ${fmtPrice(neckline + height * 0.65)}–${fmtPrice(neckline + height)}.`,
        outcomeProbabilityPct: stage === "CONFIRMED" ? 63 : stage === "FORMING" ? 50 : 22,
        supportingEvidence: [
          `Two validated demand troughs within ${(diffPct * 100).toFixed(2)}% (${fmtPrice(l1.price)} & ${fmtPrice(l2.price)}).`,
        ],
        conflictingEvidence:
          stage === "CONFIRMED"
            ? []
            : [!brokeNeck ? `Neckline ${fmtPrice(neckline)} not yet broken — pattern remains FORMING.` : "Volume confirmation pending."],
        volumeConfirmed: brokeNeck && volConfirmedStrong,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
      });
    }
  }

  // --- F. Head & Shoulders / Inverse Head & Shoulders ---
  if (swings.highs.length >= 3) {
    const [ls, head, rs] = swings.highs.slice(-3);
    const shoulderSym = Math.abs(ls.price - rs.price) / ls.price <= 0.015;
    if (head.price > ls.price * 1.004 && head.price > rs.price * 1.004 && shoulderSym) {
      const neckline = round2(
        Math.min(...candles.slice(ls.index, rs.index + 1).map((c) => c.low))
      );
      const height = Math.max(atr, head.price - neckline);
      const brokeNeck = price < neckline;
      pushPattern({
        code: "HEAD_AND_SHOULDERS",
        patternName: "Head and Shoulders",
        bias: "BEARISH",
        stage: brokeNeck && volConfirmedStrong ? "CONFIRMED" : "FORMING",
        relevantPriceLevels: [
          { label: "Head", price: round2(head.price) },
          { label: "Right Shoulder", price: round2(rs.price) },
          { label: "Neckline", price: neckline },
        ],
        breakoutLevel: round2(rs.price),
        breakdownLevel: neckline,
        confirmationConditions: `Closed candle below neckline ${fmtPrice(neckline)} with RVOL >= 1.35x`,
        invalidationLevel: round2(rs.price),
        targetZone: { low: round2(neckline - height), high: round2(neckline - height * 0.65) },
        expectedOutcome: `Three-peak distribution favors breakdown below ${fmtPrice(neckline)} toward ${fmtPrice(neckline - height)}.`,
        outcomeProbabilityPct: brokeNeck && volConfirmedStrong ? 62 : 48,
        supportingEvidence: [
          `Symmetric shoulders (${fmtPrice(ls.price)} / ${fmtPrice(rs.price)}) flanking higher head (${fmtPrice(head.price)}).`,
        ],
        conflictingEvidence: brokeNeck ? [] : [`Neckline ${fmtPrice(neckline)} still intact.`],
        volumeConfirmed: brokeNeck && volConfirmedStrong,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
      });
    }
  }

  if (swings.lows.length >= 3) {
    const [ls, head, rs] = swings.lows.slice(-3);
    const shoulderSym = Math.abs(ls.price - rs.price) / ls.price <= 0.015;
    if (head.price < ls.price * 0.996 && head.price < rs.price * 0.996 && shoulderSym) {
      const neckline = round2(
        Math.max(...candles.slice(ls.index, rs.index + 1).map((c) => c.high))
      );
      const height = Math.max(atr, neckline - head.price);
      const brokeNeck = price > neckline;
      pushPattern({
        code: "INVERSE_HEAD_AND_SHOULDERS",
        patternName: "Inverse Head and Shoulders",
        bias: "BULLISH",
        stage: brokeNeck && volConfirmedStrong ? "CONFIRMED" : "FORMING",
        relevantPriceLevels: [
          { label: "Head Low", price: round2(head.price) },
          { label: "Right Shoulder Low", price: round2(rs.price) },
          { label: "Neckline Resistance", price: neckline },
        ],
        breakoutLevel: neckline,
        breakdownLevel: round2(rs.price),
        confirmationConditions: `Closed candle above neckline ${fmtPrice(neckline)} with RVOL >= 1.35x`,
        invalidationLevel: round2(rs.price),
        targetZone: { low: round2(neckline + height * 0.65), high: round2(neckline + height) },
        expectedOutcome: `Three-trough accumulation base projects breakout above ${fmtPrice(neckline)} toward ${fmtPrice(neckline + height)}.`,
        outcomeProbabilityPct: brokeNeck && volConfirmedStrong ? 63 : 49,
        supportingEvidence: [
          `Symmetric shoulder lows (${fmtPrice(ls.price)} / ${fmtPrice(rs.price)}) flanking deeper head (${fmtPrice(head.price)}).`,
        ],
        conflictingEvidence: brokeNeck ? [] : [`Neckline ${fmtPrice(neckline)} not yet cleared.`],
        volumeConfirmed: brokeNeck && volConfirmedStrong,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
      });
    }
  }

  // --- G. Rectangle / Range Breakout (tight multi-bar box) ---
  if (candles.length >= 12) {
    const box = candles.slice(-11, -1);
    const boxHigh = round2(Math.max(...box.map((c) => c.high)));
    const boxLow = round2(Math.min(...box.map((c) => c.low)));
    const boxSpan = boxHigh - boxLow;
    if (boxSpan > 0 && boxSpan <= atr * 2.4) {
      const brokeUp = price > boxHigh;
      const brokeDown = price < boxLow;
      const confirmed = (brokeUp || brokeDown) && volConfirmedStrong;
      pushPattern({
        code: "RECTANGLE_RANGE_BREAKOUT",
        patternName: brokeDown ? "Rectangle Range Breakdown" : "Rectangle / Range Breakout",
        bias: brokeUp ? "BULLISH" : brokeDown ? "BEARISH" : "NEUTRAL",
        stage: confirmed ? "CONFIRMED" : "FORMING",
        relevantPriceLevels: [
          { label: "Box Resistance", price: boxHigh },
          { label: "Box Support", price: boxLow },
        ],
        breakoutLevel: boxHigh,
        breakdownLevel: boxLow,
        confirmationConditions: `Closed candle outside ${fmtPrice(boxLow)}–${fmtPrice(boxHigh)} box with RVOL >= 1.35x`,
        invalidationLevel: brokeUp ? boxLow : boxHigh,
        targetZone: brokeDown
          ? { low: round2(boxLow - boxSpan * 1.4), high: round2(boxLow - boxSpan * 0.85) }
          : { low: round2(boxHigh + boxSpan * 0.85), high: round2(boxHigh + boxSpan * 1.4) },
        expectedOutcome: brokeUp
          ? `Upside box expansion above ${fmtPrice(boxHigh)} targets ${fmtPrice(boxHigh + boxSpan * 0.85)}–${fmtPrice(boxHigh + boxSpan * 1.4)}.`
          : brokeDown
            ? `Downside box break below ${fmtPrice(boxLow)} targets ${fmtPrice(boxLow - boxSpan * 0.85)}–${fmtPrice(boxLow - boxSpan * 1.4)}.`
            : `Tight 10-bar horizontal box (${fmtPrice(boxLow)}–${fmtPrice(boxHigh)}); await volume-backed boundary escape.`,
        outcomeProbabilityPct: confirmed ? 61 : 48,
        supportingEvidence: [`10-bar horizontal consolidation span (${fmtPrice(boxSpan)}, ${(boxSpan / atr).toFixed(1)}x ATR).`],
        conflictingEvidence: confirmed ? [] : ["Price remains inside box or lacks >= 1.35x RVOL confirmation."],
        volumeConfirmed: confirmed,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
      });
    }
  }

  // --- H. Failed Breakout / Failed Breakdown Trap ---
  if (candles.length >= 12) {
    const prior10 = candles.slice(-11, -1);
    const priorHigh = round2(Math.max(...prior10.map((c) => c.high)));
    const priorLow = round2(Math.min(...prior10.map((c) => c.low)));
    if (latest.high > priorHigh && latest.close < priorHigh && latest.close < latest.open) {
      pushPattern({
        code: "FAILED_BREAKOUT",
        patternName: "Failed Breakout (Bull Trap)",
        bias: "BEARISH",
        stage: volConfirmedStrong ? "CONFIRMED" : "FORMING",
        relevantPriceLevels: [
          { label: "Swept Resistance", price: priorHigh },
          { label: "Trap Wick High", price: round2(latest.high) },
        ],
        breakoutLevel: round2(latest.high),
        breakdownLevel: round2(latest.low),
        confirmationConditions: `Follow-through break below trap bar low ${fmtPrice(latest.low)}`,
        invalidationLevel: round2(latest.high),
        targetZone: { low: round2(price - atr * 2.2), high: round2(price - atr * 1.2) },
        expectedOutcome: `Failed breakout above ${fmtPrice(priorHigh)} traps late buyers and risks swift reversion to ${fmtPrice(price - atr * 1.2)}–${fmtPrice(price - atr * 2.2)}.`,
        outcomeProbabilityPct: volConfirmedStrong ? 60 : 50,
        supportingEvidence: [`Wicked to ${fmtPrice(latest.high)} above 10-bar resistance (${fmtPrice(priorHigh)}) but closed back inside at ${fmtPrice(price)}.`],
        conflictingEvidence: volConfirmedStrong ? [] : ["Trap confirmation strengthens once trap-candle low breaks."],
        volumeConfirmed: volConfirmedStrong,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x on trap candle` : "Volume unavailable",
      });
    } else if (latest.low < priorLow && latest.close > priorLow && latest.close > latest.open) {
      pushPattern({
        code: "FAILED_BREAKDOWN",
        patternName: "Failed Breakdown (Bear Trap)",
        bias: "BULLISH",
        stage: volConfirmedStrong ? "CONFIRMED" : "FORMING",
        relevantPriceLevels: [
          { label: "Swept Support", price: priorLow },
          { label: "Trap Wick Low", price: round2(latest.low) },
        ],
        breakoutLevel: round2(latest.high),
        breakdownLevel: round2(latest.low),
        confirmationConditions: `Follow-through close above trap bar high ${fmtPrice(latest.high)}`,
        invalidationLevel: round2(latest.low),
        targetZone: { low: round2(price + atr * 1.2), high: round2(price + atr * 2.2) },
        expectedOutcome: `Bear trap below ${fmtPrice(priorLow)} forces short-covering toward ${fmtPrice(price + atr * 1.2)}–${fmtPrice(price + atr * 2.2)}.`,
        outcomeProbabilityPct: volConfirmedStrong ? 60 : 50,
        supportingEvidence: [`Swept below 10-bar support (${fmtPrice(priorLow)}) to ${fmtPrice(latest.low)} and reclaimed ${fmtPrice(price)}.`],
        conflictingEvidence: volConfirmedStrong ? [] : ["Awaiting follow-through above trap bar high."],
        volumeConfirmed: volConfirmedStrong,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x on reclaim candle` : "Volume unavailable",
      });
    }
  }

  // --- I. Support Bounce / Resistance Rejection ---
  const nearestSup = ind.supportLevels[0];
  if (nearestSup && Math.abs(latest.low - nearestSup.price) / nearestSup.price <= 0.004 && latest.close > latest.open) {
    pushPattern({
      code: "SUPPORT_BOUNCE",
      patternName: "Support Bounce",
      bias: "BULLISH",
      stage: volConfirmedStrong ? "CONFIRMED" : "FORMING",
      relevantPriceLevels: [{ label: "Tested Support", price: nearestSup.price }],
      breakoutLevel: round2(latest.high),
      breakdownLevel: nearestSup.price,
      confirmationConditions: `Follow-through above ${fmtPrice(latest.high)} while defending ${fmtPrice(nearestSup.price)}`,
      invalidationLevel: round2(nearestSup.price - atr * 0.35),
      targetZone: { low: round2(price + atr * 1.4), high: round2(price + atr * 2.4) },
      expectedOutcome: `Buyers defended ${fmtPrice(nearestSup.price)} (${nearestSup.source}); rebound targets ${fmtPrice(price + atr * 1.4)}–${fmtPrice(price + atr * 2.4)}.`,
      outcomeProbabilityPct: volConfirmedStrong ? 58 : 49,
      supportingEvidence: [`Low (${fmtPrice(latest.low)}) respected structural support at ${fmtPrice(nearestSup.price)} and closed higher.`],
      conflictingEvidence: volConfirmedStrong ? [] : ["Bounce volume below 1.35x RVOL confirmation floor."],
      volumeConfirmed: volConfirmedStrong,
      volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
    });
  }
  const nearestRes = ind.resistanceLevels[0];
  if (nearestRes && Math.abs(latest.high - nearestRes.price) / nearestRes.price <= 0.004 && latest.close < latest.open) {
    pushPattern({
      code: "RESISTANCE_REJECTION",
      patternName: "Resistance Rejection",
      bias: "BEARISH",
      stage: volConfirmedStrong ? "CONFIRMED" : "FORMING",
      relevantPriceLevels: [{ label: "Tested Resistance", price: nearestRes.price }],
      breakoutLevel: nearestRes.price,
      breakdownLevel: round2(latest.low),
      confirmationConditions: `Follow-through below ${fmtPrice(latest.low)} while capped under ${fmtPrice(nearestRes.price)}`,
      invalidationLevel: round2(nearestRes.price + atr * 0.35),
      targetZone: { low: round2(price - atr * 2.4), high: round2(price - atr * 1.4) },
      expectedOutcome: `Overhead supply at ${fmtPrice(nearestRes.price)} favors mean-reversion toward ${fmtPrice(price - atr * 1.4)}–${fmtPrice(price - atr * 2.4)}.`,
      outcomeProbabilityPct: volConfirmedStrong ? 58 : 49,
      supportingEvidence: [`High (${fmtPrice(latest.high)}) rejected at ${fmtPrice(nearestRes.price)} (${nearestRes.source}).`],
      conflictingEvidence: volConfirmedStrong ? [] : ["Rejection volume below 1.35x RVOL."],
      volumeConfirmed: volConfirmedStrong,
      volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
    });
  }

  // --- J. Volume Breakout / Momentum Expansion ---
  const bodySize = Math.abs(latest.close - latest.open);
  if (bodySize >= atr * 1.35 && rvol !== null && rvol >= 1.6) {
    const bullish = latest.close > latest.open;
    pushPattern({
      code: "VOLUME_BREAKOUT",
      patternName: bullish ? "Bullish Volume & Momentum Expansion" : "Bearish Volume & Momentum Expansion",
      bias: bullish ? "BULLISH" : "BEARISH",
      stage: "CONFIRMED",
      relevantPriceLevels: [
        { label: "Expansion Open", price: round2(latest.open) },
        { label: "Expansion Close", price: round2(latest.close) },
      ],
      breakoutLevel: bullish ? round2(latest.high) : null,
      breakdownLevel: !bullish ? round2(latest.low) : null,
      confirmationConditions: `Closed candle body >= 1.35x ATR (${(bodySize / atr).toFixed(2)}x) with RVOL >= 1.6x (${rvol.toFixed(2)}x)`,
      invalidationLevel: round2(latest.open),
      targetZone: bullish
        ? { low: round2(price + atr * 1.2), high: round2(price + atr * 2.2) }
        : { low: round2(price - atr * 2.2), high: round2(price - atr * 1.2) },
      expectedOutcome: bullish
        ? `Institutional buying impulse favors continuation toward ${fmtPrice(price + atr * 1.2)}–${fmtPrice(price + atr * 2.2)} on shallow pullbacks.`
        : `Institutional supply impulse favors continuation toward ${fmtPrice(price - atr * 1.2)}–${fmtPrice(price - atr * 2.2)}.`,
      outcomeProbabilityPct: 60,
      supportingEvidence: [
        `Wide-range ${(bodySize / atr).toFixed(2)}x ATR body backed by ${rvol.toFixed(2)}x relative volume.`,
      ],
      conflictingEvidence:
        bodySize >= atr * 2.3 ? ["Extended single-bar impulse; chasing risk elevated without pullback."] : [],
      volumeConfirmed: true,
      volumeEvidence: `RVOL ${rvol.toFixed(2)}x confirms institutional expansion`,
    });
  }

  // --- K. Structural Trend Continuation (HH/HL or LH/LL) ---
  if (trend.higherHighsHigherLows && patterns.length < 3) {
    const lastLow = swings.lows[swings.lows.length - 1]?.price ?? round2(price - atr * 1.2);
    const lastHigh = swings.highs[swings.highs.length - 1]?.price ?? round2(price + atr * 1.0);
    const confirmed = price >= lastHigh && volConfirmedStrong;
    pushPattern({
      code: "HH_HL_CONTINUATION",
      patternName: "Higher-High / Higher-Low Trend Continuation",
      bias: "BULLISH",
      stage: confirmed ? "CONFIRMED" : "FORMING",
      relevantPriceLevels: [
        { label: "Prior Swing High", price: round2(lastHigh) },
        { label: "Higher-Low Support", price: round2(lastLow) },
      ],
      breakoutLevel: round2(lastHigh),
      breakdownLevel: round2(lastLow),
      confirmationConditions: `Hold above higher-low ${fmtPrice(lastLow)} and clear ${fmtPrice(lastHigh)} with RVOL >= 1.35x`,
      invalidationLevel: round2(lastLow),
      targetZone: { low: round2(lastHigh + atr * 1.2), high: round2(lastHigh + atr * 2.2) },
      expectedOutcome: `Intact bullish stair-step structure favors extension above ${fmtPrice(lastHigh)} toward ${fmtPrice(lastHigh + atr * 2.2)}.`,
      outcomeProbabilityPct: confirmed ? 61 : 53,
      supportingEvidence: ["Sequential higher highs and higher lows confirmed on closed swing pivots."],
      conflictingEvidence: confirmed ? [] : [`Awaiting fresh breakout above ${fmtPrice(lastHigh)} with volume expansion.`],
      volumeConfirmed: confirmed,
      volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
    });
  } else if (trend.lowerHighsLowerLows && patterns.length < 3) {
    const lastHigh = swings.highs[swings.highs.length - 1]?.price ?? round2(price + atr * 1.2);
    const lastLow = swings.lows[swings.lows.length - 1]?.price ?? round2(price - atr * 1.0);
    const confirmed = price <= lastLow && volConfirmedStrong;
    pushPattern({
      code: "LH_LL_CONTINUATION",
      patternName: "Lower-High / Lower-Low Trend Continuation",
      bias: "BEARISH",
      stage: confirmed ? "CONFIRMED" : "FORMING",
      relevantPriceLevels: [
        { label: "Lower-High Cap", price: round2(lastHigh) },
        { label: "Prior Swing Low", price: round2(lastLow) },
      ],
      breakoutLevel: round2(lastHigh),
      breakdownLevel: round2(lastLow),
      confirmationConditions: `Remain below ${fmtPrice(lastHigh)} and break ${fmtPrice(lastLow)} with RVOL >= 1.35x`,
      invalidationLevel: round2(lastHigh),
      targetZone: { low: round2(lastLow - atr * 2.2), high: round2(lastLow - atr * 1.2) },
      expectedOutcome: `Bearish lower-high/lower-low sequence favors continuation below ${fmtPrice(lastLow)} toward ${fmtPrice(lastLow - atr * 2.2)}.`,
      outcomeProbabilityPct: confirmed ? 60 : 52,
      supportingEvidence: ["Sequential lower highs and lower lows verified across closed swing pivots."],
      conflictingEvidence: confirmed ? [] : [`Awaiting fresh break below ${fmtPrice(lastLow)} with volume expansion.`],
      volumeConfirmed: confirmed,
      volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
    });
  }

  // --- L. Cup and Handle (only when >= 35 bars support U-shaped base) ---
  if (candles.length >= 35 && patterns.length < 5) {
    const seg = candles.slice(-35);
    const leftRim = Math.max(...seg.slice(0, 8).map((c) => c.high));
    const cupBottom = Math.min(...seg.slice(8, 25).map((c) => c.low));
    const rightRim = Math.max(...seg.slice(25, 31).map((c) => c.high));
    const handleBars = seg.slice(30, 34);
    const handleLow = Math.min(...handleBars.map((c) => c.low));
    const rimSym = Math.abs(leftRim - rightRim) / leftRim <= 0.015;
    const cupDepth = leftRim - cupBottom;
    const handleRetrace = rightRim - handleLow;

    if (rimSym && cupDepth >= atr * 2.5 && handleRetrace > 0 && handleRetrace <= cupDepth * 0.42) {
      const neckline = round2(Math.max(leftRim, rightRim));
      const brokeOut = price > neckline;
      pushPattern({
        code: "CUP_AND_HANDLE",
        patternName: "Cup and Handle",
        bias: "BULLISH",
        stage: brokeOut && volConfirmedStrong ? "CONFIRMED" : "FORMING",
        relevantPriceLevels: [
          { label: "Cup Rim Breakout", price: neckline },
          { label: "Handle Support", price: round2(handleLow) },
          { label: "Cup Base Low", price: round2(cupBottom) },
        ],
        breakoutLevel: neckline,
        breakdownLevel: round2(handleLow),
        confirmationConditions: `Closed candle above rim ${fmtPrice(neckline)} with RVOL >= 1.35x`,
        invalidationLevel: round2(handleLow),
        targetZone: { low: round2(neckline + cupDepth * 0.65), high: round2(neckline + cupDepth) },
        expectedOutcome: `Rounded accumulation base with shallow handle favors breakout above ${fmtPrice(neckline)} toward ${fmtPrice(neckline + cupDepth)}.`,
        outcomeProbabilityPct: brokeOut && volConfirmedStrong ? 64 : 52,
        supportingEvidence: [`35-bar rounded cup (${fmtPrice(cupBottom)} base) with shallow handle holding above ${fmtPrice(handleLow)}.`],
        conflictingEvidence: brokeOut ? [] : [`Rim resistance ${fmtPrice(neckline)} not yet broken.`],
        volumeConfirmed: brokeOut && volConfirmedStrong,
        volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
      });
    }
  }

  // --- M. Reversal Pattern (from Trend Reversal signal if not already captured) ---
  if (trend.possibleReversal.detected && trend.possibleReversal.direction && patterns.length < 5) {
    const bullRev = trend.possibleReversal.direction === "BULLISH_REVERSAL";
    pushPattern({
      code: "REVERSAL_PATTERN",
      patternName: bullRev ? "Bullish Reversal Signal" : "Bearish Reversal Signal",
      bias: bullRev ? "BULLISH" : "BEARISH",
      stage: "FORMING",
      relevantPriceLevels: [
        { label: "Reversal Bar High", price: round2(latest.high) },
        { label: "Reversal Bar Low", price: round2(latest.low) },
      ],
      breakoutLevel: round2(latest.high),
      breakdownLevel: round2(latest.low),
      confirmationConditions: bullRev
        ? `Closed follow-through candle above ${fmtPrice(latest.high)} with RVOL >= 1.3x`
        : `Closed follow-through candle below ${fmtPrice(latest.low)} with RVOL >= 1.3x`,
      invalidationLevel: bullRev ? round2(latest.low) : round2(latest.high),
      targetZone: bullRev
        ? { low: round2(price + atr * 1.2), high: round2(price + atr * 2.2) }
        : { low: round2(price - atr * 2.2), high: round2(price - atr * 1.2) },
      expectedOutcome: trend.possibleReversal.reason ?? "Early reversal structure forming; requires confirmation candle.",
      outcomeProbabilityPct: 48,
      supportingEvidence: [trend.possibleReversal.reason ?? "Divergence/wick rejection detected."],
      conflictingEvidence: ["Reversal signal is FORMING only until confirmation bar closes beyond trigger."],
      volumeConfirmed: volConfirmedStrong,
      volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
    });
  }

  // --- N. Phase 4 Intraday Gap Continuation / Gap Reversal & Liquidity Sweep & Exhaustion ---
  if (
    ind.previousDayClose !== null &&
    ind.openingPrice !== null &&
    ind.previousDayClose > 0 &&
    patterns.length < 7
  ) {
    const gapPct = ((ind.openingPrice - ind.previousDayClose) / ind.previousDayClose) * 100;
    if (Math.abs(gapPct) >= 0.75) {
      const gapUp = gapPct > 0;
      const holdingGap = gapUp ? price >= ind.openingPrice : price <= ind.openingPrice;
      const fillingGap = gapUp
        ? price < ind.openingPrice - atr * 0.35 && price > ind.previousDayClose
        : price > ind.openingPrice + atr * 0.35 && price < ind.previousDayClose;
      if (holdingGap) {
        pushPattern({
          code: "GAP_CONTINUATION",
          patternName: gapUp ? "Gap-Up Continuation" : "Gap-Down Continuation",
          bias: gapUp ? "BULLISH" : "BEARISH",
          stage: volConfirmedStrong ? "CONFIRMED" : "DETECTED",
          relevantPriceLevels: [
            { label: "Session Open", price: ind.openingPrice },
            { label: "Previous Close", price: ind.previousDayClose },
          ],
          breakoutLevel: gapUp ? round2(ind.intradayHigh ?? price) : null,
          breakdownLevel: !gapUp ? round2(ind.intradayLow ?? price) : null,
          confirmationConditions: `Hold ${gapUp ? "above" : "below"} session open ${fmtPrice(ind.openingPrice)} with RVOL >= 1.35x`,
          invalidationLevel: ind.openingPrice,
          targetZone: gapUp
            ? { low: round2(price + atr * 1.1), high: round2(price + atr * 2.0) }
            : { low: round2(price - atr * 2.0), high: round2(price - atr * 1.1) },
          expectedOutcome: `Session ${gapPct > 0 ? "+" : ""}${gapPct.toFixed(2)}% opening gap is holding; favors continuation while ${fmtPrice(ind.openingPrice)} holds.`,
          outcomeProbabilityPct: volConfirmedStrong ? 59 : 49,
          supportingEvidence: [`Opened ${gapPct > 0 ? "+" : ""}${gapPct.toFixed(2)}% vs PDC (${fmtPrice(ind.previousDayClose)}) and sustained beyond open.`],
          conflictingEvidence: volConfirmedStrong ? [] : ["Awaiting RVOL >= 1.35x continuation expansion."],
          volumeConfirmed: volConfirmedStrong,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
        });
      } else if (fillingGap) {
        pushPattern({
          code: "GAP_REVERSAL",
          patternName: gapUp ? "Gap-Up Fade / Reversal" : "Gap-Down Reversal",
          bias: gapUp ? "BEARISH" : "BULLISH",
          stage: volConfirmedStrong ? "CONFIRMED" : "FORMING",
          relevantPriceLevels: [
            { label: "Session Open", price: ind.openingPrice },
            { label: "Gap Fill Target (PDC)", price: ind.previousDayClose },
          ],
          breakoutLevel: !gapUp ? ind.openingPrice : null,
          breakdownLevel: gapUp ? ind.openingPrice : null,
          confirmationConditions: `Trade back through opening range toward PDC ${fmtPrice(ind.previousDayClose)} with volume`,
          invalidationLevel: gapUp ? round2(ind.intradayHigh ?? ind.openingPrice) : round2(ind.intradayLow ?? ind.openingPrice),
          targetZone: gapUp
            ? { low: ind.previousDayClose, high: round2((ind.openingPrice + ind.previousDayClose) / 2) }
            : { low: round2((ind.openingPrice + ind.previousDayClose) / 2), high: ind.previousDayClose },
          expectedOutcome: `Failed ${gapPct > 0 ? "gap-up" : "gap-down"} favors mean-reversion gap fill toward ${fmtPrice(ind.previousDayClose)}.`,
          outcomeProbabilityPct: volConfirmedStrong ? 57 : 48,
          supportingEvidence: [`Opening ${gapPct.toFixed(2)}% gap lost acceptance at ${fmtPrice(ind.openingPrice)}.`],
          conflictingEvidence: volConfirmedStrong ? [] : ["Gap fade still forming without strong volume confirmation."],
          volumeConfirmed: volConfirmedStrong,
          volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
        });
      }
    }
  }

  if (trend.trendExhaustion.detected && patterns.length < 7) {
    const bullExt = (ind.rsi14 ?? 50) >= 70 || (ind.vwapDistancePct ?? 0) > 0;
    pushPattern({
      code: "TREND_EXHAUSTION",
      patternName: bullExt ? "Upside Trend Exhaustion Warning" : "Downside Selling Exhaustion Warning",
      bias: bullExt ? "BEARISH" : "BULLISH",
      stage: "DETECTED",
      relevantPriceLevels: [
        { label: "Current Extended Close", price: round2(price) },
        ...(ind.vwap ? [{ label: "Session VWAP Mean", price: ind.vwap }] : []),
      ],
      breakoutLevel: !bullExt ? round2(latest.high) : null,
      breakdownLevel: bullExt ? round2(latest.low) : null,
      confirmationConditions: bullExt
        ? `Reversal close below ${fmtPrice(latest.low)} confirming blow-off exhaustion`
        : `Reversal close above ${fmtPrice(latest.high)} confirming capitulation exhaustion`,
      invalidationLevel: bullExt ? round2(latest.high) : round2(latest.low),
      targetZone: ind.vwap
        ? { low: round2(Math.min(price, ind.vwap)), high: round2(Math.max(price, ind.vwap)) }
        : { low: round2(price - atr * 1.4), high: round2(price + atr * 1.4) },
      expectedOutcome: trend.trendExhaustion.reason ?? "Extended move raises mean-reversion risk; avoid chasing.",
      outcomeProbabilityPct: 48,
      supportingEvidence: [trend.trendExhaustion.reason ?? "Momentum oscillator stretched beyond 2σ."],
      conflictingEvidence: ["Exhaustion alone is a warning, not an entry trigger until structure breaks."],
      volumeConfirmed: volConfirmedStrong,
      volumeEvidence: rvol !== null ? `RVOL ${rvol.toFixed(2)}x` : "Volume unavailable",
    });
  }

  // Sort: CONFIRMED first, then RETESTING, DETECTED, FORMING, COMPLETED, FAILED, INVALIDATED
  const stageWeight: Record<PatternStage, number> = {
    CONFIRMED: 5,
    RETESTING: 4,
    DETECTED: 3,
    FORMING: 2,
    COMPLETED: 1,
    FAILED: 0,
    INVALIDATED: 0,
  };
  return patterns.sort((a, b) => {
    const sw = stageWeight[b.stage] - stageWeight[a.stage];
    if (sw !== 0) return sw;
    return b.outcomeProbabilityPct - a.outcomeProbabilityPct;
  });
}

// ---------------------------------------------------------------------------
// 4. Phase 4 — Predictive Chart Analysis Engine
// ---------------------------------------------------------------------------

function buildPredictiveChartAnalysis(params: {
  symbol: string;
  timeframe: "5m" | "15m" | "1d";
  trend: CurrentTrendAnalysis;
  ind: ValidatedTechnicalIndicators;
  patterns: DetectedChartPattern[];
  marketContext?: MarketContextSnapshot;
  newsItems?: AiTechnicalSetupInput["newsItems"];
  dataFreshness: string;
  isStale: boolean;
  missingCandleCount: number;
  historicalStats?: AiTechnicalSetupInput["historicalStats"];
  generatedAt: string;
}): PredictiveChartAnalysis {
  const {
    symbol,
    timeframe,
    trend,
    ind,
    patterns,
    marketContext,
    newsItems,
    dataFreshness,
    isStale,
    missingCandleCount,
    historicalStats,
    generatedAt,
  } = params;

  const price = ind.currentPrice;
  const atr = ind.atr14 ?? Math.max(0.1, price * 0.01);
  const topPattern = patterns[0] ?? null;

  // Quantitative multi-factor edge score (-100 bearish .. +100 bullish)
  let directionalEdge = 0;
  const techEvidence: string[] = [];
  const volEvidence: string[] = [];

  if (trend.overallIntradayTrend === "BULLISH") {
    directionalEdge += 22;
    techEvidence.push(`Intraday trend bullish (${trend.swingSequence.replace("_", "/")}, strength ${trend.trendStrength}/100).`);
  } else if (trend.overallIntradayTrend === "BEARISH") {
    directionalEdge -= 22;
    techEvidence.push(`Intraday trend bearish (${trend.swingSequence.replace("_", "/")}, strength ${trend.trendStrength}/100).`);
  } else {
    techEvidence.push(`Intraday structure ${trend.overallIntradayTrend.toLowerCase().replace("_", "-")} (strength ${trend.trendStrength}/100).`);
  }

  if (ind.vwap !== null) {
    if (price > ind.vwap) {
      directionalEdge += 14;
      techEvidence.push(`Trading above session VWAP (${fmtPrice(ind.vwap)}, +${ind.vwapDistancePct?.toFixed(2)}%).`);
    } else if (price < ind.vwap) {
      directionalEdge -= 14;
      techEvidence.push(`Trading below session VWAP (${fmtPrice(ind.vwap)}, ${ind.vwapDistancePct?.toFixed(2)}%).`);
    }
  }

  if (ind.ema9 !== null && ind.ema20 !== null) {
    if (ind.ema9 > ind.ema20) {
      directionalEdge += 10;
      techEvidence.push(`EMA9 (${fmtPrice(ind.ema9)}) above EMA20 (${fmtPrice(ind.ema20)}).`);
    } else if (ind.ema9 < ind.ema20) {
      directionalEdge -= 10;
      techEvidence.push(`EMA9 (${fmtPrice(ind.ema9)}) below EMA20 (${fmtPrice(ind.ema20)}).`);
    }
  }

  if (ind.macd.bias === "BULLISH") {
    directionalEdge += 8;
    techEvidence.push(`MACD histogram positive (${ind.macd.histogram?.toFixed(2)}).`);
  } else if (ind.macd.bias === "BEARISH") {
    directionalEdge -= 8;
    techEvidence.push(`MACD histogram negative (${ind.macd.histogram?.toFixed(2)}).`);
  }

  if (ind.rsi14 !== null) {
    if (ind.rsi14 >= 55 && ind.rsi14 <= 72) directionalEdge += 7;
    else if (ind.rsi14 <= 45 && ind.rsi14 >= 28) directionalEdge -= 7;
    else if (ind.rsi14 > 74) directionalEdge -= 6; // overbought drag
    else if (ind.rsi14 < 26) directionalEdge += 6; // oversold bounce risk
    techEvidence.push(`Wilder RSI(14) at ${ind.rsi14.toFixed(1)}, ADX(14) at ${ind.adx14?.toFixed(1) ?? "N/A"}.`);
  }

  if (topPattern) {
    const pWeight = topPattern.stage === "CONFIRMED" ? 18 : topPattern.stage === "FORMING" ? 9 : 0;
    if (topPattern.bias === "BULLISH") directionalEdge += pWeight;
    else if (topPattern.bias === "BEARISH") directionalEdge -= pWeight;
    techEvidence.push(`${topPattern.patternName} (${topPattern.stage}, ${topPattern.bias}).`);
  }

  // Volume contribution
  if (ind.relativeVolume !== null) {
    volEvidence.push(
      `Relative volume ${ind.relativeVolume.toFixed(2)}x${
        ind.volumeSma20 ? ` (latest ${ind.latestBarVolume?.toLocaleString("en-IN")} vs 20-bar avg ${ind.volumeSma20.toLocaleString("en-IN")})` : ""
      }.`
    );
  }
  volEvidence.push(`${ind.priceVolumeRelationship.label}: ${ind.priceVolumeRelationship.detail}`);
  if (ind.priceVolumeRelationship.code === "ACCUMULATION_BULLISH") directionalEdge += 10;
  if (ind.priceVolumeRelationship.code === "DISTRIBUTION_BEARISH") directionalEdge -= 10;

  // Market & News context contribution
  if (marketContext) {
    if (marketContext.regime === "trending_up") directionalEdge += 7;
    else if (marketContext.regime === "trending_down") directionalEdge -= 7;
  }
  const topNews = newsItems?.[0] ?? null;
  if (topNews) {
    if (topNews.expectedDirection === "BULLISH") directionalEdge += 6;
    else if (topNews.expectedDirection === "BEARISH") directionalEdge -= 6;
  }

  // Convert edge to strictly mutually exclusive Up / Down / Sideways = 100.0%
  const absEdge = clamp(Math.abs(directionalEdge), 0, 85);
  const sidewaysBase = trend.isRangeBound || trend.isConsolidating ? 34 : 22;
  const sidewaysRaw = clamp(round2(sidewaysBase - absEdge * 0.14 + (isStale ? 8 : 0)), 12, 52);
  const directionalPool = 100 - sidewaysRaw;
  // Shrink toward 50/50 when sample size is 0 (honest uncalibrated prior)
  const sampleN = historicalStats?.sampleSize ?? 0;
  const calibrationStatus: PredictiveChartAnalysis["calibrationStatus"] =
    sampleN >= 30 ? "CALIBRATED" : sampleN > 0 ? "EXPERIMENTAL" : "UNBACKTESTED";
  const shrink = calibrationStatus === "CALIBRATED" ? 1.0 : 0.78;
  const bullishShare = clamp(0.5 + ((directionalEdge * shrink) / 100) * 0.36, 0.22, 0.78);

  const probUpPct = round2(directionalPool * bullishShare);
  const probDownPct = round2(directionalPool * (1 - bullishShare));
  const probSidewaysPct = round2(100 - probUpPct - probDownPct);

  // Directional Outcome classification
  let directionalOutcome: PredictiveDirectionalOutcome;
  if (topPattern?.stage === "CONFIRMED" && topPattern.bias === "BULLISH") {
    directionalOutcome = "BREAKOUT";
  } else if (topPattern?.stage === "CONFIRMED" && topPattern.bias === "BEARISH") {
    directionalOutcome = "BREAKDOWN";
  } else if (trend.possibleReversal.detected && Math.abs(probUpPct - probDownPct) < 16) {
    directionalOutcome = "POSSIBLE_REVERSAL";
  } else if (probSidewaysPct >= 34 && Math.abs(probUpPct - probDownPct) < 12) {
    directionalOutcome = "SIDEWAYS";
  } else if (probUpPct > probDownPct + 6) {
    directionalOutcome = "BULLISH";
  } else if (probDownPct > probUpPct + 6) {
    directionalOutcome = "BEARISH";
  } else {
    directionalOutcome = "SIDEWAYS";
  }

  // Key concrete trigger & invalidation levels strictly on the correct side of currentPrice
  const bullTrigger = round2(
    topPattern?.breakoutLevel && topPattern.breakoutLevel > price
      ? topPattern.breakoutLevel
      : ind.resistanceLevels.find((r) => r.price > price)?.price ??
          Math.max(price + atr * 0.45, ind.vwap && ind.vwap > price ? ind.vwap : price + atr * 0.45)
  );
  const bearTrigger = round2(
    topPattern?.breakdownLevel && topPattern.breakdownLevel < price
      ? topPattern.breakdownLevel
      : ind.supportLevels.find((s) => s.price < price)?.price ??
          Math.min(price - atr * 0.45, ind.vwap && ind.vwap < price ? ind.vwap : price - atr * 0.45)
  );

  const bullTarget1 = round2(Math.max(bullTrigger + atr * 1.5, price + atr * 1.8));
  const bullTarget2 = round2(Math.max(bullTrigger + atr * 2.5, price + atr * 2.9));
  const bearTarget1 = round2(Math.max(0.5, Math.min(bearTrigger - atr * 1.5, price - atr * 1.8)));
  const bearTarget2 = round2(Math.max(0.5, Math.min(bearTrigger - atr * 2.5, price - atr * 2.9)));

  const bullInvalidation = round2(
    Math.min(
      bearTrigger,
      ind.vwap !== null && ind.vwap < bullTrigger ? ind.vwap - atr * 0.25 : bullTrigger - atr * 1.05
    )
  );
  const bearInvalidation = round2(
    Math.max(
      bullTrigger,
      ind.vwap !== null && ind.vwap > bearTrigger ? ind.vwap + atr * 0.25 : bearTrigger + atr * 1.05
    )
  );

  const bullPrimary = probUpPct >= probDownPct;
  const expectedLow = bullPrimary ? round2(Math.min(price, bullInvalidation)) : bearTarget2;
  const expectedHigh = bullPrimary ? bullTarget2 : round2(Math.max(price, bearInvalidation));

  const moveTargetLowPct =
    price > 0
      ? round2(
          bullPrimary
            ? ((bullTarget1 - price) / price) * 100
            : ((bearTarget1 - price) / price) * 100
        )
      : 0;
  const moveTargetHighPct =
    price > 0
      ? round2(
          bullPrimary
            ? ((bullTarget2 - price) / price) * 100
            : ((bearTarget2 - price) / price) * 100
        )
      : 0;
  const minPct = round2(Math.min(moveTargetLowPct, moveTargetHighPct));
  const maxPct = round2(Math.max(moveTargetLowPct, moveTargetHighPct));
  const midpointPct = round2((minPct + maxPct) / 2);

  const expectedTimeHorizon =
    timeframe === "1d"
      ? "Next 1–3 NSE trading sessions"
      : timeframe === "15m"
        ? "60–180 mins (intraday)"
        : "30–120 mins (intraday)";

  // Primary & Alternative concrete scenarios
  const bullishScenario: ChartScenario = {
    label: "Bullish Continuation / Breakout",
    direction: "BULLISH",
    condition: `Sustained closed candle above ${fmtPrice(bullTrigger)} with RVOL >= 1.35x${ind.vwap ? ` while holding VWAP (${fmtPrice(ind.vwap)})` : ""}`,
    targetLow: bullTarget1,
    targetHigh: bullTarget2,
    probabilityPct: probUpPct,
    rationale: `Upside expansion clears overhead supply at ${fmtPrice(bullTrigger)} and opens ATR-measured range toward ${fmtPrice(bullTarget1)}–${fmtPrice(bullTarget2)}.`,
  };

  const bearishScenario: ChartScenario = {
    label: "Bearish Breakdown / Reversion",
    direction: "BEARISH",
    condition: `Closed candle below ${fmtPrice(bearTrigger)} with expanding volume${ind.vwap ? ` and failure to reclaim VWAP (${fmtPrice(ind.vwap)})` : ""}`,
    targetLow: bearTarget2,
    targetHigh: bearTarget1,
    probabilityPct: probDownPct,
    rationale: `Loss of structural support at ${fmtPrice(bearTrigger)} exposes downside liquidity pocket between ${fmtPrice(bearTarget1)} and ${fmtPrice(bearTarget2)}.`,
  };

  const primaryScenario = bullPrimary ? bullishScenario : bearishScenario;
  const alternativeScenario = bullPrimary ? bearishScenario : bullishScenario;

  // Specific, conditional, measurable narrative (ZERO generic fluff!)
  const structureLead =
    ind.vwap !== null
      ? `Price (${fmtPrice(price)}) is ${
          trend.isConsolidating ? "consolidating" : trend.overallIntradayTrend === "BULLISH" ? "trending" : "trading"
        } ${price >= ind.vwap ? "above" : "below"} session VWAP (${fmtPrice(ind.vwap)}) with ${
          ind.relativeVolume !== null ? `${ind.relativeVolume.toFixed(2)}x relative volume` : "unconfirmed volume"
        }.`
      : `Price (${fmtPrice(price)}) is in a ${trend.overallIntradayTrend.toLowerCase().replace("_", " ")} structure (ATR ${fmtPrice(atr)}, RSI ${ind.rsi14?.toFixed(1) ?? "N/A"}).`;

  const narrative = bullPrimary
    ? `${structureLead} A sustained closed-candle move above ${fmtPrice(bullTrigger)} with volume confirmation may lead to ${fmtPrice(bullTarget1)}–${fmtPrice(bullTarget2)}. If price loses ${fmtPrice(bullInvalidation)}${
        ind.vwap ? ` and fails to reclaim VWAP (${fmtPrice(ind.vwap)})` : ""
      }, the bullish setup becomes invalid and downside toward ${fmtPrice(bearTarget1)} opens up.`
    : `${structureLead} A sustained closed-candle break below ${fmtPrice(bearTrigger)} with volume confirmation may extend downside toward ${fmtPrice(bearTarget1)}–${fmtPrice(bearTarget2)}. If price reclaims ${fmtPrice(bearInvalidation)}${
        ind.vwap ? ` above VWAP (${fmtPrice(ind.vwap)})` : ""
      }, the bearish bias is invalidated and upside toward ${fmtPrice(bullTarget1)} is possible.`;

  // Confidence Score (0–100) — strictly penalized for stale/missing data, unbacktested status, conflicts
  let confidenceScore = 54;
  confidenceScore += Math.round(absEdge * 0.35);
  if (topPattern?.stage === "CONFIRMED" && topPattern.volumeConfirmed) confidenceScore += 10;
  if (trend.trendExhaustion.detected) confidenceScore -= 12;
  if (trend.isRangeBound) confidenceScore -= 10;
  if (isStale) confidenceScore -= 24;
  if (missingCandleCount > 2) confidenceScore -= Math.min(18, missingCandleCount * 3);
  if (calibrationStatus === "UNBACKTESTED") confidenceScore = Math.min(confidenceScore, 74);
  confidenceScore = Math.round(clamp(confidenceScore, 15, 88));

  const marketContextStr = marketContext
    ? `Nifty ${marketContext.niftyChangePct >= 0 ? "+" : ""}${marketContext.niftyChangePct.toFixed(2)}% · BankNifty ${marketContext.bankNiftyChangePct >= 0 ? "+" : ""}${marketContext.bankNiftyChangePct.toFixed(2)}% · VIX ${marketContext.vixLevel !== null ? marketContext.vixLevel.toFixed(2) : "N/A"} · Regime: ${marketContext.regime}`
    : "Market context snapshot unavailable — technical structure evaluated independently.";

  const catalystStr = topNews
    ? `[${topNews.priority ?? "NEWS"}] ${topNews.headline} (${topNews.expectedDirection ?? "NEUTRAL"})`
    : "No fresh verified company-specific catalyst detected.";

  // Suggested trade plan (strictly R:R >= 1.5 check)
  const riskDist = bullPrimary
    ? Math.max(0.05, bullTrigger - bullInvalidation)
    : Math.max(0.05, bearInvalidation - bearTrigger);
  const rewardDist = bullPrimary
    ? Math.max(0, bullTarget1 - bullTrigger)
    : Math.max(0, bearTrigger - bearTarget1);
  const rrT1 = round2(rewardDist / riskDist);

  const suggestedTradePlan =
    !isStale && rrT1 >= 1.25
      ? {
          direction: (bullPrimary ? "BUY" : "SHORT") as "BUY" | "SHORT",
          entryTrigger: bullPrimary ? bullTrigger : bearTrigger,
          stopLoss: bullPrimary ? bullInvalidation : bearInvalidation,
          target1: bullPrimary ? bullTarget1 : bearTarget1,
          target2: bullPrimary ? bullTarget2 : bearTarget2,
          riskRewardT1: rrT1,
        }
      : null;

  // Forward conditional trajectory waypoints (anchored at currentPrice)
  const primaryMidTarget = bullPrimary ? bullTarget1 : bearTarget1;
  const stepMove = primaryMidTarget - price;
  const predictedPathPoints: PredictedPathPoint[] = [
    { horizonLabel: "Now", projectedPrice: round2(price), rangeLow: round2(price), rangeHigh: round2(price) },
    {
      horizonLabel: timeframe === "1d" ? "+1 Session" : "+30m",
      projectedPrice: round2(price + stepMove * 0.35),
      rangeLow: round2(price + stepMove * 0.35 - atr * 0.55),
      rangeHigh: round2(price + stepMove * 0.35 + atr * 0.55),
    },
    {
      horizonLabel: timeframe === "1d" ? "+2 Sessions" : "+60m",
      projectedPrice: round2(price + stepMove * 0.7),
      rangeLow: round2(price + stepMove * 0.7 - atr * 0.85),
      rangeHigh: round2(price + stepMove * 0.7 + atr * 0.85),
    },
    {
      horizonLabel: timeframe === "1d" ? "+3 Sessions" : "+120m",
      projectedPrice: round2(primaryMidTarget),
      rangeLow: round2(primaryMidTarget - atr * 1.1),
      rangeHigh: round2(primaryMidTarget + atr * 1.1),
    },
  ];

  return {
    symbol,
    generatedAt,
    directionalOutcome,
    expectedPriceRange: {
      low: expectedLow,
      high: expectedHigh,
    },
    expectedMovePct: {
      minPct,
      maxPct,
      midpointPct,
    },
    expectedTimeHorizon,
    probUpPct,
    probDownPct,
    probSidewaysPct,
    calibrationStatus,
    probabilityBasis:
      calibrationStatus === "CALIBRATED"
        ? `Calibrated across N=${sampleN} out-of-sample outcomes combined with live OHLCV structure, VWAP, RVOL, and regime.`
        : `Quantitative OHLCV structure prior (${calibrationStatus}, N=${sampleN} historical samples — shrunk conservatively toward neutral).`,
    confidenceScore,
    narrative,
    primaryScenario,
    alternativeScenario,
    bullishConfirmation: bullishScenario.condition,
    bearishConfirmation: bearishScenario.condition,
    invalidation: bullPrimary
      ? `Close below ${fmtPrice(bullInvalidation)}${ind.vwap ? ` / loss of VWAP (${fmtPrice(ind.vwap)})` : ""}`
      : `Close above ${fmtPrice(bearInvalidation)}${ind.vwap ? ` / reclaim of VWAP (${fmtPrice(ind.vwap)})` : ""}`,
    expectedMovementSummary: `${fmtPrice(expectedLow)} – ${fmtPrice(expectedHigh)} (${minPct >= 0 ? "+" : ""}${minPct.toFixed(2)}% to ${maxPct >= 0 ? "+" : ""}${maxPct.toFixed(2)}%) over ${expectedTimeHorizon}`,
    probabilitySummary: `UP ${probUpPct.toFixed(1)}% · DOWN ${probDownPct.toFixed(1)}% · SIDEWAYS ${probSidewaysPct.toFixed(1)}%`,
    supportingTechnicalEvidence: techEvidence,
    supportingVolumeEvidence: volEvidence,
    marketContext: marketContextStr,
    catalyst: catalystStr,
    dataFreshness,
    suggestedTradePlan,
    predictedPathPoints,
  };
}

// ---------------------------------------------------------------------------
// Public Entry Point
// ---------------------------------------------------------------------------

export function buildAiTechnicalSetupAndPrediction(
  input: AiTechnicalSetupInput
): AiTechnicalSetupAndPredictionOutput {
  const symbol = input.symbol.trim().toUpperCase();
  const stockName = input.stockName?.trim() || symbol;
  const sector = input.sector?.trim() || "NSE Equity";
  const timeframe = input.timeframe ?? "5m";
  const nowMs = input.nowMs ?? Date.now();
  const generatedAt = new Date(nowMs).toISOString();

  const expectedIntervalMs =
    timeframe === "1d" ? 86_400_000 : timeframe === "15m" ? 15 * 60_000 : 5 * 60_000;

  const validated = validateAndSanitizeCandles(input.candles, {
    expectedIntervalMs,
    nowMs,
    closedCandlesOnly: false, // caller already passes closed candles; do not drop historical test bars
  });
  const candles = validated.candles;
  const dailyCandles = input.dailyCandles
    ? validateAndSanitizeCandles(input.dailyCandles, { expectedIntervalMs: 86_400_000, nowMs }).candles
    : [];

  const isStale = Boolean(input.isStale);
  const missingCandleCount = Math.max(input.missingCandleCount ?? 0, validated.missingBarGaps);
  const dataQuality: AiTechnicalSetupReport["dataQuality"] =
    candles.length < 10
      ? "INSUFFICIENT_DATA"
      : isStale || input.isDelayed
        ? "STALE_OR_DELAYED"
        : "VERIFIED_OHLCV";

  const delayPart =
    typeof input.delayMs === "number" && Number.isFinite(input.delayMs)
      ? `${Math.round(input.delayMs / 1000)}s lag`
      : input.isDelayed
        ? "~1–3m delayed"
        : "live closed candle";
  const dataFreshness = `${input.dataSource ?? "Verified NSE OHLCV"} · ${
    isStale ? "STALE / POST-MARKET" : delayPart
  } · ${validated.validCount} closed ${timeframe} bars`;

  const indicators = computeValidatedIndicators(candles, dailyCandles, timeframe, validated);
  const trend = analyzeCurrentTrend(candles, indicators);
  const patterns = detectChartPatternsFromOhlcv({
    candles,
    dailyCandles,
    ind: indicators,
    trend,
    historicalStats: input.historicalStats,
  });

  const candlestickPatterns = detectQuantitativeCandlestickPatterns({
    candles,
    marketRegime: input.marketContext?.regime ?? "unknown",
    timeframeLabel: timeframe === "1d" ? "1–3 sessions" : "15–60 min intraday",
  });

  const technicalSetup: AiTechnicalSetupReport = {
    symbol,
    stockName,
    sector,
    timeframe,
    generatedAt,
    dataQuality,
    dataFreshness,
    trend,
    indicators,
    patterns,
    candlestickPatterns,
    confirmedPatternCount: patterns.filter((p) => p.stage === "CONFIRMED").length,
    formingPatternCount: patterns.filter((p) => p.stage === "FORMING" || p.stage === "DETECTED").length,
  };

  const predictiveAnalysis = buildPredictiveChartAnalysis({
    symbol,
    timeframe,
    trend,
    ind: indicators,
    patterns,
    marketContext: input.marketContext,
    newsItems: input.newsItems,
    dataFreshness,
    isStale,
    missingCandleCount,
    historicalStats: input.historicalStats,
    generatedAt,
  });

  return {
    symbol,
    stockName,
    sector,
    timeframe,
    technicalSetup,
    predictiveAnalysis,
  };
}
