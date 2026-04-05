import { useState, useMemo } from "react";
import { Wifi, WifiOff, Sparkles, Loader2 } from "lucide-react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import StockCard from "@/components/StockCard";
import SectorHeatmap from "@/components/SectorHeatmap";
import SentimentBadge from "@/components/SentimentBadge";
import AIMarketSummary from "@/components/AIMarketSummary";
import AIChatPanel from "@/components/AIChatPanel";
import SmartOpportunities from "@/components/SmartOpportunities";
import { topPicks } from "@/data/mockData";
import { useMarketData } from "@/hooks/useMarketData";
import { useDynamicTopPicks } from "@/hooks/useAITopPicks";

const filters = ["All", "IT", "Banking", "Energy", "Telecom", "Infra"];

const Dashboard = () => {
  const [activeFilter, setActiveFilter] = useState("All");
  const { isLive, isError, liveData, niftyValue, niftyChange, sensexValue, sensexChange, sentiment } = useMarketData();
  const { picks: aiPicks, marketContext, isLoading: aiLoading, isAIPowered } = useDynamicTopPicks();

  // Use AI picks when available, fall back to static enriched picks
  const enrichedPicks = useMemo(() => {
    if (aiPicks.length > 0) return aiPicks;
    if (!liveData?.stocks) return topPicks;
    return topPicks.map((stock) => {
      const live = liveData.stocks[stock.symbol];
      if (!live) return stock;
      return { ...stock, cmp: live.cmp, change: live.change, changePct: live.changePct };
    });
  }, [liveData, aiPicks]);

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
              {isError ? "Data unavailable" : "Loading..."}
            </span>
          )}
        </div>

        {/* Market overview */}
        <div className="mb-6 grid gap-3 grid-cols-1 sm:mb-8 sm:grid-cols-3 sm:gap-4">
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground sm:text-xs">Market Sentiment</p>
            <div className="mt-2">
              <SentimentBadge sentiment={sentiment} size="md" />
            </div>
          </div>
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground sm:text-xs">NIFTY 50</p>
            {niftyValue > 0 ? (
              <>
                <p className="mt-1 text-xl font-bold font-mono sm:text-2xl">{niftyValue.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
                <p className={`text-xs font-semibold sm:text-sm ${niftyChange >= 0 ? "text-bullish" : "text-bearish"}`}>
                  {niftyChange >= 0 ? "+" : ""}{niftyChange.toFixed(2)}%
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Loading...</p>
            )}
          </div>
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground sm:text-xs">SENSEX</p>
            {sensexValue > 0 ? (
              <>
                <p className="mt-1 text-xl font-bold font-mono sm:text-2xl">{sensexValue.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
                <p className={`text-xs font-semibold sm:text-sm ${sensexChange >= 0 ? "text-bullish" : "text-bearish"}`}>
                  {sensexChange >= 0 ? "+" : ""}{sensexChange.toFixed(2)}%
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Loading...</p>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-2 sm:mb-6">
              <h2 className="mr-2 text-lg font-bold sm:mr-4 sm:text-xl">AI Recommended</h2>
              {aiLoading && (
                <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" /> Analyzing market...
                </span>
              )}
              {isAIPowered && (
                <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-semibold text-primary">
                  <Sparkles className="h-2.5 w-2.5" /> Live AI Picks
                </span>
              )}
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
            {isAIPowered && marketContext && (
              <p className="mb-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-[10px] text-foreground/80 sm:text-xs">
                <Sparkles className="mr-1 inline h-3 w-3 text-primary" />
                {marketContext}
              </p>
            )}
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
            <SmartOpportunities />
            <SectorHeatmap />
          </aside>
        </div>
      </div>
      <AIChatPanel />
    </div>
  );
};

export default Dashboard;
