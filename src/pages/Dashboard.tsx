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

      <div className="container px-4 py-6 sm:py-8">
        {/* Live indicator */}
        <div className="mb-4 flex items-center gap-2">
          {isLive ? (
            <span className="flex items-center gap-1.5 rounded-full bg-bullish/10 px-2.5 py-1 text-[10px] font-medium text-bullish sm:px-3 sm:text-xs">
              <Wifi className="h-3 w-3" />
              Live Data
            </span>
          ) : (
            <span className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[10px] font-medium text-muted-foreground sm:px-3 sm:text-xs">
              <WifiOff className="h-3 w-3" />
              {isLiveError ? "Mock data" : "Loading..."}
            </span>
          )}
        </div>

        {/* Market overview */}
        <div className="mb-6 grid gap-3 grid-cols-1 sm:mb-8 sm:grid-cols-3 sm:gap-4">
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground sm:text-xs">Market Sentiment</p>
            <div className="mt-2">
              <SentimentBadge sentiment={marketSentiment} size="md" />
            </div>
          </div>
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground sm:text-xs">NIFTY 50</p>
            <p className="mt-1 text-xl font-bold font-mono sm:text-2xl">{nVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
            <p className={`text-xs font-semibold sm:text-sm ${nChg >= 0 ? "text-bullish" : "text-bearish"}`}>
              {nChg >= 0 ? "+" : ""}{nChg.toFixed(2)}%
            </p>
          </div>
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground sm:text-xs">SENSEX</p>
            <p className="mt-1 text-xl font-bold font-mono sm:text-2xl">{sVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
            <p className={`text-xs font-semibold sm:text-sm ${sChg >= 0 ? "text-bullish" : "text-bearish"}`}>
              {sChg >= 0 ? "+" : ""}{sChg.toFixed(2)}%
            </p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-2 sm:mb-6">
              <h2 className="mr-2 text-lg font-bold sm:mr-4 sm:text-xl">AI Recommended</h2>
              <div className="flex flex-wrap gap-1.5 sm:gap-2">
                {filters.map((f) => (
                  <button
                    key={f}
                    onClick={() => setActiveFilter(f)}
                    className={`rounded-lg px-2.5 py-1 text-[10px] font-medium transition-colors sm:px-3 sm:py-1.5 sm:text-xs ${
                      activeFilter === f
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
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
          <aside className="space-y-4 sm:space-y-6">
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
