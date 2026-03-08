import { Link } from "react-router-dom";
import { ArrowRight, Brain, BarChart3, Shield, TrendingUp } from "lucide-react";
import Navbar from "@/components/Navbar";
import MarketTicker from "@/components/MarketTicker";
import StockCard from "@/components/StockCard";
import SentimentBadge from "@/components/SentimentBadge";
import { topPicks, marketSentiment, niftyValue, niftyChange } from "@/data/mockData";

const steps = [
  { icon: BarChart3, title: "Data Aggregation", desc: "We pull fundamentals, technicals, and sentiment across 500+ Indian stocks in real-time." },
  { icon: Brain, title: "AI Analysis", desc: "Our ML engine scores each stock on 20+ parameters including ROE, RSI, volume patterns & news." },
  { icon: Shield, title: "Smart Picks", desc: "Get daily recommendations with confidence scores, expected returns & explainable reasoning." },
];

const Index = () => (
  <div className="min-h-screen bg-background">
    <Navbar />
    <MarketTicker />

    {/* Hero */}
    <section className="container py-20 text-center">
      <div className="mx-auto max-w-3xl">
        <SentimentBadge sentiment={marketSentiment} size="lg" />
        <h1 className="mt-6 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl md:text-5xl lg:text-6xl">
          AI-Powered <span className="gradient-text">Indian Stock</span> Intelligence
        </h1>
        <p className="mt-4 text-lg text-muted-foreground">
          Discover fundamentally strong stocks with expected returns.
          Powered by machine learning across technicals, fundamentals & sentiment.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 font-semibold text-primary-foreground transition-all hover:opacity-90 glow-primary"
          >
            Open Dashboard <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/stocks"
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-6 py-3 font-semibold transition-all hover:bg-muted"
          >
            All Stocks
          </Link>
        </div>
        <div className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <TrendingUp className="h-4 w-4 text-bullish" />
          NIFTY 50: <span className="font-mono font-semibold text-foreground">{niftyValue.toLocaleString("en-IN")}</span>
          <span className="font-semibold text-bullish">+{niftyChange}%</span>
        </div>
      </div>
    </section>

    {/* Top AI Picks */}
    <section className="container pb-16">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Top AI Picks Today</h2>
          <p className="text-sm text-muted-foreground">Highest confidence stocks selected by our AI engine</p>
        </div>
        <Link to="/dashboard" className="text-sm font-medium text-primary hover:underline">
          View all →
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {topPicks.slice(0, 3).map((stock) => (
          <StockCard key={stock.id} stock={stock} />
        ))}
      </div>
    </section>

    {/* How it works */}
    <section className="border-t border-border/50 bg-muted/30">
      <div className="container py-16">
        <h2 className="mb-10 text-center text-2xl font-bold">How PredictWise AI Works</h2>
        <div className="grid gap-6 sm:grid-cols-3">
          {steps.map(({ icon: Icon, title, desc }, i) => (
            <div key={title} className="glass-card rounded-xl p-6 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                <Icon className="h-6 w-6 text-primary" />
              </div>
              <div className="mb-2 text-xs font-bold text-primary">STEP {i + 1}</div>
              <h3 className="mb-2 text-lg font-bold">{title}</h3>
              <p className="text-sm text-muted-foreground">{desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>

    {/* Footer */}
    <footer className="border-t border-border/50 py-8 text-center text-xs text-muted-foreground">
      <div className="container">
        PredictWise AI — For educational purposes only. Not financial advice. Data is simulated.
      </div>
    </footer>
  </div>
);

export default Index;
