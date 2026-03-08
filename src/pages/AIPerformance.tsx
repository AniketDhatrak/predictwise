import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Brain, Target, Trophy, TrendingUp, TrendingDown, BarChart3,
  Activity, Zap, Clock, ChevronRight, Loader2, AlertTriangle
} from "lucide-react";
import Navbar from "@/components/Navbar";
import AIChatPanel from "@/components/AIChatPanel";
import { useDashboardData, type DashboardData } from "@/hooks/useStockPrediction";

const AIPerformanceDashboard = () => {
  const { data, isLoading, isError } = useDashboardData();

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container py-8 space-y-8">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-extrabold flex items-center gap-3 sm:text-3xl sm:text-3xl sm:text-3xl">
            <Brain className="h-8 w-8 text-primary" />
            AI Performance Dashboard
          </h1>
          <p className="text-muted-foreground mt-1">
            Real-time accuracy metrics, prediction history, and leaderboard
          </p>
        </div>

        {isLoading && (
          <div className="flex items-center justify-center py-20 gap-3 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            Loading AI performance data...
          </div>
        )}

        {isError && (
          <div className="flex items-center justify-center py-20 gap-3 text-muted-foreground">
            <AlertTriangle className="h-5 w-5 text-bearish" />
            Failed to load dashboard data. Predictions will appear here once the system has made and evaluated some predictions.
          </div>
        )}

        {data && <DashboardContent data={data} />}
      </div>
      <AIChatPanel />
    </div>
  );
};

function DashboardContent({ data }: { data: DashboardData }) {
  return (
    <div className="space-y-8">
      {/* AI vs Market Hero */}
      {data.aiVsMarket && (
        <div className="glass-card rounded-xl p-6 border-2 border-primary/20">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">AI vs Market</h2>
            <span className="ml-auto text-[10px] text-muted-foreground">Latest evaluated prediction</span>
          </div>
          <div cl1 gap-4 sm:grid-cols-3 sm:sName="gri1 gap-4 sm:grid-cols-3 sm:grid-cols-3 gap-6">
            <div className="text-center">
              <p className="text-xs text-muted-foreground mb-1">AI Predicted</p>
              <p className="text-2xl font-bold font-mono">₹{data.aiVsMarket.predicted.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
              <p className="text-[10px] text-muted-foreground">{data.aiVsMarket.symbol}</p>
            </div>
            <div className="text-center flex flex-col items-center justify-center">
              <p className="text-xs text-muted-foreground mb-1">Accuracy</p>
              <p className={`text-3xl font-extrabold font-mono ${data.aiVsMarket.accuracy >= 95 ? "text-bullish" : data.aiVsMarket.accuracy >= 85 ? "text-primary" : "text-neutral"}`}>
                {data.aiVsMarket.accuracy.toFixed(2)}%
              </p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground mb-1">Actual Close</p>
              <p className="text-2xl font-bold font-mono">₹{data.aiVsMarket.actual.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
              <p className="text-[10px] text-muted-foreground">{new Date(data.aiVsMarket.date).toLocaleDateString("en-IN")}</p>
            </div>
          </div>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard icon={BarChart3} label="Total Predictions" value={data.totalPredictions.toLocaleString()} color="text-primary" />
        <StatCard icon={Target} label="Evaluated" value={data.evaluatedPredictions.toLocaleString()} color="text-chart-2" />
        <StatCard icon={TrendingUp} label="Overall Accuracy" value={`${data.overallAccuracy.toFixed(1)}%`} color="text-bullish" />
        <StatCard icon={Activity} label="Avg Error" value={`${data.avgError.toFixed(2)}%`} color="text-neutral" />
      </div>

      <div class4ame="grid gap-6 lg:grid-cols-[1fr_380px]">
        {/* Daily Prediction Results */}
        <div className="glass-card rounded-xl p-5 space-y-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            <Clock className="h-4 w-4 text-primary" /> Recent Prediction Results
          </h3>

          {data.dailyResults.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              No evaluated predictions yet. Results will appear here as the system verifies predictions against actual prices.
            </p>
          ) : (
            <div className="space-y-2">
              {data.dailyResults.map((r, i) => (
                <Link
                  to={`/stock/${r.symbol}`}
                  key={i}
                  className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/30 p-4 hover:bg-muted/50 transition-colors group"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">{r.symbol}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        r.signal === "Strong Buy" || r.signal === "Buy"
                          ? "text-bullish bg-bullish/10"
                          : r.signal === "Hold"
                            ? "text-neutral bg-neutral/10"
                            : "text-bearish bg-bearish/10"
                      }`}>
                        {r.signal}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span>Predicted: <span className="font-mono font-semibold text-foreground">₹{r.predictedPrice.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</span></span>
                      <span>→</span>
                      <span>Actual: <span className="font-mono font-semibold text-foreground">₹{r.actualPrice.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</span></span>
                    </div>
                    <p className="text-[10px] text-muted-foreground">{new Date(r.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {/* Confidence meter */}
                    <div className="text-center">
                      <p className="text-[9px] text-muted-foreground">Confidence</p>
                      <div className="mt-1 h-8 w-8 rounded-full border-2 flex items-center justify-center" style={{
                        borderColor: r.confidence >= 70
                          ? "hsl(var(--bullish))"
                          : r.confidence >= 50
                            ? "hsl(var(--neutral))"
                            : "hsl(var(--bearish))",
                      }}>
                        <span className="text-[10px] font-bold font-mono">{r.confidence}</span>
                      </div>
                    </div>
                    {/* Accuracy badge */}
                    <div className={`rounded-lg px-3 py-2 text-center min-w-[60px] ${
                      r.accuracy >= 95 ? "bg-bullish/10" : r.accuracy >= 85 ? "bg-primary/10" : r.accuracy >= 70 ? "bg-neutral/10" : "bg-bearish/10"
                    }`}>
                      <p className={`text-lg font-extrabold font-mono ${
                        r.accuracy >= 95 ? "text-bullish" : r.accuracy >= 85 ? "text-primary" : r.accuracy >= 70 ? "text-neutral" : "text-bearish"
                      }`}>
                        {r.accuracy.toFixed(1)}%
                      </p>
                      <p className="text-[9px] text-muted-foreground">accuracy</p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground/40 group-hover:text-foreground transition-colors" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Leaderboard */}
        <div className="space-y-6">
          <div className="glass-card rounded-xl p-5 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              <Trophy className="h-4 w-4 text-chart-4" /> Best AI Predictions
            </h3>

            {data.leaderboard.length === 0 ? (
              <p className="text-center text-sm text-muted-foreground py-6">
                Leaderboard builds as predictions are verified.
              </p>
            ) : (
              <div className="space-y-2">
                {data.leaderboard.slice(0, 10).map((entry, i) => (
                  <Link
                    to={`/stock/${entry.symbol}`}
                    key={entry.symbol}
                    className="flex items-center gap-3 rounded-lg bg-muted/30 p-3 hover:bg-muted/50 transition-colors"
                  >
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${
                      i === 0 ? "bg-chart-4/20 text-chart-4" : i === 1 ? "bg-muted text-foreground" : i === 2 ? "bg-chart-3/20 text-chart-3" : "bg-muted/50 text-muted-foreground"
                    }`}>
                      {i + 1}
                    </span>
                    <span className="flex-1 text-sm font-bold">{entry.symbol}</span>
                    <span className={`text-sm font-extrabold font-mono ${entry.accuracy >= 90 ? "text-bullish" : entry.accuracy >= 75 ? "text-primary" : "text-neutral"}`}>
                      {entry.accuracy.toFixed(1)}%
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Worst Predictions */}
          {data.leaderboard.length > 3 && (
            <div className="glass-card rounded-xl p-5 space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                <TrendingDown className="h-4 w-4 text-bearish" /> Least Accurate
              </h3>
              <div className="space-y-2">
                {data.leaderboard.slice(-3).reverse().map((entry) => (
                  <Link
                    to={`/stock/${entry.symbol}`}
                    key={entry.symbol}
                    className="flex items-center gap-3 rounded-lg bg-muted/30 p-3 hover:bg-muted/50 transition-colors"
                  >
                    <span className="flex-1 text-sm font-bold">{entry.symbol}</span>
                    <span className="text-xs text-muted-foreground font-mono">err: {entry.avgError.toFixed(1)}%</span>
                    <span className="text-sm font-bold font-mono text-bearish">{entry.accuracy.toFixed(1)}%</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color }: { icon: typeof Brain; label: string; value: string; color: string }) {
  return (
    <div className="glass-card rounded-xl p-5">
      <div className="flex items-center gap-2 mb-2">
        <Icon className={`h-4 w-4 ${color}`} />
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <p className="text-2xl font-extrabold font-mono">{value}</p>
    </div>
  );
}

export default AIPerformanceDashboard;
