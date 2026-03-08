import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const MODEL_PERSPECTIVES = [
  "technical_momentum",
  "fundamental_value",
  "statistical_mean_reversion",
  "sentiment_driven",
  "pattern_recognition",
] as const;

function detectMarketRegime(chartData: { date: string; price: number }[]): string {
  if (!chartData || chartData.length < 10) return "unknown";
  const prices = chartData.slice(-20).map((p) => p.price);
  const returns = prices.slice(1).map((p, i) => (p - prices[i]) / prices[i]);
  const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - avgReturn) ** 2, 0) / returns.length;
  const volatility = Math.sqrt(variance) * 100;

  // Trend detection via linear regression slope
  const n = prices.length;
  const xMean = (n - 1) / 2;
  const yMean = prices.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (i - xMean) * (prices[i] - yMean); den += (i - xMean) ** 2; }
  const slope = num / den;
  const trendStrength = Math.abs(slope / yMean) * 100;

  if (volatility > 2.5) return "high_volatility";
  if (trendStrength > 0.3 && avgReturn > 0) return "trending_up";
  if (trendStrength > 0.3 && avgReturn < 0) return "trending_down";
  return "sideways";
}

function getRegimeWeightAdjustments(regime: string): Record<string, number> {
  const adjustments: Record<string, Record<string, number>> = {
    trending_up: { technical_momentum: 1.3, fundamental_value: 0.9, statistical_mean_reversion: 0.7, sentiment_driven: 1.1, pattern_recognition: 1.0 },
    trending_down: { technical_momentum: 1.2, fundamental_value: 1.1, statistical_mean_reversion: 0.8, sentiment_driven: 1.0, pattern_recognition: 0.9 },
    high_volatility: { technical_momentum: 0.8, fundamental_value: 1.2, statistical_mean_reversion: 1.1, sentiment_driven: 0.7, pattern_recognition: 1.2 },
    sideways: { technical_momentum: 0.7, fundamental_value: 1.1, statistical_mean_reversion: 1.3, sentiment_driven: 0.9, pattern_recognition: 1.0 },
    unknown: { technical_momentum: 1.0, fundamental_value: 1.0, statistical_mean_reversion: 1.0, sentiment_driven: 1.0, pattern_recognition: 1.0 },
  };
  return adjustments[regime] || adjustments.unknown;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { symbol, name, sector, cmp, change, changePct, fundamentals, technicals, sentimentScore, chartData } = await req.json();

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Detect market regime
    const regime = detectMarketRegime(chartData || []);

    // Fetch model weights from DB
    const { data: dbWeights } = await supabase
      .from("model_weights")
      .select("model_name, weight, cumulative_error, prediction_count")
      .in("symbol", [symbol, "_global"])
      .order("symbol", { ascending: false }); // symbol-specific first

    const weightMap: Record<string, number> = {};
    for (const m of MODEL_PERSPECTIVES) {
      const specific = dbWeights?.find((w: any) => w.model_name === m && w.symbol !== "_global");
      const global = dbWeights?.find((w: any) => w.model_name === m);
      weightMap[m] = (specific || global)?.weight ?? 0.2;
    }

    // Apply regime adjustments
    const regimeAdj = getRegimeWeightAdjustments(regime);
    const adjustedWeights: Record<string, number> = {};
    let totalWeight = 0;
    for (const m of MODEL_PERSPECTIVES) {
      adjustedWeights[m] = weightMap[m] * (regimeAdj[m] || 1.0);
      totalWeight += adjustedWeights[m];
    }
    // Normalize
    for (const m of MODEL_PERSPECTIVES) {
      adjustedWeights[m] = Math.round((adjustedWeights[m] / totalWeight) * 100) / 100;
    }

    // Fetch recent prediction accuracy for this symbol (for self-improvement context)
    const { data: recentPreds } = await supabase
      .from("predictions")
      .select("predicted_price, actual_price, mae, mape, model_breakdown, market_regime")
      .eq("symbol", symbol)
      .not("actual_price", "is", null)
      .order("predicted_at", { ascending: false })
      .limit(10);

    const accuracyContext = recentPreds && recentPreds.length > 0
      ? `\n\nHistorical Prediction Accuracy (last ${recentPreds.length} predictions for this stock):
${recentPreds.map((p: any, i: number) => `  ${i + 1}. Predicted: ₹${p.predicted_price}, Actual: ₹${p.actual_price}, Error: ${p.mape ? p.mape.toFixed(2) + '%' : 'N/A'}, Regime: ${p.market_regime || 'unknown'}`).join('\n')}
Use these past errors to calibrate your predictions — if the system has been consistently over/under-predicting, adjust accordingly.`
      : "";

    const recentPrices = (chartData || []).slice(-30).map((p: any) => `${p.date}: ₹${p.price}`).join(", ");

    // Calculate technical indicators from price data
    const prices = (chartData || []).slice(-30).map((p: any) => p.price);
    const ema12 = calculateEMA(prices, 12);
    const ema26 = calculateEMA(prices, 26);
    const macd = ema12 - ema26;
    const priceStd = calculateStd(prices.slice(-20));
    const bb_upper = (technicals?.ma20 || 0) + 2 * priceStd;
    const bb_lower = (technicals?.ma20 || 0) - 2 * priceStd;
    const momentum5 = prices.length >= 5 ? ((prices[prices.length-1] - prices[prices.length-5]) / prices[prices.length-5] * 100) : 0;

    const prompt = `You are a MULTI-MODEL ENSEMBLE stock prediction engine. You must analyze this stock from 5 DIFFERENT analytical perspectives, then combine them.

Stock: ${symbol} (${name}) — Sector: ${sector}
Current Price: ₹${cmp} | Change: ${changePct > 0 ? '+' : ''}${changePct?.toFixed(2)}%

Market Regime Detected: ${regime.toUpperCase().replace('_', ' ')}

Fundamentals:
- ROE: ${fundamentals?.roe}%, ROCE: ${fundamentals?.roce}%
- Revenue Growth: ${fundamentals?.revenueGrowth}%, Profit Growth: ${fundamentals?.profitGrowth}%
- Debt/Equity: ${fundamentals?.debtToEquity}

Technicals:
- RSI: ${technicals?.rsi}
- 20 DMA: ₹${technicals?.ma20}, 50 DMA: ₹${technicals?.ma50}, 200 DMA: ₹${technicals?.ma200}
- MACD: ${macd.toFixed(2)}, EMA12: ${ema12.toFixed(2)}, EMA26: ${ema26.toFixed(2)}
- Bollinger Bands: Upper ₹${bb_upper.toFixed(2)}, Lower ₹${bb_lower.toFixed(2)}
- 5-day Momentum: ${momentum5.toFixed(2)}%
- Volume Breakout: ${technicals?.volumeBreakout ? 'Yes' : 'No'}

News Sentiment Score: ${sentimentScore}/100

Recent 30-day prices: ${recentPrices || 'Not available'}

ENSEMBLE WEIGHTS (based on historical accuracy + regime):
${MODEL_PERSPECTIVES.map(m => `- ${m}: ${(adjustedWeights[m] * 100).toFixed(1)}%`).join('\n')}
${accuracyContext}

INSTRUCTIONS:
1. Generate a prediction from EACH of these 5 model perspectives:
   - technical_momentum: Based on RSI, MACD, EMA crossovers, momentum, Bollinger Bands
   - fundamental_value: Based on ROE, ROCE, growth rates, debt, fair value estimation
   - statistical_mean_reversion: Based on deviation from moving averages, Bollinger Band position
   - sentiment_driven: Based on news sentiment, volume patterns, market psychology
   - pattern_recognition: Based on price chart patterns, support/resistance, candlestick patterns

2. Each model should output its own predicted price for today, 1W, 1M, 3M.

3. Then combine them using the weights above into a FINAL ensemble prediction.

4. Calculate confidence based on: agreement between models (lower variance = higher confidence), historical accuracy, regime clarity.

5. Generate historicalPredictions (backtested) for each of the last 30 price dates.

6. Generate 30 days of futurePrices.`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: "You are a quantitative multi-model ensemble stock prediction engine. Analyze from multiple perspectives, weight them, and return precise numerical predictions. Be calibrated — use past errors to improve." },
          { role: "user", content: prompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "ensemble_prediction",
              description: "Return structured multi-model ensemble stock prediction",
              parameters: {
                type: "object",
                properties: {
                  modelBreakdown: {
                    type: "object",
                    description: "Individual model predictions",
                    properties: {
                      technical_momentum: { type: "object", properties: { predictedPrice: { type: "number" }, predicted1W: { type: "number" }, predicted1M: { type: "number" }, predicted3M: { type: "number" }, confidence: { type: "number" } }, required: ["predictedPrice", "predicted1W", "predicted1M", "predicted3M", "confidence"], additionalProperties: false },
                      fundamental_value: { type: "object", properties: { predictedPrice: { type: "number" }, predicted1W: { type: "number" }, predicted1M: { type: "number" }, predicted3M: { type: "number" }, confidence: { type: "number" } }, required: ["predictedPrice", "predicted1W", "predicted1M", "predicted3M", "confidence"], additionalProperties: false },
                      statistical_mean_reversion: { type: "object", properties: { predictedPrice: { type: "number" }, predicted1W: { type: "number" }, predicted1M: { type: "number" }, predicted3M: { type: "number" }, confidence: { type: "number" } }, required: ["predictedPrice", "predicted1W", "predicted1M", "predicted3M", "confidence"], additionalProperties: false },
                      sentiment_driven: { type: "object", properties: { predictedPrice: { type: "number" }, predicted1W: { type: "number" }, predicted1M: { type: "number" }, predicted3M: { type: "number" }, confidence: { type: "number" } }, required: ["predictedPrice", "predicted1W", "predicted1M", "predicted3M", "confidence"], additionalProperties: false },
                      pattern_recognition: { type: "object", properties: { predictedPrice: { type: "number" }, predicted1W: { type: "number" }, predicted1M: { type: "number" }, predicted3M: { type: "number" }, confidence: { type: "number" } }, required: ["predictedPrice", "predicted1W", "predicted1M", "predicted3M", "confidence"], additionalProperties: false },
                    },
                    required: ["technical_momentum", "fundamental_value", "statistical_mean_reversion", "sentiment_driven", "pattern_recognition"],
                    additionalProperties: false,
                  },
                  marketRegime: { type: "string", enum: ["trending_up", "trending_down", "high_volatility", "sideways", "unknown"] },
                  predictedPrice: { type: "number", description: "Ensemble-weighted predicted price for today" },
                  predictedHigh: { type: "number" },
                  predictedLow: { type: "number" },
                  predicted1W: { type: "number" },
                  predicted1M: { type: "number" },
                  predicted3M: { type: "number" },
                  confidence: { type: "number", description: "Ensemble confidence 0-100 based on model agreement and accuracy" },
                  signal: { type: "string", enum: ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"] },
                  reasoning: { type: "string", description: "2-3 sentence explanation mentioning which models agree/disagree and why" },
                  futurePrices: {
                    type: "array",
                    items: { type: "object", properties: { date: { type: "string" }, price: { type: "number" } }, required: ["date", "price"], additionalProperties: false },
                  },
                  historicalPredictions: {
                    type: "array",
                    items: { type: "object", properties: { date: { type: "string" }, price: { type: "number" } }, required: ["date", "price"], additionalProperties: false },
                  },
                },
                required: ["modelBreakdown", "marketRegime", "predictedPrice", "predictedHigh", "predictedLow", "predicted1W", "predicted1M", "predicted3M", "confidence", "signal", "reasoning", "futurePrices", "historicalPredictions"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "ensemble_prediction" } },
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
      throw new Error("AI prediction service unavailable");
    }

    const result = await response.json();
    const toolCall = result.choices?.[0]?.message?.tool_calls?.[0];

    if (!toolCall?.function?.arguments) {
      throw new Error("No prediction returned from AI");
    }

    const prediction = typeof toolCall.function.arguments === "string"
      ? JSON.parse(toolCall.function.arguments)
      : toolCall.function.arguments;

    // Store prediction in DB for learning loop
    try {
      await supabase.from("predictions").insert({
        symbol,
        predicted_price: prediction.predictedPrice,
        horizon_days: 1,
        model_breakdown: prediction.modelBreakdown,
        ensemble_weights: adjustedWeights,
        market_regime: prediction.marketRegime || regime,
        confidence: prediction.confidence,
        signal: prediction.signal,
      });
    } catch (dbErr) {
      console.error("Failed to store prediction:", dbErr);
    }

    // Include ensemble metadata in response
    prediction.ensembleWeights = adjustedWeights;
    prediction.marketRegime = prediction.marketRegime || regime;

    return new Response(JSON.stringify({ prediction }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("stock-predict error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

// Helper: Exponential Moving Average
function calculateEMA(prices: number[], period: number): number {
  if (prices.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = prices[0];
  for (let i = 1; i < prices.length; i++) {
    ema = prices[i] * k + ema * (1 - k);
  }
  return ema;
}

// Helper: Standard Deviation
function calculateStd(prices: number[]): number {
  if (prices.length === 0) return 0;
  const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
  const variance = prices.reduce((a, p) => a + (p - mean) ** 2, 0) / prices.length;
  return Math.sqrt(variance);
}
