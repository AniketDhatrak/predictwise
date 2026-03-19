import { Target, AlertCircle } from "lucide-react";
import type { StockPrediction } from "@/hooks/useStockPrediction";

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
        <div className="glass-card animate-pulse rounded-xl p-4 max-w-xs">
          <div className="h-3 w-16 rounded bg-muted mb-3" />
          <div className="h-6 w-24 rounded bg-muted" />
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

  return (
    <div className="space-y-3">
      {isMarketClosed && nextSessionLabel && (
        <div className="flex items-center gap-2 rounded-lg border border-neutral/30 bg-neutral/10 px-4 py-2 text-xs font-medium text-neutral">
          <AlertCircle className="h-3.5 w-3.5" />
          Market Closed – Prediction shown for {nextSessionLabel}
        </div>
      )}
      <div className="max-w-xs">
        <div className={`rounded-xl border p-4 transition-all hover:shadow-md ${bgColor}`}>
          <div className="flex items-center gap-2 mb-3">
            <div className={`flex h-7 w-7 items-center justify-center rounded-lg ${iconBg}`}>
              <Target className={`h-3.5 w-3.5 ${color}`} />
            </div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Confidence Score
            </p>
          </div>
          <p className={`text-xl font-bold font-mono ${color}`}>{conf}%</p>
          <div className="mt-2 h-1.5 rounded-full bg-muted">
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
              ⚠ Low Confidence — treat prediction with caution
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default PredictionInsightCards;
