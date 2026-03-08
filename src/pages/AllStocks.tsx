import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { TrendingUp, TrendingDown, LayoutGrid, List, Loader2, WifiOff } from "lucide-react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import { useMarketStocks, type MarketStock } from "@/hooks/useLiveStockData";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const AllStocks = () => {
  const [sector, setSector] = useState("All");
  const [cap, setCap] = useState("All");
  const [trend, setTrend] = useState("All");
  const [view, setView] = useState<"card" | "table">("table");

  const { data: stocks, isLoading, isError } = useMarketStocks();

  const allSectors = useMemo(() => {
    if (!stocks) return ["All"];
    const sectors = [...new Set(stocks.map(s => s.sector))].sort();
    return ["All", ...sectors];
  }, [stocks]);

  const filtered = useMemo(() => {
    if (!stocks) return [];
    return stocks.filter(s => {
      if (sector !== "All" && s.sector !== sector) return false;
      if (cap !== "All" && s.marketCap !== cap) return false;
      if (trend === "Bullish" && s.changePct < 0) return false;
      if (trend === "Bearish" && s.changePct >= 0) return false;
      return true;
    });
  }, [stocks, sector, cap, trend]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />
      <div className="container py-6 sm:py-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
          <div>
            <h1 className="text-xl font-extrabold sm:text-2xl">All Stocks</h1>
            <p className="text-xs text-muted-foreground sm:text-sm">Live NSE & BSE equities via Yahoo Finance</p>
          </div>
          <div className="flex gap-1 rounded-lg border border-border p-1">
            <button onClick={() => setView("table")} className={`rounded-md p-2 ${view === "table" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              <List className="h-4 w-4" />
            </button>
            <button onClick={() => setView("card")} className={`rounded-md p-2 ${view === "card" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mb-6 glass-card rounded-xl p-3 sm:p-4">
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 sm:gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Sector</label>
              <select value={sector} onChange={e => setSector(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {allSectors.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Market Cap</label>
              <select value={cap} onChange={e => setCap(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {["All", "Large", "Mid", "Small"].map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Trend</label>
              <select value={trend} onChange={e => setTrend(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {["All", "Bullish", "Bearish"].map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
          </div>
        </div>

        {isLoading && (
          <div className="flex items-center justify-center gap-3 py-20 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            Fetching live stock data...
          </div>
        )}

        {isError && (
          <div className="flex items-center justify-center gap-3 py-20 text-muted-foreground">
            <WifiOff className="h-5 w-5 text-bearish" />
            Failed to load live data. Please try again.
          </div>
        )}

        {stocks && (
          <>
            <p className="mb-4 text-xs text-muted-foreground sm:text-sm">{filtered.length} stocks found</p>

            {view === "card" ? (
              <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
                {filtered.map(s => (
                  <Link
                    key={s.id}
                    to={`/stock/${s.symbol}`}
                    className="glass-card rounded-xl p-4 transition-all hover:glow-primary hover:border-primary/30"
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <p className="font-bold text-sm">{s.symbol}</p>
                        <p className="text-xs text-muted-foreground truncate max-w-[180px]">{s.name}</p>
                      </div>
                      <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">{s.sector}</span>
                    </div>
                    <p className="text-xl font-bold font-mono">₹{s.cmp.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
                    <p className={`flex items-center gap-1 text-sm font-semibold mt-1 ${s.changePct >= 0 ? "text-bullish" : "text-bearish"}`}>
                      {s.changePct >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                      {s.changePct >= 0 ? "+" : ""}{s.changePct.toFixed(2)}%
                    </p>
                    <div className="flex items-center gap-3 mt-2 text-[10px] text-muted-foreground">
                      <span>{s.marketCap} Cap</span>
                      {s.pe && <span>PE: {s.pe.toFixed(1)}</span>}
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="glass-card rounded-xl overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Symbol</TableHead>
                      <TableHead className="hidden sm:table-cell">Name</TableHead>
                      <TableHead className="hidden md:table-cell">Sector</TableHead>
                      <TableHead className="hidden lg:table-cell">Cap</TableHead>
                      <TableHead className="text-right">CMP</TableHead>
                      <TableHead className="text-right">Change %</TableHead>
                      <TableHead className="text-right hidden sm:table-cell">Volume</TableHead>
                      <TableHead className="text-right hidden md:table-cell">PE</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map(s => (
                      <TableRow key={s.id}>
                        <TableCell>
                          <Link to={`/stock/${s.symbol}`} className="font-bold text-primary hover:underline text-xs sm:text-sm">{s.symbol}</Link>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell text-muted-foreground text-xs max-w-[160px] truncate">{s.name}</TableCell>
                        <TableCell className="hidden md:table-cell text-xs">{s.sector}</TableCell>
                        <TableCell className="hidden lg:table-cell text-xs">{s.marketCap}</TableCell>
                        <TableCell className="text-right font-mono font-semibold text-xs sm:text-sm">₹{s.cmp.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</TableCell>
                        <TableCell className={`text-right font-semibold text-xs sm:text-sm ${s.changePct >= 0 ? "text-bullish" : "text-bearish"}`}>
                          <span className="inline-flex items-center gap-0.5">
                            {s.changePct >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                            {s.changePct >= 0 ? "+" : ""}{s.changePct.toFixed(2)}%
                          </span>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell text-right font-mono text-xs">{s.volume?.toLocaleString("en-IN") || "—"}</TableCell>
                        <TableCell className="hidden md:table-cell text-right font-mono text-xs">{s.pe ? s.pe.toFixed(1) : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default AllStocks;
