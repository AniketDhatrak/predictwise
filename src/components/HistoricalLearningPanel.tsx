import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  Activity,
  CheckCircle2,
  Database,
  GitCommitHorizontal,
  Play,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import type {
  AccuracyBucketStats,
  LearnedCalibrationState,
  LearningPredictionRecord,
  ModelVersionAuditEntry,
  MultiDimensionalAccuracyReport,
} from "@/lib/historicalLearningEngine";

interface LearningSummaryApiResponse {
  generatedAt: string;
  state: LearnedCalibrationState;
  accuracy: MultiDimensionalAccuracyReport;
  versionHistory: ModelVersionAuditEntry[];
  recentEvaluated: LearningPredictionRecord[];
  recentPending: LearningPredictionRecord[];
  minSamplesForLearning: number;
  samplesRemainingForFirstCycle: number;
}

type DimensionKey =
  | "byStock"
  | "byPattern"
  | "byTechnicalSetup"
  | "byStrategy"
  | "byAiModel"
  | "byTimeOfDay"
  | "byMarketRegime"
  | "byProbabilityRange"
  | "byNewsType"
  | "bySector"
  | "byDirection";

const DIMENSION_OPTIONS: Array<{ key: DimensionKey; label: string }> = [
  { key: "byStock", label: "1. By Stock" },
  { key: "byPattern", label: "2. By Pattern" },
  { key: "byTechnicalSetup", label: "3. By Technical Setup" },
  { key: "byStrategy", label: "4. By Strategy" },
  { key: "byAiModel", label: "5. By AI Model (5 Specialists)" },
  { key: "byTimeOfDay", label: "6. By Time of Day (IST)" },
  { key: "byMarketRegime", label: "7. By Market Regime" },
  { key: "byProbabilityRange", label: "8. By Probability Range" },
  { key: "byNewsType", label: "9. By News Catalyst Type" },
  { key: "bySector", label: "10. By Sector" },
  { key: "byDirection", label: "11–13. BUY / SHORT / SIDEWAYS" },
];

export default function HistoricalLearningPanel() {
  const [summary, setSummary] = useState<LearningSummaryApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [runningCycle, setRunningCycle] = useState(false);
  const [dimension, setDimension] = useState<DimensionKey>("byAiModel");
  const [lastActionNote, setLastActionNote] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/learning/summary");
      if (res.ok) {
        setSummary(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleEvaluatePending = async () => {
    setEvaluating(true);
    try {
      const res = await apiFetch("/api/learning/evaluate", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Outcome evaluation failed");
        return;
      }
      if (json.summary) setSummary(json.summary);
      const msg = `Evaluated ${json.evaluation.evaluatedNow} prediction(s) against verified future OHLCV (${json.evaluation.stillPending} still pending).`;
      setLastActionNote(msg);
      toast.success(msg);
    } catch {
      toast.error("Network error evaluating pending predictions");
    } finally {
      setEvaluating(false);
    }
  };

  const handleRunLearningCycle = async () => {
    setRunningCycle(true);
    try {
      const res = await apiFetch("/api/learning/run-cycle", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Learning cycle failed");
        return;
      }
      if (json.summary) setSummary(json.summary);
      const entry = json.cycle?.auditEntry as ModelVersionAuditEntry | undefined;
      if (entry) {
        setLastActionNote(entry.reason);
        if (entry.promoted) {
          toast.success(`Promoted new champion ${entry.version}`);
        } else {
          toast.info(entry.status.replace(/_/g, " "));
        }
      }
    } catch {
      toast.error("Network error running learning cycle");
    } finally {
      setRunningCycle(false);
    }
  };

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-lg border border-border bg-card" />
        <div className="h-64 animate-pulse rounded-lg border border-border bg-card" />
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-center text-xs text-muted-foreground">
        Unable to load Historical Learning Engine telemetry.
      </div>
    );
  }

  const { state, accuracy, versionHistory, recentEvaluated, recentPending } = summary;

  const activeRows: AccuracyBucketStats[] =
    dimension === "byDirection"
      ? [accuracy.byDirection.BUY, accuracy.byDirection.SHORT, accuracy.byDirection.SIDEWAYS]
      : accuracy[dimension];

  const progressPct = Math.min(
    100,
    Math.round((accuracy.evaluatedCount / Math.max(1, summary.minSamplesForLearning)) * 100)
  );

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="rounded-lg border border-border bg-card p-5 space-y-4">
        <div className="flex flex-col gap-3 border-b border-border pb-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 max-w-3xl">
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Database className="h-4 w-4 shrink-0 text-primary" />
              Phase 6 — Outcome-Based Historical Learning &amp; Champion-Challenger Registry
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Evaluates persisted 26-field predictions strictly against chronological future OHLCV candles (SL-before-T1 tie-break) · Trains on 65% past / validates on 35% held-out future · Blocks updates when N &lt; {summary.minSamplesForLearning} or candidate worsens Brier score.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleEvaluatePending}
              disabled={evaluating}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${evaluating ? "animate-spin" : ""}`} />
              Evaluate Pending ({accuracy.pendingCount})
            </button>
            <button
              type="button"
              onClick={handleRunLearningCycle}
              disabled={runningCycle}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Run Learning Cycle
            </button>
          </div>
        </div>

        {lastActionNote && (
          <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground">
            {lastActionNote}
          </div>
        )}

        {/* Top KPI Strip */}
        <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-md border border-border bg-background/50 p-3">
            <div className="font-sans text-[10px] text-muted-foreground">Active Champion</div>
            <div className="mt-0.5 text-sm font-bold text-primary">{state.activeModelVersion}</div>
            <div className="font-sans text-[10px] text-muted-foreground">{state.strategyVersion}</div>
          </div>
          <div className="rounded-md border border-border bg-background/50 p-3">
            <div className="font-sans text-[10px] text-muted-foreground">Anti-Overfitting Gate</div>
            <div className="mt-0.5 text-sm font-bold text-foreground">
              {accuracy.evaluatedCount} / {summary.minSamplesForLearning}
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
          <div className="rounded-md border border-border bg-background/50 p-3">
            <div className="font-sans text-[10px] text-muted-foreground">Stored / Pending</div>
            <div className="mt-0.5 text-sm font-bold text-foreground">
              {accuracy.totalPredictions} / {accuracy.pendingCount}
            </div>
            <div className="font-sans text-[10px] text-muted-foreground">26-field records</div>
          </div>
          <div className="rounded-md border border-border bg-background/50 p-3">
            <div className="font-sans text-[10px] text-muted-foreground">Evaluated Accuracy</div>
            <div className="mt-0.5 text-sm font-bold text-foreground">
              {accuracy.evaluatedCount > 0 ? `${accuracy.overall.accuracyPct.toFixed(1)}%` : "UNBACKTESTED"}
            </div>
            <div className="font-sans text-[10px] text-muted-foreground">
              {accuracy.evaluatedCount > 0
                ? `95% CI ${accuracy.overall.wilsonLowerPct.toFixed(0)}–${accuracy.overall.wilsonUpperPct.toFixed(0)}%`
                : "Awaiting outcomes"}
            </div>
          </div>
          <div className="rounded-md border border-border bg-background/50 p-3">
            <div className="font-sans text-[10px] text-muted-foreground">Brier Score (↓)</div>
            <div className="mt-0.5 text-sm font-bold text-foreground">
              {accuracy.overall.brierScore !== null ? accuracy.overall.brierScore.toFixed(4) : "—"}
            </div>
            <div className="font-sans text-[10px] text-muted-foreground">
              Platt a={state.plattA.toFixed(2)} b={state.plattB.toFixed(2)}
            </div>
          </div>
          <div className="rounded-md border border-border bg-background/50 p-3">
            <div className="font-sans text-[10px] text-muted-foreground">Avg Realized R</div>
            <div
              className={`mt-0.5 text-sm font-bold ${
                accuracy.overall.avgRealizedR >= 0 ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {accuracy.evaluatedCount > 0
                ? `${accuracy.overall.avgRealizedR >= 0 ? "+" : ""}${accuracy.overall.avgRealizedR.toFixed(2)}R`
                : "—"}
            </div>
            <div className="font-sans text-[10px] text-muted-foreground">
              Min R:R filter: {state.minRecommendedRR.toFixed(1)}R
            </div>
          </div>
        </div>
      </section>

      {/* 13-Dimension Accuracy Attribution Explorer */}
      <section className="rounded-lg border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Activity className="h-4 w-4 text-primary" />
              13-Dimension Accuracy Attribution Explorer
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Inspect empirical hit rate, 95% Wilson CI, Brier score, MFE%, MAE%, and realized R across every dimension. Buckets with N &lt; 15 are marked Low-Sample Experimental.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Dimension:</span>
            <select
              aria-label="Accuracy Attribution Dimension"
              value={dimension}
              onChange={(e) => setDimension(e.target.value as DimensionKey)}
              className="rounded border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground"
            >
              {DIMENSION_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/30 text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Bucket</th>
                <th className="px-3 py-2 text-right font-medium">N</th>
                <th className="px-3 py-2 text-right font-medium">Accuracy</th>
                <th className="px-3 py-2 text-right font-medium">95% Wilson CI</th>
                <th className="px-3 py-2 text-right font-medium">Brier</th>
                <th className="px-3 py-2 text-right font-medium">Avg R</th>
                <th className="px-3 py-2 text-right font-medium">Avg MFE / MAE</th>
                <th className="px-3 py-2 text-right font-medium">Reliability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 font-mono tabular-nums">
              {activeRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center font-sans text-xs text-muted-foreground">
                    No evaluated outcomes recorded for this dimension yet. Open any stock page to log live predictions, then click <strong className="text-foreground">Evaluate Pending</strong> after future candles close.
                  </td>
                </tr>
              ) : (
                activeRows.map((row) => (
                  <tr key={row.key} className="hover:bg-muted/20">
                    <td className="px-3 py-2 font-sans font-medium text-foreground">
                      {dimension === "byStock" ? (
                        <Link to={`/stock/${encodeURIComponent(row.key)}`} className="text-primary hover:underline">
                          {row.key}
                        </Link>
                      ) : (
                        row.key
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">{row.sampleSize}</td>
                    <td className="px-3 py-2 text-right font-semibold text-foreground">
                      {row.sampleSize > 0 ? `${row.accuracyPct.toFixed(1)}%` : "—"}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {row.sampleSize > 0
                        ? `${row.wilsonLowerPct.toFixed(1)}% – ${row.wilsonUpperPct.toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {row.brierScore !== null ? row.brierScore.toFixed(4) : "—"}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        row.avgRealizedR >= 0 ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {row.sampleSize > 0
                        ? `${row.avgRealizedR >= 0 ? "+" : ""}${row.avgRealizedR.toFixed(2)}R`
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {row.sampleSize > 0
                        ? `+${row.avgMfePct.toFixed(2)}% / -${row.avgMaePct.toFixed(2)}%`
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-sans text-[11px]">
                      <span
                        className={
                          row.statusLabel === "VALIDATED"
                            ? "font-semibold text-emerald-400"
                            : row.statusLabel === "LOW_SAMPLE_EXPERIMENTAL"
                              ? "text-amber-300"
                              : "text-muted-foreground"
                        }
                      >
                        {row.statusLabel.replace(/_/g, " ")}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Champion Calibration Weights & Version History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Learned Weights & Calibration Parameters */}
        <section className="rounded-lg border border-border bg-card p-5 space-y-3 lg:col-span-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <SlidersHorizontal className="h-4 w-4 text-primary" />
            Active Champion Analyst Weights &amp; Calibration
          </h3>
          <p className="text-xs text-muted-foreground">
            Source:{" "}
            <strong className="text-foreground">
              {state.analystWeights.source === "HISTORICALLY_CALIBRATED"
                ? `Calibrated on N=${state.analystWeights.sampleSize} chronological outcomes`
                : "Conservative Default Prior (UNBACKTESTED)"}
            </strong>
          </p>
          <div className="space-y-2.5 pt-1 font-mono text-xs tabular-nums">
            {[
              { label: "Technical AI Weight", val: state.analystWeights.technical },
              { label: "Pattern AI Weight", val: state.analystWeights.pattern },
              { label: "Market Context AI Weight", val: state.analystWeights.market },
              { label: "News & Catalyst AI Weight", val: state.analystWeights.news },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-sans text-muted-foreground">{item.label}</span>
                  <span className="font-semibold text-foreground">{(item.val * 100).toFixed(1)}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-primary" style={{ width: `${Math.round(item.val * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-border/70 pt-3 text-[11px] text-muted-foreground">
            <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-400" />
            Genuine statistical updates only (Platt calibration + L2-bounded weights). Never asks an LLM to memorize past trades.
          </div>
        </section>

        {/* Champion vs Challenger Version Audit Log */}
        <section className="rounded-lg border border-border bg-card p-5 space-y-3 lg:col-span-7">
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <GitCommitHorizontal className="h-4 w-4 text-primary" />
            Model Version History (Champion vs Challenger Gate)
          </h3>
          {versionHistory.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No learning cycle executed yet. Click <strong className="text-foreground">Run Learning Cycle</strong> to test a candidate against the active champion on chronological out-of-sample data.
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-border/60 text-xs">
              {versionHistory.map((entry, idx) => (
                <div key={`${entry.version}-${idx}`} className="py-2.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono font-semibold text-foreground">
                      {entry.promoted ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-amber-300" />
                      )}
                      {entry.version}
                      <span
                        className={`text-[10px] ${
                          entry.promoted ? "text-emerald-400" : "text-amber-300"
                        }`}
                      >
                        {entry.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      Train {entry.trainSamples} / Val {entry.validationSamples} ·{" "}
                      {new Date(entry.testedAt).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{entry.reason}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Evaluated & Pending Prediction Ledger */}
      <section className="rounded-lg border border-border bg-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
          <h3 className="text-sm font-bold text-foreground">
            Persisted Prediction Ledger ({recentEvaluated.length} Evaluated · {recentPending.length} Pending)
          </h3>
          <span className="text-[11px] text-muted-foreground">
            Strict future-candle evaluation · SL-before-T1 tie-break
          </span>
        </div>

        {recentEvaluated.length === 0 && recentPending.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            No learning snapshots logged yet. Visiting any stock detail page automatically persists a 26-field prediction snapshot for future OHLCV evaluation.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/30 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Symbol</th>
                  <th className="px-3 py-2 font-medium">Direction · Pattern</th>
                  <th className="px-3 py-2 text-right font-medium">Entry / SL / T1</th>
                  <th className="px-3 py-2 text-right font-medium">Prob</th>
                  <th className="px-3 py-2 text-right font-medium">Status</th>
                  <th className="px-3 py-2 text-right font-medium">MFE / MAE</th>
                  <th className="px-3 py-2 text-right font-medium">Path Err</th>
                  <th className="px-3 py-2 text-right font-medium">Outcome R</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 font-mono tabular-nums">
                {[...recentEvaluated.slice(0, 12), ...recentPending.slice(0, 8)].map((rec) => (
                  <tr key={rec.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2 font-sans font-semibold">
                      <Link to={`/stock/${encodeURIComponent(rec.symbol)}`} className="text-primary hover:underline">
                        {rec.symbol}
                      </Link>
                      <div className="text-[10px] font-normal text-muted-foreground">
                        {rec.sessionTimeBucket}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-sans">
                      <span
                        className={
                          rec.predictedDirection === "BUY"
                            ? "font-semibold text-emerald-400"
                            : rec.predictedDirection === "SHORT"
                              ? "font-semibold text-red-400"
                              : "text-muted-foreground"
                        }
                      >
                        {rec.predictedDirection}
                      </span>{" "}
                      <span className="text-muted-foreground">· {rec.pattern}</span>
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      ₹{rec.entry.toFixed(1)} / {rec.stopLoss.toFixed(1)} / {rec.target1.toFixed(1)}
                    </td>
                    <td className="px-3 py-2 text-right">{rec.probabilityPct.toFixed(0)}%</td>
                    <td className="px-3 py-2 text-right font-sans text-[11px]">
                      {rec.status === "PENDING" ? (
                        <span className="text-blue-300">PENDING</span>
                      ) : rec.outcome?.stopLossReached ? (
                        <span className="text-red-400">SL HIT</span>
                      ) : rec.outcome?.targetReached !== "NONE" ? (
                        <span className="text-emerald-400">{rec.outcome?.targetReached}</span>
                      ) : (
                        <span className="text-muted-foreground">EXPIRED</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {rec.outcome
                        ? `+${rec.outcome.mfePct.toFixed(2)}% / -${rec.outcome.maePct.toFixed(2)}%`
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {rec.outcome ? `${rec.outcome.pricePathErrorPct.toFixed(2)}%` : "—"}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        !rec.outcome
                          ? "text-muted-foreground"
                          : rec.outcome.riskRewardOutcomeR >= 0
                            ? "text-emerald-400"
                            : "text-red-400"
                      }`}
                    >
                      {rec.outcome
                        ? `${rec.outcome.riskRewardOutcomeR >= 0 ? "+" : ""}${rec.outcome.riskRewardOutcomeR.toFixed(2)}R`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
