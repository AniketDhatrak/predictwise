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
    <div className="glass-card rounded-xl p-4 sm:p-5">
      <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">{title}</h3>
      <div className="flex items-center gap-2 py-8 justify-center text-xs text-muted-foreground sm:text-sm">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        AI analyzing market data...
      </div>
    </div>
  );
}

function ErrorCard({ title, error }: { title: string; error: string }) {
  return (
    <div className="glass-card rounded-xl p-4 sm:p-5">
      <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">{title}</h3>
      <p className="text-xs text-muted-foreground text-center py-4 sm:text-sm">{error}</p>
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
    <div className="glass-card rounded-xl p-4 space-y-3 sm:p-5 sm:space-y-4">
      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
        <Shield className="h-4 w-4 text-primary" /> Market Risk Analysis
      </h3>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <div className="rounded-lg bg-muted/50 p-2.5 text-center sm:p-3">
          <p className="text-[9px] text-muted-foreground sm:text-[10px]">Risk Level</p>
          <p className={`mt-1 text-xs font-bold sm:text-sm ${riskColors[data.riskLevel]?.split(' ')[0] || 'text-foreground'}`}>{data.riskLevel}</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-2.5 text-center sm:p-3">
          <p className="text-[9px] text-muted-foreground sm:text-[10px]">Crash Prob.</p>
          <p className={`mt-1 text-xs font-bold font-mono sm:text-sm ${crashColor}`}>{data.crashProbability}%</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-2.5 text-center sm:p-3">
          <p className="text-[9px] text-muted-foreground sm:text-[10px]">Market Bias</p>
          <p className="mt-1 text-[10px] font-bold sm:text-xs">{data.marketBias}</p>
        </div>
        <div className="rounded-lg bg-muted/50 p-2.5 text-center sm:p-3">
          <p className="text-[9px] text-muted-foreground sm:text-[10px]">Breadth</p>
          <p className="mt-1 text-xs font-bold font-mono text-primary sm:text-sm">{data.breadthScore}/100</p>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-foreground/80 sm:text-xs">{data.summary}</p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3">
        <div className="rounded-lg border border-bullish/20 bg-bullish/5 p-3">
          <p className="text-[9px] font-semibold text-bullish mb-1.5 sm:text-[10px]">Bullish Factors</p>
          <ul className="space-y-1">
            {(data.bullishFactors || []).map((f: string, i: number) => (
              <li key={i} className="text-[10px] text-foreground/80 sm:text-[11px]">▲ {f}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-bearish/20 bg-bearish/5 p-3">
          <p className="text-[9px] font-semibold text-bearish mb-1.5 sm:text-[10px]">Bearish Factors</p>
          <ul className="space-y-1">
            {(data.bearishFactors || []).map((f: string, i: number) => (
              <li key={i} className="text-[10px] text-foreground/80 sm:text-[11px]">▼ {f}</li>
            ))}
          </ul>
        </div>
      </div>

      {data.sectorAlerts?.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-[10px]">Sector Alerts</p>
          {data.sectorAlerts.map((a: any, i: number) => (
            <div key={i} className="flex items-center justify-between rounded-md bg-muted/30 px-2.5 py-2 sm:px-3">
              <span className="text-[10px] font-medium sm:text-xs">{a.sector}</span>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="hidden text-[10px] text-muted-foreground sm:inline sm:text-[11px]">{a.alert}</span>
                <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold sm:px-2 sm:text-[10px] ${riskColors[a.risk] || ''}`}>{a.risk}</span>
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
    <div className="glass-card rounded-xl p-4 space-y-3 sm:p-5 sm:space-y-4">
      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
        <Zap className="h-4 w-4 text-primary" /> Swing Trade Scanner
      </h3>
      {data.marketSummary && (
        <p className="text-[11px] text-foreground/70 sm:text-xs">{data.marketSummary}</p>
      )}
      <div className="space-y-2">
        {(data.opportunities || []).map((opp: any) => {
          const isUp = opp.expectedMove >= 0;
          const isOpen = expanded === opp.symbol;
          return (
            <div key={opp.symbol} className="rounded-lg border border-border/50 overflow-hidden">
              <button
                onClick={() => setExpanded(isOpen ? null : opp.symbol)}
                className="w-full flex items-center justify-between p-2.5 hover:bg-muted/30 transition-colors text-left sm:p-3"
              >
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <div className="min-w-0">
                    <Link to={`/stock/${opp.symbol}`} className="text-xs font-bold hover:text-primary sm:text-sm" onClick={(e) => e.stopPropagation()}>
                      {opp.symbol}
                    </Link>
                    <p className="text-[9px] text-muted-foreground truncate sm:text-[10px]">{opp.name}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 sm:gap-4">
                  <div className="text-right">
                    <p className="text-[10px] font-mono sm:text-xs">₹{opp.currentPrice?.toLocaleString("en-IN")} → ₹{opp.targetPrice?.toLocaleString("en-IN")}</p>
                    <p className={`text-[9px] font-bold sm:text-[10px] ${isUp ? 'text-bullish' : 'text-bearish'}`}>
                      {isUp ? '+' : ''}{opp.expectedMove?.toFixed(1)}%
                    </p>
                  </div>
                  <span className={`hidden rounded-full px-2 py-0.5 text-[10px] font-bold sm:inline ${signalColors[opp.signal] || ''}`}>
                    {opp.signal}
                  </span>
                  {isOpen ? <ChevronUp className="h-3 w-3 text-muted-foreground sm:h-3.5 sm:w-3.5" /> : <ChevronDown className="h-3 w-3 text-muted-foreground sm:h-3.5 sm:w-3.5" />}
                </div>
              </button>
              {isOpen && (
                <div className="px-2.5 pb-2.5 space-y-2 border-t border-border/30 pt-2 sm:px-3 sm:pb-3">
                  <div className="grid grid-cols-2 gap-1.5 text-center sm:grid-cols-4 sm:gap-2">
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[8px] text-muted-foreground sm:text-[9px]">Timeframe</p>
                      <p className="text-[10px] font-bold sm:text-[11px]">{opp.timeframe}</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[8px] text-muted-foreground sm:text-[9px]">Stop Loss</p>
                      <p className="text-[10px] font-bold font-mono text-bearish sm:text-[11px]">₹{opp.stopLoss?.toLocaleString("en-IN")}</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[8px] text-muted-foreground sm:text-[9px]">Risk</p>
                      <p className={`text-[10px] font-bold sm:text-[11px] ${riskColors[opp.riskLevel]?.split(' ')[0]}`}>{opp.riskLevel}</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[8px] text-muted-foreground sm:text-[9px]">Confidence</p>
                      <p className="text-[10px] font-bold font-mono text-primary sm:text-[11px]">{opp.confidence}%</p>
                    </div>
                  </div>
                  <p className="text-[10px] text-foreground/80 sm:text-[11px]">{opp.reasoning}</p>
                  {opp.keyIndicators?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {opp.keyIndicators.map((ind: string, i: number) => (
                        <span key={i} className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[8px] font-medium text-primary sm:px-2 sm:text-[9px]">{ind}</span>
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
    <div className="glass-card rounded-xl p-4 space-y-3 sm:p-5 sm:space-y-4">
      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
        <Flame className="h-4 w-4 text-primary" /> Long-Term Compounders
      </h3>
      <div className="space-y-2">
        {(data.compounders || []).map((comp: any) => {
          const isOpen = expanded === comp.symbol;
          return (
            <div key={comp.symbol} className="rounded-lg border border-border/50 overflow-hidden">
              <button
                onClick={() => setExpanded(isOpen ? null : comp.symbol)}
                className="w-full flex items-center justify-between p-2.5 hover:bg-muted/30 transition-colors text-left sm:p-3"
              >
                <div className="min-w-0">
                  <Link to={`/stock/${comp.symbol}`} className="text-xs font-bold hover:text-primary sm:text-sm" onClick={(e) => e.stopPropagation()}>
                    {comp.symbol}
                  </Link>
                  <p className="text-[9px] text-muted-foreground truncate sm:text-[10px]">{comp.name}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 sm:gap-3">
                  <div className="text-right">
                    <p className="text-[10px] font-mono text-bullish sm:text-xs">+{comp.estimatedCAGR}% CAGR</p>
                    <p className="text-[9px] text-muted-foreground sm:text-[10px]">Growth: {comp.growthScore}/100</p>
                  </div>
                  {isOpen ? <ChevronUp className="h-3 w-3 text-muted-foreground sm:h-3.5 sm:w-3.5" /> : <ChevronDown className="h-3 w-3 text-muted-foreground sm:h-3.5 sm:w-3.5" />}
                </div>
              </button>
              {isOpen && (
                <div className="px-2.5 pb-2.5 space-y-2 border-t border-border/30 pt-2 sm:px-3 sm:pb-3">
                  <div className="grid grid-cols-3 gap-1.5 text-center sm:gap-2">
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[8px] text-muted-foreground sm:text-[9px]">Fundamental</p>
                      <p className="text-[10px] font-bold text-primary sm:text-[11px]">{comp.fundamentalStrength}/100</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[8px] text-muted-foreground sm:text-[9px]">Risk</p>
                      <p className={`text-[10px] font-bold sm:text-[11px] ${riskColors[comp.riskLevel]?.split(' ')[0]}`}>{comp.riskLevel}</p>
                    </div>
                    <div className="rounded bg-muted/50 p-1.5">
                      <p className="text-[8px] text-muted-foreground sm:text-[9px]">Moat</p>
                      <p className="text-[10px] font-bold sm:text-[11px]">{comp.moatType}</p>
                    </div>
                  </div>
                  <p className="text-[10px] text-foreground/80 sm:text-[11px]">{comp.reasoning}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-[8px] font-semibold text-bullish mb-1 sm:text-[9px]">Strengths</p>
                      {comp.strengths?.map((s: string, i: number) => (
                        <p key={i} className="text-[9px] text-foreground/70 sm:text-[10px]">✓ {s}</p>
                      ))}
                    </div>
                    <div>
                      <p className="text-[8px] font-semibold text-bearish mb-1 sm:text-[9px]">Risks</p>
                      {comp.risks?.map((r: string, i: number) => (
                        <p key={i} className="text-[9px] text-foreground/70 sm:text-[10px]">⚠ {r}</p>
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
    <div className="glass-card rounded-xl p-4 space-y-3 sm:p-5 sm:space-y-4">
      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
        <Eye className="h-4 w-4 text-primary" /> Anomaly & Manipulation Detection
      </h3>
      {data.overallMarketHealth && (
        <p className="text-[11px] text-foreground/70 sm:text-xs">{data.overallMarketHealth}</p>
      )}
      {(!data.anomalies || data.anomalies.length === 0) ? (
        <p className="text-xs text-muted-foreground text-center py-4 sm:text-sm">No significant anomalies detected</p>
      ) : (
        <div className="space-y-2">
          {data.anomalies.map((a: any, i: number) => (
            <div key={i} className="rounded-lg border border-border/50 p-2.5 space-y-2 sm:p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <AlertTriangle className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${a.riskLevel === 'Critical' || a.riskLevel === 'High' ? 'text-bearish' : 'text-neutral'}`} />
                  <span className="text-xs font-bold sm:text-sm">{a.symbol}</span>
                  <span className="hidden text-[10px] text-muted-foreground sm:inline">{a.name}</span>
                </div>
                <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold sm:px-2 sm:text-[10px] ${riskColors[a.riskLevel] || ''}`}>
                  {a.anomalyType}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center sm:gap-2">
                <div className="rounded bg-muted/50 p-1.5">
                  <p className="text-[8px] text-muted-foreground sm:text-[9px]">Anomaly Score</p>
                  <p className="text-[10px] font-bold font-mono text-bearish sm:text-[11px]">{a.anomalyScore}/100</p>
                </div>
                <div className="rounded bg-muted/50 p-1.5">
                  <p className="text-[8px] text-muted-foreground sm:text-[9px]">Volume</p>
                  <p className="text-[10px] font-bold font-mono sm:text-[11px]">+{a.volumeAnomaly}%</p>
                </div>
                <div className="rounded bg-muted/50 p-1.5">
                  <p className="text-[8px] text-muted-foreground sm:text-[9px]">Price</p>
                  <p className="text-[10px] font-bold font-mono sm:text-[11px]">{a.priceAnomaly > 0 ? '+' : ''}{a.priceAnomaly}%</p>
                </div>
              </div>
              <p className="text-[10px] text-foreground/80 sm:text-[11px]">{a.reasoning}</p>
              {a.signals?.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {a.signals.map((s: string, j: number) => (
                    <span key={j} className="rounded-full bg-bearish/10 px-1.5 py-0.5 text-[8px] font-medium text-bearish sm:px-2 sm:text-[9px]">{s}</span>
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
      <div className="container px-4 py-6 sm:py-8">
        <div className="mb-4 sm:mb-6">
          <h1 className="text-xl font-extrabold sm:text-2xl lg:text-3xl">AI Intelligence Hub</h1>
          <p className="text-muted-foreground text-xs mt-1 sm:text-sm">Advanced market analysis, trading signals, and risk detection</p>
        </div>

        {/* Tabs */}
        <div className="mb-4 flex flex-wrap gap-1.5 sm:mb-6 sm:gap-2">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-[10px] font-medium transition-colors sm:gap-1.5 sm:px-4 sm:py-2 sm:text-xs ${
                activeTab === id
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        {activeTab === "overview" && (
          <div className="space-y-4 sm:space-y-6">
            <MarketRiskPanel />
            <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
              <SwingTradePanel />
              <CompounderPanel />
            </div>
            <AnomalyPanel />
          </div>
        )}
        {activeTab === "swing" && <SwingTradePanel />}
        {activeTab === "compounders" && <CompounderPanel />}
        {activeTab === "anomalies" && (
          <div className="space-y-4 sm:space-y-6">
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
