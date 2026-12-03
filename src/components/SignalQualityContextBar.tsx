import { Activity, Calendar, ShieldAlert, TrendingUp } from "lucide-react";
import type {
  EventCalendarAssessment,
  RegimeAssessment,
  RelativeStrengthResult,
  TimeOfDayRvolResult,
} from "@/lib/signalQualityEngine";
import type { FnoCashSpilloverReport } from "@/lib/phase5Engine";

interface SignalQualityContextBarProps {
  regime?: RegimeAssessment | null;
  eventCalendar?: EventCalendarAssessment | null;
  fnoSpillover?: FnoCashSpilloverReport | null;
  todRvol?: TimeOfDayRvolResult | null;
  relativeStrength?: RelativeStrengthResult | null;
  compact?: boolean;
}

function regimeTextClass(regime: RegimeAssessment["regime"]): string {
  switch (regime) {
    case "TRENDING_BULL":
      return "text-emerald-400";
    case "TRENDING_BEAR":
      return "text-red-400";
    case "HIGH_VOLATILITY_RISK_OFF":
      return "text-red-400";
    case "RANGE_BOUND":
      return "text-amber-300";
    default:
      return "text-muted-foreground";
  }
}

function eventTextClass(level: EventCalendarAssessment["riskLevel"]): string {
  switch (level) {
    case "HIGH_EVENT_RISK":
      return "text-red-400";
    case "EXPIRY_VOLATILITY":
      return "text-amber-300";
    default:
      return "text-emerald-400";
  }
}

export default function SignalQualityContextBar({
  regime,
  eventCalendar,
  fnoSpillover,
  todRvol,
  relativeStrength,
  compact = false,
}: SignalQualityContextBarProps) {
  if (!regime && !eventCalendar && !fnoSpillover && !todRvol && !relativeStrength) {
    return null;
  }

  const hasStockMetrics = Boolean(todRvol || relativeStrength);

  return (
    <section
      aria-label="Signal Quality Context"
      className="rounded-lg border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Activity className="h-3.5 w-3.5 text-primary" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
            Signal Quality Context
          </h3>
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          Regime (VIX · Breadth · ADX) · Event Calendar · F&amp;O Spillover to Cash Equities Only
        </p>
      </div>

      <div
        className={`grid grid-cols-1 divide-y divide-border md:divide-x md:divide-y-0 ${
          hasStockMetrics ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3"
        }`}
      >
        {/* 1. Multi-Factor Regime Engine */}
        {regime && (
          <div className={compact ? "p-3" : "p-4"}>
            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="font-medium uppercase tracking-wide">Market Regime Engine</span>
              <span className={`font-mono font-semibold ${regimeTextClass(regime.regime)}`}>
                {regime.regime.replace(/_/g, " ")}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs tabular-nums text-foreground">
              <span>
                VIX <strong>{regime.vixLevel !== null ? regime.vixLevel.toFixed(2) : "N/A"}</strong>
              </span>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span>
                Breadth{" "}
                <strong>
                  {regime.breadthPct !== null ? `${regime.breadthPct.toFixed(0)}% Adv` : "N/A"}
                </strong>
              </span>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span>
                Nifty ADX{" "}
                <strong>
                  {regime.niftyAdx14 !== null ? regime.niftyAdx14.toFixed(1) : "N/A"}
                </strong>
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              {regime.strategyGuidance}
            </p>
            <div className="mt-1.5 font-mono text-[10px] text-muted-foreground">
              Permitted sides:{" "}
              <span className="text-foreground">
                {regime.allowedDirections.length > 0
                  ? regime.allowedDirections.join(" / ")
                  : "NONE (Risk-Off Block)"}
              </span>
            </div>
          </div>
        )}

        {/* 2. Indian Market Event Calendar */}
        {eventCalendar && (
          <div className={compact ? "p-3" : "p-4"}>
            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1 font-medium uppercase tracking-wide">
                <Calendar className="h-3 w-3" />
                Event Calendar
              </span>
              <span className={`font-mono font-semibold ${eventTextClass(eventCalendar.riskLevel)}`}>
                {eventCalendar.riskLevel.replace(/_/g, " ")}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs tabular-nums text-foreground">
              <span>
                Next Expiry <strong>{eventCalendar.nextExpiryDateIst}</strong>
                {eventCalendar.isExpiryDay
                  ? " (TODAY)"
                  : ` (${eventCalendar.daysToWeeklyExpiry}d)`}
              </span>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span>
                RBI MPC{" "}
                <strong className={eventCalendar.rbiPolicyWindowActive ? "text-red-400" : "text-foreground"}>
                  {eventCalendar.rbiPolicyWindowActive ? "ACTIVE" : "Clear"}
                </strong>
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              {eventCalendar.summary}
            </p>
            {eventCalendar.symbolResultsDetected && (
              <p className="mt-1 font-mono text-[10px] text-red-400">
                Verified results/earnings headline active — entries blocked.
              </p>
            )}
          </div>
        )}

        {/* 3. Stock-Level TOD-RVOL & Relative Strength */}
        {hasStockMetrics && (
          <div className={compact ? "p-3" : "p-4"}>
            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1 font-medium uppercase tracking-wide">
                <TrendingUp className="h-3 w-3" />
                TOD-RVOL &amp; Relative Strength
              </span>
              {relativeStrength && (
                <span
                  className={`font-mono font-semibold ${
                    relativeStrength.status === "OUTPERFORMING"
                      ? "text-emerald-400"
                      : relativeStrength.status === "UNDERPERFORMING"
                        ? "text-red-400"
                        : "text-muted-foreground"
                  }`}
                >
                  {relativeStrength.status}
                </span>
              )}
            </div>
            <div className="mt-2 space-y-1 font-mono text-xs tabular-nums text-foreground">
              <div>
                TOD-RVOL{" "}
                <strong>
                  {todRvol?.todRvol !== null && todRvol?.todRvol !== undefined
                    ? `${todRvol.todRvol.toFixed(2)}x`
                    : "Unavailable"}
                </strong>{" "}
                <span className="text-[11px] text-muted-foreground">
                  {todRvol?.basis === "TIME_OF_DAY"
                    ? `(${todRvol.slotLabelIst} · ${todRvol.priorSessionsSampled}d slot avg)`
                    : todRvol?.basis === "ROLLING_FALLBACK"
                      ? "(20-bar rolling fallback)"
                      : "(no baseline)"}
                </span>
              </div>
              {relativeStrength && (
                <div className="text-[11px]">
                  vs Nifty{" "}
                  <strong
                    className={
                      (relativeStrength.vsNiftyPct ?? 0) >= 0
                        ? "text-emerald-400"
                        : "text-red-400"
                    }
                  >
                    {relativeStrength.vsNiftyPct !== null
                      ? `${relativeStrength.vsNiftyPct >= 0 ? "+" : ""}${relativeStrength.vsNiftyPct.toFixed(2)}%`
                      : "N/A"}
                  </strong>
                  <span className="mx-1.5 text-muted-foreground">·</span>
                  vs {relativeStrength.sectorName}{" "}
                  <strong
                    className={
                      relativeStrength.vsSectorPct === null
                        ? "text-muted-foreground"
                        : relativeStrength.vsSectorPct >= 0
                          ? "text-emerald-400"
                          : "text-red-400"
                    }
                  >
                    {relativeStrength.vsSectorPct !== null
                      ? `${relativeStrength.vsSectorPct >= 0 ? "+" : ""}${relativeStrength.vsSectorPct.toFixed(2)}%`
                      : "Unavailable"}
                  </strong>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4. F&O Spillover Impact on Intraday Cash Stocks (No F&O Trade Analysis) */}
        <div className={compact ? "p-3" : "p-4"}>
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-medium uppercase tracking-wide">
              <ShieldAlert className="h-3 w-3" />
              F&amp;O Spillover (Cash Impact Only)
            </span>
            <span
              className={`font-mono font-semibold ${
                fnoSpillover?.impactLevel === "HIGH"
                  ? "text-red-400"
                  : fnoSpillover?.impactLevel === "MEDIUM"
                    ? "text-amber-300"
                    : "text-emerald-400"
              }`}
            >
              {fnoSpillover?.hasMaterialFnoImpact ? `${fnoSpillover.impactLevel} IMPACT` : "CLEAR"}
            </span>
          </div>
          {fnoSpillover?.hasMaterialFnoImpact ? (
            <div className="mt-2 space-y-1 text-[11px]">
              <div className="font-medium text-foreground">{fnoSpillover.alerts[0]?.title}</div>
              <p className="leading-relaxed text-muted-foreground">
                {fnoSpillover.alerts[0]?.cashStockImpact}
              </p>
              {fnoSpillover.affectedSymbols.length > 0 && (
                <div className="font-mono text-[10px] text-amber-300">
                  Cash stocks flagged: {fnoSpillover.affectedSymbols.join(", ")}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-2 space-y-1">
              <div className="font-mono text-xs text-muted-foreground">
                No F&amp;O ban, expiry pinning, or SEBI F&amp;O spillover detected
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Cash-equity signals only (no F&amp;O trade analysis). Only material F&amp;O updates that can move intraday stocks are surfaced here.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
