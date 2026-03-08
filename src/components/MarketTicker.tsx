import { TrendingUp, TrendingDown } from "lucide-react";
import { niftyValue, niftyChange, sensexValue, sensexChange, sectors, allStocks } from "@/data/mockData";
import { useLiveQuotes } from "@/hooks/useLiveStockData";
import { useMemo } from "react";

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
  const symbols = useMemo(() => allStocks.map((s) => s.symbol), []);
  const { data: liveData } = useLiveQuotes(symbols);

  const items = useMemo(() => {
    const liveNifty = liveData?.indices?.nifty;
    const liveSensex = liveData?.indices?.sensex;

    const nVal = liveNifty?.value ?? niftyValue;
    const nChg = liveNifty?.changePct ?? niftyChange;
    const sVal = liveSensex?.value ?? sensexValue;
    const sChg = liveSensex?.changePct ?? sensexChange;

    // Build top movers from live data if available
    const sectorItems = sectors.slice(0, 6).map((s) => {
      return { label: s.name, value: "", change: s.change };
    });

    // Add top gainers/losers from live stock data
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

    return [
      { label: "NIFTY 50", value: nVal.toLocaleString("en-IN", { maximumFractionDigits: 2 }), change: nChg },
      { label: "SENSEX", value: sVal.toLocaleString("en-IN", { maximumFractionDigits: 2 }), change: sChg },
      ...stockItems,
      ...sectorItems,
    ];
  }, [liveData]);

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
