/**
 * Yahoo Finance Free Full-History API Provider (No API Key Required)
 *
 * Fetches full multi-decade historical OHLCV + Adjusted Close + Corporate Actions (Dividends & Splits)
 * directly from Yahoo Finance Free Chart API v8 (`query1`/`query2.finance.yahoo.com`) using explicit
 * `period1`/`period2` timestamps so `range=max&interval=1d` returns FULL daily history back to IPO/1996
 * (e.g., 7,700+ daily bars for NSE bluechips) instead of Yahoo's downsampled monthly fallback.
 *
 * Failover:
 * - Automatically retries across `query1` and `query2` Yahoo endpoints.
 * - Falls back cleanly to Official NSE Bhavcopy MCP for daily NSE equities if Yahoo is unreachable.
 * - Optionally persists historical bars into PredictWise's Own Candle Database (`candleDatabase`)
 *   for offline backtesting, walk-forward validation, and historical probability calibration.
 */

import {
  type OHLCVCandle,
  validateAndSanitizeCandles,
  type CandleIntegrityReport,
} from "../src/lib/indicators";
import {
  computeHistoricalAnalytics,
  resolveHistoricalDateWindow,
  type CorporateActionEvent,
  type HistoricalBar,
  type HistoricalInterval,
  type HistoricalRangePreset,
  type HistoricalSummaryStats,
} from "../src/lib/historicalAnalytics";
import { fetchNseBhavcopyHistory, type ProviderHealthStatus } from "./mcpClient";
import { candleDatabase } from "./candleDatabase";

export interface YahooHistoricalResponse {
  symbol: string;
  yahooSymbol: string;
  exchangeName: string;
  currency: string;
  interval: HistoricalInterval;
  range: HistoricalRangePreset;
  fromDate: string;
  toDate: string;
  windowNote: string;
  source: string;
  fallbackUsed: boolean;
  fetchedAt: string;
  latencyMs: number;
  savedToCandleDbCount: number;
  bars: HistoricalBar[];
  corporateActions: CorporateActionEvent[];
  analytics: HistoricalSummaryStats;
  integrity: Omit<CandleIntegrityReport, "candles">;
}

interface CacheEntry {
  data: YahooHistoricalResponse;
  expiresAt: number;
}

const historicalCache = new Map<string, CacheEntry>();

export const yahooHistoricalHealth: ProviderHealthStatus = {
  id: "yahoo-finance-free-historical",
  name: "Yahoo Finance Free Historical API",
  role: "All-Time Daily/Weekly/Monthly (1996–Present), 2Y Hourly & 60D Intraday OHLCV + Splits/Dividends",
  status: "DISCONNECTED",
  isDelayed: false,
  delayNotice: "Free Yahoo Finance v8 Chart API (period1/period2 full history, no API key required)",
  latencyMs: null,
  lastSuccessAt: null,
  lastError: null,
  requestsTotal: 0,
  errorCount: 0,
  cacheHits: 0,
  endpoint: "https://query1.finance.yahoo.com/v8/finance/chart",
};

const ALLOWED_YAHOO_HOSTS = [
  "https://query1.finance.yahoo.com",
  "https://query2.finance.yahoo.com",
] as const;

export function toYahooHistoricalSymbol(symbol: string): string {
  const s = symbol.trim().toUpperCase();
  if (s.startsWith("^") || s.includes("=") || s.endsWith(".NS") || s.endsWith(".BO")) {
    return s;
  }
  const indexMap: Record<string, string> = {
    NIFTY: "^NSEI",
    "NIFTY 50": "^NSEI",
    NIFTY50: "^NSEI",
    BANKNIFTY: "^NSEBANK",
    "BANK NIFTY": "^NSEBANK",
    SENSEX: "^BSESN",
    INDIAVIX: "^INDIAVIX",
    "INDIA VIX": "^INDIAVIX",
  };
  return indexMap[s] ?? `${s}.NS`;
}

function intervalToMs(interval: HistoricalInterval): number {
  switch (interval) {
    case "5m":
      return 5 * 60_000;
    case "15m":
      return 15 * 60_000;
    case "1h":
      return 60 * 60_000;
    case "1d":
      return 86_400_000;
    case "1wk":
      return 7 * 86_400_000;
    case "1mo":
      return 30 * 86_400_000;
  }
}

function extractBhavcopyDailyRows(payload: unknown): Partial<OHLCVCandle>[] {
  if (!payload) return [];
  const p = payload as Record<string, unknown>;
  const arr = Array.isArray(payload)
    ? payload
    : Array.isArray(p.data)
      ? p.data
      : Array.isArray(p.history)
        ? p.history
        : Array.isArray(p.records)
          ? p.records
          : [];

  return (arr as Array<Record<string, unknown>>).map((row) => {
    const dateStr = String(row.date ?? row.TIMESTAMP ?? row.trade_date ?? row.Date ?? "");
    const ts = Date.parse(dateStr);
    return {
      timestamp: Number.isFinite(ts) ? ts : NaN,
      date: dateStr.slice(0, 10),
      open: Number(row.open ?? row.OPEN ?? row.Open ?? 0),
      high: Number(row.high ?? row.HIGH ?? row.High ?? 0),
      low: Number(row.low ?? row.LOW ?? row.Low ?? 0),
      close: Number(row.close ?? row.CLOSE ?? row.Close ?? row.ltp ?? 0),
      volume: Number(row.volume ?? row.TOTTRDQTY ?? row.Volume ?? 0),
    };
  });
}

export async function fetchYahooFullHistoricalData(params: {
  symbol: string;
  interval?: string;
  range?: string;
  from?: string;
  to?: string;
  saveToCandleDb?: boolean;
  bypassCache?: boolean;
}): Promise<YahooHistoricalResponse> {
  const cleanSym = params.symbol.trim().toUpperCase();
  if (!cleanSym || !/^[A-Z0-9&^=.-]{1,20}$/.test(cleanSym)) {
    throw new Error("Invalid ticker symbol format");
  }

  const win = resolveHistoricalDateWindow({
    interval: params.interval,
    range: params.range,
    from: params.from,
    to: params.to,
  });

  const cacheKey = `${cleanSym}:${win.interval}:${win.range}:${params.from ?? ""}:${params.to ?? ""}`;
  const ttlMs = win.interval === "5m" || win.interval === "15m" ? 60_000 : 10 * 60_000;

  if (!params.bypassCache) {
    const cached = historicalCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      yahooHistoricalHealth.cacheHits++;
      if (params.saveToCandleDb && cached.data.bars.length > 0) {
        const saved = persistIfSupported(cleanSym, win.interval, cached.data.bars, cached.data.source);
        return { ...cached.data, savedToCandleDbCount: saved };
      }
      return cached.data;
    }
  }

  const yahooSym = toYahooHistoricalSymbol(cleanSym);
  const t0 = Date.now();
  yahooHistoricalHealth.requestsTotal++;

  try {
    let res: Response | null = null;
    let lastStatus = 0;

    for (const host of ALLOWED_YAHOO_HOSTS) {
      const query = new URLSearchParams({
        interval: win.interval,
        period1: String(win.period1Sec),
        period2: String(win.period2Sec),
        includePrePost: "false",
        events: "div,splits",
      });
      const url = `${host}/v8/finance/chart/${encodeURIComponent(yahooSym)}?${query.toString()}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      try {
        const attempt = await fetch(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) PredictWise/2.0",
            Accept: "application/json",
          },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (attempt.ok) {
          res = attempt;
          break;
        }
        lastStatus = attempt.status;
      } catch {
        clearTimeout(timer);
      }
    }

    if (!res || !res.ok) {
      throw new Error(`Yahoo Finance Free Historical API HTTP ${lastStatus || "TIMEOUT"}`);
    }

    const json = (await res.json()) as {
      chart?: {
        error?: { description?: string };
        result?: Array<{
          meta?: {
            currency?: string;
            exchangeName?: string;
            symbol?: string;
          };
          timestamp?: number[];
          events?: {
            dividends?: Record<string, { amount?: number; date?: number }>;
            splits?: Record<
              string,
              { date?: number; numerator?: number; denominator?: number; splitRatio?: string }
            >;
          };
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              high?: Array<number | null>;
              low?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
            adjclose?: Array<{
              adjclose?: Array<number | null>;
            }>;
          };
        }>;
      };
    };

    const result = json.chart?.result?.[0];
    if (!result || !result.timestamp?.length) {
      throw new Error(json.chart?.error?.description ?? "Empty historical OHLCV payload");
    }

    const q = result.indicators?.quote?.[0];
    const adjArr = result.indicators?.adjclose?.[0]?.adjclose ?? [];
    const adjByTimestamp = new Map<number, number>();
    const rawCandles: Partial<OHLCVCandle>[] = [];
    const isDailyOrHigher = win.interval === "1d" || win.interval === "1wk" || win.interval === "1mo";

    for (let i = 0; i < result.timestamp.length; i++) {
      const tsMs = result.timestamp[i] * 1000;
      const o = q?.open?.[i];
      const h = q?.high?.[i];
      const l = q?.low?.[i];
      const c = q?.close?.[i];
      const v = q?.volume?.[i] ?? 0;
      if (o == null || h == null || l == null || c == null) continue;
      if (Number(o) <= 0 || Number(h) <= 0 || Number(l) <= 0 || Number(c) <= 0) continue;

      const adj = adjArr[i];
      if (typeof adj === "number" && Number.isFinite(adj) && adj > 0) {
        adjByTimestamp.set(tsMs, Math.round(adj * 100) / 100);
      }

      rawCandles.push({
        timestamp: tsMs,
        date: isDailyOrHigher
          ? new Date(tsMs + 5.5 * 3600_000).toISOString().slice(0, 10)
          : new Date(tsMs).toISOString(),
        open: Number(o),
        high: Number(h),
        low: Number(l),
        close: Number(c),
        volume: Math.max(0, Number(v || 0)),
      });
    }

    const receivedAtMs = Date.now();
    const report = validateAndSanitizeCandles(rawCandles, {
      expectedIntervalMs: intervalToMs(win.interval),
      closedCandlesOnly: true,
      nowMs: receivedAtMs,
    });

    const { candles, ...integrityMeta } = report;
    const bars: HistoricalBar[] = candles.map((c) => {
      const adj = adjByTimestamp.get(c.timestamp);
      return adj !== undefined ? { ...c, adjClose: adj } : { ...c, adjClose: c.close };
    });

    // Extract corporate actions (dividends & splits)
    const corporateActions: CorporateActionEvent[] = [];
    if (result.events?.dividends) {
      for (const item of Object.values(result.events.dividends)) {
        if (typeof item.date === "number" && typeof item.amount === "number") {
          const tsMs = item.date * 1000;
          corporateActions.push({
            type: "DIVIDEND",
            timestamp: tsMs,
            date: new Date(tsMs + 5.5 * 3600_000).toISOString().slice(0, 10),
            amount: Math.round(item.amount * 10000) / 10000,
          });
        }
      }
    }
    if (result.events?.splits) {
      for (const item of Object.values(result.events.splits)) {
        if (typeof item.date === "number") {
          const tsMs = item.date * 1000;
          corporateActions.push({
            type: "SPLIT",
            timestamp: tsMs,
            date: new Date(tsMs + 5.5 * 3600_000).toISOString().slice(0, 10),
            numerator: item.numerator,
            denominator: item.denominator,
            ratioLabel: item.splitRatio ?? `${item.numerator ?? 1}:${item.denominator ?? 1}`,
          });
        }
      }
    }
    corporateActions.sort((a, b) => b.timestamp - a.timestamp);

    const latencyMs = receivedAtMs - t0;
    const fetchedAt = new Date(receivedAtMs).toISOString();
    yahooHistoricalHealth.status = latencyMs > 5000 ? "DEGRADED" : "HEALTHY";
    yahooHistoricalHealth.latencyMs = latencyMs;
    yahooHistoricalHealth.lastSuccessAt = fetchedAt;
    yahooHistoricalHealth.lastError = null;

    const source = `Yahoo Finance Free Historical API (${win.interval}, ${bars.length.toLocaleString("en-IN")} bars)`;
    const savedCount = params.saveToCandleDb
      ? persistIfSupported(cleanSym, win.interval, bars, source)
      : 0;

    const analytics = computeHistoricalAnalytics(bars, corporateActions, win.interval);

    const payload: YahooHistoricalResponse = {
      symbol: cleanSym,
      yahooSymbol: yahooSym,
      exchangeName: result.meta?.exchangeName ?? "NSE",
      currency: result.meta?.currency ?? "INR",
      interval: win.interval,
      range: win.range,
      fromDate: analytics.firstDate ?? win.fromDateIso,
      toDate: analytics.lastDate ?? win.toDateIso,
      windowNote: win.windowNote,
      source,
      fallbackUsed: false,
      fetchedAt,
      latencyMs,
      savedToCandleDbCount: savedCount,
      bars,
      corporateActions,
      analytics,
      integrity: integrityMeta,
    };

    historicalCache.set(cacheKey, { data: payload, expiresAt: Date.now() + ttlMs });
    return payload;
  } catch (err) {
    yahooHistoricalHealth.errorCount++;
    yahooHistoricalHealth.lastError = err instanceof Error ? err.message : String(err);
    yahooHistoricalHealth.status = yahooHistoricalHealth.lastSuccessAt ? "DEGRADED" : "DISCONNECTED";

    // Free failover: NSE Bhavcopy MCP (for NSE daily equity history)
    if (win.interval === "1d" && !cleanSym.startsWith("^") && !cleanSym.includes("=")) {
      try {
        const bhav = await fetchNseBhavcopyHistory(cleanSym, 60);
        const rows = extractBhavcopyDailyRows(bhav.data);
        const receivedAtMs = Date.now();
        const report = validateAndSanitizeCandles(rows, {
          expectedIntervalMs: 86_400_000,
          closedCandlesOnly: true,
          nowMs: receivedAtMs,
        });
        if (report.candles.length > 0) {
          const { candles, ...integrityMeta } = report;
          const bars: HistoricalBar[] = candles.map((c) => ({ ...c, adjClose: c.close }));
          const source = `NSE Bhavcopy MCP Free Historical Failover (1d, ${bars.length} bars)`;
          const savedCount = params.saveToCandleDb
            ? persistIfSupported(cleanSym, "1d", bars, source)
            : 0;
          const analytics = computeHistoricalAnalytics(bars, [], "1d");
          const payload: YahooHistoricalResponse = {
            symbol: cleanSym,
            yahooSymbol: yahooSym,
            exchangeName: "NSE",
            currency: "INR",
            interval: "1d",
            range: win.range,
            fromDate: analytics.firstDate ?? win.fromDateIso,
            toDate: analytics.lastDate ?? win.toDateIso,
            windowNote: "Yahoo temporarily unavailable — served via Official NSE Bhavcopy MCP",
            source,
            fallbackUsed: true,
            fetchedAt: bhav.fetchedAt,
            latencyMs: bhav.latencyMs,
            savedToCandleDbCount: savedCount,
            bars,
            corporateActions: [],
            analytics,
            integrity: integrityMeta,
          };
          historicalCache.set(cacheKey, { data: payload, expiresAt: Date.now() + ttlMs });
          return payload;
        }
      } catch {
        // Fall through to transparent error
      }
    }

    throw err;
  }
}

function persistIfSupported(
  symbol: string,
  interval: HistoricalInterval,
  bars: HistoricalBar[],
  source: string
): number {
  if (interval !== "5m" && interval !== "15m" && interval !== "1d") {
    return 0;
  }
  const plainCandles: OHLCVCandle[] = bars.map((b) => ({
    timestamp: b.timestamp,
    date: b.date,
    open: b.open,
    high: b.high,
    low: b.low,
    close: b.close,
    volume: b.volume,
  }));
  const res = candleDatabase.upsertCandles(symbol, interval, plainCandles, source);
  return res.inserted + res.updated;
}
