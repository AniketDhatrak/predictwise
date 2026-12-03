import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  GitBranch,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Star,
  Server,
  AlertTriangle,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import WalkForwardValidationLab from "@/components/WalkForwardValidationLab";
import Phase5AccuracyLabPanel from "@/components/Phase5AccuracyLabPanel";
import Phase5PortfoliosJournalPanel from "@/components/Phase5PortfoliosJournalPanel";
import Phase5RevisionAlertsPanel from "@/components/Phase5RevisionAlertsPanel";
import HistoricalLearningPanel from "@/components/HistoricalLearningPanel";
import QuantResearchGovernancePanel from "@/components/QuantResearchGovernancePanel";
import TradingAgentsTeamPanel from "@/components/TradingAgentsTeamPanel";
import { apiFetch } from "@/lib/apiClient";
import type { CalibrationMetrics, ResolvedOutcomeRecord } from "@/lib/probabilityEngine";
import type { AccountRiskState } from "@/lib/riskEngine";
import type { PredictionHistoryAccuracySummary } from "@/lib/predictionSnapshotEngine";

type PerformanceTab =
  | "accuracy-lab"
  | "trading-agents"
  | "historical-learning"
  | "portfolios-journal"
  | "revisions-alerts"
  | "scheduler-history"
  | "quant-governance";

interface PaperTradeItem {
  id: string;
  symbol: string;
  direction: "BUY" | "SHORT";
  strategyId: string;
  entryPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  quantity: number;
  predictedProbWin: number;
  status: string;
  exitPrice?: number;
  grossPnlInr?: number;
  costsInr?: number;
  netPnlInr?: number;
  openedAt: string;
  closedAt?: string;
}

interface CalibrationSummaryResponse {
  overall: CalibrationMetrics;
  byStrategy: Array<CalibrationMetrics & { strategy: string }>;
  resolvedOutcomes: ResolvedOutcomeRecord[];
  accountState: AccountRiskState;
}

interface PredictionAccuracyApiResponse {
  generatedAt: string;
  scheduler: {
    running: boolean;
    healthStatus?: "HEALTHY" | "DEGRADED" | "ERROR";
    isSingleSourceOfTruth?: boolean;
    modelVersion?: string;
    storageBackend?: string;
    lastTickAt: string | null;
    lastSlotExecuted: string | null;
    activeMarketSlotIst: string | null;
    trackedSymbolCount: number;
    watchlistSymbolCount?: number;
    queuedCount?: number;
    missedUnrecoveredCount?: number;
    failedJobCount?: number;
    stuckJobsRecoveredCount?: number;
    consecutiveTickFailures?: number;
    maxDataDelayMs?: number | null;
    lastError?: string | null;
    queue?: {
      queuedCount: number;
      runningCount: number;
      retryingCount: number;
      quotaUsedLastMinute: number;
      quotaLimitPerMinute: number;
      queuedSymbols: Array<{
        symbol: string;
        slotTimeIst: string;
        sessionDateIst: string;
        priority: number;
        isWatchlist: boolean;
        reason: string;
        status: string;
        attempts: number;
        nextAttemptAt: string;
        lastError: string | null;
      }>;
    };
    trackedSymbols?: Array<{
      symbol: string;
      name: string;
      sector: string;
      isWatchlist?: boolean;
      priority?: number;
    }>;
    missedSlots?: Array<{
      id: string;
      symbol: string;
      sessionDateIst: string;
      slotTimeIst: string;
      reason: string;
      recovered?: boolean;
    }>;
  };
  trackedSymbols: Array<{
    symbol: string;
    name: string;
    sector: string;
    isWatchlist?: boolean;
    priority?: number;
  }>;
  storage?: {
    mode: string;
    healthStatus?: "HEALTHY" | "DEGRADED" | "OFFLINE" | "DEV_LOCAL_ONLY";
    supabaseConfigured: boolean;
    supabaseReachable?: boolean;
    localFallbackDevOnly: boolean;
    writeSuccessCount?: number;
    writeFailureCount?: number;
    lastWriteError?: string | null;
    lastHydrationError?: string | null;
  };
  accuracy: PredictionHistoryAccuracySummary;
}

export default function AIPerformance() {
  const [activeTab, setActiveTab] = useState<PerformanceTab>("accuracy-lab");
  const [calibration, setCalibration] = useState<CalibrationSummaryResponse | null>(null);
  const [predictionAccuracy, setPredictionAccuracy] = useState<PredictionAccuracyApiResponse | null>(null);
  const [paperTrades, setPaperTrades] = useState<PaperTradeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [closingId, setClosingId] = useState<string | null>(null);

  // Horizon-exact historical lookup tester (verifies NSE Bhavcopy MCP / historical close on exact date)
  const [lookupSym, setLookupSym] = useState("RELIANCE");
  const [lookupDate, setLookupDate] = useState("2025-01-15");
  const [lookupResult, setLookupResult] = useState<Record<string, unknown> | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [calRes, ptRes, predRes] = await Promise.all([
        apiFetch("/api/calibration/summary"),
        apiFetch("/api/paper-trades"),
        apiFetch("/api/predictions/accuracy"),
      ]);
      if (calRes.ok) setCalibration(await calRes.json());
      if (ptRes.ok) {
        const ptJson = await ptRes.json();
        setPaperTrades(ptJson.trades ?? []);
      }
      if (predRes.ok) {
        setPredictionAccuracy(await predRes.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleWatchlist = async (symbol: string, current: boolean) => {
    try {
      const res = await apiFetch(`/api/predictions/watchlist/${encodeURIComponent(symbol)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isWatchlist: !current }),
      });
      if (!res.ok) {
        toast.error(`Failed to update watchlist priority for ${symbol}`);
        return;
      }
      toast.success(
        !current
          ? `${symbol} promoted to Watchlist priority (100)`
          : `${symbol} set to standard tracked priority (50)`
      );
      await loadAll();
    } catch {
      toast.error("Failed to update watchlist status");
    }
  };

  const handleCloseTrade = async (
    trade: PaperTradeItem,
    exitPrice: number,
    status: "CLOSED_T1" | "CLOSED_T2" | "CLOSED_SL" | "CLOSED_MANUAL"
  ) => {
    setClosingId(trade.id);
    try {
      const res = await apiFetch(`/api/paper-trades/${trade.id}/close`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exitPrice, status }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not close trade");
        return;
      }
      toast.success(
        `Closed ${trade.symbol} @ ₹${exitPrice.toFixed(2)} · Net P&L: ₹${json.trade.netPnlInr.toFixed(2)} (after ₹${json.trade.costsInr.toFixed(2)} costs)`
      );
      await loadAll();
    } finally {
      setClosingId(null);
    }
  };

  const handleHorizonLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupBusy(true);
    setLookupResult(null);
    try {
      const res = await apiFetch(
        `/api/predictions/historical-outcome?symbol=${encodeURIComponent(lookupSym)}&date=${encodeURIComponent(lookupDate)}`
      );
      const json = await res.json();
      setLookupResult(json);
    } catch {
      setLookupResult({ error: "Network error" });
    } finally {
      setLookupBusy(false);
    }
  };

  const overall = calibration?.overall;
  const openTrades = paperTrades.filter((t) => t.status === "OPEN");
  const closedTrades = paperTrades.filter((t) => t.status !== "OPEN");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="container mx-auto space-y-6 px-4 py-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
              <BarChart3 className="h-6 w-6 text-primary" />
              Accuracy Lab, Auto Paper Portfolios &amp; Smart Alerts
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Live &amp; Walk-Forward 95% Wilson CIs · Automatic ₹2,500 Paper Portfolios &amp; Trade Journal · Prediction Revision Stability · Smart Push Cooldowns · Flagged UNBACKTESTED / SAMPLE TOO SMALL until N ≥ 30
            </p>
          </div>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {/* Hairline Workbench Navigation */}
        <nav
          aria-label="Accuracy Lab Sections"
          className="flex flex-nowrap items-center gap-0.5 overflow-x-auto border-b border-border"
        >
          {(
            [
              { id: "accuracy-lab", label: "Accuracy Lab & Walk-Forward" },
              { id: "trading-agents", label: "TradingAgents 9-Specialist Lab" },
              { id: "historical-learning", label: "Historical Learning" },
              { id: "portfolios-journal", label: "Auto Paper Portfolios & Journal" },
              { id: "revisions-alerts", label: "Revision Log & Smart Alerts" },
              { id: "scheduler-history", label: "Scheduler, Calibration & Verifier" },
              { id: "quant-governance", label: "Quant Research & Governance" },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {activeTab === "accuracy-lab" && (
          <div className="space-y-6">
            <Phase5AccuracyLabPanel />
            <WalkForwardValidationLab />
          </div>
        )}

        {activeTab === "trading-agents" && <TradingAgentsTeamPanel />}

        {activeTab === "historical-learning" && <HistoricalLearningPanel />}

        {activeTab === "revisions-alerts" && <Phase5RevisionAlertsPanel />}

        {activeTab === "quant-governance" && <QuantResearchGovernancePanel />}

        {activeTab === "scheduler-history" && (
          <div className="space-y-6">
            {/* Calibration KPI Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-border bg-card p-3.5">
            <div className="text-[11px] text-muted-foreground">Resolved Sample (N)</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {overall?.sampleSize ?? 0}
              {overall?.isExperimental && (
                <span className="ml-1.5 text-[10px] font-semibold text-amber-400">EXP</span>
              )}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3.5">
            <div className="text-[11px] text-muted-foreground">Win Rate</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {overall ? `${overall.winRatePct.toFixed(1)}%` : "—"}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3.5">
            <div className="text-[11px] text-muted-foreground">Brier Score (↓ better)</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {overall?.brierScore !== null && overall?.brierScore !== undefined ? overall.brierScore.toFixed(4) : "—"}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3.5">
            <div className="text-[11px] text-muted-foreground">Log Loss (↓ better)</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {overall?.logLoss !== null && overall?.logLoss !== undefined ? overall.logLoss.toFixed(4) : "—"}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3.5">
            <div className="text-[11px] text-muted-foreground">Profit Factor</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {overall?.profitFactor !== null && overall?.profitFactor !== undefined ? overall.profitFactor.toFixed(2) : "—"}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3.5">
            <div className="text-[11px] text-muted-foreground">Net P&amp;L (After Costs)</div>
            <div
              className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                (overall?.totalNetPnlInr ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"
              }`}
            >
              ₹{(overall?.totalNetPnlInr ?? 0).toFixed(2)}
            </div>
          </div>
        </div>

        {/* Strategy Health Banner */}
        {overall && (
          <div className="rounded-lg border border-border bg-card p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                {overall.strategyHealth === "ACTIVE" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : overall.strategyHealth === "EXPERIMENTAL" ? (
                  <Activity className="h-4 w-4 text-amber-400" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-red-400" />
                )}
                Overall System Calibration Status: {overall.strategyHealth}
              </div>
              <div className="font-mono tabular-nums text-muted-foreground">
                Expectancy: ₹{overall.expectancyInr.toFixed(2)}/trade · Max Drawdown: ₹{overall.maxDrawdownInr.toFixed(2)} · Costs Paid: ₹{overall.totalCostsInr.toFixed(2)}
              </div>
            </div>
            <p className="mt-1 text-muted-foreground">{overall.healthReason}</p>
          </div>
        )}

        {/* Phase 3 Walk-Forward moved to Accuracy Lab tab above */}

        {/* 15-Minute Immutable Prediction History Accuracy & Calibration */}
        {predictionAccuracy && (
          <section className="rounded-lg border border-border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <GitBranch className="h-4 w-4 text-primary" />
                  15-Minute Immutable Prediction History Accuracy (Strictly Causal)
                  {predictionAccuracy.accuracy.isExperimental && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                      EXPERIMENTAL (N &lt; 30)
                    </span>
                  )}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Evaluates every persisted 15-minute forecast strictly against actual candles after generation and inside its +15m horizon — never prior bars or later forecasts.
                </p>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                <Clock className="h-3.5 w-3.5 text-primary" />
                Scheduler: {predictionAccuracy.scheduler.running ? "Active (09:15–15:15 IST · stops 15:30)" : "Paused"} · {predictionAccuracy.scheduler.trackedSymbolCount} tracked NSE stocks
              </div>
            </div>

            {/* 6-State Rollup & Error Metrics */}
            <div className="grid grid-cols-2 gap-2.5 font-mono text-xs tabular-nums sm:grid-cols-4 lg:grid-cols-8">
              {[
                { label: "Total Snapshots", val: String(predictionAccuracy.accuracy.totalSnapshots), tone: "text-foreground" },
                { label: "Pending", val: String(predictionAccuracy.accuracy.pendingCount), tone: "text-blue-300" },
                { label: "Completed", val: String(predictionAccuracy.accuracy.completedCount), tone: "text-foreground" },
                { label: "Correct", val: String(predictionAccuracy.accuracy.correctCount), tone: "text-emerald-400" },
                { label: "Partially Correct", val: String(predictionAccuracy.accuracy.partiallyCorrectCount), tone: "text-amber-300" },
                { label: "Incorrect", val: String(predictionAccuracy.accuracy.incorrectCount), tone: "text-red-400" },
                { label: "Expired", val: String(predictionAccuracy.accuracy.expiredCount), tone: "text-muted-foreground" },
                {
                  label: "Directional Acc.",
                  val:
                    predictionAccuracy.accuracy.directionalAccuracyPct !== null
                      ? `${predictionAccuracy.accuracy.directionalAccuracyPct.toFixed(1)}%`
                      : "—",
                  tone: "text-primary",
                },
              ].map((stat) => (
                <div key={stat.label} className="rounded-md border border-border bg-background/60 p-2.5">
                  <div className="font-sans text-[10px] text-muted-foreground">{stat.label}</div>
                  <div className={`mt-0.5 text-base font-bold ${stat.tone}`}>{stat.val}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 rounded-md border border-border/70 bg-muted/20 px-3 py-2 font-mono text-[11px] text-muted-foreground tabular-nums">
              <span>
                Strict Accuracy:{" "}
                <strong className="text-foreground">
                  {predictionAccuracy.accuracy.strictCorrectRatePct !== null
                    ? `${predictionAccuracy.accuracy.strictCorrectRatePct.toFixed(1)}%`
                    : "—"}
                </strong>
              </span>
              <span>
                Path MAE (%):{" "}
                <strong className="text-foreground">
                  {predictionAccuracy.accuracy.meanPathMaePct !== null
                    ? `${predictionAccuracy.accuracy.meanPathMaePct.toFixed(3)}%`
                    : "—"}
                </strong>
              </span>
              <span>
                End Price Error (%):{" "}
                <strong className="text-foreground">
                  {predictionAccuracy.accuracy.meanPriceErrorPct !== null
                    ? `${predictionAccuracy.accuracy.meanPriceErrorPct.toFixed(3)}%`
                    : "—"}
                </strong>
              </span>
              <span>
                Brier Score (↓ better):{" "}
                <strong className="text-foreground">
                  {predictionAccuracy.accuracy.brierScore !== null
                    ? predictionAccuracy.accuracy.brierScore.toFixed(4)
                    : "—"}
                </strong>
              </span>
              <span>
                Within Expected Range:{" "}
                <strong className="text-foreground">
                  {predictionAccuracy.accuracy.withinExpectedRangePct !== null
                    ? `${predictionAccuracy.accuracy.withinExpectedRangePct.toFixed(1)}%`
                    : "—"}
                </strong>
              </span>
            </div>

            {predictionAccuracy.accuracy.totalSnapshots === 0 ? (
              <div className="rounded-md border border-border/70 bg-background/50 p-4 text-center text-xs text-muted-foreground">
                No 15-minute prediction snapshots persisted yet. Open any NSE stock page and click{" "}
                <strong className="text-foreground">Capture Immutable Snapshot</strong> or{" "}
                <strong className="text-foreground">Causal 15m Session Replay</strong> — or let the automated 09:15–15:15 IST scheduler record live sessions.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {/* By Strategy */}
                <div className="rounded-md border border-border bg-background/50">
                  <div className="border-b border-border px-3 py-2 text-xs font-semibold text-foreground">
                    Performance by Strategy
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-border/70 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-1.5 font-medium">Strategy</th>
                          <th className="px-2 py-1.5 text-right font-medium">N</th>
                          <th className="px-2 py-1.5 text-right font-medium">Dir %</th>
                          <th className="px-3 py-1.5 text-right font-medium">MAE %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                        {predictionAccuracy.accuracy.byStrategy.map((row) => (
                          <tr key={row.key}>
                            <td className="px-3 py-1.5 font-sans text-foreground">{row.key}</td>
                            <td className="px-2 py-1.5 text-right">{row.completed}</td>
                            <td className="px-2 py-1.5 text-right text-emerald-400">
                              {row.directionalAccuracyPct !== null ? `${row.directionalAccuracyPct.toFixed(1)}%` : "—"}
                            </td>
                            <td className="px-3 py-1.5 text-right text-muted-foreground">
                              {row.meanPathMaePct !== null ? `${row.meanPathMaePct.toFixed(2)}%` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* By Stock */}
                <div className="rounded-md border border-border bg-background/50">
                  <div className="border-b border-border px-3 py-2 text-xs font-semibold text-foreground">
                    Performance by Stock
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-border/70 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-1.5 font-medium">Symbol</th>
                          <th className="px-2 py-1.5 text-right font-medium">N</th>
                          <th className="px-2 py-1.5 text-right font-medium">Dir %</th>
                          <th className="px-3 py-1.5 text-right font-medium">Brier</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                        {predictionAccuracy.accuracy.byStock.map((row) => (
                          <tr key={row.key}>
                            <td className="px-3 py-1.5 font-sans font-semibold">
                              <Link to={`/stock/${encodeURIComponent(row.key)}`} className="text-primary hover:underline">
                                {row.key}
                              </Link>
                            </td>
                            <td className="px-2 py-1.5 text-right">{row.completed}</td>
                            <td className="px-2 py-1.5 text-right text-emerald-400">
                              {row.directionalAccuracyPct !== null ? `${row.directionalAccuracyPct.toFixed(1)}%` : "—"}
                            </td>
                            <td className="px-3 py-1.5 text-right text-muted-foreground">
                              {row.brierScore !== null ? row.brierScore.toFixed(3) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* By Time of Day (IST) */}
                <div className="rounded-md border border-border bg-background/50">
                  <div className="border-b border-border px-3 py-2 text-xs font-semibold text-foreground">
                    Performance by Time of Day (IST)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-border/70 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-1.5 font-medium">IST Window</th>
                          <th className="px-2 py-1.5 text-right font-medium">N</th>
                          <th className="px-2 py-1.5 text-right font-medium">Dir %</th>
                          <th className="px-3 py-1.5 text-right font-medium">MAE %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                        {predictionAccuracy.accuracy.byTimeOfDay.map((row) => (
                          <tr key={row.key}>
                            <td className="px-3 py-1.5 font-sans text-foreground">{row.key}</td>
                            <td className="px-2 py-1.5 text-right">{row.completed}</td>
                            <td className="px-2 py-1.5 text-right text-emerald-400">
                              {row.directionalAccuracyPct !== null ? `${row.directionalAccuracyPct.toFixed(1)}%` : "—"}
                            </td>
                            <td className="px-3 py-1.5 text-right text-muted-foreground">
                              {row.meanPathMaePct !== null ? `${row.meanPathMaePct.toFixed(2)}%` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Phase 1 Reliability: Node Scheduler Priority Queue Telemetry (Tracked, Queued & Missed Symbols) */}
        {predictionAccuracy && (
          <section
            aria-label="Node Scheduler Priority Queue Telemetry"
            className="rounded-lg border border-border bg-card p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <Server className="h-4 w-4 text-primary" />
                  Node Scheduler Priority Queue (Single Source of Truth)
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Watchlist priority (100) runs ahead of missed-slot recovery (80) and standard tracked symbols (50) · Zero 25-symbol silent drops · Supabase Edge scheduler retired
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
                <span
                  className={`rounded border px-2 py-0.5 font-semibold ${
                    predictionAccuracy.scheduler.healthStatus === "ERROR"
                      ? "border-red-500/40 bg-red-500/10 text-red-300"
                      : predictionAccuracy.scheduler.healthStatus === "DEGRADED"
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                        : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  Scheduler: {predictionAccuracy.scheduler.healthStatus ?? "HEALTHY"}
                </span>
                <span className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary">
                  Model: {predictionAccuracy.scheduler.modelVersion ?? "pw-causal-15m-v2.1"}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 ${
                    predictionAccuracy.storage?.healthStatus === "HEALTHY"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : predictionAccuracy.storage?.healthStatus === "OFFLINE" ||
                          predictionAccuracy.storage?.healthStatus === "DEGRADED"
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                        : "border-border bg-background"
                  }`}
                >
                  Storage:{" "}
                  {predictionAccuracy.storage?.healthStatus === "HEALTHY"
                    ? "Supabase Verified"
                    : predictionAccuracy.storage?.healthStatus === "OFFLINE"
                      ? "Supabase Offline"
                      : predictionAccuracy.storage?.healthStatus === "DEGRADED"
                        ? "Storage Degraded"
                        : "Dev Local JSON"}
                </span>
                <span className="rounded border border-border bg-background px-2 py-0.5">
                  Quota: {predictionAccuracy.scheduler.queue?.quotaUsedLastMinute ?? 0}/
                  {predictionAccuracy.scheduler.queue?.quotaLimitPerMinute ?? 40} per min
                </span>
                {(predictionAccuracy.scheduler.stuckJobsRecoveredCount ?? 0) > 0 && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                    Stuck Recovered: {predictionAccuracy.scheduler.stuckJobsRecoveredCount}
                  </span>
                )}
                {(predictionAccuracy.scheduler.failedJobCount ?? 0) > 0 && (
                  <span className="rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-red-300">
                    Failed Jobs: {predictionAccuracy.scheduler.failedJobCount}
                  </span>
                )}
              </div>
            </div>

            {(predictionAccuracy.storage?.lastWriteError ||
              predictionAccuracy.storage?.lastHydrationError ||
              predictionAccuracy.scheduler.lastError) && (
              <div
                role="alert"
                className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
              >
                <strong>Reliability Notice:</strong>{" "}
                {predictionAccuracy.storage?.lastWriteError ||
                  predictionAccuracy.storage?.lastHydrationError ||
                  predictionAccuracy.scheduler.lastError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Tracked Symbols + Watchlist Toggle */}
              <div className="rounded-md border border-border bg-background/60 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">
                    Tracked Symbols ({predictionAccuracy.trackedSymbols.length})
                  </span>
                  <span className="font-mono text-[11px] text-amber-300">
                    {predictionAccuracy.scheduler.watchlistSymbolCount ?? 0} Watchlist
                  </span>
                </div>
                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {predictionAccuracy.trackedSymbols.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">No tracked symbols yet.</p>
                  ) : (
                    predictionAccuracy.trackedSymbols.map((sym) => (
                      <div
                        key={sym.symbol}
                        className="flex items-center justify-between gap-2 rounded border border-border/60 bg-card/70 px-2.5 py-1.5"
                      >
                        <Link
                          to={`/stock/${encodeURIComponent(sym.symbol)}`}
                          className="font-mono font-semibold text-primary hover:underline"
                        >
                          {sym.symbol}
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleToggleWatchlist(sym.symbol, Boolean(sym.isWatchlist))}
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                            sym.isWatchlist
                              ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                              : "border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <Star className={`h-3 w-3 ${sym.isWatchlist ? "fill-amber-400" : ""}`} />
                          {sym.isWatchlist ? "Priority 100" : "Standard 50"}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Queued / Retrying Jobs */}
              <div className="rounded-md border border-border bg-background/60 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">
                    Queued / Retrying ({predictionAccuracy.scheduler.queuedCount ?? 0})
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Running: {predictionAccuracy.scheduler.queue?.runningCount ?? 0} · Retrying:{" "}
                    {predictionAccuracy.scheduler.queue?.retryingCount ?? 0}
                  </span>
                </div>
                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {(predictionAccuracy.scheduler.queue?.queuedSymbols ?? []).length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      Queue clear — all scheduled symbols processed or awaiting next 15m NSE slot.
                    </p>
                  ) : (
                    (predictionAccuracy.scheduler.queue?.queuedSymbols ?? []).map((job) => (
                      <div
                        key={`${job.symbol}-${job.sessionDateIst}-${job.slotTimeIst}`}
                        className="rounded border border-border/60 bg-card/70 px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-foreground">
                            {job.symbol} · {job.slotTimeIst} IST
                          </span>
                          <span className="text-amber-300">
                            P{job.priority} · {job.status} (try {job.attempts})
                          </span>
                        </div>
                        {job.lastError && (
                          <div className="mt-0.5 truncate text-[10px] text-red-400">
                            {job.lastError}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Missed Slots & Recovery Status */}
              <div className="rounded-md border border-border bg-background/60 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1 font-semibold text-foreground">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                    Missed Slots ({predictionAccuracy.scheduler.missedUnrecoveredCount ?? 0} open)
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {(predictionAccuracy.scheduler.missedSlots ?? []).length} logged
                  </span>
                </div>
                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {(predictionAccuracy.scheduler.missedSlots ?? []).length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      Zero missed intervals recorded. Failed slots are logged here and auto-recovered on next tick.
                    </p>
                  ) : (
                    (predictionAccuracy.scheduler.missedSlots ?? []).slice(0, 20).map((m) => (
                      <div
                        key={m.id}
                        className="rounded border border-border/60 bg-card/70 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between font-mono">
                          <span className="font-semibold text-foreground">
                            {m.symbol} · {m.sessionDateIst} {m.slotTimeIst}
                          </span>
                          <span className={m.recovered ? "text-emerald-400" : "text-amber-300"}>
                            {m.recovered ? "Recovered" : "Pending Recovery"}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                          {m.reason}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

            {/* Horizon-Exact Historical Outcome Verifier (NSE Bhavcopy MCP) */}
            <section className="rounded-lg border border-border bg-card p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Search className="h-4 w-4 text-primary" />
                Horizon-Exact Historical Outcome Verifier (NSE Bhavcopy MCP)
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Verifies past predictions strictly against the actual historical closing price on the prediction&rsquo;s target horizon date—never today&rsquo;s spot quote.
              </p>
              <form onSubmit={handleHorizonLookup} className="mt-3 flex flex-wrap items-end gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-muted-foreground">NSE Symbol</span>
                  <input
                    type="text"
                    value={lookupSym}
                    onChange={(e) => setLookupSym(e.target.value.toUpperCase())}
                    className="block w-36 rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-foreground"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">Target Horizon Date</span>
                  <input
                    type="date"
                    value={lookupDate}
                    onChange={(e) => setLookupDate(e.target.value)}
                    className="block rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-foreground"
                  />
                </label>
                <button
                  type="submit"
                  disabled={lookupBusy}
                  className="rounded-md bg-primary px-3.5 py-1.5 font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {lookupBusy ? "Querying NSE Bhavcopy..." : "Verify Historical Close"}
                </button>
              </form>

              {lookupResult && (
                <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-background/70 p-3 font-mono text-[11px] text-foreground">
                  {JSON.stringify(lookupResult, null, 2)}
                </pre>
              )}
            </section>
          </div>
        )}

        {activeTab === "portfolios-journal" && (
          <div className="space-y-6">
            <Phase5PortfoliosJournalPanel />

            {/* Manual Active Paper Positions */}
            <section className="rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <ClipboardList className="h-4 w-4 text-primary" />
              Active Paper Positions ({openTrades.length})
            </h2>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              Realized Today: ₹{(calibration?.accountState.realizedPnlToday ?? 0).toFixed(2)}
            </span>
          </div>

          {openTrades.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No open paper positions. Log an executable setup from the Intraday Scanner or Risk Planner to track live calibration.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Symbol</th>
                    <th className="px-3 py-2.5 font-medium">Side · Strategy</th>
                    <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                    <th className="px-3 py-2.5 text-right font-medium">Entry</th>
                    <th className="px-3 py-2.5 text-right font-medium">SL / T1 / T2</th>
                    <th className="px-3 py-2.5 text-right font-medium">Pred P(Win)</th>
                    <th className="px-4 py-2.5 text-right font-medium">Resolve Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {openTrades.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-2.5 font-bold text-foreground">{t.symbol}</td>
                      <td className="px-3 py-2.5">
                        <span className={t.direction === "BUY" ? "font-semibold text-emerald-400" : "font-semibold text-red-400"}>
                          {t.direction}
                        </span>{" "}
                        <span className="text-muted-foreground">· {t.strategyId}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{t.quantity}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">₹{t.entryPrice.toFixed(2)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                        ₹{t.stopLoss.toFixed(1)} / ₹{t.target1.toFixed(1)} / ₹{t.target2.toFixed(1)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {(t.predictedProbWin * 100).toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={closingId === t.id}
                            onClick={() => handleCloseTrade(t, t.target1, "CLOSED_T1")}
                            className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                          >
                            Hit T1
                          </button>
                          <button
                            type="button"
                            disabled={closingId === t.id}
                            onClick={() => handleCloseTrade(t, t.stopLoss, "CLOSED_SL")}
                            className="rounded border border-red-500/40 bg-red-500/15 px-2 py-1 text-[11px] font-medium text-red-300 hover:bg-red-500/25"
                          >
                            Hit SL
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Closed Trades & Calibration Log */}
        {closedTrades.length > 0 && (
          <section className="rounded-lg border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-bold text-foreground">
                Resolved Paper Trades &amp; Net-of-Cost Outcomes ({closedTrades.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Symbol</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Entry → Exit</th>
                    <th className="px-3 py-2 text-right font-medium">Gross P&amp;L</th>
                    <th className="px-3 py-2 text-right font-medium">Costs</th>
                    <th className="px-4 py-2 text-right font-medium">Net P&amp;L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono tabular-nums">
                  {closedTrades.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-2 font-sans font-semibold text-foreground">{t.symbol}</td>
                      <td className="px-3 py-2 font-sans text-muted-foreground">{t.status}</td>
                      <td className="px-3 py-2 text-right">
                        ₹{t.entryPrice.toFixed(2)} → ₹{(t.exitPrice ?? 0).toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right">₹{(t.grossPnlInr ?? 0).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-amber-300">₹{(t.costsInr ?? 0).toFixed(2)}</td>
                      <td
                        className={`px-4 py-2 text-right font-semibold ${
                          (t.netPnlInr ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {(t.netPnlInr ?? 0) >= 0 ? (
                          <TrendingUp className="mr-1 inline h-3 w-3" />
                        ) : (
                          <TrendingDown className="mr-1 inline h-3 w-3" />
                        )}
                        ₹{(t.netPnlInr ?? 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
          </div>
        )}
      </main>
    </div>
  );
}
