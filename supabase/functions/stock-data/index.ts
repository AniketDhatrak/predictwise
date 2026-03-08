import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Yahoo Finance uses .NS suffix for NSE stocks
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

// Index symbols
const INDEX_SYMBOLS = {
  NIFTY: "^NSEI",
  SENSEX: "^BSESN",
};

async function fetchYahooQuotes(symbols: string[]): Promise<any> {
  const joined = symbols.join(",");
  const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(joined)}&fields=symbol,shortName,regularMarketPrice,regularMarketChange,regularMarketChangePercent,regularMarketVolume,marketCap,trailingPE,fiftyDayAverage,twoHundredDayAverage`;

  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
  });

  if (!resp.ok) {
    const text = await resp.text();
    console.error(`Yahoo Finance error [${resp.status}]:`, text);
    throw new Error(`Yahoo Finance API returned ${resp.status}`);
  }

  const data = await resp.json();
  return data.quoteResponse?.result || [];
}

async function fetchYahooChart(symbol: string, range = "3mo", interval = "1d"): Promise<any> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;

  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
  });

  if (!resp.ok) {
    throw new Error(`Yahoo chart API returned ${resp.status}`);
  }

  const data = await resp.json();
  const result = data.chart?.result?.[0];
  if (!result) return [];

  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];

  return timestamps.map((ts: number, i: number) => ({
    date: new Date(ts * 1000).toISOString().slice(0, 10),
    price: closes[i] ? Math.round(closes[i] * 100) / 100 : null,
  })).filter((p: any) => p.price !== null);
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { action, symbols, symbol, range } = await req.json();

    if (action === "quotes") {
      // Convert our symbols to Yahoo format
      const yahooSymbols = (symbols || []).map(
        (s: string) => SYMBOL_MAP[s] || `${s}.NS`
      );
      // Also fetch indices
      yahooSymbols.push(INDEX_SYMBOLS.NIFTY, INDEX_SYMBOLS.SENSEX);

      const quotes = await fetchYahooQuotes(yahooSymbols);

      // Map back to our format
      const stockQuotes: Record<string, any> = {};
      const indices: Record<string, any> = {};

      for (const q of quotes) {
        if (q.symbol === INDEX_SYMBOLS.NIFTY) {
          indices.nifty = {
            value: q.regularMarketPrice,
            change: q.regularMarketChange,
            changePct: q.regularMarketChangePercent,
          };
        } else if (q.symbol === INDEX_SYMBOLS.SENSEX) {
          indices.sensex = {
            value: q.regularMarketPrice,
            change: q.regularMarketChange,
            changePct: q.regularMarketChangePercent,
          };
        } else {
          // Find original symbol
          const origSymbol = Object.entries(SYMBOL_MAP).find(
            ([, v]) => v === q.symbol
          )?.[0] || q.symbol.replace(".NS", "");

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
      const chartData = await fetchYahooChart(yahooSymbol, range || "3mo");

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
