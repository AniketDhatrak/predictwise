import { useState, useMemo } from "react";
import { Wifi, WifiOff } from "lucide-react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import StockCard from "@/components/StockCard";
import SectorHeatmap from "@/components/SectorHeatmap";
import SentimentBadge from "@/components/SentimentBadge";
import AIMarketSummary from "@/components/AIMarketSummary";
import AIChatPanel from "@/components/AIChatPanel";
import { topPicks, marketSentiment, niftyValue, niftyChange, sensexValue, sensexChange } from "@/data/mockData";
import { useLiveQuotes } from "@/hooks/useLiveStockData";

const filters = ["All", "IT", "Banking", "Energy", "Telecom", "Infra"];

const Dashboard = () => {
  const [activeFilter, setActiveFilter] = useState("All");

  const stockSymbols = useMemo(() => topPicks.map((s) => s.symbol), []);
  const { data: liveData, isError: isLiveError } = useLiveQuotes(stockSymbols);

  const isLive = !!liveData && !isLiveError;

  // Merge live data into mock stocks
  const enrichedPicks = useMemo(() => {
    if (!liveData?.stocks) return topPicks;
    return topPicks.map((stock) => {
      const live = liveData.stocks[stock.symbol];
      if (!live) return stock;
      return { ...stock, cmp: live.cmp, change: live.change, changePct: live.changePct };
    });
  }, [liveData]);

  const liveNifty = liveData?.indices?.nifty;
  const liveSensex = liveData?.indices?.sensex;

  const nVal = liveNifty?.value ?? niftyValue;
  const nChg = liveNifty?.changePct ?? niftyChange;
  const sVal = liveSensex?.value ?? sensexValue;
  const sChg = liveSensex?.changePct ?? sensexChange;

  const filtered =
    activeFilter === "All" ? enrichedPicks : enrichedPicks.filter((s) => s.sector === activeFilter);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />

      <div className="container py-8">
        {/* Live indicator */}
        <div className="mb-4 flex items-center gap-2">
          {isLive ? (
            <span className="flex items-center gap-1.5 rounded-full bg-bullish/10 px-3 py-1 text-xs font-medium text-bullish">
              <Wifi className="h-3 w-3" />
              Live Data (Yahoo Finance)
            </span>
          ) : (
            <span className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
              <WifiOff className="h-3 w-3" />
              {isLiveError ? "Live data unavailable — using mock" : "Loading live data..."}
            </span>
          )}
        </div>

        {/* Market overview */}
        <div className="mb-8 grid gap-4 sm:grid-cols-3">
          <div className="glass-card rounded-xl p-5">
            <p className="text-xs font-medium text-muted-foreground">Market Sentiment</p>
            <div className="mt-2">
              <SentimentBadge sentiment={marketSentiment} size="md" />
            </div>
          </div>
          <div className="glass-card rounded-xl p-5">
            <p className="text-xs font-medium text-muted-foreground">NIFTY 50</p>
            <p className="mt-1 text-2xl font-bold font-mono">{nVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
            <p className={`text-sm font-semibold ${nChg >= 0 ? "text-bullish" : "text-bearish"}`}>
              {nChg >= 0 ? "+" : ""}{nChg.toFixed(2)}%
            </p>
          </div>
          <div className="glass-card rounded-xl p-5">
            <p className="text-xs font-medium text-muted-foreground">SENSEX</p>
            <p className="mt-1 text-2xl font-bold font-mono">{sVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
            <p className={`text-sm font-semibold ${sChg >= 0 ? "text-bullish" : "text-bearish"}`}>
              {sChg >= 0 ? "+" : ""}{sChg.toFixed(2)}%
            </p>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-[1fr_320px]" />
          <div>
            <div className="mb-6 flex flex-wrap items-center gap-2">
              <h2 className="mr-4 text-xl font-bold">AI Recommended Stocks</h2>
              {filters.map((f) => (
                <button
                  key={f}
                  onClick={() => setActiveFilter(f)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeFilter === f
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {filtered.map((stock) => (
                <StockCard key={stock.id} stock={stock} />
              ))}
              {filtered.length === 0 && (
                <p className="col-span-2 py-12 text-center text-muted-foreground">
                  No stocks found in this sector.
                </p>
              )}
            </div>
          </div>
          <aside className="space-y-6">
            <AIMarketSummary />
            <SectorHeatmap />
          </aside>
        </div>
      </div>
      <AIChatPanel />
    </div>
  );
};

export default Dashboard;
