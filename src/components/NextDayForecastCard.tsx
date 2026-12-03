import {
  CalendarClock,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  Target,
  ShieldCheck,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";
import type { NextDayForecastResult, NextDayTradePlan } from "@/lib/nextDayAndTechnicalEngine";

interface NextDayForecastCardProps {
  forecast: NextDayForecastResult | null;
  isLoading: boolean;
  onLoadPlanInRiskPlanner?: (plan: NextDayTradePlan, symbol: string, name: string, sector: string) => void;
}

export default function NextDayForecastCard({
  forecast,
  isLoading,
  onLoadPlanInRiskPlanner,
}: NextDayForecastCardProps) {
  if (isLoading && !forecast) {
    return (
      <section className="rounded-lg border border-border bg-card p-5">
        <div className="h-5 w-72 animate-pulse rounded bg-muted/60" />
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-md bg-muted/40" />
          ))}
        </div>
      </section>
    );
  }

  if (!forecast) return null;

  const isClosedMode = !forecast.isMarketOpenNow;
  const dirTone =
    forecast.direction === "BULLISH"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
      : forecast.direction === "BEARISH"
        ? "border-red-500/40 bg-red-500/15 text-red-300"
        : "border-amber-500/40 bg-amber-500/15 text-amber-300";

  return (
    <section
      aria-label="Next Trading Day Forecast"
      className={`rounded-lg border p-5 space-y-4 ${
        isClosedMode ? "border-primary/40 bg-card" : "border-border bg-card"
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">
              Next Trading Day Forecast — {forecast.nextTradingDateIst} (NSE Session)
            </h2>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                isClosedMode
                  ? "border-primary/40 bg-primary/15 text-primary"
                  : "border-border bg-muted/50 text-muted-foreground"
              }`}
            >
              {isClosedMode ? "MARKET CLOSED · NEXT-DAY MODE ACTIVE" : "NEXT-DAY PREVIEW"}
            </span>
            <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
              EXPERIMENTAL
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {forecast.sessionLabel} · Derived from verified Daily OHLCV, Wilder ATR(14), EMA 9/20/50, RSI(14), MACD, and Next-Day CPR/Pivots — zero synthetic prices.
          </p>
        </div>

        {forecast.status === "READY" && (
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 font-mono text-xs font-bold ${dirTone}`}>
              {forecast.direction === "BULLISH" ? (
                <TrendingUp className="h-3.5 w-3.5" />
              ) : forecast.direction === "BEARISH" ? (
                <TrendingDown className="h-3.5 w-3.5" />
              ) : (
                <Minus className="h-3.5 w-3.5" />
              )}
              {forecast.direction} · {forecast.probabilityPct.toFixed(1)}%
            </span>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              Conf {forecast.confidenceScore}/100
            </span>
          </div>
        )}
      </div>

      {forecast.status === "INSUFFICIENT_DATA" ? (
        <div className="flex items-center gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{forecast.blockedReason}</span>
        </div>
      ) : (
        <>
          {/* Core Projected Ranges */}
          <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums lg:grid-cols-5">
            <div className="rounded-md border border-border bg-background/60 p-3">
              <div className="font-sans text-[10px] text-muted-foreground">Latest Verified Close</div>
              <div className="mt-1 text-base font-bold text-foreground">₹{forecast.baseClosePrice.toFixed(2)}</div>
              <div className="mt-0.5 text-[10px] text-muted-foreground">
                Daily ATR(14): ₹{forecast.dailyAtr14?.toFixed(2) ?? "—"}
              </div>
            </div>
            <div className="rounded-md border border-border bg-background/60 p-3">
              <div className="font-sans text-[10px] text-muted-foreground">Projected Open Zone</div>
              <div className="mt-1 text-sm font-bold text-foreground">
                ₹{forecast.projectedOpenLow.toFixed(2)} – ₹{forecast.projectedOpenHigh.toFixed(2)}
              </div>
              <div className="mt-0.5 text-[10px] text-muted-foreground">09:15 IST Pre-Open</div>
            </div>
            <div className="rounded-md border border-border bg-background/60 p-3">
              <div className="font-sans text-[10px] text-muted-foreground">Projected Close Target</div>
              <div className="mt-1 text-base font-bold text-primary">
                ₹{forecast.projectedCloseTarget.toFixed(2)}
              </div>
              <div className="mt-0.5 text-[10px] text-muted-foreground">
                {(((forecast.projectedCloseTarget - forecast.baseClosePrice) / Math.max(1, forecast.baseClosePrice)) * 100).toFixed(2)}% vs close
              </div>
            </div>
            <div className="rounded-md border border-border bg-background/60 p-3">
              <div className="font-sans text-[10px] text-muted-foreground">Expected Session Range</div>
              <div className="mt-1 text-sm font-bold text-foreground">
                ₹{forecast.expectedDayLow.toFixed(2)} – ₹{forecast.expectedDayHigh.toFixed(2)}
              </div>
              <div className="mt-0.5 text-[10px] text-muted-foreground">±0.95x Daily ATR Band</div>
            </div>
            {forecast.pivots && (
              <div className="rounded-md border border-border bg-background/60 p-3">
                <div className="font-sans text-[10px] text-muted-foreground">Next-Day CPR Width</div>
                <div className="mt-1 text-sm font-bold text-foreground">
                  {forecast.pivots.cprWidthPct.toFixed(2)}%{" "}
                  <span className="text-[10px] text-primary">
                    ({forecast.pivots.cprType.replace(/_/g, " ")})
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] text-muted-foreground">
                  BC ₹{forecast.pivots.bc} · PP ₹{forecast.pivots.pp} · TC ₹{forecast.pivots.tc}
                </div>
              </div>
            )}
          </div>

          {/* Next-Day Session Trajectory Checkpoints */}
          {forecast.projectedCheckpoints.length > 0 && (
            <div className="rounded-md border border-border bg-background/50 p-3">
              <div className="mb-2 text-[11px] font-semibold text-foreground">
                Projected Next-Session Trajectory ({forecast.nextTradingDateIst} IST)
              </div>
              <div className="grid grid-cols-2 gap-2.5 font-mono text-xs tabular-nums sm:grid-cols-4">
                {forecast.projectedCheckpoints.map((pt) => (
                  <div key={pt.slotIst} className="rounded border border-border/70 bg-card p-2.5">
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span className="font-semibold text-primary">{pt.slotIst} IST</span>
                      <span className="font-sans">{pt.label}</span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-foreground">₹{pt.projectedPrice.toFixed(2)}</div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      Band: ₹{pt.rangeLow.toFixed(1)}–₹{pt.rangeHigh.toFixed(1)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actionable Next-Day Conditional Breakout / Breakdown Plans */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {forecast.bullishPlan && (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                    <ArrowUpRight className="h-4 w-4" />
                    Next-Day Bullish Breakout Plan (1.75R)
                  </span>
                  {onLoadPlanInRiskPlanner && (
                    <button
                      type="button"
                      onClick={() =>
                        onLoadPlanInRiskPlanner(
                          forecast.bullishPlan!,
                          forecast.symbol,
                          forecast.name,
                          forecast.sector
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <Target className="h-3 w-3" />
                      Size Plan
                    </button>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2 font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="text-muted-foreground">Trigger &gt;</div>
                    <div className="font-semibold text-foreground">₹{forecast.bullishPlan.triggerPrice.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Stop-Loss</div>
                    <div className="font-semibold text-red-400">₹{forecast.bullishPlan.stopLoss.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Target 1</div>
                    <div className="font-semibold text-emerald-400">₹{forecast.bullishPlan.target1.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Target 2</div>
                    <div className="font-semibold text-emerald-300">₹{forecast.bullishPlan.target2.toFixed(2)}</div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">{forecast.bullishPlan.condition}</p>
              </div>
            )}

            {forecast.bearishPlan && (
              <div className="rounded-md border border-red-500/30 bg-red-500/5 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-red-400">
                    <ArrowDownRight className="h-4 w-4" />
                    Next-Day Bearish Breakdown Plan (1.75R)
                  </span>
                  {onLoadPlanInRiskPlanner && (
                    <button
                      type="button"
                      onClick={() =>
                        onLoadPlanInRiskPlanner(
                          forecast.bearishPlan!,
                          forecast.symbol,
                          forecast.name,
                          forecast.sector
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[11px] font-medium text-red-300 hover:bg-red-500/25"
                    >
                      <Target className="h-3 w-3" />
                      Size Plan
                    </button>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2 font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="text-muted-foreground">Trigger &lt;</div>
                    <div className="font-semibold text-foreground">₹{forecast.bearishPlan.triggerPrice.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Stop-Loss</div>
                    <div className="font-semibold text-red-400">₹{forecast.bearishPlan.stopLoss.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Target 1</div>
                    <div className="font-semibold text-emerald-400">₹{forecast.bearishPlan.target1.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Target 2</div>
                    <div className="font-semibold text-emerald-300">₹{forecast.bearishPlan.target2.toFixed(2)}</div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">{forecast.bearishPlan.condition}</p>
              </div>
            )}
          </div>

          {/* Evidence & Overnight Risk Disclosure */}
          <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 text-[11px] md:grid-cols-2">
            <div className="space-y-1">
              <div className="flex items-center gap-1 font-semibold text-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Supporting Technical Factors
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                {forecast.supportingEvidence.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1 font-semibold text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                Overnight &amp; Opening Gap Risks
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                {forecast.riskFactors.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
