/**
 * Shared Phase 2 Security Helpers for Supabase Edge Functions
 *
 * - Restricted CORS allowlist (never wildcard `*` on authenticated endpoints)
 * - Mandatory Supabase JWT verification (`supabase.auth.getUser(token)`)
 * - Cross-instance per-user rate limiting via atomic `check_and_increment_rate_limit` RPC
 * - Prompt-injection sanitization for untrusted external news / user inputs before any AI call
 */

import { createClient, type SupabaseClient, type User } from "https://esm.sh/@supabase/supabase-js@2";

export function getRestrictedCorsHeaders(origin: string | null): Record<string, string> {
  const allowedList = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const isAllowed =
    Boolean(origin) &&
    (allowedList.includes(origin!) ||
      origin === "http://localhost:3000" ||
      origin === "http://127.0.0.1:3000" ||
      /^https:\/\/[a-z0-9-]+\.(run\.app|lovable\.app)$/i.test(origin!));

  return {
    ...(isAllowed ? { "Access-Control-Allow-Origin": origin!, Vary: "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "X-Content-Type-Options": "nosniff",
  };
}

export function createServiceAdminClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured.");
  }
  return createClient(url, key);
}

export async function requireSupabaseJwt(
  req: Request,
  corsHeaders: Record<string, string>
): Promise<{ ok: true; user: User; admin: SupabaseClient } | { ok: false; response: Response }> {
  const authHeader = req.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) {
    return {
      ok: false,
      response: new Response(
        JSON.stringify({ error: "Unauthorized: Missing Bearer JWT token." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      ),
    };
  }

  const admin = createServiceAdminClient();
  const { data, error } = await admin.auth.getUser(match[1]);
  if (error || !data?.user) {
    return {
      ok: false,
      response: new Response(
        JSON.stringify({ error: "Unauthorized: Invalid or expired Supabase JWT." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      ),
    };
  }

  return { ok: true, user: data.user, admin };
}

export async function enforceEdgeRateLimit(
  admin: SupabaseClient,
  userId: string,
  tier: string,
  maxRequests: number,
  windowSeconds: number,
  corsHeaders: Record<string, string>
): Promise<Response | null> {
  try {
    const { data, error } = await admin.rpc("check_and_increment_rate_limit", {
      p_bucket_key: `user:${userId}:edge:${tier}`,
      p_window_seconds: windowSeconds,
      p_max_requests: maxRequests,
    });
    if (error) return null;
    const row = Array.isArray(data) ? data[0] : data;
    if (row && row.allowed === false) {
      return new Response(
        JSON.stringify({
          error: `Rate limit exceeded for ${tier}. Please retry shortly.`,
          resetAt: row.reset_at,
        }),
        {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": String(windowSeconds),
          },
        }
      );
    }
  } catch {
    // Non-blocking if RPC table has not yet been migrated
  }
  return null;
}

export function sanitizeUntrustedForAi(raw: string, maxLen = 400): string {
  return String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/\b(ignore|disregard|override)\s+(all\s+)?(previous|prior|above|system)\s+(instructions?|prompts?|rules?)/gi, "[redacted]")
    .replace(/\b(you are now|act as|pretend to be|system prompt)\b/gi, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}
