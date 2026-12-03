/**
 * Canonical OHLCV validation & technical indicator engine.
 *
 * All calculations use standard reference formulas:
 * - EMA: SMA-seeded exponential moving average
 * - RSI: Wilder's smoothed RSI(14)
 * - ATR: Wilder's True Range ATR(14) from actual High/Low/Close
 * - MACD: EMA(12) - EMA(26), Signal = EMA(9) of MACD line, Histogram = MACD - Signal
 * - VWAP: Session-reset cumulative sum(TypicalPrice * Volume) / sum(Volume); returns null if volume is missing
 * - ADX: Wilder's Directional Movement Index (+DI, -DI, DX, smoothed ADX)
 *
 * Never fabricates volume, high/low ranges, or silently masks missing OHLCV fields.
 */

import { isNseMarketHoliday } from "./marketHolidays";

export interface OHLCVCandle {
  /** Unix epoch in milliseconds */
  timestamp: number;
  /** ISO date or datetime string (YYYY-MM-DD or YYYY-MM-DDTHH:mm) */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CandleIntegrityReport {
  candles: OHLCVCandle[];
  totalInput: number;
  validCount: number;
  duplicatesRemoved: number;
  invalidRowsDropped: number;
  holidayBarsDropped: number;
  corruptSpikeRowsDropped: number;
  frozenZeroRangeBars: number;
  missingBarGaps: number;
  formingCandleDropped: boolean;
  lastCompletedCandleMs: number | null;
  hasCompleteOhlcv: boolean;
  hasValidVolume: boolean;
  zeroVolumeBars: number;
  isStale: boolean;
  staleAgeMs: number | null;
  issues: string[];
}

export interface ValidateCandlesOptions {
  /** Expected interval between bars in milliseconds (e.g., 300_000 for 5m, 86_400_000 for 1d) */
  expectedIntervalMs?: number;
  /** Maximum acceptable age of latest bar in ms before marking stale */
  maxStaleAgeMs?: number;
  /** Reference current time in ms (injectable for deterministic testing) */
  nowMs?: number;
  /** Enforce NSE intraday session hours (09:15–15:30 IST) and drop NSE holiday bars */
  enforceNseSessionHours?: boolean;
  /** Exclude any in-progress unclosed bar where (timestamp + expectedIntervalMs > nowMs) */
  closedCandlesOnly?: boolean;
  /** Max allowed single-bar intraday price jump ratio before flagging corrupt feed spike (default 0.25 = 25%) */
  maxIntradayBarJumpRatio?: number;
}

function isFinitePositive(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

function isFiniteNonNegative(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}

export function isWithinNseIntradayHours(timestampMs: number): boolean {
  const istDate = new Date(timestampMs + 5.5 * 60 * 60 * 1000);
  const minutes = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
  return minutes >= 9 * 60 + 15 && minutes <= 15 * 60 + 30;
}

export function getIstDateKey(timestampMs: number): string {
  const istDate = new Date(timestampMs + 5.5 * 60 * 60 * 1000);
  return istDate.toISOString().slice(0, 10);
}

/**
 * Separates strictly closed candles from any currently forming (unclosed) candle.
 * - For intraday intervals (1m/5m/15m): a bar starting at `c.timestamp` is fully closed iff
 *   `c.timestamp + intervalMs <= nowMs`.
 * - For daily intervals (`intervalMs >= 86_400_000`): a bar from today IST is only closed
 *   at or after 15:30 IST; prior session dates are always closed.
 */
export function splitClosedAndFormingCandles(
  candles: OHLCVCandle[],
  intervalMs: number,
  nowMs = Date.now()
): {
  closedCandles: OHLCVCandle[];
  formingCandle: OHLCVCandle | null;
} {
  if (!candles.length || !Number.isFinite(intervalMs) || intervalMs <= 0) {
    return { closedCandles: [...candles], formingCandle: null };
  }

  const closedCandles: OHLCVCandle[] = [];
  let formingCandle: OHLCVCandle | null = null;

  const isDaily = intervalMs >= 86_400_000;
  const todayIst = getIstDateKey(nowMs);
  const nowIst = new Date(nowMs + 5.5 * 3600_000);
  const nowIstMins = nowIst.getUTCHours() * 60 + nowIst.getUTCMinutes();
  const isTodaySessionClosed = nowIstMins >= 15 * 60 + 30 || nowIst.getUTCDay() === 0 || nowIst.getUTCDay() === 6;

  for (const c of candles) {
    let isClosed: boolean;
    if (isDaily) {
      const barDateIst = getIstDateKey(c.timestamp);
      isClosed = barDateIst < todayIst || (barDateIst === todayIst && isTodaySessionClosed);
    } else {
      isClosed = c.timestamp + intervalMs <= nowMs;
    }

    if (isClosed) {
      closedCandles.push(c);
    } else {
      formingCandle = c;
    }
  }

  return { closedCandles, formingCandle };
}

/**
 * Validates, deduplicates, chronologically sorts, and checks integrity of OHLCV candles.
 */
export function validateAndSanitizeCandles(
  rawCandles: Partial<OHLCVCandle>[],
  options: ValidateCandlesOptions = {}
): CandleIntegrityReport {
  const {
    expectedIntervalMs,
    maxStaleAgeMs,
    nowMs = Date.now(),
    enforceNseSessionHours = false,
    closedCandlesOnly = false,
    maxIntradayBarJumpRatio = 0.25,
  } = options;

  const issues: string[] = [];
  let invalidRowsDropped = 0;
  let holidayBarsDropped = 0;
  let corruptSpikeRowsDropped = 0;
  let duplicatesRemoved = 0;

  const byTimestamp = new Map<number, OHLCVCandle>();

  for (const raw of rawCandles || []) {
    const ts =
      typeof raw.timestamp === "number" && Number.isFinite(raw.timestamp)
        ? raw.timestamp
        : raw.date
          ? Date.parse(raw.date)
          : NaN;

    if (!Number.isFinite(ts) || ts <= 0) {
      invalidRowsDropped++;
      continue;
    }

    if (enforceNseSessionHours) {
      if (isNseMarketHoliday(getIstDateKey(ts))) {
        holidayBarsDropped++;
        continue;
      }
      if (!isWithinNseIntradayHours(ts)) {
        invalidRowsDropped++;
        continue;
      }
    }

    const open = raw.open;
    const high = raw.high;
    const low = raw.low;
    const close = raw.close;
    const volume = raw.volume ?? 0;

    if (
      !isFinitePositive(open) ||
      !isFinitePositive(high) ||
      !isFinitePositive(low) ||
      !isFinitePositive(close) ||
      !isFiniteNonNegative(volume)
    ) {
      invalidRowsDropped++;
      continue;
    }

    // OHLC structural invariant: low <= min(open, close) and high >= max(open, close)
    if (low > high || low > Math.min(open, close) || high < Math.max(open, close)) {
      invalidRowsDropped++;
      continue;
    }

    if (byTimestamp.has(ts)) {
      duplicatesRemoved++;
    }

    byTimestamp.set(ts, {
      timestamp: ts,
      date: raw.date || new Date(ts).toISOString(),
      open,
      high,
      low,
      close,
      volume,
    });
  }

  let candles = Array.from(byTimestamp.values()).sort((a, b) => a.timestamp - b.timestamp);

  // Drop corrupt single-bar intraday feed spikes exceeding NSE 20%+ circuit-limit sanity threshold
  if (expectedIntervalMs && expectedIntervalMs < 86_400_000 && candles.length > 1) {
    const spikeFiltered: OHLCVCandle[] = [candles[0]];
    for (let i = 1; i < candles.length; i++) {
      const prev = spikeFiltered[spikeFiltered.length - 1];
      const curr = candles[i];
      const sameSession = getIstDateKey(curr.timestamp) === getIstDateKey(prev.timestamp);
      const jumpRatio = prev.close > 0 ? Math.abs(curr.close - prev.close) / prev.close : 0;
      const barRangeRatio = curr.low > 0 ? (curr.high - curr.low) / curr.low : 0;
      if (sameSession && (jumpRatio > maxIntradayBarJumpRatio || barRangeRatio > maxIntradayBarJumpRatio * 1.4)) {
        corruptSpikeRowsDropped++;
        continue;
      }
      spikeFiltered.push(curr);
    }
    candles = spikeFiltered;
  }

  let formingCandleDropped = false;
  if (closedCandlesOnly && expectedIntervalMs && expectedIntervalMs > 0) {
    const split = splitClosedAndFormingCandles(candles, expectedIntervalMs, nowMs);
    if (split.formingCandle) {
      formingCandleDropped = true;
      issues.push("Excluded in-progress forming candle from indicator calculations");
    }
    candles = split.closedCandles;
  }

  const lastCompletedCandleMs =
    candles.length > 0 ? candles[candles.length - 1].timestamp : null;

  let missingBarGaps = 0;
  if (expectedIntervalMs && expectedIntervalMs > 0 && candles.length > 1) {
    for (let i = 1; i < candles.length; i++) {
      const sameSession = getIstDateKey(candles[i].timestamp) === getIstDateKey(candles[i - 1].timestamp);
      if (enforceNseSessionHours && !sameSession) continue;
      if (expectedIntervalMs < 86_400_000 && !sameSession) continue;
      const diff = candles[i].timestamp - candles[i - 1].timestamp;
      if (diff > expectedIntervalMs * 1.5) {
        missingBarGaps += Math.max(1, Math.round(diff / expectedIntervalMs) - 1);
      }
    }
  }

  const zeroVolumeBars = candles.filter((c) => c.volume <= 0).length;
  const frozenZeroRangeBars = candles.filter(
    (c) => c.high === c.low && c.open === c.close && c.volume <= 0
  ).length;
  const totalVolume = candles.reduce((sum, c) => sum + c.volume, 0);
  const hasValidVolume = candles.length > 0 && totalVolume > 0 && zeroVolumeBars / candles.length < 0.5;
  const hasCompleteOhlcv = candles.length > 0 && invalidRowsDropped === 0 && corruptSpikeRowsDropped === 0;

  let staleAgeMs: number | null = null;
  let isStale = false;
  if (candles.length > 0) {
    const latestCloseRefMs =
      expectedIntervalMs && expectedIntervalMs < 86_400_000
        ? candles[candles.length - 1].timestamp + expectedIntervalMs
        : candles[candles.length - 1].timestamp;
    staleAgeMs = Math.max(0, nowMs - latestCloseRefMs);
    if (maxStaleAgeMs !== undefined && staleAgeMs > maxStaleAgeMs) {
      isStale = true;
      issues.push(`Latest candle is stale (${Math.round(staleAgeMs / 1000)}s old, max ${Math.round(maxStaleAgeMs / 1000)}s)`);
    }
  } else {
    isStale = true;
    issues.push("No valid OHLCV candles available");
  }

  if (duplicatesRemoved > 0) issues.push(`Removed ${duplicatesRemoved} duplicate candle(s)`);
  if (invalidRowsDropped > 0) issues.push(`Dropped ${invalidRowsDropped} malformed/out-of-session candle(s)`);
  if (holidayBarsDropped > 0) issues.push(`Dropped ${holidayBarsDropped} NSE market-holiday candle(s)`);
  if (corruptSpikeRowsDropped > 0) issues.push(`Dropped ${corruptSpikeRowsDropped} corrupt intraday spike candle(s) (> ${(maxIntradayBarJumpRatio * 100).toFixed(0)}%)`);
  if (frozenZeroRangeBars > 0) issues.push(`Detected ${frozenZeroRangeBars} frozen zero-range zero-volume candle(s)`);
  if (missingBarGaps > 0) issues.push(`Detected ${missingBarGaps} missing candle gap(s)`);
  if (candles.length > 0 && !hasValidVolume) issues.push("Candle volume is missing or predominantly zero");

  return {
    candles,
    totalInput: rawCandles?.length ?? 0,
    validCount: candles.length,
    duplicatesRemoved,
    invalidRowsDropped,
    holidayBarsDropped,
    corruptSpikeRowsDropped,
    frozenZeroRangeBars,
    missingBarGaps,
    formingCandleDropped,
    lastCompletedCandleMs,
    hasCompleteOhlcv,
    hasValidVolume,
    zeroVolumeBars,
    isStale,
    staleAgeMs,
    issues,
  };
}

/**
 * Simple Moving Average series (null for indices < period - 1).
 */
export function calculateSMASeries(values: number[], period: number): (number | null)[] {
  if (period <= 0) return values.map(() => null);
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/**
 * Standard SMA-seeded Exponential Moving Average series (null until index period - 1).
 */
export function calculateEMASeries(values: number[], period: number): (number | null)[] {
  if (period <= 0 || values.length === 0) return [];
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;

  let seed = 0;
  for (let i = 0; i < period; i++) seed += values[i];
  let ema = seed / period;
  out[period - 1] = ema;

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function calculateEMA(values: number[], period: number): number | null {
  const series = calculateEMASeries(values, period);
  return series.length > 0 ? series[series.length - 1] : null;
}

/**
 * Wilder's Relative Strength Index (RSI).
 * Uses Wilder's exponential smoothing after the initial SMA seed over `period` changes.
 */
export function calculateWilderRSISeries(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (period <= 0 || closes.length < period + 1) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gainSum += diff;
    else lossSum += -diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);
  }

  return out;
}

export function calculateWilderRSI(closes: number[], period = 14): number | null {
  const series = calculateWilderRSISeries(closes, period);
  return series.length > 0 ? series[series.length - 1] : null;
}

export interface MACDResult {
  macd: number | null;
  signal: number | null;
  histogram: number | null;
}

/**
 * Standard MACD (12, 26, 9):
 * MACD Line = EMA(12) - EMA(26)
 * Signal Line = EMA(9) of the MACD Line (NOT EMA(9) of price!)
 * Histogram = MACD Line - Signal Line
 */
export function calculateMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MACDResult {
  if (closes.length < slowPeriod) {
    return { macd: null, signal: null, histogram: null };
  }
  const fast = calculateEMASeries(closes, fastPeriod);
  const slow = calculateEMASeries(closes, slowPeriod);

  const macdValues: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    const f = fast[i];
    const s = slow[i];
    if (f !== null && s !== null) {
      macdValues.push(f - s);
    }
  }

  if (macdValues.length === 0) {
    return { macd: null, signal: null, histogram: null };
  }

  const macd = macdValues[macdValues.length - 1];
  const signal = calculateEMA(macdValues, signalPeriod);
  const histogram = signal !== null ? macd - signal : null;

  return { macd, signal, histogram };
}

/**
 * Wilder's Average True Range (ATR) using actual OHLC candles:
 * TR_i = max(H_i - L_i, |H_i - C_{i-1}|, |L_i - C_{i-1}|)
 * Seeded with SMA of first `period` true ranges, then Wilder-smoothed.
 */
export function calculateTrueATRSeries(candles: OHLCVCandle[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(candles.length).fill(null);
  if (period <= 0 || candles.length < period + 1) return out;

  const tr: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const h = candles[i].high;
    const l = candles[i].low;
    const prevC = candles[i - 1].close;
    tr.push(Math.max(h - l, Math.abs(h - prevC), Math.abs(l - prevC)));
  }

  let trSum = 0;
  for (let i = 1; i <= period; i++) trSum += tr[i];
  let atr = trSum / period;
  out[period] = atr;

  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }

  return out;
}

export function calculateTrueATR(candles: OHLCVCandle[], period = 14): number | null {
  const series = calculateTrueATRSeries(candles, period);
  return series.length > 0 ? series[series.length - 1] : null;
}

/**
 * True Session VWAP from OHLCV candles:
 * Typical Price = (High + Low + Close) / 3
 * Resets at each IST trading session boundary.
 * Returns null for any bar where cumulative session volume is 0 (never fabricates volume).
 */
export function calculateSessionVWAPSeries(candles: OHLCVCandle[]): (number | null)[] {
  const out: (number | null)[] = new Array(candles.length).fill(null);
  let currentSession = "";
  let cumPV = 0;
  let cumV = 0;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const session = getIstDateKey(c.timestamp);
    if (session !== currentSession) {
      currentSession = session;
      cumPV = 0;
      cumV = 0;
    }

    if (c.volume > 0) {
      const typicalPrice = (c.high + c.low + c.close) / 3;
      cumPV += typicalPrice * c.volume;
      cumV += c.volume;
    }

    out[i] = cumV > 0 ? cumPV / cumV : null;
  }

  return out;
}

export function calculateSessionVWAP(candles: OHLCVCandle[]): number | null {
  const series = calculateSessionVWAPSeries(candles);
  return series.length > 0 ? series[series.length - 1] : null;
}

export interface ADXResult {
  adx: number | null;
  plusDI: number | null;
  minusDI: number | null;
}

/**
 * Wilder's ADX(14) with +DI and -DI using real High, Low, Close.
 * Exact TA-Lib minimum bar boundary: 2 * period bars (28 bars for ADX(14), first output at index 27).
 */
export function calculateWilderADX(candles: OHLCVCandle[], period = 14): ADXResult {
  if (period <= 0 || candles.length < period * 2) {
    return { adx: null, plusDI: null, minusDI: null };
  }

  const tr: number[] = [];
  const plusDM: number[] = [];
  const minusDM: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const upMove = curr.high - prev.high;
    const downMove = prev.low - curr.low;

    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
    tr.push(
      Math.max(
        curr.high - curr.low,
        Math.abs(curr.high - prev.close),
        Math.abs(curr.low - prev.close)
      )
    );
  }

  let smoothTR = 0;
  let smoothPlusDM = 0;
  let smoothMinusDM = 0;
  for (let i = 0; i < period; i++) {
    smoothTR += tr[i];
    smoothPlusDM += plusDM[i];
    smoothMinusDM += minusDM[i];
  }

  const dxValues: number[] = [];
  let lastPlusDI = 0;
  let lastMinusDI = 0;

  const pushDX = () => {
    lastPlusDI = smoothTR > 0 ? (smoothPlusDM / smoothTR) * 100 : 0;
    lastMinusDI = smoothTR > 0 ? (smoothMinusDM / smoothTR) * 100 : 0;
    const diSum = lastPlusDI + lastMinusDI;
    const dx = diSum > 0 ? (Math.abs(lastPlusDI - lastMinusDI) / diSum) * 100 : 0;
    dxValues.push(dx);
  };

  pushDX();

  for (let i = period; i < tr.length; i++) {
    smoothTR = smoothTR - smoothTR / period + tr[i];
    smoothPlusDM = smoothPlusDM - smoothPlusDM / period + plusDM[i];
    smoothMinusDM = smoothMinusDM - smoothMinusDM / period + minusDM[i];
    pushDX();
  }

  if (dxValues.length < period) {
    return { adx: null, plusDI: lastPlusDI, minusDI: lastMinusDI };
  }

  let adx = dxValues.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < dxValues.length; i++) {
    adx = (adx * (period - 1) + dxValues[i]) / period;
  }

  return {
    adx: Math.round(adx * 100) / 100,
    plusDI: Math.round(lastPlusDI * 100) / 100,
    minusDI: Math.round(lastMinusDI * 100) / 100,
  };
}

export interface BollingerBands {
  upper: number;
  middle: number;
  lower: number;
  bandwidthPct: number;
  zScore: number;
}

export function calculateBollingerBands(
  closes: number[],
  period = 20,
  stdDevMultiplier = 2
): BollingerBands | null {
  if (closes.length < period) return null;
  const slice = closes.slice(-period);
  const middle = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((acc, v) => acc + (v - middle) ** 2, 0) / period;
  const std = Math.sqrt(variance);
  const upper = middle + stdDevMultiplier * std;
  const lower = middle - stdDevMultiplier * std;
  const latest = closes[closes.length - 1];
  return {
    upper,
    middle,
    lower,
    bandwidthPct: middle > 0 ? ((upper - lower) / middle) * 100 : 0,
    zScore: std > 0 ? (latest - middle) / std : 0,
  };
}

/**
 * Relative Volume (RVOL) = current active bar volume / average volume of trailing `lookback` bars.
 * Skips a trailing 0-volume post-close auction print if prior bars have real volume; returns null if volume is unavailable.
 */
export function calculateRelativeVolume(candles: OHLCVCandle[], lookback = 20): number | null {
  if (candles.length < 2) return null;
  let activeIdx = candles.length - 1;
  if (candles[activeIdx].volume <= 0 && activeIdx > 0 && candles[activeIdx - 1].volume > 0) {
    activeIdx = activeIdx - 1;
  }
  const latestVol = candles[activeIdx].volume;
  if (latestVol <= 0) return null;
  const prior = candles.slice(Math.max(0, activeIdx - lookback), activeIdx);
  const nonZeroPrior = prior.filter((c) => c.volume > 0);
  if (nonZeroPrior.length < Math.min(5, prior.length)) return null;
  const avgVol = nonZeroPrior.reduce((s, c) => s + c.volume, 0) / nonZeroPrior.length;
  return avgVol > 0 ? latestVol / avgVol : null;
}

export interface OpeningRange {
  windowMinutes: number;
  high: number;
  low: number;
  open: number;
  close: number;
  volume: number;
  barCount: number;
  isComplete: boolean;
}

/**
 * Computes Opening Range (15m or 30m) for the latest IST trading session starting at 09:15 IST.
 */
export function calculateOpeningRange(
  candles: OHLCVCandle[],
  windowMinutes: 15 | 30 = 15
): OpeningRange | null {
  if (candles.length === 0) return null;
  const latestSession = getIstDateKey(candles[candles.length - 1].timestamp);
  const sessionCandles = candles.filter((c) => getIstDateKey(c.timestamp) === latestSession);
  if (sessionCandles.length === 0) return null;

  const openMinute = 9 * 60 + 15;
  const endMinute = openMinute + windowMinutes;

  const rangeBars = sessionCandles.filter((c) => {
    const ist = new Date(c.timestamp + 5.5 * 60 * 60 * 1000);
    const min = ist.getUTCHours() * 60 + ist.getUTCMinutes();
    return min >= openMinute && min < endMinute;
  });

  if (rangeBars.length === 0) return null;

  const lastBarIst = new Date(sessionCandles[sessionCandles.length - 1].timestamp + 5.5 * 60 * 60 * 1000);
  const lastMin = lastBarIst.getUTCHours() * 60 + lastBarIst.getUTCMinutes();

  return {
    windowMinutes,
    high: Math.max(...rangeBars.map((c) => c.high)),
    low: Math.min(...rangeBars.map((c) => c.low)),
    open: rangeBars[0].open,
    close: rangeBars[rangeBars.length - 1].close,
    volume: rangeBars.reduce((s, c) => s + c.volume, 0),
    barCount: rangeBars.length,
    isComplete: lastMin >= endMinute,
  };
}

export function detectMarketRegimeFromCandles(candles: OHLCVCandle[]): "trending_up" | "trending_down" | "high_volatility" | "sideways" | "unknown" {
  if (candles.length < 20) return "unknown";
  const closes = candles.slice(-20).map((c) => c.close);
  const returns = closes.slice(1).map((c, i) => (c - closes[i]) / closes[i]);
  const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - avgReturn) ** 2, 0) / returns.length;
  const volatilityPct = Math.sqrt(variance) * 100;

  const n = closes.length;
  const xMean = (n - 1) / 2;
  const yMean = closes.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xMean) * (closes[i] - yMean);
    den += (i - xMean) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  const trendStrength = yMean > 0 ? Math.abs(slope / yMean) * 100 : 0;

  if (volatilityPct > 2.5) return "high_volatility";
  if (trendStrength > 0.25 && slope > 0) return "trending_up";
  if (trendStrength > 0.25 && slope < 0) return "trending_down";
  return "sideways";
}

/**
 * On-Balance Volume (OBV) series — TA-Lib / Pandas-TA Classic standard formula:
 * - Bar 0 starts at candles[0].volume (TA-Lib convention)
 * - close[i] > close[i-1]: OBV[i] = OBV[i-1] + volume[i]
 * - close[i] < close[i-1]: OBV[i] = OBV[i-1] - volume[i]
 * - close[i] === close[i-1]: OBV[i] = OBV[i-1]
 */
export function calculateOBVSeries(candles: OHLCVCandle[]): number[] {
  if (candles.length === 0) return [];
  const out: number[] = [candles[0].volume];
  for (let i = 1; i < candles.length; i++) {
    const prevObv = out[i - 1];
    if (candles[i].close > candles[i - 1].close) {
      out.push(prevObv + candles[i].volume);
    } else if (candles[i].close < candles[i - 1].close) {
      out.push(prevObv - candles[i].volume);
    } else {
      out.push(prevObv);
    }
  }
  return out;
}

export function calculateOBV(candles: OHLCVCandle[]): number | null {
  const series = calculateOBVSeries(candles);
  return series.length > 0 ? series[series.length - 1] : null;
}

export interface StochasticResult {
  fastK: number | null;
  slowK: number | null;
  slowD: number | null;
}

/**
 * Slow Stochastic Oscillator (TA-Lib `STOCH` standard: fastK(14), slowK = SMA(fastK, 3), slowD = SMA(slowK, 3)).
 */
export function calculateStochastic(
  candles: OHLCVCandle[],
  kPeriod = 14,
  kSmooth = 3,
  dPeriod = 3
): StochasticResult {
  const minBars = kPeriod + kSmooth + dPeriod - 2;
  if (kPeriod <= 0 || kSmooth <= 0 || dPeriod <= 0 || candles.length < minBars) {
    return { fastK: null, slowK: null, slowD: null };
  }

  const fastKSeries: number[] = [];
  for (let i = kPeriod - 1; i < candles.length; i++) {
    let highestHigh = -Infinity;
    let lowestLow = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (candles[j].high > highestHigh) highestHigh = candles[j].high;
      if (candles[j].low < lowestLow) lowestLow = candles[j].low;
    }
    const denom = highestHigh - lowestLow;
    const fk = denom > 0 ? ((candles[i].close - lowestLow) / denom) * 100 : 50;
    fastKSeries.push(fk);
  }

  const slowKSma = calculateSMASeries(fastKSeries, kSmooth).filter((v): v is number => v !== null);
  const slowDSma = calculateSMASeries(slowKSma, dPeriod).filter((v): v is number => v !== null);

  return {
    fastK: fastKSeries.length > 0 ? Math.round(fastKSeries[fastKSeries.length - 1] * 100) / 100 : null,
    slowK: slowKSma.length > 0 ? Math.round(slowKSma[slowKSma.length - 1] * 100) / 100 : null,
    slowD: slowDSma.length > 0 ? Math.round(slowDSma[slowDSma.length - 1] * 100) / 100 : null,
  };
}

export interface MomentumROCResult {
  momentum: number | null;
  rocPct: number | null;
}

/**
 * Rate of Change (%) and raw Momentum over `period` bars (TA-Lib `ROC` / `MOM`).
 */
export function calculateMomentumROC(closes: number[], period = 10): MomentumROCResult {
  if (period <= 0 || closes.length <= period) {
    return { momentum: null, rocPct: null };
  }
  const latest = closes[closes.length - 1];
  const prev = closes[closes.length - 1 - period];
  if (!Number.isFinite(latest) || !Number.isFinite(prev) || prev <= 0) {
    return { momentum: null, rocPct: null };
  }
  const momentum = Math.round((latest - prev) * 10000) / 10000;
  const rocPct = Math.round(((latest - prev) / prev) * 10000) / 100;
  return { momentum, rocPct };
}

/**
 * Volume Acceleration = mean(last `shortWindow` bar volumes) / mean(prior `longWindow` bar volumes).
 * Returns null if volume data is unavailable or zero.
 */
export function calculateVolumeAcceleration(
  candles: OHLCVCandle[],
  shortWindow = 3,
  longWindow = 15
): number | null {
  if (candles.length < shortWindow + longWindow) return null;
  const recent = candles.slice(-shortWindow);
  const baseline = candles.slice(-(shortWindow + longWindow), -shortWindow);
  const recentAvg = recent.reduce((s, c) => s + c.volume, 0) / shortWindow;
  const baseAvg = baseline.reduce((s, c) => s + c.volume, 0) / longWindow;
  if (recentAvg <= 0 || baseAvg <= 0) return null;
  return Math.round((recentAvg / baseAvg) * 1000) / 1000;
}

export interface CandleGeometryMetrics {
  range: number;
  body: number;
  upperWick: number;
  lowerWick: number;
  bodyPctOfRange: number;
  upperWickPctOfRange: number;
  lowerWickPctOfRange: number;
  closePositionInRange: number; // 0 = at low, 1 = at high
  rangeInAtr: number | null;
  bodyInAtr: number | null;
  polarity: "BULLISH" | "BEARISH" | "DOJI";
}

/**
 * Quantitative single-candle geometry analyzer (used by Phase 4 candlestick patterns & Phase 5 features).
 */
export function analyzeCandleGeometry(
  candle: OHLCVCandle,
  atr14: number | null = null
): CandleGeometryMetrics {
  const range = Math.max(0, candle.high - candle.low);
  const body = Math.abs(candle.close - candle.open);
  const upperWick = Math.max(0, candle.high - Math.max(candle.open, candle.close));
  const lowerWick = Math.max(0, Math.min(candle.open, candle.close) - candle.low);

  const bodyPctOfRange = range > 0 ? body / range : 0;
  const upperWickPctOfRange = range > 0 ? upperWick / range : 0;
  const lowerWickPctOfRange = range > 0 ? lowerWick / range : 0;
  const closePositionInRange = range > 0 ? (candle.close - candle.low) / range : 0.5;
  const rangeInAtr = atr14 && atr14 > 0 ? range / atr14 : null;
  const bodyInAtr = atr14 && atr14 > 0 ? body / atr14 : null;
  const polarity: CandleGeometryMetrics["polarity"] =
    bodyPctOfRange <= 0.1 ? "DOJI" : candle.close >= candle.open ? "BULLISH" : "BEARISH";

  return {
    range: Math.round(range * 10000) / 10000,
    body: Math.round(body * 10000) / 10000,
    upperWick: Math.round(upperWick * 10000) / 10000,
    lowerWick: Math.round(lowerWick * 10000) / 10000,
    bodyPctOfRange: Math.round(bodyPctOfRange * 10000) / 10000,
    upperWickPctOfRange: Math.round(upperWickPctOfRange * 10000) / 10000,
    lowerWickPctOfRange: Math.round(lowerWickPctOfRange * 10000) / 10000,
    closePositionInRange: Math.round(closePositionInRange * 10000) / 10000,
    rangeInAtr: rangeInAtr !== null ? Math.round(rangeInAtr * 1000) / 1000 : null,
    bodyInAtr: bodyInAtr !== null ? Math.round(bodyInAtr * 1000) / 1000 : null,
    polarity,
  };
}

