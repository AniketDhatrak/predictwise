import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

/**
 * Learning Loop Edge Function
 * - Fetches unresolved predictions
 * - Compares with actual prices
 * - Calculates error metrics (MAE, MAPE)
 * - Updates model weights based on per-model accuracy
 * - Stores aggregate metrics
 */
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const body = await req.json().catch(() => ({}));
    const { action = "update_actuals", symbol, actualPrices } = body;

    if (action === "update_actuals" && symbol && actualPrices) {
      // Update predictions with actual prices
      const { data: openPreds } = await supabase
        .from("predictions")
        .select("*")
        .eq("symbol", symbol)
        .is("actual_price", null)
        .order("predicted_at", { ascending: true })
        .limit(50);

      if (!openPreds || openPreds.length === 0) {
        return new Response(JSON.stringify({ message: "No open predictions to update" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let updated = 0;
      for (const pred of openPreds) {
        const predDate = new Date(pred.predicted_at).toISOString().slice(0, 10);
        const actual = actualPrices[predDate] || actualPrices[symbol];

        if (actual) {
          const mae = Math.abs(pred.predicted_price - actual);
          const mape = (mae / actual) * 100;

          await supabase
            .from("predictions")
            .update({
              actual_price: actual,
              actual_recorded_at: new Date().toISOString(),
              mae,
              mape,
            })
            .eq("id", pred.id);

          // Update per-model weights based on model_breakdown errors
          if (pred.model_breakdown && typeof pred.model_breakdown === "object") {
            for (const [modelName, modelPred] of Object.entries(pred.model_breakdown as Record<string, any>)) {
              if (modelPred?.predictedPrice) {
                const modelError = Math.abs(modelPred.predictedPrice - actual) / actual * 100;

                // Upsert model weights
                const { data: existing } = await supabase
                  .from("model_weights")
                  .select("*")
                  .eq("symbol", symbol)
                  .eq("model_name", modelName)
                  .single();

                if (existing) {
                  const newCount = existing.prediction_count + 1;
                  const newCumError = existing.cumulative_error + modelError;
                  const avgError = newCumError / newCount;
                  // Inverse error weighting: lower error = higher weight
                  const rawWeight = 1 / (1 + avgError);

                  await supabase
                    .from("model_weights")
                    .update({
                      cumulative_error: newCumError,
                      prediction_count: newCount,
                      weight: rawWeight,
                      last_updated: new Date().toISOString(),
                    })
                    .eq("id", existing.id);
                } else {
                  const rawWeight = 1 / (1 + modelError);
                  await supabase
                    .from("model_weights")
                    .insert({
                      symbol,
                      model_name: modelName,
                      weight: rawWeight,
                      cumulative_error: modelError,
                      prediction_count: 1,
                    });
                }
              }
            }

            // Normalize weights for this symbol
            const { data: allWeights } = await supabase
              .from("model_weights")
              .select("*")
              .eq("symbol", symbol);

            if (allWeights && allWeights.length > 0) {
              const totalWeight = allWeights.reduce((sum: number, w: any) => sum + w.weight, 0);
              for (const w of allWeights) {
                await supabase
                  .from("model_weights")
                  .update({ weight: w.weight / totalWeight })
                  .eq("id", w.id);
              }
            }
          }

          updated++;
        }
      }

      // Calculate aggregate metrics
      const { data: resolvedPreds } = await supabase
        .from("predictions")
        .select("mae, mape, model_breakdown")
        .eq("symbol", symbol)
        .not("actual_price", "is", null)
        .order("predicted_at", { ascending: false })
        .limit(50);

      if (resolvedPreds && resolvedPreds.length > 0) {
        const maes = resolvedPreds.filter((p: any) => p.mae != null).map((p: any) => Number(p.mae));
        const mapes = resolvedPreds.filter((p: any) => p.mape != null).map((p: any) => Number(p.mape));
        const avgMae = maes.length > 0 ? maes.reduce((a: number, b: number) => a + b, 0) / maes.length : 0;
        const avgRmse = maes.length > 0 ? Math.sqrt(maes.reduce((a: number, b: number) => a + b * b, 0) / maes.length) : 0;
        const avgMape = mapes.length > 0 ? mapes.reduce((a: number, b: number) => a + b, 0) / mapes.length : 0;

        // Find best/worst model
        const { data: weights } = await supabase
          .from("model_weights")
          .select("model_name, weight, cumulative_error, prediction_count")
          .eq("symbol", symbol)
          .order("weight", { ascending: false });

        const bestModel = weights?.[0]?.model_name || "unknown";
        const worstModel = weights?.[weights.length - 1]?.model_name || "unknown";

        await supabase.from("prediction_metrics").insert({
          symbol,
          period: "rolling",
          avg_mae: avgMae,
          avg_rmse: avgRmse,
          avg_mape: avgMape,
          best_model: bestModel,
          worst_model: worstModel,
          total_predictions: resolvedPreds.length,
        });
      }

      return new Response(JSON.stringify({ updated, message: `Updated ${updated} predictions with actuals` }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Action: get_metrics
    if (action === "get_metrics" && symbol) {
      const { data: metrics } = await supabase
        .from("prediction_metrics")
        .select("*")
        .eq("symbol", symbol)
        .order("calculated_at", { ascending: false })
        .limit(1)
        .single();

      const { data: weights } = await supabase
        .from("model_weights")
        .select("*")
        .in("symbol", [symbol, "_global"])
        .order("weight", { ascending: false });

      const { data: recentPreds } = await supabase
        .from("predictions")
        .select("predicted_price, actual_price, mae, mape, predicted_at, market_regime")
        .eq("symbol", symbol)
        .not("actual_price", "is", null)
        .order("predicted_at", { ascending: false })
        .limit(20);

      return new Response(JSON.stringify({ metrics, weights, recentPredictions: recentPreds }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Invalid action. Use 'update_actuals' or 'get_metrics'" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("prediction-learn error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
