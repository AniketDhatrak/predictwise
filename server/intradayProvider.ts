/**
 * Modular Intraday & EOD Market Data Provider Layer
 *
 * Combines:
 * 1. Yahoo Finance Stock API (query1/query2.finance.yahoo.com) for 1m/5m/15m/1d OHLCV candles,
 *    NSE .NS equities, Indian indices (^NSEI / ^NSEBANK / ^BSESN / ^INDIAVIX), and NSE stock search
 * 2. NSE Bhavcopy MCP & NSE CM Market Live MCP (exchange snapshots, breadth, 5Y EOD history)
 * 3. Plug-and-play Angel One SmartAPI broker adapter (ready for user credentials via env vars)
 *
 * Strict Integrity Rules:
 * - Every candle series runs through `validateAndSanitizeCandles`
 * - Never silently substitutes mock or stale data
 * - Reports exact source, timestamps, latency, delay notice, and stale-feed lockout flags
 */

import {
  type OHLCVCandle,
  validateAndSanitizeCandles,
  type CandleIntegrityReport,
} from "../src/lib/indicators";
import {
  nseBhavcopyMcp,
  nseLiveMcp,
  fetchNseBhavcopyHistory,
  type ProviderHealthStatus,
} from "./mcpClient";
import { fetchUpstoxCandles, getUpstoxHealth } from "./upstoxAdapter";
import { candleDatabase } from "./candleDatabase";
import { fnoOiProviderHealth } from "./fnoOiProvider";
import { yahooHistoricalHealth } from "./yahooHistoricalProvider";

export interface MarketCandleResponse {
  symbol: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  candles: OHLCVCandle[];
  quote: {
    price: number;
    previousClose: number;
    change: number;
    changePct: number;
    dayHigh: number;
    dayLow: number;
    volume: number;
    fiftyTwoWeekHigh?: number;
    fiftyTwoWeekLow?: number;
    /** Separately timestamped live quote ISO string (independent from closed candle close time) */
    quoteTimestamp: string;
  } | null;
  source: string;
  isDelayed: boolean;
  delayNotice: string;
  fetchedAt: string;
  /** Exact ISO timestamp when payload was received by server */
  receivedAt: string;
  /** Latest market data timestamp (live quote or last completed candle) */
  dataTimestamp: string;
  /** Timestamp of the most recent FULLY CLOSED candle used for indicators/VWAP/volume */
  lastCompletedCandleAt: string | null;
  /** Measured feed delay in milliseconds (receivedAt - dataTimestamp) */
  delayMs: number;
  /** Count of missing/skipped expected bars detected in the series */
  missingCandleCount: number;
  /** True when an in-progress forming candle was stripped before indicator computation */
  formingCandleDropped: boolean;
  latencyMs: number;
  integrity: Omit<CandleIntegrityReport, "candles">;
  signalsDisabled: boolean;
  signalsDisabledReason: string | null;
}

interface CacheItem<T> {
  data: T;
  expiresAt: number;
}

const candleCache = new Map<string, CacheItem<MarketCandleResponse>>();

export const yahooIntradayHealth: ProviderHealthStatus = {
  id: "yahoo-intraday-ohlcv",
  name: "Yahoo Finance Stock API",
  role: "1m / 5m / 15m / 1d NSE Stock OHLCV Candles & Symbol Search",
  status: "DISCONNECTED",
  isDelayed: false,
  delayNotice: "Yahoo Stock API (query1/query2.finance.yahoo.com) — ~15–60s exchange sync",
  latencyMs: null,
  lastSuccessAt: null,
  lastError: null,
  requestsTotal: 0,
  errorCount: 0,
  cacheHits: 0,
  endpoint: "https://query1.finance.yahoo.com/v8/finance/chart",
};

export function getAngelOneHealth(): ProviderHealthStatus {
  const configured = Boolean(
    process.env.ANGEL_ONE_API_KEY &&
      process.env.ANGEL_ONE_CLIENT_CODE &&
      process.env.ANGEL_ONE_TOTP_SECRET
  );
  return {
    id: "angel-one-smartapi",
    name: "Angel One SmartAPI Broker Feed",
    role: "Authorized Low-Latency 1m/5m Broker OHLCV & Tick Stream",
    status: configured ? "HEALTHY" : "READY_FOR_CREDENTIALS",
    isDelayed: false,
    delayNotice: configured
      ? "Authorized real-time broker OHLCV active"
      : "Adapter ready — add ANGEL_ONE_API_KEY, ANGEL_ONE_CLIENT_CODE & ANGEL_ONE_TOTP_SECRET to activate",
    latencyMs: null,
    lastSuccessAt: null,
    lastError: null,
    requestsTotal: 0,
    errorCount: 0,
    cacheHits: 0,
    endpoint: "https://apiconnect.angelone.in",
  };
}

export function getCandleDbHealth(): ProviderHealthStatus {
  const stats = candleDatabase.getStats();
  return {
    id: "own-candle-database",
    name: "Own Candle Database (1m / 5m / 15m / 1d)",
    role: "Persistent Closed-Candle Repository (Upstox -> NSE Bhavcopy/Live MCP -> Yahoo Fallback)",
    status: stats.totalCandles > 0 ? "HEALTHY" : "READY_FOR_CREDENTIALS",
    isDelayed: false,
    delayNotice: `${stats.totalCandles.toLocaleString("en-IN")} closed candles across ${stats.uniqueSymbols} symbols (${stats.backend})`,
    latencyMs: 1,
    lastSuccessAt: stats.lastIngestedAt,
    lastError: null,
    requestsTotal: stats.totalCandles,
    errorCount: 0,
    cacheHits: stats.totalCandles,
    endpoint: stats.backend === "supabase" ? "supabase://public.market_candles" : `local://${stats.backend}`,
  };
}

export function getAllProviderHealth(): ProviderHealthStatus[] {
  return [
    getCandleDbHealth(),
    yahooHistoricalHealth,
    getUpstoxHealth(),
    nseLiveMcp.health,
    nseBhavcopyMcp.health,
    yahooIntradayHealth,
    fnoOiProviderHealth,
    getAngelOneHealth(),
  ];
}

function toYahooSymbol(symbol: string): string {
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

/**
 * Fetches validated OHLCV candles from Yahoo Finance (1m/5m/15m/1d) with automatic
 * failover to NSE Bhavcopy MCP for daily history when daily data is requested.
 */
export async function fetchVerifiedOhlcv(
  symbol: string,
  timeframe: "1m" | "5m" | "15m" | "1d" = "5m",
  rangeOverride?: string
): Promise<MarketCandleResponse> {
  const cleanSym = symbol.trim().toUpperCase();
  const range =
    rangeOverride ??
    (timeframe === "1m" ? "1d" : timeframe === "5m" ? "5d" : timeframe === "15m" ? "5d" : "6mo");
  const cacheKey = `${cleanSym}:${timeframe}:${range}`;
  const ttlMs = timeframe === "1d" ? 5 * 60_000 : 25_000;

  const cached = candleCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    yahooIntradayHealth.cacheHits++;
    return cached.data;
  }

  const yahooSym = toYahooSymbol(cleanSym);
  const t0 = Date.now();
  yahooIntradayHealth.requestsTotal++;

  const expectedIntervalMs =
    timeframe === "1m"
      ? 60_000
      : timeframe === "5m"
        ? 5 * 60_000
        : timeframe === "15m"
          ? 15 * 60_000
          : 86_400_000;

  // During off-market hours or weekends, we check freshness relative to market status
  const isMarketOpenNow = checkNseMarketOpenNow();
  const maxStaleAgeMs =
    timeframe === "1d"
      ? 5 * 86_400_000
      : isMarketOpenNow
        ? 15 * 60_000 // Strict 15-min freshness lockout during active NSE hours
        : undefined; // Outside market hours, latest session close is valid for analysis (flagged clearly)

  // --- PRIORITY 1: Upstox API v2 (when user supplies UPSTOX_ACCESS_TOKEN) ---
  try {
    const upstox = await fetchUpstoxCandles(cleanSym, timeframe);
    if (upstox && upstox.candles.length >= 15) {
      const receivedAtMs = Date.now();
      const report = validateAndSanitizeCandles(upstox.candles, {
        expectedIntervalMs,
        maxStaleAgeMs,
        closedCandlesOnly: true,
        nowMs: receivedAtMs,
      });
      const { candles, ...integrityMeta } = report;
      const last = candles[candles.length - 1];
      const prev = candles[candles.length - 2] ?? last;
      const lastCompletedCandleAt = last ? new Date(last.timestamp).toISOString() : null;
      const dataTimestamp = lastCompletedCandleAt ?? upstox.receivedAt;
      const delayMs = last ? Math.max(0, receivedAtMs - last.timestamp) : 0;
      const response: MarketCandleResponse = {
        symbol: cleanSym,
        timeframe,
        candles,
        quote: last
          ? {
              price: Math.round(last.close * 100) / 100,
              previousClose: Math.round(prev.close * 100) / 100,
              change: Math.round((last.close - prev.close) * 100) / 100,
              changePct:
                prev.close > 0 ? Math.round(((last.close - prev.close) / prev.close) * 10000) / 100 : 0,
              dayHigh: last.high,
              dayLow: last.low,
              volume: last.volume,
              quoteTimestamp: dataTimestamp,
            }
          : null,
        source: upstox.source,
        isDelayed: !isMarketOpenNow || delayMs > 90_000,
        delayNotice: `Upstox API v2 authorized ${timeframe} closed OHLCV`,
        fetchedAt: upstox.receivedAt,
        receivedAt: upstox.receivedAt,
        dataTimestamp,
        lastCompletedCandleAt,
        delayMs,
        missingCandleCount: report.missingBarGaps,
        formingCandleDropped: upstox.formingCandleDropped || report.formingCandleDropped,
        latencyMs: upstox.latencyMs,
        integrity: integrityMeta,
        signalsDisabled: report.isStale || candles.length < 15 || !report.hasCompleteOhlcv,
        signalsDisabledReason: report.isStale
          ? "Upstox candle feed stale beyond tolerance."
          : candles.length < 15
            ? "Insufficient closed Upstox candles."
            : null,
      };
      candleDatabase.upsertCandles(cleanSym, timeframe, candles, response.source);
      candleCache.set(cacheKey, { data: response, expiresAt: Date.now() + ttlMs });
      return response;
    }
  } catch {
    // Fall through to NSE Bhavcopy / Yahoo fallback chain
  }

  // --- PRIORITY 2 (Daily Equity Bars): Official NSE Bhavcopy MCP for <=1Y before Yahoo fallback ---
  const isDeepMultiYearRange = ["2y", "3y", "5y", "10y", "max"].includes(range.toLowerCase());
  if (timeframe === "1d" && !isDeepMultiYearRange && !cleanSym.startsWith("^") && !cleanSym.includes("=")) {
    try {
      const months = range === "1y" ? 12 : range === "3mo" ? 4 : range === "1mo" ? 2 : 6;
      const bhav = await fetchNseBhavcopyHistory(cleanSym, months);
      const receivedAtMs = Date.now();
      const receivedAt = new Date(receivedAtMs).toISOString();
      const rows = extractBhavcopyRows(bhav.data);
      const report = validateAndSanitizeCandles(rows, {
        expectedIntervalMs: 86_400_000,
        closedCandlesOnly: true,
        nowMs: receivedAtMs,
      });
      if (report.candles.length >= 15) {
        const { candles, ...integrityMeta } = report;
        const last = candles[candles.length - 1];
        const prev = candles[candles.length - 2] ?? last;
        const lastCompletedCandleAt = last ? new Date(last.timestamp).toISOString() : null;
        const dataTimestamp = lastCompletedCandleAt ?? receivedAt;
        const delayMs = last ? Math.max(0, receivedAtMs - last.timestamp) : 0;
        const response: MarketCandleResponse = {
          symbol: cleanSym,
          timeframe: "1d",
          candles,
          quote: last
            ? {
                price: Math.round(last.close * 100) / 100,
                previousClose: Math.round(prev.close * 100) / 100,
                change: Math.round((last.close - prev.close) * 100) / 100,
                changePct:
                  prev.close > 0 ? Math.round(((last.close - prev.close) / prev.close) * 10000) / 100 : 0,
                dayHigh: last.high,
                dayLow: last.low,
                volume: last.volume,
                quoteTimestamp: dataTimestamp,
              }
            : null,
          source: "NSE Bhavcopy MCP (Official Daily EOD)",
          isDelayed: true,
          delayNotice: "Official NSE Bhavcopy Daily EOD (Primary EOD feed)",
          fetchedAt: bhav.fetchedAt,
          receivedAt,
          dataTimestamp,
          lastCompletedCandleAt,
          delayMs,
          missingCandleCount: report.missingBarGaps,
          formingCandleDropped: report.formingCandleDropped,
          latencyMs: bhav.latencyMs,
          integrity: integrityMeta,
          signalsDisabled: !report.hasCompleteOhlcv,
          signalsDisabledReason: !report.hasCompleteOhlcv ? "Incomplete OHLCV fields in Bhavcopy EOD." : null,
        };
        candleDatabase.upsertCandles(cleanSym, "1d", candles, response.source);
        candleCache.set(cacheKey, { data: response, expiresAt: Date.now() + 5 * 60_000 });
        return response;
      }
    } catch {
      // Fall through cleanly to Yahoo Finance last fallback
    }
  }

  // --- PRIORITY 3 (Last Fallback): Yahoo Finance Stock API (query1/query2) ---
  try {
    const yahooHosts = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
    let res: Response | null = null;
    let lastHttpStatus = 0;

    const nowSec = Math.floor(Date.now() / 1000);
    const yahooRangeQuery =
      timeframe === "1d" && range.toLowerCase() === "max"
        ? `interval=1d&period1=0&period2=${nowSec}&includePrePost=false`
        : `interval=${timeframe}&range=${encodeURIComponent(range)}&includePrePost=false`;

    for (const host of yahooHosts) {
      const url = `${host}/v8/finance/chart/${encodeURIComponent(yahooSym)}?${yahooRangeQuery}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9_000);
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
        lastHttpStatus = attempt.status;
      } catch {
        clearTimeout(timer);
      }
    }

    if (!res || !res.ok) {
      throw new Error(`Yahoo Stock API OHLCV HTTP ${lastHttpStatus || "TIMEOUT"}`);
    }

    const json = (await res.json()) as {
      chart?: {
        error?: { description?: string };
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            regularMarketTime?: number;
            chartPreviousClose?: number;
            previousClose?: number;
            regularMarketDayHigh?: number;
            regularMarketDayLow?: number;
            regularMarketVolume?: number;
            fiftyTwoWeekHigh?: number;
            fiftyTwoWeekLow?: number;
          };
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              high?: Array<number | null>;
              low?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
        }>;
      };
    };

    const result = json.chart?.result?.[0];
    if (!result || !result.timestamp?.length) {
      throw new Error(json.chart?.error?.description ?? "Empty OHLCV payload");
    }

    const q = result.indicators?.quote?.[0];
    const rawCandles: Partial<OHLCVCandle>[] = [];
    for (let i = 0; i < result.timestamp.length; i++) {
      const tsMs = result.timestamp[i] * 1000;
      const o = q?.open?.[i];
      const h = q?.high?.[i];
      const l = q?.low?.[i];
      const c = q?.close?.[i];
      const v = q?.volume?.[i] ?? 0;
      if (o == null || h == null || l == null || c == null) continue;
      rawCandles.push({
        timestamp: tsMs,
        date:
          timeframe === "1d"
            ? new Date(tsMs + 5.5 * 3600_000).toISOString().slice(0, 10)
            : new Date(tsMs).toISOString(),
        open: Number(o),
        high: Number(h),
        low: Number(l),
        close: Number(c),
        volume: Number(v || 0),
      });
    }

    const receivedAtMs = Date.now();
    const receivedAt = new Date(receivedAtMs).toISOString();

    const report = validateAndSanitizeCandles(rawCandles, {
      expectedIntervalMs,
      maxStaleAgeMs,
      closedCandlesOnly: true,
      nowMs: receivedAtMs,
    });

    const latencyMs = receivedAtMs - t0;
    const fetchedAt = receivedAt;
    yahooIntradayHealth.status = latencyMs > 4000 ? "DEGRADED" : "HEALTHY";
    yahooIntradayHealth.latencyMs = latencyMs;
    yahooIntradayHealth.lastSuccessAt = fetchedAt;
    yahooIntradayHealth.lastError = null;

    const meta = result.meta;
    const lastCandle = report.candles[report.candles.length - 1];
    const price = meta?.regularMarketPrice ?? lastCandle?.close ?? 0;

    // Separate timestamped live quote (Yahoo meta.regularMarketTime is epoch seconds)
    const quoteTsMs =
      typeof meta?.regularMarketTime === "number" && Number.isFinite(meta.regularMarketTime) && meta.regularMarketTime > 0
        ? meta.regularMarketTime * 1000
        : lastCandle?.timestamp ?? receivedAtMs;
    const quoteTimestamp = new Date(quoteTsMs).toISOString();

    const lastCompletedCandleMs = report.lastCompletedCandleMs ?? lastCandle?.timestamp ?? null;
    const lastCompletedCandleAt =
      lastCompletedCandleMs !== null ? new Date(lastCompletedCandleMs).toISOString() : null;
    const dataTimestampMs = Math.max(quoteTsMs, lastCompletedCandleMs ?? 0) || receivedAtMs;
    const dataTimestamp = new Date(dataTimestampMs).toISOString();
    const delayMs = Math.max(0, receivedAtMs - dataTimestampMs);
    const missingCandleCount = report.missingBarGaps;

    // Yahoo v8 omits `meta.previousClose` on multi-day/multi-month ranges and sets `chartPreviousClose`
    // to the close BEFORE the entire chart range (e.g. 3–6 months ago). Always derive true prior-session close.
    let derivedPrevClose: number | undefined = meta?.previousClose;
    if (!derivedPrevClose && report.candles.length >= 2) {
      if (timeframe === "1d") {
        derivedPrevClose = report.candles[report.candles.length - 2].close;
      } else if (lastCandle) {
        const lastDayIst = new Date(lastCandle.timestamp + 5.5 * 3600_000).toISOString().slice(0, 10);
        for (let idx = report.candles.length - 2; idx >= 0; idx--) {
          const dayIst = new Date(report.candles[idx].timestamp + 5.5 * 3600_000).toISOString().slice(0, 10);
          if (dayIst !== lastDayIst) {
            derivedPrevClose = report.candles[idx].close;
            break;
          }
        }
      }
    }
    const prevClose = derivedPrevClose ?? meta?.chartPreviousClose ?? report.candles[0]?.open ?? price;
    const change = Math.round((price - prevClose) * 100) / 100;
    const changePct = prevClose > 0 ? Math.round(((price - prevClose) / prevClose) * 10000) / 100 : 0;

    const tooManyMissingCandles = timeframe !== "1d" && missingCandleCount > 5;
    const signalsDisabled =
      report.isStale ||
      report.candles.length < 15 ||
      !report.hasCompleteOhlcv ||
      tooManyMissingCandles;
    const signalsDisabledReason = report.isStale
      ? `Feed stale by ${Math.round((report.staleAgeMs ?? 0) / 60000)}m — actionable intraday signals disabled.`
      : report.candles.length < 15
        ? `Insufficient fully closed OHLCV bars (${report.candles.length}) for technical indicator calculation.`
        : !report.hasCompleteOhlcv
          ? "Incomplete OHLCV fields detected — actionable signals blocked."
          : tooManyMissingCandles
            ? `Incomplete candle feed (${missingCandleCount} missing ${timeframe} bars) — actionable signals blocked.`
            : null;

    const { candles, ...integrityMeta } = report;
    const response: MarketCandleResponse = {
      symbol: cleanSym,
      timeframe,
      candles,
      quote: price > 0
        ? {
            price: Math.round(price * 100) / 100,
            previousClose: Math.round(prevClose * 100) / 100,
            change,
            changePct,
            dayHigh: Math.round((meta?.regularMarketDayHigh ?? lastCandle?.high ?? price) * 100) / 100,
            dayLow: Math.round((meta?.regularMarketDayLow ?? lastCandle?.low ?? price) * 100) / 100,
            volume: meta?.regularMarketVolume ?? lastCandle?.volume ?? 0,
            fiftyTwoWeekHigh: meta?.fiftyTwoWeekHigh,
            fiftyTwoWeekLow: meta?.fiftyTwoWeekLow,
            quoteTimestamp,
          }
        : null,
      source: `Yahoo Finance OHLCV (${timeframe}, closed candles)`,
      isDelayed: !isMarketOpenNow || delayMs > 90_000,
      delayNotice: isMarketOpenNow
        ? `Intraday ${timeframe} closed OHLCV + separate live quote (~${Math.round(delayMs / 1000)}s delay)`
        : `NSE Market Closed — showing verified latest session ${timeframe} closed OHLCV`,
      fetchedAt,
      receivedAt,
      dataTimestamp,
      lastCompletedCandleAt,
      delayMs,
      missingCandleCount,
      formingCandleDropped: report.formingCandleDropped,
      latencyMs,
      integrity: integrityMeta,
      signalsDisabled,
      signalsDisabledReason,
    };

    if (candles.length > 0) {
      candleDatabase.upsertCandles(cleanSym, timeframe, candles, response.source);
    }
    candleCache.set(cacheKey, { data: response, expiresAt: Date.now() + ttlMs });
    return response;
  } catch (err) {
    yahooIntradayHealth.errorCount++;
    yahooIntradayHealth.lastError = err instanceof Error ? err.message : String(err);
    yahooIntradayHealth.status = yahooIntradayHealth.lastSuccessAt ? "DEGRADED" : "DISCONNECTED";

    // Failover to NSE Bhavcopy MCP for daily EOD history (never mock!)
    if (timeframe === "1d" && !cleanSym.startsWith("^") && !cleanSym.includes("=")) {
      try {
        const bhav = await fetchNseBhavcopyHistory(cleanSym, 6);
        const receivedAtMs = Date.now();
        const receivedAt = new Date(receivedAtMs).toISOString();
        const rows = extractBhavcopyRows(bhav.data);
        const report = validateAndSanitizeCandles(rows, {
          expectedIntervalMs: 86_400_000,
          closedCandlesOnly: true,
          nowMs: receivedAtMs,
        });
        const { candles, ...integrityMeta } = report;
        const last = candles[candles.length - 1];
        const prev = candles[candles.length - 2] ?? last;
        const lastCompletedCandleAt = last ? new Date(last.timestamp).toISOString() : null;
        const dataTimestamp = lastCompletedCandleAt ?? receivedAt;
        const delayMs = last ? Math.max(0, receivedAtMs - last.timestamp) : 0;
        const response: MarketCandleResponse = {
          symbol: cleanSym,
          timeframe: "1d",
          candles,
          quote: last
            ? {
                price: last.close,
                previousClose: prev.close,
                change: Math.round((last.close - prev.close) * 100) / 100,
                changePct:
                  prev.close > 0 ? Math.round(((last.close - prev.close) / prev.close) * 10000) / 100 : 0,
                dayHigh: last.high,
                dayLow: last.low,
                volume: last.volume,
                quoteTimestamp: dataTimestamp,
              }
            : null,
          source: "NSE Bhavcopy MCP (Failover EOD)",
          isDelayed: true,
          delayNotice: "Official NSE Bhavcopy Daily EOD (Failover active)",
          fetchedAt: bhav.fetchedAt,
          receivedAt,
          dataTimestamp,
          lastCompletedCandleAt,
          delayMs,
          missingCandleCount: report.missingBarGaps,
          formingCandleDropped: report.formingCandleDropped,
          latencyMs: bhav.latencyMs,
          integrity: integrityMeta,
          signalsDisabled: candles.length < 15 || !report.hasCompleteOhlcv,
          signalsDisabledReason:
            candles.length < 15 ? "Insufficient EOD Bhavcopy bars returned." : null,
        };
        if (candles.length > 0) {
          candleDatabase.upsertCandles(cleanSym, "1d", candles, response.source);
        }
        candleCache.set(cacheKey, { data: response, expiresAt: Date.now() + 5 * 60_000 });
        return response;
      } catch {
        // Both providers failed — throw transparent error
      }
    }

    throw err;
  }
}

/**
 * Extracts OHLCV candles from NSE Bhavcopy MCP `get_stock_history` payload shapes.
 */
export function extractBhavcopyRows(payload: unknown): Partial<OHLCVCandle>[] {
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

export function checkNseMarketOpenNow(nowMs = Date.now()): boolean {
  const ist = new Date(nowMs + 5.5 * 3600_000);
  const day = ist.getUTCDay();
  if (day === 0 || day === 6) return false;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30;
}

/**
 * Searches NSE (.NS) equities via Yahoo Finance Stock Search API (query1/query2).
 */
export async function searchYahooNseSymbols(
  query: string
): Promise<Array<{ symbol: string; name: string; sector: string; exchange: string }>> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const hosts = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
  for (const host of hosts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const url = `${host}/v1/finance/search?q=${encodeURIComponent(trimmed)}&quotesCount=15&newsCount=0&enableFuzzyQuery=false`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) PredictWise/2.0",
          Accept: "application/json",
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const json = (await res.json()) as {
        quotes?: Array<{
          symbol?: string;
          shortname?: string;
          longname?: string;
          exchange?: string;
          exchDisp?: string;
          sector?: string;
          industry?: string;
          quoteType?: string;
        }>;
      };

      const out: Array<{ symbol: string; name: string; sector: string; exchange: string }> = [];
      for (const q of json.quotes ?? []) {
        const rawSym = String(q.symbol ?? "").toUpperCase();
        const isNse = rawSym.endsWith(".NS") || q.exchange === "NSI" || q.exchDisp === "NSE";
        if (!isNse) continue;
        if (q.quoteType && !["EQUITY", "ETF"].includes(q.quoteType.toUpperCase())) continue;
        const cleanSym = rawSym.replace(/\.NS$/i, "");
        if (!cleanSym) continue;
        out.push({
          symbol: cleanSym,
          name: String(q.longname || q.shortname || cleanSym),
          sector: String(q.sector || q.industry || "NSE Equity"),
          exchange: "NSE",
        });
      }
      return out;
    } catch {
      clearTimeout(timer);
    }
  }
  return [];
}

