import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  TrendingUp,
  TrendingDown,
  Activity,
  RefreshCw,
  ArrowRight,
  Newspaper,
  ShieldCheck,
  AlertTriangle,
  CalendarClock,
  Bell,
  Ban,
  Cpu,
  Target,
  Clock,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import ProviderHealthBar, {
  type ProviderStatusItem,
  type PersistenceHealthInfo,
} from "@/components/ProviderHealthBar";
import IntradayScannerPanel, { type ExtendedIntradayScanOutput } from "@/components/IntradayScannerPanel";
import ContinuousScannerStatusBar from "@/components/ContinuousScannerStatusBar";
import TopIntradayOpportunitiesPanel from "@/components/TopIntradayOpportunitiesPanel";
import { DEFAULT_SCANNER_MIN_PRICE, DEFAULT_SCANNER_MAX_PRICE } from "@/lib/intradayEngine";
import type { MarketRegimeAssessment } from "@/lib/signalQualityEngine";
import type {
  NineThirtyMarketScanReport,
  ContinuousIntradayAlert,
} from "@/lib/intradayAlertEngine";
import { apiFetch } from "@/lib/apiClient";

const PRICE_RANGE_STORAGE_KEY = "predictwise_scanner_price_range_v1";

function loadSavedPriceRange(): { minPrice: number; maxPrice: number } {
  try {
    const raw = localStorage.getItem(PRICE_RANGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const min = Number(parsed?.minPrice);
      const max = Number(parsed?.maxPrice);
      if (Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max > 0 && min <= max) {
        return { minPrice: min, maxPrice: max };
      }
    }
  } catch {
    // Ignore storage read error
  }
  return { minPrice: DEFAULT_SCANNER_MIN_PRICE, maxPrice: DEFAULT_SCANNER_MAX_PRICE };
}

function formatIstClock(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  })} IST`;
}

interface IndexOverviewItem {
  name: string;
  symbol: string;
  value: number | null;
  change: number | null;
  changePct: number | null;
  source: string;
  fetchedAt: string | null;
}

interface SectorStrengthItem {
  sector: string;
  changePct: number;
}

interface MajorCatalystItem {
  id: string;
  headline: string;
  priority: string;
  sector: string;
  expectedDirection: string;
  source: string;
  publishedAt: string;
  directSymbols: string[];
}

interface MarketOverviewResponse {
  fetchedAt: string;
  marketOpenIst: boolean;
  indices: IndexOverviewItem[];
  regime: string;
  regimeAssessment?: MarketRegimeAssessment;
  strongSectors?: SectorStrengthItem[];
  weakSectors?: SectorStrengthItem[];
  majorCatalysts?: MajorCatalystItem[];
  breadth: {
    advancers: number | null;
    decliners: number | null;
    unchanged: number | null;
    ratio: number | null;
    source: string;
    isDelayed: boolean;
    fetchedAt: string | null;
  };
  storage?: PersistenceHealthInfo;
  providers: ProviderStatusItem[];
}

interface LiveAlertsFeedResponse {
  latest930Report: NineThirtyMarketScanReport | null;
  liveAlerts: ContinuousIntradayAlert[];
  last930ScanIstDate: string | null;
  nineThirtyWindowStatus: {
    inWindow: boolean;
    istDate: string;
    istTimeLabel: string;
  };
  lastKnownRegime: string | null;
  trackedActiveCount: number;
}

interface AccuracyApiResponse {
  accuracy: {
    totalSnapshots: number;
    pendingCount: number;
    completedCount: number;
    correctCount: number;
    partiallyCorrectCount: number;
    incorrectCount: number;
    directionalAccuracyPct: number | null;
    strictCorrectRatePct: number | null;
    withinExpectedRangePct: number | null;
    brierScore: number | null;
    isExperimental: boolean;
  };
}

interface LearningSummaryResponse {
  state: {
    activeModelVersion: string;
    strategyVersion: string;
    updatedAt: string;
    plattA: number;
    plattB: number;
    patternReliabilityMap: Record<
      string,
      { sampleSize: number; winRatePct: number; weightMultiplier: number }
    >;
  };
  accuracy: {
    totalPredictions: number;
    evaluatedCount: number;
    pendingCount: number;
    overall: {
      sampleSize: number;
      winRatePct: number | null;
      directionAccuracyPct: number | null;
      avgNetR: number | null;
    };
    byStrategy: Array<{
      label: string;
      sampleSize: number;
      winRatePct: number | null;
    }>;
  };
  minSamplesForLearning: number;
  samplesRemainingForFirstCycle: number;
}

interface NextDayOutlookResponse {
  nextTradingDateIst: string;
  isMarketOpenNow: boolean;
  sessionLabel: string;
  priceRange: { minPrice: number; maxPrice: number };
  totalInRangeEvaluated: number;
  bullishPicks: Array<{
    symbol: string;
    name: string;
    sector: string;
    baseClosePrice: number;
    projectedCloseTarget: number;
    direction: string;
    probabilityPct: number;
    confidenceScore: number;
    bullishPlan: { triggerPrice: number; stopLoss: number; target1: number } | null;
  }>;
  bearishPicks: Array<{
    symbol: string;
    name: string;
    sector: string;
    baseClosePrice: number;
    projectedCloseTarget: number;
    direction: string;
    probabilityPct: number;
    confidenceScore: number;
    bearishPlan: { triggerPrice: number; stopLoss: number; target1: number } | null;
  }>;
}

export default function Dashboard() {
  const [overview, setOverview] = useState<MarketOverviewResponse | null>(null);
  const [scanData, setScanData] = useState<ExtendedIntradayScanOutput | null>(null);
  const [nextDayOutlook, setNextDayOutlook] = useState<NextDayOutlookResponse | null>(null);
  const [alertsFeed, setAlertsFeed] = useState<LiveAlertsFeedResponse | null>(null);
  const [accuracyData, setAccuracyData] = useState<AccuracyApiResponse["accuracy"] | null>(null);
  const [learningData, setLearningData] = useState<LearningSummaryResponse | null>(null);
  const [running930Scan, setRunning930Scan] = useState(false);
  const [loadingNextDay, setLoadingNextDay] = useState(false);
  const [priceRange, setPriceRange] = useState<{ minPrice: number; maxPrice: number }>(loadSavedPriceRange);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingScanner, setLoadingScanner] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const res = await apiFetch("/api/market/overview");
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || json.error || "Failed to load market overview");
      setOverview(json);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : "Market overview unavailable");
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadScanner = useCallback(
    async (overrideRange?: { minPrice: number; maxPrice: number }, forceRefresh = false) => {
      const activeRange = overrideRange ?? priceRange;
      setLoadingScanner(true);
      setScannerError(null);
      try {
        const params = new URLSearchParams({
          minPrice: String(activeRange.minPrice),
          maxPrice: String(activeRange.maxPrice),
          ...(forceRefresh ? { refresh: "1" } : {}),
        });
        const res = await apiFetch(`/api/scanner/latest?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.detail || json.error || "Scanner unavailable");
        setScanData(json);
      } catch (err) {
        setScannerError(err instanceof Error ? err.message : "Scanner failed");
      } finally {
        setLoadingScanner(false);
      }
    },
    [priceRange]
  );

  const loadAlertsFeed = useCallback(async () => {
    try {
      const res = await apiFetch("/api/alerts/live-feed");
      if (res.ok) {
        setAlertsFeed(await res.json());
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const loadAccuracyAndLearning = useCallback(async () => {
    try {
      const [accRes, learnRes] = await Promise.allSettled([
        apiFetch("/api/predictions/accuracy"),
        apiFetch("/api/learning/summary"),
      ]);
      if (accRes.status === "fulfilled" && accRes.value.ok) {
        const j = (await accRes.value.json()) as AccuracyApiResponse;
        setAccuracyData(j.accuracy ?? null);
      }
      if (learnRes.status === "fulfilled" && learnRes.value.ok) {
        setLearningData((await learnRes.value.json()) as LearningSummaryResponse);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const handleApplyPriceRange = (minPrice: number, maxPrice: number) => {
    const next = { minPrice, maxPrice };
    setPriceRange(next);
    try {
      localStorage.setItem(PRICE_RANGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write error
    }
  };

  const loadNextDayOutlook = useCallback(async () => {
    setLoadingNextDay(true);
    try {
      const params = new URLSearchParams({
        minPrice: String(priceRange.minPrice),
        maxPrice: String(priceRange.maxPrice),
      });
      const res = await apiFetch(`/api/market/next-day-outlook?${params.toString()}`);
      if (res.ok) {
        setNextDayOutlook(await res.json());
      }
    } catch {
      // Non-blocking
    } finally {
      setLoadingNextDay(false);
    }
  }, [priceRange]);

  const handleRun930Scan = async () => {
    setRunning930Scan(true);
    try {
      const res = await apiFetch("/api/alerts/930-scan/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          force: true,
          minPrice: priceRange.minPrice,
          maxPrice: priceRange.maxPrice,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || json.error || "9:30 AM scan failed");
      await loadAlertsFeed();
      toast.success(
        json.report?.hasOpportunities
          ? `9:30 Scan complete: ${json.report.qualifiedCount} qualified opportunities`
          : "9:30 Scan complete: No high-confidence setups found"
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to run 9:30 AM Market Scan");
    } finally {
      setRunning930Scan(false);
    }
  };

  useEffect(() => {
    loadOverview();
    loadScanner();
    loadNextDayOutlook();
    loadAlertsFeed();
    loadAccuracyAndLearning();
  }, [loadOverview, loadScanner, loadNextDayOutlook, loadAlertsFeed, loadAccuracyAndLearning]);

  const handleLogPaperTrade = async (sig: {
    symbol: string;
    direction: "BUY" | "SHORT";
    strategyId: string;
    entryTrigger: number;
    stopLoss: number;
    target1: number;
    target2: number;
    positionSizing: { quantity: number };
    probabilities: { probTarget1BeforeSL: number };
  }) => {
    try {
      const res = await apiFetch("/api/paper-trades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: sig.symbol,
          direction: sig.direction,
          strategyId: sig.strategyId,
          entryPrice: sig.entryTrigger,
          stopLoss: sig.stopLoss,
          target1: sig.target1,
          target2: sig.target2,
          quantity: Math.max(1, sig.positionSizing.quantity),
          predictedProbWin: sig.probabilities.probTarget1BeforeSL / 100,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Risk gatekeeper rejected trade");
        return;
      }
      toast.success(`Paper ${sig.direction} logged for ${sig.symbol}`);
    } catch {
      toast.error("Failed to log paper trade");
    }
  };

  const regimeAssessment = overview?.regimeAssessment ?? scanData?.regimeAssessment ?? null;
  const emergingSetups = scanData?.topOpportunities?.emergingSetups ?? [];
  const disqualifiedSummary = scanData?.topOpportunities?.disqualifiedSummary ?? [];
  const rejectedSignals = scanData?.rejectedCandidates ?? [];
  const totalEvaluatedAccuracy =
    (accuracyData?.completedCount ?? 0) + (learningData?.accuracy?.evaluatedCount ?? 0);
  const accuracyStatusLabel =
    totalEvaluatedAccuracy === 0
      ? "UNBACKTESTED (N=0)"
      : totalEvaluatedAccuracy < 30
        ? `SAMPLE TOO SMALL (N=${totalEvaluatedAccuracy} < 30)`
        : `CALIBRATED (N=${totalEvaluatedAccuracy})`;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="container mx-auto space-y-5 px-4 py-5 lg:px-8">
        {/* Compact Workstation Header (Phase 15: zero marketing copy) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3.5">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Intraday Decision Workstation
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              NSE Verified OHLCV + MCP (~1–3m delayed) · Signals only (manual Groww execution) · ₹2,500 capital · ₹50 max risk · ₹100 daily lockout
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/scanner"
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 whitespace-nowrap shrink-0"
            >
              Risk Planner
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleRun930Scan}
              disabled={running930Scan}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary/80 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Clock className={`h-3.5 w-3.5 ${running930Scan ? "animate-spin" : ""}`} />
              {running930Scan ? "Scanning 9:30..." : "Run 9:30 Scan"}
            </button>
            <button
              type="button"
              onClick={() => {
                loadOverview();
                loadScanner(undefined, true);
                loadAlertsFeed();
                loadAccuracyAndLearning();
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary/80 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview || loadingScanner ? "animate-spin" : ""}`} />
              Sync All
            </button>
          </div>
        </div>

        {/* Provider Health & Continuous Broad Scanner Strip */}
        <ProviderHealthBar
          providers={overview?.providers ?? []}
          marketOpenIst={overview?.marketOpenIst}
          onRefresh={loadOverview}
          isRefreshing={loadingOverview}
          staleLockoutReason={scanData?.decision === "INSUFFICIENT DATA" ? scanData.reason : null}
          storageHealth={overview?.storage ?? null}
        />

        <ContinuousScannerStatusBar
          compact
          onSweepCompleted={() => loadScanner(undefined, false)}
        />

        {/* SECTION 1 — MARKET OVERVIEW (Status, 10-State Regime & Policy, Breadth, Strong/Weak Sectors, VIX, Major Catalysts) */}
        {overviewError && (
          <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-300">
            <AlertTriangle className="mr-1.5 inline h-4 w-4" />
            {overviewError}
          </div>
        )}

        <section aria-label="Market Overview" className="space-y-3 rounded-lg border border-border bg-card/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <h2 className="text-sm font-bold tracking-wide text-foreground">
                1. MARKET OVERVIEW
              </h2>
              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <span className={`font-mono font-semibold ${overview?.marketOpenIst ? "text-emerald-400" : "text-amber-300"}`}>
                {overview?.marketOpenIst ? "NSE OPEN (IST)" : "NSE CLOSED (IST)"}
              </span>
              {regimeAssessment && (
                <>
                  <span aria-hidden="true" className="text-muted-foreground">·</span>
                  <span className="font-mono font-semibold text-primary">
                    Regime: {regimeAssessment.regimePolicy.label} ({regimeAssessment.vixBand})
                  </span>
                </>
              )}
            </div>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              Updated {formatIstClock(overview?.fetchedAt)}
            </span>
          </div>

          {/* Indices + Breadth */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {(overview?.indices ?? []).map((idx) => {
              const up = (idx.changePct ?? 0) >= 0;
              return (
                <div key={idx.symbol} className="rounded-md border border-border/80 bg-card p-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-muted-foreground">{idx.name}</span>
                    {idx.changePct !== null && (
                      <span
                        className={`inline-flex items-center gap-0.5 font-mono font-semibold tabular-nums ${
                          up ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                        {up ? "+" : ""}
                        {idx.changePct.toFixed(2)}%
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
                    {idx.value !== null
                      ? idx.value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                      : "Unavailable"}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-muted-foreground">{idx.source}</div>
                </div>
              );
            })}

            <div className="col-span-2 rounded-md border border-border/80 bg-card p-3 lg:col-span-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-muted-foreground">NSE Breadth</span>
                <Activity className="h-3.5 w-3.5 text-primary" />
              </div>
              <div className="mt-1 font-mono text-sm font-bold tabular-nums text-foreground">
                {overview?.breadth.advancers !== null && overview?.breadth.decliners !== null ? (
                  <>
                    <span className="text-emerald-400">{overview?.breadth.advancers} Adv</span>
                    <span className="mx-1 text-muted-foreground">/</span>
                    <span className="text-red-400">{overview?.breadth.decliners} Dec</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Syncing MCP</span>
                )}
              </div>
              <div className="mt-0.5 text-[10px] text-muted-foreground">
                Ratio {overview?.breadth.ratio ?? "—"} · {overview?.breadth.isDelayed ? "Delayed EOD/MCP" : "Live"}
              </div>
            </div>
          </div>

          {/* Regime Policy + Strong/Weak Sectors + Major Catalysts */}
          <div className="grid grid-cols-1 gap-3 border-t border-border/60 pt-3 text-xs lg:grid-cols-3">
            <div className="space-y-1">
              <div className="font-semibold text-muted-foreground">Phase 12 Active Regime Policy</div>
              {regimeAssessment ? (
                <>
                  <div className="font-medium text-foreground">{regimeAssessment.regimePolicy.summary}</div>
                  <div className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    Breakout x{regimeAssessment.regimePolicy.breakoutWeightMultiplier.toFixed(2)} · MeanRev x{regimeAssessment.regimePolicy.meanReversionWeightMultiplier.toFixed(2)} · Min R:R {regimeAssessment.regimePolicy.minRiskRewardOverride.toFixed(1)} · Stop ATR x{regimeAssessment.regimePolicy.stopLossAtrMultiplier.toFixed(2)}
                  </div>
                </>
              ) : (
                <div className="text-muted-foreground">Evaluating regime inputs...</div>
              )}
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-muted-foreground">Strong vs Weak Sectors</div>
              <div className="font-mono text-[11px] tabular-nums">
                <span className="text-emerald-400">Strong: </span>
                {(overview?.strongSectors?.length ?? 0) > 0
                  ? overview!.strongSectors!.map((s) => `${s.sector} (+${s.changePct.toFixed(1)}%)`).join(" · ")
                  : "None leading"}
              </div>
              <div className="font-mono text-[11px] tabular-nums">
                <span className="text-red-400">Weak: </span>
                {(overview?.weakSectors?.length ?? 0) > 0
                  ? overview!.weakSectors!.map((s) => `${s.sector} (${s.changePct.toFixed(1)}%)`).join(" · ")
                  : "None lagging"}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-muted-foreground">Major Catalysts (P1/P2)</span>
                <Link to="/ai-intelligence" className="text-[11px] font-medium text-primary hover:underline">
                  All News →
                </Link>
              </div>
              {(overview?.majorCatalysts?.length ?? 0) > 0 ? (
                <ul className="space-y-1">
                  {overview!.majorCatalysts!.slice(0, 2).map((c) => (
                    <li key={c.id} className="truncate text-[11px] text-foreground">
                      <span className="font-mono font-bold text-primary mr-1">[{c.priority}]</span>
                      {c.headline}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[11px] text-muted-foreground">No verified P1/P2 catalysts active right now.</div>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 2 — TOP 6–7 INTRADAY OPPORTUNITIES */}
        <TopIntradayOpportunitiesPanel
          data={scanData?.topOpportunities ?? null}
          isLoading={loadingScanner}
          priceRange={priceRange}
          onRefresh={() => {
            loadScanner(undefined, true);
            loadNextDayOutlook();
          }}
          onLogPaperTrade={handleLogPaperTrade}
        />

        {/* SECTIONS 3 & 4 — BULLISH OPPORTUNITIES & BEARISH OPPORTUNITIES (Validated BUY / SHORT Scanner) */}
        <IntradayScannerPanel
          data={scanData}
          isLoading={loadingScanner}
          error={scannerError}
          minPrice={priceRange.minPrice}
          maxPrice={priceRange.maxPrice}
          onApplyPriceRange={handleApplyPriceRange}
          onRefresh={() => {
            loadScanner(undefined, true);
            loadNextDayOutlook();
          }}
          onLogPaperTrade={handleLogPaperTrade}
        />

        {/* SECTION 5 — EMERGING SETUPS (Forming / Developing — Not Yet Confirmed) */}
        <section aria-label="Emerging Setups" className="rounded-lg border border-border bg-card/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
            <div>
              <h2 className="text-sm font-bold tracking-wide text-foreground">
                5. EMERGING SETUPS (DEVELOPING — NOT YET CONFIRMED)
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Forming intraday structures approaching breakout/breakdown triggers. Wait for candle close &amp; volume confirmation before entry.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {emergingSetups.length} developing
            </span>
          </div>

          {emergingSetups.length === 0 ? (
            <div className="py-3 text-xs text-muted-foreground">
              No developing setups currently between watch threshold and full confirmation in ₹{priceRange.minPrice}–₹{priceRange.maxPrice}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/60 text-[11px] text-muted-foreground">
                    <th className="py-1.5 pr-3">Symbol</th>
                    <th className="py-1.5 pr-3">Bias</th>
                    <th className="py-1.5 pr-3">Pattern / Setup</th>
                    <th className="py-1.5 pr-3 text-right">LTP</th>
                    <th className="py-1.5 pr-3 text-right">Trigger / SL / T1</th>
                    <th className="py-1.5 pr-3 text-right">Score</th>
                    <th className="py-1.5">Pending Confirmation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono tabular-nums">
                  {emergingSetups.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3 font-sans">
                        <Link to={`/stock/${encodeURIComponent(item.symbol)}`} className="font-mono font-bold text-foreground hover:underline">
                          {item.symbol}
                        </Link>
                        <div className="text-[10px] text-muted-foreground">{item.sector}</div>
                      </td>
                      <td className={`py-2 pr-3 font-bold ${item.direction === "BUY" ? "text-emerald-400" : item.direction === "SHORT" ? "text-red-400" : "text-amber-300"}`}>
                        {item.direction}
                      </td>
                      <td className="py-2 pr-3 font-sans text-foreground">{item.detectedPattern}</td>
                      <td className="py-2 pr-3 text-right text-foreground">₹{item.currentPrice.toFixed(2)}</td>
                      <td className="py-2 pr-3 text-right text-muted-foreground">
                        ₹{item.entryRange.trigger.toFixed(2)} / ₹{item.stopLoss.toFixed(2)} / ₹{item.target1.toFixed(2)}
                      </td>
                      <td className="py-2 pr-3 text-right text-foreground">{item.overallSetupScore}/100</td>
                      <td className="py-2 font-sans text-[11px] text-amber-300">
                        {item.reasonsAgainst[0] ?? "Awaiting volume/VWAP confirmation"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* SECTION 6 — LIVE ALERTS (Mandatory 9:30 AM IST Daily Scan + Continuous Intraday Alerts) */}
        <section aria-label="Live Alerts" className="rounded-lg border border-border bg-card/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-foreground">
                <Bell className="h-4 w-4 text-primary" />
                6. LIVE ALERTS (9:30 AM DAILY SCAN &amp; CONTINUOUS INTRADAY)
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Automatic mandatory 9:30 AM IST scan every NSE trading day + continuous high-quality breakout, VWAP, catalyst, target, SL &amp; regime alerts.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRun930Scan}
                disabled={running930Scan}
                className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/20 disabled:opacity-50 whitespace-nowrap"
              >
                <Clock className={`h-3.5 w-3.5 ${running930Scan ? "animate-spin" : ""}`} />
                {running930Scan ? "Running..." : "Trigger 9:30 Scan Now"}
              </button>
              <Link
                to="/ai-intelligence"
                className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
              >
                Push Settings →
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Mandatory 9:30 AM IST Scan Report */}
            <div className="rounded-md border border-border/80 bg-card p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-foreground">Mandatory 9:30 AM IST Daily Market Scan</span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {alertsFeed?.latest930Report
                    ? `${alertsFeed.latest930Report.istDate} · ${formatIstClock(alertsFeed.latest930Report.executedAt)}`
                    : "Not run today yet"}
                </span>
              </div>
              {alertsFeed?.latest930Report ? (
                <div className="space-y-2">
                  <div
                    className={`font-mono text-xs font-bold ${
                      alertsFeed.latest930Report.hasOpportunities ? "text-emerald-400" : "text-amber-300"
                    }`}
                  >
                    {alertsFeed.latest930Report.title}
                  </div>
                  <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded border border-border/60 bg-background/70 p-2.5 font-mono text-[11px] leading-relaxed text-muted-foreground">
                    {alertsFeed.latest930Report.body}
                  </pre>
                </div>
              ) : (
                <div className="rounded border border-border/60 bg-background/50 p-3 text-xs text-muted-foreground">
                  Scheduled automatically at 09:30 IST every NSE trading day (window status:{" "}
                  <span className="font-mono text-foreground">
                    {alertsFeed?.nineThirtyWindowStatus?.istTimeLabel ?? "IST"}
                  </span>
                  ). Click &ldquo;Trigger 9:30 Scan Now&rdquo; to execute and inspect today&apos;s scan report immediately.
                </div>
              )}
            </div>

            {/* Continuous Intraday Alerts Stream */}
            <div className="rounded-md border border-border/80 bg-card p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-foreground">Continuous Intraday Alert Stream</span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {alertsFeed?.liveAlerts?.length ?? 0} logged · {alertsFeed?.trackedActiveCount ?? 0} tracked
                </span>
              </div>
              {(alertsFeed?.liveAlerts?.length ?? 0) === 0 ? (
                <div className="rounded border border-border/60 bg-background/50 p-3 text-xs text-muted-foreground">
                  No continuous intraday alerts emitted yet. Alerts fire ONLY on confirmed breakouts/breakdowns, volume surges, VWAP shifts, material catalysts, regime transitions, target hits, or stop-loss invalidations.
                </div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {alertsFeed!.liveAlerts.slice(0, 8).map((a) => (
                    <div key={a.id} className="rounded border border-border/60 bg-background/60 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={a.url}
                          className="font-mono font-bold text-foreground hover:text-primary hover:underline"
                        >
                          [{a.priority}] {a.title}
                        </Link>
                        <span className="font-mono text-[10px] tabular-nums text-muted-foreground shrink-0">
                          {formatIstClock(a.createdAt)}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {a.pattern} · {a.confirmation}
                        {a.riskReward ? ` · R:R ${a.riskReward}` : ""}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* SECTIONS 7 & 8 — PREDICTION ACCURACY & LEARNING / MODEL PERFORMANCE (Phase 16 Strict Honesty) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* SECTION 7 — PREDICTION ACCURACY */}
          <section aria-label="Prediction Accuracy" className="rounded-lg border border-border bg-card/60 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
              <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-foreground">
                <Target className="h-4 w-4 text-primary" />
                7. PREDICTION ACCURACY
              </h2>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  totalEvaluatedAccuracy >= 30 ? "text-emerald-400" : "text-amber-300"
                }`}
              >
                {accuracyStatusLabel}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 font-mono text-xs tabular-nums">
              <div className="rounded-md border border-border/70 bg-card p-2.5">
                <div className="font-sans text-[11px] text-muted-foreground">15m Evaluated</div>
                <div className="mt-1 text-lg font-bold text-foreground">
                  {accuracyData?.completedCount ?? 0}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Pending: {accuracyData?.pendingCount ?? 0}
                </div>
              </div>
              <div className="rounded-md border border-border/70 bg-card p-2.5">
                <div className="font-sans text-[11px] text-muted-foreground">Directional Hit Rate</div>
                <div className="mt-1 text-lg font-bold text-foreground">
                  {accuracyData && accuracyData.completedCount > 0 && accuracyData.directionalAccuracyPct !== null
                    ? `${accuracyData.directionalAccuracyPct.toFixed(1)}%`
                    : "—"}
                </div>
                <div className="text-[10px] text-amber-300">
                  {accuracyData && accuracyData.completedCount > 0
                    ? accuracyData.completedCount < 30
                      ? "SAMPLE TOO SMALL"
                      : "Verified"
                    : "UNBACKTESTED"}
                </div>
              </div>
              <div className="rounded-md border border-border/70 bg-card p-2.5">
                <div className="font-sans text-[11px] text-muted-foreground">Brier Score</div>
                <div className="mt-1 text-lg font-bold text-foreground">
                  {accuracyData && accuracyData.completedCount > 0 && accuracyData.brierScore !== null
                    ? accuracyData.brierScore.toFixed(3)
                    : "—"}
                </div>
                <div className="text-[10px] text-muted-foreground">Lower is better</div>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground">
              Only real evaluated post-prediction OHLCV outcomes are counted. PredictWise never fabricates accuracy percentages when sample size is zero.
            </p>
          </section>

          {/* SECTION 8 — LEARNING & MODEL PERFORMANCE */}
          <section aria-label="Learning and Model Performance" className="rounded-lg border border-border bg-card/60 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
              <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-foreground">
                <Cpu className="h-4 w-4 text-primary" />
                8. LEARNING &amp; MODEL PERFORMANCE
              </h2>
              <Link to="/ai-performance" className="text-xs font-medium text-primary hover:underline">
                Calibration Lab →
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-3 font-mono text-xs tabular-nums">
              <div className="rounded-md border border-border/70 bg-card p-2.5">
                <div className="font-sans text-[11px] text-muted-foreground">Active Model</div>
                <div className="mt-1 truncate text-sm font-bold text-foreground">
                  {learningData?.state?.activeModelVersion ?? "v1.0-baseline"}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Platt ({learningData?.state?.plattA?.toFixed(2) ?? "1.00"}, {learningData?.state?.plattB?.toFixed(2) ?? "0.00"})
                </div>
              </div>
              <div className="rounded-md border border-border/70 bg-card p-2.5">
                <div className="font-sans text-[11px] text-muted-foreground">Learning Samples</div>
                <div className="mt-1 text-lg font-bold text-foreground">
                  {learningData?.accuracy?.evaluatedCount ?? 0}
                </div>
                <div className="text-[10px] text-amber-300">
                  {(learningData?.samplesRemainingForFirstCycle ?? 30) > 0
                    ? `Need ${learningData?.samplesRemainingForFirstCycle ?? 30} more`
                    : "Ready for update"}
                </div>
              </div>
              <div className="rounded-md border border-border/70 bg-card p-2.5">
                <div className="font-sans text-[11px] text-muted-foreground">Avg Net R</div>
                <div className="mt-1 text-lg font-bold text-foreground">
                  {learningData &&
                  learningData.accuracy.evaluatedCount > 0 &&
                  learningData.accuracy.overall.avgNetR !== null
                    ? `${learningData.accuracy.overall.avgNetR >= 0 ? "+" : ""}${learningData.accuracy.overall.avgNetR.toFixed(2)}R`
                    : "—"}
                </div>
                <div className="text-[10px] text-muted-foreground">Post-cost</div>
              </div>
            </div>

            <div className="text-[11px] text-muted-foreground">
              Walk-forward validation &amp; strict out-of-sample checks guard every model update. Strategies without ≥30 out-of-sample evaluations stay labeled <strong className="text-foreground">SAMPLE TOO SMALL</strong> or <strong className="text-foreground">UNBACKTESTED</strong>.
            </div>
          </section>
        </div>

        {/* SECTION 9 — NO-TRADE ZONE (Rejected Stocks & Exact Reasons) */}
        <section aria-label="No-Trade Zone" className="rounded-lg border border-border bg-card/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-foreground">
                <Ban className="h-4 w-4 text-amber-400" />
                9. NO-TRADE ZONE (REJECTED STOCKS &amp; BLOCKING REASONS)
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Transparent audit of stocks rejected for weak structure, poor R:R, negative EV, low liquidity, overextension, or regime conflict.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {disqualifiedSummary.length} rank-rejected · {rejectedSignals.length} gate-rejected
            </span>
          </div>

          {disqualifiedSummary.length === 0 && rejectedSignals.length === 0 ? (
            <div className="py-2 text-xs text-muted-foreground">
              Run a scan to inspect rejected NSE candidates and their exact blocking rules.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/60 text-[11px] text-muted-foreground">
                    <th className="py-1.5 pr-4">Symbol</th>
                    <th className="py-1.5 pr-4 text-right">Rank Score</th>
                    <th className="py-1.5">Primary Rejection / No-Trade Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {disqualifiedSummary.slice(0, 10).map((d) => (
                    <tr key={`dq-${d.symbol}`}>
                      <td className="py-1.5 pr-4 font-medium text-foreground whitespace-nowrap">
                        <Link to={`/stock/${encodeURIComponent(d.symbol)}`} className="font-mono font-bold hover:underline">
                          {d.symbol}
                        </Link>
                        <span className="ml-1.5 text-[11px] text-muted-foreground">{d.stockName}</span>
                      </td>
                      <td className="py-1.5 pr-4 text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                        {d.score}/100
                      </td>
                      <td className="py-1.5 text-[11px] text-amber-300">{d.primaryBlocker}</td>
                    </tr>
                  ))}
                  {rejectedSignals.slice(0, 6).map((r, idx) => {
                    const candidateScore =
                      typeof r.setupQualityScore === "number"
                        ? r.setupQualityScore
                        : typeof (r as unknown as { qualityScore?: number }).qualityScore === "number"
                          ? (r as unknown as { qualityScore: number }).qualityScore
                          : null;
                    const reasonsText =
                      r.primaryReason ||
                      (Array.isArray(r.failedGates) && r.failedGates.length > 0
                        ? r.failedGates.map((g) => g.reason || g.gate).join(" · ")
                        : Array.isArray((r as unknown as { rejectionReasons?: string[] }).rejectionReasons)
                          ? (r as unknown as { rejectionReasons: string[] }).rejectionReasons.join(" · ")
                          : "Blocked by intraday quality gate");
                    return (
                      <tr key={`rej-${r.symbol}-${idx}`}>
                        <td className="py-1.5 pr-4 font-medium text-foreground whitespace-nowrap">
                          <Link to={`/stock/${encodeURIComponent(r.symbol)}`} className="font-mono font-bold hover:underline">
                            {r.symbol}
                          </Link>
                          <span className="ml-1.5 text-[11px] text-muted-foreground">{r.direction} · {r.strategyName}</span>
                        </td>
                        <td className="py-1.5 pr-4 text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                          {candidateScore !== null ? `${candidateScore}/100` : "—"}
                        </td>
                        <td className="py-1.5 text-[11px] text-red-300">
                          {reasonsText}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Automatic Next Trading Day Outlook when NSE Market is Closed */}
        {nextDayOutlook && !nextDayOutlook.isMarketOpenNow && (
          <section
            aria-label="Next Trading Day Outlook"
            className="rounded-lg border border-primary/40 bg-card p-4 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2.5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <CalendarClock className="h-4 w-4 text-primary" />
                  NSE Market Closed — Next Trading Day Outlook ({nextDayOutlook.nextTradingDateIst})
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {nextDayOutlook.sessionLabel} · ₹{nextDayOutlook.priceRange.minPrice}–₹{nextDayOutlook.priceRange.maxPrice} ({nextDayOutlook.totalInRangeEvaluated} evaluated) · UNBACKTESTED / EXPERIMENTAL
                </p>
              </div>
              {loadingNextDay && <span className="text-[11px] text-muted-foreground">Updating...</span>}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="text-xs font-bold text-emerald-400">
                  Next-Day Bullish Watchlist ({nextDayOutlook.bullishPicks.length}/3)
                </div>
                {nextDayOutlook.bullishPicks.length === 0 ? (
                  <div className="rounded border border-border bg-background/50 p-3 text-xs text-muted-foreground">
                    No qualifying next-day bullish setups in ₹{nextDayOutlook.priceRange.minPrice}–₹{nextDayOutlook.priceRange.maxPrice}.
                  </div>
                ) : (
                  nextDayOutlook.bullishPicks.map((item) => (
                    <Link
                      key={item.symbol}
                      to={`/stock/${item.symbol}`}
                      className="block rounded-md border border-border bg-background/60 p-2.5 transition-colors hover:border-emerald-500/40"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-foreground">{item.symbol}</span>{" "}
                          <span className="text-muted-foreground">· {item.sector}</span>
                        </div>
                        <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                          Close ₹{item.baseClosePrice.toFixed(2)} → Target ₹{item.projectedCloseTarget.toFixed(2)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                        <span>Prob {item.probabilityPct.toFixed(1)}% · Conf {item.confidenceScore}/100</span>
                        {item.bullishPlan && (
                          <span>
                            Trigger &gt; ₹{item.bullishPlan.triggerPrice} · SL ₹{item.bullishPlan.stopLoss} · T1 ₹{item.bullishPlan.target1}
                          </span>
                        )}
                      </div>
                    </Link>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-red-400">
                  Next-Day Bearish Watchlist ({nextDayOutlook.bearishPicks.length}/3)
                </div>
                {nextDayOutlook.bearishPicks.length === 0 ? (
                  <div className="rounded border border-border bg-background/50 p-3 text-xs text-muted-foreground">
                    No qualifying next-day bearish setups in ₹{nextDayOutlook.priceRange.minPrice}–₹{nextDayOutlook.priceRange.maxPrice}.
                  </div>
                ) : (
                  nextDayOutlook.bearishPicks.map((item) => (
                    <Link
                      key={item.symbol}
                      to={`/stock/${item.symbol}`}
                      className="block rounded-md border border-border bg-background/60 p-2.5 transition-colors hover:border-red-500/40"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-foreground">{item.symbol}</span>{" "}
                          <span className="text-muted-foreground">· {item.sector}</span>
                        </div>
                        <span className="font-mono font-semibold text-red-400 tabular-nums">
                          Close ₹{item.baseClosePrice.toFixed(2)} → Target ₹{item.projectedCloseTarget.toFixed(2)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                        <span>Prob {item.probabilityPct.toFixed(1)}% · Conf {item.confidenceScore}/100</span>
                        {item.bearishPlan && (
                          <span>
                            Trigger &lt; ₹{item.bearishPlan.triggerPrice} · SL ₹{item.bearishPlan.stopLoss} · T1 ₹{item.bearishPlan.target1}
                          </span>
                        )}
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>
          </section>
        )}

        {/* Compact Non-Advisory Research Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            Personal quantitative research workstation — NOT a SEBI-registered investment advisor.
          </span>
          <span className="flex items-center gap-3">
            <Link to="/ai-intelligence" className="inline-flex items-center gap-1 hover:text-foreground">
              <Newspaper className="h-3 w-3" /> News &amp; Push
            </Link>
            <span>Signals only · No automated order execution.</span>
          </span>
        </footer>
      </main>
    </div>
  );
}
