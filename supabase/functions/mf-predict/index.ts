import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const MODEL_PERSPECTIVES = [
  "nav_momentum",
  "fundamental_cagr",
  "mean_reversion",
  "sector_rotation",
  "pattern_recognition",
  "lstm_time_series",
  "prophet_forecast",
  "ml_gradient_boost",
] as const;

// ─── Technical Indicator Calculations ───

function calculateEMA(prices: number[], period: number): number {
  if (prices.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = prices[0];
  for (let i = 1; i < prices.length; i++) ema = prices[i] * k + ema * (1 - k);
  return ema;
}

function calculateStd(prices: number[]): number {
  if (prices.length === 0) return 0;
  const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
  return Math.sqrt(prices.reduce((a, p) => a + (p - mean) ** 2, 0) / prices.length);
}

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

function calculateStochastic(prices: number[], period = 14): { k: number; d: number } {
  if (prices.length < period) return { k: 50, d: 50 };
  const slice = prices.slice(-period);
  const high = Math.max(...slice);
  const low = Math.min(...slice);
  const k = high === low ? 50 : ((prices[prices.length - 1] - low) / (high - low)) * 100;
  return { k, d: k };
}

function calculateADX(prices: number[], period = 14): number {
  if (prices.length < period * 2) return 25;
  const diffs = prices.slice(1).map((p, i) => p - prices[i]);
  const absDiffs = diffs.map(Math.abs);
  const avgDiff = absDiffs.slice(-period).reduce((a, b) => a + b, 0) / period;
  const avgPrice = prices.slice(-period).reduce((a, b) => a + b, 0) / period;
  return Math.min(100, (avgDiff / avgPrice) * 1000);
}

function calculateATR(prices: number[], period = 14): number {
  if (prices.length < period + 1) return 0;
  let sum = 0;
  for (let i = prices.length - period; i < prices.length; i++) {
    sum += Math.abs(prices[i] - prices[i - 1]);
  }
  return sum / period;
}

function calculateFibonacciLevels(prices: number[]): { high: number; low: number; levels: Record<string, number> } {
  if (prices.length === 0) return { high: 0, low: 0, levels: {} };
  const high = Math.max(...prices);
  const low = Math.min(...prices);
  const diff = high - low;
  return {
    high, low,
    levels: {
      "0.0": high, "23.6": high - diff * 0.236, "38.2": high - diff * 0.382,
      "50.0": high - diff * 0.5, "61.8": high - diff * 0.618, "78.6": high - diff * 0.786, "100.0": low,
    },
  };
}

function calculateSupportResistance(prices: number[]): { support: number[]; resistance: number[] } {
  if (prices.length < 10) return { support: [], resistance: [] };
  const pivots: { price: number; type: "high" | "low" }[] = [];
  for (let i = 2; i < prices.length - 2; i++) {
    if (prices[i] > prices[i - 1] && prices[i] > prices[i - 2] && prices[i] > prices[i + 1] && prices[i] > prices[i + 2])
      pivots.push({ price: prices[i], type: "high" });
    if (prices[i] < prices[i - 1] && prices[i] < prices[i - 2] && prices[i] < prices[i + 1] && prices[i] < prices[i + 2])
      pivots.push({ price: prices[i], type: "low" });
  }
  return {
    resistance: pivots.filter(p => p.type === "high").map(p => p.price).slice(-3),
    support: pivots.filter(p => p.type === "low").map(p => p.price).slice(-3),
  };
}

// ─── Market Regime Detection ───

function detectMarketRegime(chartData: { date: string; price: number }[]): string {
  if (!chartData || chartData.length < 10) return "unknown";
  const prices = chartData.slice(-20).map(p => p.price);
  const returns = prices.slice(1).map((p, i) => (p - prices[i]) / prices[i]);
  const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - avgReturn) ** 2, 0) / returns.length;
  const volatility = Math.sqrt(variance) * 100;

  const n = prices.length;
  const xMean = (n - 1) / 2;
  const yMean = prices.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (i - xMean) * (prices[i] - yMean); den += (i - xMean) ** 2; }
  const slope = num / den;
  const trendStrength = Math.abs(slope / yMean) * 100;

  if (volatility > 2.0) return "high_volatility";
  if (trendStrength > 0.2 && avgReturn > 0) return "trending_up";
  if (trendStrength > 0.2 && avgReturn < 0) return "trending_down";
  return "sideways";
}

function getRegimeWeightAdjustments(regime: string): Record<string, number> {
  const adj: Record<string, Record<string, number>> = {
    trending_up: {
      nav_momentum: 1.3, fundamental_cagr: 1.0, mean_reversion: 0.7,
      sector_rotation: 1.1, pattern_recognition: 1.0, lstm_time_series: 1.3,
      prophet_forecast: 1.1, ml_gradient_boost: 1.2,
    },
    trending_down: {
      nav_momentum: 1.2, fundamental_cagr: 1.1, mean_reversion: 0.8,
      sector_rotation: 1.0, pattern_recognition: 0.9, lstm_time_series: 1.2,
      prophet_forecast: 1.0, ml_gradient_boost: 1.1,
    },
    high_volatility: {
      nav_momentum: 0.8, fundamental_cagr: 1.2, mean_reversion: 1.1,
      sector_rotation: 0.7, pattern_recognition: 1.2, lstm_time_series: 0.9,
      prophet_forecast: 0.8, ml_gradient_boost: 1.3,
    },
    sideways: {
      nav_momentum: 0.7, fundamental_cagr: 1.1, mean_reversion: 1.3,
      sector_rotation: 0.9, pattern_recognition: 1.0, lstm_time_series: 0.8,
      prophet_forecast: 1.2, ml_gradient_boost: 1.0,
    },
    unknown: Object.fromEntries(MODEL_PERSPECTIVES.map(m => [m, 1.0])),
  };
  return adj[regime] || adj.unknown;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { schemeCode, name, category, riskLevel, fundHouse, nav, navChange, return1Y, return3Y, return5Y, chartData } = await req.json();

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const regime = detectMarketRegime(chartData || []);

    // Fetch model weights from DB (reuse model_weights table with MF_ prefix)
    const mfSymbol = `MF_${schemeCode}`;
    const { data: dbWeights } = await supabase
      .from("model_weights")
      .select("model_name, weight, cumulative_error, prediction_count")
      .in("symbol", [mfSymbol, "_global_mf"])
      .order("symbol", { ascending: false });

    const weightMap: Record<string, number> = {};
    for (const m of MODEL_PERSPECTIVES) {
      const specific = dbWeights?.find((w: any) => w.model_name === m && w.symbol === mfSymbol);
      const global = dbWeights?.find((w: any) => w.model_name === m);
      weightMap[m] = (specific || global)?.weight ?? (1 / MODEL_PERSPECTIVES.length);
    }

    const regimeAdj = getRegimeWeightAdjustments(regime);
    const adjustedWeights: Record<string, number> = {};
    let totalWeight = 0;
    for (const m of MODEL_PERSPECTIVES) {
      adjustedWeights[m] = weightMap[m] * (regimeAdj[m] || 1.0);
      totalWeight += adjustedWeights[m];
    }
    for (const m of MODEL_PERSPECTIVES) {
      adjustedWeights[m] = Math.round((adjustedWeights[m] / totalWeight) * 100) / 100;
    }

    // Fetch recent prediction accuracy for calibration
    const { data: recentPreds } = await supabase
      .from("predictions")
      .select("predicted_price, actual_price, mae, mape, model_breakdown, market_regime")
      .eq("symbol", mfSymbol)
      .not("actual_price", "is", null)
      .order("predicted_at", { ascending: false })
      .limit(10);

    const accuracyContext = recentPreds && recentPreds.length > 0
      ? `\n\nHistorical Prediction Accuracy (last ${recentPreds.length}):
${recentPreds.map((p: any, i: number) => `  ${i + 1}. Predicted: ₹${p.predicted_price}, Actual: ₹${p.actual_price}, Error: ${p.mape ? p.mape.toFixed(2) + '%' : 'N/A'}, Regime: ${p.market_regime || 'unknown'}`).join('\n')}
Use these past errors to calibrate — if consistently over/under-predicting, adjust accordingly.`
      : "";

    // ─── Calculate ALL technical indicators ───
    const prices = (chartData || []).slice(-120).map((p: any) => p.price);
    const recentPrices = (chartData || []).slice(-30).map((p: any) => `${p.date}: ₹${p.price}`).join(", ");

    const ema9 = calculateEMA(prices, 9);
    const ema12 = calculateEMA(prices, 12);
    const ema21 = calculateEMA(prices, 21);
    const ema26 = calculateEMA(prices, 26);
    const ema50 = calculateEMA(prices, 50);
    const macd = ema12 - ema26;
    const rsi = calculateRSI(prices);
    const stoch = calculateStochastic(prices);
    const adx = calculateADX(prices);
    const atr = calculateATR(prices);
    const priceStd = calculateStd(prices.slice(-20));
    const ma20 = prices.slice(-20).reduce((a: number, b: number) => a + b, 0) / Math.min(20, prices.length);
    const bb_upper = ma20 + 2 * priceStd;
    const bb_lower = ma20 - 2 * priceStd;
    const bbWidth = ((bb_upper - bb_lower) / ma20) * 100;
    const momentum1M = prices.length >= 22 ? ((prices[prices.length - 1] - prices[prices.length - 22]) / prices[prices.length - 22] * 100) : 0;
    const momentum3M = prices.length >= 66 ? ((prices[prices.length - 1] - prices[prices.length - 66]) / prices[prices.length - 66] * 100) : 0;
    const fib = calculateFibonacciLevels(prices.slice(-60));
    const sr = calculateSupportResistance(prices);

    // NAV-specific metrics
    const returns = prices.slice(1).map((p: number, i: number) => (p - prices[i]) / prices[i]);
    const avgReturn = returns.length > 0 ? returns.reduce((a: number, b: number) => a + b, 0) / returns.length : 0;
    const volatility = returns.length > 0 ? Math.sqrt(returns.reduce((a: number, r: number) => a + (r - avgReturn) ** 2, 0) / returns.length) * Math.sqrt(252) * 100 : 0;
    const sharpeApprox = volatility > 0 ? ((avgReturn * 252 - 0.065) / (volatility / 100)).toFixed(2) : "N/A";
    const maxDrawdown = (() => {
      let peak = prices[0], maxDD = 0;
      for (const p of prices) { if (p > peak) peak = p; const dd = (peak - p) / peak * 100; if (dd > maxDD) maxDD = dd; }
      return maxDD;
    })();

    const prompt = `You are a HYBRID MULTI-MODEL AI NAV PREDICTION ENGINE combining 8 independent analytical models for Indian mutual funds. Analyze this fund from each model's perspective, then combine using weighted ensemble.

Fund: ${name} (Scheme Code: ${schemeCode})
Category: ${category} | Risk Level: ${riskLevel} | Fund House: ${fundHouse}
Current NAV: ₹${nav} | NAV Change: ${navChange >= 0 ? '+' : ''}${navChange}

Market Regime: ${regime.toUpperCase().replace('_', ' ')}

═══ HISTORICAL RETURNS ═══
1Y Return: ${return1Y}% | 3Y CAGR: ${return3Y}% | 5Y CAGR: ${return5Y}%
Annualized Volatility: ${volatility.toFixed(2)}% | Approx Sharpe: ${sharpeApprox}
Max Drawdown (period): ${maxDrawdown.toFixed(2)}%

═══ TECHNICAL INDICATORS (NAV-based) ═══
RSI(14): ${rsi.toFixed(1)}
Stochastic %K: ${stoch.k.toFixed(1)} | %D: ${stoch.d.toFixed(1)}
ADX: ${adx.toFixed(1)} (${adx > 25 ? 'Strong trend' : 'Weak trend'})
ATR(14): ₹${atr.toFixed(2)}
MACD(12,26): ${macd.toFixed(2)} | ${macd > 0 ? 'BULLISH' : 'BEARISH'}
EMA(9): ₹${ema9.toFixed(2)} | EMA(21): ₹${ema21.toFixed(2)} | EMA(50): ₹${ema50.toFixed(2)}
MA(20): ₹${ma20.toFixed(2)}
Bollinger: Upper ₹${bb_upper.toFixed(2)} | Lower ₹${bb_lower.toFixed(2)} | Width: ${bbWidth.toFixed(1)}%
1M Momentum: ${momentum1M.toFixed(2)}% | 3M Momentum: ${momentum3M.toFixed(2)}%

═══ FIBONACCI LEVELS ═══
${Object.entries(fib.levels).map(([k, v]) => `${k}%: ₹${v.toFixed(2)}`).join(' | ')}

═══ SUPPORT & RESISTANCE ═══
Support: ${sr.support.map(s => '₹' + s.toFixed(2)).join(', ') || 'N/A'}
Resistance: ${sr.resistance.map(r => '₹' + r.toFixed(2)).join(', ') || 'N/A'}

Recent 30-day NAV: ${recentPrices || 'Not available'}

═══ ENSEMBLE WEIGHTS (accuracy + regime adjusted) ═══
${MODEL_PERSPECTIVES.map(m => `${m}: ${(adjustedWeights[m] * 100).toFixed(1)}%`).join('\n')}
${accuracyContext}

═══ MODEL INSTRUCTIONS ═══
Generate predictions from ALL 8 models adapted for mutual funds:

1. nav_momentum — RSI, MACD crossovers, EMA trends, stochastic, ADX trend strength on NAV data
2. fundamental_cagr — Historical CAGR extrapolation, category benchmarks, risk-adjusted returns, Sharpe ratio
3. mean_reversion — Deviation from moving averages, Bollinger Band position, z-score analysis
4. sector_rotation — Equity/Debt/Hybrid sector trends, macro cycle positioning, asset allocation impact
5. pattern_recognition — NAV chart patterns, support/resistance, Fibonacci retracements, consolidation/breakout
6. lstm_time_series — Simulate LSTM neural network: sequential NAV patterns, temporal dependencies, hidden state memory
7. prophet_forecast — Simulate Facebook Prophet: decompose NAV trend + seasonality + market cycles
8. ml_gradient_boost — Simulate XGBoost/LightGBM: all features (technicals + returns + risk + volatility) for regression

Each model outputs: predictedNav (today), predicted1M, predicted3M, predicted6M, predicted1Y, predicted5Y, confidence (0-100).

CRITICAL: Mutual funds move more steadily than stocks. Debt funds have very low volatility. Adjust predictions by category.
Combine using weights above. Generate 60 future NAV predictions (daily first month, then weekly).`;

    const modelSchema = {
      type: "object" as const,
      properties: {
        predictedNav: { type: "number" as const },
        predicted1M: { type: "number" as const },
        predicted3M: { type: "number" as const },
        predicted6M: { type: "number" as const },
        predicted1Y: { type: "number" as const },
        predicted5Y: { type: "number" as const },
        confidence: { type: "number" as const },
      },
      required: ["predictedNav", "predicted1M", "predicted3M", "predicted6M", "predicted1Y", "predicted5Y", "confidence"] as string[],
      additionalProperties: false as const,
    };

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          {
            role: "system",
            content: "You are a quantitative hybrid multi-model ensemble NAV prediction engine for Indian mutual funds. You simulate 8 independent analytical models (including deep learning, statistical, and ML approaches), weight them by historical accuracy and market regime, and return precise numerical NAV predictions. Be calibrated — use past errors to improve. All prices in INR (₹). Mutual funds move more steadily than stocks; adjust confidence and prediction ranges by fund category (Equity > Hybrid > Debt in volatility).",
          },
          { role: "user", content: prompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "ensemble_mf_prediction",
              description: "Return structured 8-model ensemble mutual fund NAV prediction",
              parameters: {
                type: "object",
                properties: {
                  modelBreakdown: {
                    type: "object",
                    description: "Individual model predictions from all 8 models",
                    properties: Object.fromEntries(MODEL_PERSPECTIVES.map(m => [m, modelSchema])),
                    required: [...MODEL_PERSPECTIVES],
                    additionalProperties: false,
                  },
                  marketRegime: { type: "string", enum: ["trending_up", "trending_down", "high_volatility", "sideways", "unknown"] },
                  predictedNav: { type: "number", description: "Ensemble-weighted predicted NAV" },
                  predicted1M: { type: "number" },
                  predicted3M: { type: "number" },
                  predicted6M: { type: "number" },
                  predicted1Y: { type: "number" },
                  predicted5Y: { type: "number" },
                  confidence: { type: "number", description: "Ensemble confidence 0-100" },
                  signal: { type: "string", enum: ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"] },
                  reasoning: { type: "string", description: "2-3 sentence explanation of which models agree/disagree and key factors" },
                  keyFactors: {
                    type: "array",
                    items: { type: "string" },
                    description: "3-5 key factors influencing the prediction",
                  },
                  riskFactors: {
                    type: "array",
                    items: { type: "string" },
                    description: "2-3 risk factors to watch",
                  },
                  expectedReturn1M: { type: "number" },
                  expectedReturn3M: { type: "number" },
                  expectedReturn6M: { type: "number" },
                  expectedReturn1Y: { type: "number" },
                  expectedReturn5Y: { type: "number" },
                  futurePrices: {
                    type: "array",
                    items: { type: "object", properties: { date: { type: "string" }, price: { type: "number" } }, required: ["date", "price"], additionalProperties: false },
                    description: "60 future NAV data points",
                  },
                },
                required: [
                  "modelBreakdown", "marketRegime", "predictedNav", "predicted1M", "predicted3M",
                  "predicted6M", "predicted1Y", "predicted5Y", "confidence", "signal", "reasoning",
                  "keyFactors", "riskFactors", "expectedReturn1M", "expectedReturn3M",
                  "expectedReturn6M", "expectedReturn1Y", "expectedReturn5Y", "futurePrices",
                ],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "ensemble_mf_prediction" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) return new Response(JSON.stringify({ error: "Rate limit exceeded" }), { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      if (response.status === 402) return new Response(JSON.stringify({ error: "Credits exhausted" }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      throw new Error("AI prediction service unavailable");
    }

    const result = await response.json();
    const toolCall = result.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall?.function?.arguments) throw new Error("No prediction returned from AI");

    const prediction = typeof toolCall.function.arguments === "string"
      ? JSON.parse(toolCall.function.arguments)
      : toolCall.function.arguments;

    // Store prediction in DB for learning loop
    try {
      await supabase.from("predictions").insert({
        symbol: mfSymbol,
        predicted_price: prediction.predictedNav,
        horizon_days: 1,
        model_breakdown: prediction.modelBreakdown,
        ensemble_weights: adjustedWeights,
        market_regime: prediction.marketRegime || regime,
        confidence: prediction.confidence,
        signal: prediction.signal,
      });
    } catch (dbErr) {
      console.error("Failed to store MF prediction:", dbErr);
    }

    prediction.ensembleWeights = adjustedWeights;
    prediction.marketRegime = prediction.marketRegime || regime;

    return new Response(JSON.stringify({ prediction }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("mf-predict error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
