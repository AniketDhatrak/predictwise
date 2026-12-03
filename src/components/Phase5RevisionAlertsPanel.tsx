import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell, GitCommitHorizontal, RefreshCw, Save } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import type { PredictionStabilityReport } from "@/lib/phase5Engine";

interface RevisionSymbolSummary {
  symbol: string;
  totalSnapshots: number;
  totalRevisions: number;
  directionFlipCount: number;
  stabilityScore: number | null;
  stabilityLabel: string;
}

interface SmartPushPolicy {
  perSymbolCooldownMinutes: number;
  categoryCooldownMinutes: number;
  maxDailyAlerts: number;
  quietHoursStartIst: number;
  quietHoursEndIst: number;
  allowFnoSpilloverAlerts: boolean;
  updatedAt: string;
}

interface SmartPushStats {
  istDate: string;
  sentTodayCount: number;
  suppressedTodayCount: number;
  remainingDailyQuota: number;
  maxDailyAlerts: number;
  activeCooldownSymbols: Array<{ symbol: string; unlocksAtIso: string }>;
  subscriberCount: number;
}

interface PushHistoryItem {
  id: string;
  category?: string;
  symbol: string;
  priority: string;
  title: string;
  dispatchedAt: string;
  deliveredCount: number;
  suppressedReason?: string;
}

export default function Phase5RevisionAlertsPanel() {
  const [symbols, setSymbols] = useState<RevisionSymbolSummary[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string>("");
  const [report, setReport] = useState<PredictionStabilityReport | null>(null);
  const [loadingRev, setLoadingRev] = useState(false);

  // Smart Push Policy state
  const [policy, setPolicy] = useState<SmartPushPolicy | null>(null);
  const [stats, setStats] = useState<SmartPushStats | null>(null);
  const [history, setHistory] = useState<PushHistoryItem[]>([]);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const loadRevisions = useCallback(async (symOverride?: string) => {
    setLoadingRev(true);
    try {
      const listRes = await apiFetch("/api/phase5/revisions");
      if (listRes.ok) {
        const lj = await listRes.json();
        const rows: RevisionSymbolSummary[] = lj.symbols ?? [];
        setSymbols(rows);
        const target = symOverride || selectedSymbol || rows[0]?.symbol || "BEL";
        if (target) {
          setSelectedSymbol(target);
          const detRes = await apiFetch(`/api/phase5/revisions/${encodeURIComponent(target)}`);
          if (detRes.ok) {
            const dj = await detRes.json();
            setReport(dj.report ?? null);
          }
        }
      }
    } finally {
      setLoadingRev(false);
    }
  }, [selectedSymbol]);

  const loadPushPolicy = useCallback(async () => {
    const res = await apiFetch("/api/push/policy");
    if (res.ok) {
      const json = await res.json();
      setPolicy(json.policy ?? null);
      setStats(json.stats ?? null);
      setHistory(json.history ?? []);
    }
  }, []);

  useEffect(() => {
    loadRevisions();
    loadPushPolicy();
  }, [loadRevisions, loadPushPolicy]);

  const handleSelectSymbol = async (sym: string) => {
    setSelectedSymbol(sym);
    setLoadingRev(true);
    try {
      const res = await apiFetch(`/api/phase5/revisions/${encodeURIComponent(sym)}`);
      if (res.ok) {
        const json = await res.json();
        setReport(json.report ?? null);
      }
    } finally {
      setLoadingRev(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    setSavingPolicy(true);
    try {
      const res = await apiFetch("/api/push/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          perSymbolCooldownMinutes: policy.perSymbolCooldownMinutes,
          categoryCooldownMinutes: policy.categoryCooldownMinutes,
          maxDailyAlerts: policy.maxDailyAlerts,
          quietHoursStartIst: policy.quietHoursStartIst,
          quietHoursEndIst: policy.quietHoursEndIst,
          allowFnoSpilloverAlerts: policy.allowFnoSpilloverAlerts,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not update smart alert policy");
        return;
      }
      setPolicy(json.policy);
      setStats(json.stats);
      toast.success("Smart Push Alert cooldowns and daily caps updated.");
    } finally {
      setSavingPolicy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Prediction Revision Log & Stability Score */}
      <section
        aria-label="Prediction Revision Log and Stability Score"
        className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
              <GitCommitHorizontal className="h-4 w-4 text-primary" />
              Prediction Revision Log &amp; Stability Score
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Audits consecutive immutable 15-minute prediction snapshots for direction flips, target whipsaws, and confidence swings (0–100 stability index).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Select symbol for revision log"
              value={selectedSymbol}
              onChange={(e) => handleSelectSymbol(e.target.value)}
              className="rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
            >
              {symbols.length === 0 && <option value="BEL">BEL (0 snapshots)</option>}
              {symbols.map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.symbol} ({s.totalSnapshots} snapshots ·{" "}
                  {s.stabilityScore !== null ? `${s.stabilityScore}/100` : "N/A"})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => loadRevisions(selectedSymbol)}
              disabled={loadingRev}
              className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1.5 text-xs text-foreground hover:bg-muted"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingRev ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {report && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 font-mono text-xs tabular-nums md:grid-cols-4">
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Stability Score</div>
                <div
                  className={`mt-1 text-base font-bold ${
                    report.stabilityLabel === "STABLE"
                      ? "text-emerald-400"
                      : report.stabilityLabel === "MODERATE"
                        ? "text-amber-300"
                        : report.stabilityLabel === "CHOPPY"
                          ? "text-red-400"
                          : "text-muted-foreground"
                  }`}
                >
                  {report.stabilityScore !== null ? `${report.stabilityScore}/100` : "—"}{" "}
                  <span className="text-[11px] font-medium">({report.stabilityLabel})</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Snapshots / Revisions</div>
                <div className="mt-1 text-base font-semibold text-foreground">
                  {report.totalSnapshots} / {report.totalRevisions}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Direction Flips</div>
                <div className="mt-1 text-base font-semibold text-foreground">
                  {report.directionFlipCount}{" "}
                  <span className="text-[11px] text-muted-foreground">
                    ({report.fullReversalCount} full)
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Avg Target Shift</div>
                <div className="mt-1 text-base font-semibold text-foreground">
                  {report.avgTargetDeltaPct !== null ? `${report.avgTargetDeltaPct.toFixed(2)}%` : "—"}
                </div>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">{report.summary}</p>

            {report.revisions.length > 0 && (
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/30 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Transition (IST)</th>
                      <th className="px-3 py-2 font-medium">Direction</th>
                      <th className="px-3 py-2 font-medium text-right">Target Shift</th>
                      <th className="px-3 py-2 font-medium text-right">Conf Shift</th>
                      <th className="px-3 py-2 font-medium">Revision Audit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70 font-mono text-[11px] tabular-nums">
                    {report.revisions.slice(0, 20).map((rev) => (
                      <tr key={rev.id} className="hover:bg-muted/15">
                        <td className="px-3 py-2 whitespace-nowrap text-foreground">
                          v{rev.fromVersion} ({rev.fromSlotIst}) → v{rev.toVersion} ({rev.toSlotIst})
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={
                              rev.fullReversal
                                ? "font-semibold text-red-400"
                                : rev.directionFlipped
                                  ? "text-amber-300"
                                  : "text-emerald-400"
                            }
                          >
                            {rev.fromDirection} → {rev.toDirection}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap text-foreground">
                          ₹{rev.fromTargetPrice.toFixed(2)} → ₹{rev.toTargetPrice.toFixed(2)} (
                          {rev.targetDeltaPct >= 0 ? "+" : ""}
                          {rev.targetDeltaPct.toFixed(2)}%)
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap text-muted-foreground">
                          {rev.confidenceDeltaPts >= 0 ? "+" : ""}
                          {rev.confidenceDeltaPts.toFixed(0)} pts
                        </td>
                        <td className="px-3 py-2 font-sans text-muted-foreground">{rev.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Smart Push Alerts Policy (Cooldowns & Daily Limits) */}
      <section
        aria-label="Smart Push Alerts Policy"
        className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
              <Bell className="h-4 w-4 text-primary" />
              Smart Push Alerts — Cooldowns, Daily Caps &amp; F&amp;O Spillover Guard
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Prevents alert fatigue with per-symbol cooldowns, category cooldowns, quiet hours, and a hard IST daily alert ceiling.
            </p>
          </div>
          {stats && (
            <div className="font-mono text-xs tabular-nums text-muted-foreground">
              Sent today:{" "}
              <strong className="text-foreground">
                {stats.sentTodayCount}/{stats.maxDailyAlerts}
              </strong>{" "}
              · Suppressed: <strong className="text-amber-300">{stats.suppressedTodayCount}</strong>
            </div>
          )}
        </div>

        {policy && (
          <form onSubmit={handleSavePolicy} className="grid grid-cols-1 gap-3 md:grid-cols-6">
            <div>
              <label className="block text-[11px] text-muted-foreground">Symbol Cooldown (min)</label>
              <input
                type="number"
                min={1}
                max={240}
                value={policy.perSymbolCooldownMinutes}
                onChange={(e) =>
                  setPolicy({ ...policy, perSymbolCooldownMinutes: Number(e.target.value) || 30 })
                }
                className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted-foreground">Category Cooldown (min)</label>
              <input
                type="number"
                min={1}
                max={180}
                value={policy.categoryCooldownMinutes}
                onChange={(e) =>
                  setPolicy({ ...policy, categoryCooldownMinutes: Number(e.target.value) || 15 })
                }
                className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted-foreground">Max Alerts / Day (IST)</label>
              <input
                type="number"
                min={1}
                max={50}
                value={policy.maxDailyAlerts}
                onChange={(e) =>
                  setPolicy({ ...policy, maxDailyAlerts: Number(e.target.value) || 10 })
                }
                className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted-foreground">Quiet Start (IST Hr)</label>
              <input
                type="number"
                min={0}
                max={23}
                value={policy.quietHoursStartIst}
                onChange={(e) =>
                  setPolicy({ ...policy, quietHoursStartIst: Number(e.target.value) })
                }
                className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted-foreground">Quiet End (IST Hr)</label>
              <input
                type="number"
                min={0}
                max={23}
                value={policy.quietHoursEndIst}
                onChange={(e) =>
                  setPolicy({ ...policy, quietHoursEndIst: Number(e.target.value) })
                }
                className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingPolicy}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {savingPolicy ? "Saving..." : "Save Policy"}
              </button>
            </div>

            <div className="md:col-span-6">
              <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={policy.allowFnoSpilloverAlerts}
                  onChange={(e) =>
                    setPolicy({ ...policy, allowFnoSpilloverAlerts: e.target.checked })
                  }
                />
                Allow alerts for material F&amp;O updates ONLY when they can impact intraday cash stocks (e.g. F&amp;O ban / MWPL, expiry pinning, SEBI F&amp;O circulars)
              </label>
            </div>
          </form>
        )}

        {/* Recent Alert Delivery & Suppression Log */}
        <div className="rounded-md border border-border">
          <div className="border-b border-border bg-muted/25 px-3.5 py-2 text-xs font-semibold text-foreground">
            Recent Alert Delivery &amp; Suppression Audit ({history.length})
          </div>
          {history.length === 0 ? (
            <p className="p-3.5 text-xs text-muted-foreground">
              No push alerts dispatched or suppressed in this server session yet.
            </p>
          ) : (
            <div className="divide-y divide-border/70 font-mono text-[11px]">
              {history.slice(0, 10).map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                  <div>
                    <span className="font-semibold text-foreground">
                      [{item.priority}] {item.symbol}
                    </span>{" "}
                    <span className="font-sans text-muted-foreground">{item.title}</span>
                  </div>
                  <div className={item.suppressedReason ? "text-amber-300" : "text-emerald-400"}>
                    {item.suppressedReason
                      ? `SUPPRESSED: ${item.suppressedReason}`
                      : `DELIVERED (${item.deliveredCount})`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
