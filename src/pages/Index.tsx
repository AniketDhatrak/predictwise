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
import {
  topPicks, allStocks, sectors, marketSentiment,
  niftyValue, niftyChange, sensexValue, sensexChange,
} from "@/data/mockData";
import { useLiveQuotes } from "@/hooks/useLiveStockData";

const features = [
  { icon: Brain, title: "8-Model AI Ensemble", desc: "LSTM, Prophet, XGBoost, and 5 more models combine predictions for maximum accuracy.", link: "/ai-performance" },
  { icon: Zap, title: "Swing Trade Scanner", desc: "AI identifies short-term momentum plays with entry, target, and stop-loss levels.", link: "/ai-intelligence" },
  { icon: Flame, title: "Compounder Finder", desc: "Discover stocks with 5-year compounding potential backed by strong fundamentals.", link: "/ai-intelligence" },
  { icon: Eye, title: "Anomaly Detection", desc: "Real-time detection of unusual trading patterns and potential market manipulation.", link: "/ai-intelligence" },
  { icon: PieChart, title: "Portfolio Optimizer", desc: "AI-powered diversification analysis with rebalancing recommendations.", link: "/portfolio" },
  { icon: Shield, title: "Market Risk Monitor", desc: "Crash probability scoring and macro risk analysis across all sectors.", link: "/ai-intelligence" },
];

const Index = () => {
  const stockSymbols = useMemo(() => topPicks.map((s) => s.symbol), []);
  const { data: liveData, isError: isLiveError } = useLiveQuotes(stockSymbols);
  const isLive = !!liveData && !isLiveError;

  // Merge live data into picks
  const enrichedPicks = useMemo(() => {
    if (!liveData?.stocks) return topPicks;
    return topPicks.map((stock) => {
      const live = liveData.stocks[stock.symbol];
      if (!live) return stock;
      return { ...stock, cmp: live.cmp, change: live.change, changePct: live.changePct };
    });
  }, [liveData]);

  const liveNifty = liveData?.indices?.nifty;
  const liveSensex = liveData?.indices?.sensex;
  const nVal = liveNifty?.value ?? niftyValue;
  const nChg = liveNifty?.changePct ?? niftyChange;
  const sVal = liveSensex?.value ?? sensexValue;
  const sChg = liveSensex?.changePct ?? sensexChange;

  // AI Market Summary (auto-fetch on mount)
  const [summary, setSummary] = useState("");
  const [isSummaryLoading, setIsSummaryLoading] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);

  const fetchSummary = useCallback(async () => {
    setIsSummaryLoading(true);
    setHasFetched(true);
    setSummary("");

    const topGainers = [...enrichedPicks].sort((a, b) => b.changePct - a.changePct).slice(0, 3);
    const topLosers = [...enrichedPicks].sort((a, b) => a.changePct - b.changePct).slice(0, 3);

    const prompt = `Give a brief daily market summary (120 words max) for Indian markets today. Be insightful and conversational.

NIFTY: ${nVal.toLocaleString("en-IN")} (${nChg > 0 ? "+" : ""}${nChg.toFixed(2)}%)
SENSEX: ${sVal.toLocaleString("en-IN")} (${sChg > 0 ? "+" : ""}${sChg.toFixed(2)}%)
Sentiment: ${marketSentiment}
Top gainers: ${topGainers.map(s => `${s.symbol} ${s.changePct > 0 ? '+' : ''}${s.changePct.toFixed(2)}%`).join(", ")}
Top losers: ${topLosers.map(s => `${s.symbol} ${s.changePct.toFixed(2)}%`).join(", ")}
Strong sectors: ${sectors.filter(s => s.momentum === "Strong").map(s => `${s.name} +${s.change}%`).join(", ")}
Weak sectors: ${sectors.filter(s => s.momentum === "Weak").map(s => `${s.name} ${s.change}%`).join(", ")}`;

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
  }, [enrichedPicks, nVal, nChg, sVal, sChg]);

  // Auto-fetch summary on mount
  useEffect(() => {
    if (!hasFetched) fetchSummary();
  }, [hasFetched, fetchSummary]);

  // Sort by best performers
  const sortedPicks = [...enrichedPicks].sort((a, b) => b.aiScore - a.aiScore);

  // Sector performance from live
  const advancers = enrichedPicks.filter(s => s.changePct > 0).length;
  const decliners = enrichedPicks.filter(s => s.changePct < 0).length;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketTicker />

      {/* Hero */}
      <section className="container py-16 sm:py-20">
        <div className="mx-auto max-w-4xl text-center">
          <div className="flex items-center justify-center gap-3 mb-6">
            <SentimentBadge sentiment={marketSentiment} size="lg" />
            {isLive ? (
              <span className="flex items-center gap-1.5 rounded-full bg-bullish/10 px-3 py-1 text-xs font-medium text-bullish">
                <Wifi className="h-3 w-3" /> Live
              </span>
            ) : (
              <span className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                <WifiOff className="h-3 w-3" /> {isLiveError ? "Mock data" : "Loading..."}
              </span>
            )}
          </div>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl md:text-5xl lg:text-6xl">
            AI-Powered <span className="gradient-text">Indian Stock</span> Intelligence
          </h1>
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto">
            8-model hybrid ensemble predictions · Swing trade scanning · Anomaly detection · Portfolio optimization — all powered by advanced AI.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link to="/dashboard" className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 font-semibold text-primary-foreground transition-all hover:opacity-90 glow-primary">
              Open Dashboard <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/ai-intelligence" className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-6 py-3 font-semibold transition-all hover:bg-muted">
              <Zap className="h-4 w-4 text-primary" /> AI Intelligence Hub
            </Link>
            <Link to="/portfolio" className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-6 py-3 font-semibold transition-all hover:bg-muted">
              <PieChart className="h-4 w-4 text-primary" /> Portfolio Optimizer
            </Link>
          </div>
        </div>
      </section>

      {/* Live Market Overview */}
      <section className="container pb-10">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="glass-card rounded-xl p-5">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">NIFTY 50</p>
            <p className="mt-1 text-2xl font-bold font-mono">{nVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
            <p className={`flex items-center gap-1 text-sm font-semibold ${nChg >= 0 ? "text-bullish" : "text-bearish"}`}>
              {nChg >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
              {nChg >= 0 ? "+" : ""}{nChg.toFixed(2)}%
            </p>
          </div>
          <div className="glass-card rounded-xl p-5">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">SENSEX</p>
            <p className="mt-1 text-2xl font-bold font-mono">{sVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
            <p className={`flex items-center gap-1 text-sm font-semibold ${sChg >= 0 ? "text-bullish" : "text-bearish"}`}>
              {sChg >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
              {sChg >= 0 ? "+" : ""}{sChg.toFixed(2)}%
            </p>
          </div>
          <div className="glass-card rounded-xl p-5">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Market Breadth</p>
            <div className="mt-1 flex items-end gap-3">
              <div>
                <span className="text-lg font-bold text-bullish">{advancers}</span>
                <span className="text-xs text-muted-foreground ml-1">▲</span>
              </div>
              <div>
                <span className="text-lg font-bold text-bearish">{decliners}</span>
                <span className="text-xs text-muted-foreground ml-1">▼</span>
              </div>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-muted flex overflow-hidden">
              <div className="h-full bg-bullish rounded-l-full" style={{ width: `${(advancers / Math.max(1, advancers + decliners)) * 100}%` }} />
              <div className="h-full bg-bearish rounded-r-full flex-1" />
            </div>
          </div>
          <div className="glass-card rounded-xl p-5">
            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Market Sentiment</p>
            <div className="mt-2">
              <SentimentBadge sentiment={marketSentiment} size="md" />
            </div>
          </div>
        </div>
      </section>

      {/* AI Market Summary */}
      <section className="container pb-10">
        <div className="glass-card rounded-xl p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              <Sparkles className="h-4 w-4 text-primary" /> AI Market Summary
            </h3>
            <button
              onClick={fetchSummary}
              disabled={isSummaryLoading}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isSummaryLoading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
          {isSummaryLoading && !summary ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
              Analyzing live market data...
            </div>
          ) : summary ? (
            <div className="prose prose-sm prose-invert max-w-none text-sm [&_p]:mb-1 [&_strong]:text-foreground">
              <ReactMarkdown>{summary}</ReactMarkdown>
            </div>
          ) : null}
        </div>
      </section>

      {/* Sector Heatmap */}
      <section className="container pb-10">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Sector Performance</h2>
          <Link to="/sectors" className="text-sm font-medium text-primary hover:underline">
            Detailed Analysis →
          </Link>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          {sectors.map((s) => {
            const bg = s.change > 1.5
              ? "bg-bullish/20 border-bullish/30 text-bullish"
              : s.change > 0
              ? "bg-bullish/10 border-bullish/20 text-bullish"
              : s.change > -0.5
              ? "bg-neutral/10 border-neutral/20 text-neutral"
              : "bg-bearish/10 border-bearish/20 text-bearish";
            return (
              <Link key={s.name} to="/sectors" className={`rounded-lg border p-3 text-center transition-all hover:scale-105 ${bg}`}>
                <p className="text-xs font-semibold">{s.name}</p>
                <p className="mt-1 text-sm font-bold font-mono">{s.change >= 0 ? "+" : ""}{s.change.toFixed(1)}%</p>
                <p className="text-[9px] text-muted-foreground">{s.momentum}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Top AI Picks */}
      <section className="container pb-16">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold">Top AI Picks</h2>
            <p className="text-xs text-muted-foreground">Highest AI confidence scores · Updated with {isLive ? "live" : "latest"} prices</p>
          </div>
          <Link to="/dashboard" className="text-sm font-medium text-primary hover:underline">
            View all →
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sortedPicks.slice(0, 6).map((stock) => (
            <StockCard key={stock.id} stock={stock} />
          ))}
        </div>
      </section>

      {/* Features Grid */}
      <section className="border-t border-border/50 bg-muted/30">
        <div className="container py-16">
          <h2 className="mb-2 text-center text-2xl font-bold">AI-Powered Investment Intelligence</h2>
          <p className="text-center text-sm text-muted-foreground mb-10">Everything you need for smarter investing decisions</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, desc, link }) => (
              <Link key={title} to={link} className="glass-card rounded-xl p-6 transition-all hover:border-primary/30 hover:shadow-lg group">
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 group-hover:bg-primary/20 transition-colors">
                  <Icon className="h-5 w-5 text-primary" />
                </div>
                <h3 className="mb-1.5 text-base font-bold">{title}</h3>
                <p className="text-sm text-muted-foreground">{desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border/50 py-8 text-center text-xs text-muted-foreground">
        <div className="container">
          PredictWise AI — AI-powered investment intelligence for Indian markets. Not financial advice.
        </div>
      </footer>

      <AIChatPanel />
    </div>
  );
};

export default Index;
