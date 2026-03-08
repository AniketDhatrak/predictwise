import { Target, TrendingDown, TrendingUp, BarChart3, Clock, CheckCircle2 } from "lucide-react";
import { usePredictionMetrics, type MetricsResponse } from "@/hooks/useStockPrediction";

interface PredictionAccuracyPanelProps {
  symbol: string;
}

const PredictionAccuracyPanel = ({ symbol }: PredictionAccuracyPanelProps) => {
  const { data, isLoading } = usePredictionMetrics(symbol);

  // Show even without metrics — display "building accuracy data" state
  const metrics = data?.metrics;
  const accuracyByPeriod = data?.accuracyByPeriod;
  const recentPreds = data?.recentPredictions;

  return (
    <div className="glass-card rounded-xl p-5 space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <Target className="h-4 w-4 text-primary" /> AI Prediction Accuracy
      </h3>

      {/* Time-period accuracy scores */}
      <div className="rounded-lg bg-muted/50 p-4 space-y-3">
        <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> Accuracy Over Time
        </p>
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "Last 30D", key: "30d" },
            { label: "Last 90D", key: "90d" },
            { label: "Last 6M", key: "180d" },
          ].map(({ label, key }) => {
            const val = accuracyByPeriod?.[key];
            return (
              <div key={key} className="text-center">
                <p className="text-[10px] text-muted-foreground">{label}</p>
                <p className={`mt-1 text-lg font-bold font-mono ${val != null ? (val >= 70 ? "text-bullish" : val >= 50 ? "text-neutral" : "text-bearish") : "text-muted-foreground"}`}>
                  {val != null ? `${val.toFixed(0)}%` : "—"}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Error Metrics */}
      {metrics && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <p className="text-[10px] text-muted-foreground">MAE</p>
            <p className="mt-1 text-sm font-bold font-mono">₹{Number(metrics.avg_mae).toFixed(2)}</p>
          </div>
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <p className="text-[10px] text-muted-foreground">RMSE</p>
            <p className="mt-1 text-sm font-bold font-mono">₹{Number(metrics.avg_rmse).toFixed(2)}</p>
          </div>
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <p className="text-[10px] text-muted-foreground">MAPE</p>
            <p className="mt-1 text-sm font-bold font-mono">{Number(metrics.avg_mape).toFixed(2)}%</p>
          </div>
        </div>
      )}

      {/* Best/Worst model */}
      {metrics?.best_model && (
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-lg border border-border/50 p-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-3.5 w-3.5 text-bullish" />
              <span className="text-xs text-muted-foreground">Best Model</span>
            </div>
            <span className="text-xs font-bold text-bullish capitalize">{metrics.best_model.replace(/_/g, " ")}</span>
          </div>
          {metrics.worst_model && metrics.worst_model !== metrics.best_model && (
            <div className="flex items-center justify-between rounded-lg border border-border/50 p-3">
              <div className="flex items-center gap-2">
                <TrendingDown className="h-3.5 w-3.5 text-bearish" />
                <span className="text-xs text-muted-foreground">Weakest</span>
              </div>
              <span className="text-xs font-bold text-bearish capitalize">{metrics.worst_model.replace(/_/g, " ")}</span>
            </div>
          )}
        </div>
      )}

      {/* Recent prediction results */}
      {recentPreds && recentPreds.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" /> Recent Predictions
          </p>
          <div className="max-h-48 overflow-y-auto space-y-1.5 scrollbar-thin">
            {recentPreds.slice(0, 5).map((p: any, i: number) => {
              const acc = Math.max(0, 100 - (Number(p.mape) || 0));
              return (
                <div key={i} className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2">
                  <div>
                    <p className="text-xs font-mono">
                      <span className="text-muted-foreground">Pred:</span> ₹{Number(p.predicted_price).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                      <span className="mx-1.5 text-muted-foreground">→</span>
                      <span className="text-muted-foreground">Act:</span> ₹{Number(p.actual_price).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground">{new Date(p.predicted_at).toLocaleDateString("en-IN")}</p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${acc >= 95 ? "text-bullish bg-bullish/10" : acc >= 85 ? "text-primary bg-primary/10" : acc >= 70 ? "text-neutral bg-neutral/10" : "text-bearish bg-bearish/10"}`}>
                    {acc.toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!metrics && !isLoading && (
        <div className="rounded-lg border border-dashed border-border/50 p-4 text-center">
          <BarChart3 className="mx-auto h-6 w-6 text-muted-foreground/40 mb-2" />
          <p className="text-xs text-muted-foreground">
            Accuracy data builds over time as predictions are verified against real market prices.
          </p>
        </div>
      )}

      <p className="text-[9px] text-muted-foreground/60 text-center">
        Accuracy auto-updates daily as predictions are compared with actual closing prices
      </p>
    </div>
  );
};

export default PredictionAccuracyPanel;
