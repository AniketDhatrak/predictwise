import { useState, useMemo } from "react";
import { Plus, Trash2, Loader2, PieChart, Shield, TrendingUp, AlertTriangle, ArrowUpRight, ArrowDownRight } from "lucide-react";
import InvestmentAdvisor from "@/components/InvestmentAdvisor";
import Navbar from "@/components/Navbar";
import AIChatPanel from "@/components/AIChatPanel";
import AssetSearchDropdown, { type AssetSuggestion, type AssetType } from "@/components/AssetSearchDropdown";
import { usePortfolioOptimizer } from "@/hooks/useMarketIntelligence";
import { allStocks, mutualFunds } from "@/data/mockData";
import { etfs } from "@/data/etfData";
import { useLiveQuotes } from "@/hooks/useLiveStockData";

interface Holding {
  symbol: string;
  name: string;
  quantity: number;
  avgPrice: number;
  assetType: AssetType;
}

const PortfolioPage = () => {
  const [holdings, setHoldings] = useState<Holding[]>(() => {
    try {
      const saved = localStorage.getItem("pw_portfolio_v2");
      if (saved) return JSON.parse(saved);
      // Migrate old format
      const old = localStorage.getItem("pw_portfolio");
      if (old) {
        const parsed = JSON.parse(old);
        return parsed.map((h: any) => ({ ...h, name: h.name || h.symbol, assetType: h.assetType || "Stock" }));
      }
      return [];
    } catch { return []; }
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAsset, setSelectedAsset] = useState<AssetSuggestion | null>(null);
  const [newQty, setNewQty] = useState("");
  const [newPrice, setNewPrice] = useState("");

  const stockSymbols = useMemo(() => holdings.filter(h => h.assetType === "Stock").map(h => h.symbol), [holdings]);
  const { data: liveData } = useLiveQuotes(stockSymbols.length > 0 ? stockSymbols : []);

  const portfolioForAI = useMemo(() => {
    return holdings.map(h => {
      let currentPrice = h.avgPrice;
      if (h.assetType === "Stock") {
        currentPrice = liveData?.stocks?.[h.symbol]?.cmp || allStocks.find(s => s.symbol === h.symbol)?.cmp || h.avgPrice;
      } else if (h.assetType === "ETF") {
        currentPrice = etfs.find(e => e.symbol === h.symbol)?.cmp || h.avgPrice;
      } else if (h.assetType === "MF") {
        currentPrice = mutualFunds.find(f => f.name === h.name)?.nav || h.avgPrice;
      }
      return { ...h, currentPrice };
    });
  }, [holdings, liveData]);

  const { data: optimization, isLoading: isOptLoading } = usePortfolioOptimizer(portfolioForAI);

  const saveHoldings = (h: Holding[]) => {
    setHoldings(h);
    localStorage.setItem("pw_portfolio_v2", JSON.stringify(h));
  };

  const handleAssetSelect = (asset: AssetSuggestion) => {
    setSelectedAsset(asset);
    setNewPrice(asset.price.toString());
  };

  const addHolding = () => {
    if (!selectedAsset) return;
    const qty = parseFloat(newQty);
    const price = parseFloat(newPrice);
    if (!qty || !price) return;
    saveHoldings([...holdings, {
      symbol: selectedAsset.symbol,
      name: selectedAsset.name,
      quantity: qty,
      avgPrice: price,
      assetType: selectedAsset.assetType,
    }]);
    setSelectedAsset(null);
    setSearchQuery("");
    setNewQty("");
    setNewPrice("");
  };

  const removeHolding = (idx: number) => saveHoldings(holdings.filter((_, i) => i !== idx));

  const totalInvested = portfolioForAI.reduce((s, h) => s + h.quantity * h.avgPrice, 0);
  const totalCurrent = portfolioForAI.reduce((s, h) => s + h.quantity * h.currentPrice, 0);
  const totalPnL = totalCurrent - totalInvested;
  const totalPnLPct = totalInvested > 0 ? (totalPnL / totalInvested) * 100 : 0;

  // Asset allocation breakdown
  const assetAllocation = useMemo(() => {
    const map: Record<AssetType, number> = { Stock: 0, ETF: 0, MF: 0 };
    portfolioForAI.forEach(h => { map[h.assetType] = (map[h.assetType] || 0) + h.quantity * h.currentPrice; });
    return Object.entries(map).filter(([, v]) => v > 0).map(([type, val]) => ({
      type: type as AssetType,
      value: val,
      pct: totalCurrent > 0 ? (val / totalCurrent) * 100 : 0,
    }));
  }, [portfolioForAI, totalCurrent]);

  const badgeClass: Record<AssetType, string> = {
    Stock: "bg-primary/15 text-primary",
    ETF: "bg-accent/50 text-accent-foreground",
    MF: "bg-secondary text-secondary-foreground",
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container px-4 py-6 sm:py-8">
        <div className="mb-4 sm:mb-6">
          <h1 className="text-xl font-extrabold sm:text-2xl lg:text-3xl">Portfolio Optimizer</h1>
          <p className="text-muted-foreground text-xs mt-1 sm:text-sm">AI-powered multi-asset portfolio analysis & rebalancing</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          {/* Main */}
          <div className="space-y-4 sm:space-y-6">
            {/* Add holding */}
            <div className="glass-card relative z-30 overflow-visible rounded-xl p-4 sm:p-5">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">Add Holding</h3>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-end">
                <AssetSearchDropdown value={searchQuery} onChange={setSearchQuery} onSelect={handleAssetSelect} />

                {selectedAsset && (
                  <div className="col-span-2 flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs">
                    <span className={`shrink-0 rounded-full px-1.5 py-0 text-[9px] font-bold ${badgeClass[selectedAsset.assetType]}`}>{selectedAsset.assetType}</span>
                    <span className="font-bold">{selectedAsset.symbol}</span>
                    <span className="truncate text-muted-foreground">{selectedAsset.name}</span>
                    <button onClick={() => setSelectedAsset(null)} className="ml-auto text-muted-foreground hover:text-foreground">✕</button>
                  </div>
                )}

                <input
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  placeholder={selectedAsset?.assetType === "MF" ? "Units" : "Qty"}
                  type="number"
                  className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm sm:w-20"
                />
                <input
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  placeholder={selectedAsset?.assetType === "MF" ? "Avg NAV" : "Avg Price"}
                  type="number"
                  className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm sm:w-28"
                />
                <button
                  onClick={addHolding}
                  disabled={!selectedAsset}
                  className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 sm:col-span-1"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </div>

            {/* Portfolio Summary */}
            {holdings.length > 0 && (
              <div className="glass-card rounded-xl p-4 sm:p-5">
                <div className="grid grid-cols-2 gap-3 mb-4 sm:grid-cols-4 sm:gap-4">
                  <div className="rounded-lg bg-muted/50 p-3 text-center sm:p-4">
                    <p className="text-[10px] text-muted-foreground">Invested</p>
                    <p className="text-sm font-bold font-mono sm:text-lg">₹{totalInvested.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3 text-center sm:p-4">
                    <p className="text-[10px] text-muted-foreground">Current</p>
                    <p className="text-sm font-bold font-mono sm:text-lg">₹{totalCurrent.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3 text-center sm:p-4">
                    <p className="text-[10px] text-muted-foreground">P&L</p>
                    <p className={`text-sm font-bold font-mono flex items-center justify-center gap-1 sm:text-lg ${totalPnL >= 0 ? 'text-bullish' : 'text-bearish'}`}>
                      {totalPnL >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                      {totalPnL >= 0 ? '+' : ''}₹{Math.abs(totalPnL).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                      <span className="text-[10px]">({totalPnLPct >= 0 ? '+' : ''}{totalPnLPct.toFixed(1)}%)</span>
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3 text-center sm:p-4">
                    <p className="text-[10px] text-muted-foreground">Assets</p>
                    <div className="flex items-center justify-center gap-1 mt-0.5">
                      {assetAllocation.map(a => (
                        <span key={a.type} className={`rounded-full px-1.5 py-0 text-[8px] font-bold ${badgeClass[a.type]}`}>
                          {a.type} {a.pct.toFixed(0)}%
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Holdings list */}
                <div className="space-y-1.5">
                  {portfolioForAI.map((h, i) => {
                    const pnl = (h.currentPrice - h.avgPrice) * h.quantity;
                    const pnlPct = ((h.currentPrice - h.avgPrice) / h.avgPrice) * 100;
                    const isUp = pnl >= 0;
                    return (
                      <div key={i} className="flex items-center justify-between rounded-md bg-muted/30 px-3 py-2">
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                          <button onClick={() => removeHolding(i)} className="shrink-0 text-muted-foreground hover:text-bearish">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-bold sm:text-sm">{h.symbol}</p>
                              <span className={`rounded-full px-1.5 py-0 text-[8px] font-bold ${badgeClass[h.assetType]}`}>{h.assetType}</span>
                            </div>
                            <p className="text-[9px] text-muted-foreground truncate sm:text-[10px]">
                              {h.quantity} {h.assetType === "MF" ? "units" : "shares"} @ ₹{h.avgPrice}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-mono sm:text-sm">₹{(h.currentPrice * h.quantity).toLocaleString("en-IN", { maximumFractionDigits: 0 })}</p>
                          <p className={`text-[9px] font-bold sm:text-[10px] ${isUp ? 'text-bullish' : 'text-bearish'}`}>
                            {isUp ? '+' : ''}{pnlPct.toFixed(1)}%
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {holdings.length === 0 && (
              <div className="glass-card rounded-xl p-8 text-center sm:p-12">
                <PieChart className="h-10 w-10 mx-auto text-muted-foreground/40 mb-3 sm:h-12 sm:w-12" />
                <p className="text-xs text-muted-foreground sm:text-sm">Search and add stocks, ETFs, or mutual funds to get AI-powered optimization</p>
              </div>
            )}
          </div>

          {/* Sidebar - AI Optimization */}
          <div className="space-y-4 sm:space-y-6">
            {isOptLoading && holdings.length > 0 && (
              <div className="glass-card rounded-xl p-5">
                <div className="flex items-center gap-2 py-8 justify-center text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Optimizing portfolio...
                </div>
              </div>
            )}

            {optimization && (
              <>
                <div className="glass-card rounded-xl p-4 space-y-4 sm:p-5">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
                    <Shield className="h-4 w-4 text-primary" /> AI Analysis
                  </h3>

                  <div className="grid grid-cols-2 gap-2 sm:gap-3">
                    <div className="rounded-lg bg-muted/50 p-2.5 text-center sm:p-3">
                      <p className="text-[9px] text-muted-foreground sm:text-[10px]">Diversification</p>
                      <p className="text-base font-bold font-mono text-primary sm:text-lg">{optimization.diversificationScore}/100</p>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-2.5 text-center sm:p-3">
                      <p className="text-[9px] text-muted-foreground sm:text-[10px]">Risk Score</p>
                      <p className={`text-base font-bold font-mono sm:text-lg ${optimization.riskScore < 40 ? 'text-bullish' : optimization.riskScore < 70 ? 'text-neutral' : 'text-bearish'}`}>
                        {optimization.riskScore}/100
                      </p>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-2.5 text-center sm:p-3">
                      <p className="text-[9px] text-muted-foreground sm:text-[10px]">Expected Return</p>
                      <p className="text-base font-bold font-mono text-bullish sm:text-lg">+{optimization.expectedReturn}%</p>
                    </div>
                    <div className="rounded-lg bg-muted/50 p-2.5 text-center sm:p-3">
                      <p className="text-[9px] text-muted-foreground sm:text-[10px]">Sharpe Ratio</p>
                      <p className="text-base font-bold font-mono sm:text-lg">{optimization.sharpeRatio?.toFixed(2)}</p>
                    </div>
                  </div>

                  <p className="text-[11px] text-foreground/80 sm:text-xs">{optimization.summary}</p>
                </div>

                {/* Asset Allocation */}
                {assetAllocation.length > 1 && (
                  <div className="glass-card rounded-xl p-4 space-y-3 sm:p-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">Asset Allocation</h3>
                    {assetAllocation.map((a, i) => (
                      <div key={i} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] sm:text-xs">
                          <span className="flex items-center gap-1.5">
                            <span className={`rounded-full px-1.5 py-0 text-[9px] font-bold ${badgeClass[a.type]}`}>{a.type}</span>
                            ₹{a.value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                          </span>
                          <span className="font-mono font-bold">{a.pct.toFixed(1)}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary/60" style={{ width: `${a.pct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {optimization.sectorAllocation?.length > 0 && (
                  <div className="glass-card rounded-xl p-4 space-y-3 sm:p-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">Sector Allocation</h3>
                    {optimization.sectorAllocation.map((sa: any, i: number) => (
                      <div key={i} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] sm:text-xs">
                          <span>{sa.sector}</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold">{sa.allocation}%</span>
                            <span className={`text-[9px] font-bold sm:text-[10px] ${
                              sa.recommendation === 'Increase' ? 'text-bullish' : sa.recommendation === 'Reduce' ? 'text-bearish' : 'text-muted-foreground'
                            }`}>{sa.recommendation}</span>
                          </div>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary/60" style={{ width: `${sa.allocation}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {optimization.recommendations?.length > 0 && (
                  <div className="glass-card rounded-xl p-4 space-y-3 sm:p-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">AI Recommendations</h3>
                    {optimization.recommendations.map((rec: any, i: number) => {
                      const actionColor = rec.action === "Buy" || rec.action === "Add" ? "text-bullish bg-bullish/10" : "text-bearish bg-bearish/10";
                      return (
                        <div key={i} className="rounded-lg border border-border/50 p-3">
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-2">
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${actionColor}`}>{rec.action}</span>
                              <span className="text-xs font-bold sm:text-sm">{rec.symbol}</span>
                            </div>
                            <span className={`text-[9px] sm:text-[10px] ${rec.priority === 'High' ? 'text-bearish' : 'text-muted-foreground'}`}>
                              {rec.priority} priority
                            </span>
                          </div>
                          <p className="text-[10px] text-foreground/80 sm:text-[11px]">{rec.reason}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            <InvestmentAdvisor portfolio={portfolioForAI} />
          </div>
        </div>
      </div>
      <AIChatPanel />
    </div>
  );
};

export default PortfolioPage;
