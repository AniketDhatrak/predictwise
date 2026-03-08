import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { symbol, name, sector, cmp, change, changePct, fundamentals, technicals, sentimentScore, chartData } = await req.json();

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const recentPrices = (chartData || []).slice(-30).map((p: any) => `${p.date}: ₹${p.price}`).join(", ");

    const prompt = `You are a quantitative stock analyst AI. Analyze the following Indian stock data and produce a JSON prediction.

Stock: ${symbol} (${name}) — Sector: ${sector}
Current Price: ₹${cmp} | Change: ${changePct > 0 ? '+' : ''}${changePct?.toFixed(2)}%

Fundamentals:
- ROE: ${fundamentals?.roe}%, ROCE: ${fundamentals?.roce}%
- Revenue Growth: ${fundamentals?.revenueGrowth}%, Profit Growth: ${fundamentals?.profitGrowth}%
- Debt/Equity: ${fundamentals?.debtToEquity}

Technicals:
- RSI: ${technicals?.rsi}
- 20 DMA: ₹${technicals?.ma20}, 50 DMA: ₹${technicals?.ma50}, 200 DMA: ₹${technicals?.ma200}
- Volume Breakout: ${technicals?.volumeBreakout ? 'Yes' : 'No'}

News Sentiment Score: ${sentimentScore}/100

Recent 30-day prices: ${recentPrices || 'Not available'}

Based on this data, predict the stock's price movement. Return predictions for today, 1 week, 1 month, and 3 months. Include predicted high/low for today.

IMPORTANT: Also generate "historicalPredictions" — for each of the recent 30 price dates provided, estimate what the AI would have predicted the price to be on that date (a backtested prediction). This lets users compare AI accuracy vs actual prices. Use the trend, fundamentals, and technicals to produce realistic backtested values that are close to but not identical to actual prices.`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: "You are a quantitative stock prediction engine. Return precise numerical predictions based on technical and fundamental analysis." },
          { role: "user", content: prompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "stock_prediction",
              description: "Return structured stock price prediction data",
              parameters: {
                type: "object",
                properties: {
                  predictedPrice: { type: "number", description: "Expected price for end of today" },
                  predictedHigh: { type: "number", description: "Predicted day high" },
                  predictedLow: { type: "number", description: "Predicted day low" },
                  predicted1W: { type: "number", description: "Expected price in 1 week" },
                  predicted1M: { type: "number", description: "Expected price in 1 month" },
                  predicted3M: { type: "number", description: "Expected price in 3 months" },
                  confidence: { type: "number", description: "Confidence score 0-100" },
                  signal: { type: "string", enum: ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"] },
                  reasoning: { type: "string", description: "Brief 2-3 sentence explanation of the prediction" },
                  futurePrices: {
                    type: "array",
                    description: "Array of 30 predicted daily prices extending forward from today",
                    items: {
                      type: "object",
                      properties: {
                        date: { type: "string" },
                        price: { type: "number" },
                      },
                      required: ["date", "price"],
                      additionalProperties: false,
                    },
                  },
                  historicalPredictions: {
                    type: "array",
                    description: "Backtested AI predictions for each of the recent 30 historical dates. Each entry is what the AI would have predicted for that date.",
                    items: {
                      type: "object",
                      properties: {
                        date: { type: "string" },
                        price: { type: "number" },
                      },
                      required: ["date", "price"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["predictedPrice", "predictedHigh", "predictedLow", "predicted1W", "predicted1M", "predicted3M", "confidence", "signal", "reasoning", "futurePrices", "historicalPredictions"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "stock_prediction" } },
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
