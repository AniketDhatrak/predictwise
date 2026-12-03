/**
 * Deterministic Priority Job Queue for 15-Minute Prediction Scheduling
 *
 * Replaces the fixed 25-symbol cap with an unbounded, quota-aware priority queue:
 * - Watchlist symbols run first (priority 100), followed by missed-slot recovery (80),
 *   then standard tracked symbols (50).
 * - Strictly idempotent per `(symbol, sessionDateIst, slotTimeIst)`.
 * - Deterministic exponential backoff retries (1s -> 2s -> 4s; zero Math.random).
 * - Quota-aware pacing so free market-data APIs are never flooded.
 * - Never drops symbols silently: every failure after max retries is recorded as a
 *   recoverable missed slot and logged in job telemetry.
 */

export type QueueJobReason = "SCHEDULED_15M" | "MISSED_SLOT_RECOVERY";
export type QueueJobStatus = "QUEUED" | "RUNNING" | "RETRYING" | "SUCCEEDED" | "FAILED_MISSED";

export interface PriorityQueueJob {
  id: string; // `${symbol}:${sessionDateIst}:${slotTimeIst}`
  symbol: string;
  name: string;
  sector: string;
  sessionDateIst: string;
  slotTimeIst: string;
  priority: number; // Higher executes first (Watchlist=100, Recovery=80, Tracked=50)
  isWatchlist: boolean;
  reason: QueueJobReason;
  status: QueueJobStatus;
  attempts: number;
  maxAttempts: number;
  enqueuedAtMs: number;
  nextAttemptAtMs: number;
  startedAtMs: number | null;
  lastError: string | null;
}

export interface JobExecutionLogEntry {
  id: string;
  jobId: string;
  symbol: string;
  sessionDateIst: string;
  slotTimeIst: string;
  reason: QueueJobReason;
  priority: number;
  status: QueueJobStatus;
  attempt: number;
  latencyMs: number;
  error: string | null;
  recordedAt: string;
}

export interface QueueQuotaConfig {
  /** Max jobs allowed to start per rolling 60-second window (free-tier safe default: 40/min) */
  maxJobsPerMinute: number;
  /** Max retries per job before marking FAILED_MISSED */
  maxAttempts: number;
  /** Base deterministic backoff delay in ms (doubles each retry: base, 2*base, 4*base) */
  baseBackoffMs: number;
  /** Max simultaneously RUNNING jobs allowed before backpressure pauses claiming (default: 4) */
  maxConcurrentRunning?: number;
}

export const DEFAULT_QUEUE_QUOTA_CONFIG: QueueQuotaConfig = {
  maxJobsPerMinute: 40,
  maxAttempts: 3,
  baseBackoffMs: 1_000,
  maxConcurrentRunning: 4,
};

export interface QueueSnapshotView {
  queuedCount: number;
  runningCount: number;
  retryingCount: number;
  maxConcurrentRunning: number;
  succeededTotal: number;
  failedTotal: number;
  stuckRecoveredTotal: number;
  quotaUsedLastMinute: number;
  quotaLimitPerMinute: number;
  queuedSymbols: Array<{
    symbol: string;
    slotTimeIst: string;
    sessionDateIst: string;
    priority: number;
    isWatchlist: boolean;
    reason: QueueJobReason;
    status: QueueJobStatus;
    attempts: number;
    nextAttemptAt: string;
    lastError: string | null;
  }>;
}

export class PredictionPriorityQueue {
  private readonly jobs = new Map<string, PriorityQueueJob>();
  private readonly dispatchTimestamps: number[] = [];
  private readonly logs: JobExecutionLogEntry[] = [];
  private logCounter = 0;
  private succeededTotal = 0;
  private failedTotal = 0;
  private stuckRecoveredTotal = 0;

  constructor(private readonly config: QueueQuotaConfig = DEFAULT_QUEUE_QUOTA_CONFIG) {}

  private getMaxConcurrentRunning(): number {
    return Math.max(1, this.config.maxConcurrentRunning ?? 4);
  }

  getRunningCount(): number {
    let count = 0;
    for (const job of this.jobs.values()) {
      if (job.status === "RUNNING") count++;
    }
    return count;
  }

  /**
   * Enqueues a symbol+slot job idempotently. Never silently drops jobs; if the job
   * is already queued with lower priority and gets promoted (e.g., added to watchlist),
   * its priority is upgraded in place.
   */
  enqueue(params: {
    symbol: string;
    name: string;
    sector: string;
    sessionDateIst: string;
    slotTimeIst: string;
    isWatchlist: boolean;
    reason: QueueJobReason;
    nowMs?: number;
  }): { enqueued: boolean; job: PriorityQueueJob } {
    const nowMs = params.nowMs ?? Date.now();
    const sym = params.symbol.trim().toUpperCase();
    const id = `${sym}:${params.sessionDateIst}:${params.slotTimeIst}`;
    const priority = params.isWatchlist ? 100 : params.reason === "MISSED_SLOT_RECOVERY" ? 80 : 50;

    const existing = this.jobs.get(id);
    if (existing) {
      if (priority > existing.priority) {
        existing.priority = priority;
        existing.isWatchlist = existing.isWatchlist || params.isWatchlist;
      }
      return { enqueued: false, job: existing };
    }

    const job: PriorityQueueJob = {
      id,
      symbol: sym,
      name: params.name,
      sector: params.sector,
      sessionDateIst: params.sessionDateIst,
      slotTimeIst: params.slotTimeIst,
      priority,
      isWatchlist: params.isWatchlist,
      reason: params.reason,
      status: "QUEUED",
      attempts: 0,
      maxAttempts: this.config.maxAttempts,
      enqueuedAtMs: nowMs,
      nextAttemptAtMs: nowMs,
      startedAtMs: null,
      lastError: null,
    };

    this.jobs.set(id, job);
    return { enqueued: true, job };
  }

  private pruneQuotaWindow(nowMs: number) {
    while (this.dispatchTimestamps.length > 0 && nowMs - this.dispatchTimestamps[0] >= 60_000) {
      this.dispatchTimestamps.shift();
    }
  }

  hasQuotaAvailable(nowMs = Date.now()): boolean {
    this.pruneQuotaWindow(nowMs);
    return this.dispatchTimestamps.length < this.config.maxJobsPerMinute;
  }

  /**
   * Pops the highest-priority job ready to run right now (respecting backoff, concurrency, and quota).
   * Ordering: priority DESC -> enqueuedAtMs ASC -> symbol ASC (strictly deterministic).
   */
  claimNextReadyJob(nowMs = Date.now()): PriorityQueueJob | null {
    if (!this.hasQuotaAvailable(nowMs)) return null;
    if (this.getRunningCount() >= this.getMaxConcurrentRunning()) return null;

    let best: PriorityQueueJob | null = null;
    for (const job of this.jobs.values()) {
      if (job.status !== "QUEUED" && job.status !== "RETRYING") continue;
      if (job.nextAttemptAtMs > nowMs) continue;

      if (!best) {
        best = job;
        continue;
      }
      if (
        job.priority > best.priority ||
        (job.priority === best.priority && job.enqueuedAtMs < best.enqueuedAtMs) ||
        (job.priority === best.priority &&
          job.enqueuedAtMs === best.enqueuedAtMs &&
          job.symbol.localeCompare(best.symbol) < 0)
      ) {
        best = job;
      }
    }

    if (!best) return null;

    best.status = "RUNNING";
    best.startedAtMs = nowMs;
    best.attempts += 1;
    this.dispatchTimestamps.push(nowMs);
    return best;
  }

  markSucceeded(jobId: string, latencyMs: number, nowMs = Date.now()): JobExecutionLogEntry | null {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    job.status = "SUCCEEDED";
    job.startedAtMs = null;
    job.lastError = null;
    this.succeededTotal += 1;
    this.jobs.delete(jobId);
    return this.recordLog(job, "SUCCEEDED", latencyMs, null, nowMs);
  }

  /**
   * Records a failed attempt. Applies deterministic exponential backoff until maxAttempts,
   * then marks FAILED_MISSED and returns `exhausted: true` so caller persists it to missed slots.
   */
  markFailed(
    jobId: string,
    errorMessage: string,
    latencyMs: number,
    nowMs = Date.now()
  ): { exhausted: boolean; nextAttemptAtMs: number | null; log: JobExecutionLogEntry | null } {
    const job = this.jobs.get(jobId);
    if (!job) return { exhausted: true, nextAttemptAtMs: null, log: null };

    job.lastError = errorMessage;
    job.startedAtMs = null;

    if (job.attempts < job.maxAttempts) {
      // Deterministic exponential backoff: base * 2^(attempts-1)
      const backoffMs = this.config.baseBackoffMs * 2 ** (job.attempts - 1);
      job.status = "RETRYING";
      job.nextAttemptAtMs = nowMs + backoffMs;
      const log = this.recordLog(job, "RETRYING", latencyMs, errorMessage, nowMs);
      return { exhausted: false, nextAttemptAtMs: job.nextAttemptAtMs, log };
    }

    job.status = "FAILED_MISSED";
    this.failedTotal += 1;
    this.jobs.delete(jobId);
    const log = this.recordLog(job, "FAILED_MISSED", latencyMs, errorMessage, nowMs);
    return { exhausted: true, nextAttemptAtMs: null, log };
  }

  /**
   * Watchdog: detects jobs wedged in RUNNING beyond `maxRunningMs` and transitions them
   * safely to RETRYING (or FAILED_MISSED if maxAttempts reached) so jobs never hang forever.
   */
  recoverStuckJobs(
    maxRunningMs = 90_000,
    nowMs = Date.now()
  ): Array<{
    job: PriorityQueueJob;
    exhausted: boolean;
    nextAttemptAtMs: number | null;
    stuckDurationMs: number;
  }> {
    const recovered: Array<{
      job: PriorityQueueJob;
      exhausted: boolean;
      nextAttemptAtMs: number | null;
      stuckDurationMs: number;
    }> = [];

    for (const job of Array.from(this.jobs.values())) {
      if (job.status !== "RUNNING" || job.startedAtMs === null) continue;
      const elapsed = nowMs - job.startedAtMs;
      if (elapsed < maxRunningMs) continue;
      const snapshotJob = { ...job };
      this.stuckRecoveredTotal += 1;
      const res = this.markFailed(
        job.id,
        `Stuck job watchdog recovered job after ${Math.round(elapsed / 1000)}s`,
        elapsed,
        nowMs
      );
      recovered.push({
        job: snapshotJob,
        exhausted: res.exhausted,
        nextAttemptAtMs: res.nextAttemptAtMs,
        stuckDurationMs: elapsed,
      });
    }

    return recovered;
  }

  private recordLog(
    job: PriorityQueueJob,
    status: QueueJobStatus,
    latencyMs: number,
    error: string | null,
    nowMs: number
  ): JobExecutionLogEntry {
    this.logCounter += 1;
    const entry: JobExecutionLogEntry = {
      id: `joblog-${nowMs}-${this.logCounter}`,
      jobId: job.id,
      symbol: job.symbol,
      sessionDateIst: job.sessionDateIst,
      slotTimeIst: job.slotTimeIst,
      reason: job.reason,
      priority: job.priority,
      status,
      attempt: job.attempts,
      latencyMs: Math.max(0, Math.round(latencyMs)),
      error,
      recordedAt: new Date(nowMs).toISOString(),
    };
    this.logs.unshift(entry);
    if (this.logs.length > 300) this.logs.pop();
    return entry;
  }

  getRecentLogs(limit = 50): JobExecutionLogEntry[] {
    return this.logs.slice(0, limit);
  }

  getSnapshotView(nowMs = Date.now()): QueueSnapshotView {
    this.pruneQuotaWindow(nowMs);
    const all = Array.from(this.jobs.values()).sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      if (a.enqueuedAtMs !== b.enqueuedAtMs) return a.enqueuedAtMs - b.enqueuedAtMs;
      return a.symbol.localeCompare(b.symbol);
    });

    return {
      queuedCount: all.filter((j) => j.status === "QUEUED").length,
      runningCount: all.filter((j) => j.status === "RUNNING").length,
      retryingCount: all.filter((j) => j.status === "RETRYING").length,
      maxConcurrentRunning: this.getMaxConcurrentRunning(),
      succeededTotal: this.succeededTotal,
      failedTotal: this.failedTotal,
      stuckRecoveredTotal: this.stuckRecoveredTotal,
      quotaUsedLastMinute: this.dispatchTimestamps.length,
      quotaLimitPerMinute: this.config.maxJobsPerMinute,
      queuedSymbols: all.map((j) => ({
        symbol: j.symbol,
        slotTimeIst: j.slotTimeIst,
        sessionDateIst: j.sessionDateIst,
        priority: j.priority,
        isWatchlist: j.isWatchlist,
        reason: j.reason,
        status: j.status,
        attempts: j.attempts,
        nextAttemptAt: new Date(j.nextAttemptAtMs).toISOString(),
        lastError: j.lastError,
      })),
    };
  }
}
