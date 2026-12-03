/**
 * Phase 3: Upstox API v2 Historical & Intraday Candle Adapter (Optional, User-Supplied Credentials)
 *
 * Activation:
 * - Set `UPSTOX_ACCESS_TOKEN` in server environment variables (free for Upstox account holders).
 * - Optional: set `UPSTOX_INSTRUMENT_MAP` as JSON `{ "SYMBOL": "NSE_EQ|INE..." }` to extend
 *   beyond the built-in liquid NSE ISIN instrument key map.
 *
 * Hard Constraints:
 * - Never fabricates candles or quotes when credentials are absent.
 * - Reports `READY_FOR_CREDENTIALS` cleanly in Provider Health when unconfigured.
 * - Strictly excludes forming/unclosed candles via `validateAndSanitizeCandles({ closedCandlesOnly: true })`.
 */

import { type OHLCVCandle, validateAndSanitizeCandles } from "../src/lib/indicators";
import type { ProviderHealthStatus } from "./mcpClient";

/** Built-in NSE_EQ instrument keys (ISIN-backed) for core liquid NSE symbols */
const BUILTIN_UPSTOX_KEYS: Record<string, string> = {
  RELIANCE: "NSE_EQ|INE002A01018",
  TCS: "NSE_EQ|INE467B01029",
  HDFCBANK: "NSE_EQ|INE040A01034",
  INFY: "NSE_EQ|INE009A01021",
  ICICIBANK: "NSE_EQ|INE090A01021",
  SBIN: "NSE_EQ|INE062A01020",
  BEL: "NSE_EQ|INE263A01024",
  HAL: "NSE_EQ|INE066F01020",
  NHPC: "NSE_EQ|INE848E01016",
  IDFCFIRSTB: "NSE_EQ|INE092T01019",
  PNB: "NSE_EQ|INE160A01022",
  SUZLON: "NSE_EQ|INE040H01021",
  IRFC: "NSE_EQ|INE053F01010",
  SAIL: "NSE_EQ|INE114A01011",
  NMDC: "NSE_EQ|INE584A01023",
  SJVN: "NSE_EQ|INE002L01015",
  NBCC: "NSE_EQ|INE095N01031",
  UNIONBANK: "NSE_EQ|INE692A01016",
  ONGC: "NSE_EQ|INE213A01029",
  NTPC: "NSE_EQ|INE733E01010",
  POWERGRID: "NSE_EQ|INE752E01010",
  COALINDIA: "NSE_EQ|INE522F01014",
  TATASTEEL: "NSE_EQ|INE081A01020",
  WIPRO: "NSE_EQ|INE075A01022",
  ITC: "NSE_EQ|INE154A01025",
  BANKBARODA: "NSE_EQ|INE028A01039",
  CANBK: "NSE_EQ|INE476A01022",
  BHEL: "NSE_EQ|INE257A01026",
  IOC: "NSE_EQ|INE242A01010",
  GAIL: "NSE_EQ|INE129A01019",
  BPCL: "NSE_EQ|INE029A01011",
  TATAPOWER: "NSE_EQ|INE245A01021",
  ZOMATO: "NSE_EQ|INE758T01015",
  PFC: "NSE_EQ|INE134E01011",
  RECLTD: "NSE_EQ|INE020B01018",
  "^NSEI": "NSE_INDEX|Nifty 50",
  "^NSEBANK": "NSE_INDEX|Nifty Bank",
};

export const upstoxProviderHealth: ProviderHealthStatus = {
  id: "upstox-api-v2",
  name: "Upstox Market Data API v2",
  role: "User-Supplied Authorized 1m / 5m / 15m / 1d NSE Candles (Primary when configured)",
  status: "READY_FOR_CREDENTIALS",
  isDelayed: false,
  delayNotice: "Adapter ready — set UPSTOX_ACCESS_TOKEN (free for Upstox users) to activate primary broker candles",
  latencyMs: null,
  lastSuccessAt: null,
  lastError: null,
  requestsTotal: 0,
  errorCount: 0,
  cacheHits: 0,
  endpoint: "https://api.upstox.com/v2/historical-candle",
};

export function isUpstoxConfigured(): boolean {
  return Boolean(process.env.UPSTOX_ACCESS_TOKEN && process.env.UPSTOX_ACCESS_TOKEN.trim().length > 10);
}

export function getUpstoxHealth(): ProviderHealthStatus {
  if (!isUpstoxConfigured()) {
    return {
      ...upstoxProviderHealth,
      status: "READY_FOR_CREDENTIALS",
      delayNotice:
        "Adapter ready — set UPSTOX_ACCESS_TOKEN in server env to enable Upstox 1m/5m/15m/1d candles",
    };
  }
  return {
    ...upstoxProviderHealth,
    status: upstoxProviderHealth.lastSuccessAt
      ? upstoxProviderHealth.status
      : "HEALTHY",
    delayNotice: "Upstox API v2 token configured — authorized NSE OHLCV active",
  };
}

export function resolveUpstoxInstrumentKey(symbol: string): string | null {
  const sym = symbol.trim().toUpperCase().replace(/\.NS$/i, "");
  if (process.env.UPSTOX_INSTRUMENT_MAP) {
    try {
      const custom = JSON.parse(process.env.UPSTOX_INSTRUMENT_MAP) as Record<string, string>;
      if (custom[sym]) return custom[sym];
    } catch {
      // ignore malformed optional override
    }
  }
  return BUILTIN_UPSTOX_KEYS[sym] ?? null;
}

/**
 * Fetches verified closed OHLCV candles from Upstox API v2 when `UPSTOX_ACCESS_TOKEN` is supplied.
 * Returns `null` cleanly if unconfigured or instrument key is unmapped (allowing fallback chain).
 */
export async function fetchUpstoxCandles(
  symbol: string,
  timeframe: "1m" | "5m" | "15m" | "1d"
): Promise<{
  candles: OHLCVCandle[];
  latencyMs: number;
  receivedAt: string;
  source: string;
  formingCandleDropped: boolean;
  missingBarGaps: number;
} | null> {
  if (!isUpstoxConfigured()) return null;

  const instrumentKey = resolveUpstoxInstrumentKey(symbol);
  if (!instrumentKey) return null;

  const token = process.env.UPSTOX_ACCESS_TOKEN!.trim();
  const intervalSegment =
    timeframe === "1m" ? "1minute" : timeframe === "5m" ? "1minute" : timeframe === "15m" ? "30minute" : "day";

  // Note: Upstox v2 supports `1minute`, `30minute`, `day`. For `5m`/`15m` we request `1minute` and aggregate deterministically!
  const fetchInterval = timeframe === "1d" ? "day" : "1minute";
  const now = new Date();
  const toDate = now.toISOString().slice(0, 10);
  const fromDateObj = new Date(
    now.getTime() - (timeframe === "1d" ? 200 : 12) * 86_400_000
  );
  const fromDate = fromDateObj.toISOString().slice(0, 10);

  const encodedKey = encodeURIComponent(instrumentKey);
  const url =
    timeframe === "1d"
      ? `https://api.upstox.com/v2/historical-candle/${encodedKey}/${fetchInterval}/${toDate}/${fromDate}`
      : `https://api.upstox.com/v2/historical-candle/intraday/${encodedKey}/${fetchInterval}`;

  const t0 = Date.now();
  upstoxProviderHealth.requestsTotal++;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);

  try {
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Upstox API HTTP ${res.status} (${intervalSegment})`);
    }

    const json = (await res.json()) as {
      status?: string;
      data?: {
        candles?: Array<[string, number, number, number, number, number, number?]>;
      };
    };

    const rawRows = json.data?.candles ?? [];
    if (!rawRows.length) {
      throw new Error("Upstox API returned empty candle array");
    }

    const oneMinOrDaily: OHLCVCandle[] = rawRows
      .map((row) => {
        const tsMs = Date.parse(row[0]);
        return {
          timestamp: tsMs,
          date: timeframe === "1d" ? row[0].slice(0, 10) : new Date(tsMs).toISOString(),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5] ?? 0),
        };
      })
      .filter((c) => Number.isFinite(c.timestamp))
      .sort((a, b) => a.timestamp - b.timestamp);

    const bucketMs =
      timeframe === "1m"
        ? 60_000
        : timeframe === "5m"
          ? 5 * 60_000
          : timeframe === "15m"
            ? 15 * 60_000
            : 86_400_000;

    const aggregated =
      timeframe === "5m" || timeframe === "15m"
        ? aggregateCandlesByInterval(oneMinOrDaily, bucketMs)
        : oneMinOrDaily;

    const receivedAtMs = Date.now();
    const report = validateAndSanitizeCandles(aggregated, {
      expectedIntervalMs: bucketMs,
      closedCandlesOnly: true,
      nowMs: receivedAtMs,
    });

    const latencyMs = receivedAtMs - t0;
    upstoxProviderHealth.status = latencyMs > 4000 ? "DEGRADED" : "HEALTHY";
    upstoxProviderHealth.latencyMs = latencyMs;
    upstoxProviderHealth.lastSuccessAt = new Date(receivedAtMs).toISOString();
    upstoxProviderHealth.lastError = null;

    return {
      candles: report.candles,
      latencyMs,
      receivedAt: new Date(receivedAtMs).toISOString(),
      source: `Upstox API v2 (${timeframe}, closed candles)`,
      formingCandleDropped: report.formingCandleDropped,
      missingBarGaps: report.missingBarGaps,
    };
  } catch (err) {
    clearTimeout(timer);
    upstoxProviderHealth.errorCount++;
    upstoxProviderHealth.lastError = err instanceof Error ? err.message : String(err);
    upstoxProviderHealth.status = upstoxProviderHealth.lastSuccessAt ? "DEGRADED" : "DISCONNECTED";
    return null;
  }
}

/**
 * Deterministically aggregates 1m candles into 5m or 15m OHLCV bars anchored to epoch buckets.
 */
export function aggregateCandlesByInterval(candles: OHLCVCandle[], bucketMs: number): OHLCVCandle[] {
  const buckets = new Map<number, OHLCVCandle>();
  for (const c of candles) {
    const bucketTs = Math.floor(c.timestamp / bucketMs) * bucketMs;
    const existing = buckets.get(bucketTs);
    if (!existing) {
      buckets.set(bucketTs, {
        timestamp: bucketTs,
        date: new Date(bucketTs).toISOString(),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp);
}
