/**
 * Phase 0 Security & Access Guard Middleware:
 * - Restricted CORS with full method support (GET, POST, PUT, PATCH, DELETE, OPTIONS).
 * - Cross-origin write protection: rejects mutating requests whose Origin header is not allowlisted.
 * - Optional constant-time PERSONAL_ACCESS_TOKEN guard for private remote deployments
 *   while keeping local personal mode login-free when PERSONAL_ACCESS_TOKEN is unset.
 */

import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isOriginAllowed(
  origin: string | undefined,
  allowedOrigins: Set<string>,
  requestHost?: string
): boolean {
  if (!origin) return true;
  if (allowedOrigins.has(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.run\.app$/i.test(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.lovable\.app$/i.test(origin)) return true;
  if (requestHost) {
    try {
      const parsed = new URL(origin);
      if (parsed.host.toLowerCase() === requestHost.toLowerCase()) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Constant-time token verification using SHA-256 digests so comparison never leaks
 * token length or timing side channels.
 */
export function verifyPersonalAccessToken(
  provided: string | undefined,
  expected: string | undefined
): boolean {
  const cleanExpected = (expected ?? "").trim();
  if (!cleanExpected) return true; // Guard disabled in default personal mode
  const cleanProvided = (provided ?? "").trim();
  if (!cleanProvided) return false;
  const a = crypto.createHash("sha256").update(cleanProvided, "utf8").digest();
  const b = crypto.createHash("sha256").update(cleanExpected, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

export function extractRequestAccessToken(req: Request): string | undefined {
  const headerKey = req.headers["x-predictwise-key"];
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim();
  }
  const auth = req.headers.authorization;
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return undefined;
}

/**
 * Validates Web Push subscription endpoint URLs against outbound SSRF:
 * - Strictly requires `https:` scheme
 * - Rejects loopback, RFC1918 private networks, IPv6 private/loopback, and cloud metadata endpoints
 */
export function isSafePushEndpointUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== "string" || rawUrl.length === 0 || rawUrl.length > 2048) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return false;

  if (
    host === "localhost" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return false;
  }

  // Block raw IPv4 loopback, private, and link-local/metadata ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return false;
    const [a, b] = octets;
    if (a === 127 || a === 10 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }

  // Block IPv6 unique local / link-local ranges
  if (host.includes(":")) {
    if (
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe80") ||
      host.startsWith("::ffff:127.") ||
      host.startsWith("::ffff:10.") ||
      host.startsWith("::ffff:169.254.") ||
      host.startsWith("::ffff:192.168.")
    ) {
      return false;
    }
  }

  return true;
}

export function createApiSecurityMiddleware(allowedOrigins: Set<string>) {
  return function apiSecurityMiddleware(req: Request, res: Response, next: NextFunction) {
    const origin = req.headers.origin;
    const host = req.headers.host;
    const originOk = isOriginAllowed(origin, allowedOrigins, host);

    if (origin && originOk) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-PredictWise-Key"
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }

    // Block cross-origin mutating requests from untrusted origins
    if (MUTATING_METHODS.has(req.method) && origin && !originOk) {
      return res.status(403).json({
        error: "Cross-origin write blocked. Origin is not in ALLOWED_ORIGINS.",
      });
    }

    // Optional personal access token guard (enabled only when PERSONAL_ACCESS_TOKEN is configured)
    const configuredToken = process.env.PERSONAL_ACCESS_TOKEN;
    if (configuredToken && configuredToken.trim().length > 0 && req.path !== "/health/live") {
      const provided = extractRequestAccessToken(req);
      if (!verifyPersonalAccessToken(provided, configuredToken)) {
        return res.status(401).json({
          error: "Personal access token required.",
        });
      }
    }

    return next();
  };
}
