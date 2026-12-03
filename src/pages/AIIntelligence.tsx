import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Newspaper,
  RefreshCw,
  ShieldCheck,
  ExternalLink,
  AlertTriangle,
  History,
  Filter,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import NotificationCenterPanel from "@/components/NotificationCenterPanel";
import type { AlertPriority, PricedInStatus, SourceTrustTier } from "@/lib/fourLayerEngine";
import { apiFetch } from "@/lib/apiClient";

interface LiveNewsEventItem {
  id: string;
  headline: string;
  summary: string;
  source: string;
  sourceUrl: string;
  trustTier: SourceTrustTier;
  publishedAt: string;
  detectedAt: string;
  eventType: string;
  priority: AlertPriority;
  materialityScore: number;
  directSymbols: string[];
  indirectSymbols: string[];
  relatedStocks?: string[];
  beneficiaries: string[];
  negativelyAffected: string[];
  sector: string;
  scope: "INDIAN_CORPORATE" | "INDIAN_REGULATORY" | "GLOBAL_MACRO";
  expectedDirection: "BULLISH" | "BEARISH" | "NEUTRAL";
  pricedInStatus: PricedInStatus;
  pricedInRationale: string;
  shortTermImplication: string;
  longerTermImplication: string;
  impactHorizon?: "SHORT_TERM" | "LONGER_TERM" | "BOTH";
  estimatedIntradayImpactPct?: number | null;
  expectedHorizon: string;
  technicalValidation?: {
    validated: boolean;
    symbolChecked: string | null;
    priceResponsePct: number | null;
    volumeRatio: number | null;
    vwapAligned: boolean | null;
    signalAllowed: boolean;
    statusLabel:
      | "TECHNICAL_CONFIRMED"
      | "HEADLINE_ONLY_NO_SIGNAL"
      | "PRICE_CONFLICTS_NEWS"
      | "NO_LIVE_OHLCV";
    reason: string;
  };
  isActionable: boolean;
  historicalAnalogues: {
    sampleSize: number;
    isExperimental: boolean;
    reactionDistribution: {
      m15MedianPct: number | null;
      eodMedianPct: number | null;
      nextSessionMedianPct: number | null;
    };
    directionalProbabilities: {
      bullishPct: number;
      bearishPct: number;
      neutralPct: number;
    };
  };
}

const PRIORITY_STYLE: Record<AlertPriority, string> = {
  P1: "border-red-500/50 bg-red-500/15 text-red-300",
  P2: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  P3: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  P4: "border-border bg-secondary text-muted-foreground",
};

const PRICED_STYLE: Record<PricedInStatus, string> = {
  EARLY: "text-emerald-400",
  "PARTIALLY PRICED": "text-cyan-400",
  LATE: "text-amber-400",
  OVEREXTENDED: "text-red-400",
  "NO TRADE": "text-muted-foreground",
};

export default function AIIntelligence() {
  const [events, setEvents] = useState<LiveNewsEventItem[]>([]);
  const [sourcesSucceeded, setSourcesSucceeded] = useState<string[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<AlertPriority | "ALL">("ALL");
  const [scopeFilter, setScopeFilter] = useState<string>("ALL");

  const loadNews = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/news/live${force ? "?refresh=1" : ""}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || json.error || "Failed to fetch live verified news");
      setEvents(json.events ?? []);
      setSourcesSucceeded(json.sourcesSucceeded ?? []);
      setFetchedAt(json.fetchedAt ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "News aggregator unreachable");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNews(false);
  }, [loadNews]);

  const filtered = events.filter((e) => {
    if (priorityFilter !== "ALL" && e.priority !== priorityFilter) return false;
    if (scopeFilter !== "ALL" && e.scope !== scopeFilter) return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="container mx-auto space-y-6 px-4 py-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
              <Newspaper className="h-6 w-6 text-primary" />
              Live News Intelligence &amp; Historical Event Matching
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Real RBI, SEBI, NSE/BSE corporate, GDELT global macro &amp; financial news feeds · Deduplicated, prompt-injection sanitized, mapped to NSE symbols &amp; historical analogues
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {fetchedAt && (
              <span className="font-mono text-muted-foreground tabular-nums">
                Synced{" "}
                {new Date(fetchedAt).toLocaleTimeString("en-IN", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                  hour12: false,
                  timeZone: "Asia/Kolkata",
                })}{" "}
                IST
              </span>
            )}
            <button
              type="button"
              onClick={() => loadNews(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh Feeds
            </button>
          </div>
        </div>

        {/* Chrome Push & Watchlist Controls */}
        <NotificationCenterPanel />

        {/* Verified Source Summary & Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter news by priority">
            <span className="mr-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Filter className="h-3.5 w-3.5" />
              Priority:
            </span>
            {(["ALL", "P1", "P2", "P3", "P4"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriorityFilter(p)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  priorityFilter === p
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {p === "ALL" ? `All (${events.length})` : p}
              </button>
            ))}

            <span className="mx-2 text-muted-foreground">|</span>

            {[
              { id: "ALL", label: "All Scopes" },
              { id: "INDIAN_CORPORATE", label: "NSE/BSE Corporate" },
              { id: "INDIAN_REGULATORY", label: "RBI / SEBI" },
              { id: "GLOBAL_MACRO", label: "Global Macro" },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScopeFilter(s.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  scopeFilter === s.id
                    ? "bg-secondary text-foreground border border-primary/40"
                    : "border border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {sourcesSucceeded.length > 0 && (
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Live sources: {sourcesSucceeded.join(" · ")}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4" />
              Live News Feeds Unavailable
            </div>
            <p className="mt-1 text-xs">{error}</p>
          </div>
        )}

        {loading && events.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-lg border border-border bg-card/60" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-8 text-center text-xs text-muted-foreground">
            No verified news events match the selected filters. Try switching priority to &ldquo;All&rdquo; or refreshing feeds.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((evt) => {
              const primarySym = evt.directSymbols[0] || evt.indirectSymbols[0] || "RELIANCE";
              const hist = evt.historicalAnalogues;
              return (
                <article
                  key={evt.id}
                  className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold ${PRIORITY_STYLE[evt.priority]}`}>
                          {evt.priority}
                        </span>
                        <span className="font-semibold text-foreground">{evt.source}</span>
                        <span aria-hidden="true" className="text-muted-foreground">·</span>
                        <span className="text-muted-foreground">{evt.trustTier.replace(/_/g, " ")}</span>
                        <span aria-hidden="true" className="text-muted-foreground">·</span>
                        <span className="text-muted-foreground">{evt.sector}</span>
                        <span aria-hidden="true" className="text-muted-foreground">·</span>
                        <span className="font-mono tabular-nums text-muted-foreground">
                          {new Date(evt.publishedAt).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                            timeZone: "Asia/Kolkata",
                          })}{" "}
                          IST
                        </span>
                        {evt.technicalValidation && (
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                              evt.technicalValidation.statusLabel === "TECHNICAL_CONFIRMED"
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : evt.technicalValidation.statusLabel === "PRICE_CONFLICTS_NEWS"
                                  ? "border-red-500/40 bg-red-500/15 text-red-300"
                                  : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                            }`}
                          >
                            {evt.technicalValidation.statusLabel === "TECHNICAL_CONFIRMED"
                              ? "Technical Confirmed"
                              : evt.technicalValidation.statusLabel === "PRICE_CONFLICTS_NEWS"
                                ? "Price Conflicts News — No Signal"
                                : "Headline Only — No Signal"}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold leading-snug text-foreground">{evt.headline}</h3>
                    </div>

                    <div className="text-right text-xs shrink-0">
                      <div className="text-[11px] text-muted-foreground">Priced-In Status</div>
                      <div className={`font-mono font-bold ${PRICED_STYLE[evt.pricedInStatus]}`}>
                        {evt.pricedInStatus}
                      </div>
                      {evt.estimatedIntradayImpactPct !== null && evt.estimatedIntradayImpactPct !== undefined && (
                        <div className="mt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
                          Est. Intraday Impact: {evt.estimatedIntradayImpactPct > 0 ? "+" : ""}
                          {evt.estimatedIntradayImpactPct.toFixed(1)}%
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Mapped Symbols & Historical Analogue Distribution */}
                  <div className="mt-3 grid grid-cols-1 gap-3 border-y border-border/70 py-2.5 text-xs md:grid-cols-3">
                    <div>
                      <div className="text-[11px] text-muted-foreground">Affected NSE Stocks</div>
                      <div className="mt-0.5 font-mono text-foreground">
                        {evt.directSymbols.length > 0
                          ? `Direct: ${evt.directSymbols.join(", ")}`
                          : "Macro / Sector Catalyst"}
                        {evt.indirectSymbols.length > 0 && (
                          <span className="text-muted-foreground"> · Indirect: {evt.indirectSymbols.slice(0, 4).join(", ")}</span>
                        )}
                      </div>
                      {(evt.beneficiaries.length > 0 || evt.negativelyAffected.length > 0) && (
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {evt.beneficiaries.length > 0 && (
                            <span className="text-emerald-400">Beneficiaries: {evt.beneficiaries.slice(0, 3).join(", ")}</span>
                          )}
                          {evt.negativelyAffected.length > 0 && (
                            <span className="ml-2 text-red-400">Exposed: {evt.negativelyAffected.slice(0, 3).join(", ")}</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        <History className="h-3 w-3 text-primary" />
                        Historical Analogues ({evt.eventType.replace(/_/g, " ")})
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums text-foreground">
                        N = {hist.sampleSize}{" "}
                        {hist.isExperimental && <span className="text-amber-400">(EXPERIMENTAL)</span>} · EOD Median:{" "}
                        <span
                          className={
                            (hist.reactionDistribution.eodMedianPct ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"
                          }
                        >
                          {hist.reactionDistribution.eodMedianPct !== null
                            ? `${hist.reactionDistribution.eodMedianPct > 0 ? "+" : ""}${hist.reactionDistribution.eodMedianPct}%`
                            : "N/A"}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                        Bull {hist.directionalProbabilities.bullishPct}% · Bear {hist.directionalProbabilities.bearishPct}% · Neutral {hist.directionalProbabilities.neutralPct}%
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-muted-foreground">Short vs Longer-Term Implication</div>
                      <p className="mt-0.5 text-[11px] text-foreground">{evt.shortTermImplication}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{evt.expectedHorizon}</p>
                    </div>
                  </div>

                  {/* Footer Actions & Phase 11 Technical Validation Note */}
                  {evt.technicalValidation && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        <strong className="text-foreground">OHLCV Check:</strong> {evt.technicalValidation.reason}
                      </span>
                      {evt.technicalValidation.priceResponsePct !== null && (
                        <span className="font-mono tabular-nums">
                          {evt.technicalValidation.symbolChecked}:{" "}
                          {evt.technicalValidation.priceResponsePct >= 0 ? "+" : ""}
                          {evt.technicalValidation.priceResponsePct.toFixed(2)}%
                          {evt.technicalValidation.volumeRatio !== null
                            ? ` · Vol ${evt.technicalValidation.volumeRatio.toFixed(2)}x`
                            : ""}
                          {evt.technicalValidation.vwapAligned !== null
                            ? ` · VWAP ${evt.technicalValidation.vwapAligned ? "Aligned" : "Opposed"}`
                            : ""}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] text-muted-foreground">
                      Materiality {evt.materialityScore}/10 · {evt.pricedInRationale}
                    </span>
                    <div className="flex items-center gap-3">
                      {evt.sourceUrl && (
                        <a
                          href={evt.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                        >
                          Source
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <Link
                        to={`/stock/${primarySym}?tab=four-layer&headline=${encodeURIComponent(evt.headline)}`}
                        className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 font-medium text-primary hover:bg-primary/20 whitespace-nowrap"
                      >
                        Open 4-Layer Analysis ({primarySym})
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
