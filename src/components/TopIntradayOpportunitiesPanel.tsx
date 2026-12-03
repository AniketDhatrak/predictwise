import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import type {
  TopIntradayOpportunity,
  TopOpportunitiesOutput,
} from "@/lib/topOpportunitiesEngine";
import type { IntradayTradeSignal } from "@/lib/intradayEngine";

interface TopIntradayOpportunitiesPanelProps {
  data: TopOpportunitiesOutput | null;
  isLoading?: boolean;
  priceRange?: { minPrice: number; maxPrice: number };
  onRefresh?: () => void;
  onSelectForPlanner?: (signal: IntradayTradeSignal) => void;
  onLogPaperTrade?: (signal: IntradayTradeSignal) => void;
}

function formatIstTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

function OpportunityCard({
  opp,
  onSelectForPlanner,
  onLogPaperTrade,
}: {
  opp: TopIntradayOpportunity;
  onSelectForPlanner?: (signal: IntradayTradeSignal) => void;
  onLogPaperTrade?: (signal: IntradayTradeSignal) => void;
}) {
  const [showBreakdown, setShowBreakdown] = useState(false);

  const dirColor =
    opp.direction === "BUY"
      ? "text-emerald-400"
      : opp.direction === "SHORT"
        ? "text-red-400"
        : "text-amber-400";

  return (
    <article
      aria-label={`Opportunity ${opp.rank}: ${opp.symbol}`}
      className="rounded-lg border border-border bg-card p-4 space-y-3"
    >
      {/* Header Row: Identity, Price, Direction, Core Scores */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">
              #{opp.rank}
            </span>
            <Link
              to={`/stock/${encodeURIComponent(opp.symbol)}`}
              className="text-base font-bold tracking-tight text-foreground hover:underline"
            >
              {opp.symbol}
            </Link>
            <span className="truncate text-xs text-muted-foreground">
              {opp.stockName}
            </span>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className="text-xs text-muted-foreground">{opp.sector}</span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs tabular-nums">
            <span className="font-bold text-foreground">
              ₹{opp.currentPrice.toFixed(2)}
            </span>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className={`font-bold ${dirColor}`}>{opp.direction}</span>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">{opp.signalStage}</span>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">{opp.expectedMovement.label}</span>
          </div>
        </div>

        <div className="flex items-center gap-4 font-mono text-xs tabular-nums shrink-0">
          <div className="text-right">
            <div className="text-[11px] text-muted-foreground">Setup Score</div>
            <div className="font-bold text-foreground">
              {opp.overallSetupScore}/100
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-muted-foreground">Confidence</div>
            <div className="font-bold text-foreground">
              {opp.confidenceScore}/100
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-muted-foreground">R:R</div>
            <div className="font-bold text-emerald-400">
              {opp.riskRewardRatio.toFixed(2)}R
            </div>
          </div>
        </div>
      </div>

      {/* Mutually Exclusive Directional Probabilities Bar (Up + Down + Sideways = 100%) */}
      <div className="space-y-1 border-t border-border/60 pt-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="text-emerald-400">
              Up <strong>{opp.probUpPct.toFixed(1)}%</strong>
            </span>
            <span className="text-red-400">
              Down <strong>{opp.probDownPct.toFixed(1)}%</strong>
            </span>
            <span className="text-muted-foreground">
              Sideways <strong>{opp.probSidewaysPct.toFixed(1)}%</strong>
            </span>
          </div>
          <span className="text-muted-foreground">
            Calibration: {opp.calibrationStatus} · Horizon: {opp.expectedTimeHorizon}
          </span>
        </div>
        <div
          aria-hidden="true"
          className="flex h-1.5 w-full overflow-hidden rounded-sm bg-secondary"
        >
          <div
            className="bg-emerald-500/80"
            style={{ width: `${opp.probUpPct}%` }}
          />
          <div
            className="bg-red-500/80"
            style={{ width: `${opp.probDownPct}%` }}
          />
          <div
            className="bg-slate-500/60"
            style={{ width: `${opp.probSidewaysPct}%` }}
          />
        </div>
      </div>

      {/* Execution Levels Strip */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-y border-border/60 py-2.5 font-mono text-xs tabular-nums sm:grid-cols-5">
        <div>
          <div className="text-[11px] text-muted-foreground">Entry Range</div>
          <div className="mt-0.5 font-semibold text-foreground">
            ₹{opp.entryRange.low.toFixed(2)}–{opp.entryRange.high.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Stop-Loss</div>
          <div className="mt-0.5 font-semibold text-red-400">
            ₹{opp.stopLoss.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Target 1</div>
          <div className="mt-0.5 font-semibold text-emerald-400">
            ₹{opp.target1.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Target 2</div>
          <div className="mt-0.5 font-semibold text-emerald-400">
            ₹{opp.target2.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Target 3</div>
          <div className="mt-0.5 font-semibold text-foreground">
            {opp.target3 !== null ? `₹${opp.target3.toFixed(2)}` : "N/A (T2 exit)"}
          </div>
        </div>
      </div>

      {/* Technical, Volume, VWAP, Catalyst, Context & Timestamps */}
      <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs md:grid-cols-2">
        <div>
          <span className="text-muted-foreground">Technical Setup: </span>
          <span className="text-foreground">{opp.technicalSetup}</span>
        </div>
        <div>
          <span className="text-muted-foreground">Detected Pattern: </span>
          <span className="text-foreground">{opp.detectedPattern}</span>
        </div>
        <div>
          <span className="text-muted-foreground">VWAP Position: </span>
          <span className="font-mono tabular-nums text-foreground">{opp.vwapPosition}</span>
        </div>
        <div>
          <span className="text-muted-foreground">Volume Confirmation: </span>
          <span className="font-mono tabular-nums text-foreground">{opp.volumeConfirmation}</span>
        </div>
        <div>
          <span className="text-muted-foreground">Market &amp; Sector: </span>
          <span className="text-foreground">{opp.marketAndSectorContext}</span>
        </div>
        <div>
          <span className="text-muted-foreground">Catalyst / News: </span>
          <span className="text-foreground">{opp.catalystNews}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-muted-foreground">
        <span>Data: {opp.dataFreshness.label}</span>
        <span aria-hidden="true">·</span>
        <span>
          Sample: <strong className={opp.sampleLabel === "CALIBRATED" ? "text-emerald-400" : "text-amber-300"}>{opp.sampleLabel}</strong> (N={opp.sampleSize})
        </span>
        {opp.tradeQuality && (
          <>
            <span aria-hidden="true">·</span>
            <span className={opp.tradeQuality.expectedValueR >= 0 ? "text-emerald-400" : "text-red-400"}>
              EV {opp.tradeQuality.expectedValueR >= 0 ? "+" : ""}{opp.tradeQuality.expectedValueR.toFixed(2)}R
              {" "}({opp.tradeQuality.isHighQualityTrade ? "High Quality" : opp.tradeQuality.isHighDirectionalProbability ? "High Prob / Low EV" : "Watch"})
            </span>
          </>
        )}
        {opp.appliedRegime && (
          <>
            <span aria-hidden="true">·</span>
            <span>Regime: {opp.appliedRegime.replace(/_/g, " ")}</span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span>Predicted {formatIstTime(opp.predictionTimestamp)} IST</span>
        <span aria-hidden="true">·</span>
        <span>Expires {formatIstTime(opp.setupExpiry)} IST</span>
      </div>
      {opp.regimeAdjustmentNote && (
        <div className="text-[11px] text-muted-foreground">
          Regime Policy: <span className="text-foreground">{opp.regimeAdjustmentNote}</span>
        </div>
      )}

      {/* Supporting vs Opposing Evidence */}
      <div className="grid grid-cols-1 gap-4 border-t border-border/60 pt-2.5 text-xs md:grid-cols-2">
        <div>
          <div className="font-semibold text-emerald-400">Reasons Supporting</div>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {opp.reasonsSupporting.map((reason, i) => (
              <li key={i} className="leading-snug">
                • {reason}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="font-semibold text-amber-400">Reasons Against / Risks</div>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {opp.reasonsAgainst.map((reason, i) => (
              <li key={i} className="leading-snug">
                • {reason}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Footer Actions & Transparent 20-Factor / 12-Penalty Audit Disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
        <button
          type="button"
          aria-expanded={showBreakdown}
          onClick={() => setShowBreakdown((prev) => !prev)}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
        >
          Ranking Breakdown (Raw {opp.rankingBreakdown.rawFactorScore} − Penalty{" "}
          {opp.rankingBreakdown.totalPenalty} = {opp.rankingBreakdown.finalScore})
          {showBreakdown ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to={`/stock/${encodeURIComponent(opp.symbol)}`}
            className="rounded-md border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/80 whitespace-nowrap shrink-0"
          >
            Full Analysis
          </Link>
          {opp.sourceSignal && onSelectForPlanner && (
            <button
              type="button"
              onClick={() => onSelectForPlanner(opp.sourceSignal!)}
              className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary whitespace-nowrap shrink-0"
            >
              Load in Planner
            </button>
          )}
          {opp.sourceSignal && opp.executable && onLogPaperTrade && (
            <button
              type="button"
              onClick={() => onLogPaperTrade(opp.sourceSignal!)}
              className="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 whitespace-nowrap shrink-0"
            >
              Log Paper {opp.direction}
            </button>
          )}
        </div>
      </div>

      {showBreakdown && (
        <div className="space-y-2 border-t border-border/60 pt-2.5 text-[11px]">
          <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
            {opp.rankingBreakdown.factors.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between border-b border-border/40 py-0.5"
              >
                <span className="truncate pr-2 text-muted-foreground">{f.label}</span>
                <span className="font-mono tabular-nums text-foreground shrink-0">
                  {f.points}/{f.maxPoints}
                </span>
              </div>
            ))}
          </div>
          {opp.rankingBreakdown.penalties.length > 0 && (
            <div className="space-y-0.5 pt-1 text-amber-300">
              <div className="font-semibold">Penalties Deducted:</div>
              {opp.rankingBreakdown.penalties.map((p) => (
                <div key={p.code} className="font-mono tabular-nums">
                  −{p.deduction} · {p.label}: {p.detail}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export default function TopIntradayOpportunitiesPanel({
  data,
  isLoading = false,
  priceRange,
  onRefresh,
  onSelectForPlanner,
  onLogPaperTrade,
}: TopIntradayOpportunitiesPanelProps) {
  const [showDisqualified, setShowDisqualified] = useState(false);

  return (
    <section
      aria-label="Top Intraday Opportunities"
      className="space-y-3 rounded-lg border border-border bg-card/60 p-4"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h2 className="text-sm font-bold tracking-wide text-foreground">
              TOP INTRADAY OPPORTUNITIES
            </h2>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {data ? `${data.qualifiedCount} / ${data.maxSlots} qualified` : "Evaluating"}
            </span>
            {priceRange && (
              <>
                <span aria-hidden="true" className="text-muted-foreground">·</span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  ₹{priceRange.minPrice}–₹{priceRange.maxPrice}
                </span>
              </>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            20-factor quantitative ranking with 12 penalty gates · Dynamically updated from broad NSE scanner · Never forced when setups do not qualify
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {data && data.disqualifiedSummary.length > 0 && (
            <button
              type="button"
              aria-expanded={showDisqualified}
              onClick={() => setShowDisqualified((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
            >
              Near-Misses ({data.disqualifiedSummary.length})
              {showDisqualified ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary/80 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              Re-Evaluate
            </button>
          )}
        </div>
      </div>

      {/* Loading State */}
      {isLoading && !data && (
        <div className="py-6 text-center text-xs text-muted-foreground">
          Ranking validated NSE intraday opportunities across 20 quantitative factors...
        </div>
      )}

      {/* Strict Honest Empty State (NEVER manufacture opportunities) */}
      {data && !data.hasOpportunities && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-5 text-center space-y-1.5">
          <div className="font-mono text-sm font-bold tracking-wide text-amber-300">
            {data.emptyMessage ?? "NO HIGH-QUALITY TRADE SETUP CURRENTLY AVAILABLE."}
          </div>
          <p className="mx-auto max-w-2xl text-xs text-muted-foreground">
            Evaluated {data.evaluatedCount} NSE stocks in the selected band across 20 ranking factors and 12 penalty gates. PredictWise will not manufacture or force recommendations when structural risk/reward, confirmation, or liquidity standards are unmet.
          </p>
        </div>
      )}

      {/* Qualified Opportunities List (Max 6–7) */}
      {data && data.opportunities.length > 0 && (
        <div className="grid grid-cols-1 gap-4">
          {data.opportunities.map((opp) => (
            <OpportunityCard
              key={opp.id}
              opp={opp}
              onSelectForPlanner={onSelectForPlanner}
              onLogPaperTrade={onLogPaperTrade}
            />
          ))}
        </div>
      )}

      {/* Disqualified Near-Misses Audit Table */}
      {showDisqualified && data && data.disqualifiedSummary.length > 0 && (
        <div className="border-t border-border/60 pt-3">
          <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
            Top Disqualified Candidates (Why They Did Not Make Top 6–7)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full table-fixed text-left text-xs">
              <thead>
                <tr className="border-b border-border/60 text-[11px] font-medium text-muted-foreground">
                  <th className="w-56 py-1.5 pr-4">Symbol</th>
                  <th className="w-28 py-1.5 pr-6 text-right">Rank Score</th>
                  <th className="py-1.5">Primary Disqualification / Penalty Blocker</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {data.disqualifiedSummary.map((d) => (
                  <tr key={d.symbol}>
                    <td className="truncate py-1.5 pr-4 font-medium text-foreground">
                      <Link
                        to={`/stock/${encodeURIComponent(d.symbol)}`}
                        className="font-mono hover:underline"
                      >
                        {d.symbol}
                      </Link>
                      <span className="ml-1.5 text-[11px] text-muted-foreground">
                        {d.stockName}
                      </span>
                    </td>
                    <td className="py-1.5 pr-6 text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                      {d.score}/100
                    </td>
                    <td className="py-1.5 text-[11px] text-amber-300/90">
                      {d.primaryBlocker}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
