import { useState } from "react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import StockCard from "@/components/StockCard";
import SectorHeatmap from "@/components/SectorHeatmap";
import SentimentBadge from "@/components/SentimentBadge";
import AIMarketSummary from "@/components/AIMarketSummary";
import AIChatPanel from "@/components/AIChatPanel";
import { topPicks, marketSentiment, niftyValue, niftyChange, sensexValue, sensexChange } from "@/data/mockData";

const filters = ["All", "IT", "Banking", "Energy", "Telecom", "Infra"];

const Dashboard = () => {
  const [activeFilter, setActiveFilter] = useState("All");
  const filtered = activeFilter === "All" ? topPicks : topPicks.filter(s => s.sector === activeFilter);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />

      <div className="container py-8">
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
            <p className="mt-1 text-2xl font-bold font-mono">{niftyValue.toLocaleString("en-IN")}</p>
            <p className="text-sm font-semibold text-bullish">+{niftyChange}%</p>
          </div>
          <div className="glass-card rounded-xl p-5">
            <p className="text-xs font-medium text-muted-foreground">SENSEX</p>
            <p className="mt-1 text-2xl font-bold font-mono">{sensexValue.toLocaleString("en-IN")}</p>
            <p className="text-sm font-semibold text-bullish">+{sensexChange}%</p>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
          <div>
            <div className="mb-6 flex flex-wrap items-center gap-2">
              <h2 className="mr-4 text-xl font-bold">AI Recommended Stocks</h2>
              {filters.map(f => (
                <button
                  key={f}
                  onClick={() => setActiveFilter(f)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeFilter === f ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {filtered.map(stock => (
                <StockCard key={stock.id} stock={stock} />
              ))}
              {filtered.length === 0 && (
                <p className="col-span-2 py-12 text-center text-muted-foreground">No stocks found in this sector.</p>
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
