/**
 * Optional Free F&O Open Interest (OI) Context Provider
 *
 * Hard Constraints (Phase 4):
 * - Free services only; no paid APIs.
 * - Never estimate, interpolate, or synthesize PCR, Max Pain, or OI changes.
 * - Whenever live option-chain OI is unavailable or the stock is not an NSE F&O underlying,
 *   explicitly return `status: "unavailable"` with `null` values and a clear reason.
 */

import {
  createUnavailableFnoOiContext,
  type FnoOiContext,
} from "../src/lib/signalQualityEngine";
import type { ProviderHealthStatus } from "./mcpClient";

/**
 * Subset of major liquid NSE F&O cash-market underlyings for eligibility tagging.
 * Eligibility does NOT fabricate OI — it only clarifies whether the symbol trades in NSE F&O.
 */
const NSE_FNO_ELIGIBLE_SET = new Set([
  "RELIANCE", "TCS", "HDFCBANK", "ICICIBANK", "INFY", "SBIN", "BHARTIARTL", "ITC",
  "KOTAKBANK", "LT", "AXISBANK", "BAJFINANCE", "MARUTI", "SUNPHARMA", "TITAN",
  "WIPRO", "HCLTECH", "NTPC", "ONGC", "POWERGRID", "TATASTEEL", "TATAMOTORS",
  "TMPV", "HINDALCO", "COALINDIA", "JSWSTEEL", "M&M", "ULTRACEMCO", "ADANIPORTS",
  "ADANIENT", "BAJAJFINSV", "TECHM", "DRREDDY", "CIPLA", "BPCL", "IOC", "GAIL",
  "SAIL", "BEL", "BHEL", "PNB", "BANKBARODA", "CANBK", "FEDERALBNK", "IDFCFIRSTB",
  "INDUSINDBK", "RBLBANK", "BANDHANBNK", "LICHSGFIN", "MANAPPURAM", "MUTHOOTFIN",
  "PFC", "RECLTD", "IRCTC", "TATAPOWER", "VEDL", "NMDC", "NATIONALUM", "ASHOKLEY",
  "MOTHERSON", "EXIDEIND", "BIOCON", "AUROPHARMA", "LUPIN", "DABUR", "MARICO",
  "GODREJCP", "TATACONSUM", "INDUSTOWER", "IDEA", "DLF", "INDHOTEL", "TRENT",
  "ZOMATO", "ETERNAL", "JIOFIN", "HAL", "NBCC", "CONCOR", "PETRONET", "IGL",
  "MGL", "CHAMBLFERT", "CROMPTON", "HAVELLS", "VOLTAS", "ZYDUSLIFE", "GRANULES",
  "LAURUSLABS", "SYNGENE", "AUBANK", "CUB", "LTF", "ABCAPITAL", "IEX", "MCX",
  "BSE", "CDSL", "ANGELONE", "HUDCO", "IREDA", "IRFC", "RVNL", "NHPC", "SJVN",
  "UNIONBANK", "INDIANB", "BANKINDIA", "CENTRALBK", "UCOBANK", "MAHABANK",
]);

export const fnoOiProviderHealth: ProviderHealthStatus = {
  id: "nse-fno-oi-optional",
  name: "Optional NSE F&O OI Context",
  role: "Optional Free Option-Chain PCR / Max Pain / OI Change (Never Estimated)",
  status: "DEGRADED",
  isDelayed: true,
  delayNotice:
    "Optional free feed — NSE CM MCP does not expose live option-chain OI; displays 'unavailable' when missing (never estimated)",
  latencyMs: null,
  lastSuccessAt: null,
  lastError: null,
  requestsTotal: 0,
  errorCount: 0,
  cacheHits: 0,
  endpoint: "https://www.nseindia.com/api/option-chain-equities (session-gated)",
};

interface CachedFnoOi {
  value: FnoOiContext;
  expiresAt: number;
}

const fnoOiCache = new Map<string, CachedFnoOi>();
const CACHE_TTL_MS = 2 * 60_000;

export function isNseFnoEligible(symbol: string): boolean {
  return NSE_FNO_ELIGIBLE_SET.has(symbol.trim().toUpperCase());
}

/**
 * Fetches optional live F&O OI context when a verified free feed responds cleanly.
 * If blocked/rate-limited/non-F&O, returns explicit `status: "unavailable"` with null metrics.
 * NEVER estimates, interpolates, or fabricates OI, PCR, or Max Pain.
 */
export async function fetchOptionalFnoOiContext(
  symbol: string,
  options?: { skipNetwork?: boolean }
): Promise<FnoOiContext> {
  const cleanSym = symbol.trim().toUpperCase();
  const eligible = isNseFnoEligible(cleanSym);

  if (!eligible) {
    return createUnavailableFnoOiContext(
      cleanSym,
      false,
      `${cleanSym} is outside the tracked NSE F&O derivative list — F&O OI context unavailable (never estimated).`
    );
  }

  const cached = fnoOiCache.get(cleanSym);
  if (cached && cached.expiresAt > Date.now()) {
    fnoOiProviderHealth.cacheHits++;
    return cached.value;
  }

  if (options?.skipNetwork || process.env.DISABLE_LIVE_FNO_OI_FETCH === "1") {
    return createUnavailableFnoOiContext(
      cleanSym,
      true,
      "Live NSE option-chain OI feed unavailable — shown as unavailable (never estimated)."
    );
  }

  // Attempt free public NSE option-chain JSON (requires NSE cookies; frequently 401/403 on cloud IPs).
  // Any non-200 or malformed response degrades cleanly to `status: "unavailable"` without retrying aggressively.
  fnoOiProviderHealth.requestsTotal++;
  const t0 = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_500);

  try {
    const url = `https://www.nseindia.com/api/option-chain-equities?symbol=${encodeURIComponent(cleanSym)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json, text/plain, */*",
        Referer: "https://www.nseindia.com/option-chain",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`NSE Option-Chain HTTP ${res.status} (session cookie required)`);
    }

    const json = (await res.json()) as {
      records?: { timestamp?: string };
      filtered?: {
        CE?: { totOI?: number };
        PE?: { totOI?: number };
        data?: Array<{
          strikePrice?: number;
          CE?: { openInterest?: number; changeinOpenInterest?: number };
          PE?: { openInterest?: number; changeinOpenInterest?: number };
        }>;
      };
    };

    const totCallOi = Number(json.filtered?.CE?.totOI ?? NaN);
    const totPutOi = Number(json.filtered?.PE?.totOI ?? NaN);
    const rows = Array.isArray(json.filtered?.data) ? json.filtered!.data! : [];

    if (!Number.isFinite(totCallOi) || !Number.isFinite(totPutOi) || totCallOi <= 0 || rows.length === 0) {
      throw new Error("Incomplete NSE option-chain OI payload");
    }

    let callOiChg = 0;
    let putOiChg = 0;
    let maxPainStrike: number | null = null;
    let minPainValue = Infinity;

    for (const row of rows) {
      callOiChg += Number(row.CE?.changeinOpenInterest ?? 0) || 0;
      putOiChg += Number(row.PE?.changeinOpenInterest ?? 0) || 0;
    }

    // Exact standard Max Pain calculation across listed strikes
    const strikes = rows
      .map((r) => Number(r.strikePrice ?? NaN))
      .filter((s) => Number.isFinite(s) && s > 0);
    for (const testStrike of strikes) {
      let totalPain = 0;
      for (const r of rows) {
        const k = Number(r.strikePrice ?? 0);
        const ceOi = Number(r.CE?.openInterest ?? 0) || 0;
        const peOi = Number(r.PE?.openInterest ?? 0) || 0;
        if (testStrike > k) totalPain += (testStrike - k) * ceOi;
        if (testStrike < k) totalPain += (k - testStrike) * peOi;
      }
      if (totalPain < minPainValue) {
        minPainValue = totalPain;
        maxPainStrike = testStrike;
      }
    }

    const pcr = Math.round((totPutOi / totCallOi) * 100) / 100;
    const interpretation =
      pcr >= 1.2
        ? `Put-heavy OI (PCR ${pcr.toFixed(2)}) — supportive floor bias`
        : pcr <= 0.75
          ? `Call-heavy OI (PCR ${pcr.toFixed(2)}) — overhead supply bias`
          : `Balanced OI positioning (PCR ${pcr.toFixed(2)})`;

    const fetchedIso = new Date().toISOString();
    fnoOiProviderHealth.status = "HEALTHY";
    fnoOiProviderHealth.latencyMs = Date.now() - t0;
    fnoOiProviderHealth.lastSuccessAt = fetchedIso;
    fnoOiProviderHealth.lastError = null;

    const result: FnoOiContext = {
      available: true,
      status: "AVAILABLE",
      symbol: cleanSym,
      isFnoEligible: true,
      source: "NSE Public Option-Chain JSON",
      asOfIso: json.records?.timestamp ?? fetchedIso,
      pcr,
      maxPain: maxPainStrike,
      totalCallOi: totCallOi,
      totalPutOi: totPutOi,
      callOiChange: callOiChg,
      putOiChange: putOiChg,
      oiInterpretation: interpretation,
      reason: "Live NSE option-chain OI retrieved.",
    };

    fnoOiCache.set(cleanSym, { value: result, expiresAt: Date.now() + CACHE_TTL_MS });
    return result;
  } catch (err) {
    clearTimeout(timer);
    fnoOiProviderHealth.errorCount++;
    fnoOiProviderHealth.lastError = err instanceof Error ? err.message : String(err);
    fnoOiProviderHealth.status = fnoOiProviderHealth.lastSuccessAt ? "DEGRADED" : "DISCONNECTED";

    const unavailable = createUnavailableFnoOiContext(
      cleanSym,
      true,
      "Live NSE option-chain OI feed unavailable (exchange session-gated) — shown as unavailable, never estimated."
    );
    fnoOiCache.set(cleanSym, { value: unavailable, expiresAt: Date.now() + CACHE_TTL_MS });
    return unavailable;
  }
}
