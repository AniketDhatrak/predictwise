/**
 * PredictWise Service Worker — End-to-End Web Push Delivery, Click Actions,
 * Deep Linking & Automatic Subscription Recovery (Phase 8)
 *
 * Capabilities:
 * - Receives real VAPID Web Push payloads even when the app tab is closed.
 * - Displays interactive click actions ("Open Stock Analysis" & "Dismiss").
 * - Deep-links directly to `/stock/:symbol` (focusing an existing tab or opening a new window).
 * - Automatically recovers rotated/expired browser subscriptions via `pushsubscriptionchange`.
 * - Caches minimal app shell assets for PWA installability without breaking live API traffic.
 */

const CACHE_NAME = "predictwise-shell-v3";
const SHELL_ASSETS = ["/", "/manifest.json", "/pwa-192x192.png", "/icon.svg"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

// Network-first fetch handler for navigations; never cache /api/* responses
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match("/") || new Response("Offline", { status: 503 }))
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "PredictWise — Material Market Alert",
    body: "Open full evidence-based stock analysis",
    priority: "P2",
    category: "INTRADAY_SIGNAL",
    symbol: "RELIANCE",
    url: "/stock/RELIANCE",
    notificationId: `pw-${Date.now()}`,
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text();
    }
  }

  const targetUrl =
    typeof payload.url === "string" && payload.url.startsWith("/")
      ? payload.url
      : payload.symbol
        ? `/stock/${encodeURIComponent(String(payload.symbol).toUpperCase())}`
        : "/ai-intelligence";

  const options = {
    body: payload.body,
    icon: "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    tag: `predictwise-${payload.symbol || "MARKET"}-${payload.category || "ALERT"}-${payload.priority || "P2"}`,
    renotify: payload.priority === "P1",
    requireInteraction: payload.priority === "P1",
    timestamp: Date.now(),
    data: {
      url: targetUrl,
      priority: payload.priority,
      category: payload.category,
      symbol: payload.symbol,
      notificationId: payload.notificationId,
    },
    actions: [
      { action: "open", title: "Open Stock Analysis" },
      { action: "dismiss", title: "Dismiss" },
    ],
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action === "dismiss") return;

  const data = event.notification.data || {};
  const targetUrl =
    typeof data.url === "string" && data.url.startsWith("/")
      ? data.url
      : data.symbol
        ? `/stock/${encodeURIComponent(String(data.symbol).toUpperCase())}`
        : "/ai-intelligence";

  const absoluteUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client && client.url.startsWith(self.location.origin)) {
          return client
            .navigate(absoluteUrl)
            .catch(() => client)
            .then(() => client.focus());
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(absoluteUrl);
      }
      return undefined;
    })
  );
});

/**
 * Automatic Subscription Recovery:
 * When the browser rotates or expires a push endpoint, immediately re-subscribe
 * using the VAPID applicationServerKey and sync the replacement subscription to the backend.
 */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keyRes = await fetch("/api/push/vapid-public-key");
        if (!keyRes.ok) return;
        const { publicKey } = await keyRes.json();
        if (!publicKey) return;

        const padding = "=".repeat((4 - (publicKey.length % 4)) % 4);
        const base64 = (publicKey + padding).replace(/-/g, "+").replace(/_/g, "/");
        const raw = atob(base64);
        const keyBytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) keyBytes[i] = raw.charCodeAt(i);

        const newSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes,
        });

        await fetch("/api/push/recover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            previousEndpoint: event.oldSubscription ? event.oldSubscription.endpoint : null,
            subscription: newSub.toJSON(),
            recoveredBy: "sw_pushsubscriptionchange",
          }),
        });
      } catch {
        // Client app will also verify and recover on next active session
      }
    })()
  );
});
