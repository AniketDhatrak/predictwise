import { useState, useCallback, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Loader2, TrendingUp, TrendingDown, ArrowUpRight, ArrowDownRight,
  BarChart3, Sparkles, RefreshCw, ChevronDown, ChevronUp, Activity,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import Navbar from "@/components/Navbar";
import AIChatPanel from "@/components/AIChatPanel";
import { allStocks } from "@/data/mockData";
import { useMarketData } from "@/hooks/useMarketData";

interface SectorAnalysis {
  sector: string;
  trend: "Bullish" | "Neutral" | "Bearish";
  momentum: "Strong" | "Moderate" | "Weak";
  changeToday: number;
  outlook1M: string;
  outlook3M: string;
  confidence: number;
  topStocks: string[];
  keyDrivers: string[];
  risks: string[];
  summary: string;
}

const trendColors: Record<string, string> = {
  Bullish: "text-bullish bg-bullish/10",
  Neutral: "text-neutral bg-neutral/10",
  Bearish: "text-bearish bg-bearish/10",
};

const SectorAnalysisPage = () => {
  const { sectors, liveData } = useMarketData();
  const [sectorData, setSectorData] = useState<SectorAnalysis[] | null>(null);
  const [overallSummary, setOverallSummary] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [hasFetched, setHasFetched] = useState(false);

  const fetchAnalysis = useCallback(async () => {
    setIsLoading(true);
    setHasFetched(true);

    try {
      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/market-intelligence`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({
            action: "sector_analysis",
            stocks: allStocks.map((s) => {
              const live = liveData?.stocks?.[s.symbol];
              return {
                symbol: s.symbol, name: s.name, sector: s.sector,
                cmp: live?.cmp ?? s.cmp,
                changePct: live?.changePct ?? s.changePct,
                fundamentals: s.fundamentals,
                technicals: s.technicals, sentimentScore: s.sentimentScore,
              };
            }),
            marketData: { sectors },
          }),
        }
      );

      if (!resp.ok) throw new Error("Failed to fetch");
      const data = await resp.json();
      setSectorData(data.sectors || []);
      setOverallSummary(data.overallSummary || "");
    } catch {
      setSectorData([]);
      setOverallSummary("Unable to generate sector analysis at this time.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hasFetched) fetchAnalysis();
  }, [hasFetched, fetchAnalysis]);

  const sortedSectors = sectorData ? [...sectorData].sort((a, b) => b.changeToday - a.changeToday) : null;
  const bullishCount = sortedSectors?.filter(s => s.trend === "Bullish").length || 0;
  const bearishCount = sortedSectors?.filter(s => s.trend === "Bearish").length || 0;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container px-4 py-6 sm:py-8">
        <div className="mb-4 flex items-center justify-between sm:mb-6">
          <div>
            <h1 className="text-xl font-extrabold sm:text-2xl lg:text-3xl">Sector Analysis</h1>
            <p className="text-muted-foreground text-xs mt-1 sm:text-sm">AI-powered aggregate predictions & trends</p>
          </div>
          <button
            onClick={fetchAnalysis}
            disabled={isLoading}
            className="flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1.5 text-[10px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-50 sm:px-3 sm:py-2 sm:text-xs"
          >
            <RefreshCw className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {isLoading && !sectorData && (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            AI analyzing all sector data...
          </div>
        )}

        {sortedSectors && (
          <div className="space-y-4 sm:space-y-6">
            {overallSummary && (
              <div className="glass-card rounded-xl p-4 sm:p-6">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 sm:text-sm">
                  <Sparkles className="h-4 w-4 text-primary" /> AI Market Overview
                </h3>
                <div className="prose prose-sm prose-invert max-w-none text-xs sm:text-sm [&_p]:mb-1 [&_strong]:text-foreground">
                  <ReactMarkdown>{overallSummary}</ReactMarkdown>
                </div>
              </div>
            )}

            {/* Sector Summary Cards */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              <div className="glass-card rounded-xl p-3 text-center sm:p-4">
                <p className="text-[9px] text-muted-foreground uppercase sm:text-[10px]">Analyzed</p>
                <p className="text-xl font-bold font-mono text-primary sm:text-2xl">{sortedSectors.length}</p>
              </div>
              <div className="glass-card rounded-xl p-3 text-center sm:p-4">
                <p className="text-[9px] text-muted-foreground uppercase sm:text-[10px]">Bullish</p>
                <p className="text-xl font-bold font-mono text-bullish sm:text-2xl">{bullishCount}</p>
              </div>
              <div className="glass-card rounded-xl p-3 text-center sm:p-4">
                <p className="text-[9px] text-muted-foreground uppercase sm:text-[10px]">Bearish</p>
                <p className="text-xl font-bold font-mono text-bearish sm:text-2xl">{bearishCount}</p>
              </div>
              <div className="glass-card rounded-xl p-3 text-center sm:p-4">
                <p className="text-[9px] text-muted-foreground uppercase sm:text-[10px]">Neutral</p>
                <p className="text-xl font-bold font-mono text-neutral sm:text-2xl">{sortedSectors.length - bullishCount - bearishCount}</p>
              </div>
            </div>

            {/* Sector Heatmap */}
            <div className="glass-card rounded-xl p-4 sm:p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 sm:mb-4 sm:text-sm">Sector Performance Map</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {sortedSectors.map((s) => {
                  const bg = s.changeToday > 1.5
                    ? "bg-bullish/20 border-bullish/30"
                    : s.changeToday > 0
                    ? "bg-bullish/10 border-bullish/20"
                    : s.changeToday > -0.5
                    ? "bg-neutral/10 border-neutral/20"
                    : "bg-bearish/10 border-bearish/20";
                  return (
                    <button
                      key={s.sector}
                      onClick={() => setExpanded(expanded === s.sector ? null : s.sector)}
                      className={`rounded-lg border p-2.5 text-center transition-all hover:scale-[1.02] sm:p-3 ${bg}`}
                    >
                      <p className="text-[10px] font-semibold sm:text-xs">{s.sector}</p>
                      <p className={`mt-0.5 text-sm font-bold font-mono sm:mt-1 sm:text-base ${s.changeToday >= 0 ? "text-bullish" : "text-bearish"}`}>
                        {s.changeToday >= 0 ? "+" : ""}{s.changeToday.toFixed(1)}%
                      </p>
                      <span className={`inline-block mt-0.5 rounded-full px-1.5 py-0.5 text-[8px] font-bold sm:mt-1 sm:px-2 sm:text-[9px] ${trendColors[s.trend] || ''}`}>
                        {s.trend}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Detailed Sector Cards */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">Detailed Sector Analysis</h3>
              {sortedSectors.map((s) => {
                const isOpen = expanded === s.sector;
                return (
                  <div key={s.sector} className="glass-card rounded-xl overflow-hidden">
                    <button
                      onClick={() => setExpanded(isOpen ? null : s.sector)}
                      className="w-full flex items-center justify-between p-3 hover:bg-muted/20 transition-colors text-left sm:p-4"
                    >
                      <div className="flex items-center gap-3 sm:gap-4">
                        <div className={`flex h-8 w-8 items-center justify-center rounded-lg sm:h-10 sm:w-10 ${s.changeToday >= 0 ? 'bg-bullish/10' : 'bg-bearish/10'}`}>
                          {s.changeToday >= 0 ? (
                            <TrendingUp className="h-4 w-4 text-bullish sm:h-5 sm:w-5" />
                          ) : (
                            <TrendingDown className="h-4 w-4 text-bearish sm:h-5 sm:w-5" />
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-bold sm:text-base">{s.sector}</p>
                          <p className={`text-[10px] font-semibold sm:text-xs ${s.changeToday >= 0 ? "text-bullish" : "text-bearish"}`}>
                            {s.changeToday >= 0 ? "+" : ""}{s.changeToday.toFixed(2)}% today
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 sm:gap-4">
                        <span className={`hidden rounded-full px-2.5 py-0.5 text-[10px] font-bold sm:inline-block ${trendColors[s.trend] || ''}`}>{s.trend}</span>
                        <div className="text-right">
                          <p className="text-[9px] text-muted-foreground sm:text-[10px]">Confidence</p>
                          <p className="text-xs font-bold font-mono text-primary sm:text-sm">{s.confidence}%</p>
                        </div>
                        {isOpen ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground sm:h-4 sm:w-4" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground sm:h-4 sm:w-4" />}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-3 pb-3 space-y-3 border-t border-border/30 pt-3 sm:px-4 sm:pb-4 sm:space-y-4">
                        <p className="text-xs text-foreground/80 sm:text-sm">{s.summary}</p>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3">
                          <div className="rounded-lg bg-muted/50 p-3">
                            <p className="text-[9px] font-semibold text-muted-foreground mb-1 sm:text-[10px]">1-Month Outlook</p>
                            <p className="text-[11px] text-foreground/80 sm:text-xs">{s.outlook1M}</p>
                          </div>
                          <div className="rounded-lg bg-muted/50 p-3">
                            <p className="text-[9px] font-semibold text-muted-foreground mb-1 sm:text-[10px]">3-Month Outlook</p>
                            <p className="text-[11px] text-foreground/80 sm:text-xs">{s.outlook3M}</p>
                          </div>
                        </div>

                        {s.topStocks?.length > 0 && (
                          <div>
                            <p className="text-[9px] font-semibold text-muted-foreground mb-1.5 sm:text-[10px]">Top Stocks</p>
                            <div className="flex flex-wrap gap-1.5">
                              {s.topStocks.map((sym) => (
                                <Link
                                  key={sym}
                                  to={`/stock/${sym}`}
                                  className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary hover:bg-primary/20 sm:px-2.5 sm:text-[11px]"
                                >
                                  {sym}
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3">
                          <div className="rounded-lg border border-bullish/20 bg-bullish/5 p-3">
                            <p className="text-[9px] font-semibold text-bullish mb-1 sm:text-[10px]">Key Drivers</p>
                            <ul className="space-y-0.5">
                              {(s.keyDrivers || []).map((d, i) => (
                                <li key={i} className="text-[10px] text-foreground/70 sm:text-[11px]">▲ {d}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="rounded-lg border border-bearish/20 bg-bearish/5 p-3">
                            <p className="text-[9px] font-semibold text-bearish mb-1 sm:text-[10px]">Risks</p>
                            <ul className="space-y-0.5">
                              {(s.risks || []).map((r, i) => (
                                <li key={i} className="text-[10px] text-foreground/70 sm:text-[11px]">▼ {r}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[9px] sm:text-[10px]">
                            <span className="text-muted-foreground">AI Confidence</span>
                            <span className="font-bold font-mono text-primary">{s.confidence}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-muted">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${s.confidence}%`,
                                background: s.confidence >= 70 ? "hsl(var(--bullish))" : s.confidence >= 50 ? "hsl(var(--neutral))" : "hsl(var(--bearish))",
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <AIChatPanel />
    </div>
  );
};

export default SectorAnalysisPage;
