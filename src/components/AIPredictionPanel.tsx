import { Brain, TrendingUp, TrendingDown, Target, ArrowUpRight, ArrowDownRight, Loader2 } from "lucide-react";
import type { StockPrediction } from "@/hooks/useStockPrediction";

const signalColors: Record<string, string> = {
  "Strong Buy": "text-bullish bg-bullish/10",
  Buy: "text-bullish bg-bullish/10",
  Hold: "text-neutral bg-neutral/10",
  Sell: "text-bearish bg-bearish/10",
  "Strong Sell": "text-bearish bg-bearish/10",
};

interface AIPredictionPanelProps {
  prediction?: StockPrediction | null;
  isLoading: boolean;
  isError: boolean;
  currentPrice: number;
}

const AIPredictionPanel = ({ prediction, isLoading, isError, currentPrice }: AIPredictionPanelProps) => {
  if (isLoading) {
    return (
      <div className="glass-card rounded-xl p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Brain className="h-4 w-4 text-primary" /> AI Price Prediction
        </h3>
        <div className="flex items-center gap-2 py-8 justify-center text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Analyzing market data & generating predictions...
        </div>
      </div>
    );
  }

  if (isError || !prediction) {
    return (
      <div className="glass-card rounded-xl p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Brain className="h-4 w-4 text-primary" /> AI Price Prediction
        </h3>
        <p className="py-4 text-center text-sm text-muted-foreground">
          {isError ? "Unable to generate prediction at this time." : "Prediction data unavailable."}
        </p>
      </div>
    );
  }

  const pctFromCurrent = ((prediction.predictedPrice - currentPrice) / currentPrice) * 100;
  const isPredBullish = pctFromCurrent >= 0;

  return (
    <div className="glass-card rounded-xl p-5 space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Brain className="h-4 w-4 text-primary" /> AI Prediction
        </h3>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${signalColors[prediction.signal] || "text-muted-foreground bg-muted"}`}>
          {prediction.signal}
        </span>
      </div>

      {/* Today's Prediction */}
      <div className="rounded-lg bg-muted/50 p-4 space-y-3">
        <p className="text-xs font-medium text-muted-foreground">Today's Estimate</p>
        <div className="flex items-end justify-between">
          <div>
            <p className="text-2xl font-bold font-mono">
              ₹{prediction.predictedPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
            </p>
            <p className={`flex items-center gap-1 text-sm font-semibold ${isPredBullish ? "text-bullish" : "text-bearish"}`}>
              {isPredBullish ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
              {isPredBullish ? "+" : ""}{pctFromCurrent.toFixed(2)}% from CMP
            </p>
          </div>
          <div className="text-right space-y-1">
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <TrendingUp className="h-3 w-3 text-bullish" /> High: <span className="font-mono font-semibold text-bullish">₹{prediction.predictedHigh.toLocaleString("en-IN")}</span>
            </p>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <TrendingDown className="h-3 w-3 text-bearish" /> Low: <span className="font-mono font-semibold text-bearish">₹{prediction.predictedLow.toLocaleString("en-IN")}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Forward Targets */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "1 Week", val: prediction.predicted1W },
          { label: "1 Month", val: prediction.predicted1M },
          { label: "3 Months", val: prediction.predicted3M },
        ].map(({ label, val }) => {
          const pct = ((val - currentPrice) / currentPrice) * 100;
          const up = pct >= 0;
          return (
            <div key={label} className="rounded-lg bg-muted/50 p-3 text-center">
              <p className="text-[10px] text-muted-foreground">{label}</p>
              <p className="mt-1 text-sm font-bold font-mono">
                ₹{val.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
              </p>
              <p className={`text-[10px] font-semibold ${up ? "text-bullish" : "text-bearish"}`}>
                {up ? "+" : ""}{pct.toFixed(1)}%
              </p>
            </div>
          );
        })}
      </div>

      {/* Confidence */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1 text-muted-foreground">
            <Target className="h-3 w-3" /> Confidence Level
          </span>
          <span className="font-bold font-mono text-primary">{prediction.confidence}%</span>
        </div>
        <div className="h-2 rounded-full bg-muted">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${prediction.confidence}%`,
              background: prediction.confidence >= 70
                ? "hsl(var(--bullish))"
                : prediction.confidence >= 50
                ? "hsl(var(--neutral))"
                : "hsl(var(--bearish))",
            }}
          />
        </div>
      </div>

      {/* Reasoning */}
      <div className="rounded-lg border border-border/50 bg-muted/30 p-3">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">AI Reasoning</p>
        <p className="text-xs leading-relaxed text-foreground/80">{prediction.reasoning}</p>
      </div>

      <p className="text-[9px] text-muted-foreground/60 text-center">
        AI predictions are for informational purposes only. Not financial advice.
      </p>
    </div>
  );
};

export default AIPredictionPanel;
