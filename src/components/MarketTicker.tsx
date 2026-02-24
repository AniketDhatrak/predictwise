import { TrendingUp, TrendingDown } from "lucide-react";
import { niftyValue, niftyChange, sensexValue, sensexChange, sectors } from "@/data/mockData";

const TickerItem = ({ label, value, change }: { label: string; value: string; change: number }) => (
  <div className="flex items-center gap-2 whitespace-nowrap px-4">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    <span className="text-sm font-semibold font-mono">{value}</span>
    <span className={`flex items-center gap-0.5 text-xs font-semibold ${change >= 0 ? "text-bullish" : "text-bearish"}`}>
      {change >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {change >= 0 ? "+" : ""}{change.toFixed(2)}%
    </span>
  </div>
);

const MarketTicker = () => {
  const items = [
    { label: "NIFTY 50", value: niftyValue.toLocaleString("en-IN"), change: niftyChange },
    { label: "SENSEX", value: sensexValue.toLocaleString("en-IN"), change: sensexChange },
    ...sectors.slice(0, 6).map(s => ({ label: s.name, value: "", change: s.change })),
  ];

  return (
    <div className="overflow-hidden border-b border-border/50 bg-muted/50">
      <div className="flex animate-ticker py-2">
        {[...items, ...items].map((item, i) => (
          <TickerItem key={i} {...item} />
        ))}
      </div>
    </div>
  );
};

export default MarketTicker;
