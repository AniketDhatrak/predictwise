import { Brain, Activity, BarChart3, TrendingUp, Eye, Gauge, Cpu, LineChart, Layers } from "lucide-react";
import type { StockPrediction } from "@/hooks/useStockPrediction";

const MODEL_META: Record<string, { label: string; icon: typeof Brain; color: string; desc: string }> = {
  technical_momentum: { label: "Technical Momentum", icon: Activity, color: "text-chart-1", desc: "RSI, MACD, EMA crossovers" },
  fundamental_value: { label: "Fundamental Value", icon: BarChart3, color: "text-chart-2", desc: "DCF, ROE, growth metrics" },
  statistical_mean_reversion: { label: "Mean Reversion", icon: TrendingUp, color: "text-chart-3", desc: "Z-score, Bollinger deviation" },
  sentiment_driven: { label: "Sentiment Analysis", icon: Eye, color: "text-chart-4", desc: "News sentiment, volume psychology" },
  pattern_recognition: { label: "Pattern Recognition", icon: Gauge, color: "text-chart-5", desc: "Chart patterns, Fibonacci, S/R" },
  lstm_time_series: { label: "LSTM Neural Net", icon: Cpu, color: "text-primary", desc: "Sequential temporal forecasting" },
  prophet_forecast: { label: "Prophet Forecast", icon: LineChart, color: "text-bullish", desc: "Trend + seasonality decomposition" },
  ml_gradient_boost: { label: "ML Gradient Boost", icon: Layers, color: "text-neutral", desc: "XGBoost multi-feature regression" },
};

const REGIME_LABELS: Record<string, { label: string; className: string }> = {
  trending_up: { label: "📈 Trending Up", className: "text-bullish bg-bullish/10" },
  trending_down: { label: "📉 Trending Down", className: "text-bearish bg-bearish/10" },
  high_volatility: { label: "⚡ High Volatility", className: "text-neutral bg-neutral/10" },
  sideways: { label: "↔️ Sideways", className: "text-muted-foreground bg-muted" },
  unknown: { label: "❓ Unknown", className: "text-muted-foreground bg-muted" },
};

interface EnsembleBreakdownProps {
  prediction: StockPrediction;
  currentPrice: number;
}

const EnsembleBreakdown = ({ prediction, currentPrice }: EnsembleBreakdownProps) => {
  const { modelBreakdown, ensembleWeights, marketRegime } = prediction;

  if (!modelBreakdown) return null;

  const regime = REGIME_LABELS[marketRegime || "unknown"] || REGIME_LABELS.unknown;

  const modelPrices = Object.values(modelBreakdown).map((m) => m.predictedPrice);
  const mean = modelPrices.reduce((a, b) => a + b, 0) / modelPrices.length;
  const variance = modelPrices.reduce((a, p) => a + (p - mean) ** 2, 0) / modelPrices.length;
  const agreementScore = Math.max(0, 100 - Math.sqrt(variance) / mean * 500);

  // Sort models by weight (highest first)
  const sortedModels = Object.entries(modelBreakdown).sort(([a], [b]) => {
    const wa = ensembleWeights?.[a] ?? 0;
    const wb = ensembleWeights?.[b] ?? 0;
    return wb - wa;
  });

  return (
    <div className="glass-card rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Brain className="h-4 w-4 text-primary" /> Quantitative Indicators &amp; AI Analytical Perspectives
        </h3>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${regime.className}`}>
          {regime.label}
        </span>
      </div>

      {/* Model Count + Agreement */}
      <div className="flex gap-3">
        <div className="flex-1 rounded-lg bg-muted/50 p-3">
          <div className="text-[10px] text-muted-foreground mb-1">Active Models</div>
          <div className="text-lg font-bold font-mono text-primary">{Object.keys(modelBreakdown).length}</div>
        </div>
        <div className="flex-1 rounded-lg bg-muted/50 p-3">
          <div className="flex items-center justify-between text-[10px] mb-1">
            <span className="text-muted-foreground">Agreement</span>
            <span className="font-bold font-mono text-primary">{agreementScore.toFixed(0)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-muted">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${agreementScore}%`,
                background: agreementScore >= 70
                  ? "hsl(var(--bullish))"
                  : agreementScore >= 40
                    ? "hsl(var(--neutral))"
                    : "hsl(var(--bearish))",
              }}
            />
          </div>
        </div>
      </div>

      {/* Per-model predictions */}
      <div className="space-y-2">
        {sortedModels.map(([key, model]) => {
          const meta = MODEL_META[key];
          if (!meta) return null;
          const Icon = meta.icon;
          const weight = ensembleWeights?.[key];
          const pct = ((model.predictedPrice - currentPrice) / currentPrice) * 100;
          const isUp = pct >= 0;

          return (
            <div key={key} className="rounded-lg border border-border/50 p-3">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <Icon className={`h-3.5 w-3.5 ${meta.color}`} />
                  <div>
                    <span className="text-xs font-medium">{meta.label}</span>
                    <p className="text-[9px] text-muted-foreground/60">{meta.desc}</p>
                  </div>
                </div>
                {weight != null && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-mono font-bold text-primary">
                    {(weight * 100).toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold font-mono">
                  ₹{model.predictedPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                </span>
                <span className={`text-xs font-semibold ${isUp ? "text-bullish" : "text-bearish"}`}>
                  {isUp ? "+" : ""}{pct.toFixed(2)}%
                </span>
              </div>
              <div className="mt-1.5 h-1 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary/60 transition-all"
                  style={{ width: `${model.confidence}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Key Factors & Risks */}
      {(prediction as any).keyFactors && (
        <div className="rounded-lg border border-border/50 bg-muted/30 p-3">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Key Factors</p>
          <ul className="space-y-1">
            {(prediction as any).keyFactors.map((f: string, i: number) => (
              <li key={i} className="text-[11px] text-foreground/80 flex items-start gap-1.5">
                <span className="text-bullish mt-0.5">▲</span> {f}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(prediction as any).riskFactors && (
        <div className="rounded-lg border border-border/50 bg-muted/30 p-3">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Risk Factors</p>
          <ul className="space-y-1">
            {(prediction as any).riskFactors.map((f: string, i: number) => (
              <li key={i} className="text-[11px] text-foreground/80 flex items-start gap-1.5">
                <span className="text-bearish mt-0.5">▼</span> {f}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-[9px] text-muted-foreground/60 text-center">
        8-model hybrid ensemble · Weights auto-adjust based on accuracy & regime
      </p>
    </div>
  );
};

export default EnsembleBreakdown;
