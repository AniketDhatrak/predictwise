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

// Extended list for market_stocks — covers NIFTY 50 + popular mid/small caps
const MARKET_SYMBOLS: string[] = [
  "RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "INFY.NS", "ICICIBANK.NS",
  "BHARTIARTL.NS", "SBIN.NS", "LT.NS", "ITC.NS", "HINDUNILVR.NS",
  "BAJFINANCE.NS", "KOTAKBANK.NS", "AXISBANK.NS", "ASIANPAINT.NS", "MARUTI.NS",
  "TITAN.NS", "SUNPHARMA.NS", "TATAMOTORS.NS", "WIPRO.NS", "HCLTECH.NS",
  "ONGC.NS", "NTPC.NS", "POWERGRID.NS", "ULTRACEMCO.NS", "ADANIENT.NS",
  "ADANIPORTS.NS", "COALINDIA.NS", "BAJAJFINSV.NS", "JSWSTEEL.NS", "TATASTEEL.NS",
  "TECHM.NS", "NESTLEIND.NS", "DRREDDY.NS", "CIPLA.NS", "DIVISLAB.NS",
  "GRASIM.NS", "APOLLOHOSP.NS", "EICHERMOT.NS", "HEROMOTOCO.NS", "M&M.NS",
  "BPCL.NS", "INDUSINDBK.NS", "SBILIFE.NS", "HDFCLIFE.NS", "BRITANNIA.NS",
  "TATACONSUM.NS", "PERSISTENT.NS", "ZOMATO.NS", "IRFC.NS", "TATAELXSI.NS",
  "PIIND.NS", "DMART.NS", "NAUKRI.NS", "BAJAJ-AUTO.NS", "SHREECEM.NS",
];

// Indian mutual fund AMFI codes → we'll fetch from mfapi.in
const MF_SCHEMES: { code: string; name: string; category: string; riskLevel: string; fundHouse: string }[] = [
  { code: "119551", name: "SBI Bluechip Fund - Direct Growth", category: "Equity", riskLevel: "Medium", fundHouse: "SBI MF" },
  { code: "118989", name: "HDFC Mid-Cap Opportunities - Direct Growth", category: "Equity", riskLevel: "High", fundHouse: "HDFC MF" },
  { code: "120503", name: "Axis Long Term Equity - Direct Growth", category: "Equity", riskLevel: "Medium", fundHouse: "Axis MF" },
  { code: "118282", name: "ICICI Pru Balanced Advantage - Direct Growth", category: "Hybrid", riskLevel: "Low", fundHouse: "ICICI Pru MF" },
  { code: "120716", name: "Kotak Corporate Bond Fund - Direct Growth", category: "Debt", riskLevel: "Low", fundHouse: "Kotak MF" },
  { code: "118834", name: "Mirae Asset Large Cap - Direct Growth", category: "Equity", riskLevel: "Medium", fundHouse: "Mirae Asset MF" },
  { code: "122639", name: "Parag Parikh Flexicap - Direct Growth", category: "Equity", riskLevel: "Medium", fundHouse: "PPFAS MF" },
  { code: "118778", name: "Nippon India Small Cap - Direct Growth", category: "Equity", riskLevel: "High", fundHouse: "Nippon MF" },
  { code: "119093", name: "HDFC Short Term Debt - Direct Growth", category: "Debt", riskLevel: "Low", fundHouse: "HDFC MF" },
  { code: "119026", name: "DSP Equity & Bond Fund - Direct Growth", category: "Hybrid", riskLevel: "Medium", fundHouse: "DSP MF" },
  { code: "120828", name: "Quant Active Fund - Direct Growth", category: "Equity", riskLevel: "High", fundHouse: "Quant MF" },
  { code: "120847", name: "Tata Digital India Fund - Direct Growth", category: "Equity", riskLevel: "High", fundHouse: "Tata MF" },
  { code: "119364", name: "Motilal Oswal Flexi Cap - Direct Growth", category: "Equity", riskLevel: "High", fundHouse: "Motilal Oswal MF" },
  { code: "118825", name: "Canara Robeco Bluechip - Direct Growth", category: "Equity", riskLevel: "Medium", fundHouse: "Canara Robeco MF" },
  { code: "125354", name: "UTI Flexi Cap Fund - Direct Growth", category: "Equity", riskLevel: "Medium", fundHouse: "UTI MF" },
];

const INDEX_SYMBOLS: Record<string, string> = {
  NIFTY: "^NSEI", SENSEX: "^BSESN",
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

let cachedCrumb: string | null = null;
let cachedCookies: string | null = null;
let crumbTimestamp = 0;
const CRUMB_TTL = 5 * 60 * 1000;

async function getCrumbAndCookies(): Promise<{ crumb: string; cookies: string }> {
  const now = Date.now();
  if (cachedCrumb && cachedCookies && now - crumbTimestamp < CRUMB_TTL) {
    return { crumb: cachedCrumb, cookies: cachedCookies };
  }

  const initResp = await fetch("https://fc.yahoo.com/", {
    headers: { "User-Agent": UA },
    redirect: "manual",
  });
  await initResp.text();

  const setCookies = initResp.headers.getSetCookie?.() || [];
  const cookieStr = setCookies.map((c: string) => c.split(";")[0]).join("; ");
  if (!cookieStr) throw new Error("Failed to obtain Yahoo session cookies");

  const crumbResp = await fetch("https://query2.finance.yahoo.com/v1/test/getcrumb", {
    headers: { "User-Agent": UA, Cookie: cookieStr },
  });
  if (!crumbResp.ok) throw new Error(`Failed to get crumb [${crumbResp.status}]`);

  const crumb = await crumbResp.text();
  if (!crumb || crumb.length > 50) throw new Error("Invalid crumb received");

  cachedCrumb = crumb;
  cachedCookies = cookieStr;
  crumbTimestamp = now;
  return { crumb, cookies: cookieStr };
}

async function fetchQuotes(symbols: string[]): Promise<any[]> {
  const { crumb, cookies } = await getCrumbAndCookies();
  // Yahoo allows batching ~50 symbols per request
  const results: any[] = [];
  const batchSize = 50;
  for (let i = 0; i < symbols.length; i += batchSize) {
    const batch = symbols.slice(i, i + batchSize);
    const joined = batch.join(",");
    const url = `https://query2.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(joined)}&crumb=${encodeURIComponent(crumb)}`;
    const resp = await fetch(url, {
      headers: { "User-Agent": UA, Cookie: cookies },
    });
    if (!resp.ok) {
      const text = await resp.text();
      console.error(`Quote API error [${resp.status}]:`, text);
      if (resp.status === 401 || resp.status === 403) {
        cachedCrumb = null;
        cachedCookies = null;
      }
      throw new Error(`Yahoo quote API returned ${resp.status}`);
    }
    const data = await resp.json();
    results.push(...(data.quoteResponse?.result || []));
  }
  return results;
}

async function fetchChart(yahooSymbol: string, range = "3mo"): Promise<any[]> {
  const { crumb, cookies } = await getCrumbAndCookies();
  let interval = "1d";
  if (range === "1d") interval = "5m";
  else if (range === "5y" || range === "max") interval = "1wk";

  const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=${range}&interval=${interval}&crumb=${encodeURIComponent(crumb)}`;
  const resp = await fetch(url, { headers: { "User-Agent": UA, Cookie: cookies } });
  if (!resp.ok) throw new Error(`Chart API returned ${resp.status}`);

  const data = await resp.json();
  const result = data.chart?.result?.[0];
  if (!result) return [];

  const timestamps = result.timestamp || [];
  const quote = result.indicators?.quote?.[0] || {};
  const opens = quote.open || [];
  const highs = quote.high || [];
  const lows = quote.low || [];
  const closes = quote.close || [];
  const volumes = quote.volume || [];

  return timestamps
    .map((ts: number, i: number) => {
      const d = new Date(ts * 1000);
      const dateStr = interval === "5m" ? d.toISOString() : d.toISOString().slice(0, 10);
      const istTime = interval === "5m"
        ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d)
        : null;
      const [hour, minute] = istTime ? istTime.split(":").map(Number) : [0, 0];
      const minutesAfterMidnight = hour * 60 + minute;
      return {
        date: dateStr,
        price: closes[i] != null ? Math.round(closes[i] * 100) / 100 : null,
        open: opens[i] != null ? Math.round(opens[i] * 100) / 100 : null,
        high: highs[i] != null ? Math.round(highs[i] * 100) / 100 : null,
        low: lows[i] != null ? Math.round(lows[i] * 100) / 100 : null,
        volume: volumes[i] != null ? volumes[i] : null,
        marketTime: istTime,
        isMarketHours: interval !== "5m" || (minutesAfterMidnight >= 555 && minutesAfterMidnight <= 930),
      };
    })
    .filter((p: any) => p.price !== null && p.isMarketHours)
    .map(({ isMarketHours: _isMarketHours, ...point }: any) => point);
}

async function searchStocks(query: string): Promise<any[]> {
  const { crumb, cookies } = await getCrumbAndCookies();
  const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=12&newsCount=0&listsCount=0&crumb=${encodeURIComponent(crumb)}`;
  const resp = await fetch(url, { headers: { "User-Agent": UA, Cookie: cookies } });
  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) { cachedCrumb = null; cachedCookies = null; }
    throw new Error(`Yahoo search API returned ${resp.status}`);
  }

  const data = await resp.json();
  return (data.quotes || [])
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

// Fetch all market stocks (NIFTY 50 + popular stocks)
async function fetchMarketStocks(): Promise<any[]> {
  const quotes = await fetchQuotes(MARKET_SYMBOLS);
  return quotes.map((q: any) => {
    const sym = q.symbol?.replace(".NS", "").replace(".BO", "") || q.symbol;
    const mc = q.marketCap;
    let capLabel = "Mid";
    if (mc > 500_000_000_000) capLabel = "Large"; // > 50,000 Cr
    else if (mc < 100_000_000_000) capLabel = "Small"; // < 10,000 Cr

    // Derive sector from industry/sector fields
    const sector = mapSector(q.sector || q.industry || "");

    return {
      id: sym,
      symbol: sym,
      name: q.shortName || q.longName || sym,
      sector,
      cmp: q.regularMarketPrice || 0,
      change: q.regularMarketChange || 0,
      changePct: q.regularMarketChangePercent || 0,
      volume: q.regularMarketVolume || 0,
      marketCap: capLabel,
      marketCapValue: mc || 0,
      pe: q.trailingPE || null,
      fiftyDayAvg: q.fiftyDayAverage || null,
      twoHundredDayAvg: q.twoHundredDayAverage || null,
      fiftyTwoWeekHigh: q.fiftyTwoWeekHigh || null,
      fiftyTwoWeekLow: q.fiftyTwoWeekLow || null,
    };
  }).filter((s: any) => s.cmp > 0);
}

function mapSector(raw: string): string {
  const r = raw.toLowerCase();
  if (r.includes("technology") || r.includes("software") || r.includes("information")) return "IT";
  if (r.includes("bank") || r.includes("financial")) return "Banking";
  if (r.includes("oil") || r.includes("energy") || r.includes("gas") || r.includes("power") || r.includes("utilities")) return "Energy";
  if (r.includes("pharma") || r.includes("drug") || r.includes("health")) return "Pharma";
  if (r.includes("auto") || r.includes("vehicle") || r.includes("motor")) return "Auto";
  if (r.includes("consumer") || r.includes("fmcg") || r.includes("food") || r.includes("beverage") || r.includes("household")) return "FMCG";
  if (r.includes("metal") || r.includes("steel") || r.includes("mining")) return "Metals";
  if (r.includes("telecom") || r.includes("communication")) return "Telecom";
  if (r.includes("real estate") || r.includes("realty") || r.includes("construction")) return "Realty";
  if (r.includes("cement") || r.includes("infrastructure") || r.includes("engineering")) return "Infra";
  if (r.includes("media") || r.includes("entertainment") || r.includes("internet")) return "Media";
  if (r.includes("insurance")) return "Insurance";
  if (r.includes("chemical")) return "Chemicals";
  if (r.includes("textile") || r.includes("apparel")) return "Textiles";
  return "Others";
}

// Fetch mutual fund data from mfapi.in
async function fetchMutualFunds(): Promise<any[]> {
  const results: any[] = [];

  // Fetch NAV data for each scheme in parallel (limited concurrency)
  const promises = MF_SCHEMES.map(async (scheme) => {
    try {
      const resp = await fetch(`https://api.mfapi.in/mf/${scheme.code}/latest`, {
        headers: { "User-Agent": UA },
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const navData = data.data?.[0];
      const prevNav = data.data?.[1];
      if (!navData) return null;

      const nav = parseFloat(navData.nav);
      const prevNavVal = prevNav ? parseFloat(prevNav.nav) : nav;
      const navChange = nav - prevNavVal;

      return {
        id: scheme.code,
        name: scheme.name,
        category: scheme.category,
        riskLevel: scheme.riskLevel,
        fundHouse: scheme.fundHouse,
        nav,
        navChange: Math.round(navChange * 100) / 100,
        schemeCode: scheme.code,
      };
    } catch (e) {
      console.error(`Failed to fetch MF ${scheme.code}:`, e);
      return null;
    }
  });

  const settled = await Promise.all(promises);
  for (const r of settled) {
    if (r) results.push(r);
  }
  return results;
}

// Fetch MF historical returns
async function fetchMFReturns(schemeCode: string): Promise<{ return1Y: number; return3Y: number; return5Y: number }> {
  try {
    const resp = await fetch(`https://api.mfapi.in/mf/${schemeCode}`, {
      headers: { "User-Agent": UA },
    });
    if (!resp.ok) return { return1Y: 0, return3Y: 0, return5Y: 0 };
    const data = await resp.json();
    const navHistory = data.data || [];
    if (navHistory.length < 2) return { return1Y: 0, return3Y: 0, return5Y: 0 };

    const currentNav = parseFloat(navHistory[0].nav);
    const findNavAtDate = (daysAgo: number): number | null => {
      const target = new Date();
      target.setDate(target.getDate() - daysAgo);
      // Find closest NAV to target date
      for (const entry of navHistory) {
        const parts = entry.date.split("-");
        const entryDate = new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
        if (entryDate <= target) return parseFloat(entry.nav);
      }
      return null;
    };

    const nav1Y = findNavAtDate(365);
    const nav3Y = findNavAtDate(365 * 3);
    const nav5Y = findNavAtDate(365 * 5);

    return {
      return1Y: nav1Y ? Math.round(((currentNav - nav1Y) / nav1Y) * 100 * 10) / 10 : 0,
      return3Y: nav3Y ? Math.round((((currentNav / nav3Y) ** (1/3) - 1) * 100) * 10) / 10 : 0,
      return5Y: nav5Y ? Math.round((((currentNav / nav5Y) ** (1/5) - 1) * 100) * 10) / 10 : 0,
    };
  } catch {
    return { return1Y: 0, return3Y: 0, return5Y: 0 };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { action, symbols, symbol, range, query } = body;

    if (action === "search") {
      if (!query || typeof query !== "string") {
        return new Response(
          JSON.stringify({ error: "Missing 'query' parameter" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const results = await searchStocks(query);
      if (results.length > 0) {
        try {
          const yahooSymbols = results.map((r: any) => r.yahooSymbol);
          const quotes = await fetchQuotes(yahooSymbols);
          const priceMap: Record<string, any> = {};
          for (const q of quotes) priceMap[q.symbol] = { cmp: q.regularMarketPrice, change: q.regularMarketChange, changePct: q.regularMarketChangePercent };
          for (const r of results) {
            const price = priceMap[r.yahooSymbol];
            if (price) { r.cmp = price.cmp; r.change = price.change; r.changePct = price.changePct; }
          }
        } catch (e) { console.error("Failed to fetch prices for search results:", e); }
      }
      return new Response(JSON.stringify({ results }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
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
            symbol: origSymbol, name: q.shortName || q.longName || origSymbol,
            cmp: q.regularMarketPrice, change: q.regularMarketChange, changePct: q.regularMarketChangePercent,
            volume: q.regularMarketVolume, marketCap: q.marketCap, pe: q.trailingPE,
            fiftyDayAvg: q.fiftyDayAverage, twoHundredDayAvg: q.twoHundredDayAverage,
            marketTimestamp: typeof q.regularMarketTime === "number" ? new Date(q.regularMarketTime * 1000).toISOString() : null,
          };
        }
      }
      return new Response(JSON.stringify({ source: { name: "Yahoo Finance", delay: "unknown" }, stocks: stockQuotes, indices }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (action === "chart") {
      const yahooSymbol = SYMBOL_MAP[symbol] || `${symbol}.NS`;
      const chartData = await fetchChart(yahooSymbol, range || "3mo");
      return new Response(JSON.stringify({ source: { name: "Yahoo Finance", delay: "unknown", interval: range === "1d" ? "5m" : "1d" }, chart: chartData }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (action === "market_stocks") {
      const stocks = await fetchMarketStocks();
      return new Response(JSON.stringify({ stocks }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (action === "mutual_funds") {
      const funds = await fetchMutualFunds();
      // Fetch returns in parallel for all funds
      const fundsWithReturns = await Promise.all(
        funds.map(async (f: any) => {
          const returns = await fetchMFReturns(f.schemeCode);
          return { ...f, ...returns };
        })
      );
      return new Response(JSON.stringify({ funds: fundsWithReturns }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (action === "mf_chart") {
      const schemeCode = body.schemeCode;
      if (!schemeCode) {
        return new Response(JSON.stringify({ error: "Missing schemeCode" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      try {
        const resp = await fetch(`https://api.mfapi.in/mf/${schemeCode}`, { headers: { "User-Agent": UA } });
        if (!resp.ok) throw new Error(`mfapi returned ${resp.status}`);
        const data = await resp.json();
        const navHistory = (data.data || []).map((entry: any) => {
          const parts = entry.date.split("-");
          return { date: `${parts[2]}-${parts[1]}-${parts[0]}`, price: parseFloat(entry.nav) };
        }).reverse(); // oldest first
        
        // Filter by range
        const requestedRange = body.range || "1y";
        const now = new Date();
        let cutoff = new Date();
        if (requestedRange === "1mo") cutoff.setMonth(now.getMonth() - 1);
        else if (requestedRange === "3mo") cutoff.setMonth(now.getMonth() - 3);
        else if (requestedRange === "6mo") cutoff.setMonth(now.getMonth() - 6);
        else if (requestedRange === "1y") cutoff.setFullYear(now.getFullYear() - 1);
        else if (requestedRange === "3y") cutoff.setFullYear(now.getFullYear() - 3);
        else if (requestedRange === "5y") cutoff.setFullYear(now.getFullYear() - 5);
        else cutoff = new Date("2000-01-01"); // max
        
        const cutoffStr = cutoff.toISOString().slice(0, 10);
        const filtered = requestedRange === "max" ? navHistory : navHistory.filter((p: any) => p.date >= cutoffStr);
        
        return new Response(JSON.stringify({ chart: filtered }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      } catch (e) {
        console.error("MF chart error:", e);
        return new Response(JSON.stringify({ error: "Failed to fetch MF chart data" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    return new Response(
      JSON.stringify({ error: "Invalid action. Use 'search', 'quotes', 'chart', 'market_stocks', 'mutual_funds', or 'mf_chart'." }),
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
