import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Database,
  Play,
  Download,
  ShieldOff,
  CheckCircle2,
  AlertTriangle,
  Activity,
  FlaskConical,
  Layers,
} from "lucide-react";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { apiFetch } from "@/lib/apiClient";
import type { WalkForwardValidationReport } from "@/lib/walkForwardEngine";
import type { SignalFeatureOutcomeRecord } from "@/lib/featureDataset";
import type { StrategyId } from "@/lib/intradayEngine";

interface CandleDbStats {
  backend: "supabase" | "dev-local-json" | "memory-ephemeral";
  totalCandles: number;
  uniqueSymbols: number;
  byTimeframe: Record<"1m" | "5m" | "15m" | "1d", number>;
  bySource: Record<string, number>;
  lastIngestedAt: string | null;
}

interface ValidationSummaryApiResponse {
  generatedAt: string;
  storageBackend: string;
  hasReport: boolean;
  latestReport: WalkForwardValidationReport | null;
  autoDisabledStrategies: StrategyId[];
  datasetCount: number;
  candleStats: CandleDbStats;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "VALIDATED":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
    case "AUTO_DISABLED":
      return "border-red-500/40 bg-red-500/15 text-red-300";
    case "EXPERIMENTAL":
      return "border-amber-500/40 bg-amber-500/15 text-amber-300";
    default:
      return "border-border bg-muted/40 text-muted-foreground";
  }
}

export default function WalkForwardValidationLab() {
  const [summary, setSummary] = useState<ValidationSummaryApiResponse | null>(null);
  const [datasetRows, setDatasetRows] = useState<SignalFeatureOutcomeRecord[]>([]);
  const [timeframe, setTimeframe] = useState<"5m" | "15m" | "1d">("5m");
  const [loading, setLoading] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [running, setRunning] = useState(false);

  const loadValidationState = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, dsRes] = await Promise.all([
        apiFetch("/api/validation/summary"),
        apiFetch("/api/validation/dataset?limit=30"),
      ]);
      if (sumRes.ok) {
        setSummary(await sumRes.json());
      }
      if (dsRes.ok) {
        const dsJson = await dsRes.json();
        setDatasetRows(dsJson.records ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadValidationState();
  }, [loadValidationState]);

  const handleIngestCandles = async () => {
    setIngesting(true);
    try {
      const res = await apiFetch("/api/candles/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timeframes: ["5m", "15m", "1d"] }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Candle ingestion failed");
        return;
      }
      toast.success(
        `Ingested ${json.ingestedCount} closed-candle series into Candle DB (${json.stats.totalCandles.toLocaleString("en-IN")} total bars)`
      );
      await loadValidationState();
    } catch {
      toast.error("Failed to ingest closed candles");
    } finally {
      setIngesting(false);
    }
  };

  const handleRunWalkForward = async () => {
    setRunning(true);
    try {
      const res = await apiFetch("/api/validation/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timeframe }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Walk-forward validation failed");
        return;
      }
      const disabledCount = json.autoDisabledStrategies?.length ?? 0;
      toast.success(
        `Walk-Forward (${timeframe}) complete across ${json.report.symbols.length} NSE symbols · ${disabledCount} strateg${disabledCount === 1 ? "y" : "ies"} auto-disabled`
      );
      await loadValidationState();
    } catch {
      toast.error("Failed to execute walk-forward backtest");
    } finally {
      setRunning(false);
    }
  };

  const report = summary?.latestReport ?? null;
  const candleStats = summary?.candleStats;
  const autoDisabled = summary?.autoDisabledStrategies ?? [];

  const reliabilityChartData = (report?.overallReliabilityBins ?? []).map((b) => ({
    bucket: b.bucketLabel,
    predicted: b.predictedMeanPct,
    observed: b.count > 0 ? b.observedWinRatePct : null,
    count: b.count,
  }));

  return (
    <section
      aria-label="Phase 3 Own Candle Database and Walk-Forward Validation"
      className="rounded-lg border border-border bg-card p-5 space-y-5"
    >
      {/* Header & Actions */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <FlaskConical className="h-4.5 w-4.5 text-primary" />
            Phase 3 — Own Candle Database &amp; Chronological Walk-Forward Validation
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Strictly chronological Train (50%) / Validation (20%) / Out-of-Sample Test (30%) splits · Next-candle open entry · Stop-before-target tie-break · Groww costs + 5 bps/side slippage · ₹2,500 capital / ₹50 max risk cap
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-background p-0.5 font-mono text-xs">
            {(["5m", "15m", "1d"] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`rounded px-2.5 py-1 font-semibold transition-colors ${
                  timeframe === tf
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleIngestCandles}
            disabled={ingesting || running}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-50"
          >
            <Download className={`h-3.5 w-3.5 ${ingesting ? "animate-bounce" : ""}`} />
            {ingesting ? "Ingesting..." : "Ingest Closed Candles"}
          </button>

          <button
            type="button"
            onClick={handleRunWalkForward}
            disabled={running || ingesting}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <Play className={`h-3.5 w-3.5 ${running ? "animate-pulse" : ""}`} />
            {running ? `Running ${timeframe} Backtest...` : `Run Walk-Forward (${timeframe})`}
          </button>
        </div>
      </div>

      {/* Own Candle Database Strip */}
      <div className="rounded-md border border-border bg-background/60 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <Database className="h-4 w-4 text-primary" />
            Own Closed-Candle Database (1m / 5m / 15m / 1d)
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <span>Feed Priority: Upstox API v2 → NSE Bhavcopy / Live MCP → Yahoo Last Fallback</span>
            <span className="rounded border border-border bg-card px-2 py-0.5 text-foreground">
              {candleStats?.backend === "supabase" ? "Supabase Primary" : "Dev Local JSON"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 font-mono text-xs tabular-nums sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded border border-border/70 bg-card/70 px-3 py-2">
            <div className="font-sans text-[10px] text-muted-foreground">Total Closed Bars</div>
            <div className="mt-0.5 text-base font-bold text-foreground">
              {(candleStats?.totalCandles ?? 0).toLocaleString("en-IN")}
            </div>
          </div>
          <div className="rounded border border-border/70 bg-card/70 px-3 py-2">
            <div className="font-sans text-[10px] text-muted-foreground">Stored Symbols</div>
            <div className="mt-0.5 text-base font-bold text-foreground">
              {candleStats?.uniqueSymbols ?? 0}
            </div>
          </div>
          {(["1m", "5m", "15m", "1d"] as const).map((tf) => (
            <div key={tf} className="rounded border border-border/70 bg-card/70 px-3 py-2">
              <div className="font-sans text-[10px] text-muted-foreground">{tf} Bars</div>
              <div className="mt-0.5 text-base font-bold text-primary">
                {(candleStats?.byTimeframe?.[tf] ?? 0).toLocaleString("en-IN")}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Auto-Disabled Strategies Notice */}
      {autoDisabled.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-red-300">
            <ShieldOff className="h-4 w-4 shrink-0" />
            Auto-Disabled Negative-Expectancy Strategies ({autoDisabled.length}):{" "}
            <span className="font-mono">{autoDisabled.join(", ")}</span>
          </div>
          <span className="text-[11px] text-red-200/80">
            Live Intraday Scanner &amp; Universal Analysis automatically block these strategies (NO TRADE).
          </span>
        </div>
      )}

      {loading && !report ? (
        <div className="rounded-md border border-border bg-background/40 p-6 text-center text-xs text-muted-foreground">
          Loading walk-forward validation state...
        </div>
      ) : !report ? (
        <div className="rounded-md border border-border/80 bg-background/50 p-6 text-center space-y-2">
          <div className="text-sm font-semibold text-foreground">
            UNBACKTESTED — No Chronological Walk-Forward Run Stored Yet
          </div>
          <p className="mx-auto max-w-xl text-xs text-muted-foreground">
            Click <strong className="text-foreground">Run Walk-Forward ({timeframe})</strong> to ingest verified closed candles into your own Candle Database, evaluate Persistence, EMA Trend, all 7 Rule Strategies, and L2 Logistic Regression across chronological Train / Validation / Out-of-Sample Test splits after Groww costs, and auto-disable negative-expectancy strategies.
          </p>
        </div>
      ) : (
        <>
          {/* Chronological Split Summary & Honesty Banner */}
          <div className="rounded-md border border-border bg-background/50 p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <Activity className="h-4 w-4 text-primary" />
                Latest Run: <span className="font-mono text-primary">{report.runId}</span> · Timeframe{" "}
                <span className="font-mono">{report.timeframe}</span> · {report.symbols.length} NSE symbols
              </div>
              <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
                Train {report.splitSummary.trainBars} bars ({Math.round(report.splitSummary.trainRatio * 100)}%) → Val{" "}
                {report.splitSummary.validationBars} bars ({Math.round(report.splitSummary.validationRatio * 100)}%) → OOS Test{" "}
                {report.splitSummary.testBars} bars ({Math.round(report.splitSummary.testRatio * 100)}%)
              </div>
            </div>
            <p className="text-[11px] text-amber-300/90">{report.honestyNotice}</p>
          </div>

          {/* Model Comparison: Baselines First vs L2 Logistic Regression */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <Layers className="h-3.5 w-3.5 text-primary" />
                Out-of-Sample Test Split: Baselines First vs L2 Logistic Regression (After Groww Costs)
              </h3>
              <span className="font-mono text-[11px] text-muted-foreground">
                Capital ₹{report.riskConfigUsed.capital} · Max Risk ₹{report.riskConfigUsed.maxRiskPerTrade}/trade · Slippage {report.riskConfigUsed.slippageBps} bps/side
              </span>
            </div>

            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Model / Baseline</th>
                    <th className="px-2.5 py-2 font-medium">Status</th>
                    <th className="px-2.5 py-2 text-right font-medium">OOS N</th>
                    <th className="px-2.5 py-2 text-right font-medium">Win Rate</th>
                    <th className="px-2.5 py-2 text-right font-medium">Net Exp (₹)</th>
                    <th className="px-2.5 py-2 text-right font-medium">Total Net (₹)</th>
                    <th className="px-2.5 py-2 text-right font-medium">Profit Factor</th>
                    <th className="px-2.5 py-2 text-right font-medium">Max DD (₹)</th>
                    <th className="px-2.5 py-2 text-right font-medium">Brier</th>
                    <th className="px-3 py-2 text-right font-medium">Log Loss</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono tabular-nums">
                  {report.modelComparison.map((row) => (
                    <tr key={row.modelId} className="hover:bg-muted/20">
                      <td className="px-3 py-2 font-sans font-medium text-foreground">{row.label}</td>
                      <td className="px-2.5 py-2">
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${statusBadgeClass(
                            row.status
                          )}`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-right">{row.sampleSize}</td>
                      <td className="px-2.5 py-2 text-right">{row.winRatePct.toFixed(1)}%</td>
                      <td
                        className={`px-2.5 py-2 text-right font-semibold ${
                          row.expectancyInr >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        ₹{row.expectancyInr.toFixed(2)}
                      </td>
                      <td
                        className={`px-2.5 py-2 text-right ${
                          row.totalNetPnlInr >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        ₹{row.totalNetPnlInr.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-2 text-right">
                        {row.profitFactor !== null ? row.profitFactor.toFixed(2) : "—"}
                      </td>
                      <td className="px-2.5 py-2 text-right text-amber-300">
                        ₹{row.maxDrawdownInr.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-2 text-right">
                        {row.brierScore !== null ? row.brierScore.toFixed(4) : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {row.logLoss !== null ? row.logLoss.toFixed(4) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Explicit LightGBM / XGBoost Gating Verdict */}
            <div
              className={`flex items-start gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
                report.logisticSummary.beatsBaselinesOutOfSample
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-200"
              }`}
            >
              {report.logisticSummary.beatsBaselinesOutOfSample ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              )}
              <div>
                <div className="font-semibold">
                  Model Gating Policy (Train={report.logisticSummary.trainedOnSamples}, Val=
                  {report.logisticSummary.validatedOnSamples}, OOS Test={report.logisticSummary.testedOnSamples}, Calibrated
                  Threshold p≥{(report.logisticSummary.selectedProbThreshold * 100).toFixed(0)}%)
                </div>
                <p className="mt-0.5 text-[11px] opacity-90">{report.logisticSummary.gatingVerdict}</p>
              </div>
            </div>
          </div>

          {/* Per-Strategy Breakdown + Per-Regime & Reliability Diagram */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {/* All 7 Strategies Out-of-Sample */}
            <div className="rounded-md border border-border bg-background/50">
              <div className="border-b border-border px-3.5 py-2.5 text-xs font-bold text-foreground">
                Per-Strategy Out-of-Sample Test Performance (All 7 Rule Strategies)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-border/70 bg-muted/30 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Strategy</th>
                      <th className="px-2 py-1.5 font-medium">Status</th>
                      <th className="px-2 py-1.5 text-right font-medium">N</th>
                      <th className="px-2 py-1.5 text-right font-medium">Win %</th>
                      <th className="px-2 py-1.5 text-right font-medium">Exp (₹)</th>
                      <th className="px-2 py-1.5 text-right font-medium">PF</th>
                      <th className="px-2 py-1.5 text-right font-medium">MaxDD</th>
                      <th className="px-3 py-1.5 text-right font-medium">Brier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                    {report.byStrategy.map((s) => (
                      <tr key={s.key}>
                        <td className="px-3 py-1.5 font-sans text-foreground">{s.label}</td>
                        <td className="px-2 py-1.5">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-semibold ${statusBadgeClass(
                              s.status
                            )}`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-right">{s.sampleSize}</td>
                        <td className="px-2 py-1.5 text-right">{s.winRatePct.toFixed(1)}%</td>
                        <td
                          className={`px-2 py-1.5 text-right font-semibold ${
                            s.sampleSize === 0
                              ? "text-muted-foreground"
                              : s.expectancyInr >= 0
                                ? "text-emerald-400"
                                : "text-red-400"
                          }`}
                        >
                          {s.sampleSize > 0 ? `₹${s.expectancyInr.toFixed(2)}` : "—"}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          {s.profitFactor !== null ? s.profitFactor.toFixed(2) : "—"}
                        </td>
                        <td className="px-2 py-1.5 text-right text-amber-300">
                          {s.sampleSize > 0 ? `₹${s.maxDrawdownInr.toFixed(1)}` : "—"}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          {s.brierScore !== null ? s.brierScore.toFixed(3) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Column: Per-Regime + Reliability Diagram */}
            <div className="space-y-4">
              <div className="rounded-md border border-border bg-background/50">
                <div className="border-b border-border px-3.5 py-2.5 text-xs font-bold text-foreground">
                  Per-Regime Out-of-Sample Breakdown (Rule Engine)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-b border-border/70 bg-muted/30 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-1.5 font-medium">Market Regime</th>
                        <th className="px-2 py-1.5 text-right font-medium">N</th>
                        <th className="px-2 py-1.5 text-right font-medium">Win %</th>
                        <th className="px-2 py-1.5 text-right font-medium">Exp (₹)</th>
                        <th className="px-2 py-1.5 text-right font-medium">PF</th>
                        <th className="px-2 py-1.5 text-right font-medium">Brier</th>
                        <th className="px-3 py-1.5 text-right font-medium">LogLoss</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                      {report.byRegime.map((r) => (
                        <tr key={r.key}>
                          <td className="px-3 py-1.5 font-sans text-foreground">{r.label}</td>
                          <td className="px-2 py-1.5 text-right">{r.sampleSize}</td>
                          <td className="px-2 py-1.5 text-right">{r.winRatePct.toFixed(1)}%</td>
                          <td
                            className={`px-2 py-1.5 text-right font-semibold ${
                              r.sampleSize === 0
                                ? "text-muted-foreground"
                                : r.expectancyInr >= 0
                                  ? "text-emerald-400"
                                  : "text-red-400"
                            }`}
                          >
                            {r.sampleSize > 0 ? `₹${r.expectancyInr.toFixed(2)}` : "—"}
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            {r.profitFactor !== null ? r.profitFactor.toFixed(2) : "—"}
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            {r.brierScore !== null ? r.brierScore.toFixed(3) : "—"}
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            {r.logLoss !== null ? r.logLoss.toFixed(3) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 5-Bin Reliability Diagram */}
              <div className="rounded-md border border-border bg-background/50 p-3.5">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-bold text-foreground">
                    Reliability Diagram (Predicted Prob % vs Observed OOS Win Rate %)
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">5 Probability Bins</span>
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={reliabilityChartData} margin={{ top: 6, right: 12, bottom: 2, left: -12 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
                      <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} unit="%" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          border: "1px solid hsl(var(--border))",
                          borderRadius: "6px",
                          fontSize: "11px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar
                        dataKey="observed"
                        name="Observed Win %"
                        fill="#10b981"
                        radius={[3, 3, 0, 0]}
                        barSize={26}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="predicted"
                        name="Predicted Prob % (Ideal)"
                        stroke="#f59e0b"
                        strokeWidth={2}
                        dot={{ r: 3.5, fill: "#f59e0b" }}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 grid grid-cols-5 gap-1.5 border-t border-border/60 pt-2 text-center font-mono text-[10px] text-muted-foreground tabular-nums">
                  {(report.overallReliabilityBins ?? []).map((b) => (
                    <div key={b.bucketLabel}>
                      <div className="text-foreground">{b.bucketLabel}</div>
                      <div>N={b.count}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Signal-Time Point-in-Time Feature & Outcome Dataset Log */}
          <div className="rounded-md border border-border bg-background/50">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2.5 text-xs">
              <span className="font-bold text-foreground">
                Point-in-Time Signal Feature &amp; Outcome Dataset ({summary?.datasetCount ?? 0} total logged rows)
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                Strictly causal closed-bar features captured at signal generation time (zero look-ahead)
              </span>
            </div>
            {datasetRows.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                No signal-time feature rows logged yet.
              </div>
            ) : (
              <div className="max-h-56 overflow-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 border-b border-border bg-card text-muted-foreground">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Signal Time</th>
                      <th className="px-2 py-1.5 font-medium">Symbol</th>
                      <th className="px-2 py-1.5 font-medium">Split</th>
                      <th className="px-2 py-1.5 font-medium">Strategy</th>
                      <th className="px-2 py-1.5 font-medium">Regime</th>
                      <th className="px-2 py-1.5 text-right font-medium">Pred P</th>
                      <th className="px-2 py-1.5 font-medium">Outcome</th>
                      <th className="px-3 py-1.5 text-right font-medium">Net P&amp;L (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                    {datasetRows.slice(0, 25).map((row) => (
                      <tr key={row.id}>
                        <td className="px-3 py-1.5 text-muted-foreground">
                          {new Date(row.signalTsMs).toISOString().slice(0, 16).replace("T", " ")}
                        </td>
                        <td className="px-2 py-1.5 font-semibold text-foreground">{row.symbol}</td>
                        <td className="px-2 py-1.5">
                          <span className="rounded border border-border px-1 py-0.5 text-[9px] text-muted-foreground">
                            {row.splitBucket}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 font-sans text-foreground">{row.strategyId}</td>
                        <td className="px-2 py-1.5 text-muted-foreground">{row.regime}</td>
                        <td className="px-2 py-1.5 text-right">{(row.predictedProbWin * 100).toFixed(1)}%</td>
                        <td className="px-2 py-1.5">{row.outcome}</td>
                        <td
                          className={`px-3 py-1.5 text-right font-semibold ${
                            row.netPnlInr === null
                              ? "text-muted-foreground"
                              : row.netPnlInr >= 0
                                ? "text-emerald-400"
                                : "text-red-400"
                          }`}
                        >
                          {row.netPnlInr !== null ? `₹${row.netPnlInr.toFixed(2)}` : "PENDING"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
