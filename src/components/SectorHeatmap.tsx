import { useMarketData } from "@/hooks/useMarketData";

const SectorHeatmap = () => {
  const { sectors } = useMarketData();

  if (sectors.length === 0) {
    return (
      <div className="glass-card rounded-xl p-5">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Sector Heatmap</h3>
        <p className="text-xs text-muted-foreground text-center py-4">Loading sector data...</p>
      </div>
    );
  }

  return (
    <div className="glass-card rounded-xl p-5">
      <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Sector Heatmap</h3>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {sectors.map((s) => {
          const bg = s.change > 1.5
            ? "bg-bullish/20 border-bullish/30 text-bullish"
            : s.change > 0
            ? "bg-bullish/10 border-bullish/20 text-bullish"
            : s.change > -0.5
            ? "bg-neutral/10 border-neutral/20 text-neutral"
            : "bg-bearish/10 border-bearish/20 text-bearish";

          return (
            <div key={s.name} className={`rounded-lg border p-3 text-center transition-colors ${bg}`}>
              <p className="text-xs font-semibold">{s.name}</p>
              <p className="mt-1 text-sm font-bold font-mono">
                {s.change >= 0 ? "+" : ""}{s.change.toFixed(1)}%
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SectorHeatmap;
