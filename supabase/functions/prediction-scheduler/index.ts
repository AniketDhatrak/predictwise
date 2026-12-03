import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getRestrictedCorsHeaders, requireSupabaseJwt } from "../_shared/security.ts";

/**
 * RETIRED (Phase 1 Single-Scheduler Consolidation):
 *
 * The Node server scheduler (`server/predictionScheduler.ts`) is the SOLE forecasting
 * scheduler and source of truth for 15-minute NSE intraday predictions, priority queueing,
 * model-version tagging, and causal outcome evaluation.
 *
 * This Edge Function's own forecasting logic has been retired to eliminate duplicate /
 * conflicting predictions across schedulers. It requires a valid Supabase JWT and returns
 * HTTP 410 Gone with explicit architectural guidance.
 */

serve(async (req) => {
  const corsHeaders = getRestrictedCorsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const auth = await requireSupabaseJwt(req, corsHeaders);
  if (!auth.ok) return auth.response;

  return new Response(
    JSON.stringify({
      retired: true,
      singleSourceOfTruth: "node-server:server/predictionScheduler.ts",
      message:
        "Supabase prediction-scheduler forecasting logic has been retired in Phase 1. The Node priority-queue scheduler is the single source of truth.",
    }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    }
  );
});
