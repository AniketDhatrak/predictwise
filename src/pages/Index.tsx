import { useState, useCallback, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, Brain, BarChart3, Shield, TrendingUp, TrendingDown,
  Zap, Sparkles, Wifi, WifiOff, PieChart, Eye, Flame, ArrowUpRight,
  ArrowDownRight, RefreshCw, Activity,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import StockCard from "@/components/StockCard";
import SentimentBadge from "@/components/SentimentBadge";
import AIChatPanel from "@/components/AIChatPanel";
import { topPicks } from "@/data/mockData";
import { useMarketData } from "@/hooks/useMarketData";

const features = [
  { icon: Brain, title: "8-Model AI Ensemble", desc: "LSTM, Prophet, XGBoost, and 5 more models combine predictions for maximum accuracy.", link: "/ai-performance" },
  { icon: Zap, title: "Swing Trade Scanner", desc: "AI identifies short-term momentum plays with entry, target, and stop-loss levels.", link: "/ai-intelligence" },
  { icon: Flame, title: "Compounder Finder", desc: "Discover stocks with 5-year compounding potential backed by strong fundamentals.", link: "/ai-intelligence" },
  { icon: Eye, title: "Anomaly Detection", desc: "Real-time detection of unusual trading patterns and potential market manipulation.", link: "/ai-intelligence" },
  { icon: PieChart, title: "Portfolio Optimizer", desc: "AI-powered diversification analysis with rebalancing recommendations.", link: "/portfolio" },
  { icon: Shield, title: "Market Risk Monitor", desc: "Crash probability scoring and macro risk analysis across all sectors.", link: "/ai-intelligence" },
];

const Index = () => {
  const { isLive, isError, liveData, niftyValue: nVal, niftyChange: nChg, sensexValue: sVal, sensexChange: sChg, sentiment, sectors, advancers, decliners } = useMarketData();

  const enrichedPicks = useMemo(() => {
    if (!liveData?.stocks) return topPicks;
    return topPicks.map((stock) => {
      const live = liveData.stocks[stock.symbol];
      if (!live) return stock;
      return { ...stock, cmp: live.cmp, change: live.change, changePct: live.changePct };
    });
  }, [liveData]);

  const [summary, setSummary] = useState("");
  const [isSummaryLoading, setIsSummaryLoading] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);

  const fetchSummary = useCallback(async () => {
    if (!isLive) return; // Don't generate summary without live data
    setIsSummaryLoading(true);
    setHasFetched(true);
    setSummary("");

    const topGainers = [...enrichedPicks].sort((a, b) => b.changePct - a.changePct).slice(0, 3);
    const topLosers = [...enrichedPicks].sort((a, b) => a.changePct - b.changePct).slice(0, 3);

    const prompt = `Give a brief daily market summary (120 words max) for Indian markets today. Be insightful and conversational.

NIFTY: ${nVal.toLocaleString("en-IN")} (${nChg > 0 ? "+" : ""}${nChg.toFixed(2)}%)
SENSEX: ${sVal.toLocaleString("en-IN")} (${sChg > 0 ? "+" : ""}${sChg.toFixed(2)}%)
Sentiment: ${sentiment}
Top gainers: ${topGainers.map(s => `${s.symbol} ${s.changePct > 0 ? '+' : ''}${s.changePct.toFixed(2)}%`).join(", ")}
Top losers: ${topLosers.map(s => `${s.symbol} ${s.changePct.toFixed(2)}%`).join(", ")}
Strong sectors: ${sectors.filter(s => s.momentum === "Strong").map(s => `${s.name} +${s.change}%`).join(", ") || "None"}
Weak sectors: ${sectors.filter(s => s.momentum === "Weak").map(s => `${s.name} ${s.change}%`).join(", ") || "None"}`;

    try {
      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stock-chat`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ messages: [{ role: "user", content: prompt }], stockContext: "" }),
        }
      );
      if (!resp.ok || !resp.body) throw new Error("Failed");

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let result = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data: ")) continue;
          const json = line.slice(6).trim();
          if (json === "[DONE]") break;
          try {
            const parsed = JSON.parse(json);
            const c = parsed.choices?.[0]?.delta?.content;
            if (c) { result += c; setSummary(result); }
          } catch { buffer = line + "\n" + buffer; break; }
        }
      }
    } catch {
      setSummary("Unable to generate market summary at the moment.");
    } finally {
      setIsSummaryLoading(false);
    }
  }, [enrichedPicks, nVal, nChg, sVal, sChg, isLive, sentiment, sectors]);

  useEffect(() => {
    if (!hasFetched && isLive) fetchSummary();
  }, [hasFetched, fetchSummary, isLive]);

  const sortedPicks = [...enrichedPicks].sort((a, b) => b.aiScore - a.aiScore);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />

      {/* Hero */}
      <section className="container px-4 py-10 sm:py-16 lg:py-20">
        <div className="mx-auto max-w-4xl text-center">
          <div className="flex items-center justify-center gap-2 sm:gap-3 mb-4 sm:mb-6">
            <SentimentBadge sentiment={sentiment} size="lg" />
            {isLive ? (
              <span className="flex items-center gap-1.5 rounded-full bg-bullish/10 px-2.5 py-1 text-[10px] font-medium text-bullish sm:px-3 sm:text-xs">
                <Wifi className="h-3 w-3" /> Live
              </span>
            ) : (
              <span className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[10px] font-medium text-muted-foreground sm:px-3 sm:text-xs">
                <WifiOff className="h-3 w-3" /> {isError ? "Data unavailable" : "Loading..."}
              </span>
            )}
          </div>
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl md:text-4xl lg:text-5xl xl:text-6xl">
            AI-Powered <span className="gradient-text">Indian Stock</span> Intelligence
          </h1>
          <p className="mt-3 text-sm text-muted-foreground max-w-2xl mx-auto sm:mt-4 sm:text-base lg:text-lg">
            8-model hybrid ensemble predictions · Swing trade scanning · Anomaly detection · Portfolio optimization
          </p>
          <div className="mt-6 flex flex-col items-center gap-3 sm:mt-8 sm:flex-row sm:justify-center sm:gap-4">
            <Link to="/dashboard" className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-all hover:opacity-90 glow-primary sm:w-auto">
              Open Dashboard <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/ai-intelligence" className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 py-3 text-sm font-semibold transition-all hover:bg-muted sm:w-auto">
              <Zap className="h-4 w-4 text-primary" /> AI Intelligence Hub
            </Link>
            <Link to="/portfolio" className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 py-3 text-sm font-semibold transition-all hover:bg-muted sm:w-auto">
              <PieChart className="h-4 w-4 text-primary" /> Portfolio Optimizer
            </Link>
          </div>
        </div>
      </section>

      {/* Live Market Overview */}
      <section className="container px-4 pb-8 sm:pb-10">
        <div className="grid gap-3 grid-cols-2 sm:gap-4 lg:grid-cols-4">
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">NIFTY 50</p>
            {nVal > 0 ? (
              <>
                <p className="mt-1 text-lg font-bold font-mono sm:text-2xl">{nVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
                <p className={`flex items-center gap-1 text-xs font-semibold sm:text-sm ${nChg >= 0 ? "text-bullish" : "text-bearish"}`}>
                  {nChg >= 0 ? <ArrowUpRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : <ArrowDownRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
                  {nChg >= 0 ? "+" : ""}{nChg.toFixed(2)}%
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Loading...</p>
            )}
          </div>
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">SENSEX</p>
            {sVal > 0 ? (
              <>
                <p className="mt-1 text-lg font-bold font-mono sm:text-2xl">{sVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
                <p className={`flex items-center gap-1 text-xs font-semibold sm:text-sm ${sChg >= 0 ? "text-bullish" : "text-bearish"}`}>
                  {sChg >= 0 ? <ArrowUpRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : <ArrowDownRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
                  {sChg >= 0 ? "+" : ""}{sChg.toFixed(2)}%
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Loading...</p>
            )}
          </div>
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Market Breadth</p>
            {isLive ? (
              <>
                <div className="mt-1 flex items-end gap-3">
                  <div>
                    <span className="text-base font-bold text-bullish sm:text-lg">{advancers}</span>
                    <span className="text-xs text-muted-foreground ml-1">▲</span>
                  </div>
                  <div>
                    <span className="text-base font-bold text-bearish sm:text-lg">{decliners}</span>
                    <span className="text-xs text-muted-foreground ml-1">▼</span>
                  </div>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-muted flex overflow-hidden">
                  <div className="h-full bg-bullish rounded-l-full" style={{ width: `${(advancers / Math.max(1, advancers + decliners)) * 100}%` }} />
                  <div className="h-full bg-bearish rounded-r-full flex-1" />
                </div>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Loading...</p>
            )}
          </div>
          <div className="glass-card rounded-xl p-4 sm:p-5">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Market Sentiment</p>
            <div className="mt-2">
              <SentimentBadge sentiment={sentiment} size="md" />
            </div>
          </div>
        </div>
      </section>

      {/* AI Market Summary */}
      <section className="container px-4 pb-8 sm:pb-10">
        <div className="glass-card rounded-xl p-4 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
              <Sparkles className="h-4 w-4 text-primary" /> AI Market Summary
            </h3>
            <button
              onClick={fetchSummary}
              disabled={isSummaryLoading || !isLive}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isSummaryLoading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
          {!isLive ? (
            <p className="text-sm text-muted-foreground py-2">Waiting for live market data...</p>
          ) : isSummaryLoading && !summary ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
              Analyzing live market data...
            </div>
          ) : summary ? (
            <div className="prose prose-sm prose-invert max-w-none text-xs sm:text-sm [&_p]:mb-1 [&_strong]:text-foreground">
              <ReactMarkdown>{summary}</ReactMarkdown>
            </div>
          ) : null}
        </div>
      </section>

      {/* Sector Heatmap - live computed */}
      <section className="container px-4 pb-8 sm:pb-10">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold sm:text-xl">Sector Performance</h2>
          <Link to="/sectors" className="text-xs font-medium text-primary hover:underline sm:text-sm">
            Detailed Analysis →
          </Link>
        </div>
        {sectors.length > 0 ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {sectors.map((s) => {
              const bg = s.change > 1.5
                ? "bg-bullish/20 border-bullish/30 text-bullish"
                : s.change > 0
                ? "bg-bullish/10 border-bullish/20 text-bullish"
                : s.change > -0.5
                ? "bg-neutral/10 border-neutral/20 text-neutral"
                : "bg-bearish/10 border-bearish/20 text-bearish";
              return (
                <Link key={s.name} to="/sectors" className={`rounded-lg border p-2.5 sm:p-3 text-center transition-all hover:scale-105 ${bg}`}>
                  <p className="text-[10px] font-semibold sm:text-xs">{s.name}</p>
                  <p className="mt-0.5 text-xs font-bold font-mono sm:mt-1 sm:text-sm">{s.change >= 0 ? "+" : ""}{s.change.toFixed(1)}%</p>
                  <p className="text-[8px] text-muted-foreground sm:text-[9px]">{s.momentum}</p>
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-8">Loading sector data...</p>
        )}
      </section>

      {/* Top AI Picks */}
      <section className="container px-4 pb-12 sm:pb-16">
        <div className="mb-4 flex items-center justify-between sm:mb-6">
          <div>
            <h2 className="text-lg font-bold sm:text-xl">Top AI Picks</h2>
            <p className="text-[10px] text-muted-foreground sm:text-xs">Highest AI confidence scores · Updated with {isLive ? "live" : "latest"} prices</p>
          </div>
          <Link to="/dashboard" className="text-xs font-medium text-primary hover:underline sm:text-sm">
            View all →
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {sortedPicks.slice(0, 6).map((stock) => (
            <StockCard key={stock.id} stock={stock} />
          ))}
        </div>
      </section>

      {/* Features Grid */}
      <section className="border-t border-border/50 bg-muted/30">
        <div className="container px-4 py-10 sm:py-16">
          <h2 className="mb-2 text-center text-xl font-bold sm:text-2xl">AI-Powered Investment Intelligence</h2>
          <p className="text-center text-xs text-muted-foreground mb-8 sm:text-sm sm:mb-10">Everything you need for smarter investing decisions</p>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, desc, link }) => (
              <Link key={title} to={link} className="glass-card rounded-xl p-5 sm:p-6 transition-all hover:border-primary/30 hover:shadow-lg group">
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 group-hover:bg-primary/20 transition-colors sm:mb-4 sm:h-10 sm:w-10">
                  <Icon className="h-4 w-4 text-primary sm:h-5 sm:w-5" />
                </div>
                <h3 className="mb-1 text-sm font-bold sm:mb-1.5 sm:text-base">{title}</h3>
                <p className="text-xs text-muted-foreground sm:text-sm">{desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border/50 py-6 text-center text-[10px] text-muted-foreground sm:py-8 sm:text-xs">
        <div className="container px-4">
          PredictWise AI — AI-powered investment intelligence for Indian markets. Not financial advice.
        </div>
      </footer>

      <AIChatPanel />
    </div>
  );
};

export default Index;
