import { AlertTriangle, CheckCircle2, Layers, Scale, History, ShieldAlert } from "lucide-react";
import type { FourLayerReconciliation } from "@/lib/fourLayerEngine";
import type { MutuallyExclusiveTradeProbabilities } from "@/lib/probabilityEngine";

interface FourLayerAnalysisPanelProps {
  symbol: string;
  reconciliation: FourLayerReconciliation;
  tradeProbabilities?: MutuallyExclusiveTradeProbabilities | null;
  aiModelUsed?: string;
  dataSource?: string;
  delayNotice?: string;
}

const conclusionStyle: Record<FourLayerReconciliation["finalConclusion"], string> = {
  BUY: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  SHORT: "border-red-500/40 bg-red-500/15 text-red-300",
  WATCH: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  "NO TRADE": "border-border bg-secondary text-muted-foreground",
  "INSUFFICIENT DATA": "border-red-500/40 bg-red-500/15 text-red-300",
};

const dirTextStyle: Record<string, string> = {
  BULLISH: "text-emerald-400",
  BEARISH: "text-red-400",
  NEUTRAL: "text-amber-300",
  INSUFFICIENT_DATA: "text-muted-foreground",
};

export default function FourLayerAnalysisPanel({
  symbol,
  reconciliation,
  tradeProbabilities,
  aiModelUsed,
  dataSource,
  delayNotice,
}: FourLayerAnalysisPanelProps) {
  const { historicalAnalysis: hist } = reconciliation;

  return (
    <section
      aria-label={`Four-Layer Evidence Analysis for ${symbol}`}
      className="space-y-5 rounded-lg border border-border bg-card p-5"
    >
      {/* Top Reconciliation Summary */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-foreground">
              <Layers className="h-5 w-5 text-primary" />
              Four-Layer Evidence Reconciliation — {symbol}
            </h2>
            <span
              className={`rounded-md border px-2.5 py-0.5 text-xs font-bold ${conclusionStyle[reconciliation.finalConclusion]}`}
            >
              {reconciliation.finalConclusion}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>Priced-In Status: <strong className="text-foreground">{reconciliation.pricedInStatus}</strong></span>
            {dataSource && (
              <>
                <span aria-hidden="true">·</span>
                <span>Feed: {dataSource}</span>
              </>
            )}
            {aiModelUsed && (
              <>
                <span aria-hidden="true">·</span>
                <span>Layer B: {aiModelUsed}</span>
              </>
            )}
          </div>
          {delayNotice && <div className="text-[11px] text-amber-300/90">{delayNotice}</div>}
        </div>

        <div className="text-right text-xs">
          <div className="text-muted-foreground">Analogue Sample Size</div>
          <div className="font-mono text-base font-bold tabular-nums text-foreground">
            N = {hist.sampleSize}{" "}
            {hist.isExperimental && (
              <span className="ml-1 text-xs font-semibold text-amber-400">EXPERIMENTAL</span>
            )}
          </div>
        </div>
      </div>

      {/* Reconciliation Narrative + Priced-In Rationale */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-md border border-border/80 bg-background/60 p-3.5 text-xs">
          <div className="font-semibold text-foreground">Final Reconciliation Conclusion</div>
          <p className="mt-1.5 leading-relaxed text-muted-foreground">
            {reconciliation.reconciliationExplanation}
          </p>
          <p className="mt-2 text-[11px] text-amber-300/90">
            <strong>Priced-In Check ({reconciliation.pricedInStatus}):</strong> {reconciliation.pricedInRationale}
          </p>
        </div>

        {/* Evidence-Based Probabilities (strictly separated: News Directional vs Trade Targets) */}
        <div className="rounded-md border border-border/80 bg-background/60 p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">
              Statistical Probabilities (Separated from AI Commentary)
            </span>
            <span className="text-[10px] font-semibold text-amber-400">
              {tradeProbabilities?.calibrationStatus ?? (hist.isExperimental ? "EXPERIMENTAL" : "CALIBRATED")}
            </span>
          </div>

          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {tradeProbabilities && (
              <div className="space-y-1 font-mono tabular-nums">
                <div className="font-sans text-[11px] font-semibold text-muted-foreground">
                  Trade Barrier Outcomes ({tradeProbabilities.horizonLabel})
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-muted-foreground">Target 1 before SL</span>
                  <span className="text-emerald-400">{tradeProbabilities.probTarget1BeforeSL.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-muted-foreground">Target 2 before SL</span>
                  <span className="text-emerald-300">{tradeProbabilities.probTarget2BeforeSL.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-muted-foreground">SL before Target 1</span>
                  <span className="text-red-400">{tradeProbabilities.probSLBeforeTarget1.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-muted-foreground">Neither before expiry</span>
                  <span className="text-muted-foreground">{tradeProbabilities.probNeitherBeforeExpiry.toFixed(1)}%</span>
                </div>
              </div>
            )}

            <div className="space-y-1 font-mono tabular-nums">
              <div className="font-sans text-[11px] font-semibold text-muted-foreground">
                Historical Catalyst Direction ({hist.directionalProbabilities.horizonLabel})
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-muted-foreground">Bullish (&gt;+0.5%)</span>
                <span className="text-emerald-400">{hist.directionalProbabilities.bullishPct.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-muted-foreground">Bearish (&lt;-0.5%)</span>
                <span className="text-red-400">{hist.directionalProbabilities.bearishPct.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-muted-foreground">Neutral</span>
                <span className="text-muted-foreground">{hist.directionalProbabilities.neutralPct.toFixed(1)}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Four-Layer Evidence Comparison Table */}
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">Evidence Layer</th>
              <th className="px-3 py-2.5 font-medium">Direction / Strength</th>
              <th className="px-3 py-2.5 font-medium">Verified Summary &amp; Key Evidence</th>
              <th className="px-3 py-2.5 font-medium">Limitations</th>
              <th className="px-4 py-2.5 text-right font-medium">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {reconciliation.layers.map((layer) => (
              <tr key={layer.layer} className="align-top hover:bg-muted/20">
                <td className="px-4 py-3 font-semibold text-foreground whitespace-nowrap">{layer.layer}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <div className={`font-bold ${dirTextStyle[layer.direction]}`}>{layer.direction}</div>
                  <div className="text-[11px] text-muted-foreground">{layer.strength}</div>
                </td>
                <td className="px-3 py-3">
                  <div className="text-foreground">{layer.summary}</div>
                  {layer.keyEvidence.length > 0 && (
                    <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                      {layer.keyEvidence.map((ev, i) => (
                        <li key={i}>• {ev}</li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="max-w-[220px] px-3 py-3 text-[11px] text-muted-foreground">
                  {layer.limitations}
                </td>
                <td className="px-4 py-3 text-right font-mono text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                  {new Date(layer.timestamp).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Agreements, Contradictions & Counterarguments */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
        <div className="rounded-md border border-border/80 bg-background/50 p-3.5">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Layer Agreements
          </div>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {reconciliation.agreements.length > 0 ? (
              reconciliation.agreements.map((a, i) => <li key={i}>• {a}</li>)
            ) : (
              <li>• No multi-layer directional consensus yet.</li>
            )}
          </ul>
        </div>

        <div className="rounded-md border border-border/80 bg-background/50 p-3.5">
          <div className="flex items-center gap-1.5 font-semibold text-amber-400">
            <Scale className="h-3.5 w-3.5" />
            Disagreements &amp; Conflicts
          </div>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {reconciliation.contradictions.length > 0 ? (
              reconciliation.contradictions.map((c, i) => <li key={i}>• {c}</li>)
            ) : (
              <li>• No direct cross-layer contradiction flagged.</li>
            )}
          </ul>
        </div>

        <div className="rounded-md border border-border/80 bg-background/50 p-3.5">
          <div className="flex items-center gap-1.5 font-semibold text-red-400">
            <ShieldAlert className="h-3.5 w-3.5" />
            Counterarguments &amp; Limits
          </div>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {[...reconciliation.counterarguments, ...reconciliation.confidenceLimitations]
              .slice(0, 4)
              .map((item, i) => (
                <li key={i}>• {item}</li>
              ))}
          </ul>
        </div>
      </div>

      {/* Historical Event Analogues & Multi-Horizon Reaction Distribution */}
      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <History className="h-4 w-4 text-primary" />
            Comparable Historical NSE Events ({hist.eventType.replace(/_/g, " ")})
          </h3>
          <div className="flex flex-wrap items-center gap-x-3 font-mono text-xs tabular-nums text-muted-foreground">
            <span>Median 15m: {hist.reactionDistribution.m15MedianPct ?? "—"}%</span>
            <span>60m: {hist.reactionDistribution.m60MedianPct ?? "—"}%</span>
            <span>EOD: {hist.reactionDistribution.eodMedianPct ?? "—"}%</span>
            <span>Next Session: {hist.reactionDistribution.nextSessionMedianPct ?? "—"}%</span>
            <span>5D: {hist.reactionDistribution.d5MedianPct ?? "—"}%</span>
          </div>
        </div>

        {hist.analogues.length === 0 ? (
          <div className="rounded-md border border-border/70 bg-background/50 p-4 text-xs text-muted-foreground">
            <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5 text-amber-400" />
            No verified comparable historical events found. Do not extrapolate unverified historical returns.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border/80">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/30 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Date · Symbol</th>
                  <th className="px-3 py-2 font-medium">Verified Event &amp; Materiality</th>
                  <th className="px-2 py-2 text-right font-medium">Match</th>
                  <th className="px-2 py-2 text-right font-medium">15m</th>
                  <th className="px-2 py-2 text-right font-medium">60m</th>
                  <th className="px-2 py-2 text-right font-medium">EOD</th>
                  <th className="px-2 py-2 text-right font-medium">Next</th>
                  <th className="px-3 py-2 font-medium">Differences</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {hist.analogues.map((a) => (
                  <tr key={a.record.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="font-semibold text-foreground">{a.record.symbol}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">{a.record.date}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-foreground">{a.record.headline}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {a.record.materialityNote} · {a.record.source}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums text-primary">
                      {a.similarityScore}%
                    </td>
                    <td className={`px-2 py-2 text-right font-mono tabular-nums ${(a.record.reactions.m15Pct ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {a.record.reactions.m15Pct !== null ? `${a.record.reactions.m15Pct > 0 ? "+" : ""}${a.record.reactions.m15Pct}%` : "—"}
                    </td>
                    <td className={`px-2 py-2 text-right font-mono tabular-nums ${(a.record.reactions.m60Pct ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {a.record.reactions.m60Pct !== null ? `${a.record.reactions.m60Pct > 0 ? "+" : ""}${a.record.reactions.m60Pct}%` : "—"}
                    </td>
                    <td className={`px-2 py-2 text-right font-mono font-semibold tabular-nums ${a.record.reactions.eodPct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {a.record.reactions.eodPct > 0 ? "+" : ""}{a.record.reactions.eodPct}%
                    </td>
                    <td className={`px-2 py-2 text-right font-mono tabular-nums ${a.record.reactions.nextSessionPct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {a.record.reactions.nextSessionPct > 0 ? "+" : ""}{a.record.reactions.nextSessionPct}%
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2 text-[11px] text-muted-foreground" title={a.keyDifferences.join(" · ")}>
                      {a.keyDifferences[0] ?? "Close sector & regime match"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
