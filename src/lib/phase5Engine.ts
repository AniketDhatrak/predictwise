/**
 * Phase 5: Usability, Automatic Paper Portfolios, Revision Log, Smart Alerts & Accuracy Lab
 *
 * Pure deterministic, zero-mock quantitative utilities:
 * 1. Exact 95% Wilson Score Confidence Intervals + explicit "SAMPLE TOO SMALL" (N < 30) flags.
 * 2. Prediction Revision Log & Stability Score (0–100) from immutable 15m snapshot history.
 * 3. Automatic Paper Trading Portfolio Profiles (CONSERVATIVE / STANDARD / AGGRESSIVE)
 *    strictly honoring ₹2,500 capital, <=₹50 max risk/trade, <=₹100 daily loss cap, and Groww costs.
 * 4. F&O -> Intraday Cash Stock Spillover Analyzer (no F&O trade recommendations — ONLY important
 *    F&O updates that can impact intraday cash equities, such as F&O ban/MWPL, expiry pinning, or SEBI circulars).
 */

import type { OHLCVCandle } from "./indicators";
import { getIstDateKey } from "./indicators";
import type { IntradayTradeSignal } from "./intradayEngine";
import type { PredictionSnapshotRecord } from "./predictionSnapshotEngine";
import {
  DEFAULT_RISK_CONFIG,
  estimateIndianIntradayCosts,
  evaluateTradeRisk,
  type AccountRiskState,
  type RiskConfig,
} from "./riskEngine";
import type { EventCalendarAssessment } from "./signalQualityEngine";

// ==================== 1. WILSON 95% CONFIDENCE INTERVAL & SAMPLE SIZE FLAGS ====================

export type SampleConfidenceStatus = "UNBACKTESTED" | "SAMPLE_TOO_SMALL" | "VALIDATED";

export interface ConfidenceIntervalStat {
  successes: number;
  sampleSize: number;
  ratePct: number | null;
  ciLowPct: number | null;
  ciHighPct: number | null;
  isSampleTooSmall: boolean;
  status: SampleConfidenceStatus;
  flagLabel: string;
}

/**
 * Exact 95% Wilson score confidence interval for a binomial proportion (z = 1.959964).
 * Never fabricates rates when N = 0; flags SAMPLE_TOO_SMALL whenever N < 30.
 */
export function computeWilsonConfidenceInterval(
  successes: number,
  total: number,
  minValidatedSample = 30
): ConfidenceIntervalStat {
  const n = Math.max(0, Math.floor(total));
  const k = Math.max(0, Math.min(n, Math.floor(successes)));

  if (n === 0) {
    return {
      successes: 0,
      sampleSize: 0,
      ratePct: null,
      ciLowPct: null,
      ciHighPct: null,
      isSampleTooSmall: true,
      status: "UNBACKTESTED",
      flagLabel: "UNBACKTESTED (N=0)",
    };
  }

  const z = 1.959963984540054;
  const z2 = z * z;
  const p = k / n;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const halfWidth = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;

  const low = Math.max(0, Math.min(1, center - halfWidth));
  const high = Math.max(0, Math.min(1, center + halfWidth));
  const isSmall = n < minValidatedSample;

  return {
    successes: k,
    sampleSize: n,
    ratePct: Math.round(p * 1000) / 10,
    ciLowPct: Math.round(low * 1000) / 10,
    ciHighPct: Math.round(high * 1000) / 10,
    isSampleTooSmall: isSmall,
    status: isSmall ? "SAMPLE_TOO_SMALL" : "VALIDATED",
    flagLabel: isSmall ? `SAMPLE TOO SMALL (N=${n} < ${minValidatedSample})` : `VALIDATED (N=${n})`,
  };
}

// ==================== 2. PREDICTION REVISION LOG & STABILITY SCORE ====================

export interface PredictionRevisionItem {
  id: string;
  symbol: string;
  sessionDateIst: string;
  fromVersion: number;
  toVersion: number;
  fromSlotIst: string;
  toSlotIst: string;
  fromGeneratedAt: string;
  toGeneratedAt: string;
  fromDirection: "BULLISH" | "BEARISH" | "NEUTRAL" | "SIDEWAYS";
  toDirection: "BULLISH" | "BEARISH" | "NEUTRAL" | "SIDEWAYS";
  directionFlipped: boolean;
  fullReversal: boolean;
  fromTargetPrice: number;
  toTargetPrice: number;
  targetDeltaRs: number;
  targetDeltaPct: number;
  fromConfidence: number;
  toConfidence: number;
  confidenceDeltaPts: number;
  regimeChanged: boolean;
  fromRegime: string;
  toRegime: string;
  triggerSource: string;
  summary: string;
}

export interface PredictionStabilityReport {
  symbol: string;
  totalSnapshots: number;
  totalRevisions: number;
  directionFlipCount: number;
  fullReversalCount: number;
  avgTargetDeltaPct: number | null;
  avgConfidenceSwingPts: number | null;
  /** Deterministic 0–100 stability score (null when < 2 snapshots exist) */
  stabilityScore: number | null;
  stabilityLabel: "STABLE" | "MODERATE" | "CHOPPY" | "INSUFFICIENT_HISTORY";
  summary: string;
  revisions: PredictionRevisionItem[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Analyzes consecutive immutable 15m prediction snapshots to build an auditable
 * Revision Log and deterministic Stability Score (0–100). Never fabricates revisions.
 */
export function computePredictionRevisionAnalysis(
  symbol: string,
  snapshots: PredictionSnapshotRecord[]
): PredictionStabilityReport {
  const cleanSym = symbol.toUpperCase();
  const sorted = [...snapshots]
    .filter((s) => s.symbol.toUpperCase() === cleanSym)
    .sort((a, b) => Date.parse(a.generatedAt) - Date.parse(b.generatedAt));

  if (sorted.length < 2) {
    return {
      symbol: cleanSym,
      totalSnapshots: sorted.length,
      totalRevisions: 0,
      directionFlipCount: 0,
      fullReversalCount: 0,
      avgTargetDeltaPct: null,
      avgConfidenceSwingPts: null,
      stabilityScore: null,
      stabilityLabel: "INSUFFICIENT_HISTORY",
      summary:
        sorted.length === 0
          ? `No immutable prediction snapshots recorded yet for ${cleanSym}.`
          : `Only 1 snapshot recorded for ${cleanSym} — need >= 2 consecutive snapshots to measure forecast stability.`,
      revisions: [],
    };
  }

  const revisions: PredictionRevisionItem[] = [];
  let directionFlipCount = 0;
  let fullReversalCount = 0;
  let sumAbsTargetPct = 0;
  let sumAbsConfDelta = 0;

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];

    const prevPath = Array.isArray(prev.projectedPath) ? prev.projectedPath : [];
    const currPath = Array.isArray(curr.projectedPath) ? curr.projectedPath : [];
    const prevTarget =
      typeof prev.targetPrice === "number" && Number.isFinite(prev.targetPrice)
        ? prev.targetPrice
        : prevPath.length > 0
        ? prevPath[prevPath.length - 1].price
        : prev.startPrice;
    const currTarget =
      typeof curr.targetPrice === "number" && Number.isFinite(curr.targetPrice)
        ? curr.targetPrice
        : currPath.length > 0
        ? currPath[currPath.length - 1].price
        : curr.startPrice;

    const targetDeltaRs = round2(currTarget - prevTarget);
    const targetDeltaPct = prevTarget > 0 ? round2(((currTarget - prevTarget) / prevTarget) * 100) : 0;
    const confidenceDeltaPts = round2(curr.confidenceScore - prev.confidenceScore);
    const directionFlipped = prev.direction !== curr.direction;
    const fullReversal =
      (prev.direction === "BULLISH" && curr.direction === "BEARISH") ||
      (prev.direction === "BEARISH" && curr.direction === "BULLISH");
    const prevRegime = prev.marketContext?.regime ?? "unknown";
    const currRegime = curr.marketContext?.regime ?? "unknown";
    const regimeChanged = prevRegime !== currRegime;

    if (directionFlipped) directionFlipCount++;
    if (fullReversal) fullReversalCount++;
    sumAbsTargetPct += Math.abs(targetDeltaPct);
    sumAbsConfDelta += Math.abs(confidenceDeltaPts);

    const parts: string[] = [];
    if (fullReversal) {
      parts.push(`Full reversal ${prev.direction} -> ${curr.direction}`);
    } else if (directionFlipped) {
      parts.push(`Bias shift ${prev.direction} -> ${curr.direction}`);
    } else {
      parts.push(`Held ${curr.direction}`);
    }
    parts.push(`target ${targetDeltaPct >= 0 ? "+" : ""}${targetDeltaPct.toFixed(2)}%`);
    parts.push(`conf ${confidenceDeltaPts >= 0 ? "+" : ""}${confidenceDeltaPts.toFixed(0)} pts`);
    if (regimeChanged) {
      parts.push(`regime ${prevRegime} -> ${currRegime}`);
    }

    revisions.push({
      id: `rev-${cleanSym}-v${prev.versionNumber}-v${curr.versionNumber}-${curr.slotTimeIst}`,
      symbol: cleanSym,
      sessionDateIst: curr.sessionDateIst,
      fromVersion: prev.versionNumber,
      toVersion: curr.versionNumber,
      fromSlotIst: prev.slotTimeIst,
      toSlotIst: curr.slotTimeIst,
      fromGeneratedAt: prev.generatedAt,
      toGeneratedAt: curr.generatedAt,
      fromDirection: prev.direction,
      toDirection: curr.direction,
      directionFlipped,
      fullReversal,
      fromTargetPrice: round2(prevTarget),
      toTargetPrice: round2(currTarget),
      targetDeltaRs,
      targetDeltaPct,
      fromConfidence: prev.confidenceScore,
      toConfidence: curr.confidenceScore,
      confidenceDeltaPts,
      regimeChanged,
      fromRegime: prevRegime,
      toRegime: currRegime,
      triggerSource: curr.triggerType,
      summary: parts.join(" · "),
    });
  }

  const nRev = revisions.length;
  const avgTargetDeltaPct = round2(sumAbsTargetPct / nRev);
  const avgConfidenceSwingPts = round2(sumAbsConfDelta / nRev);
  const fullFlipRate = fullReversalCount / nRev;
  const softFlipRate = (directionFlipCount - fullReversalCount) / nRev;

  // Deterministic 0–100 stability penalty model
  const penalty =
    fullFlipRate * 65 +
    softFlipRate * 28 +
    Math.min(20, avgTargetDeltaPct * 8) +
    Math.min(15, avgConfidenceSwingPts * 0.6);
  const stabilityScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  const stabilityLabel: PredictionStabilityReport["stabilityLabel"] =
    stabilityScore >= 75 ? "STABLE" : stabilityScore >= 50 ? "MODERATE" : "CHOPPY";

  return {
    symbol: cleanSym,
    totalSnapshots: sorted.length,
    totalRevisions: nRev,
    directionFlipCount,
    fullReversalCount,
    avgTargetDeltaPct,
    avgConfidenceSwingPts,
    stabilityScore,
    stabilityLabel,
    summary: `${stabilityLabel} (${stabilityScore}/100) across ${sorted.length} snapshots · ${directionFlipCount} direction change(s) (${fullReversalCount} full reversal) · avg target shift ${avgTargetDeltaPct.toFixed(2)}%.`,
    revisions: revisions.reverse(), // Most recent revision first for UI readability
  };
}

// ==================== 3. AUTOMATIC PAPER PORTFOLIOS (CONSERVATIVE / STANDARD / AGGRESSIVE) ====================

export type PaperPortfolioId = "CONSERVATIVE" | "STANDARD" | "AGGRESSIVE";

export interface PaperPortfolioProfile {
  id: PaperPortfolioId;
  label: string;
  description: string;
  initialCapitalInr: number;
  leverageMultiplier: number;
  riskConfig: RiskConfig;
  minSetupQualityScore: number;
  allowConfirmedStage: boolean;
}

/**
 * All three portfolios strictly honor the hard capital & risk ceilings:
 * Capital = ₹2,500 | Max risk/trade <= ₹50 | Daily loss limit <= ₹100.
 */
export const PAPER_PORTFOLIO_PROFILES: Record<PaperPortfolioId, PaperPortfolioProfile> = {
  CONSERVATIVE: {
    id: "CONSERVATIVE",
    label: "Conservative (₹25 Risk / ₹50 Daily Cap)",
    description:
      "1x cash margin, half-sized ₹25 max risk/trade, ₹50 daily loss cap, max 1 open position, requires ENTRY READY + Setup Quality >= 70.",
    initialCapitalInr: 2500,
    leverageMultiplier: 1,
    riskConfig: {
      ...DEFAULT_RISK_CONFIG,
      capital: 2500,
      maxRiskPerTrade: 25,
      dailyLossLimit: 50,
      maxConcurrentPositions: 1,
      minRiskReward: 1.8,
    },
    minSetupQualityScore: 70,
    allowConfirmedStage: false,
  },
  STANDARD: {
    id: "STANDARD",
    label: "Standard (₹50 Risk / ₹100 Daily Cap)",
    description:
      "Baseline Groww manual profile: ₹2,500 capital, ₹50 max risk/trade, ₹100 daily loss cap, 1x cash, max 2 open positions, ENTRY READY + Setup Quality >= 55.",
    initialCapitalInr: 2500,
    leverageMultiplier: 1,
    riskConfig: {
      ...DEFAULT_RISK_CONFIG,
      capital: 2500,
      maxRiskPerTrade: 50,
      dailyLossLimit: 100,
      maxConcurrentPositions: 2,
      minRiskReward: 1.5,
    },
    minSetupQualityScore: 55,
    allowConfirmedStage: false,
  },
  AGGRESSIVE: {
    id: "AGGRESSIVE",
    label: "Aggressive (2x MIS · Hard ₹50 Risk / ₹100 Daily Cap)",
    description:
      "2x MIS intraday leverage within ₹2,500 capital while still hard-capped at ₹50 max risk/trade & ₹100 daily loss limit; accepts CONFIRMED setups (Quality >= 45) if not stale or auto-disabled.",
    initialCapitalInr: 2500,
    leverageMultiplier: 2,
    riskConfig: {
      ...DEFAULT_RISK_CONFIG,
      capital: 2500,
      maxRiskPerTrade: 50, // Never exceeds user's ₹50 hard ceiling
      dailyLossLimit: 100, // Never exceeds user's ₹100 hard daily cap
      maxConcurrentPositions: 3,
      minRiskReward: 1.5,
    },
    minSetupQualityScore: 45,
    allowConfirmedStage: true,
  },
};

export interface AutoPaperTrade {
  id: string;
  portfolioId: PaperPortfolioId;
  symbol: string;
  name: string;
  sector: string;
  direction: "BUY" | "SHORT";
  strategyId: string;
  entryPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  quantity: number;
  setupQualityScore: number;
  predictedProbWin: number;
  regime: string;
  status: "OPEN" | "CLOSED_T1" | "CLOSED_SL" | "CLOSED_EOD" | "CLOSED_MANUAL";
  exitPrice: number | null;
  grossPnlInr: number | null;
  costsInr: number | null;
  netPnlInr: number | null;
  rMultiple: number | null;
  openedAt: string;
  closedAt: string | null;
  sessionDateIst: string;
  entryReason: string;
  exitReason: string | null;
}

export interface TradeJournalEntry {
  id: string;
  tradeId: string | null;
  portfolioId: PaperPortfolioId | "MANUAL_GROWW";
  symbol: string;
  direction: "BUY" | "SHORT";
  strategyId: string;
  entryPrice: number;
  exitPrice: number | null;
  quantity: number;
  netPnlInr: number | null;
  rMultiple: number | null;
  setupQualityScore: number | null;
  regime: string;
  preTradeThesis: string;
  postTradeNotes: string;
  tags: string[];
  ruleAdherence: {
    followedStop: boolean;
    respectedRiskCap: boolean;
    waitedForClose: boolean;
    noRevengeTrade: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

/**
 * Evaluates whether a scanner/universal signal qualifies for automatic paper entry
 * under a specific portfolio profile. Strictly enforces risk/capital caps and anti-duplicate rules.
 */
export function evaluateAutoPaperEntry(params: {
  profile: PaperPortfolioProfile;
  signal: IntradayTradeSignal;
  existingTrades: AutoPaperTrade[];
  nowMs?: number;
}): {
  admitted: boolean;
  reason: string;
  trade: AutoPaperTrade | null;
} {
  const { profile, signal, existingTrades } = params;
  const nowMs = params.nowMs ?? Date.now();
  const todayIst = getIstDateKey(nowMs);

  // Never admit stale or auto-disabled strategies in ANY portfolio
  if (signal.dataQuality === "STALE_LOCKED") {
    return { admitted: false, reason: "Blocked: stale candle feed.", trade: null };
  }
  const hasAutoDisableBlock = signal.rejectionReport?.failedGates.some(
    (g) => g.gateId === "STRATEGY_VALIDATION"
  );
  if (hasAutoDisableBlock) {
    return {
      admitted: false,
      reason: "Blocked: strategy auto-disabled by Phase 3 walk-forward validation.",
      trade: null,
    };
  }

  // Stage gate by portfolio aggressiveness
  const stageOk = profile.allowConfirmedStage
    ? signal.executable || signal.stage === "CONFIRMED" || signal.stage === "ENTRY READY"
    : signal.executable && signal.stage === "ENTRY READY";
  if (!stageOk) {
    return {
      admitted: false,
      reason: `Blocked: ${profile.id} requires ${profile.allowConfirmedStage ? "CONFIRMED/ENTRY READY" : "all 9 Phase 4 gates (ENTRY READY)"}.`,
      trade: null,
    };
  }

  // Setup quality floor
  const qualityScore = signal.setupQuality?.score ?? signal.setupScore;
  if (qualityScore < profile.minSetupQualityScore) {
    return {
      admitted: false,
      reason: `Blocked: Setup Quality ${qualityScore}/100 below ${profile.id} minimum (${profile.minSetupQualityScore}).`,
      trade: null,
    };
  }

  // Idempotency: at most 1 trade per symbol+direction per IST session in a portfolio
  const duplicate = existingTrades.find(
    (t) =>
      t.portfolioId === profile.id &&
      t.symbol === signal.symbol &&
      t.direction === signal.direction &&
      (t.status === "OPEN" || t.sessionDateIst === todayIst)
  );
  if (duplicate) {
    return {
      admitted: false,
      reason: `Duplicate suppressed: ${signal.symbol} ${signal.direction} already logged today in ${profile.id}.`,
      trade: null,
    };
  }

  // Compute current portfolio daily risk state
  const portfolioTrades = existingTrades.filter((t) => t.portfolioId === profile.id);
  const openTrades = portfolioTrades.filter((t) => t.status === "OPEN");
  const todayClosed = portfolioTrades.filter(
    (t) => t.status !== "OPEN" && t.sessionDateIst === todayIst
  );
  const realizedPnlToday = todayClosed.reduce((s, t) => s + (t.netPnlInr ?? 0), 0);
  let consecutiveLossesToday = 0;
  for (const t of [...todayClosed].reverse()) {
    if ((t.netPnlInr ?? 0) < 0) consecutiveLossesToday++;
    else break;
  }

  const accountState: AccountRiskState = {
    realizedPnlToday: round2(realizedPnlToday),
    unrealizedPnlToday: 0,
    openPositions: openTrades.map((t) => ({
      symbol: t.symbol,
      direction: t.direction,
      quantity: t.quantity,
      entryPrice: t.entryPrice,
    })),
    consecutiveLossesToday,
    nowMs,
  };

  const sizing = evaluateTradeRisk(
    {
      symbol: signal.symbol,
      direction: signal.direction,
      entryPrice: signal.entryTrigger,
      stopLoss: signal.stopLoss,
      target1: signal.target1,
      target2: signal.target2,
      isDataStale: false,
      isOverextended: false,
      isIntraday: true,
      leverage: profile.leverageMultiplier,
      nowMs,
    },
    profile.riskConfig,
    accountState
  );

  if (!sizing.allowed || sizing.quantity <= 0) {
    return {
      admitted: false,
      reason: sizing.rejectionReasons[0] ?? "Rejected by portfolio risk gatekeeper.",
      trade: null,
    };
  }

  const trade: AutoPaperTrade = {
    id: `apt-${profile.id.toLowerCase()}-${signal.symbol}-${todayIst}-${signal.direction}-${signal.strategyId}`,
    portfolioId: profile.id,
    symbol: signal.symbol,
    name: signal.name,
    sector: signal.sector,
    direction: signal.direction,
    strategyId: signal.strategyId,
    entryPrice: signal.entryTrigger,
    stopLoss: signal.stopLoss,
    target1: signal.target1,
    target2: signal.target2,
    quantity: sizing.quantity,
    setupQualityScore: qualityScore,
    predictedProbWin: round2(signal.probabilities.probTarget1BeforeSL / 100),
    regime: signal.marketSectorAlignment.slice(0, 60),
    status: "OPEN",
    exitPrice: null,
    grossPnlInr: null,
    costsInr: null,
    netPnlInr: null,
    rMultiple: null,
    openedAt: new Date(nowMs).toISOString(),
    closedAt: null,
    sessionDateIst: todayIst,
    entryReason: `${profile.id} auto-entry: ${signal.strategyName} · Quality ${qualityScore}/100 · ${sizing.quantity} sh (net risk ₹${sizing.netRiskInr.toFixed(1)})`,
    exitReason: null,
  };

  return { admitted: true, reason: "Admitted by portfolio risk profile.", trade };
}

/**
 * Resolves an OPEN automatic paper trade causally against closed candles occurring strictly
 * AFTER `openedAt`. Uses conservative SL-before-target ordering when both touch in the same bar
 * and auto-squares off at 15:15 IST to prevent overnight intraday exposure.
 */
export function resolveAutoPaperTradeFromCandles(
  trade: AutoPaperTrade,
  candles: OHLCVCandle[]
): AutoPaperTrade {
  if (trade.status !== "OPEN" || !candles || candles.length === 0) return trade;

  const openedMs = Date.parse(trade.openedAt);
  const futureBars = candles
    .filter((c) => c.timestamp > openedMs)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (futureBars.length === 0) return trade;

  const isBuy = trade.direction === "BUY";
  const riskPerShare = Math.max(0.01, Math.abs(trade.entryPrice - trade.stopLoss));

  for (const bar of futureBars) {
    const slHit = isBuy ? bar.low <= trade.stopLoss : bar.high >= trade.stopLoss;
    const t1Hit = isBuy ? bar.high >= trade.target1 : bar.low <= trade.target1;

    // Conservative intrabar tie-break: stop-loss checked BEFORE target1
    let exitPrice: number | null = null;
    let status: AutoPaperTrade["status"] | null = null;
    let exitReason: string | null = null;

    if (slHit) {
      exitPrice = isBuy
        ? Math.min(bar.open, trade.stopLoss)
        : Math.max(bar.open, trade.stopLoss);
      status = "CLOSED_SL";
      exitReason = t1Hit
        ? "Stop-loss triggered (conservative SL-before-T1 intrabar tie-break)."
        : "Stop-loss level hit on closed bar.";
    } else if (t1Hit) {
      exitPrice = trade.target1;
      status = "CLOSED_T1";
      exitReason = "Target 1 reached cleanly before stop-loss.";
    } else {
      // Check 15:15 IST intraday auto-square-off
      const ist = new Date(bar.timestamp + 5.5 * 3600_000);
      const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
      const barDay = getIstDateKey(bar.timestamp);
      if (mins >= 15 * 60 + 15 || barDay > trade.sessionDateIst) {
        exitPrice = bar.close;
        status = "CLOSED_EOD";
        exitReason = "15:15 IST intraday auto-square-off (no overnight exposure).";
      }
    }

    if (exitPrice !== null && status !== null) {
      const grossPnl = (isBuy ? exitPrice - trade.entryPrice : trade.entryPrice - exitPrice) * trade.quantity;
      const costs = estimateIndianIntradayCosts(
        trade.entryPrice,
        exitPrice,
        trade.quantity,
        trade.direction,
        DEFAULT_RISK_CONFIG
      ).totalCosts;
      const netPnl = grossPnl - costs;
      const denomRisk = riskPerShare * trade.quantity;
      const rMultiple = denomRisk > 0 ? round2(netPnl / denomRisk) : 0;

      return {
        ...trade,
        status,
        exitPrice: round2(exitPrice),
        grossPnlInr: round2(grossPnl),
        costsInr: round2(costs),
        netPnlInr: round2(netPnl),
        rMultiple,
        closedAt: new Date(bar.timestamp).toISOString(),
        exitReason,
      };
    }
  }

  return trade;
}

// ==================== 4. F&O -> INTRADAY CASH STOCK SPILLOVER ANALYZER ====================

export interface FnoSpilloverAlert {
  id: string;
  category: "FNO_BAN_MWPL" | "EXPIRY_PINNING" | "SEBI_FNO_CIRCULAR" | "DERIVATIVE_UNWINDING";
  severity: "HIGH" | "MEDIUM";
  title: string;
  cashStockImpact: string;
  affectedSymbols: string[];
  source: string;
}

export interface FnoCashSpilloverReport {
  hasMaterialFnoImpact: boolean;
  impactLevel: "HIGH" | "MEDIUM" | "NONE";
  affectedSymbols: string[];
  alerts: FnoSpilloverAlert[];
  summary: string;
}

/**
 * Does NOT produce F&O trade analysis or option trades.
 * Strictly extracts important F&O market updates (F&O ban/MWPL, expiry settlement pinning,
 * SEBI F&O margin/lot circulars, or derivative short-covering/unwinding headlines) ONLY when
 * they can materially impact intraday NSE cash equities.
 */
export function analyzeFnoCashSpillover(params: {
  eventCalendar?: EventCalendarAssessment | null;
  newsEvents?: Array<{
    headline: string;
    source?: string;
    directSymbols?: string[];
    indirectSymbols?: string[];
  }>;
  focusSymbol?: string;
}): FnoCashSpilloverReport {
  const alerts: FnoSpilloverAlert[] = [];
  const affectedSet = new Set<string>();
  const focus = params.focusSymbol?.trim().toUpperCase();

  // 1. NSE Expiry session impact on cash equities (only on expiry day)
  if (params.eventCalendar?.isExpiryDay) {
    alerts.push({
      id: `fno-expiry-${params.eventCalendar.nextExpiryDateIst}`,
      category: "EXPIRY_PINNING",
      severity: params.eventCalendar.isMonthlyExpiry ? "HIGH" : "MEDIUM",
      title: params.eventCalendar.isMonthlyExpiry
        ? "NSE Monthly F&O Expiry — Cash Equity Rollover & Pinning"
        : "NSE Weekly F&O Expiry — Afternoon Cash Volatility",
      cashStockImpact: params.eventCalendar.isMonthlyExpiry
        ? "Heavy derivative rollover & strike pinning can cause sharp 13:30–15:15 IST swings in liquid F&O cash stocks."
        : "Weekly derivative settlement can trigger sudden index-led stop sweeps in Nifty/BankNifty constituents.",
      affectedSymbols: focus ? [focus] : [],
      source: "NSE Settlement Calendar",
    });
  }

  // 2. Verified live news headlines with genuine F&O spillover onto intraday cash stocks
  const banRegex = /\b(f&o\s+ban|fo\s+ban|mwpl|market\s+wide\s+position\s+limit)\b/i;
  const sebiFnoRegex = /\b(sebi|nse)\b.*\b(f&o|futures|options|derivative|lot\s+size|margin\s+hike|expiry\s+day)\b/i;
  const unwindRegex = /\b(short\s+covering|long\s+unwinding|open\s+interest\s+surge|f&o\s+inclusion|f&o\s+exclusion|added\s+to\s+f&o|removed\s+from\s+f&o)\b/i;

  for (let i = 0; i < (params.newsEvents ?? []).length; i++) {
    const ev = params.newsEvents![i];
    const headline = String(ev.headline ?? "").trim();
    if (!headline) continue;
    const syms = Array.from(
      new Set([...(ev.directSymbols ?? []), ...(ev.indirectSymbols ?? [])].map((s) => s.toUpperCase()))
    );
    if (focus && syms.length > 0 && !syms.includes(focus)) continue;

    if (banRegex.test(headline)) {
      syms.forEach((s) => affectedSet.add(s));
      alerts.push({
        id: `fno-ban-${i}`,
        category: "FNO_BAN_MWPL",
        severity: "HIGH",
        title: headline.slice(0, 130),
        cashStockImpact:
          "F&O Ban / MWPL restriction curbs fresh derivative positions and frequently causes abrupt intraday cash-segment squeezes or liquidity air-pockets.",
        affectedSymbols: syms,
        source: ev.source ?? "Verified Market Feed",
      });
    } else if (sebiFnoRegex.test(headline)) {
      syms.forEach((s) => affectedSet.add(s));
      alerts.push({
        id: `fno-sebi-${i}`,
        category: "SEBI_FNO_CIRCULAR",
        severity: "HIGH",
        title: headline.slice(0, 130),
        cashStockImpact:
          "SEBI/NSE F&O rule or margin revision can sharply reprice broking/exchange stocks and intraday index volatility.",
        affectedSymbols: syms,
        source: ev.source ?? "Verified Regulatory Feed",
      });
    } else if (unwindRegex.test(headline)) {
      syms.forEach((s) => affectedSet.add(s));
      alerts.push({
        id: `fno-unwind-${i}`,
        category: "DERIVATIVE_UNWINDING",
        severity: "MEDIUM",
        title: headline.slice(0, 130),
        cashStockImpact:
          "Derivative inclusion/exclusion or sharp OI unwinding often drives institutional cash-market rebalancing flows intraday.",
        affectedSymbols: syms,
        source: ev.source ?? "Verified Market Feed",
      });
    }
  }

  const cappedAlerts = alerts.slice(0, 5);
  const hasHigh = cappedAlerts.some((a) => a.severity === "HIGH");
  const impactLevel: FnoCashSpilloverReport["impactLevel"] =
    cappedAlerts.length === 0 ? "NONE" : hasHigh ? "HIGH" : "MEDIUM";

  return {
    hasMaterialFnoImpact: cappedAlerts.length > 0,
    impactLevel,
    affectedSymbols: Array.from(affectedSet),
    alerts: cappedAlerts,
    summary:
      cappedAlerts.length === 0
        ? "No important F&O update currently impacting intraday cash stocks."
        : `${cappedAlerts.length} F&O update(s) with potential intraday cash-stock impact: ${cappedAlerts[0].title}`,
  };
}
