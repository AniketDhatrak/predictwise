/**
 * Server-Side End-to-End Web Push Notification Engine (VAPID) — Phase 8
 *
 * Capabilities:
 * 1. Persistent VAPID key management (env vars or durable `.predictwise-data/vapid-keys.json`).
 * 2. Durable subscription, policy & delivery-log persistence (`.predictwise-data/push-state.json`
 *    + Supabase `push_subscriptions` & `alert_policy_settings` when configured).
 * 3. Bounded exponential-backoff retries for transient push gateway errors (429 / 5xx / network).
 * 4. Immediate purge of permanently expired subscriptions (HTTP 404 / 410 Gone) without retry.
 * 5. Structured delivery/error audit logs (hashes endpoints so raw push credentials are never exposed).
 * 6. Deduplication, per-symbol cooldowns, category cooldowns, IST daily caps, and IST quiet hours.
 * 7. Subscription health verification & automatic recovery support (`recoverPushSubscription`).
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as webpush from "web-push";
import type { AlertPriority } from "../src/lib/fourLayerEngine";

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  subscription: webpush.PushSubscription;
  watchlist: string[];
  minPriority: AlertPriority;
  quietHoursStartIst: number; // e.g., 22 (10 PM IST)
  quietHoursEndIst: number; // e.g., 8 (8 AM IST)
  cooldownMinutes: number;
  deviceLabel?: string;
  userAgent?: string;
  createdAt: string;
  updatedAt?: string;
  lastDeliveredAt?: string | null;
}

export type PushDeliveryStatus =
  | "DELIVERED"
  | "FAILED"
  | "EXPIRED_410_REMOVED"
  | "SUPPRESSED"
  | "NO_SUBSCRIBERS"
  | "RECOVERED";

export interface PushDeliveryLogEntry {
  id: string;
  notificationId: string;
  eventId: string;
  symbol: string;
  category: string;
  priority: AlertPriority;
  endpointHash: string | null;
  status: PushDeliveryStatus;
  attempts: number;
  httpStatus: number | null;
  errorMessage: string | null;
  latencyMs: number;
  url: string;
  timestamp: string;
}

export interface DispatchedNotification {
  id: string;
  eventId: string;
  category: string;
  title: string;
  body: string;
  priority: AlertPriority;
  symbol: string;
  url: string;
  dispatchedAt: string;
  expiresAt: string;
  deliveredCount: number;
  failedCount?: number;
  expiredRemovedCount?: number;
  suppressedReason?: string;
}

export interface SmartAlertPolicy {
  perSymbolCooldownMinutes: number;
  categoryCooldownMinutes: number;
  maxDailyAlerts: number;
  quietHoursStartIst: number;
  quietHoursEndIst: number;
  allowFnoSpilloverAlerts: boolean;
  updatedAt: string;
}

export interface SmartAlertDailyStats {
  istDate: string;
  sentTodayCount: number;
  suppressedTodayCount: number;
  remainingDailyQuota: number;
  maxDailyAlerts: number;
  activeCooldownSymbols: Array<{ symbol: string; unlocksAtIso: string }>;
  subscriberCount: number;
}

export interface PushSubscriptionHealthReport {
  vapidConfigured: boolean;
  vapidKeySource: "env" | "persisted-local-file" | "ephemeral-memory";
  vapidPublicKey: string;
  persistenceMode: "supabase-and-local" | "local-json" | "memory-only";
  activeSubscriberCount: number;
  endpointRegistered: boolean;
  needsRecovery: boolean;
  recoveredCount: number;
  deliverySummary: {
    delivered: number;
    failed: number;
    expiredRemoved: number;
    suppressed: number;
    noSubscribers: number;
  };
  lastDeliveryAt: string | null;
  lastError: string | null;
}

export type WebPushSendFn = (
  subscription: webpush.PushSubscription,
  payload: string,
  options?: { TTL?: number }
) => Promise<unknown>;

export interface PushServiceOptions {
  storageDir?: string;
  persistLocal?: boolean;
  disableSupabase?: boolean;
  maxRetries?: number;
  baseBackoffMs?: number;
  sendFn?: WebPushSendFn;
  sleepFn?: (ms: number) => Promise<void>;
}

interface PersistedPushState {
  subscriptions: PushSubscriptionRecord[];
  policy: SmartAlertPolicy;
  deliveryLogs: PushDeliveryLogEntry[];
  history: DispatchedNotification[];
  recoveredCount: number;
}

const PRIORITY_WEIGHT: Record<AlertPriority, number> = {
  P1: 1,
  P2: 2,
  P3: 3,
  P4: 4,
};

function getIstDayString(nowMs = Date.now()): string {
  return new Date(nowMs + 5.5 * 3600_000).toISOString().slice(0, 10);
}

function hashEndpoint(endpoint: string): string {
  return crypto.createHash("sha256").update(endpoint).digest("hex").slice(0, 12);
}

function isRetryablePushError(statusCode: number | null, errMessage: string): boolean {
  if (statusCode === 404 || statusCode === 410 || statusCode === 400 || statusCode === 401 || statusCode === 403) {
    return false;
  }
  if (statusCode === 429 || (statusCode !== null && statusCode >= 500 && statusCode <= 599)) {
    return true;
  }
  // Network/timeout errors without HTTP status are transient and retryable
  if (statusCode === null) {
    return !/invalid|unauthorized|vapid/i.test(errMessage);
  }
  return false;
}

function getSupabaseServiceConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

export function isWithinQuietHoursIst(
  startHour: number,
  endHour: number,
  nowMs = Date.now()
): boolean {
  const istHour = new Date(nowMs + 5.5 * 3600_000).getUTCHours();
  if (startHour === endHour) return false;
  if (startHour < endHour) {
    return istHour >= startHour && istHour < endHour;
  }
  // Wraps midnight (e.g., 22 -> 8)
  return istHour >= startHour || istHour < endHour;
}

export class PushNotificationService {
  private readonly storageDir: string;
  private readonly stateFile: string;
  private readonly vapidFile: string;
  private readonly persistLocal: boolean;
  private readonly disableSupabase: boolean;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly sendFn: WebPushSendFn;
  private readonly sleepFn: (ms: number) => Promise<void>;

  private vapidKeys: { publicKey: string; privateKey: string };
  private vapidKeySource: "env" | "persisted-local-file" | "ephemeral-memory" = "ephemeral-memory";
  private subscriptions = new Map<string, PushSubscriptionRecord>();
  private notificationHistory: DispatchedNotification[] = [];
  private deliveryLogs: PushDeliveryLogEntry[] = [];
  private sentEventKeys = new Map<string, number>();
  private lastSymbolSentMs = new Map<string, number>();
  private lastCategorySentMs = new Map<string, number>();
  private dailyAlertCounts = new Map<string, { sent: number; suppressed: number }>();
  private recoveredCount = 0;

  private smartAlertPolicy: SmartAlertPolicy = {
    perSymbolCooldownMinutes: 30,
    categoryCooldownMinutes: 15,
    maxDailyAlerts: 10,
    quietHoursStartIst: 22,
    quietHoursEndIst: 8,
    allowFnoSpilloverAlerts: true,
    updatedAt: new Date().toISOString(),
  };

  constructor(options: PushServiceOptions = {}) {
    this.storageDir = options.storageDir ?? path.resolve(process.cwd(), ".predictwise-data");
    this.stateFile = path.join(this.storageDir, "push-state.json");
    this.vapidFile = path.join(this.storageDir, "vapid-keys.json");
    this.persistLocal = options.persistLocal ?? true;
    this.disableSupabase = Boolean(options.disableSupabase);
    this.maxRetries = Math.max(0, Math.min(4, options.maxRetries ?? 2));
    this.baseBackoffMs = Math.max(10, options.baseBackoffMs ?? 350);
    this.sendFn =
      options.sendFn ??
      ((sub, payload, opts) => webpush.sendNotification(sub, payload, opts));
    this.sleepFn =
      options.sleepFn ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

    this.vapidKeys = this.loadOrCreateVapidKeys();
    this.applyVapidDetails();
    if (this.persistLocal) {
      this.hydrateFromLocalDisk();
    }
  }

  private ensureDir() {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  private loadOrCreateVapidKeys(): { publicKey: string; privateKey: string } {
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
      this.vapidKeySource = "env";
      return {
        publicKey: process.env.VAPID_PUBLIC_KEY,
        privateKey: process.env.VAPID_PRIVATE_KEY,
      };
    }

    if (this.persistLocal) {
      try {
        if (fs.existsSync(this.vapidFile)) {
          const parsed = JSON.parse(fs.readFileSync(this.vapidFile, "utf8")) as {
            publicKey?: string;
            privateKey?: string;
          };
          if (parsed.publicKey && parsed.privateKey) {
            this.vapidKeySource = "persisted-local-file";
            return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
          }
        }
      } catch {
        // Regenerate cleanly if unreadable
      }
    }

    const generated = webpush.generateVAPIDKeys();
    if (this.persistLocal) {
      try {
        this.ensureDir();
        const tmp = `${this.vapidFile}.tmp.${process.pid}.${Date.now()}`;
        fs.writeFileSync(
          tmp,
          JSON.stringify(
            {
              publicKey: generated.publicKey,
              privateKey: generated.privateKey,
              createdAt: new Date().toISOString(),
            },
            null,
            2
          ),
          { encoding: "utf8", mode: 0o600 }
        );
        fs.renameSync(tmp, this.vapidFile);
        this.vapidKeySource = "persisted-local-file";
      } catch {
        this.vapidKeySource = "ephemeral-memory";
      }
    } else {
      this.vapidKeySource = "ephemeral-memory";
    }
    return generated;
  }

  private applyVapidDetails() {
    try {
      webpush.setVapidDetails(
        process.env.VAPID_SUBJECT ?? "mailto:alerts@predictwise.local",
        this.vapidKeys.publicKey,
        this.vapidKeys.privateKey
      );
    } catch {
      // Handled cleanly if custom subject is malformed
    }
  }

  private hydrateFromLocalDisk() {
    try {
      if (!fs.existsSync(this.stateFile)) return;
      const raw = fs.readFileSync(this.stateFile, "utf8");
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<PersistedPushState>;
      if (Array.isArray(parsed.subscriptions)) {
        for (const rec of parsed.subscriptions) {
          if (rec?.subscription?.endpoint && rec.userId) {
            this.subscriptions.set(rec.subscription.endpoint, rec);
          }
        }
      }
      if (parsed.policy) {
        this.smartAlertPolicy = { ...this.smartAlertPolicy, ...parsed.policy };
      }
      if (Array.isArray(parsed.deliveryLogs)) {
        this.deliveryLogs = parsed.deliveryLogs.slice(0, 200);
      }
      if (Array.isArray(parsed.history)) {
        this.notificationHistory = parsed.history.slice(0, 100);
      }
      if (typeof parsed.recoveredCount === "number") {
        this.recoveredCount = parsed.recoveredCount;
      }
    } catch {
      // Corrupt state file will be replaced on next write
    }
  }

  private persistToLocalDisk() {
    if (!this.persistLocal) return;
    try {
      this.ensureDir();
      const payload: PersistedPushState = {
        subscriptions: Array.from(this.subscriptions.values()),
        policy: this.smartAlertPolicy,
        deliveryLogs: this.deliveryLogs.slice(0, 200),
        history: this.notificationHistory.slice(0, 100),
        recoveredCount: this.recoveredCount,
      };
      const tmp = `${this.stateFile}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmp, this.stateFile);
    } catch {
      // Non-fatal in read-only sandboxes
    }
  }

  private getSupabaseConfig() {
    if (this.disableSupabase) return null;
    return getSupabaseServiceConfig();
  }

  private appendDeliveryLog(entry: PushDeliveryLogEntry) {
    this.deliveryLogs.unshift(entry);
    if (this.deliveryLogs.length > 200) {
      this.deliveryLogs.length = 200;
    }
  }

  getVapidPublicKey(): string {
    return this.vapidKeys.publicKey;
  }

  getSmartAlertPolicy(): SmartAlertPolicy {
    return { ...this.smartAlertPolicy };
  }

  updateSmartAlertPolicy(
    patch: Partial<Omit<SmartAlertPolicy, "updatedAt">>
  ): SmartAlertPolicy {
    this.smartAlertPolicy = {
      perSymbolCooldownMinutes: Math.max(
        1,
        Math.min(
          240,
          Math.round(patch.perSymbolCooldownMinutes ?? this.smartAlertPolicy.perSymbolCooldownMinutes)
        )
      ),
      categoryCooldownMinutes: Math.max(
        1,
        Math.min(
          180,
          Math.round(patch.categoryCooldownMinutes ?? this.smartAlertPolicy.categoryCooldownMinutes)
        )
      ),
      maxDailyAlerts: Math.max(
        1,
        Math.min(50, Math.round(patch.maxDailyAlerts ?? this.smartAlertPolicy.maxDailyAlerts))
      ),
      quietHoursStartIst: Math.max(
        0,
        Math.min(23, Math.round(patch.quietHoursStartIst ?? this.smartAlertPolicy.quietHoursStartIst))
      ),
      quietHoursEndIst: Math.max(
        0,
        Math.min(23, Math.round(patch.quietHoursEndIst ?? this.smartAlertPolicy.quietHoursEndIst))
      ),
      allowFnoSpilloverAlerts:
        patch.allowFnoSpilloverAlerts ?? this.smartAlertPolicy.allowFnoSpilloverAlerts,
      updatedAt: new Date().toISOString(),
    };

    this.persistToLocalDisk();

    const cfg = this.getSupabaseConfig();
    if (cfg) {
      void fetch(`${cfg.url}/rest/v1/alert_policy_settings?on_conflict=id`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          Prefer: "resolution=merge-duplicates",
        },
        body: JSON.stringify({
          id: "default",
          per_symbol_cooldown_minutes: this.smartAlertPolicy.perSymbolCooldownMinutes,
          category_cooldown_minutes: this.smartAlertPolicy.categoryCooldownMinutes,
          max_daily_alerts: this.smartAlertPolicy.maxDailyAlerts,
          quiet_hours_start_ist: this.smartAlertPolicy.quietHoursStartIst,
          quiet_hours_end_ist: this.smartAlertPolicy.quietHoursEndIst,
          allow_fno_spillover_alerts: this.smartAlertPolicy.allowFnoSpilloverAlerts,
          updated_at: this.smartAlertPolicy.updatedAt,
        }),
      }).catch(() => {});
    }

    return this.getSmartAlertPolicy();
  }

  getSmartAlertStats(nowMs = Date.now()): SmartAlertDailyStats {
    const istDate = getIstDayString(nowMs);
    const bucket = this.dailyAlertCounts.get(istDate) ?? { sent: 0, suppressed: 0 };
    const symCooldownMs = this.smartAlertPolicy.perSymbolCooldownMinutes * 60_000;
    const activeCooldownSymbols: Array<{ symbol: string; unlocksAtIso: string }> = [];

    for (const [sym, ts] of this.lastSymbolSentMs.entries()) {
      if (ts + symCooldownMs > nowMs) {
        activeCooldownSymbols.push({
          symbol: sym,
          unlocksAtIso: new Date(ts + symCooldownMs).toISOString(),
        });
      }
    }

    return {
      istDate,
      sentTodayCount: bucket.sent,
      suppressedTodayCount: bucket.suppressed,
      remainingDailyQuota: Math.max(0, this.smartAlertPolicy.maxDailyAlerts - bucket.sent),
      maxDailyAlerts: this.smartAlertPolicy.maxDailyAlerts,
      activeCooldownSymbols,
      subscriberCount: this.subscriptions.size,
    };
  }

  resetStateForTest(): void {
    this.sentEventKeys.clear();
    this.lastSymbolSentMs.clear();
    this.lastCategorySentMs.clear();
    this.dailyAlertCounts.clear();
    this.notificationHistory.length = 0;
    this.deliveryLogs.length = 0;
    this.subscriptions.clear();
    this.recoveredCount = 0;
  }

  async loadSubscriptionsFromSupabase(): Promise<number> {
    const cfg = this.getSupabaseConfig();
    if (!cfg) return this.subscriptions.size;
    try {
      const res = await fetch(`${cfg.url}/rest/v1/push_subscriptions?select=*&limit=500`, {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      });
      if (!res.ok) return this.subscriptions.size;
      const rows = (await res.json()) as Array<Record<string, unknown>>;
      for (const r of rows) {
        const endpoint = String(r.endpoint ?? "");
        const p256dh = String(r.p256dh ?? "");
        const auth = String(r.auth ?? "");
        const userId = String(r.user_id ?? "");
        if (!endpoint || !p256dh || !auth || !userId) continue;
        this.subscriptions.set(endpoint, {
          id: endpoint,
          userId,
          subscription: { endpoint, keys: { p256dh, auth } },
          watchlist: Array.isArray(r.watchlist) ? (r.watchlist as string[]) : [],
          minPriority: (r.min_priority as AlertPriority) || "P2",
          quietHoursStartIst: Number(r.quiet_hours_start_ist ?? 22),
          quietHoursEndIst: Number(r.quiet_hours_end_ist ?? 8),
          cooldownMinutes: Number(r.cooldown_minutes ?? 15),
          createdAt: String(r.created_at ?? new Date().toISOString()),
        });
      }
      this.persistToLocalDisk();
    } catch {
      // Non-fatal fallback
    }
    return this.subscriptions.size;
  }

  registerPushSubscription(record: Omit<PushSubscriptionRecord, "id" | "createdAt">) {
    const id = record.subscription.endpoint;
    const existing = this.subscriptions.get(id);
    const nowIso = new Date().toISOString();
    const saved: PushSubscriptionRecord = {
      ...record,
      id,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      lastDeliveredAt: existing?.lastDeliveredAt ?? null,
    };
    this.subscriptions.set(id, saved);
    this.persistToLocalDisk();

    const cfg = this.getSupabaseConfig();
    if (cfg && record.userId) {
      void fetch(`${cfg.url}/rest/v1/push_subscriptions?on_conflict=endpoint`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          Prefer: "resolution=merge-duplicates",
        },
        body: JSON.stringify({
          user_id: record.userId,
          endpoint: record.subscription.endpoint,
          p256dh: record.subscription.keys?.p256dh ?? "",
          auth: record.subscription.keys?.auth ?? "",
          watchlist: record.watchlist,
          min_priority: record.minPriority,
          quiet_hours_start_ist: record.quietHoursStartIst,
          quiet_hours_end_ist: record.quietHoursEndIst,
          cooldown_minutes: record.cooldownMinutes,
        }),
      }).catch(() => {});
    }

    return {
      id,
      endpointHash: hashEndpoint(id),
      subscriberCount: this.subscriptions.size,
    };
  }

  /**
   * Subscription Recovery:
   * Replaces a rotated/expired subscription endpoint while preserving prior user alert preferences,
   * and logs a structured `RECOVERED` audit event.
   */
  recoverPushSubscription(params: {
    userId: string;
    subscription: webpush.PushSubscription;
    previousEndpoint?: string | null;
    watchlist?: string[];
    minPriority?: AlertPriority;
    quietHoursStartIst?: number;
    quietHoursEndIst?: number;
    cooldownMinutes?: number;
    recoveredBy?: string;
  }) {
    const prev = params.previousEndpoint
      ? this.subscriptions.get(params.previousEndpoint)
      : undefined;

    if (params.previousEndpoint && params.previousEndpoint !== params.subscription.endpoint) {
      this.removePushSubscription(params.previousEndpoint, params.userId);
    }

    const result = this.registerPushSubscription({
      userId: params.userId,
      subscription: params.subscription,
      watchlist: params.watchlist ?? prev?.watchlist ?? ["RELIANCE", "TCS", "HDFCBANK"],
      minPriority: params.minPriority ?? prev?.minPriority ?? "P2",
      quietHoursStartIst: params.quietHoursStartIst ?? prev?.quietHoursStartIst ?? this.smartAlertPolicy.quietHoursStartIst,
      quietHoursEndIst: params.quietHoursEndIst ?? prev?.quietHoursEndIst ?? this.smartAlertPolicy.quietHoursEndIst,
      cooldownMinutes: params.cooldownMinutes ?? prev?.cooldownMinutes ?? 15,
      deviceLabel: params.recoveredBy ?? "client_recovery",
    });

    this.recoveredCount++;
    this.appendDeliveryLog({
      id: `dlog-${crypto.randomUUID()}`,
      notificationId: "subscription-recovery",
      eventId: "subscription-recovery",
      symbol: "SYSTEM",
      category: "SUBSCRIPTION_RECOVERY",
      priority: "P3",
      endpointHash: result.endpointHash,
      status: "RECOVERED",
      attempts: 1,
      httpStatus: 200,
      errorMessage: null,
      latencyMs: 0,
      url: "/ai-intelligence",
      timestamp: new Date().toISOString(),
    });
    this.persistToLocalDisk();

    return {
      ...result,
      recovered: true,
      recoveredCount: this.recoveredCount,
    };
  }

  removePushSubscription(
    endpoint: string,
    userId: string
  ): {
    removed: boolean;
    subscriberCount: number;
  } {
    const existing = this.subscriptions.get(endpoint);
    if (existing && existing.userId !== userId) {
      return { removed: false, subscriberCount: this.subscriptions.size };
    }
    const removed = this.subscriptions.delete(endpoint);
    if (removed) {
      this.persistToLocalDisk();
    }

    const cfg = this.getSupabaseConfig();
    if (cfg && userId) {
      void fetch(
        `${cfg.url}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&user_id=eq.${encodeURIComponent(userId)}`,
        {
          method: "DELETE",
          headers: {
            apikey: cfg.key,
            Authorization: `Bearer ${cfg.key}`,
          },
        }
      ).catch(() => {});
    }

    return { removed, subscriberCount: this.subscriptions.size };
  }

  getNotificationHistory(): DispatchedNotification[] {
    return this.notificationHistory.slice(0, 50);
  }

  getDeliveryLogs(limit = 50): PushDeliveryLogEntry[] {
    return this.deliveryLogs.slice(0, Math.max(1, Math.min(200, limit)));
  }

  getSubscriptionHealth(endpoint?: string | null, userId?: string): PushSubscriptionHealthReport {
    const cleanEndpoint = endpoint ? endpoint.trim() : "";
    const matchedSub = cleanEndpoint ? this.subscriptions.get(cleanEndpoint) : undefined;
    const endpointRegistered = Boolean(
      matchedSub && (!userId || matchedSub.userId === userId)
    );

    const deliverySummary = {
      delivered: 0,
      failed: 0,
      expiredRemoved: 0,
      suppressed: 0,
      noSubscribers: 0,
    };
    let lastDeliveryAt: string | null = null;
    let lastError: string | null = null;

    for (const log of this.deliveryLogs) {
      if (log.status === "DELIVERED") {
        deliverySummary.delivered++;
        if (!lastDeliveryAt) lastDeliveryAt = log.timestamp;
      } else if (log.status === "FAILED") {
        deliverySummary.failed++;
        if (!lastError && log.errorMessage) lastError = log.errorMessage;
      } else if (log.status === "EXPIRED_410_REMOVED") {
        deliverySummary.expiredRemoved++;
        if (!lastError && log.errorMessage) lastError = log.errorMessage;
      } else if (log.status === "SUPPRESSED") {
        deliverySummary.suppressed++;
      } else if (log.status === "NO_SUBSCRIBERS") {
        deliverySummary.noSubscribers++;
      }
    }

    const hasSupabase = this.getSupabaseConfig() !== null;
    const persistenceMode: PushSubscriptionHealthReport["persistenceMode"] = hasSupabase
      ? "supabase-and-local"
      : this.persistLocal
        ? "local-json"
        : "memory-only";

    return {
      vapidConfigured: Boolean(this.vapidKeys.publicKey && this.vapidKeys.privateKey),
      vapidKeySource: this.vapidKeySource,
      vapidPublicKey: this.vapidKeys.publicKey,
      persistenceMode,
      activeSubscriberCount: this.subscriptions.size,
      endpointRegistered,
      needsRecovery: Boolean(cleanEndpoint && !endpointRegistered),
      recoveredCount: this.recoveredCount,
      deliverySummary,
      lastDeliveryAt,
      lastError,
    };
  }

  private async sendWithRetry(
    sub: PushSubscriptionRecord,
    payload: string,
    ttlSeconds: number
  ): Promise<{
    ok: boolean;
    status: PushDeliveryStatus;
    attempts: number;
    httpStatus: number | null;
    errorMessage: string | null;
    latencyMs: number;
  }> {
    const startMs = Date.now();
    let attempts = 0;
    let lastHttpStatus: number | null = null;
    let lastErrMsg: string | null = null;

    while (attempts <= this.maxRetries) {
      attempts++;
      try {
        await this.sendFn(sub.subscription, payload, { TTL: ttlSeconds });
        return {
          ok: true,
          status: "DELIVERED",
          attempts,
          httpStatus: 201,
          errorMessage: null,
          latencyMs: Math.max(0, Date.now() - startMs),
        };
      } catch (err: unknown) {
        const statusCode =
          typeof (err as { statusCode?: unknown })?.statusCode === "number"
            ? Number((err as { statusCode: number }).statusCode)
            : null;
        const message = err instanceof Error ? err.message : String(err);
        lastHttpStatus = statusCode;
        lastErrMsg = message;

        // Permanently expired / gone endpoint -> purge immediately, NEVER retry
        if (statusCode === 404 || statusCode === 410) {
          this.subscriptions.delete(sub.id);
          const cfg = this.getSupabaseConfig();
          if (cfg && sub.userId) {
            void fetch(
              `${cfg.url}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(sub.id)}`,
              {
                method: "DELETE",
                headers: {
                  apikey: cfg.key,
                  Authorization: `Bearer ${cfg.key}`,
                },
              }
            ).catch(() => {});
          }
          return {
            ok: false,
            status: "EXPIRED_410_REMOVED",
            attempts,
            httpStatus: statusCode,
            errorMessage: `Subscription expired (HTTP ${statusCode}) and removed; client recovery required.`,
            latencyMs: Math.max(0, Date.now() - startMs),
          };
        }

        const retryable = isRetryablePushError(statusCode, message);
        if (!retryable || attempts > this.maxRetries) {
          return {
            ok: false,
            status: "FAILED",
            attempts,
            httpStatus: lastHttpStatus,
            errorMessage: lastErrMsg,
            latencyMs: Math.max(0, Date.now() - startMs),
          };
        }

        // Bounded exponential backoff before retry
        const delayMs = this.baseBackoffMs * Math.pow(2, attempts - 1);
        await this.sleepFn(delayMs);
      }
    }

    return {
      ok: false,
      status: "FAILED",
      attempts,
      httpStatus: lastHttpStatus,
      errorMessage: lastErrMsg ?? "Push delivery failed after retries",
      latencyMs: Math.max(0, Date.now() - startMs),
    };
  }

  async dispatchMaterialAlert(params: {
    eventId: string;
    symbol: string;
    category?: string;
    title: string;
    body: string;
    priority: AlertPriority;
    url: string;
    forceBypassCooldown?: boolean;
    ttlSeconds?: number;
    targetUserId?: string;
    nowMs?: number;
  }): Promise<DispatchedNotification> {
    const now = params.nowMs ?? Date.now();
    const istDay = getIstDayString(now);
    const symbolKey = params.symbol.trim().toUpperCase();
    const category = (params.category ?? "INTRADAY_SIGNAL").trim().toUpperCase();
    const notificationId = `notif-${crypto.randomUUID()}`;
    const ttlSeconds = params.ttlSeconds ?? 3600;
    const dayStats = this.dailyAlertCounts.get(istDay) ?? { sent: 0, suppressed: 0 };

    const recordSuppressed = (reason: string): DispatchedNotification => {
      dayStats.suppressed++;
      this.dailyAlertCounts.set(istDay, dayStats);
      const suppressed: DispatchedNotification = {
        id: notificationId,
        eventId: params.eventId,
        category,
        title: params.title,
        body: params.body,
        priority: params.priority,
        symbol: symbolKey,
        url: params.url,
        dispatchedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
        deliveredCount: 0,
        suppressedReason: reason,
      };
      this.notificationHistory.unshift(suppressed);
      if (this.notificationHistory.length > 100) this.notificationHistory.pop();

      this.appendDeliveryLog({
        id: `dlog-${crypto.randomUUID()}`,
        notificationId,
        eventId: params.eventId,
        symbol: symbolKey,
        category,
        priority: params.priority,
        endpointHash: null,
        status: "SUPPRESSED",
        attempts: 0,
        httpStatus: null,
        errorMessage: reason,
        latencyMs: 0,
        url: params.url,
        timestamp: new Date(now).toISOString(),
      });
      this.persistToLocalDisk();
      return suppressed;
    };

    if (!params.forceBypassCooldown) {
      // 1. Optional F&O-to-cash spillover policy toggle
      if (category === "FNO_CASH_SPILLOVER" && !this.smartAlertPolicy.allowFnoSpilloverAlerts) {
        return recordSuppressed("F&O-to-cash spillover alerts are disabled in Smart Alert Policy.");
      }

      // 2. Hard IST daily alert cap
      if (dayStats.sent >= this.smartAlertPolicy.maxDailyAlerts) {
        return recordSuppressed(
          `Daily alert limit reached (${dayStats.sent}/${this.smartAlertPolicy.maxDailyAlerts} on ${istDay} IST).`
        );
      }

      // 3. Global quiet hours check (P1 overrides quiet hours)
      if (
        params.priority !== "P1" &&
        isWithinQuietHoursIst(
          this.smartAlertPolicy.quietHoursStartIst,
          this.smartAlertPolicy.quietHoursEndIst,
          now
        )
      ) {
        return recordSuppressed(
          `Suppressed during quiet hours (${this.smartAlertPolicy.quietHoursStartIst}:00–${this.smartAlertPolicy.quietHoursEndIst}:00 IST).`
        );
      }

      // 4. Exact event deduplication
      const dedupeKey = `${params.eventId}:${symbolKey}:${params.targetUserId ?? "ALL"}`;
      const lastEvent = this.sentEventKeys.get(dedupeKey);
      if (lastEvent && now - lastEvent < this.smartAlertPolicy.categoryCooldownMinutes * 60_000) {
        return recordSuppressed("Duplicate alert suppressed within deduplication window.");
      }

      // 5. Per-symbol cooldown
      const lastSym = this.lastSymbolSentMs.get(symbolKey);
      const symCooldownMs = this.smartAlertPolicy.perSymbolCooldownMinutes * 60_000;
      if (lastSym && now - lastSym < symCooldownMs) {
        const remMins = Math.max(1, Math.ceil((symCooldownMs - (now - lastSym)) / 60_000));
        return recordSuppressed(
          `Per-symbol cooldown active for ${symbolKey} (${remMins}m remaining of ${this.smartAlertPolicy.perSymbolCooldownMinutes}m window).`
        );
      }

      // 6. Category cooldown (for non-P1 alerts)
      const lastCat = this.lastCategorySentMs.get(category);
      const catCooldownMs = this.smartAlertPolicy.categoryCooldownMinutes * 60_000;
      if (params.priority !== "P1" && lastCat && now - lastCat < catCooldownMs) {
        const remMins = Math.max(1, Math.ceil((catCooldownMs - (now - lastCat)) / 60_000));
        return recordSuppressed(
          `Category cooldown active for ${category} (${remMins}m remaining of ${this.smartAlertPolicy.categoryCooldownMinutes}m window).`
        );
      }

      this.sentEventKeys.set(dedupeKey, now);
      this.lastSymbolSentMs.set(symbolKey, now);
      this.lastCategorySentMs.set(category, now);
    }

    dayStats.sent++;
    this.dailyAlertCounts.set(istDay, dayStats);

    let deliveredCount = 0;
    let failedCount = 0;
    let expiredRemovedCount = 0;
    let eligibleTargets = 0;

    const payload = JSON.stringify({
      notificationId,
      title: params.title,
      body: params.body,
      priority: params.priority,
      category,
      symbol: symbolKey,
      url: params.url,
      timestamp: new Date(now).toISOString(),
    });

    for (const sub of Array.from(this.subscriptions.values())) {
      if (params.targetUserId && sub.userId !== params.targetUserId) {
        continue;
      }
      if (
        !params.forceBypassCooldown &&
        PRIORITY_WEIGHT[params.priority] > PRIORITY_WEIGHT[sub.minPriority]
      ) {
        continue;
      }
      if (
        !params.forceBypassCooldown &&
        params.priority !== "P1" &&
        isWithinQuietHoursIst(sub.quietHoursStartIst, sub.quietHoursEndIst, now)
      ) {
        continue;
      }
      if (
        !params.forceBypassCooldown &&
        (params.priority === "P3" || params.priority === "P4") &&
        sub.watchlist.length > 0 &&
        !sub.watchlist.includes(symbolKey)
      ) {
        continue;
      }

      eligibleTargets++;
      const res = await this.sendWithRetry(sub, payload, ttlSeconds);
      if (res.ok) {
        deliveredCount++;
        sub.lastDeliveredAt = new Date(now).toISOString();
      } else if (res.status === "EXPIRED_410_REMOVED") {
        expiredRemovedCount++;
      } else {
        failedCount++;
      }

      this.appendDeliveryLog({
        id: `dlog-${crypto.randomUUID()}`,
        notificationId,
        eventId: params.eventId,
        symbol: symbolKey,
        category,
        priority: params.priority,
        endpointHash: hashEndpoint(sub.id),
        status: res.status,
        attempts: res.attempts,
        httpStatus: res.httpStatus,
        errorMessage: res.errorMessage,
        latencyMs: res.latencyMs,
        url: params.url,
        timestamp: new Date(now).toISOString(),
      });
    }

    if (eligibleTargets === 0) {
      this.appendDeliveryLog({
        id: `dlog-${crypto.randomUUID()}`,
        notificationId,
        eventId: params.eventId,
        symbol: symbolKey,
        category,
        priority: params.priority,
        endpointHash: null,
        status: "NO_SUBSCRIBERS",
        attempts: 0,
        httpStatus: null,
        errorMessage: "No active Web Push device subscriptions registered for this alert.",
        latencyMs: 0,
        url: params.url,
        timestamp: new Date(now).toISOString(),
      });
    }

    const record: DispatchedNotification = {
      id: notificationId,
      eventId: params.eventId,
      category,
      title: params.title,
      body: params.body,
      priority: params.priority,
      symbol: symbolKey,
      url: params.url,
      dispatchedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
      deliveredCount,
      failedCount,
      expiredRemovedCount,
    };

    this.notificationHistory.unshift(record);
    if (this.notificationHistory.length > 100) this.notificationHistory.pop();
    this.persistToLocalDisk();

    return record;
  }
}

// Default singleton instance backing Express routes & existing callers
export const pushService = new PushNotificationService();

export function getSmartAlertPolicy(): SmartAlertPolicy {
  return pushService.getSmartAlertPolicy();
}

export function updateSmartAlertPolicy(
  patch: Partial<Omit<SmartAlertPolicy, "updatedAt">>
): SmartAlertPolicy {
  return pushService.updateSmartAlertPolicy(patch);
}

export function getSmartAlertStats(nowMs = Date.now()): SmartAlertDailyStats {
  return pushService.getSmartAlertStats(nowMs);
}

export function resetSmartAlertStateForTest(): void {
  pushService.resetStateForTest();
}

export async function loadPushSubscriptionsFromSupabase(): Promise<number> {
  return pushService.loadSubscriptionsFromSupabase();
}

export function getVapidPublicKey(): string {
  return pushService.getVapidPublicKey();
}

export function registerPushSubscription(
  record: Omit<PushSubscriptionRecord, "id" | "createdAt">
) {
  return pushService.registerPushSubscription(record);
}

export function recoverPushSubscription(params: {
  userId: string;
  subscription: webpush.PushSubscription;
  previousEndpoint?: string | null;
  watchlist?: string[];
  minPriority?: AlertPriority;
  quietHoursStartIst?: number;
  quietHoursEndIst?: number;
  cooldownMinutes?: number;
  recoveredBy?: string;
}) {
  return pushService.recoverPushSubscription(params);
}

export function removePushSubscription(endpoint: string, userId: string) {
  return pushService.removePushSubscription(endpoint, userId);
}

export function getNotificationHistory(): DispatchedNotification[] {
  return pushService.getNotificationHistory();
}

export function getPushDeliveryLogs(limit = 50): PushDeliveryLogEntry[] {
  return pushService.getDeliveryLogs(limit);
}

export function getPushSubscriptionHealth(endpoint?: string | null, userId?: string) {
  return pushService.getSubscriptionHealth(endpoint, userId);
}

export async function dispatchMaterialAlert(params: {
  eventId: string;
  symbol: string;
  category?: string;
  title: string;
  body: string;
  priority: AlertPriority;
  url: string;
  forceBypassCooldown?: boolean;
  ttlSeconds?: number;
  targetUserId?: string;
  nowMs?: number;
}): Promise<DispatchedNotification> {
  return pushService.dispatchMaterialAlert(params);
}
