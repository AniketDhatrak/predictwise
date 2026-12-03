/**
 * Pure Historical Market Data Windowing, Analytics & CSV Export Engine
 *
 * Powers multi-decade / all-time historical OHLCV analysis from free providers
 * (Yahoo Finance Free Chart API v8 with period1/period2 + NSE Bhavcopy EOD failover).
 * Strictly deterministic, zero network calls, zero look-ahead.
 */

import type { OHLCVCandle } from "./indicators";

export type HistoricalInterval = "5m" | "15m" | "1h" | "1d" | "1wk" | "1mo";
export type HistoricalRangePreset =
  | "5d"
  | "1mo"
  | "3mo"
  | "6mo"
  | "1y"
  | "2y"
  | "3y"
  | "5y"
  | "10y"
  | "max";

export interface HistoricalBar extends OHLCVCandle {
  adjClose?: number;
}

export interface CorporateActionEvent {
  type: "DIVIDEND" | "SPLIT";
  date: string;
  timestamp: number;
  amount?: number;
  numerator?: number;
  denominator?: number;
  ratioLabel?: string;
}

export interface YearlyReturnRow {
  year: number;
  open: number;
  close: number;
  high: number;
  low: number;
  returnPct: number;
  maxDrawdownPct: number;
  tradingBars: number;
}

export interface HistoricalSummaryStats {
  totalBars: number;
  firstDate: string | null;
  lastDate: string | null;
  yearsCovered: number;
  startClose: number | null;
  endClose: number | null;
  totalReturnPct: number | null;
  cagrPct: number | null;
  allTimeHigh: { price: number; date: string } | null;
  allTimeLow: { price: number; date: string } | null;
  maxDrawdownPct: number | null;
  maxDrawdownPeakDate: string | null;
  maxDrawdownTroughDate: string | null;
  annualizedVolatilityPct: number | null;
  avgVolume: number | null;
  positiveBarsPct: number | null;
  dividendCount: number;
  splitCount: number;
  yearlyReturns: YearlyReturnRow[];
}

export interface ResolvedHistoricalWindow {
  interval: HistoricalInterval;
  range: HistoricalRangePreset;
  period1Sec: number;
  period2Sec: number;
  fromDateIso: string;
  toDateIso: string;
  windowNote: string;
}

export const ALLOWED_HISTORICAL_INTERVALS: readonly HistoricalInterval[] = [
  "5m",
  "15m",
  "1h",
  "1d",
  "1wk",
  "1mo",
] as const;

export const ALLOWED_HISTORICAL_RANGES: readonly HistoricalRangePreset[] = [
  "5d",
  "1mo",
  "3mo",
  "6mo",
  "1y",
  "2y",
  "3y",
  "5y",
  "10y",
  "max",
] as const;

const DAY_SEC = 86_400;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseIsoDateSec(dateStr?: string): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const ms = Date.parse(`${trimmed}T00:00:00.000Z`);
  if (!Number.isFinite(ms)) return null;
  return Math.floor(ms / 1000);
}

/**
 * Resolves a historical range preset or explicit YYYY-MM-DD dates into exact epoch-second
 * period1/period2 bounds for Yahoo Finance v8 Chart API.
 *
 * Critically: Yahoo silently downsamples `range=max` to monthly bars when `range=max` is passed
 * directly, whereas passing `period1=0&period2=<now>&interval=1d` returns FULL daily history
 * back to IPO/1996 (7,700+ bars for NSE bluechips).
 */
export function resolveHistoricalDateWindow(params: {
  interval?: string;
  range?: string;
  from?: string;
  to?: string;
  nowMs?: number;
}): ResolvedHistoricalWindow {
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const rawIv = String(params.interval ?? "1d").trim().toLowerCase();
  const interval: HistoricalInterval = (ALLOWED_HISTORICAL_INTERVALS as readonly string[]).includes(rawIv)
    ? (rawIv as HistoricalInterval)
    : "1d";

  const rawRange = String(params.range ?? (interval === "1d" || interval === "1wk" || interval === "1mo" ? "max" : interval === "1h" ? "2y" : "1mo"))
    .trim()
    .toLowerCase();
  const range: HistoricalRangePreset = (ALLOWED_HISTORICAL_RANGES as readonly string[]).includes(rawRange)
    ? (rawRange as HistoricalRangePreset)
    : "max";

  const customFrom = parseIsoDateSec(params.from);
  const customTo = parseIsoDateSec(params.to);

  const period2Sec = customTo !== null ? Math.min(nowSec, customTo + DAY_SEC - 1) : nowSec;
  let period1Sec: number;

  if (customFrom !== null) {
    period1Sec = Math.max(0, customFrom);
  } else {
    switch (range) {
      case "5d":
        period1Sec = Math.max(0, period2Sec - 7 * DAY_SEC);
        break;
      case "1mo":
        period1Sec = Math.max(0, period2Sec - 32 * DAY_SEC);
        break;
      case "3mo":
        period1Sec = Math.max(0, period2Sec - 93 * DAY_SEC);
        break;
      case "6mo":
        period1Sec = Math.max(0, period2Sec - 186 * DAY_SEC);
        break;
      case "1y":
        period1Sec = Math.max(0, period2Sec - 366 * DAY_SEC);
        break;
      case "2y":
        period1Sec = Math.max(0, period2Sec - 731 * DAY_SEC);
        break;
      case "3y":
        period1Sec = Math.max(0, period2Sec - 1096 * DAY_SEC);
        break;
      case "5y":
        period1Sec = Math.max(0, period2Sec - 1827 * DAY_SEC);
        break;
      case "10y":
        period1Sec = Math.max(0, period2Sec - 3653 * DAY_SEC);
        break;
      case "max":
      default:
        period1Sec = 0; // Full available history from IPO / earliest listing date
        break;
    }
  }

  // Enforce Yahoo Finance free intraday lookback ceilings cleanly so requests never HTTP 422
  let windowNote = "Full free historical series";
  if (interval === "5m" || interval === "15m") {
    const minIntradaySec = Math.max(0, nowSec - 59 * DAY_SEC);
    if (period1Sec < minIntradaySec) {
      period1Sec = minIntradaySec;
      windowNote = `Yahoo free ${interval} history covers up to the last 60 days`;
    }
  } else if (interval === "1h") {
    const minHourlySec = Math.max(0, nowSec - 725 * DAY_SEC);
    if (period1Sec < minHourlySec) {
      period1Sec = minHourlySec;
      windowNote = "Yahoo free 1h history covers up to the last 730 days (2 years)";
    }
  } else if (range === "max" && customFrom === null) {
    windowNote = `Full all-time ${interval} history via Yahoo Finance Free API (since listing/1996)`;
  }

  if (period1Sec >= period2Sec) {
    period1Sec = Math.max(0, period2Sec - 30 * DAY_SEC);
  }

  return {
    interval,
    range,
    period1Sec,
    period2Sec,
    fromDateIso: new Date(period1Sec * 1000).toISOString().slice(0, 10),
    toDateIso: new Date(period2Sec * 1000).toISOString().slice(0, 10),
    windowNote,
  };
}

/**
 * Computes institutional-grade historical performance statistics, drawdown, annualized volatility,
 * and calendar year-by-year return breakdown from validated OHLCV bars.
 */
export function computeHistoricalAnalytics(
  bars: HistoricalBar[],
  corporateActions: CorporateActionEvent[] = [],
  interval: HistoricalInterval = "1d"
): HistoricalSummaryStats {
  const dividendCount = corporateActions.filter((e) => e.type === "DIVIDEND").length;
  const splitCount = corporateActions.filter((e) => e.type === "SPLIT").length;

  if (bars.length === 0) {
    return {
      totalBars: 0,
      firstDate: null,
      lastDate: null,
      yearsCovered: 0,
      startClose: null,
      endClose: null,
      totalReturnPct: null,
      cagrPct: null,
      allTimeHigh: null,
      allTimeLow: null,
      maxDrawdownPct: null,
      maxDrawdownPeakDate: null,
      maxDrawdownTroughDate: null,
      annualizedVolatilityPct: null,
      avgVolume: null,
      positiveBarsPct: null,
      dividendCount,
      splitCount,
      yearlyReturns: [],
    };
  }

  const sorted = [...bars].sort((a, b) => a.timestamp - b.timestamp);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const firstDate = first.date.slice(0, 10);
  const lastDate = last.date.slice(0, 10);

  const yearsCovered = round2(
    Math.max(0, (last.timestamp - first.timestamp) / (365.25 * 86_400_000))
  );

  const startPx = first.close;
  const endPx = last.close;
  const totalReturnPct =
    startPx > 0 ? round2(((endPx - startPx) / startPx) * 100) : null;

  const cagrPct =
    startPx > 0 && endPx > 0 && yearsCovered >= 0.5
      ? round2((Math.pow(endPx / startPx, 1 / yearsCovered) - 1) * 100)
      : null;

  let ath = { price: -Infinity, date: firstDate };
  let atl = { price: Infinity, date: firstDate };

  let runningPeak = sorted[0].close;
  let runningPeakDate = firstDate;
  let maxDd = 0;
  let maxDdPeakDate: string | null = null;
  let maxDdTroughDate: string | null = null;

  let volSum = 0;
  let positiveBars = 0;
  const logReturns: number[] = [];

  const byYear = new Map<number, HistoricalBar[]>();

  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i];
    const dStr = b.date.slice(0, 10);
    if (b.high > ath.price) ath = { price: round2(b.high), date: dStr };
    if (b.low < atl.price && b.low > 0) atl = { price: round2(b.low), date: dStr };

    if (b.close > runningPeak) {
      runningPeak = b.close;
      runningPeakDate = dStr;
    } else if (runningPeak > 0) {
      const dd = ((b.close - runningPeak) / runningPeak) * 100;
      if (dd < maxDd) {
        maxDd = dd;
        maxDdPeakDate = runningPeakDate;
        maxDdTroughDate = dStr;
      }
    }

    volSum += b.volume;
    if (b.close >= b.open) positiveBars++;

    if (i > 0 && sorted[i - 1].close > 0 && b.close > 0) {
      logReturns.push(Math.log(b.close / sorted[i - 1].close));
    }

    const yr = Number(dStr.slice(0, 4));
    if (Number.isFinite(yr) && yr >= 1970) {
      const list = byYear.get(yr);
      if (list) list.push(b);
      else byYear.set(yr, [b]);
    }
  }

  // Annualized volatility based on interval periodicity
  let annualizedVolatilityPct: number | null = null;
  if (logReturns.length >= 10) {
    const mean = logReturns.reduce((s, r) => s + r, 0) / logReturns.length;
    const variance =
      logReturns.reduce((s, r) => s + (r - mean) * (r - mean), 0) / (logReturns.length - 1);
    const std = Math.sqrt(Math.max(0, variance));
    const periodsPerYear =
      interval === "1mo"
        ? 12
        : interval === "1wk"
          ? 52
          : interval === "1d"
            ? 252
            : interval === "1h"
              ? 252 * 6.25
              : interval === "15m"
                ? 252 * 25
                : 252 * 75;
    annualizedVolatilityPct = round2(std * Math.sqrt(periodsPerYear) * 100);
  }

  const yearlyReturns: YearlyReturnRow[] = [];
  const sortedYears = Array.from(byYear.keys()).sort((a, b) => b - a); // Most recent first
  for (const year of sortedYears) {
    const yBars = byYear.get(year)!;
    const yOpen = yBars[0].open > 0 ? yBars[0].open : yBars[0].close;
    const yClose = yBars[yBars.length - 1].close;
    let yHigh = -Infinity;
    let yLow = Infinity;
    let yPeak = yBars[0].close;
    let yMaxDd = 0;
    for (const b of yBars) {
      if (b.high > yHigh) yHigh = b.high;
      if (b.low < yLow) yLow = b.low;
      if (b.close > yPeak) yPeak = b.close;
      else if (yPeak > 0) {
        const dd = ((b.close - yPeak) / yPeak) * 100;
        if (dd < yMaxDd) yMaxDd = dd;
      }
    }
    yearlyReturns.push({
      year,
      open: round2(yOpen),
      close: round2(yClose),
      high: round2(yHigh),
      low: round2(yLow),
      returnPct: yOpen > 0 ? round2(((yClose - yOpen) / yOpen) * 100) : 0,
      maxDrawdownPct: round2(yMaxDd),
      tradingBars: yBars.length,
    });
  }

  return {
    totalBars: sorted.length,
    firstDate,
    lastDate,
    yearsCovered,
    startClose: round2(startPx),
    endClose: round2(endPx),
    totalReturnPct,
    cagrPct,
    allTimeHigh: Number.isFinite(ath.price) ? ath : null,
    allTimeLow: Number.isFinite(atl.price) ? atl : null,
    maxDrawdownPct: round2(maxDd),
    maxDrawdownPeakDate: maxDdPeakDate,
    maxDrawdownTroughDate: maxDdTroughDate,
    annualizedVolatilityPct,
    avgVolume: Math.round(volSum / sorted.length),
    positiveBarsPct: round2((positiveBars / sorted.length) * 100),
    dividendCount,
    splitCount,
    yearlyReturns,
  };
}

/**
 * Generates clean, formula-injection-free RFC-4180 CSV for historical OHLCV export.
 */
export function buildHistoricalCsv(bars: HistoricalBar[]): string {
  const lines = ["date,open,high,low,close,adjClose,volume"];
  const sorted = [...bars].sort((a, b) => a.timestamp - b.timestamp);
  for (const b of sorted) {
    const safeDate = String(b.date).replace(/[^0-9T:.\-Z]/g, "");
    const adj = typeof b.adjClose === "number" && Number.isFinite(b.adjClose) ? b.adjClose : b.close;
    lines.push(
      `${safeDate},${Number(b.open).toFixed(2)},${Number(b.high).toFixed(2)},${Number(b.low).toFixed(
        2
      )},${Number(b.close).toFixed(2)},${Number(adj).toFixed(2)},${Math.round(Number(b.volume) || 0)}`
    );
  }
  return lines.join("\n");
}
