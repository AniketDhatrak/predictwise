import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SYMBOL_MAP: Record<string, string> = {
  TCS: "TCS.NS",
  HDFCBANK: "HDFCBANK.NS",
  RELIANCE: "RELIANCE.NS",
  INFY: "INFY.NS",
  BHARTIARTL: "BHARTIARTL.NS",
  LT: "LT.NS",
  WIPRO: "WIPRO.NS",
  ICICIBANK: "ICICIBANK.NS",
  SUNPHARMA: "SUNPHARMA.NS",
  TATAMOTORS: "TATAMOTORS.NS",
  MARUTI: "MARUTI.NS",
  HINDUNILVR: "HINDUNILVR.NS",
  COALINDIA: "COALINDIA.NS",
  PERSISTENT: "PERSISTENT.NS",
  IRFC: "IRFC.NS",
  TATAELXSI: "TATAELXSI.NS",
  ZOMATO: "ZOMATO.NS",
  Dixon: "DIXON.NS",
};

const INDEX_SYMBOLS: Record<string, string> = {
  NIFTY: "^NSEI",
  SENSEX: "^BSESN",
};

// Use v8 chart API (1d range, 1d interval) to get current quote data
async function fetchQuoteViaChart(yahooSymbol: string): Promise<any> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=5d&interval=1d&includePrePost=false`;
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  if (!resp.ok) {
    const text = await resp.text();
    console.error(`Chart API error for ${yahooSymbol} [${resp.status}]:`, text);
    return null;
  }
  const data = await resp.json();
  const result = data.chart?.result?.[0];
  if (!result) return null;

  const meta = result.meta || {};
  const closes = result.indicators?.quote?.[0]?.close || [];
  const lastClose = closes.filter((c: number | null) => c !== null).pop();
  const prevClose = meta.chartPreviousClose || meta.previousClose;

  const price = meta.regularMarketPrice || lastClose;
  const change = price && prevClose ? price - prevClose : 0;
  const changePct = prevClose ? (change / prevClose) * 100 : 0;

  return {
    symbol: meta.symbol,
    name: meta.shortName || meta.longName || meta.symbol,
    price: price ? Math.round(price * 100) / 100 : null,
    change: Math.round(change * 100) / 100,
    changePct: Math.round(changePct * 100) / 100,
    fiftyDayAvg: meta.fiftyDayAverage,
    twoHundredDayAvg: meta.twoHundredDayAverage,
  };
}

async function fetchChart(yahooSymbol: string, range = "3mo"): Promise<any[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=${range}&interval=1d`;
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  if (!resp.ok) throw new Error(`Chart API returned ${resp.status}`);
  const data = await resp.json();
  const result = data.chart?.result?.[0];
  if (!result) return [];

  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];

  return timestamps
    .map((ts: number, i: number) => ({
      date: new Date(ts * 1000).toISOString().slice(0, 10),
      price: closes[i] ? Math.round(closes[i] * 100) / 100 : null,
    }))
    .filter((p: any) => p.price !== null);
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { action, symbols, symbol, range } = await req.json();

    if (action === "quotes") {
      const allSymbols = [
        ...(symbols || []).map((s: string) => ({ key: s, yahoo: SYMBOL_MAP[s] || `${s}.NS`, type: "stock" })),
        { key: "NIFTY", yahoo: INDEX_SYMBOLS.NIFTY, type: "index" },
        { key: "SENSEX", yahoo: INDEX_SYMBOLS.SENSEX, type: "index" },
      ];

      // Fetch all in parallel
      const results = await Promise.allSettled(
        allSymbols.map((s) => fetchQuoteViaChart(s.yahoo))
      );

      const stockQuotes: Record<string, any> = {};
      const indices: Record<string, any> = {};

      results.forEach((r, i) => {
        if (r.status !== "fulfilled" || !r.value || !r.value.price) return;
        const q = r.value;
        const entry = allSymbols[i];

        if (entry.type === "index") {
          const key = entry.key.toLowerCase();
          indices[key] = {
            value: q.price,
            change: q.change,
            changePct: q.changePct,
          };
        } else {
          stockQuotes[entry.key] = {
            symbol: entry.key,
            name: q.name,
            cmp: q.price,
            change: q.change,
            changePct: q.changePct,
            fiftyDayAvg: q.fiftyDayAvg,
            twoHundredDayAvg: q.twoHundredDayAvg,
          };
        }
      });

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
      JSON.stringify({ error: "Invalid action. Use 'quotes' or 'chart'." }),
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
