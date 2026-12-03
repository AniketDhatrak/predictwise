import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import type { FinalQuantImplementationReport } from "@/lib/finalQuantReportEngine";

interface QuantServiceHealthPayload {
  contractVersion: string;
  architectureMode: string;
  externalServiceConfigured: boolean;
  authConfigured: boolean;
  remoteReachable: boolean;
  remoteStatus: string;
  activeFallback: string;
  productionLane: {
    engine: string;
    modelVersion: string;
    mlAutoPromotionAllowed: boolean;
  };
  guardrails: {
    timeoutMs: number;
    maxRetries: number;
    maxDataAgeMs: number;
    rateLimitPerMinute: number;
  };
  checkedAt: string;
}

interface FinalReportApiResponse {
  ok: boolean;
  serviceHealth: QuantServiceHealthPayload;
  finalReport: FinalQuantImplementationReport;
}

const STATUS_TONE: Record<string, string> = {
  "IMPLEMENTED AND TESTED": "text-emerald-400",
  ADAPT: "text-emerald-400",
  INTEGRATE: "text-emerald-400",
  "RESEARCH ONLY": "text-amber-300",
  EXPERIMENTAL: "text-amber-300",
  CHALLENGER: "text-sky-300",
  "SAMPLE TOO SMALL": "text-amber-400",
  UNBACKTESTED: "text-muted-foreground",
  REJECTED: "text-red-400",
  REJECT: "text-red-400",
};

export default function QuantResearchGovernancePanel() {
  const [data, setData] = useState<FinalReportApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [benchmarkRunning, setBenchmarkRunning] = useState(false);
  const [timeframe, setTimeframe] = useState<"5m" | "15m" | "1d">("5m");
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async (withBenchmark: boolean, tf: "5m" | "15m" | "1d") => {
    if (withBenchmark) {
      setBenchmarkRunning(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const url = withBenchmark
        ? `/api/quant/final-report?runBenchmark=1&timeframe=${encodeURIComponent(tf)}`
        : "/api/quant/final-report";
      const res = await apiFetch(url);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const json = (await res.json()) as FinalReportApiResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load quantitative research audit.");
    } finally {
      setLoading(false);
      setBenchmarkRunning(false);
    }
  }, []);

  useEffect(() => {
    void loadReport(false, timeframe);
  }, [loadReport, timeframe]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-lg border border-border bg-card" />
        <div className="h-56 animate-pulse rounded-lg border border-border bg-card" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div role="alert" className="rounded-lg border border-red-500/40 bg-card p-5 text-xs">
        <p className="font-semibold text-red-400">Quant Governance Report Unavailable</p>
        <p className="mt-1 text-muted-foreground">{error}</p>
        <button
          type="button"
          onClick={() => void loadReport(false, timeframe)}
          className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { finalReport, serviceHealth } = data;
  const ind = finalReport.sectionC_quantitativeImprovements.indicatorVerification;
  const bench = finalReport.sectionD_benchmarkAndBacktestResults.benchmarkSummary;
  const pwf = finalReport.sectionD_benchmarkAndBacktestResults.purgedWalkForwardSummary;
  const gate = finalReport.sectionD_benchmarkAndBacktestResults.productionReadinessSummary;
  const candleSnap = finalReport.sectionD_benchmarkAndBacktestResults.candleDatabaseSnapshot;

  return (
    <div className="space-y-6">
      {/* Header & Primary Action */}
      <section className="rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div className="max-w-3xl">
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
              <FlaskConical className="h-4 w-4 text-primary" />
              Quantitative Research, Model Governance &amp; Readiness Gate
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {finalReport.strictNonFabricationAttestation}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="quant-tf-select">
              Benchmark Timeframe
            </label>
            <select
              id="quant-tf-select"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as "5m" | "15m" | "1d")}
              className="rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
            >
              <option value="5m">5m Intraday</option>
              <option value="15m">15m Intraday</option>
              <option value="1d">1d Daily</option>
            </select>
            <button
              type="button"
              onClick={() => void loadReport(true, timeframe)}
              disabled={benchmarkRunning}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {benchmarkRunning ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {benchmarkRunning ? "Running Live Benchmark..." : "Run Live Benchmark & Readiness Audit"}
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-3 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Top Verification Metrics Grid */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-md border border-border bg-background/60 p-3">
            <div className="text-[11px] text-muted-foreground">TA-Lib Indicator Suite</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-400">
              {ind.passedCount}/{ind.totalChecks}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">Reference checks verified</div>
          </div>

          <div className="rounded-md border border-border bg-background/60 p-3">
            <div className="text-[11px] text-muted-foreground">Causal Feature Pipeline</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
              {finalReport.sectionC_quantitativeImprovements.totalCausalFeatures}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
              {finalReport.sectionC_quantitativeImprovements.featurePipelineVersion}
            </div>
          </div>

          <div className="rounded-md border border-border bg-background/60 p-3">
            <div className="text-[11px] text-muted-foreground">Stored Market Candles</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
              {candleSnap ? candleSnap.totalCandles.toLocaleString("en-IN") : "0"}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
              {candleSnap ? `${candleSnap.symbolCount} symbols · ${candleSnap.backend}` : "Unavailable"}
            </div>
          </div>

          <div className="rounded-md border border-border bg-background/60 p-3">
            <div className="text-[11px] text-muted-foreground">Quant Bridge Contract</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
              {serviceHealth.contractVersion.toUpperCase()}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {serviceHealth.externalServiceConfigured ? serviceHealth.remoteStatus : "In-Process TS Engine"}
            </div>
          </div>

          <div className="rounded-md border border-border bg-background/60 p-3">
            <div className="text-[11px] text-muted-foreground">ML Auto-Promotion</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-300">
              LOCKED
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              17-point gate + manual sign-off
            </div>
          </div>
        </div>
      </section>

      {/* Live Executed Benchmark & Phase 14 Readiness Verdict */}
      <section className="rounded-lg border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Live Out-of-Sample Benchmark &amp; Phase 14 Production Readiness Gate
          </h3>
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            Status: {finalReport.sectionD_benchmarkAndBacktestResults.statusLabel}
          </span>
        </div>

        {!bench ? (
          <div className="rounded-md border border-border bg-background/50 p-4 text-xs text-muted-foreground">
            {finalReport.sectionD_benchmarkAndBacktestResults.honestyNote}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums sm:grid-cols-4">
              <div className="rounded-md border border-border bg-background/60 p-3">
                <div className="font-sans text-[11px] text-muted-foreground">Split (Train / Val / Test)</div>
                <div className="mt-1 font-bold text-foreground">
                  {bench.trainCandidates} / {bench.validationCandidates} / {bench.testCandidates}
                </div>
              </div>
              <div className="rounded-md border border-border bg-background/60 p-3">
                <div className="font-sans text-[11px] text-muted-foreground">Best Baseline Expectancy</div>
                <div className="mt-1 font-bold text-foreground">
                  ₹{bench.bestBaselineExpectancyInr.toFixed(2)} ({bench.bestBaselineModelId})
                </div>
              </div>
              <div className="rounded-md border border-border bg-background/60 p-3">
                <div className="font-sans text-[11px] text-muted-foreground">Purged WF Zero-Overlap</div>
                <div className="mt-1 font-bold text-emerald-400">
                  {pwf ? (pwf.allFoldsZeroOverlapVerified ? `VERIFIED (${pwf.foldCount} folds)` : "FAILED") : "—"}
                </div>
              </div>
              <div className="rounded-md border border-border bg-background/60 p-3">
                <div className="font-sans text-[11px] text-muted-foreground">Phase 14 Gate Result</div>
                <div className="mt-1 font-bold text-amber-300">
                  {gate ? `${gate.passedCount}/${gate.totalChecks} · ${gate.lifecycleStatus}` : "—"}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Model</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Test N</th>
                    <th className="px-3 py-2 text-right font-medium">Dir Acc %</th>
                    <th className="px-3 py-2 text-right font-medium">Net Exp (₹)</th>
                    <th className="px-3 py-2 text-right font-medium">Net P&amp;L (₹)</th>
                    <th className="px-3 py-2 text-right font-medium">Brier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono tabular-nums">
                  {bench.modelLeaderboard.map((row) => (
                    <tr key={row.modelId} className="hover:bg-muted/20">
                      <td className="px-3 py-2 font-sans font-medium text-foreground">{row.modelId}</td>
                      <td className="px-3 py-2 font-sans text-[11px] text-muted-foreground">
                        {row.promotionStatus}
                      </td>
                      <td className="px-3 py-2 text-right">{row.testTrades}</td>
                      <td className="px-3 py-2 text-right">{row.directionalAccuracyPct.toFixed(1)}%</td>
                      <td
                        className={`px-3 py-2 text-right font-semibold ${
                          row.netExpectancyInr > 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        ₹{row.netExpectancyInr.toFixed(2)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right ${
                          row.totalNetPnlInr >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        ₹{row.totalNetPnlInr.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right text-muted-foreground">
                        {row.brierScore !== null ? row.brierScore.toFixed(4) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {gate && gate.blockingReasons.length > 0 && (
              <div className="rounded-md border border-border bg-background/60 p-3.5 text-xs">
                <div className="font-semibold text-foreground">
                  Why Live Promotion Remains Blocked ({gate.candidateName})
                </div>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {gate.blockingReasons.slice(0, 6).map((reason) => (
                    <li key={reason} className="flex items-start gap-1.5">
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Phase 1 Repository Research Decisions & Phase 16 Implementation Status */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Layers className="h-4 w-4 text-primary" />
              Open-Source Repository Research ({finalReport.sectionA_repositoryResearch.totalEvaluated} Audited)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Repository</th>
                  <th className="px-3 py-2 font-medium">License</th>
                  <th className="px-3 py-2 font-medium">Decision</th>
                  <th className="px-3 py-2 font-medium">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {finalReport.sectionA_repositoryResearch.repositories.map((repo) => (
                  <tr key={repo.name} className="hover:bg-muted/20">
                    <td className="px-3 py-2 font-medium text-foreground">{repo.name}</td>
                    <td className="px-3 py-2 text-[11px] text-muted-foreground">{repo.license}</td>
                    <td
                      className={`px-3 py-2 font-mono text-[11px] font-semibold ${
                        STATUS_TONE[repo.decision] ?? "text-foreground"
                      }`}
                    >
                      {repo.decision}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                      {repo.scope}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <CheckCircle2 className="h-4 w-4 text-primary" />
              Phase 0–16 Implementation Status Matrix
            </h3>
          </div>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-border bg-card text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Phase</th>
                  <th className="px-3 py-2 font-medium">Capability</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {finalReport.sectionE_implementationStatusTable.map((row) => (
                  <tr key={`${row.phase}-${row.capability}`} className="hover:bg-muted/20">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-muted-foreground">
                      {row.phase}
                    </td>
                    <td className="px-3 py-2 text-foreground">
                      <div className="font-medium">{row.capability}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {row.evidenceNote}
                      </div>
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2 font-mono text-[11px] font-semibold ${
                        STATUS_TONE[row.status] ?? "text-foreground"
                      }`}
                    >
                      {row.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Honest Limitations Disclosure */}
      <section className="rounded-lg border border-border bg-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-foreground">
          Honest Limitations &amp; Evidence-Based Next Research Phase
        </h3>
        <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
          <div className="space-y-2">
            <div className="font-semibold text-foreground">Verified System &amp; Data Limitations</div>
            <ul className="space-y-1.5 text-muted-foreground">
              {[
                ...finalReport.sectionF_honestLimitations.dataAndHistoricalDepth,
                ...finalReport.sectionF_honestLimitations.marketProviderLimitations,
                ...finalReport.sectionF_honestLimitations.modelAndStatisticalLimits,
              ].map((item) => (
                <li key={item} className="leading-relaxed">
                  • {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-foreground">Recommended Next Research Priorities</div>
            <ol className="space-y-2 text-muted-foreground">
              {finalReport.sectionG_recommendedNextResearchPhase.map((step) => (
                <li key={step.priority} className="leading-relaxed">
                  <span className="font-mono font-semibold text-foreground">{step.priority}.</span>{" "}
                  <strong className="text-foreground">{step.title}</strong> — {step.expectedImpact}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}
