import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import type { MarketSentiment } from "@/data/mockData";

const config = {
  Bullish: { icon: TrendingUp, className: "bg-bullish/15 text-bullish border-bullish/30", label: "Bullish" },
  Bearish: { icon: TrendingDown, className: "bg-bearish/15 text-bearish border-bearish/30", label: "Bearish" },
  Neutral: { icon: Minus, className: "bg-neutral/15 text-neutral border-neutral/30", label: "Neutral" },
};

const SentimentBadge = ({ sentiment, size = "md" }: { sentiment: MarketSentiment; size?: "sm" | "md" | "lg" }) => {
  const c = config[sentiment];
  const Icon = c.icon;
  const sizes = { sm: "px-2 py-1 text-xs", md: "px-3 py-1.5 text-sm", lg: "px-4 py-2 text-base" };

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${c.className} ${sizes[size]}`}>
      <Icon className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} />
      {c.label}
    </span>
  );
};

export default SentimentBadge;
