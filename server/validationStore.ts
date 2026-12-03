/**
 * Phase 3: Durable Persistence for Walk-Forward Validation Runs & Point-in-Time Signal Feature Dataset
 *
 * Storage Architecture:
 * - Primary: Supabase PostgreSQL (`public.walkforward_validation_runs` & `public.signal_feature_outcomes`)
 *   hydrated automatically on server startup.
 * - Dev-only fallback: Atomic local JSON (`data/validation_state.json`) strictly when
 *   `NODE_ENV !== "production"` and `SUPABASE_SERVICE_ROLE_KEY` is unconfigured.
 * - Exposes `getAutoDisabledStrategyIds()` derived from the latest stored walk-forward run
 *   so live intraday scanning blocks any strategy with negative out-of-sample net expectancy after Groww costs.
 */

import fs from "node:fs";
import path from "node:path";
import type { StrategyId } from "../src/lib/intradayEngine";
import type { SignalFeatureOutcomeRecord } from "../src/lib/featureDataset";
import type { WalkForwardValidationReport } from "../src/lib/walkForwardEngine";

const DATA_DIR = path.resolve(process.cwd(), "data");
const STATE_FILE = path.join(DATA_DIR, "validation_state.json");
const MAX_RUNS_MEMORY = 20;
const MAX_DATASET_MEMORY = 1500;

interface PersistedValidationState {
  runs: WalkForwardValidationReport[];
  dataset: SignalFeatureOutcomeRecord[];
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

function isDevLocalJsonAllowed(): boolean {
  return process.env.NODE_ENV !== "production" && getSupabaseConfig() === null;
}

export class ValidationStore {
  private runs: WalkForwardValidationReport[] = [];
  private datasetById = new Map<string, SignalFeatureOutcomeRecord>();
  private initialized = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  getStorageBackend(): "supabase" | "dev-local-json" | "memory-ephemeral" {
    if (getSupabaseConfig()) return "supabase";
    return isDevLocalJsonAllowed() ? "dev-local-json" : "memory-ephemeral";
  }

  async initialize(): Promise<{ hydratedRuns: number; hydratedRecords: number; backend: string }> {
    if (this.initialized) {
      return {
        hydratedRuns: this.runs.length,
        hydratedRecords: this.datasetById.size,
        backend: this.getStorageBackend(),
      };
    }
    this.initialized = true;

    const cfg = getSupabaseConfig();
    if (cfg) {
      try {
        const [runsRes, dsRes] = await Promise.all([
          fetch(`${cfg.url}/rest/v1/walkforward_validation_runs?select=report_json&order=created_at.desc&limit=10`, {
            headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
          }),
          fetch(
            `${cfg.url}/rest/v1/signal_feature_outcomes?select=*&order=signal_ts_ms.desc&limit=500`,
            {
              headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
            }
          ),
        ]);

        if (runsRes.ok) {
          const rows = (await runsRes.json()) as Array<{ report_json?: WalkForwardValidationReport }>;
          for (const r of rows) {
            if (r.report_json && r.report_json.runId) {
              this.runs.push(r.report_json);
            }
          }
        }

        if (dsRes.ok) {
          const rows = (await dsRes.json()) as Array<Record<string, unknown>>;
          for (const r of rows) {
            if (!r.id || !r.symbol) continue;
            const rec: SignalFeatureOutcomeRecord = {
              id: String(r.id),
              symbol: String(r.symbol),
              timeframe: (r.timeframe as SignalFeatureOutcomeRecord["timeframe"]) ?? "5m",
              strategyId: String(r.strategy_id) as SignalFeatureOutcomeRecord["strategyId"],
              modelId: String(r.model_id) as SignalFeatureOutcomeRecord["modelId"],
              direction: r.direction === "SHORT" ? "SHORT" : "BUY",
              regime: (r.regime as SignalFeatureOutcomeRecord["regime"]) ?? "unknown",
              signalTsMs: Number(r.signal_ts_ms ?? 0),
              signalTimeIso: String(r.signal_time ?? new Date().toISOString()),
              entryTsMs: r.entry_ts_ms != null ? Number(r.entry_ts_ms) : null,
              entryPrice: Number(r.entry_price ?? 0),
              stopLoss: Number(r.stop_loss ?? 0),
              target1: Number(r.target1 ?? 0),
              predictedProbWin: Number(r.predicted_prob_win ?? 0.5),
              features: (r.features_json as SignalFeatureOutcomeRecord["features"]) ?? ({} as SignalFeatureOutcomeRecord["features"]),
              outcome: (r.outcome as SignalFeatureOutcomeRecord["outcome"]) ?? "PENDING",
              actualWin: typeof r.actual_win === "boolean" ? r.actual_win : null,
              quantity: r.quantity != null ? Number(r.quantity) : null,
              grossPnlInr: r.gross_pnl_inr != null ? Number(r.gross_pnl_inr) : null,
              costsInr: r.costs_inr != null ? Number(r.costs_inr) : null,
              netPnlInr: r.net_pnl_inr != null ? Number(r.net_pnl_inr) : null,
              rMultiple: r.r_multiple != null ? Number(r.r_multiple) : null,
              exitTsMs: r.exit_ts_ms != null ? Number(r.exit_ts_ms) : null,
              splitBucket: (r.split_bucket as SignalFeatureOutcomeRecord["splitBucket"]) ?? "LIVE",
              loggedAt: String(r.logged_at ?? new Date().toISOString()),
            };
            this.datasetById.set(rec.id, rec);
          }
        }
      } catch {
        // Non-fatal if migration hasn't been applied yet
      }

      return {
        hydratedRuns: this.runs.length,
        hydratedRecords: this.datasetById.size,
        backend: "supabase",
      };
    }

    if (isDevLocalJsonAllowed()) {
      try {
        if (fs.existsSync(STATE_FILE)) {
          const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as PersistedValidationState;
          if (Array.isArray(parsed?.runs)) {
            this.runs = parsed.runs.slice(0, MAX_RUNS_MEMORY);
          }
          if (Array.isArray(parsed?.dataset)) {
            for (const rec of parsed.dataset.slice(0, MAX_DATASET_MEMORY)) {
              if (rec?.id) this.datasetById.set(rec.id, rec);
            }
          }
        }
      } catch {
        // Ignore corrupt dev cache
      }
    }

    return {
      hydratedRuns: this.runs.length,
      hydratedRecords: this.datasetById.size,
      backend: this.getStorageBackend(),
    };
  }

  saveValidationRun(report: WalkForwardValidationReport): void {
    // Store compact copy of report (keep dataset records separately in datasetById)
    const compactReport: WalkForwardValidationReport = {
      ...report,
      loggedRecords: report.loggedRecords.slice(0, 60),
    };
    this.runs.unshift(compactReport);
    if (this.runs.length > MAX_RUNS_MEMORY) {
      this.runs = this.runs.slice(0, MAX_RUNS_MEMORY);
    }

    for (const rec of report.loggedRecords) {
      this.datasetById.set(rec.id, rec);
    }
    this.pruneDatasetMemory();

    this.scheduleLocalFlush();
    void this.syncRunToSupabase(compactReport);
    void this.syncDatasetRecordsToSupabase(report.loggedRecords);
  }

  logLiveSignalFeatureRecord(record: SignalFeatureOutcomeRecord): void {
    if (this.datasetById.has(record.id)) return;
    this.datasetById.set(record.id, record);
    this.pruneDatasetMemory();
    this.scheduleLocalFlush();
    void this.syncDatasetRecordsToSupabase([record]);
  }

  getLatestReport(): WalkForwardValidationReport | null {
    return this.runs[0] ?? null;
  }

  getRecentRuns(limit = 10): WalkForwardValidationReport[] {
    return this.runs.slice(0, Math.max(1, limit));
  }

  getAutoDisabledStrategyIds(): StrategyId[] {
    const latest = this.runs[0];
    if (!latest || !Array.isArray(latest.autoDisabledStrategies)) return [];
    return [...latest.autoDisabledStrategies];
  }

  getRecentDatasetRecords(limit = 100): SignalFeatureOutcomeRecord[] {
    return Array.from(this.datasetById.values())
      .sort((a, b) => b.signalTsMs - a.signalTsMs)
      .slice(0, Math.max(1, limit));
  }

  getDatasetCount(): number {
    return this.datasetById.size;
  }

  private pruneDatasetMemory() {
    if (this.datasetById.size <= MAX_DATASET_MEMORY) return;
    const sorted = Array.from(this.datasetById.values()).sort((a, b) => b.signalTsMs - a.signalTsMs);
    this.datasetById = new Map(sorted.slice(0, MAX_DATASET_MEMORY).map((r) => [r.id, r]));
  }

  private scheduleLocalFlush() {
    if (!isDevLocalJsonAllowed()) return;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        const payload: PersistedValidationState = {
          runs: this.runs,
          dataset: this.getRecentDatasetRecords(MAX_DATASET_MEMORY),
        };
        const tmp = `${STATE_FILE}.tmp.${process.pid}.${Date.now()}`;
        fs.writeFileSync(tmp, JSON.stringify(payload), "utf8");
        fs.renameSync(tmp, STATE_FILE);
      } catch {
        // non-fatal dev JSON write error
      }
    }, 400);
  }

  private async syncRunToSupabase(report: WalkForwardValidationReport): Promise<void> {
    const cfg = getSupabaseConfig();
    if (!cfg) return;
    try {
      await fetch(`${cfg.url}/rest/v1/walkforward_validation_runs?on_conflict=run_id`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify({
          run_id: report.runId,
          timeframe: report.timeframe,
          symbols_json: report.symbols,
          auto_disabled_strategies: report.autoDisabledStrategies,
          logistic_beats_baselines: report.logisticSummary.beatsBaselinesOutOfSample,
          report_json: report,
          created_at: report.createdAt,
        }),
      });
    } catch {
      // non-fatal background sync
    }
  }

  private async syncDatasetRecordsToSupabase(records: SignalFeatureOutcomeRecord[]): Promise<void> {
    const cfg = getSupabaseConfig();
    if (!cfg || records.length === 0) return;

    const rows = records.map((r) => ({
      id: r.id,
      symbol: r.symbol,
      timeframe: r.timeframe,
      strategy_id: r.strategyId,
      model_id: r.modelId,
      direction: r.direction,
      regime: r.regime,
      signal_ts_ms: r.signalTsMs,
      signal_time: r.signalTimeIso,
      entry_ts_ms: r.entryTsMs,
      entry_price: r.entryPrice,
      stop_loss: r.stopLoss,
      target1: r.target1,
      predicted_prob_win: r.predictedProbWin,
      features_json: r.features,
      outcome: r.outcome,
      actual_win: r.actualWin,
      quantity: r.quantity,
      gross_pnl_inr: r.grossPnlInr,
      costs_inr: r.costsInr,
      net_pnl_inr: r.netPnlInr,
      r_multiple: r.rMultiple,
      exit_ts_ms: r.exitTsMs,
      split_bucket: r.splitBucket,
      logged_at: r.loggedAt,
    }));

    for (let i = 0; i < rows.length; i += 150) {
      const chunk = rows.slice(i, i + 150);
      try {
        await fetch(`${cfg.url}/rest/v1/signal_feature_outcomes?on_conflict=id`, {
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
        // non-fatal
      }
    }
  }
}

export const validationStore = new ValidationStore();
