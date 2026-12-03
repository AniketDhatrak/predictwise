/**
 * Phase 3: Own Persistent Candle Database (1m / 5m / 15m / 1d)
 *
 * Storage Architecture:
 * - Primary: Supabase PostgreSQL table `public.market_candles` (hydrated on startup,
 *   upserted idempotently on `(symbol, timeframe, ts_ms)`).
 * - Dev-only fallback: Atomic local JSON (`data/market_candles.json`) strictly when
 *   `NODE_ENV !== "production"` and `SUPABASE_SERVICE_ROLE_KEY` is unconfigured.
 * - Every ingested candle is strictly closed, validated, deduplicated, and sorted chronologically.
 */

import fs from "node:fs";
import path from "node:path";
import type { OHLCVCandle } from "../src/lib/indicators";

export type CandleTimeframe = "1m" | "5m" | "15m" | "1d";

export interface StoredCandleRow extends OHLCVCandle {
  source: string;
  ingestedAt: string;
}

export interface CandleDatabaseStats {
  backend: "supabase" | "dev-local-json" | "memory-ephemeral";
  totalCandles: number;
  uniqueSymbols: number;
  byTimeframe: Record<CandleTimeframe, number>;
  bySource: Record<string, number>;
  symbols: Array<{
    symbol: string;
    counts: Record<CandleTimeframe, number>;
    latestBarIso: string | null;
    sources: string[];
  }>;
  lastIngestedAt: string | null;
}

const DATA_DIR = path.resolve(process.cwd(), "data");
const CANDLES_FILE = path.join(DATA_DIR, "market_candles.json");
const MAX_BARS_PER_SYMBOL_TF = 2000;

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

function isDevLocalJsonAllowed(): boolean {
  return process.env.NODE_ENV !== "production" && getSupabaseConfig() === null;
}

export class CandleDatabase {
  // Key: `${SYMBOL}:${TIMEFRAME}` -> Map<tsMs, StoredCandleRow>
  private readonly store = new Map<string, Map<number, StoredCandleRow>>();
  private readonly persistLocal: boolean;
  private initialized = false;
  private lastIngestedAt: string | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: { persistLocal?: boolean } = {}) {
    this.persistLocal = options.persistLocal ?? true;
  }

  getStorageBackend(): "supabase" | "dev-local-json" | "memory-ephemeral" {
    if (getSupabaseConfig()) return "supabase";
    return isDevLocalJsonAllowed() ? "dev-local-json" : "memory-ephemeral";
  }

  async initialize(): Promise<{ hydratedCandles: number; backend: string }> {
    if (this.initialized) {
      return { hydratedCandles: this.getTotalCount(), backend: this.getStorageBackend() };
    }
    this.initialized = true;

    const cfg = getSupabaseConfig();
    if (cfg) {
      try {
        const res = await fetch(
          `${cfg.url}/rest/v1/market_candles?select=symbol,timeframe,ts_ms,bar_time,open,high,low,close,volume,source,ingested_at&order=ts_ms.desc&limit=5000`,
          {
            headers: {
              apikey: cfg.key,
              Authorization: `Bearer ${cfg.key}`,
            },
          }
        );
        if (res.ok) {
          const rows = (await res.json()) as Array<{
            symbol: string;
            timeframe: CandleTimeframe;
            ts_ms: number;
            bar_time: string;
            open: number;
            high: number;
            low: number;
            close: number;
            volume: number;
            source: string;
            ingested_at: string;
          }>;
          for (const r of rows) {
            this.putLocalRow(r.symbol, r.timeframe, {
              timestamp: Number(r.ts_ms),
              date: r.timeframe === "1d" ? String(r.bar_time).slice(0, 10) : String(r.bar_time),
              open: Number(r.open),
              high: Number(r.high),
              low: Number(r.low),
              close: Number(r.close),
              volume: Number(r.volume || 0),
              source: r.source,
              ingestedAt: r.ingested_at,
            });
          }
        }
      } catch {
        // Non-fatal on startup; table may not yet be migrated
      }
      return { hydratedCandles: this.getTotalCount(), backend: "supabase" };
    }

    if (isDevLocalJsonAllowed()) {
      try {
        if (fs.existsSync(CANDLES_FILE)) {
          const raw = JSON.parse(fs.readFileSync(CANDLES_FILE, "utf8")) as Record<
            string,
            StoredCandleRow[]
          >;
          for (const [key, list] of Object.entries(raw || {})) {
            const [sym, tf] = key.split(":") as [string, CandleTimeframe];
            if (!sym || !tf || !Array.isArray(list)) continue;
            for (const row of list) {
              this.putLocalRow(sym, tf, row);
            }
          }
        }
      } catch {
        // Ignore corrupt dev cache
      }
    }

    return { hydratedCandles: this.getTotalCount(), backend: this.getStorageBackend() };
  }

  private putLocalRow(symbol: string, timeframe: CandleTimeframe, row: StoredCandleRow): boolean {
    const key = `${symbol.trim().toUpperCase()}:${timeframe}`;
    let bucket = this.store.get(key);
    if (!bucket) {
      bucket = new Map<number, StoredCandleRow>();
      this.store.set(key, bucket);
    }
    const isNew = !bucket.has(row.timestamp);
    bucket.set(row.timestamp, row);

    if (bucket.size > MAX_BARS_PER_SYMBOL_TF) {
      const oldestKeys = Array.from(bucket.keys())
        .sort((a, b) => a - b)
        .slice(0, bucket.size - MAX_BARS_PER_SYMBOL_TF);
      for (const k of oldestKeys) bucket.delete(k);
    }
    return isNew;
  }

  /**
   * Deduplicates and persists closed OHLCV candles into our Candle Database.
   */
  upsertCandles(
    symbol: string,
    timeframe: CandleTimeframe,
    candles: OHLCVCandle[],
    source: string
  ): { insertedCount: number; totalForSeries: number } {
    const sym = symbol.trim().toUpperCase();
    const nowIso = new Date().toISOString();
    let insertedCount = 0;

    const rowsToSync: Array<Record<string, unknown>> = [];

    for (const c of candles) {
      if (
        !Number.isFinite(c.timestamp) ||
        !Number.isFinite(c.open) ||
        !Number.isFinite(c.high) ||
        !Number.isFinite(c.low) ||
        !Number.isFinite(c.close) ||
        c.open <= 0 ||
        c.high < c.low
      ) {
        continue;
      }

      const storedRow: StoredCandleRow = {
        timestamp: c.timestamp,
        date: c.date || (timeframe === "1d" ? new Date(c.timestamp).toISOString().slice(0, 10) : new Date(c.timestamp).toISOString()),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: Number.isFinite(c.volume) && c.volume >= 0 ? c.volume : 0,
        source,
        ingestedAt: nowIso,
      };

      const isNew = this.putLocalRow(sym, timeframe, storedRow);
      if (isNew) {
        insertedCount++;
        rowsToSync.push({
          symbol: sym,
          timeframe,
          ts_ms: storedRow.timestamp,
          bar_time: new Date(storedRow.timestamp).toISOString(),
          open: storedRow.open,
          high: storedRow.high,
          low: storedRow.low,
          close: storedRow.close,
          volume: Math.round(storedRow.volume),
          source,
          ingested_at: nowIso,
        });
      }
    }

    if (insertedCount > 0) {
      this.lastIngestedAt = nowIso;
      this.scheduleLocalFlush();
      void this.syncRowsToSupabase(rowsToSync);
    }

    const totalForSeries = this.store.get(`${sym}:${timeframe}`)?.size ?? 0;
    return { insertedCount, totalForSeries };
  }

  private scheduleLocalFlush() {
    if (!this.persistLocal || !isDevLocalJsonAllowed()) return;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        const serialized: Record<string, StoredCandleRow[]> = {};
        for (const [key, map] of this.store.entries()) {
          serialized[key] = Array.from(map.values()).sort((a, b) => a.timestamp - b.timestamp);
        }
        const tmp = `${CANDLES_FILE}.tmp.${process.pid}.${Date.now()}`;
        fs.writeFileSync(tmp, JSON.stringify(serialized), "utf8");
        fs.renameSync(tmp, CANDLES_FILE);
      } catch {
        // non-fatal dev JSON write error
      }
    }, 500);
  }

  private async syncRowsToSupabase(rows: Array<Record<string, unknown>>): Promise<void> {
    const cfg = getSupabaseConfig();
    if (!cfg || rows.length === 0) return;
    // Batch upserts in chunks of 200 to stay well within PostgREST payload limits
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      try {
        await fetch(`${cfg.url}/rest/v1/market_candles?on_conflict=symbol,timeframe,ts_ms`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: cfg.key,
            Authorization: `Bearer ${cfg.key}`,
            Prefer: "resolution=merge-duplicates,return=minimal",
          },
          body: JSON.stringify(chunk),
        });
      } catch {
        // non-fatal background sync
      }
    }
  }

  getCandles(symbol: string, timeframe: CandleTimeframe, limit = 1500): StoredCandleRow[] {
    const key = `${symbol.trim().toUpperCase()}:${timeframe}`;
    const map = this.store.get(key);
    if (!map || map.size === 0) return [];
    const sorted = Array.from(map.values()).sort((a, b) => a.timestamp - b.timestamp);
    return sorted.slice(-Math.max(1, limit));
  }

  getSymbolsForTimeframe(timeframe: CandleTimeframe, minBars = 40): string[] {
    const out: string[] = [];
    for (const [key, map] of this.store.entries()) {
      const [sym, tf] = key.split(":");
      if (tf === timeframe && map.size >= minBars && !sym.startsWith("^")) {
        out.push(sym);
      }
    }
    return out.sort();
  }

  getTotalCount(): number {
    let total = 0;
    for (const m of this.store.values()) total += m.size;
    return total;
  }

  getStats(): CandleDatabaseStats {
    const byTimeframe: Record<CandleTimeframe, number> = { "1m": 0, "5m": 0, "15m": 0, "1d": 0 };
    const bySource: Record<string, number> = {};
    const perSymbol = new Map<
      string,
      { counts: Record<CandleTimeframe, number>; latestTs: number; sources: Set<string> }
    >();

    let totalCandles = 0;
    for (const [key, map] of this.store.entries()) {
      const [sym, tf] = key.split(":") as [string, CandleTimeframe];
      if (!sym || !tf || !(tf in byTimeframe)) continue;
      const count = map.size;
      totalCandles += count;
      byTimeframe[tf] += count;

      let entry = perSymbol.get(sym);
      if (!entry) {
        entry = {
          counts: { "1m": 0, "5m": 0, "15m": 0, "1d": 0 },
          latestTs: 0,
          sources: new Set<string>(),
        };
        perSymbol.set(sym, entry);
      }
      entry.counts[tf] += count;

      for (const row of map.values()) {
        bySource[row.source] = (bySource[row.source] ?? 0) + 1;
        entry.sources.add(row.source);
        if (row.timestamp > entry.latestTs) entry.latestTs = row.timestamp;
      }
    }

    const symbols = Array.from(perSymbol.entries())
      .map(([symbol, info]) => ({
        symbol,
        counts: info.counts,
        latestBarIso: info.latestTs > 0 ? new Date(info.latestTs).toISOString() : null,
        sources: Array.from(info.sources),
      }))
      .sort((a, b) => {
        const sumA = a.counts["1m"] + a.counts["5m"] + a.counts["15m"] + a.counts["1d"];
        const sumB = b.counts["1m"] + b.counts["5m"] + b.counts["15m"] + b.counts["1d"];
        return sumB - sumA;
      });

    return {
      backend: this.getStorageBackend(),
      totalCandles,
      uniqueSymbols: perSymbol.size,
      byTimeframe,
      bySource,
      symbols,
      lastIngestedAt: this.lastIngestedAt,
    };
  }
}

export const candleDatabase = new CandleDatabase();
