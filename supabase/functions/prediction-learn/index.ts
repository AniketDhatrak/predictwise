import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  getRestrictedCorsHeaders,
  requireSupabaseJwt,
  enforceEdgeRateLimit,
} from "../_shared/security.ts";

function getHorizonDays(timeframe: string | null | undefined): number {
  const tf = (timeframe ?? "1W").toUpperCase();
  if (tf === "1D" || tf === "INTRADAY") return 1;
  if (tf === "1W" || tf === "5D") return 7;
  if (tf === "2W") return 14;
  if (tf === "1M") return 30;
  if (tf === "3M") return 90;
  return 7;
}

/**
 * Fetches the ACTUAL historical closing price on or immediately after `targetDateIso`
 * (YYYY-MM-DD) so old predictions are NEVER evaluated against today's spot quote.
 */
async function fetchHistoricalCloseOnHorizonDate(
  symbol: string,
  targetDateIso: string
): Promise<{ resolvedDate: string; closePrice: number; source: string } | null> {
  const cleanSym = symbol.replace(/\.NS$|\.BO$/i, "").toUpperCase();
  const targetMs = Date.parse(`${targetDateIso}T00:00:00Z`);
  if (!Number.isFinite(targetMs)) return null;

  // Fetch window [targetDate - 2d, targetDate + 7d] to cover weekends/NSE market holidays
  const period1 = Math.floor((targetMs - 2 * 86400_000) / 1000);
  const period2 = Math.floor((targetMs + 8 * 86400_000) / 1000);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    `${cleanSym}.NS`
  )}?interval=1d&period1=${period1}&period2=${period2}`;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "PredictWise-HorizonEvaluator/2.0" },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const timestamps: number[] = result?.timestamp ?? [];
    const closes: Array<number | null> = result?.indicators?.quote?.[0]?.close ?? [];

    for (let i = 0; i < timestamps.length; i++) {
      const barDate = new Date(timestamps[i] * 1000 + 5.5 * 3600_000).toISOString().slice(0, 10);
      const closeVal = closes[i];
      if (barDate >= targetDateIso && typeof closeVal === "number" && Number.isFinite(closeVal) && closeVal > 0) {
        return {
          resolvedDate: barDate,
          closePrice: Math.round(closeVal * 100) / 100,
          source: "Historical Daily OHLCV (Horizon-Matched)",
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

serve(async (req) => {
  const corsHeaders = getRestrictedCorsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const auth = await requireSupabaseJwt(req, corsHeaders);
    if (!auth.ok) return auth.response;
    const rateLimited = await enforceEdgeRateLimit(auth.admin, auth.user.id, "prediction-learn", 30, 60, corsHeaders);
    if (rateLimited) return rateLimited;

    const supabase = auth.admin;

    // Fetch unresolved predictions whose defined horizon has actually elapsed
    const { data: pending, error: fetchError } = await supabase
      .from("predictions")
      .select("*")
      .is("actual_price", null)
      .order("created_at", { ascending: true })
      .limit(50);

    if (fetchError) throw fetchError;

    const nowMs = Date.now();
    const evaluated: Array<Record<string, unknown>> = [];
    let skippedNotYetExpired = 0;

    for (const pred of pending ?? []) {
      const createdMs = Date.parse(pred.created_at);
      const horizonDays = getHorizonDays(pred.timeframe);
      const targetMs = createdMs + horizonDays * 86_400_000;

      // Do NOT evaluate predictions whose horizon has not yet elapsed
      if (targetMs > nowMs) {
        skippedNotYetExpired++;
        continue;
      }

      const targetDateIso = new Date(targetMs + 5.5 * 3600_000).toISOString().slice(0, 10);
      const historical = await fetchHistoricalCloseOnHorizonDate(pred.symbol, targetDateIso);
      if (!historical) continue;

      const basePrice = Number(pred.current_price);
      const predictedPrice = Number(pred.predicted_price);
      const actualPrice = historical.closePrice;
      const errorPct =
        actualPrice > 0 ? Math.round((Math.abs(predictedPrice - actualPrice) / actualPrice) * 10000) / 100 : 0;

      const predictedDir = Math.sign(predictedPrice - basePrice);
      const actualDir = Math.sign(actualPrice - basePrice);
      const directionCorrect = predictedDir === actualDir;

      // Brier score against stated win probability (0..1)
      const pWin = Math.max(0.05, Math.min(0.95, Number(pred.confidence ?? 50) / 100));
      const brierContribution = Math.round(((pWin - (directionCorrect ? 1 : 0)) ** 2) * 10000) / 10000;

      const { error: updateErr } = await supabase
        .from("predictions")
        .update({
          actual_price: actualPrice,
          error_pct: errorPct,
          accuracy_pct: Math.max(0, Math.round((100 - errorPct) * 100) / 100),
          direction_correct: directionCorrect,
          evaluated_at: new Date().toISOString(),
        })
        .eq("id", pred.id);

      if (!updateErr) {
        evaluated.push({
          id: pred.id,
          symbol: pred.symbol,
          horizonDate: targetDateIso,
          resolvedDate: historical.resolvedDate,
          actualPrice,
          errorPct,
          directionCorrect,
          brierContribution,
        });
      }
    }

    return new Response(
      JSON.stringify({
        evaluatedCount: evaluated.length,
        skippedNotYetExpired,
        methodology: "Horizon-exact historical close lookup (never evaluates old predictions against current spot quotes)",
        isExperimental: evaluated.length < 30,
        evaluated,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Evaluation failed" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
