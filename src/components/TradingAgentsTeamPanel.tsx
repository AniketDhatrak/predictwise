import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  FlaskConical,
  GitCompareArrows,
  Layers,
  RefreshCw,
  Scale,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import ThirdCandleBreakoutPanel from "@/components/ThirdCandleBreakoutPanel";
import type {
  FinalTradingAgentsSynthesis,
  SixWayMultiAgentExperimentReport,
  Tier4MonitorSnapshot,
  TradingAgentsDeepAudit,
} from "@/lib/tradingAgentsIntelligence";

import {
  PLAYBOOK_OPTIONS,
  type TradingAgentsPlaybookId,
} from "@/lib/tradingAgentsPlaybooks";

interface AuditApiResponse {
  ok: boolean;
  generatedAt: string;
  audit: TradingAgentsDeepAudit;
  cacheStats: {
    cachedEntries: number;
    activeConcurrent: number;
    maxConcurrent: number;
    cacheHits?: number;
    cacheMisses?: number;
    cacheHitRatePct?: number;
    llmCallsExecuted?: number;
    llmCallsSkippedOptimization?: number;
    estimatedLlmCallReductionPct?: number;
    avgAnalysisLatencyMs?: number;
  };
  availablePlaybooks?: Array<{ id: TradingAgentsPlaybookId; label: string; description: string }>;
  lessonsCount?: number;
  providerStatus: {
    deterministicQuantEngine: string;
    geminiConfigured: boolean;
    geminiFreeModels: string[];
    groqConfigured?: boolean;
    openrouterConfigured?: boolean;
    deepseekConfigured?: boolean;
    openaiConfigured: boolean;
    anthropicConfigured: boolean;
    activeProviders?: string[];
    activeProviderCount?: number;
    expectedDiversityMode?: "MULTI_PROVIDER" | "SHARED_MODEL" | "DETERMINISTIC_ONLY";
  };
  tiersPolicy: {
    tier1: string;
    tier2: string;
    tier3: string;
    tier4: string;
  };
}

interface CausalLessonItem {
  lessonId: string;
  analysisId: string;
  symbol: string;
  sector: string;
  decision: string;
  settledAt: string;
  actualReturnPct: number;
  niftyReturnPct: number | null;
  alphaVsNiftyPct: number | null;
  riskVetoSavedLoss: boolean | null;
  lessonText: string;
}

export interface TradingAgentsTeamPanelProps {
  defaultSymbol?: string;
  embedded?: boolean;
}

interface AgentPerfRow {
  agentId: string;
  agentName: string;
  evaluatedCount: number;
  directionalCallsCount: number;
  directionalAccuracyPct: number | null;
  falsePositives: number;
  missedOpportunities: number;
  brierScore: number | null;
  vetoCount: number;
  vetoSavedLosses: number;
  vetoBlockedWins: number;
  vetoSaveRatePct: number | null;
  catalystOrPatternHits: number;
  currentWeight: number;
  weightStatus: string;
  statusNote: string;
}

interface PerformanceScorecard {
  generatedAt: string;
  totalRecorded: number;
  pendingCount: number;
  completedCount: number;
  expiredCount: number;
  minSampleForWeightAdjustment: number;
  weightAdjustmentAllowed: boolean;
  weightAdjustmentNote: string;
  overallFinalDecision: {
    actionableCount: number;
    wins: number;
    losses: number;
    directionalAccuracyPct: number | null;
    totalNetPnlInr: number;
    avgNetPnlInr: number | null;
    avgAlphaVsNiftyPct?: number | null;
    riskVetoesSavedCount: number;
    riskVetoesBlockedWinCount: number;
    lessonsCount?: number;
  };
  agents: AgentPerfRow[];
}

interface StagedCandidateItem {
  symbol: string;
  name: string;
  sector: string;
  lastPrice: number;
  changePct: number;
  trendStrength: number;
  relativeVolume: number | null;
  riskRewardT1: number | null;
  topPattern: string | null;
  hasThirdCandleBreakout: boolean;
  catalystCount: number;
  tier: string;
  invokeLlmSpecialists: boolean;
  reason: string;
}

interface StagedCandidatesPayload {
  generatedAt: string;
  funnel: {
    tier1ScannedCount: number;
    tier2ShortlistCount: number;
    tier3QualifiedCount: number;
    llmCallsUsed: number;
  };
  candidates: StagedCandidateItem[];
}

const PRESET_SYMBOLS = ["BEL", "NHPC", "RELIANCE", "SBIN", "TCS", "TATASTEEL", "IRFC", "ONGC"];

function decisionTone(decision: string): string {
  if (decision === "BUY SETUP") return "border-emerald-500/40 bg-emerald-500/10 text-emerald-300";
  if (decision === "SELL/SHORT SETUP") return "border-red-500/40 bg-red-500/10 text-red-300";
  if (decision === "NO TRADE" || decision === "INSUFFICIENT DATA")
    return "border-amber-500/40 bg-amber-500/10 text-amber-300";
  return "border-border bg-secondary text-foreground";
}

function riskTone(verdict: string): string {
  if (verdict === "APPROVED") return "text-emerald-400";
  if (verdict === "APPROVED WITH CONDITIONS") return "text-sky-400";
  if (verdict === "WATCH ONLY") return "text-amber-300";
  return "text-red-400";
}

function stanceTone(stance: string): string {
  if (stance === "BULLISH") return "text-emerald-400";
  if (stance === "BEARISH") return "text-red-400";
  if (stance === "INSUFFICIENT_DATA") return "text-amber-300";
  return "text-muted-foreground";
}

export default function TradingAgentsTeamPanel({
  defaultSymbol,
  embedded = false,
}: TradingAgentsTeamPanelProps = {}) {
  const [symbol, setSymbol] = useState(defaultSymbol?.toUpperCase() || "BEL");
  const [timeframe, setTimeframe] = useState<"5m" | "15m" | "1d">("5m");
  const [playbook, setPlaybook] = useState<TradingAgentsPlaybookId>("auto");
  const [analyzing, setAnalyzing] = useState(false);
  const [experimenting, setExperimenting] = useState(false);
  const [evaluating, setEvaluating] = useState(false);

  const [auditData, setAuditData] = useState<AuditApiResponse | null>(null);
  const [scorecard, setScorecard] = useState<PerformanceScorecard | null>(null);
  const [lessons, setLessons] = useState<CausalLessonItem[]>([]);
  const [stagedData, setStagedData] = useState<StagedCandidatesPayload | null>(null);
  const [loadingStaged, setLoadingStaged] = useState(false);
  const [synthesis, setSynthesis] = useState<FinalTradingAgentsSynthesis | null>(null);
  const [experiment, setExperiment] = useState<SixWayMultiAgentExperimentReport | null>(null);
  const [tier4Snapshot, setTier4Snapshot] = useState<Tier4MonitorSnapshot | null>(null);
  const [tier4CatalystCount, setTier4CatalystCount] = useState<number>(0);
  const [tier4Checking, setTier4Checking] = useState(false);
  const [tier4AutoPoll, setTier4AutoPoll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (defaultSymbol) {
      const normalized = defaultSymbol.trim().toUpperCase();
      setSymbol(normalized);
      setSynthesis(null);
      setTier4Snapshot(null);
      setTier4AutoPoll(false);
      setErrorMsg(null);
    }
  }, [defaultSymbol]);

  const loadStagedCandidates = useCallback(async () => {
    if (embedded) return;
    setLoadingStaged(true);
    try {
      const res = await apiFetch("/api/trading-agents/staged-candidates?limit=10");
      if (res.ok) {
        const json = await res.json();
        setStagedData(json);
      }
    } catch {
      // Non-fatal staged funnel load
    } finally {
      setLoadingStaged(false);
    }
  }, [embedded]);

  const loadMetadata = useCallback(async () => {
    try {
      const lessonsUrl = embedded && defaultSymbol
        ? `/api/trading-agents/lessons?symbol=${encodeURIComponent(defaultSymbol.trim().toUpperCase())}&limit=8`
        : "/api/trading-agents/lessons?limit=15";
      const [auditRes, perfRes, lessonsRes] = await Promise.all([
        apiFetch("/api/trading-agents/audit"),
        embedded ? Promise.resolve(null) : apiFetch("/api/trading-agents/performance"),
        apiFetch(lessonsUrl),
      ]);
      if (auditRes.ok) {
        setAuditData(await auditRes.json());
      }
      if (perfRes && perfRes.ok) {
        const json = await perfRes.json();
        setScorecard(json.scorecard ?? null);
      }
      if (lessonsRes.ok) {
        const lJson = await lessonsRes.json();
        setLessons(Array.isArray(lJson.lessons) ? lJson.lessons : []);
      }
    } catch {
      // Non-fatal metadata load
    }
  }, [defaultSymbol, embedded]);

  useEffect(() => {
    loadMetadata();
    if (!embedded) {
      loadStagedCandidates();
    }
  }, [embedded, loadMetadata, loadStagedCandidates]);

  const handleRunAnalysis = async (bypassCache = false, symbolOverride?: string) => {
    const cleanSym = (symbolOverride ?? symbol).trim().toUpperCase();
    if (!cleanSym) return;
    if (symbolOverride) setSymbol(cleanSym);
    setAnalyzing(true);
    setErrorMsg(null);
    setTier4Snapshot(null);
    setTier4AutoPoll(false);
    try {
      const res = await apiFetch("/api/trading-agents/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: cleanSym,
          timeframe,
          playbook,
          useLlmEnrichment: true,
          bypassCache,
          forceFullAnalysis: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || `Analysis failed for ${cleanSym}`);
        toast.error(json.error || `Analysis failed for ${cleanSym}`);
        return;
      }
      setSynthesis(json.synthesis);
      toast.success(
        `${cleanSym} 9-specialist synthesis: ${json.synthesis.decision}${json.synthesis.cacheHit ? " (cached)" : ""}`
      );
      await loadMetadata();
    } catch {
      setErrorMsg("Network error while running 9-specialist analysis.");
      toast.error("Network error while running 9-specialist analysis.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRunTier4Check = useCallback(
    async (silent = false) => {
      if (!synthesis) return;
      const isShort =
        synthesis.decision === "SELL/SHORT SETUP" ||
        synthesis.directionalProbabilities.downPct > synthesis.directionalProbabilities.upPct;
      const lastPx = synthesis.stock.lastPrice;
      const entryTrigger = synthesis.entry.price ?? lastPx;
      const stopLoss =
        synthesis.stopLoss.level ??
        (isShort ? Number((entryTrigger * 1.01).toFixed(2)) : Number((entryTrigger * 0.99).toFixed(2)));
      const target1 =
        synthesis.targets.target1 ??
        (isShort ? Number((entryTrigger * 0.985).toFixed(2)) : Number((entryTrigger * 1.015).toFixed(2)));
      const prevCatCount = Number(
        synthesis.specialists.equityCatalystAnalyst.relevantMetrics.catalystCount ?? 0
      );

      setTier4Checking(true);
      try {
        const res = await apiFetch("/api/trading-agents/tier4-monitor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            symbol: synthesis.stock.symbol,
            direction: isShort ? "SHORT" : "BUY",
            entryTrigger,
            stopLoss,
            target1,
            previousCatalystCount: prevCatCount,
          }),
        });
        const json = await res.json();
        if (res.ok && json.monitor) {
          setTier4Snapshot(json.monitor);
          setTier4CatalystCount(Number(json.liveCatalystCount ?? 0));
          if (!silent) {
            toast.info(
              `Tier 4 Monitor (${synthesis.stock.symbol}): ${json.monitor.setupStillValid ? "Setup Valid" : "Invalidated"} · ${json.monitor.events.length} alert(s)`
            );
          }
        } else if (!silent) {
          toast.error(json.error || "Tier 4 monitor check failed");
        }
      } catch {
        if (!silent) toast.error("Network error during Tier 4 monitor check");
      } finally {
        setTier4Checking(false);
      }
    },
    [synthesis]
  );

  useEffect(() => {
    if (!tier4AutoPoll || !synthesis) return;
    const timer = setInterval(() => {
      void handleRunTier4Check(true);
    }, 30_000);
    return () => clearInterval(timer);
  }, [tier4AutoPoll, synthesis, handleRunTier4Check]);

  const handleRunExperiment = async () => {
    setExperimenting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch("/api/trading-agents/experiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timeframe,
          horizonBars: 6,
          stepBars: 5,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "6-way experiment failed");
        toast.error(json.error || "6-way experiment failed");
        return;
      }
      setExperiment(json.experiment);
      toast.success(
        `6-way experiment completed across ${json.experiment.totalBarsEvaluated} bars (${json.experiment.architectureRecommendation})`
      );
    } catch {
      setErrorMsg("Network error while running 6-way experiment.");
    } finally {
      setExperimenting(false);
    }
  };

  const handleEvaluateOutcomes = async () => {
    setEvaluating(true);
    try {
      const res = await apiFetch("/api/trading-agents/evaluate-outcomes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (res.ok) {
        setScorecard(json.scorecard ?? null);
        await loadMetadata();
        toast.success(
          `Settled ${json.evaluation?.evaluated ?? 0} decision(s) (${json.evaluation?.stillPending ?? 0} still pending, ${json.lessonsCount ?? 0} lessons)`
        );
      }
    } finally {
      setEvaluating(false);
    }
  };

  const specialistList = synthesis
    ? [
        synthesis.specialists.quantitativeAnalyst,
        synthesis.specialists.technicalPatternAnalyst,
        synthesis.specialists.equityCatalystAnalyst,
        synthesis.specialists.marketRegimeAnalyst,
        synthesis.specialists.historicalProbabilityAnalyst,
        synthesis.specialists.bullCaseAnalyst,
        synthesis.specialists.bearCaseAnalyst,
        synthesis.specialists.riskAnalyst,
        synthesis.specialists.finalSynthesizer,
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Workbench Header & Live Trigger Bar */}
      <section className="rounded-lg border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
              <BrainCircuit className="h-5 w-5 text-primary" />
              {embedded
                ? `TradingAgents 9-Specialist Team — ${symbol}`
                : "TradingAgents-Inspired 9-Specialist Intelligence Lab"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {embedded
                ? "On-demand 9-specialist debate with immutable EvidenceStore (e1..e6), multi-year Yahoo historical analogues, blind Bull/Bear thesis challenge, hard Risk Analyst veto, and NSE playbooks."
                : (
                  <>
                    Option A clean-room architectural adaptation of verified{" "}
                    <span className="font-mono text-foreground">TauricResearch/TradingAgents v1.0.1</span>{" "}
                    (TypeScript, Apache-2.0) — Immutable EvidenceStore (e1..e6), Blind Bull/Bear Debate,
                    Hard Risk Veto, NSE Playbooks, Nifty-50 Alpha Settlement &amp; 6-Way Value-Add Verification.
                  </>
                )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <span className="rounded border border-border bg-background px-2 py-1">
              Cache: {auditData?.cacheStats.cachedEntries ?? 0}
              {typeof auditData?.cacheStats.cacheHitRatePct === "number" &&
              (auditData.cacheStats.cacheHits ?? 0) + (auditData.cacheStats.cacheMisses ?? 0) > 0
                ? ` (${auditData.cacheStats.cacheHitRatePct.toFixed(0)}% hit)`
                : ""}{" "}
              · Max Conc: {auditData?.cacheStats.maxConcurrent ?? 3}
            </span>
            {typeof auditData?.cacheStats.estimatedLlmCallReductionPct === "number" &&
              (auditData.cacheStats.llmCallsSkippedOptimization ?? 0) > 0 && (
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-emerald-300">
                  LLM Saved: {auditData.cacheStats.llmCallsSkippedOptimization} calls (
                  {auditData.cacheStats.estimatedLlmCallReductionPct.toFixed(0)}%)
                  {auditData.cacheStats.avgAnalysisLatencyMs
                    ? ` · ${auditData.cacheStats.avgAnalysisLatencyMs}ms avg`
                    : ""}
                </span>
              )}
            <span className="rounded border border-border bg-background px-2 py-1">
              LLM Diversity:{" "}
              {auditData?.providerStatus.expectedDiversityMode === "MULTI_PROVIDER"
                ? `Multi-Provider (${auditData.providerStatus.activeProviderCount})`
                : auditData?.providerStatus.activeProviderCount
                  ? "Single Provider + Quant Fallback"
                  : "Deterministic Quant Only"}
            </span>
          </div>
        </div>

        {/* Symbol Input, Playbook Selector & Actions */}
        <div className="flex flex-wrap items-end gap-3 text-xs">
          {!embedded && (
            <label className="space-y-1">
              <span className="text-muted-foreground">NSE Symbol</span>
              <input
                type="text"
                aria-label="TradingAgents NSE Symbol"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="block w-36 rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-foreground"
              />
            </label>
          )}
          <label className="space-y-1">
            <span className="text-muted-foreground">Timeframe</span>
            <select
              aria-label="TradingAgents Timeframe"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as "5m" | "15m" | "1d")}
              className="block rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-foreground"
            >
              <option value="5m">5m Intraday</option>
              <option value="15m">15m Intraday</option>
              <option value="1d">1d Daily</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-muted-foreground">Specialist Playbook</span>
            <select
              aria-label="TradingAgents Specialist Playbook"
              value={playbook}
              onChange={(e) => setPlaybook(e.target.value as TradingAgentsPlaybookId)}
              className="block rounded-md border border-input bg-background px-2.5 py-1.5 font-sans text-foreground"
            >
              {(auditData?.availablePlaybooks ?? PLAYBOOK_OPTIONS).map((pb) => (
                <option key={pb.id} value={pb.id}>
                  {pb.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => handleRunAnalysis(false)}
            disabled={analyzing}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <BrainCircuit className={`h-3.5 w-3.5 ${analyzing ? "animate-pulse" : ""}`} />
            {analyzing ? "Running 9 Specialists..." : "Run 9-Specialist Analysis"}
          </button>
          {!embedded && (
            <>
              <button
                type="button"
                onClick={handleRunExperiment}
                disabled={experimenting}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3.5 py-1.5 font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-50"
              >
                <FlaskConical className={`h-3.5 w-3.5 ${experimenting ? "animate-spin" : ""}`} />
                {experimenting ? "Running 6-Way Experiment..." : "Run 6-Way Value-Add Experiment"}
              </button>
              <button
                type="button"
                onClick={handleEvaluateOutcomes}
                disabled={evaluating}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 font-semibold text-foreground hover:bg-secondary/60 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${evaluating ? "animate-spin" : ""}`} />
                Evaluate Pending Outcomes
              </button>
            </>
          )}
        </div>

        {/* Quick Presets (standalone lab mode only) */}
        {!embedded && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-muted-foreground mr-1">Quick liquid NSE symbols:</span>
            {PRESET_SYMBOLS.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => setSymbol(sym)}
                className={`rounded border px-2 py-0.5 font-mono transition-colors ${
                  symbol === sym
                    ? "border-primary bg-primary/15 text-primary font-semibold"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {sym}
              </button>
            ))}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300"
          >
            {errorMsg}
          </div>
        )}
      </section>

      {/* Staged Cost-Efficient Tier 1 -> Tier 2 -> Tier 3 Candidate Funnel (standalone lab mode) */}
      {!embedded && stagedData && (
        <section className="rounded-lg border border-border bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Activity className="h-4 w-4 text-primary" />
                Staged Tier 1 → Tier 2 → Tier 3 Shortlist Funnel (Zero LLM Calls)
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Fast deterministic scan filters the NSE universe so expensive 9-specialist debates run only on shortlisted setups.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
              <span className="rounded border border-border bg-background px-2 py-0.5 text-muted-foreground">
                Tier 1 Scanned: <strong className="text-foreground">{stagedData.funnel.tier1ScannedCount}</strong>
              </span>
              <span className="rounded border border-border bg-background px-2 py-0.5 text-muted-foreground">
                Tier 2 Shortlist: <strong className="text-sky-400">{stagedData.funnel.tier2ShortlistCount}</strong>
              </span>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                Tier 3 Qualified: <strong>{stagedData.funnel.tier3QualifiedCount}</strong>
              </span>
              <button
                type="button"
                onClick={loadStagedCandidates}
                disabled={loadingStaged}
                className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-foreground hover:bg-secondary/60 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${loadingStaged ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          </div>

          {stagedData.candidates.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No symbols currently pass Tier 2/3 qualification thresholds in stored 5m candles; you can still run on-demand analysis on any symbol above.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-1.5 font-medium">Symbol</th>
                    <th className="px-2 py-1.5 text-right font-medium">LTP</th>
                    <th className="px-2 py-1.5 text-right font-medium">Trend</th>
                    <th className="px-2 py-1.5 font-medium">Pattern / Catalyst</th>
                    <th className="px-2 py-1.5 font-medium">Routed Tier</th>
                    <th className="px-3 py-1.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {stagedData.candidates.map((c) => (
                    <tr key={c.symbol}>
                      <td className="px-3 py-1.5">
                        <span className="font-mono font-semibold text-foreground">{c.symbol}</span>
                        <span className="ml-1.5 text-[10px] text-muted-foreground">{c.sector}</span>
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-foreground">
                        ₹{c.lastPrice.toFixed(2)}{" "}
                        <span className={c.changePct >= 0 ? "text-emerald-400" : "text-red-400"}>
                          ({c.changePct >= 0 ? "+" : ""}
                          {c.changePct.toFixed(2)}%)
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-muted-foreground">
                        {c.trendStrength}/100
                      </td>
                      <td className="px-2 py-1.5 text-[11px] text-muted-foreground">
                        {c.topPattern ?? "Quant momentum"}
                        {c.catalystCount > 0 ? ` · ${c.catalystCount} news` : ""}
                      </td>
                      <td className="px-2 py-1.5 font-mono text-[10px]">
                        <span
                          className={`rounded border px-1.5 py-0.5 ${
                            c.invokeLlmSpecialists
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              : "border-sky-500/30 bg-sky-500/10 text-sky-300"
                          }`}
                        >
                          {c.invokeLlmSpecialists ? "TIER 3 QUALIFIED" : "TIER 2 CANDIDATE"}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRunAnalysis(false, c.symbol)}
                          disabled={analyzing}
                          className="rounded border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary hover:bg-primary/20 disabled:opacity-50"
                        >
                          Run Tier 3
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Final Decision Synthesis Output (Steps 2, 3, 4, 5) */}
      {synthesis && (
        <section className="rounded-lg border border-border bg-card p-5 space-y-5">
          {/* Header Row */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="font-mono text-lg font-bold text-foreground">
                  {synthesis.stock.symbol}
                </h3>
                <span className="text-xs text-muted-foreground">
                  {synthesis.stock.name} · {synthesis.stock.sector} · {synthesis.stock.timeframe}
                </span>
                <span
                  className={`rounded border px-2.5 py-0.5 font-mono text-xs font-bold ${decisionTone(synthesis.decision)}`}
                >
                  {synthesis.decision}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Setup: <strong className="text-foreground">{synthesis.setup}</strong> · Horizon:{" "}
                {synthesis.expectedTimeframe} · Data Timestamp:{" "}
                <span className="font-mono">{synthesis.entry.dataTimestamp}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded border border-border bg-background px-2 py-1">
                Confidence Status: <strong className="text-amber-300">{synthesis.confidenceStatus}</strong>
              </span>
              <span className="rounded border border-border bg-background px-2 py-1">
                Data Quality: <strong className="text-foreground">{synthesis.dataQuality}</strong>
              </span>
              <span className="rounded border border-border bg-background px-2 py-1">
                {synthesis.tierApplied} {synthesis.cacheHit ? "· CACHE HIT" : ""}
              </span>
            </div>
          </div>

          {/* 4-Column Quantitative Core Metrics */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 font-mono text-xs tabular-nums">
            <div className="rounded-md border border-border bg-background/60 p-3 space-y-1">
              <div className="font-sans text-[11px] text-muted-foreground">
                Directional Probabilities (Quant Engine)
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-emerald-400">UP {synthesis.directionalProbabilities.upPct.toFixed(1)}%</span>
                <span className="text-red-400">DN {synthesis.directionalProbabilities.downPct.toFixed(1)}%</span>
                <span className="text-muted-foreground">
                  SW {synthesis.directionalProbabilities.sidewaysPct.toFixed(1)}%
                </span>
              </div>
              <div className="font-sans text-[10px] text-muted-foreground truncate">
                {synthesis.directionalProbabilities.source}
              </div>
            </div>

            <div className="rounded-md border border-border bg-background/60 p-3 space-y-1">
              <div className="font-sans text-[11px] text-muted-foreground">
                Trade Geometry &amp; Risk/Reward
              </div>
              <div className="text-foreground font-semibold">
                LTP ₹{synthesis.stock.lastPrice.toFixed(2)} ({synthesis.stock.changePct >= 0 ? "+" : ""}
                {synthesis.stock.changePct.toFixed(2)}%)
              </div>
              <div className="text-[11px] text-muted-foreground">
                Entry {synthesis.entry.price != null ? `₹${synthesis.entry.price.toFixed(2)}` : "—"} · SL{" "}
                {synthesis.stopLoss.level != null ? `₹${synthesis.stopLoss.level.toFixed(2)}` : "—"} · T1{" "}
                {synthesis.targets.target1 != null ? `₹${synthesis.targets.target1.toFixed(2)}` : "—"} (
                {synthesis.riskReward.toTarget1 != null ? `${synthesis.riskReward.toTarget1}:1` : "—"})
              </div>
            </div>

            <div className="rounded-md border border-border bg-background/60 p-3 space-y-1">
              <div className="font-sans text-[11px] text-muted-foreground">
                Risk Analyst Authority
              </div>
              <div className={`text-sm font-bold ${riskTone(synthesis.riskAnalysis.verdict)}`}>
                {synthesis.riskAnalysis.verdict}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Risk Score {synthesis.riskAnalysis.riskScore}/100 ·{" "}
                {synthesis.riskAnalysis.vetoTriggered ? "HARD VETO ACTIVE" : "No hard veto"}
              </div>
            </div>

            <div className="rounded-md border border-border bg-background/60 p-3 space-y-1">
              <div className="font-sans text-[11px] text-muted-foreground">
                Weighted Conviction &amp; Disagreement
              </div>
              <div className="text-sm font-bold text-foreground">
                Score {synthesis.weightedCompositeScore >= 0 ? "+" : ""}
                {synthesis.weightedCompositeScore}/100 · Conf {synthesis.calibratedConfidence}%
              </div>
              <div className="text-[11px] text-muted-foreground">
                Disagreement {synthesis.agentDisagreement.score}/100 ({synthesis.agentDisagreement.level})
              </div>
            </div>
          </div>

          {/* Provenance, Playbook, Diversity & Context-Budget Telemetry */}
          <div className="rounded-md border border-border/80 bg-muted/20 p-3 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <Scale className="h-3.5 w-3.5 text-primary" />
                Provenance &amp; Independence Disclosure (Bull/Bear Blind Isolation:{" "}
                {synthesis.provenanceSummary.bullBearBlindIndependent ? "VERIFIED" : "OFF"})
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                {synthesis.playbookApplied && (
                  <span className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary">
                    Playbook: {synthesis.playbookApplied.shortLabel}
                  </span>
                )}
                {synthesis.modelDiversityMode && (
                  <span className="rounded border border-border bg-background px-2 py-0.5 text-foreground">
                    Mode: {synthesis.modelDiversityMode}
                  </span>
                )}
                {synthesis.recoverySummary && synthesis.recoverySummary.totalAttempts > 0 && (
                  <span className="rounded border border-border bg-background px-2 py-0.5 text-muted-foreground">
                    Budget: {synthesis.recoverySummary.estimatedInputTokensTotal} tok · Compacted{" "}
                    {synthesis.recoverySummary.compactedPromptsCount} · Rejected cites{" "}
                    {synthesis.recoverySummary.rejectedCitationsCount}
                  </span>
                )}
              </div>
            </div>
            {synthesis.playbookApplied && (
              <p className="text-[11px] text-foreground/85">
                <strong>Playbook Selection:</strong> {synthesis.playbookApplied.selectionReason}{" "}
                <span className="text-muted-foreground">({synthesis.playbookApplied.invalidationPriority})</span>
              </p>
            )}
            <p className="text-muted-foreground">{synthesis.provenanceSummary.sharedModelWarning}</p>
            <p className="text-[11px] text-muted-foreground">
              {synthesis.provenanceSummary.notEmbeddedDisclosure}
            </p>
          </div>

          {/* Blind Parallel Bull vs Bear Debate */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-md border border-emerald-500/25 bg-background/50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                  <TrendingUp className="h-4 w-4" />
                  Agent 6 — Bull Case Analyst (Blind to Bear)
                </h4>
                <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                  Strength {synthesis.bullCase.score}/100
                </span>
              </div>
              <p className="text-xs text-foreground">{synthesis.bullCase.summary}</p>
              <ul className="space-y-1 text-[11px] text-muted-foreground list-disc pl-4">
                {synthesis.bullCase.points.map((pt, idx) => (
                  <li key={idx}>{pt}</li>
                ))}
              </ul>
              <div className="pt-1 text-[11px] text-emerald-300/80">
                <strong>Strengthening Conditions:</strong>{" "}
                {synthesis.bullCase.strengtheningConditions.join(" · ")}
              </div>
            </div>

            <div className="rounded-md border border-red-500/25 bg-background/50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-red-400">
                  <TrendingDown className="h-4 w-4" />
                  Agent 7 — Bear Case Analyst (Blind to Bull)
                </h4>
                <span className="font-mono text-xs font-semibold text-red-300 tabular-nums">
                  Pressure {synthesis.bearCase.score}/100
                </span>
              </div>
              <p className="text-xs text-foreground">{synthesis.bearCase.summary}</p>
              <ul className="space-y-1 text-[11px] text-muted-foreground list-disc pl-4">
                {synthesis.bearCase.points.map((pt, idx) => (
                  <li key={idx}>{pt}</li>
                ))}
              </ul>
              {synthesis.bearCase.thesisFailureRisks.length > 0 && (
                <div className="pt-1 text-[11px] text-red-300/80">
                  <strong>Thesis Failure / Pre-Mortem Risks:</strong>{" "}
                  {synthesis.bearCase.thesisFailureRisks.join(" · ")}
                </div>
              )}
            </div>
          </div>

          {/* Final Reasoning, Risk Threats & Disagreements */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-md border border-border bg-background/50 p-4 space-y-2 text-xs">
              <h4 className="font-bold text-foreground flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                Final Synthesis Reasoning (Non-Majority Evidence Weighted)
              </h4>
              <ul className="space-y-1 text-muted-foreground list-disc pl-4">
                {synthesis.finalReasoning.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
              <div className="pt-2 border-t border-border/60 text-[11px] text-muted-foreground space-y-1">
                <div>
                  <strong>Historical Probability Audit (Agent 5):</strong>{" "}
                  <span className="text-foreground">{synthesis.historicalAudit.statusStatement}</span> (N=
                  {synthesis.historicalAudit.sampleSize}, {synthesis.historicalAudit.inSampleOrOos}, costsIncluded=
                  {String(synthesis.historicalAudit.costsIncluded)})
                </div>
                {synthesis.historicalAnalogueMeta && (
                  <div className="font-mono text-[10px] text-muted-foreground">
                    Multi-Year Analogue Source: {synthesis.historicalAnalogueMeta.sourceLabel} ·{" "}
                    {synthesis.historicalAnalogueMeta.dateRangeStart ?? "—"} to{" "}
                    {synthesis.historicalAnalogueMeta.dateRangeEnd ?? "—"} (Matched{" "}
                    {synthesis.historicalAnalogueMeta.matchedAnalogues} non-overlapping setups)
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-md border border-border bg-background/50 p-4 space-y-2 text-xs">
              <h4 className="font-bold text-foreground flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                Risk Threats, Invalidations &amp; Agent Disagreement
              </h4>
              {synthesis.riskAnalysis.mainThreats.length > 0 && (
                <ul className="space-y-1 text-amber-200/90 list-disc pl-4 text-[11px]">
                  {synthesis.riskAnalysis.mainThreats.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              )}
              {synthesis.agentDisagreement.disagreements.length > 0 && (
                <div className="text-[11px] text-muted-foreground">
                  <strong>Disagreements:</strong>{" "}
                  {synthesis.agentDisagreement.disagreements.join(" · ")}
                </div>
              )}
              {synthesis.agentDisagreement.contradictoryEvidence.length > 0 && (
                <div className="text-[11px] text-red-300">
                  <strong>Contradictory Evidence:</strong>{" "}
                  {synthesis.agentDisagreement.contradictoryEvidence.join(" · ")}
                </div>
              )}
              <div className="text-[11px] text-muted-foreground">
                <strong>Invalidations:</strong>{" "}
                {synthesis.riskAnalysis.invalidationConditions.join(" · ")}
              </div>
            </div>
          </div>

          {/* All 9 Specialist Cards */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Structured Outputs — All 9 Specialist Agents (Zod Schema-Validated)
            </h4>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {specialistList.map((sp) => (
                <div
                  key={sp.agentId}
                  className="rounded-md border border-border bg-background/60 p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{sp.agentName}</span>
                    <span className={`font-mono text-[11px] font-bold ${stanceTone(sp.stance)}`}>
                      {sp.stance} ({sp.directionalScore >= 0 ? "+" : ""}
                      {sp.directionalScore})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-muted-foreground">
                    <span>
                      {sp.model} · {sp.executionMode === "LLM_SPECIALIST" ? "LLM" : "QUANT"}
                    </span>
                    <span>
                      Conf {sp.confidence}% · Cites [{sp.citedEvidenceIds.join(",")}]
                    </span>
                  </div>
                  <p className="text-[11px] text-foreground/90 leading-relaxed">{sp.conclusion}</p>
                  {sp.verifiedEvidence.length > 0 && (
                    <div className="text-[10px] text-muted-foreground">
                      <strong>Fact:</strong> {sp.verifiedEvidence[0]}
                    </div>
                  )}
                  {sp.risks.length > 0 && (
                    <div className="text-[10px] text-amber-300/90">
                      <strong>Risk:</strong> {sp.risks[0]}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Immutable EvidenceStore Citations (e1..e6) */}
          <div className="rounded-md border border-border bg-background/40 overflow-hidden">
            <div className="border-b border-border px-3.5 py-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-primary" />
                Immutable EvidenceStore Citations (Adapted from TradingAgents v1.0.1)
              </span>
              <span className="font-mono text-[10px] text-muted-foreground">
                Fingerprint: {synthesis.evidencePacket.fingerprint}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-border/70 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-1.5 font-mono">ID</th>
                    <th className="px-3 py-1.5">Category</th>
                    <th className="px-3 py-1.5">Verified Summary</th>
                    <th className="px-3 py-1.5">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {synthesis.evidencePacket.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-1.5 font-mono font-bold text-primary">[{item.id}]</td>
                      <td className="px-3 py-1.5 font-mono text-foreground">{item.category}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{item.summary}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{item.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tier 4 Deterministic Setup Monitor (Triggers, VWAP/Volume, SL/Target, Pattern & News — Zero LLM Calls) */}
          <div className="rounded-md border border-border bg-background/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <Activity className="h-3.5 w-3.5 text-primary" />
                  Tier 4 — Live Setup Monitor ({synthesis.stock.symbol} · Zero LLM Calls)
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Monitors entry trigger, VWAP/volume hold, stop-loss/target hits, 3-candle breakouts, pattern invalidation, and fresh NSE/BSE news.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleRunTier4Check(false)}
                  disabled={tier4Checking}
                  className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-3 py-1 font-semibold text-primary hover:bg-primary/20 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${tier4Checking ? "animate-spin" : ""}`} />
                  {tier4Checking ? "Checking Tier 4..." : "Run Tier 4 Monitor Check"}
                </button>
                <button
                  type="button"
                  onClick={() => setTier4AutoPoll((v) => !v)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                    tier4AutoPoll
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tier4AutoPoll ? "Auto-Monitor 30s: ON" : "Auto-Monitor 30s: OFF"}
                </button>
              </div>
            </div>

            {tier4Snapshot && (
              <div className="space-y-2 border-t border-border/60 pt-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <span
                    className={`rounded border px-2 py-0.5 font-bold ${
                      tier4Snapshot.setupStillValid
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : "border-red-500/40 bg-red-500/10 text-red-300"
                    }`}
                  >
                    {tier4Snapshot.setupStillValid ? "SETUP VALID" : "INVALIDATED"}
                  </span>
                  <span className="text-foreground">
                    Live Price: ₹{tier4Snapshot.currentPrice.toFixed(2)}
                  </span>
                  <span className="text-muted-foreground">
                    Active Catalysts: {tier4CatalystCount} · Checked{" "}
                    {new Date(tier4Snapshot.evaluatedAt).toLocaleTimeString()}
                  </span>
                </div>
                {tier4Snapshot.events.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    No trigger, invalidation, SL/target, or new-catalyst alert fired on the latest closed 5m candle.
                  </p>
                ) : (
                  <ul className="space-y-1 text-[11px]">
                    {tier4Snapshot.events.map((evt, idx) => (
                      <li
                        key={`${evt.type}-${idx}`}
                        className={`rounded border px-2.5 py-1 ${
                          evt.severity === "CRITICAL"
                            ? "border-red-500/40 bg-red-500/10 text-red-300"
                            : evt.severity === "WARNING"
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        }`}
                      >
                        <span className="font-mono font-bold mr-1.5">[{evt.type}]</span>
                        {evt.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Step 7 — 6-Way Chronological Value-Add Experiment Results */}
      {experiment && (
        <section className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                <GitCompareArrows className="h-4 w-4 text-primary" />
                Step 7 — 6-Way Chronological Multi-Agent Value-Add Experiment (Post-Cost)
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Evaluated across {experiment.symbolsEvaluated.length} NSE symbols (
                {experiment.totalBarsEvaluated} chronological {experiment.timeframe} bars, horizon{" "}
                {experiment.horizonBars} bars, Groww costs &amp; slippage deducted).
              </p>
            </div>
            <span
              className={`rounded border px-2.5 py-1 font-mono text-xs font-bold ${
                experiment.architectureRecommendation === "KEEP_FULL_MULTI_AGENT"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : experiment.architectureRecommendation === "SIMPLIFY_TO_BEST_VARIANT"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                    : "border-border bg-background text-muted-foreground"
              }`}
            >
              Verdict: {experiment.architectureRecommendation}
            </span>
          </div>

          <p className="rounded-md border border-border/70 bg-background/60 px-3 py-2 text-xs text-foreground">
            {experiment.rationale}
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Architecture Variant</th>
                  <th className="px-2 py-2 text-right font-medium">Trades</th>
                  <th className="px-2 py-2 text-right font-medium">Dir Acc</th>
                  <th className="px-2 py-2 text-right font-medium">UP / DN / SW</th>
                  <th className="px-2 py-2 text-right font-medium">Brier / ECE</th>
                  <th className="px-2 py-2 text-right font-medium">T1 / SL %</th>
                  <th className="px-2 py-2 text-right font-medium">FP / Missed</th>
                  <th className="px-2 py-2 text-right font-medium">NO TRADE Eff</th>
                  <th className="px-2 py-2 text-right font-medium">Net Exp (₹)</th>
                  <th className="px-2 py-2 text-right font-medium">PF</th>
                  <th className="px-2 py-2 text-right font-medium">Max DD (₹)</th>
                  <th className="px-2 py-2 text-right font-medium">R:R</th>
                  <th className="px-3 py-2 text-right font-medium">Consist</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                {experiment.variants.map((v) => {
                  const isBest = v.variantId === experiment.bestVariantByExpectancy;
                  const isVetoProtected =
                    v.tradesTaken === 0 &&
                    (v.variantId === "5_QUANT_PLUS_RISK_VETO" ||
                      v.variantId === "6_FULL_MULTI_AGENT_SYNTHESIS") &&
                    experiment.architectureRecommendation === "KEEP_FULL_MULTI_AGENT";
                  return (
                    <tr key={v.variantId} className={isBest || isVetoProtected ? "bg-primary/5" : ""}>
                      <td className="px-3 py-2 font-sans font-medium text-foreground">
                        <div>{v.label}</div>
                        <div className="mt-0.5 flex flex-wrap gap-1.5 font-mono text-[10px]">
                          <span className="text-muted-foreground">{v.calibrationStatus}</span>
                          {isBest && <span className="font-bold text-primary">BEST TRADED EXP</span>}
                          {isVetoProtected && (
                            <span className="font-bold text-emerald-400">VETO PROTECTED</span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right">{v.tradesTaken}</td>
                      <td className="px-2 py-2 text-right">
                        {v.tradesTaken > 0 ? `${v.directionalAccuracyPct.toFixed(1)}%` : "—"}
                      </td>
                      <td className="px-2 py-2 text-right text-[11px] text-muted-foreground">
                        {v.upAccuracyPct != null ? `${v.upAccuracyPct.toFixed(0)}%` : "—"} /{" "}
                        {v.downAccuracyPct != null ? `${v.downAccuracyPct.toFixed(0)}%` : "—"} /{" "}
                        {v.sidewaysAccuracyPct != null ? `${v.sidewaysAccuracyPct.toFixed(0)}%` : "—"}
                      </td>
                      <td className="px-2 py-2 text-right text-[11px]">
                        {v.brierScore != null ? v.brierScore.toFixed(3) : "—"} /{" "}
                        {v.expectedCalibrationErrorPct != null
                          ? `${v.expectedCalibrationErrorPct.toFixed(1)}%`
                          : "—"}
                      </td>
                      <td className="px-2 py-2 text-right text-[11px]">
                        {v.tradesTaken > 0
                          ? `${v.targetHitRatePct.toFixed(0)}% / ${v.stopLossHitRatePct.toFixed(0)}%`
                          : "—"}
                      </td>
                      <td className="px-2 py-2 text-right text-[11px]">
                        {v.falsePositiveCount} / {v.missedOpportunitiesCount}
                      </td>
                      <td className="px-2 py-2 text-right text-emerald-300">
                        {v.noTradeEffectivenessPct != null
                          ? `${v.noTradeEffectivenessPct.toFixed(1)}%`
                          : "—"}
                      </td>
                      <td
                        className={`px-2 py-2 text-right font-semibold ${
                          v.netExpectancyInr >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        ₹{v.netExpectancyInr.toFixed(2)}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {v.profitFactor != null ? v.profitFactor.toFixed(2) : "—"}
                      </td>
                      <td className="px-2 py-2 text-right text-amber-300">
                        ₹{v.maxDrawdownInr.toFixed(2)}
                      </td>
                      <td className="px-2 py-2 text-right">{v.avgRiskReward.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right">{v.decisionConsistencyPct.toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {experiment.agentAttribution && experiment.agentAttribution.length > 0 && (
            <div className="space-y-2 border-t border-border pt-4">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Phase 3 — Chronological Per-Agent Attribution (Signal vs Noise Audit)
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Measures each specialist independently over the identical walk-forward bars to identify which agents improve decisions vs introduce noise.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Specialist Agent</th>
                      <th className="px-2 py-1.5 text-right font-medium">Calls</th>
                      <th className="px-2 py-1.5 text-right font-medium">Dir Acc</th>
                      <th className="px-2 py-1.5 text-right font-medium">UP / DN / SW</th>
                      <th className="px-2 py-1.5 text-right font-medium">Opp FP %</th>
                      <th className="px-2 py-1.5 text-right font-medium">Brier</th>
                      <th className="px-2 py-1.5 text-right font-medium">Veto Save</th>
                      <th className="px-2 py-1.5 font-medium">Signal Status</th>
                      <th className="px-3 py-1.5 font-medium">Empirical Finding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                    {experiment.agentAttribution.map((row) => (
                      <tr key={row.agentId}>
                        <td className="px-3 py-1.5 font-sans font-medium text-foreground">
                          {row.agentName}
                        </td>
                        <td className="px-2 py-1.5 text-right">{row.directionalCalls}</td>
                        <td className="px-2 py-1.5 text-right">
                          {row.rawDirectionalAccuracyPct != null
                            ? `${row.rawDirectionalAccuracyPct.toFixed(1)}%`
                            : "—"}
                        </td>
                        <td className="px-2 py-1.5 text-right text-[11px] text-muted-foreground">
                          {row.upAccuracyPct != null ? `${row.upAccuracyPct.toFixed(0)}%` : "—"} /{" "}
                          {row.downAccuracyPct != null ? `${row.downAccuracyPct.toFixed(0)}%` : "—"} /{" "}
                          {row.sidewaysAccuracyPct != null ? `${row.sidewaysAccuracyPct.toFixed(0)}%` : "—"}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          {row.falsePositiveRatePct != null
                            ? `${row.falsePositiveRatePct.toFixed(1)}%`
                            : "—"}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          {row.brierScore != null ? row.brierScore.toFixed(3) : "—"}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          {row.vetoCount > 0 && row.vetoSaveRatePct != null
                            ? `${row.vetoSaveRatePct.toFixed(1)}% (${row.vetoSavedLosses}/${row.vetoCount})`
                            : "—"}
                        </td>
                        <td className="px-2 py-1.5 text-[10px]">
                          <span
                            className={`rounded border px-1.5 py-0.5 font-bold ${
                              row.signalClassification === "IMPROVES_DECISIONS"
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                : row.signalClassification === "NOISE_CANDIDATE"
                                  ? "border-red-500/40 bg-red-500/10 text-red-300"
                                  : "border-border bg-background text-muted-foreground"
                            }`}
                          >
                            {row.signalClassification}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 font-sans text-[11px] text-muted-foreground">
                          {row.finding}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 3rd-Candle Breakout Detection & Live Alert Monitor (standalone lab mode only) */}
      {!embedded && <ThirdCandleBreakoutPanel focusSymbol={symbol} compact />}

      {/* Step 6 — Persistent Per-Agent Performance Scorecard (standalone lab mode only) */}
      {!embedded && scorecard && (
        <section className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Step 6 — Persistent Per-Agent Causal Outcome Tracking
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {scorecard.weightAdjustmentNote}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 font-mono text-[11px] tabular-nums text-muted-foreground">
              <span className="rounded border border-border bg-background px-2 py-0.5">
                Recorded: {scorecard.totalRecorded}
              </span>
              <span className="rounded border border-border bg-background px-2 py-0.5">
                Pending: {scorecard.pendingCount}
              </span>
              <span className="rounded border border-border bg-background px-2 py-0.5">
                Completed: {scorecard.completedCount}
              </span>
              <span className="rounded border border-border bg-background px-2 py-0.5">
                Nifty Alpha:{" "}
                {scorecard.overallFinalDecision.avgAlphaVsNiftyPct != null
                  ? `${scorecard.overallFinalDecision.avgAlphaVsNiftyPct >= 0 ? "+" : ""}${scorecard.overallFinalDecision.avgAlphaVsNiftyPct.toFixed(2)}%`
                  : "—"}
              </span>
              <span className="rounded border border-border bg-background px-2 py-0.5">
                Veto Saves: {scorecard.overallFinalDecision.riskVetoesSavedCount}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Specialist Agent</th>
                  <th className="px-2 py-2 text-right font-medium">Eval N</th>
                  <th className="px-2 py-2 text-right font-medium">Dir Acc %</th>
                  <th className="px-2 py-2 text-right font-medium">False Pos</th>
                  <th className="px-2 py-2 text-right font-medium">Missed</th>
                  <th className="px-2 py-2 text-right font-medium">Veto Saves</th>
                  <th className="px-2 py-2 text-right font-medium">Brier</th>
                  <th className="px-2 py-2 text-right font-medium">Weight</th>
                  <th className="px-3 py-2 font-medium">Weight Governance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                {scorecard.agents.map((row) => (
                  <tr key={row.agentId}>
                    <td className="px-3 py-2 font-sans font-medium text-foreground">
                      {row.agentName}
                    </td>
                    <td className="px-2 py-2 text-right">{row.evaluatedCount}</td>
                    <td className="px-2 py-2 text-right">
                      {row.directionalAccuracyPct != null
                        ? `${row.directionalAccuracyPct.toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="px-2 py-2 text-right">{row.falsePositives}</td>
                    <td className="px-2 py-2 text-right">{row.missedOpportunities}</td>
                    <td className="px-2 py-2 text-right">
                      {row.vetoCount > 0 ? `${row.vetoSavedLosses}/${row.vetoCount}` : "—"}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {row.brierScore != null ? row.brierScore.toFixed(4) : "—"}
                    </td>
                    <td className="px-2 py-2 text-right">{row.currentWeight.toFixed(2)}</td>
                    <td className="px-3 py-2 font-sans text-[11px] text-muted-foreground">
                      {row.weightStatus === "REDUCE_OR_REMOVE_CANDIDATE" ? (
                        <span className="text-red-400 font-semibold">{row.statusNote}</span>
                      ) : (
                        row.statusNote
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Causal Post-Settlement Lessons Memory (strictly settled before analysis timestamp) */}
      {lessons.length > 0 && (
        <section className="rounded-lg border border-border bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Causal Post-Settlement Lessons ({lessons.length})
              </h3>
              <p className="text-xs text-muted-foreground">
                Append-only factual settlement memory (vs Nifty 50 benchmark &amp; Groww costs). Only lessons settled strictly prior to analysis time are injected.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-1.5 font-medium">Symbol</th>
                  <th className="px-2 py-1.5 font-medium">Decision</th>
                  <th className="px-2 py-1.5 text-right font-medium">Actual %</th>
                  <th className="px-2 py-1.5 text-right font-medium">Alpha vs Nifty</th>
                  <th className="px-3 py-1.5 font-medium">Settled Factual Lesson</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {lessons.map((l) => (
                  <tr key={l.lessonId}>
                    <td className="px-3 py-1.5 font-mono font-semibold text-foreground">{l.symbol}</td>
                    <td className="px-2 py-1.5 font-mono text-[11px] text-muted-foreground">{l.decision}</td>
                    <td
                      className={`px-2 py-1.5 text-right font-mono tabular-nums ${
                        l.actualReturnPct >= 0 ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {l.actualReturnPct >= 0 ? "+" : ""}
                      {l.actualReturnPct.toFixed(2)}%
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right font-mono tabular-nums ${
                        l.alphaVsNiftyPct == null
                          ? "text-muted-foreground"
                          : l.alphaVsNiftyPct >= 0
                            ? "text-emerald-400"
                            : "text-red-400"
                      }`}
                    >
                      {l.alphaVsNiftyPct != null
                        ? `${l.alphaVsNiftyPct >= 0 ? "+" : ""}${l.alphaVsNiftyPct.toFixed(2)}%`
                        : "—"}
                    </td>
                    <td className="px-3 py-1.5 text-[11px] text-muted-foreground">{l.lessonText}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Step 1 & Step 9 — Verified TradingAgents v1.0.1 Deep Audit & Integration Decision (standalone lab mode only) */}
      {!embedded && auditData && (
        <section className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                <AlertTriangle className="h-4 w-4 text-primary" />
                Step 1 &amp; Step 9 — Live Repository Audit ({auditData.audit.verifiedReleaseVersion}) &amp; Integration Decision
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {auditData.audit.outdatedMythCorrection}
              </p>
            </div>
            <span className="rounded border border-primary/40 bg-primary/10 px-2.5 py-1 font-mono text-xs font-bold text-primary">
              {auditData.audit.integrationDecision.selectedLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4 text-xs">
            {auditData.audit.integrationDecision.optionsEvaluated.map((opt) => (
              <div
                key={opt.option}
                className={`rounded-md border p-3 space-y-1 ${
                  opt.verdict === "SELECTED"
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : "border-border bg-background/50"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-bold text-foreground">{opt.option}</span>
                  <span
                    className={
                      opt.verdict === "SELECTED"
                        ? "font-bold text-emerald-400"
                        : "text-muted-foreground"
                    }
                  >
                    {opt.verdict}
                  </span>
                </div>
                <div className="font-semibold text-foreground">{opt.title}</div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{opt.rationale}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 text-[11px]">
            <div className="rounded border border-border bg-background/40 p-2.5">
              <div className="font-mono font-bold text-foreground">Tier 1 — Fast Scan</div>
              <p className="mt-0.5 text-muted-foreground">{auditData.tiersPolicy.tier1}</p>
            </div>
            <div className="rounded border border-border bg-background/40 p-2.5">
              <div className="font-mono font-bold text-foreground">Tier 2 — Candidate</div>
              <p className="mt-0.5 text-muted-foreground">{auditData.tiersPolicy.tier2}</p>
            </div>
            <div className="rounded border border-border bg-background/40 p-2.5">
              <div className="font-mono font-bold text-foreground">Tier 3 — Full 9-Agent</div>
              <p className="mt-0.5 text-muted-foreground">{auditData.tiersPolicy.tier3}</p>
            </div>
            <div className="rounded border border-border bg-background/40 p-2.5">
              <div className="font-mono font-bold text-foreground">Tier 4 — Monitor</div>
              <p className="mt-0.5 text-muted-foreground">{auditData.tiersPolicy.tier4}</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
