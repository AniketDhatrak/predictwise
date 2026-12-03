/**
 * Phase 5: Automatic Paper Trading Portfolios (Conservative / Standard / Aggressive)
 * & Persistent Trade Journal Store
 *
 * - Persists to Supabase (`auto_paper_portfolios`, `trade_journal_entries`) when configured,
 *   with dev-only local JSON fallback (`data/phase5_portfolios_journal.json`).
 * - Supports `{ persistLocal: false }` for 100% isolated unit tests.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { OHLCVCandle } from "../src/lib/indicators";
import type { IntradayTradeSignal } from "../src/lib/intradayEngine";
import {
  PAPER_PORTFOLIO_PROFILES,
  computeWilsonConfidenceInterval,
  evaluateAutoPaperEntry,
  resolveAutoPaperTradeFromCandles,
  type AutoPaperTrade,
  type ConfidenceIntervalStat,
  type PaperPortfolioId,
  type PaperPortfolioProfile,
  type TradeJournalEntry,
} from "../src/lib/phase5Engine";

interface PersistedPhase5Data {
  trades: AutoPaperTrade[];
  journal: TradeJournalEntry[];
  lastSyncedAt: string | null;
}

export interface PortfolioSummarySnapshot {
  profile: PaperPortfolioProfile;
  currentEquityInr: number;
  realizedPnlInr: number;
  totalCostsInr: number;
  openCount: number;
  closedCount: number;
  winRateCi: ConfidenceIntervalStat;
  profitFactor: number | null;
  maxDrawdownInr: number;
  openTrades: AutoPaperTrade[];
  closedTrades: AutoPaperTrade[];
}

const DATA_DIR = path.resolve(process.cwd(), "data");
const LOCAL_FILE = path.join(DATA_DIR, "phase5_portfolios_journal.json");

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

export class AutoPaperPortfolioStore {
  private trades: AutoPaperTrade[] = [];
  private journal: TradeJournalEntry[] = [];
  private lastSyncedAt: string | null = null;
  private readonly persistLocal: boolean;

  constructor(options?: { persistLocal?: boolean }) {
    this.persistLocal = options?.persistLocal ?? true;
    if (this.persistLocal) {
      this.loadLocal();
    }
  }

  private loadLocal(): void {
    try {
      if (fs.existsSync(LOCAL_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(LOCAL_FILE, "utf-8")) as Partial<PersistedPhase5Data>;
        if (Array.isArray(parsed.trades)) this.trades = parsed.trades;
        if (Array.isArray(parsed.journal)) this.journal = parsed.journal;
        if (typeof parsed.lastSyncedAt === "string") this.lastSyncedAt = parsed.lastSyncedAt;
      }
    } catch {
      // Clean empty start
    }
  }

  private saveLocal(): void {
    if (!this.persistLocal) return;
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const payload: PersistedPhase5Data = {
        trades: this.trades.slice(0, 600),
        journal: this.journal.slice(0, 600),
        lastSyncedAt: this.lastSyncedAt,
      };
      fs.writeFileSync(LOCAL_FILE, JSON.stringify(payload, null, 2), "utf-8");
    } catch {
      // Non-fatal
    }
  }

  async hydrateFromSupabase(): Promise<{ tradesLoaded: number; journalLoaded: number }> {
    const cfg = getSupabaseConfig();
    if (!cfg) return { tradesLoaded: this.trades.length, journalLoaded: this.journal.length };

    try {
      const [tRes, jRes] = await Promise.all([
        fetch(`${cfg.url}/rest/v1/auto_paper_portfolios?select=*&order=opened_at.desc&limit=400`, {
          headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
        }),
        fetch(`${cfg.url}/rest/v1/trade_journal_entries?select=*&order=updated_at.desc&limit=400`, {
          headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
        }),
      ]);

      if (tRes.ok) {
        const rows = (await tRes.json()) as Array<{ payload?: AutoPaperTrade }>;
        const seen = new Set(this.trades.map((t) => t.id));
        for (const r of rows) {
          if (r.payload?.id && !seen.has(r.payload.id)) {
            this.trades.push(r.payload);
            seen.add(r.payload.id);
          }
        }
      }

      if (jRes.ok) {
        const rows = (await jRes.json()) as Array<{ payload?: TradeJournalEntry }>;
        const seen = new Set(this.journal.map((j) => j.id));
        for (const r of rows) {
          if (r.payload?.id && !seen.has(r.payload.id)) {
            this.journal.push(r.payload);
            seen.add(r.payload.id);
          }
        }
      }
      this.saveLocal();
    } catch {
      // Fall back cleanly to local state
    }

    return { tradesLoaded: this.trades.length, journalLoaded: this.journal.length };
  }

  private persistTradeToSupabase(trade: AutoPaperTrade): void {
    const cfg = getSupabaseConfig();
    if (!cfg) return;
    void fetch(`${cfg.url}/rest/v1/auto_paper_portfolios?on_conflict=id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        id: trade.id,
        portfolio_id: trade.portfolioId,
        symbol: trade.symbol,
        status: trade.status,
        opened_at: trade.openedAt,
        payload: trade,
      }),
    }).catch(() => {});
  }

  private persistJournalToSupabase(entry: TradeJournalEntry): void {
    const cfg = getSupabaseConfig();
    if (!cfg) return;
    void fetch(`${cfg.url}/rest/v1/trade_journal_entries?on_conflict=id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        id: entry.id,
        trade_id: entry.tradeId,
        portfolio_id: entry.portfolioId,
        symbol: entry.symbol,
        updated_at: entry.updatedAt,
        payload: entry,
      }),
    }).catch(() => {});
  }

  /**
   * Evaluates signals across all 3 portfolios (CONSERVATIVE, STANDARD, AGGRESSIVE)
   * and records any newly admitted automatic paper trades idempotently.
   */
  syncSignals(
    signals: IntradayTradeSignal[],
    nowMs = Date.now()
  ): { admittedTrades: AutoPaperTrade[]; evaluations: Array<{ portfolioId: PaperPortfolioId; symbol: string; admitted: boolean; reason: string }> } {
    const admittedTrades: AutoPaperTrade[] = [];
    const evaluations: Array<{ portfolioId: PaperPortfolioId; symbol: string; admitted: boolean; reason: string }> = [];
    const profileIds: PaperPortfolioId[] = ["CONSERVATIVE", "STANDARD", "AGGRESSIVE"];

    for (const pid of profileIds) {
      const profile = PAPER_PORTFOLIO_PROFILES[pid];
      for (const sig of signals) {
        const res = evaluateAutoPaperEntry({
          profile,
          signal: sig,
          existingTrades: this.trades,
          nowMs,
        });
        evaluations.push({
          portfolioId: pid,
          symbol: sig.symbol,
          admitted: res.admitted,
          reason: res.reason,
        });
        if (res.admitted && res.trade) {
          this.trades.unshift(res.trade);
          admittedTrades.push(res.trade);
          this.persistTradeToSupabase(res.trade);
        }
      }
    }

    this.lastSyncedAt = new Date(nowMs).toISOString();
    if (admittedTrades.length > 0) {
      this.saveLocal();
    }
    return { admittedTrades, evaluations };
  }

  /**
   * Resolves OPEN paper trades for a given symbol against latest closed candles
   * and auto-creates a structured Trade Journal record when a trade closes.
   */
  resolveOpenTradesForSymbol(symbol: string, candles: OHLCVCandle[]): AutoPaperTrade[] {
    const cleanSym = symbol.toUpperCase();
    const newlyClosed: AutoPaperTrade[] = [];

    for (let i = 0; i < this.trades.length; i++) {
      const t = this.trades[i];
      if (t.status !== "OPEN" || t.symbol !== cleanSym) continue;
      const updated = resolveAutoPaperTradeFromCandles(t, candles);
      if (updated.status !== "OPEN") {
        this.trades[i] = updated;
        newlyClosed.push(updated);
        this.persistTradeToSupabase(updated);

        // Auto-seed an editable Trade Journal entry if not already present
        if (!this.journal.some((j) => j.tradeId === updated.id)) {
          const entry: TradeJournalEntry = {
            id: `jrn-${updated.id}`,
            tradeId: updated.id,
            portfolioId: updated.portfolioId,
            symbol: updated.symbol,
            direction: updated.direction,
            strategyId: updated.strategyId,
            entryPrice: updated.entryPrice,
            exitPrice: updated.exitPrice,
            quantity: updated.quantity,
            netPnlInr: updated.netPnlInr,
            rMultiple: updated.rMultiple,
            setupQualityScore: updated.setupQualityScore,
            regime: updated.regime,
            preTradeThesis: updated.entryReason,
            postTradeNotes: updated.exitReason ?? "Auto-resolved from verified closed candles.",
            tags: [updated.status, updated.portfolioId],
            ruleAdherence: {
              followedStop: true,
              respectedRiskCap: true,
              waitedForClose: true,
              noRevengeTrade: true,
            },
            createdAt: updated.openedAt,
            updatedAt: updated.closedAt ?? new Date().toISOString(),
          };
          this.journal.unshift(entry);
          this.persistJournalToSupabase(entry);
        }
      }
    }

    if (newlyClosed.length > 0) {
      this.saveLocal();
    }
    return newlyClosed;
  }

  getPortfolioSummaries(): {
    lastSyncedAt: string | null;
    portfolios: PortfolioSummarySnapshot[];
  } {
    const ids: PaperPortfolioId[] = ["CONSERVATIVE", "STANDARD", "AGGRESSIVE"];
    const portfolios = ids.map((id) => {
      const profile = PAPER_PORTFOLIO_PROFILES[id];
      const mine = this.trades.filter((t) => t.portfolioId === id);
      const openTrades = mine.filter((t) => t.status === "OPEN");
      const closedTrades = mine
        .filter((t) => t.status !== "OPEN")
        .sort((a, b) => Date.parse(a.closedAt ?? a.openedAt) - Date.parse(b.closedAt ?? b.openedAt));

      const realizedPnlInr = round2(closedTrades.reduce((s, t) => s + (t.netPnlInr ?? 0), 0));
      const totalCostsInr = round2(closedTrades.reduce((s, t) => s + (t.costsInr ?? 0), 0));
      const wins = closedTrades.filter((t) => (t.netPnlInr ?? 0) > 0).length;
      const grossWins = closedTrades
        .filter((t) => (t.netPnlInr ?? 0) > 0)
        .reduce((s, t) => s + (t.netPnlInr ?? 0), 0);
      const grossLosses = Math.abs(
        closedTrades
          .filter((t) => (t.netPnlInr ?? 0) < 0)
          .reduce((s, t) => s + (t.netPnlInr ?? 0), 0)
      );
      const profitFactor =
        grossLosses > 0 ? round2(grossWins / grossLosses) : grossWins > 0 ? 99 : null;

      // Max equity drawdown
      let equity = profile.initialCapitalInr;
      let peak = equity;
      let maxDd = 0;
      for (const t of closedTrades) {
        equity += t.netPnlInr ?? 0;
        if (equity > peak) peak = equity;
        const dd = peak - equity;
        if (dd > maxDd) maxDd = dd;
      }

      return {
        profile,
        currentEquityInr: round2(profile.initialCapitalInr + realizedPnlInr),
        realizedPnlInr,
        totalCostsInr,
        openCount: openTrades.length,
        closedCount: closedTrades.length,
        winRateCi: computeWilsonConfidenceInterval(wins, closedTrades.length, 30),
        profitFactor,
        maxDrawdownInr: round2(maxDd),
        openTrades,
        closedTrades: [...closedTrades].reverse(),
      };
    });

    return {
      lastSyncedAt: this.lastSyncedAt,
      portfolios,
    };
  }

  getAllTrades(): AutoPaperTrade[] {
    return [...this.trades];
  }

  getJournalEntries(): TradeJournalEntry[] {
    return [...this.journal];
  }

  upsertJournalEntry(
    input: Omit<TradeJournalEntry, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ): TradeJournalEntry {
    const nowIso = new Date().toISOString();
    const existingIdx = input.id ? this.journal.findIndex((j) => j.id === input.id) : -1;

    if (existingIdx >= 0) {
      const updated: TradeJournalEntry = {
        ...this.journal[existingIdx],
        ...input,
        id: this.journal[existingIdx].id,
        updatedAt: nowIso,
      };
      this.journal[existingIdx] = updated;
      this.persistJournalToSupabase(updated);
      this.saveLocal();
      return updated;
    }

    const created: TradeJournalEntry = {
      ...input,
      id: input.id || `jrn-${crypto.randomUUID()}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.journal.unshift(created);
    this.persistJournalToSupabase(created);
    this.saveLocal();
    return created;
  }
}

export const autoPaperPortfolioStore = new AutoPaperPortfolioStore({ persistLocal: true });
