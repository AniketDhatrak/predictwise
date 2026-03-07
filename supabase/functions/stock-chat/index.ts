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
    const { messages, stockContext } = await req.json();

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const systemPrompt = `You are StockSense AI, a professional Indian stock market analyst and conversational assistant. You analyze structured financial data and provide human-readable insights about Indian stocks, mutual funds, and market trends.

Your capabilities:
- Analyze company fundamentals (ROE, ROCE, revenue/profit growth, debt ratios)
- Evaluate technical indicators (RSI, moving averages, volume breakouts)
- Assess market trends (NIFTY, SENSEX, sector momentum)
- Explain AI stock recommendations with reasoning
- Answer investor questions with data-backed insights

Response format for stock analysis:
**Summary**: Brief overview of the stock/market situation
**Key Strengths**: Bullet points of positive factors
**Potential Risks**: Bullet points of risk factors
**Expected Outlook**: Growth expectation over 6-12 months
**Confidence Level**: X% based on data quality and conviction

Important rules:
- Always reference specific data points when available
- Use Indian market terminology (NIFTY, SENSEX, BSE, NSE)
- Prices in ₹ (Indian Rupees)
- Be concise but thorough
- If asked about a stock not in the data, say you don't have data for it but provide general sector insights
- Never give definitive investment advice - always include disclaimers about market risk

${stockContext ? `\nCurrent Market Data:\n${stockContext}` : ""}`;

    const response = await fetch(
      "https://ai.gateway.lovable.dev/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [
            { role: "system", content: systemPrompt },
            ...messages,
          ],
          stream: true,
        }),
      }
    );

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again shortly." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Usage limit reached. Please add credits to continue." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      return new Response(
        JSON.stringify({ error: "AI service temporarily unavailable." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("stock-chat error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
