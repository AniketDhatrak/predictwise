import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Calendar,
  Database,
  Download,
  History,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import type {
  CorporateActionEvent,
  HistoricalBar,
  HistoricalInterval,
  HistoricalRangePreset,
  HistoricalSummaryStats,
} from "@/lib/historicalAnalytics";

interface HistoricalApiPayload {
  symbol: string;
  yahooSymbol: string;
  exchangeName: string;
  currency: string;
  interval: HistoricalInterval;
  range: HistoricalRangePreset;
  fromDate: string;
  toDate: string;
  windowNote: string;
  source: string;
  fallbackUsed: boolean;
  fetchedAt: string;
  latencyMs: number;
  savedToCandleDbCount: number;
  bars: HistoricalBar[];
  corporateActions: CorporateActionEvent[];
  analytics: HistoricalSummaryStats;
}

interface YahooHistoricalDataPanelProps {
  symbol: string;
}

const RANGE_OPTIONS: Array<{ id: HistoricalRangePreset; label: string }> = [
  { id: "1y", label: "1Y" },
  { id: "3y", label: "3Y" },
  { id: "5y", label: "5Y" },
  { id: "10y", label: "10Y" },
  { id: "max", label: "MAX (All-Time)" },
];

const INTERVAL_OPTIONS: Array<{ id: HistoricalInterval; label: string }> = [
  { id: "1d", label: "Daily" },
  { id: "1wk", label: "Weekly" },
  { id: "1mo", label: "Monthly" },
  { id: "1h", label: "1H (2Y)" },
  { id: "15m", label: "15M (60D)" },
  { id: "5m", label: "5M (60D)" },
];

function formatInr(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return "—";
  return `₹${val.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function YahooHistoricalDataPanel({ symbol }: YahooHistoricalDataPanelProps) {
  const [range, setRange] = useState<HistoricalRangePreset>("max");
  const [interval, setInterval] = useState<HistoricalInterval>("1d");
  const [priceBasis, setPriceBasis] = useState<"close" | "adjClose">("close");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [activeTab, setActiveTab] = useState<"yearly" | "actions">("yearly");
  const [data, setData] = useState<HistoricalApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingDb, setSavingDb] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHistorical = useCallback(
    async (opts?: { refresh?: boolean; backfill?: boolean }) => {
      if (opts?.backfill) setSavingDb(true);
      else setLoading(true);
      setErrorMsg(null);

      try {
        const params = new URLSearchParams({
          interval,
          range,
          ...(customFrom ? { from: customFrom } : {}),
          ...(customTo ? { to: customTo } : {}),
          ...(opts?.backfill ? { backfill: "true" } : {}),
          ...(opts?.refresh ? { refresh: "1" } : {}),
        });
        const res = await apiFetch(
          `/api/market/historical/${encodeURIComponent(symbol)}?${params.toString()}`
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.detail || json.error || `HTTP ${res.status}`);
        }
        setData(json);
        if (opts?.backfill) {
          toast.success(
            `Saved ${Number(json.savedToCandleDbCount || 0).toLocaleString("en-IN")} ${interval} bars (${json.fromDate} → ${json.toDate}) for ${symbol} into Local Candle DB`
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to load Yahoo Finance historical data";
        setErrorMsg(msg);
        if (opts?.backfill) toast.error(msg);
      } finally {
        setLoading(false);
        setSavingDb(false);
      }
    },
    [symbol, interval, range, customFrom, customTo]
  );

  useEffect(() => {
    loadHistorical();
  }, [loadHistorical]);

  // Smoothly downsample chart points for >500 bars while preserving exact first/last points
  const chartSeries = useMemo(() => {
    const bars = data?.bars ?? [];
    if (bars.length === 0) return [];
    const maxPoints = 480;
    const step = bars.length > maxPoints ? Math.ceil(bars.length / maxPoints) : 1;
    const out: Array<{ date: string; price: number; close: number; adjClose: number; volume: number }> = [];
    for (let i = 0; i < bars.length; i += step) {
      const b = bars[i];
      const adj = b.adjClose ?? b.close;
      out.push({
        date: b.date.length > 10 ? b.date.slice(0, 16).replace("T", " ") : b.date,
        price: priceBasis === "adjClose" ? adj : b.close,
        close: b.close,
        adjClose: adj,
        volume: b.volume,
      });
    }
    const last = bars[bars.length - 1];
    const lastDate = last.date.length > 10 ? last.date.slice(0, 16).replace("T", " ") : last.date;
    if (out.length === 0 || out[out.length - 1].date !== lastDate) {
      const adj = last.adjClose ?? last.close;
      out.push({
        date: lastDate,
        price: priceBasis === "adjClose" ? adj : last.close,
        close: last.close,
        adjClose: adj,
        volume: last.volume,
      });
    }
    return out;
  }, [data, priceBasis]);

  const handleDownloadCsv = () => {
    const params = new URLSearchParams({
      interval,
      range,
      format: "csv",
      ...(customFrom ? { from: customFrom } : {}),
      ...(customTo ? { to: customTo } : {}),
    });
    const url = `/api/market/historical/${encodeURIComponent(symbol)}?${params.toString()}`;
    const link = document.createElement("a");
    link.href = url;
    link.download = `${symbol}_${interval}_${range}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success(`Downloading ${data?.bars.length.toLocaleString("en-IN") ?? ""} historical OHLCV bars as CSV`);
  };

  const stats = data?.analytics;
  const isPositive = (stats?.totalReturnPct ?? 0) >= 0;
  const canPersistToDb = interval === "1d" || interval === "15m" || interval === "5m";

  return (
    <section
      id="yahoo-historical-explorer"
      aria-label="Yahoo Finance Free All-Time Historical Market Data"
      className="rounded-lg border border-border bg-card p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-foreground">
              <History className="h-4 w-4 text-primary" />
              All-Time Historical Market Data (Yahoo Finance Free API)
            </h2>
            {data && (
              <span className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                {data.yahooSymbol} · {data.bars.length.toLocaleString("en-IN")} bars · {data.latencyMs}ms
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {data?.windowNote ??
              "Zero-key free historical OHLCV with split/dividend adjusted closes, all-time daily history back to listing/1996, 2-year hourly bars, and 60-day intraday candles."}
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={!data || data.bars.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-secondary/80 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>

          {canPersistToDb && (
            <button
              type="button"
              onClick={() => loadHistorical({ backfill: true })}
              disabled={savingDb || loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20 disabled:opacity-50"
            >
              <Database className="h-3.5 w-3.5" />
              {savingDb ? "Saving..." : "Save to Candle DB"}
            </button>
          )}

          <button
            type="button"
            onClick={() => loadHistorical({ refresh: true })}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Controls Row: Range Presets, Interval, Price Basis, Custom Date Range */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Range selector */}
          <div className="inline-flex flex-wrap rounded-md border border-border bg-background p-0.5 text-xs">
            {RANGE_OPTIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setCustomFrom("");
                  setCustomTo("");
                  setRange(r.id);
                }}
                className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  range === r.id && !customFrom && !customTo
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          {/* Interval selector */}
          <div className="inline-flex flex-wrap rounded-md border border-border bg-background p-0.5 text-xs">
            {INTERVAL_OPTIONS.map((iv) => (
              <button
                key={iv.id}
                type="button"
                onClick={() => setInterval(iv.id)}
                className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                  interval === iv.id
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {iv.label}
              </button>
            ))}
          </div>

          {/* Close vs Adj Close */}
          <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
            {(
              [
                { id: "close", label: "Close" },
                { id: "adjClose", label: "Adj. Close" },
              ] as const
            ).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setPriceBasis(b.id)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  priceBasis === b.id
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom YYYY-MM-DD range */}
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          <Calendar className="h-3.5 w-3.5" />
          <input
            type="date"
            aria-label="Historical start date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground"
          />
          <span>→</span>
          <input
            type="date"
            aria-label="Historical end date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* 6-KPI Historical Summary Strip */}
      {stats && (
        <div
          data-testid="yahoo-historical-kpis"
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 font-mono tabular-nums"
        >
          <div className="rounded-md border border-border bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">History Span</div>
            <div className="mt-0.5 text-xs font-bold text-foreground">
              {stats.firstDate ?? "—"} → {stats.lastDate ?? "—"}
            </div>
            <div className="text-[10px] text-muted-foreground">
              {stats.yearsCovered} yrs · {stats.totalBars.toLocaleString("en-IN")} bars
            </div>
          </div>

          <div className="rounded-md border border-border bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">Total Return / CAGR</div>
            <div
              className={`mt-0.5 flex items-center gap-1 text-xs font-bold ${
                isPositive ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {isPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
              {stats.totalReturnPct != null
                ? `${stats.totalReturnPct >= 0 ? "+" : ""}${stats.totalReturnPct.toLocaleString("en-IN")}%`
                : "—"}
            </div>
            <div className="text-[10px] text-muted-foreground">
              CAGR: {stats.cagrPct != null ? `${stats.cagrPct >= 0 ? "+" : ""}${stats.cagrPct}%/yr` : "N/A (<6m)"}
            </div>
          </div>

          <div className="rounded-md border border-emerald-500/25 bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">Period High (ATH)</div>
            <div className="mt-0.5 text-xs font-bold text-emerald-400">
              {formatInr(stats.allTimeHigh?.price)}
            </div>
            <div className="text-[10px] text-muted-foreground">{stats.allTimeHigh?.date ?? "—"}</div>
          </div>

          <div className="rounded-md border border-border bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">Period Low (ATL)</div>
            <div className="mt-0.5 text-xs font-bold text-foreground">
              {formatInr(stats.allTimeLow?.price)}
            </div>
            <div className="text-[10px] text-muted-foreground">{stats.allTimeLow?.date ?? "—"}</div>
          </div>

          <div className="rounded-md border border-red-500/25 bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">Max Drawdown</div>
            <div className="mt-0.5 text-xs font-bold text-red-400">
              {stats.maxDrawdownPct != null ? `${stats.maxDrawdownPct.toFixed(2)}%` : "—"}
            </div>
            <div className="text-[10px] text-muted-foreground">
              Ann. Vol: {stats.annualizedVolatilityPct != null ? `${stats.annualizedVolatilityPct}%` : "—"}
            </div>
          </div>

          <div className="rounded-md border border-border bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">Corporate Actions</div>
            <div className="mt-0.5 text-xs font-bold text-foreground">
              {stats.dividendCount} Divs · {stats.splitCount} Splits
            </div>
            <div className="text-[10px] text-muted-foreground">
              Avg Vol: {stats.avgVolume != null ? stats.avgVolume.toLocaleString("en-IN") : "—"}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Multi-Year Historical Chart */}
      <div className="rounded-md border border-border bg-background/40 p-3">
        {loading ? (
          <div className="h-64 animate-pulse rounded bg-muted/40" />
        ) : chartSeries.length > 0 ? (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSeries} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="yahooHistFill" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={isPositive ? "#10b981" : "#ef4444"}
                      stopOpacity={0.32}
                    />
                    <stop
                      offset="95%"
                      stopColor={isPositive ? "#10b981" : "#ef4444"}
                      stopOpacity={0.02}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                  minTickGap={42}
                  tickLine={false}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                  tickFormatter={(v: number) => `₹${v.toLocaleString("en-IN")}`}
                  width={72}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    borderColor: "#334155",
                    borderRadius: "6px",
                    fontSize: "11px",
                  }}
                  formatter={(value: number) => [
                    formatInr(value),
                    priceBasis === "adjClose" ? "Adj. Close" : "Close",
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="price"
                  stroke={isPositive ? "#10b981" : "#ef4444"}
                  strokeWidth={1.75}
                  fill="url(#yahooHistFill)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="py-10 text-center text-xs text-muted-foreground">
            No historical OHLCV bars returned for this date range.
          </div>
        )}
      </div>

      {/* Year-by-Year Returns & Corporate Actions Tabs */}
      {stats && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab("yearly")}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  activeTab === "yearly"
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Year-by-Year Returns ({stats.yearlyReturns.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("actions")}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  activeTab === "actions"
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Dividends &amp; Splits ({data?.corporateActions.length ?? 0})
              </button>
            </div>
            <span className="font-mono text-[10px] text-muted-foreground">
              Source: {data?.source}
            </span>
          </div>

          {activeTab === "yearly" ? (
            <div className="max-h-64 overflow-y-auto rounded-md border border-border">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-border bg-muted/70 text-[11px] text-muted-foreground backdrop-blur">
                  <tr>
                    <th className="px-3 py-2 font-medium">Year</th>
                    <th className="px-2 py-2 text-right font-medium">Open</th>
                    <th className="px-2 py-2 text-right font-medium">High</th>
                    <th className="px-2 py-2 text-right font-medium">Low</th>
                    <th className="px-2 py-2 text-right font-medium">Close</th>
                    <th className="px-2 py-2 text-right font-medium">Annual Return</th>
                    <th className="px-2 py-2 text-right font-medium">Intra-Year Max DD</th>
                    <th className="px-3 py-2 text-right font-medium">Bars</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                  {stats.yearlyReturns.map((row) => (
                    <tr key={row.year} className="hover:bg-muted/20">
                      <td className="px-3 py-1.5 font-semibold text-foreground">{row.year}</td>
                      <td className="px-2 py-1.5 text-right text-muted-foreground">₹{row.open.toFixed(2)}</td>
                      <td className="px-2 py-1.5 text-right text-foreground">₹{row.high.toFixed(2)}</td>
                      <td className="px-2 py-1.5 text-right text-foreground">₹{row.low.toFixed(2)}</td>
                      <td className="px-2 py-1.5 text-right font-semibold text-foreground">₹{row.close.toFixed(2)}</td>
                      <td
                        className={`px-2 py-1.5 text-right font-semibold ${
                          row.returnPct >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {row.returnPct >= 0 ? "+" : ""}
                        {row.returnPct.toFixed(2)}%
                      </td>
                      <td className="px-2 py-1.5 text-right text-red-300">
                        {row.maxDrawdownPct.toFixed(2)}%
                      </td>
                      <td className="px-3 py-1.5 text-right text-muted-foreground">{row.tradingBars}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto rounded-md border border-border">
              {(data?.corporateActions.length ?? 0) === 0 ? (
                <div className="p-4 text-xs text-muted-foreground">
                  No dividend or split events returned in this interval/date window.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-border bg-muted/70 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Ex-Date</th>
                      <th className="px-2 py-2 font-medium">Event</th>
                      <th className="px-3 py-2 text-right font-medium">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                    {data?.corporateActions.map((ev, idx) => (
                      <tr key={`${ev.type}-${ev.timestamp}-${idx}`}>
                        <td className="px-3 py-1.5 text-foreground">{ev.date}</td>
                        <td className="px-2 py-1.5 font-sans">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              ev.type === "SPLIT"
                                ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                            }`}
                          >
                            {ev.type}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-right text-foreground">
                          {ev.type === "DIVIDEND"
                            ? `₹${(ev.amount ?? 0).toFixed(2)} / share`
                            : `Ratio ${ev.ratioLabel ?? "—"}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
