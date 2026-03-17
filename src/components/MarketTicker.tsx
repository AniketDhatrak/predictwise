import { TrendingUp, TrendingDown } from "lucide-react";
import { useMarketData } from "@/hooks/useMarketData";

const TickerItem = ({ label, value, change }: { label: string; value: string; change: number }) => (
  <div className="flex items-center gap-2 whitespace-nowrap px-4">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    {value && <span className="text-sm font-semibold font-mono">{value}</span>}
    <span className={`flex items-center gap-0.5 text-xs font-semibold ${change >= 0 ? "text-bullish" : "text-bearish"}`}>
      {change >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {change >= 0 ? "+" : ""}{change.toFixed(2)}%
    </span>
  </div>
);

const MarketTicker = () => {
  const { liveData, niftyValue, niftyChange, sensexValue, sensexChange, sectors } = useMarketData();

  const items = (() => {
    const sectorItems = sectors.slice(0, 6).map((s) => ({
      label: s.name, value: "", change: s.change,
    }));

    const stockItems: { label: string; value: string; change: number }[] = [];
    if (liveData?.stocks) {
      const liveStocks = Object.values(liveData.stocks)
        .filter((s) => s.cmp > 0)
        .sort((a, b) => b.changePct - a.changePct);

      const topGainers = liveStocks.slice(0, 3);
      const topLosers = liveStocks.slice(-3).reverse();

      [...topGainers, ...topLosers].forEach((s) => {
        stockItems.push({
          label: s.symbol.replace(".NS", "").replace(".BS", ""),
          value: `₹${s.cmp.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`,
          change: s.changePct,
        });
      });
    }

    const result = [];
    if (niftyValue > 0) result.push({ label: "NIFTY 50", value: niftyValue.toLocaleString("en-IN", { maximumFractionDigits: 2 }), change: niftyChange });
    if (sensexValue > 0) result.push({ label: "SENSEX", value: sensexValue.toLocaleString("en-IN", { maximumFractionDigits: 2 }), change: sensexChange });
    result.push(...stockItems, ...sectorItems);
    return result;
  })();

  if (items.length === 0) return null;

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
