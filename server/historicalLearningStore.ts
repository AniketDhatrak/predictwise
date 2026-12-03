/**
 * Phase 6 — Durable Historical Outcome-Based Learning Store
 *
 * Persists all 26-field prediction snapshots, evaluates PENDING predictions strictly
 * against chronological future OHLCV candles, computes 13-dimension accuracy attribution,
 * and manages versioned Champion-vs-Challenger learning cycles.
 */

import fs from "node:fs";
import path from "node:path";
import type { OHLCVCandle } from "../src/lib/indicators";
import type { AnalystWeightConfig } from "../src/lib/multiAiConsensusEngine";
import {
  INITIAL_LEARNING_STATE,
  computeMultiDimensionalAccuracy,
  evaluatePredictionAgainstFutureCandles,
  runChronologicalLearningCycle,
  type LearnedCalibrationState,
  type LearningPredictionRecord,
  type ModelVersionAuditEntry,
  type MultiDimensionalAccuracyReport,
} from "../src/lib/historicalLearningEngine";

interface PersistedLearningPayload {
  records: LearningPredictionRecord[];
  state: LearnedCalibrationState;
  versionHistory: ModelVersionAuditEntry[];
}

export interface HistoricalLearningSummary {
  generatedAt: string;
  state: LearnedCalibrationState;
  accuracy: MultiDimensionalAccuracyReport;
  versionHistory: ModelVersionAuditEntry[];
  recentEvaluated: LearningPredictionRecord[];
  recentPending: LearningPredictionRecord[];
  minSamplesForLearning: number;
  samplesRemainingForFirstCycle: number;
}

export class HistoricalLearningStore {
  private readonly persistLocal: boolean;
  private readonly filePath: string;
  private records: LearningPredictionRecord[] = [];
  private state: LearnedCalibrationState = { ...INITIAL_LEARNING_STATE };
  private versionHistory: ModelVersionAuditEntry[] = [];

  constructor(options?: { storageDir?: string; persistLocal?: boolean }) {
    this.persistLocal = options?.persistLocal ?? true;
    const baseDir = options?.storageDir ?? path.resolve(process.cwd(), ".predictwise-data");
    this.filePath = path.join(baseDir, "historical-learning.json");
    if (this.persistLocal) {
      this.loadFromDisk();
    }
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedLearningPayload>;
      if (Array.isArray(parsed.records)) {
        this.records = parsed.records;
      }
      if (parsed.state && typeof parsed.state === "object") {
        this.state = {
          ...INITIAL_LEARNING_STATE,
          ...parsed.state,
          analystWeights: {
            ...INITIAL_LEARNING_STATE.analystWeights,
            ...(parsed.state.analystWeights ?? {}),
          },
        };
      }
      if (Array.isArray(parsed.versionHistory)) {
        this.versionHistory = parsed.versionHistory;
      }
    } catch {
      // Keep clean initial state if disk JSON is unreadable
    }
  }

  private saveToDisk(): void {
    if (!this.persistLocal) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const payload: PersistedLearningPayload = {
        records: this.records,
        state: this.state,
        versionHistory: this.versionHistory,
      };
      fs.writeFileSync(this.filePath, JSON.stringify(payload, null, 2), "utf8");
    } catch {
      // Do not crash live market requests on non-fatal disk I/O errors
    }
  }

  /**
   * Records a prediction snapshot with 15-minute slot deduplication per symbol
   * so repeated page refreshes do not flood duplicate learning entries.
   */
  recordPrediction(record: LearningPredictionRecord): { inserted: boolean; record: LearningPredictionRecord } {
    const slotKey = `${record.symbol}:${Math.floor(record.predictionTimestampMs / (15 * 60_000))}:${record.predictedDirection}`;
    const existing = this.records.find(
      (r) =>
        `${r.symbol}:${Math.floor(r.predictionTimestampMs / (15 * 60_000))}:${r.predictedDirection}` ===
        slotKey
    );
    if (existing) {
      return { inserted: false, record: existing };
    }

    this.records.push(record);
    if (this.records.length > 2000) {
      this.records = this.records.slice(-2000);
    }
    this.saveToDisk();
    return { inserted: true, record };
  }

  getAllRecords(): LearningPredictionRecord[] {
    return [...this.records];
  }

  getState(): LearnedCalibrationState {
    return this.state;
  }

  getActiveAnalystWeights(): AnalystWeightConfig {
    return { ...this.state.analystWeights };
  }

  getPatternReliabilityStats(patternName?: string): {
    sampleSize: number;
    winRatePct: number | null;
  } {
    if (patternName && this.state.patternReliabilityMap[patternName]) {
      const entry = this.state.patternReliabilityMap[patternName];
      return {
        sampleSize: entry.sampleSize,
        winRatePct: entry.winRatePct,
      };
    }
    const evaluated = this.records.filter((r) => r.status === "EVALUATED" && r.outcome);
    if (evaluated.length === 0) {
      return { sampleSize: 0, winRatePct: null };
    }
    const wins = evaluated.filter((r) => r.outcome?.directionCorrect).length;
    return {
      sampleSize: evaluated.length,
      winRatePct: Math.round((wins / evaluated.length) * 10000) / 100,
    };
  }

  /**
   * Evaluates all PENDING predictions strictly against verified future OHLCV candles.
   */
  async evaluatePendingWithFetcher(
    fetchCandlesFn: (symbol: string) => Promise<OHLCVCandle[]>,
    nowMs = Date.now()
  ): Promise<{
    evaluatedNow: number;
    stillPending: number;
    symbolsChecked: number;
    errors: string[];
  }> {
    const pending = this.records.filter((r) => r.status === "PENDING");
    if (pending.length === 0) {
      return { evaluatedNow: 0, stillPending: 0, symbolsChecked: 0, errors: [] };
    }

    const uniqueSymbols = Array.from(new Set(pending.map((p) => p.symbol)));
    const candleMap = new Map<string, OHLCVCandle[]>();
    const errors: string[] = [];

    for (const sym of uniqueSymbols) {
      try {
        const candles = await fetchCandlesFn(sym);
        candleMap.set(sym, candles);
      } catch (err) {
        errors.push(`${sym}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    let evaluatedNow = 0;
    for (const rec of pending) {
      const candles = candleMap.get(rec.symbol);
      if (!candles || candles.length === 0) continue;

      const outcome = evaluatePredictionAgainstFutureCandles(rec, candles, nowMs);
      if (outcome) {
        rec.outcome = outcome;
        rec.status = "EVALUATED";
        evaluatedNow++;
      }
    }

    if (evaluatedNow > 0) {
      this.saveToDisk();
    }

    const stillPending = this.records.filter((r) => r.status === "PENDING").length;
    return {
      evaluatedNow,
      stillPending,
      symbolsChecked: uniqueSymbols.length,
      errors,
    };
  }

  /**
   * Executes a strict chronological Train (65%) / Validation (35%) learning cycle
   * with Champion-vs-Challenger gating.
   */
  runLearningCycle(nowMs = Date.now(), minTotalSamples = 30): {
    promoted: boolean;
    state: LearnedCalibrationState;
    auditEntry: ModelVersionAuditEntry;
  } {
    const { nextState, auditEntry } = runChronologicalLearningCycle({
      records: this.records,
      currentState: this.state,
      nowMs,
      minTotalSamples,
    });

    if (auditEntry.promoted) {
      this.state = nextState;
    }
    this.versionHistory = [auditEntry, ...this.versionHistory].slice(0, 50);
    this.saveToDisk();

    return {
      promoted: auditEntry.promoted,
      state: this.state,
      auditEntry,
    };
  }

  getSummary(nowMs = Date.now()): HistoricalLearningSummary {
    const accuracy = computeMultiDimensionalAccuracy(this.records);
    const minSamples = 30;
    const recentEvaluated = this.records
      .filter((r) => r.status === "EVALUATED" && r.outcome !== null)
      .sort((a, b) => b.predictionTimestampMs - a.predictionTimestampMs)
      .slice(0, 25);
    const recentPending = this.records
      .filter((r) => r.status === "PENDING")
      .sort((a, b) => b.predictionTimestampMs - a.predictionTimestampMs)
      .slice(0, 15);

    return {
      generatedAt: new Date(nowMs).toISOString(),
      state: this.state,
      accuracy,
      versionHistory: this.versionHistory,
      recentEvaluated,
      recentPending,
      minSamplesForLearning: minSamples,
      samplesRemainingForFirstCycle: Math.max(0, minSamples - accuracy.evaluatedCount),
    };
  }
}

export const historicalLearningStore = new HistoricalLearningStore();
