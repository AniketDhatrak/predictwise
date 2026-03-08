import { useState, useCallback, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Loader2, TrendingUp, TrendingDown, ArrowUpRight, ArrowDownRight,
  BarChart3, Sparkles, RefreshCw, ChevronDown, ChevronUp, Activity,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import Navbar from "@/components/Navbar";
import AIChatPanel from "@/components/AIChatPanel";
import { allStocks, sectors } from "@/data/mockData";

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

const momentumColors: Record<string, string> = {
  Strong: "text-bullish",
  Moderate: "text-neutral",
  Weak: "text-bearish",
};

const SectorAnalysisPage = () => {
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
            stocks: allStocks.map((s) => ({
              symbol: s.symbol,
              name: s.name,
              sector: s.sector,
              cmp: s.cmp,
              changePct: s.changePct,
              fundamentals: s.fundamentals,
              technicals: s.technicals,
              sentimentScore: s.sentimentScore,
            })),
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

  const sortedSectors = sectorData
    ? [...sectorData].sort((a, b) => b.changeToday - a.changeToday)
    : null;

  const bullishCount = sortedSectors?.filter(s => s.trend === "Bullish").length || 0;
  const bearishCount = sortedSectors?.filter(s => s.trend === "Bearish").length || 0;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold sm:text-3xl">Sector Analysis</h1>
            <p className="text-muted-foreground text-sm mt-1">AI-powered aggregate predictions & trends across all sectors</p>
          </div>
          <button
            onClick={fetchAnalysis}
            disabled={isLoading}
            className="flex items-center gap-1.5 rounded-lg bg-muted px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {isLoading && !sectorData && (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            AI analyzing all sector data...
          </div>
        )}

        {sortedSectors && (
          <div className="space-y-6">
            {/* Overall Summary */}
            {overallSummary && (
              <div className="glass-card rounded-xl p-6">
                <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                  <Sparkles className="h-4 w-4 text-primary" /> AI Market Overview
                </h3>
                <div className="prose prose-sm prose-invert max-w-none text-sm [&_p]:mb-1 [&_strong]:text-foreground">
                  <ReactMarkdown>{overallSummary}</ReactMarkdown>
                </div>
              </div>
            )}

            {/* Sector Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="glass-card rounded-xl p-4 text-center">
                <p className="text-[10px] text-muted-foreground uppercase">Sectors Analyzed</p>
                <p className="text-2xl font-bold font-mono text-primary">{sortedSectors.length}</p>
              </div>
              <div className="glass-card rounded-xl p-4 text-center">
                <p className="text-[10px] text-muted-foreground uppercase">Bullish</p>
                <p className="text-2xl font-bold font-mono text-bullish">{bullishCount}</p>
              </div>
              <div className="glass-card rounded-xl p-4 text-center">
                <p className="text-[10px] text-muted-foreground uppercase">Bearish</p>
                <p className="text-2xl font-bold font-mono text-bearish">{bearishCount}</p>
              </div>
              <div className="glass-card rounded-xl p-4 text-center">
                <p className="text-[10px] text-muted-foreground uppercase">Neutral</p>
                <p className="text-2xl font-bold font-mono text-neutral">{sortedSectors.length - bullishCount - bearishCount}</p>
              </div>
            </div>

            {/* Sector Heatmap Bar */}
            <div className="glass-card rounded-xl p-5">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4">Sector Performance Map</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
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
                      className={`rounded-lg border p-3 text-center transition-all hover:scale-[1.02] ${bg}`}
                    >
                      <p className="text-xs font-semibold">{s.sector}</p>
                      <p className={`mt-1 text-base font-bold font-mono ${s.changeToday >= 0 ? "text-bullish" : "text-bearish"}`}>
                        {s.changeToday >= 0 ? "+" : ""}{s.changeToday.toFixed(1)}%
                      </p>
                      <span className={`inline-block mt-1 rounded-full px-2 py-0.5 text-[9px] font-bold ${trendColors[s.trend] || ''}`}>
                        {s.trend}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Detailed Sector Cards */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Detailed Sector Analysis</h3>
              {sortedSectors.map((s) => {
                const isOpen = expanded === s.sector;
                return (
                  <div key={s.sector} className="glass-card rounded-xl overflow-hidden">
                    <button
                      onClick={() => setExpanded(isOpen ? null : s.sector)}
                      className="w-full flex items-center justify-between p-4 hover:bg-muted/20 transition-colors text-left"
                    >
                      <div className="flex items-center gap-4">
                        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${s.changeToday >= 0 ? 'bg-bullish/10' : 'bg-bearish/10'}`}>
                          {s.changeToday >= 0 ? (
                            <TrendingUp className="h-5 w-5 text-bullish" />
                          ) : (
                            <TrendingDown className="h-5 w-5 text-bearish" />
                          )}
                        </div>
                        <div>
                          <p className="text-base font-bold">{s.sector}</p>
                          <p className={`text-xs font-semibold ${s.changeToday >= 0 ? "text-bullish" : "text-bearish"}`}>
                            {s.changeToday >= 0 ? "+" : ""}{s.changeToday.toFixed(2)}% today
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right hidden sm:block">
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${trendColors[s.trend] || ''}`}>{s.trend}</span>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] text-muted-foreground">Confidence</p>
                          <p className="text-sm font-bold font-mono text-primary">{s.confidence}%</p>
                        </div>
                        {isOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-4 pb-4 space-y-4 border-t border-border/30 pt-3">
                        <p className="text-sm text-foreground/80">{s.summary}</p>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="rounded-lg bg-muted/50 p-3">
                            <p className="text-[10px] font-semibold text-muted-foreground mb-1">1-Month Outlook</p>
                            <p className="text-xs text-foreground/80">{s.outlook1M}</p>
                          </div>
                          <div className="rounded-lg bg-muted/50 p-3">
                            <p className="text-[10px] font-semibold text-muted-foreground mb-1">3-Month Outlook</p>
                            <p className="text-xs text-foreground/80">{s.outlook3M}</p>
                          </div>
                        </div>

                        {s.topStocks?.length > 0 && (
                          <div>
                            <p className="text-[10px] font-semibold text-muted-foreground mb-1.5">Top Stocks</p>
                            <div className="flex flex-wrap gap-1.5">
                              {s.topStocks.map((sym) => (
                                <Link
                                  key={sym}
                                  to={`/stock/${sym}`}
                                  className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                                >
                                  {sym}
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                          <div className="rounded-lg border border-bullish/20 bg-bullish/5 p-3">
                            <p className="text-[10px] font-semibold text-bullish mb-1">Key Drivers</p>
                            <ul className="space-y-0.5">
                              {(s.keyDrivers || []).map((d, i) => (
                                <li key={i} className="text-[11px] text-foreground/70">▲ {d}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="rounded-lg border border-bearish/20 bg-bearish/5 p-3">
                            <p className="text-[10px] font-semibold text-bearish mb-1">Risks</p>
                            <ul className="space-y-0.5">
                              {(s.risks || []).map((r, i) => (
                                <li key={i} className="text-[11px] text-foreground/70">▼ {r}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        {/* Confidence bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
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
