import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SYMBOL_MAP: Record<string, string> = {
  TCS: "TCS.NS", HDFCBANK: "HDFCBANK.NS", RELIANCE: "RELIANCE.NS",
  INFY: "INFY.NS", BHARTIARTL: "BHARTIARTL.NS", LT: "LT.NS",
  WIPRO: "WIPRO.NS", ICICIBANK: "ICICIBANK.NS", SUNPHARMA: "SUNPHARMA.NS",
  TATAMOTORS: "TATAMOTORS.NS", MARUTI: "MARUTI.NS", HINDUNILVR: "HINDUNILVR.NS",
  COALINDIA: "COALINDIA.NS", PERSISTENT: "PERSISTENT.NS", IRFC: "IRFC.NS",
  TATAELXSI: "TATAELXSI.NS", ZOMATO: "ZOMATO.NS", Dixon: "DIXON.NS",
};

const INDEX_SYMBOLS: Record<string, string> = {
  NIFTY: "^NSEI", SENSEX: "^BSESN",
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// Cache crumb + cookies (valid for ~minutes)
let cachedCrumb: string | null = null;
let cachedCookies: string | null = null;
let crumbTimestamp = 0;
const CRUMB_TTL = 5 * 60 * 1000; // 5 minutes

async function getCrumbAndCookies(): Promise<{ crumb: string; cookies: string }> {
  const now = Date.now();
  if (cachedCrumb && cachedCookies && now - crumbTimestamp < CRUMB_TTL) {
    return { crumb: cachedCrumb, cookies: cachedCookies };
  }

  // Step 1: Hit Yahoo to get session cookies
  const initResp = await fetch("https://fc.yahoo.com/", {
    headers: { "User-Agent": UA },
    redirect: "manual",
  });
  // Consume body to avoid leak
  await initResp.text();

  const setCookies = initResp.headers.getSetCookie?.() || [];
  const cookieStr = setCookies
    .map((c: string) => c.split(";")[0])
    .join("; ");

  if (!cookieStr) {
    throw new Error("Failed to obtain Yahoo session cookies");
  }

  // Step 2: Get crumb using cookies
  const crumbResp = await fetch("https://query2.finance.yahoo.com/v1/test/getcrumb", {
    headers: {
      "User-Agent": UA,
      Cookie: cookieStr,
    },
  });

  if (!crumbResp.ok) {
    const text = await crumbResp.text();
    throw new Error(`Failed to get crumb [${crumbResp.status}]: ${text}`);
  }

  const crumb = await crumbResp.text();
  if (!crumb || crumb.length > 50) {
    throw new Error("Invalid crumb received");
  }

  cachedCrumb = crumb;
  cachedCookies = cookieStr;
  crumbTimestamp = now;

  return { crumb, cookies: cookieStr };
}

async function fetchQuotes(symbols: string[]): Promise<any[]> {
  const { crumb, cookies } = await getCrumbAndCookies();
  const joined = symbols.join(",");
  const url = `https://query2.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(joined)}&crumb=${encodeURIComponent(crumb)}`;

  const resp = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Cookie: cookies,
    },
  });

  if (!resp.ok) {
    const text = await resp.text();
    console.error(`Quote API error [${resp.status}]:`, text);
    // Invalidate crumb cache on auth failure
    if (resp.status === 401 || resp.status === 403) {
      cachedCrumb = null;
      cachedCookies = null;
    }
    throw new Error(`Yahoo quote API returned ${resp.status}`);
  }

  const data = await resp.json();
  return data.quoteResponse?.result || [];
}

async function fetchChart(yahooSymbol: string, range = "3mo"): Promise<any[]> {
  const { crumb, cookies } = await getCrumbAndCookies();
  // Choose appropriate interval based on range
  let interval = "1d";
  if (range === "1d") interval = "5m";
  else if (range === "5y" || range === "max") interval = "1wk";

  const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=${range}&interval=${interval}&crumb=${encodeURIComponent(crumb)}`;

  const resp = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Cookie: cookies,
    },
  });

  if (!resp.ok) {
    const text = await resp.text();
    console.error(`Chart API error [${resp.status}]:`, text);
    throw new Error(`Chart API returned ${resp.status}`);
  }

  const data = await resp.json();
  const result = data.chart?.result?.[0];
  if (!result) return [];

  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];

  return timestamps
    .map((ts: number, i: number) => {
      const d = new Date(ts * 1000);
      const dateStr = interval === "5m"
        ? d.toISOString().slice(0, 16) // include time for intraday
        : d.toISOString().slice(0, 10);
      return {
        date: dateStr,
        price: closes[i] != null ? Math.round(closes[i] * 100) / 100 : null,
      };
    })
    .filter((p: any) => p.price !== null);
}

async function searchStocks(query: string): Promise<any[]> {
  const { crumb, cookies } = await getCrumbAndCookies();
  const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=12&newsCount=0&listsCount=0&crumb=${encodeURIComponent(crumb)}`;

  const resp = await fetch(url, {
    headers: { "User-Agent": UA, Cookie: cookies },
  });

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      cachedCrumb = null;
      cachedCookies = null;
    }
    throw new Error(`Yahoo search API returned ${resp.status}`);
  }

  const data = await resp.json();
  const quotes = data.quotes || [];

  // Filter to equities on NSE/BSE
  return quotes
    .filter((q: any) => q.quoteType === "EQUITY" && (q.exchange === "NSI" || q.exchange === "BSE" || q.exchDisp === "NSE" || q.exchDisp === "BSE" || q.symbol?.endsWith(".NS") || q.symbol?.endsWith(".BO")))
    .map((q: any) => ({
      symbol: q.symbol?.replace(".NS", "").replace(".BO", "") || q.symbol,
      yahooSymbol: q.symbol,
      name: q.shortname || q.longname || q.symbol,
      exchange: q.exchDisp || q.exchange,
      type: q.quoteType,
    }))
    .slice(0, 10);
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { action, symbols, symbol, range, query } = await req.json();

    if (action === "search") {
      if (!query || typeof query !== "string") {
        return new Response(
          JSON.stringify({ error: "Missing 'query' parameter" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const results = await searchStocks(query);

      // Fetch live prices for search results
      if (results.length > 0) {
        try {
          const yahooSymbols = results.map((r: any) => r.yahooSymbol);
          const quotes = await fetchQuotes(yahooSymbols);
          const priceMap: Record<string, any> = {};
          for (const q of quotes) {
            priceMap[q.symbol] = {
              cmp: q.regularMarketPrice,
              change: q.regularMarketChange,
              changePct: q.regularMarketChangePercent,
            };
          }
          for (const r of results) {
            const price = priceMap[r.yahooSymbol];
            if (price) {
              r.cmp = price.cmp;
              r.change = price.change;
              r.changePct = price.changePct;
            }
          }
        } catch (e) {
          console.error("Failed to fetch prices for search results:", e);
        }
      }

      return new Response(
        JSON.stringify({ results }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "quotes") {
      const yahooSymbols = [
        ...(symbols || []).map((s: string) => SYMBOL_MAP[s] || `${s}.NS`),
        INDEX_SYMBOLS.NIFTY,
        INDEX_SYMBOLS.SENSEX,
      ];

      const quotes = await fetchQuotes(yahooSymbols);

      const stockQuotes: Record<string, any> = {};
      const indices: Record<string, any> = {};

      for (const q of quotes) {
        if (q.symbol === INDEX_SYMBOLS.NIFTY) {
          indices.nifty = { value: q.regularMarketPrice, change: q.regularMarketChange, changePct: q.regularMarketChangePercent };
        } else if (q.symbol === INDEX_SYMBOLS.SENSEX) {
          indices.sensex = { value: q.regularMarketPrice, change: q.regularMarketChange, changePct: q.regularMarketChangePercent };
        } else {
          const origSymbol = Object.entries(SYMBOL_MAP).find(([, v]) => v === q.symbol)?.[0] || q.symbol.replace(".NS", "");
          stockQuotes[origSymbol] = {
            symbol: origSymbol,
            name: q.shortName || q.longName || origSymbol,
            cmp: q.regularMarketPrice,
            change: q.regularMarketChange,
            changePct: q.regularMarketChangePercent,
            volume: q.regularMarketVolume,
            marketCap: q.marketCap,
            pe: q.trailingPE,
            fiftyDayAvg: q.fiftyDayAverage,
            twoHundredDayAvg: q.twoHundredDayAverage,
          };
        }
      }

      return new Response(
        JSON.stringify({ stocks: stockQuotes, indices }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "chart") {
      const yahooSymbol = SYMBOL_MAP[symbol] || `${symbol}.NS`;
      const chartData = await fetchChart(yahooSymbol, range || "3mo");
      return new Response(
        JSON.stringify({ chart: chartData }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ error: "Invalid action. Use 'search', 'quotes', or 'chart'." }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("stock-data error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
