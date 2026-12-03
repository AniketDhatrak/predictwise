import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BarChart3, CheckCircle2, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import type { ConfidenceIntervalStat } from "@/lib/phase5Engine";

interface AccuracyLabApiResponse {
  generatedAt: string;
  live15mPredictions: {
    totalSnapshots: number;
    pending: number;
    expired: number;
    avgPriceErrorPct: number | null;
    directionalCi: ConfidenceIntervalStat;
    byStrategy: Array<{
      strategy: string;
      avgPriceErrorPct: number | null;
      ci: ConfidenceIntervalStat;
    }>;
    byTimeOfDay: Array<{
      slotIst: string;
      avgPriceErrorPct: number | null;
      ci: ConfidenceIntervalStat;
    }>;
  };
  livePaperTrading: {
    manualClosedCount: number;
    autoClosedCount: number;
    winRateCi: ConfidenceIntervalStat;
  };
  walkForward: {
    hasReport: boolean;
    runId: string | null;
    generatedAt: string | null;
    timeframe: string | null;
    models: Array<{
      modelId: string;
      label: string;
      outOfSampleTrades: number;
      netExpectancyInr: number;
      profitFactor: number | null;
      brierScore: number | null;
      logLoss: number | null;
      winRateCi: ConfidenceIntervalStat;
    }>;
    strategies: Array<{
      strategyId: string;
      autoDisabled: boolean;
      autoDisableReason: string | null;
      netExpectancyInr: number;
      profitFactor: number | null;
      maxDrawdownInr: number;
      brierScore: number | null;
      winRateCi: ConfidenceIntervalStat;
    }>;
    regimes: Array<{
      regime: string;
      netExpectancyInr: number;
      profitFactor: number | null;
      winRateCi: ConfidenceIntervalStat;
    }>;
  };
}

function formatCi(ci: ConfidenceIntervalStat): string {
  if (ci.ratePct === null || ci.ciLowPct === null || ci.ciHighPct === null) {
    return "—";
  }
  return `${ci.ratePct.toFixed(1)}% [95% CI: ${ci.ciLowPct.toFixed(1)}%–${ci.ciHighPct.toFixed(1)}%]`;
}

function SampleFlagText({ ci }: { ci: ConfidenceIntervalStat }) {
  if (ci.status === "VALIDATED") {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-400">
        <CheckCircle2 className="h-3 w-3" />
        VALIDATED (N={ci.sampleSize})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-amber-300">
      <AlertTriangle className="h-3 w-3" />
      {ci.flagLabel}
    </span>
  );
}

export default function Phase5AccuracyLabPanel() {
  const [data, setData] = useState<AccuracyLabApiResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadLab = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/phase5/accuracy-lab");
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLab();
  }, [loadLab]);

  if (loading && !data) {
    return (
      <section className="rounded-lg border border-border bg-card p-5">
        <div className="h-5 w-64 animate-pulse rounded bg-muted/60" />
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded bg-muted/40" />
          ))}
        </div>
      </section>
    );
  }

  if (!data) return null;

  const wfRule = data.walkForward.models.find((m) => m.modelId === "CURRENT_RULE_ENGINE");

  return (
    <section
      aria-label="Phase 5 Accuracy Lab"
      className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <BarChart3 className="h-4 w-4 text-primary" />
            Accuracy Lab — Live vs Chronological Walk-Forward (95% Wilson CI)
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Every live and out-of-sample accuracy rate includes an exact 95% Wilson score confidence interval. Any bucket with N &lt; 30 is explicitly flagged{" "}
            <strong className="text-amber-300">SAMPLE TOO SMALL</strong> or{" "}
            <strong className="text-amber-300">UNBACKTESTED</strong>.
          </p>
        </div>
        <button
          type="button"
          onClick={loadLab}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Lab
        </button>
      </div>

      {/* Top 3 Live vs Walk-Forward KPI Cards */}
      <div className="grid grid-cols-1 divide-y divide-border rounded-md border border-border md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Live 15m Immutable Predictions
          </div>
          <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-foreground">
            {formatCi(data.live15mPredictions.directionalCi)}
          </div>
          <div className="mt-1">
            <SampleFlagText ci={data.live15mPredictions.directionalCi} />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            Snapshots {data.live15mPredictions.totalSnapshots} · Pending {data.live15mPredictions.pending} · Expired{" "}
            {data.live15mPredictions.expired}
            {data.live15mPredictions.avgPriceErrorPct !== null
              ? ` · Avg Err ${data.live15mPredictions.avgPriceErrorPct.toFixed(2)}%`
              : ""}
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Live Paper Trading (Manual + Auto)
          </div>
          <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-foreground">
            {formatCi(data.livePaperTrading.winRateCi)}
          </div>
          <div className="mt-1">
            <SampleFlagText ci={data.livePaperTrading.winRateCi} />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            Manual closed {data.livePaperTrading.manualClosedCount} · Auto portfolios closed{" "}
            {data.livePaperTrading.autoClosedCount}
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Walk-Forward OOS (Rule Engine)
          </div>
          <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-foreground">
            {wfRule ? formatCi(wfRule.winRateCi) : "No walk-forward run yet"}
          </div>
          <div className="mt-1">
            {wfRule ? (
              <SampleFlagText ci={wfRule.winRateCi} />
            ) : (
              <span className="font-mono text-[11px] text-amber-300">UNBACKTESTED (N=0)</span>
            )}
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            {wfRule
              ? `Net Exp ₹${wfRule.netExpectancyInr.toFixed(2)}/trade · Brier ${wfRule.brierScore?.toFixed(3) ?? "—"} · ${data.walkForward.timeframe}`
              : "Run Phase 3 Walk-Forward below to generate OOS stats"}
          </div>
        </div>
      </div>

      {/* Walk-Forward Out-of-Sample Strategy & Regime Table with 95% Wilson CI */}
      {data.walkForward.hasReport && data.walkForward.strategies.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Walk-Forward Out-of-Sample by Strategy (After Groww Costs · 95% Wilson CI)
            </h3>
            <span className="font-mono text-[11px] text-muted-foreground">
              Run {data.walkForward.runId} · {data.walkForward.timeframe}
            </span>
          </div>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/30 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Strategy</th>
                  <th className="px-3 py-2 font-medium">Win Rate &amp; 95% Wilson CI</th>
                  <th className="px-3 py-2 font-medium">Sample Flag</th>
                  <th className="px-3 py-2 font-medium text-right">Net Exp (₹)</th>
                  <th className="px-3 py-2 font-medium text-right">PF</th>
                  <th className="px-3 py-2 font-medium text-right">Max DD</th>
                  <th className="px-3 py-2 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 font-mono text-[11px] tabular-nums">
                {data.walkForward.strategies.map((row) => (
                  <tr key={row.strategyId} className="hover:bg-muted/15">
                    <td className="px-3 py-2 font-semibold text-foreground">{row.strategyId}</td>
                    <td className="px-3 py-2 text-foreground">{formatCi(row.winRateCi)}</td>
                    <td className="px-3 py-2">
                      <SampleFlagText ci={row.winRateCi} />
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        row.netExpectancyInr >= 0 ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {row.netExpectancyInr >= 0 ? "+" : ""}₹{row.netExpectancyInr.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {row.profitFactor !== null ? row.profitFactor.toFixed(2) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right text-red-400">
                      ₹{row.maxDrawdownInr.toFixed(0)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span className={row.autoDisabled ? "text-red-400 font-semibold" : "text-emerald-400"}>
                        {row.autoDisabled ? "AUTO-DISABLED" : "ACTIVE"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Regime & Live Time-of-Day Breakdowns */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-md border border-border p-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Walk-Forward OOS by Market Regime
          </h3>
          {data.walkForward.regimes.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              No walk-forward regime records yet (UNBACKTESTED).
            </p>
          ) : (
            <div className="mt-2 divide-y divide-border/60 font-mono text-[11px] tabular-nums">
              {data.walkForward.regimes.map((r) => (
                <div key={r.regime} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <span className="font-semibold text-foreground">{r.regime}</span>
                    <div className="text-[10px] text-muted-foreground">{formatCi(r.winRateCi)}</div>
                  </div>
                  <div className="text-right">
                    <div className={r.netExpectancyInr >= 0 ? "text-emerald-400" : "text-red-400"}>
                      {r.netExpectancyInr >= 0 ? "+" : ""}₹{r.netExpectancyInr.toFixed(2)}/trade
                    </div>
                    <SampleFlagText ci={r.winRateCi} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-md border border-border p-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Live 15m Directional Accuracy by IST Time-of-Day
          </h3>
          {data.live15mPredictions.byTimeOfDay.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              No resolved live 15m prediction slots yet — SAMPLE TOO SMALL (N=0).
            </p>
          ) : (
            <div className="mt-2 divide-y divide-border/60 font-mono text-[11px] tabular-nums">
              {data.live15mPredictions.byTimeOfDay.slice(0, 8).map((slot) => (
                <div key={slot.slotIst} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <span className="font-semibold text-foreground">{slot.slotIst}</span>
                    <div className="text-[10px] text-muted-foreground">{formatCi(slot.ci)}</div>
                  </div>
                  <div className="text-right">
                    <SampleFlagText ci={slot.ci} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
