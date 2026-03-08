import { BarChart3, TrendingUp, Target, AlertTriangle } from "lucide-react";
import { usePredictionMetrics } from "@/hooks/useStockPrediction";

interface BacktestingPanelProps {
  symbol: string;
}

const BacktestingPanel = ({ symbol }: BacktestingPanelProps) => {
  const { data, isLoading } = usePredictionMetrics(symbol);

  if (isLoading) {
    return (
      <div className="glass-card rounded-xl p-5 animate-pulse">
        <div className="h-4 w-40 bg-muted rounded mb-4" />
        <div className="space-y-3">
          <div className="h-10 bg-muted rounded" />
          <div className="h-10 bg-muted rounded" />
        </div>
      </div>
    );
  }

  const metrics = data?.metrics;
  const predictions = data?.recentPredictions || [];
  const periods = data?.accuracyByPeriod || {};

  if (!metrics && predictions.length === 0) return null;

  const accuracy = metrics ? Math.max(0, 100 - (metrics.avg_mape || 0)) : null;

  return (
    <div className="glass-card rounded-xl p-5 space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <BarChart3 className="h-4 w-4 text-primary" /> Backtesting & Performance
      </h3>

      {/* Metrics Summary */}
      {metrics && (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <p className="text-[10px] text-muted-foreground">MAE</p>
            <p className="text-sm font-bold font-mono text-foreground">₹{Number(metrics.avg_mae).toFixed(2)}</p>
          </div>
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <p className="text-[10px] text-muted-foreground">RMSE</p>
            <p className="text-sm font-bold font-mono text-foreground">₹{Number(metrics.avg_rmse).toFixed(2)}</p>
          </div>
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <p className="text-[10px] text-muted-foreground">Accuracy</p>
            <p className={`text-sm font-bold font-mono ${(accuracy || 0) >= 90 ? 'text-bullish' : (accuracy || 0) >= 75 ? 'text-neutral' : 'text-bearish'}`}>
              {accuracy?.toFixed(1)}%
            </p>
          </div>
        </div>
      )}

      {/* Period Accuracy */}
      {Object.keys(periods).length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Accuracy by Period</p>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(periods).map(([period, acc]) => (
              <div key={period} className="rounded-lg border border-border/50 p-2 text-center">
                <p className="text-[10px] text-muted-foreground">{period}</p>
                <p className={`text-xs font-bold font-mono ${acc != null && acc >= 90 ? 'text-bullish' : acc != null && acc >= 75 ? 'text-neutral' : 'text-bearish'}`}>
                  {acc != null ? `${acc.toFixed(1)}%` : '—'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Best/Worst Model */}
      {metrics && (
        <div className="flex gap-3">
          {metrics.best_model && metrics.best_model !== "unknown" && (
            <div className="flex-1 rounded-lg bg-bullish/5 border border-bullish/20 p-2">
              <div className="flex items-center gap-1 text-[10px] text-bullish mb-0.5">
                <TrendingUp className="h-3 w-3" /> Best Model
              </div>
              <p className="text-xs font-semibold text-foreground capitalize">
                {metrics.best_model.replace(/_/g, ' ')}
              </p>
            </div>
          )}
          {metrics.worst_model && metrics.worst_model !== "unknown" && (
            <div className="flex-1 rounded-lg bg-bearish/5 border border-bearish/20 p-2">
              <div className="flex items-center gap-1 text-[10px] text-bearish mb-0.5">
                <AlertTriangle className="h-3 w-3" /> Weakest Model
              </div>
              <p className="text-xs font-semibold text-foreground capitalize">
                {metrics.worst_model.replace(/_/g, ' ')}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Recent Predictions vs Actual */}
      {predictions.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Recent Predictions vs Actual ({predictions.length})
          </p>
          <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
            {predictions.slice(0, 8).map((p: any, i: number) => {
              const error = Number(p.mape) || 0;
              const isGood = error < 3;
              return (
                <div key={i} className="flex items-center justify-between rounded-md bg-muted/30 px-2.5 py-1.5 text-[11px]">
                  <div className="flex items-center gap-2">
                    <Target className={`h-3 w-3 ${isGood ? 'text-bullish' : 'text-bearish'}`} />
                    <span className="font-mono text-muted-foreground">
                      {new Date(p.predicted_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono">₹{Number(p.predicted_price).toFixed(0)} → ₹{Number(p.actual_price).toFixed(0)}</span>
                    <span className={`font-bold font-mono ${isGood ? 'text-bullish' : 'text-bearish'}`}>
                      {error.toFixed(1)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-[9px] text-muted-foreground/60 text-center">
        Self-learning system · Weights auto-adjust from prediction errors
      </p>
    </div>
  );
};

export default BacktestingPanel;
