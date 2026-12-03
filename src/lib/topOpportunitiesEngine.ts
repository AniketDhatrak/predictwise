/**
 * Phase 2 — Dynamic Top 6–7 Tradable Stocks ("TOP INTRADAY OPPORTUNITIES")
 *
 * Pure, deterministic, 20-factor ranking + 12-penalty filtering engine.
 * Highlights at most 6–7 strongest validated intraday opportunities at any time.
 *
 * Strict Non-Forcing Discipline:
 * - Never manufactures or pads setups to reach 6–7 stocks.
 * - If only 2 stocks qualify, returns exactly 2.
 * - If 0 stocks qualify, returns `opportunities: []` with explicit message:
 *   "NO HIGH-QUALITY TRADE SETUP CURRENTLY AVAILABLE."
 *
 * Every opportunity provides all 27 required Phase 2 fields, mutually exclusive
 * directional probabilities (Up + Down + Sideways = 100%), and transparent ranking
 * factor + penalty attribution.
 */

import type { OHLCVCandle } from "./indicators";
import { calculateTrueATR, calculateSessionVWAP, calculateWilderADX } from "./indicators";
import type {
  IntradayTradeSignal,
  MarketContextSnapshot,
  SignalStage,
} from "./intradayEngine";
import type {
  DetectedScanSignal,
  ScanSignalDetectionResult,
} from "./continuousScannerEngine";
import type { StockEligibilityResult } from "./nseUniverse";

export const TOP_OPPORTUNITIES_MAX = 7;
export const TOP_OPPORTUNITIES_EMPTY_MESSAGE =
  "NO HIGH-QUALITY TRADE SETUP CURRENTLY AVAILABLE.";

export type OpportunityDirection = "BUY" | "SHORT" | "WAIT";

export type RankingPenaltyCode =
  | "STALE_DATA"
  | "MISSING_CANDLES"
  | "LOW_LIQUIDITY"
  | "UNCONFIRMED_BREAKOUT"
  | "CONFLICTING_SIGNALS"
  | "WEAK_RISK_REWARD"
  | "EXCESSIVE_VOLATILITY"
  | "POOR_STOP_PLACEMENT"
  | "NEWS_UNCERTAINTY"
  | "FALSE_BREAKOUT"
  | "HIGH_UNCERTAINTY"
  | "LOW_HISTORICAL_RELIABILITY";

export interface RankingFactorScore {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  detail: string;
}

export interface RankingPenaltyItem {
  code: RankingPenaltyCode;
  label: string;
  deduction: number; // positive number subtracted from raw score
  detail: string;
  blocking: boolean;
}

export interface TopIntradayOpportunity {
  id: string;
  rank: number;
  stockName: string;
  symbol: string;
  sector: string;
  currentPrice: number;
  direction: OpportunityDirection;
  /** Mutually exclusive probabilities — always sum to 100.0% */
  probUpPct: number;
  probDownPct: number;
  probSidewaysPct: number;
  calibrationStatus: "CALIBRATED" | "UNBACKTESTED" | "EXPERIMENTAL";
  /** Phase 16: Explicit sample-size transparency */
  sampleSize: number;
  sampleLabel: "CALIBRATED" | "SAMPLE TOO SMALL" | "UNBACKTESTED";
  /** Phase 13: Explicit separation of High Prob vs High Quality vs High EV vs Low Risk */
  tradeQuality: {
    expectedValueR: number;
    isHighDirectionalProbability: boolean;
    isHighQualityTrade: boolean;
    isHighExpectedValue: boolean;
    isLowRiskTrade: boolean;
    summary: string;
  };
  /** Phase 12: Active intraday regime influence */
  appliedRegime: string;
  regimeAdjustmentNote: string;
  /** Overall setup ranking score (0..100) after 20 factors & 12 penalties */
  overallSetupScore: number;
  /** Structural confidence score (0..100) — strictly separate from probabilities */
  confidenceScore: number;
  riskRewardRatio: number;
  riskRewardT2: number;
  expectedMovement: {
    points: number;
    pct: number;
    label: string;
  };
  expectedTimeHorizon: string;
  entryRange: {
    low: number;
    high: number;
    trigger: number;
  };
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number | null;
  technicalSetup: string;
  detectedPattern: string;
  catalystNews: string;
  volumeConfirmation: string;
  vwapPosition: string;
  marketAndSectorContext: string;
  dataFreshness: {
    status: "FRESH" | "DELAYED" | "STALE";
    label: string;
    delayMs: number | null;
    lastCandleAt: string | null;
  };
  predictionTimestamp: string;
  setupExpiry: string;
  reasonsSupporting: string[];
  reasonsAgainst: string[];
  signalStage: SignalStage | "WAIT_CONFIRMATION";
  executable: boolean;
  rankingBreakdown: {
    rawFactorScore: number;
    totalPenalty: number;
    finalScore: number;
    factors: RankingFactorScore[];
    penalties: RankingPenaltyItem[];
  };
  /** Optional underlying executable signal for Risk Planner / Paper Trade integration */
  sourceSignal?: IntradayTradeSignal;
}

export interface TopOpportunityCandidateInput {
  symbol: string;
  stockName: string;
  sector: string;
  candles: OHLCVCandle[];
  currentPrice: number;
  changePct: number | null;
  isStale: boolean;
  isDelayed: boolean;
  delayMs?: number | null;
  missingCandleCount?: number;
  lastCandleAt?: string | null;
  eligibility: StockEligibilityResult;
  scanResult: ScanSignalDetectionResult;
  /** Best signal from the 7-strategy engine if detected */
  strategySignal?: IntradayTradeSignal | null;
  /** Verified news items affecting this symbol */
  newsItems?: Array<{
    headline: string;
    priority: string;
    expectedDirection: "BULLISH" | "BEARISH" | "NEUTRAL";
    materialityScore: number;
    pricedInStatus: string;
  }>;
  historicalSampleSize?: number;
  historicalWinRate?: number | null;
}

export interface TopOpportunitiesOutput {
  generatedAt: string;
  maxSlots: number;
  qualifiedCount: number;
  evaluatedCount: number;
  hasOpportunities: boolean;
  emptyMessage: string | null;
  opportunities: TopIntradayOpportunity[];
  /** Phase 14: Developing / forming setups that are NOT yet confirmed */
  emergingSetups: Array<{
    symbol: string;
    stockName: string;
    sector: string;
    currentPrice: number;
    bias: "BUY" | "SHORT" | "NEUTRAL";
    stage: string;
    pattern: string;
    triggerLevel: number;
    invalidationLevel: number;
    score: number;
    note: string;
  }>;
  disqualifiedSummary: Array<{
    symbol: string;
    stockName: string;
    score: number;
    primaryBlocker: string;
  }>;
  marketRegime: string;
  intradayRegime: string;
  regimePolicySummary: string;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getIstMinutesOfDay(nowMs: number): number {
  const d = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function computeSetupExpiryIso(nowMs: number, holdingMinutes = 90): string {
  const istNow = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  const cutoffIst = new Date(
    Date.UTC(
      istNow.getUTCFullYear(),
      istNow.getUTCMonth(),
      istNow.getUTCDate(),
      15,
      15,
      0
    )
  );
  const cutoffUtcMs = cutoffIst.getTime() - 5.5 * 60 * 60 * 1000;
  const targetMs = nowMs + holdingMinutes * 60_000;
  // During market hours cap at 15:15 IST; after market close use standard expiry horizon
  const boundedMs =
    nowMs < cutoffUtcMs ? Math.min(targetMs, cutoffUtcMs) : targetMs;
  return new Date(Math.max(nowMs + 15 * 60_000, boundedMs)).toISOString();
}

/**
 * Computes strictly mutually exclusive Up / Down / Sideways probabilities summing to 100.0%.
 * Derived transparently from verified signal probabilities or closed-candle structure.
 */
function computeDirectionalProbabilities(
  direction: OpportunityDirection,
  strategySignal: IntradayTradeSignal | null | undefined,
  scanResult: ScanSignalDetectionResult,
  penaltiesCount: number
): {
  probUpPct: number;
  probDownPct: number;
  probSidewaysPct: number;
  calibrationStatus: "CALIBRATED" | "UNBACKTESTED" | "EXPERIMENTAL";
} {
  if (strategySignal) {
    const pT1 = clamp(strategySignal.probabilities.probTarget1BeforeSL, 10, 72);
    const pSL = clamp(strategySignal.probabilities.probSLBeforeTarget1, 10, 72);
    const pSide = clamp(round2(100 - pT1 - pSL), 8, 65);
    const normTotal = pT1 + pSL + pSide;
    const normT1 = round2((pT1 / normTotal) * 100);
    const normSL = round2((pSL / normTotal) * 100);
    const normSide = round2(100 - normT1 - normSL);

    const calibrationStatus =
      strategySignal.probabilities.calibrationStatus === "CALIBRATED"
        ? "CALIBRATED"
        : strategySignal.probabilities.calibrationStatus === "UNBACKTESTED"
          ? "UNBACKTESTED"
          : "EXPERIMENTAL";

    if (strategySignal.direction === "BUY") {
      return {
        probUpPct: normT1,
        probDownPct: normSL,
        probSidewaysPct: normSide,
        calibrationStatus,
      };
    }
    return {
      probUpPct: normSL,
      probDownPct: normT1,
      probSidewaysPct: normSide,
      calibrationStatus,
    };
  }

  // Fallback for developing WAIT/confirmed setups without a full strategy signal
  const edge = clamp((scanResult.compositeActivityScore - 45) * 0.32 - penaltiesCount * 3, 0, 18);
  let up = 34;
  let down = 34;
  let sideways = 32;

  if (direction === "BUY") {
    up = round2(clamp(38 + edge, 32, 60));
    sideways = round2(clamp(34 - edge * 0.5 + penaltiesCount * 2, 18, 48));
    down = round2(Math.max(10, 100 - up - sideways));
  } else if (direction === "SHORT") {
    down = round2(clamp(38 + edge, 32, 60));
    sideways = round2(clamp(34 - edge * 0.5 + penaltiesCount * 2, 18, 48));
    up = round2(Math.max(10, 100 - down - sideways));
  } else {
    sideways = round2(clamp(44 + penaltiesCount * 3, 36, 62));
    const rem = 100 - sideways;
    const bullBias = scanResult.dominantDirection === "BULLISH" ? 0.56 : scanResult.dominantDirection === "BEARISH" ? 0.44 : 0.5;
    up = round2(rem * bullBias);
    down = round2(100 - sideways - up);
  }

  // Guarantee exact 100.00 sum
  const drift = round2(100 - (up + down + sideways));
  sideways = round2(sideways + drift);

  return {
    probUpPct: up,
    probDownPct: down,
    probSidewaysPct: sideways,
    calibrationStatus: "UNBACKTESTED",
  };
}

/**
 * Evaluates a single candidate across all 20 Phase 2 ranking factors and 12 explicit penalties.
 */
export function evaluateTopOpportunityCandidate(
  candidate: TopOpportunityCandidateInput,
  marketContext: MarketContextSnapshot,
  nowMs = Date.now(),
  minQualificationScore = 58
): {
  qualified: boolean;
  opportunity: TopIntradayOpportunity | null;
  score: number;
  primaryBlocker: string | null;
} {
  const { candles, currentPrice, eligibility, scanResult, strategySignal } = candidate;
  const nowIso = new Date(nowMs).toISOString();
  const regimePolicy = marketContext.regimeAssessment?.regimePolicy;

  if (!candles || candles.length < 15 || !Number.isFinite(currentPrice) || currentPrice <= 0) {
    return {
      qualified: false,
      opportunity: null,
      score: 0,
      primaryBlocker: "Insufficient closed OHLCV candles or invalid price",
    };
  }

  const atr14 = strategySignal?.indicators?.atr14 ?? calculateTrueATR(candles, 14) ?? currentPrice * 0.006;
  const vwap = strategySignal?.indicators?.vwap ?? scanResult.metrics.vwap ?? calculateSessionVWAP(candles);
  const adxResult = calculateWilderADX(candles, 14);
  const adx14 = strategySignal?.indicators?.adx14 ?? adxResult?.adx ?? null;
  const rvol = strategySignal?.indicators?.todRvol ?? strategySignal?.indicators?.relativeVolume ?? scanResult.metrics.rvol ?? null;
  const atrPct = currentPrice > 0 ? (atr14 / currentPrice) * 100 : 0;

  // Determine direction: BUY / SHORT for confirmed or entry-ready setups; WAIT for developing setups
  let direction: OpportunityDirection = "WAIT";
  let tradeSideBias: "BUY" | "SHORT" = scanResult.dominantDirection === "BEARISH" ? "SHORT" : "BUY";

  if (strategySignal) {
    tradeSideBias = strategySignal.direction;
    if (
      strategySignal.stage === "ENTRY READY" ||
      strategySignal.stage === "CONFIRMED"
    ) {
      direction = strategySignal.direction;
    } else if (
      strategySignal.stage === "BREAKOUT DETECTED" ||
      strategySignal.stage === "SETUP FORMING"
    ) {
      direction = "WAIT";
    }
  } else if (scanResult.dominantDirection === "BULLISH" && scanResult.compositeActivityScore >= 68) {
    tradeSideBias = "BUY";
    direction = "WAIT";
  } else if (scanResult.dominantDirection === "BEARISH" && scanResult.compositeActivityScore >= 68) {
    tradeSideBias = "SHORT";
    direction = "WAIT";
  }

  // Structural levels (Entry Range, Stop-Loss, Target 1, Target 2, conditional Target 3)
  const trigger = strategySignal?.entryTrigger ?? round2(currentPrice);
  const bandHalf = Math.max(0.05, round2(Math.min(atr14 * 0.15, currentPrice * 0.0025)));
  const entryRange = {
    low: round2(Math.max(0.05, trigger - bandHalf)),
    high: round2(trigger + bandHalf),
    trigger: round2(trigger),
  };

  let stopLoss: number;
  let target1: number;
  let target2: number;
  if (strategySignal) {
    stopLoss = round2(strategySignal.stopLoss);
    target1 = round2(strategySignal.target1);
    target2 = round2(strategySignal.target2);
  } else if (tradeSideBias === "BUY") {
    const riskUnit = Math.max(atr14 * 1.1, currentPrice * 0.005);
    stopLoss = round2(Math.max(0.05, trigger - riskUnit));
    target1 = round2(trigger + riskUnit * 1.75);
    target2 = round2(trigger + riskUnit * 2.6);
  } else {
    const riskUnit = Math.max(atr14 * 1.1, currentPrice * 0.005);
    stopLoss = round2(trigger + riskUnit);
    target1 = round2(Math.max(0.05, trigger - riskUnit * 1.75));
    target2 = round2(Math.max(0.05, trigger - riskUnit * 2.6));
  }

  const riskDist = Math.abs(trigger - stopLoss);
  const rewardT1 = Math.abs(target1 - trigger);
  const rewardT2 = Math.abs(target2 - trigger);
  const riskRewardRatio = riskDist > 0 ? round2(rewardT1 / riskDist) : 0;
  const riskRewardT2 = riskDist > 0 ? round2(rewardT2 / riskDist) : 0;

  // Target 3 only when strong directional trend (ADX >= 24 or high momentum) supports an extended runner
  const allowTarget3 =
    riskDist > 0 &&
    riskRewardT2 >= 2.2 &&
    ((adx14 !== null && adx14 >= 24) || scanResult.compositeActivityScore >= 72);
  const target3 = allowTarget3
    ? round2(
        tradeSideBias === "BUY"
          ? trigger + riskDist * 3.4
          : Math.max(0.05, trigger - riskDist * 3.4)
      )
    : null;

  const expectedPoints = round2(tradeSideBias === "BUY" ? target1 - trigger : trigger - target1);
  const expectedPct = trigger > 0 ? round2((expectedPoints / trigger) * 100) : 0;

  // Preliminary penalty flags (needed for probability uncertainty & scoring)
  const penalties: RankingPenaltyItem[] = [];
  const addPenalty = (
    code: RankingPenaltyCode,
    label: string,
    deduction: number,
    detail: string,
    blocking = false
  ) => {
    if (!penalties.some((p) => p.code === code)) {
      penalties.push({ code, label, deduction, detail, blocking });
    }
  };

  // --- 12 EXPLICIT PHASE 2 PENALTIES ---
  // 1. Stale data
  if (candidate.isStale || !eligibility.eligible && eligibility.reasons.some((r) => r.code === "STALE_FEED")) {
    addPenalty(
      "STALE_DATA",
      "Stale Data",
      35,
      "Feed exceeded intraday freshness window — blocked from Top Opportunities.",
      true
    );
  }

  // 2. Missing candles
  const missingCount = candidate.missingCandleCount ?? 0;
  if (missingCount >= 6) {
    addPenalty(
      "MISSING_CANDLES",
      "Missing Candles",
      24,
      `${missingCount} missing intraday bars impair VWAP/ATR/EMA continuity.`,
      true
    );
  } else if (missingCount >= 2) {
    addPenalty(
      "MISSING_CANDLES",
      "Minor Candle Gaps",
      8,
      `${missingCount} missing bars detected in intraday candle sequence.`,
      false
    );
  }

  // 3. Low liquidity
  if (!eligibility.eligible && eligibility.reasons.some((r) => r.code === "ILLIQUID_LOW_VOLUME" || r.code === "LOW_TURNOVER")) {
    addPenalty(
      "LOW_LIQUIDITY",
      "Low Liquidity",
      28,
      "Volume or session rupee turnover is below institutional intraday liquidity floor.",
      true
    );
  } else if (eligibility.liquidityScore < 45) {
    addPenalty(
      "LOW_LIQUIDITY",
      "Thin Liquidity",
      10,
      `Liquidity score ${eligibility.liquidityScore}/100 increases slippage risk.`,
      false
    );
  }

  // 4. Unconfirmed breakouts
  if (
    strategySignal &&
    (strategySignal.stage === "SETUP FORMING" || strategySignal.stage === "BREAKOUT DETECTED")
  ) {
    addPenalty(
      "UNCONFIRMED_BREAKOUT",
      "Unconfirmed Breakout",
      10,
      `Signal is currently at stage ${strategySignal.stage} (awaiting full confirmation close).`,
      false
    );
  } else if (!strategySignal) {
    addPenalty(
      "UNCONFIRMED_BREAKOUT",
      "No Confirmed Strategy Trigger",
      14,
      "Active scan conditions detected, but no 7-strategy setup has reached CONFIRMED/ENTRY READY.",
      false
    );
  } else if (strategySignal.stage === "INVALIDATED / EXPIRED") {
    addPenalty(
      "UNCONFIRMED_BREAKOUT",
      "Invalidated / Expired Setup",
      40,
      "Trade setup was invalidated or expired.",
      true
    );
  }

  // 5. Conflicting technical signals
  const bullSigs = scanResult.signals.filter((s) => s.direction === "BULLISH").length;
  const bearSigs = scanResult.signals.filter((s) => s.direction === "BEARISH").length;
  const hasDirConflict =
    (tradeSideBias === "BUY" && bearSigs >= bullSigs && bearSigs >= 2) ||
    (tradeSideBias === "SHORT" && bullSigs >= bearSigs && bullSigs >= 2) ||
    (vwap !== null &&
      ((tradeSideBias === "BUY" && currentPrice < vwap * 0.996) ||
        (tradeSideBias === "SHORT" && currentPrice > vwap * 1.004)));
  if (hasDirConflict) {
    addPenalty(
      "CONFLICTING_SIGNALS",
      "Conflicting Technical Signals",
      12,
      "Mixed intraday directional signals or price misaligned against session VWAP.",
      false
    );
  }

  // 6. Weak risk/reward (respects Phase 12 regime R:R floor)
  const effectiveMinRR = Math.max(1.5, regimePolicy?.minRiskRewardOverride ?? 1.5);
  if (riskRewardRatio < effectiveMinRR) {
    addPenalty(
      "WEAK_RISK_REWARD",
      "Weak Risk/Reward",
      22,
      `T1 Risk/Reward (${riskRewardRatio.toFixed(2)}R) is below ${effectiveMinRR.toFixed(2)}R minimum (${regimePolicy ? `${regimePolicy.label} regime` : "standard floor"}).`,
      true
    );
  }

  // 7. Excessive volatility
  if (atrPct > 3.5 || (marketContext.vixLevel !== null && marketContext.vixLevel >= 25)) {
    addPenalty(
      "EXCESSIVE_VOLATILITY",
      "Excessive Volatility",
      12,
      `Elevated intraday volatility (5m ATR ${atrPct.toFixed(2)}%${marketContext.vixLevel ? `, VIX ${marketContext.vixLevel.toFixed(1)}` : ""}).`,
      false
    );
  }

  // 8. Poor stop placement
  const stopInAtr = atr14 > 0 ? riskDist / atr14 : 1;
  if (stopInAtr < 0.35 || stopInAtr > 2.8) {
    addPenalty(
      "POOR_STOP_PLACEMENT",
      "Poor Stop Placement",
      11,
      stopInAtr < 0.35
        ? `Stop-loss (${stopInAtr.toFixed(2)}x ATR) is tighter than normal 5m noise.`
        : `Stop-loss (${stopInAtr.toFixed(2)}x ATR) is overly wide relative to intraday ATR.`,
      false
    );
  }

  // 9. News uncertainty
  const topNews = candidate.newsItems?.[0] ?? null;
  const eventRiskHigh =
    marketContext.eventCalendar?.riskLevel === "HIGH_EVENT_RISK" ||
    marketContext.eventCalendar?.riskLevel === "EXPIRY_VOLATILITY";
  const opposingNews =
    topNews &&
    ((tradeSideBias === "BUY" && topNews.expectedDirection === "BEARISH") ||
      (tradeSideBias === "SHORT" && topNews.expectedDirection === "BULLISH"));
  if (opposingNews || eventRiskHigh) {
    addPenalty(
      "NEWS_UNCERTAINTY",
      "News / Event Uncertainty",
      opposingNews ? 14 : 7,
      opposingNews
        ? `Active ${topNews?.priority} headline conflicts with ${tradeSideBias} bias.`
        : `High macro event risk (${marketContext.eventCalendar?.summary ?? "RBI / Expiry window"}).`,
      false
    );
  }

  // 10. False breakouts
  const falseBreakoutSig = scanResult.signals.find((s) => s.code === "FAILED_BREAKOUT");
  if (
    falseBreakoutSig &&
    ((tradeSideBias === "BUY" && falseBreakoutSig.direction === "BEARISH") ||
      (tradeSideBias === "SHORT" && falseBreakoutSig.direction === "BULLISH"))
  ) {
    addPenalty(
      "FALSE_BREAKOUT",
      "False Breakout Detected",
      16,
      falseBreakoutSig.evidence,
      false
    );
  }

  // Compute mutually exclusive probabilities
  const probs = computeDirectionalProbabilities(
    direction,
    strategySignal,
    scanResult,
    penalties.length
  );

  // 11. High uncertainty
  const probSpread = Math.abs(probs.probUpPct - probs.probDownPct);
  if (probs.probSidewaysPct >= 42 || probSpread < 8) {
    addPenalty(
      "HIGH_UNCERTAINTY",
      "High Directional Uncertainty",
      9,
      `Elevated sideways/indecision probability (${probs.probSidewaysPct.toFixed(1)}% sideways, ${probSpread.toFixed(1)}% directional spread).`,
      false
    );
  }

  // 12. Low historical reliability
  const sampleSize = candidate.historicalSampleSize ?? strategySignal?.sampleSize ?? 0;
  const histWinRate = candidate.historicalWinRate ?? null;
  if (sampleSize < 10) {
    addPenalty(
      "LOW_HISTORICAL_RELIABILITY",
      "Unbacktested / Low Sample Size",
      4,
      `Historical resolved sample size N=${sampleSize} (labeled ${probs.calibrationStatus}).`,
      false
    );
  } else if (histWinRate !== null && histWinRate < 0.42) {
    addPenalty(
      "LOW_HISTORICAL_RELIABILITY",
      "Weak Historical Win Rate",
      12,
      `Historical win rate ${(histWinRate * 100).toFixed(1)}% over N=${sampleSize} trades.`,
      false
    );
  }

  // --- 20-FACTOR RANKING SCORE (MAX RAW = 100 POINTS) ---
  const factors: RankingFactorScore[] = [];
  const pushFactor = (id: string, label: string, points: number, maxPoints: number, detail: string) => {
    factors.push({
      id,
      label,
      points: round2(clamp(points, 0, maxPoints)),
      maxPoints,
      detail,
    });
  };

  // 1. Technical setup quality (max 10)
  const techBase = strategySignal ? strategySignal.setupScore : scanResult.compositeActivityScore;
  pushFactor("tech_setup", "Technical Setup Quality", (techBase / 100) * 10, 10, `Setup confluence ${techBase}/100`);

  // 2. Pattern reliability (max 7)
  const patternPts =
    strategySignal?.stage === "ENTRY READY"
      ? 7
      : strategySignal?.stage === "CONFIRMED"
        ? 5.8
        : strategySignal?.stage === "BREAKOUT DETECTED"
          ? 4.2
          : Math.min(4.0, scanResult.signals.length * 1.1);
  pushFactor(
    "pattern_reliability",
    "Pattern Reliability",
    patternPts,
    7,
    strategySignal ? `${strategySignal.strategyName} (${strategySignal.stage})` : `${scanResult.signals.length} scan conditions`
  );

  // 3. Directional probability (max 8)
  const dirProb = tradeSideBias === "BUY" ? probs.probUpPct : probs.probDownPct;
  pushFactor(
    "directional_prob",
    "Directional Probability",
    clamp(((dirProb - 30) / 35) * 8, 0, 8),
    8,
    `${tradeSideBias === "BUY" ? "Up" : "Down"} probability ${dirProb.toFixed(1)}% (${probs.calibrationStatus})`
  );

  // 4. Volume confirmation (max 6)
  const hasVolSig = scanResult.signals.some(
    (s) => s.code === "UNUSUAL_VOLUME" || s.code === "VOLUME_EXPANSION"
  );
  pushFactor(
    "volume_confirm",
    "Volume Confirmation",
    hasVolSig ? 6 : rvol !== null && rvol >= 1.15 ? 4.2 : 1.8,
    6,
    rvol !== null ? `Relative volume ${rvol.toFixed(2)}x` : "Volume confirmation limited"
  );

  // 5. Relative volume (max 5)
  const rvolPts = rvol !== null ? clamp((rvol / 2.2) * 5, 0.5, 5) : 1.5;
  pushFactor("rvol", "Relative Volume", rvolPts, 5, rvol !== null ? `${rvol.toFixed(2)}x average` : "Unavailable");

  // 6. Price momentum (max 5)
  const hasMom = scanResult.signals.some(
    (s) => s.code === "MOMENTUM_BULLISH" || s.code === "MOMENTUM_BEARISH" || s.code === "TREND_CONTINUATION"
  );
  pushFactor(
    "momentum",
    "Price Momentum",
    hasMom ? 5 : adx14 !== null && adx14 >= 20 ? 3.5 : 1.8,
    5,
    adx14 !== null ? `ADX(14) ${adx14.toFixed(1)}` : "Momentum measured from closed bars"
  );

  // 7. Relative strength / weakness (max 6)
  const vsNifty = scanResult.metrics.vsNiftyPct;
  const rsAligned =
    vsNifty !== null &&
    ((tradeSideBias === "BUY" && vsNifty > 0.3) || (tradeSideBias === "SHORT" && vsNifty < -0.3));
  pushFactor(
    "rs_rw",
    "Relative Strength vs Nifty",
    rsAligned ? clamp(3 + Math.abs(vsNifty!) * 1.5, 3, 6) : 1.5,
    6,
    vsNifty !== null ? `${vsNifty >= 0 ? "+" : ""}${vsNifty.toFixed(2)}% vs Nifty 50` : "Nifty comparison unavailable"
  );

  // 8. Market alignment (max 5)
  const mktAligned =
    (tradeSideBias === "BUY" && marketContext.niftyChangePct >= -0.25) ||
    (tradeSideBias === "SHORT" && marketContext.niftyChangePct <= 0.25);
  pushFactor(
    "market_align",
    "Market Alignment",
    mktAligned ? 5 : 1.5,
    5,
    `Nifty ${marketContext.niftyChangePct >= 0 ? "+" : ""}${marketContext.niftyChangePct.toFixed(2)}% (${marketContext.regime})`
  );

  // 9. Sector alignment (max 5)
  const sectorChg = marketContext.sectorPerformanceMap?.[candidate.sector] ?? null;
  const sectorAligned =
    sectorChg !== null &&
    ((tradeSideBias === "BUY" && sectorChg >= 0.15) || (tradeSideBias === "SHORT" && sectorChg <= -0.15));
  pushFactor(
    "sector_align",
    "Sector Alignment",
    sectorAligned ? 5 : sectorChg !== null ? 2.2 : 2.5,
    5,
    sectorChg !== null
      ? `${candidate.sector} ${sectorChg >= 0 ? "+" : ""}${sectorChg.toFixed(2)}%`
      : `${candidate.sector} neutral`
  );

  // 10. News catalyst (max 4)
  const alignedNews =
    topNews &&
    ((tradeSideBias === "BUY" && topNews.expectedDirection === "BULLISH") ||
      (tradeSideBias === "SHORT" && topNews.expectedDirection === "BEARISH"));
  pushFactor(
    "news_catalyst",
    "News Catalyst",
    alignedNews ? 4 : topNews ? 2 : 1.8,
    4,
    topNews ? `[${topNews.priority}] ${topNews.headline.slice(0, 64)}` : "Technical-driven (no material news)"
  );

  // 11. Catalyst materiality (max 3)
  pushFactor(
    "catalyst_materiality",
    "Catalyst Materiality",
    alignedNews && topNews ? clamp((topNews.materialityScore / 10) * 3, 1, 3) : 1.2,
    3,
    topNews ? `Materiality ${topNews.materialityScore}/10 (${topNews.pricedInStatus})` : "Baseline technical weight"
  );

  // 12. Liquidity (max 5)
  pushFactor(
    "liquidity",
    "Liquidity",
    (eligibility.liquidityScore / 100) * 5,
    5,
    `Liquidity score ${eligibility.liquidityScore}/100`
  );

  // 13. Risk/reward (max 7)
  pushFactor(
    "risk_reward",
    "Risk / Reward",
    riskRewardRatio >= 1.5 ? clamp(4 + (riskRewardRatio - 1.5) * 2.5, 4, 7) : 1,
    7,
    `${riskRewardRatio.toFixed(2)}R to T1 · ${riskRewardT2.toFixed(2)}R to T2`
  );

  // 14. Entry quality (max 4)
  const distFromTriggerAtr = atr14 > 0 ? Math.abs(currentPrice - trigger) / atr14 : 0;
  pushFactor(
    "entry_quality",
    "Entry Quality",
    distFromTriggerAtr <= 0.5 ? 4 : distFromTriggerAtr <= 1.0 ? 2.8 : 1.2,
    4,
    `Price within ${distFromTriggerAtr.toFixed(2)}x ATR of entry trigger`
  );

  // 15. Stop-loss distance (max 4)
  const cleanStop = stopInAtr >= 0.45 && stopInAtr <= 2.2;
  pushFactor(
    "stop_distance",
    "Stop-Loss Distance",
    cleanStop ? 4 : 1.5,
    4,
    `Stop distance ${stopInAtr.toFixed(2)}x ATR(14)`
  );

  // 16. Historical performance (max 4)
  const histPts =
    sampleSize >= 10 && histWinRate !== null
      ? clamp(histWinRate * 4, 0.8, 4)
      : 2.0;
  pushFactor(
    "historical_perf",
    "Historical Performance",
    histPts,
    4,
    sampleSize >= 10 && histWinRate !== null
      ? `${(histWinRate * 100).toFixed(1)}% over N=${sampleSize}`
      : `UNBACKTESTED (N=${sampleSize})`
  );

  // 17. Time of day (max 3)
  const istMins = getIstMinutesOfDay(nowMs);
  const primeSession = (istMins >= 9 * 60 + 20 && istMins <= 11 * 60 + 30) || (istMins >= 13 * 60 + 30 && istMins <= 14 * 60 + 45);
  const cutoffWindow = istMins >= 14 * 60 + 55 && istMins <= 15 * 60 + 30;
  pushFactor(
    "time_of_day",
    "Time of Day",
    cutoffWindow ? 0.5 : primeSession ? 3 : 2.1,
    3,
    cutoffWindow ? "Near 15:00 IST intraday cutoff" : primeSession ? "Prime NSE intraday liquidity window" : "Standard / post-market verified window"
  );

  // 18. Data quality (max 4)
  const dqPts = candidate.isStale ? 0 : candidate.isDelayed ? 2.8 : 4;
  pushFactor(
    "data_quality",
    "Data Quality",
    dqPts,
    4,
    candidate.isStale ? "Stale feed" : candidate.isDelayed ? "Delayed verified feed" : "Verified closed intraday OHLCV"
  );

  // 19. AI / Multi-layer agreement (max 3)
  const alignedSignals = scanResult.signals.filter(
    (s) => (tradeSideBias === "BUY" ? s.direction === "BULLISH" : s.direction === "BEARISH")
  ).length;
  pushFactor(
    "ai_agreement",
    "Multi-Layer Agreement",
    clamp(alignedSignals * 0.9 + (strategySignal ? 1.0 : 0), 0.5, 3),
    3,
    `${alignedSignals} directional scan conditions aligned${strategySignal ? " + 7-strategy engine" : ""}`
  );

  // 20. Model calibration (max 2)
  pushFactor(
    "model_calibration",
    "Model Calibration",
    probs.calibrationStatus === "CALIBRATED" ? 2 : 1.0,
    2,
    `Status: ${probs.calibrationStatus}`
  );

  // Phase 12: Apply regime policy setup weighting & probability damping
  const isBreakoutSetup = Boolean(
    strategySignal?.strategyId?.includes("ORB") ||
      strategySignal?.strategyId?.includes("BREAKOUT") ||
      strategySignal?.strategyId?.includes("PDH") ||
      scanResult.signals.some((s) => s.code.includes("BREAKOUT"))
  );
  const setupWeightMult = regimePolicy
    ? isBreakoutSetup
      ? regimePolicy.breakoutWeightMultiplier
      : regimePolicy.meanReversionWeightMultiplier
    : 1.0;

  const rawFactorScore = round2(factors.reduce((sum, f) => sum + f.points, 0));
  const regimeWeightedRaw = round2(rawFactorScore * setupWeightMult);
  const totalPenalty = round2(penalties.reduce((sum, p) => sum + p.deduction, 0));
  const finalScore = clamp(Math.round(regimeWeightedRaw - totalPenalty), 0, 100);

  // Phase 12: Damp directional edge toward sideways when regime is uncertain / high-vol / choppy
  const damping = regimePolicy?.probabilityDamping ?? 1.0;
  let adjUp = probs.probUpPct;
  let adjDown = probs.probDownPct;
  let adjSide = probs.probSidewaysPct;
  if (damping < 1.0) {
    const excessUp = Math.max(0, adjUp - 33.3);
    const excessDown = Math.max(0, adjDown - 33.3);
    adjUp = round2(adjUp - excessUp * (1 - damping));
    adjDown = round2(adjDown - excessDown * (1 - damping));
    adjSide = round2(100 - adjUp - adjDown);
  }

  // Phase 13: Expected Value (R) & 4-dimension Trade Quality distinction
  const activeDirProb = tradeSideBias === "BUY" ? adjUp : adjDown;
  const expectedValueR = round2((activeDirProb / 100) * riskRewardRatio - (1 - activeDirProb / 100) * 1.0);
  const isHighDirectionalProbability = activeDirProb >= 58;
  const isHighExpectedValue = expectedValueR >= 0.18;
  const isLowRiskTrade = atrPct <= 2.2 && eligibility.liquidityScore >= 60 && stopInAtr <= 1.8;

  const blockingPenalty = penalties.find((p) => p.blocking);
  const qualified =
    !blockingPenalty &&
    eligibility.eligible &&
    finalScore >= minQualificationScore &&
    riskRewardRatio >= effectiveMinRR;

  if (!qualified) {
    const primaryBlocker =
      blockingPenalty?.detail ??
      (finalScore < minQualificationScore
        ? `Ranked score ${finalScore}/100 below ${minQualificationScore} high-quality threshold`
        : "Failed Phase 2 opportunity quality gate");
    return {
      qualified: false,
      opportunity: null,
      score: finalScore,
      primaryBlocker,
    };
  }

  // Build supporting & opposing evidence arrays
  const reasonsSupporting: string[] = [];
  if (strategySignal) {
    reasonsSupporting.push(...strategySignal.supportingEvidence.slice(0, 3));
  }
  for (const s of scanResult.signals.slice(0, 3)) {
    const text = `${s.label}: ${s.evidence}`;
    if (!reasonsSupporting.some((r) => r.includes(s.label))) {
      reasonsSupporting.push(text);
    }
  }
  if (alignedNews && topNews) {
    reasonsSupporting.push(`Verified Catalyst [${topNews.priority}]: ${topNews.headline}`);
  }
  if (reasonsSupporting.length === 0) {
    reasonsSupporting.push(`Validated ${tradeSideBias} structure with ${riskRewardRatio.toFixed(2)}R risk/reward.`);
  }

  const reasonsAgainst: string[] = [];
  if (strategySignal && strategySignal.opposingFactors.length > 0) {
    reasonsAgainst.push(...strategySignal.opposingFactors.slice(0, 3));
  }
  for (const p of penalties) {
    if (!reasonsAgainst.some((r) => r.includes(p.label))) {
      reasonsAgainst.push(`${p.label} (-${p.deduction}): ${p.detail}`);
    }
  }
  if (reasonsAgainst.length === 0) {
    reasonsAgainst.push("Standard intraday reversal and slippage risk around key levels.");
  }

  // Format human-readable context fields
  const vwapDeltaPct = vwap && vwap > 0 ? ((currentPrice - vwap) / vwap) * 100 : null;
  const vwapPosition =
    vwap !== null && vwapDeltaPct !== null
      ? `${vwapDeltaPct >= 0 ? "Above" : "Below"} VWAP (${vwapDeltaPct >= 0 ? "+" : ""}${vwapDeltaPct.toFixed(2)}% · ₹${vwap.toFixed(2)})`
      : "VWAP unavailable";

  const volumeConfirmation =
    rvol !== null
      ? `${rvol >= 1.5 ? "Confirmed" : rvol >= 1.05 ? "Moderate" : "Light"} (${rvol.toFixed(2)}x RVOL${
          eligibility.sessionTurnoverInr
            ? ` · ₹${(eligibility.sessionTurnoverInr / 1_00_00_000).toFixed(1)} Cr turnover`
            : ""
        })`
      : "Volume baseline unavailable";

  const detectedPattern = strategySignal
    ? `${strategySignal.strategyName}${scanResult.signals[0] ? ` + ${scanResult.signals[0].label}` : ""}`
    : scanResult.signals.slice(0, 2).map((s) => s.label).join(" + ") || "Intraday Price-Volume Structure";

  const technicalSetup = strategySignal
    ? `${strategySignal.stage} ${strategySignal.direction} via ${strategySignal.strategyName} · ${strategySignal.confirmationCondition}`
    : `${direction} watch on ${detectedPattern} (trigger ₹${entryRange.trigger.toFixed(2)})`;

  const marketAndSectorContext = `Nifty ${marketContext.niftyChangePct >= 0 ? "+" : ""}${marketContext.niftyChangePct.toFixed(2)}% (${marketContext.regime})${
    sectorChg !== null
      ? ` · ${candidate.sector} ${sectorChg >= 0 ? "+" : ""}${sectorChg.toFixed(2)}%`
      : ` · ${candidate.sector}`
  }`;

  const dataFreshness = {
    status: candidate.isStale
      ? ("STALE" as const)
      : candidate.isDelayed
        ? ("DELAYED" as const)
        : ("FRESH" as const),
    label: candidate.isStale
      ? "Stale feed"
      : candidate.isDelayed
        ? "Delayed verified OHLCV (~1–3m)"
        : "Fresh verified closed OHLCV",
    delayMs: candidate.delayMs ?? null,
    lastCandleAt: candidate.lastCandleAt ?? null,
  };

  const confidenceScore = clamp(
    Math.round(finalScore * 0.72 + (eligibility.dataQualityScore * 0.18) + (strategySignal?.executable ? 10 : 0)),
    25,
    92
  );

  const sampleLabel: TopIntradayOpportunity["sampleLabel"] =
    probs.calibrationStatus === "CALIBRATED" && sampleSize >= 30
      ? "CALIBRATED"
      : sampleSize > 0 && sampleSize < 30
        ? "SAMPLE TOO SMALL"
        : "UNBACKTESTED";

  const isHighQualityTrade = qualified && riskRewardRatio >= effectiveMinRR && expectedValueR > 0;
  const tradeQualitySummary = isHighQualityTrade
    ? `${isHighExpectedValue ? "High-EV" : "Positive-EV"} (+${expectedValueR.toFixed(2)}R) · ${isLowRiskTrade ? "Low-Risk" : "Controlled-Risk"} · ${riskRewardRatio.toFixed(2)}R`
    : isHighDirectionalProbability
      ? `High prob (${activeDirProb.toFixed(0)}%) but weak EV (${expectedValueR.toFixed(2)}R) — use caution`
      : `Developing quality (${expectedValueR.toFixed(2)}R EV)`;

  const appliedRegime = regimePolicy?.label ?? marketContext.regime;
  const regimeAdjustmentNote = regimePolicy
    ? `${regimePolicy.label}: ${isBreakoutSetup ? `breakout x${regimePolicy.breakoutWeightMultiplier.toFixed(2)}` : `mean-rev x${regimePolicy.meanReversionWeightMultiplier.toFixed(2)}`}, min ${regimePolicy.minRiskRewardOverride.toFixed(2)}R, stop ATR x${regimePolicy.stopLossAtrMultiplier.toFixed(2)}`
    : "Standard regime baseline";

  const opportunity: TopIntradayOpportunity = {
    id: `top-opp-${candidate.symbol.toUpperCase()}-${nowMs}`,
    rank: 0, // Assigned after sorting
    stockName: candidate.stockName,
    symbol: candidate.symbol.toUpperCase(),
    sector: candidate.sector,
    currentPrice: round2(currentPrice),
    direction,
    probUpPct: adjUp,
    probDownPct: adjDown,
    probSidewaysPct: adjSide,
    calibrationStatus: probs.calibrationStatus,
    sampleSize,
    sampleLabel,
    tradeQuality: {
      expectedValueR,
      isHighDirectionalProbability,
      isHighQualityTrade,
      isHighExpectedValue,
      isLowRiskTrade,
      summary: tradeQualitySummary,
    },
    appliedRegime,
    regimeAdjustmentNote,
    overallSetupScore: finalScore,
    confidenceScore,
    riskRewardRatio,
    riskRewardT2,
    expectedMovement: {
      points: expectedPoints,
      pct: expectedPct,
      label: `${expectedPoints >= 0 ? "+" : ""}${expectedPct.toFixed(2)}% (${expectedPoints >= 0 ? "+" : ""}₹${expectedPoints.toFixed(2)} to T1)`,
    },
    expectedTimeHorizon:
      strategySignal?.estimatedHoldingPeriod ?? "30–120 mins (intraday)",
    entryRange,
    stopLoss,
    target1,
    target2,
    target3,
    technicalSetup,
    detectedPattern,
    catalystNews: topNews
      ? `[${topNews.priority}] ${topNews.headline} (${topNews.pricedInStatus})`
      : "No material company-specific news verified",
    volumeConfirmation,
    vwapPosition,
    marketAndSectorContext,
    dataFreshness,
    predictionTimestamp: nowIso,
    setupExpiry: strategySignal?.expiryTimestamp ?? computeSetupExpiryIso(nowMs, 90),
    reasonsSupporting: reasonsSupporting.slice(0, 5),
    reasonsAgainst: reasonsAgainst.slice(0, 5),
    signalStage: strategySignal?.stage ?? "WAIT_CONFIRMATION",
    executable: Boolean(strategySignal?.executable),
    rankingBreakdown: {
      rawFactorScore: regimeWeightedRaw,
      totalPenalty,
      finalScore,
      factors,
      penalties,
    },
    sourceSignal: strategySignal ?? undefined,
  };

  return {
    qualified: true,
    opportunity,
    score: finalScore,
    primaryBlocker: null,
  };
}

/**
 * Selects the dynamic Top 6–7 (max 7) highest-ranked validated intraday opportunities.
 * NEVER pads or manufactures setups when fewer than 6–7 (or zero) qualify.
 */
export function buildTopIntradayOpportunities(
  candidates: TopOpportunityCandidateInput[],
  marketContext: MarketContextSnapshot,
  options: {
    nowMs?: number;
    maxSlots?: number;
    minQualificationScore?: number;
  } = {}
): TopOpportunitiesOutput {
  const nowMs = options.nowMs ?? Date.now();
  const maxSlots = Math.max(1, Math.min(TOP_OPPORTUNITIES_MAX, options.maxSlots ?? TOP_OPPORTUNITIES_MAX));
  const minQualificationScore = options.minQualificationScore ?? 58;

  const qualifiedList: TopIntradayOpportunity[] = [];
  const emergingSetups: TopOpportunitiesOutput["emergingSetups"] = [];
  const disqualifiedSummary: TopOpportunitiesOutput["disqualifiedSummary"] = [];

  for (const cand of candidates) {
    const res = evaluateTopOpportunityCandidate(
      cand,
      marketContext,
      nowMs,
      minQualificationScore
    );
    if (res.qualified && res.opportunity) {
      qualifiedList.push(res.opportunity);
      if (res.opportunity.direction === "WAIT") {
        emergingSetups.push({
          symbol: res.opportunity.symbol,
          stockName: res.opportunity.stockName,
          sector: res.opportunity.sector,
          currentPrice: res.opportunity.currentPrice,
          bias: res.opportunity.probUpPct >= res.opportunity.probDownPct ? "BUY" : "SHORT",
          stage: String(res.opportunity.signalStage),
          pattern: res.opportunity.detectedPattern,
          triggerLevel: res.opportunity.entryRange.trigger,
          invalidationLevel: res.opportunity.stopLoss,
          score: res.opportunity.overallSetupScore,
          note: "Developing setup — wait for confirmed candle close & volume expansion.",
        });
      }
    } else {
      // Surface developing setups that are eligible and forming (score >= 42) in Emerging Setups
      if (
        cand.eligibility.eligible &&
        !cand.isStale &&
        res.score >= 42 &&
        (cand.strategySignal?.stage === "SETUP FORMING" ||
          cand.strategySignal?.stage === "BREAKOUT DETECTED" ||
          cand.scanResult.signals.length >= 2)
      ) {
        const bias: "BUY" | "SHORT" | "NEUTRAL" =
          cand.strategySignal?.direction ??
          (cand.scanResult.dominantDirection === "BULLISH"
            ? "BUY"
            : cand.scanResult.dominantDirection === "BEARISH"
              ? "SHORT"
              : "NEUTRAL");
        const atrEst = Math.max(0.5, cand.currentPrice * 0.008);
        emergingSetups.push({
          symbol: cand.symbol.toUpperCase(),
          stockName: cand.stockName,
          sector: cand.sector,
          currentPrice: round2(cand.currentPrice),
          bias,
          stage: cand.strategySignal?.stage ?? "DEVELOPING",
          pattern:
            cand.strategySignal?.strategyName ??
            cand.scanResult.signals.slice(0, 2).map((s) => s.label).join(" + "),
          triggerLevel: round2(cand.strategySignal?.entryTrigger ?? cand.currentPrice),
          invalidationLevel: round2(
            cand.strategySignal?.stopLoss ??
              (bias === "SHORT" ? cand.currentPrice + atrEst : Math.max(0.05, cand.currentPrice - atrEst))
          ),
          score: res.score,
          note: res.primaryBlocker ?? "Forming pattern — awaiting confirmation close.",
        });
      }
      disqualifiedSummary.push({
        symbol: cand.symbol.toUpperCase(),
        stockName: cand.stockName,
        score: res.score,
        primaryBlocker: res.primaryBlocker ?? "Below qualification threshold",
      });
    }
  }

  // Sort: Executable BUY/SHORT first, then highest overallSetupScore, then highest R:R
  qualifiedList.sort((a, b) => {
    if (a.executable !== b.executable) return a.executable ? -1 : 1;
    if (a.direction !== "WAIT" && b.direction === "WAIT") return -1;
    if (a.direction === "WAIT" && b.direction !== "WAIT") return 1;
    if (b.overallSetupScore !== a.overallSetupScore) {
      return b.overallSetupScore - a.overallSetupScore;
    }
    return b.riskRewardRatio - a.riskRewardRatio;
  });

  const selected = qualifiedList.slice(0, maxSlots).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));

  emergingSetups.sort((a, b) => b.score - a.score);
  disqualifiedSummary.sort((a, b) => b.score - a.score);

  const policy = marketContext.regimeAssessment?.regimePolicy;

  return {
    generatedAt: new Date(nowMs).toISOString(),
    maxSlots,
    qualifiedCount: selected.length,
    evaluatedCount: candidates.length,
    hasOpportunities: selected.length > 0,
    emptyMessage: selected.length === 0 ? TOP_OPPORTUNITIES_EMPTY_MESSAGE : null,
    opportunities: selected,
    emergingSetups: emergingSetups.slice(0, 8),
    disqualifiedSummary: disqualifiedSummary.slice(0, 12),
    marketRegime: marketContext.regimeAssessment?.regime ?? marketContext.regime,
    intradayRegime: policy?.label ?? marketContext.regimeAssessment?.intradayRegime ?? marketContext.regime,
    regimePolicySummary: policy?.summary ?? marketContext.regimeAssessment?.strategyGuidance ?? "Standard market regime.",
  };
}

export type { DetectedScanSignal };
