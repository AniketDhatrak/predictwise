import { useState } from "react";
import { RefreshCw, ShieldAlert, ShieldCheck, Clock, Radio, KeyRound } from "lucide-react";

export interface ProviderStatusItem {
  id: string;
  name: string;
  role: string;
  status: "HEALTHY" | "DEGRADED" | "DISCONNECTED" | "READY_FOR_CREDENTIALS";
  isDelayed: boolean;
  delayNotice: string;
  latencyMs: number | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  requestsTotal: number;
  errorCount: number;
  cacheHits: number;
  endpoint?: string;
}

export interface PersistenceHealthInfo {
  mode: string;
  healthStatus?: "HEALTHY" | "DEGRADED" | "OFFLINE" | "DEV_LOCAL_ONLY";
  supabaseConfigured?: boolean;
  supabaseReachable?: boolean;
  writeFailureCount?: number;
  lastWriteError?: string | null;
  lastHydrationError?: string | null;
  localWriteError?: string | null;
}

interface ProviderHealthBarProps {
  providers: ProviderStatusItem[];
  marketOpenIst?: boolean;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  staleLockoutReason?: string | null;
  storageHealth?: PersistenceHealthInfo | null;
}

const statusTone: Record<ProviderStatusItem["status"], string> = {
  HEALTHY: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10",
  DEGRADED: "text-amber-400 border-amber-500/30 bg-amber-500/10",
  DISCONNECTED: "text-red-400 border-red-500/30 bg-red-500/10",
  READY_FOR_CREDENTIALS: "text-cyan-400 border-cyan-500/30 bg-cyan-500/10",
};

const statusLabel: Record<ProviderStatusItem["status"], string> = {
  HEALTHY: "Connected",
  DEGRADED: "Degraded",
  DISCONNECTED: "Disconnected",
  READY_FOR_CREDENTIALS: "Ready (Key Optional)",
};

export default function ProviderHealthBar({
  providers,
  marketOpenIst,
  onRefresh,
  isRefreshing = false,
  staleLockoutReason,
  storageHealth,
}: ProviderHealthBarProps) {
  const [expanded, setExpanded] = useState(false);

  const healthyCount = providers.filter((p) => p.status === "HEALTHY").length;
  const criticalDown = providers.some(
    (p) => (p.id === "yahoo-intraday-ohlcv" || p.id === "nse-cmmkt-mcp") && p.status === "DISCONNECTED"
  );
  const storageError =
    storageHealth?.lastWriteError ||
    storageHealth?.lastHydrationError ||
    storageHealth?.localWriteError ||
    null;
  const storageDegraded =
    storageHealth?.healthStatus === "DEGRADED" || storageHealth?.healthStatus === "OFFLINE";

  return (
    <section
      aria-label="Market Data Provider Health"
      className="rounded-lg border border-border bg-card/90 text-card-foreground"
    >
      {staleLockoutReason && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300"
        >
          <div className="flex items-center gap-2 font-medium">
            <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
            <span>STALE FEED LOCKOUT — ACTIONABLE SIGNALS DISABLED: {staleLockoutReason}</span>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="rounded border border-red-500/40 px-2.5 py-1 text-xs font-medium text-red-200 hover:bg-red-500/20 whitespace-nowrap shrink-0"
            >
              Retry Feeds
            </button>
          )}
        </div>
      )}

      {storageDegraded && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200"
        >
          <div className="flex items-center gap-2 font-medium">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              Storage {storageHealth?.healthStatus}: {storageError ?? "Database unreachable — check Supabase configuration."}
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-foreground">
            {criticalDown ? (
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            )}
            Provider Health
          </span>
          <span aria-hidden="true" className="text-muted-foreground">·</span>
          <span className="font-mono tabular-nums text-emerald-400 font-medium">
            {healthyCount}/{providers.length} active
          </span>
          {storageHealth && (
            <>
              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <span
                className={`font-mono text-[11px] font-medium ${
                  storageHealth.healthStatus === "HEALTHY"
                    ? "text-emerald-400"
                    : storageHealth.healthStatus === "DEV_LOCAL_ONLY"
                      ? "text-cyan-300"
                      : "text-amber-300"
                }`}
              >
                DB:{" "}
                {storageHealth.healthStatus === "HEALTHY"
                  ? "Supabase Verified"
                  : storageHealth.healthStatus === "DEV_LOCAL_ONLY"
                    ? "Dev Local JSON"
                    : storageHealth.healthStatus === "OFFLINE"
                      ? "Storage Offline"
                      : "Storage Degraded"}
              </span>
            </>
          )}
          <span aria-hidden="true" className="text-muted-foreground">·</span>
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Clock className="h-3 w-3" />
            {marketOpenIst ? "NSE Session Open (IST)" : "NSE Closed — Verified Latest OHLCV"}
          </span>
          <span aria-hidden="true" className="hidden text-muted-foreground xl:inline">·</span>
          <span className="hidden text-amber-300/90 xl:inline">
            NSE CM Live MCP ~1–3m delayed (not tick real-time)
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground whitespace-nowrap"
          >
            {expanded ? "Hide Sources" : "Inspect Sources"}
          </button>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Refresh data provider health"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/50 px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`} />
              Check Feeds
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 gap-2.5 border-t border-border p-3 md:grid-cols-2 lg:grid-cols-5">
          {providers.map((p) => (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-md border border-border/80 bg-background/70 p-3 text-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-foreground leading-snug">{p.name}</span>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${statusTone[p.status]}`}
                  >
                    {statusLabel[p.status]}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">{p.role}</p>
              </div>

              <div className="mt-2.5 space-y-1 border-t border-border/60 pt-2 text-[11px]">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Latency</span>
                  <span className="font-mono tabular-nums text-foreground">
                    {p.latencyMs !== null ? `${p.latencyMs} ms` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Cache Hits / Errs</span>
                  <span className="font-mono tabular-nums text-foreground">
                    {p.cacheHits} / {p.errorCount}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  {p.status === "READY_FOR_CREDENTIALS" ? (
                    <KeyRound className="h-3 w-3 shrink-0 text-cyan-400" />
                  ) : (
                    <Radio className="h-3 w-3 shrink-0 text-primary" />
                  )}
                  <span className="truncate" title={p.delayNotice}>
                    {p.delayNotice}
                  </span>
                </div>
                {p.endpoint && (
                  <div className="truncate font-mono text-[10px] text-primary/90" title={p.endpoint}>
                    API: {p.endpoint}
                  </div>
                )}
                {p.lastSuccessAt && (
                  <div className="font-mono text-[10px] text-muted-foreground tabular-nums">
                    Sync: {new Date(p.lastSuccessAt).toLocaleTimeString("en-IN")}
                  </div>
                )}
                {p.lastError && (
                  <div className="truncate text-[10px] text-red-400" title={p.lastError}>
                    Err: {p.lastError}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
