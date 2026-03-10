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

function calculateVWAP(prices: number[]): number {
  if (prices.length === 0) return 0;
  // Approximate VWAP using equal volume assumption
  let sumPV = 0, sumV = 0;
  for (let i = 0; i < prices.length; i++) {
    const vol = 1 + Math.abs(i > 0 ? prices[i] - prices[i-1] : 0) * 100;
    sumPV += prices[i] * vol;
    sumV += vol;
  }
  return sumV > 0 ? sumPV / sumV : prices[prices.length - 1];
}

function findSupportResistance(prices: number[], currentPrice: number) {
  if (prices.length < 5) return { supports: [currentPrice * 0.98, currentPrice * 0.96], resistances: [currentPrice * 1.02, currentPrice * 1.04] };
  
  // Find local minima and maxima
  const levels: number[] = [];
  for (let i = 2; i < prices.length - 2; i++) {
    if (prices[i] <= prices[i-1] && prices[i] <= prices[i+1] && prices[i] <= prices[i-2]) levels.push(prices[i]);
    if (prices[i] >= prices[i-1] && prices[i] >= prices[i+1] && prices[i] >= prices[i-2]) levels.push(prices[i]);
  }
  
  const supports = levels.filter(l => l < currentPrice).sort((a, b) => b - a).slice(0, 2);
  const resistances = levels.filter(l => l > currentPrice).sort((a, b) => a - b).slice(0, 2);
  
  if (supports.length < 2) supports.push(currentPrice * 0.98, currentPrice * 0.96);
  if (resistances.length < 2) resistances.push(currentPrice * 1.02, currentPrice * 1.04);
  
  return { supports: supports.slice(0, 2), resistances: resistances.slice(0, 2) };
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
    const vwap = calculateVWAP(prices);
    const volatility = prices.length > 1
      ? Math.sqrt(prices.slice(1).reduce((s: number, p: number, i: number) => s + ((p - prices[i]) / prices[i]) ** 2, 0) / (prices.length - 1)) * 100
      : 0;

    const { supports, resistances } = findSupportResistance(prices, currentPrice);
    const priceRange = dayHigh && dayLow ? dayHigh - dayLow : 0;
    const currentFromOpen = currentPrice && openPrice ? ((currentPrice - openPrice) / openPrice * 100) : 0;

    const recentPrices = (intradayPrices || []).slice(-30).map((p: any) => `${p.time}: ₹${p.price}`).join(", ");
    const lastTime = times.length > 0 ? times[times.length - 1] : "09:15";

    const prompt = `You are a SEBI-registered market analyst AI generating a professional intraday research report for Indian stock markets.

Stock: ${symbol} (${name || symbol}) — Sector: ${sector || "Unknown"}
Current Price: ₹${currentPrice} | Open: ₹${openPrice || currentPrice}
Day High: ₹${dayHigh || currentPrice} | Day Low: ₹${dayLow || currentPrice}
Volume: ${volume || "N/A"} | Price Range: ₹${priceRange.toFixed(2)}
Change from Open: ${currentFromOpen >= 0 ? '+' : ''}${currentFromOpen.toFixed(2)}%

═══ INTRADAY TECHNICALS ═══
RSI: ${rsi.toFixed(1)}
EMA(9): ₹${ema9.toFixed(2)} | EMA(21): ₹${ema21.toFixed(2)}
MACD: ${macd.toFixed(2)} | ${macd > 0 ? 'BULLISH' : 'BEARISH'}
VWAP: ₹${vwap.toFixed(2)}
Intraday Volatility: ${volatility.toFixed(3)}%
Calculated Support Levels: ₹${supports.map(s => s.toFixed(2)).join(', ₹')}
Calculated Resistance Levels: ₹${resistances.map(r => r.toFixed(2)).join(', ₹')}

═══ MARKET CONTEXT ═══
Sector Trend: ${sectorTrend || "Neutral"}
Market Trend: ${marketTrend || "Neutral"}

═══ RECENT PRICE MOVEMENT ═══
${recentPrices || "No data"}

Last data point: ${lastTime}

═══ INSTRUCTIONS ═══
Generate a complete professional intraday analyst report with:
1. Price predictions at 30-minute intervals until 15:30 IST
2. Professional analyst summary (2-3 sentences, like a SEBI-registered analyst)
3. Key trading levels (support, resistance, VWAP)
4. Buy/Sell signal with confidence
5. Breakout detection analysis
6. Suggested trade setup (entry, target, stop loss)
7. Momentum indicator summary
8. Expected price range and probabilities
9. Market context note

All prices in INR. Be realistic with intraday moves (0.1-0.5% per 30 min).`;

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
            content: "You are a SEBI-registered market analyst AI for Indian equities. Generate precise, professional intraday analysis reports similar to Univest/Trendlyne advisory platforms. Be realistic — intraday moves are typically small. All prices in INR (₹).",
          },
          { role: "user", content: prompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "intraday_analysis",
              description: "Return comprehensive intraday analysis report",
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
                  analystSummary: { type: "string", description: "Professional 2-3 sentence analyst outlook like SEBI-registered analyst" },
                  keyLevels: {
                    type: "object",
                    properties: {
                      support1: { type: "number" },
                      support2: { type: "number" },
                      resistance1: { type: "number" },
                      resistance2: { type: "number" },
                      vwap: { type: "number" },
                    },
                    required: ["support1", "support2", "resistance1", "resistance2", "vwap"],
                    additionalProperties: false,
                  },
                  signal: {
                    type: "object",
                    properties: {
                      action: { type: "string", enum: ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"] },
                      confidence: { type: "number", description: "Signal confidence 0-100" },
                      reasoning: { type: "string", description: "Brief reasoning for the signal" },
                    },
                    required: ["action", "confidence", "reasoning"],
                    additionalProperties: false,
                  },
                  breakout: {
                    type: "object",
                    properties: {
                      detected: { type: "boolean" },
                      type: { type: "string", enum: ["resistance_breakout", "support_breakdown", "consolidation_breakout", "volume_breakout", "none"] },
                      level: { type: "number", description: "The breakout/breakdown level" },
                      description: { type: "string", description: "Breakout analysis description" },
                    },
                    required: ["detected", "type", "level", "description"],
                    additionalProperties: false,
                  },
                  tradeSetup: {
                    type: "object",
                    properties: {
                      action: { type: "string", description: "e.g. Buy on dips, Sell on rise" },
                      entryLow: { type: "number" },
                      entryHigh: { type: "number" },
                      target: { type: "number" },
                      stopLoss: { type: "number" },
                      riskReward: { type: "string", description: "e.g. 1:2" },
                    },
                    required: ["action", "entryLow", "entryHigh", "target", "stopLoss", "riskReward"],
                    additionalProperties: false,
                  },
                  momentum: {
                    type: "object",
                    properties: {
                      rsi: { type: "number" },
                      rsiZone: { type: "string", description: "e.g. Bullish zone, Overbought, Oversold" },
                      macdSignal: { type: "string", description: "e.g. Positive crossover, Negative crossover" },
                      volumeAnalysis: { type: "string", description: "e.g. Above average buying activity" },
                      trendStrength: { type: "string", description: "e.g. Strong Uptrend, Moderate Uptrend, Weak, Downtrend" },
                    },
                    required: ["rsi", "rsiZone", "macdSignal", "volumeAnalysis", "trendStrength"],
                    additionalProperties: false,
                  },
                  priceRange: {
                    type: "object",
                    properties: {
                      low: { type: "number" },
                      high: { type: "number" },
                      bullishProbability: { type: "number" },
                      bearishProbability: { type: "number" },
                    },
                    required: ["low", "high", "bullishProbability", "bearishProbability"],
                    additionalProperties: false,
                  },
                  marketContext: { type: "string", description: "Short note on overall market conditions and sector performance" },
                },
                required: ["predictions", "confidence", "trend", "closingPrediction", "summary", "analystSummary", "keyLevels", "signal", "breakout", "tradeSetup", "momentum", "priceRange", "marketContext"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "intraday_analysis" } },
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
