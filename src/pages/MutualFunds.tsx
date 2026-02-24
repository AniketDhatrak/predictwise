import { useState, useMemo } from "react";
import { TrendingUp, TrendingDown, Shield, AlertTriangle, Zap } from "lucide-react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import { mutualFunds } from "@/data/mockData";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const categories = ["All", "Equity", "Debt", "Hybrid"] as const;
const riskLevels = ["All", "Low", "Medium", "High"] as const;
const sortOptions = [
  { label: "1Y Return", key: "return1Y" },
  { label: "3Y Return", key: "return3Y" },
  { label: "5Y Return", key: "return5Y" },
  { label: "AUM", key: "aum" },
  { label: "NAV", key: "nav" },
] as const;

const riskConfig = {
  Low: { icon: Shield, cls: "text-bullish" },
  Medium: { icon: AlertTriangle, cls: "text-neutral" },
  High: { icon: Zap, cls: "text-bearish" },
};

const MutualFunds = () => {
  const [category, setCategory] = useState("All");
  const [risk, setRisk] = useState("All");
  const [sortBy, setSortBy] = useState<string>("return1Y");

  const filtered = useMemo(() => {
    let list = mutualFunds.filter(f => {
      if (category !== "All" && f.category !== category) return false;
      if (risk !== "All" && f.riskLevel !== risk) return false;
      return true;
    });
    list.sort((a, b) => (b as any)[sortBy] - (a as any)[sortBy]);
    return list;
  }, [category, risk, sortBy]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />
      <div className="container py-8">
        <h1 className="mb-2 text-2xl font-extrabold">Mutual Funds</h1>
        <p className="mb-8 text-sm text-muted-foreground">Explore top-performing mutual funds across categories</p>

        <div className="mb-6 glass-card rounded-xl p-4">
          <div className="grid gap-4 sm:grid-cols-3">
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
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Sort By</label>
              <select value={sortBy} onChange={e => setSortBy(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                {sortOptions.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
          </div>
        </div>

        <div className="glass-card rounded-xl overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fund Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead className="text-right">NAV</TableHead>
                <TableHead className="text-right">1Y Return</TableHead>
                <TableHead className="text-right">3Y Return</TableHead>
                <TableHead className="text-right">5Y Return</TableHead>
                <TableHead className="text-right">AUM (Cr)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map(f => {
                const R = riskConfig[f.riskLevel];
                const RIcon = R.icon;
                return (
                  <TableRow key={f.id}>
                    <TableCell>
                      <p className="font-semibold text-sm">{f.name}</p>
                      <p className="text-xs text-muted-foreground">{f.fundHouse}</p>
                    </TableCell>
                    <TableCell>
                      <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                        f.category === "Equity" ? "bg-primary/10 text-primary" :
                        f.category === "Debt" ? "bg-muted text-muted-foreground" :
                        "bg-neutral/10 text-neutral"
                      }`}>{f.category}</span>
                    </TableCell>
                    <TableCell>
                      <span className={`inline-flex items-center gap-1 text-xs font-medium ${R.cls}`}>
                        <RIcon className="h-3 w-3" /> {f.riskLevel}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold">
                      ₹{f.nav.toFixed(2)}
                      <span className={`ml-1 text-xs ${f.navChange >= 0 ? "text-bullish" : "text-bearish"}`}>
                        {f.navChange >= 0 ? "+" : ""}{f.navChange.toFixed(2)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-semibold text-bullish">+{f.return1Y}%</TableCell>
                    <TableCell className="text-right font-semibold text-bullish">+{f.return3Y}%</TableCell>
                    <TableCell className="text-right font-semibold text-bullish">+{f.return5Y}%</TableCell>
                    <TableCell className="text-right font-mono text-sm">₹{f.aum.toLocaleString("en-IN")}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
};

export default MutualFunds;
