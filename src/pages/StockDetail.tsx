import { useParams, Link } from "react-router-dom";
import { ArrowLeft, TrendingUp, TrendingDown, Shield, AlertTriangle, Zap, CheckCircle2 } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import Navbar from "@/components/Navbar";
import SentimentBadge from "@/components/SentimentBadge";
import AIStockInsight from "@/components/AIStockInsight";
import AIChatPanel from "@/components/AIChatPanel";
import { allStocks, priceHistory, marketSentiment } from "@/data/mockData";

const riskConfig = {
  Low: { icon: Shield, className: "text-bullish" },
  Medium: { icon: AlertTriangle, className: "text-neutral" },
  High: { icon: Zap, className: "text-bearish" },
};

const ScoreBar = ({ label, value, max = 100 }: { label: string; value: number; max?: number }) => (
  <div className="space-y-1">
    <div className="flex justify-between text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold font-mono">{value}{max === 100 ? "%" : ""}</span>
    </div>
    <div className="h-1.5 rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary" style={{ width: `${(value / max) * 100}%` }} />
    </div>
  </div>
);

const StockDetail = () => {
  const { id } = useParams();
  const stock = allStocks.find(s => s.id === id);

  if (!stock) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container py-20 text-center">
          <p className="text-muted-foreground">Stock not found.</p>
          <Link to="/dashboard" className="mt-4 inline-block text-primary hover:underline">Back to Dashboard</Link>
        </div>
      </div>
    );
  }

  const Risk = riskConfig[stock.riskLevel];
  const RiskIcon = Risk.icon;
  const isPositive = stock.changePct >= 0;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container py-8">
        <Link to="/dashboard" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>

        {/* Header */}
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold">{stock.symbol}</h1>
            <p className="text-muted-foreground">{stock.name} · {stock.sector}</p>
          </div>
          <div className="text-right">
            <p className="text-3xl font-bold font-mono">₹{stock.cmp.toLocaleString("en-IN")}</p>
            <p className={`flex items-center justify-end gap-1 text-sm font-semibold ${isPositive ? "text-bullish" : "text-bearish"}`}>
              {isPositive ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
              {isPositive ? "+" : ""}{stock.change.toFixed(2)} ({isPositive ? "+" : ""}{stock.changePct.toFixed(2)}%)
            </p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          {/* Chart */}
          <div className="space-y-6">
            <div className="glass-card rounded-xl p-5">
              <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Price Chart (90 Days)</h3>
              <ResponsiveContainer width="100%" height={320}>
                <LineChart data={priceHistory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(222 20% 16%)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={v => v.slice(5)} stroke="hsl(215 15% 55%)" />
                  <YAxis tick={{ fontSize: 10 }} stroke="hsl(215 15% 55%)" domain={["auto", "auto"]} />
                  <Tooltip
                    contentStyle={{ background: "hsl(222 30% 10%)", border: "1px solid hsl(222 20% 16%)", borderRadius: 8, fontSize: 12 }}
                    labelStyle={{ color: "hsl(215 15% 55%)" }}
                  />
                  <Line type="monotone" dataKey="price" stroke="hsl(174 62% 47%)" strokeWidth={2} dot={false} name="Actual" />
                  <Line type="monotone" dataKey="predicted" stroke="hsl(152 69% 45%)" strokeWidth={2} strokeDasharray="5 5" dot={false} name="AI Predicted" />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Expected Return Timeline */}
            <div className="glass-card rounded-xl p-5">
              <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Expected Return Timeline</h3>
              <div className="grid grid-cols-3 gap-4">
                {[
                  { label: "1 Month", val: stock.expectedReturn1M },
                  { label: "3 Months", val: stock.expectedReturn3M },
                  { label: "1 Year", val: stock.expectedReturn1Y },
                ].map(({ label, val }) => (
                  <div key={label} className="rounded-lg bg-muted/50 p-4 text-center">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="mt-1 text-2xl font-bold text-bullish">+{val}%</p>
                  </div>
                ))}
              </div>
            </div>

            {/* AI Insight */}
            <AIStockInsight stock={stock} />

            {/* Why this stock */}
            <div className="glass-card rounded-xl p-5">
              <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Why This Stock?</h3>
              <ul className="space-y-2">
                {stock.reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Sidebar scores */}
          <div className="space-y-6">
            <div className="glass-card rounded-xl p-5">
              <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">AI Analysis</h3>
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm text-muted-foreground">AI Confidence</span>
                <span className="text-2xl font-bold text-primary">{stock.aiScore}%</span>
              </div>
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Risk Level</span>
                <span className={`flex items-center gap-1 font-semibold ${Risk.className}`}>
                  <RiskIcon className="h-4 w-4" /> {stock.riskLevel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Market Sentiment</span>
                <SentimentBadge sentiment={marketSentiment} size="sm" />
              </div>
            </div>

            <div className="glass-card rounded-xl p-5">
              <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Fundamentals</h3>
              <div className="space-y-3">
                <ScoreBar label="ROE" value={stock.fundamentals.roe} />
                <ScoreBar label="ROCE" value={stock.fundamentals.roce} />
                <ScoreBar label="Revenue Growth" value={stock.fundamentals.revenueGrowth} max={30} />
                <ScoreBar label="Profit Growth" value={stock.fundamentals.profitGrowth} max={40} />
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Debt/Equity</span>
                  <span className="font-semibold font-mono">{stock.fundamentals.debtToEquity}</span>
                </div>
              </div>
            </div>

            <div className="glass-card rounded-xl p-5">
              <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Technicals</h3>
              <div className="space-y-3">
                <ScoreBar label="RSI" value={stock.technicals.rsi} />
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">20 DMA</span>
                  <span className="font-semibold font-mono">₹{stock.technicals.ma20.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">50 DMA</span>
                  <span className="font-semibold font-mono">₹{stock.technicals.ma50.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">200 DMA</span>
                  <span className="font-semibold font-mono">₹{stock.technicals.ma200.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Volume Breakout</span>
                  <span className={`font-semibold ${stock.technicals.volumeBreakout ? "text-bullish" : "text-muted-foreground"}`}>
                    {stock.technicals.volumeBreakout ? "Yes ✓" : "No"}
                  </span>
                </div>
              </div>
            </div>

            <div className="glass-card rounded-xl p-5">
              <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Sentiment</h3>
              <ScoreBar label="News Sentiment Score" value={stock.sentimentScore} />
            </div>
          </div>
        </div>
      </div>
      <AIChatPanel />
    </div>
  );
};

export default StockDetail;
