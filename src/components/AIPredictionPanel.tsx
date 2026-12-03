import { Brain, TrendingUp, TrendingDown, Target, ArrowUpRight, ArrowDownRight, Loader2, Info, ShieldAlert, Lightbulb, BarChart3 } from "lucide-react";
import type { StockPrediction } from "@/hooks/useStockPrediction";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";

const signalColors: Record<string, string> = {
  "Strong Buy": "text-bullish bg-bullish/10 border-bullish/20",
  Buy: "text-bullish bg-bullish/10 border-bullish/20",
  Hold: "text-neutral bg-neutral/10 border-neutral/20",
  Sell: "text-bearish bg-bearish/10 border-bearish/20",
  "Strong Sell": "text-bearish bg-bearish/10 border-bearish/20",
};

const regimeLabels: Record<string, { label: string; color: string }> = {
  trending_up: { label: "Trending Up", color: "bg-bullish/10 text-bullish border-bullish/20" },
  trending_down: { label: "Trending Down", color: "bg-bearish/10 text-bearish border-bearish/20" },
  high_volatility: { label: "High Volatility", color: "bg-amber-500/10 text-amber-600 border-amber-500/20" },
  sideways: { label: "Sideways", color: "bg-muted text-muted-foreground border-border" },
  unknown: { label: "Analyzing", color: "bg-muted text-muted-foreground border-border" },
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
  const regime = regimeLabels[prediction.marketRegime || "unknown"] || regimeLabels.unknown;

  return (
    <div className="glass-card rounded-xl p-5 space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Brain className="h-4 w-4 text-primary" /> AI Prediction
        </h3>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className={`text-[10px] ${regime.color}`}>
            {regime.label}
          </Badge>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${signalColors[prediction.signal] || "text-muted-foreground bg-muted"}`}>
            {prediction.signal}
          </span>
        </div>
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

      {/* Confidence with tooltip */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="flex items-center gap-1 text-muted-foreground cursor-help">
                  <Target className="h-3 w-3" /> Confidence Level
                  <Info className="h-3 w-3 text-muted-foreground/50" />
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-[260px] text-xs space-y-1.5 p-3">
                <p className="font-semibold text-foreground">Confidence Breakdown</p>
                <p className="text-muted-foreground">Calibrated using:</p>
                <ul className="space-y-0.5 text-muted-foreground">
                  <li>• Quantitative technical &amp; AI perspective alignment</li>
                  <li>• Realized OHLCV market volatility (Wilder ATR)</li>
                  <li>• Out-of-sample walk-forward error (MAPE)</li>
                  <li>• Marked EXPERIMENTAL until N ≥ 30 resolved outcomes</li>
                </ul>
                <p className="text-muted-foreground/70 text-[10px] pt-1 border-t border-border/40">
                  Qualitative AI confidence is never substituted for statistical trade probability.
                </p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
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
        {prediction.confidence < 50 && (
          <p className="text-[10px] font-medium text-bearish">
            ⚠ Low Confidence — treat prediction with caution
          </p>
        )}
      </div>

      {/* Reasoning */}
      <div className="rounded-lg border border-border/50 bg-muted/30 p-3">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">AI Reasoning</p>
        <p className="text-xs leading-relaxed text-foreground/80">{prediction.reasoning}</p>
      </div>

      {/* Key Factors — "Why this prediction?" */}
      {prediction.keyFactors && prediction.keyFactors.length > 0 && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
            <Lightbulb className="h-3 w-3" /> Why This Prediction?
          </p>
          <ul className="space-y-1">
            {prediction.keyFactors.map((factor, i) => (
              <li key={i} className="flex items-start gap-1.5 text-xs text-foreground/80">
                <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                {factor}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Risk Factors */}
      {prediction.riskFactors && prediction.riskFactors.length > 0 && (
        <div className="rounded-lg border border-bearish/20 bg-bearish/5 p-3 space-y-2">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-bearish">
            <ShieldAlert className="h-3 w-3" /> Risk Factors
          </p>
          <ul className="space-y-1">
            {prediction.riskFactors.map((risk, i) => (
              <li key={i} className="flex items-start gap-1.5 text-xs text-foreground/80">
                <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-bearish shrink-0" />
                {risk}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Model Agreement */}
      {prediction.modelBreakdown && (
        <div className="rounded-lg border border-border/40 bg-muted/20 p-3 space-y-2">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <BarChart3 className="h-3 w-3" /> Model Agreement
          </p>
          {(() => {
            const prices = Object.values(prediction.modelBreakdown).map((m) => m.predictedPrice).filter(Boolean);
            if (prices.length === 0) return null;
            const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
            const std = Math.sqrt(prices.reduce((a, p) => a + (p - avg) ** 2, 0) / prices.length);
            const agreementPct = Math.max(0, Math.min(100, Math.round(100 - (std / avg) * 1000)));
            const bullishCount = prices.filter(p => p > currentPrice).length;
            const bearishCount = prices.filter(p => p < currentPrice).length;
            return (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Consensus</span>
                  <span className={`font-semibold ${agreementPct >= 70 ? "text-bullish" : agreementPct >= 50 ? "text-neutral" : "text-bearish"}`}>
                    {agreementPct}% agreement
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Bullish / Bearish</span>
                  <span className="font-mono">
                    <span className="text-bullish">{bullishCount}</span>
                    {" / "}
                    <span className="text-bearish">{bearishCount}</span>
                    {" of "}{prices.length}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      <p className="text-[9px] text-muted-foreground/60 text-center">
        AI predictions are for informational purposes only. Not financial advice.
      </p>
    </div>
  );
};

export default AIPredictionPanel;
