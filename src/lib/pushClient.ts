import { apiFetch } from "@/lib/apiClient";
import type { AlertPriority } from "@/lib/fourLayerEngine";

export interface PushClientPreferences {
  watchlist: string[];
  minPriority: AlertPriority;
  quietHoursStartIst: number;
  quietHoursEndIst: number;
  cooldownMinutes: number;
}

export interface PushStatusServerResponse {
  ok: boolean;
  health: {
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
  };
  policy: {
    perSymbolCooldownMinutes: number;
    categoryCooldownMinutes: number;
    maxDailyAlerts: number;
    quietHoursStartIst: number;
    quietHoursEndIst: number;
    allowFnoSpilloverAlerts: boolean;
    updatedAt: string;
  };
  stats: {
    istDate: string;
    sentTodayCount: number;
    suppressedTodayCount: number;
    remainingDailyQuota: number;
    maxDailyAlerts: number;
    activeCooldownSymbols: Array<{ symbol: string; unlocksAtIso: string }>;
    subscriberCount: number;
  };
}

export interface PushDeliveryLogItem {
  id: string;
  notificationId: string;
  eventId: string;
  symbol: string;
  category: string;
  priority: AlertPriority;
  endpointHash: string | null;
  status:
    | "DELIVERED"
    | "FAILED"
    | "EXPIRED_410_REMOVED"
    | "SUPPRESSED"
    | "NO_SUBSCRIBERS"
    | "RECOVERED";
  attempts: number;
  httpStatus: number | null;
  errorMessage: string | null;
  latencyMs: number;
  url: string;
  timestamp: string;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerPredictWiseServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration("/sw.js");
    if (existing) return existing;
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

export async function getCurrentBrowserSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await registerPredictWiseServiceWorker();
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeDeviceToWebPush(prefs: PushClientPreferences): Promise<{
  ok: boolean;
  permission: NotificationPermission | "unsupported";
  subscription: PushSubscription | null;
  message: string;
}> {
  if (!isWebPushSupported()) {
    return {
      ok: false,
      permission: "unsupported",
      subscription: null,
      message: "This browser does not support Service Worker Web Push notifications.",
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      ok: false,
      permission,
      subscription: null,
      message:
        permission === "denied"
          ? "Notification permission is blocked in browser settings. Allow notifications for this site to enable real device alerts."
          : "Notification permission prompt was dismissed.",
    };
  }

  const reg = await registerPredictWiseServiceWorker();
  if (!reg) {
    return {
      ok: false,
      permission,
      subscription: null,
      message: "Service Worker (/sw.js) could not be registered.",
    };
  }
  await navigator.serviceWorker.ready;

  const keyRes = await apiFetch("/api/push/vapid-public-key");
  if (!keyRes.ok) {
    return {
      ok: false,
      permission,
      subscription: null,
      message: "Could not retrieve VAPID public key from server.",
    };
  }
  const { publicKey } = (await keyRes.json()) as { publicKey?: string };
  if (!publicKey) {
    return {
      ok: false,
      permission,
      subscription: null,
      message: "Server VAPID public key is not configured.",
    };
  }

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const applicationServerKey = urlBase64ToUint8Array(publicKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
    });
  }

  const saveRes = await apiFetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subscription: sub.toJSON(),
      watchlist: prefs.watchlist,
      minPriority: prefs.minPriority,
      quietHoursStartIst: prefs.quietHoursStartIst,
      quietHoursEndIst: prefs.quietHoursEndIst,
      cooldownMinutes: prefs.cooldownMinutes,
    }),
  });

  if (!saveRes.ok) {
    return {
      ok: false,
      permission,
      subscription: sub,
      message: "Browser created push subscription, but server persistence failed.",
    };
  }

  return {
    ok: true,
    permission,
    subscription: sub,
    message: "Device Web Push subscription active and persisted with VAPID authentication.",
  };
}

export async function unsubscribeDeviceFromWebPush(): Promise<{
  ok: boolean;
  message: string;
}> {
  const sub = await getCurrentBrowserSubscription();
  if (!sub) {
    return { ok: true, message: "No active device push subscription found." };
  }
  const endpoint = sub.endpoint;
  try {
    await apiFetch("/api/push/unsubscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
    });
  } catch {
    // Still unsubscribe locally
  }
  await sub.unsubscribe().catch(() => false);
  return { ok: true, message: "Device unsubscribed from Web Push notifications." };
}

/**
 * Verifies browser subscription health against the backend and automatically recovers
 * if the server lost/purged the endpoint or if browser rotated keys while permission is granted.
 */
export async function verifyAndRecoverPushSubscription(
  prefs: PushClientPreferences
): Promise<{
  swRegistered: boolean;
  browserSubscribed: boolean;
  serverSynced: boolean;
  recovered: boolean;
  endpoint: string | null;
  serverStatus: PushStatusServerResponse | null;
  message: string;
}> {
  const reg = await registerPredictWiseServiceWorker();
  const swRegistered = Boolean(reg);
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  const endpoint = sub?.endpoint ?? null;

  const qs = endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : "";
  const statusRes = await apiFetch(`/api/push/status${qs}`);
  const serverStatus = statusRes.ok
    ? ((await statusRes.json()) as PushStatusServerResponse)
    : null;

  // Case 1: Browser has a subscription, but backend doesn't have it (e.g. rotated or purged) -> Recover!
  if (sub && serverStatus?.health.needsRecovery) {
    const recRes = await apiFetch("/api/push/recover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        watchlist: prefs.watchlist,
        minPriority: prefs.minPriority,
        quietHoursStartIst: prefs.quietHoursStartIst,
        quietHoursEndIst: prefs.quietHoursEndIst,
        cooldownMinutes: prefs.cooldownMinutes,
        recoveredBy: "client_auto_recovery",
      }),
    });
    if (recRes.ok) {
      const updatedRes = await apiFetch(`/api/push/status?endpoint=${encodeURIComponent(sub.endpoint)}`);
      const updatedStatus = updatedRes.ok
        ? ((await updatedRes.json()) as PushStatusServerResponse)
        : serverStatus;
      return {
        swRegistered,
        browserSubscribed: true,
        serverSynced: true,
        recovered: true,
        endpoint,
        serverStatus: updatedStatus,
        message: "Recovered missing server push subscription automatically.",
      };
    }
  }

  return {
    swRegistered,
    browserSubscribed: Boolean(sub),
    serverSynced: Boolean(sub && serverStatus?.health.endpointRegistered),
    recovered: false,
    endpoint,
    serverStatus,
    message: sub
      ? serverStatus?.health.endpointRegistered
        ? "Push subscription verified healthy on device and server."
        : "Browser subscription exists but server verification pending."
      : swRegistered
        ? "Service Worker active (/sw.js). Enable device notifications to register a real Web Push endpoint."
        : "Service Worker not yet active in this browser session.",
  };
}
