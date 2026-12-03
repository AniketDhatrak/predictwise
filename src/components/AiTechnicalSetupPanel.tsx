import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  Layers,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type {
  AiTechnicalSetupAndPredictionOutput,
  DetectedChartPattern,
  PatternStage,
  PredictiveChartAnalysis,
} from "@/lib/aiTechnicalSetupEngine";

interface AiTechnicalSetupPanelProps {
  data: AiTechnicalSetupAndPredictionOutput | null;
  isLoading: boolean;
  timeframe: "5m" | "15m" | "1d";
  onTimeframeChange?: (tf: "5m" | "15m" | "1d") => void;
  onRefresh?: () => void;
  onLoadPlanInRiskPlanner?: (
    plan: NonNullable<PredictiveChartAnalysis["suggestedTradePlan"]>,
    symbol: string,
    stockName: string,
    sector: string,
    condition: string
  ) => void;
}

function fmtInr(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "N/A";
  return `₹${v.toFixed(2)}`;
}

function fmtTimeIst(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

function stageTextClass(stage: PatternStage): string {
  if (stage === "CONFIRMED") return "text-emerald-400";
  if (stage === "FORMING") return "text-amber-300";
  if (stage === "FAILED") return "text-red-400";
  return "text-muted-foreground";
}

function biasTextClass(bias: "BULLISH" | "BEARISH" | "NEUTRAL"): string {
  if (bias === "BULLISH") return "text-emerald-400";
  if (bias === "BEARISH") return "text-red-400";
  return "text-muted-foreground";
}

function outcomeTone(
  outcome: PredictiveChartAnalysis["directionalOutcome"]
): string {
  if (outcome === "BULLISH" || outcome === "BREAKOUT") return "text-emerald-400";
  if (outcome === "BEARISH" || outcome === "BREAKDOWN") return "text-red-400";
  if (outcome === "POSSIBLE_REVERSAL") return "text-amber-300";
  return "text-foreground";
}

function PatternItem({ pattern }: { pattern: DetectedChartPattern }) {
  const [expanded, setExpanded] = useState(pattern.stage === "CONFIRMED");

  return (
    <div className="border-t border-border/60 py-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            <span className="font-semibold text-foreground">
              {pattern.patternName}
            </span>
            <span aria-hidden className="text-border">·</span>
            <span className={`font-mono text-[11px] font-bold ${stageTextClass(pattern.stage)}`}>
              {pattern.stage}
            </span>
            <span aria-hidden className="text-border">·</span>
            <span className={`font-mono text-[11px] font-semibold ${biasTextClass(pattern.bias)}`}>
              {pattern.bias}
            </span>
            <span aria-hidden className="text-border">·</span>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {pattern.volumeConfirmed ? "Volume Confirmed" : "Volume Unconfirmed"}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {pattern.expectedOutcome}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3 font-mono text-xs tabular-nums">
          <div className="text-right">
            <div className="text-[10px] text-muted-foreground">Outcome Prob</div>
            <div className="font-bold text-foreground">
              {pattern.outcomeProbabilityPct}%
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="whitespace-nowrap rounded border border-border bg-background px-2 py-1 font-sans text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            {expanded ? "Hide Details" : "Inspect Levels"}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 space-y-2.5 border-t border-border/40 pt-2.5 text-xs">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-[11px] tabular-nums sm:grid-cols-4">
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Breakout Level</div>
              <div className="font-semibold text-emerald-400">
                {fmtInr(pattern.breakoutLevel)}
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Breakdown Level</div>
              <div className="font-semibold text-red-400">
                {fmtInr(pattern.breakdownLevel)}
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Invalidation</div>
              <div className="font-semibold text-amber-300">
                {fmtInr(pattern.invalidationLevel)}
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Target Zone</div>
              <div className="font-semibold text-foreground">
                {fmtInr(pattern.targetZone.low)} – {fmtInr(pattern.targetZone.high)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2">
            <div>
              <span className="font-medium text-muted-foreground">Confirmation Rule: </span>
              <span className="text-foreground">{pattern.confirmationConditions}</span>
            </div>
            <div className="font-mono tabular-nums">
              <span className="font-sans font-medium text-muted-foreground">Detected: </span>
              <span className="text-foreground">{fmtTimeIst(pattern.detectionTime)} IST</span>
              <span className="mx-1.5 text-border">·</span>
              <span className="font-sans text-muted-foreground">{pattern.historicalReliability.label}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums text-muted-foreground">
            {pattern.relevantPriceLevels.map((lvl) => (
              <span key={`${pattern.id}-${lvl.label}`}>
                {lvl.label}: <strong className="text-foreground">{fmtInr(lvl.price)}</strong>
              </span>
            ))}
            <span>Volume: {pattern.volumeEvidence}</span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
                Supporting Evidence
              </div>
              <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                {pattern.supportingEvidence.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                Conflicting / Pending Evidence
              </div>
              <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                {pattern.conflictingEvidence.length > 0 ? (
                  pattern.conflictingEvidence.map((item, i) => <li key={i}>• {item}</li>)
                ) : (
                  <li>• All confirmation rules satisfied on closed candle.</li>
                )}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AiTechnicalSetupPanel({
  data,
  isLoading,
  timeframe,
  onTimeframeChange,
  onRefresh,
  onLoadPlanInRiskPlanner,
}: AiTechnicalSetupPanelProps) {
  const [stageFilter, setStageFilter] = useState<"ALL" | "CONFIRMED" | "FORMING">("ALL");

  const setup = data?.technicalSetup ?? null;
  const pred = data?.predictiveAnalysis ?? null;

  const filteredPatterns = useMemo(() => {
    if (!setup) return [];
    if (stageFilter === "ALL") return setup.patterns;
    return setup.patterns.filter((p) => p.stage === stageFilter);
  }, [setup, stageFilter]);

  if (isLoading && !data) {
    return (
      <section
        aria-label="AI Technical Setup and Predictive Chart Analysis"
        className="rounded-lg border border-border bg-card p-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-tight text-foreground">
            AI TECHNICAL SETUP &amp; PREDICTIVE CHART ANALYSIS
          </h2>
          <span className="font-mono text-xs text-muted-foreground">Analyzing OHLCV...</span>
        </div>
        <div className="mt-4 h-36 animate-pulse rounded bg-muted/40" />
      </section>
    );
  }

  if (!setup || !pred) {
    return null;
  }

  const ind = setup.indicators;
  const trend = setup.trend;

  return (
    <div className="space-y-6">
      {/* ================================================================= */}
      {/* PHASE 3 — AI TECHNICAL SETUP (EVERY STOCK)                        */}
      {/* ================================================================= */}
      <section
        aria-label="AI Technical Setup"
        className="rounded-lg border border-border bg-card p-4 space-y-5"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-sm font-bold tracking-wide text-foreground">
                AI TECHNICAL SETUP
              </h2>
              <span aria-hidden className="text-border">·</span>
              <span className="font-mono text-xs font-semibold text-foreground">
                {setup.symbol}
              </span>
              <span aria-hidden className="text-border">·</span>
              <span className="font-mono text-xs text-muted-foreground">
                {setup.timeframe.toUpperCase()} Closed Candles
              </span>
              <span aria-hidden className="text-border">·</span>
              <span
                className={`font-mono text-[11px] font-medium ${
                  setup.dataQuality === "VERIFIED_OHLCV"
                    ? "text-emerald-400"
                    : "text-amber-300"
                }`}
              >
                {setup.dataQuality.replace(/_/g, " ")}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {setup.dataFreshness} · Validated bars: {ind.candleValidation.validCount}
              {ind.candleValidation.duplicatesRemoved > 0
                ? ` (${ind.candleValidation.duplicatesRemoved} duplicates removed)`
                : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onTimeframeChange && (
              <div className="flex items-center gap-0.5 rounded border border-border bg-background p-0.5">
                {(["5m", "15m", "1d"] as const).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => onTimeframeChange(tf)}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                      timeframe === tf
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tf.toUpperCase()}
                  </button>
                ))}
              </div>
            )}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isLoading}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/80 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
                Re-Analyze
              </button>
            )}
          </div>
        </div>

        {/* 1. CURRENT TREND & MARKET STRUCTURE */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Compass className="h-3.5 w-3.5 text-primary" />
            1. Current Trend &amp; Price Structure
          </div>

          <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums sm:grid-cols-3 lg:grid-cols-6">
            <div className="border-l-2 border-border pl-2.5">
              <div className="font-sans text-[10px] text-muted-foreground">Overall Intraday</div>
              <div
                className={`mt-0.5 font-bold ${
                  trend.overallIntradayTrend === "BULLISH"
                    ? "text-emerald-400"
                    : trend.overallIntradayTrend === "BEARISH"
                      ? "text-red-400"
                      : "text-amber-300"
                }`}
              >
                {trend.overallIntradayTrend.replace("_", " ")}
              </div>
            </div>

            <div className="border-l-2 border-border pl-2.5">
              <div className="font-sans text-[10px] text-muted-foreground">Short-Term (EMA9/20)</div>
              <div
                className={`mt-0.5 font-bold ${
                  trend.shortTermTrend === "BULLISH"
                    ? "text-emerald-400"
                    : trend.shortTermTrend === "BEARISH"
                      ? "text-red-400"
                      : "text-muted-foreground"
                }`}
              >
                {trend.shortTermTrend}
              </div>
            </div>

            <div className="border-l-2 border-border pl-2.5">
              <div className="font-sans text-[10px] text-muted-foreground">Trend Strength</div>
              <div className="mt-0.5 font-bold text-foreground">
                {trend.trendStrength}/100 · {trend.trendStrengthLabel}
              </div>
            </div>

            <div className="border-l-2 border-border pl-2.5">
              <div className="font-sans text-[10px] text-muted-foreground">Swing Structure</div>
              <div className="mt-0.5 font-semibold text-foreground">
                {trend.higherHighsHigherLows
                  ? "HH / HL (Bullish)"
                  : trend.lowerHighsLowerLows
                    ? "LH / LL (Bearish)"
                    : trend.swingSequence}
              </div>
            </div>

            <div className="border-l-2 border-border pl-2.5">
              <div className="font-sans text-[10px] text-muted-foreground">Consolidation / Range</div>
              <div className="mt-0.5 font-semibold text-foreground">
                {trend.isRangeBound
                  ? "Range-Bound"
                  : trend.isConsolidating
                    ? "Consolidating"
                    : "Directional"}
              </div>
            </div>

            <div className="border-l-2 border-border pl-2.5">
              <div className="font-sans text-[10px] text-muted-foreground">Exhaustion / Reversal</div>
              <div
                className={`mt-0.5 font-semibold ${
                  trend.trendExhaustion.detected || trend.possibleReversal.detected
                    ? "text-amber-300"
                    : "text-muted-foreground"
                }`}
              >
                {trend.possibleReversal.detected
                  ? trend.possibleReversal.direction?.replace("_", " ")
                  : trend.trendExhaustion.detected
                    ? "Exhaustion Risk"
                    : "None Active"}
              </div>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">{trend.summary}</p>

          {(trend.trendExhaustion.detected || trend.possibleReversal.detected) && (
            <div className="flex flex-col gap-1 rounded border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
              {trend.trendExhaustion.reason && (
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{trend.trendExhaustion.reason}</span>
                </div>
              )}
              {trend.possibleReversal.reason && (
                <div className="flex items-start gap-1.5">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{trend.possibleReversal.reason}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. VALIDATED TECHNICAL INDICATORS (ALL 19 INDICATORS) */}
        <div className="space-y-3 border-t border-border/60 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Activity className="h-3.5 w-3.5 text-primary" />
              2. Validated Technical Indicators (Timestamped OHLCV)
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              Price-Volume: <strong className="text-foreground">{ind.priceVolumeRelationship.label}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 font-mono text-xs tabular-nums sm:grid-cols-3 lg:grid-cols-4">
            <div className="border-b border-border/40 pb-1.5">
              <div className="font-sans text-[10px] text-muted-foreground">Session VWAP</div>
              <div className="font-semibold text-foreground">{fmtInr(ind.vwap)}</div>
              <div className="font-sans text-[10px] text-muted-foreground truncate">
                {ind.vwapPositionLabel}
              </div>
            </div>

            <div className="border-b border-border/40 pb-1.5">
              <div className="font-sans text-[10px] text-muted-foreground">EMA 9 / EMA 20 / EMA 50</div>
              <div className="font-semibold text-foreground">
                {ind.ema9 ? ind.ema9.toFixed(1) : "—"} / {ind.ema20 ? ind.ema20.toFixed(1) : "—"} /{" "}
                {ind.ema50 ? ind.ema50.toFixed(1) : "N/A"}
              </div>
              <div className="font-sans text-[10px] text-muted-foreground">
                {ind.ema50 === null ? "EMA50 requires >= 50 bars" : "All 3 EMAs active"}
              </div>
            </div>

            <div className="border-b border-border/40 pb-1.5">
              <div className="font-sans text-[10px] text-muted-foreground">Wilder RSI(14) &amp; ADX(14)</div>
              <div className="font-semibold text-foreground">
                RSI {ind.rsi14 !== null ? ind.rsi14.toFixed(1) : "N/A"} · ADX{" "}
                {ind.adx14 !== null ? ind.adx14.toFixed(1) : "N/A"}
              </div>
              <div className="font-sans text-[10px] text-muted-foreground">
                +DI {ind.plusDI?.toFixed(1) ?? "—"} / -DI {ind.minusDI?.toFixed(1) ?? "—"}
              </div>
            </div>

            <div className="border-b border-border/40 pb-1.5">
              <div className="font-sans text-[10px] text-muted-foreground">MACD (12, 26, 9)</div>
              <div
                className={`font-semibold ${
                  ind.macd.bias === "BULLISH"
                    ? "text-emerald-400"
                    : ind.macd.bias === "BEARISH"
                      ? "text-red-400"
                      : "text-foreground"
                }`}
              >
                {ind.macd.macd !== null ? ind.macd.macd.toFixed(2) : "N/A"} /{" "}
                {ind.macd.signal !== null ? ind.macd.signal.toFixed(2) : "N/A"}
              </div>
              <div className="font-sans text-[10px] text-muted-foreground">
                Hist {ind.macd.histogram !== null ? ind.macd.histogram.toFixed(2) : "—"} · {ind.macd.bias}
              </div>
            </div>

            <div className="border-b border-border/40 pb-1.5">
              <div className="font-sans text-[10px] text-muted-foreground">ATR(14) &amp; Bollinger (20,2σ)</div>
              <div className="font-semibold text-foreground">
                {fmtInr(ind.atr14)} {ind.atrPct !== null ? `(${ind.atrPct.toFixed(2)}%)` : ""}
              </div>
              <div className="font-sans text-[10px] text-muted-foreground">
                {ind.bollingerBands
                  ? `BB ${ind.bollingerBands.lower.toFixed(1)}–${ind.bollingerBands.upper.toFixed(1)} (${ind.bollingerBands.bandwidthPct.toFixed(1)}%)`
                  : "Bollinger N/A"}
              </div>
            </div>

            <div className="border-b border-border/40 pb-1.5">
              <div className="font-sans text-[10px] text-muted-foreground">Relative Volume &amp; Vol MAs</div>
              <div className="font-semibold text-foreground">
                {ind.relativeVolume !== null ? `${ind.relativeVolume.toFixed(2)}x RVOL` : "N/A"}
              </div>
              <div className="font-sans text-[10px] text-muted-foreground">
                MA10 {ind.volumeSma10?.toLocaleString("en-IN") ?? "—"} · MA20{" "}
                {ind.volumeSma20?.toLocaleString("en-IN") ?? "—"}
              </div>
            </div>

            <div className="border-b border-border/40 pb-1.5">
              <div className="font-sans text-[10px] text-muted-foreground">Open / Intraday H-L / ORB</div>
              <div className="font-semibold text-foreground">
                O {fmtInr(ind.openingPrice)} · {fmtInr(ind.intradayLow)}–{fmtInr(ind.intradayHigh)}
              </div>
              <div className="font-sans text-[10px] text-muted-foreground">
                {ind.openingRange15m
                  ? `ORB15 ${ind.openingRange15m.low.toFixed(1)}–${ind.openingRange15m.high.toFixed(1)}`
                  : "ORB15 N/A"}
                {ind.openingRange30m
                  ? ` · ORB30 ${ind.openingRange30m.low.toFixed(1)}–${ind.openingRange30m.high.toFixed(1)}`
                  : ""}
              </div>
            </div>

            <div className="border-b border-border/40 pb-1.5">
              <div className="font-sans text-[10px] text-muted-foreground">PDH / PDL &amp; Classic Pivots</div>
              <div className="font-semibold text-foreground">
                {fmtInr(ind.previousDayHigh)} / {fmtInr(ind.previousDayLow)}
              </div>
              <div className="font-sans text-[10px] text-muted-foreground">
                {ind.pivots
                  ? `PP ${ind.pivots.pp.toFixed(1)} · S1 ${ind.pivots.s1.toFixed(1)} · R1 ${ind.pivots.r1.toFixed(1)}`
                  : "Pivots N/A"}
              </div>
            </div>
          </div>

          {/* Support / Resistance & Price-Volume Detail */}
          <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
            <div className="font-mono text-[11px] tabular-nums">
              <span className="font-sans text-muted-foreground">Key Support: </span>
              <span className="text-emerald-400">
                {ind.supportLevels.length > 0
                  ? ind.supportLevels.map((s) => `${fmtInr(s.price)} (${s.touches}x)`).join(" · ")
                  : "No nearby swing support"}
              </span>
            </div>
            <div className="font-mono text-[11px] tabular-nums">
              <span className="font-sans text-muted-foreground">Key Resistance: </span>
              <span className="text-red-400">
                {ind.resistanceLevels.length > 0
                  ? ind.resistanceLevels.map((r) => `${fmtInr(r.price)} (${r.touches}x)`).join(" · ")
                  : "No nearby swing resistance"}
              </span>
            </div>
            <div className="text-[11px] text-muted-foreground">
              {ind.priceVolumeRelationship.detail}
            </div>
          </div>
        </div>

        {/* 3. AI CHART-PATTERN DETECTION (OHLCV-VERIFIED) */}
        <div className="space-y-3 border-t border-border/60 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Layers className="h-3.5 w-3.5 text-primary" />
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                3. AI Chart-Pattern Detection
              </span>
              <span aria-hidden className="text-border">·</span>
              <span className="font-mono text-[11px] tabular-nums text-emerald-400">
                {setup.confirmedPatternCount} Confirmed
              </span>
              <span aria-hidden className="text-border">·</span>
              <span className="font-mono text-[11px] tabular-nums text-amber-300">
                {setup.formingPatternCount} Forming
              </span>
            </div>

            <div className="flex items-center gap-1 rounded border border-border bg-background p-0.5 text-[11px]">
              {(["ALL", "CONFIRMED", "FORMING"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStageFilter(tab)}
                  className={`rounded px-2 py-0.5 font-medium ${
                    stageFilter === tab
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab === "ALL" ? `All (${setup.patterns.length})` : tab}
                </button>
              ))}
            </div>
          </div>

          {filteredPatterns.length === 0 ? (
            <div className="rounded border border-border/60 bg-background/50 px-3 py-4 text-center text-xs text-muted-foreground">
              {setup.patterns.length === 0
                ? "No qualifying OHLCV chart patterns detected on the current closed-candle structure."
                : `No ${stageFilter.toLowerCase()} patterns in this view — unconfirmed patterns are never promoted to Confirmed prematurely.`}
            </div>
          ) : (
            <div>
              {filteredPatterns.map((pat) => (
                <PatternItem key={pat.id} pattern={pat} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* PHASE 4 — PREDICTIVE CHART ANALYSIS (EVERY STOCK)                 */}
      {/* ================================================================= */}
      <section
        aria-label="Predictive Chart Analysis"
        className="rounded-lg border border-border bg-card p-4 space-y-4"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-sm font-bold tracking-wide text-foreground">
                PREDICTIVE CHART ANALYSIS
              </h2>
              <span aria-hidden className="text-border">·</span>
              <span
                className={`inline-flex items-center gap-1 font-mono text-xs font-bold ${outcomeTone(
                  pred.directionalOutcome
                )}`}
              >
                {pred.directionalOutcome === "BULLISH" || pred.directionalOutcome === "BREAKOUT" ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : pred.directionalOutcome === "BEARISH" ||
                  pred.directionalOutcome === "BREAKDOWN" ? (
                  <TrendingDown className="h-3.5 w-3.5" />
                ) : null}
                {pred.directionalOutcome.replace("_", " ")}
              </span>
              <span aria-hidden className="text-border">·</span>
              <span className="font-mono text-xs tabular-nums text-foreground">
                Confidence {pred.confidenceScore}/100
              </span>
              <span aria-hidden className="text-border">·</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {pred.calibrationStatus}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {pred.probabilityBasis}
            </p>
          </div>

          {pred.suggestedTradePlan && onLoadPlanInRiskPlanner && (
            <button
              type="button"
              onClick={() =>
                onLoadPlanInRiskPlanner(
                  pred.suggestedTradePlan!,
                  setup.symbol,
                  setup.stockName,
                  setup.sector,
                  pred.primaryScenario.condition
                )
              }
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20"
            >
              <Crosshair className="h-3.5 w-3.5" />
              Load {pred.suggestedTradePlan.direction} Plan ({pred.suggestedTradePlan.riskRewardT1.toFixed(2)}R)
            </button>
          )}
        </div>

        {/* Mutually Exclusive Up / Down / Sideways = 100% + Expected Range */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs tabular-nums">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-emerald-400">
                  UP <strong>{pred.probUpPct.toFixed(1)}%</strong>
                </span>
                <span className="text-red-400">
                  DOWN <strong>{pred.probDownPct.toFixed(1)}%</strong>
                </span>
                <span className="text-muted-foreground">
                  SIDEWAYS <strong>{pred.probSidewaysPct.toFixed(1)}%</strong>
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground">Sum = 100%</span>
            </div>

            <div
              aria-hidden="true"
              className="flex h-2 w-full overflow-hidden rounded-sm bg-secondary"
            >
              <div
                className="bg-emerald-500/85"
                style={{ width: `${pred.probUpPct}%` }}
              />
              <div
                className="bg-red-500/85"
                style={{ width: `${pred.probDownPct}%` }}
              />
              <div
                className="bg-slate-500/60"
                style={{ width: `${pred.probSidewaysPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums lg:col-span-5">
            <div className="border-l border-border pl-3">
              <div className="font-sans text-[10px] text-muted-foreground">Expected Price Range</div>
              <div className="mt-0.5 font-semibold text-foreground">
                {fmtInr(pred.expectedPriceRange.low)} – {fmtInr(pred.expectedPriceRange.high)}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {pred.expectedMovePct.minPct >= 0 ? "+" : ""}
                {pred.expectedMovePct.minPct.toFixed(2)}% to{" "}
                {pred.expectedMovePct.maxPct >= 0 ? "+" : ""}
                {pred.expectedMovePct.maxPct.toFixed(2)}%
              </div>
            </div>
            <div className="border-l border-border pl-3">
              <div className="font-sans text-[10px] text-muted-foreground">Expected Horizon</div>
              <div className="mt-0.5 font-semibold text-foreground">
                {pred.expectedTimeHorizon}
              </div>
              <div className="flex items-center gap-1 font-sans text-[10px] text-muted-foreground">
                <Clock className="h-3 w-3" />
                {fmtTimeIst(pred.generatedAt)} IST
              </div>
            </div>
          </div>
        </div>

        {/* Predictable Chart Outcome (Practical, Conditional, Measurable) */}
        <div className="rounded-md border border-border/80 bg-background/60 px-3.5 py-3">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
            Predictable Chart Outcome
          </div>
          <p className="text-xs leading-relaxed text-foreground">{pred.narrative}</p>
        </div>

        {/* Primary & Alternative Scenarios */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[
            { tag: "PRIMARY SCENARIO", sc: pred.primaryScenario },
            { tag: "ALTERNATIVE SCENARIO", sc: pred.alternativeScenario },
          ].map(({ tag, sc }) => (
            <div
              key={tag}
              className="rounded-md border border-border/70 bg-background/40 p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                  {sc.direction === "BULLISH" ? (
                    <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <ArrowDownRight className="h-3.5 w-3.5 text-red-400" />
                  )}
                  {tag}: {sc.label}
                </span>
                <span className="font-mono text-[11px] font-bold tabular-nums text-foreground">
                  {sc.probabilityPct.toFixed(1)}%
                </span>
              </div>
              <div className="text-[11px] text-foreground">
                <span className="text-muted-foreground">Trigger: </span>
                {sc.condition}
              </div>
              <div className="font-mono text-[11px] tabular-nums text-muted-foreground">
                Target Zone:{" "}
                <strong className="text-foreground">
                  {fmtInr(sc.targetLow)} – {fmtInr(sc.targetHigh)}
                </strong>
              </div>
              <p className="text-[11px] text-muted-foreground">{sc.rationale}</p>
            </div>
          ))}
        </div>

        {/* Bullish Confirmation / Bearish Confirmation / Invalidation Strip */}
        <div className="grid grid-cols-1 gap-3 border-y border-border/60 py-3 text-xs md:grid-cols-3">
          <div>
            <div className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
              <CheckCircle2 className="h-3 w-3" />
              Bullish Confirmation
            </div>
            <p className="text-[11px] text-foreground">{pred.bullishConfirmation}</p>
          </div>
          <div>
            <div className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-red-400">
              <TrendingDown className="h-3 w-3" />
              Bearish Confirmation
            </div>
            <p className="text-[11px] text-foreground">{pred.bearishConfirmation}</p>
          </div>
          <div>
            <div className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              <ShieldAlert className="h-3 w-3" />
              Invalidation Level
            </div>
            <p className="text-[11px] text-foreground">{pred.invalidation}</p>
          </div>
        </div>

        {/* Conditional Path Waypoints */}
        <div className="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums sm:grid-cols-4">
          {pred.predictedPathPoints.map((pt) => (
            <div key={pt.horizonLabel} className="border-l border-border/60 pl-2.5">
              <div className="font-sans text-[10px] text-muted-foreground">{pt.horizonLabel}</div>
              <div className="font-semibold text-foreground">{fmtInr(pt.projectedPrice)}</div>
              <div className="text-[10px] text-muted-foreground">
                {fmtInr(pt.rangeLow)}–{fmtInr(pt.rangeHigh)}
              </div>
            </div>
          ))}
        </div>

        {/* Supporting Evidence, Market Context, Catalyst & Data Freshness */}
        <div className="grid grid-cols-1 gap-3 border-t border-border/60 pt-3 text-[11px] md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Supporting Technical &amp; Volume Evidence
            </div>
            <ul className="space-y-0.5 text-muted-foreground">
              {pred.supportingTechnicalEvidence.slice(0, 4).map((e, i) => (
                <li key={`t-${i}`}>• {e}</li>
              ))}
              {pred.supportingVolumeEvidence.slice(0, 2).map((e, i) => (
                <li key={`v-${i}`}>• {e}</li>
              ))}
            </ul>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Market Context, Catalyst &amp; Data Freshness
            </div>
            <div className="space-y-1 text-muted-foreground">
              <div>
                <span className="font-medium text-foreground">Market: </span>
                {pred.marketContext}
              </div>
              <div>
                <span className="font-medium text-foreground">Catalyst: </span>
                {pred.catalyst}
              </div>
              <div className="font-mono text-[10px]">
                <span className="font-sans font-medium text-foreground">Freshness: </span>
                {pred.dataFreshness}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
