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

function calculateVWAP(prices: number[], volumes?: number[]): number {
  if (prices.length === 0) return 0;
  if (volumes && volumes.length === prices.length) {
    let sumPV = 0, sumV = 0;
    for (let i = 0; i < prices.length; i++) {
      sumPV += prices[i] * (volumes[i] || 1);
      sumV += (volumes[i] || 1);
    }
    return sumV > 0 ? sumPV / sumV : prices[prices.length - 1];
  }
  // Volume-weighted approximation using price change as volume proxy
  let sumPV = 0, sumV = 0;
  for (let i = 0; i < prices.length; i++) {
    const vol = 1 + (i > 0 ? Math.abs(prices[i] - prices[i - 1]) * 100 : 0);
    sumPV += prices[i] * vol;
    sumV += vol;
  }
  return sumV > 0 ? sumPV / sumV : prices[prices.length - 1];
}

function findSupportResistance(prices: number[], currentPrice: number) {
  if (prices.length < 5) return { supports: [currentPrice * 0.995, currentPrice * 0.99], resistances: [currentPrice * 1.005, currentPrice * 1.01] };

  const levels: number[] = [];
  for (let i = 2; i < prices.length - 2; i++) {
    if (prices[i] <= prices[i - 1] && prices[i] <= prices[i + 1] && prices[i] <= prices[i - 2]) levels.push(prices[i]);
    if (prices[i] >= prices[i - 1] && prices[i] >= prices[i + 1] && prices[i] >= prices[i - 2]) levels.push(prices[i]);
  }

  const supports = levels.filter(l => l < currentPrice).sort((a, b) => b - a).slice(0, 2);
  const resistances = levels.filter(l => l > currentPrice).sort((a, b) => a - b).slice(0, 2);

  // Fallback to ATR-based levels instead of arbitrary percentages
  const atr = calculateIntradayATR(prices);
  if (supports.length < 2) { supports.push(currentPrice - atr * 1.5); if (supports.length < 2) supports.push(currentPrice - atr * 2.5); }
  if (resistances.length < 2) { resistances.push(currentPrice + atr * 1.5); if (resistances.length < 2) resistances.push(currentPrice + atr * 2.5); }

  return { supports: supports.slice(0, 2), resistances: resistances.slice(0, 2) };
}

function calculateIntradayATR(prices: number[], period = 10): number {
  if (prices.length < period + 1) return prices.length > 1 ? Math.abs(prices[prices.length - 1] - prices[0]) / prices.length * 2 : 1;
  let sum = 0;
  for (let i = prices.length - period; i < prices.length; i++) {
    sum += Math.abs(prices[i] - prices[i - 1]);
  }
  return sum / period;
}

function detectBollingerSqueeze(prices: number[], period = 20): { squeeze: boolean; bandwidth: number } {
  if (prices.length < period) return { squeeze: false, bandwidth: 0 };
  const slice = prices.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
  const std = Math.sqrt(slice.reduce((a, p) => a + (p - mean) ** 2, 0) / slice.length);
  const bandwidth = (2 * std * 2) / mean * 100; // BB width %
  return { squeeze: bandwidth < 1.5, bandwidth };
}

// Validate and filter timestamps to real IST market hours (9:15-15:30)
function validateMarketTimestamps(times: string[]): string[] {
  return times.filter(t => {
    const parts = t.split(":");
    if (parts.length < 2) return false;
    const h = parseInt(parts[0]), m = parseInt(parts[1]);
    const totalMin = h * 60 + m;
    return totalMin >= 9 * 60 + 15 && totalMin <= 15 * 60 + 30;
  });
}

function calibrateIntradayConfidence(
  rawConfidence: number,
  volatilityPct: number,
  priceRange: number,
  currentPrice: number,
  dataPoints: number,
): number {
  let conf = rawConfidence;

  // Penalize high intraday volatility
  if (volatilityPct > 2) conf *= 0.7;
  else if (volatilityPct > 1) conf *= 0.82;
  else if (volatilityPct > 0.5) conf *= 0.9;

  // Penalize thin data
  if (dataPoints < 10) conf *= 0.75;
  else if (dataPoints < 20) conf *= 0.85;

  // Penalize wide price range
  const rangePct = currentPrice > 0 ? (priceRange / currentPrice) * 100 : 0;
  if (rangePct > 3) conf *= 0.7;
  else if (rangePct > 2) conf *= 0.8;

  return Math.max(25, Math.min(75, Math.round(conf)));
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

    // Validate timestamps are real market hours
    const validTimes = validateMarketTimestamps(times);
    if (validTimes.length === 0 && times.length > 0) {
      console.warn(`Warning: ${symbol} has ${times.length} data points but none in valid market hours. Using raw timestamps.`);
    }

    // Calculate intraday technicals
    const rsi = calculateRSI(prices);
    const ema9 = calculateEMA(prices, 9);
    const ema21 = calculateEMA(prices, 21);
    const macd = ema9 - ema21;
    const vwap = calculateVWAP(prices);
    const intradayATR = calculateIntradayATR(prices);
    const bbSqueeze = detectBollingerSqueeze(prices);
    const volatility = prices.length > 1
      ? Math.sqrt(prices.slice(1).reduce((s: number, p: number, i: number) => s + ((p - prices[i]) / prices[i]) ** 2, 0) / (prices.length - 1)) * 100
      : 0;

    const { supports, resistances } = findSupportResistance(prices, currentPrice);
    const priceRange = dayHigh && dayLow ? dayHigh - dayLow : 0;
    const currentFromOpen = currentPrice && openPrice ? ((currentPrice - openPrice) / openPrice * 100) : 0;
    const priceVsVwap = currentPrice && vwap ? ((currentPrice - vwap) / vwap * 100) : 0;

    const recentPrices = (intradayPrices || []).slice(-30).map((p: any) => `${p.time}: ₹${p.price}`).join(", ");
    const lastTime = times.length > 0 ? times[times.length - 1] : "09:15";

    // Generate remaining time slots (30-min intervals from last time to 15:30)
    const lastParts = lastTime.split(":").map(Number);
    const lastMinutes = lastParts[0] * 60 + (lastParts[1] || 0);
    const remainingSlots: string[] = [];
    for (let m = Math.ceil((lastMinutes + 1) / 30) * 30; m <= 15 * 60 + 30; m += 30) {
      const h = Math.floor(m / 60);
      const mins = m % 60;
      remainingSlots.push(`${h.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`);
    }

    const prompt = `You are a SEBI-registered market analyst AI generating a professional intraday research report for Indian stock markets.

Stock: ${symbol} (${name || symbol}) — Sector: ${sector || "Unknown"}
Current Price: ₹${currentPrice} | Open: ₹${openPrice || currentPrice}
Day High: ₹${dayHigh || currentPrice} | Day Low: ₹${dayLow || currentPrice}
Volume: ${volume || "N/A"} | Price Range: ₹${priceRange.toFixed(2)}
Change from Open: ${currentFromOpen >= 0 ? '+' : ''}${currentFromOpen.toFixed(2)}%
Price vs VWAP: ${priceVsVwap >= 0 ? '+' : ''}${priceVsVwap.toFixed(3)}% (${priceVsVwap > 0 ? 'above' : 'below'} VWAP)

═══ INTRADAY TECHNICALS ═══
RSI: ${rsi.toFixed(1)} (${rsi > 70 ? 'OVERBOUGHT' : rsi < 30 ? 'OVERSOLD' : rsi > 60 ? 'Bullish zone' : rsi < 40 ? 'Bearish zone' : 'Neutral'})
EMA(9): ₹${ema9.toFixed(2)} | EMA(21): ₹${ema21.toFixed(2)} | ${ema9 > ema21 ? 'BULLISH alignment' : 'BEARISH alignment'}
MACD: ${macd.toFixed(2)} | ${macd > 0 ? 'BULLISH' : 'BEARISH'}
VWAP: ₹${vwap.toFixed(2)}
Intraday ATR: ₹${intradayATR.toFixed(2)}
Intraday Volatility: ${volatility.toFixed(3)}%
Bollinger Squeeze: ${bbSqueeze.squeeze ? 'YES — potential breakout imminent' : 'No'} (bandwidth: ${bbSqueeze.bandwidth.toFixed(2)}%)
Calculated Support Levels: ₹${supports.map(s => s.toFixed(2)).join(', ₹')}
Calculated Resistance Levels: ₹${resistances.map(r => r.toFixed(2)).join(', ₹')}

═══ MARKET CONTEXT ═══
Sector Trend: ${sectorTrend || "Neutral"}
Market Trend: ${marketTrend || "Neutral"}

═══ RECENT PRICE MOVEMENT ═══
${recentPrices || "No data"}

Last data point: ${lastTime}
Remaining prediction slots: ${remainingSlots.join(', ') || "Market closed"}

═══ CRITICAL RULES ═══
1. Predictions MUST use real IST market hours (09:15 to 15:30 ONLY). Never use 05:00, 06:00, 17:00, etc.
2. Generate predictions ONLY for the remaining time slots listed above.
3. Intraday moves are typically SMALL: 0.05-0.3% per 30 minutes for large caps. Do NOT predict >1% moves in 30 minutes unless there is extreme volume.
4. Each prediction must be within ±${(intradayATR * 3).toFixed(2)} of current price (3x intraday ATR).
5. Confidence should be 35-70% for intraday predictions. Never exceed 75%.
6. Breakout detection: Only flag as "detected" if price is within 0.3% of a key level AND volume confirms.
7. Write the analyst summary like a real SEBI-registered analyst desk report — cite specific price levels and indicators.
8. Trade setup risk:reward must be realistic (at least 1:1.5).
9. Signal must match the actual indicator readings — don't say "Buy" if RSI is overbought and MACD is negative.`;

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
            content: `You are a SEBI-registered market analyst AI for Indian equities. Generate precise, professional intraday analysis reports. Be realistic — intraday moves are typically 0.1-0.5% per 30 minutes. All prices in INR (₹). All times in IST (09:15-15:30 only). Never inflate confidence beyond 75% for intraday. Write reasoning like a veteran analyst citing specific numbers, not generic AI text.`,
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
                        time: { type: "string", description: "Time in HH:MM format (IST, 09:15-15:30 only)" },
                        price: { type: "number", description: "Predicted price in INR" },
                      },
                      required: ["time", "price"],
                      additionalProperties: false,
                    },
                    description: "Predicted prices at 30-min intervals until 15:30 (IST market hours only)",
                  },
                  confidence: { type: "number", description: "Overall confidence 0-75 (realistic)" },
                  trend: { type: "string", enum: ["bullish", "bearish", "sideways", "volatile"] },
                  closingPrediction: { type: "number", description: "Predicted closing price at 15:30" },
                  summary: { type: "string", description: "One-line trend summary" },
                  analystSummary: { type: "string", description: "Professional 2-3 sentence analyst outlook citing specific price levels and indicators" },
                  keyLevels: {
                    type: "object",
                    properties: {
                      support1: { type: "number" }, support2: { type: "number" },
                      resistance1: { type: "number" }, resistance2: { type: "number" },
                      vwap: { type: "number" },
                    },
                    required: ["support1", "support2", "resistance1", "resistance2", "vwap"],
                    additionalProperties: false,
                  },
                  signal: {
                    type: "object",
                    properties: {
                      action: { type: "string", enum: ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"] },
                      confidence: { type: "number", description: "Signal confidence 0-75" },
                      reasoning: { type: "string", description: "Specific reasoning citing indicator values" },
                    },
                    required: ["action", "confidence", "reasoning"],
                    additionalProperties: false,
                  },
                  breakout: {
                    type: "object",
                    properties: {
                      detected: { type: "boolean" },
                      type: { type: "string", enum: ["resistance_breakout", "support_breakdown", "consolidation_breakout", "volume_breakout", "none"] },
                      level: { type: "number" },
                      description: { type: "string" },
                    },
                    required: ["detected", "type", "level", "description"],
                    additionalProperties: false,
                  },
                  tradeSetup: {
                    type: "object",
                    properties: {
                      action: { type: "string" },
                      entryLow: { type: "number" }, entryHigh: { type: "number" },
                      target: { type: "number" }, stopLoss: { type: "number" },
                      riskReward: { type: "string" },
                    },
                    required: ["action", "entryLow", "entryHigh", "target", "stopLoss", "riskReward"],
                    additionalProperties: false,
                  },
                  momentum: {
                    type: "object",
                    properties: {
                      rsi: { type: "number" },
                      rsiZone: { type: "string" },
                      macdSignal: { type: "string" },
                      volumeAnalysis: { type: "string" },
                      trendStrength: { type: "string" },
                    },
                    required: ["rsi", "rsiZone", "macdSignal", "volumeAnalysis", "trendStrength"],
                    additionalProperties: false,
                  },
                  priceRange: {
                    type: "object",
                    properties: {
                      low: { type: "number" }, high: { type: "number" },
                      bullishProbability: { type: "number" }, bearishProbability: { type: "number" },
                    },
                    required: ["low", "high", "bullishProbability", "bearishProbability"],
                    additionalProperties: false,
                  },
                  marketContext: { type: "string" },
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

    // ─── POST-PROCESSING ───

    // Filter out any non-market-hour predictions
    if (prediction.predictions && Array.isArray(prediction.predictions)) {
      prediction.predictions = prediction.predictions.filter((p: any) => {
        const parts = (p.time || "").split(":");
        if (parts.length < 2) return false;
        const h = parseInt(parts[0]), m = parseInt(parts[1]);
        const totalMin = h * 60 + m;
        return totalMin >= 9 * 60 + 15 && totalMin <= 15 * 60 + 30;
      });

      // Clamp predicted prices to realistic intraday range (within 3x ATR)
      const maxPrice = currentPrice + intradayATR * 3;
      const minPrice = currentPrice - intradayATR * 3;
      for (const p of prediction.predictions) {
        p.price = Math.max(minPrice, Math.min(maxPrice, p.price));
      }
    }

    // Calibrate confidence server-side
    prediction.confidence = calibrateIntradayConfidence(
      prediction.confidence,
      volatility,
      priceRange,
      currentPrice,
      prices.length,
    );

    if (prediction.signal) {
      prediction.signal.confidence = Math.min(prediction.signal.confidence, prediction.confidence);
    }

    // Clamp closing prediction
    if (prediction.closingPrediction) {
      const maxClose = currentPrice + intradayATR * 3;
      const minClose = currentPrice - intradayATR * 3;
      prediction.closingPrediction = Math.max(minClose, Math.min(maxClose, prediction.closingPrediction));
    }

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
