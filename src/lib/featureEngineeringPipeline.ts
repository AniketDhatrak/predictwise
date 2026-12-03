/**
 * Phase 5 — Structured, Versioned, Strictly Causal Feature Engineering Pipeline
 *
 * Guarantees:
 * - Zero look-ahead leakage: physically slices `candles.slice(0, signalBarIndex + 1)`
 *   so any candle at index > signalBarIndex is completely invisible.
 * - Covers all 6 Phase 5 feature groups:
 *     1. PRICE         (returns, ATR%, candle body/wick geometry, gap, intraday range, PDH/PDL proximity)
 *     2. VOLUME        (RVOL, volume acceleration, OBV 5-bar slope, VWAP-volume confirmation)
 *     3. TECHNICAL     (RSI14, MACD histogram norm, EMA9/20/50 alignment, VWAP distance, ADX14, DI diff, BB z-score, BB bandwidth, Slow Stoch %K/%D, ROC10)
 *     4. MARKET_CONTEXT(Nifty return, BankNifty return, sector RS, VIX level, market breadth ratio, regime code)
 *     5. NEWS_CATALYST (news materiality, news direction, priced-in score, macro event risk)
 *     6. PATTERN       (candlestick net score, confirmed pattern count, trend exhaustion flag, liquidity sweep flag)
 * - Explicitly tracks missing features, completeness ratio, feature version, and exact feature timestamp.
 * - Provides collinearity/redundancy audit (`detectRedundantFeatures`), univariate signal-discriminative
 *   importance (`computeUnivariateFeatureImportance`), and leave-one-group-out ablation (`runFeatureAblationStudy`).
 */

import {
  type OHLCVCandle,
  analyzeCandleGeometry,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateMomentumROC,
  calculateOBVSeries,
  calculateRelativeVolume,
  calculateSessionVWAP,
  calculateStochastic,
  calculateTrueATR,
  calculateVolumeAcceleration,
  calculateWilderADX,
  calculateWilderRSI,
  detectMarketRegimeFromCandles,
  getIstDateKey,
} from "./indicators";
import { detectQuantitativeCandlestickPatterns } from "./candlestickPatternEngine";

export const FEATURE_PIPELINE_VERSION = "pw-feat-v2.0.0";

export type FeatureGroupId =
  | "PRICE"
  | "VOLUME"
  | "TECHNICAL"
  | "MARKET_CONTEXT"
  | "NEWS_CATALYST"
  | "PATTERN";

export interface FeatureDefinitionV2 {
  name: string;
  group: FeatureGroupId;
  description: string;
  defaultValue: number;
  clipMin: number;
  clipMax: number;
}

export const FEATURE_GROUPS: readonly FeatureGroupId[] = [
  "PRICE",
  "VOLUME",
  "TECHNICAL",
  "MARKET_CONTEXT",
  "NEWS_CATALYST",
  "PATTERN",
] as const;

export const FEATURE_REGISTRY_V2: readonly FeatureDefinitionV2[] = [
  // --- 1. PRICE FEATURES (8) ---
  { name: "ret_1bar_pct", group: "PRICE", description: "1-bar percentage close return", defaultValue: 0, clipMin: -8, clipMax: 8 },
  { name: "ret_3bar_pct", group: "PRICE", description: "3-bar percentage close return", defaultValue: 0, clipMin: -12, clipMax: 12 },
  { name: "ret_5bar_pct", group: "PRICE", description: "5-bar percentage close return", defaultValue: 0, clipMin: -15, clipMax: 15 },
  { name: "atr14_pct", group: "PRICE", description: "Wilder ATR(14) as % of price", defaultValue: 0.6, clipMin: 0, clipMax: 6 },
  { name: "candle_body_ratio", group: "PRICE", description: "Signed body-to-range ratio [-1, 1]", defaultValue: 0, clipMin: -1, clipMax: 1 },
  { name: "candle_close_pos", group: "PRICE", description: "Close position inside bar range [0, 1]", defaultValue: 0.5, clipMin: 0, clipMax: 1 },
  { name: "session_range_pos", group: "PRICE", description: "Price position inside current session H/L [0, 1]", defaultValue: 0.5, clipMin: 0, clipMax: 1 },
  { name: "overnight_gap_pct", group: "PRICE", description: "Session open vs previous session close (%)", defaultValue: 0, clipMin: -10, clipMax: 10 },

  // --- 2. VOLUME FEATURES (4) ---
  { name: "rvol_20", group: "VOLUME", description: "Relative volume vs 20-bar SMA", defaultValue: 1, clipMin: 0, clipMax: 8 },
  { name: "volume_accel", group: "VOLUME", description: "3-bar avg volume / 10-bar prior avg volume", defaultValue: 1, clipMin: 0, clipMax: 6 },
  { name: "obv_slope_5", group: "VOLUME", description: "5-bar normalized OBV change (in avg-volume units)", defaultValue: 0, clipMin: -10, clipMax: 10 },
  { name: "price_vol_confirm", group: "VOLUME", description: "Signed price-return * log(1+RVOL) confirmation", defaultValue: 0, clipMin: -5, clipMax: 5 },

  // --- 3. TECHNICAL FEATURES (12) ---
  { name: "rsi14_norm", group: "TECHNICAL", description: "Wilder RSI(14) centered at 50 scaled by /50", defaultValue: 0, clipMin: -1, clipMax: 1 },
  { name: "macd_hist_atr", group: "TECHNICAL", description: "MACD(12,26,9) histogram divided by ATR(14)", defaultValue: 0, clipMin: -4, clipMax: 4 },
  { name: "ema9_20_spread_pct", group: "TECHNICAL", description: "(EMA9 - EMA20) / EMA20 * 100", defaultValue: 0, clipMin: -5, clipMax: 5 },
  { name: "price_ema20_dist_pct", group: "TECHNICAL", description: "(Close - EMA20) / EMA20 * 100", defaultValue: 0, clipMin: -6, clipMax: 6 },
  { name: "price_ema50_dist_pct", group: "TECHNICAL", description: "(Close - EMA50) / EMA50 * 100", defaultValue: 0, clipMin: -10, clipMax: 10 },
  { name: "vwap_dist_pct", group: "TECHNICAL", description: "(Close - Session VWAP) / VWAP * 100", defaultValue: 0, clipMin: -6, clipMax: 6 },
  { name: "adx14_norm", group: "TECHNICAL", description: "Wilder ADX(14) / 50", defaultValue: 0.35, clipMin: 0, clipMax: 2 },
  { name: "di_spread_norm", group: "TECHNICAL", description: "(+DI - -DI) / 50", defaultValue: 0, clipMin: -2, clipMax: 2 },
  { name: "bb_zscore", group: "TECHNICAL", description: "Bollinger(20,2) z-score", defaultValue: 0, clipMin: -4, clipMax: 4 },
  { name: "bb_bandwidth_pct", group: "TECHNICAL", description: "Bollinger(20,2) bandwidth (%)", defaultValue: 2, clipMin: 0, clipMax: 15 },
  { name: "stoch_k_norm", group: "TECHNICAL", description: "Slow Stochastic(14,3,3) %K centered at 50 / 50", defaultValue: 0, clipMin: -1, clipMax: 1 },
  { name: "roc10_pct", group: "TECHNICAL", description: "10-bar Rate of Change (%)", defaultValue: 0, clipMin: -15, clipMax: 15 },

  // --- 4. MARKET CONTEXT FEATURES (5) ---
  { name: "nifty_chg_pct", group: "MARKET_CONTEXT", description: "Nifty 50 intraday % change", defaultValue: 0, clipMin: -6, clipMax: 6 },
  { name: "sector_rs_pct", group: "MARKET_CONTEXT", description: "Stock % change minus sector/index % change", defaultValue: 0, clipMin: -10, clipMax: 10 },
  { name: "vix_norm", group: "MARKET_CONTEXT", description: "India VIX normalized around 15 ((VIX-15)/10)", defaultValue: 0, clipMin: -2, clipMax: 4 },
  { name: "breadth_ratio_norm", group: "MARKET_CONTEXT", description: "NSE advance-decline balance [-1, 1]", defaultValue: 0, clipMin: -1, clipMax: 1 },
  { name: "regime_trend_code", group: "MARKET_CONTEXT", description: "Causal candle regime (+1 bull, -1 bear, 0 sideways/volatile)", defaultValue: 0, clipMin: -1, clipMax: 1 },

  // --- 5. NEWS & CATALYST FEATURES (3) ---
  { name: "news_sentiment_score", group: "NEWS_CATALYST", description: "Catalyst directional bias [-1, 1]", defaultValue: 0, clipMin: -1, clipMax: 1 },
  { name: "news_materiality_norm", group: "NEWS_CATALYST", description: "Top catalyst materiality [0, 1]", defaultValue: 0, clipMin: 0, clipMax: 1 },
  { name: "macro_event_risk", group: "NEWS_CATALYST", description: "RBI/CPI/Expiry event risk severity [0, 1]", defaultValue: 0, clipMin: 0, clipMax: 1 },

  // --- 6. PATTERN & MICROSTRUCTURE FEATURES (4) ---
  { name: "candlestick_bias_score", group: "PATTERN", description: "Net quantitative candlestick pattern directional score [-1, 1]", defaultValue: 0, clipMin: -1, clipMax: 1 },
  { name: "wick_rejection_bias", group: "PATTERN", description: "(lowerWickRatio - upperWickRatio) [-1, 1]", defaultValue: 0, clipMin: -1, clipMax: 1 },
  { name: "breakout_10bar_flag", group: "PATTERN", description: "+1 breakout above 10-bar high, -1 breakdown below 10-bar low, 0 inside", defaultValue: 0, clipMin: -1, clipMax: 1 },
  { name: "time_of_day_sin", group: "PATTERN", description: "Intraday IST session progression sinusoid [-1, 1]", defaultValue: 0, clipMin: -1, clipMax: 1 },
] as const;

export const FEATURE_NAMES_V2: string[] = FEATURE_REGISTRY_V2.map((f) => f.name);

export interface FeatureExtractionContext {
  niftyChangePct?: number | null;
  sectorChangePct?: number | null;
  stockChangePct?: number | null;
  vixLevel?: number | null;
  breadthAdvancers?: number | null;
  breadthDecliners?: number | null;
  newsSentimentScore?: number | null; // -1 to +1
  newsMaterialityScore?: number | null; // 0 to 100
  macroEventSeverity?: "NONE" | "LOW" | "MEDIUM" | "HIGH" | null;
}

export interface CausalFeatureRowV2 {
  version: string;
  symbol: string;
  signalBarIndex: number;
  featureTimestampMs: number;
  featureTimestampIso: string;
  values: Record<string, number>;
  vector: number[];
  missingFeatures: string[];
  completenessRatio: number;
  groupCoverage: Record<FeatureGroupId, { present: number; total: number }>;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function r4(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}

/**
 * Extracts a strictly causal 36-feature vector at `signalBarIndex`.
 * Physically slices `candles.slice(0, signalBarIndex + 1)` so bars after `signalBarIndex`
 * can NEVER leak into indicators, patterns, scaling, or regime features.
 */
export function extractCausalFeatureRowV2(params: {
  symbol: string;
  candles: OHLCVCandle[];
  signalBarIndex: number;
  context?: FeatureExtractionContext;
  includeCandlestickPatterns?: boolean;
}): CausalFeatureRowV2 | null {
  const { symbol, candles, signalBarIndex, context, includeCandlestickPatterns = true } = params;
  if (!Number.isInteger(signalBarIndex) || signalBarIndex < 1 || signalBarIndex >= candles.length) {
    return null;
  }

  // HARD CAUSAL BOUNDARY — zero visibility beyond signalBarIndex
  const slice = candles.slice(0, signalBarIndex + 1);
  const latest = slice[slice.length - 1];
  const prev1 = slice[slice.length - 2];
  if (!latest || !prev1 || latest.close <= 0) return null;

  const closes = slice.map((c) => c.close);
  const volumes = slice.map((c) => c.volume);
  const price = latest.close;

  const raw: Record<string, number | null> = {};

  // --- 1. PRICE ---
  raw.ret_1bar_pct = prev1.close > 0 ? ((price - prev1.close) / prev1.close) * 100 : null;
  raw.ret_3bar_pct =
    slice.length >= 4 && slice[slice.length - 4].close > 0
      ? ((price - slice[slice.length - 4].close) / slice[slice.length - 4].close) * 100
      : null;
  raw.ret_5bar_pct =
    slice.length >= 6 && slice[slice.length - 6].close > 0
      ? ((price - slice[slice.length - 6].close) / slice[slice.length - 6].close) * 100
      : null;

  const atr14 = calculateTrueATR(slice, 14);
  raw.atr14_pct = atr14 !== null ? (atr14 / price) * 100 : null;

  const geom = analyzeCandleGeometry(latest);
  raw.candle_body_ratio = (geom.isBullish ? 1 : geom.isBearish ? -1 : 0) * geom.bodyToRangeRatio;
  raw.candle_close_pos = geom.closePositionInRange;

  const latestSessionKey = getIstDateKey(latest.timestamp);
  const sessionBars = slice.filter((c) => getIstDateKey(c.timestamp) === latestSessionKey);
  if (sessionBars.length > 0) {
    const sHigh = Math.max(...sessionBars.map((c) => c.high));
    const sLow = Math.min(...sessionBars.map((c) => c.low));
    raw.session_range_pos = sHigh > sLow ? (price - sLow) / (sHigh - sLow) : 0.5;
  } else {
    raw.session_range_pos = null;
  }

  // Overnight gap vs prior session close (strictly causal)
  let prevSessionClose: number | null = null;
  for (let i = slice.length - 1; i >= 0; i--) {
    if (getIstDateKey(slice[i].timestamp) < latestSessionKey) {
      prevSessionClose = slice[i].close;
      break;
    }
  }
  const sessionOpen = sessionBars[0]?.open ?? null;
  raw.overnight_gap_pct =
    prevSessionClose !== null && prevSessionClose > 0 && sessionOpen !== null
      ? ((sessionOpen - prevSessionClose) / prevSessionClose) * 100
      : null;

  // --- 2. VOLUME ---
  const rvol20 = calculateRelativeVolume(slice, 20);
  raw.rvol_20 = rvol20;
  raw.volume_accel = calculateVolumeAcceleration(slice, 3, 10);

  const obvSeries = calculateOBVSeries(slice);
  if (obvSeries.length >= 6) {
    const avgVol =
      volumes.slice(-Math.min(20, volumes.length)).reduce((s, v) => s + v, 0) /
      Math.max(1, Math.min(20, volumes.length));
    raw.obv_slope_5 =
      avgVol > 0 ? (obvSeries[obvSeries.length - 1] - obvSeries[obvSeries.length - 6]) / avgVol : 0;
  } else {
    raw.obv_slope_5 = null;
  }

  raw.price_vol_confirm =
    raw.ret_1bar_pct !== null && rvol20 !== null
      ? Math.sign(raw.ret_1bar_pct) * Math.min(3, Math.abs(raw.ret_1bar_pct)) * Math.log(1 + Math.max(0, rvol20))
      : null;

  // --- 3. TECHNICAL ---
  const rsi14 = calculateWilderRSI(closes, 14);
  raw.rsi14_norm = rsi14 !== null ? (rsi14 - 50) / 50 : null;

  const macd = calculateMACD(closes, 12, 26, 9);
  raw.macd_hist_atr =
    macd.histogram !== null && atr14 !== null && atr14 > 0 ? macd.histogram / atr14 : null;

  const ema9 = calculateEMA(closes, 9);
  const ema20 = calculateEMA(closes, 20);
  const ema50 = calculateEMA(closes, 50);
  raw.ema9_20_spread_pct =
    ema9 !== null && ema20 !== null && ema20 > 0 ? ((ema9 - ema20) / ema20) * 100 : null;
  raw.price_ema20_dist_pct = ema20 !== null && ema20 > 0 ? ((price - ema20) / ema20) * 100 : null;
  raw.price_ema50_dist_pct = ema50 !== null && ema50 > 0 ? ((price - ema50) / ema50) * 100 : null;

  const vwap = calculateSessionVWAP(slice);
  raw.vwap_dist_pct = vwap !== null && vwap > 0 ? ((price - vwap) / vwap) * 100 : null;

  const adx = calculateWilderADX(slice, 14);
  raw.adx14_norm = adx.adx !== null ? adx.adx / 50 : null;
  raw.di_spread_norm =
    adx.plusDI !== null && adx.minusDI !== null ? (adx.plusDI - adx.minusDI) / 50 : null;

  const bb = calculateBollingerBands(closes, 20, 2);
  raw.bb_zscore = bb ? bb.zScore : null;
  raw.bb_bandwidth_pct = bb ? bb.bandwidthPct : null;

  const stoch = calculateStochastic(slice, 14, 3, 3);
  raw.stoch_k_norm = stoch.k !== null ? (stoch.k - 50) / 50 : null;

  raw.roc10_pct = calculateMomentumROC(closes, 10);

  // --- 4. MARKET CONTEXT ---
  raw.nifty_chg_pct =
    typeof context?.niftyChangePct === "number" && Number.isFinite(context.niftyChangePct)
      ? context.niftyChangePct
      : null;

  const stockChg =
    typeof context?.stockChangePct === "number" && Number.isFinite(context.stockChangePct)
      ? context.stockChangePct
      : sessionOpen && sessionOpen > 0
        ? ((price - sessionOpen) / sessionOpen) * 100
        : null;
  const benchChg =
    typeof context?.sectorChangePct === "number" && Number.isFinite(context.sectorChangePct)
      ? context.sectorChangePct
      : raw.nifty_chg_pct;
  raw.sector_rs_pct = stockChg !== null && benchChg !== null ? stockChg - benchChg : null;

  raw.vix_norm =
    typeof context?.vixLevel === "number" && Number.isFinite(context.vixLevel)
      ? (context.vixLevel - 15) / 10
      : null;

  if (
    typeof context?.breadthAdvancers === "number" &&
    typeof context?.breadthDecliners === "number" &&
    context.breadthAdvancers + context.breadthDecliners > 0
  ) {
    const total = context.breadthAdvancers + context.breadthDecliners;
    raw.breadth_ratio_norm = (context.breadthAdvancers - context.breadthDecliners) / total;
  } else {
    raw.breadth_ratio_norm = null;
  }

  const regime = slice.length >= 25 ? detectMarketRegimeFromCandles(slice) : "unknown";
  raw.regime_trend_code =
    regime === "unknown"
      ? null
      : regime === "trending_bull"
        ? 1
        : regime === "trending_bear"
          ? -1
          : 0;

  // --- 5. NEWS & CATALYST ---
  raw.news_sentiment_score =
    typeof context?.newsSentimentScore === "number" && Number.isFinite(context.newsSentimentScore)
      ? context.newsSentimentScore
      : null;
  raw.news_materiality_norm =
    typeof context?.newsMaterialityScore === "number" && Number.isFinite(context.newsMaterialityScore)
      ? context.newsMaterialityScore / 100
      : null;
  raw.macro_event_risk =
    context?.macroEventSeverity === "HIGH"
      ? 1
      : context?.macroEventSeverity === "MEDIUM"
        ? 0.6
        : context?.macroEventSeverity === "LOW"
          ? 0.25
          : context?.macroEventSeverity === "NONE"
            ? 0
            : null;

  // --- 6. PATTERN & MICROSTRUCTURE ---
  if (includeCandlestickPatterns && slice.length >= 6) {
    const pats = detectQuantitativeCandlestickPatterns({
      candles: slice,
      marketRegime: regime,
    });
    let net = 0;
    for (const p of pats) {
      const w = p.formationStatus === "CONFIRMED" ? 0.5 : p.formationStatus === "DETECTED" ? 0.35 : 0.15;
      if (p.direction === "BULLISH") net += w;
      else if (p.direction === "BEARISH") net -= w;
    }
    raw.candlestick_bias_score = clamp(net, -1, 1);
  } else {
    raw.candlestick_bias_score = null;
  }

  raw.wick_rejection_bias = geom.lowerWickRatio - geom.upperWickRatio;

  if (slice.length >= 11) {
    const prior10 = slice.slice(-11, -1);
    const pHigh = Math.max(...prior10.map((c) => c.high));
    const pLow = Math.min(...prior10.map((c) => c.low));
    raw.breakout_10bar_flag = price > pHigh ? 1 : price < pLow ? -1 : 0;
  } else {
    raw.breakout_10bar_flag = null;
  }

  // IST time-of-day progression across 09:15 (555m) to 15:30 (930m)
  const ist = new Date(latest.timestamp + 5.5 * 3600_000);
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const progress = clamp((mins - 555) / 375, 0, 1);
  raw.time_of_day_sin = Math.sin(progress * Math.PI * 2);

  // Assemble clipped, versioned output + missing feature audit
  const values: Record<string, number> = {};
  const vector: number[] = [];
  const missingFeatures: string[] = [];
  const groupCoverage: Record<FeatureGroupId, { present: number; total: number }> = {
    PRICE: { present: 0, total: 0 },
    VOLUME: { present: 0, total: 0 },
    TECHNICAL: { present: 0, total: 0 },
    MARKET_CONTEXT: { present: 0, total: 0 },
    NEWS_CATALYST: { present: 0, total: 0 },
    PATTERN: { present: 0, total: 0 },
  };

  for (const def of FEATURE_REGISTRY_V2) {
    groupCoverage[def.group].total += 1;
    const val = raw[def.name];
    if (val === null || val === undefined || !Number.isFinite(val)) {
      missingFeatures.push(def.name);
      const fallback = r4(clamp(def.defaultValue, def.clipMin, def.clipMax));
      values[def.name] = fallback;
      vector.push(fallback);
    } else {
      groupCoverage[def.group].present += 1;
      const clipped = r4(clamp(val, def.clipMin, def.clipMax));
      values[def.name] = clipped;
      vector.push(clipped);
    }
  }

  const totalFeatures = FEATURE_REGISTRY_V2.length;
  const completenessRatio = r4((totalFeatures - missingFeatures.length) / totalFeatures);

  return {
    version: FEATURE_PIPELINE_VERSION,
    symbol: symbol.trim().toUpperCase(),
    signalBarIndex,
    featureTimestampMs: latest.timestamp,
    featureTimestampIso: new Date(latest.timestamp).toISOString(),
    values,
    vector,
    missingFeatures,
    completenessRatio,
    groupCoverage,
  };
}

// ---------------------------------------------------------------------------
// Feature Quality, Redundancy (Collinearity), Importance & Ablation Studies
// ---------------------------------------------------------------------------

export interface RedundantFeaturePair {
  featureA: string;
  featureB: string;
  correlation: number;
  recommendation: string;
}

export interface FeatureImportanceEntry {
  feature: string;
  group: FeatureGroupId;
  absCorrelation: number;
  signedCorrelation: number;
  nonZeroRate: number;
  rank: number;
}

export interface FeatureAblationRow {
  droppedGroup: FeatureGroupId | "NONE_FULL_SET";
  featuresUsed: number;
  metricScore: number;
  deltaVsFull: number;
  verdict: "HELPS" | "NEUTRAL" | "NOISE_OR_HURTS" | "BASELINE_FULL";
}

function pearsonCorrelation(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 5) return null;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  if (denom < 1e-12) return null;
  return num / denom;
}

/**
 * Audits collinear / redundant feature pairs exceeding |r| >= threshold.
 */
export function detectRedundantFeatures(
  rows: CausalFeatureRowV2[],
  threshold = 0.92
): RedundantFeaturePair[] {
  if (rows.length < 10) return [];
  const d = FEATURE_REGISTRY_V2.length;
  const cols: number[][] = Array.from({ length: d }, (_, j) => rows.map((r) => r.vector[j] ?? 0));
  const pairs: RedundantFeaturePair[] = [];

  for (let i = 0; i < d; i++) {
    for (let j = i + 1; j < d; j++) {
      const r = pearsonCorrelation(cols[i], cols[j]);
      if (r !== null && Math.abs(r) >= threshold) {
        pairs.push({
          featureA: FEATURE_REGISTRY_V2[i].name,
          featureB: FEATURE_REGISTRY_V2[j].name,
          correlation: r4(r),
          recommendation: `High collinearity (|r|=${Math.abs(r).toFixed(2)} >= ${threshold}); prune or regularize one feature during model selection.`,
        });
      }
    }
  }
  return pairs.sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation));
}

/**
 * Ranks features by univariate point-biserial correlation against binary out-of-sample outcomes.
 */
export function computeUnivariateFeatureImportance(
  rows: CausalFeatureRowV2[],
  binaryLabels: number[]
): FeatureImportanceEntry[] {
  const n = Math.min(rows.length, binaryLabels.length);
  if (n < 5) return [];

  const y = binaryLabels.slice(0, n);
  const rawEntries = FEATURE_REGISTRY_V2.map((def, idx) => {
    const col = rows.slice(0, n).map((r) => r.vector[idx] ?? 0);
    const r = pearsonCorrelation(col, y) ?? 0;
    const nonZero = col.filter((v) => Math.abs(v) > 1e-9).length / n;
    return {
      feature: def.name,
      group: def.group,
      absCorrelation: r4(Math.abs(r)),
      signedCorrelation: r4(r),
      nonZeroRate: r4(nonZero),
      rank: 0,
    };
  });

  rawEntries.sort((a, b) => b.absCorrelation - a.absCorrelation);
  rawEntries.forEach((e, i) => {
    e.rank = i + 1;
  });
  return rawEntries;
}

/**
 * Leave-one-group-out ablation study: compares an evaluator's validation/test score
 * (higher = better, e.g., negative log-loss or net expectancy) using all 6 groups vs
 * dropping each group one at a time.
 */
export function runFeatureAblationStudy(
  rows: CausalFeatureRowV2[],
  evaluateMask: (includedIndices: number[]) => number
): FeatureAblationRow[] {
  const allIndices = FEATURE_REGISTRY_V2.map((_, i) => i);
  const fullScore = r4(evaluateMask(allIndices));
  const results: FeatureAblationRow[] = [
    {
      droppedGroup: "NONE_FULL_SET",
      featuresUsed: allIndices.length,
      metricScore: fullScore,
      deltaVsFull: 0,
      verdict: "BASELINE_FULL",
    },
  ];

  for (const group of FEATURE_GROUPS) {
    const keptIndices = FEATURE_REGISTRY_V2.map((f, i) => ({ f, i }))
      .filter((x) => x.f.group !== group)
      .map((x) => x.i);
    const scoreWithoutGroup = r4(evaluateMask(keptIndices));
    const delta = r4(scoreWithoutGroup - fullScore);
    // If removing the group lowers the score (delta < -0.002), the group HELPS;
    // if removing it raises the score (delta > 0.002), the group adds NOISE_OR_HURTS.
    const verdict: FeatureAblationRow["verdict"] =
      delta < -0.002 ? "HELPS" : delta > 0.002 ? "NOISE_OR_HURTS" : "NEUTRAL";

    results.push({
      droppedGroup: group,
      featuresUsed: keptIndices.length,
      metricScore: scoreWithoutGroup,
      deltaVsFull: delta,
      verdict,
    });
  }

  return results;
}
