import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function calculateRSI(prices: number[], period = 14): number {
  if (prices.length < period + 1) return 50;
  let gains = 0, losses = 0;
  for (let i = prices.length - period; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff > 0) gains += diff; else losses -= diff;
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function calculateEMA(prices: number[], period: number): number {
  if (prices.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = prices[0];
  for (let i = 1; i < prices.length; i++) ema = prices[i] * k + ema * (1 - k);
  return ema;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { symbol, name, sector, intradayPrices, currentPrice, openPrice, dayHigh, dayLow, volume, sectorTrend, marketTrend } = await req.json();

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const prices = (intradayPrices || []).map((p: any) => p.price);
    const times = (intradayPrices || []).map((p: any) => p.time);

    // Calculate intraday technicals
    const rsi = calculateRSI(prices);
    const ema9 = calculateEMA(prices, 9);
    const ema21 = calculateEMA(prices, 21);
    const macd = ema9 - ema21;
    const volatility = prices.length > 1
      ? Math.sqrt(prices.slice(1).reduce((s: number, p: number, i: number) => s + ((p - prices[i]) / prices[i]) ** 2, 0) / (prices.length - 1)) * 100
      : 0;

    const priceRange = dayHigh && dayLow ? dayHigh - dayLow : 0;
    const currentFromOpen = currentPrice && openPrice ? ((currentPrice - openPrice) / openPrice * 100) : 0;

    // Build last N price points for context
    const recentPrices = (intradayPrices || []).slice(-30).map((p: any) => `${p.time}: ₹${p.price}`).join(", ");

    // Determine remaining trading slots (5-min intervals from current to 15:30)
    const lastTime = times.length > 0 ? times[times.length - 1] : "09:15";

    const prompt = `You are an intraday AI prediction engine for Indian stock markets. Generate minute-level price predictions for the remaining trading hours.

Stock: ${symbol} (${name || symbol}) — Sector: ${sector || "Unknown"}
Current Price: ₹${currentPrice} | Open: ₹${openPrice || currentPrice}
Day High: ₹${dayHigh || currentPrice} | Day Low: ₹${dayLow || currentPrice}
Volume: ${volume || "N/A"} | Price Range: ₹${priceRange.toFixed(2)}
Change from Open: ${currentFromOpen >= 0 ? '+' : ''}${currentFromOpen.toFixed(2)}%

═══ INTRADAY TECHNICALS ═══
RSI: ${rsi.toFixed(1)}
EMA(9): ₹${ema9.toFixed(2)} | EMA(21): ₹${ema21.toFixed(2)}
MACD: ${macd.toFixed(2)} | ${macd > 0 ? 'BULLISH' : 'BEARISH'}
Intraday Volatility: ${volatility.toFixed(3)}%

═══ MARKET CONTEXT ═══
Sector Trend: ${sectorTrend || "Neutral"}
Market Trend: ${marketTrend || "Neutral"}

═══ RECENT PRICE MOVEMENT ═══
${recentPrices || "No data"}

Last data point: ${lastTime}

═══ INSTRUCTIONS ═══
Generate predicted prices at 30-minute intervals from the NEXT half-hour mark after ${lastTime} until market close at 15:30 IST. 
Each prediction should be realistic based on current momentum, volatility, and technicals.
Also provide a confidence level and brief trend description.
Prices should be in INR and realistic (small moves, not large jumps).`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content: "You are a real-time intraday stock prediction engine for Indian markets. Generate precise 30-minute interval price predictions for the remaining trading day. Be realistic — intraday moves are typically small (0.1-0.5% per 30 min). All prices in INR (₹).",
          },
          { role: "user", content: prompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "intraday_prediction",
              description: "Return intraday price predictions for remaining trading hours",
              parameters: {
                type: "object",
                properties: {
                  predictions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        time: { type: "string", description: "Time in HH:MM format (IST)" },
                        price: { type: "number", description: "Predicted price in INR" },
                      },
                      required: ["time", "price"],
                      additionalProperties: false,
                    },
                    description: "Predicted prices at 30-min intervals until 15:30",
                  },
                  confidence: { type: "number", description: "Overall confidence 0-100" },
                  trend: { type: "string", enum: ["bullish", "bearish", "sideways", "volatile"] },
                  closingPrediction: { type: "number", description: "Predicted closing price at 15:30" },
                  summary: { type: "string", description: "One-line trend summary" },
                },
                required: ["predictions", "confidence", "trend", "closingPrediction", "summary"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "intraday_prediction" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Credits exhausted" }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      throw new Error("AI intraday prediction service unavailable");
    }

    const result = await response.json();
    const toolCall = result.choices?.[0]?.message?.tool_calls?.[0];

    if (!toolCall?.function?.arguments) {
      throw new Error("No prediction returned from AI");
    }

    const prediction = typeof toolCall.function.arguments === "string"
      ? JSON.parse(toolCall.function.arguments)
      : toolCall.function.arguments;

    return new Response(JSON.stringify({ prediction }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("intraday-predict error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
