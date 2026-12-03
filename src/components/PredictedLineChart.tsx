import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Clock,
  GitBranch,
  History,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Hourglass,
  Eye,
  EyeOff,
  Play,
  PlusCircle,
  Layers,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/apiClient";
import {
  comparePredictionSnapshots,
  type ForecastDirection,
  type SnapshotWithOutcome,
  type PredictionHistoryAccuracySummary,
  type PredictionOutcomeStatus,
} from "@/lib/predictionSnapshotEngine";

interface ActualCandlePoint {
  timestamp: number;
  isoTime: string;
  timeLabelIst: string;
  sessionDateIst: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface PredictionHistoryApiResponse {
  symbol: string;
  activeSessionDate: string;
  latestCandleSession: string;
  availableSessions: string[];
  marketOpenIst: boolean;
  activeMarketSlot: { sessionDateIst: string; slotTimeIst: string } | null;
  scheduler: {
    running: boolean;
    modelVersion?: string;
    storageBackend?: string;
    lastTickAt: string | null;
    lastSlotExecuted: string | null;
    activeMarketSlotIst: string | null;
    trackedSymbolCount: number;
    trackedSymbols?: Array<{ symbol: string; isWatchlist?: boolean }>;
  };
  actualCandles: ActualCandlePoint[];
  snapshots: SnapshotWithOutcome[];
  sessionAccuracy: PredictionHistoryAccuracySummary;
  overallSymbolAccuracy: PredictionHistoryAccuracySummary;
  missedIntervals: Array<{
    id: string;
    sessionDateIst: string;
    slotTimeIst: string;
    reason: string;
  }>;
  dataSource: string;
  delayNotice: string;
}

interface PredictedLineChartProps {
  symbol: string;
}

const OLDER_VERSION_COLORS = [
  "#60a5fa", // blue
  "#c084fc", // purple
  "#f472b6", // pink
  "#fb923c", // orange
  "#38bdf8", // sky
  "#a78bfa", // violet
  "#facc15", // yellow
  "#94a3b8", // slate
];

const STATUS_BADGE: Record<PredictionOutcomeStatus, string> = {
  CORRECT: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  PARTIALLY_CORRECT: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  INCORRECT: "border-red-500/40 bg-red-500/15 text-red-300",
  PENDING: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  EXPIRED: "border-border bg-muted/60 text-muted-foreground",
};

interface ChartRow {
  ts: number;
  timeLabel: string;
  actualPrice?: number;
  latestRange?: [number, number];
  [versionKey: string]: number | string | [number, number] | undefined;
}

export default function PredictedLineChart({ symbol }: PredictedLineChartProps) {
  const [data, setData] = useState<PredictionHistoryApiResponse | null>(null);
  const [selectedSession, setSelectedSession] = useState<string>("LATEST");
  const [triggerFilter, setTriggerFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [togglingWatchlist, setTogglingWatchlist] = useState(false);

  // Version visibility & Phase 7 comparison controls
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [latestOnly, setLatestOnly] = useState(false);
  const [flipsOnly, setFlipsOnly] = useState(false);
  const [directionFilter, setDirectionFilter] = useState<ForecastDirection | "ALL">("ALL");
  const [patternFilter, setPatternFilter] = useState<string>("ALL");
  const [aiConsensusFilter, setAiConsensusFilter] = useState<string>("ALL");
  const [showVersionCompare, setShowVersionCompare] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [showAccuracyBreakdowns, setShowAccuracyBreakdowns] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        session: selectedSession,
        trigger: triggerFilter,
      });
      const res = await apiFetch(`/api/predictions/snapshots/${encodeURIComponent(symbol)}?${qs.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as PredictionHistoryApiResponse;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [symbol, selectedSession, triggerFilter]);

  useEffect(() => {
    setSelectedSession("LATEST");
    setHiddenIds(new Set());
    setHighlightedId(null);
  }, [symbol]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const isWatchlist = useMemo(() => {
    return Boolean(
      data?.scheduler?.trackedSymbols?.find((t) => t.symbol === symbol)?.isWatchlist
    );
  }, [data?.scheduler?.trackedSymbols, symbol]);

  const handleToggleWatchlist = async () => {
    setTogglingWatchlist(true);
    try {
      const res = await apiFetch(`/api/predictions/watchlist/${encodeURIComponent(symbol)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isWatchlist: !isWatchlist }),
      });
      if (!res.ok) {
        toast.error("Could not update scheduler watchlist priority");
        return;
      }
      toast.success(
        !isWatchlist
          ? `${symbol} prioritized in Node scheduler Watchlist queue (Priority 100)`
          : `${symbol} moved back to standard tracked queue (Priority 50)`
      );
      await loadHistory();
    } finally {
      setTogglingWatchlist(false);
    }
  };

  const handleCaptureSnapshot = async () => {
    setCapturing(true);
    try {
      const res = await apiFetch(`/api/predictions/snapshots/${encodeURIComponent(symbol)}/generate`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Unable to capture prediction snapshot");
        return;
      }
      toast.success(
        `Saved immutable v${json.snapshot?.versionNumber} (${json.snapshot?.direction} 15m forecast · ${json.snapshot?.modelVersion ?? "v2.1"})`
      );
      await loadHistory();
    } finally {
      setCapturing(false);
    }
  };

  const handleCausalBackfill = async () => {
    setBackfilling(true);
    try {
      const res = await apiFetch(
        `/api/predictions/snapshots/${encodeURIComponent(symbol)}/causal-backfill`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        toast.error(json.message || json.error || "Unable to run causal 15m session replay");
        return;
      }
      toast.success(json.message);
      await loadHistory();
    } finally {
      setBackfilling(false);
    }
  };

  const snapshots = useMemo(() => data?.snapshots ?? [], [data]);
  const latestSnapshotId = snapshots.length > 0 ? snapshots[snapshots.length - 1].snapshot.id : null;

  // Detect direction flips between consecutive immutable versions
  const flipIds = useMemo(() => {
    const set = new Set<string>();
    for (let i = 1; i < snapshots.length; i++) {
      if (snapshots[i].snapshot.direction !== snapshots[i - 1].snapshot.direction) {
        set.add(snapshots[i].snapshot.id);
        set.add(snapshots[i - 1].snapshot.id);
      }
    }
    return set;
  }, [snapshots]);

  // Phase 7 comparison summary across Bullish / Bearish / Pattern / AI outputs
  const comparisonSummary = useMemo(
    () =>
      comparePredictionSnapshots(snapshots, {
        direction: directionFilter,
        patternMode: patternFilter,
        aiConsensus: aiConsensusFilter,
      }),
    [snapshots, directionFilter, patternFilter, aiConsensusFilter]
  );

  // Determine which immutable versions are currently plotted on the overlay chart
  const visibleSnapshots = useMemo(() => {
    const allowedIds = new Set(comparisonSummary.filteredItems.map((i) => i.snapshot.id));
    return snapshots.filter((item) => {
      if (!allowedIds.has(item.snapshot.id)) return false;
      if (latestOnly && item.snapshot.id !== latestSnapshotId) return false;
      if (flipsOnly && !flipIds.has(item.snapshot.id)) return false;
      if (hiddenIds.has(item.snapshot.id)) return false;
      return true;
    });
  }, [
    snapshots,
    comparisonSummary.filteredItems,
    latestOnly,
    flipsOnly,
    latestSnapshotId,
    flipIds,
    hiddenIds,
  ]);

  const snapshotByKey = useMemo(() => {
    const map = new Map<string, SnapshotWithOutcome>();
    for (const item of snapshots) {
      map.set(`v_${item.snapshot.id}`, item);
    }
    return map;
  }, [snapshots]);

  // Merge actual verified 5m candle timeline + every visible immutable forecast path onto a unified sorted timeline
  const { chartRows, yDomain } = useMemo(() => {
    const rowMap = new Map<number, ChartRow>();
    const roundToMin = (ms: number) => Math.round(ms / 60_000) * 60_000;

    const getOrCreate = (tsMs: number, label: string): ChartRow => {
      const key = roundToMin(tsMs);
      let row = rowMap.get(key);
      if (!row) {
        row = { ts: key, timeLabel: label };
        rowMap.set(key, row);
      }
      return row;
    };

    const prices: number[] = [];

    for (const c of data?.actualCandles ?? []) {
      const row = getOrCreate(c.timestamp, c.timeLabelIst);
      row.actualPrice = c.close;
      prices.push(c.close);
    }

    for (const item of visibleSnapshots) {
      const s = item.snapshot;
      const key = `v_${s.id}`;
      const isLatest = s.id === latestSnapshotId;

      // Anchor forecast path at its exact generation timestamp & starting price
      const startRow = getOrCreate(s.generatedAtMs, s.slotTimeIst);
      startRow[key] = s.startPrice;
      prices.push(s.startPrice);
      if (isLatest) {
        startRow.latestRange = [s.startPrice, s.startPrice];
      }

      // Plot projected +5m, +10m, +15m points
      for (const pt of s.projectedPath) {
        const ptRow = getOrCreate(pt.timestamp, pt.timeLabelIst);
        ptRow[key] = pt.price;
        prices.push(pt.price);
        if (isLatest) {
          ptRow.latestRange = [pt.rangeLow, pt.rangeHigh];
          prices.push(pt.rangeLow, pt.rangeHigh);
        }
      }
    }

    const sorted = Array.from(rowMap.values()).sort((a, b) => a.ts - b.ts);
    const minP = prices.length > 0 ? Math.min(...prices) : 0;
    const maxP = prices.length > 0 ? Math.max(...prices) : 100;
    const pad = Math.max(0.5, (maxP - minP) * 0.08);
    return {
      chartRows: sorted,
      yDomain: [Math.floor((minP - pad) * 100) / 100, Math.ceil((maxP + pad) * 100) / 100] as [
        number,
        number,
      ],
    };
  }, [data?.actualCandles, visibleSnapshots, latestSnapshotId]);

  const toggleVersion = (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const accuracy = data?.sessionAccuracy;
  const activeDetailItem =
    (highlightedId ? snapshots.find((s) => s.snapshot.id === highlightedId) : null) ??
    (snapshots.length > 0 ? snapshots[snapshots.length - 1] : null);

  return (
    <section
      aria-label="Predicted Line Chart and Immutable 15-Minute Forecast History"
      className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-4"
    >
      {/* Header & Actions */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <GitBranch className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">
              Predicted Line Chart — Immutable 15-Minute Forecast History ({symbol})
            </h2>
            <span className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary">
              APPEND-ONLY · {snapshots.length} VERSION{snapshots.length === 1 ? "" : "S"}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Separate from the Price Chart · Every 15m NSE forecast (09:15–15:15 IST, stops 15:30 IST)
            is stored immutably alongside actual verified prices for side-by-side comparison.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleWatchlist}
            disabled={togglingWatchlist}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              isWatchlist
                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${isWatchlist ? "fill-amber-400 text-amber-400" : ""}`} />
            {isWatchlist ? "Watchlist Priority" : "Prioritize Watchlist"}
          </button>
          <button
            type="button"
            onClick={handleCaptureSnapshot}
            disabled={capturing}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            {capturing ? "Capturing..." : "Capture Immutable Snapshot"}
          </button>
          <button
            type="button"
            onClick={handleCausalBackfill}
            disabled={backfilling}
            title="Runs the strictly causal 15-minute forecast engine step-by-step on verified 5m OHLCV candles from the latest trading session (zero future leakage)"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/50 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5 text-primary" />
            {backfilling ? "Running Causal Replay..." : "Causal 15m Session Replay"}
          </button>
          <button
            type="button"
            onClick={loadHistory}
            disabled={loading}
            aria-label="Refresh prediction history"
            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Filters Row: Session Filter, Trigger Filter, Mode Toggles, Scheduler Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-muted-foreground">
            <History className="h-3.5 w-3.5" />
            <span>Session:</span>
            <select
              aria-label="Filter prediction session date"
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="rounded-md border border-border bg-background px-2 py-1 font-mono text-xs text-foreground"
            >
              <option value="LATEST">
                Latest ({data?.activeSessionDate && data.activeSessionDate !== "ALL" ? data.activeSessionDate : "Today"})
              </option>
              {(data?.availableSessions ?? []).map((sess) => (
                <option key={sess} value={sess}>
                  {sess}
                </option>
              ))}
              <option value="ALL">All Historical Sessions</option>
            </select>
          </label>

          <select
            aria-label="Filter prediction trigger source"
            value={triggerFilter}
            onChange={(e) => setTriggerFilter(e.target.value)}
            className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
          >
            <option value="ALL">All Triggers</option>
            <option value="SCHEDULED_15M">Live 15m Schedule</option>
            <option value="ON_DEMAND">On-Demand Snapshots</option>
            <option value="CAUSAL_BACKFILL">Causal Session Replay</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setLatestOnly((v) => !v);
              setFlipsOnly(false);
            }}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
              latestOnly
                ? "border-primary bg-primary/15 text-primary"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            Latest Only
          </button>
          <button
            type="button"
            onClick={() => {
              setFlipsOnly((v) => !v);
              setLatestOnly(false);
            }}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
              flipsOnly
                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            Direction Flips ({Math.floor(flipIds.size / 2)})
          </button>
          {hiddenIds.size > 0 && (
            <button
              type="button"
              onClick={() => setHiddenIds(new Set())}
              className="rounded-md border border-border px-2 py-1 text-[11px] text-primary hover:bg-muted"
            >
              Show All ({snapshots.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
          <Clock className="h-3.5 w-3.5 text-primary" />
          <span>
            {data?.marketOpenIst
              ? `Auto-15m Active (${data.activeMarketSlot?.slotTimeIst ?? "Live"} IST)`
              : "Auto-15m Standby (Runs 09:15–15:15 IST · Stops 15:30 IST)"}
          </span>
        </div>
      </div>

      {/* Phase 7 Comparison Controls: Bullish / Bearish / Pattern / AI Outputs & Side-by-Side Compare */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-y border-border/70 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Compare predictions by direction">
          <span className="mr-1 text-[11px] font-medium text-muted-foreground">Compare:</span>
          {(
            [
              { id: "ALL", label: `All (${comparisonSummary.totalCount})` },
              { id: "BULLISH", label: `Bullish (${comparisonSummary.bullishCount})` },
              { id: "BEARISH", label: `Bearish (${comparisonSummary.bearishCount})` },
              { id: "NEUTRAL", label: `Neutral (${comparisonSummary.neutralCount})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDirectionFilter(opt.id)}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                directionFilter === opt.id
                  ? opt.id === "BULLISH"
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : opt.id === "BEARISH"
                      ? "border-red-500/50 bg-red-500/15 text-red-300"
                      : "border-primary bg-primary/15 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}

          <select
            aria-label="Filter predictions by detected chart pattern"
            value={patternFilter}
            onChange={(e) => setPatternFilter(e.target.value)}
            className="rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground"
          >
            <option value="ALL">All Patterns</option>
            <option value="PATTERN_ONLY">
              Pattern-Backed Only ({comparisonSummary.patternBackedCount})
            </option>
            {comparisonSummary.availablePatterns.map((pat) => (
              <option key={pat} value={pat}>
                Pattern: {pat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter predictions by AI model consensus"
            value={aiConsensusFilter}
            onChange={(e) => setAiConsensusFilter(e.target.value)}
            className="rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground"
          >
            <option value="ALL">All AI Outputs</option>
            {comparisonSummary.availableAiConsensuses.map((cons) => (
              <option key={cons} value={cons}>
                AI: {cons.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowVersionCompare((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
            showVersionCompare
              ? "border-primary bg-primary/15 text-primary"
              : "border-border bg-secondary/40 text-foreground hover:bg-secondary"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          {showVersionCompare
            ? "Hide Version & AI Comparison Table"
            : "Compare Versions & AI Outputs"}
        </button>
      </div>

      {/* Interactive Overlay Chart (Actual Price + All Immutable Forecast Versions) */}
      <div className="rounded-md border border-border bg-background/60 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-foreground font-medium">
              <span className="h-0.5 w-4 bg-white inline-block" />
              Actual Verified Price (5m OHLCV)
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-emerald-400 inline-block" />
              Latest Forecast Path (+5m/+10m/+15m &amp; ATR Range)
            </span>
            <span className="inline-flex items-center gap-1.5 text-blue-400">
              <span className="h-0.5 w-4 border-t border-dashed border-blue-400 inline-block" />
              Historical Immutable Versions ({Math.max(0, visibleSnapshots.length - 1)})
            </span>
          </div>
          <span className="font-mono text-[10px]">
            Hover chart or click any version chip below to inspect forecast vs actual outcome
          </span>
        </div>

        {chartRows.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground">
            <Layers className="h-6 w-6 opacity-40" />
            <p>No verified 5m candles or snapshots loaded for this session yet.</p>
          </div>
        ) : (
          <div className="h-[340px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartRows} margin={{ top: 10, right: 16, left: 6, bottom: 5 }}>
                <CartesianGrid stroke="hsl(222, 20%, 16%)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="timeLabel"
                  tick={{ fill: "hsl(215, 15%, 58%)", fontSize: 10 }}
                  minTickGap={22}
                />
                <YAxis
                  domain={yDomain}
                  tick={{ fill: "hsl(215, 15%, 58%)", fontSize: 10 }}
                  width={68}
                  tickFormatter={(v: number) => `₹${v.toFixed(1)}`}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const actualEntry = payload.find((p) => p.dataKey === "actualPrice");
                    const versionEntries = payload.filter((p) =>
                      String(p.dataKey || "").startsWith("v_")
                    );

                    return (
                      <div className="max-w-xs rounded-lg border border-border bg-card/95 p-3 text-xs shadow-xl backdrop-blur">
                        <div className="flex items-center justify-between border-b border-border pb-1.5 font-mono">
                          <span className="font-semibold text-foreground">{label} IST</span>
                          {actualEntry?.value != null && (
                            <span className="font-bold text-white">
                              Actual: ₹{Number(actualEntry.value).toFixed(2)}
                            </span>
                          )}
                        </div>
                        {versionEntries.length === 0 ? (
                          <div className="mt-1.5 text-[11px] text-muted-foreground">
                            No forecast path overlaps this timestamp.
                          </div>
                        ) : (
                          <div className="mt-2 space-y-2 max-h-60 overflow-y-auto">
                            {versionEntries.slice(0, 6).map((entry) => {
                              const item = snapshotByKey.get(String(entry.dataKey));
                              if (!item) return null;
                              const { snapshot: s, outcome: o } = item;
                              return (
                                <div
                                  key={s.id}
                                  className="rounded border border-border/70 bg-background/80 p-2 text-[11px]"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono font-bold text-foreground">
                                      v{s.versionNumber} · {s.slotTimeIst} IST
                                    </span>
                                    <span
                                      className={`rounded border px-1 py-0.2 text-[9px] font-semibold ${
                                        STATUS_BADGE[o.status]
                                      }`}
                                    >
                                      {o.status.replace("_", " ")}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex items-center justify-between font-mono">
                                    <span
                                      className={
                                        s.direction === "BULLISH"
                                          ? "text-emerald-400 font-semibold"
                                          : s.direction === "BEARISH"
                                            ? "text-red-400 font-semibold"
                                            : "text-amber-300 font-semibold"
                                      }
                                    >
                                      {s.direction} ({s.probabilityPct.toFixed(0)}% · Conf {s.confidenceScore})
                                    </span>
                                    <span className="text-foreground">
                                      Path: ₹{Number(entry.value).toFixed(2)}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 text-[10px] text-muted-foreground font-mono">
                                    15m Target: ₹{s.targetPrice.toFixed(2)} (Range ₹{s.expectedRangeLow.toFixed(1)}–₹
                                    {s.expectedRangeHigh.toFixed(1)})
                                  </div>
                                  {o.actualEndPrice !== null && (
                                    <div className="mt-0.5 text-[10px] font-mono text-muted-foreground">
                                      Actual +15m: ₹{o.actualEndPrice.toFixed(2)} · Err{" "}
                                      {o.priceErrorPct?.toFixed(2)}%
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }}
                />

                {/* Expected ATR range envelope for the latest prediction */}
                <Area
                  type="monotone"
                  dataKey="latestRange"
                  stroke="none"
                  fill="rgba(16, 185, 129, 0.12)"
                  isAnimationActive={false}
                  connectNulls
                />

                {/* Actual Verified Market Price Movement */}
                <Line
                  type="monotone"
                  dataKey="actualPrice"
                  name="Actual Price"
                  stroke="#f8fafc"
                  strokeWidth={2.2}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />

                {/* All Visible Immutable Historical & Latest Forecast Paths */}
                {visibleSnapshots.map((item, idx) => {
                  const s = item.snapshot;
                  const isLatest = s.id === latestSnapshotId;
                  const isHighlighted = highlightedId === s.id;
                  const color = isLatest
                    ? s.direction === "BEARISH"
                      ? "#f87171"
                      : s.direction === "BULLISH"
                        ? "#10b981"
                        : "#fbbf24"
                    : OLDER_VERSION_COLORS[idx % OLDER_VERSION_COLORS.length];

                  return (
                    <Line
                      key={s.id}
                      type="monotone"
                      dataKey={`v_${s.id}`}
                      name={`v${s.versionNumber} (${s.slotTimeIst})`}
                      stroke={color}
                      strokeWidth={isLatest || isHighlighted ? 2.6 : 1.5}
                      strokeDasharray={isLatest ? "6 3" : "3 3"}
                      strokeOpacity={
                        highlightedId && !isHighlighted && !isLatest ? 0.25 : isLatest ? 1 : 0.72
                      }
                      dot={{ r: isLatest || isHighlighted ? 3.5 : 2, fill: color }}
                      activeDot={{ r: 5 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  );
                })}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Empty-State Callout when no snapshots exist yet for this symbol */}
      {snapshots.length === 0 && !loading && (
        <div className="rounded-md border border-border bg-muted/20 p-4 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong className="text-foreground">
              No immutable 15-minute prediction versions stored yet for {symbol}.
            </strong>{" "}
            During live NSE hours (09:15–15:15 IST), snapshots generate automatically every 15 minutes.
            Right now you can click <strong>Capture Immutable Snapshot</strong> or{" "}
            <strong>Causal 15m Session Replay</strong> to run the strictly causal engine on verified
            5m OHLCV candles from the latest NSE session.
          </div>
        </div>
      )}

      {/* Individual Version Toggle Chips */}
      {snapshots.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="font-semibold text-foreground">
              Toggle / Highlight Individual Prediction Versions (Immutable)
            </span>
            <span>Click chip to inspect · Eye icon toggles chart line</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {snapshots.map((item, idx) => {
              const s = item.snapshot;
              const o = item.outcome;
              const isLatest = s.id === latestSnapshotId;
              const isHidden = hiddenIds.has(s.id);
              const isSelected = highlightedId === s.id;
              const color = isLatest
                ? s.direction === "BEARISH"
                  ? "#f87171"
                  : s.direction === "BULLISH"
                    ? "#10b981"
                    : "#fbbf24"
                : OLDER_VERSION_COLORS[idx % OLDER_VERSION_COLORS.length];

              return (
                <div
                  key={s.id}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-mono transition-colors ${
                    isSelected
                      ? "border-primary bg-primary/15 text-foreground"
                      : isHidden
                        ? "border-border/50 bg-background/40 text-muted-foreground opacity-50"
                        : "border-border bg-background/80 text-foreground"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setHighlightedId(isSelected ? null : s.id)}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="font-semibold">v{s.versionNumber}</span>
                    <span className="text-muted-foreground">{s.slotTimeIst}</span>
                    <span
                      className={
                        s.direction === "BULLISH"
                          ? "text-emerald-400"
                          : s.direction === "BEARISH"
                            ? "text-red-400"
                            : "text-amber-300"
                      }
                    >
                      {s.direction === "BULLISH" ? "↑" : s.direction === "BEARISH" ? "↓" : "→"}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {o.status === "CORRECT"
                        ? "✓"
                        : o.status === "PARTIALLY_CORRECT"
                          ? "~"
                          : o.status === "INCORRECT"
                            ? "✕"
                            : o.status === "PENDING"
                              ? "…"
                              : "exp"}
                    </span>
                    {isLatest && (
                      <span className="rounded bg-primary/20 px-1 text-[9px] font-bold text-primary">
                        LATEST
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={isHidden ? `Show v${s.versionNumber}` : `Hide v${s.versionNumber}`}
                    onClick={() => toggleVersion(s.id)}
                    className="ml-0.5 text-muted-foreground hover:text-foreground"
                  >
                    {isHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected / Latest Version Full Inspection Card */}
      {activeDetailItem && (
        <div className="rounded-md border border-border bg-background/60 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
            <div className="flex flex-wrap items-center gap-2 font-mono">
              <span className="font-bold text-foreground">
                Version v{activeDetailItem.snapshot.versionNumber}
              </span>
              <span className="text-muted-foreground">
                {activeDetailItem.snapshot.sessionDateIst} · {activeDetailItem.snapshot.slotTimeIst} IST
                → +15m
              </span>
              <span className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {activeDetailItem.snapshot.triggerType.replace(/_/g, " ")}
              </span>
              <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">
                {activeDetailItem.snapshot.modelVersion ?? "pw-causal-15m-v2.1"}
              </span>
              <span className="text-muted-foreground">
                Strategy: {activeDetailItem.snapshot.strategyName}
              </span>
            </div>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                STATUS_BADGE[activeDetailItem.outcome.status]
              }`}
            >
              {activeDetailItem.outcome.status.replace(/_/g, " ")}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2.5 font-mono text-[11px] tabular-nums sm:grid-cols-5">
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Start → +15m Target</div>
              <div className="font-semibold text-foreground">
                ₹{activeDetailItem.snapshot.startPrice.toFixed(2)} → ₹
                {activeDetailItem.snapshot.targetPrice.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Expected Range</div>
              <div className="font-semibold text-foreground">
                ₹{activeDetailItem.snapshot.expectedRangeLow.toFixed(2)} – ₹
                {activeDetailItem.snapshot.expectedRangeHigh.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Direction &amp; Prob</div>
              <div className="font-semibold text-foreground">
                {activeDetailItem.snapshot.direction} ·{" "}
                {activeDetailItem.snapshot.probabilityPct.toFixed(1)}% (Conf{" "}
                {activeDetailItem.snapshot.confidenceScore})
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Actual +15m Close</div>
              <div className="font-semibold text-foreground">
                {activeDetailItem.outcome.actualEndPrice !== null
                  ? `₹${activeDetailItem.outcome.actualEndPrice.toFixed(2)} (${
                      (activeDetailItem.outcome.actualMovePct ?? 0) >= 0 ? "+" : ""
                    }${activeDetailItem.outcome.actualMovePct?.toFixed(2)}%)`
                  : "Pending / Expired"}
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Path MAE / Brier</div>
              <div className="font-semibold text-foreground">
                {activeDetailItem.outcome.pathMaePct !== null
                  ? `${activeDetailItem.outcome.pathMaePct.toFixed(2)}%`
                  : "—"}{" "}
                /{" "}
                {activeDetailItem.outcome.brierScore !== null
                  ? activeDetailItem.outcome.brierScore.toFixed(3)
                  : "—"}
              </div>
            </div>
          </div>

          {/* Phase 7 Extended 14-Field Context Grid: Technical Setup, Detected Pattern, News Context, Multi-AI Output */}
          <div className="mt-2.5 grid grid-cols-1 gap-2.5 border-t border-border/60 pt-2.5 text-[11px] md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded border border-border/60 bg-card/70 p-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Technical Setup
              </div>
              <div className="mt-0.5 text-foreground">
                {activeDetailItem.snapshot.technicalSetup ||
                  `${activeDetailItem.snapshot.direction} intraday structure · VWAP ${
                    activeDetailItem.snapshot.indicators.vwap != null
                      ? `₹${activeDetailItem.snapshot.indicators.vwap.toFixed(1)}`
                      : "N/A"
                  }`}
              </div>
              <div className="mt-1 font-mono text-[10px] text-muted-foreground tabular-nums">
                RSI {activeDetailItem.snapshot.indicators.rsi14?.toFixed(1) ?? "—"} · ATR ₹
                {activeDetailItem.snapshot.indicators.atr14?.toFixed(2) ?? "—"} · RVOL{" "}
                {activeDetailItem.snapshot.indicators.relativeVolume?.toFixed(2) ?? "—"}x
              </div>
            </div>

            <div className="rounded border border-border/60 bg-card/70 p-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Detected Pattern
              </div>
              <div className="mt-0.5 font-semibold text-foreground">
                {activeDetailItem.snapshot.detectedPattern?.name || "No Confirmed Pattern"}
              </div>
              <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                Stage: {activeDetailItem.snapshot.detectedPattern?.stage ?? "NONE"} · Bias:{" "}
                {activeDetailItem.snapshot.detectedPattern?.bias ?? "NEUTRAL"}
              </div>
            </div>

            <div className="rounded border border-border/60 bg-card/70 p-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                News &amp; Market Context
              </div>
              <div className="mt-0.5 text-foreground line-clamp-2">
                {activeDetailItem.snapshot.newsContext?.topHeadline ||
                  "No stock-specific catalyst recorded at snapshot time"}
              </div>
              <div className="mt-1 font-mono text-[10px] text-muted-foreground tabular-nums">
                News: {activeDetailItem.snapshot.newsContext?.impact ?? "NONE"} (
                {activeDetailItem.snapshot.newsContext?.headlineCount ?? 0}) · NIFTY{" "}
                {activeDetailItem.snapshot.marketContext.niftyChangePct >= 0 ? "+" : ""}
                {activeDetailItem.snapshot.marketContext.niftyChangePct.toFixed(2)}% (
                {activeDetailItem.snapshot.marketContext.regime})
              </div>
            </div>

            <div className="rounded border border-border/60 bg-card/70 p-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                AI Model Analysis
              </div>
              {activeDetailItem.snapshot.aiAnalysis ? (
                <>
                  <div className="mt-0.5 font-mono font-semibold text-foreground tabular-nums">
                    {activeDetailItem.snapshot.aiAnalysis.consensus.replace(/_/g, " ")} ·{" "}
                    {activeDetailItem.snapshot.aiAnalysis.confidence}% conf ·{" "}
                    {activeDetailItem.snapshot.aiAnalysis.agreementPct}% agree
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                    Tech:{activeDetailItem.snapshot.aiAnalysis.technicalAi} · News:
                    {activeDetailItem.snapshot.aiAnalysis.newsAi} · Mkt:
                    {activeDetailItem.snapshot.aiAnalysis.marketAi} · Pat:
                    {activeDetailItem.snapshot.aiAnalysis.patternAi} · Risk:
                    {activeDetailItem.snapshot.aiAnalysis.riskAi}
                  </div>
                </>
              ) : (
                <div className="mt-0.5 text-muted-foreground">
                  Legacy pre-Phase 7 snapshot (no Multi-AI vector stored)
                </div>
              )}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              <strong className="text-foreground">Rationale:</strong>{" "}
              {activeDetailItem.snapshot.rationale}
            </span>
            <span>{activeDetailItem.outcome.notes}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/50 pt-2 font-mono text-[10px] text-muted-foreground tabular-nums">
            <span>
              Data:{" "}
              {activeDetailItem.snapshot.dataTimestamp
                ? new Date(activeDetailItem.snapshot.dataTimestamp).toLocaleTimeString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })
                : "—"}{" "}
              IST
            </span>
            <span>
              Received:{" "}
              {activeDetailItem.snapshot.receivedAt
                ? new Date(activeDetailItem.snapshot.receivedAt).toLocaleTimeString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })
                : "—"}{" "}
              IST
            </span>
            <span>
              Last Closed Bar:{" "}
              {activeDetailItem.snapshot.lastCompletedCandleAt
                ? new Date(activeDetailItem.snapshot.lastCompletedCandleAt).toLocaleTimeString(
                    "en-IN",
                    { timeZone: "Asia/Kolkata" },
                  )
                : "—"}{" "}
              IST
            </span>
            <span>
              Delay:{" "}
              {typeof activeDetailItem.snapshot.delayMs === "number"
                ? `${Math.round(activeDetailItem.snapshot.delayMs / 1000)}s`
                : "—"}
            </span>
            <span>Missing Bars: {activeDetailItem.snapshot.missingCandleCount ?? 0}</span>
            <span>
              Quality Flags:{" "}
              {activeDetailItem.snapshot.dataQualityFlags.length > 0
                ? activeDetailItem.snapshot.dataQualityFlags.join(", ")
                : "CLEAN"}
            </span>
          </div>
        </div>
      )}

      {/* Phase 7 Side-by-Side Earlier vs New Predictions, Pattern & AI Model Outputs Comparison Table */}
      {showVersionCompare && (
        <div className="rounded-md border border-border bg-background/60 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
            <div>
              <h3 className="text-xs font-bold text-foreground">
                Immutable Version Comparison — Earlier vs Latest · Patterns · Multi-AI Outputs vs Actual Price
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Outcomes are stored separately from immutable prediction snapshots; historical records are never overwritten.
              </p>
            </div>
            {comparisonSummary.earlierSnapshot && comparisonSummary.latestSnapshot && (
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-muted-foreground">
                <span>
                  v{comparisonSummary.earlierSnapshot.snapshot.versionNumber} → v
                  {comparisonSummary.latestSnapshot.snapshot.versionNumber} Target Shift:{" "}
                  <strong className="text-foreground">
                    {comparisonSummary.targetShiftPct !== null
                      ? `${comparisonSummary.targetShiftPct >= 0 ? "+" : ""}${comparisonSummary.targetShiftPct.toFixed(2)}%`
                      : "—"}
                  </strong>
                </span>
                <span>
                  Dir Flip:{" "}
                  <strong className={comparisonSummary.directionChanged ? "text-amber-300" : "text-emerald-400"}>
                    {comparisonSummary.directionChanged ? "YES" : "NO"}
                  </strong>
                </span>
                <span>
                  AI Shift:{" "}
                  <strong className={comparisonSummary.aiConsensusChanged ? "text-amber-300" : "text-foreground"}>
                    {comparisonSummary.aiConsensusChanged ? "CHANGED" : "STABLE"}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {comparisonSummary.filteredItems.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No immutable snapshots match the active Direction / Pattern / AI Consensus filters.
            </p>
          ) : (
            <div className="overflow-x-auto rounded border border-border/80">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-border bg-muted/30 text-[10px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-2.5 py-2 font-medium">Ver / IST</th>
                    <th className="px-2.5 py-2 font-medium">Direction &amp; Prob</th>
                    <th className="px-2.5 py-2 font-medium text-right">Start → Target</th>
                    <th className="px-2.5 py-2 font-medium text-right">Actual +15m</th>
                    <th className="px-2.5 py-2 font-medium">Detected Pattern</th>
                    <th className="px-2.5 py-2 font-medium">Multi-AI Outputs</th>
                    <th className="px-2.5 py-2 font-medium">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono tabular-nums">
                  {comparisonSummary.filteredItems
                    .slice()
                    .reverse()
                    .slice(0, 25)
                    .map(({ snapshot: s, outcome: o }) => (
                      <tr
                        key={s.id}
                        onClick={() => setHighlightedId(s.id)}
                        className={`cursor-pointer hover:bg-muted/20 ${
                          highlightedId === s.id ? "bg-primary/10" : ""
                        }`}
                      >
                        <td className="px-2.5 py-2 whitespace-nowrap text-foreground">
                          v{s.versionNumber} · {s.slotTimeIst}
                          <div className="text-[9px] text-muted-foreground">{s.modelVersion}</div>
                        </td>
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          <span
                            className={
                              s.direction === "BULLISH"
                                ? "font-semibold text-emerald-400"
                                : s.direction === "BEARISH"
                                  ? "font-semibold text-red-400"
                                  : "font-semibold text-amber-300"
                            }
                          >
                            {s.direction}
                          </span>{" "}
                          <span className="text-muted-foreground">{s.probabilityPct.toFixed(0)}%</span>
                        </td>
                        <td className="px-2.5 py-2 text-right whitespace-nowrap text-foreground">
                          ₹{s.startPrice.toFixed(1)} → ₹{s.targetPrice.toFixed(1)}
                        </td>
                        <td className="px-2.5 py-2 text-right whitespace-nowrap text-foreground">
                          {o.actualEndPrice !== null
                            ? `₹${o.actualEndPrice.toFixed(1)} (${(o.actualMovePct ?? 0) >= 0 ? "+" : ""}${o.actualMovePct?.toFixed(2)}%)`
                            : "Pending"}
                        </td>
                        <td className="px-2.5 py-2 font-sans text-foreground">
                          {s.detectedPattern?.name || "None"}
                          {s.detectedPattern && s.detectedPattern.stage !== "NONE" && (
                            <span className="ml-1 font-mono text-[9px] text-muted-foreground">
                              ({s.detectedPattern.stage})
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2 text-[10px] text-muted-foreground">
                          {s.aiAnalysis ? (
                            <div>
                              <span className="font-semibold text-foreground">
                                {s.aiAnalysis.consensus.replace(/_/g, " ")} ({s.aiAnalysis.agreementPct}%)
                              </span>
                              <div>
                                T:{s.aiAnalysis.technicalAi.slice(0, 4)} · N:{s.aiAnalysis.newsAi.slice(0, 4)} · M:
                                {s.aiAnalysis.marketAi.slice(0, 4)} · P:{s.aiAnalysis.patternAi.slice(0, 4)} · R:
                                {s.aiAnalysis.riskAi.slice(0, 4)}
                              </div>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          <span className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${STATUS_BADGE[o.status]}`}>
                            {o.status.replace(/_/g, " ")}
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Transparent Outcome Tracking & Historical Accuracy KPIs */}
      {accuracy && (
        <div className="space-y-3 border-t border-border pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-foreground">
                Causal 15-Minute Outcome Tracking &amp; Accuracy
              </span>
              <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                {accuracy.isExperimental ? `EXPERIMENTAL (N=${accuracy.completedCount} < 30)` : `CALIBRATED (N=${accuracy.completedCount})`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowAccuracyBreakdowns((v) => !v)}
              className="text-xs font-medium text-primary hover:underline"
            >
              {showAccuracyBreakdowns
                ? "Hide Strategy & Time-of-Day Breakdown"
                : "Inspect Accuracy by Strategy & Time of Day"}
            </button>
          </div>

          {/* 6 Outcome Status Counts + Quantitative Accuracy Metrics */}
          <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums sm:grid-cols-4 lg:grid-cols-8">
            <div className="rounded border border-border/80 bg-background/60 p-2">
              <div className="flex items-center gap-1 font-sans text-[10px] text-amber-300">
                <Hourglass className="h-3 w-3" /> Pending
              </div>
              <div className="mt-0.5 font-bold text-foreground">{accuracy.pendingCount}</div>
            </div>
            <div className="rounded border border-border/80 bg-background/60 p-2">
              <div className="font-sans text-[10px] text-muted-foreground">Completed</div>
              <div className="mt-0.5 font-bold text-foreground">{accuracy.completedCount}</div>
            </div>
            <div className="rounded border border-border/80 bg-background/60 p-2">
              <div className="flex items-center gap-1 font-sans text-[10px] text-emerald-400">
                <CheckCircle2 className="h-3 w-3" /> Correct
              </div>
              <div className="mt-0.5 font-bold text-emerald-400">{accuracy.correctCount}</div>
            </div>
            <div className="rounded border border-border/80 bg-background/60 p-2">
              <div className="font-sans text-[10px] text-cyan-400">Partial</div>
              <div className="mt-0.5 font-bold text-cyan-400">{accuracy.partiallyCorrectCount}</div>
            </div>
            <div className="rounded border border-border/80 bg-background/60 p-2">
              <div className="flex items-center gap-1 font-sans text-[10px] text-red-400">
                <XCircle className="h-3 w-3" /> Incorrect
              </div>
              <div className="mt-0.5 font-bold text-red-400">{accuracy.incorrectCount}</div>
            </div>
            <div className="rounded border border-border/80 bg-background/60 p-2">
              <div className="flex items-center gap-1 font-sans text-[10px] text-muted-foreground">
                <AlertTriangle className="h-3 w-3" /> Expired
              </div>
              <div className="mt-0.5 font-bold text-muted-foreground">{accuracy.expiredCount}</div>
            </div>
            <div className="rounded border border-border/80 bg-background/60 p-2">
              <div className="font-sans text-[10px] text-muted-foreground">Dir. Accuracy</div>
              <div className="mt-0.5 font-bold text-foreground">
                {accuracy.directionalAccuracyPct !== null ? `${accuracy.directionalAccuracyPct}%` : "—"}
              </div>
            </div>
            <div className="rounded border border-border/80 bg-background/60 p-2">
              <div className="font-sans text-[10px] text-muted-foreground">Path MAE / Brier</div>
              <div className="mt-0.5 font-bold text-foreground">
                {accuracy.meanPathMaePct !== null ? `${accuracy.meanPathMaePct}%` : "—"} /{" "}
                {accuracy.brierScore !== null ? accuracy.brierScore.toFixed(3) : "—"}
              </div>
            </div>
          </div>

          {showAccuracyBreakdowns && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="rounded-md border border-border bg-background/50 p-3">
                <h4 className="mb-2 text-xs font-semibold text-foreground">
                  Accuracy by Strategy
                </h4>
                {accuracy.byStrategy.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No evaluated snapshots yet.</p>
                ) : (
                  <div className="space-y-1.5 text-[11px] font-mono">
                    {accuracy.byStrategy.map((b) => (
                      <div
                        key={b.key}
                        className="flex items-center justify-between border-b border-border/50 pb-1 last:border-b-0"
                      >
                        <span className="font-sans text-foreground truncate pr-2">{b.key}</span>
                        <span className="text-muted-foreground whitespace-nowrap">
                          N={b.completed} · Dir {b.directionalAccuracyPct ?? "—"}% · Err{" "}
                          {b.meanPriceErrorPct ?? "—"}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-md border border-border bg-background/50 p-3">
                <h4 className="mb-2 text-xs font-semibold text-foreground">
                  Accuracy by Time of Day (IST)
                </h4>
                {accuracy.byTimeOfDay.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No evaluated snapshots yet.</p>
                ) : (
                  <div className="space-y-1.5 text-[11px] font-mono">
                    {accuracy.byTimeOfDay.map((b) => (
                      <div
                        key={b.key}
                        className="flex items-center justify-between border-b border-border/50 pb-1 last:border-b-0"
                      >
                        <span className="font-sans text-foreground truncate pr-2">{b.key}</span>
                        <span className="text-muted-foreground whitespace-nowrap">
                          N={b.completed} · Dir {b.directionalAccuracyPct ?? "—"}% · Brier{" "}
                          {b.brierScore?.toFixed(3) ?? "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
