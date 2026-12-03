/**
 * Phase 1 — Continuous NSE Scanner Engine (27-Condition Detector + 3-Tier Dynamic Coordinator)
 *
 * Pure, deterministic, unit-testable engine powering PredictWise's continuous NSE stock scanner:
 * 1. `detectIntradayScanSignals`: Detects all 27 Phase 1 intraday scan conditions from closed OHLCV,
 *    VWAP, EMAs, relative volume, opening range, PDH/PDL, S/R levels, relative strength vs Nifty,
 *    sector strength/weakness, volatility expansion, abnormal moves, and live news catalysts.
 * 2. `TieredUniverseCoordinator`: Manages 3-tier dynamic refresh architecture:
 *    - Tier 1 (Top 6–7 active tradable opportunities): highest cadence (default 60s)
 *    - Tier 2 (Potential / emerging candidates, up to 24): medium cadence (default 150s)
 *    - Tier 3 (Broad NSE universe rotating batches): quota-safe sweep (default 360s)
 *    - Dynamic promotion (Tier 3 -> Tier 2 -> Tier 1) and demotion (Tier 1 -> Tier 2/3 or EXCLUDED)
 *      with full audit trail so a fixed list never blocks better intraday discoveries.
 *    - Never fabricates market depth: explicitly marks L2 orderbook as unavailable on free feeds.
 */

import {
  type OHLCVCandle,
  calculateEMA,
  calculateEMASeries,
  calculateSessionVWAP,
  calculateTrueATR,
  calculateRelativeVolume,
  calculateOpeningRange,
  calculateWilderRSI,
  getIstDateKey,
} from "./indicators";
import { detectThirdCandleBreakout } from "./thirdCandleBreakoutEngine";
import type { IntradayTradeSignal, SignalStage } from "./intradayEngine";
import type {
  NseUniverseSymbol,
  StockEligibilityResult,
  EligibilityRejectionCode,
} from "./nseUniverse";

export type ScanConditionCode =
  | "MOMENTUM_BULLISH"
  | "MOMENTUM_BEARISH"
  | "BREAKOUT"
  | "BREAKDOWN"
  | "REVERSAL_SETUP"
  | "TREND_CONTINUATION"
  | "VOLUME_EXPANSION"
  | "UNUSUAL_VOLUME"
  | "PRICE_VOLUME_DIVERGENCE"
  | "VWAP_RECLAIM"
  | "VWAP_BREAKDOWN"
  | "EMA_CROSSOVER_ALIGNMENT"
  | "RANGE_BREAKOUT"
  | "SR_BREAKOUT"
  | "PDH_PDL_BREAKOUT"
  | "OPENING_RANGE_BREAKOUT"
  | "GAP_UP_CONTINUATION"
  | "GAP_DOWN_CONTINUATION"
  | "FAILED_BREAKOUT"
  | "SUPPORT_REVERSAL"
  | "RESISTANCE_REJECTION"
  | "RELATIVE_STRENGTH_MARKET"
  | "RELATIVE_WEAKNESS_MARKET"
  | "SECTOR_STRENGTH"
  | "SECTOR_WEAKNESS"
  | "VOLATILITY_EXPANSION"
  | "ABNORMAL_PRICE_MOVEMENT"
  | "NEWS_DRIVEN_MOMENTUM"
  | "NEWS_DRIVEN_SELLOFF"
  | "THIRD_CANDLE_BREAKOUT"
  | "THIRD_CANDLE_BREAKDOWN";

export interface DetectedScanSignal {
  code: ScanConditionCode;
  label: string;
  direction: "BULLISH" | "BEARISH" | "NEUTRAL";
  strength: number; // 1..100
  evidence: string;
}

export interface ScanSignalDetectionInput {
  symbol: string;
  candles: OHLCVCandle[];
  niftyChangePct?: number | null;
  sectorChangePct?: number | null;
  stockChangePct?: number | null;
  sectorName?: string;
  /** Optional verified news catalysts affecting this symbol */
  newsItems?: Array<{
    headline: string;
    expectedDirection: "BULLISH" | "BEARISH" | "NEUTRAL";
    priority: string;
    materialityScore?: number;
  }>;
}

export interface ScanSignalDetectionResult {
  symbol: string;
  signals: DetectedScanSignal[];
  dominantDirection: "BULLISH" | "BEARISH" | "NEUTRAL";
  compositeActivityScore: number; // 0..100 used for Tier 3 -> Tier 2 -> Tier 1 ranking
  metrics: {
    lastPrice: number;
    changePct: number | null;
    vwap: number | null;
    ema9: number | null;
    ema20: number | null;
    ema50: number | null;
    rsi14: number | null;
    atr14: number | null;
    rvol: number | null;
    vsNiftyPct: number | null;
    vsSectorPct: number | null;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Pure 27-Condition Intraday Scan Signal Detector.
 * Uses strictly closed candles (never fabricates indicators or signals).
 */
export function detectIntradayScanSignals(
  input: ScanSignalDetectionInput
): ScanSignalDetectionResult {
  const symbol = input.symbol.toUpperCase();
  const candles = input.candles ?? [];
  const signals: DetectedScanSignal[] = [];

  if (candles.length < 15) {
    const lastPrice = candles[candles.length - 1]?.close ?? 0;
    return {
      symbol,
      signals: [],
      dominantDirection: "NEUTRAL",
      compositeActivityScore: 0,
      metrics: {
        lastPrice,
        changePct: input.stockChangePct ?? null,
        vwap: null,
        ema9: null,
        ema20: null,
        ema50: null,
        rsi14: null,
        atr14: null,
        rvol: null,
        vsNiftyPct: null,
        vsSectorPct: null,
      },
    };
  }

  const closes = candles.map((c) => c.close);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const prev2 = candles[candles.length - 3];
  const lastPrice = last.close;

  const ema9Series = calculateEMASeries(closes, 9);
  const ema20Series = calculateEMASeries(closes, 20);
  const ema9 = calculateEMA(closes, 9);
  const ema20 = calculateEMA(closes, 20);
  const ema50 = calculateEMA(closes, 50);
  const prevEma9 = ema9Series.length >= 2 ? ema9Series[ema9Series.length - 2] : null;
  const prevEma20 = ema20Series.length >= 2 ? ema20Series[ema20Series.length - 2] : null;
  const rsi14 = calculateWilderRSI(closes, 14);
  const atr14 = calculateTrueATR(candles, 14);
  const vwap = calculateSessionVWAP(candles);
  const rvol = calculateRelativeVolume(candles, 20);
  const orb15 = calculateOpeningRange(candles, 15);

  // Split sessions by IST date
  const lastDay = getIstDateKey(last.timestamp);
  const todayCandles = candles.filter((c) => getIstDateKey(c.timestamp) === lastDay);
  const prevDayCandles = candles.filter((c) => getIstDateKey(c.timestamp) < lastDay);
  const prevSessionDay =
    prevDayCandles.length > 0 ? getIstDateKey(prevDayCandles[prevDayCandles.length - 1].timestamp) : null;
  const priorDayCandles = prevSessionDay
    ? prevDayCandles.filter((c) => getIstDateKey(c.timestamp) === prevSessionDay)
    : [];

  const pdh = priorDayCandles.length > 0 ? Math.max(...priorDayCandles.map((c) => c.high)) : null;
  const pdl = priorDayCandles.length > 0 ? Math.min(...priorDayCandles.map((c) => c.low)) : null;
  const pdc = priorDayCandles.length > 0 ? priorDayCandles[priorDayCandles.length - 1].close : null;

  const derivedChangePct =
    typeof input.stockChangePct === "number" && Number.isFinite(input.stockChangePct)
      ? input.stockChangePct
      : pdc && pdc > 0
        ? ((lastPrice - pdc) / pdc) * 100
        : todayCandles.length >= 2 && todayCandles[0].open > 0
          ? ((lastPrice - todayCandles[0].open) / todayCandles[0].open) * 100
          : null;

  const pushUnique = (sig: DetectedScanSignal) => {
    if (!signals.some((s) => s.code === sig.code)) {
      signals.push(sig);
    }
  };

  // 1 & 2. Momentum (bullish / bearish)
  const threeBarReturnPct =
    candles.length >= 4 && candles[candles.length - 4].close > 0
      ? ((last.close - candles[candles.length - 4].close) / candles[candles.length - 4].close) * 100
      : 0;
  if (threeBarReturnPct >= 0.7 && (rsi14 === null || rsi14 >= 58) && last.close > prev.close) {
    pushUnique({
      code: "MOMENTUM_BULLISH",
      label: "Bullish Momentum",
      direction: "BULLISH",
      strength: clamp(Math.round(55 + threeBarReturnPct * 15), 55, 92),
      evidence: `3-bar upward thrust +${threeBarReturnPct.toFixed(2)}%${rsi14 !== null ? ` (RSI ${rsi14.toFixed(1)})` : ""}`,
    });
  } else if (threeBarReturnPct <= -0.7 && (rsi14 === null || rsi14 <= 42) && last.close < prev.close) {
    pushUnique({
      code: "MOMENTUM_BEARISH",
      label: "Bearish Momentum",
      direction: "BEARISH",
      strength: clamp(Math.round(55 + Math.abs(threeBarReturnPct) * 15), 55, 92),
      evidence: `3-bar downward thrust ${threeBarReturnPct.toFixed(2)}%${rsi14 !== null ? ` (RSI ${rsi14.toFixed(1)})` : ""}`,
    });
  }

  // 3 & 4. Volume expansion & Unusual volume
  if (rvol !== null && rvol >= 2.2) {
    pushUnique({
      code: "UNUSUAL_VOLUME",
      label: "Unusual Volume",
      direction: last.close >= last.open ? "BULLISH" : "BEARISH",
      strength: clamp(Math.round(62 + (rvol - 2.0) * 14), 65, 96),
      evidence: `Relative volume spiked to ${rvol.toFixed(2)}x 20-bar average`,
    });
  } else if (rvol !== null && rvol >= 1.45) {
    pushUnique({
      code: "VOLUME_EXPANSION",
      label: "Volume Expansion",
      direction: last.close >= last.open ? "BULLISH" : "BEARISH",
      strength: clamp(Math.round(52 + (rvol - 1.4) * 20), 52, 82),
      evidence: `Expanding bar volume at ${rvol.toFixed(2)}x 20-bar average`,
    });
  }

  // 5. Price-Volume Divergence (price pushes new 6-bar high/low while volume contracts sharply <0.65x)
  const lookback6 = candles.slice(-7, -1);
  if (lookback6.length >= 5) {
    const priorHigh6 = Math.max(...lookback6.map((c) => c.high));
    const priorLow6 = Math.min(...lookback6.map((c) => c.low));
    const avgPriorVol = lookback6.reduce((s, c) => s + c.volume, 0) / lookback6.length;
    if (avgPriorVol > 0) {
      const volRatio = last.volume / avgPriorVol;
      if (last.high > priorHigh6 && volRatio < 0.62) {
        pushUnique({
          code: "PRICE_VOLUME_DIVERGENCE",
          label: "Price-Vol Divergence",
          direction: "BEARISH",
          strength: 62,
          evidence: `New 6-bar high on fading volume (${(volRatio * 100).toFixed(0)}% of recent avg)`,
        });
      } else if (last.low < priorLow6 && volRatio < 0.62) {
        pushUnique({
          code: "PRICE_VOLUME_DIVERGENCE",
          label: "Price-Vol Divergence",
          direction: "BULLISH",
          strength: 62,
          evidence: `New 6-bar low on drying sell volume (${(volRatio * 100).toFixed(0)}% of recent avg)`,
        });
      }
    }
  }

  // 6 & 7. VWAP Reclaim / VWAP Breakdown
  if (vwap !== null) {
    if (prev.close <= vwap && last.close > vwap && last.close > last.open) {
      pushUnique({
        code: "VWAP_RECLAIM",
        label: "VWAP Reclaim",
        direction: "BULLISH",
        strength: clamp(Math.round(68 + (rvol && rvol > 1.2 ? 12 : 0)), 68, 90),
        evidence: `Closed above session VWAP ₹${vwap.toFixed(2)} after trading below it`,
      });
    } else if (prev.close >= vwap && last.close < vwap && last.close < last.open) {
      pushUnique({
        code: "VWAP_BREAKDOWN",
        label: "VWAP Breakdown",
        direction: "BEARISH",
        strength: clamp(Math.round(68 + (rvol && rvol > 1.2 ? 12 : 0)), 68, 90),
        evidence: `Closed below session VWAP ₹${vwap.toFixed(2)} from above`,
      });
    }
  }

  // 8. EMA Crossover / Trend Alignment
  if (ema9 !== null && ema20 !== null) {
    const bullCross = prevEma9 !== null && prevEma20 !== null && prevEma9 <= prevEma20 && ema9 > ema20;
    const bearCross = prevEma9 !== null && prevEma20 !== null && prevEma9 >= prevEma20 && ema9 < ema20;
    const bullAligned = ema50 !== null && ema9 > ema20 && ema20 > ema50 && lastPrice > ema9;
    const bearAligned = ema50 !== null && ema9 < ema20 && ema20 < ema50 && lastPrice < ema9;

    if (bullCross || bullAligned) {
      pushUnique({
        code: "EMA_CROSSOVER_ALIGNMENT",
        label: bullCross ? "EMA 9/20 Bull Cross" : "EMA Bull Alignment",
        direction: "BULLISH",
        strength: bullCross ? 76 : 64,
        evidence: bullCross
          ? `EMA9 (₹${ema9.toFixed(2)}) crossed above EMA20 (₹${ema20.toFixed(2)})`
          : `Ordered bullish stack EMA9 > EMA20 > EMA50`,
      });
    } else if (bearCross || bearAligned) {
      pushUnique({
        code: "EMA_CROSSOVER_ALIGNMENT",
        label: bearCross ? "EMA 9/20 Bear Cross" : "EMA Bear Alignment",
        direction: "BEARISH",
        strength: bearCross ? 76 : 64,
        evidence: bearCross
          ? `EMA9 (₹${ema9.toFixed(2)}) crossed below EMA20 (₹${ema20.toFixed(2)})`
          : `Ordered bearish stack EMA9 < EMA20 < EMA50`,
      });
    }

    // 9. Trend Continuation (pullback near EMA20 then resuming trend)
    if (ema50 !== null && atr14 !== null && atr14 > 0) {
      if (
        ema9 > ema20 &&
        ema20 > ema50 &&
        Math.abs(prev.low - ema20) <= atr14 * 0.9 &&
        last.close > prev.high
      ) {
        pushUnique({
          code: "TREND_CONTINUATION",
          label: "Trend Continuation",
          direction: "BULLISH",
          strength: 74,
          evidence: `Pulled back to EMA20 value zone and resumed above prior bar high ₹${prev.high.toFixed(2)}`,
        });
      } else if (
        ema9 < ema20 &&
        ema20 < ema50 &&
        Math.abs(prev.high - ema20) <= atr14 * 0.9 &&
        last.close < prev.low
      ) {
        pushUnique({
          code: "TREND_CONTINUATION",
          label: "Trend Continuation",
          direction: "BEARISH",
          strength: 74,
          evidence: `Pulled back to EMA20 resistance and resumed below prior bar low ₹${prev.low.toFixed(2)}`,
        });
      }
    }
  }

  // 10, 11, 12, 13. Range Breakout / S/R Breakout / General Breakout & Breakdown
  const boxSlice = candles.slice(-16, -1);
  if (boxSlice.length >= 10) {
    const boxHigh = Math.max(...boxSlice.map((c) => c.high));
    const boxLow = Math.min(...boxSlice.map((c) => c.low));
    const boxWidthPct = boxLow > 0 ? ((boxHigh - boxLow) / boxLow) * 100 : 0;

    if (last.close > boxHigh && prev.close <= boxHigh) {
      pushUnique({
        code: "BREAKOUT",
        label: "Breakout",
        direction: "BULLISH",
        strength: clamp(Math.round(70 + (rvol && rvol >= 1.4 ? 14 : 0)), 70, 92),
        evidence: `Closed above 15-bar ceiling ₹${boxHigh.toFixed(2)}`,
      });
      if (boxWidthPct <= 2.2) {
        pushUnique({
          code: "RANGE_BREAKOUT",
          label: "Range Breakout",
          direction: "BULLISH",
          strength: 78,
          evidence: `Compressed ${boxWidthPct.toFixed(2)}% box broke upward above ₹${boxHigh.toFixed(2)}`,
        });
      }
      pushUnique({
        code: "SR_BREAKOUT",
        label: "Resistance Breakout",
        direction: "BULLISH",
        strength: 74,
        evidence: `Broke multi-bar resistance zone ₹${boxHigh.toFixed(2)}`,
      });
    } else if (last.close < boxLow && prev.close >= boxLow) {
      pushUnique({
        code: "BREAKDOWN",
        label: "Breakdown",
        direction: "BEARISH",
        strength: clamp(Math.round(70 + (rvol && rvol >= 1.4 ? 14 : 0)), 70, 92),
        evidence: `Closed below 15-bar floor ₹${boxLow.toFixed(2)}`,
      });
      if (boxWidthPct <= 2.2) {
        pushUnique({
          code: "RANGE_BREAKOUT",
          label: "Range Breakdown",
          direction: "BEARISH",
          strength: 78,
          evidence: `Compressed ${boxWidthPct.toFixed(2)}% box broke downward below ₹${boxLow.toFixed(2)}`,
        });
      }
      pushUnique({
        code: "SR_BREAKOUT",
        label: "Support Breakdown",
        direction: "BEARISH",
        strength: 74,
        evidence: `Broke multi-bar support floor ₹${boxLow.toFixed(2)}`,
      });
    }

    // 14 & 15. Failed Breakout + Reversal from Major Support / Rejection from Resistance
    const lastRange = Math.max(0.0001, last.high - last.low);
    const upperWickRatio = (last.high - Math.max(last.open, last.close)) / lastRange;
    const lowerWickRatio = (Math.min(last.open, last.close) - last.low) / lastRange;

    if (last.high > boxHigh && last.close < boxHigh && last.close < last.open) {
      pushUnique({
        code: "FAILED_BREAKOUT",
        label: "Failed Breakout (Bull Trap)",
        direction: "BEARISH",
        strength: 76,
        evidence: `Swept above ₹${boxHigh.toFixed(2)} then closed back inside range at ₹${last.close.toFixed(2)}`,
      });
      pushUnique({
        code: "REVERSAL_SETUP",
        label: "Reversal Setup",
        direction: "BEARISH",
        strength: 70,
        evidence: `Liquidity sweep & reversal back inside range`,
      });
    } else if (last.low < boxLow && last.close > boxLow && last.close > last.open) {
      pushUnique({
        code: "FAILED_BREAKOUT",
        label: "Failed Breakdown (Bear Trap)",
        direction: "BULLISH",
        strength: 76,
        evidence: `Swept below ₹${boxLow.toFixed(2)} then reclaimed inside range at ₹${last.close.toFixed(2)}`,
      });
      pushUnique({
        code: "REVERSAL_SETUP",
        label: "Reversal Setup",
        direction: "BULLISH",
        strength: 70,
        evidence: `Downside sweep reclaimed with bullish close`,
      });
    }

    // Major Support Reversal / Resistance Rejection
    const supportTolerance = atr14 ? atr14 * 0.65 : lastPrice * 0.004;
    if (
      Math.abs(last.low - boxLow) <= supportTolerance &&
      lowerWickRatio >= 0.35 &&
      last.close > last.open
    ) {
      pushUnique({
        code: "SUPPORT_REVERSAL",
        label: "Support Reversal",
        direction: "BULLISH",
        strength: 72,
        evidence: `Rejected lows near support ₹${boxLow.toFixed(2)} with ${(lowerWickRatio * 100).toFixed(0)}% lower buying wick`,
      });
      pushUnique({
        code: "REVERSAL_SETUP",
        label: "Reversal Setup",
        direction: "BULLISH",
        strength: 68,
        evidence: `Bullish rejection off major intraday support ₹${boxLow.toFixed(2)}`,
      });
    }
    if (
      Math.abs(last.high - boxHigh) <= supportTolerance &&
      upperWickRatio >= 0.35 &&
      last.close < last.open
    ) {
      pushUnique({
        code: "RESISTANCE_REJECTION",
        label: "Resistance Rejection",
        direction: "BEARISH",
        strength: 72,
        evidence: `Rejected highs near resistance ₹${boxHigh.toFixed(2)} with ${(upperWickRatio * 100).toFixed(0)}% upper supply wick`,
      });
      pushUnique({
        code: "REVERSAL_SETUP",
        label: "Reversal Setup",
        direction: "BEARISH",
        strength: 68,
        evidence: `Bearish rejection off major intraday resistance ₹${boxHigh.toFixed(2)}`,
      });
    }
  }

  // 16. Previous Day High / Low Breakout
  if (pdh !== null && last.close > pdh && prev.close <= pdh) {
    pushUnique({
      code: "PDH_PDL_BREAKOUT",
      label: "PDH Breakout",
      direction: "BULLISH",
      strength: 80,
      evidence: `Closed decisively above previous day high ₹${pdh.toFixed(2)}`,
    });
  } else if (pdl !== null && last.close < pdl && prev.close >= pdl) {
    pushUnique({
      code: "PDH_PDL_BREAKOUT",
      label: "PDL Breakdown",
      direction: "BEARISH",
      strength: 80,
      evidence: `Closed decisively below previous day low ₹${pdl.toFixed(2)}`,
    });
  }

  // 17. Opening Range Breakout
  if (orb15 && orb15.isComplete) {
    if (last.close > orb15.high && prev.close <= orb15.high) {
      pushUnique({
        code: "OPENING_RANGE_BREAKOUT",
        label: "ORB Breakout",
        direction: "BULLISH",
        strength: 80,
        evidence: `Broke 15m opening range high ₹${orb15.high.toFixed(2)}`,
      });
    } else if (last.close < orb15.low && prev.close >= orb15.low) {
      pushUnique({
        code: "OPENING_RANGE_BREAKOUT",
        label: "ORB Breakdown",
        direction: "BEARISH",
        strength: 80,
        evidence: `Broke 15m opening range low ₹${orb15.low.toFixed(2)}`,
      });
    }
  }

  // 18 & 19. Gap-Up / Gap-Down Continuation
  if (pdc !== null && pdc > 0 && todayCandles.length >= 2) {
    const firstBar = todayCandles[0];
    const gapPct = ((firstBar.open - pdc) / pdc) * 100;
    if (gapPct >= 0.8 && last.close > firstBar.open && (vwap === null || last.close >= vwap)) {
      pushUnique({
        code: "GAP_UP_CONTINUATION",
        label: "Gap-Up Continuation",
        direction: "BULLISH",
        strength: clamp(Math.round(66 + gapPct * 6), 66, 90),
        evidence: `Opened +${gapPct.toFixed(2)}% gap-up and holding above open ₹${firstBar.open.toFixed(2)}`,
      });
    } else if (gapPct <= -0.8 && last.close < firstBar.open && (vwap === null || last.close <= vwap)) {
      pushUnique({
        code: "GAP_DOWN_CONTINUATION",
        label: "Gap-Down Continuation",
        direction: "BEARISH",
        strength: clamp(Math.round(66 + Math.abs(gapPct) * 6), 66, 90),
        evidence: `Opened ${gapPct.toFixed(2)}% gap-down and extending below open ₹${firstBar.open.toFixed(2)}`,
      });
    }
  }

  // 20 & 21. Relative Strength / Weakness against Nifty 50
  const vsNiftyPct =
    derivedChangePct !== null &&
    typeof input.niftyChangePct === "number" &&
    Number.isFinite(input.niftyChangePct)
      ? Math.round((derivedChangePct - input.niftyChangePct) * 100) / 100
      : null;

  if (vsNiftyPct !== null && vsNiftyPct >= 1.0) {
    pushUnique({
      code: "RELATIVE_STRENGTH_MARKET",
      label: "RS vs Nifty",
      direction: "BULLISH",
      strength: clamp(Math.round(60 + vsNiftyPct * 8), 60, 90),
      evidence: `Outperforming Nifty 50 by +${vsNiftyPct.toFixed(2)}%`,
    });
  } else if (vsNiftyPct !== null && vsNiftyPct <= -1.0) {
    pushUnique({
      code: "RELATIVE_WEAKNESS_MARKET",
      label: "RW vs Nifty",
      direction: "BEARISH",
      strength: clamp(Math.round(60 + Math.abs(vsNiftyPct) * 8), 60, 90),
      evidence: `Underperforming Nifty 50 by ${vsNiftyPct.toFixed(2)}%`,
    });
  }

  // 22 & 23. Sector Strength / Sector Weakness
  const vsSectorPct =
    derivedChangePct !== null &&
    typeof input.sectorChangePct === "number" &&
    Number.isFinite(input.sectorChangePct)
      ? Math.round((derivedChangePct - input.sectorChangePct) * 100) / 100
      : null;

  if (typeof input.sectorChangePct === "number" && Number.isFinite(input.sectorChangePct)) {
    if (input.sectorChangePct >= 0.75) {
      pushUnique({
        code: "SECTOR_STRENGTH",
        label: "Sector Strength",
        direction: "BULLISH",
        strength: clamp(Math.round(56 + input.sectorChangePct * 10), 56, 85),
        evidence: `${input.sectorName ?? "Sector"} advancing +${input.sectorChangePct.toFixed(2)}%`,
      });
    } else if (input.sectorChangePct <= -0.75) {
      pushUnique({
        code: "SECTOR_WEAKNESS",
        label: "Sector Weakness",
        direction: "BEARISH",
        strength: clamp(Math.round(56 + Math.abs(input.sectorChangePct) * 10), 56, 85),
        evidence: `${input.sectorName ?? "Sector"} declining ${input.sectorChangePct.toFixed(2)}%`,
      });
    }
  }

  // 24 & 25. Intraday Volatility Expansion & Abnormal Price Movement
  // Compare against prior closed intraday bar ranges (excluding overnight gaps and the latest bar itself)
  const priorRangeSlice = candles.slice(-16, -1);
  const priorAvgBarRange =
    priorRangeSlice.length >= 5
      ? priorRangeSlice.reduce((sum, c) => sum + Math.max(0, c.high - c.low), 0) /
        priorRangeSlice.length
      : atr14;
  const baselineVol =
    priorAvgBarRange !== null && priorAvgBarRange > 0
      ? priorAvgBarRange
      : atr14;

  if (baselineVol !== null && baselineVol > 0) {
    const lastBarRange = last.high - last.low;
    const recent3AvgRange =
      ((last.high - last.low) + (prev.high - prev.low) + (prev2.high - prev2.low)) / 3;
    if (recent3AvgRange >= baselineVol * 1.45) {
      pushUnique({
        code: "VOLATILITY_EXPANSION",
        label: "Volatility Expansion",
        direction: last.close >= last.open ? "BULLISH" : "BEARISH",
        strength: clamp(Math.round(58 + (recent3AvgRange / baselineVol) * 12), 58, 88),
        evidence: `3-bar range expanded to ${(recent3AvgRange / baselineVol).toFixed(2)}x baseline range`,
      });
    }
    const barBody = Math.abs(last.close - last.open);
    if (lastBarRange >= baselineVol * 2.4 || barBody >= baselineVol * 2.1) {
      pushUnique({
        code: "ABNORMAL_PRICE_MOVEMENT",
        label: "Abnormal Price Move",
        direction: last.close >= last.open ? "BULLISH" : "BEARISH",
        strength: 82,
        evidence: `Single-bar expansion ${(lastBarRange / baselineVol).toFixed(2)}x baseline intraday bar range`,
      });
    }
  }

  // 26 & 27. News-Driven Momentum / News-Driven Selloff
  if (input.newsItems && input.newsItems.length > 0) {
    const topNews = input.newsItems[0];
    const dir = topNews.expectedDirection;
    if (dir === "BULLISH" && (derivedChangePct === null || derivedChangePct >= 0.25)) {
      pushUnique({
        code: "NEWS_DRIVEN_MOMENTUM",
        label: "News Momentum",
        direction: "BULLISH",
        strength: clamp(Math.round(68 + (topNews.materialityScore ?? 6) * 2.5), 70, 95),
        evidence: `[${topNews.priority}] ${topNews.headline.slice(0, 88)}`,
      });
    } else if (dir === "BEARISH" && (derivedChangePct === null || derivedChangePct <= -0.25)) {
      pushUnique({
        code: "NEWS_DRIVEN_SELLOFF",
        label: "News Selloff",
        direction: "BEARISH",
        strength: clamp(Math.round(68 + (topNews.materialityScore ?? 6) * 2.5), 70, 95),
        evidence: `[${topNews.priority}] ${topNews.headline.slice(0, 88)}`,
      });
    }
  }

  // 28. 3rd-Candle Breakout / Breakdown detection (Opening 3rd-Candle & Rolling 3rd-Candle)
  const thirdCandle = detectThirdCandleBreakout({
    symbol,
    sector: input.sectorName,
    timeframe: "5m",
    candles,
  });
  if (
    thirdCandle.activeSetup &&
    thirdCandle.activeSetup.detected &&
    thirdCandle.activeSetup.barsAgo <= 2 &&
    (thirdCandle.activeSetup.direction === "BULLISH" || thirdCandle.activeSetup.direction === "BEARISH")
  ) {
    const setup3 = thirdCandle.activeSetup;
    const thirdCandleLabel =
      setup3.mode === "CONSECUTIVE_3_CANDLE"
        ? setup3.direction === "BULLISH"
          ? "3-Candle Consecutive Breakout"
          : "3-Candle Consecutive Breakdown"
        : setup3.mode === "OPENING_3RD_CANDLE"
          ? setup3.direction === "BULLISH"
            ? "Opening 3rd-Candle Breakout"
            : "Opening 3rd-Candle Breakdown"
          : setup3.direction === "BULLISH"
            ? "3rd-Candle Breakout"
            : "3rd-Candle Breakdown";
    pushUnique({
      code: setup3.direction === "BULLISH" ? "THIRD_CANDLE_BREAKOUT" : "THIRD_CANDLE_BREAKDOWN",
      label: thirdCandleLabel,
      direction: setup3.direction,
      strength: clamp(setup3.qualityScore, 45, 96),
      evidence: setup3.evidenceSummary,
    });
  }

  // Sort strongest signals first
  signals.sort((a, b) => b.strength - a.strength);

  let bullScore = 0;
  let bearScore = 0;
  for (const s of signals) {
    if (s.direction === "BULLISH") bullScore += s.strength;
    else if (s.direction === "BEARISH") bearScore += s.strength;
  }

  const dominantDirection: "BULLISH" | "BEARISH" | "NEUTRAL" =
    bullScore > bearScore + 25
      ? "BULLISH"
      : bearScore > bullScore + 25
        ? "BEARISH"
        : "NEUTRAL";

  const top3Mean =
    signals.length > 0
      ? signals.slice(0, 3).reduce((acc, s) => acc + s.strength, 0) / Math.min(3, signals.length)
      : 0;
  const breadthBonus = Math.min(18, Math.max(0, signals.length - 1) * 4);
  const compositeActivityScore = clamp(Math.round(top3Mean * 0.82 + breadthBonus), 0, 100);

  return {
    symbol,
    signals,
    dominantDirection,
    compositeActivityScore,
    metrics: {
      lastPrice,
      changePct: derivedChangePct !== null ? Math.round(derivedChangePct * 100) / 100 : null,
      vwap: vwap !== null ? Math.round(vwap * 100) / 100 : null,
      ema9: ema9 !== null ? Math.round(ema9 * 100) / 100 : null,
      ema20: ema20 !== null ? Math.round(ema20 * 100) / 100 : null,
      ema50: ema50 !== null ? Math.round(ema50 * 100) / 100 : null,
      rsi14: rsi14 !== null ? Math.round(rsi14 * 100) / 100 : null,
      atr14: atr14 !== null ? Math.round(atr14 * 100) / 100 : null,
      rvol: rvol !== null ? Math.round(rvol * 100) / 100 : null,
      vsNiftyPct,
      vsSectorPct,
    },
  };
}

// ============================================================================
// 3-TIER DYNAMIC REFRESH & PROMOTION / DEMOTION COORDINATOR
// ============================================================================

export type ScannerTier = 1 | 2 | 3 | "EXCLUDED";

export interface TierConfig {
  tier1MaxSymbols: number; // Default 7 (Top 6–7 selected tradable opportunities)
  tier2MaxSymbols: number; // Default 24 (Potential / emerging candidates)
  tier1RefreshIntervalMs: number; // Default 60s
  tier2RefreshIntervalMs: number; // Default 150s (2.5m)
  tier3RefreshIntervalMs: number; // Default 360s (6m rotating broad sweep)
  tier1MinScore: number; // Minimum tradability score to qualify for Tier 1
  tier2MinScore: number; // Minimum activity/setup score to qualify for Tier 2
}

export const DEFAULT_TIER_CONFIG: TierConfig = {
  tier1MaxSymbols: 7,
  tier2MaxSymbols: 24,
  tier1RefreshIntervalMs: 60_000,
  tier2RefreshIntervalMs: 150_000,
  tier3RefreshIntervalMs: 360_000,
  tier1MinScore: 58,
  tier2MinScore: 34,
};

export interface TieredSymbolRecord {
  symbol: string;
  name: string;
  sector: string;
  source: NseUniverseSymbol["source"];
  tier: ScannerTier;
  lastRefreshedAtMs: number | null;
  lastRefreshedAt: string | null;
  lastPrice: number | null;
  changePct: number | null;
  rvol: number | null;
  vwap: number | null;
  vsNiftyPct: number | null;
  vsSectorPct: number | null;
  tradabilityScore: number; // 0..100
  eligibility: StockEligibilityResult | null;
  detectedSignals: DetectedScanSignal[];
  dominantDirection: "BULLISH" | "BEARISH" | "NEUTRAL";
  activeStrategyStage: SignalStage | "NO SETUP";
  activeStrategyName: string | null;
  executable: boolean;
  newsCatalyst: string | null;
  /** Honest L2 orderbook status — never fabricated on free feeds */
  marketDepthStatus: "UNAVAILABLE_FREE_FEED";
}

export interface TierTransitionEvent {
  id: string;
  timestamp: string;
  symbol: string;
  fromTier: ScannerTier;
  toTier: ScannerTier;
  action: "PROMOTED" | "DEMOTED" | "EXCLUDED" | "REINSTATED";
  reason: string;
  tradabilityScore: number;
}

export interface SymbolEvaluationObservation {
  symbol: string;
  nowMs: number;
  eligibility: StockEligibilityResult;
  scanResult: ScanSignalDetectionResult;
  bestSignal?: IntradayTradeSignal | null;
  newsCatalyst?: string | null;
}

export interface ContinuousScannerStatusSnapshot {
  tierConfig: TierConfig;
  universeCounts: {
    total: number;
    eligible: number;
    deprioritized: number;
    excluded: number;
    unscannedYet: number;
    dynamicDiscoveries: number;
  };
  tierCounts: {
    tier1: number;
    tier2: number;
    tier3: number;
    excluded: number;
  };
  tierLastRefreshedAt: {
    tier1: string | null;
    tier2: string | null;
    tier3: string | null;
  };
  filteredReasonCounts: Record<string, number>;
  marketDepthStatus: "UNAVAILABLE_FREE_FEED";
  marketDepthNotice: string;
  tier1Symbols: TieredSymbolRecord[];
  tier2Symbols: TieredSymbolRecord[];
  recentTransitions: TierTransitionEvent[];
  totalSweepsCompleted: number;
  lastSweepAt: string | null;
}

export class TieredUniverseCoordinator {
  private readonly records = new Map<string, TieredSymbolRecord>();
  private readonly transitions: TierTransitionEvent[] = [];
  private tier3Cursor = 0;
  private totalSweepsCompleted = 0;
  private lastSweepAt: string | null = null;
  private tierLastSweepMs: Record<1 | 2 | 3, number | null> = { 1: null, 2: null, 3: null };

  constructor(
    initialUniverse: NseUniverseSymbol[],
    public readonly config: TierConfig = DEFAULT_TIER_CONFIG
  ) {
    this.syncUniverse(initialUniverse);
  }

  syncUniverse(universe: NseUniverseSymbol[]): number {
    let added = 0;
    for (const item of universe) {
      const sym = item.symbol.toUpperCase();
      if (!this.records.has(sym)) {
        this.records.set(sym, {
          symbol: sym,
          name: item.name,
          sector: item.sector,
          source: item.source,
          tier: 3,
          lastRefreshedAtMs: null,
          lastRefreshedAt: null,
          lastPrice: null,
          changePct: null,
          rvol: null,
          vwap: null,
          vsNiftyPct: null,
          vsSectorPct: null,
          tradabilityScore: 0,
          eligibility: null,
          detectedSignals: [],
          dominantDirection: "NEUTRAL",
          activeStrategyStage: "NO SETUP",
          activeStrategyName: null,
          executable: false,
          newsCatalyst: null,
          marketDepthStatus: "UNAVAILABLE_FREE_FEED",
        });
        added++;
      }
    }
    return added;
  }

  getAllRecords(): TieredSymbolRecord[] {
    return Array.from(this.records.values());
  }

  getRecord(symbol: string): TieredSymbolRecord | undefined {
    return this.records.get(symbol.toUpperCase());
  }

  /**
   * Computes an objective tradability score (0..100) from verified closed-candle eligibility,
   * 27-condition scan detections, active 7-strategy confirmation stage, liquidity, and catalyst.
   */
  private computeTradabilityScore(obs: SymbolEvaluationObservation): number {
    if (!obs.eligibility.eligible) return 0;

    let score = obs.scanResult.compositeActivityScore * 0.55;
    score += obs.eligibility.liquidityScore * 0.15;

    if (obs.bestSignal) {
      if (obs.bestSignal.executable && obs.bestSignal.stage === "ENTRY READY") {
        score += 30;
      } else if (obs.bestSignal.stage === "CONFIRMED") {
        score += 22;
      } else if (obs.bestSignal.stage === "BREAKOUT DETECTED") {
        score += 16;
      } else if (obs.bestSignal.stage === "SETUP FORMING") {
        score += 10;
      } else if (obs.bestSignal.stage === "INVALIDATED / EXPIRED") {
        score -= 18;
      }
      score += Math.min(12, Math.round(obs.bestSignal.setupScore * 0.12));
    }

    if (obs.newsCatalyst) {
      score += 6;
    }

    if (obs.eligibility.status === "DEPRIORITIZED") {
      score -= 18;
    }

    return clamp(Math.round(score), 0, 100);
  }

  /**
   * Applies fresh scan observations and dynamically rebalances Tier 1 / Tier 2 / Tier 3 / EXCLUDED.
   * Any stock in the broad NSE universe can promote into Tier 2 or Tier 1 on merit, and any
   * invalidated/stale/outperformed symbol automatically demotes out of Tier 1.
   */
  applyObservations(
    observations: SymbolEvaluationObservation[],
    sweptTierHint?: 1 | 2 | 3
  ): TierTransitionEvent[] {
    const nowMs = observations[0]?.nowMs ?? Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const previousTiers = new Map<string, ScannerTier>();

    for (const rec of this.records.values()) {
      previousTiers.set(rec.symbol, rec.tier);
    }

    for (const obs of observations) {
      const sym = obs.symbol.toUpperCase();
      let rec = this.records.get(sym);
      if (!rec) {
        rec = {
          symbol: sym,
          name: sym,
          sector: "NSE Equity",
          source: "DYNAMIC_NSE_MOVER",
          tier: 3,
          lastRefreshedAtMs: null,
          lastRefreshedAt: null,
          lastPrice: null,
          changePct: null,
          rvol: null,
          vwap: null,
          vsNiftyPct: null,
          vsSectorPct: null,
          tradabilityScore: 0,
          eligibility: null,
          detectedSignals: [],
          dominantDirection: "NEUTRAL",
          activeStrategyStage: "NO SETUP",
          activeStrategyName: null,
          executable: false,
          newsCatalyst: null,
          marketDepthStatus: "UNAVAILABLE_FREE_FEED",
        };
        this.records.set(sym, rec);
        previousTiers.set(sym, 3);
      }

      rec.lastRefreshedAtMs = obs.nowMs;
      rec.lastRefreshedAt = new Date(obs.nowMs).toISOString();
      rec.eligibility = obs.eligibility;
      rec.detectedSignals = obs.scanResult.signals;
      rec.dominantDirection = obs.scanResult.dominantDirection;
      rec.lastPrice = obs.scanResult.metrics.lastPrice > 0 ? obs.scanResult.metrics.lastPrice : rec.lastPrice;
      rec.changePct = obs.scanResult.metrics.changePct;
      rec.rvol = obs.scanResult.metrics.rvol;
      rec.vwap = obs.scanResult.metrics.vwap;
      rec.vsNiftyPct = obs.scanResult.metrics.vsNiftyPct;
      rec.vsSectorPct = obs.scanResult.metrics.vsSectorPct;
      rec.activeStrategyStage = obs.bestSignal?.stage ?? "NO SETUP";
      rec.activeStrategyName = obs.bestSignal?.strategyName ?? null;
      rec.executable = Boolean(obs.bestSignal?.executable);
      rec.newsCatalyst = obs.newsCatalyst ?? null;
      rec.tradabilityScore = this.computeTradabilityScore(obs);
    }

    // Rebalance all scanned symbols cleanly across Tier 1 (max 6-7), Tier 2 (max 24), Tier 3, EXCLUDED
    const eligibleScanned: TieredSymbolRecord[] = [];
    for (const rec of this.records.values()) {
      if (rec.eligibility && !rec.eligibility.eligible) {
        rec.tier = "EXCLUDED";
      } else if (rec.lastRefreshedAtMs !== null) {
        eligibleScanned.push(rec);
      } else {
        rec.tier = 3;
      }
    }

    eligibleScanned.sort((a, b) => {
      if (a.executable !== b.executable) return a.executable ? -1 : 1;
      if (b.tradabilityScore !== a.tradabilityScore) return b.tradabilityScore - a.tradabilityScore;
      return (b.rvol ?? 0) - (a.rvol ?? 0);
    });

    let tier1Count = 0;
    let tier2Count = 0;
    for (const rec of eligibleScanned) {
      const invalidated = rec.activeStrategyStage === "INVALIDATED / EXPIRED";
      const qualifiesTier1 =
        !invalidated &&
        rec.eligibility?.status === "ELIGIBLE" &&
        (rec.executable || rec.tradabilityScore >= this.config.tier1MinScore) &&
        tier1Count < this.config.tier1MaxSymbols;

      const qualifiesTier2 =
        !invalidated &&
        rec.tradabilityScore >= this.config.tier2MinScore &&
        tier2Count < this.config.tier2MaxSymbols;

      if (qualifiesTier1) {
        rec.tier = 1;
        tier1Count++;
      } else if (qualifiesTier2) {
        rec.tier = 2;
        tier2Count++;
      } else {
        rec.tier = 3;
      }
    }

    const newEvents: TierTransitionEvent[] = [];
    const tierRank = (t: ScannerTier): number => (t === 1 ? 3 : t === 2 ? 2 : t === 3 ? 1 : 0);

    for (const rec of this.records.values()) {
      const prev = previousTiers.get(rec.symbol) ?? 3;
      if (prev === rec.tier) continue;

      let action: TierTransitionEvent["action"] = "PROMOTED";
      if (rec.tier === "EXCLUDED") {
        action = "EXCLUDED";
      } else if (prev === "EXCLUDED") {
        action = "REINSTATED";
      } else if (tierRank(rec.tier) < tierRank(prev)) {
        action = "DEMOTED";
      }

      const topTags = rec.detectedSignals
        .slice(0, 2)
        .map((s) => s.label)
        .join(" + ");

      let reason = "";
      if (action === "EXCLUDED") {
        reason =
          rec.eligibility?.reasons
            .filter((r) => r.severity === "EXCLUDE")
            .map((r) => r.label)
            .join(", ") || "Failed eligibility filter";
      } else if (action === "PROMOTED") {
        reason = rec.executable
          ? `ENTRY READY (${rec.activeStrategyName ?? "Strategy"} · Score ${rec.tradabilityScore})`
          : `Score ${rec.tradabilityScore}${topTags ? ` · ${topTags}` : ""}`;
      } else if (action === "DEMOTED") {
        reason =
          rec.activeStrategyStage === "INVALIDATED / EXPIRED"
            ? "Setup invalidated / expired"
            : `Score dropped to ${rec.tradabilityScore} or outperformed by stronger NSE opportunities`;
      } else {
        reason = `Eligibility restored (Score ${rec.tradabilityScore})`;
      }

      const evt: TierTransitionEvent = {
        id: `tr-${rec.symbol}-${nowMs}-${prev}-${rec.tier}`,
        timestamp: nowIso,
        symbol: rec.symbol,
        fromTier: prev,
        toTier: rec.tier,
        action,
        reason,
        tradabilityScore: rec.tradabilityScore,
      };
      newEvents.push(evt);
      this.transitions.unshift(evt);
    }

    if (this.transitions.length > 80) {
      this.transitions.length = 80;
    }

    this.totalSweepsCompleted++;
    this.lastSweepAt = nowIso;
    const touchedTiers = new Set<1 | 2 | 3>();
    if (sweptTierHint) {
      touchedTiers.add(sweptTierHint);
    }
    for (const obs of observations) {
      const t = this.records.get(obs.symbol.toUpperCase())?.tier;
      if (t === 1 || t === 2 || t === 3) touchedTiers.add(t);
    }
    for (const t of touchedTiers) {
      this.tierLastSweepMs[t] = nowMs;
    }

    return newEvents;
  }

  /**
   * Quota-aware batch planner:
   * Strictly prioritizes overdue Tier 1 -> overdue Tier 2 -> rotating Tier 3 slice
   * so API rate limits are never exceeded while Tier 1 stays continuously fresh.
   */
  planNextRefreshBatch(
    nowMs: number,
    maxBatchSize = 18,
    forcedTier?: 1 | 2 | 3
  ): {
    targetTier: 1 | 2 | 3;
    symbols: NseUniverseSymbol[];
  } {
    const all = Array.from(this.records.values());
    const toMeta = (r: TieredSymbolRecord): NseUniverseSymbol => ({
      symbol: r.symbol,
      name: r.name,
      sector: r.sector,
      source: r.source,
      isLiquidCore: r.source !== "DYNAMIC_NSE_MOVER" && r.source !== "USER_TRACKED",
    });

    const isDue = (r: TieredSymbolRecord, intervalMs: number) =>
      r.lastRefreshedAtMs === null || nowMs - r.lastRefreshedAtMs >= intervalMs;

    const tier1 = all.filter((r) => r.tier === 1);
    const tier2 = all.filter((r) => r.tier === 2);
    const tier3Pool = all.filter((r) => r.tier === 3 || r.tier === "EXCLUDED");

    if (forcedTier === 1 && tier1.length > 0) {
      return { targetTier: 1, symbols: tier1.slice(0, maxBatchSize).map(toMeta) };
    }
    if (forcedTier === 2 && tier2.length > 0) {
      return { targetTier: 2, symbols: tier2.slice(0, maxBatchSize).map(toMeta) };
    }

    if (!forcedTier) {
      const dueTier1 = tier1.filter((r) => isDue(r, this.config.tier1RefreshIntervalMs));
      if (dueTier1.length > 0) {
        // Fill remaining batch slots with due Tier 2 or unscanned Tier 3 symbols to maximize efficiency
        const batch: NseUniverseSymbol[] = dueTier1.slice(0, maxBatchSize).map(toMeta);
        const remaining = maxBatchSize - batch.length;
        if (remaining > 0) {
          const dueTier2 = tier2.filter((r) => isDue(r, this.config.tier2RefreshIntervalMs));
          batch.push(...dueTier2.slice(0, remaining).map(toMeta));
        }
        return { targetTier: 1, symbols: batch };
      }

      const dueTier2 = tier2.filter((r) => isDue(r, this.config.tier2RefreshIntervalMs));
      if (dueTier2.length > 0) {
        return { targetTier: 2, symbols: dueTier2.slice(0, maxBatchSize).map(toMeta) };
      }
    }

    // Rotating Tier 3 broad market sweep (prioritizes unscanned symbols first, then oldest-refreshed)
    if (tier3Pool.length === 0) {
      return { targetTier: 3, symbols: [] };
    }

    const unscanned = tier3Pool.filter((r) => r.lastRefreshedAtMs === null);
    if (unscanned.length > 0) {
      return {
        targetTier: 3,
        symbols: unscanned.slice(0, maxBatchSize).map(toMeta),
      };
    }

    // Rotate through scanned Tier 3/excluded pool to re-check eligibility & discover newly active stocks
    const rotated: NseUniverseSymbol[] = [];
    const total = tier3Pool.length;
    const count = Math.min(maxBatchSize, total);
    for (let i = 0; i < count; i++) {
      const idx = (this.tier3Cursor + i) % total;
      rotated.push(toMeta(tier3Pool[idx]));
    }
    this.tier3Cursor = (this.tier3Cursor + count) % total;
    return { targetTier: 3, symbols: rotated };
  }

  getStatusSnapshot(): ContinuousScannerStatusSnapshot {
    const all = Array.from(this.records.values());
    let eligible = 0;
    let deprioritized = 0;
    let excluded = 0;
    let unscannedYet = 0;
    let dynamicDiscoveries = 0;

    const filteredReasonCounts: Record<string, number> = {};
    const tier1Symbols: TieredSymbolRecord[] = [];
    const tier2Symbols: TieredSymbolRecord[] = [];
    let tier3Count = 0;

    for (const rec of all) {
      if (rec.source === "DYNAMIC_NSE_MOVER" || rec.source === "DYNAMIC_NEWS_CATALYST") {
        dynamicDiscoveries++;
      }
      if (!rec.eligibility) {
        unscannedYet++;
      } else if (rec.eligibility.status === "ELIGIBLE") {
        eligible++;
      } else if (rec.eligibility.status === "DEPRIORITIZED") {
        deprioritized++;
        for (const reason of rec.eligibility.reasons) {
          filteredReasonCounts[reason.label] = (filteredReasonCounts[reason.label] ?? 0) + 1;
        }
      } else {
        excluded++;
        for (const reason of rec.eligibility.reasons) {
          filteredReasonCounts[reason.label] = (filteredReasonCounts[reason.label] ?? 0) + 1;
        }
      }

      if (rec.tier === 1) tier1Symbols.push(rec);
      else if (rec.tier === 2) tier2Symbols.push(rec);
      else if (rec.tier === 3) tier3Count++;
    }

    tier1Symbols.sort((a, b) => b.tradabilityScore - a.tradabilityScore);
    tier2Symbols.sort((a, b) => b.tradabilityScore - a.tradabilityScore);

    return {
      tierConfig: this.config,
      universeCounts: {
        total: all.length,
        eligible,
        deprioritized,
        excluded,
        unscannedYet,
        dynamicDiscoveries,
      },
      tierCounts: {
        tier1: tier1Symbols.length,
        tier2: tier2Symbols.length,
        tier3: tier3Count,
        excluded,
      },
      tierLastRefreshedAt: {
        tier1: this.tierLastSweepMs[1] ? new Date(this.tierLastSweepMs[1]).toISOString() : null,
        tier2: this.tierLastSweepMs[2] ? new Date(this.tierLastSweepMs[2]).toISOString() : null,
        tier3: this.tierLastSweepMs[3] ? new Date(this.tierLastSweepMs[3]).toISOString() : null,
      },
      filteredReasonCounts,
      marketDepthStatus: "UNAVAILABLE_FREE_FEED",
      marketDepthNotice:
        "Level-2 orderbook market depth is unavailable on free NSE/Yahoo feeds (never simulated; ready for authorized broker WebSocket feed).",
      tier1Symbols,
      tier2Symbols,
      recentTransitions: this.transitions.slice(0, 20),
      totalSweepsCompleted: this.totalSweepsCompleted,
      lastSweepAt: this.lastSweepAt,
    };
  }
}

export type { EligibilityRejectionCode };
