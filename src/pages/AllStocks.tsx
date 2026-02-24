import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { TrendingUp, TrendingDown, LayoutGrid, List, Shield, AlertTriangle, Zap } from "lucide-react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import StockCard from "@/components/StockCard";
import { allStocks } from "@/data/mockData";
import { useSimulatedPrices } from "@/hooks/useSimulatedRealTime";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const allSectors = ["All", ...new Set(allStocks.map(s => s.sector))];
const capFilters = ["All", "Large", "Mid", "Small"] as const;

const riskIcons = { Low: Shield, Medium: AlertTriangle, High: Zap };

const AllStocks = () => {
  const [sector, setSector] = useState("All");
  const [cap, setCap] = useState("All");
  const [trend, setTrend] = useState("All");
  const [view, setView] = useState<"card" | "table">("table");
  const liveStocks = useSimulatedPrices(allStocks, 4000);

  const filtered = useMemo(() => {
    return liveStocks.filter(s => {
      if (sector !== "All" && s.sector !== sector) return false;
      if (cap !== "All" && s.marketCap !== cap) return false;
      if (trend === "Bullish" && s.changePct < 0) return false;
      if (trend === "Bearish" && s.changePct >= 0) return false;
      return true;
    });
  }, [liveStocks, sector, cap, trend]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />
      <div className="container py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold">All Stocks</h1>
            <p className="text-sm text-muted-foreground">NSE & BSE listed equities with live prices</p>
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
        <div className="mb-6 glass-card rounded-xl p-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Sector</label>
              <select value={sector} onChange={e => setSector(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {allSectors.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Market Cap</label>
              <select value={cap} onChange={e => setCap(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {capFilters.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Trend</label>
              <select value={trend} onChange={e => setTrend(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {["All", "Bullish", "Bearish"].map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
          </div>
        </div>

        <p className="mb-4 text-sm text-muted-foreground">{filtered.length} stocks found</p>

        {view === "card" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map(stock => <StockCard key={stock.id} stock={stock} />)}
          </div>
        ) : (
          <div className="glass-card rounded-xl overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Sector</TableHead>
                  <TableHead>Cap</TableHead>
                  <TableHead className="text-right">CMP</TableHead>
                  <TableHead className="text-right">Change %</TableHead>
                  <TableHead className="text-right">AI Score</TableHead>
                  <TableHead>Risk</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map(s => {
                  const RiskIcon = riskIcons[s.riskLevel];
                  return (
                    <TableRow key={s.id} className="cursor-pointer" onClick={() => {}}>
                      <TableCell>
                        <Link to={`/stock/${s.id}`} className="font-bold text-primary hover:underline">{s.symbol}</Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs max-w-[160px] truncate">{s.name}</TableCell>
                      <TableCell className="text-xs">{s.sector}</TableCell>
                      <TableCell className="text-xs">{s.marketCap || "—"}</TableCell>
                      <TableCell className="text-right font-mono font-semibold">₹{s.cmp.toLocaleString("en-IN")}</TableCell>
                      <TableCell className={`text-right font-semibold ${s.changePct >= 0 ? "text-bullish" : "text-bearish"}`}>
                        <span className="inline-flex items-center gap-0.5">
                          {s.changePct >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                          {s.changePct >= 0 ? "+" : ""}{s.changePct.toFixed(2)}%
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-semibold text-primary">{s.aiScore}%</TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1 text-xs">
                          <RiskIcon className="h-3 w-3" /> {s.riskLevel}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AllStocks;
