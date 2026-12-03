import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  AlertTriangle,
  ExternalLink,
  ClipboardCheck,
  Filter,
  RefreshCw,
  IndianRupee,
} from "lucide-react";
import {
  STRATEGY_META,
  DEFAULT_SCANNER_MIN_PRICE,
  DEFAULT_SCANNER_MAX_PRICE,
  type IntradayScanOutput,
  type IntradayTradeSignal,
  type StrategyId,
  type SignalStage,
} from "@/lib/intradayEngine";

import type { TopOpportunitiesOutput } from "@/lib/topOpportunitiesEngine";

export interface ExtendedIntradayScanOutput extends IntradayScanOutput {
  priceRange?: {
    minPrice: number;
    maxPrice: number;
    isDefault: boolean;
  };
  universeTotal?: number;
  matchedPriceRangeCount?: number;
  excludedByPriceCount?: number;
  topOpportunities?: TopOpportunitiesOutput;
}

interface IntradayScannerPanelProps {
  data: ExtendedIntradayScanOutput | null;
  isLoading: boolean;
  error: string | null;
  minPrice: number;
  maxPrice: number;
  onApplyPriceRange: (minPrice: number, maxPrice: number) => void;
  onRefresh: () => void;
  onSelectForPlanner?: (signal: IntradayTradeSignal) => void;
  onLogPaperTrade?: (signal: IntradayTradeSignal) => void;
}

const STAGE_STYLES: Record<SignalStage, string> = {
  "ENTRY READY": "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  CONFIRMED: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  "BREAKOUT DETECTED": "border-amber-500/40 bg-amber-500/15 text-amber-300",
  "SETUP FORMING": "border-border bg-secondary/60 text-muted-foreground",
  "INVALIDATED / EXPIRED": "border-red-500/40 bg-red-500/15 text-red-300",
};

function SignalCard({
  signal,
  onSelectForPlanner,
  onLogPaperTrade,
}: {
  signal: IntradayTradeSignal;
  onSelectForPlanner?: (s: IntradayTradeSignal) => void;
  onLogPaperTrade?: (s: IntradayTradeSignal) => void;
}) {
  const isBuy = signal.direction === "BUY";

  return (
    <article className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-base font-bold tracking-tight text-foreground">{signal.symbol}</span>
            <span
              className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
                isBuy
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-red-500/40 bg-red-500/15 text-red-300"
              }`}
            >
              {signal.direction}
            </span>
            <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${STAGE_STYLES[signal.stage]}`}>
              {signal.stage}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{signal.strategyName}</span>
            <span aria-hidden="true">·</span>
            <span>{signal.sector}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Score {signal.setupScore}/100</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {new Date(signal.timestamp).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} IST
            </span>
          </div>
        </div>

        <div className="text-right font-mono tabular-nums">
          <div className="text-xs text-muted-foreground">Risk / Reward</div>
          <div className="text-sm font-semibold text-foreground">
            {signal.riskRewardT1.toFixed(2)}R <span className="text-xs text-muted-foreground">/ {signal.riskRewardT2.toFixed(2)}R</span>
          </div>
        </div>
      </div>

      {/* Price Levels Grid */}
      <div className="mt-3 grid grid-cols-2 gap-2 border-y border-border/70 py-3 font-mono text-xs tabular-nums sm:grid-cols-4">
        <div>
          <div className="text-[11px] text-muted-foreground">Entry Trigger</div>
          <div className="mt-0.5 font-semibold text-foreground">₹{signal.entryTrigger.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Stop-Loss</div>
          <div className="mt-0.5 font-semibold text-red-400">₹{signal.stopLoss.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Target 1</div>
          <div className="mt-0.5 font-semibold text-emerald-400">₹{signal.target1.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Target 2</div>
          <div className="mt-0.5 font-semibold text-emerald-300">₹{signal.target2.toFixed(2)}</div>
        </div>
      </div>

      {/* Position Sizing & Mutually Exclusive Probabilities */}
      <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
        <div className="space-y-1">
          <div className="font-semibold text-foreground">Position Sizing &amp; Risk</div>
          <div className="flex justify-between text-muted-foreground">
            <span>Allowed Quantity</span>
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {signal.positionSizing.quantity} sh (₹{signal.positionSizing.capitalRequired.toLocaleString("en-IN")})
            </span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Net Risk / Est. Costs</span>
            <span className="font-mono tabular-nums text-foreground">
              ₹{signal.positionSizing.netRiskInr.toFixed(0)} / ₹{signal.positionSizing.estimatedCosts.totalCosts.toFixed(1)}
            </span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Holding Horizon</span>
            <span className="text-foreground">{signal.estimatedHoldingPeriod}</span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">Outcome Probabilities</span>
            <span className="text-[10px] font-medium text-amber-300">
              {signal.probabilities.calibrationStatus} (N={signal.probabilities.sampleSize})
            </span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Target 1 before SL</span>
            <span className="font-mono font-semibold text-emerald-400 tabular-nums">
              {signal.probabilities.probTarget1BeforeSL.toFixed(1)}%
            </span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Target 2 (subset of T1)</span>
            <span className="font-mono text-emerald-300 tabular-nums">
              {signal.probabilities.probTarget2BeforeSL.toFixed(1)}%
            </span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>SL First / Neither</span>
            <span className="font-mono tabular-nums text-red-400">
              {signal.probabilities.probSLBeforeTarget1.toFixed(1)}% /{" "}
              <span className="text-muted-foreground">{signal.probabilities.probNeitherBeforeExpiry.toFixed(1)}%</span>
            </span>
          </div>
          {signal.setupQuality && (
            <div className="mt-1 border-t border-border/50 pt-1 text-[10px] text-muted-foreground">
              Setup Quality <strong className="font-mono text-foreground">{signal.setupQuality.score}/100 ({signal.setupQuality.grade})</strong> · Structure only (separate from probability)
            </div>
          )}
        </div>
      </div>

      {/* Confirmation, Evidence & Opposing Factors */}
      <div className="mt-3 space-y-1.5 border-t border-border/70 pt-2.5 text-xs">
        <div className="text-muted-foreground">
          <strong className="text-foreground">Confirmation:</strong> {signal.confirmationCondition}
        </div>
        <div className="text-muted-foreground">
          <strong className="text-foreground">Invalidation:</strong> {signal.structuralInvalidation} ·{" "}
          <strong className="text-foreground">Trail:</strong> {signal.trailingExitRule}
        </div>
        <div className="text-muted-foreground">
          <strong className="text-foreground">Evidence:</strong> {signal.supportingEvidence.join(" · ")}
        </div>
        {signal.opposingFactors.length > 0 && (
          <div className="text-amber-300/90">
            <strong>Opposing / Risk Factors:</strong> {signal.opposingFactors.join(" · ")}
          </div>
        )}
        <div className="text-[11px] text-muted-foreground">
          <strong className="text-foreground">Catalyst:</strong> {signal.newsCatalystSummary}
        </div>
      </div>

      {/* Actions */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
        <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
          VWAP {signal.indicators.vwap ? `₹${signal.indicators.vwap}` : "—"} · RSI{" "}
          {signal.indicators.rsi14 ?? "—"} · ATR {signal.indicators.atr14 ?? "—"} · TOD-RVOL{" "}
          {signal.todRvol?.todRvol != null
            ? `${signal.todRvol.todRvol.toFixed(2)}x (${signal.todRvol.basis === "TIME_OF_DAY" ? "TOD" : "Roll"})`
            : signal.indicators.relativeVolume
              ? `${signal.indicators.relativeVolume}x`
              : "—"}
          {signal.relativeStrength?.vsNiftyPct != null && (
            <>
              {" "}· RS Nifty {signal.relativeStrength.vsNiftyPct >= 0 ? "+" : ""}
              {signal.relativeStrength.vsNiftyPct.toFixed(2)}%
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onSelectForPlanner && (
            <button
              type="button"
              onClick={() => onSelectForPlanner(signal)}
              className="rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted whitespace-nowrap"
            >
              Size in Planner
            </button>
          )}
          {onLogPaperTrade && signal.executable && (
            <button
              type="button"
              onClick={() => onLogPaperTrade(signal)}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 whitespace-nowrap"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Log Paper Trade
            </button>
          )}
          <Link
            to={`/stock/${signal.symbol}?tab=four-layer`}
            className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 whitespace-nowrap"
          >
            4-Layer Analysis
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </article>
  );
}

const PRICE_PRESETS = [
  { label: "₹25 – ₹350 (Default)", min: DEFAULT_SCANNER_MIN_PRICE, max: DEFAULT_SCANNER_MAX_PRICE },
  { label: "₹350 – ₹1,000", min: 350, max: 1000 },
  { label: "₹1,000 – ₹3,500", min: 1000, max: 3500 },
  { label: "All Prices", min: 1, max: 100000 },
];

export default function IntradayScannerPanel({
  data,
  isLoading,
  error,
  minPrice,
  maxPrice,
  onApplyPriceRange,
  onRefresh,
  onSelectForPlanner,
  onLogPaperTrade,
}: IntradayScannerPanelProps) {
  const [strategyFilter, setStrategyFilter] = useState<StrategyId | "ALL">("ALL");
  const [draftMin, setDraftMin] = useState(String(minPrice));
  const [draftMax, setDraftMax] = useState(String(maxPrice));
  const [rangeError, setRangeError] = useState<string | null>(null);

  useEffect(() => {
    setDraftMin(String(minPrice));
    setDraftMax(String(maxPrice));
  }, [minPrice, maxPrice]);

  const handleRangeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const minVal = Number(draftMin);
    const maxVal = Number(draftMax);
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || minVal < 0 || maxVal <= 0 || minVal > maxVal) {
      setRangeError("Enter a valid range where 0 ≤ Min ₹ ≤ Max ₹.");
      return;
    }
    setRangeError(null);
    onApplyPriceRange(Math.round(minVal * 100) / 100, Math.round(maxVal * 100) / 100);
  };

  const filterList = (list: IntradayTradeSignal[]) =>
    strategyFilter === "ALL" ? list : list.filter((s) => s.strategyId === strategyFilter);

  const buyList = data ? filterList(data.buyCandidates) : [];
  const shortList = data ? filterList(data.shortCandidates) : [];
  const radarList = data ? filterList(data.radarSignals) : [];

  const activeMin = data?.priceRange?.minPrice ?? minPrice;
  const activeMax = data?.priceRange?.maxPrice ?? maxPrice;

  return (
    <div className="space-y-5">
      {/* Scanner Header & Strategy Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-foreground">
            Intraday Trade Engine &amp; Breakout Radar
          </h2>
          <p className="text-xs text-muted-foreground">
            Max 3 BUY and 3 SHORT executable setups strictly inside ₹{activeMin.toLocaleString("en-IN")}–₹{activeMax.toLocaleString("en-IN")} · 5-stage confirmation gatekeeper
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
          {isLoading ? "Scanning NSE OHLCV..." : "Re-Scan Universe"}
        </button>
      </div>

      {/* Intraday Trade Price Range Filter (Default ₹25 – ₹350) */}
      <section
        aria-label="Intraday Trade Price Range Filter"
        className="rounded-lg border border-border bg-card/80 p-3.5"
      >
        <form onSubmit={handleRangeSubmit} className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <IndianRupee className="h-3.5 w-3.5 text-primary" />
                Intraday Stock Price Range Filter
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">Min ₹</span>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={draftMin}
                    onChange={(e) => setDraftMin(e.target.value)}
                    aria-label="Minimum stock price in INR"
                    className="w-24 rounded-md border border-input bg-background px-2.5 py-1 font-mono text-xs tabular-nums text-foreground focus:border-primary focus:outline-none"
                  />
                </label>
                <span className="text-muted-foreground">to</span>
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">Max ₹</span>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    value={draftMax}
                    onChange={(e) => setDraftMax(e.target.value)}
                    aria-label="Maximum stock price in INR"
                    className="w-24 rounded-md border border-input bg-background px-2.5 py-1 font-mono text-xs tabular-nums text-foreground focus:border-primary focus:outline-none"
                  />
                </label>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
                >
                  Apply Range
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {PRICE_PRESETS.map((preset) => {
              const isSelected = activeMin === preset.min && activeMax === preset.max;
              return (
                <button
                  key={preset.label}
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    setRangeError(null);
                    setDraftMin(String(preset.min));
                    setDraftMax(String(preset.max));
                    onApplyPriceRange(preset.min, preset.max);
                  }}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    isSelected
                      ? "bg-primary/20 text-primary border border-primary/50"
                      : "border border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </form>
        {rangeError && <p className="mt-2 text-xs text-red-400">{rangeError}</p>}
      </section>

      {/* 7 Strategy Filter Controls */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by intraday strategy">
        <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
          <Filter className="h-3.5 w-3.5" />
          Strategy:
        </span>
        <button
          type="button"
          onClick={() => setStrategyFilter("ALL")}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
            strategyFilter === "ALL"
              ? "bg-primary text-primary-foreground"
              : "border border-border bg-card text-muted-foreground hover:text-foreground"
          }`}
        >
          All 7 Strategies
        </button>
        {(Object.keys(STRATEGY_META) as StrategyId[]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setStrategyFilter(id)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              strategyFilter === id
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {STRATEGY_META[id].shortName}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4" />
            Scanner Data Unavailable — INSUFFICIENT DATA
          </div>
          <p className="mt-1 text-xs text-red-200/80">{error}</p>
        </div>
      )}

      {isLoading && !data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-lg border border-border bg-card/60 p-4" />
          ))}
        </div>
      )}

      {data && (
        <>
          {/* Explicit NO TRADE / INSUFFICIENT DATA / ACTIVE Decision Banner */}
          <div
            className={`rounded-lg border p-3.5 text-xs ${
              data.decision === "SIGNALS_AVAILABLE"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : data.decision === "INSUFFICIENT DATA"
                  ? "border-red-500/30 bg-red-500/10 text-red-200"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-200"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>ENGINE DECISION: {data.decision}</span>
              </div>
              <span className="font-mono tabular-nums text-[11px] opacity-90">
                Range ₹{activeMin.toLocaleString("en-IN")}–₹{activeMax.toLocaleString("en-IN")} · {data.matchedPriceRangeCount ?? data.totalSymbolsScanned}/{data.universeTotal ?? data.totalSymbolsScanned} NSE stocks in band
                {typeof data.excludedByPriceCount === "number" ? ` (${data.excludedByPriceCount} outside range excluded)` : ""} · Regime: {data.marketContext.regime}
              </span>
            </div>
            <p className="mt-1 opacity-90">{data.reason}</p>
          </div>

          {/* Ranked Max 3 BUY & Max 3 SHORT Columns */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="space-y-3" aria-label="Ranked BUY Candidates">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-400">
                  <TrendingUp className="h-4 w-4" />
                  Ranked BUY Candidates ({buyList.length}/3)
                </h3>
                <span className="text-[11px] text-muted-foreground">ENTRY READY · ₹{activeMin}–₹{activeMax}</span>
              </div>
              {buyList.length === 0 ? (
                <div className="rounded-lg border border-border bg-card/60 p-5 text-center text-xs text-muted-foreground">
                  <div className="font-semibold text-foreground">NO TRADE — No Valid BUY Setups in ₹{activeMin}–₹{activeMax}</div>
                  <p className="mt-1">
                    No stocks inside ₹{activeMin}–₹{activeMax} pass candle close, relative volume, VWAP alignment, anti-chasing, and minimum 1.5R risk checks.
                  </p>
                </div>
              ) : (
                buyList.map((sig) => (
                  <SignalCard
                    key={sig.id}
                    signal={sig}
                    onSelectForPlanner={onSelectForPlanner}
                    onLogPaperTrade={onLogPaperTrade}
                  />
                ))
              )}
            </section>

            <section className="space-y-3" aria-label="Ranked SHORT Candidates">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-red-400">
                  <TrendingDown className="h-4 w-4" />
                  Ranked SHORT Candidates ({shortList.length}/3)
                </h3>
                <span className="text-[11px] text-muted-foreground">ENTRY READY · ₹{activeMin}–₹{activeMax}</span>
              </div>
              {shortList.length === 0 ? (
                <div className="rounded-lg border border-border bg-card/60 p-5 text-center text-xs text-muted-foreground">
                  <div className="font-semibold text-foreground">NO TRADE — No Valid SHORT Setups in ₹{activeMin}–₹{activeMax}</div>
                  <p className="mt-1">
                    No short breakdowns inside ₹{activeMin}–₹{activeMax} currently pass confirmation, RVOL, and risk-reward criteria.
                  </p>
                </div>
              ) : (
                shortList.map((sig) => (
                  <SignalCard
                    key={sig.id}
                    signal={sig}
                    onSelectForPlanner={onSelectForPlanner}
                    onLogPaperTrade={onLogPaperTrade}
                  />
                ))
              )}
            </section>
          </div>

          {/* Breakout Radar Table (Forming / Breakout Detected / Confirmed / Invalidated) */}
          <section className="rounded-lg border border-border bg-card" aria-label="Breakout Radar">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Breakout Radar — Live Stage Progression ({radarList.length})
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  SETUP FORMING → BREAKOUT DETECTED → CONFIRMED → ENTRY READY → INVALIDATED / EXPIRED (Non-executable until ENTRY READY)
                </p>
              </div>
            </div>

            {radarList.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No setups currently forming on Breakout Radar for the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Symbol</th>
                      <th className="px-3 py-2.5 font-medium">Direction</th>
                      <th className="px-3 py-2.5 font-medium">Strategy</th>
                      <th className="px-3 py-2.5 font-medium">Stage</th>
                      <th className="px-3 py-2.5 text-right font-medium">Trigger</th>
                      <th className="px-3 py-2.5 text-right font-medium">SL / T1</th>
                      <th className="px-3 py-2.5 text-right font-medium">R:R</th>
                      <th className="px-3 py-2.5 text-right font-medium">RVOL</th>
                      <th className="px-3 py-2.5 font-medium">Pending / Block Reason</th>
                      <th className="px-4 py-2.5 text-right font-medium">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {radarList.map((sig) => (
                      <tr key={sig.id} className="hover:bg-muted/30">
                        <td className="px-4 py-2.5 font-semibold text-foreground">{sig.symbol}</td>
                        <td className={`px-3 py-2.5 font-semibold ${sig.direction === "BUY" ? "text-emerald-400" : "text-red-400"}`}>
                          {sig.direction}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {STRATEGY_META[sig.strategyId].shortName}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${STAGE_STYLES[sig.stage]}`}>
                            {sig.stage}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                          ₹{sig.entryTrigger.toFixed(2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                          ₹{sig.stopLoss.toFixed(1)} / ₹{sig.target1.toFixed(1)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                          {sig.riskRewardT1.toFixed(2)}R
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                          {sig.indicators.relativeVolume ? `${sig.indicators.relativeVolume}x` : "—"}
                        </td>
                        <td className="max-w-[240px] truncate px-3 py-2.5 text-muted-foreground" title={sig.cancelReasons[0]}>
                          {sig.positionSizing.rejectionReasons[0] ?? sig.opposingFactors[0] ?? "Awaiting confirmation"}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Link
                            to={`/stock/${sig.symbol}?tab=four-layer`}
                            className="font-medium text-primary hover:underline whitespace-nowrap"
                          >
                            Analyze
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
