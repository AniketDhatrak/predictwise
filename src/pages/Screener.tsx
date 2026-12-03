import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, TrendingUp, TrendingDown, AlertTriangle, ShieldAlert } from "lucide-react";
import Navbar from "@/components/Navbar";
import { apiFetch } from "@/lib/apiClient";
import type { UniverseStockItem } from "@/types/market";

interface UniverseResponse {
  generatedAt: string;
  marketOpenIst: boolean;
  count: number;
  stocks: UniverseStockItem[];
}

const Screener = () => {
  const [data, setData] = useState<UniverseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sector, setSector] = useState("All");
  const [minPrice, setMinPrice] = useState(25);
  const [maxPrice, setMaxPrice] = useState(350);
  const [trend, setTrend] = useState<"All" | "Bullish" | "Bearish">("All");
  const [rsiBucket, setRsiBucket] = useState<"All" | "Oversold" | "Neutral" | "Overbought">("All");
  const [minRvol, setMinRvol] = useState(0);

  const loadUniverse = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/stocks/universe${force ? "?refresh=1" : ""}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || json.error || `HTTP ${res.status}`);
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load live NSE screener data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUniverse(false);
  }, [loadUniverse]);

  const allSectors = useMemo(() => {
    const set = new Set<string>((data?.stocks ?? []).map((s) => s.sector));
    return ["All", ...Array.from(set).sort()];
  }, [data]);

  const filtered = useMemo(() => {
    return (data?.stocks ?? []).filter((s) => {
      if (sector !== "All" && s.sector !== sector) return false;
      if (s.price < minPrice || s.price > maxPrice) return false;
      if (trend === "Bullish" && s.changePercent < 0) return false;
      if (trend === "Bearish" && s.changePercent >= 0) return false;
      if (rsiBucket === "Oversold" && (s.rsi14 === null || s.rsi14 >= 35)) return false;
      if (rsiBucket === "Neutral" && (s.rsi14 === null || s.rsi14 < 35 || s.rsi14 > 65)) return false;
      if (rsiBucket === "Overbought" && (s.rsi14 === null || s.rsi14 <= 65)) return false;
      if (minRvol > 0 && (s.relativeVolume === null || s.relativeVolume < minRvol)) return false;
      return true;
    });
  }, [data, sector, minPrice, maxPrice, trend, rsiBucket, minRvol]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="container mx-auto px-4 py-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Live NSE Equity Screener</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Closed-candle technical indicators from verified OHLCV feeds · Default ₹25–₹350 range · Zero mock data · Screening filters are UNBACKTESTED
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            {data?.generatedAt && (
              <span className="font-mono text-muted-foreground tabular-nums">
                Synced {new Date(data.generatedAt).toLocaleTimeString("en-IN")} IST
              </span>
            )}
            <button
              type="button"
              onClick={() => loadUniverse(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        <section aria-label="Screener filters" className="rounded-lg border border-border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 text-xs">
            <label className="space-y-1">
              <span className="text-muted-foreground">Sector</span>
              <select
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground"
              >
                {allSectors.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Min Price (₹)</span>
              <input
                type="number"
                min={0}
                step={5}
                value={minPrice}
                onChange={(e) => setMinPrice(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-foreground"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Max Price (₹)</span>
              <input
                type="number"
                min={1}
                step={25}
                value={maxPrice}
                onChange={(e) => setMaxPrice(Math.max(1, Number(e.target.value) || 350))}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-foreground"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Session Trend</span>
              <select
                value={trend}
                onChange={(e) => setTrend(e.target.value as "All" | "Bullish" | "Bearish")}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground"
              >
                <option value="All">All</option>
                <option value="Bullish">Positive (&ge; 0%)</option>
                <option value="Bearish">Negative (&lt; 0%)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Wilder RSI(14)</span>
              <select
                value={rsiBucket}
                onChange={(e) =>
                  setRsiBucket(e.target.value as "All" | "Oversold" | "Neutral" | "Overbought")
                }
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground"
              >
                <option value="All">Any RSI</option>
                <option value="Oversold">Oversold (&lt; 35)</option>
                <option value="Neutral">Neutral (35–65)</option>
                <option value="Overbought">Overbought (&gt; 65)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Min Rel. Volume ({minRvol.toFixed(1)}x)</span>
              <input
                type="range"
                min={0}
                max={3}
                step={0.2}
                value={minRvol}
                onChange={(e) => setMinRvol(Number(e.target.value))}
                className="mt-2 w-full accent-primary"
              />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setMinPrice(25);
                setMaxPrice(350);
              }}
              className="rounded border border-primary/40 bg-primary/10 px-2 py-0.5 font-medium text-primary hover:bg-primary/20"
            >
              Default ₹25–₹350
            </button>
            <button
              type="button"
              onClick={() => {
                setMinPrice(0);
                setMaxPrice(100000);
              }}
              className="rounded border border-border bg-secondary/40 px-2 py-0.5 text-muted-foreground hover:text-foreground"
            >
              All Price Tiers
            </button>
            <span className="ml-auto font-mono text-muted-foreground tabular-nums">
              Showing {filtered.length} of {data?.count ?? 0} live NSE equities
            </span>
          </div>
        </section>

        {error && (
          <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-300">
            <AlertTriangle className="mr-1.5 inline h-4 w-4" />
            {error}
          </div>
        )}

        {loading && !data ? (
          <div className="space-y-2">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-md border border-border bg-card/60" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Symbol</th>
                  <th className="px-3 py-2.5 font-medium">Sector</th>
                  <th className="px-3 py-2.5 text-right font-medium">Live Quote</th>
                  <th className="px-3 py-2.5 text-right font-medium">Change %</th>
                  <th className="px-3 py-2.5 text-right font-medium">VWAP (Closed)</th>
                  <th className="px-3 py-2.5 text-right font-medium">RSI(14)</th>
                  <th className="px-3 py-2.5 text-right font-medium">Rel. Vol</th>
                  <th className="px-3 py-2.5 text-right font-medium">Feed Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 font-mono tabular-nums">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center font-sans text-muted-foreground">
                      No live NSE equities match the current filter criteria. Try widening the price range or resetting RSI/RVOL filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => {
                    const up = s.changePercent >= 0;
                    return (
                      <tr key={s.symbol} className="hover:bg-muted/30">
                        <td className="px-4 py-2.5 font-sans">
                          <Link
                            to={`/stock/${encodeURIComponent(s.symbol)}`}
                            className="font-mono font-bold text-primary hover:underline"
                          >
                            {s.symbol}
                          </Link>
                          <div className="max-w-[180px] truncate text-[11px] text-muted-foreground">
                            {s.name}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-sans text-muted-foreground">{s.sector}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-foreground">
                          ₹{s.price.toFixed(2)}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-semibold ${
                            up ? "text-emerald-400" : "text-red-400"
                          }`}
                        >
                          <span className="inline-flex items-center gap-0.5">
                            {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                            {up ? "+" : ""}
                            {s.changePercent.toFixed(2)}%
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right text-foreground">
                          {s.vwap !== null ? `₹${s.vwap.toFixed(2)}` : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right text-foreground">
                          {s.rsi14 !== null ? s.rsi14.toFixed(1) : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right text-foreground">
                          {s.relativeVolume !== null ? `${s.relativeVolume.toFixed(2)}x` : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-sans">
                          {s.signalsDisabled ? (
                            <span className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-[10px] text-red-300">
                              <ShieldAlert className="h-3 w-3" />
                              Blocked
                            </span>
                          ) : (
                            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300">
                              Closed Bars OK
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-sans">
                          <Link
                            to={`/stock/${encodeURIComponent(s.symbol)}`}
                            className="font-medium text-primary hover:underline"
                          >
                            Analyze →
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
};

export default Screener;
