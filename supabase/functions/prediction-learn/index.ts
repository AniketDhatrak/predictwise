import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Exponential decay factor — recent errors matter more
const DECAY_FACTOR = 0.85;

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

    // ─── ACTION: update_actuals ───
    if (action === "update_actuals" && symbol && actualPrices) {
      const { data: openPreds } = await supabase
        .from("predictions")
        .select("*")
        .eq("symbol", symbol)
        .is("actual_price", null)
        .order("predicted_at", { ascending: true })
        .limit(50);

      if (!openPreds || openPreds.length === 0) {
        return json({ message: "No open predictions to update" });
      }

      let updated = 0;
      for (const pred of openPreds) {
        const predDate = new Date(pred.predicted_at).toISOString().slice(0, 10);
        const actual = actualPrices[predDate] || actualPrices[symbol];
        if (!actual) continue;

        const mae = Math.abs(pred.predicted_price - actual);
        const mape = (mae / actual) * 100;

        await supabase.from("predictions").update({
          actual_price: actual,
          actual_recorded_at: new Date().toISOString(),
          mae, mape,
        }).eq("id", pred.id);

        // Update per-model weights with exponential decay
        if (pred.model_breakdown && typeof pred.model_breakdown === "object") {
          for (const [modelName, modelPred] of Object.entries(pred.model_breakdown as Record<string, any>)) {
            if (!modelPred?.predictedPrice) continue;
            const modelError = Math.abs(modelPred.predictedPrice - actual) / actual * 100;

            const { data: existing } = await supabase
              .from("model_weights")
              .select("*")
              .eq("symbol", symbol)
              .eq("model_name", modelName)
              .single();

            if (existing) {
              const newCount = existing.prediction_count + 1;
              // Exponential decay: recent errors weighted more
              const decayedError = existing.cumulative_error * DECAY_FACTOR + modelError;
              // Weight inversely proportional to average error, with decay
              const avgError = decayedError / (1 + (newCount - 1) * (1 - DECAY_FACTOR));
              const rawWeight = 1 / (1 + avgError);
              await supabase.from("model_weights").update({
                cumulative_error: decayedError,
                prediction_count: newCount,
                weight: rawWeight,
                last_updated: new Date().toISOString(),
              }).eq("id", existing.id);
            } else {
              await supabase.from("model_weights").insert({
                symbol, model_name: modelName,
                weight: 1 / (1 + modelError),
                cumulative_error: modelError,
                prediction_count: 1,
              });
            }
          }

          // Normalize weights for symbol
          const { data: allWeights } = await supabase.from("model_weights").select("*").eq("symbol", symbol);
          if (allWeights && allWeights.length > 0) {
            const total = allWeights.reduce((s: number, w: any) => s + w.weight, 0);
            if (total > 0) {
              for (const w of allWeights) {
                await supabase.from("model_weights").update({ weight: w.weight / total }).eq("id", w.id);
              }
            }
          }
        }
        updated++;
      }

      // Recalculate aggregate metrics
      await recalcMetrics(supabase, symbol);

      return json({ updated, message: `Updated ${updated} predictions` });
    }

    // ─── ACTION: get_metrics (per-symbol) ───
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
        .select("symbol, predicted_price, actual_price, mae, mape, predicted_at, market_regime, confidence, signal")
        .eq("symbol", symbol)
        .not("actual_price", "is", null)
        .order("predicted_at", { ascending: false })
        .limit(30);

      const now = Date.now();
      const accuracyByPeriod = calcPeriodAccuracy(recentPreds || [], now);

      return json({ metrics, weights, recentPredictions: recentPreds, accuracyByPeriod });
    }

    // ─── ACTION: dashboard (global AI stats) ───
    if (action === "dashboard") {
      const { count: totalPredictions } = await supabase
        .from("predictions")
        .select("*", { count: "exact", head: true });

      const { count: evaluatedCount } = await supabase
        .from("predictions")
        .select("*", { count: "exact", head: true })
        .not("actual_price", "is", null);

      const { data: allEvaluated } = await supabase
        .from("predictions")
        .select("symbol, predicted_price, actual_price, mae, mape, predicted_at, confidence, signal")
        .not("actual_price", "is", null)
        .order("predicted_at", { ascending: false })
        .limit(500);

      const avgError = allEvaluated && allEvaluated.length > 0
        ? allEvaluated.reduce((s: number, p: any) => s + (Number(p.mape) || 0), 0) / allEvaluated.length
        : 0;

      const symbolMap: Record<string, { totalMape: number; count: number }> = {};
      for (const p of (allEvaluated || [])) {
        if (!symbolMap[p.symbol]) symbolMap[p.symbol] = { totalMape: 0, count: 0 };
        symbolMap[p.symbol].totalMape += Number(p.mape) || 0;
        symbolMap[p.symbol].count++;
      }

      const leaderboard = Object.entries(symbolMap)
        .map(([sym, d]) => ({
          symbol: sym,
          accuracy: Math.max(0, 100 - d.totalMape / d.count),
          predictions: d.count,
          avgError: d.totalMape / d.count,
        }))
        .sort((a, b) => b.accuracy - a.accuracy);

      const dailyResults = (allEvaluated || []).slice(0, 10).map((p: any) => ({
        symbol: p.symbol,
        predictedPrice: Number(p.predicted_price),
        actualPrice: Number(p.actual_price),
        accuracy: Math.max(0, 100 - (Number(p.mape) || 0)),
        error: Number(p.mape) || 0,
        date: p.predicted_at,
        signal: p.signal,
        confidence: Number(p.confidence) || 0,
      }));

      const { data: latestPred } = await supabase
        .from("predictions")
        .select("symbol, predicted_price, actual_price, mape, predicted_at")
        .not("actual_price", "is", null)
        .order("predicted_at", { ascending: false })
        .limit(1)
        .single();

      const aiVsMarket = latestPred ? {
        symbol: latestPred.symbol,
        predicted: Number(latestPred.predicted_price),
        actual: Number(latestPred.actual_price),
        accuracy: Math.max(0, 100 - (Number(latestPred.mape) || 0)),
        date: latestPred.predicted_at,
      } : null;

      return json({
        totalPredictions: totalPredictions || 0,
        evaluatedPredictions: evaluatedCount || 0,
        avgError,
        overallAccuracy: Math.max(0, 100 - avgError),
        leaderboard,
        dailyResults,
        aiVsMarket,
      });
    }

    // ─── ACTION: auto_evaluate (called by cron) ───
    if (action === "auto_evaluate") {
      const oneDayAgo = new Date(Date.now() - 86400_000).toISOString();
      const { data: openPreds } = await supabase
        .from("predictions")
        .select("id, symbol, predicted_price, predicted_at, model_breakdown")
        .is("actual_price", null)
        .lt("predicted_at", oneDayAgo)
        .order("predicted_at", { ascending: true })
        .limit(100);

      if (!openPreds || openPreds.length === 0) {
        return json({ message: "No predictions to evaluate" });
      }

      const symbols = [...new Set(openPreds.map((p: any) => p.symbol))];
      let totalUpdated = 0;

      for (const sym of symbols) {
        try {
          const stockResp = await fetch(`${supabaseUrl}/functions/v1/stock-data`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${Deno.env.get("SUPABASE_ANON_KEY")}`,
            },
            body: JSON.stringify({ action: "quotes", symbols: [sym] }),
          });

          if (!stockResp.ok) continue;
          const stockData = await stockResp.json();
          const currentPrice = stockData?.stocks?.[sym]?.cmp;
          if (!currentPrice) continue;

          const symPreds = openPreds.filter((p: any) => p.symbol === sym);
          for (const pred of symPreds) {
            const mae = Math.abs(pred.predicted_price - currentPrice);
            const mape = (mae / currentPrice) * 100;

            await supabase.from("predictions").update({
              actual_price: currentPrice,
              actual_recorded_at: new Date().toISOString(),
              mae, mape,
            }).eq("id", pred.id);

            // Update model weights with exponential decay
            if (pred.model_breakdown && typeof pred.model_breakdown === "object") {
              for (const [modelName, modelPred] of Object.entries(pred.model_breakdown as Record<string, any>)) {
                if (!modelPred?.predictedPrice) continue;
                const modelError = Math.abs(modelPred.predictedPrice - currentPrice) / currentPrice * 100;

                const { data: existing } = await supabase
                  .from("model_weights")
                  .select("*")
                  .eq("symbol", sym)
                  .eq("model_name", modelName)
                  .single();

                if (existing) {
                  const decayedError = existing.cumulative_error * DECAY_FACTOR + modelError;
                  const newCount = existing.prediction_count + 1;
                  const avgError = decayedError / (1 + (newCount - 1) * (1 - DECAY_FACTOR));
                  await supabase.from("model_weights").update({
                    cumulative_error: decayedError,
                    prediction_count: newCount,
                    weight: 1 / (1 + avgError),
                    last_updated: new Date().toISOString(),
                  }).eq("id", existing.id);
                } else {
                  await supabase.from("model_weights").insert({
                    symbol: sym, model_name: modelName,
                    weight: 1 / (1 + modelError),
                    cumulative_error: modelError,
                    prediction_count: 1,
                  });
                }
              }

              // Normalize
              const { data: allW } = await supabase.from("model_weights").select("*").eq("symbol", sym);
              if (allW && allW.length > 0) {
                const total = allW.reduce((s: number, w: any) => s + w.weight, 0);
                if (total > 0) {
                  for (const w of allW) {
                    await supabase.from("model_weights").update({ weight: w.weight / total }).eq("id", w.id);
                  }
                }
              }
            }

            totalUpdated++;
          }

          await recalcMetrics(supabase, sym);
        } catch (err) {
          console.error(`Failed to evaluate ${sym}:`, err);
        }
      }

      return json({ evaluated: totalUpdated, symbols: symbols.length });
    }

    return json({ error: "Invalid action. Use 'update_actuals', 'get_metrics', 'dashboard', or 'auto_evaluate'" }, 400);
  } catch (e) {
    console.error("prediction-learn error:", e);
    return json({ error: e instanceof Error ? e.message : "Unknown error" }, 500);
  }
});

function json(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function recalcMetrics(supabase: any, symbol: string) {
  const { data: resolved } = await supabase
    .from("predictions")
    .select("mae, mape")
    .eq("symbol", symbol)
    .not("actual_price", "is", null)
    .order("predicted_at", { ascending: false })
    .limit(50);

  if (!resolved || resolved.length === 0) return;

  const maes = resolved.filter((p: any) => p.mae != null).map((p: any) => Number(p.mae));
  const mapes = resolved.filter((p: any) => p.mape != null).map((p: any) => Number(p.mape));
  const avgMae = maes.reduce((a: number, b: number) => a + b, 0) / maes.length;
  const avgRmse = Math.sqrt(maes.reduce((a: number, b: number) => a + b * b, 0) / maes.length);
  const avgMape = mapes.length > 0 ? mapes.reduce((a: number, b: number) => a + b, 0) / mapes.length : 0;

  const { data: weights } = await supabase
    .from("model_weights")
    .select("model_name, weight")
    .eq("symbol", symbol)
    .order("weight", { ascending: false });

  await supabase.from("prediction_metrics").insert({
    symbol,
    period: "rolling",
    avg_mae: avgMae,
    avg_rmse: avgRmse,
    avg_mape: avgMape,
    best_model: weights?.[0]?.model_name || "unknown",
    worst_model: weights?.[weights.length - 1]?.model_name || "unknown",
    total_predictions: resolved.length,
  });
}

function calcPeriodAccuracy(preds: any[], now: number) {
  const periods = [
    { label: "7d", ms: 7 * 86400_000 },
    { label: "30d", ms: 30 * 86400_000 },
    { label: "90d", ms: 90 * 86400_000 },
    { label: "180d", ms: 180 * 86400_000 },
  ];
  const result: Record<string, number | null> = {};
  for (const { label, ms } of periods) {
    const filtered = preds.filter((p: any) => now - new Date(p.predicted_at).getTime() <= ms);
    if (filtered.length === 0) { result[label] = null; continue; }
    const avgMape = filtered.reduce((s: number, p: any) => s + (Number(p.mape) || 0), 0) / filtered.length;
    result[label] = Math.max(0, Math.round((100 - avgMape) * 100) / 100);
  }
  return result;
}
