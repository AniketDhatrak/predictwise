import { TrendingUp, TrendingDown, Brain, Target, AlertCircle } from "lucide-react";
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
  currentPrice,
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
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="glass-card animate-pulse rounded-xl p-4">
              <div className="h-3 w-16 rounded bg-muted mb-3" />
              <div className="h-6 w-24 rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!prediction) return null;

  const pctFromCurrent = ((prediction.predictedPrice - currentPrice) / currentPrice) * 100;
  const isPredBullish = pctFromCurrent >= 0;
  const highPct = ((prediction.predictedHigh - currentPrice) / currentPrice) * 100;
  const lowPct = ((prediction.predictedLow - currentPrice) / currentPrice) * 100;

  const cards = [
    {
      label: "AI Predicted Price",
      value: prediction.predictedPrice,
      pct: pctFromCurrent,
      icon: Brain,
      color: isPredBullish ? "text-bullish" : "text-bearish",
      bgColor: isPredBullish ? "bg-bullish/5 border-bullish/20" : "bg-bearish/5 border-bearish/20",
      iconBg: isPredBullish ? "bg-bullish/10" : "bg-bearish/10",
    },
    {
      label: "Predicted High",
      value: prediction.predictedHigh,
      pct: highPct,
      icon: TrendingUp,
      color: "text-bullish",
      bgColor: "bg-bullish/5 border-bullish/20",
      iconBg: "bg-bullish/10",
    },
    {
      label: "Predicted Low",
      value: prediction.predictedLow,
      pct: lowPct,
      icon: TrendingDown,
      color: "text-bearish",
      bgColor: "bg-bearish/5 border-bearish/20",
      iconBg: "bg-bearish/10",
    },
    {
      label: "Confidence Score",
      value: prediction.confidence,
      pct: null,
      icon: Target,
      color: prediction.confidence >= 70 ? "text-bullish" : prediction.confidence >= 50 ? "text-neutral" : "text-bearish",
      bgColor: prediction.confidence >= 70
        ? "bg-bullish/5 border-bullish/20"
        : prediction.confidence >= 50
        ? "bg-neutral/5 border-neutral/20"
        : "bg-bearish/5 border-bearish/20",
      iconBg: prediction.confidence >= 70 ? "bg-bullish/10" : prediction.confidence >= 50 ? "bg-neutral/10" : "bg-bearish/10",
    },
  ];

  return (
    <div className="space-y-3">
      {isMarketClosed && nextSessionLabel && (
        <div className="flex items-center gap-2 rounded-lg border border-neutral/30 bg-neutral/10 px-4 py-2 text-xs font-medium text-neutral">
          <AlertCircle className="h-3.5 w-3.5" />
          Market Closed – Prediction shown for {nextSessionLabel}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`rounded-xl border p-4 transition-all hover:shadow-md ${card.bgColor}`}
            >
              <div className="flex items-center gap-2 mb-3">
                <div className={`flex h-7 w-7 items-center justify-center rounded-lg ${card.iconBg}`}>
                  <Icon className={`h-3.5 w-3.5 ${card.color}`} />
                </div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {card.label}
                </p>
              </div>
              <p className={`text-xl font-bold font-mono ${card.color}`}>
                {card.pct !== null
                  ? `₹${card.value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
                  : `${card.value}%`}
              </p>
              {card.pct !== null && (
                <p className={`mt-1 text-xs font-semibold ${card.pct >= 0 ? "text-bullish" : "text-bearish"}`}>
                  {card.pct >= 0 ? "+" : ""}{card.pct.toFixed(2)}% from CMP
                </p>
              )}
              {card.pct === null && (
                <div className="mt-2 h-1.5 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${card.value}%`,
                      background:
                        card.value >= 70
                          ? "hsl(var(--bullish))"
                          : card.value >= 50
                          ? "hsl(var(--neutral))"
                          : "hsl(var(--bearish))",
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PredictionInsightCards;
