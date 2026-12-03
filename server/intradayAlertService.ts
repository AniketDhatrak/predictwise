/**
 * Phase 9 (Mandatory 9:30 AM IST Daily Market Scan) &
 * Phase 10 (Continuous Intraday Alerts) — Server Coordinator & Durable Store
 *
 * Plugs directly into the existing scanner & push services (zero duplicate schedulers/engines):
 * - Persists daily 9:30 AM scan reports, live continuous intraday alerts, and tracked setup states
 *   to `.predictwise-data/intraday-alerts-state.json`.
 * - Enforces per-IST-day idempotency for the scheduled 9:30 AM IST scan while ALWAYS delivering
 *   a push notification (even when 0 stocks qualify: "9:30 MARKET SCAN — NO HIGH-CONFIDENCE SETUPS FOUND").
 * - Respects Phase 12 MarketRegimePolicy `alertCooldownMultiplier` for continuous intraday alerts.
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildNineThirtyMarketScanReport,
  evaluateContinuousIntradayAlertCandidates,
  isNineThirtyMarketScanWindow,
  type NineThirtyMarketScanReport,
  type ContinuousIntradayAlert,
  type PreviousTrackedOpportunityState,
} from "../src/lib/intradayAlertEngine";
import type { TopOpportunitiesOutput } from "../src/lib/topOpportunitiesEngine";
import type { MarketRegimeAssessment } from "../src/lib/signalQualityEngine";
import { pushService, type DispatchedNotification } from "./pushService";

export interface NineThirtyScanExecutionInput {
  topOpportunities: TopOpportunitiesOutput;
  breadthSummary?: string;
  strongSectors?: string[];
  weakSectors?: string[];
  gapPctBySymbol?: Record<string, number | null>;
  openingRangePctBySymbol?: Record<string, number | null>;
}

export type NineThirtyScanExecutorFn = () => Promise<NineThirtyScanExecutionInput>;
export type AlertDispatcherFn = typeof pushService.dispatchMaterialAlert;

interface PersistedIntradayAlertState {
  last930ScanIstDate: string | null;
  latest930Report: NineThirtyMarketScanReport | null;
  scan930History: NineThirtyMarketScanReport[];
  liveAlerts: ContinuousIntradayAlert[];
  trackedStates: Record<string, PreviousTrackedOpportunityState>;
  lastKnownRegime: string | null;
}

export interface IntradayAlertServiceOptions {
  storageDir?: string;
  persistLocal?: boolean;
  dispatchAlertFn?: AlertDispatcherFn;
}

export class IntradayAlertCoordinator {
  private readonly storageDir: string;
  private readonly stateFile: string;
  private readonly persistLocal: boolean;
  private readonly dispatchAlertFn: AlertDispatcherFn;

  private last930ScanIstDate: string | null = null;
  private latest930Report: NineThirtyMarketScanReport | null = null;
  private scan930History: NineThirtyMarketScanReport[] = [];
  private liveAlerts: ContinuousIntradayAlert[] = [];
  private trackedStates = new Map<string, PreviousTrackedOpportunityState>();
  private lastKnownRegime: string | null = null;
  private defaultScanExecutor: NineThirtyScanExecutorFn | null = null;

  constructor(options: IntradayAlertServiceOptions = {}) {
    this.storageDir = options.storageDir ?? path.resolve(process.cwd(), ".predictwise-data");
    this.stateFile = path.join(this.storageDir, "intraday-alerts-state.json");
    this.persistLocal = options.persistLocal ?? true;
    this.dispatchAlertFn =
      options.dispatchAlertFn ?? ((params) => pushService.dispatchMaterialAlert(params));

    if (this.persistLocal) {
      this.hydrateFromDisk();
    }
  }

  private hydrateFromDisk(): void {
    try {
      if (!fs.existsSync(this.stateFile)) return;
      const raw = fs.readFileSync(this.stateFile, "utf8");
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<PersistedIntradayAlertState>;
      this.last930ScanIstDate = parsed.last930ScanIstDate ?? null;
      this.latest930Report = parsed.latest930Report ?? null;
      this.scan930History = Array.isArray(parsed.scan930History)
        ? parsed.scan930History.slice(0, 30)
        : [];
      this.liveAlerts = Array.isArray(parsed.liveAlerts)
        ? parsed.liveAlerts.slice(0, 100)
        : [];
      this.lastKnownRegime = parsed.lastKnownRegime ?? null;
      this.trackedStates.clear();
      if (parsed.trackedStates && typeof parsed.trackedStates === "object") {
        for (const [k, v] of Object.entries(parsed.trackedStates)) {
          if (v && v.symbol) {
            this.trackedStates.set(k, v);
          }
        }
      }
    } catch {
      // Corrupt state file will be replaced cleanly on next write
    }
  }

  private persistToDisk(): void {
    if (!this.persistLocal) return;
    try {
      if (!fs.existsSync(this.storageDir)) {
        fs.mkdirSync(this.storageDir, { recursive: true });
      }
      const payload: PersistedIntradayAlertState = {
        last930ScanIstDate: this.last930ScanIstDate,
        latest930Report: this.latest930Report,
        scan930History: this.scan930History.slice(0, 30),
        liveAlerts: this.liveAlerts.slice(0, 100),
        trackedStates: Object.fromEntries(this.trackedStates.entries()),
        lastKnownRegime: this.lastKnownRegime,
      };
      const tmp = `${this.stateFile}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmp, this.stateFile);
    } catch {
      // Non-fatal in read-only sandboxes
    }
  }

  registerNineThirtyScanExecutor(executor: NineThirtyScanExecutorFn): void {
    this.defaultScanExecutor = executor;
  }

  /**
   * Phase 9: Executes the Mandatory 9:30 AM IST Daily Market Scan and ALWAYS dispatches
   * a push notification (including "9:30 MARKET SCAN — NO HIGH-CONFIDENCE SETUPS FOUND" when 0 qualify).
   */
  async runMandatory930MarketScan(options: {
    force?: boolean;
    triggerMode?: "SCHEDULED_930_IST" | "MANUAL_VERIFICATION";
    executeScanFn?: NineThirtyScanExecutorFn;
    nowMs?: number;
  } = {}): Promise<{
    executed: boolean;
    alreadyRanToday: boolean;
    report: NineThirtyMarketScanReport | null;
    dispatchedNotification: DispatchedNotification | null;
  }> {
    const nowMs = options.nowMs ?? Date.now();
    const { istDate } = isNineThirtyMarketScanWindow(nowMs);

    if (!options.force && this.last930ScanIstDate === istDate && this.latest930Report) {
      return {
        executed: false,
        alreadyRanToday: true,
        report: this.latest930Report,
        dispatchedNotification: null,
      };
    }

    const executor = options.executeScanFn ?? this.defaultScanExecutor;
    if (!executor) {
      throw new Error("9:30 AM Market Scan executor has not been registered.");
    }

    const scanInput = await executor();
    const report = buildNineThirtyMarketScanReport({
      topOpportunities: scanInput.topOpportunities,
      nowMs,
      triggerMode: options.triggerMode ?? (options.force ? "MANUAL_VERIFICATION" : "SCHEDULED_930_IST"),
      breadthSummary: scanInput.breadthSummary,
      strongSectors: scanInput.strongSectors,
      weakSectors: scanInput.weakSectors,
      gapPctBySymbol: scanInput.gapPctBySymbol,
      openingRangePctBySymbol: scanInput.openingRangePctBySymbol,
    });

    this.last930ScanIstDate = istDate;
    this.latest930Report = report;
    this.scan930History.unshift(report);
    if (this.scan930History.length > 30) {
      this.scan930History.length = 30;
    }

    // Mandatory 9:30 AM notification ALWAYS dispatches (forceBypassCooldown = true)
    const primarySymbol = report.candidates[0]?.symbol ?? "NIFTY";
    const dispatchedNotification = await this.dispatchAlertFn({
      eventId: report.id,
      symbol: primarySymbol,
      category: "DAILY_930_SCAN",
      title: report.title,
      body: report.body,
      priority: report.hasOpportunities ? "P1" : "P2",
      url: report.url,
      forceBypassCooldown: true,
      ttlSeconds: 3 * 3600,
      nowMs,
    });

    this.persistToDisk();

    return {
      executed: true,
      alreadyRanToday: false,
      report,
      dispatchedNotification,
    };
  }

  /**
   * Phase 10: Evaluates live opportunities, tracked active setups, and regime changes to emit
   * high-quality continuous intraday alerts respecting Phase 12 regime cooldown multipliers.
   */
  async processContinuousIntradayAlerts(params: {
    topOpportunities: TopOpportunitiesOutput;
    latestPriceBySymbol: Record<string, number>;
    regimeAssessment?: MarketRegimeAssessment | null;
    nowMs?: number;
    baseCooldownMinutes?: number;
    dispatchPush?: boolean;
  }): Promise<{
    emitted: ContinuousIntradayAlert[];
    dispatched: DispatchedNotification[];
  }> {
    const nowMs = params.nowMs ?? Date.now();
    const regimeMultiplier = params.regimeAssessment?.regimePolicy?.alertCooldownMultiplier ?? 1;
    const baseCooldown = params.baseCooldownMinutes ?? pushService.getSmartAlertPolicy().perSymbolCooldownMinutes;
    const effectiveCooldownMinutes = Math.max(10, Math.round(baseCooldown * regimeMultiplier));
    const currentRegime =
      params.regimeAssessment?.intradayRegime ??
      params.topOpportunities.intradayRegime ??
      params.topOpportunities.marketRegime;

    const { alerts, nextStates } = evaluateContinuousIntradayAlertCandidates({
      topOpportunities: params.topOpportunities,
      previousStates: this.trackedStates,
      latestPriceBySymbol: params.latestPriceBySymbol,
      previousRegime: this.lastKnownRegime,
      currentRegime,
      cooldownMinutes: effectiveCooldownMinutes,
      nowMs,
    });

    this.trackedStates = nextStates;
    if (currentRegime && currentRegime !== "UNCERTAIN" && currentRegime !== "UNKNOWN") {
      this.lastKnownRegime = currentRegime;
    }

    const dispatched: DispatchedNotification[] = [];
    if (alerts.length > 0) {
      for (const alert of alerts) {
        this.liveAlerts.unshift(alert);
        if (params.dispatchPush !== false) {
          const notif = await this.dispatchAlertFn({
            eventId: alert.eventId,
            symbol: alert.symbol,
            category: alert.triggerType,
            title: alert.title,
            body: alert.body,
            priority: alert.priority,
            url: alert.url,
            forceBypassCooldown: alert.isMaterialUpdate,
            ttlSeconds: 3600,
            nowMs,
          });
          dispatched.push(notif);
        }
      }
      if (this.liveAlerts.length > 100) {
        this.liveAlerts.length = 100;
      }
    }

    this.persistToDisk();
    return { emitted: alerts, dispatched };
  }

  getLatest930Report(): NineThirtyMarketScanReport | null {
    return this.latest930Report;
  }

  getLiveAlertsFeed(nowMs = Date.now()): {
    latest930Report: NineThirtyMarketScanReport | null;
    scan930History: NineThirtyMarketScanReport[];
    liveAlerts: ContinuousIntradayAlert[];
    last930ScanIstDate: string | null;
    nineThirtyWindowStatus: ReturnType<typeof isNineThirtyMarketScanWindow>;
    lastKnownRegime: string | null;
    trackedActiveCount: number;
  } {
    return {
      latest930Report: this.latest930Report,
      scan930History: this.scan930History.slice(0, 10),
      liveAlerts: this.liveAlerts.slice(0, 40),
      last930ScanIstDate: this.last930ScanIstDate,
      nineThirtyWindowStatus: isNineThirtyMarketScanWindow(nowMs),
      lastKnownRegime: this.lastKnownRegime,
      trackedActiveCount: this.trackedStates.size,
    };
  }
}

export const intradayAlertService = new IntradayAlertCoordinator();
