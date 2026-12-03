import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import type {
  TieredSymbolRecord,
  TierTransitionEvent,
  ContinuousScannerStatusSnapshot,
} from "@/lib/continuousScannerEngine";

export interface ContinuousScannerRuntimePayload extends ContinuousScannerStatusSnapshot {
  loopActive: boolean;
  marketOpenIst: boolean;
  sweepInFlight: boolean;
  lastError: string | null;
  tickIntervalMs: number;
  maxSymbolsPerTick: number;
  cachedOhlcvCount: number;
}

interface ContinuousScannerStatusBarProps {
  compact?: boolean;
  onSweepCompleted?: () => void;
}

function formatIstShort(iso: string | null): string {
  if (!iso) return "Pending";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Pending";
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

export default function ContinuousScannerStatusBar({
  compact = false,
  onSweepCompleted,
}: ContinuousScannerStatusBarProps) {
  const [status, setStatus] = useState<ContinuousScannerRuntimePayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSweeping, setIsSweeping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<"tiers" | "transitions" | "filtered">("tiers");

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiFetch("/api/scanner/continuous/status");
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || json.error || `HTTP ${res.status}`);
      setStatus(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Continuous scanner status unavailable");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    const timer = setInterval(loadStatus, 30_000);
    return () => clearInterval(timer);
  }, [loadStatus]);

  const handleRunSweep = async (tier?: 1 | 2 | 3) => {
    setIsSweeping(true);
    try {
      const res = await apiFetch("/api/scanner/continuous/sweep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tier ? { tier } : {}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || json.error || `HTTP ${res.status}`);
      if (json.status) {
        setStatus(json.status);
      } else {
        await loadStatus();
      }
      onSweepCompleted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run tier sweep");
    } finally {
      setIsSweeping(false);
    }
  };

  if (isLoading && !status) {
    return (
      <section
        aria-label="Continuous NSE Scanner Status"
        className="rounded-lg border border-border bg-card px-4 py-3 text-xs text-muted-foreground"
      >
        Loading continuous NSE broad-market scanner status...
      </section>
    );
  }

  if (error && !status) {
    return (
      <section
        aria-label="Continuous NSE Scanner Status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300"
      >
        <span>Continuous NSE Scanner error: {error}</span>
        <button
          type="button"
          onClick={() => loadStatus()}
          className="rounded-md border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/80 whitespace-nowrap shrink-0"
        >
          Retry
        </button>
      </section>
    );
  }

  if (!status) return null;

  const scannedCount =
    status.universeCounts.total - status.universeCounts.unscannedYet;
  const filteredTotal =
    status.universeCounts.excluded + status.universeCounts.deprioritized;
  const filteredReasonEntries = Object.entries(status.filteredReasonCounts).sort(
    (a, b) => b[1] - a[1]
  );

  return (
    <section
      aria-label="Continuous NSE Scanner"
      className="rounded-lg border border-border bg-card text-card-foreground"
    >
      {/* Top Row: Broad NSE Universe Summary + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="font-semibold text-foreground">
              Continuous NSE Stock Scanner
            </span>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span
              className={
                status.marketOpenIst
                  ? "font-medium text-emerald-400"
                  : "font-medium text-amber-400"
              }
            >
              {status.marketOpenIst ? "Live Market Loop Active" : "Post-Market Verified Mode"}
            </span>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className="font-mono tabular-nums text-muted-foreground">
              Sweeps {status.totalSweepsCompleted} · Last {formatIstShort(status.lastSweepAt)} IST
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
            <span>
              Universe{" "}
              <strong className="text-foreground">{status.universeCounts.total}</strong> NSE
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Scanned <strong className="text-foreground">{scannedCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Eligible{" "}
              <strong className="text-emerald-400">{status.universeCounts.eligible}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Filtered{" "}
              <strong className="text-amber-400">{filteredTotal}</strong>
            </span>
            {status.universeCounts.dynamicDiscoveries > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Dynamic{" "}
                  <strong className="text-sky-400">
                    +{status.universeCounts.dynamicDiscoveries}
                  </strong>
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Market Depth: Unavailable (Free Feed)</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleRunSweep()}
            disabled={isSweeping || status.sweepInFlight}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary/80 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isSweeping || status.sweepInFlight ? "animate-spin" : ""}`}
            />
            {isSweeping || status.sweepInFlight ? "Sweeping..." : "Run Tier Sweep"}
          </button>

          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary/60 whitespace-nowrap shrink-0"
          >
            {compact ? "Tiers & Filters" : "Inspect Tiers & Filters"}
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* 3-Tier Telemetry Strip (Clean Hairline Grid — No Nested Cards) */}
      <div className="grid grid-cols-1 divide-y divide-border/60 border-t border-border/60 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-4 py-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              Tier 1 · Top 6–7 Active
            </span>
            <span className="font-mono font-semibold tabular-nums text-emerald-400">
              {status.tierCounts.tier1} / {status.tierConfig.tier1MaxSymbols}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-muted-foreground">
            <span>Every {Math.round(status.tierConfig.tier1RefreshIntervalMs / 1000)}s</span>
            <span>Refreshed {formatIstShort(status.tierLastRefreshedAt.tier1)}</span>
          </div>
          {status.tier1Symbols.length > 0 && (
            <div className="mt-1.5 truncate font-mono text-[11px] text-foreground/90">
              {status.tier1Symbols.map((s) => s.symbol).join(" · ")}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              Tier 2 · Emerging Candidates
            </span>
            <span className="font-mono font-semibold tabular-nums text-sky-400">
              {status.tierCounts.tier2} / {status.tierConfig.tier2MaxSymbols}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-muted-foreground">
            <span>Every {Math.round(status.tierConfig.tier2RefreshIntervalMs / 1000)}s</span>
            <span>Refreshed {formatIstShort(status.tierLastRefreshedAt.tier2)}</span>
          </div>
          {status.tier2Symbols.length > 0 && (
            <div className="mt-1.5 truncate font-mono text-[11px] text-muted-foreground">
              {status.tier2Symbols
                .slice(0, 6)
                .map((s) => s.symbol)
                .join(" · ")}
              {status.tier2Symbols.length > 6
                ? ` +${status.tier2Symbols.length - 6} more`
                : ""}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              Tier 3 · Broad Market Sweep
            </span>
            <span className="font-mono font-semibold tabular-nums text-muted-foreground">
              {status.tierCounts.tier3} rotating
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-muted-foreground">
            <span>
              Batches of {status.maxSymbolsPerTick} · {Math.round(status.tierConfig.tier3RefreshIntervalMs / 60000)}m cycle
            </span>
            <span>Refreshed {formatIstShort(status.tierLastRefreshedAt.tier3)}</span>
          </div>
          <div className="mt-1.5 truncate text-[11px] text-muted-foreground">
            {status.universeCounts.excluded} excluded · {status.universeCounts.deprioritized} deprioritized
          </div>
        </div>
      </div>

      {/* Expandable Details Drawer: Tier 1/2 Signals, Dynamic Promotions Log, Filtered Reasons */}
      {expanded && (
        <div className="border-t border-border/60 px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Continuous scanner detail views"
              className="inline-flex items-center gap-1 rounded-md bg-secondary/70 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "tiers"}
                onClick={() => setActiveTab("tiers")}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === "tiers"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Tier 1 &amp; Tier 2 Signals ({status.tier1Symbols.length + status.tier2Symbols.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "transitions"}
                onClick={() => setActiveTab("transitions")}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === "transitions"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Promotions &amp; Demotions ({status.recentTransitions.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "filtered"}
                onClick={() => setActiveTab("filtered")}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === "filtered"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Filtered Reasons ({filteredTotal})
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isSweeping}
                onClick={() => handleRunSweep(1)}
                className="rounded border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Sweep Tier 1
              </button>
              <button
                type="button"
                disabled={isSweeping}
                onClick={() => handleRunSweep(3)}
                className="rounded border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Next Broad Batch
              </button>
            </div>
          </div>

          {activeTab === "tiers" && (
            <TierTable
              tier1={status.tier1Symbols}
              tier2={status.tier2Symbols}
            />
          )}

          {activeTab === "transitions" && (
            <TransitionsTable transitions={status.recentTransitions} />
          )}

          {activeTab === "filtered" && (
            <div className="space-y-2 text-xs">
              <p className="text-muted-foreground">
                {status.marketDepthNotice}
              </p>
              {filteredReasonEntries.length === 0 ? (
                <p className="text-muted-foreground">
                  No stocks excluded or deprioritized in the batches scanned so far. Run additional broad batches to inspect full-universe filtering.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredReasonEntries.map(([label, count]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between border-b border-border/50 py-1 text-xs"
                    >
                      <span className="text-foreground">{label}</span>
                      <span className="font-mono font-semibold tabular-nums text-amber-400">
                        {count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function TierTable({
  tier1,
  tier2,
}: {
  tier1: TieredSymbolRecord[];
  tier2: TieredSymbolRecord[];
}) {
  const rows = [...tier1, ...tier2.slice(0, 12)];
  if (rows.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Warm-up sweep in progress — Tier 1 and Tier 2 stocks will appear as verified NSE candles are evaluated.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-border/60 text-[11px] font-medium text-muted-foreground">
            <th className="py-1.5 pr-3">Tier</th>
            <th className="py-1.5 pr-3">Symbol</th>
            <th className="py-1.5 pr-3 text-right">Price</th>
            <th className="py-1.5 pr-3 text-right">Chg %</th>
            <th className="py-1.5 pr-3 text-right">RVOL</th>
            <th className="py-1.5 pr-3 text-right">Score</th>
            <th className="py-1.5 pr-3">Stage</th>
            <th className="py-1.5">Detected Phase 1 Conditions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/40">
          {rows.map((rec) => {
            const up = (rec.changePct ?? 0) >= 0;
            const conditionText =
              rec.detectedSignals.length > 0
                ? rec.detectedSignals
                    .slice(0, 4)
                    .map((s) => s.label)
                    .join(" · ")
                : "Monitoring price/volume";
            return (
              <tr key={rec.symbol} className="hover:bg-secondary/30">
                <td className="py-1.5 pr-3 font-mono font-semibold tabular-nums">
                  <span
                    className={
                      rec.tier === 1 ? "text-emerald-400" : "text-sky-400"
                    }
                  >
                    T{rec.tier}
                  </span>
                </td>
                <td className="py-1.5 pr-3 font-medium">
                  <Link
                    to={`/stock/${encodeURIComponent(rec.symbol)}`}
                    className="text-foreground hover:underline"
                  >
                    {rec.symbol}
                  </Link>
                  <span className="ml-1.5 text-[11px] text-muted-foreground">
                    {rec.sector}
                  </span>
                </td>
                <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-foreground">
                  {rec.lastPrice !== null ? `₹${rec.lastPrice.toFixed(2)}` : "—"}
                </td>
                <td
                  className={`py-1.5 pr-3 text-right font-mono tabular-nums ${
                    rec.changePct === null
                      ? "text-muted-foreground"
                      : up
                        ? "text-emerald-400"
                        : "text-red-400"
                  }`}
                >
                  {rec.changePct !== null
                    ? `${up ? "+" : ""}${rec.changePct.toFixed(2)}%`
                    : "—"}
                </td>
                <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-foreground">
                  {rec.rvol !== null ? `${rec.rvol.toFixed(2)}x` : "—"}
                </td>
                <td className="py-1.5 pr-3 text-right font-mono font-semibold tabular-nums text-foreground">
                  {rec.tradabilityScore}
                </td>
                <td className="py-1.5 pr-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                  {rec.activeStrategyStage}
                </td>
                <td className="py-1.5 text-[11px] text-muted-foreground">
                  {conditionText}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TransitionsTable({
  transitions,
}: {
  transitions: TierTransitionEvent[];
}) {
  if (transitions.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No tier promotions or demotions recorded yet. Dynamic rebalancing occurs after every tier sweep.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-border/60 text-[11px] font-medium text-muted-foreground">
            <th className="py-1.5 pr-3">Time (IST)</th>
            <th className="py-1.5 pr-3">Symbol</th>
            <th className="py-1.5 pr-3">Move</th>
            <th className="py-1.5 pr-3">Action</th>
            <th className="py-1.5">Reason</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/40">
          {transitions.slice(0, 14).map((t) => (
            <tr key={t.id} className="hover:bg-secondary/30">
              <td className="py-1.5 pr-3 font-mono text-[11px] tabular-nums text-muted-foreground whitespace-nowrap">
                {formatIstShort(t.timestamp)}
              </td>
              <td className="py-1.5 pr-3 font-medium text-foreground">
                <Link
                  to={`/stock/${encodeURIComponent(t.symbol)}`}
                  className="hover:underline"
                >
                  {t.symbol}
                </Link>
              </td>
              <td className="py-1.5 pr-3 font-mono text-[11px] tabular-nums text-muted-foreground whitespace-nowrap">
                {String(t.fromTier)} → {String(t.toTier)}
              </td>
              <td
                className={`py-1.5 pr-3 font-mono text-[11px] font-semibold whitespace-nowrap ${
                  t.action === "PROMOTED" || t.action === "REINSTATED"
                    ? "text-emerald-400"
                    : t.action === "EXCLUDED"
                      ? "text-red-400"
                      : "text-amber-400"
                }`}
              >
                {t.action}
              </td>
              <td className="py-1.5 text-[11px] text-muted-foreground">
                {t.reason}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
