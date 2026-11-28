import { Activity, WifiOff } from "lucide-react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import SectorHeatmap from "@/components/SectorHeatmap";
import SentimentBadge from "@/components/SentimentBadge";
import { useMarketData } from "@/hooks/useMarketData";

const Dashboard = () => {
  const { isLive, isError, niftyValue, niftyChange, sensexValue, sensexChange, sentiment } = useMarketData();
  const feedLabel = isLive ? "External market data · delay unknown" : isError ? "Market data unavailable" : "Loading market data";

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />
      <main className="container space-y-6 px-4 py-6 sm:space-y-8 sm:py-8">
        <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
          {isLive ? <Activity className="h-3.5 w-3.5 text-neutral" /> : <WifiOff className="h-3.5 w-3.5 text-neutral" />}
          {feedLabel}
        </div>

        <section className="grid gap-3 sm:grid-cols-3 sm:gap-4" aria-label="Market overview">
          <div className="glass-card rounded-lg p-4 sm:p-5">
            <p className="text-xs font-medium text-muted-foreground">Market tone</p>
            <div className="mt-2">{isLive ? <SentimentBadge sentiment={sentiment} size="md" /> : <p className="text-sm text-muted-foreground">Unavailable</p>}</div>
          </div>
          <IndexTile label="NIFTY 50" value={niftyValue} change={niftyChange} />
          <IndexTile label="SENSEX" value={sensexValue} change={sensexChange} />
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section aria-labelledby="intraday-shortlist-title">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 id="intraday-shortlist-title" className="text-lg font-bold sm:text-xl">Intraday BUY / SHORT shortlist</h1>
                <p className="mt-1 text-xs text-muted-foreground">Maximum three setups per direction; fewer when evidence is weak.</p>
              </div>
              <span className="rounded-full border border-neutral/30 bg-neutral/5 px-2.5 py-1 text-[10px] font-semibold text-neutral">NO TRADE</span>
            </div>
            <div className="space-y-2 border-y border-border/50 py-5" role="status">
              <p className="text-sm font-semibold">INSUFFICIENT DATA / NO TRADE</p>
              <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                No authorized 1-minute or 5-minute NSE candle provider was selected. Current quotes use a feed with unknown delay, so confirmed entries, probabilities, and ranked setups are withheld rather than estimated.
              </p>
            </div>
          </section>

          <aside className="space-y-5">
            <section className="glass-card rounded-lg p-4 sm:p-5" aria-labelledby="opportunities-title">
              <h2 id="opportunities-title" className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Smart opportunities</h2>
              <p className="mt-3 text-sm text-muted-foreground">
                No candidates are published without verified fundamentals, liquidity data, and validated outcomes.
              </p>
            </section>
            <SectorHeatmap />
          </aside>
        </div>
      </main>
    </div>
  );
};

function IndexTile({ label, value, change }: { label: string; value: number; change: number }) {
  return (
    <div className="glass-card rounded-lg p-4 sm:p-5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {value > 0 ? (
        <>
          <p className="mt-2 font-mono text-xl font-bold sm:text-2xl">{value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
          <p className={`mt-1 text-sm font-semibold ${change >= 0 ? "text-bullish" : "text-bearish"}`}>{change >= 0 ? "+" : ""}{change.toFixed(2)}%</p>
        </>
      ) : <p className="mt-2 text-sm text-muted-foreground">Unavailable</p>}
    </div>
  );
}

export default Dashboard;
