import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function calculateEMA(prices: number[], period: number): number {
  if (prices.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = prices[0];
  for (let i = 1; i < prices.length; i++) ema = prices[i] * k + ema * (1 - k);
  return ema;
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

function calculateStd(prices: number[]): number {
  if (prices.length === 0) return 0;
  const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
  return Math.sqrt(prices.reduce((a, p) => a + (p - mean) ** 2, 0) / prices.length);
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { schemeCode, name, category, riskLevel, fundHouse, nav, navChange, return1Y, return3Y, return5Y, chartData } = await req.json();

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const prices = (chartData || []).slice(-120).map((p: any) => p.price);
    const recentPrices = (chartData || []).slice(-30).map((p: any) => `${p.date}: ₹${p.price}`).join(", ");

    const ema9 = calculateEMA(prices, 9);
    const ema21 = calculateEMA(prices, 21);
    const ema50 = calculateEMA(prices, 50);
    const rsi = calculateRSI(prices);
    const priceStd = calculateStd(prices.slice(-20));
    const ma20 = prices.slice(-20).reduce((a: number, b: number) => a + b, 0) / Math.min(20, prices.length);
    const bb_upper = ma20 + 2 * priceStd;
    const bb_lower = ma20 - 2 * priceStd;

    const momentum1M = prices.length >= 22 ? ((prices[prices.length - 1] - prices[prices.length - 22]) / prices[prices.length - 22] * 100) : 0;
    const momentum3M = prices.length >= 66 ? ((prices[prices.length - 1] - prices[prices.length - 66]) / prices[prices.length - 66] * 100) : 0;

    // Detect NAV trend
    const returns = prices.slice(1).map((p: number, i: number) => (p - prices[i]) / prices[i]);
    const avgReturn = returns.length > 0 ? returns.reduce((a: number, b: number) => a + b, 0) / returns.length : 0;
    const volatility = returns.length > 0 ? Math.sqrt(returns.reduce((a: number, r: number) => a + (r - avgReturn) ** 2, 0) / returns.length) * 100 : 0;
    
    let regime = "steady";
    if (volatility > 1.5) regime = "volatile";
    else if (avgReturn > 0.001) regime = "trending_up";
    else if (avgReturn < -0.001) regime = "trending_down";

    const prompt = `You are an AI mutual fund NAV prediction engine for Indian mutual funds. Analyze this fund and predict future NAV values.

Fund: ${name}
Scheme Code: ${schemeCode}
Category: ${category} | Risk Level: ${riskLevel} | Fund House: ${fundHouse}
Current NAV: ₹${nav} | NAV Change: ${navChange >= 0 ? '+' : ''}${navChange}

═══ HISTORICAL RETURNS ═══
1Y Return: ${return1Y}% | 3Y CAGR: ${return3Y}% | 5Y CAGR: ${return5Y}%

═══ TECHNICAL INDICATORS (based on NAV history) ═══
RSI(14): ${rsi.toFixed(1)}
EMA(9): ₹${ema9.toFixed(2)} | EMA(21): ₹${ema21.toFixed(2)} | EMA(50): ₹${ema50.toFixed(2)}
MA(20): ₹${ma20.toFixed(2)}
Bollinger: Upper ₹${bb_upper.toFixed(2)} | Lower ₹${bb_lower.toFixed(2)}
1M Momentum: ${momentum1M.toFixed(2)}% | 3M Momentum: ${momentum3M.toFixed(2)}%
Volatility: ${volatility.toFixed(3)}% | Regime: ${regime}

Recent 30-day NAV: ${recentPrices || 'Not available'}

═══ INSTRUCTIONS ═══
Predict the future NAV for this mutual fund across multiple horizons.
Consider:
- Fund category (Equity funds are more volatile, Debt more stable)
- Historical CAGR for extrapolation
- Current momentum and technical indicators
- Risk level and market regime
- Sector rotation and macro trends

Generate realistic NAV predictions. Mutual funds move more steadily than stocks.
Provide 60 future NAV predictions (daily for first month, then weekly).`;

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
            content: "You are a quantitative mutual fund NAV prediction engine for Indian markets. Return precise numerical NAV predictions based on historical patterns, category behavior, and technical analysis. All prices in INR (₹).",
          },
          { role: "user", content: prompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "mf_prediction",
              description: "Return structured mutual fund NAV prediction",
              parameters: {
                type: "object",
                properties: {
                  predictedNav: { type: "number", description: "Predicted NAV for today" },
                  predicted1M: { type: "number", description: "Predicted NAV in 1 month" },
                  predicted3M: { type: "number", description: "Predicted NAV in 3 months" },
                  predicted6M: { type: "number", description: "Predicted NAV in 6 months" },
                  predicted1Y: { type: "number", description: "Predicted NAV in 1 year" },
                  predicted5Y: { type: "number", description: "Predicted NAV in 5 years" },
                  confidence: { type: "number", description: "Prediction confidence 0-100" },
                  signal: { type: "string", enum: ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"] },
                  reasoning: { type: "string", description: "2-3 sentence explanation of prediction rationale" },
                  keyFactors: {
                    type: "array",
                    items: { type: "string" },
                    description: "3-5 key factors influencing the prediction",
                  },
                  riskFactors: {
                    type: "array",
                    items: { type: "string" },
                    description: "2-3 risk factors",
                  },
                  expectedReturn1M: { type: "number", description: "Expected return % in 1 month" },
                  expectedReturn3M: { type: "number", description: "Expected return % in 3 months" },
                  expectedReturn6M: { type: "number", description: "Expected return % in 6 months" },
                  expectedReturn1Y: { type: "number", description: "Expected return % in 1 year" },
                  expectedReturn5Y: { type: "number", description: "Expected CAGR % over 5 years" },
                  futurePrices: {
                    type: "array",
                    items: { type: "object", properties: { date: { type: "string" }, price: { type: "number" } }, required: ["date", "price"], additionalProperties: false },
                    description: "60 future NAV data points",
                  },
                },
                required: [
                  "predictedNav", "predicted1M", "predicted3M", "predicted6M", "predicted1Y", "predicted5Y",
                  "confidence", "signal", "reasoning", "keyFactors", "riskFactors",
                  "expectedReturn1M", "expectedReturn3M", "expectedReturn6M", "expectedReturn1Y", "expectedReturn5Y",
                  "futurePrices",
                ],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "mf_prediction" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded" }), { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Credits exhausted" }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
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
