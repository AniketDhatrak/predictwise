import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { TrendingUp, TrendingDown, Shield, AlertTriangle, Zap, Loader2, WifiOff } from "lucide-react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import { useMutualFunds, type LiveMutualFund } from "@/hooks/useLiveStockData";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const categories = ["All", "Equity", "Debt", "Hybrid"] as const;
const riskLevels = ["All", "Low", "Medium", "High"] as const;
const sortOptions = [
  { label: "1Y Return", key: "return1Y" },
  { label: "3Y Return", key: "return3Y" },
  { label: "5Y Return", key: "return5Y" },
  { label: "NAV", key: "nav" },
] as const;

const riskConfig = {
  Low: { icon: Shield, cls: "text-bullish" },
  Medium: { icon: AlertTriangle, cls: "text-neutral" },
  High: { icon: Zap, cls: "text-bearish" },
};

const MutualFunds = () => {
  const navigate = useNavigate();
  const [category, setCategory] = useState("All");
  const [risk, setRisk] = useState("All");
  const [sortBy, setSortBy] = useState<string>("return1Y");

  const { data: funds, isLoading, isError } = useMutualFunds();

  const filtered = useMemo(() => {
    if (!funds) return [];
    let list = funds.filter((f: LiveMutualFund) => {
      if (category !== "All" && f.category !== category) return false;
      if (risk !== "All" && f.riskLevel !== risk) return false;
      return true;
    });
    list.sort((a: any, b: any) => (b[sortBy] ?? 0) - (a[sortBy] ?? 0));
    return list;
  }, [funds, category, risk, sortBy]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />
      <div className="container py-6 sm:py-8">
        <h1 className="mb-2 text-xl font-extrabold sm:text-2xl">Mutual Funds</h1>
        <p className="mb-6 text-xs text-muted-foreground sm:mb-8 sm:text-sm">Live NAV & returns from AMFI</p>

        <div className="mb-6 glass-card rounded-xl p-3 sm:p-4">
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 sm:gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Category</label>
              <select value={category} onChange={e => setCategory(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {categories.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Risk Level</label>
              <select value={risk} onChange={e => setRisk(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {riskLevels.map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Sort By</label>
              <select value={sortBy} onChange={e => setSortBy(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {sortOptions.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
          </div>
        </div>

        {isLoading && (
          <div className="flex items-center justify-center gap-3 py-20 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            Fetching live mutual fund data...
          </div>
        )}

        {isError && (
          <div className="flex items-center justify-center gap-3 py-20 text-muted-foreground">
            <WifiOff className="h-5 w-5 text-bearish" />
            Failed to load mutual fund data. Please try again.
          </div>
        )}

        {funds && (
          <div className="glass-card rounded-xl overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fund Name</TableHead>
                  <TableHead className="hidden sm:table-cell">Category</TableHead>
                  <TableHead className="hidden md:table-cell">Risk</TableHead>
                  <TableHead className="text-right">NAV</TableHead>
                  <TableHead className="text-right">1Y Return</TableHead>
                  <TableHead className="text-right hidden sm:table-cell">3Y Return</TableHead>
                  <TableHead className="text-right hidden md:table-cell">5Y Return</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((f: LiveMutualFund) => {
                  const R = riskConfig[f.riskLevel] || riskConfig.Medium;
                  const RIcon = R.icon;
                  return (
                    <TableRow key={f.id} className="cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate(`/mutual-funds/${f.schemeCode}`)}>
                      <TableCell>
                        <p className="font-semibold text-xs sm:text-sm">{f.name}</p>
                        <p className="text-[10px] text-muted-foreground sm:text-xs">{f.fundHouse}</p>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                          f.category === "Equity" ? "bg-primary/10 text-primary" :
                          f.category === "Debt" ? "bg-muted text-muted-foreground" :
                          "bg-neutral/10 text-neutral"
                        }`}>{f.category}</span>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${R.cls}`}>
                          <RIcon className="h-3 w-3" /> {f.riskLevel}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-xs sm:text-sm">
                        ₹{f.nav.toFixed(2)}
                        <span className={`ml-1 text-[10px] ${f.navChange >= 0 ? "text-bullish" : "text-bearish"}`}>
                          {f.navChange >= 0 ? "+" : ""}{f.navChange.toFixed(2)}
                        </span>
                      </TableCell>
                      <TableCell className={`text-right font-semibold text-xs sm:text-sm ${f.return1Y >= 0 ? "text-bullish" : "text-bearish"}`}>
                        {f.return1Y >= 0 ? "+" : ""}{f.return1Y}%
                      </TableCell>
                      <TableCell className={`hidden sm:table-cell text-right font-semibold text-xs ${f.return3Y >= 0 ? "text-bullish" : "text-bearish"}`}>
                        {f.return3Y >= 0 ? "+" : ""}{f.return3Y}%
                      </TableCell>
                      <TableCell className={`hidden md:table-cell text-right font-semibold text-xs ${f.return5Y >= 0 ? "text-bullish" : "text-bearish"}`}>
                        {f.return5Y >= 0 ? "+" : ""}{f.return5Y}%
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No funds match your criteria.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
};

export default MutualFunds;
