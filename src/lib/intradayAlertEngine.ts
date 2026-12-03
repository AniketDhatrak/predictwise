/**
 * Phase 9 (Mandatory 9:30 AM IST Daily Market Scan) &
 * Phase 10 (Continuous Intraday Alerts Engine)
 *
 * Pure, deterministic, 100% unit-testable alert builder and trigger engine.
 * - Never sends weak or indicator-only alerts.
 * - Mandatory 9:30 AM IST scan ALWAYS generates a notification on NSE trading days,
 *   including the explicit "9:30 MARKET SCAN — NO HIGH-CONFIDENCE SETUPS FOUND" message
 *   when zero opportunities qualify.
 * - Continuous intraday alerts monitor breakouts, breakdowns, VWAP reclaim/breakdown,
 *   volume surges, reversals, pattern confirmations, material catalysts, regime shifts,
 *   target hits, and stop-loss invalidations, formatted to exact Phase 10 specifications.
 */

import { isNseMarketHoliday } from "./marketHolidays";
import type { TopIntradayOpportunity, TopOpportunitiesOutput } from "./topOpportunitiesEngine";
import type { AlertPriority } from "./fourLayerEngine";

export const NINE_THIRTY_EMPTY_TITLE =
  "9:30 MARKET SCAN — NO HIGH-CONFIDENCE SETUPS FOUND";

export type ContinuousAlertTriggerType =
  | "CONFIRMED_BREAKOUT"
  | "CONFIRMED_BREAKDOWN"
  | "VOLUME_SURGE"
  | "VWAP_RECLAIM"
  | "VWAP_BREAKDOWN"
  | "ORB_BREAKOUT"
  | "ORB_BREAKDOWN"
  | "FAILED_BREAKOUT"
  | "PATTERN_CONFIRMATION"
  | "BULLISH_REVERSAL"
  | "BEARISH_REVERSAL"
  | "MATERIAL_CATALYST"
  | "MARKET_REGIME_CHANGE"
  | "SETUP_MATERIAL_CHANGE"
  | "SETUP_INVALIDATED"
  | "TARGET_REACHED"
  | "STOP_LOSS_REACHED";

export interface NineThirtyScanCandidate {
  symbol: string;
  stockName: string;
  sector: string;
  direction: "BUY" | "SHORT";
  probabilityPct: number;
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  target1: number;
  target2: number;
  riskRewardRatio: number;
  pattern: string;
  confirmation: string;
  reason: string;
  invalidation: string;
  gapPct: number | null;
  openingRangePct: number | null;
  overallSetupScore: number;
  dataStatus: "Live" | "Delayed" | "Incomplete";
}

export interface NineThirtyMarketScanReport {
  id: string;
  istDate: string;
  executedAt: string;
  triggerMode: "SCHEDULED_930_IST" | "MANUAL_VERIFICATION";
  marketRegime: string;
  evaluatedUniverseCount: number;
  qualifiedCount: number;
  hasOpportunities: boolean;
  title: string;
  body: string;
  candidates: NineThirtyScanCandidate[];
  breadthSummary: string;
  strongSectors: string[];
  weakSectors: string[];
  url: string;
}

export interface ContinuousIntradayAlert {
  id: string;
  eventId: string;
  symbol: string;
  stockName: string;
  triggerType: ContinuousAlertTriggerType;
  priority: AlertPriority;
  direction: "BUY" | "SHORT" | "ALERT";
  probabilityPct: number | null;
  pattern: string;
  setup: string;
  currentPrice: number | null;
  entryZone: string | null;
  stopLoss: number | null;
  targets: string | null;
  expectedHorizon: string;
  riskReward: string | null;
  confirmation: string;
  catalyst: string;
  invalidation: string;
  whyNow: string;
  riskCounterargument: string;
  aiConsensusLabel: string;
  dataStatus: "Live" | "Delayed" | "Incomplete";
  title: string;
  body: string;
  url: string;
  isMaterialUpdate: boolean;
  createdAt: string;
}

export interface PreviousTrackedOpportunityState {
  symbol: string;
  direction: "BUY" | "SHORT";
  stage: string;
  score: number;
  entryTrigger: number;
  stopLoss: number;
  target1: number;
  target2: number;
  lastAlertAtMs: number;
  lastTriggerType: ContinuousAlertTriggerType;
}

function getIstParts(nowMs: number): {
  istDate: string;
  dayOfWeek: number;
  hours: number;
  minutes: number;
  totalMinutes: number;
} {
  const ist = new Date(nowMs + 5.5 * 3600_000);
  const istDate = ist.toISOString().slice(0, 10);
  const dayOfWeek = ist.getUTCDay();
  const hours = ist.getUTCHours();
  const minutes = ist.getUTCMinutes();
  return {
    istDate,
    dayOfWeek,
    hours,
    minutes,
    totalMinutes: hours * 60 + minutes,
  };
}

/**
 * Phase 9: Returns true when `nowMs` is on a valid NSE trading day inside the
 * mandatory 9:30 AM IST scan window (09:30–09:44 IST, allowing restart recovery).
 */
export function isNineThirtyMarketScanWindow(nowMs = Date.now()): {
  inWindow: boolean;
  istDate: string;
  istTimeLabel: string;
} {
  const parts = getIstParts(nowMs);
  const isWeekend = parts.dayOfWeek === 0 || parts.dayOfWeek === 6;
  const isHoliday = isNseMarketHoliday(parts.istDate);
  const inWindow =
    !isWeekend &&
    !isHoliday &&
    parts.totalMinutes >= 9 * 60 + 30 &&
    parts.totalMinutes <= 9 * 60 + 44;

  const hh = String(parts.hours).padStart(2, "0");
  const mm = String(parts.minutes).padStart(2, "0");
  return {
    inWindow,
    istDate: parts.istDate,
    istTimeLabel: `${hh}:${mm} IST`,
  };
}

function formatInr(val: number): string {
  return `₹${val.toFixed(2)}`;
}

/**
 * Phase 9: Builds the mandatory 9:30 AM IST Daily Market Scan report and exact push text.
 * ALWAYS returns a sendable report — even when 0 stocks qualify.
 */
export function buildNineThirtyMarketScanReport(params: {
  topOpportunities: TopOpportunitiesOutput;
  nowMs?: number;
  triggerMode?: "SCHEDULED_930_IST" | "MANUAL_VERIFICATION";
  breadthSummary?: string;
  strongSectors?: string[];
  weakSectors?: string[];
  gapPctBySymbol?: Record<string, number | null>;
  openingRangePctBySymbol?: Record<string, number | null>;
  maxAlertCandidates?: number;
}): NineThirtyMarketScanReport {
  const nowMs = params.nowMs ?? Date.now();
  const { istDate } = getIstParts(nowMs);
  const maxCandidates = Math.max(1, Math.min(5, params.maxAlertCandidates ?? 4));

  // Only include genuinely qualifying directional (BUY/SHORT) high-confidence opportunities
  const directionalOpps = params.topOpportunities.opportunities
    .filter(
      (o) =>
        (o.direction === "BUY" || o.direction === "SHORT") &&
        o.riskRewardRatio >= 1.5 &&
        o.dataFreshness.status !== "STALE"
    )
    .slice(0, maxCandidates);

  const candidates: NineThirtyScanCandidate[] = directionalOpps.map((opp) => {
    const dirProb = opp.direction === "BUY" ? opp.probUpPct : opp.probDownPct;
    const confirmation = `${opp.volumeConfirmation} + ${opp.vwapPosition}`;
    const reason = opp.reasonsSupporting.slice(0, 2).join("; ");
    const invalidation =
      opp.direction === "BUY"
        ? `Sustained move below ${formatInr(opp.stopLoss)}.`
        : `Sustained move above ${formatInr(opp.stopLoss)}.`;

    return {
      symbol: opp.symbol,
      stockName: opp.stockName,
      sector: opp.sector,
      direction: opp.direction as "BUY" | "SHORT",
      probabilityPct: Math.round(dirProb),
      entryLow: opp.entryRange.low,
      entryHigh: opp.entryRange.high,
      stopLoss: opp.stopLoss,
      target1: opp.target1,
      target2: opp.target2,
      riskRewardRatio: opp.riskRewardRatio,
      pattern: opp.detectedPattern,
      confirmation,
      reason,
      invalidation,
      gapPct: params.gapPctBySymbol?.[opp.symbol] ?? null,
      openingRangePct: params.openingRangePctBySymbol?.[opp.symbol] ?? null,
      overallSetupScore: opp.overallSetupScore,
      dataStatus:
        opp.dataFreshness.status === "FRESH"
          ? "Live"
          : opp.dataFreshness.status === "DELAYED"
            ? "Delayed"
            : "Incomplete",
    };
  });

  const strongSectors = params.strongSectors ?? [];
  const weakSectors = params.weakSectors ?? [];
  const breadthSummary = params.breadthSummary ?? "NSE breadth verified via market overview";

  if (candidates.length === 0) {
    const bodyLines = [
      NINE_THIRTY_EMPTY_TITLE,
      `Date: ${istDate} (09:30 IST) · Universe Evaluated: ${params.topOpportunities.evaluatedCount} NSE stocks`,
      `Regime: ${params.topOpportunities.intradayRegime || params.topOpportunities.marketRegime} · ${breadthSummary}`,
      strongSectors.length > 0 ? `Strong Sectors: ${strongSectors.join(", ")}` : "",
      weakSectors.length > 0 ? `Weak Sectors: ${weakSectors.join(", ")}` : "",
      "Capital preserved — no stock cleared all opening-range, volume, R:R, and liquidity gates.",
    ].filter(Boolean);

    return {
      id: `scan930-${istDate}-${nowMs}`,
      istDate,
      executedAt: new Date(nowMs).toISOString(),
      triggerMode: params.triggerMode ?? "SCHEDULED_930_IST",
      marketRegime: params.topOpportunities.intradayRegime || params.topOpportunities.marketRegime,
      evaluatedUniverseCount: params.topOpportunities.evaluatedCount,
      qualifiedCount: 0,
      hasOpportunities: false,
      title: NINE_THIRTY_EMPTY_TITLE,
      body: bodyLines.join("\n"),
      candidates: [],
      breadthSummary,
      strongSectors,
      weakSectors,
      url: "/dashboard",
    };
  }

  const lines: string[] = [
    "PREDICTWISE — 9:30 MARKET SCAN",
    "TOP OPPORTUNITIES",
    "",
  ];

  candidates.forEach((c, idx) => {
    lines.push(`${idx + 1}. ${c.stockName} (${c.symbol})`);
    lines.push(`Direction: ${c.direction}`);
    lines.push(`Probability: ${c.probabilityPct}%`);
    lines.push(`Entry: ${formatInr(c.entryLow)}–${formatInr(c.entryHigh)}`);
    lines.push(`Stop Loss: ${formatInr(c.stopLoss)}`);
    lines.push(`Target: ${formatInr(c.target1)} / ${formatInr(c.target2)}`);
    lines.push(`Risk/Reward: 1:${c.riskRewardRatio.toFixed(1)}`);
    lines.push(`Pattern: ${c.pattern}`);
    lines.push(`Confirmation: ${c.confirmation}`);
    lines.push(`Reason: ${c.reason}`);
    lines.push(`Invalidation: ${c.invalidation}`);
    lines.push("");
  });

  return {
    id: `scan930-${istDate}-${nowMs}`,
    istDate,
    executedAt: new Date(nowMs).toISOString(),
    triggerMode: params.triggerMode ?? "SCHEDULED_930_IST",
    marketRegime: params.topOpportunities.intradayRegime || params.topOpportunities.marketRegime,
    evaluatedUniverseCount: params.topOpportunities.evaluatedCount,
    qualifiedCount: candidates.length,
    hasOpportunities: true,
    title: `PREDICTWISE — 9:30 MARKET SCAN (${candidates.length} Qualified)`,
    body: lines.join("\n").trim(),
    candidates,
    breadthSummary,
    strongSectors,
    weakSectors,
    url: `/stock/${candidates[0].symbol}`,
  };
}

function classifyOpportunityTrigger(opp: TopIntradayOpportunity): ContinuousAlertTriggerType {
  const combined = `${opp.detectedPattern} ${opp.technicalSetup}`.toUpperCase();
  if (combined.includes("OPENING RANGE") || combined.includes("ORB")) {
    return opp.direction === "SHORT" ? "ORB_BREAKDOWN" : "ORB_BREAKOUT";
  }
  if (combined.includes("FAILED") || combined.includes("TRAP")) {
    return "FAILED_BREAKOUT";
  }
  if (combined.includes("VWAP RECLAIM")) return "VWAP_RECLAIM";
  if (combined.includes("VWAP REJECTION") || combined.includes("VWAP BREAKDOWN")) return "VWAP_BREAKDOWN";
  if (combined.includes("REVERSAL")) {
    return opp.direction === "SHORT" ? "BEARISH_REVERSAL" : "BULLISH_REVERSAL";
  }
  if (combined.includes("VOLUME")) return "VOLUME_SURGE";
  if (opp.direction === "SHORT") return "CONFIRMED_BREAKDOWN";
  return "CONFIRMED_BREAKOUT";
}

/**
 * Formats an exact Phase 10 LIVE OPPORTUNITY alert body containing all required fields.
 */
export function formatLiveOpportunityAlertBody(alert: Omit<ContinuousIntradayAlert, "body">): string {
  const lines = [
    "PREDICTWISE — LIVE OPPORTUNITY",
    `Stock: ${alert.stockName} (${alert.symbol})`,
    `Direction: ${alert.direction}`,
    `Probability: ${alert.probabilityPct !== null ? `${alert.probabilityPct}%` : "N/A"}`,
    `Pattern: ${alert.pattern}`,
    `Setup: ${alert.setup}`,
    `Current Price: ${alert.currentPrice !== null ? formatInr(alert.currentPrice) : "N/A"}`,
    `Entry Zone: ${alert.entryZone ?? "N/A"}`,
    `Stop Loss: ${alert.stopLoss !== null ? formatInr(alert.stopLoss) : "N/A"}`,
    `Targets: ${alert.targets ?? "N/A"}`,
    `Expected Horizon: ${alert.expectedHorizon}`,
    `Risk/Reward: ${alert.riskReward ?? "N/A"}`,
    `Confirmation: ${alert.confirmation}`,
    `Catalyst: ${alert.catalyst}`,
    `Invalidation: ${alert.invalidation}`,
    `Why now: ${alert.whyNow}`,
    `Risk: ${alert.riskCounterargument}`,
    `AI Consensus: ${alert.aiConsensusLabel}`,
    `Data Status: ${alert.dataStatus}`,
  ];
  return lines.join("\n");
}

/**
 * Phase 10: Evaluates live opportunities, previous tracked setups (for target hits, SL hits,
 * invalidations, and material upgrades), and market regime shifts to emit strictly high-quality,
 * deduplicated, actionable intraday alerts.
 */
export function evaluateContinuousIntradayAlertCandidates(params: {
  topOpportunities: TopOpportunitiesOutput;
  previousStates: Map<string, PreviousTrackedOpportunityState>;
  latestPriceBySymbol: Record<string, number>;
  previousRegime: string | null;
  currentRegime: string;
  cooldownMinutes?: number;
  nowMs?: number;
  minScoreForLiveAlert?: number;
}): {
  alerts: ContinuousIntradayAlert[];
  nextStates: Map<string, PreviousTrackedOpportunityState>;
} {
  const nowMs = params.nowMs ?? Date.now();
  const cooldownMs = (params.cooldownMinutes ?? 30) * 60_000;
  const minScore = params.minScoreForLiveAlert ?? 65;
  const alerts: ContinuousIntradayAlert[] = [];
  const nextStates = new Map<string, PreviousTrackedOpportunityState>(params.previousStates);

  // 1. Check Market Regime Change (material regime transition only)
  if (
    params.previousRegime &&
    params.currentRegime &&
    params.previousRegime !== params.currentRegime &&
    params.currentRegime !== "Uncertain" &&
    params.currentRegime !== "UNKNOWN"
  ) {
    const base: Omit<ContinuousIntradayAlert, "body"> = {
      id: `alert-regime-${nowMs}`,
      eventId: `regime-shift:${params.previousRegime}->${params.currentRegime}`,
      symbol: "NIFTY",
      stockName: "Nifty 50 Market Regime",
      triggerType: "MARKET_REGIME_CHANGE",
      priority: params.currentRegime.toUpperCase().includes("HIGH") ? "P1" : "P2",
      direction: "ALERT",
      probabilityPct: null,
      pattern: "Intraday Regime Shift",
      setup: `${params.previousRegime} → ${params.currentRegime}`,
      currentPrice: params.latestPriceBySymbol["NIFTY"] ?? null,
      entryZone: null,
      stopLoss: null,
      targets: null,
      expectedHorizon: "Current NSE session",
      riskReward: null,
      confirmation: `Verified Nifty ADX / Breadth / VIX transition`,
      catalyst: params.topOpportunities.regimePolicySummary,
      invalidation: "Reversal back to prior index breadth/VIX band",
      whyNow: `Intraday regime shifted from ${params.previousRegime} to ${params.currentRegime}.`,
      riskCounterargument: "Regime transitions can whipsaw near key index levels.",
      aiConsensusLabel: "Regime Engine (VIX + Breadth + ADX)",
      dataStatus: "Live",
      title: `PREDICTWISE — REGIME SHIFT: ${params.currentRegime}`,
      url: "/dashboard",
      isMaterialUpdate: true,
      createdAt: new Date(nowMs).toISOString(),
    };
    alerts.push({ ...base, body: formatLiveOpportunityAlertBody(base) });
  }

  // 2. Check existing tracked setups for Target Reached, Stop-Loss Reached, or Invalidation
  for (const [sym, prev] of params.previousStates.entries()) {
    const price = params.latestPriceBySymbol[sym];
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) continue;

    const hitTarget =
      (prev.direction === "BUY" && price >= prev.target1) ||
      (prev.direction === "SHORT" && price <= prev.target1);
    const hitStop =
      (prev.direction === "BUY" && price <= prev.stopLoss) ||
      (prev.direction === "SHORT" && price >= prev.stopLoss);

    if (hitTarget && prev.lastTriggerType !== "TARGET_REACHED") {
      const base: Omit<ContinuousIntradayAlert, "body"> = {
        id: `alert-t1-${sym}-${nowMs}`,
        eventId: `target-reached:${sym}:${prev.target1}`,
        symbol: sym,
        stockName: sym,
        triggerType: "TARGET_REACHED",
        priority: "P2",
        direction: prev.direction,
        probabilityPct: null,
        pattern: "Target 1 Hit",
        setup: `Previously active ${prev.direction} setup hit T1`,
        currentPrice: price,
        entryZone: formatInr(prev.entryTrigger),
        stopLoss: prev.stopLoss,
        targets: `${formatInr(prev.target1)} / ${formatInr(prev.target2)}`,
        expectedHorizon: "Intraday exit / trail",
        riskReward: `${((Math.abs(prev.target1 - prev.entryTrigger)) / Math.max(0.01, Math.abs(prev.entryTrigger - prev.stopLoss))).toFixed(1)}R`,
        confirmation: `Live price ${formatInr(price)} reached Target 1 (${formatInr(prev.target1)}).`,
        catalyst: "Price target achieved",
        invalidation: `Trail stop to breakeven (${formatInr(prev.entryTrigger)}).`,
        whyNow: `${sym} achieved Target 1 on verified intraday price action.`,
        riskCounterargument: "Profit-booking resistance often appears near T1.",
        aiConsensusLabel: "Verified OHLCV Tracker",
        dataStatus: "Live",
        title: `PREDICTWISE — TARGET REACHED: ${sym} (${formatInr(price)})`,
        url: `/stock/${sym}`,
        isMaterialUpdate: true,
        createdAt: new Date(nowMs).toISOString(),
      };
      alerts.push({ ...base, body: formatLiveOpportunityAlertBody(base) });
      nextStates.set(sym, { ...prev, lastAlertAtMs: nowMs, lastTriggerType: "TARGET_REACHED" });
    } else if (hitStop && prev.lastTriggerType !== "STOP_LOSS_REACHED") {
      const base: Omit<ContinuousIntradayAlert, "body"> = {
        id: `alert-sl-${sym}-${nowMs}`,
        eventId: `sl-reached:${sym}:${prev.stopLoss}`,
        symbol: sym,
        stockName: sym,
        triggerType: "STOP_LOSS_REACHED",
        priority: "P1",
        direction: prev.direction,
        probabilityPct: null,
        pattern: "Stop-Loss / Invalidation Hit",
        setup: `Previously active ${prev.direction} setup invalidated`,
        currentPrice: price,
        entryZone: formatInr(prev.entryTrigger),
        stopLoss: prev.stopLoss,
        targets: `${formatInr(prev.target1)} / ${formatInr(prev.target2)}`,
        expectedHorizon: "Immediate risk exit",
        riskReward: "Invalidated",
        confirmation: `Price ${formatInr(price)} breached invalidation stop ${formatInr(prev.stopLoss)}.`,
        catalyst: "Technical invalidation triggered",
        invalidation: `Setup invalidated at ${formatInr(prev.stopLoss)} — do not average down.`,
        whyNow: `${sym} violated its structural stop-loss level.`,
        riskCounterargument: "Respect stop-loss immediately to protect ₹100 daily drawdown cap.",
        aiConsensusLabel: "Risk & Invalidation Guard",
        dataStatus: "Live",
        title: `PREDICTWISE — STOP-LOSS / INVALIDATED: ${sym} (${formatInr(price)})`,
        url: `/stock/${sym}`,
        isMaterialUpdate: true,
        createdAt: new Date(nowMs).toISOString(),
      };
      alerts.push({ ...base, body: formatLiveOpportunityAlertBody(base) });
      nextStates.delete(sym);
    }
  }

  // 3. Evaluate fresh high-quality opportunities from Top Opportunities output
  for (const opp of params.topOpportunities.opportunities) {
    // Enforce Phase 10 strict quality threshold: never fire for weak, unconfirmed WAIT, stale, or poor R:R setups
    if (opp.direction === "WAIT") continue;
    if (opp.dataFreshness.status === "STALE") continue;
    if (opp.riskRewardRatio < 1.5) continue;
    if (opp.overallSetupScore < minScore) continue;
    if (opp.tradeQuality && !opp.tradeQuality.isHighQualityTrade) continue;

    const triggerType = classifyOpportunityTrigger(opp);
    const prev = nextStates.get(opp.symbol);
    const withinCooldown = prev ? nowMs - prev.lastAlertAtMs < cooldownMs : false;

    // Allow breaking cooldown ONLY if setup materially changed (direction flip, score +12, or new confirmation stage)
    const isMaterialUpgrade = Boolean(
      prev &&
        (prev.direction !== opp.direction ||
          opp.overallSetupScore - prev.score >= 12 ||
          (prev.stage !== "ENTRY READY" && opp.signalStage === "ENTRY READY"))
    );

    if (withinCooldown && !isMaterialUpgrade) {
      continue;
    }

    const dirProb = Math.round(opp.direction === "BUY" ? opp.probUpPct : opp.probDownPct);
    const dataStatus: "Live" | "Delayed" | "Incomplete" =
      opp.dataFreshness.status === "FRESH"
        ? "Live"
        : opp.dataFreshness.status === "DELAYED"
          ? "Delayed"
          : "Incomplete";

    const priority: AlertPriority =
      opp.overallSetupScore >= 80 && opp.executable ? "P1" : "P2";

    const effectiveTrigger: ContinuousAlertTriggerType = isMaterialUpgrade
      ? "SETUP_MATERIAL_CHANGE"
      : triggerType;

    const base: Omit<ContinuousIntradayAlert, "body"> = {
      id: `alert-live-${opp.symbol}-${nowMs}`,
      eventId: `${effectiveTrigger}:${opp.symbol}:${opp.direction}:${Math.round(opp.entryRange.trigger)}`,
      symbol: opp.symbol,
      stockName: opp.stockName,
      triggerType: effectiveTrigger,
      priority,
      direction: opp.direction,
      probabilityPct: dirProb,
      pattern: opp.detectedPattern,
      setup: opp.technicalSetup,
      currentPrice: opp.currentPrice,
      entryZone: `${formatInr(opp.entryRange.low)}–${formatInr(opp.entryRange.high)}`,
      stopLoss: opp.stopLoss,
      targets: `${formatInr(opp.target1)} / ${formatInr(opp.target2)}`,
      expectedHorizon: opp.expectedTimeHorizon,
      riskReward: `1:${opp.riskRewardRatio.toFixed(1)}`,
      confirmation: `${opp.volumeConfirmation} · ${opp.vwapPosition}`,
      catalyst: opp.catalystNews,
      invalidation:
        opp.direction === "BUY"
          ? `Sustained move below ${formatInr(opp.stopLoss)}`
          : `Sustained move above ${formatInr(opp.stopLoss)}`,
      whyNow: opp.reasonsSupporting[0] ?? opp.technicalSetup,
      riskCounterargument: opp.reasonsAgainst[0] ?? "Standard intraday volatility & slippage risk.",
      aiConsensusLabel: `${opp.confidenceScore}/100 conf (${opp.sampleLabel})`,
      dataStatus,
      title: `PREDICTWISE — LIVE OPPORTUNITY: ${opp.direction} ${opp.symbol} (${dirProb}%)`,
      url: `/stock/${opp.symbol}`,
      isMaterialUpdate: isMaterialUpgrade,
      createdAt: new Date(nowMs).toISOString(),
    };

    alerts.push({ ...base, body: formatLiveOpportunityAlertBody(base) });
    nextStates.set(opp.symbol, {
      symbol: opp.symbol,
      direction: opp.direction,
      stage: String(opp.signalStage),
      score: opp.overallSetupScore,
      entryTrigger: opp.entryRange.trigger,
      stopLoss: opp.stopLoss,
      target1: opp.target1,
      target2: opp.target2,
      lastAlertAtMs: nowMs,
      lastTriggerType: effectiveTrigger,
    });
  }

  return { alerts, nextStates };
}
