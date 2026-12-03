import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  getRestrictedCorsHeaders,
  requireSupabaseJwt,
  enforceEdgeRateLimit,
} from "../_shared/security.ts";

function calculateWilderRSI(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gainSum += diff;
    else lossSum += -diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
  }
  return avgLoss === 0 ? 100 : Math.round((100 - 100 / (1 + avgGain / avgLoss)) * 100) / 100;
}

function calculateEMA(values: number[], period: number): number | null {
  if (values.length < period) return null;
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
  }
  return Math.round(ema * 100) / 100;
}

serve(async (req) => {
  const corsHeaders = getRestrictedCorsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const auth = await requireSupabaseJwt(req, corsHeaders);
    if (!auth.ok) return auth.response;
    const rateLimited = await enforceEdgeRateLimit(auth.admin, auth.user.id, "stock-predict", 60, 60, corsHeaders);
    if (rateLimited) return rateLimited;

    const body = await req.json();
    const symbol = String(body?.symbol ?? "").trim().toUpperCase();
    const closes: number[] = Array.isArray(body?.closes)
      ? body.closes.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];

    if (!symbol || closes.length < 21) {
      return new Response(
        JSON.stringify({
          decision: "INSUFFICIENT DATA",
          error: "Minimum 21 historical closing bars required for quantitative analysis.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const currentPrice = closes[closes.length - 1];
    const ema9 = calculateEMA(closes, 9)!;
    const ema21 = calculateEMA(closes, 21)!;
    const rsi14 = calculateWilderRSI(closes, 14);

    // Clearly separated Quantitative Signals (NOT falsely labeled as 8 independent AI models)
    const quantitativeSignals = [
      {
        name: "EMA 9/21 Trend Model",
        category: "QUANTITATIVE_STATISTICAL",
        signal: ema9 > ema21 ? "BULLISH" : ema9 < ema21 ? "BEARISH" : "NEUTRAL",
        detail: `EMA9 ₹${ema9} vs EMA21 ₹${ema21}`,
      },
      {
        name: "Wilder RSI(14) Mean-Reversion",
        category: "QUANTITATIVE_STATISTICAL",
        signal:
          rsi14 !== null && rsi14 < 35
            ? "BULLISH"
            : rsi14 !== null && rsi14 > 70
              ? "BEARISH"
              : "NEUTRAL",
        detail: `Wilder RSI(14) = ${rsi14 ?? "N/A"}`,
      },
    ];

    // Qualitative AI Analytical Perspectives are explicitly labeled as single-LLM perspectives, NOT independent models
    const aiAnalyticalPerspectives = [
      {
        name: "Fundamental & Earnings Lens",
        category: "AI_ANALYTICAL_PERSPECTIVE",
        note: "Qualitative commentary only — not an independent statistical model.",
      },
      {
        name: "Macro & Sector Positioning Lens",
        category: "AI_ANALYTICAL_PERSPECTIVE",
        note: "Qualitative commentary only — not an independent statistical model.",
      },
    ];

    return new Response(
      JSON.stringify({
        symbol,
        currentPrice,
        modelDisclosure:
          "Quantitative statistical indicators are computed deterministically from OHLCV history and separated from qualitative AI analytical perspectives. PredictWise is NOT a SEBI-registered investment advisor.",
        isExperimental: true,
        quantitativeSignals,
        aiAnalyticalPerspectives,
        generatedAt: new Date().toISOString(),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Prediction failed" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
