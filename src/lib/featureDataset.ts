/**
 * Point-in-Time Signal Feature & Outcome Dataset Engine (Phase 3)
 *
 * Strict Zero-Look-Ahead Guarantee:
 * - `extractSignalTimeFeatures(candles, signalBarIndex, ...)` slices `candles.slice(0, signalBarIndex + 1)`
 *   so ONLY fully closed bars at or before `signalBarIndex` can ever influence any feature.
 * - Mutating any candle at index > `signalBarIndex` MUST produce bit-for-bit identical features.
 */

import {
  type OHLCVCandle,
  calculateEMA,
  calculateWilderRSI,
  calculateTrueATR,
  calculateSessionVWAP,
  calculateWilderADX,
  calculateRelativeVolume,
  detectMarketRegimeFromCandles,
} from "./indicators";
import type { StrategyId } from "./intradayEngine";

export type ValidationModelId =
  | "BASELINE_PERSISTENCE"
  | "BASELINE_EMA_TREND"
  | "CURRENT_RULE_ENGINE"
  | "LOGISTIC_REGRESSION";

export type MarketRegimeBucket =
  | "trending_up"
  | "trending_down"
  | "sideways"
  | "high_volatility"
  | "unknown";

export type SignalOutcomeLabel = "PENDING" | "WIN_T1" | "SL_HIT" | "GAP_THROUGH_SL" | "EXPIRED";

export interface PointInTimeFeatureVector {
  /** Signed distance of close from EMA9 in ATR units (direction-aligned: + = aligned with trade) */
  ema9DistAtr: number;
  /** Signed distance of close from EMA20 in ATR units (direction-aligned) */
  ema20DistAtr: number;
  /** Signed EMA9 - EMA20 spread in ATR units (direction-aligned) */
  emaSpreadAtr: number;
  /** Signed distance of close from Session VWAP in ATR units (direction-aligned; 0 if volume unavailable) */
  vwapDistAtr: number;
  /** Centered Wilder RSI(14): (rsi - 50) / 50, direction-aligned */
  rsiCenteredAligned: number;
  /** Wilder ADX(14) scaled to [0, 1] via min(adx / 50, 1) */
  adxNorm: number;
  /** Relative volume centered around 1.0, clamped to [-1, 3] */
  relVolExcess: number;
  /** Volatility percentage: ATR(14) / close * 100 */
  atrPct: number;
  /** Last closed bar body return in ATR units, direction-aligned */
  barReturn1Atr: number;
  /** 3-bar cumulative return in ATR units, direction-aligned */
  barReturn3Atr: number;
  /** Distance from entry to stop-loss in ATR units */
  slDistanceAtr: number;
  /** Distance from entry to target1 in ATR units */
  t1DistanceAtr: number;
  /** Reward-to-risk ratio (t1 / sl) */
  rrRatio: number;
  /** Normalized IST session progress: 0.0 at 09:15 IST -> 1.0 at 15:30 IST */
  sessionProgressIst: number;
  /** Raw snapshot values for auditability */
  rawClose: number;
  rawAtr14: number;
  rawRsi14: number | null;
  rawAdx14: number | null;
  rawVwap: number | null;
  rawRelVol: number | null;
  regime: MarketRegimeBucket;
  signalBarTimestampMs: number;
}

export interface SignalFeatureOutcomeRecord {
  id: string;
  symbol: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  strategyId: StrategyId | ValidationModelId;
  modelId: ValidationModelId;
  direction: "BUY" | "SHORT";
  regime: MarketRegimeBucket;
  signalTsMs: number;
  signalTimeIso: string;
  entryTsMs: number | null;
  entryPrice: number;
  stopLoss: number;
  target1: number;
  predictedProbWin: number; // 0..1
  features: PointInTimeFeatureVector;
  outcome: SignalOutcomeLabel;
  actualWin: boolean | null;
  quantity: number | null;
  grossPnlInr: number | null;
  costsInr: number | null;
  netPnlInr: number | null;
  rMultiple: number | null;
  exitTsMs: number | null;
  splitBucket: "TRAIN" | "VALIDATION" | "TEST" | "LIVE";
  loggedAt: string;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(min, Math.min(max, v));
}

function round4(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}

/**
 * Extracts strictly causal features using ONLY closed candles `[0 .. signalBarIndex]`.
 * Never inspects `candles[signalBarIndex + 1 ...]` under any circumstance.
 */
export function extractSignalTimeFeatures(params: {
  candles: OHLCVCandle[];
  signalBarIndex: number;
  direction: "BUY" | "SHORT";
  stopLoss: number;
  target1: number;
}): PointInTimeFeatureVector | null {
  const { candles, signalBarIndex, direction, stopLoss, target1 } = params;
  if (signalBarIndex < 15 || signalBarIndex >= candles.length) {
    return null;
  }

  // Strictly causal slice — future bars physically excluded before any computation
  const slice = candles.slice(0, signalBarIndex + 1);
  const last = slice[slice.length - 1];
  const prev3 = slice[slice.length - 4] ?? slice[0];
  const closes = slice.map((c) => c.close);

  const atr14 = calculateTrueATR(slice, 14);
  if (atr14 === null || atr14 <= 0 || last.close <= 0) {
    return null;
  }

  const ema9 = calculateEMA(closes, 9);
  const ema20 = calculateEMA(closes, 20);
  const rsi14 = calculateWilderRSI(closes, 14);
  const adxObj = calculateWilderADX(slice, 14);
  const vwap = calculateSessionVWAP(slice);
  const relVol = calculateRelativeVolume(slice, 10);
  const regime = detectMarketRegimeFromCandles(slice) as MarketRegimeBucket;

  const sign = direction === "BUY" ? 1 : -1;
  const slDist = Math.abs(last.close - stopLoss);
  const t1Dist = Math.abs(target1 - last.close);

  const ist = new Date(last.timestamp + 5.5 * 3600_000);
  const istMins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const sessionProgressIst = clamp((istMins - (9 * 60 + 15)) / (6 * 60 + 15), 0, 1);

  return {
    ema9DistAtr: round4(ema9 !== null ? clamp(((last.close - ema9) / atr14) * sign, -4, 4) : 0),
    ema20DistAtr: round4(ema20 !== null ? clamp(((last.close - ema20) / atr14) * sign, -4, 4) : 0),
    emaSpreadAtr: round4(
      ema9 !== null && ema20 !== null ? clamp(((ema9 - ema20) / atr14) * sign, -4, 4) : 0
    ),
    vwapDistAtr: round4(vwap !== null ? clamp(((last.close - vwap) / atr14) * sign, -4, 4) : 0),
    rsiCenteredAligned: round4(rsi14 !== null ? clamp(((rsi14 - 50) / 50) * sign, -1, 1) : 0),
    adxNorm: round4(adxObj.adx !== null ? clamp(adxObj.adx / 50, 0, 1) : 0.25),
    relVolExcess: round4(relVol !== null ? clamp(relVol - 1.0, -1, 3) : 0),
    atrPct: round4(clamp((atr14 / last.close) * 100, 0, 15)),
    barReturn1Atr: round4(clamp(((last.close - last.open) / atr14) * sign, -3, 3)),
    barReturn3Atr: round4(clamp(((last.close - prev3.close) / atr14) * sign, -4, 4)),
    slDistanceAtr: round4(clamp(slDist / atr14, 0.2, 6)),
    t1DistanceAtr: round4(clamp(t1Dist / atr14, 0.2, 10)),
    rrRatio: round4(slDist > 0 ? clamp(t1Dist / slDist, 0.5, 6) : 1.5),
    sessionProgressIst: round4(sessionProgressIst),
    rawClose: Math.round(last.close * 100) / 100,
    rawAtr14: Math.round(atr14 * 100) / 100,
    rawRsi14: rsi14 !== null ? Math.round(rsi14 * 10) / 10 : null,
    rawAdx14: adxObj.adx !== null ? Math.round(adxObj.adx * 10) / 10 : null,
    rawVwap: vwap !== null ? Math.round(vwap * 100) / 100 : null,
    rawRelVol: relVol !== null ? Math.round(relVol * 100) / 100 : null,
    regime,
    signalBarTimestampMs: last.timestamp,
  };
}

export const MODEL_FEATURE_NAMES = [
  "ema9DistAtr",
  "ema20DistAtr",
  "emaSpreadAtr",
  "vwapDistAtr",
  "rsiCenteredAligned",
  "adxNorm",
  "relVolExcess",
  "atrPct",
  "barReturn1Atr",
  "barReturn3Atr",
  "slDistanceAtr",
  "t1DistanceAtr",
  "rrRatio",
  "sessionProgressIst",
] as const;

/**
 * Converts a PointInTimeFeatureVector into a fixed-length numeric array for linear/logistic models.
 */
export function buildModelFeatureVector(f: PointInTimeFeatureVector): number[] {
  return [
    f.ema9DistAtr,
    f.ema20DistAtr,
    f.emaSpreadAtr,
    f.vwapDistAtr,
    f.rsiCenteredAligned,
    f.adxNorm,
    f.relVolExcess,
    f.atrPct,
    f.barReturn1Atr,
    f.barReturn3Atr,
    f.slDistanceAtr,
    f.t1DistanceAtr,
    f.rrRatio,
    f.sessionProgressIst,
  ];
}
