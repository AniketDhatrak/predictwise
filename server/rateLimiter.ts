/**
 * Phase 2 Security: Cross-Instance Per-User Rate Limiter
 *
 * - Primary backend: Atomic PostgreSQL RPC `public.check_and_increment_rate_limit`
 *   on Supabase so rate limits hold identically across multiple server instances / Edge workers.
 * - Fallback backend: Deterministic in-memory fixed-window bucket used ONLY when Supabase
 *   service-role credentials are unconfigured or temporarily unreachable.
 */

import type { Request, Response, NextFunction } from "express";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAtIso: string;
  retryAfterSeconds: number;
  backend: "supabase-rpc" | "memory-fallback";
}

interface MemoryBucket {
  windowStartMs: number;
  count: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();

function getSupabaseRpcConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

export function checkMemoryRateLimit(params: {
  bucketKey: string;
  windowSeconds: number;
  maxRequests: number;
  nowMs?: number;
}): RateLimitResult {
  const nowMs = params.nowMs ?? Date.now();
  const windowMs = Math.max(1, params.windowSeconds) * 1000;
  const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
  const resetMs = windowStartMs + windowMs;

  const existing = memoryBuckets.get(params.bucketKey);
  let count = 1;
  if (existing && existing.windowStartMs === windowStartMs) {
    count = existing.count + 1;
    existing.count = count;
  } else {
    memoryBuckets.set(params.bucketKey, { windowStartMs, count: 1 });
  }

  // Periodic map cap cleanup
  if (memoryBuckets.size > 5000) {
    for (const [k, v] of memoryBuckets.entries()) {
      if (v.windowStartMs + windowMs < nowMs) {
        memoryBuckets.delete(k);
      }
    }
  }

  const allowed = count <= params.maxRequests;
  return {
    allowed,
    remaining: Math.max(0, params.maxRequests - count),
    limit: params.maxRequests,
    resetAtIso: new Date(resetMs).toISOString(),
    retryAfterSeconds: Math.max(1, Math.ceil((resetMs - nowMs) / 1000)),
    backend: "memory-fallback",
  };
}

export interface SupabaseRateLimitRpcRow {
  allowed?: boolean;
  current_count?: number;
  retry_after_seconds?: number;
  remaining?: number;
  reset_at?: string;
}

/**
 * Decodes the PostgreSQL `check_and_increment_rate_limit` RPC response accurately.
 * Matches SQL return columns `(allowed, current_count, retry_after_seconds)` and remains
 * backward-compatible with legacy `(remaining, reset_at)` responses.
 */
export function parseSupabaseRateLimitRpcRow(
  raw: unknown,
  maxRequests: number,
  windowSeconds: number,
  nowMs = Date.now()
): RateLimitResult | null {
  const row = (Array.isArray(raw) ? raw[0] : raw) as SupabaseRateLimitRpcRow | undefined;
  if (!row || typeof row.allowed !== "boolean") return null;

  const currentCount =
    typeof row.current_count === "number" && Number.isFinite(row.current_count)
      ? row.current_count
      : null;

  const remaining =
    currentCount !== null
      ? Math.max(0, maxRequests - currentCount)
      : typeof row.remaining === "number" && Number.isFinite(row.remaining)
      ? Math.max(0, row.remaining)
      : row.allowed
      ? Math.max(0, maxRequests - 1)
      : 0;

  let retryAfterSeconds: number;
  let resetAtIso: string;

  if (typeof row.retry_after_seconds === "number" && Number.isFinite(row.retry_after_seconds)) {
    retryAfterSeconds = Math.max(1, Math.ceil(row.retry_after_seconds));
    resetAtIso = new Date(nowMs + retryAfterSeconds * 1000).toISOString();
  } else if (typeof row.reset_at === "string" && Number.isFinite(Date.parse(row.reset_at))) {
    resetAtIso = row.reset_at;
    retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(resetAtIso) - nowMs) / 1000));
  } else {
    retryAfterSeconds = Math.max(1, windowSeconds);
    resetAtIso = new Date(nowMs + retryAfterSeconds * 1000).toISOString();
  }

  return {
    allowed: row.allowed,
    remaining,
    limit: maxRequests,
    resetAtIso,
    retryAfterSeconds,
    backend: "supabase-rpc",
  };
}

/**
 * Extracts the client IP safely using Express's `trust proxy`-validated `req.ip`
 * instead of blindly trusting raw spoofable `x-forwarded-for` headers.
 */
export function resolveTrustedClientIp(req: Pick<Request, "ip" | "socket">): string {
  const ip = (req.ip || req.socket?.remoteAddress || "unknown").trim();
  return ip.replace(/^::ffff:/, "") || "unknown";
}

export async function checkCrossInstanceRateLimit(params: {
  bucketKey: string;
  windowSeconds: number;
  maxRequests: number;
  nowMs?: number;
}): Promise<RateLimitResult> {
  const cfg = getSupabaseRpcConfig();
  if (cfg) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_500);
    try {
      const res = await fetch(`${cfg.url}/rest/v1/rpc/check_and_increment_rate_limit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
        body: JSON.stringify({
          p_bucket_key: params.bucketKey,
          p_window_seconds: params.windowSeconds,
          p_max_requests: params.maxRequests,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const payload = (await res.json()) as unknown;
        const parsed = parseSupabaseRateLimitRpcRow(
          payload,
          params.maxRequests,
          params.windowSeconds,
          params.nowMs ?? Date.now()
        );
        if (parsed) return parsed;
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return checkMemoryRateLimit(params);
}

/**
 * Express middleware factory for per-client cross-instance rate limiting.
 */
export function createPerUserRateLimiter(params: {
  tier: string;
  maxRequests: number;
  windowSeconds: number;
  keyByIpWhenUnauthenticated?: boolean;
}) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const ip = resolveTrustedClientIp(req);
    const subject = `ip:${ip}`;

    const bucketKey = `${subject}:${params.tier}`;
    const result = await checkCrossInstanceRateLimit({
      bucketKey,
      windowSeconds: params.windowSeconds,
      maxRequests: params.maxRequests,
    });

    res.setHeader("X-RateLimit-Limit", String(result.limit));
    res.setHeader("X-RateLimit-Remaining", String(result.remaining));
    res.setHeader("X-RateLimit-Reset", result.resetAtIso);
    res.setHeader("X-RateLimit-Backend", result.backend);

    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
      res.status(429).json({
        error: `Rate limit exceeded for ${params.tier}. Retry in ${result.retryAfterSeconds}s.`,
        retryAfterSeconds: result.retryAfterSeconds,
      });
      return;
    }

    next();
  };
}
