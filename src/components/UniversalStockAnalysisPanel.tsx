import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Layers,
  Target,
} from "lucide-react";
import type {
  UniversalStockAnalysisResult,
  IntradayTradeSignal,
} from "@/lib/intradayEngine";
import SignalQualityContextBar from "@/components/SignalQualityContextBar";
import WhyNoTradePanel from "@/components/WhyNoTradePanel";
import type { FnoCashSpilloverReport } from "@/lib/phase5Engine";

interface UniversalStockAnalysisPanelProps {
  analysis: UniversalStockAnalysisResult | null;
  inTop6Recommendation: boolean;
  isLoading: boolean;
  source?: string;
  delayNotice?: string;
  fnoCashSpillover?: FnoCashSpilloverReport | null;
  onSelectSignalForPlanner?: (signal: IntradayTradeSignal) => void;
}

const FLAG_STYLES: Record<string, string> = {
  STALE_FEED: "border-red-500/40 bg-red-500/10 text-red-300",
  INSUFFICIENT_DATA: "border-red-500/40 bg-red-500/10 text-red-300",
  ILLIQUID: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  LOW_CONFIDENCE: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  MARKET_CONFLICT: "border-amber-500/30 bg-amber-500/10 text-amber-300",
};

const STAGE_STYLES: Record<string, string> = {
  "ENTRY READY": "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  CONFIRMED: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  "BREAKOUT DETECTED": "border-amber-500/40 bg-amber-500/15 text-amber-300",
  "SETUP FORMING": "border-blue-500/30 bg-blue-500/10 text-blue-300",
  "INVALIDATED / EXPIRED": "border-red-500/30 bg-red-500/10 text-red-300",
  "NO SETUP": "border-border bg-muted/40 text-muted-foreground",
};

export default function UniversalStockAnalysisPanel({
  analysis,
  inTop6Recommendation,
  isLoading,
  source,
  delayNotice,
  fnoCashSpillover,
  onSelectSignalForPlanner,
}: UniversalStockAnalysisPanelProps) {
  if (isLoading) {
    return (
      <section className="rounded-lg border border-border bg-card p-5">
        <div className="h-5 w-64 animate-pulse rounded bg-muted/60" />
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-md bg-muted/40" />
          ))}
        </div>
      </section>
    );
  }

  if (!analysis) {
    return (
      <section className="rounded-lg border border-border bg-card p-5 text-xs text-muted-foreground">
        Universal full intraday analysis unavailable for this symbol.
      </section>
    );
  }

  const breadthTotal = analysis.marketContext.breadthAdvancers + analysis.marketContext.breadthDecliners;
  const breadthPct =
    breadthTotal > 0 ? Math.round((analysis.marketContext.breadthAdvancers / breadthTotal) * 100) : null;

  return (
    <section
      aria-label="Universal Full Intraday Analysis"
      className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-4"
    >
      {/* Header separating Universal Analysis from Top-6 Recommendation Rank */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">
              Universal Intraday Analysis — {analysis.symbol} (All 7 Strategies)
            </h2>
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                inTop6Recommendation
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-border bg-muted/50 text-muted-foreground"
              }`}
            >
              {inTop6Recommendation
                ? "IN TOP-6 RECOMMENDATIONS"
                : "OUTSIDE TOP-6 · FULL UNIVERSAL QUALITY"}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {analysis.recommendationSeparationNotice}
          </p>
        </div>

        <div className="flex items-center gap-3 text-right">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Technical Bias
            </div>
            <div
              className={`inline-flex items-center gap-1 font-mono text-sm font-bold ${
                analysis.overallBias === "BULLISH"
                  ? "text-emerald-400"
                  : analysis.overallBias === "BEARISH"
                    ? "text-red-400"
                    : analysis.overallBias === "INSUFFICIENT_DATA"
                      ? "text-red-300"
                      : "text-amber-300"
              }`}
            >
              {analysis.overallBias === "BULLISH" && <TrendingUp className="h-3.5 w-3.5" />}
              {analysis.overallBias === "BEARISH" && <TrendingDown className="h-3.5 w-3.5" />}
              {analysis.overallBias}
            </div>
          </div>
          <div className="border-l border-border pl-3">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Setup Confidence
            </div>
            <div className="font-mono text-sm font-bold text-foreground tabular-nums">
              {analysis.overallBias === "INSUFFICIENT_DATA" ? "N/A" : `${analysis.overallConfidence}/100`}
            </div>
          </div>
        </div>
      </div>

      {/* Explicit Data Quality, Illiquidity, Staleness & Low-Confidence Flags */}
      {analysis.flags.length > 0 && (
        <div
          role="status"
          className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="text-xs font-semibold text-foreground">
              Data Integrity &amp; Caution Flags:
            </span>
            {analysis.flags.map((flag) => (
              <span
                key={flag}
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  FLAG_STYLES[flag] ?? "border-border bg-muted text-muted-foreground"
                }`}
              >
                {flag.replace(/_/g, " ")}
              </span>
            ))}
          </div>
          <ul className="list-disc pl-5 text-[11px] text-muted-foreground space-y-0.5">
            {analysis.flagDetails.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Market, Sector & Liquidity Context Strip */}
      <div className="grid grid-cols-2 gap-2.5 text-xs font-mono tabular-nums md:grid-cols-5">
        <div className="rounded-md border border-border/80 bg-background/60 p-2.5">
          <div className="font-sans text-[10px] text-muted-foreground">NIFTY 50 Context</div>
          <div
            className={`mt-0.5 font-semibold ${
              analysis.marketContext.niftyChangePct >= 0 ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {analysis.marketContext.niftyChangePct >= 0 ? "+" : ""}
            {analysis.marketContext.niftyChangePct.toFixed(2)}%
          </div>
        </div>
        <div className="rounded-md border border-border/80 bg-background/60 p-2.5">
          <div className="font-sans text-[10px] text-muted-foreground">BANK NIFTY / VIX</div>
          <div className="mt-0.5 font-semibold text-foreground">
            {analysis.marketContext.bankNiftyChangePct >= 0 ? "+" : ""}
            {analysis.marketContext.bankNiftyChangePct.toFixed(2)}% · VIX{" "}
            {analysis.marketContext.vixLevel?.toFixed(1) ?? "—"}
          </div>
        </div>
        <div className="rounded-md border border-border/80 bg-background/60 p-2.5">
          <div className="font-sans text-[10px] text-muted-foreground">NSE Exchange Breadth</div>
          <div className="mt-0.5 font-semibold text-foreground">
            {breadthPct !== null
              ? `${breadthPct}% Adv (${analysis.marketContext.breadthAdvancers}/${analysis.marketContext.breadthDecliners})`
              : "Syncing"}
          </div>
        </div>
        <div className="rounded-md border border-border/80 bg-background/60 p-2.5">
          <div className="font-sans text-[10px] text-muted-foreground">Market Regime</div>
          <div className="mt-0.5 font-semibold text-foreground">
            {analysis.marketContext.regime}
          </div>
        </div>
        <div className="rounded-md border border-border/80 bg-background/60 p-2.5">
          <div className="font-sans text-[10px] text-muted-foreground">Session Liquidity</div>
          <div className="mt-0.5 font-semibold text-foreground">
            {analysis.features.sessionTradedValueInr > 0
              ? `₹${(analysis.features.sessionTradedValueInr / 1_00_00_000).toFixed(1)} Cr`
              : "Unavailable"}
          </div>
        </div>
      </div>

      {/* All 7 Independently Evaluated Strategies for This Stock */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Activity className="h-3.5 w-3.5 text-primary" />
            7-Strategy Intraday Matrix ({analysis.executableSignals.length} Entry Ready ·{" "}
            {analysis.watchingSignals.length} Watching/Forming)
          </h3>
          {source && (
            <span className="font-mono text-[10px] text-muted-foreground">
              {source} {delayNotice ? `· ${delayNotice}` : ""}
            </span>
          )}
        </div>

        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Strategy</th>
                <th className="px-3 py-2 font-medium">Stage</th>
                <th className="px-3 py-2 font-medium">Side</th>
                <th className="px-3 py-2 font-medium">Entry / SL / T1</th>
                <th className="px-3 py-2 font-medium">Quality (Structure) / Prob</th>
                <th className="px-3 py-2 font-medium">Evidence &amp; Gatekeeper</th>
                <th className="px-3 py-2 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {analysis.allStrategyEvaluations.map((row) => (
                <tr key={row.strategyId} className="hover:bg-muted/20">
                  <td className="px-3 py-2.5 font-medium text-foreground whitespace-nowrap">
                    {row.shortName}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        STAGE_STYLES[row.status] ?? STAGE_STYLES["NO SETUP"]
                      }`}
                    >
                      {row.status === "ENTRY READY" && <CheckCircle2 className="h-2.5 w-2.5" />}
                      {row.status === "INVALIDATED / EXPIRED" && <AlertTriangle className="h-2.5 w-2.5" />}
                      {row.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">
                    <span
                      className={
                        row.direction === "BUY"
                          ? "text-emerald-400"
                          : row.direction === "SHORT"
                            ? "text-red-400"
                            : "text-muted-foreground"
                      }
                    >
                      {row.direction}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums whitespace-nowrap">
                    {row.signal ? (
                      <span>
                        ₹{row.signal.entryTrigger.toFixed(2)} /{" "}
                        <span className="text-red-400">₹{row.signal.stopLoss.toFixed(2)}</span> /{" "}
                        <span className="text-emerald-400">₹{row.signal.target1.toFixed(2)}</span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums whitespace-nowrap">
                    {row.signal ? (
                      <div>
                        <span className="text-foreground">
                          Q {row.setupScore}/100
                          {row.signal.setupQuality ? ` (${row.signal.setupQuality.grade})` : ""} · {row.signal.riskRewardT1.toFixed(2)}R
                        </span>
                        <span className="block text-[10px] text-amber-300">
                          P(T1) {row.signal.probabilities.probTarget1BeforeSL.toFixed(1)}% · {row.signal.probabilities.calibrationStatus}
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-muted-foreground max-w-md">
                    <div className="line-clamp-2">{row.summary}</div>
                    {row.signal && !row.signal.executable && row.signal.rejectionReport && (
                      <div className="mt-0.5 text-[10px] text-red-300">
                        Why no trade: {row.signal.rejectionReport.primaryReason}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    {row.signal && onSelectSignalForPlanner ? (
                      <button
                        type="button"
                        onClick={() => onSelectSignalForPlanner(row.signal!)}
                        className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                      >
                        <Target className="h-3 w-3 text-primary" />
                        Size Plan
                      </button>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">Monitoring</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Signal Quality Context (Regime, Calendar, TOD-RVOL, RS, F&O Cash Spillover) */}
      <SignalQualityContextBar
        regime={analysis.regimeAssessment}
        eventCalendar={analysis.eventCalendar}
        todRvol={analysis.features.todRvol}
        relativeStrength={analysis.relativeStrength}
        fnoSpillover={fnoCashSpillover}
        compact
      />

      {/* Phase 4: Why No Trade? Breakdown for this symbol */}
      {analysis.rejectedCandidates && analysis.rejectedCandidates.length > 0 && (
        <WhyNoTradePanel
          rejectedCandidates={analysis.rejectedCandidates}
          decision={analysis.executableSignals.length > 0 ? "SIGNALS_AVAILABLE" : "NO TRADE"}
          title={`Why No Trade on ${analysis.symbol}? — Blocked Strategy Audit`}
        />
      )}
    </section>
  );
}
