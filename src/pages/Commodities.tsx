import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import { commodities } from "@/data/mockData";
import { useSimulatedPrices } from "@/hooks/useSimulatedRealTime";

const trendIcon = { Up: TrendingUp, Down: TrendingDown, Flat: Minus };
const trendColor = { Up: "text-bullish", Down: "text-bearish", Flat: "text-muted-foreground" };

const Commodities = () => {
  const liveCommodities = useSimulatedPrices(commodities, 3000);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />
      <div className="container py-8">
        <h1 className="mb-2 text-2xl font-extrabold">Metals & Commodities</h1>
        <p className="mb-8 text-sm text-muted-foreground">Live traded rates for metals and commodities</p>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {liveCommodities.map(c => {
            const TrendIcon = trendIcon[c.trend];
            const isPositive = c.changePct >= 0;
            return (
              <div key={c.id} className="glass-card rounded-xl p-5 transition-all hover:glow-primary hover:border-primary/30">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold">{c.name}</h3>
                    <p className="text-xs text-muted-foreground">{c.symbol} · {c.unit}</p>
                  </div>
                  <TrendIcon className={`h-5 w-5 ${trendColor[c.trend]}`} />
                </div>
                <p className="text-2xl font-bold font-mono">
                  {c.unit.startsWith("₹") ? "₹" : ""}{c.price.toLocaleString("en-IN")}
                </p>
                <div className={`mt-2 flex items-center gap-1 text-sm font-semibold ${isPositive ? "text-bullish" : "text-bearish"}`}>
                  {isPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                  {isPositive ? "+" : ""}{c.change.toFixed(2)} ({isPositive ? "+" : ""}{c.changePct.toFixed(2)}%)
                </div>
                <div className="mt-3 h-1 rounded-full bg-muted overflow-hidden">
                  <div className={`h-full rounded-full transition-all ${isPositive ? "bg-bullish" : "bg-bearish"}`} style={{ width: `${Math.min(Math.abs(c.changePct) * 20, 100)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Commodities;
