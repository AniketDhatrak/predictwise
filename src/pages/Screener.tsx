import { useState, useMemo } from "react";
import Navbar from "@/components/Navbar";
import StockCard from "@/components/StockCard";
import { topPicks } from "@/data/mockData";

const allSectors = ["All", ...new Set(topPicks.map(s => s.sector))];
const riskLevels = ["All", "Low", "Medium", "High"] as const;
const durations = [
  { label: "Any", key: "all" },
  { label: "1 Month (>4%)", key: "1m" },
  { label: "3 Months (>10%)", key: "3m" },
  { label: "1 Year (>20%)", key: "1y" },
] as const;

const Screener = () => {
  const [sector, setSector] = useState("All");
  const [risk, setRisk] = useState<string>("All");
  const [duration, setDuration] = useState("all");
  const [minScore, setMinScore] = useState(0);

  const filtered = useMemo(() => {
    return topPicks.filter(s => {
      if (sector !== "All" && s.sector !== sector) return false;
      if (risk !== "All" && s.riskLevel !== risk) return false;
      if (s.aiScore < minScore) return false;
      if (duration === "1m" && s.expectedReturn1M < 4) return false;
      if (duration === "3m" && s.expectedReturn3M < 10) return false;
      if (duration === "1y" && s.expectedReturn1Y < 20) return false;
      return true;
    });
  }, [sector, risk, duration, minScore]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container py-8">
        <h1 className="mb-2 text-2xl font-extrabold">Stock Screener</h1>
        <p className="mb-8 text-sm text-muted-foreground">Filter AI-recommended stocks by your criteria</p>

        <div className="mb-8 glass-card rounded-xl p-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Sector</label>
              <select
                value={sector}
                onChange={e => setSector(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {allSectors.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Risk Level</label>
              <select
                value={risk}
                onChange={e => setRisk(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {riskLevels.map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Expected Return</label>
              <select
                value={duration}
                onChange={e => setDuration(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {durations.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Min AI Score: {minScore}%</label>
              <input
                type="range"
                min={0}
                max={95}
                step={5}
                value={minScore}
                onChange={e => setMinScore(Number(e.target.value))}
                className="mt-2 w-full accent-primary"
              />
            </div>
          </div>
        </div>

        <p className="mb-4 text-sm text-muted-foreground">{filtered.length} stocks found</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map(stock => (
            <StockCard key={stock.id} stock={stock} />
          ))}
          {filtered.length === 0 && (
            <p className="col-span-3 py-12 text-center text-muted-foreground">No stocks match your criteria. Try adjusting filters.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default Screener;
