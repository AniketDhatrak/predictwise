/**
 * Secure Server-Side Streamable HTTP MCP Adapter for NSE India Official MCP Servers:
 *
 * 1. NSE Bhavcopy MCP (5-year Daily EOD History):
 *    https://mcp.nseindia.in/bhavcopy/cm/mcp
 *
 * 2. NSE CM Market Live MCP (~1–3 minute delayed exchange snapshots, breadth, mood, sectors):
 *    https://mcp.nseindia.in/cmmkt/mcp
 *
 * Features:
 * - Streamable HTTP session handshake (`initialize` + `Mcp-Session-Id`)
 * - Handles both `application/json` and `text/event-stream` (`event: message` / `data:`) responses
 * - Automatic session reconnect on expiry (HTTP 404/400/session error)
 * - Token-bucket rate limiting + exponential backoff retries
 * - TTL caching + live Provider Health telemetry (never silently fabricates data)
 */

export interface ProviderHealthStatus {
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

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  fetchedAt: string;
}

interface McpServerConfig {
  id: string;
  name: string;
  role: string;
  url: string;
  isDelayed: boolean;
  delayNotice: string;
  maxRequestsPerMinute: number;
}

class TokenBucket {
  private tokens: number;
  private lastRefill: number;
  constructor(private readonly capacity: number, private readonly refillPerMs: number) {
    this.tokens = capacity;
    this.lastRefill = Date.now();
  }

  tryConsume(): boolean {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerMs);
    this.lastRefill = now;
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    return false;
  }
}

function parseMcpResponseText(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return JSON.parse(trimmed);
  }
  // Parse Streamable HTTP SSE format (`event: message` + `data: {...}`)
  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith("data:")) {
      const payload = line.slice(5).trim();
      if (payload && payload !== "[DONE]") {
        return JSON.parse(payload);
      }
    }
  }
  throw new Error(`Unparseable MCP response: ${trimmed.slice(0, 120)}`);
}

function extractMcpToolPayload(rpcResponse: unknown): unknown {
  const resp = rpcResponse as {
    error?: { code?: number; message?: string };
    result?: {
      isError?: boolean;
      structuredContent?: unknown;
      content?: Array<{ type?: string; text?: string }>;
    };
  };

  if (resp?.error) {
    throw new Error(`MCP JSON-RPC error ${resp.error.code ?? ""}: ${resp.error.message ?? "Unknown"}`);
  }

  const result = resp?.result;
  if (!result) return null;
  if (result.isError) {
    const errText = result.content?.[0]?.text ?? "MCP tool returned error";
    throw new Error(errText);
  }
  if (result.structuredContent !== undefined) {
    return result.structuredContent;
  }

  const textBlock = result.content?.find((c) => typeof c.text === "string")?.text;
  if (!textBlock) return result;
  try {
    return JSON.parse(textBlock);
  } catch {
    return textBlock;
  }
}

class NseMcpClient {
  private sessionId: string | null = null;
  private initPromise: Promise<string> | null = null;
  private rpcId = 1;
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly limiter: TokenBucket;

  public health: ProviderHealthStatus;

  constructor(private readonly cfg: McpServerConfig) {
    this.limiter = new TokenBucket(cfg.maxRequestsPerMinute, cfg.maxRequestsPerMinute / 60_000);
    this.health = {
      id: cfg.id,
      name: cfg.name,
      role: cfg.role,
      status: "DISCONNECTED",
      isDelayed: cfg.isDelayed,
      delayNotice: cfg.delayNotice,
      latencyMs: null,
      lastSuccessAt: null,
      lastError: null,
      requestsTotal: 0,
      errorCount: 0,
      cacheHits: 0,
      endpoint: cfg.url,
    };
  }

  private async initializeSession(): Promise<string> {
    if (this.sessionId) return this.sessionId;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        const res = await fetch(this.cfg.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            "User-Agent": "PredictWise-MCP-Client/1.0",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: this.rpcId++,
            method: "initialize",
            params: {
              protocolVersion: "2024-11-05",
              capabilities: {},
              clientInfo: { name: "PredictWise", version: "2.0.0" },
            },
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error(`MCP initialize HTTP ${res.status}`);
        }

        const sid = res.headers.get("mcp-session-id") ?? res.headers.get("Mcp-Session-Id") ?? "";
        await res.text();
        this.sessionId = sid;

        // Send notifications/initialized (best-effort)
        fetch(this.cfg.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            ...(sid ? { "Mcp-Session-Id": sid } : {}),
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            method: "notifications/initialized",
          }),
        }).catch(() => {});

        return sid;
      } finally {
        clearTimeout(timeout);
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  async callTool<T = unknown>(
    toolName: string,
    args: Record<string, unknown> = {},
    ttlMs = 45_000
  ): Promise<{ data: T; fetchedAt: string; fromCache: boolean; latencyMs: number }> {
    const cacheKey = `${toolName}:${JSON.stringify(args)}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      this.health.cacheHits++;
      return {
        data: cached.value as T,
        fetchedAt: cached.fetchedAt,
        fromCache: true,
        latencyMs: 0,
      };
    }

    if (!this.limiter.tryConsume()) {
      // If rate limited and we have stale cache, return error rather than silently serving stale
      throw new Error(`Rate limit reached for ${this.cfg.name}`);
    }

    const maxAttempts = 3;
    let lastErr: Error | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const t0 = Date.now();
      this.health.requestsTotal++;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12_000);

      try {
        const sid = await this.initializeSession();
        const res = await fetch(this.cfg.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            "User-Agent": "PredictWise-MCP-Client/1.0",
            ...(sid ? { "Mcp-Session-Id": sid } : {}),
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: this.rpcId++,
            method: "tools/call",
            params: {
              name: toolName,
              arguments: args,
            },
          }),
          signal: controller.signal,
        });

        if (res.status === 404 || res.status === 400) {
          // Session expired — clear and retry
          this.sessionId = null;
          throw new Error(`MCP session reset (HTTP ${res.status})`);
        }
        if (!res.ok) {
          throw new Error(`MCP HTTP ${res.status}`);
        }

        const text = await res.text();
        const parsed = parseMcpResponseText(text);
        const payload = extractMcpToolPayload(parsed) as T;
        const latencyMs = Date.now() - t0;
        const fetchedAt = new Date().toISOString();

        this.health.status = latencyMs > 4500 ? "DEGRADED" : "HEALTHY";
        this.health.latencyMs = latencyMs;
        this.health.lastSuccessAt = fetchedAt;
        this.health.lastError = null;

        this.cache.set(cacheKey, {
          value: payload,
          expiresAt: Date.now() + ttlMs,
          fetchedAt,
        });

        return { data: payload, fetchedAt, fromCache: false, latencyMs };
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        this.health.errorCount++;
        this.health.lastError = lastErr.message;
        if (attempt < maxAttempts) {
          const backoffMs = 250 * 2 ** (attempt - 1);
          await new Promise((r) => setTimeout(r, backoffMs));
        }
      } finally {
        clearTimeout(timeout);
      }
    }

    this.health.status = this.health.lastSuccessAt ? "DEGRADED" : "DISCONNECTED";
    throw lastErr ?? new Error(`MCP call ${toolName} failed`);
  }

  async ping(): Promise<ProviderHealthStatus> {
    try {
      await this.initializeSession();
      if (this.health.status === "DISCONNECTED") {
        this.health.status = "HEALTHY";
        this.health.lastSuccessAt = new Date().toISOString();
      }
    } catch (err) {
      this.health.status = "DISCONNECTED";
      this.health.lastError = err instanceof Error ? err.message : String(err);
    }
    return this.health;
  }
}

export const nseBhavcopyMcp = new NseMcpClient({
  id: "nse-bhavcopy-mcp",
  name: "NSE Bhavcopy MCP",
  role: "5-Year Daily EOD History, Screening & Backtesting",
  url: "https://mcp.nseindia.in/bhavcopy/cm/mcp",
  isDelayed: true,
  delayNotice: "Official NSE End-of-Day Bhavcopy (5Y historical EOD)",
  maxRequestsPerMinute: 45,
});

export const nseLiveMcp = new NseMcpClient({
  id: "nse-cmmkt-mcp",
  name: "NSE CM Market Live MCP",
  role: "Market Snapshots, Breadth, Mood & Sector Context",
  url: "https://mcp.nseindia.in/cmmkt/mcp",
  isDelayed: true,
  delayNotice: "Exchange Snapshot (~1–3 min delayed — not tick-by-tick real-time)",
  maxRequestsPerMinute: 60,
});

/**
 * High-level typed NSE MCP helpers — mapped to verified live tool schemas
 * discovered via JSON-RPC `tools/list` on both official NSE MCP servers.
 */
export async function fetchNseMarketBreadth(dateYyyyMmDd?: string) {
  return nseBhavcopyMcp.callTool<Record<string, unknown>>(
    "get_market_breadth",
    dateYyyyMmDd ? { date: dateYyyyMmDd } : {},
    60_000
  );
}

export async function fetchNseMarketMood(dateYyyyMmDd?: string) {
  return nseBhavcopyMcp.callTool<Record<string, unknown>>(
    "get_market_mood",
    dateYyyyMmDd ? { date: dateYyyyMmDd } : {},
    60_000
  );
}

export async function fetchNseIndexSnapshot(indexName?: string) {
  if (indexName) {
    return nseLiveMcp.callTool<Record<string, unknown>>(
      "cm_get_index_quote",
      { indexName },
      30_000
    );
  }
  return nseLiveMcp.callTool<Record<string, unknown>>(
    "cm_get_live_indices",
    { group: "broad", nameFilter: "" },
    30_000
  );
}

export async function fetchNseSectorHeatmap() {
  return nseLiveMcp.callTool<Record<string, unknown>>(
    "cm_get_live_indices",
    { group: "sectoral", nameFilter: "" },
    45_000
  );
}

export async function fetchNseLiveQuote(symbol: string) {
  return nseLiveMcp.callTool<Record<string, unknown>>(
    "cm_get_stock_quote",
    { symbol: symbol.toUpperCase() },
    20_000
  );
}

export async function fetchNseBulkQuotes(symbols: string[]) {
  return nseBhavcopyMcp.callTool<Record<string, unknown>>(
    "get_bulk_quote",
    { symbols: symbols.map((s) => s.toUpperCase()).slice(0, 50) },
    30_000
  );
}

export async function fetchNseBhavcopyHistory(symbol: string, months = 3) {
  // Official NSE Bhavcopy MCP schema caps `months` at 3 per chunk
  const clampedMonths = Math.max(1, Math.min(3, Math.round(months)));
  return nseBhavcopyMcp.callTool<Record<string, unknown>>(
    "get_stock_history",
    { symbol: symbol.toUpperCase(), months: clampedMonths },
    5 * 60_000
  );
}

export async function fetchNseHistoricalPriceOnDate(symbol: string, dateYyyyMmDd: string) {
  return nseBhavcopyMcp.callTool<Record<string, unknown>>(
    "get_ltp_by_date",
    { symbol: symbol.toUpperCase(), date: dateYyyyMmDd },
    30 * 60_000
  );
}
