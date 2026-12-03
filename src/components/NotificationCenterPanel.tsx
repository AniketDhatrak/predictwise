import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell,
  BellOff,
  Volume2,
  VolumeX,
  Plus,
  X,
  Send,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Save,
  PowerOff,
} from "lucide-react";
import type { AlertPriority } from "@/lib/fourLayerEngine";
import { apiFetch } from "@/lib/apiClient";
import {
  isWebPushSupported,
  subscribeDeviceToWebPush,
  unsubscribeDeviceFromWebPush,
  verifyAndRecoverPushSubscription,
  type PushDeliveryLogItem,
  type PushStatusServerResponse,
} from "@/lib/pushClient";
import PWAInstallButton from "@/components/PWAInstallButton";

const DELIVERY_STATUS_STYLE: Record<PushDeliveryLogItem["status"], string> = {
  DELIVERED: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  RECOVERED: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  SUPPRESSED: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  NO_SUBSCRIBERS: "border-border bg-muted/60 text-muted-foreground",
  EXPIRED_410_REMOVED: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  FAILED: "border-red-500/40 bg-red-500/15 text-red-300",
};

function playAlertTone() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Ignore autoplay restriction
  }
}

export default function NotificationCenterPanel() {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported"
  );
  const [swRegistered, setSwRegistered] = useState(false);
  const [browserSubscribed, setBrowserSubscribed] = useState(false);
  const [serverSynced, setServerSynced] = useState(false);
  const [serverStatus, setServerStatus] = useState<PushStatusServerResponse | null>(null);
  const [deliveryLogs, setDeliveryLogs] = useState<PushDeliveryLogItem[]>([]);

  const [watchlist, setWatchlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("pw_alert_watchlist");
      return saved ? JSON.parse(saved) : ["RELIANCE", "TCS", "HDFCBANK", "INFY", "BEL"];
    } catch {
      return ["RELIANCE", "TCS", "HDFCBANK", "INFY", "BEL"];
    }
  });
  const [newSym, setNewSym] = useState("");
  const [testSymbol, setTestSymbol] = useState("RELIANCE");
  const [minPriority, setMinPriority] = useState<AlertPriority>("P2");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [quietStart, setQuietStart] = useState(22);
  const [quietEnd, setQuietEnd] = useState(8);
  const [symbolCooldown, setSymbolCooldown] = useState(30);
  const [categoryCooldown, setCategoryCooldown] = useState(15);
  const [maxDailyAlerts, setMaxDailyAlerts] = useState(10);
  const [allowFnoSpillover, setAllowFnoSpillover] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem("pw_alert_watchlist", JSON.stringify(watchlist));
    } catch {
      // ignore storage errors
    }
  }, [watchlist]);

  const refreshPushState = useCallback(async () => {
    try {
      const [verifyRes, logsRes] = await Promise.all([
        verifyAndRecoverPushSubscription({
          watchlist,
          minPriority,
          quietHoursStartIst: quietStart,
          quietHoursEndIst: quietEnd,
          cooldownMinutes: symbolCooldown,
        }),
        apiFetch("/api/push/delivery-logs?limit=30"),
      ]);

      setSwRegistered(verifyRes.swRegistered);
      setBrowserSubscribed(verifyRes.browserSubscribed);
      setServerSynced(verifyRes.serverSynced);
      if (verifyRes.serverStatus) {
        setServerStatus(verifyRes.serverStatus);
        const p = verifyRes.serverStatus.policy;
        setQuietStart(p.quietHoursStartIst);
        setQuietEnd(p.quietHoursEndIst);
        setSymbolCooldown(p.perSymbolCooldownMinutes);
        setCategoryCooldown(p.categoryCooldownMinutes);
        setMaxDailyAlerts(p.maxDailyAlerts);
        setAllowFnoSpillover(p.allowFnoSpilloverAlerts);
      }
      if (verifyRes.recovered) {
        setStatusMsg(verifyRes.message);
      }
      if (logsRes.ok) {
        const lj = (await logsRes.json()) as { logs?: PushDeliveryLogItem[] };
        setDeliveryLogs(lj.logs ?? []);
      }
    } catch {
      // Non-fatal
    }
  }, [watchlist, minPriority, quietStart, quietEnd, symbolCooldown]);

  useEffect(() => {
    void refreshPushState();
    // Run initial verification once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEnablePush = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await subscribeDeviceToWebPush({
        watchlist,
        minPriority,
        quietHoursStartIst: quietStart,
        quietHoursEndIst: quietEnd,
        cooldownMinutes: symbolCooldown,
      });
      setPermission(res.permission);
      setStatusMsg(res.message);
      await refreshPushState();
    } catch (err) {
      setStatusMsg(
        `Push subscription failed (${err instanceof Error ? err.message : "check browser push support"}).`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUnsubscribe = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await unsubscribeDeviceFromWebPush();
      setStatusMsg(res.message);
      await refreshPushState();
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyRecover = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await verifyAndRecoverPushSubscription({
        watchlist,
        minPriority,
        quietHoursStartIst: quietStart,
        quietHoursEndIst: quietEnd,
        cooldownMinutes: symbolCooldown,
      });
      setSwRegistered(res.swRegistered);
      setBrowserSubscribed(res.browserSubscribed);
      setServerSynced(res.serverSynced);
      if (res.serverStatus) setServerStatus(res.serverStatus);
      setStatusMsg(res.message);
      const logsRes = await apiFetch("/api/push/delivery-logs?limit=30");
      if (logsRes.ok) {
        const lj = (await logsRes.json()) as { logs?: PushDeliveryLogItem[] };
        setDeliveryLogs(lj.logs ?? []);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch("/api/push/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          perSymbolCooldownMinutes: symbolCooldown,
          categoryCooldownMinutes: categoryCooldown,
          maxDailyAlerts,
          quietHoursStartIst: quietStart,
          quietHoursEndIst: quietEnd,
          allowFnoSpilloverAlerts: allowFnoSpillover,
        }),
      });
      if (!res.ok) {
        setStatusMsg("Could not persist notification preferences.");
        return;
      }
      // If device is already subscribed, sync updated watchlist/priority/quiet-hours onto subscription too
      if (browserSubscribed) {
        await subscribeDeviceToWebPush({
          watchlist,
          minPriority,
          quietHoursStartIst: quietStart,
          quietHoursEndIst: quietEnd,
          cooldownMinutes: symbolCooldown,
        }).catch(() => {});
      }
      await refreshPushState();
      setStatusMsg("Notification preferences, quiet hours, cooldowns, and daily cap saved.");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSendTestAlert = async () => {
    setBusy(true);
    setStatusMsg(null);
    const targetSym = (testSymbol || watchlist[0] || "RELIANCE").trim().toUpperCase();
    try {
      const res = await apiFetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: targetSym, priority: "P1" }),
      });
      const json = await res.json();
      if (soundEnabled) playAlertTone();
      if (permission === "granted" && "serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/sw.js");
        if (reg) {
          reg
            .showNotification(`HIGH IMPACT ALERT — ${targetSym}`, {
              body: `Verified NSE stock deep-link test · Click to open ${targetSym} analysis`,
              icon: "/pwa-192x192.png",
              data: { url: `/stock/${targetSym}`, symbol: targetSym },
            })
            .catch(() => {});
        }
      }
      if (Array.isArray(json.deliveryLogs)) {
        setDeliveryLogs(json.deliveryLogs);
      }
      const delivered = json.notification?.deliveredCount ?? 0;
      const failed = json.notification?.failedCount ?? 0;
      setStatusMsg(
        delivered > 0
          ? `Delivered real Web Push test for ${targetSym} to ${delivered} subscribed device(s) (deep link: /stock/${targetSym}).`
          : `Test dispatch logged for ${targetSym} (0 subscribed push endpoints reached${failed > 0 ? `, ${failed} failed` : ""}). Enable Device Push in a supported browser to receive OS-level notifications.`
      );
      await refreshPushState();
    } catch {
      setStatusMsg("Failed to dispatch test notification.");
    } finally {
      setBusy(false);
    }
  };

  const addSymbol = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newSym.trim().toUpperCase();
    if (!cleaned || watchlist.includes(cleaned)) return;
    setWatchlist([...watchlist, cleaned]);
    setNewSym("");
  };

  const health = serverStatus?.health;
  const stats = serverStatus?.stats;
  const webPushAvailable = isWebPushSupported();

  return (
    <section
      aria-label="End-to-End Web Push Notification System and PWA Controls"
      className="rounded-lg border border-border bg-card p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <Bell className="h-4 w-4 text-primary" />
            Real Device Web Push Alerts (VAPID + Service Worker + PWA)
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            End-to-end Web Push with VAPID authentication, click actions (&ldquo;Open Stock Analysis&rdquo; / &ldquo;Dismiss&rdquo;),
            deep links to <code className="font-mono text-foreground">/stock/:symbol</code>, automatic retries, 410 expiry cleanup &amp; subscription recovery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0"
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-primary" /> : <VolumeX className="h-3.5 w-3.5" />}
            {soundEnabled ? "Sound On" : "Muted"}
          </button>

          {browserSubscribed ? (
            <button
              type="button"
              onClick={handleUnsubscribe}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <PowerOff className="h-3.5 w-3.5" />
              Disable Push
            </button>
          ) : (
            <button
              type="button"
              onClick={handleEnablePush}
              disabled={busy || !webPushAvailable}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Bell className="h-3.5 w-3.5" />
              Enable Device Push
            </button>
          )}

          <button
            type="button"
            onClick={handleVerifyRecover}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/50 px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
            Verify / Recover
          </button>
        </div>
      </div>

      {/* Honest 4-Tile Push Infrastructure Health Strip */}
      <div className="grid grid-cols-2 gap-2.5 text-xs md:grid-cols-4">
        <div className="rounded-md border border-border/80 bg-background/60 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Browser Permission
          </div>
          <div className="mt-1 flex items-center gap-1.5 font-mono font-semibold text-foreground">
            {permission === "granted" ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>{permission.toUpperCase()}</span>
          </div>
          <div className="mt-0.5 text-[10px] text-muted-foreground">
            SW: {swRegistered ? "Active (/sw.js)" : "Standby"}
          </div>
        </div>

        <div className="rounded-md border border-border/80 bg-background/60 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Device Subscription
          </div>
          <div className="mt-1 flex items-center gap-1.5 font-mono font-semibold text-foreground">
            {browserSubscribed && serverSynced ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-400">VERIFIED &amp; SYNCED</span>
              </>
            ) : browserSubscribed ? (
              <span className="text-amber-300">NEEDS RECOVERY</span>
            ) : (
              <span className="text-muted-foreground">NOT SUBSCRIBED</span>
            )}
          </div>
          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
            Active Devices: {health?.activeSubscriberCount ?? 0} · Recovered: {health?.recoveredCount ?? 0}
          </div>
        </div>

        <div className="rounded-md border border-border/80 bg-background/60 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
            VAPID &amp; Storage
          </div>
          <div className="mt-1 font-mono font-semibold text-foreground">
            {health?.vapidConfigured ? "VAPID READY" : "CHECKING..."}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
            {health?.persistenceMode ?? "local-json"} · {health?.vapidKeySource ?? "persisted"}
          </div>
        </div>

        <div className="rounded-md border border-border/80 bg-background/60 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Daily Quota &amp; Retries
          </div>
          <div className="mt-1 font-mono font-semibold tabular-nums text-foreground">
            {stats ? `${stats.sentTodayCount}/${stats.maxDailyAlerts} Sent` : "0/10 Sent"}
          </div>
          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
            Suppressed: {stats?.suppressedTodayCount ?? 0} · Failed:{" "}
            {health?.deliverySummary.failed ?? 0} · 410 Purged:{" "}
            {health?.deliverySummary.expiredRemoved ?? 0}
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground"
        >
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Preferences, Cooldowns, Quiet Hours & Watchlist */}
        <div className="space-y-4 lg:col-span-6">
          <form onSubmit={handleSavePreferences} className="space-y-3 rounded-md border border-border/80 bg-background/50 p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-foreground">
                Preferences, Cooldowns &amp; Quiet Hours (IST)
              </h3>
              <button
                type="submit"
                disabled={savingPrefs}
                className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="h-3 w-3" />
                {savingPrefs ? "Saving..." : "Save Preferences"}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Min Priority</span>
                <select
                  aria-label="Minimum notification priority"
                  value={minPriority}
                  onChange={(e) => setMinPriority(e.target.value as AlertPriority)}
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs text-foreground"
                >
                  <option value="P1">P1 Critical Only</option>
                  <option value="P2">P1 + P2 High Impact</option>
                  <option value="P3">P1–P3 Watchlist</option>
                  <option value="P4">All Material (P1–P4)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Quiet Start (IST Hr)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={quietStart}
                  onChange={(e) => setQuietStart(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs tabular-nums text-foreground"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Quiet End (IST Hr)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={quietEnd}
                  onChange={(e) => setQuietEnd(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs tabular-nums text-foreground"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Symbol Cooldown (m)</span>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={symbolCooldown}
                  onChange={(e) => setSymbolCooldown(Number(e.target.value) || 30)}
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs tabular-nums text-foreground"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Category Cooldown (m)</span>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={categoryCooldown}
                  onChange={(e) => setCategoryCooldown(Number(e.target.value) || 15)}
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs tabular-nums text-foreground"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Daily Cap (IST)</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={maxDailyAlerts}
                  onChange={(e) => setMaxDailyAlerts(Number(e.target.value) || 10)}
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs tabular-nums text-foreground"
                />
              </label>
            </div>

            <label className="flex items-start gap-2 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={allowFnoSpillover}
                onChange={(e) => setAllowFnoSpillover(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Allow material F&amp;O spillover alerts ONLY when they impact intraday cash stocks
                (e.g., MWPL / F&amp;O ban, expiry pinning, SEBI circulars)
              </span>
            </label>
          </form>

          {/* Watchlist + Deep-Link Test Dispatch */}
          <div className="space-y-2.5 rounded-md border border-border/80 bg-background/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Alert Watchlist ({watchlist.length})
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Select symbol for test push notification"
                  value={testSymbol}
                  onChange={(e) => setTestSymbol(e.target.value)}
                  className="rounded-md border border-input bg-background px-2 py-1 font-mono text-[11px] text-foreground"
                >
                  {Array.from(new Set([testSymbol, ...watchlist, "RELIANCE", "TCS", "BEL"])).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleSendTestAlert}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20 disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="h-3 w-3" />
                  Send Test Push
                </button>
              </div>
            </div>

            <form onSubmit={addSymbol} className="flex gap-2">
              <input
                type="text"
                aria-label="Add NSE symbol to alert watchlist"
                placeholder="Add NSE symbol (e.g. TATAMOTORS)"
                value={newSym}
                onChange={(e) => setNewSym(e.target.value)}
                className="flex-1 rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary/80 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {watchlist.map((sym) => (
                <span
                  key={sym}
                  className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 font-mono text-xs text-foreground"
                >
                  {sym}
                  <button
                    type="button"
                    aria-label={`Remove ${sym} from alert watchlist`}
                    onClick={() => setWatchlist(watchlist.filter((s) => s !== sym))}
                    className="text-muted-foreground hover:text-red-400"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Structured Delivery, Retry & Error Audit Logs */}
        <div className="space-y-2 lg:col-span-6">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              Delivery, Retry &amp; Error Audit Log
            </span>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {deliveryLogs.length} event{deliveryLogs.length === 1 ? "" : "s"}
            </span>
          </div>

          {deliveryLogs.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center rounded-md border border-border/70 bg-background/50 p-4 text-center text-xs text-muted-foreground">
              <BellOff className="mb-1.5 h-5 w-5 opacity-60" />
              <p>No push delivery attempts logged yet.</p>
              <p className="mt-1 text-[11px]">
                Click <strong>Send Test Push</strong> to verify end-to-end delivery, retry logging, and{" "}
                <code className="font-mono text-foreground">/stock/:symbol</code> deep-link routing.
              </p>
            </div>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {deliveryLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-md border border-border/80 bg-background/60 p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                          DELIVERY_STATUS_STYLE[log.status]
                        }`}
                      >
                        {log.status.replace(/_/g, " ")}
                      </span>
                      <span className="font-semibold text-foreground">
                        [{log.priority}] {log.symbol}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {log.category.replace(/_/g, " ")}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {new Date(log.timestamp).toLocaleTimeString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })}{" "}
                      IST
                    </span>
                  </div>

                  {log.errorMessage && (
                    <p className="mt-1 text-[11px] text-muted-foreground">{log.errorMessage}</p>
                  )}

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-muted-foreground">
                    <span>
                      Attempts: {log.attempts}
                      {log.httpStatus !== null ? ` · HTTP ${log.httpStatus}` : ""}
                      {log.latencyMs > 0 ? ` · ${log.latencyMs}ms` : ""}
                      {log.endpointHash ? ` · Device #${log.endpointHash}` : ""}
                    </span>
                    <Link
                      to={log.url}
                      className="font-sans text-[11px] font-medium text-primary hover:underline"
                    >
                      Open {log.symbol} Analysis →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
