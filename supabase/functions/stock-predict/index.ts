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
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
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
    if (prices[i] > prices[i - 1] && prices[i] > prices[i - 2] && prices[i] > prices[i + 1] && prices[i] > prices[i + 2]) {
      pivots.push({ price: prices[i], type: "high" });
    }
    if (prices[i] < prices[i - 1] && prices[i] < prices[i - 2] && prices[i] < prices[i + 1] && prices[i] < prices[i + 2]) {
      pivots.push({ price: prices[i], type: "low" });
    }
  }
  return {
    resistance: pivots.filter(p => p.type === "high").map(p => p.price).slice(-3),
    support: pivots.filter(p => p.type === "low").map(p => p.price).slice(-3),
  };
}

function calculateATR(prices: number[], period = 14): number {
  if (prices.length < period + 1) return 0;
  let sum = 0;
  for (let i = prices.length - period; i < prices.length; i++) {
    sum += Math.abs(prices[i] - prices[i - 1]);
  }
  return sum / period;
}

// ─── Market Regime Detection ───

function detectMarketRegime(chartData: { date: string; price: number }[]): string {
  if (!chartData || chartData.length < 10) return "unknown";
  const prices = chartData.slice(-20).map((p) => p.price);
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

  if (volatility > 2.5) return "high_volatility";
  if (trendStrength > 0.3 && avgReturn > 0) return "trending_up";
  if (trendStrength > 0.3 && avgReturn < 0) return "trending_down";
  return "sideways";
}

function getRegimeWeightAdjustments(regime: string): Record<string, number> {
  const adjustments: Record<string, Record<string, number>> = {
    trending_up: {
      technical_momentum: 1.3, fundamental_value: 0.9, statistical_mean_reversion: 0.7,
      sentiment_driven: 1.1, pattern_recognition: 1.0, lstm_time_series: 1.3,
      prophet_forecast: 1.1, ml_gradient_boost: 1.2,
    },
    trending_down: {
      technical_momentum: 1.2, fundamental_value: 1.1, statistical_mean_reversion: 0.8,
      sentiment_driven: 1.0, pattern_recognition: 0.9, lstm_time_series: 1.2,
      prophet_forecast: 1.0, ml_gradient_boost: 1.1,
    },
    high_volatility: {
      technical_momentum: 0.8, fundamental_value: 1.2, statistical_mean_reversion: 1.1,
      sentiment_driven: 0.7, pattern_recognition: 1.2, lstm_time_series: 0.9,
      prophet_forecast: 0.8, ml_gradient_boost: 1.3,
    },
    sideways: {
      technical_momentum: 0.7, fundamental_value: 1.1, statistical_mean_reversion: 1.3,
      sentiment_driven: 0.9, pattern_recognition: 1.0, lstm_time_series: 0.8,
      prophet_forecast: 1.2, ml_gradient_boost: 1.0,
    },
    unknown: {
      technical_momentum: 1.0, fundamental_value: 1.0, statistical_mean_reversion: 1.0,
      sentiment_driven: 1.0, pattern_recognition: 1.0, lstm_time_series: 1.0,
      prophet_forecast: 1.0, ml_gradient_boost: 1.0,
    },
  };
  return adjustments[regime] || adjustments.unknown;
}

// ─── Confidence Calibration ───

function calibrateConfidence(
  rawConfidence: number,
  volatilityPct: number,
  modelDisagreement: number,
  historicalMape: number | null,
  atrPct: number,
): number {
  let conf = rawConfidence;

  // Penalize high volatility — volatile stocks are inherently harder to predict
  if (volatilityPct > 3) conf *= 0.75;
  else if (volatilityPct > 2) conf *= 0.85;
  else if (volatilityPct > 1.5) conf *= 0.92;

  // Penalize model disagreement (high std among model predictions = low agreement)
  if (modelDisagreement > 3) conf *= 0.7;
  else if (modelDisagreement > 2) conf *= 0.8;
  else if (modelDisagreement > 1) conf *= 0.9;

  // Penalize if past predictions were inaccurate
  if (historicalMape !== null) {
    if (historicalMape > 5) conf *= 0.65;
    else if (historicalMape > 3) conf *= 0.78;
    else if (historicalMape > 1.5) conf *= 0.88;
  }

  // ATR-based penalty — large daily moves = uncertainty
  if (atrPct > 3) conf *= 0.8;
  else if (atrPct > 2) conf *= 0.9;

  // Hard cap: never exceed 82% for individual stocks, floor at 25%
  return Math.max(25, Math.min(82, Math.round(conf)));
}

// ─── Bias Correction ───

function computeBiasCorrection(recentPreds: any[]): { direction: string; magnitude: number } {
  if (!recentPreds || recentPreds.length < 3) return { direction: "none", magnitude: 0 };

  const errors = recentPreds
    .filter((p: any) => p.predicted_price && p.actual_price)
    .map((p: any) => (Number(p.predicted_price) - Number(p.actual_price)) / Number(p.actual_price) * 100);

  if (errors.length < 3) return { direction: "none", magnitude: 0 };

  const avgError = errors.reduce((a: number, b: number) => a + b, 0) / errors.length;
  // Check if bias is consistent (>60% in same direction)
  const positiveCount = errors.filter((e: number) => e > 0).length;
  const negativeCount = errors.filter((e: number) => e < 0).length;
  const totalCount = errors.length;

  if (positiveCount / totalCount > 0.6 && avgError > 0.5) {
    return { direction: "over_predicting", magnitude: Math.abs(avgError) };
  }
  if (negativeCount / totalCount > 0.6 && avgError < -0.5) {
    return { direction: "under_predicting", magnitude: Math.abs(avgError) };
  }
  return { direction: "none", magnitude: 0 };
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

    const regime = detectMarketRegime(chartData || []);

    // Fetch model weights from DB
    const { data: dbWeights } = await supabase
      .from("model_weights")
      .select("model_name, weight, cumulative_error, prediction_count")
      .in("symbol", [symbol, "_global"])
      .order("symbol", { ascending: false });

    const weightMap: Record<string, number> = {};
    for (const m of MODEL_PERSPECTIVES) {
      const specific = dbWeights?.find((w: any) => w.model_name === m && w.symbol !== "_global");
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

    // Fetch recent prediction accuracy for self-calibration
    const { data: recentPreds } = await supabase
      .from("predictions")
      .select("predicted_price, actual_price, mae, mape, model_breakdown, market_regime")
      .eq("symbol", symbol)
      .not("actual_price", "is", null)
      .order("predicted_at", { ascending: false })
      .limit(15);

    const historicalMape = recentPreds && recentPreds.length > 0
      ? recentPreds.reduce((s: number, p: any) => s + (Number(p.mape) || 0), 0) / recentPreds.length
      : null;

    const biasCorrection = computeBiasCorrection(recentPreds);

    const accuracyContext = recentPreds && recentPreds.length > 0
      ? `\n\n═══ HISTORICAL PREDICTION ACCURACY (last ${recentPreds.length} predictions) ═══
${recentPreds.map((p: any, i: number) => `  ${i + 1}. Predicted: ₹${p.predicted_price}, Actual: ₹${p.actual_price}, Error: ${p.mape ? p.mape.toFixed(2) + '%' : 'N/A'}, Regime: ${p.market_regime || 'unknown'}`).join('\n')}
Average MAPE: ${historicalMape?.toFixed(2)}%
${biasCorrection.direction !== "none" ? `⚠️ BIAS DETECTED: System has been ${biasCorrection.direction} by ~${biasCorrection.magnitude.toFixed(1)}%. CORRECT for this bias — ${biasCorrection.direction === "over_predicting" ? "reduce" : "increase"} your predicted prices by approximately ${(biasCorrection.magnitude * 0.6).toFixed(1)}% to compensate.` : "No consistent bias detected."}`
      : "\nNo historical predictions available for this symbol. Use ATR-bounded estimates.";

    // ─── Calculate ALL technical indicators ───
    const prices = (chartData || []).slice(-60).map((p: any) => p.price);
    const recentPrices = (chartData || []).slice(-30).map((p: any) => `${p.date}: ₹${p.price}`).join(", ");

    const ema12 = calculateEMA(prices, 12);
    const ema26 = calculateEMA(prices, 26);
    const ema9 = calculateEMA(prices, 9);
    const macd = ema12 - ema26;
    const macdSignal = ema9;
    const priceStd = calculateStd(prices.slice(-20));
    const ma20 = technicals?.ma20 || (prices.slice(-20).reduce((a: number, b: number) => a + b, 0) / Math.min(20, prices.length));
    const bb_upper = ma20 + 2 * priceStd;
    const bb_lower = ma20 - 2 * priceStd;
    const bbWidth = ((bb_upper - bb_lower) / ma20) * 100;
    const momentum5 = prices.length >= 5 ? ((prices[prices.length - 1] - prices[prices.length - 5]) / prices[prices.length - 5] * 100) : 0;
    const momentum10 = prices.length >= 10 ? ((prices[prices.length - 1] - prices[prices.length - 10]) / prices[prices.length - 10] * 100) : 0;
    const rsiCalc = calculateRSI(prices);
    const stoch = calculateStochastic(prices);
    const adx = calculateADX(prices);
    const fib = calculateFibonacciLevels(prices.slice(-60));
    const sr = calculateSupportResistance(prices);
    const atr = calculateATR(prices);
    const atrPct = cmp > 0 ? (atr / cmp) * 100 : 0;

    // Volatility for confidence calibration
    const returns = prices.slice(1).map((p: number, i: number) => (p - prices[i]) / prices[i]);
    const avgReturn = returns.length > 0 ? returns.reduce((a: number, b: number) => a + b, 0) / returns.length : 0;
    const volatilityPct = returns.length > 0
      ? Math.sqrt(returns.reduce((a: number, r: number) => a + (r - avgReturn) ** 2, 0) / returns.length) * 100
      : 0;

    // Volume analysis
    const volumes = (chartData || []).slice(-30).map((p: any) => p.volume || 0).filter((v: number) => v > 0);
    const avgVolume = volumes.length > 0 ? volumes.reduce((a: number, b: number) => a + b, 0) / volumes.length : 0;
    const latestVolume = volumes[volumes.length - 1] || 0;
    const volumeRatio = avgVolume > 0 ? latestVolume / avgVolume : 1;

    // ATR-based prediction bounds — realistic range for each horizon
    const atrBounds = {
      today: { low: cmp - atr * 1.0, high: cmp + atr * 1.0 },
      oneWeek: { low: cmp - atr * 2.5, high: cmp + atr * 2.5 },
      oneMonth: { low: cmp - atr * 5, high: cmp + atr * 5 },
      threeMonth: { low: cmp - atr * 10, high: cmp + atr * 10 },
    };

    const prompt = `You are a HYBRID MULTI-MODEL AI PREDICTION ENGINE combining 8 independent analytical models. Analyze this stock from each model's perspective, then combine using weighted ensemble.

Stock: ${symbol} (${name}) — Sector: ${sector}
Current Price: ₹${cmp} | Change: ${changePct > 0 ? '+' : ''}${changePct?.toFixed(2)}%

Market Regime: ${regime.toUpperCase().replace('_', ' ')}

═══ FUNDAMENTALS ═══
ROE: ${fundamentals?.roe}% | ROCE: ${fundamentals?.roce}%
Revenue Growth: ${fundamentals?.revenueGrowth}% | Profit Growth: ${fundamentals?.profitGrowth}%
Debt/Equity: ${fundamentals?.debtToEquity}

═══ TECHNICAL INDICATORS ═══
RSI(14): ${technicals?.rsi || rsiCalc.toFixed(1)}
Stochastic %K: ${stoch.k.toFixed(1)} | %D: ${stoch.d.toFixed(1)}
ADX: ${adx.toFixed(1)} (${adx > 25 ? 'Strong trend' : 'Weak trend'})
ATR(14): ₹${atr.toFixed(2)} (${atrPct.toFixed(2)}% of price)
MACD: ${macd.toFixed(2)} | Signal: ${macdSignal.toFixed(2)} | ${macd > macdSignal ? 'BULLISH crossover' : 'BEARISH crossover'}
EMA(9): ₹${ema9.toFixed(2)} | EMA(12): ₹${ema12.toFixed(2)} | EMA(26): ₹${ema26.toFixed(2)}
MA(20): ₹${ma20.toFixed(2)} | MA(50): ₹${technicals?.ma50 || 0} | MA(200): ₹${technicals?.ma200 || 0}
Bollinger: Upper ₹${bb_upper.toFixed(2)} | Lower ₹${bb_lower.toFixed(2)} | Width: ${bbWidth.toFixed(1)}%
5d Momentum: ${momentum5.toFixed(2)}% | 10d Momentum: ${momentum10.toFixed(2)}%
Volume Ratio: ${volumeRatio.toFixed(2)}x avg | Breakout: ${technicals?.volumeBreakout ? 'Yes' : 'No'}
Daily Volatility: ${volatilityPct.toFixed(3)}%

═══ FIBONACCI LEVELS ═══
${Object.entries(fib.levels).map(([k, v]) => `${k}%: ₹${v.toFixed(2)}`).join(' | ')}

═══ SUPPORT & RESISTANCE ═══
Support: ${sr.support.map(s => '₹' + s.toFixed(2)).join(', ') || 'N/A'}
Resistance: ${sr.resistance.map(r => '₹' + r.toFixed(2)).join(', ') || 'N/A'}

═══ SENTIMENT ═══
News Sentiment Score: ${sentimentScore}/100

Recent 30-day prices: ${recentPrices || 'Not available'}

═══ ENSEMBLE WEIGHTS (accuracy + regime adjusted) ═══
${MODEL_PERSPECTIVES.map(m => `${m}: ${(adjustedWeights[m] * 100).toFixed(1)}%`).join('\n')}
${accuracyContext}

═══ ATR-BASED REALISTIC BOUNDS ═══
Today: ₹${atrBounds.today.low.toFixed(2)} – ₹${atrBounds.today.high.toFixed(2)}
1 Week: ₹${atrBounds.oneWeek.low.toFixed(2)} – ₹${atrBounds.oneWeek.high.toFixed(2)}
1 Month: ₹${atrBounds.oneMonth.low.toFixed(2)} – ₹${atrBounds.oneMonth.high.toFixed(2)}
3 Month: ₹${atrBounds.threeMonth.low.toFixed(2)} – ₹${atrBounds.threeMonth.high.toFixed(2)}

═══ CRITICAL CALIBRATION RULES ═══
1. Your predictions MUST stay within the ATR bounds above. Going outside these bounds means your prediction is unrealistic.
2. Do NOT inflate confidence. A stock with >2% daily volatility should NEVER have >70% confidence. Most individual stocks should be 40-70%.
3. Today's prediction should be VERY close to current price (within 1 ATR). Stocks do not move 5% in a day normally.
4. If historical predictions show consistent bias, CORRECT for it.
5. Reasoning must cite specific indicator values, not generic statements. Write like a 20-year market veteran.
6. Model disagreement → lower confidence. If models disagree by >2%, confidence should be <55%.
7. Do NOT use phrases like "AI predicts" or "the model suggests". Write like an analyst: "The stock is consolidating near ₹X with declining volatility..."

═══ MODEL INSTRUCTIONS ═══
Generate predictions from ALL 8 models:

1. technical_momentum — RSI, MACD crossovers, EMA trends, stochastic, ADX trend strength
2. fundamental_value — ROE, ROCE, growth rates, debt ratio, fair value via DCF/earnings multiple
3. statistical_mean_reversion — Deviation from moving averages, Bollinger Band position, z-score
4. sentiment_driven — News sentiment, volume patterns, market psychology, crowd behavior
5. pattern_recognition — Chart patterns, candlestick analysis, support/resistance, Fibonacci retracements
6. lstm_time_series — Simulate LSTM neural network: sequential price patterns, temporal dependencies
7. prophet_forecast — Simulate Facebook Prophet: decompose trend + seasonality + holidays
8. ml_gradient_boost — Simulate XGBoost/LightGBM: all features as input for regression prediction

Each model outputs: predictedPrice (today), predicted1W, predicted1M, predicted3M, confidence (0-100).

Combine using weights above. Calculate ensemble confidence from model agreement (low variance = high confidence).
Generate 30 historicalPredictions (backtested) and 30 futurePrices.`;

    const modelSchema = {
      type: "object" as const,
      properties: {
        predictedPrice: { type: "number" as const },
        predicted1W: { type: "number" as const },
        predicted1M: { type: "number" as const },
        predicted3M: { type: "number" as const },
        confidence: { type: "number" as const },
      },
      required: ["predictedPrice", "predicted1W", "predicted1M", "predicted3M", "confidence"] as string[],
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
            content: `You are a quantitative hybrid multi-model ensemble stock prediction engine for Indian markets (NSE/BSE). You simulate 8 independent analytical models, weight them by historical accuracy and market regime, and return precise numerical predictions. All prices in INR (₹).

CRITICAL RULES:
- Predictions MUST be anchored to the current price. Today's prediction should be within 1 ATR of CMP.
- Do NOT inflate confidence. Most stocks should be 40-65%. Only very stable large-caps with strong trend confirmation can reach 70-80%.
- If past predictions show bias, explicitly correct for it.
- Reasoning must be specific and data-driven, citing actual indicator values.
- Write reasoning like a 20-year veteran analyst, not generic AI text.
- Never use "the AI suggests" or "the model predicts" — write as an experienced analyst would.`,
          },
          { role: "user", content: prompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "ensemble_prediction",
              description: "Return structured 8-model ensemble stock prediction",
              parameters: {
                type: "object",
                properties: {
                  modelBreakdown: {
                    type: "object",
                    description: "Individual model predictions from all 8 models",
                    properties: {
                      technical_momentum: modelSchema,
                      fundamental_value: modelSchema,
                      statistical_mean_reversion: modelSchema,
                      sentiment_driven: modelSchema,
                      pattern_recognition: modelSchema,
                      lstm_time_series: modelSchema,
                      prophet_forecast: modelSchema,
                      ml_gradient_boost: modelSchema,
                    },
                    required: [...MODEL_PERSPECTIVES],
                    additionalProperties: false,
                  },
                  marketRegime: { type: "string", enum: ["trending_up", "trending_down", "high_volatility", "sideways", "unknown"] },
                  predictedPrice: { type: "number", description: "Ensemble-weighted predicted price" },
                  predictedHigh: { type: "number" },
                  predictedLow: { type: "number" },
                  predicted1W: { type: "number" },
                  predicted1M: { type: "number" },
                  predicted3M: { type: "number" },
                  confidence: { type: "number", description: "Ensemble confidence 0-100" },
                  signal: { type: "string", enum: ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"] },
                  reasoning: { type: "string", description: "2-3 sentence professional analyst explanation citing specific indicator values and price levels" },
                  keyFactors: {
                    type: "array",
                    items: { type: "string" },
                    description: "3-5 bullet point key factors with specific numbers",
                  },
                  riskFactors: {
                    type: "array",
                    items: { type: "string" },
                    description: "2-3 risk factors with specific levels",
                  },
                  futurePrices: {
                    type: "array",
                    items: { type: "object", properties: { date: { type: "string" }, price: { type: "number" } }, required: ["date", "price"], additionalProperties: false },
                  },
                  historicalPredictions: {
                    type: "array",
                    items: { type: "object", properties: { date: { type: "string" }, price: { type: "number" } }, required: ["date", "price"], additionalProperties: false },
                  },
                },
                required: [
                  "modelBreakdown", "marketRegime", "predictedPrice", "predictedHigh", "predictedLow",
                  "predicted1W", "predicted1M", "predicted3M", "confidence", "signal", "reasoning",
                  "keyFactors", "riskFactors", "futurePrices", "historicalPredictions",
                ],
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

    // ─── POST-PROCESSING: Server-side confidence calibration ───
    // Calculate model disagreement from breakdown
    const modelPrices = Object.values(prediction.modelBreakdown || {}).map((m: any) => m?.predictedPrice).filter(Boolean);
    const modelDisagreement = modelPrices.length > 1
      ? (calculateStd(modelPrices) / cmp) * 100
      : 0;

    // Override AI's confidence with calibrated confidence
    prediction.confidence = calibrateConfidence(
      prediction.confidence,
      volatilityPct,
      modelDisagreement,
      historicalMape,
      atrPct,
    );

    // Clamp predicted prices to ATR bounds
    prediction.predictedPrice = Math.max(atrBounds.today.low, Math.min(atrBounds.today.high, prediction.predictedPrice));
    prediction.predictedHigh = Math.min(atrBounds.today.high * 1.1, prediction.predictedHigh);
    prediction.predictedLow = Math.max(atrBounds.today.low * 0.9, prediction.predictedLow);

    // Store prediction in DB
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
