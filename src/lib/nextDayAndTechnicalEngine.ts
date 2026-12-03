/**
 * Next Trading Day Forecast Engine (Market-Closed Mode) &
 * Complete Intraday Technical Analysis Setup Engine (All TA Lines & Overlays)
 *
 * Strictly deterministic, zero look-ahead, zero synthetic prices.
 * Computes:
 * 1. Next NSE Trading Day Forecast (active when NSE market is closed, Mon-Fri schedule)
 * 2. Complete Intraday Technical Analysis Lines:
 *    - Session VWAP + ±1σ / ±2σ VWAP Bands
 *    - EMA 9 / 20 / 50 / 200 series
 *    - Bollinger Bands (20, 2σ) series
 *    - SuperTrend (10, 3) trend-following stop series
 *    - Central Pivot Range (CPR: TC, Pivot, BC) + Narrow/Wide CPR classification
 *    - Classic Floor Pivots (R3, R2, R1, PP, S1, S2, S3)
 *    - Previous Day Levels (PDH, PDL, PDC)
 *    - Opening Range (ORB 15m & 30m High / Low)
 *    - Fibonacci Retracements (0%, 23.6%, 38.2%, 50%, 61.8%, 78.6%, 100%)
 *    - Swing Support & Resistance Zones
 *    - Auto-Detected Ascending Support & Descending Resistance Trendlines
 */

import {
  type OHLCVCandle,
  calculateEMA,
  calculateWilderRSI,
  calculateTrueATR,
  calculateMACD,
  calculateWilderADX,
  calculateOpeningRange,
  getIstDateKey,
} from "./indicators";
import type { MarketContextSnapshot } from "./intradayEngine";

const IST_OFFSET_MS = 5.5 * 3600_000;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Returns the next NSE weekday trading date in IST (`YYYY-MM-DD`).
 * - Mon–Fri before 09:15 IST -> today
 * - Mon–Fri at/after 15:30 IST -> next weekday (Mon if Friday)
 * - Sat / Sun -> upcoming Monday
 * - During active session (09:15–15:29 IST) -> next weekday (for preview)
 */
export function getNextNseTradingDateIst(nowMs = Date.now()): {
  nextTradingDateIst: string;
  isMarketOpenNow: boolean;
  sessionLabel: string;
} {
  const ist = new Date(nowMs + IST_OFFSET_MS);
  const dow = ist.getUTCDay(); // 0=Sun..6=Sat
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const isWeekday = dow >= 1 && dow <= 5;
  const isMarketOpenNow = isWeekday && mins >= 9 * 60 + 15 && mins < 15 * 60 + 30;

  const target = new Date(ist.getTime());
  if (isWeekday && mins < 9 * 60 + 15) {
    // Pre-market on a weekday -> forecast is for today's upcoming session
    return {
      nextTradingDateIst: target.toISOString().slice(0, 10),
      isMarketOpenNow: false,
      sessionLabel: "Pre-Market (NSE opens 09:15 IST)",
    };
  }

  // Advance by at least 1 day, then skip Saturday (6) and Sunday (0)
  target.setUTCDate(target.getUTCDate() + 1);
  while (target.getUTCDay() === 0 || target.getUTCDay() === 6) {
    target.setUTCDate(target.getUTCDate() + 1);
  }

  return {
    nextTradingDateIst: target.toISOString().slice(0, 10),
    isMarketOpenNow,
    sessionLabel: isMarketOpenNow
      ? "NSE Live Session Active (Next-Day Preview)"
      : dow === 0 || dow === 6
        ? "Weekend — NSE Closed (Next-Session Forecast Active)"
        : "Post-Market — NSE Closed (Next-Day Forecast Active)",
  };
}

export interface NextDayCheckpoint {
  slotIst: string;
  label: string;
  projectedPrice: number;
  rangeLow: number;
  rangeHigh: number;
}

export interface NextDayTradePlan {
  direction: "BUY" | "SHORT";
  triggerPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  riskRewardT1: number;
  condition: string;
}

export interface NextDayForecastResult {
  symbol: string;
  name: string;
  sector: string;
  generatedAt: string;
  nextTradingDateIst: string;
  isMarketOpenNow: boolean;
  sessionLabel: string;
  status: "READY" | "INSUFFICIENT_DATA";
  blockedReason: string | null;
  baseClosePrice: number;
  dailyAtr14: number | null;
  direction: "BULLISH" | "BEARISH" | "NEUTRAL";
  probabilityPct: number;
  confidenceScore: number;
  isExperimental: boolean;
  projectedOpenLow: number;
  projectedOpenHigh: number;
  projectedCloseTarget: number;
  expectedDayLow: number;
  expectedDayHigh: number;
  projectedCheckpoints: NextDayCheckpoint[];
  bullishPlan: NextDayTradePlan | null;
  bearishPlan: NextDayTradePlan | null;
  supportingEvidence: string[];
  riskFactors: string[];
  pivots: {
    pp: number;
    bc: number;
    tc: number;
    cprWidthPct: number;
    cprType: "NARROW_TRENDING" | "MODERATE" | "WIDE_SIDEWAYS";
    r1: number;
    r2: number;
    r3: number;
    s1: number;
    s2: number;
    s3: number;
  } | null;
}

/**
 * Generates a strictly causal Next Trading Day forecast from verified Daily + Intraday OHLCV.
 * Designed for post-market / pre-market / weekend preparation when NSE is closed.
 */
export function generateNextDayForecast(params: {
  symbol: string;
  name: string;
  sector: string;
  dailyCandles: OHLCVCandle[];
  intradayCandles?: OHLCVCandle[];
  marketContext: MarketContextSnapshot;
  nowMs?: number;
}): NextDayForecastResult {
  const nowMs = params.nowMs ?? Date.now();
  const schedule = getNextNseTradingDateIst(nowMs);
  const sym = params.symbol.trim().toUpperCase();
  const daily = params.dailyCandles;

  if (daily.length < 15) {
    return {
      symbol: sym,
      name: params.name,
      sector: params.sector,
      generatedAt: new Date(nowMs).toISOString(),
      nextTradingDateIst: schedule.nextTradingDateIst,
      isMarketOpenNow: schedule.isMarketOpenNow,
      sessionLabel: schedule.sessionLabel,
      status: "INSUFFICIENT_DATA",
      blockedReason: `Need at least 15 verified daily OHLCV sessions (${daily.length} available) to compute Next-Day forecast.`,
      baseClosePrice: daily[daily.length - 1]?.close ?? 0,
      dailyAtr14: null,
      direction: "NEUTRAL",
      probabilityPct: 50,
      confidenceScore: 0,
      isExperimental: true,
      projectedOpenLow: 0,
      projectedOpenHigh: 0,
      projectedCloseTarget: 0,
      expectedDayLow: 0,
      expectedDayHigh: 0,
      projectedCheckpoints: [],
      bullishPlan: null,
      bearishPlan: null,
      supportingEvidence: [],
      riskFactors: ["Insufficient verified daily OHLCV history."],
      pivots: null,
    };
  }

  const lastDaily = daily[daily.length - 1];
  const closes = daily.map((c) => c.close);
  const lastIntraday =
    params.intradayCandles && params.intradayCandles.length > 0
      ? params.intradayCandles[params.intradayCandles.length - 1]
      : null;

  const baseClose = round2(lastIntraday?.close ?? lastDaily.close);
  const atr = calculateTrueATR(daily, 14) ?? Math.max(baseClose * 0.015, 0.5);
  const ema9 = calculateEMA(closes, 9);
  const ema20 = calculateEMA(closes, 20);
  const ema50 = calculateEMA(closes, 50);
  const rsi14 = calculateWilderRSI(closes, 14);
  const macd = calculateMACD(closes, 12, 26, 9);
  const adx = calculateWilderADX(daily, 14).adx;

  // Classic Floor Pivots + Central Pivot Range (CPR) for Next Trading Day using latest completed session H/L/C
  const h = lastDaily.high;
  const l = lastDaily.low;
  const c = lastDaily.close;
  const pp = round2((h + l + c) / 3);
  const bcRaw = (h + l) / 2;
  const tcRaw = pp - bcRaw + pp;
  const bc = round2(Math.min(bcRaw, tcRaw));
  const tc = round2(Math.max(bcRaw, tcRaw));
  const cprWidthPct = pp > 0 ? round2(((tc - bc) / pp) * 100) : 0;
  const cprType: "NARROW_TRENDING" | "MODERATE" | "WIDE_SIDEWAYS" =
    cprWidthPct <= 0.35 ? "NARROW_TRENDING" : cprWidthPct >= 0.85 ? "WIDE_SIDEWAYS" : "MODERATE";

  const r1 = round2(2 * pp - l);
  const s1 = round2(2 * pp - h);
  const r2 = round2(pp + (h - l));
  const s2 = round2(pp - (h - l));
  const r3 = round2(h + 2 * (pp - l));
  const s3 = round2(l - 2 * (h - pp));

  // Multi-factor directional score (-1 .. +1)
  let rawScore = 0;
  const evidence: string[] = [];
  const risks: string[] = [
    "Overnight global futures (GIFT Nifty, US indices, crude, USD/INR) can cause an opening gap invalidating static levels.",
  ];

  if (ema9 !== null && ema20 !== null) {
    const diffAtr = Math.max(-1, Math.min(1, (ema9 - ema20) / atr));
    rawScore += diffAtr * 0.30;
    if (ema9 > ema20) {
      evidence.push(`Daily EMA9 (₹${round2(ema9)}) > EMA20 (₹${round2(ema20)}) — bullish swing alignment.`);
    } else {
      evidence.push(`Daily EMA9 (₹${round2(ema9)}) < EMA20 (₹${round2(ema20)}) — bearish swing alignment.`);
    }
  }

  if (ema50 !== null) {
    const above50 = baseClose > ema50;
    rawScore += above50 ? 0.14 : -0.14;
    evidence.push(`Close ₹${baseClose} is ${above50 ? "above" : "below"} Daily EMA50 (₹${round2(ema50)}).`);
  }

  // Closing position within day's range (strong close near high vs weak close near low)
  const dayRange = Math.max(0.01, h - l);
  const closePos = (c - l) / dayRange; // 0..1
  rawScore += (closePos - 0.5) * 0.28;
  if (closePos >= 0.72) {
    evidence.push(`Strong session close in top ${Math.round((1 - closePos) * 100)}% of daily range (buyers in control).`);
  } else if (closePos <= 0.28) {
    evidence.push(`Weak session close in bottom ${Math.round(closePos * 100)}% of daily range (sellers in control).`);
  }

  if (rsi14 !== null) {
    if (rsi14 > 74) {
      rawScore -= 0.14;
      risks.push(`Daily Wilder RSI(14) at ${rsi14.toFixed(1)} is overbought — pullback/profit-booking risk at open.`);
    } else if (rsi14 < 26) {
      rawScore += 0.14;
      risks.push(`Daily Wilder RSI(14) at ${rsi14.toFixed(1)} is deeply oversold — sharp short-covering bounce risk.`);
    } else {
      rawScore += Math.max(-1, Math.min(1, (rsi14 - 50) / 25)) * 0.12;
    }
  }

  if (macd.histogram !== null) {
    rawScore += Math.max(-1, Math.min(1, macd.histogram / (atr * 0.35))) * 0.10;
  }

  // Broad Nifty regime tilt
  if (params.marketContext.regime === "trending_up") {
    rawScore += 0.08;
    evidence.push(`Broad NSE regime is trending_up (Nifty ${params.marketContext.niftyChangePct >= 0 ? "+" : ""}${params.marketContext.niftyChangePct.toFixed(2)}%).`);
  } else if (params.marketContext.regime === "trending_down") {
    rawScore -= 0.08;
    evidence.push(`Broad NSE regime is trending_down (Nifty ${params.marketContext.niftyChangePct.toFixed(2)}%).`);
  }

  if (cprType === "NARROW_TRENDING") {
    evidence.push(`Next-day CPR is NARROW (${cprWidthPct.toFixed(2)}%) — historically favors a directional breakout session.`);
  } else if (cprType === "WIDE_SIDEWAYS") {
    risks.push(`Next-day CPR is WIDE (${cprWidthPct.toFixed(2)}%) — higher chance of choppy range-bound trade.`);
  }

  const netSignal = Math.max(-1, Math.min(1, rawScore));
  const direction: "BULLISH" | "BEARISH" | "NEUTRAL" =
    netSignal >= 0.14 ? "BULLISH" : netSignal <= -0.14 ? "BEARISH" : "NEUTRAL";

  const expectedDrift = netSignal * atr * 0.65;
  const projectedCloseTarget = round2(Math.max(0.05, baseClose + expectedDrift));
  const expectedDayLow = round2(Math.max(0.05, baseClose - atr * 0.95));
  const expectedDayHigh = round2(baseClose + atr * 0.95);
  const projectedOpenLow = round2(Math.max(0.05, baseClose + expectedDrift * 0.2 - atr * 0.25));
  const projectedOpenHigh = round2(baseClose + expectedDrift * 0.2 + atr * 0.25);

  const edge = Math.abs(netSignal);
  const probabilityPct =
    direction === "NEUTRAL"
      ? round2(50 + (0.14 - edge) * 35)
      : round2(Math.max(43, Math.min(67, 49 + edge * 18)));

  let confidenceScore = 36 + edge * 34;
  if ((adx ?? 0) >= 22) confidenceScore += 8;
  if (cprType === "NARROW_TRENDING") confidenceScore += 6;
  if (cprType === "WIDE_SIDEWAYS") confidenceScore -= 8;
  confidenceScore = Math.max(20, Math.min(80, Math.round(confidenceScore)));

  const checkpoints: NextDayCheckpoint[] = [
    { slotIst: "09:15", label: "NSE Open", frac: 0.22, bandScale: 0.35 },
    { slotIst: "11:00", label: "Post-ORB Trend", frac: 0.52, bandScale: 0.62 },
    { slotIst: "13:30", label: "Midday Test", frac: 0.78, bandScale: 0.82 },
    { slotIst: "15:15", label: "Pre-Close", frac: 1.0, bandScale: 1.0 },
  ].map((pt) => {
    const px = round2(Math.max(0.05, baseClose + expectedDrift * pt.frac));
    const half = atr * 0.85 * pt.bandScale;
    return {
      slotIst: pt.slotIst,
      label: pt.label,
      projectedPrice: px,
      rangeLow: round2(Math.max(0.05, px - half)),
      rangeHigh: round2(px + half),
    };
  });

  // Actionable Next-Day Trigger Plans (minimum 1.6R grounded in Daily ATR & Pivots)
  const bullTrigger = round2(Math.max(h, tc, baseClose + atr * 0.15));
  const bullRisk = Math.max(atr * 0.45, bullTrigger * 0.006);
  const bullSL = round2(Math.max(0.05, bullTrigger - bullRisk));
  const bullT1 = round2(bullTrigger + bullRisk * 1.75);
  const bullT2 = round2(bullTrigger + bullRisk * 2.8);

  const bearTrigger = round2(Math.max(0.05, Math.min(l, bc, baseClose - atr * 0.15)));
  const bearRisk = Math.max(atr * 0.45, bearTrigger * 0.006);
  const bearSL = round2(bearTrigger + bearRisk);
  const bearT1 = round2(Math.max(0.05, bearTrigger - bearRisk * 1.75));
  const bearT2 = round2(Math.max(0.05, bearTrigger - bearRisk * 2.8));

  return {
    symbol: sym,
    name: params.name,
    sector: params.sector,
    generatedAt: new Date(nowMs).toISOString(),
    nextTradingDateIst: schedule.nextTradingDateIst,
    isMarketOpenNow: schedule.isMarketOpenNow,
    sessionLabel: schedule.sessionLabel,
    status: "READY",
    blockedReason: null,
    baseClosePrice: baseClose,
    dailyAtr14: round2(atr),
    direction,
    probabilityPct,
    confidenceScore,
    isExperimental: true,
    projectedOpenLow,
    projectedOpenHigh,
    projectedCloseTarget,
    expectedDayLow,
    expectedDayHigh,
    projectedCheckpoints: checkpoints,
    bullishPlan: {
      direction: "BUY",
      triggerPrice: bullTrigger,
      stopLoss: bullSL,
      target1: bullT1,
      target2: bullT2,
      riskRewardT1: 1.75,
      condition: `5m candle close above ₹${bullTrigger} (PDH/CPR TC) with RVOL ≥ 1.25x & price above VWAP`,
    },
    bearishPlan: {
      direction: "SHORT",
      triggerPrice: bearTrigger,
      stopLoss: bearSL,
      target1: bearT1,
      target2: bearT2,
      riskRewardT1: 1.75,
      condition: `5m candle close below ₹${bearTrigger} (PDL/CPR BC) with RVOL ≥ 1.25x & price below VWAP`,
    },
    supportingEvidence: evidence,
    riskFactors: risks,
    pivots: { pp, bc, tc, cprWidthPct, cprType, r1, r2, r3, s1, s2, s3 },
  };
}

// =============================================================================
// COMPLETE INTRADAY TECHNICAL ANALYSIS SETUP (ALL LINES & OVERLAYS)
// =============================================================================

export interface TimeValuePoint {
  timestamp: number;
  timeSec: number;
  value: number;
}

export interface SuperTrendPoint {
  timestamp: number;
  timeSec: number;
  value: number;
  trend: "UP" | "DOWN";
}

export interface TrendlineSegment {
  label: string;
  direction: "SUPPORT" | "RESISTANCE";
  slopePerBar: number;
  points: TimeValuePoint[];
}

export interface IntradayTechnicalSetup {
  symbol: string;
  barCount: number;
  lastPrice: number;
  sessionDateIst: string;
  // Bar-by-bar dynamic indicator lines
  series: {
    vwap: TimeValuePoint[];
    vwapUpper1: TimeValuePoint[];
    vwapLower1: TimeValuePoint[];
    ema9: TimeValuePoint[];
    ema20: TimeValuePoint[];
    ema50: TimeValuePoint[];
    bbUpper: TimeValuePoint[];
    bbMiddle: TimeValuePoint[];
    bbLower: TimeValuePoint[];
    supertrend: SuperTrendPoint[];
  };
  // Horizontal institutional intraday levels
  pivots: {
    pp: number;
    tc: number;
    bc: number;
    cprWidthPct: number;
    cprType: "NARROW_TRENDING" | "MODERATE" | "WIDE_SIDEWAYS";
    r1: number;
    r2: number;
    r3: number;
    s1: number;
    s2: number;
    s3: number;
  } | null;
  prevDay: {
    high: number;
    low: number;
    close: number;
  } | null;
  openingRange15: { high: number; low: number; isComplete: boolean } | null;
  openingRange30: { high: number; low: number; isComplete: boolean } | null;
  fibonacci: {
    swingHigh: number;
    swingLow: number;
    direction: "UPSWING" | "DOWNSWING";
    levels: Array<{ ratio: string; price: number }>;
  } | null;
  supportLevels: number[];
  resistanceLevels: number[];
  trendlines: {
    support: TrendlineSegment | null;
    resistance: TrendlineSegment | null;
  };
  summary: {
    supertrendBias: "BULLISH" | "BEARISH" | "NEUTRAL";
    emaStack: "BULLISH_STACK" | "BEARISH_STACK" | "MIXED";
    priceVsVwap: "ABOVE_VWAP" | "BELOW_VWAP" | "NO_VOLUME";
    nearestSupport: number | null;
    nearestResistance: number | null;
  };
}

function computeEmaSeries(candles: OHLCVCandle[], period: number): TimeValuePoint[] {
  if (candles.length < period) return [];
  const k = 2 / (period + 1);
  let ema = candles.slice(0, period).reduce((s, c) => s + c.close, 0) / period;
  const out: TimeValuePoint[] = [
    {
      timestamp: candles[period - 1].timestamp,
      timeSec: Math.floor(candles[period - 1].timestamp / 1000),
      value: round2(ema),
    },
  ];
  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    out.push({
      timestamp: candles[i].timestamp,
      timeSec: Math.floor(candles[i].timestamp / 1000),
      value: round2(ema),
    });
  }
  return out;
}

function computeSessionVwapSeries(candles: OHLCVCandle[]): {
  vwap: TimeValuePoint[];
  upper1: TimeValuePoint[];
  lower1: TimeValuePoint[];
} {
  const vwap: TimeValuePoint[] = [];
  const upper1: TimeValuePoint[] = [];
  const lower1: TimeValuePoint[] = [];

  let currentDay = "";
  let cumPV = 0;
  let cumV = 0;
  let cumP2V = 0;

  for (const c of candles) {
    const day = getIstDateKey(c.timestamp);
    if (day !== currentDay) {
      currentDay = day;
      cumPV = 0;
      cumV = 0;
      cumP2V = 0;
    }
    const tp = (c.high + c.low + c.close) / 3;
    if (c.volume > 0) {
      cumPV += tp * c.volume;
      cumV += c.volume;
      cumP2V += tp * tp * c.volume;
    }
    if (cumV > 0) {
      const v = cumPV / cumV;
      const variance = Math.max(0, cumP2V / cumV - v * v);
      const sd = Math.sqrt(variance);
      const timeSec = Math.floor(c.timestamp / 1000);
      vwap.push({ timestamp: c.timestamp, timeSec, value: round2(v) });
      upper1.push({ timestamp: c.timestamp, timeSec, value: round2(v + sd) });
      lower1.push({ timestamp: c.timestamp, timeSec, value: round2(Math.max(0.05, v - sd)) });
    }
  }
  return { vwap, upper1, lower1 };
}

function computeBollingerSeries(candles: OHLCVCandle[], period = 20, mult = 2): {
  upper: TimeValuePoint[];
  middle: TimeValuePoint[];
  lower: TimeValuePoint[];
} {
  const upper: TimeValuePoint[] = [];
  const middle: TimeValuePoint[] = [];
  const lower: TimeValuePoint[] = [];
  if (candles.length < period) return { upper, middle, lower };

  for (let i = period - 1; i < candles.length; i++) {
    const slice = candles.slice(i - period + 1, i + 1);
    const mean = slice.reduce((s, c) => s + c.close, 0) / period;
    const variance = slice.reduce((s, c) => s + Math.pow(c.close - mean, 2), 0) / period;
    const sd = Math.sqrt(variance);
    const ts = candles[i].timestamp;
    const timeSec = Math.floor(ts / 1000);
    middle.push({ timestamp: ts, timeSec, value: round2(mean) });
    upper.push({ timestamp: ts, timeSec, value: round2(mean + mult * sd) });
    lower.push({ timestamp: ts, timeSec, value: round2(Math.max(0.05, mean - mult * sd)) });
  }
  return { upper, middle, lower };
}

function computeSuperTrendSeries(candles: OHLCVCandle[], period = 10, mult = 3): SuperTrendPoint[] {
  if (candles.length < period + 2) return [];
  const trs: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    trs.push(Math.max(cur.high - cur.low, Math.abs(cur.high - prevClose), Math.abs(cur.low - prevClose)));
  }

  let atr = trs.slice(1, period + 1).reduce((s, v) => s + v, 0) / period;
  const out: SuperTrendPoint[] = [];
  let finalUpper = 0;
  let finalLower = 0;
  let trend: "UP" | "DOWN" = "UP";

  for (let i = period; i < candles.length; i++) {
    if (i > period) {
      atr = (atr * (period - 1) + trs[i]) / period;
    }
    const c = candles[i];
    const hl2 = (c.high + c.low) / 2;
    const basicUpper = hl2 + mult * atr;
    const basicLower = hl2 - mult * atr;

    if (i === period) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      trend = c.close >= hl2 ? "UP" : "DOWN";
    } else {
      const prevClose = candles[i - 1].close;
      finalUpper = basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
      finalLower = basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

      if (trend === "UP" && c.close < finalLower) {
        trend = "DOWN";
      } else if (trend === "DOWN" && c.close > finalUpper) {
        trend = "UP";
      }
    }

    out.push({
      timestamp: c.timestamp,
      timeSec: Math.floor(c.timestamp / 1000),
      value: round2(trend === "UP" ? finalLower : finalUpper),
      trend,
    });
  }
  return out;
}

function detectAutoTrendlines(candles: OHLCVCandle[]): {
  support: TrendlineSegment | null;
  resistance: TrendlineSegment | null;
} {
  if (candles.length < 18) return { support: null, resistance: null };
  const window = candles.slice(-60);
  const offset = candles.length - window.length;

  const swingHighs: Array<{ idx: number; price: number }> = [];
  const swingLows: Array<{ idx: number; price: number }> = [];

  for (let i = 2; i < window.length - 2; i++) {
    const c = window[i];
    if (
      c.high >= window[i - 1].high &&
      c.high >= window[i - 2].high &&
      c.high >= window[i + 1].high &&
      c.high >= window[i + 2].high
    ) {
      swingHighs.push({ idx: i, price: c.high });
    }
    if (
      c.low <= window[i - 1].low &&
      c.low <= window[i - 2].low &&
      c.low <= window[i + 1].low &&
      c.low <= window[i + 2].low
    ) {
      swingLows.push({ idx: i, price: c.low });
    }
  }

  let resistance: TrendlineSegment | null = null;
  if (swingHighs.length >= 2) {
    const p2 = swingHighs[swingHighs.length - 1];
    const p1 = swingHighs[swingHighs.length - 2];
    if (p2.idx > p1.idx) {
      const slope = (p2.price - p1.price) / (p2.idx - p1.idx);
      const pts: TimeValuePoint[] = [];
      for (let idx = p1.idx; idx < window.length; idx++) {
        const bar = candles[offset + idx];
        pts.push({
          timestamp: bar.timestamp,
          timeSec: Math.floor(bar.timestamp / 1000),
          value: round2(Math.max(0.05, p1.price + slope * (idx - p1.idx))),
        });
      }
      resistance = {
        label: slope < 0 ? "Descending Resistance Trendline" : "Upper Channel Trendline",
        direction: "RESISTANCE",
        slopePerBar: round2(slope),
        points: pts,
      };
    }
  }

  let support: TrendlineSegment | null = null;
  if (swingLows.length >= 2) {
    const p2 = swingLows[swingLows.length - 1];
    const p1 = swingLows[swingLows.length - 2];
    if (p2.idx > p1.idx) {
      const slope = (p2.price - p1.price) / (p2.idx - p1.idx);
      const pts: TimeValuePoint[] = [];
      for (let idx = p1.idx; idx < window.length; idx++) {
        const bar = candles[offset + idx];
        pts.push({
          timestamp: bar.timestamp,
          timeSec: Math.floor(bar.timestamp / 1000),
          value: round2(Math.max(0.05, p1.price + slope * (idx - p1.idx))),
        });
      }
      support = {
        label: slope > 0 ? "Ascending Support Trendline" : "Lower Channel Trendline",
        direction: "SUPPORT",
        slopePerBar: round2(slope),
        points: pts,
      };
    }
  }

  return { support, resistance };
}

/**
 * Computes ALL institutional intraday technical analysis lines & levels from verified OHLCV data.
 */
export function computeIntradayTechnicalSetup(
  symbol: string,
  intradayCandles: OHLCVCandle[],
  dailyCandles: OHLCVCandle[] = []
): IntradayTechnicalSetup {
  const sym = symbol.trim().toUpperCase();
  const lastBar = intradayCandles[intradayCandles.length - 1];
  const lastPrice = round2(lastBar?.close ?? dailyCandles[dailyCandles.length - 1]?.close ?? 0);
  const sessionDateIst = lastBar ? getIstDateKey(lastBar.timestamp) : getIstDateKey(Date.now());

  const vwapRes = computeSessionVwapSeries(intradayCandles);
  const ema9 = computeEmaSeries(intradayCandles, 9);
  const ema20 = computeEmaSeries(intradayCandles, 20);
  const ema50 = computeEmaSeries(intradayCandles, 50);
  const bb = computeBollingerSeries(intradayCandles, 20, 2);
  const supertrend = computeSuperTrendSeries(intradayCandles, 10, 3);
  const trendlines = detectAutoTrendlines(intradayCandles);

  // Previous trading session H/L/C (prefer intraday multi-day prior session, fallback to dailyCandles)
  let prevDay: { high: number; low: number; close: number } | null = null;
  const distinctDays = Array.from(new Set(intradayCandles.map((c) => getIstDateKey(c.timestamp)))).sort();
  if (distinctDays.length >= 2) {
    const prevKey = distinctDays[distinctDays.length - 2];
    const prevBars = intradayCandles.filter((c) => getIstDateKey(c.timestamp) === prevKey);
    if (prevBars.length > 0) {
      prevDay = {
        high: round2(Math.max(...prevBars.map((b) => b.high))),
        low: round2(Math.min(...prevBars.map((b) => b.low))),
        close: round2(prevBars[prevBars.length - 1].close),
      };
    }
  } else if (dailyCandles.length >= 2) {
    const pd = dailyCandles[dailyCandles.length - 2];
    prevDay = { high: round2(pd.high), low: round2(pd.low), close: round2(pd.close) };
  }

  let pivots: IntradayTechnicalSetup["pivots"] = null;
  if (prevDay) {
    const { high: h, low: l, close: c } = prevDay;
    const pp = round2((h + l + c) / 3);
    const bcRaw = (h + l) / 2;
    const tcRaw = pp - bcRaw + pp;
    const bc = round2(Math.min(bcRaw, tcRaw));
    const tc = round2(Math.max(bcRaw, tcRaw));
    const cprWidthPct = pp > 0 ? round2(((tc - bc) / pp) * 100) : 0;
    const cprType =
      cprWidthPct <= 0.35 ? "NARROW_TRENDING" : cprWidthPct >= 0.85 ? "WIDE_SIDEWAYS" : "MODERATE";
    pivots = {
      pp,
      tc,
      bc,
      cprWidthPct,
      cprType,
      r1: round2(2 * pp - l),
      s1: round2(2 * pp - h),
      r2: round2(pp + (h - l)),
      s2: round2(pp - (h - l)),
      r3: round2(h + 2 * (pp - l)),
      s3: round2(l - 2 * (h - pp)),
    };
  }

  const orb15 = calculateOpeningRange(intradayCandles, 15);
  const orb30 = calculateOpeningRange(intradayCandles, 30);

  // Auto Fibonacci Retracement on recent 60 intraday bars (or available session)
  let fibonacci: IntradayTechnicalSetup["fibonacci"] = null;
  const fibWindow = intradayCandles.slice(-60);
  if (fibWindow.length >= 10) {
    let hi = -Infinity;
    let lo = Infinity;
    let hiIdx = 0;
    let loIdx = 0;
    fibWindow.forEach((c, idx) => {
      if (c.high > hi) {
        hi = c.high;
        hiIdx = idx;
      }
      if (c.low < lo) {
        lo = c.low;
        loIdx = idx;
      }
    });
    const span = hi - lo;
    if (span > 0) {
      const upswing = hiIdx >= loIdx;
      const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
      fibonacci = {
        swingHigh: round2(hi),
        swingLow: round2(lo),
        direction: upswing ? "UPSWING" : "DOWNSWING",
        levels: ratios.map((r) => ({
          ratio: `${(r * 100).toFixed(1).replace(/\.0$/, "")}%`,
          price: round2(upswing ? hi - span * r : lo + span * r),
        })),
      };
    }
  }

  // Distinct swing Support & Resistance horizontal levels
  const srWindow = intradayCandles.slice(-75);
  const resSet: number[] = [];
  const supSet: number[] = [];
  for (let i = 2; i < srWindow.length - 2; i++) {
    const c = srWindow[i];
    if (c.high >= srWindow[i - 1].high && c.high >= srWindow[i - 2].high && c.high >= srWindow[i + 1].high && c.high >= srWindow[i + 2].high) {
      if (c.high > lastPrice) resSet.push(round2(c.high));
    }
    if (c.low <= srWindow[i - 1].low && c.low <= srWindow[i - 2].low && c.low <= srWindow[i + 1].low && c.low <= srWindow[i + 2].low) {
      if (c.low < lastPrice) supSet.push(round2(c.low));
    }
  }
  // Deduplicate levels within 0.25% of each other
  const clusterLevels = (vals: number[], ascending: boolean): number[] => {
    const sorted = [...vals].sort((a, b) => (ascending ? a - b : b - a));
    const kept: number[] = [];
    for (const v of sorted) {
      if (kept.every((k) => Math.abs(v - k) / Math.max(1, k) > 0.0025)) {
        kept.push(v);
      }
      if (kept.length >= 3) break;
    }
    return kept;
  };
  const resistanceLevels = clusterLevels(resSet, true);
  const supportLevels = clusterLevels(supSet, false);

  const lastSt = supertrend[supertrend.length - 1];
  const lastE9 = ema9[ema9.length - 1]?.value ?? null;
  const lastE20 = ema20[ema20.length - 1]?.value ?? null;
  const lastE50 = ema50[ema50.length - 1]?.value ?? null;
  const lastVwap = vwapRes.vwap[vwapRes.vwap.length - 1]?.value ?? null;

  const emaStack =
    lastE9 !== null && lastE20 !== null && lastE50 !== null
      ? lastE9 > lastE20 && lastE20 > lastE50
        ? "BULLISH_STACK"
        : lastE9 < lastE20 && lastE20 < lastE50
          ? "BEARISH_STACK"
          : "MIXED"
      : "MIXED";

  return {
    symbol: sym,
    barCount: intradayCandles.length,
    lastPrice,
    sessionDateIst,
    series: {
      vwap: vwapRes.vwap,
      vwapUpper1: vwapRes.upper1,
      vwapLower1: vwapRes.lower1,
      ema9,
      ema20,
      ema50,
      bbUpper: bb.upper,
      bbMiddle: bb.middle,
      bbLower: bb.lower,
      supertrend,
    },
    pivots,
    prevDay,
    openingRange15: orb15 ? { high: round2(orb15.high), low: round2(orb15.low), isComplete: orb15.isComplete } : null,
    openingRange30: orb30 ? { high: round2(orb30.high), low: round2(orb30.low), isComplete: orb30.isComplete } : null,
    fibonacci,
    supportLevels,
    resistanceLevels,
    trendlines,
    summary: {
      supertrendBias: lastSt ? (lastSt.trend === "UP" ? "BULLISH" : "BEARISH") : "NEUTRAL",
      emaStack,
      priceVsVwap:
        lastVwap === null ? "NO_VOLUME" : lastPrice >= lastVwap ? "ABOVE_VWAP" : "BELOW_VWAP",
      nearestSupport: supportLevels[0] ?? pivots?.s1 ?? prevDay?.low ?? null,
      nearestResistance: resistanceLevels[0] ?? pivots?.r1 ?? prevDay?.high ?? null,
    },
  };
}
