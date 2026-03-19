import { Target, AlertCircle, Info } from "lucide-react";
import type { StockPrediction } from "@/hooks/useStockPrediction";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface PredictionInsightCardsProps {
  prediction?: StockPrediction | null;
  isLoading: boolean;
  currentPrice: number;
  isMarketClosed: boolean;
  nextSessionLabel?: string;
}

const PredictionInsightCards = ({
  prediction,
  isLoading,
  isMarketClosed,
  nextSessionLabel,
}: PredictionInsightCardsProps) => {
  if (isLoading) {
    return (
      <div className="space-y-3">
        {isMarketClosed && nextSessionLabel && (
          <div className="flex items-center gap-2 rounded-lg border border-neutral/30 bg-neutral/10 px-4 py-2 text-xs font-medium text-neutral">
            <AlertCircle className="h-3.5 w-3.5" />
            Market Closed – Prediction shown for {nextSessionLabel}
          </div>
        )}
        <div className="flex gap-3">
          <div className="glass-card animate-pulse rounded-xl p-4 w-44">
            <div className="h-3 w-16 rounded bg-muted mb-3" />
            <div className="h-6 w-24 rounded bg-muted" />
          </div>
          <div className="glass-card animate-pulse rounded-xl p-4 w-44">
            <div className="h-3 w-16 rounded bg-muted mb-3" />
            <div className="h-6 w-24 rounded bg-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (!prediction) return null;

  const conf = prediction.confidence;
  const color = conf >= 70 ? "text-bullish" : conf >= 50 ? "text-neutral" : "text-bearish";
  const bgColor = conf >= 70
    ? "bg-bullish/5 border-bullish/20"
    : conf >= 50
    ? "bg-neutral/5 border-neutral/20"
    : "bg-bearish/5 border-bearish/20";
  const iconBg = conf >= 70 ? "bg-bullish/10" : conf >= 50 ? "bg-neutral/10" : "bg-bearish/10";

  // Signal card
  const signalColor = prediction.signal?.includes("Buy") ? "text-bullish" : prediction.signal?.includes("Sell") ? "text-bearish" : "text-neutral";
  const signalBg = prediction.signal?.includes("Buy") ? "bg-bullish/5 border-bullish/20" : prediction.signal?.includes("Sell") ? "bg-bearish/5 border-bearish/20" : "bg-neutral/5 border-neutral/20";

  return (
    <div className="space-y-3">
      {isMarketClosed && nextSessionLabel && (
        <div className="flex items-center gap-2 rounded-lg border border-neutral/30 bg-neutral/10 px-4 py-2 text-xs font-medium text-neutral">
          <AlertCircle className="h-3.5 w-3.5" />
          Market Closed – Prediction shown for {nextSessionLabel}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {/* Confidence Score */}
        <div className={`rounded-xl border p-4 transition-all hover:shadow-md ${bgColor}`}>
          <div className="flex items-center gap-2 mb-3">
            <div className={`flex h-7 w-7 items-center justify-center rounded-lg ${iconBg}`}>
              <Target className={`h-3.5 w-3.5 ${color}`} />
            </div>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground cursor-help">
                    Confidence Score <Info className="h-2.5 w-2.5 text-muted-foreground/50" />
                  </p>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-[220px] text-[11px] p-2.5">
                  <p>Based on model agreement, market volatility, historical accuracy, and ATR uncertainty. Capped at 82%.</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className={`text-xl font-bold font-mono ${color}`}>{conf}%</p>
          <div className="mt-2 h-1.5 rounded-full bg-muted w-24">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${conf}%`,
                background:
                  conf >= 70
                    ? "hsl(var(--bullish))"
                    : conf >= 50
                    ? "hsl(var(--neutral))"
                    : "hsl(var(--bearish))",
              }}
            />
          </div>
          {conf < 50 && (
            <p className="mt-2 text-[10px] font-medium text-bearish">
              ⚠ Low Confidence
            </p>
          )}
        </div>

        {/* Signal */}
        {prediction.signal && (
          <div className={`rounded-xl border p-4 transition-all hover:shadow-md ${signalBg}`}>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">
              AI Signal
            </p>
            <p className={`text-xl font-bold ${signalColor}`}>{prediction.signal}</p>
            {prediction.marketRegime && (
              <p className="mt-2 text-[10px] text-muted-foreground">
                Regime: {prediction.marketRegime.replace("_", " ").replace(/\b\w/g, c => c.toUpperCase())}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default PredictionInsightCards;
