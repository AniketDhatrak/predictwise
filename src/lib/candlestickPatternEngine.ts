/**
 * Phase 4 — Quantitative Candlestick & Intraday Structure Pattern Engine
 *
 * Adapted from TA-Lib / Pandas-TA Classic quantitative candle geometry definitions.
 * Strict engineering rules:
 * - 100% deterministic from actual closed OHLCV candles, ATR(14), swing context, and volume.
 * - Full 7-state lifecycle: FORMING | DETECTED | CONFIRMED | RETESTING | FAILED | INVALIDATED | COMPLETED.
 * - NEVER assumes a candlestick pattern by itself creates a valid executable trade signal
 *   (`standaloneTradeAllowed: false` on candlestick-only patterns; requires trend, level & volume confirmation).
 * - Never fabricates historical win rates (strictly UNBACKTESTED when sampleSize === 0).
 */

import {
  type OHLCVCandle,
  analyzeCandleGeometry,
  calculateTrueATR,
  calculateEMA,
  calculateRelativeVolume,
} from "./indicators";

export type PatternLifecycleStage =
  | "FORMING"
  | "DETECTED"
  | "CONFIRMED"
  | "RETESTING"
  | "FAILED"
  | "INVALIDATED"
  | "COMPLETED";

export type PatternCategory = "CANDLESTICK" | "CHART" | "INTRADAY";

export type CandlestickPatternCode =
  | "BULLISH_ENGULFING"
  | "BEARISH_ENGULFING"
  | "HAMMER"
  | "SHOOTING_STAR"
  | "DOJI"
  | "MORNING_STAR"
  | "EVENING_STAR"
  | "BULLISH_MARUBOZU"
  | "BEARISH_MARUBOZU"
  | "PIN_BAR_BULLISH"
  | "PIN_BAR_BEARISH";

export interface QuantitativePatternDetection {
  id: string;
  code: CandlestickPatternCode | string;
  patternName: string;
  category: PatternCategory;
  direction: "BULLISH" | "BEARISH" | "NEUTRAL";
  detectionTimestamp: string;
  formationPeriodBars: number;
  formationStatus: PatternLifecycleStage;
  confidence: number; // 0-100 structural geometry + confirmation confidence (NOT calibrated probability)
  evidence: string[];
  keyLevels: Array<{ label: string; price: number }>;
  confirmationLevel: number;
  invalidationLevel: number;
  entryConditions: string;
  stopLoss: number;
  potentialTargets: { target1: number; target2: number };
  riskReward: number;
  expectedTimeHorizon: string;
  volumeConfirmation: {
    confirmed: boolean;
    relativeVolume: number | null;
    detail: string;
  };
  marketRegimeContext: string;
  historicalPerformance: {
    winRatePct: number | null;
    avgNetR: number | null;
  };
  sampleSize: number;
  reliabilityStatus: "CALIBRATED" | "SAMPLE TOO SMALL" | "UNBACKTESTED";
  /** Candlestick patterns alone NEVER authorize standalone trades without structural confluence */
  standaloneTradeAllowed: boolean;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Evaluates a candlestick pattern's lifecycle stage based on confirmation close,
 * retest behavior, invalidation breach, or target completion across recent bars.
 */
function resolveCandlestickLifecycle(params: {
  direction: "BULLISH" | "BEARISH" | "NEUTRAL";
  confirmationLevel: number;
  invalidationLevel: number;
  target1: number;
  patternBarIdx: number;
  candles: OHLCVCandle[];
  volumeConfirmed: boolean;
}): PatternLifecycleStage {
  const { direction, confirmationLevel, invalidationLevel, target1, patternBarIdx, candles, volumeConfirmed } = params;
  const followBars = candles.slice(patternBarIdx + 1);

  if (direction === "NEUTRAL") {
    return followBars.length === 0 ? "FORMING" : "DETECTED";
  }

  if (followBars.length === 0) {
    // Pattern printed on latest closed bar — never call unconfirmed single bar CONFIRMED without follow-through
    return "DETECTED";
  }

  let confirmed = false;
  let retesting = false;
  for (const bar of followBars) {
    if (direction === "BULLISH") {
      if (bar.close < invalidationLevel) {
        return confirmed ? "FAILED" : "INVALIDATED";
      }
      if (confirmed && bar.high >= target1) {
        return "COMPLETED";
      }
      if (!confirmed && bar.close > confirmationLevel && volumeConfirmed) {
        confirmed = true;
      } else if (confirmed && bar.low <= confirmationLevel * 1.0015 && bar.close >= confirmationLevel) {
        retesting = true;
      }
    } else {
      if (bar.close > invalidationLevel) {
        return confirmed ? "FAILED" : "INVALIDATED";
      }
      if (confirmed && bar.low <= target1) {
        return "COMPLETED";
      }
      if (!confirmed && bar.close < confirmationLevel && volumeConfirmed) {
        confirmed = true;
      } else if (confirmed && bar.high >= confirmationLevel * 0.9985 && bar.close <= confirmationLevel) {
        retesting = true;
      }
    }
  }

  if (retesting) return "RETESTING";
  if (confirmed) return "CONFIRMED";
  return "FORMING";
}

/**
 * Detects quantitative candlestick structures across the last 2 closed bar windows
 * (checking both the latest bar and 1 bar prior so follow-through confirmation/failure can be classified).
 */
export function detectQuantitativeCandlestickPatterns(params: {
  symbol: string;
  candles: OHLCVCandle[];
  marketRegimeLabel?: string;
  historicalStatsByCode?: Record<string, { sampleSize: number; winRatePct: number | null; avgNetR: number | null }>;
}): QuantitativePatternDetection[] {
  const { symbol, candles, marketRegimeLabel = "Unknown", historicalStatsByCode = {} } = params;
  if (candles.length < 18) return [];

  const atr14 = calculateTrueATR(candles, 14);
  if (!atr14 || atr14 <= 0) return [];

  const closes = candles.map((c) => c.close);
  const ema9 = calculateEMA(closes, 9);
  const ema20 = calculateEMA(closes, 20);
  const rvol = calculateRelativeVolume(candles, 20);
  const volConfirmed = rvol !== null && rvol >= 1.25;

  const detected: QuantitativePatternDetection[] = [];
  const seenCodes = new Set<string>();

  // Evaluate both index n-2 (to allow 1-bar confirmation/retest/invalidation check) and n-1 (latest bar)
  const checkIndices = [candles.length - 2, candles.length - 1].filter((idx) => idx >= 3);

  for (const idx of checkIndices) {
    const c = candles[idx];
    const p1 = candles[idx - 1];
    const p2 = candles[idx - 2];

    const g = analyzeCandleGeometry(c, atr14);
    const g1 = analyzeCandleGeometry(p1, atr14);
    const g2 = analyzeCandleGeometry(p2, atr14);

    // Local 5-bar pre-pattern trend slope (strictly prior to pattern bar)
    const preCloseStart = candles[Math.max(0, idx - 5)].close;
    const preMoveAtr = (p1.close - preCloseStart) / atr14;
    const inDowntrend = preMoveAtr <= -0.6 || (ema9 !== null && ema20 !== null && ema9 < ema20);
    const inUptrend = preMoveAtr >= 0.6 || (ema9 !== null && ema20 !== null && ema9 > ema20);

    const pushPattern = (spec: {
      code: CandlestickPatternCode;
      patternName: string;
      direction: "BULLISH" | "BEARISH" | "NEUTRAL";
      formationPeriodBars: number;
      confirmationLevel: number;
      invalidationLevel: number;
      evidence: string[];
      baseConfidence: number;
    }) => {
      if (seenCodes.has(spec.code)) return;
      seenCodes.add(spec.code);

      const riskUnit = Math.max(Math.abs(spec.confirmationLevel - spec.invalidationLevel), atr14 * 0.6);
      const t1 =
        spec.direction === "BULLISH"
          ? r2(spec.confirmationLevel + riskUnit * 1.6)
          : spec.direction === "BEARISH"
            ? r2(Math.max(0.05, spec.confirmationLevel - riskUnit * 1.6))
            : r2(c.close + atr14);
      const t2 =
        spec.direction === "BULLISH"
          ? r2(spec.confirmationLevel + riskUnit * 2.5)
          : spec.direction === "BEARISH"
            ? r2(Math.max(0.05, spec.confirmationLevel - riskUnit * 2.5))
            : r2(Math.max(0.05, c.close - atr14));

      const rr = riskUnit > 0 ? Math.round((Math.abs(t1 - spec.confirmationLevel) / riskUnit) * 100) / 100 : 1.5;

      const stage = resolveCandlestickLifecycle({
        direction: spec.direction,
        confirmationLevel: spec.confirmationLevel,
        invalidationLevel: spec.invalidationLevel,
        target1: t1,
        patternBarIdx: idx,
        candles,
        volumeConfirmed: volConfirmed,
      });

      const stats = historicalStatsByCode[spec.code];
      const sampleSize = stats?.sampleSize ?? 0;
      const reliabilityStatus: QuantitativePatternDetection["reliabilityStatus"] =
        sampleSize >= 30 ? "CALIBRATED" : sampleSize > 0 ? "SAMPLE TOO SMALL" : "UNBACKTESTED";

      const confidence = Math.max(
        30,
        Math.min(
          85,
          Math.round(spec.baseConfidence + (volConfirmed ? 8 : -5) + (stage === "CONFIRMED" ? 6 : 0))
        )
      );

      detected.push({
        id: `cndl-${symbol}-${spec.code}-${c.timestamp}`,
        code: spec.code,
        patternName: spec.patternName,
        category: "CANDLESTICK",
        direction: spec.direction,
        detectionTimestamp: new Date(c.timestamp).toISOString(),
        formationPeriodBars: spec.formationPeriodBars,
        formationStatus: stage,
        confidence,
        evidence: [
          ...spec.evidence,
          "Candlestick pattern requires structural level + trend + volume confirmation (never standalone trade trigger).",
        ],
        keyLevels: [
          { label: "Confirmation", price: r2(spec.confirmationLevel) },
          { label: "Invalidation", price: r2(spec.invalidationLevel) },
          { label: "Target 1", price: t1 },
        ],
        confirmationLevel: r2(spec.confirmationLevel),
        invalidationLevel: r2(spec.invalidationLevel),
        entryConditions:
          spec.direction === "BULLISH"
            ? `5m close above ₹${r2(spec.confirmationLevel)} with RVOL >= 1.25x and VWAP/structure alignment`
            : spec.direction === "BEARISH"
              ? `5m close below ₹${r2(spec.confirmationLevel)} with RVOL >= 1.25x and VWAP/structure alignment`
              : `Wait for directional range break above ₹${r2(c.high)} or below ₹${r2(c.low)}`,
        stopLoss: r2(spec.invalidationLevel),
        potentialTargets: { target1: t1, target2: t2 },
        riskReward: rr,
        expectedTimeHorizon: "15m – 60m intraday",
        volumeConfirmation: {
          confirmed: volConfirmed,
          relativeVolume: rvol !== null ? r2(rvol) : null,
          detail:
            rvol !== null
              ? volConfirmed
                ? `Volume confirmed (${rvol.toFixed(2)}x trailing 20-bar average)`
                : `Light/average volume (${rvol.toFixed(2)}x < 1.25x confirmation threshold)`
              : "Volume baseline unavailable",
        },
        marketRegimeContext: marketRegimeLabel,
        historicalPerformance: {
          winRatePct: stats?.winRatePct ?? null,
          avgNetR: stats?.avgNetR ?? null,
        },
        sampleSize,
        reliabilityStatus,
        standaloneTradeAllowed: false,
      });
    };

    // 1. Bullish Engulfing (after pullback/downtrend, bearish bar engulfed by larger bullish body)
    if (
      inDowntrend &&
      p1.close < p1.open &&
      c.close > c.open &&
      c.open <= p1.close &&
      c.close >= p1.open &&
      g.body > g1.body * 1.05 &&
      g.body >= atr14 * 0.45
    ) {
      pushPattern({
        code: "BULLISH_ENGULFING",
        patternName: "Bullish Engulfing",
        direction: "BULLISH",
        formationPeriodBars: 2,
        confirmationLevel: c.high,
        invalidationLevel: Math.min(c.low, p1.low) - atr14 * 0.15,
        evidence: [
          `Bullish body (${(g.bodyPctOfRange * 100).toFixed(0)}% of range) engulfed prior bearish bar after ${preMoveAtr.toFixed(2)} ATR pullback.`,
        ],
        baseConfidence: 64,
      });
    }

    // 2. Bearish Engulfing
    if (
      inUptrend &&
      p1.close > p1.open &&
      c.close < c.open &&
      c.open >= p1.close &&
      c.close <= p1.open &&
      g.body > g1.body * 1.05 &&
      g.body >= atr14 * 0.45
    ) {
      pushPattern({
        code: "BEARISH_ENGULFING",
        patternName: "Bearish Engulfing",
        direction: "BEARISH",
        formationPeriodBars: 2,
        confirmationLevel: c.low,
        invalidationLevel: Math.max(c.high, p1.high) + atr14 * 0.15,
        evidence: [
          `Bearish body (${(g.bodyPctOfRange * 100).toFixed(0)}% of range) engulfed prior bullish bar after +${preMoveAtr.toFixed(2)} ATR advance.`,
        ],
        baseConfidence: 64,
      });
    }

    // 3. Hammer (downtrend + long lower wick >= 2x body, tiny upper wick <= 18% range)
    if (
      inDowntrend &&
      g.range >= atr14 * 0.55 &&
      g.bodyPctOfRange <= 0.35 &&
      g.lowerWick >= g.body * 2.0 &&
      g.lowerWickPctOfRange >= 0.55 &&
      g.upperWickPctOfRange <= 0.18
    ) {
      pushPattern({
        code: "HAMMER",
        patternName: "Hammer Reversal",
        direction: "BULLISH",
        formationPeriodBars: 1,
        confirmationLevel: c.high,
        invalidationLevel: c.low - atr14 * 0.15,
        evidence: [
          `Lower wick is ${(g.lowerWickPctOfRange * 100).toFixed(0)}% of bar range (rejection of lows after downswing).`,
        ],
        baseConfidence: 60,
      });
    }

    // 4. Shooting Star (uptrend + long upper wick >= 2x body, tiny lower wick <= 18% range)
    if (
      inUptrend &&
      g.range >= atr14 * 0.55 &&
      g.bodyPctOfRange <= 0.35 &&
      g.upperWick >= g.body * 2.0 &&
      g.upperWickPctOfRange >= 0.55 &&
      g.lowerWickPctOfRange <= 0.18
    ) {
      pushPattern({
        code: "SHOOTING_STAR",
        patternName: "Shooting Star Rejection",
        direction: "BEARISH",
        formationPeriodBars: 1,
        confirmationLevel: c.low,
        invalidationLevel: c.high + atr14 * 0.15,
        evidence: [
          `Upper wick is ${(g.upperWickPctOfRange * 100).toFixed(0)}% of bar range (supply rejection after upswing).`,
        ],
        baseConfidence: 60,
      });
    }

    // 5. Doji (indecision: body <= 8% of meaningful range >= 0.4 ATR)
    if (g.range >= atr14 * 0.4 && g.bodyPctOfRange <= 0.08) {
      pushPattern({
        code: "DOJI",
        patternName: "Doji Indecision",
        direction: "NEUTRAL",
        formationPeriodBars: 1,
        confirmationLevel: c.high,
        invalidationLevel: c.low,
        evidence: [
          `Body is only ${(g.bodyPctOfRange * 100).toFixed(1)}% of ${(g.rangeInAtr ?? 0).toFixed(2)}x ATR range — balanced buyer/seller equilibrium.`,
        ],
        baseConfidence: 52,
      });
    }

    // 6. Morning Star (3-bar bullish reversal: large bear -> small indecision -> strong bull closing above p2 midpoint)
    if (
      p2.close < p2.open &&
      g2.body >= atr14 * 0.5 &&
      g1.bodyPctOfRange <= 0.35 &&
      g1.body < g2.body * 0.5 &&
      c.close > c.open &&
      g.body >= atr14 * 0.45 &&
      c.close > (p2.open + p2.close) / 2
    ) {
      pushPattern({
        code: "MORNING_STAR",
        patternName: "Morning Star (3-Bar Reversal)",
        direction: "BULLISH",
        formationPeriodBars: 3,
        confirmationLevel: c.high,
        invalidationLevel: Math.min(p2.low, p1.low, c.low) - atr14 * 0.15,
        evidence: [
          `3-bar bullish reversal closed above bar-1 midpoint (₹${r2((p2.open + p2.close) / 2)}) after small-body pause.`,
        ],
        baseConfidence: 67,
      });
    }

    // 7. Evening Star (3-bar bearish reversal)
    if (
      p2.close > p2.open &&
      g2.body >= atr14 * 0.5 &&
      g1.bodyPctOfRange <= 0.35 &&
      g1.body < g2.body * 0.5 &&
      c.close < c.open &&
      g.body >= atr14 * 0.45 &&
      c.close < (p2.open + p2.close) / 2
    ) {
      pushPattern({
        code: "EVENING_STAR",
        patternName: "Evening Star (3-Bar Reversal)",
        direction: "BEARISH",
        formationPeriodBars: 3,
        confirmationLevel: c.low,
        invalidationLevel: Math.max(p2.high, p1.high, c.high) + atr14 * 0.15,
        evidence: [
          `3-bar bearish reversal closed below bar-1 midpoint (₹${r2((p2.open + p2.close) / 2)}) after exhaustion pause.`,
        ],
        baseConfidence: 67,
      });
    }

    // 8. Bullish / Bearish Marubozu (body >= 85% of range and range >= 0.9 ATR)
    if (g.range >= atr14 * 0.9 && g.bodyPctOfRange >= 0.85) {
      if (c.close > c.open) {
        pushPattern({
          code: "BULLISH_MARUBOZU",
          patternName: "Bullish Marubozu Impulse",
          direction: "BULLISH",
          formationPeriodBars: 1,
          confirmationLevel: c.high,
          invalidationLevel: c.low,
          evidence: [
            `Full-body bullish impulse (${(g.bodyPctOfRange * 100).toFixed(0)}% body, ${(g.rangeInAtr ?? 0).toFixed(2)}x ATR).`,
          ],
          baseConfidence: 63,
        });
      } else if (c.close < c.open) {
        pushPattern({
          code: "BEARISH_MARUBOZU",
          patternName: "Bearish Marubozu Impulse",
          direction: "BEARISH",
          formationPeriodBars: 1,
          confirmationLevel: c.low,
          invalidationLevel: c.high,
          evidence: [
            `Full-body bearish impulse (${(g.bodyPctOfRange * 100).toFixed(0)}% body, ${(g.rangeInAtr ?? 0).toFixed(2)}x ATR).`,
          ],
          baseConfidence: 63,
        });
      }
    }

    // 9. Pin Bars (distinct extreme tail >= 66% of range on expanded >= 0.7 ATR candle, even outside strict hammer/star)
    if (
      !seenCodes.has("HAMMER") &&
      g.range >= atr14 * 0.7 &&
      g.lowerWickPctOfRange >= 0.66 &&
      g.closePositionInRange >= 0.65
    ) {
      pushPattern({
        code: "PIN_BAR_BULLISH",
        patternName: "Bullish Liquidity Pin Bar",
        direction: "BULLISH",
        formationPeriodBars: 1,
        confirmationLevel: c.high,
        invalidationLevel: c.low - atr14 * 0.1,
        evidence: [
          `Extreme lower rejection tail (${(g.lowerWickPctOfRange * 100).toFixed(0)}% of ${(g.rangeInAtr ?? 0).toFixed(2)}x ATR bar) closing in top 35%.`,
        ],
        baseConfidence: 61,
      });
    } else if (
      !seenCodes.has("SHOOTING_STAR") &&
      g.range >= atr14 * 0.7 &&
      g.upperWickPctOfRange >= 0.66 &&
      g.closePositionInRange <= 0.35
    ) {
      pushPattern({
        code: "PIN_BAR_BEARISH",
        patternName: "Bearish Supply Pin Bar",
        direction: "BEARISH",
        formationPeriodBars: 1,
        confirmationLevel: c.low,
        invalidationLevel: c.high + atr14 * 0.1,
        evidence: [
          `Extreme upper rejection tail (${(g.upperWickPctOfRange * 100).toFixed(0)}% of ${(g.rangeInAtr ?? 0).toFixed(2)}x ATR bar) closing in bottom 35%.`,
        ],
        baseConfidence: 61,
      });
    }
  }

  return detected;
}
