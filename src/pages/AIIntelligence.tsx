import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Zap, TrendingUp, Shield, AlertTriangle, Activity, BarChart3,
  Brain, Target, Loader2, ArrowUpRight, ArrowDownRight, Eye,
  Gauge, ChevronDown, ChevronUp, Flame,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import AIChatPanel from "@/components/AIChatPanel";
import { useSwingScanner, useCompounderScanner, useAnomalyDetector, useMarketRisk } from "@/hooks/useMarketIntelligence";

const riskColors: Record<string, string> = {
  Low: "text-bullish bg-bullish/10",
  Moderate: "text-neutral bg-neutral/10",
  Medium: "text-neutral bg-neutral/10",
  Elevated: "text-neutral bg-neutral/10",
  High: "text-bearish bg-bearish/10",
  Critical: "text-bearish bg-bearish/10",
};

const signalColors: Record<string, string> = {
  "Strong Buy": "text-bullish bg-bullish/10",
  Buy: "text-bullish bg-bullish/10",
  Hold: "text-neutral bg-neutral/10",
};

function LoadingCard({ title }: { title: string }) {
  return (
    <div className="glass-card rounded-xl p-5">
      <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="flex items-center gap-2 py-8 justify-center text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        AI analyzing market data...
      </div>
    </div>
  );
}

function ErrorCard({ title, error }: { title: string; error: string }) {
  return (
    <div className="glass-card rounded-xl p-5">
      <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <p className="text-sm text-muted-foreground text-center py-4">{error}</p>
    </div>
  );
}

// ─── Market Risk Panel ───
function MarketRiskPanel() {
  const { data, isLoading, isError } = useMarketRisk();
  if (isLoading) return <LoadingCard title="Market Risk Analysis" />;
  if (isError || !data) return <ErrorCard title="Market Risk Analysis" error="Unable to assess market risk" />;

  const crashColor = data.crashProbability < 20 ? "text-bullish" : data.crashProbability < 50 ? "text-neutral" : "text-bearish";

  return (
    <div className="glass-card rounded-xl p-5 space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <Shield className="h-4 w-4 text-primary" /> Market Risk Analysis
      </h3>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg bg-muted/50 p-3 text-center">
          <p className="text-[10px] text-muted-foreground">Risk Level</p>
          <p className={`mt-1 text-sm font-bold ${riskColors[data.riskLevel]?.split(' ')[0] || 'text-foreground'}`}>{data.riskLevel}</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-3 text-center">
          <p className="text-[10px] text-muted-foreground">Crash Prob.</p>
          <p className={`mt-1 text-sm font-bold font-mono ${crashColor}`}>{data.crashProbability}%</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-3 text-center">
          <p className="text-[10px] text-muted-foreground">Market Bias</p>
          <p className="mt-1 text-xs font-bold">{data.marketBias}</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-3 text-center">
          <p className="text-[10px] text-muted-foreground">Breadth</p>
          <p className="mt-1 text-sm font-bold font-mono text-primary">{data.breadthScore}/100</p>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-foreground/80">{data.summary}</p>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-bullish/20 bg-bullish/5 p-3">
          <p className="text-[10px] font-semibold text-bullish mb-1.5">Bullish Factors</p>
          <ul className="space-y-1">
            {(data.bullishFactors || []).map((f: string, i: number) => (
              <li key={i} className="text-[11px] text-foreground/80">▲ {f}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-bearish/20 bg-bearish/5 p-3">
          <p className="text-[10px] font-semibold text-bearish mb-1.5">Bearish Factors</p>
          <ul className="space-y-1">
            {(data.bearishFactors || []).map((f: string, i: number) => (
              <li key={i} className="text-[11px] text-foreground/80">▼ {f}</li>
            ))}
          </ul>
        </div>
      </div>

      {data.sectorAlerts?.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Sector Alerts</p>
          {data.sectorAlerts.map((a: any, i: number) => (
            <div key={i} className="flex items-center justify-between rounded-md bg-muted/30 px-3 py-2">
              <span className="text-xs font-medium">{a.sector}</span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground">{a.alert}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${riskColors[a.risk] || ''}`}>{a.risk}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Swing Trade Panel ───
function SwingTradePanel() {
  const { data, isLoading, isError } = useSwingScanner();
  const [expanded, setExpanded] = useState<string | null>(null);

  if (isLoading) return <LoadingCard title="Swing Trade Scanner" />;
  if (isError || !data) return <ErrorCard title="Swing Trade Scanner" error="Unable to scan for opportunities" />;

  return (
    <div className="glass-card rounded-xl p-5 space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <Zap className="h-4 w-4 text-primary" /> Swing Trade Scanner
      </h3>
      {data.marketSummary && (
        <p className="text-xs text-foreground/70">{data.marketSummary}</p>
      )}
      <div className="space-y-2">
        {(data.opportunities || []).map((opp: any) => {
          const isUp = opp.expectedMove >= 0;
          const isOpen = expanded === opp.symbol;
          return (
            <div key={opp.symbol} className="rounded-lg border border-border/50 overflow-hidden">
              <button
                onClick={() => setExpanded(isOpen ? null : opp.symbol)}
                className="w-full flex items-center justify-between p-3 hover:bg-muted/30 transition-colors text-left"
              >
                <div className="flex items-center gap-3">
                  <div>
                    <Link to={`/stock/${opp.symbol}`} className="text-sm font-bold hover:text-primary" onClick={(e) => e.stopPropagation()}>
                      {opp.symbol}
                    </Link>
                    <p className="text-[10px] text-muted-foreground">{opp.name}</p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-xs font-mono">₹{opp.currentPrice?.toLocaleString("en-IN")} → ₹{opp.targetPrice?.toLocaleString("en-IN")}</p>
                    <p className={`text-[10px] font-bold ${isUp ? 'text-bullish' : 'text-bearish'}`}>
                      {isUp ? '+' : ''}{opp.expectedMove?.toFixed(1)}%
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${signalColors[opp.signal] || ''}`}>
                    {opp.signal}
                  </span>
                  {isOpen ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
                </div>
              </button>
              {isOpen && (
                <div className="px-3 pb-3 space-y-2 border-t border-border/30 pt-2">
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[9px] text-muted-foreground">Timeframe</p>
                      <p className="text-[11px] font-bold">{opp.timeframe}</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[9px] text-muted-foreground">Stop Loss</p>
                      <p className="text-[11px] font-bold font-mono text-bearish">₹{opp.stopLoss?.toLocaleString("en-IN")}</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[9px] text-muted-foreground">Risk</p>
                      <p className={`text-[11px] font-bold ${riskColors[opp.riskLevel]?.split(' ')[0]}`}>{opp.riskLevel}</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[9px] text-muted-foreground">Confidence</p>
                      <p className="text-[11px] font-bold font-mono text-primary">{opp.confidence}%</p>
                    </div>
                  </div>
                  <p className="text-[11px] text-foreground/80">{opp.reasoning}</p>
                  {opp.keyIndicators?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {opp.keyIndicators.map((ind: string, i: number) => (
                        <span key={i} className="rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-medium text-primary">{ind}</span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Compounder Panel ───
function CompounderPanel() {
  const { data, isLoading, isError } = useCompounderScanner();
  const [expanded, setExpanded] = useState<string | null>(null);

  if (isLoading) return <LoadingCard title="Long-Term Compounders" />;
  if (isError || !data) return <ErrorCard title="Long-Term Compounders" error="Unable to find compounders" />;

  return (
    <div className="glass-card rounded-xl p-5 space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <Flame className="h-4 w-4 text-primary" /> Long-Term Compounders
      </h3>
      <div className="space-y-2">
        {(data.compounders || []).map((comp: any) => {
          const isOpen = expanded === comp.symbol;
          return (
            <div key={comp.symbol} className="rounded-lg border border-border/50 overflow-hidden">
              <button
                onClick={() => setExpanded(isOpen ? null : comp.symbol)}
                className="w-full flex items-center justify-between p-3 hover:bg-muted/30 transition-colors text-left"
              >
                <div>
                  <Link to={`/stock/${comp.symbol}`} className="text-sm font-bold hover:text-primary" onClick={(e) => e.stopPropagation()}>
                    {comp.symbol}
                  </Link>
                  <p className="text-[10px] text-muted-foreground">{comp.name}</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-xs font-mono text-bullish">+{comp.estimatedCAGR}% CAGR</p>
                    <p className="text-[10px] text-muted-foreground">Growth: {comp.growthScore}/100</p>
                  </div>
                  {isOpen ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
                </div>
              </button>
              {isOpen && (
                <div className="px-3 pb-3 space-y-2 border-t border-border/30 pt-2">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[9px] text-muted-foreground">Fundamental</p>
                      <p className="text-[11px] font-bold text-primary">{comp.fundamentalStrength}/100</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[9px] text-muted-foreground">Risk</p>
                      <p className={`text-[11px] font-bold ${riskColors[comp.riskLevel]?.split(' ')[0]}`}>{comp.riskLevel}</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[9px] text-muted-foreground">Moat</p>
                      <p className="text-[11px] font-bold">{comp.moatType}</p>
                    </div>
                  </div>
                  <p className="text-[11px] text-foreground/80">{comp.reasoning}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-[9px] font-semibold text-bullish mb-1">Strengths</p>
                      {comp.strengths?.map((s: string, i: number) => (
                        <p key={i} className="text-[10px] text-foreground/70">✓ {s}</p>
                      ))}
                    </div>
                    <div>
                      <p className="text-[9px] font-semibold text-bearish mb-1">Risks</p>
                      {comp.risks?.map((r: string, i: number) => (
                        <p key={i} className="text-[10px] text-foreground/70">⚠ {r}</p>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Anomaly Panel ───
function AnomalyPanel() {
  const { data, isLoading, isError } = useAnomalyDetector();

  if (isLoading) return <LoadingCard title="Anomaly Detection" />;
  if (isError || !data) return <ErrorCard title="Anomaly Detection" error="Unable to scan for anomalies" />;

  return (
    <div className="glass-card rounded-xl p-5 space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <Eye className="h-4 w-4 text-primary" /> Anomaly & Manipulation Detection
      </h3>
      {data.overallMarketHealth && (
        <p className="text-xs text-foreground/70">{data.overallMarketHealth}</p>
      )}
      {(!data.anomalies || data.anomalies.length === 0) ? (
        <p className="text-sm text-muted-foreground text-center py-4">No significant anomalies detected</p>
      ) : (
        <div className="space-y-2">
          {data.anomalies.map((a: any, i: number) => (
            <div key={i} className="rounded-lg border border-border/50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className={`h-3.5 w-3.5 ${a.riskLevel === 'Critical' || a.riskLevel === 'High' ? 'text-bearish' : 'text-neutral'}`} />
                  <span className="text-sm font-bold">{a.symbol}</span>
                  <span className="text-[10px] text-muted-foreground">{a.name}</span>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${riskColors[a.riskLevel] || ''}`}>
                  {a.anomalyType}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded bg-muted/50 p-1.5">
                  <p className="text-[9px] text-muted-foreground">Anomaly Score</p>
                  <p className="text-[11px] font-bold font-mono text-bearish">{a.anomalyScore}/100</p>
                </div>
                <div className="rounded bg-muted/50 p-1.5">
                  <p className="text-[9px] text-muted-foreground">Volume Anomaly</p>
                  <p className="text-[11px] font-bold font-mono">+{a.volumeAnomaly}%</p>
                </div>
                <div className="rounded bg-muted/50 p-1.5">
                  <p className="text-[9px] text-muted-foreground">Price Anomaly</p>
                  <p className="text-[11px] font-bold font-mono">{a.priceAnomaly > 0 ? '+' : ''}{a.priceAnomaly}%</p>
                </div>
              </div>
              <p className="text-[11px] text-foreground/80">{a.reasoning}</p>
              {a.signals?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {a.signals.map((s: string, j: number) => (
                    <span key={j} className="rounded-full bg-bearish/10 px-2 py-0.5 text-[9px] font-medium text-bearish">{s}</span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ───
const AIIntelligence = () => {
  const [activeTab, setActiveTab] = useState<"overview" | "swing" | "compounders" | "anomalies">("overview");

  const tabs = [
    { id: "overview" as const, label: "Overview", icon: Brain },
    { id: "swing" as const, label: "Swing Trades", icon: Zap },
    { id: "compounders" as const, label: "Compounders", icon: TrendingUp },
    { id: "anomalies" as const, label: "Anomalies", icon: Eye },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold sm:text-3xl">AI Intelligence Hub</h1>
          <p className="text-muted-foreground text-sm mt-1">Advanced market analysis, trading signals, and risk detection</p>
        </div>

        {/* Tabs */}
        <div className="mb-6 flex flex-wrap gap-2">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                activeTab === id
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            <MarketRiskPanel />
            <div className="grid gap-6 lg:grid-cols-2">
              <SwingTradePanel />
              <CompounderPanel />
            </div>
            <AnomalyPanel />
          </div>
        )}
        {activeTab === "swing" && <SwingTradePanel />}
        {activeTab === "compounders" && <CompounderPanel />}
        {activeTab === "anomalies" && (
          <div className="space-y-6">
            <AnomalyPanel />
            <MarketRiskPanel />
          </div>
        )}
      </div>
      <AIChatPanel />
    </div>
  );
};

export default AIIntelligence;
