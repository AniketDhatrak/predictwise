import { useState, useCallback, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Loader2,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  AlertTriangle,
  Activity,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import AIChatPanel from "@/components/AIChatPanel";
import { apiFetch } from "@/lib/apiClient";
import type { UniverseStockItem } from "@/types/market";

interface ParsedSectorRow {
  sector: string;
  changePct: number;
  trend: "Bullish" | "Neutral" | "Bearish";
  momentum: "Strong" | "Moderate" | "Weak";
  lastPrice: number | null;
  source: string;
  constituents: UniverseStockItem[];
}

interface OverviewApiResponse {
  fetchedAt: string;
  marketOpenIst: boolean;
  regime: string;
  breadth: {
    advancers: number | null;
    decliners: number | null;
    unchanged: number | null;
    ratio: number | null;
    source: string;
  };
  sectors: unknown;
}

const trendColors: Record<string, string> = {
  Bullish: "text-emerald-400 bg-emerald-500/10 border-emerald-500/30",
  Neutral: "text-amber-300 bg-amber-500/10 border-amber-500/30",
  Bearish: "text-red-400 bg-red-500/10 border-red-500/30",
};

function extractMcpSectors(raw: unknown): Array<{ name: string; changePct: number; lastPrice: number | null }> {
  const out: Array<{ name: string; changePct: number; lastPrice: number | null }> = [];
  if (!raw) return out;

  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "object" && raw !== null
      ? (Array.isArray((raw as Record<string, unknown>).sectors)
          ? ((raw as Record<string, unknown>).sectors as unknown[])
          : Array.isArray((raw as Record<string, unknown>).data)
            ? ((raw as Record<string, unknown>).data as unknown[])
            : Array.isArray((raw as Record<string, unknown>).indices)
              ? ((raw as Record<string, unknown>).indices as unknown[])
              : [])
      : [];

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = String(rec.sector ?? rec.index ?? rec.name ?? rec.indexName ?? "").trim();
    const changePct = Number(
      rec.changePct ?? rec.percentChange ?? rec.pChange ?? rec.change_pct ?? rec.changePercent ?? NaN
    );
    const lastPrice = Number(rec.last ?? rec.lastPrice ?? rec.value ?? rec.price ?? NaN);
    if (name && Number.isFinite(changePct)) {
      out.push({
        name,
        changePct: Math.round(changePct * 100) / 100,
        lastPrice: Number.isFinite(lastPrice) ? lastPrice : null,
      });
    }
  }
  return out;
}

const SectorAnalysisPage = () => {
  const [overview, setOverview] = useState<OverviewApiResponse | null>(null);
  const [universe, setUniverse] = useState<UniverseStockItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalysis = useCallback(async (force = false) => {
    setIsLoading(true);
    setError(null);
    try {
      const [ovRes, uniRes] = await Promise.all([
        apiFetch("/api/market/overview"),
        apiFetch(`/api/stocks/universe${force ? "?refresh=1" : ""}`),
      ]);
      if (!ovRes.ok) {
        const err = await ovRes.json().catch(() => ({}));
        throw new Error(err.error || `Overview HTTP ${ovRes.status}`);
      }
      setOverview(await ovRes.json());
      if (uniRes.ok) {
        const uniJson = await uniRes.json();
        setUniverse(uniJson.stocks ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load live NSE sector data");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalysis(false);
  }, [fetchAnalysis]);

  const rows: ParsedSectorRow[] = useMemo(() => {
    const bySector = new Map<string, UniverseStockItem[]>();
    for (const s of universe) {
      const arr = bySector.get(s.sector) ?? [];
      arr.push(s);
      bySector.set(s.sector, arr);
    }

    const mcpSectors = extractMcpSectors(overview?.sectors);
    if (mcpSectors.length > 0) {
      return mcpSectors
        .map((m) => {
          const trend: "Bullish" | "Neutral" | "Bearish" =
            m.changePct > 0.35 ? "Bullish" : m.changePct < -0.35 ? "Bearish" : "Neutral";
          const momentum: "Strong" | "Moderate" | "Weak" =
            Math.abs(m.changePct) >= 1.2 ? "Strong" : Math.abs(m.changePct) >= 0.4 ? "Moderate" : "Weak";
          const norm = m.name.toLowerCase();
          const constituents = universe.filter((u) => norm.includes(u.sector.toLowerCase()));
          return {
            sector: m.name,
            changePct: m.changePct,
            trend,
            momentum,
            lastPrice: m.lastPrice,
            source: "NSE CM Market Live MCP (~1–3m delayed)",
            constituents,
          };
        })
        .sort((a, b) => b.changePct - a.changePct);
    }

    // Fallback: aggregate strictly from live verified NSE universe quotes (zero mock data)
    return Array.from(bySector.entries())
      .map(([sector, items]) => {
        const avg = items.reduce((sum, x) => sum + x.changePercent, 0) / items.length;
        const changePct = Math.round(avg * 100) / 100;
        const trend: "Bullish" | "Neutral" | "Bearish" =
          changePct > 0.35 ? "Bullish" : changePct < -0.35 ? "Bearish" : "Neutral";
        const momentum: "Strong" | "Moderate" | "Weak" =
          Math.abs(changePct) >= 1.2 ? "Strong" : Math.abs(changePct) >= 0.4 ? "Moderate" : "Weak";
        return {
          sector,
          changePct,
          trend,
          momentum,
          lastPrice: null,
          source: `Verified NSE Universe (${items.length} live equities)`,
          constituents: items.sort((a, b) => b.changePercent - a.changePercent),
        };
      })
      .sort((a, b) => b.changePct - a.changePct);
  }, [overview, universe]);

  const bullishCount = rows.filter((s) => s.trend === "Bullish").length;
  const bearishCount = rows.filter((s) => s.trend === "Bearish").length;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="container mx-auto space-y-6 px-4 py-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Live NSE Sector Analysis</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Real exchange sectoral performance from NSE CM Market Live MCP &amp; verified NSE OHLCV feeds · Forward sector signals are UNBACKTESTED
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            {overview?.fetchedAt && (
              <span className="font-mono text-muted-foreground tabular-nums">
                Synced {new Date(overview.fetchedAt).toLocaleTimeString("en-IN")} IST
              </span>
            )}
            <button
              type="button"
              onClick={() => fetchAnalysis(true)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-300">
            <AlertTriangle className="mr-1.5 inline h-4 w-4" />
            {error}
          </div>
        )}

        {isLoading && rows.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            Loading verified NSE sector telemetry...
          </div>
        ) : (
          <div className="space-y-6">
            {/* Summary Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-card p-4 text-center">
                <p className="text-[10px] uppercase text-muted-foreground">Sectors Tracked</p>
                <p className="mt-1 font-mono text-2xl font-bold text-primary">{rows.length}</p>
              </div>
              <div className="rounded-lg border border-border bg-card p-4 text-center">
                <p className="text-[10px] uppercase text-muted-foreground">Bullish (&gt; +0.35%)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-400">{bullishCount}</p>
              </div>
              <div className="rounded-lg border border-border bg-card p-4 text-center">
                <p className="text-[10px] uppercase text-muted-foreground">Bearish (&lt; -0.35%)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-red-400">{bearishCount}</p>
              </div>
              <div className="rounded-lg border border-border bg-card p-4 text-center">
                <p className="text-[10px] uppercase text-muted-foreground">Nifty Regime</p>
                <p className="mt-1 flex items-center justify-center gap-1 font-mono text-sm font-bold text-foreground">
                  <Activity className="h-3.5 w-3.5 text-primary" />
                  {overview?.regime ?? "unknown"}
                </p>
              </div>
            </div>

            {/* Heatmap Grid */}
            <section className="rounded-lg border border-border bg-card p-4">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Live Sector Performance Heatmap
              </h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                {rows.map((s) => {
                  const bg =
                    s.changePct > 1.0
                      ? "bg-emerald-500/20 border-emerald-500/30"
                      : s.changePct > 0
                        ? "bg-emerald-500/10 border-emerald-500/20"
                        : s.changePct > -0.5
                          ? "bg-amber-500/10 border-amber-500/20"
                          : "bg-red-500/10 border-red-500/20";
                  return (
                    <div key={s.sector} className={`rounded-lg border p-3 text-center ${bg}`}>
                      <p className="text-xs font-semibold text-foreground">{s.sector}</p>
                      <p
                        className={`mt-1 font-mono text-base font-bold tabular-nums ${
                          s.changePct >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {s.changePct >= 0 ? "+" : ""}
                        {s.changePct.toFixed(2)}%
                      </p>
                      <span
                        className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          trendColors[s.trend]
                        }`}
                      >
                        {s.trend} · {s.momentum}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Detailed Sector Constituents */}
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Verified Sector Breakdown &amp; Live NSE Constituents
              </h2>
              {rows.map((s) => (
                <div key={s.sector} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                          s.changePct >= 0 ? "bg-emerald-500/10" : "bg-red-500/10"
                        }`}
                      >
                        {s.changePct >= 0 ? (
                          <TrendingUp className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <TrendingDown className="h-4 w-4 text-red-400" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-foreground">{s.sector}</p>
                        <p className="text-[11px] text-muted-foreground">{s.source}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      {s.lastPrice !== null && (
                        <span className="text-xs text-muted-foreground">
                          Index: {s.lastPrice.toLocaleString("en-IN")}
                        </span>
                      )}
                      <span
                        className={`text-sm font-bold ${
                          s.changePct >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {s.changePct >= 0 ? "+" : ""}
                        {s.changePct.toFixed(2)}%
                      </span>
                    </div>
                  </div>

                  {s.constituents.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-border/60 pt-3">
                      {s.constituents.map((c) => (
                        <Link
                          key={c.symbol}
                          to={`/stock/${encodeURIComponent(c.symbol)}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background/60 px-2.5 py-1 font-mono text-[11px] hover:border-primary/40"
                        >
                          <span className="font-bold text-foreground">{c.symbol}</span>
                          <span className="text-muted-foreground">₹{c.price.toFixed(1)}</span>
                          <span className={c.changePercent >= 0 ? "text-emerald-400" : "text-red-400"}>
                            {c.changePercent >= 0 ? "+" : ""}
                            {c.changePercent.toFixed(2)}%
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </section>
          </div>
        )}
      </main>
      <AIChatPanel />
    </div>
  );
};

export default SectorAnalysisPage;
