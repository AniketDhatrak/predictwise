/**
 * Real Intraday Trade Engine (7 Independently Testable Strategies + 5-Stage Pipeline)
 *
 * Strategies:
 * 1. ORB_15_30: Opening Range Breakout (15m / 30m)
 * 2. PDHL_BREAKOUT: Previous-Day High / Low Breakout or Breakdown
 * 3. CONSOLIDATION_VOL_BREAKOUT: Consolidation & Volume Breakout
 * 4. VWAP_RECLAIM_REJECTION: VWAP Reclaim / Rejection
 * 5. TREND_PULLBACK: Trend Pullback / Continuation (EMA 9/20/50)
 * 6. SR_BREAKDOWN: Support / Resistance Breakdown
 * 7. FAILED_BREAKOUT_TRAP: Failed Breakout / Bull-Bear Trap & Reversal
 *
 * Signal Lifecycle Stages (strictly distinct):
 *   SETUP FORMING -> BREAKOUT DETECTED -> CONFIRMED -> ENTRY READY -> INVALIDATED / EXPIRED
 *
 * A breakout detection alone is NEVER presented as an executable trade.
 * Enforces max 3 BUY and 3 SHORT valid setups, or explicit NO TRADE / INSUFFICIENT DATA.
 */

import {
  type OHLCVCandle,
  validateAndSanitizeCandles,
  calculateEMA,
  calculateEMASeries,
  calculateWilderRSI,
  calculateMACD,
  calculateTrueATR,
  calculateSessionVWAP,
  calculateWilderADX,
  calculateRelativeVolume,
  calculateOpeningRange,
  detectMarketRegimeFromCandles,
  getIstDateKey,
} from "./indicators";
import {
  type RiskConfig,
  type AccountRiskState,
  DEFAULT_RISK_CONFIG,
  evaluateTradeRisk,
  type PositionSizingResult,
} from "./riskEngine";
import {
  computeTradeOutcomeProbabilities,
  type MutuallyExclusiveTradeProbabilities,
} from "./probabilityEngine";
import {
  calculateTimeOfDayRelativeVolume,
  calculateRelativeStrength,
  evaluateMarketRegime,
  evaluateIndianEventCalendar,
  createUnavailableFnoOiContext,
  computeSetupQualityScore,
  evaluateTradeRejectionGates,
  type TimeOfDayRvolResult,
  type RelativeStrengthResult,
  type RegimeAssessment,
  type EventCalendarAssessment,
  type FnoOiContext,
  type SetupQualityAssessment,
  type TradeRejectionReport,
  type RejectionGateResult,
} from "./signalQualityEngine";

export type StrategyId =
  | "ORB_15_30"
  | "PDHL_BREAKOUT"
  | "CONSOLIDATION_VOL_BREAKOUT"
  | "VWAP_RECLAIM_REJECTION"
  | "TREND_PULLBACK"
  | "SR_BREAKDOWN"
  | "FAILED_BREAKOUT_TRAP";

export const STRATEGY_META: Record<
  StrategyId,
  { name: string; shortName: string; description: string; typicalHoldingPeriod: string }
> = {
  ORB_15_30: {
    name: "Opening Range Breakout (15m/30m)",
    shortName: "ORB 15/30m",
    description: "Candle close beyond 15m/30m IST opening range with RVOL & VWAP confirmation",
    typicalHoldingPeriod: "30–120 mins (intraday)",
  },
  PDHL_BREAKOUT: {
    name: "Previous-Day High/Low Breakout",
    shortName: "PDH/PDL Break",
    description: "Decisive close above PDH or below PDL with relative volume expansion",
    typicalHoldingPeriod: "45–180 mins (intraday)",
  },
  CONSOLIDATION_VOL_BREAKOUT: {
    name: "Consolidation & Volume Breakout",
    shortName: "Box + Vol Break",
    description: "Tight volatility compression box breaking out on >=1.6x relative volume",
    typicalHoldingPeriod: "30–150 mins (intraday)",
  },
  VWAP_RECLAIM_REJECTION: {
    name: "VWAP Reclaim / Rejection",
    shortName: "VWAP Reclaim/Rej",
    description: "Institutional VWAP reclaim (long) or failed test rejection (short) with structure",
    typicalHoldingPeriod: "20–90 mins (intraday)",
  },
  TREND_PULLBACK: {
    name: "Trend Pullback / Continuation",
    shortName: "EMA Trend Pullback",
    description: "Ordered EMA 9/20/50 trend pulling back into EMA20/VWAP value zone and resuming",
    typicalHoldingPeriod: "45–180 mins (intraday)",
  },
  SR_BREAKDOWN: {
    name: "Support / Resistance Breakdown",
    shortName: "S/R Breakdown",
    description: "Multi-touch swing support or resistance level decisively broken with momentum",
    typicalHoldingPeriod: "30–120 mins (intraday)",
  },
  FAILED_BREAKOUT_TRAP: {
    name: "Failed Breakout / Trap Reversal",
    shortName: "Bull/Bear Trap",
    description: "Liquidity sweep beyond range extreme followed by sharp reversal close back inside",
    typicalHoldingPeriod: "20–75 mins (intraday)",
  },
};

export type SignalStage =
  | "SETUP FORMING"
  | "BREAKOUT DETECTED"
  | "CONFIRMED"
  | "ENTRY READY"
  | "INVALIDATED / EXPIRED";

export interface MarketContextSnapshot {
  niftyChangePct: number;
  bankNiftyChangePct: number;
  vixLevel: number | null;
  breadthAdvancers: number;
  breadthDecliners: number;
  regime: "trending_up" | "trending_down" | "high_volatility" | "sideways" | "unknown";
  sectorChangePct?: number;
  /** Phase 4 multi-factor Regime Engine (India VIX + NSE Breadth + Nifty ADX) */
  regimeAssessment?: RegimeAssessment;
  /** Phase 4 Indian Market Event Calendar (NSE Expiry + RBI MPC + Results) */
  eventCalendar?: EventCalendarAssessment;
  /** Verified sector % change lookup map from NSE Live MCP / peer median */
  sectorPerformanceMap?: Record<string, number>;
}

export interface IntradayFeatureSet {
  lastPrice: number;
  vwap: number | null;
  ema9: number | null;
  ema20: number | null;
  ema50: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  atr14: number | null;
  adx14: number | null;
  plusDI: number | null;
  minusDI: number | null;
  relativeVolume: number | null;
  /** Phase 4: Time-of-Day Relative Volume (same IST HH:MM slot across prior sessions) */
  todRvol: TimeOfDayRvolResult;
  /** Phase 4: Relative Strength vs Nifty 50 & Sector (populated when market context provided) */
  relativeStrength?: RelativeStrengthResult;
  openingRange15: ReturnType<typeof calculateOpeningRange>;
  openingRange30: ReturnType<typeof calculateOpeningRange>;
  prevDayHigh: number | null;
  prevDayLow: number | null;
  prevDayClose: number | null;
  nearestSupport: number | null;
  nearestResistance: number | null;
  sessionTradedValueInr: number;
  isStale: boolean;
  hasCompleteOhlcv: boolean;
  candleCount: number;
  issues: string[];
}

export interface IntradayTradeSignal {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  direction: "BUY" | "SHORT";
  strategyId: StrategyId;
  strategyName: string;
  stage: SignalStage;
  executable: boolean;
  timestamp: string;
  expiryTimestamp: string;
  entryTrigger: number;
  confirmationCondition: string;
  stopLoss: number;
  structuralInvalidation: string;
  target1: number;
  target2: number;
  trailingExitRule: string;
  riskRewardT1: number;
  riskRewardT2: number;
  estimatedHoldingPeriod: string;
  positionSizing: PositionSizingResult;
  probabilities: MutuallyExclusiveTradeProbabilities;
  /** Structural confluence score (0..100) — strictly separate from Outcome Probabilities */
  setupScore: number;
  /** Phase 4: Detailed Setup Quality assessment (score, grade A-F, factors, disclaimer — separate from probabilities) */
  setupQuality: SetupQualityAssessment;
  /** Phase 4: Time-of-Day Relative Volume */
  todRvol: TimeOfDayRvolResult;
  /** Phase 4: Relative Strength vs Nifty & Sector */
  relativeStrength: RelativeStrengthResult;
  /** Phase 4: Symbol & Market Event Calendar assessment */
  eventCalendar: EventCalendarAssessment;
  /** Phase 4: Optional F&O OI context (strictly "unavailable" when missing — never estimated) */
  fnoOiContext: FnoOiContext;
  /** Phase 4: Structured Trade Rejection Engine report ("Why no trade?") */
  rejectionReport: TradeRejectionReport;
  dataQuality: "VERIFIED_INTRADAY" | "DELAYED_EOD_FALLBACK" | "STALE_LOCKED";
  sampleSize: number;
  supportingEvidence: string[];
  opposingFactors: string[];
  marketSectorAlignment: string;
  newsCatalystSummary: string;
  cancelReasons: string[];
  indicators: {
    vwap: number | null;
    ema9: number | null;
    ema20: number | null;
    ema50: number | null;
    rsi14: number | null;
    atr14: number | null;
    adx14: number | null;
    relativeVolume: number | null;
    todRvol: number | null;
  };
}

export interface RejectedCandidateSummary {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  direction: "BUY" | "SHORT";
  strategyId: StrategyId;
  strategyName: string;
  stage: SignalStage;
  entryTrigger: number;
  stopLoss: number;
  target1: number;
  /** Structural confluence score (0..100) — strictly separate from probabilities */
  setupQualityScore: number;
  setupQualityGrade: SetupQualityAssessment["grade"];
  /** Outcome probability (T1 before SL %) kept strictly separate from setupQualityScore */
  probTarget1BeforeSL: number;
  probabilityStatus: MutuallyExclusiveTradeProbabilities["calibrationStatus"];
  todRvol: number | null;
  todRvolBasis: TimeOfDayRvolResult["basis"];
  vsNiftyPct: number | null;
  vsSectorPct: number | null;
  primaryReason: string;
  failedGates: RejectionGateResult[];
  passedGates: RejectionGateResult[];
}

export interface IntradayScanOutput {
  generatedAt: string;
  decision: "SIGNALS_AVAILABLE" | "NO TRADE" | "INSUFFICIENT DATA";
  reason: string;
  buyCandidates: IntradayTradeSignal[]; // Max 3
  shortCandidates: IntradayTradeSignal[]; // Max 3
  radarSignals: IntradayTradeSignal[]; // Forming / Breakout Detected / Confirmed / Invalidated setups
  /** Phase 4: Structured "Why no trade?" explanation for every rejected candidate */
  rejectedCandidates: RejectedCandidateSummary[];
  /** Phase 4: Multi-factor Market Regime Engine (India VIX + NSE Breadth + Nifty ADX) */
  regimeAssessment: RegimeAssessment;
  /** Phase 4: Indian Market Event Calendar (NSE Expiry + RBI MPC + Verified Results) */
  eventCalendar: EventCalendarAssessment;
  totalSymbolsScanned: number;
  staleSymbolsSkipped: number;
  marketContext: MarketContextSnapshot;
  /** Strategies blocked by Phase 3 walk-forward validation due to negative out-of-sample expectancy */
  autoDisabledStrategies?: StrategyId[];
}

export interface SymbolScanInput {
  symbol: string;
  name: string;
  sector: string;
  candles: OHLCVCandle[];
  prevDayHigh?: number | null;
  prevDayLow?: number | null;
  prevDayClose?: number | null;
  /** Verified intraday/session % change for stock (used for Relative Strength vs Nifty & Sector) */
  stockChangePct?: number | null;
  /** Verified sector benchmark % change for this stock's sector (null if unavailable) */
  sectorChangePct?: number | null;
  /** Verified live news headlines relevant to symbol/market (used for Event Calendar) */
  newsHeadlines?: string[];
  /** Optional F&O OI context (returns status: "unavailable" when missing — never estimated) */
  fnoOiContext?: FnoOiContext;
  spreadPct?: number | null;
  newsCatalyst?: string | null;
  /** Number of resolved historical outcomes for this strategy/symbol */
  historicalSampleSize?: number;
  historicalWinRate?: number | null;
  /** Feed metadata */
  isStale?: boolean;
  isDelayed?: boolean;
  dataQuality?: "VERIFIED_INTRADAY" | "DELAYED_EOD_FALLBACK" | "STALE_LOCKED";
  expectedIntervalMs?: number;
  maxStaleAgeMs?: number;
  nowMs?: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Extracts previous-day OHLC levels from multi-day intraday candles when not passed explicitly.
 */
function inferPrevDayLevels(candles: OHLCVCandle[]): {
  pdh: number | null;
  pdl: number | null;
  pdc: number | null;
} {
  if (candles.length < 2) return { pdh: null, pdl: null, pdc: null };
  const latestDay = getIstDateKey(candles[candles.length - 1].timestamp);
  const priorDays = new Map<string, OHLCVCandle[]>();
  for (const c of candles) {
    const day = getIstDateKey(c.timestamp);
    if (day !== latestDay) {
      const list = priorDays.get(day) ?? [];
      list.push(c);
      priorDays.set(day, list);
    }
  }
  const sortedDays = Array.from(priorDays.keys()).sort();
  if (sortedDays.length === 0) return { pdh: null, pdl: null, pdc: null };
  const prevBars = priorDays.get(sortedDays[sortedDays.length - 1])!;
  return {
    pdh: Math.max(...prevBars.map((b) => b.high)),
    pdl: Math.min(...prevBars.map((b) => b.low)),
    pdc: prevBars[prevBars.length - 1].close,
  };
}

/**
 * Finds nearest structural swing support & resistance from recent pivot highs/lows.
 */
function findSwingSupportResistance(candles: OHLCVCandle[]): {
  support: number | null;
  resistance: number | null;
} {
  if (candles.length < 10) return { support: null, resistance: null };
  const lookback = candles.slice(-45, -1); // Exclude current bar so we test break of prior S/R
  const lastClose = candles[candles.length - 1].close;
  const pivotHighs: number[] = [];
  const pivotLows: number[] = [];

  for (let i = 2; i < lookback.length - 2; i++) {
    const c = lookback[i];
    if (
      c.high >= lookback[i - 1].high &&
      c.high >= lookback[i - 2].high &&
      c.high >= lookback[i + 1].high &&
      c.high >= lookback[i + 2].high
    ) {
      pivotHighs.push(c.high);
    }
    if (
      c.low <= lookback[i - 1].low &&
      c.low <= lookback[i - 2].low &&
      c.low <= lookback[i + 1].low &&
      c.low <= lookback[i + 2].low
    ) {
      pivotLows.push(c.low);
    }
  }

  const resistance =
    pivotHighs.length > 0
      ? pivotHighs.reduce((best, h) => (Math.abs(h - lastClose) < Math.abs(best - lastClose) ? h : best), pivotHighs[0])
      : Math.max(...lookback.map((c) => c.high));

  const support =
    pivotLows.length > 0
      ? pivotLows.reduce((best, l) => (Math.abs(l - lastClose) < Math.abs(best - lastClose) ? l : best), pivotLows[0])
      : Math.min(...lookback.map((c) => c.low));

  return { support, resistance };
}

/**
 * Computes the complete canonical OHLCV feature set for a symbol.
 */
export function extractIntradayFeatures(input: SymbolScanInput): {
  candles: OHLCVCandle[];
  features: IntradayFeatureSet;
} {
  const integrity = validateAndSanitizeCandles(input.candles, {
    expectedIntervalMs: input.expectedIntervalMs ?? 5 * 60 * 1000,
    maxStaleAgeMs: input.maxStaleAgeMs,
    nowMs: input.nowMs,
  });

  const candles = integrity.candles;
  const closes = candles.map((c) => c.close);
  const lastPrice = candles.length > 0 ? candles[candles.length - 1].close : 0;

  const inferredPrev = inferPrevDayLevels(candles);
  const { support, resistance } = findSwingSupportResistance(candles);
  const macdRes = calculateMACD(closes, 12, 26, 9);
  const adxRes = calculateWilderADX(candles, 14);

  const latestDay = candles.length > 0 ? getIstDateKey(candles[candles.length - 1].timestamp) : "";
  const sessionCandles = candles.filter((c) => getIstDateKey(c.timestamp) === latestDay);
  const sessionTradedValueInr = sessionCandles.reduce((sum, c) => sum + c.close * c.volume, 0);

  return {
    candles,
    features: {
      lastPrice,
      vwap: calculateSessionVWAP(candles),
      ema9: calculateEMA(closes, 9),
      ema20: calculateEMA(closes, 20),
      ema50: calculateEMA(closes, 50),
      rsi14: calculateWilderRSI(closes, 14),
      macd: macdRes.macd,
      macdSignal: macdRes.signal,
      macdHistogram: macdRes.histogram,
      atr14: calculateTrueATR(candles, 14),
      adx14: adxRes.adx,
      plusDI: adxRes.plusDI,
      minusDI: adxRes.minusDI,
      relativeVolume: calculateRelativeVolume(candles, 20),
      todRvol: calculateTimeOfDayRelativeVolume(candles, 2),
      openingRange15: calculateOpeningRange(candles, 15),
      openingRange30: calculateOpeningRange(candles, 30),
      prevDayHigh: input.prevDayHigh ?? inferredPrev.pdh,
      prevDayLow: input.prevDayLow ?? inferredPrev.pdl,
      prevDayClose: input.prevDayClose ?? inferredPrev.pdc,
      nearestSupport: support,
      nearestResistance: resistance,
      sessionTradedValueInr,
      isStale: Boolean(input.isStale || integrity.isStale),
      hasCompleteOhlcv: integrity.hasCompleteOhlcv && integrity.hasValidVolume,
      candleCount: candles.length,
      issues: integrity.issues,
    },
  };
}

interface RawStrategyCandidate {
  strategyId: StrategyId;
  direction: "BUY" | "SHORT";
  rawStage: SignalStage;
  triggerLevel: number;
  entryPrice: number;
  stopLoss: number;
  structuralInvalidation: string;
  confirmationCondition: string;
  trailingExitRule: string;
  evidence: string[];
  opposing: string[];
  hasCloseBeyondLevel: boolean;
  hasRetestOrCleanClose: boolean;
  isInvalidated: boolean;
}

/**
 * Evaluates all 7 strategies independently against real OHLCV candles and features.
 */
export function evaluateStrategiesForSymbol(
  candles: OHLCVCandle[],
  f: IntradayFeatureSet,
  marketContext: MarketContextSnapshot
): RawStrategyCandidate[] {
  if (candles.length < 16 || !f.atr14 || f.atr14 <= 0) return [];

  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const atr = f.atr14;
  const rvol = f.relativeVolume ?? 0;
  const candidates: RawStrategyCandidate[] = [];

  // 1. Opening Range Breakout (15m / 30m)
  const orb = f.openingRange15?.isComplete ? f.openingRange15 : f.openingRange30?.isComplete ? f.openingRange30 : null;
  if (orb && orb.high > orb.low) {
    const rangeHeight = orb.high - orb.low;
    // Long ORB
    if (last.high >= orb.high * 0.999) {
      const closedAbove = last.close > orb.high;
      const vwapAligned = f.vwap !== null && last.close > f.vwap;
      const volOk = rvol >= 1.3;
      const invalidated = prev.close > orb.high && last.close < (orb.high + orb.low) / 2;
      const rawStage: SignalStage = invalidated
        ? "INVALIDATED / EXPIRED"
        : closedAbove && vwapAligned && volOk
          ? "CONFIRMED"
          : closedAbove
            ? "BREAKOUT DETECTED"
            : "SETUP FORMING";

      candidates.push({
        strategyId: "ORB_15_30",
        direction: "BUY",
        rawStage,
        triggerLevel: round2(orb.high),
        entryPrice: round2(Math.max(last.close, orb.high)),
        stopLoss: round2(Math.max(orb.low, orb.high - Math.min(rangeHeight * 0.85, atr * 1.4))),
        structuralInvalidation: `Close back below ORB midline ₹${round2((orb.high + orb.low) / 2)} or VWAP`,
        confirmationCondition: `5m candle close > ₹${round2(orb.high)} with RVOL >= 1.3x and price > Session VWAP`,
        trailingExitRule: "Trail stop to breakeven after Target 1; then trail below 9-EMA on 5m closes",
        evidence: [
          `${orb.windowMinutes}m Opening Range High ₹${round2(orb.high)} (${orb.barCount} bars)`,
          vwapAligned && f.vwap ? `Trading above Session VWAP ₹${round2(f.vwap)}` : "Awaiting VWAP alignment",
          rvol > 0 ? `Relative volume ${rvol.toFixed(2)}x` : "Volume confirmation pending",
        ],
        opposing: [
          ...(!vwapAligned ? ["Price not confirmed above Session VWAP"] : []),
          ...(!volOk ? [`Relative volume (${rvol.toFixed(2)}x) below 1.3x confirmation threshold`] : []),
          ...(f.rsi14 && f.rsi14 > 75 ? [`RSI(14) stretched at ${f.rsi14.toFixed(1)}`] : []),
        ],
        hasCloseBeyondLevel: closedAbove,
        hasRetestOrCleanClose: closedAbove && last.close > last.open,
        isInvalidated: invalidated,
      });
    }
    // Short ORB
    if (last.low <= orb.low * 1.001) {
      const closedBelow = last.close < orb.low;
      const vwapAligned = f.vwap !== null && last.close < f.vwap;
      const volOk = rvol >= 1.3;
      const invalidated = prev.close < orb.low && last.close > (orb.high + orb.low) / 2;
      const rawStage: SignalStage = invalidated
        ? "INVALIDATED / EXPIRED"
        : closedBelow && vwapAligned && volOk
          ? "CONFIRMED"
          : closedBelow
            ? "BREAKOUT DETECTED"
            : "SETUP FORMING";

      candidates.push({
        strategyId: "ORB_15_30",
        direction: "SHORT",
        rawStage,
        triggerLevel: round2(orb.low),
        entryPrice: round2(Math.min(last.close, orb.low)),
        stopLoss: round2(Math.min(orb.high, orb.low + Math.min(rangeHeight * 0.85, atr * 1.4))),
        structuralInvalidation: `Close back above ORB midline ₹${round2((orb.high + orb.low) / 2)} or VWAP`,
        confirmationCondition: `5m candle close < ₹${round2(orb.low)} with RVOL >= 1.3x and price < Session VWAP`,
        trailingExitRule: "Trail stop to breakeven at Target 1; trail above 9-EMA thereafter",
        evidence: [
          `${orb.windowMinutes}m Opening Range Low ₹${round2(orb.low)} broken`,
          vwapAligned && f.vwap ? `Trading below Session VWAP ₹${round2(f.vwap)}` : "Awaiting VWAP alignment",
          rvol > 0 ? `Relative volume ${rvol.toFixed(2)}x` : "Volume confirmation pending",
        ],
        opposing: [
          ...(!vwapAligned ? ["Price not confirmed below Session VWAP"] : []),
          ...(!volOk ? [`Relative volume (${rvol.toFixed(2)}x) below 1.3x confirmation threshold`] : []),
          ...(f.rsi14 && f.rsi14 < 25 ? [`RSI(14) deeply oversold at ${f.rsi14.toFixed(1)}`] : []),
        ],
        hasCloseBeyondLevel: closedBelow,
        hasRetestOrCleanClose: closedBelow && last.close < last.open,
        isInvalidated: invalidated,
      });
    }
  }

  // 2. Previous-Day High / Low Breakout or Breakdown
  if (f.prevDayHigh && last.high >= f.prevDayHigh * 0.998) {
    const closedAbove = last.close > f.prevDayHigh;
    const vwapAligned = f.vwap !== null && last.close > f.vwap;
    const volOk = rvol >= 1.25;
    const invalidated = prev.close > f.prevDayHigh && last.close < f.prevDayHigh - atr * 0.5;
    const rawStage: SignalStage = invalidated
      ? "INVALIDATED / EXPIRED"
      : closedAbove && vwapAligned && volOk
        ? "CONFIRMED"
        : closedAbove
          ? "BREAKOUT DETECTED"
          : "SETUP FORMING";

    candidates.push({
      strategyId: "PDHL_BREAKOUT",
      direction: "BUY",
      rawStage,
      triggerLevel: round2(f.prevDayHigh),
      entryPrice: round2(Math.max(last.close, f.prevDayHigh)),
      stopLoss: round2(f.prevDayHigh - atr * 1.15),
      structuralInvalidation: `Close below Previous-Day High ₹${round2(f.prevDayHigh)} by >0.5 ATR`,
      confirmationCondition: `Decisive close above PDH ₹${round2(f.prevDayHigh)} + RVOL >= 1.25x + above VWAP`,
      trailingExitRule: "Move stop to PDH on Target 1; trail with 20-EMA",
      evidence: [
        `Previous-Day High ₹${round2(f.prevDayHigh)} breached`,
        vwapAligned ? "Price aligned above Session VWAP" : "VWAP confirmation pending",
        f.ema9 && f.ema20 && f.ema9 > f.ema20 ? "EMA 9 > EMA 20 bullish alignment" : "EMA alignment neutral",
      ],
      opposing: [
        ...(!volOk ? [`RVOL ${rvol.toFixed(2)}x < 1.25x`] : []),
        ...(marketContext.niftyChangePct < -0.5 ? [`Nifty weak (${marketContext.niftyChangePct.toFixed(2)}%)`] : []),
      ],
      hasCloseBeyondLevel: closedAbove,
      hasRetestOrCleanClose: closedAbove && last.low <= f.prevDayHigh * 1.003,
      isInvalidated: invalidated,
    });
  }

  if (f.prevDayLow && last.low <= f.prevDayLow * 1.002) {
    const closedBelow = last.close < f.prevDayLow;
    const vwapAligned = f.vwap !== null && last.close < f.vwap;
    const volOk = rvol >= 1.25;
    const invalidated = prev.close < f.prevDayLow && last.close > f.prevDayLow + atr * 0.5;
    const rawStage: SignalStage = invalidated
      ? "INVALIDATED / EXPIRED"
      : closedBelow && vwapAligned && volOk
        ? "CONFIRMED"
        : closedBelow
          ? "BREAKOUT DETECTED"
          : "SETUP FORMING";

    candidates.push({
      strategyId: "PDHL_BREAKOUT",
      direction: "SHORT",
      rawStage,
      triggerLevel: round2(f.prevDayLow),
      entryPrice: round2(Math.min(last.close, f.prevDayLow)),
      stopLoss: round2(f.prevDayLow + atr * 1.15),
      structuralInvalidation: `Close back above Previous-Day Low ₹${round2(f.prevDayLow)}`,
      confirmationCondition: `Decisive close below PDL ₹${round2(f.prevDayLow)} + RVOL >= 1.25x + below VWAP`,
      trailingExitRule: "Move stop to PDL on Target 1; trail above 20-EMA",
      evidence: [
        `Previous-Day Low ₹${round2(f.prevDayLow)} broken`,
        vwapAligned ? "Price aligned below Session VWAP" : "VWAP confirmation pending",
      ],
      opposing: [
        ...(!volOk ? [`RVOL ${rvol.toFixed(2)}x < 1.25x`] : []),
        ...(marketContext.niftyChangePct > 0.5 ? [`Nifty strong (+${marketContext.niftyChangePct.toFixed(2)}%)`] : []),
      ],
      hasCloseBeyondLevel: closedBelow,
      hasRetestOrCleanClose: closedBelow,
      isInvalidated: invalidated,
    });
  }

  // 3. Consolidation & Volume Breakout (tight 8-bar box < 2.2 * ATR breaking out on volume)
  if (candles.length >= 12) {
    const box = candles.slice(-9, -1);
    const boxHigh = Math.max(...box.map((c) => c.high));
    const boxLow = Math.min(...box.map((c) => c.low));
    const boxRange = boxHigh - boxLow;
    const isTightBox = boxRange > 0 && boxRange <= atr * 2.4;

    if (isTightBox && last.close > boxHigh) {
      const volSpike = rvol >= 1.5;
      const vwapAligned = f.vwap !== null && last.close > f.vwap;
      const rawStage: SignalStage = volSpike && vwapAligned ? "CONFIRMED" : "BREAKOUT DETECTED";
      candidates.push({
        strategyId: "CONSOLIDATION_VOL_BREAKOUT",
        direction: "BUY",
        rawStage,
        triggerLevel: round2(boxHigh),
        entryPrice: round2(last.close),
        stopLoss: round2(Math.max(boxLow, boxHigh - atr * 1.2)),
        structuralInvalidation: `Re-entry and close below box midpoint ₹${round2((boxHigh + boxLow) / 2)}`,
        confirmationCondition: `Tight 8-bar box breakout > ₹${round2(boxHigh)} with RVOL >= 1.5x`,
        trailingExitRule: "Trail below consolidation high after T1, then 9-EMA",
        evidence: [
          `Compressed 8-bar range (${(boxRange / atr).toFixed(2)}x ATR) resolved upward`,
          `Volume expansion ${rvol.toFixed(2)}x trailing average`,
        ],
        opposing: [
          ...(!volSpike ? [`Volume (${rvol.toFixed(2)}x) below 1.5x breakout requirement`] : []),
          ...(!vwapAligned ? ["Price below Session VWAP"] : []),
        ],
        hasCloseBeyondLevel: true,
        hasRetestOrCleanClose: last.close > last.open,
        isInvalidated: false,
      });
    } else if (isTightBox && last.close < boxLow) {
      const volSpike = rvol >= 1.5;
      const vwapAligned = f.vwap !== null && last.close < f.vwap;
      const rawStage: SignalStage = volSpike && vwapAligned ? "CONFIRMED" : "BREAKOUT DETECTED";
      candidates.push({
        strategyId: "CONSOLIDATION_VOL_BREAKOUT",
        direction: "SHORT",
        rawStage,
        triggerLevel: round2(boxLow),
        entryPrice: round2(last.close),
        stopLoss: round2(Math.min(boxHigh, boxLow + atr * 1.2)),
        structuralInvalidation: `Close back above box midpoint ₹${round2((boxHigh + boxLow) / 2)}`,
        confirmationCondition: `Tight 8-bar box breakdown < ₹${round2(boxLow)} with RVOL >= 1.5x`,
        trailingExitRule: "Trail above consolidation low after T1, then 9-EMA",
        evidence: [
          `Compressed 8-bar range (${(boxRange / atr).toFixed(2)}x ATR) resolved downward`,
          `Volume expansion ${rvol.toFixed(2)}x trailing average`,
        ],
        opposing: [
          ...(!volSpike ? [`Volume (${rvol.toFixed(2)}x) below 1.5x breakdown requirement`] : []),
          ...(!vwapAligned ? ["Price above Session VWAP"] : []),
        ],
        hasCloseBeyondLevel: true,
        hasRetestOrCleanClose: last.close < last.open,
        isInvalidated: false,
      });
    }
  }

  // 4. VWAP Reclaim / Rejection
  if (f.vwap !== null) {
    const vwap = f.vwap;
    const reclaimedVwap = prev.close <= vwap && last.close > vwap && last.close > last.open;
    const rejectedVwap =
      prev.close <= vwap && last.high >= vwap * 0.9985 && last.close < vwap && last.close < last.open;

    if (reclaimedVwap) {
      const volOk = rvol >= 1.2;
      const emaSupport = f.ema9 !== null && last.close >= f.ema9;
      candidates.push({
        strategyId: "VWAP_RECLAIM_REJECTION",
        direction: "BUY",
        rawStage: volOk && emaSupport ? "CONFIRMED" : "BREAKOUT DETECTED",
        triggerLevel: round2(vwap),
        entryPrice: round2(last.close),
        stopLoss: round2(Math.min(last.low, vwap - atr * 0.9)),
        structuralInvalidation: `Close back below Session VWAP ₹${round2(vwap)}`,
        confirmationCondition: `Bullish close reclaiming Session VWAP ₹${round2(vwap)} with RVOL >= 1.2x`,
        trailingExitRule: "Hold stop below VWAP until T1; then trail 9-EMA",
        evidence: [
          `Clean bullish reclaim of Session VWAP ₹${round2(vwap)}`,
          `Candle closed strong (${round2(last.close)} > open ${round2(last.open)})`,
        ],
        opposing: [...(!volOk ? [`RVOL ${rvol.toFixed(2)}x < 1.2x`] : [])],
        hasCloseBeyondLevel: true,
        hasRetestOrCleanClose: true,
        isInvalidated: false,
      });
    } else if (rejectedVwap) {
      const volOk = rvol >= 1.2;
      candidates.push({
        strategyId: "VWAP_RECLAIM_REJECTION",
        direction: "SHORT",
        rawStage: volOk ? "CONFIRMED" : "BREAKOUT DETECTED",
        triggerLevel: round2(vwap),
        entryPrice: round2(last.close),
        stopLoss: round2(Math.max(last.high, vwap + atr * 0.9)),
        structuralInvalidation: `Close above Session VWAP ₹${round2(vwap)}`,
        confirmationCondition: `Upper wick rejection at Session VWAP ₹${round2(vwap)} closing weak with RVOL >= 1.2x`,
        trailingExitRule: "Hold stop above VWAP until T1; then trail 9-EMA",
        evidence: [
          `Failed rally rejected at Session VWAP ₹${round2(vwap)}`,
          `Bearish rejection candle closed at ₹${round2(last.close)}`,
        ],
        opposing: [...(!volOk ? [`RVOL ${rvol.toFixed(2)}x < 1.2x`] : [])],
        hasCloseBeyondLevel: true,
        hasRetestOrCleanClose: true,
        isInvalidated: false,
      });
    }
  }

  // 5. Trend Pullback / Continuation (EMA 9 > EMA 20 > EMA 50 or inverse)
  if (f.ema9 && f.ema20 && f.ema50) {
    const bullTrend = f.ema9 > f.ema20 && f.ema20 > f.ema50;
    const bearTrend = f.ema9 < f.ema20 && f.ema20 < f.ema50;
    const adxStrong = f.adx14 !== null && f.adx14 >= 20;

    if (bullTrend && last.low <= f.ema20 * 1.003 && last.close > f.ema9 && last.close > last.open) {
      const vwapOk = f.vwap === null || last.close >= f.vwap;
      candidates.push({
        strategyId: "TREND_PULLBACK",
        direction: "BUY",
        rawStage: vwapOk && (adxStrong || rvol >= 1.15) ? "CONFIRMED" : "SETUP FORMING",
        triggerLevel: round2(f.ema9),
        entryPrice: round2(last.close),
        stopLoss: round2(Math.min(last.low, f.ema20 - atr * 0.65)),
        structuralInvalidation: `Close below 20-EMA ₹${round2(f.ema20)}`,
        confirmationCondition: `Ordered EMA 9>20>50 pullback to 20-EMA with bullish resumption close > 9-EMA`,
        trailingExitRule: "Trail beneath 20-EMA until T1, then tighten to 9-EMA",
        evidence: [
          `Trend stack aligned: EMA9 (₹${round2(f.ema9)}) > EMA20 (₹${round2(f.ema20)}) > EMA50 (₹${round2(f.ema50)})`,
          adxStrong && f.adx14 ? `ADX(14) confirms trend strength at ${f.adx14.toFixed(1)}` : "Trend pullback tested EMA20 support",
        ],
        opposing: [
          ...(!vwapOk ? ["Trading beneath Session VWAP"] : []),
          ...(f.rsi14 && f.rsi14 > 72 ? [`RSI overheated (${f.rsi14.toFixed(1)})`] : []),
        ],
        hasCloseBeyondLevel: true,
        hasRetestOrCleanClose: true,
        isInvalidated: false,
      });
    } else if (bearTrend && last.high >= f.ema20 * 0.997 && last.close < f.ema9 && last.close < last.open) {
      const vwapOk = f.vwap === null || last.close <= f.vwap;
      candidates.push({
        strategyId: "TREND_PULLBACK",
        direction: "SHORT",
        rawStage: vwapOk && (adxStrong || rvol >= 1.15) ? "CONFIRMED" : "SETUP FORMING",
        triggerLevel: round2(f.ema9),
        entryPrice: round2(last.close),
        stopLoss: round2(Math.max(last.high, f.ema20 + atr * 0.65)),
        structuralInvalidation: `Close above 20-EMA ₹${round2(f.ema20)}`,
        confirmationCondition: `Ordered EMA 9<20<50 rally to 20-EMA rejected with close < 9-EMA`,
        trailingExitRule: "Trail above 20-EMA until T1, then tighten to 9-EMA",
        evidence: [
          `Downtrend stack: EMA9 (₹${round2(f.ema9)}) < EMA20 (₹${round2(f.ema20)}) < EMA50 (₹${round2(f.ema50)})`,
          adxStrong && f.adx14 ? `ADX(14) confirms downtrend at ${f.adx14.toFixed(1)}` : "Pullback rejected at EMA20",
        ],
        opposing: [...(!vwapOk ? ["Trading above Session VWAP"] : [])],
        hasCloseBeyondLevel: true,
        hasRetestOrCleanClose: true,
        isInvalidated: false,
      });
    }
  }

  // 6. Support / Resistance Breakdown / Breakout
  if (f.nearestSupport && last.close < f.nearestSupport && prev.close >= f.nearestSupport) {
    const volOk = rvol >= 1.3;
    const vwapOk = f.vwap === null || last.close < f.vwap;
    candidates.push({
      strategyId: "SR_BREAKDOWN",
      direction: "SHORT",
      rawStage: volOk && vwapOk ? "CONFIRMED" : "BREAKOUT DETECTED",
      triggerLevel: round2(f.nearestSupport),
      entryPrice: round2(last.close),
      stopLoss: round2(f.nearestSupport + atr * 1.1),
      structuralInvalidation: `Reclaim and close above broken support ₹${round2(f.nearestSupport)}`,
      confirmationCondition: `Candle close below swing support ₹${round2(f.nearestSupport)} with RVOL >= 1.3x`,
      trailingExitRule: "Move stop to broken support level after Target 1",
      evidence: [
        `Swing support ₹${round2(f.nearestSupport)} decisively broken`,
        f.macdHistogram !== null && f.macdHistogram < 0 ? "Negative MACD momentum confirms breakdown" : "Price momentum turning down",
      ],
      opposing: [...(!volOk ? [`RVOL ${rvol.toFixed(2)}x below 1.3x threshold`] : [])],
      hasCloseBeyondLevel: true,
      hasRetestOrCleanClose: last.close < last.open,
      isInvalidated: false,
    });
  } else if (f.nearestResistance && last.close > f.nearestResistance && prev.close <= f.nearestResistance) {
    const volOk = rvol >= 1.3;
    const vwapOk = f.vwap === null || last.close > f.vwap;
    candidates.push({
      strategyId: "SR_BREAKDOWN",
      direction: "BUY",
      rawStage: volOk && vwapOk ? "CONFIRMED" : "BREAKOUT DETECTED",
      triggerLevel: round2(f.nearestResistance),
      entryPrice: round2(last.close),
      stopLoss: round2(f.nearestResistance - atr * 1.1),
      structuralInvalidation: `Close back below broken resistance ₹${round2(f.nearestResistance)}`,
      confirmationCondition: `Candle close above swing resistance ₹${round2(f.nearestResistance)} with RVOL >= 1.3x`,
      trailingExitRule: "Move stop to broken resistance level after Target 1",
      evidence: [
        `Swing resistance ₹${round2(f.nearestResistance)} cleared on close`,
        f.macdHistogram !== null && f.macdHistogram > 0 ? "Positive MACD momentum confirms breakout" : "Momentum expanding upward",
      ],
      opposing: [...(!volOk ? [`RVOL ${rvol.toFixed(2)}x below 1.3x threshold`] : [])],
      hasCloseBeyondLevel: true,
      hasRetestOrCleanClose: last.close > last.open,
      isInvalidated: false,
    });
  }

  // 7. Failed Breakout / Bull-Bear Trap & Reversal
  if (f.nearestResistance && (prev.high > f.nearestResistance || last.high > f.nearestResistance)) {
    const sweptHigh = Math.max(prev.high, last.high);
    const snappedBackInside = last.close < f.nearestResistance - atr * 0.15 && last.close < last.open;
    if (snappedBackInside && sweptHigh > f.nearestResistance * 1.001) {
      candidates.push({
        strategyId: "FAILED_BREAKOUT_TRAP",
        direction: "SHORT",
        rawStage: rvol >= 1.25 ? "CONFIRMED" : "BREAKOUT DETECTED",
        triggerLevel: round2(f.nearestResistance),
        entryPrice: round2(last.close),
        stopLoss: round2(sweptHigh + atr * 0.25),
        structuralInvalidation: `New high above trap sweep ₹${round2(sweptHigh)}`,
        confirmationCondition: `Bull-trap sweep above ₹${round2(f.nearestResistance)} followed by strong reversal close inside range`,
        trailingExitRule: "Take 50% at VWAP/Target 1, trail stop above reversal bar high",
        evidence: [
          `Bull trap detected: swept ₹${round2(sweptHigh)} above resistance ₹${round2(f.nearestResistance)} and failed`,
          `Reversal candle closed weak at ₹${round2(last.close)}`,
        ],
        opposing: [
          ...(rvol < 1.25 ? [`Reversal volume (${rvol.toFixed(2)}x) moderate`] : []),
          ...(f.vwap !== null && last.close > f.vwap ? ["Still above Session VWAP — watch VWAP as first obstacle"] : []),
        ],
        hasCloseBeyondLevel: true,
        hasRetestOrCleanClose: true,
        isInvalidated: false,
      });
    }
  }

  if (f.nearestSupport && (prev.low < f.nearestSupport || last.low < f.nearestSupport)) {
    const sweptLow = Math.min(prev.low, last.low);
    const snappedBackInside = last.close > f.nearestSupport + atr * 0.15 && last.close > last.open;
    if (snappedBackInside && sweptLow < f.nearestSupport * 0.999) {
      candidates.push({
        strategyId: "FAILED_BREAKOUT_TRAP",
        direction: "BUY",
        rawStage: rvol >= 1.25 ? "CONFIRMED" : "BREAKOUT DETECTED",
        triggerLevel: round2(f.nearestSupport),
        entryPrice: round2(last.close),
        stopLoss: round2(sweptLow - atr * 0.25),
        structuralInvalidation: `New low below trap sweep ₹${round2(sweptLow)}`,
        confirmationCondition: `Bear-trap sweep below ₹${round2(f.nearestSupport)} followed by bullish close back inside range`,
        trailingExitRule: "Take 50% at VWAP/Target 1, trail stop below reversal bar low",
        evidence: [
          `Bear trap detected: swept ₹${round2(sweptLow)} below support ₹${round2(f.nearestSupport)} and reclaimed`,
          `Strong bullish rejection bar closed at ₹${round2(last.close)}`,
        ],
        opposing: [
          ...(rvol < 1.25 ? [`Reversal volume (${rvol.toFixed(2)}x) moderate`] : []),
          ...(f.vwap !== null && last.close < f.vwap ? ["Still below Session VWAP — watch VWAP overhead"] : []),
        ],
        hasCloseBeyondLevel: true,
        hasRetestOrCleanClose: true,
        isInvalidated: false,
      });
    }
  }

  return candidates;
}

/**
 * Full pipeline: validates candles, runs all 7 strategies, checks overextension,
 * applies the Risk Gatekeeper, computes mutually exclusive statistical probabilities,
 * ranks valid signals, and caps output at max 3 BUY and 3 SHORT candidates.
 */
export function runIntradayScanner(
  symbols: SymbolScanInput[],
  marketContext: MarketContextSnapshot,
  riskConfig: RiskConfig = DEFAULT_RISK_CONFIG,
  accountState?: AccountRiskState,
  disabledStrategyIds: StrategyId[] = []
): IntradayScanOutput {
  const nowMsRef = symbols[0]?.nowMs ?? Date.now();
  const nowIso = new Date(nowMsRef).toISOString();
  const allSignals: IntradayTradeSignal[] = [];
  const disabledSet = new Set<StrategyId>(disabledStrategyIds);
  let staleSymbolsSkipped = 0;

  // Phase 4: Build or reuse multi-factor Regime Engine (VIX + Breadth + Nifty ADX) & Event Calendar
  const regimeAssessment: RegimeAssessment =
    marketContext.regimeAssessment ??
    evaluateMarketRegime({
      niftyCandles: [],
      vixLevel: marketContext.vixLevel,
      breadthAdvancers: marketContext.breadthAdvancers,
      breadthDecliners: marketContext.breadthDecliners,
    });

  const marketEventCalendar: EventCalendarAssessment =
    marketContext.eventCalendar ??
    evaluateIndianEventCalendar({
      nowMs: nowMsRef,
    });

  if (!symbols || symbols.length === 0) {
    return {
      generatedAt: nowIso,
      decision: "INSUFFICIENT DATA",
      reason: "No verified OHLCV symbol feeds were provided to the intraday scanner.",
      buyCandidates: [],
      shortCandidates: [],
      radarSignals: [],
      rejectedCandidates: [],
      regimeAssessment,
      eventCalendar: marketEventCalendar,
      totalSymbolsScanned: 0,
      staleSymbolsSkipped: 0,
      marketContext: { ...marketContext, regimeAssessment, eventCalendar: marketEventCalendar },
      autoDisabledStrategies: Array.from(disabledSet),
    };
  }

  for (const symInput of symbols) {
    const { candles, features } = extractIntradayFeatures(symInput);

    if (features.isStale) {
      staleSymbolsSkipped++;
    }

    if (candles.length < 16 || !features.atr14 || features.atr14 <= 0) {
      continue;
    }

    const atr = features.atr14;
    const rawCandidates = evaluateStrategiesForSymbol(candles, features, marketContext);

    // Derive real stock % return if not passed explicitly (using verified prior-day close or session open)
    const derivedStockChangePct =
      typeof symInput.stockChangePct === "number" && Number.isFinite(symInput.stockChangePct)
        ? symInput.stockChangePct
        : features.prevDayClose && features.prevDayClose > 0
          ? ((features.lastPrice - features.prevDayClose) / features.prevDayClose) * 100
          : null;

    const resolvedSectorChangePct =
      typeof symInput.sectorChangePct === "number" && Number.isFinite(symInput.sectorChangePct)
        ? symInput.sectorChangePct
        : typeof marketContext.sectorPerformanceMap?.[symInput.sector] === "number"
          ? marketContext.sectorPerformanceMap[symInput.sector]
          : typeof marketContext.sectorChangePct === "number"
            ? marketContext.sectorChangePct
            : null;

    const relativeStrength = calculateRelativeStrength({
      stockChangePct: derivedStockChangePct,
      niftyChangePct: marketContext.niftyChangePct,
      sectorChangePct: resolvedSectorChangePct,
      sectorName: symInput.sector,
    });
    features.relativeStrength = relativeStrength;

    const rawSymbolCal =
      symInput.newsHeadlines && symInput.newsHeadlines.length > 0
        ? evaluateIndianEventCalendar({
            nowMs: symInput.nowMs ?? nowMsRef,
            symbol: symInput.symbol,
            newsHeadlines: symInput.newsHeadlines,
          })
        : marketEventCalendar;

    const mergedRbiActive = rawSymbolCal.rbiPolicyWindowActive || marketEventCalendar.rbiPolicyWindowActive;
    const mergedRiskLevel: EventCalendarAssessment["riskLevel"] =
      rawSymbolCal.symbolResultsDetected ||
      mergedRbiActive ||
      (rawSymbolCal.isExpiryDay && rawSymbolCal.isMonthlyExpiry)
        ? "HIGH_EVENT_RISK"
        : rawSymbolCal.isExpiryDay
          ? "EXPIRY_VOLATILITY"
          : "CLEAR";

    const symbolEventCalendar: EventCalendarAssessment =
      mergedRbiActive && !rawSymbolCal.rbiPolicyWindowActive
        ? {
            ...rawSymbolCal,
            rbiPolicyWindowActive: true,
            riskLevel: mergedRiskLevel,
            events: [
              ...rawSymbolCal.events,
              ...marketEventCalendar.events.filter((e) => e.type === "RBI_MPC"),
            ],
            summary: marketEventCalendar.summary,
          }
        : rawSymbolCal;

    const fnoOiContext: FnoOiContext =
      symInput.fnoOiContext ?? createUnavailableFnoOiContext(symInput.symbol, false);

    for (const raw of rawCandidates) {
      const isBuy = raw.direction === "BUY";
      const riskPerShare = isBuy ? raw.entryPrice - raw.stopLoss : raw.stopLoss - raw.entryPrice;
      if (riskPerShare <= 0) continue;

      // Enforce Target 1 at >= 1.65R and Target 2 at >= 2.6R (scaled to ATR structure)
      const t1Dist = Math.max(riskPerShare * Math.max(1.65, riskConfig.minRiskReward + 0.1), atr * 1.4);
      const t2Dist = Math.max(riskPerShare * 2.6, t1Dist * 1.55);

      const target1 = round2(isBuy ? raw.entryPrice + t1Dist : raw.entryPrice - t1Dist);
      const target2 = round2(isBuy ? raw.entryPrice + t2Dist : raw.entryPrice - t2Dist);

      // Overextension / anti-chasing check: price moved > 1.5x ATR beyond trigger level
      const extensionAtr = Math.abs(raw.entryPrice - raw.triggerLevel) / atr;
      const isOverextended = extensionAtr > 1.5;

      const sizing = evaluateTradeRisk(
        {
          symbol: symInput.symbol,
          direction: raw.direction,
          entryPrice: raw.entryPrice,
          stopLoss: raw.stopLoss,
          target1,
          target2,
          tradedValueInr: features.sessionTradedValueInr > 0 ? features.sessionTradedValueInr : undefined,
          spreadPct: symInput.spreadPct,
          isDataStale: features.isStale,
          isOverextended,
          isIntraday: true,
          nowMs: symInput.nowMs,
        },
        riskConfig,
        accountState
      );

      const isStrategyAutoDisabled = disabledSet.has(raw.strategyId);

      // Phase 4: Ordered Trade Rejection Engine ("Why no trade?") — default is NO TRADE unless all gates pass
      const rejectionReport = evaluateTradeRejectionGates({
        symbol: symInput.symbol,
        direction: raw.direction,
        strategyId: raw.strategyId,
        rawStage: raw.rawStage,
        isInvalidated: raw.isInvalidated,
        isStale: features.isStale,
        hasCompleteOhlcv: features.hasCompleteOhlcv,
        isStrategyAutoDisabled,
        isOverextended,
        extensionAtr,
        sizing,
        todRvol: features.todRvol,
        relativeStrength,
        regime: regimeAssessment,
        eventCalendar: symbolEventCalendar,
      });

      let finalStage: SignalStage = raw.rawStage;
      if (raw.isInvalidated || isOverextended || isStrategyAutoDisabled) {
        finalStage = "INVALIDATED / EXPIRED";
      } else if (rejectionReport.accepted) {
        finalStage = "ENTRY READY";
      }

      const marketAligned =
        (isBuy && marketContext.niftyChangePct >= -0.25) ||
        (!isBuy && marketContext.niftyChangePct <= 0.25);

      const vwapAligned =
        features.vwap !== null
          ? isBuy
            ? features.lastPrice > features.vwap
            : features.lastPrice < features.vwap
          : false;

      const trendAligned =
        features.vwap !== null ? (vwapAligned ? 1 : -0.6) : 0;

      const regimeAligned =
        regimeAssessment.regime === "HIGH_VOLATILITY_RISK_OFF"
          ? -1
          : (isBuy && regimeAssessment.regime === "TRENDING_BULL") ||
              (!isBuy && regimeAssessment.regime === "TRENDING_BEAR")
            ? 0.9
            : marketAligned
              ? 0.5
              : -0.6;

      // Outcome Probabilities (STRICTLY SEPARATE from Setup Quality Score)
      const probabilities = computeTradeOutcomeProbabilities({
        slDistanceAtr: riskPerShare / atr,
        t1DistanceAtr: t1Dist / atr,
        t2DistanceAtr: t2Dist / atr,
        barsToExpiry: 24,
        historicalWinRate: symInput.historicalWinRate,
        sampleSize: symInput.historicalSampleSize ?? 0,
        trendAlignment: trendAligned,
        relativeVolume: features.todRvol.todRvol ?? features.relativeVolume,
        regimeAlignment: regimeAligned,
        horizonLabel: STRATEGY_META[raw.strategyId].typicalHoldingPeriod,
      });

      // Phase 4: Structural Setup Quality Score (0..100, Grade A-F) — STRICTLY SEPARATE from Probabilities
      const setupQuality = computeSetupQualityScore({
        direction: raw.direction,
        hasCloseBeyondLevel: raw.hasCloseBeyondLevel,
        hasRetestOrCleanClose: raw.hasRetestOrCleanClose,
        vwapAligned,
        todRvol: features.todRvol,
        relativeStrength,
        regime: regimeAssessment,
        eventCalendar: symbolEventCalendar,
        isOverextended,
        isStale: features.isStale,
      });

      const cancelReasons = [
        ...rejectionReport.failedGates.map((g) => `[${g.label}] ${g.reason}`),
        "Cancel if candle closes back beyond structural invalidation level before trigger",
        "Auto-cancel at 15:00 IST (no overnight intraday exposure)",
      ];

      const expiryMs = (symInput.nowMs ?? Date.now()) + 90 * 60 * 1000;
      const breadthRatio =
        regimeAssessment.breadthPct !== null ? Math.round(regimeAssessment.breadthPct) : 50;

      allSignals.push({
        id: `${symInput.symbol}-${raw.strategyId}-${raw.direction}`,
        symbol: symInput.symbol,
        name: symInput.name,
        sector: symInput.sector,
        direction: raw.direction,
        strategyId: raw.strategyId,
        strategyName: STRATEGY_META[raw.strategyId].name,
        stage: finalStage,
        executable: rejectionReport.accepted,
        timestamp: new Date(candles[candles.length - 1].timestamp).toISOString(),
        expiryTimestamp: new Date(expiryMs).toISOString(),
        entryTrigger: raw.entryPrice,
        confirmationCondition: raw.confirmationCondition,
        stopLoss: raw.stopLoss,
        structuralInvalidation: raw.structuralInvalidation,
        target1,
        target2,
        trailingExitRule: raw.trailingExitRule,
        riskRewardT1: sizing.grossRiskRewardT1,
        riskRewardT2: sizing.grossRiskRewardT2,
        estimatedHoldingPeriod: STRATEGY_META[raw.strategyId].typicalHoldingPeriod,
        positionSizing: sizing,
        probabilities,
        setupScore: setupQuality.score,
        setupQuality,
        todRvol: features.todRvol,
        relativeStrength,
        eventCalendar: symbolEventCalendar,
        fnoOiContext,
        rejectionReport,
        dataQuality: features.isStale
          ? "STALE_LOCKED"
          : symInput.dataQuality ?? (symInput.isDelayed ? "DELAYED_EOD_FALLBACK" : "VERIFIED_INTRADAY"),
        sampleSize: symInput.historicalSampleSize ?? 0,
        supportingEvidence: [
          ...raw.evidence,
          ...(features.todRvol.todRvol !== null
            ? [
                `TOD-RVOL ${features.todRvol.todRvol.toFixed(2)}x (${features.todRvol.basis === "TIME_OF_DAY" ? `${features.todRvol.slotLabelIst} across ${features.todRvol.priorSessionsSampled} prior sessions` : "20-bar rolling fallback"})`,
              ]
            : []),
          ...(relativeStrength.status !== "UNAVAILABLE" ? [`RS: ${relativeStrength.summary}`] : []),
        ],
        opposingFactors: [
          ...rejectionReport.failedGates.map((g) => `${g.label}: ${g.reason}`),
          ...raw.opposing,
        ],
        marketSectorAlignment: `Regime ${regimeAssessment.regime} · Nifty ${marketContext.niftyChangePct >= 0 ? "+" : ""}${marketContext.niftyChangePct.toFixed(2)}% · Breadth ${breadthRatio}% adv · ${relativeStrength.summary}`,
        newsCatalystSummary: symInput.newsCatalyst ?? "No verified material corporate catalyst detected in last 24h",
        cancelReasons,
        indicators: {
          vwap: features.vwap ? round2(features.vwap) : null,
          ema9: features.ema9 ? round2(features.ema9) : null,
          ema20: features.ema20 ? round2(features.ema20) : null,
          ema50: features.ema50 ? round2(features.ema50) : null,
          rsi14: features.rsi14 ? round2(features.rsi14) : null,
          atr14: features.atr14 ? round2(features.atr14) : null,
          adx14: features.adx14 ? round2(features.adx14) : null,
          relativeVolume: features.relativeVolume ? round2(features.relativeVolume) : null,
          todRvol: features.todRvol.todRvol,
        },
      });
    }
  }

  // Deduplicate by symbol+direction keeping highest setupScore
  const bestBySymDir = new Map<string, IntradayTradeSignal>();
  for (const sig of allSignals) {
    const key = `${sig.symbol}:${sig.direction}`;
    const existing = bestBySymDir.get(key);
    if (!existing || sig.setupScore > existing.setupScore) {
      bestBySymDir.set(key, sig);
    }
  }
  const uniqueSignals = Array.from(bestBySymDir.values()).sort((a, b) => b.setupScore - a.setupScore);

  // Only signals passing EVERY Phase 4 gate enter the Top 3 BUY / Top 3 SHORT
  const buyCandidates = uniqueSignals
    .filter((s) => s.direction === "BUY" && s.executable)
    .slice(0, 3);
  const shortCandidates = uniqueSignals
    .filter((s) => s.direction === "SHORT" && s.executable)
    .slice(0, 3);

  const selectedIds = new Set([...buyCandidates, ...shortCandidates].map((s) => s.id));
  const radarSignals = uniqueSignals.filter((s) => !selectedIds.has(s.id)).slice(0, 18);

  // Build structured "Why no trade?" audit list for every rejected candidate
  const rejectedCandidates: RejectedCandidateSummary[] = uniqueSignals
    .filter((s) => !s.executable)
    .slice(0, 30)
    .map((s) => ({
      id: s.id,
      symbol: s.symbol,
      name: s.name,
      sector: s.sector,
      direction: s.direction,
      strategyId: s.strategyId,
      strategyName: s.strategyName,
      stage: s.stage,
      entryTrigger: s.entryTrigger,
      stopLoss: s.stopLoss,
      target1: s.target1,
      setupQualityScore: s.setupQuality.score,
      setupQualityGrade: s.setupQuality.grade,
      probTarget1BeforeSL: s.probabilities.probTarget1BeforeSL,
      probabilityStatus: s.probabilities.calibrationStatus,
      todRvol: s.todRvol.todRvol,
      todRvolBasis: s.todRvol.basis,
      vsNiftyPct: s.relativeStrength.vsNiftyPct,
      vsSectorPct: s.relativeStrength.vsSectorPct,
      primaryReason: s.rejectionReport.primaryReason,
      failedGates: s.rejectionReport.failedGates,
      passedGates: s.rejectionReport.passedGates,
    }));

  const allStale = staleSymbolsSkipped === symbols.length;
  let decision: IntradayScanOutput["decision"] = "SIGNALS_AVAILABLE";
  let reason = `${buyCandidates.length} BUY and ${shortCandidates.length} SHORT executable candidates passed all 9 Phase 4 gates across ${symbols.length} scanned symbols.`;

  if (allStale) {
    decision = "INSUFFICIENT DATA";
    reason = "All scanned symbol feeds are stale or outside freshness tolerance — actionable signals disabled.";
  } else if (buyCandidates.length === 0 && shortCandidates.length === 0) {
    decision = "NO TRADE";
    if (regimeAssessment.regime === "HIGH_VOLATILITY_RISK_OFF") {
      reason = `NO TRADE: ${regimeAssessment.strategyGuidance}`;
    } else if (rejectedCandidates.length > 0) {
      reason = `NO TRADE: ${rejectedCandidates.length} candidate setup(s) inspected and blocked by Phase 4 gates (top blocker: ${rejectedCandidates[0].primaryReason}). Inspect 'Why No Trade?' below.`;
    } else {
      reason = "NO TRADE: No valid intraday structural setups detected across scanned symbols. Capital preserved.";
    }
  }

  return {
    generatedAt: nowIso,
    decision,
    reason,
    buyCandidates,
    shortCandidates,
    radarSignals,
    rejectedCandidates,
    regimeAssessment,
    eventCalendar: marketEventCalendar,
    totalSymbolsScanned: symbols.length,
    staleSymbolsSkipped,
    marketContext: { ...marketContext, regimeAssessment, eventCalendar: marketEventCalendar },
    autoDisabledStrategies: Array.from(disabledSet),
  };
}

export interface UniversalStockAnalysisResult {
  symbol: string;
  name: string;
  sector: string;
  generatedAt: string;
  recommendationSeparationNotice: string;
  dataQualityStatus: "VERIFIED" | "STALE_FEED" | "INSUFFICIENT_DATA" | "ILLIQUID";
  flags: Array<"INSUFFICIENT_DATA" | "ILLIQUID" | "STALE_FEED" | "LOW_CONFIDENCE" | "MARKET_CONFLICT">;
  flagDetails: string[];
  features: IntradayFeatureSet;
  marketContext: MarketContextSnapshot;
  overallBias: "BULLISH" | "BEARISH" | "NEUTRAL" | "INSUFFICIENT_DATA";
  overallConfidence: number;
  executableSignals: IntradayTradeSignal[];
  watchingSignals: IntradayTradeSignal[];
  /** Phase 4: Structured "Why no trade?" breakdown for every rejected strategy on this stock */
  rejectedCandidates: RejectedCandidateSummary[];
  /** Phase 4: Relative Strength vs Nifty 50 & Sector */
  relativeStrength: RelativeStrengthResult;
  /** Phase 4: Multi-factor Regime Engine */
  regimeAssessment: RegimeAssessment;
  /** Phase 4: Event Calendar (Expiry / RBI / Verified Results) */
  eventCalendar: EventCalendarAssessment;
  /** Phase 4: Optional F&O OI Context (explicitly "unavailable" when missing — never estimated) */
  fnoOiContext: FnoOiContext;
  allStrategyEvaluations: Array<{
    strategyId: StrategyId;
    strategyName: string;
    shortName: string;
    status: SignalStage | "NO SETUP";
    direction: "BUY" | "SHORT" | "NEUTRAL";
    setupScore: number | null;
    summary: string;
    signal: IntradayTradeSignal | null;
  }>;
}

/**
 * Universal Per-Stock Full Intraday Analysis Engine.
 * Runs the EXACT same validated OHLCV indicators, market/sector context, Risk Gatekeeper,
 * and all 7 intraday strategies for ANY searched/opened NSE stock — never reducing quality
 * outside the Top 3 BUY / Top 3 SHORT recommendation list.
 */
export function analyzeUniversalStock(
  symInput: SymbolScanInput,
  marketContext: MarketContextSnapshot,
  riskConfig: RiskConfig = DEFAULT_RISK_CONFIG,
  accountState: AccountRiskState = {
    realizedPnlToday: 0,
    unrealizedPnlToday: 0,
    openPositions: [],
    consecutiveLossesToday: 0,
  },
  disabledStrategyIds: StrategyId[] = []
): UniversalStockAnalysisResult {
  const nowIso = new Date(symInput.nowMs ?? Date.now()).toISOString();
  const { features } = extractIntradayFeatures(symInput);
  const flags: UniversalStockAnalysisResult["flags"] = [];
  const flagDetails: string[] = [];

  if (features.isStale) {
    flags.push("STALE_FEED");
    flagDetails.push("Intraday candle feed is stale beyond freshness threshold — executable entries locked.");
  }
  if (!features.hasCompleteOhlcv || features.candleCount < 15 || features.atr14 === null) {
    flags.push("INSUFFICIENT_DATA");
    flagDetails.push(`Insufficient verified OHLCV bars (${features.candleCount} valid) for full indicator convergence.`);
  }
  const nonZeroBars = symInput.candles.slice(-15).filter((c) => c.volume > 0).length;
  if (
    nonZeroBars < 4 ||
    (features.sessionTradedValueInr > 0 && features.sessionTradedValueInr < 5_00_00_000)
  ) {
    flags.push("ILLIQUID");
    flagDetails.push(
      nonZeroBars < 4
        ? "Missing or sparse traded volume in recent candles — VWAP/breakout reliability reduced."
        : `Low session traded value (₹${(features.sessionTradedValueInr / 1_00_00_000).toFixed(2)} Cr < ₹5 Cr liquid threshold).`
    );
  }

  // Run the identical 7-strategy engine on this single symbol (honoring Phase 3 auto-disabled strategies)
  const scan = runIntradayScanner([symInput], marketContext, riskConfig, accountState, disabledStrategyIds);
  const allFoundSignals = [...scan.buyCandidates, ...scan.shortCandidates, ...scan.radarSignals];
  const executableSignals = allFoundSignals.filter((s) => s.executable);
  const watchingSignals = allFoundSignals.filter((s) => !s.executable);

  const strategyIds: StrategyId[] = [
    "ORB_15_30",
    "PDHL_BREAKOUT",
    "CONSOLIDATION_VOL_BREAKOUT",
    "VWAP_RECLAIM_REJECTION",
    "TREND_PULLBACK",
    "SR_BREAKDOWN",
    "FAILED_BREAKOUT_TRAP",
  ];

  const allStrategyEvaluations = strategyIds.map((sid) => {
    const matched = allFoundSignals.find((s) => s.strategyId === sid) ?? null;
    if (matched) {
      return {
        strategyId: sid,
        strategyName: STRATEGY_META[sid].name,
        shortName: STRATEGY_META[sid].shortName,
        status: matched.stage as SignalStage | "NO SETUP",
        direction: matched.direction as "BUY" | "SHORT" | "NEUTRAL",
        setupScore: matched.setupScore,
        summary: matched.supportingEvidence[0] ?? matched.confirmationCondition,
        signal: matched,
      };
    }
    return {
      strategyId: sid,
      strategyName: STRATEGY_META[sid].name,
      shortName: STRATEGY_META[sid].shortName,
      status: "NO SETUP" as const,
      direction: "NEUTRAL" as const,
      setupScore: null,
      summary: STRATEGY_META[sid].description,
      signal: null,
    };
  });

  // Compute transparent directional bias from verified features
  let overallBias: UniversalStockAnalysisResult["overallBias"] = "NEUTRAL";
  let overallConfidence = 35;

  if (flags.includes("INSUFFICIENT_DATA") || flags.includes("STALE_FEED")) {
    overallBias = "INSUFFICIENT_DATA";
    overallConfidence = 0;
  } else {
    let bullVotes = 0;
    let bearVotes = 0;
    if (features.vwap !== null) {
      if (features.lastPrice > features.vwap) bullVotes += 2;
      else if (features.lastPrice < features.vwap) bearVotes += 2;
    }
    if (features.ema9 !== null && features.ema20 !== null) {
      if (features.ema9 > features.ema20) bullVotes += 2;
      else if (features.ema9 < features.ema20) bearVotes += 2;
    }
    if (features.rsi14 !== null) {
      if (features.rsi14 >= 56) bullVotes += 1;
      else if (features.rsi14 <= 44) bearVotes += 1;
    }
    if (features.macdHistogram !== null) {
      if (features.macdHistogram > 0) bullVotes += 1;
      else if (features.macdHistogram < 0) bearVotes += 1;
    }

    if (bullVotes >= bearVotes + 2) overallBias = "BULLISH";
    else if (bearVotes >= bullVotes + 2) overallBias = "BEARISH";
    else overallBias = "NEUTRAL";

    const maxSignalScore = allFoundSignals.reduce((m, s) => Math.max(m, s.setupScore), 0);
    overallConfidence = Math.max(
      20,
      Math.min(
        85,
        Math.round(
          35 +
            Math.abs(bullVotes - bearVotes) * 6 +
            (maxSignalScore > 0 ? (maxSignalScore - 40) * 0.35 : 0) +
            ((features.adx14 ?? 0) >= 22 ? 8 : 0) -
            (flags.includes("ILLIQUID") ? 18 : 0)
        )
      )
    );

    if (
      (overallBias === "BULLISH" && marketContext.niftyChangePct < -0.5) ||
      (overallBias === "BEARISH" && marketContext.niftyChangePct > 0.5)
    ) {
      flags.push("MARKET_CONFLICT");
      flagDetails.push(
        `Stock technical bias (${overallBias}) conflicts with broader Nifty direction (${marketContext.niftyChangePct >= 0 ? "+" : ""}${marketContext.niftyChangePct.toFixed(2)}%).`
      );
    }

    if (overallConfidence < 50 || executableSignals.length === 0) {
      flags.push("LOW_CONFIDENCE");
      if (executableSignals.length === 0) {
        flagDetails.push("No strategy currently meets full ENTRY READY + 1.5R risk confirmation.");
      }
    }
  }

  const dataQualityStatus: UniversalStockAnalysisResult["dataQualityStatus"] = flags.includes("STALE_FEED")
    ? "STALE_FEED"
    : flags.includes("INSUFFICIENT_DATA")
      ? "INSUFFICIENT_DATA"
      : flags.includes("ILLIQUID")
        ? "ILLIQUID"
        : "VERIFIED";

  // Compute Phase 4 Relative Strength, Event Calendar & F&O OI context for the stock even when 0 strategy triggers exist
  const derivedStockChangePct =
    typeof symInput.stockChangePct === "number" && Number.isFinite(symInput.stockChangePct)
      ? symInput.stockChangePct
      : features.prevDayClose && features.prevDayClose > 0
        ? ((features.lastPrice - features.prevDayClose) / features.prevDayClose) * 100
        : null;
  const resolvedSectorChangePct =
    typeof symInput.sectorChangePct === "number" && Number.isFinite(symInput.sectorChangePct)
      ? symInput.sectorChangePct
      : typeof marketContext.sectorPerformanceMap?.[symInput.sector] === "number"
        ? marketContext.sectorPerformanceMap[symInput.sector]
        : typeof marketContext.sectorChangePct === "number"
          ? marketContext.sectorChangePct
          : null;
  const relativeStrength = calculateRelativeStrength({
    stockChangePct: derivedStockChangePct,
    niftyChangePct: marketContext.niftyChangePct,
    sectorChangePct: resolvedSectorChangePct,
    sectorName: symInput.sector,
  });
  features.relativeStrength = relativeStrength;

  const symbolEventCalendar =
    symInput.newsHeadlines && symInput.newsHeadlines.length > 0
      ? evaluateIndianEventCalendar({
          nowMs: symInput.nowMs ?? Date.now(),
          symbol: symInput.symbol,
          newsHeadlines: symInput.newsHeadlines,
        })
      : scan.eventCalendar;
  const fnoOiContext =
    symInput.fnoOiContext ?? createUnavailableFnoOiContext(symInput.symbol, false);

  return {
    symbol: symInput.symbol.toUpperCase(),
    name: symInput.name,
    sector: symInput.sector,
    generatedAt: nowIso,
    recommendationSeparationNotice:
      "Universal Stock Analysis runs the full 7-strategy engine on every NSE symbol independently of the Top 3 BUY / Top 3 SHORT recommendation filter.",
    dataQualityStatus,
    flags,
    flagDetails,
    features,
    marketContext: scan.marketContext,
    overallBias,
    overallConfidence,
    executableSignals,
    watchingSignals,
    rejectedCandidates: scan.rejectedCandidates,
    relativeStrength,
    regimeAssessment: scan.regimeAssessment,
    eventCalendar: symbolEventCalendar,
    fnoOiContext,
    allStrategyEvaluations,
  };
}

export const DEFAULT_SCANNER_MIN_PRICE = 25;
export const DEFAULT_SCANNER_MAX_PRICE = 350;

export interface PriceRangeFilter {
  minPrice: number;
  maxPrice: number;
}

/**
 * Strictly filters intraday scanner candidates to stocks whose latest verified
 * close price falls inside [minPrice, maxPrice]. Never admits out-of-range symbols.
 */
export function filterScanInputsByPriceRange(
  inputs: SymbolScanInput[],
  range: PriceRangeFilter
): {
  matched: SymbolScanInput[];
  excludedCount: number;
} {
  const minP = Math.max(0, Number.isFinite(range.minPrice) ? range.minPrice : DEFAULT_SCANNER_MIN_PRICE);
  const maxP = Math.max(minP, Number.isFinite(range.maxPrice) ? range.maxPrice : DEFAULT_SCANNER_MAX_PRICE);

  const matched: SymbolScanInput[] = [];
  let excludedCount = 0;

  for (const item of inputs) {
    const lastCandle = item.candles[item.candles.length - 1];
    const price = lastCandle?.close;
    if (typeof price === "number" && Number.isFinite(price) && price >= minP && price <= maxP) {
      matched.push(item);
    } else {
      excludedCount++;
    }
  }

  return { matched, excludedCount };
}


