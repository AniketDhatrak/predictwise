import { Target, TrendingDown, TrendingUp, BarChart3 } from "lucide-react";
import { usePredictionMetrics } from "@/hooks/useStockPrediction";

interface PredictionAccuracyPanelProps {
  symbol: string;
}

const PredictionAccuracyPanel = ({ symbol }: PredictionAccuracyPanelProps) => {
  const { data, isLoading } = usePredictionMetrics(symbol);

  if (isLoading || !data?.metrics) return null;

  const { metrics, weights } = data;

  return (
    <div className="glass-card rounded-xl p-5 space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <Target className="h-4 w-4 text-primary" /> Prediction Accuracy
      </h3>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-lg bg-muted/50 p-3 text-center">
          <p className="text-[10px] text-muted-foreground">MAE</p>
          <p className="mt-1 text-sm font-bold font-mono">₹{metrics.avg_mae?.toFixed(2) || "—"}</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-3 text-center">
          <p className="text-[10px] text-muted-foreground">RMSE</p>
          <p className="mt-1 text-sm font-bold font-mono">₹{metrics.avg_rmse?.toFixed(2) || "—"}</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-3 text-center">
          <p className="text-[10px] text-muted-foreground">MAPE</p>
          <p className="mt-1 text-sm font-bold font-mono">{metrics.avg_mape?.toFixed(2) || "—"}%</p>
        </div>
      </div>

      {metrics.best_model && (
        <div className="flex items-center justify-between rounded-lg border border-border/50 p-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-3.5 w-3.5 text-bullish" />
            <span className="text-xs text-muted-foreground">Best Model</span>
          </div>
          <span className="text-xs font-bold text-bullish capitalize">
            {metrics.best_model.replace(/_/g, " ")}
          </span>
        </div>
      )}

      {metrics.worst_model && metrics.worst_model !== metrics.best_model && (
        <div className="flex items-center justify-between rounded-lg border border-border/50 p-3">
          <div className="flex items-center gap-2">
            <TrendingDown className="h-3.5 w-3.5 text-bearish" />
            <span className="text-xs text-muted-foreground">Weakest Model</span>
          </div>
          <span className="text-xs font-bold text-bearish capitalize">
            {metrics.worst_model.replace(/_/g, " ")}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <BarChart3 className="h-3 w-3" /> Total Evaluated
        </span>
        <span className="font-mono font-bold">{metrics.total_predictions}</span>
      </div>

      <p className="text-[9px] text-muted-foreground/60 text-center">
        Metrics update as predictions are verified against actual prices
      </p>
    </div>
  );
};

export default PredictionAccuracyPanel;
