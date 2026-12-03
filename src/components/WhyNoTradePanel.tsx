import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, ShieldOff, XCircle } from "lucide-react";
import type { RejectedCandidateSummary } from "@/lib/intradayEngine";

interface WhyNoTradePanelProps {
  rejectedCandidates: RejectedCandidateSummary[];
  decision?: "SIGNALS_AVAILABLE" | "NO TRADE" | "INSUFFICIENT DATA";
  title?: string;
}

export default function WhyNoTradePanel({
  rejectedCandidates,
  decision = "NO TRADE",
  title = "Why No Trade? — Phase 4 Trade Rejection Audit",
}: WhyNoTradePanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(
    rejectedCandidates.length > 0 ? rejectedCandidates[0].id : null
  );
  const [showAll, setShowAll] = useState(false);
  const visibleCandidates = showAll ? rejectedCandidates : rejectedCandidates.slice(0, 10);

  if (!rejectedCandidates || rejectedCandidates.length === 0) {
    return (
      <section
        aria-label="Why No Trade Rejection Audit"
        className="rounded-lg border border-border bg-card p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldOff className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          </div>
          <span className="font-mono text-xs text-muted-foreground">0 blocked setups</span>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {decision === "SIGNALS_AVAILABLE"
            ? "All triggered setups passed Phase 4 Signal Quality & Risk gates."
            : "No raw strategy triggers fired on closed candles in the active scan range, so default NO TRADE holds."}
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Why No Trade Rejection Audit"
      className="rounded-lg border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldOff className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Default decision is <strong className="text-foreground">NO TRADE</strong> unless all 9 gates pass.{" "}
            <strong className="text-foreground">Setup Quality Score (0–100)</strong> reflects structural confluence only and is kept strictly separate from{" "}
            <strong className="text-foreground">Outcome Probability</strong>.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {rejectedCandidates.length} candidate{rejectedCandidates.length === 1 ? "" : "s"} blocked
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/30 text-[11px] text-muted-foreground">
            <tr>
              <th className="w-8 px-3 py-2" aria-label="Expand details" />
              <th className="px-3 py-2 font-medium">Symbol &amp; Setup</th>
              <th className="px-3 py-2 font-medium">Setup Quality (Structure)</th>
              <th className="px-3 py-2 font-medium">Outcome Prob (Separate)</th>
              <th className="px-3 py-2 font-medium">TOD-RVOL / RS</th>
              <th className="px-3 py-2 font-medium">Primary Rejection Reason ("Why no trade?")</th>
              <th className="px-3 py-2 font-medium text-right">Gates</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {visibleCandidates.map((item) => {
              const isExpanded = expandedId === item.id;
              return (
                <tr key={item.id} className="group align-top">
                  <td colSpan={7} className="p-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="grid w-full grid-cols-[2rem_minmax(150px,1.2fr)_minmax(115px,0.85fr)_minmax(125px,0.9fr)_minmax(130px,0.95fr)_minmax(240px,2fr)_72px] items-center text-left transition-colors hover:bg-muted/20"
                    >
                      <span className="flex items-center justify-center px-2 py-2.5 text-muted-foreground">
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </span>

                      <span className="px-3 py-2.5">
                        <span className="block font-mono font-semibold text-foreground">
                          {item.symbol}{" "}
                          <span
                            className={
                              item.direction === "BUY" ? "text-emerald-400" : "text-red-400"
                            }
                          >
                            {item.direction}
                          </span>
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {item.strategyName} · {item.stage}
                        </span>
                      </span>

                      <span className="px-3 py-2.5 font-mono tabular-nums">
                        <span className="font-semibold text-foreground">
                          {item.setupQualityScore}/100 ({item.setupQualityGrade})
                        </span>
                        <span className="block text-[10px] text-muted-foreground">
                          Structure only
                        </span>
                      </span>

                      <span className="px-3 py-2.5 font-mono tabular-nums">
                        <span className="text-foreground">
                          T1 {item.probTarget1BeforeSL.toFixed(1)}%
                        </span>
                        <span className="block text-[10px] text-amber-300">
                          {item.probabilityStatus}
                        </span>
                      </span>

                      <span className="px-3 py-2.5 font-mono text-[11px] tabular-nums">
                        <span className="block text-foreground">
                          RVOL{" "}
                          {item.todRvol !== null
                            ? `${item.todRvol.toFixed(2)}x (${item.todRvolBasis === "TIME_OF_DAY" ? "TOD" : "Roll"})`
                            : "N/A"}
                        </span>
                        <span className="block text-[10px] text-muted-foreground">
                          vs Nifty{" "}
                          {item.vsNiftyPct !== null
                            ? `${item.vsNiftyPct >= 0 ? "+" : ""}${item.vsNiftyPct.toFixed(2)}%`
                            : "N/A"}
                          {item.vsSectorPct !== null
                            ? ` · Sec ${item.vsSectorPct >= 0 ? "+" : ""}${item.vsSectorPct.toFixed(2)}%`
                            : ""}
                        </span>
                      </span>

                      <span className="px-3 py-2.5 text-[11px] text-red-300">
                        {item.primaryReason}
                      </span>

                      <span className="px-3 py-2.5 text-right font-mono text-[11px] tabular-nums">
                        <span className="text-red-400">{item.failedGates.length} fail</span>
                        <span className="block text-[10px] text-muted-foreground">
                          {item.passedGates.length} pass
                        </span>
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-border/60 bg-muted/15 px-4 py-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
                          <span>
                            Levels: Entry ₹{item.entryTrigger.toFixed(2)} · SL ₹{item.stopLoss.toFixed(2)} · T1 ₹{item.target1.toFixed(2)}
                          </span>
                          <span>
                            Sector: {item.sector} · Strategy ID: {item.strategyId}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-red-400">
                              Failed Gates ({item.failedGates.length})
                            </div>
                            {item.failedGates.map((g) => (
                              <div
                                key={g.gateId}
                                className="flex items-start gap-2 rounded border border-red-500/25 bg-red-500/5 px-2.5 py-1.5 text-[11px]"
                              >
                                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                                <div className="min-w-0">
                                  <div className="font-medium text-foreground">
                                    {g.label}{" "}
                                    <span className="font-mono text-[10px] text-red-300">
                                      [{g.measuredValue}]
                                    </span>
                                  </div>
                                  <div className="text-muted-foreground">{g.reason}</div>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-400">
                              Passed Gates ({item.passedGates.length})
                            </div>
                            {item.passedGates.map((g) => (
                              <div
                                key={g.gateId}
                                className="flex items-start gap-2 rounded border border-border/70 bg-background/40 px-2.5 py-1.5 text-[11px]"
                              >
                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                                <div className="min-w-0">
                                  <div className="font-medium text-foreground">
                                    {g.label}{" "}
                                    <span className="font-mono text-[10px] text-muted-foreground">
                                      [{g.measuredValue}]
                                    </span>
                                  </div>
                                  <div className="text-muted-foreground">{g.reason}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rejectedCandidates.length > 10 && (
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs">
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            Showing {visibleCandidates.length} of {rejectedCandidates.length} blocked candidates
          </span>
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="rounded border border-border px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
          >
            {showAll ? "Show top 10" : `Show all ${rejectedCandidates.length} blocked candidates`}
          </button>
        </div>
      )}
    </section>
  );
}
