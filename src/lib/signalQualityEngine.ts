/**
 * Phase 4: Signal Quality & Trade Rejection Engine
 *
 * Pure deterministic, zero-look-ahead quantitative modules for Indian equities (NSE/BSE):
 * 1. Time-of-Day Relative Volume (TOD-RVOL): compares closed bar volume against prior sessions
 *    at the exact same IST HH:MM slot (explicitly labeled TIME_OF_DAY vs ROLLING_FALLBACK vs UNAVAILABLE).
 * 2. Nifty 50 & Sector Relative Strength (RS): stock excess return vs Nifty & sector benchmark.
 * 3. Multi-Factor Regime Engine: India VIX + NSE Exchange Breadth + Nifty 50 Wilder ADX(14)/EMA.
 * 4. Indian Market Event Calendar: NSE Weekly/Monthly F&O Expiry, RBI MPC windows, and
 *    verified headline-based corporate results/earnings flags (never fabricated).
 * 5. Optional F&O OI Context: strictly reports "unavailable" when live OI feed is missing
 *    (NEVER estimates or synthesizes PCR, Max Pain, or OI changes).
 * 6. Setup Quality Score (0–100, Grade A–F): strictly separate from Outcome Probabilities.
 * 7. Trade Rejection Engine ("Why no trade?"): ordered hard gates defaulting to NO TRADE
 *    unless every gate passes.
 */

import {
  type OHLCVCandle,
  calculateTrueATR,
  calculateEMA,
  calculateOpeningRange,
  calculateRelativeVolume,
  calculateSessionVWAP,
  calculateWilderADX,
  getIstDateKey,
} from "./indicators";
import type { PositionSizingResult } from "./riskEngine";

export type TodRvolBasis = "TIME_OF_DAY" | "ROLLING_FALLBACK" | "UNAVAILABLE";

export interface TimeOfDayRvolResult {
  /** Primary relative volume ratio (same-slot TOD-RVOL when >=2 prior sessions exist, else rolling fallback) */
  todRvol: number | null;
  /** Average volume across prior sessions at the same IST HH:MM slot */
  baselineAvgVolume: number | null;
  /** Number of distinct prior IST trading days contributing to the same-slot baseline */
  priorSessionsSampled: number;
  /** IST HH:MM slot label of the latest closed bar (e.g. "10:15 IST") */
  slotLabelIst: string | null;
  /** Explicit disclosure of whether same-slot TOD baseline or rolling fallback was used */
  basis: TodRvolBasis;
  /** Standard trailing 20-bar rolling RVOL for comparison */
  rollingRvol: number | null;
  /** Latest closed bar raw volume */
  latestBarVolume: number | null;
}

export type RelativeStrengthStatus =
  | "OUTPERFORMING"
  | "INLINE"
  | "UNDERPERFORMING"
  | "UNAVAILABLE";

export interface RelativeStrengthResult {
  stockChangePct: number | null;
  niftyChangePct: number | null;
  sectorChangePct: number | null;
  sectorName: string;
  /** Stock % return minus Nifty 50 % return */
  vsNiftyPct: number | null;
  /** Stock % return minus Sector % return (null when verified sector benchmark unavailable) */
  vsSectorPct: number | null;
  /** Weighted composite RS (60% vs Sector + 40% vs Nifty when both available, else vs Nifty) */
  compositeRsPct: number | null;
  status: RelativeStrengthStatus;
  summary: string;
}

export type RegimeLabel =
  | "TRENDING_BULL"
  | "TRENDING_BEAR"
  | "RANGE_BOUND"
  | "HIGH_VOLATILITY_RISK_OFF"
  | "UNKNOWN";

/**
 * Phase 9 / Phase 12 — Full 12-State Intraday Market Regime Taxonomy
 * Covers every Phase 9 condition: strong bullish, strong bearish, sideways/range-bound,
 * high volatility, low volatility, momentum, breakout environment, reversal environment,
 * unstable market, event/news-driven, sector rotation, and uncertain.
 */
export type IntradayMarketRegime =
  | "STRONG_BULLISH"
  | "STRONG_BEARISH"
  | "RANGE_BOUND"
  | "HIGH_VOLATILITY"
  | "LOW_VOLATILITY"
  | "MOMENTUM_DRIVEN"
  | "BREAKOUT_ENVIRONMENT"
  | "REVERSAL_PRONE"
  | "UNSTABLE"
  | "NEWS_DRIVEN"
  | "SECTOR_ROTATION"
  | "UNCERTAIN";

export type RegimeRecommendedModelFamily =
  | "TREND_FOLLOWING_GBM"
  | "BREAKOUT_LINEAR_RF"
  | "MEAN_REVERSION_RF"
  | "ONLINE_ADWIN_ADAPTIVE"
  | "CAUTIOUS_RULES_ONLY";

/**
 * Phase 9 — Quantitative Policy Controls governed by the active intraday regime.
 * Directly influences strategy selection, prediction weighting, confidence, trade qualification,
 * stop-loss/target distances, pattern reliability, and model selection.
 */
export interface MarketRegimePolicy {
  intradayRegime: IntradayMarketRegime;
  label: string;
  breakoutWeightMultiplier: number; // e.g. 1.25 in BREAKOUT_ENVIRONMENT, 0.72 in RANGE_BOUND
  meanReversionWeightMultiplier: number; // e.g. 1.18 in REVERSAL_PRONE
  probabilityDamping: number; // 0.75..1.00 multiplier applied to directional edge
  stopLossAtrMultiplier: number; // e.g. 1.35 in HIGH_VOLATILITY, 0.90 in LOW_VOLATILITY
  targetAtrMultiplier?: number; // e.g. 2.2 in BREAKOUT_ENVIRONMENT, 1.4 in LOW_VOLATILITY
  patternReliabilityMultiplier?: number; // scales pattern confirmation trust in this regime
  recommendedModelFamily?: RegimeRecommendedModelFamily;
  minRiskRewardOverride: number; // e.g. 1.5 normal, 1.9 in HIGH_VOLATILITY/UNSTABLE
  alertCooldownMultiplier: number; // e.g. 0.85 in MOMENTUM_DRIVEN, 1.5 in RANGE_BOUND/UNSTABLE
  preferredStrategies: string[];
  suppressedStrategies: string[];
  summary: string;
}

export type VixBand =
  | "CALM (<13)"
  | "NORMAL (13-18)"
  | "ELEVATED (18-24)"
  | "STRESS (>=24)"
  | "UNAVAILABLE";

export interface RegimeFactorItem {
  name: string;
  value: string;
  status: "SUPPORTIVE" | "NEUTRAL" | "CAUTION" | "UNAVAILABLE";
  detail: string;
}

export interface RegimeAssessment {
  regime: RegimeLabel;
  intradayRegime: IntradayMarketRegime;
  regimePolicy: MarketRegimePolicy;
  vixBand: VixBand;
  vixLevel: number | null;
  breadthAdvancers: number;
  breadthDecliners: number;
  /** Advancers / (Advancers + Decliners) as 0..100 percentage, or null if unavailable */
  breadthPct: number | null;
  niftyAdx14: number | null;
  niftyPlusDI: number | null;
  niftyMinusDI: number | null;
  niftyEma9: number | null;
  niftyEma20: number | null;
  niftyAtrPct?: number | null;
  niftyRelativeVolume?: number | null;
  niftyVwapPosition?: "ABOVE_VWAP" | "BELOW_VWAP" | "AT_VWAP" | "UNAVAILABLE";
  niftyOpeningRangeBehavior?: "ABOVE_ORH_BREAKOUT" | "BELOW_ORL_BREAKDOWN" | "INSIDE_OR" | "UNAVAILABLE";
  sectorDispersionPct: number | null;
  materialNewsCount: number;
  allowedDirections: Array<"BUY" | "SHORT">;
  strategyGuidance: string;
  factors: RegimeFactorItem[];
}

export type EventRiskLevel = "HIGH_EVENT_RISK" | "EXPIRY_VOLATILITY" | "CLEAR";

export interface MarketEventItem {
  type: "NSE_EXPIRY" | "RBI_MPC" | "RESULTS_EARNINGS" | "CORPORATE_ACTION";
  severity: "HIGH" | "MEDIUM" | "INFO";
  title: string;
  dateIst: string;
  detail: string;
}

export interface EventCalendarAssessment {
  asOfIstDate: string;
  riskLevel: EventRiskLevel;
  isExpiryDay: boolean;
  isMonthlyExpiry: boolean;
  nextExpiryDateIst: string;
  daysToWeeklyExpiry: number;
  rbiPolicyWindowActive: boolean;
  symbolResultsDetected: boolean;
  events: MarketEventItem[];
  summary: string;
}

export interface FnoOiContext {
  available: boolean;
  /** Strictly "unavailable" when live option-chain OI feed is missing — never estimated */
  status: "AVAILABLE" | "unavailable";
  symbol: string;
  isFnoEligible: boolean;
  source: string;
  asOfIso: string | null;
  pcr: number | null;
  maxPain: number | null;
  totalCallOi: number | null;
  totalPutOi: number | null;
  callOiChange: number | null;
  putOiChange: number | null;
  oiInterpretation: string;
  reason: string;
}

export interface SetupQualityFactor {
  name: string;
  points: number;
  maxPoints: number;
  detail: string;
}

export interface SetupQualityAssessment {
  /** Structural quality score (0..100) — STRICTLY SEPARATE from win probability */
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  factors: SetupQualityFactor[];
  disclaimer: string;
}

export type RejectionGateId =
  | "DATA_FRESHNESS"
  | "STRATEGY_VALIDATION"
  | "RISK_CAPITAL_GATEKEEPER"
  | "OVEREXTENSION_GUARD"
  | "TOD_RVOL_CONFIRMATION"
  | "RELATIVE_STRENGTH_ALIGNMENT"
  | "REGIME_ENGINE_ALIGNMENT"
  | "EVENT_CALENDAR_RISK"
  | "ENTRY_STAGE_CONFIRMATION";

export interface RejectionGateResult {
  gateId: RejectionGateId;
  label: string;
  passed: boolean;
  severity: "HARD_BLOCK" | "WARNING";
  reason: string;
  measuredValue: string;
}

export interface TradeRejectionReport {
  accepted: boolean;
  decision: "APPROVED" | "NO TRADE";
  primaryReason: string;
  failedGates: RejectionGateResult[];
  passedGates: RejectionGateResult[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Returns IST "HH:MM" time-of-day key for a candle timestamp.
 */
export function getIstTimeSlotKey(timestampMs: number): string {
  const ist = new Date(timestampMs + 5.5 * 3600_000);
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mm = String(ist.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * 1. TIME-OF-DAY RELATIVE VOLUME (TOD-RVOL)
 *
 * Compares the latest closed intraday candle's volume against the mean volume
 * at the EXACT same IST HH:MM time-of-day slot across prior trading sessions.
 * Avoids the intraday U-shaped volume distortion (9:15 AM open vs 1:00 PM lull).
 * Falls back transparently to trailing 20-bar rolling RVOL when < 2 prior sessions
 * exist at that slot, or UNAVAILABLE when volume is zero/missing.
 */
export function calculateTimeOfDayRelativeVolume(
  candles: OHLCVCandle[],
  minPriorSessions = 2
): TimeOfDayRvolResult {
  if (!candles || candles.length === 0) {
    return {
      todRvol: null,
      baselineAvgVolume: null,
      priorSessionsSampled: 0,
      slotLabelIst: null,
      basis: "UNAVAILABLE",
      rollingRvol: null,
      latestBarVolume: null,
    };
  }

  const latest = candles[candles.length - 1];
  const latestDay = getIstDateKey(latest.timestamp);
  const latestSlot = getIstTimeSlotKey(latest.timestamp);
  const rollingRvol = calculateRelativeVolume(candles, 20);

  if (!Number.isFinite(latest.volume) || latest.volume <= 0) {
    return {
      todRvol: null,
      baselineAvgVolume: null,
      priorSessionsSampled: 0,
      slotLabelIst: `${latestSlot} IST`,
      basis: "UNAVAILABLE",
      rollingRvol: rollingRvol !== null ? round2(rollingRvol) : null,
      latestBarVolume: latest.volume,
    };
  }

  // Group prior sessions' volumes at the exact same IST HH:MM slot (exclude latest session)
  const priorSlotVolumesByDay = new Map<string, number>();
  for (let i = 0; i < candles.length - 1; i++) {
    const c = candles[i];
    if (!Number.isFinite(c.volume) || c.volume <= 0) continue;
    const day = getIstDateKey(c.timestamp);
    if (day === latestDay) continue;
    const slot = getIstTimeSlotKey(c.timestamp);
    if (slot === latestSlot) {
      // Keep the bar for that day (if duplicates existed, last sanitized bar wins)
      priorSlotVolumesByDay.set(day, c.volume);
    }
  }

  const priorVolumes = Array.from(priorSlotVolumesByDay.values());
  if (priorVolumes.length >= minPriorSessions) {
    const avgVol = priorVolumes.reduce((s, v) => s + v, 0) / priorVolumes.length;
    if (avgVol > 0) {
      return {
        todRvol: round2(latest.volume / avgVol),
        baselineAvgVolume: Math.round(avgVol),
        priorSessionsSampled: priorVolumes.length,
        slotLabelIst: `${latestSlot} IST`,
        basis: "TIME_OF_DAY",
        rollingRvol: rollingRvol !== null ? round2(rollingRvol) : null,
        latestBarVolume: latest.volume,
      };
    }
  }

  // Explicit transparent fallback when fewer than `minPriorSessions` prior days exist at this slot
  if (rollingRvol !== null && Number.isFinite(rollingRvol)) {
    return {
      todRvol: round2(rollingRvol),
      baselineAvgVolume: null,
      priorSessionsSampled: priorVolumes.length,
      slotLabelIst: `${latestSlot} IST`,
      basis: "ROLLING_FALLBACK",
      rollingRvol: round2(rollingRvol),
      latestBarVolume: latest.volume,
    };
  }

  return {
    todRvol: null,
    baselineAvgVolume: null,
    priorSessionsSampled: priorVolumes.length,
    slotLabelIst: `${latestSlot} IST`,
    basis: "UNAVAILABLE",
    rollingRvol: null,
    latestBarVolume: latest.volume,
  };
}

/**
 * 2. SECTOR & NIFTY RELATIVE STRENGTH (RS)
 *
 * Computes real excess return of the stock over Nifty 50 and its Sector index/peer median.
 * Never fabricates sector return when unavailable.
 */
export function calculateRelativeStrength(params: {
  stockChangePct: number | null;
  niftyChangePct: number | null;
  sectorChangePct: number | null;
  sectorName: string;
}): RelativeStrengthResult {
  const { stockChangePct, niftyChangePct, sectorChangePct, sectorName } = params;

  if (
    stockChangePct === null ||
    !Number.isFinite(stockChangePct) ||
    niftyChangePct === null ||
    !Number.isFinite(niftyChangePct)
  ) {
    return {
      stockChangePct: stockChangePct !== null && Number.isFinite(stockChangePct) ? round2(stockChangePct) : null,
      niftyChangePct: niftyChangePct !== null && Number.isFinite(niftyChangePct) ? round2(niftyChangePct) : null,
      sectorChangePct: sectorChangePct !== null && Number.isFinite(sectorChangePct) ? round2(sectorChangePct) : null,
      sectorName,
      vsNiftyPct: null,
      vsSectorPct: null,
      compositeRsPct: null,
      status: "UNAVAILABLE",
      summary: "Relative strength unavailable (missing session benchmark change).",
    };
  }

  const vsNiftyPct = round2(stockChangePct - niftyChangePct);
  const hasSector = sectorChangePct !== null && Number.isFinite(sectorChangePct);
  const vsSectorPct = hasSector ? round2(stockChangePct - sectorChangePct!) : null;
  const compositeRsPct =
    vsSectorPct !== null ? round2(vsSectorPct * 0.6 + vsNiftyPct * 0.4) : vsNiftyPct;

  let status: RelativeStrengthStatus = "INLINE";
  if (compositeRsPct >= 0.4) status = "OUTPERFORMING";
  else if (compositeRsPct <= -0.4) status = "UNDERPERFORMING";

  const sectorPart =
    vsSectorPct !== null
      ? ` · vs ${sectorName} ${vsSectorPct >= 0 ? "+" : ""}${vsSectorPct.toFixed(2)}%`
      : ` · Sector benchmark unavailable`;

  return {
    stockChangePct: round2(stockChangePct),
    niftyChangePct: round2(niftyChangePct),
    sectorChangePct: hasSector ? round2(sectorChangePct!) : null,
    sectorName,
    vsNiftyPct,
    vsSectorPct,
    compositeRsPct,
    status,
    summary: `vs Nifty ${vsNiftyPct >= 0 ? "+" : ""}${vsNiftyPct.toFixed(2)}%${sectorPart} (${status})`,
  };
}

/**
 * 3. MULTI-FACTOR MARKET REGIME ENGINE (VIX + BREADTH + NIFTY ADX)
 *
 * Synthesizes India VIX, NSE exchange advance/decline breadth, and Nifty 50 ADX(14)/DI/EMA
 * into an actionable regime state with allowed directions and per-factor transparency.
 */
export function buildMarketRegimePolicy(intradayRegime: IntradayMarketRegime): MarketRegimePolicy {
  switch (intradayRegime) {
    case "STRONG_BULLISH":
      return {
        intradayRegime,
        label: "Strong Bullish",
        breakoutWeightMultiplier: 1.15,
        meanReversionWeightMultiplier: 0.9,
        probabilityDamping: 1.0,
        stopLossAtrMultiplier: 1.0,
        targetAtrMultiplier: 2.0,
        patternReliabilityMultiplier: 1.1,
        recommendedModelFamily: "TREND_FOLLOWING_GBM",
        minRiskRewardOverride: 1.5,
        alertCooldownMultiplier: 0.9,
        preferredStrategies: ["ORB_15_30", "EMA_PULLBACK", "VWAP_RECLAIM", "CONSOLIDATION_BREAKOUT"],
        suppressedStrategies: ["COUNTER_TREND_SHORT"],
        summary: "Favor BUY breakouts, VWAP reclaims, and EMA pullbacks; suppress counter-trend shorts.",
      };
    case "STRONG_BEARISH":
      return {
        intradayRegime,
        label: "Strong Bearish",
        breakoutWeightMultiplier: 1.15,
        meanReversionWeightMultiplier: 0.9,
        probabilityDamping: 1.0,
        stopLossAtrMultiplier: 1.05,
        targetAtrMultiplier: 2.0,
        patternReliabilityMultiplier: 1.1,
        recommendedModelFamily: "TREND_FOLLOWING_GBM",
        minRiskRewardOverride: 1.5,
        alertCooldownMultiplier: 0.9,
        preferredStrategies: ["SR_BREAKDOWN", "VWAP_REJECTION", "PDH_PDL_BREAKDOWN", "EMA_PULLBACK"],
        suppressedStrategies: ["COUNTER_TREND_LONG"],
        summary: "Favor SHORT breakdowns and VWAP rejections; suppress counter-trend longs.",
      };
    case "BREAKOUT_ENVIRONMENT":
      return {
        intradayRegime,
        label: "Breakout Environment",
        breakoutWeightMultiplier: 1.25,
        meanReversionWeightMultiplier: 0.72,
        probabilityDamping: 0.98,
        stopLossAtrMultiplier: 1.05,
        targetAtrMultiplier: 2.25,
        patternReliabilityMultiplier: 1.18,
        recommendedModelFamily: "BREAKOUT_LINEAR_RF",
        minRiskRewardOverride: 1.6,
        alertCooldownMultiplier: 0.85,
        preferredStrategies: ["ORB_15_30", "CONSOLIDATION_BREAKOUT", "PDH_PDL_BREAKOUT", "VOLUME_BREAKOUT"],
        suppressedStrategies: ["MEAN_REVERSION_FADE", "FADE_EXTREME"],
        summary: "Nifty broke outside Opening Range with VWAP alignment and RVOL expansion — prioritize confirmed breakouts and suppress counter-trend fades.",
      };
    case "MOMENTUM_DRIVEN":
      return {
        intradayRegime,
        label: "Momentum-Driven",
        breakoutWeightMultiplier: 1.2,
        meanReversionWeightMultiplier: 0.8,
        probabilityDamping: 0.98,
        stopLossAtrMultiplier: 1.1,
        targetAtrMultiplier: 2.15,
        patternReliabilityMultiplier: 1.12,
        recommendedModelFamily: "TREND_FOLLOWING_GBM",
        minRiskRewardOverride: 1.55,
        alertCooldownMultiplier: 0.85,
        preferredStrategies: ["ORB_15_30", "CONSOLIDATION_BREAKOUT", "PDH_PDL_BREAKOUT"],
        suppressedStrategies: ["FADE_EXTREME", "MEAN_REVERSION_FADE"],
        summary: "Strong directional expansion — prioritize volume-confirmed continuation and breakouts.",
      };
    case "HIGH_VOLATILITY":
      return {
        intradayRegime,
        label: "High Volatility",
        breakoutWeightMultiplier: 0.78,
        meanReversionWeightMultiplier: 0.85,
        probabilityDamping: 0.82,
        stopLossAtrMultiplier: 1.35,
        targetAtrMultiplier: 2.4,
        patternReliabilityMultiplier: 0.82,
        recommendedModelFamily: "ONLINE_ADWIN_ADAPTIVE",
        minRiskRewardOverride: 1.9,
        alertCooldownMultiplier: 1.4,
        preferredStrategies: ["VWAP_RECLAIM", "BULL_BEAR_TRAP"],
        suppressedStrategies: ["TIGHT_STOP_BREAKOUT", "ORB_15_30"],
        summary: "Elevated volatility stress — widen stops, raise R:R floor to 1.9R, and block aggressive breakouts.",
      };
    case "UNSTABLE":
      return {
        intradayRegime,
        label: "Unstable Market",
        breakoutWeightMultiplier: 0.65,
        meanReversionWeightMultiplier: 0.75,
        probabilityDamping: 0.75,
        stopLossAtrMultiplier: 1.4,
        targetAtrMultiplier: 2.2,
        patternReliabilityMultiplier: 0.7,
        recommendedModelFamily: "CAUTIOUS_RULES_ONLY",
        minRiskRewardOverride: 2.0,
        alertCooldownMultiplier: 1.6,
        preferredStrategies: ["BULL_BEAR_TRAP"],
        suppressedStrategies: ["ORB_15_30", "CONSOLIDATION_BREAKOUT", "EXTENDED_CHASING", "TIGHT_STOP_BREAKOUT"],
        summary: "Conflicting index/breadth/volatility whipsaw conditions — suppress breakout chasing, enforce 2.0R floor, and default to NO TRADE unless exceptional.",
      };
    case "LOW_VOLATILITY":
      return {
        intradayRegime,
        label: "Low Volatility",
        breakoutWeightMultiplier: 0.82,
        meanReversionWeightMultiplier: 1.1,
        probabilityDamping: 0.9,
        stopLossAtrMultiplier: 0.9,
        targetAtrMultiplier: 1.45,
        patternReliabilityMultiplier: 0.9,
        recommendedModelFamily: "MEAN_REVERSION_RF",
        minRiskRewardOverride: 1.65,
        alertCooldownMultiplier: 1.45,
        preferredStrategies: ["CONSOLIDATION_BREAKOUT", "VWAP_RECLAIM"],
        suppressedStrategies: ["EXTENDED_CHASING"],
        summary: "Compressed intraday range — demand >1.5x RVOL before trusting breakouts and throttle alert frequency.",
      };
    case "REVERSAL_PRONE":
      return {
        intradayRegime,
        label: "Reversal-Prone",
        breakoutWeightMultiplier: 0.72,
        meanReversionWeightMultiplier: 1.18,
        probabilityDamping: 0.88,
        stopLossAtrMultiplier: 1.1,
        targetAtrMultiplier: 1.75,
        patternReliabilityMultiplier: 0.88,
        recommendedModelFamily: "MEAN_REVERSION_RF",
        minRiskRewardOverride: 1.75,
        alertCooldownMultiplier: 1.25,
        preferredStrategies: ["BULL_BEAR_TRAP", "VWAP_RECLAIM", "VWAP_REJECTION"],
        suppressedStrategies: ["ORB_15_30", "LATE_BREAKOUT"],
        summary: "Frequent failed breakouts & reversal wicks — penalize breakout chasing; favor failed-breakout traps & VWAP pivots.",
      };
    case "NEWS_DRIVEN":
      return {
        intradayRegime,
        label: "News-Driven",
        breakoutWeightMultiplier: 0.95,
        meanReversionWeightMultiplier: 0.9,
        probabilityDamping: 0.86,
        stopLossAtrMultiplier: 1.25,
        targetAtrMultiplier: 2.1,
        patternReliabilityMultiplier: 0.85,
        recommendedModelFamily: "ONLINE_ADWIN_ADAPTIVE",
        minRiskRewardOverride: 1.75,
        alertCooldownMultiplier: 1.1,
        preferredStrategies: ["VWAP_RECLAIM", "ORB_15_30", "CATALYST_FOLLOW_THROUGH"],
        suppressedStrategies: ["HEADLINE_ONLY_FADE"],
        summary: "Active P1/P2 macro or regulatory catalysts — require closed-candle + volume confirmation before acting on news.",
      };
    case "SECTOR_ROTATION":
      return {
        intradayRegime,
        label: "Sector Rotation",
        breakoutWeightMultiplier: 1.0,
        meanReversionWeightMultiplier: 1.0,
        probabilityDamping: 0.94,
        stopLossAtrMultiplier: 1.0,
        targetAtrMultiplier: 1.85,
        patternReliabilityMultiplier: 1.0,
        recommendedModelFamily: "TREND_FOLLOWING_GBM",
        minRiskRewardOverride: 1.6,
        alertCooldownMultiplier: 1.05,
        preferredStrategies: ["RS_LEADER_BREAKOUT", "VWAP_RECLAIM", "SR_BREAKDOWN"],
        suppressedStrategies: ["INDEX_BETA_ONLY"],
        summary: "Wide divergence across NSE sectors — focus BUY setups strictly on leading sectors and SHORT setups on lagging sectors.",
      };
    case "RANGE_BOUND":
      return {
        intradayRegime,
        label: "Range-Bound",
        breakoutWeightMultiplier: 0.74,
        meanReversionWeightMultiplier: 1.15,
        probabilityDamping: 0.88,
        stopLossAtrMultiplier: 0.95,
        targetAtrMultiplier: 1.55,
        patternReliabilityMultiplier: 0.86,
        recommendedModelFamily: "MEAN_REVERSION_RF",
        minRiskRewardOverride: 1.7,
        alertCooldownMultiplier: 1.35,
        preferredStrategies: ["VWAP_RECLAIM", "VWAP_REJECTION", "BULL_BEAR_TRAP"],
        suppressedStrategies: ["ORB_15_30", "CONSOLIDATION_BREAKOUT"],
        summary: "Choppy range-bound index — avoid aggressive breakouts; require strict S/R or VWAP confirmation and higher R:R.",
      };
    case "UNCERTAIN":
    default:
      return {
        intradayRegime: "UNCERTAIN",
        label: "Uncertain",
        breakoutWeightMultiplier: 0.75,
        meanReversionWeightMultiplier: 0.85,
        probabilityDamping: 0.8,
        stopLossAtrMultiplier: 1.15,
        targetAtrMultiplier: 1.7,
        patternReliabilityMultiplier: 0.8,
        recommendedModelFamily: "CAUTIOUS_RULES_ONLY",
        minRiskRewardOverride: 1.85,
        alertCooldownMultiplier: 1.5,
        preferredStrategies: ["VWAP_RECLAIM"],
        suppressedStrategies: ["AGGRESSIVE_BREAKOUT"],
        summary: "Macro/breadth signals unavailable or conflicting — apply conservative sizing, damped probability, and strict 1.85R floor.",
      };
  }
}

/**
 * Phase 9: Prevents forcing a strategy to operate in a market regime where it historically performs poorly.
 */
export function shouldSuppressStrategyInRegime(
  strategyCode: string,
  policy: MarketRegimePolicy
): { suppressed: boolean; reason: string | null } {
  const norm = strategyCode.trim().toUpperCase();
  const matched = policy.suppressedStrategies.find((s) => s.toUpperCase() === norm);
  if (matched) {
    return {
      suppressed: true,
      reason: `Strategy ${norm} is suppressed in ${policy.label} regime (${policy.summary})`,
    };
  }
  return { suppressed: false, reason: null };
}

/**
 * Phase 9: Applies regime policy controls to confidence, probability edge, stop/target ATR multiples,
 * and pattern reliability.
 */
export function applyRegimeAdjustments(params: {
  strategyCode: string;
  isBreakoutStrategy: boolean;
  baseConfidence: number;
  baseProbabilityPct: number;
  atr: number;
  policy: MarketRegimePolicy;
}): {
  suppressed: boolean;
  suppressionReason: string | null;
  adjustedConfidence: number;
  adjustedProbabilityPct: number;
  recommendedStopDistance: number;
  recommendedTargetDistance: number;
  patternReliabilityMultiplier: number;
  recommendedModelFamily: RegimeRecommendedModelFamily;
} {
  const suppression = shouldSuppressStrategyInRegime(params.strategyCode, params.policy);
  const weightMult = params.isBreakoutStrategy
    ? params.policy.breakoutWeightMultiplier
    : params.policy.meanReversionWeightMultiplier;
  const edge = params.baseProbabilityPct - 50;
  const dampedProb = Math.max(
    10,
    Math.min(90, round2(50 + edge * params.policy.probabilityDamping * Math.min(1.1, weightMult)))
  );
  const adjConf = suppression.suppressed
    ? Math.max(10, Math.round(params.baseConfidence * 0.55))
    : Math.max(10, Math.min(95, Math.round(params.baseConfidence * Math.min(1.1, weightMult) * params.policy.probabilityDamping)));

  const safeAtr = Math.max(0.01, params.atr);
  return {
    suppressed: suppression.suppressed,
    suppressionReason: suppression.reason,
    adjustedConfidence: adjConf,
    adjustedProbabilityPct: dampedProb,
    recommendedStopDistance: round2(safeAtr * params.policy.stopLossAtrMultiplier),
    recommendedTargetDistance: round2(safeAtr * (params.policy.targetAtrMultiplier ?? 1.8)),
    patternReliabilityMultiplier: params.policy.patternReliabilityMultiplier ?? 1.0,
    recommendedModelFamily: params.policy.recommendedModelFamily ?? "CAUTIOUS_RULES_ONLY",
  };
}

export function evaluateMarketRegime(params: {
  niftyCandles: OHLCVCandle[];
  vixLevel: number | null;
  breadthAdvancers: number;
  breadthDecliners: number;
  sectorPerformanceMap?: Record<string, number>;
  materialNewsCount?: number;
  highImpactMacroEvent?: boolean;
}): RegimeAssessment {
  const {
    niftyCandles,
    vixLevel,
    breadthAdvancers,
    breadthDecliners,
    sectorPerformanceMap,
    materialNewsCount = 0,
    highImpactMacroEvent = false,
  } = params;

  const closes = niftyCandles.map((c) => c.close);
  const ema9 = calculateEMA(closes, 9);
  const ema20 = calculateEMA(closes, 20);
  const adxObj = calculateWilderADX(niftyCandles, 14);
  const adx14 = adxObj.adx !== null ? round2(adxObj.adx) : null;
  const plusDI = adxObj.plusDI !== null ? round2(adxObj.plusDI) : null;
  const minusDI = adxObj.minusDI !== null ? round2(adxObj.minusDI) : null;

  const totalBreadth = Math.max(0, breadthAdvancers) + Math.max(0, breadthDecliners);
  const breadthPct = totalBreadth > 0 ? round2((breadthAdvancers / totalBreadth) * 100) : null;

  // VIX Band classification (Indian equities India VIX norms)
  let vixBand: VixBand = "UNAVAILABLE";
  let vixFactorStatus: RegimeFactorItem["status"] = "UNAVAILABLE";
  let vixDetail = "India VIX feed unavailable";
  if (vixLevel !== null && Number.isFinite(vixLevel) && vixLevel > 0) {
    if (vixLevel >= 24) {
      vixBand = "STRESS (>=24)";
      vixFactorStatus = "CAUTION";
      vixDetail = "High implied volatility — wide intraday whipsaws; risk-off block active";
    } else if (vixLevel >= 18) {
      vixBand = "ELEVATED (18-24)";
      vixFactorStatus = "CAUTION";
      vixDetail = "Elevated volatility — tighter stop sizing and selective breakouts only";
    } else if (vixLevel >= 13) {
      vixBand = "NORMAL (13-18)";
      vixFactorStatus = "SUPPORTIVE";
      vixDetail = "Balanced volatility regime conducive to intraday trend continuation";
    } else {
      vixBand = "CALM (<13)";
      vixFactorStatus = "NEUTRAL";
      vixDetail = "Low volatility — breakout follow-through can compress into ranges";
    }
  }

  // Breadth factor
  let breadthStatus: RegimeFactorItem["status"] = "UNAVAILABLE";
  let breadthDetail = "NSE exchange breadth unavailable";
  if (breadthPct !== null) {
    if (breadthPct >= 60) {
      breadthStatus = "SUPPORTIVE";
      breadthDetail = `Broad participation (${breadthAdvancers} adv vs ${breadthDecliners} dec)`;
    } else if (breadthPct <= 40) {
      breadthStatus = "CAUTION";
      breadthDetail = `Broad selling pressure (${breadthAdvancers} adv vs ${breadthDecliners} dec)`;
    } else {
      breadthStatus = "NEUTRAL";
      breadthDetail = `Mixed breadth (${breadthAdvancers} adv vs ${breadthDecliners} dec)`;
    }
  }

  // Nifty ADX + DI + EMA trend factor
  let adxStatus: RegimeFactorItem["status"] = "UNAVAILABLE";
  let adxDetail = "Insufficient Nifty candles for ADX(14)";
  const bullTrendStructure =
    ema9 !== null &&
    ema20 !== null &&
    ema9 > ema20 &&
    (plusDI === null || minusDI === null || plusDI >= minusDI);
  const bearTrendStructure =
    ema9 !== null &&
    ema20 !== null &&
    ema9 < ema20 &&
    (plusDI === null || minusDI === null || minusDI >= plusDI);

  if (adx14 !== null) {
    if (adx14 >= 22) {
      adxStatus = "SUPPORTIVE";
      adxDetail = bullTrendStructure
        ? `Trending Bull (ADX ${adx14.toFixed(1)}, +DI ${plusDI?.toFixed(1) ?? "—"} > -DI ${minusDI?.toFixed(1) ?? "—"})`
        : bearTrendStructure
          ? `Trending Bear (ADX ${adx14.toFixed(1)}, -DI ${minusDI?.toFixed(1) ?? "—"} > +DI ${plusDI?.toFixed(1) ?? "—"})`
          : `Directional expansion (ADX ${adx14.toFixed(1)})`;
    } else {
      adxStatus = "NEUTRAL";
      adxDetail = `Weak trend / chop (ADX ${adx14.toFixed(1)} < 22) — favor mean-reversion or stand aside`;
    }
  }

  // Combine into deterministic Regime Label
  let regime: RegimeLabel = "UNKNOWN";
  let allowedDirections: Array<"BUY" | "SHORT"> = ["BUY", "SHORT"];
  let strategyGuidance = "Insufficient macro data to determine market regime.";

  if (vixLevel !== null && vixLevel >= 24) {
    regime = "HIGH_VOLATILITY_RISK_OFF";
    allowedDirections = [];
    strategyGuidance =
      "India VIX >= 24 stress regime: automatic NO TRADE protection active to avoid stop-hunting whipsaws.";
  } else if (adx14 === null && breadthPct === null && vixLevel === null) {
    regime = "UNKNOWN";
    allowedDirections = ["BUY", "SHORT"];
    strategyGuidance = "Macro feeds unavailable — rely strictly on stock-level structural confirmation.";
  } else {
    const adxTrending = adx14 !== null ? adx14 >= 20 : false;
    const breadthBullish = breadthPct === null || breadthPct >= 52;
    const breadthBearish = breadthPct === null || breadthPct <= 48;

    if (adxTrending && bullTrendStructure && breadthBullish) {
      regime = "TRENDING_BULL";
      allowedDirections = ["BUY"];
      strategyGuidance =
        "Trending Bull regime (Nifty ADX >= 20, EMA9 > EMA20, supportive breadth): prioritize BUY breakouts & pullbacks; counter-trend shorts blocked.";
    } else if (adxTrending && bearTrendStructure && breadthBearish) {
      regime = "TRENDING_BEAR";
      allowedDirections = ["SHORT"];
      strategyGuidance =
        "Trending Bear regime (Nifty ADX >= 20, EMA9 < EMA20, weak breadth): prioritize SHORT breakdowns; counter-trend longs blocked.";
    } else {
      regime = "RANGE_BOUND";
      allowedDirections = ["BUY", "SHORT"];
      strategyGuidance =
        "Range-bound / mixed regime (ADX < 20 or divergent breadth): require stronger TOD-RVOL and clean S/R or VWAP structure.";
    }
  }

  // Phase 12: Sector dispersion & recent wick-reversal / range metrics from verified Nifty candles
  const sectorVals = sectorPerformanceMap
    ? Object.values(sectorPerformanceMap).filter((v) => typeof v === "number" && Number.isFinite(v))
    : [];
  const sectorDispersionPct =
    sectorVals.length >= 2
      ? round2(Math.max(...sectorVals) - Math.min(...sectorVals))
      : null;

  let recentReversalWickRatio = 0;
  let recentAvgBarRangePct = 0;
  const recentNifty = niftyCandles.slice(-6);
  if (recentNifty.length >= 3) {
    let wickCount = 0;
    let rangeSum = 0;
    for (const bar of recentNifty) {
      const barRange = Math.max(0.0001, bar.high - bar.low);
      const body = Math.abs(bar.close - bar.open);
      const upperWick = bar.high - Math.max(bar.open, bar.close);
      const lowerWick = Math.min(bar.open, bar.close) - bar.low;
      if (Math.max(upperWick, lowerWick) > body * 1.4 && barRange / Math.max(1, bar.close) >= 0.003) {
        wickCount++;
      }
      rangeSum += (barRange / Math.max(1, bar.close)) * 100;
    }
    recentReversalWickRatio = wickCount / recentNifty.length;
    recentAvgBarRangePct = rangeSum / recentNifty.length;
  }

  // Phase 9: Compute Nifty ATR%, Relative Volume, VWAP behaviour & Opening Range behaviour
  const lastNiftyClose = closes.length > 0 ? closes[closes.length - 1] : null;
  const niftyAtrVal = niftyCandles.length >= 15 ? calculateTrueATR(niftyCandles, 14) : null;
  const niftyAtrPct =
    niftyAtrVal !== null && lastNiftyClose && lastNiftyClose > 0
      ? round2((niftyAtrVal / lastNiftyClose) * 100)
      : null;
  const niftyRelVolVal = niftyCandles.length >= 10 ? calculateRelativeVolume(niftyCandles, 20) : null;
  const niftyRelativeVolume = niftyRelVolVal !== null ? round2(niftyRelVolVal) : null;

  const latestVwap = niftyCandles.length >= 2 ? calculateSessionVWAP(niftyCandles) : null;
  let niftyVwapPosition: RegimeAssessment["niftyVwapPosition"] = "UNAVAILABLE";
  if (lastNiftyClose !== null && latestVwap !== null && latestVwap > 0) {
    const vwapDiffPct = ((lastNiftyClose - latestVwap) / latestVwap) * 100;
    niftyVwapPosition =
      vwapDiffPct > 0.08 ? "ABOVE_VWAP" : vwapDiffPct < -0.08 ? "BELOW_VWAP" : "AT_VWAP";
  }

  const orb = niftyCandles.length >= 6 ? calculateOpeningRange(niftyCandles, 30) : null;
  let niftyOpeningRangeBehavior: RegimeAssessment["niftyOpeningRangeBehavior"] = "UNAVAILABLE";
  if (lastNiftyClose !== null && orb && orb.high !== null && orb.low !== null) {
    if (lastNiftyClose > orb.high) niftyOpeningRangeBehavior = "ABOVE_ORH_BREAKOUT";
    else if (lastNiftyClose < orb.low) niftyOpeningRangeBehavior = "BELOW_ORL_BREAKDOWN";
    else niftyOpeningRangeBehavior = "INSIDE_OR";
  }

  // Detect severe conflicting / unstable whipsaw state (e.g. bullish EMA/VWAP vs crashing breadth + elevated VIX or heavy opposing wicks)
  const severeBreadthTrendConflict =
    breadthPct !== null &&
    ((bullTrendStructure && breadthPct <= 38) || (bearTrendStructure && breadthPct >= 62));
  const isUnstableWhipsaw =
    (severeBreadthTrendConflict && (vixLevel ?? 0) >= 18) ||
    (recentReversalWickRatio >= 0.65 && (niftyAtrPct ?? 0) >= 0.45 && (vixLevel ?? 0) >= 19);

  // Detect clean Breakout Environment (Opening Range breakout/breakdown aligned with VWAP + RVOL expansion)
  const isBreakoutEnv =
    ((niftyOpeningRangeBehavior === "ABOVE_ORH_BREAKOUT" && niftyVwapPosition === "ABOVE_VWAP") ||
      (niftyOpeningRangeBehavior === "BELOW_ORL_BREAKDOWN" && niftyVwapPosition === "BELOW_VWAP")) &&
    (niftyRelativeVolume === null || niftyRelativeVolume >= 1.25) &&
    (adx14 === null || adx14 >= 18) &&
    (vixLevel === null || vixLevel < 22);

  // Classify into full 12-state Phase 9 IntradayMarketRegime
  let intradayRegime: IntradayMarketRegime = "UNCERTAIN";
  if (vixLevel !== null && vixLevel >= 22) {
    intradayRegime = "HIGH_VOLATILITY";
  } else if (isUnstableWhipsaw) {
    intradayRegime = "UNSTABLE";
  } else if (highImpactMacroEvent || materialNewsCount >= 3) {
    intradayRegime = "NEWS_DRIVEN";
  } else if (adx14 === null && breadthPct === null && vixLevel === null) {
    intradayRegime = "UNCERTAIN";
  } else if (
    regime === "TRENDING_BULL" &&
    (adx14 ?? 0) >= 26 &&
    (breadthPct === null || breadthPct >= 62)
  ) {
    intradayRegime = "STRONG_BULLISH";
  } else if (
    regime === "TRENDING_BEAR" &&
    (adx14 ?? 0) >= 26 &&
    (breadthPct === null || breadthPct <= 38)
  ) {
    intradayRegime = "STRONG_BEARISH";
  } else if (isBreakoutEnv && (adx14 ?? 0) < 28) {
    intradayRegime = "BREAKOUT_ENVIRONMENT";
  } else if ((adx14 ?? 0) >= 28 && (regime === "TRENDING_BULL" || regime === "TRENDING_BEAR")) {
    intradayRegime = "MOMENTUM_DRIVEN";
  } else if (regime === "TRENDING_BULL") {
    intradayRegime = "STRONG_BULLISH";
  } else if (regime === "TRENDING_BEAR") {
    intradayRegime = "STRONG_BEARISH";
  } else if (sectorDispersionPct !== null && sectorDispersionPct >= 2.2) {
    intradayRegime = "SECTOR_ROTATION";
  } else if (recentReversalWickRatio >= 0.5) {
    intradayRegime = "REVERSAL_PRONE";
  } else if (
    (vixLevel !== null && vixLevel < 12.5) ||
    (recentAvgBarRangePct > 0 && recentAvgBarRangePct < 0.35 && (adx14 ?? 20) < 18)
  ) {
    intradayRegime = "LOW_VOLATILITY";
  } else if (regime === "RANGE_BOUND") {
    intradayRegime = "RANGE_BOUND";
  } else {
    intradayRegime = "UNCERTAIN";
  }

  const regimePolicy = buildMarketRegimePolicy(intradayRegime);

  return {
    regime,
    intradayRegime,
    regimePolicy,
    vixBand,
    vixLevel: vixLevel !== null && Number.isFinite(vixLevel) ? round2(vixLevel) : null,
    breadthAdvancers,
    breadthDecliners,
    breadthPct,
    niftyAdx14: adx14,
    niftyPlusDI: plusDI,
    niftyMinusDI: minusDI,
    niftyEma9: ema9 !== null ? round2(ema9) : null,
    niftyEma20: ema20 !== null ? round2(ema20) : null,
    niftyAtrPct,
    niftyRelativeVolume,
    niftyVwapPosition,
    niftyOpeningRangeBehavior,
    sectorDispersionPct,
    materialNewsCount,
    allowedDirections,
    strategyGuidance,
    factors: [
      {
        name: "India VIX",
        value: vixLevel !== null && Number.isFinite(vixLevel) ? `${vixLevel.toFixed(2)} (${vixBand})` : "Unavailable",
        status: vixFactorStatus,
        detail: vixDetail,
      },
      {
        name: "NSE Breadth",
        value: breadthPct !== null ? `${breadthPct.toFixed(1)}% Adv` : "Unavailable",
        status: breadthStatus,
        detail: breadthDetail,
      },
      {
        name: "Nifty ADX(14)",
        value: adx14 !== null ? `${adx14.toFixed(1)}` : "Unavailable",
        status: adxStatus,
        detail: adxDetail,
      },
      {
        name: "VWAP & Opening Range",
        value: `${niftyVwapPosition} / ${niftyOpeningRangeBehavior}`,
        status:
          niftyVwapPosition === "UNAVAILABLE"
            ? "UNAVAILABLE"
            : isBreakoutEnv
              ? "SUPPORTIVE"
              : "NEUTRAL",
        detail:
          niftyVwapPosition === "UNAVAILABLE"
            ? "Insufficient Nifty intraday candles for VWAP/ORB"
            : `Nifty ATR% ${niftyAtrPct !== null ? `${niftyAtrPct}%` : "N/A"}, RVOL ${niftyRelativeVolume !== null ? `${niftyRelativeVolume}x` : "N/A"}`,
      },
      {
        name: "Sector Dispersion",
        value: sectorDispersionPct !== null ? `${sectorDispersionPct.toFixed(2)}% spread` : "Unavailable",
        status:
          sectorDispersionPct === null
            ? "UNAVAILABLE"
            : sectorDispersionPct >= 2.2
              ? "SUPPORTIVE"
              : "NEUTRAL",
        detail:
          sectorDispersionPct !== null
            ? sectorDispersionPct >= 2.2
              ? "Strong sector rotation spread — focus on sector leaders/laggards"
              : "Uniform sector movement across NSE indices"
            : "Sector heatmap spread unavailable",
      },
    ],
  };
}

/**
 * Fixed recurring Indian national market holidays (MM-DD) used for NSE expiry day-shift math.
 */
const FIXED_NSE_HOLIDAYS_MM_DD = new Set(["01-26", "05-01", "08-15", "10-02", "12-25"]);

/**
 * Bi-monthly RBI MPC scheduled policy announcement windows (month-day pairs for FY26/FY27).
 * Supplemented dynamically by live verified RBI news headlines.
 */
const SCHEDULED_RBI_MPC_WINDOWS: Array<{ month: number; startDay: number; endDay: number; label: string }> = [
  { month: 2, startDay: 5, endDay: 7, label: "RBI MPC February Policy Window" },
  { month: 4, startDay: 7, endDay: 9, label: "RBI MPC April Policy Window" },
  { month: 6, startDay: 4, endDay: 6, label: "RBI MPC June Policy Window" },
  { month: 8, startDay: 5, endDay: 8, label: "RBI MPC August Policy Window" },
  { month: 10, startDay: 7, endDay: 9, label: "RBI MPC October Policy Window" },
  { month: 12, startDay: 4, endDay: 6, label: "RBI MPC December Policy Window" },
];

function formatUtcDateYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function isFixedNseHoliday(d: Date): boolean {
  const mmdd = d.toISOString().slice(5, 10);
  return FIXED_NSE_HOLIDAYS_MM_DD.has(mmdd);
}

/**
 * Computes the effective NSE weekly F&O expiry date (Thursday, or preceding Wednesday if fixed holiday)
 * on or after `istMidnightUtc`.
 */
function findNextNseExpiry(istDateYmd: string): {
  expiryYmd: string;
  daysAway: number;
  isMonthlyExpiry: boolean;
} {
  const base = new Date(`${istDateYmd}T00:00:00.000Z`);
  // Look up to 8 days ahead for Thursday (day === 4)
  for (let offset = 0; offset <= 8; offset++) {
    const candidate = new Date(base.getTime() + offset * 86_400_000);
    if (candidate.getUTCDay() === 4) {
      // Shift back to Wednesday if Thursday is a fixed NSE holiday
      const effective = isFixedNseHoliday(candidate)
        ? new Date(candidate.getTime() - 86_400_000)
        : candidate;
      const daysAway = Math.round((effective.getTime() - base.getTime()) / 86_400_000);
      if (daysAway < 0) continue; // Already passed earlier this week

      // Monthly expiry if adding 7 days to this Thursday moves into the next calendar month
      const nextWeekThursday = new Date(candidate.getTime() + 7 * 86_400_000);
      const isMonthlyExpiry = nextWeekThursday.getUTCMonth() !== candidate.getUTCMonth();

      return {
        expiryYmd: formatUtcDateYmd(effective),
        daysAway,
        isMonthlyExpiry,
      };
    }
  }
  return { expiryYmd: istDateYmd, daysAway: 0, isMonthlyExpiry: false };
}

/**
 * 4. INDIAN MARKET EVENT CALENDAR (NSE Expiry, RBI MPC, Verified Results/Earnings)
 *
 * Strictly deterministic calendar math + live verified headline extraction.
 * Never fabricates corporate results dates.
 */
export function evaluateIndianEventCalendar(params: {
  nowMs?: number;
  symbol?: string;
  newsHeadlines?: string[];
}): EventCalendarAssessment {
  const nowMs = params.nowMs ?? Date.now();
  const istDateYmd = getIstDateKey(nowMs);
  const [yearStr, monthStr, dayStr] = istDateYmd.split("-");
  const month = Number(monthStr);
  const day = Number(dayStr);

  const events: MarketEventItem[] = [];

  // A. NSE F&O Weekly & Monthly Expiry
  const expiry = findNextNseExpiry(istDateYmd);
  const isExpiryDay = expiry.daysAway === 0;
  if (isExpiryDay) {
    events.push({
      type: "NSE_EXPIRY",
      severity: expiry.isMonthlyExpiry ? "HIGH" : "MEDIUM",
      title: expiry.isMonthlyExpiry
        ? "NSE Monthly F&O Expiry Session"
        : "NSE Weekly F&O Expiry Session",
      dateIst: expiry.expiryYmd,
      detail: expiry.isMonthlyExpiry
        ? "Monthly derivative settlement — heightened gamma/pinning risk after 13:30 IST."
        : "Weekly derivative expiry — expect elevated afternoon volatility and stop sweeps.",
    });
  } else {
    events.push({
      type: "NSE_EXPIRY",
      severity: "INFO",
      title: expiry.isMonthlyExpiry
        ? `Next NSE Monthly Expiry in ${expiry.daysAway}d`
        : `Next NSE Weekly Expiry in ${expiry.daysAway}d`,
      dateIst: expiry.expiryYmd,
      detail: `Scheduled NSE derivative settlement on ${expiry.expiryYmd}.`,
    });
  }

  // B. RBI MPC Policy Window (scheduled calendar + verified RBI headline check)
  const scheduledRbi = SCHEDULED_RBI_MPC_WINDOWS.find(
    (w) => w.month === month && day >= w.startDay && day <= w.endDay
  );
  const headlines = (params.newsHeadlines ?? []).filter((h) => typeof h === "string" && h.trim().length > 0);
  const rbiHeadline = headlines.find((h) =>
    /\b(rbi|reserve bank|mpc|monetary policy|repo rate|governor)\b/i.test(h)
  );
  const rbiPolicyWindowActive = Boolean(scheduledRbi || rbiHeadline);

  if (scheduledRbi) {
    events.push({
      type: "RBI_MPC",
      severity: "HIGH",
      title: scheduledRbi.label,
      dateIst: istDateYmd,
      detail: `Bi-monthly RBI MPC policy window (${yearStr}-${monthStr}-${String(scheduledRbi.startDay).padStart(2, "0")} to ${String(scheduledRbi.endDay).padStart(2, "0")}) — rate-sensitive gap/spike risk.`,
    });
  } else if (rbiHeadline) {
    events.push({
      type: "RBI_MPC",
      severity: "HIGH",
      title: "Live RBI Policy / Rate Headline Detected",
      dateIst: istDateYmd,
      detail: rbiHeadline.slice(0, 140),
    });
  }

  // C. Corporate Results / Earnings / Board Meetings (strictly from verified live headlines)
  const cleanSym = (params.symbol ?? "").trim().toUpperCase();
  let symbolResultsDetected = false;
  const resultsRegex =
    /\b(q[1-4]\s*(fy\d{2})?|quarterly\s+results?|earnings|net\s+profit|pat\s+jumps?|pat\s+falls?|board\s+meeting|dividend|agm|bonus\s+issue|stock\s+split|guidance)\b/i;

  for (const headline of headlines) {
    if (!resultsRegex.test(headline)) continue;
    const matchesSymbol =
      !cleanSym ||
      headline.toUpperCase().includes(cleanSym) ||
      headlines.length <= 3;
    if (matchesSymbol) {
      symbolResultsDetected = true;
      events.push({
        type: "RESULTS_EARNINGS",
        severity: "HIGH",
        title: cleanSym ? `${cleanSym} Results / Earnings Catalyst` : "Corporate Results / Earnings Headline",
        dateIst: istDateYmd,
        detail: headline.slice(0, 150),
      });
      break;
    }
  }

  let riskLevel: EventRiskLevel = "CLEAR";
  if (symbolResultsDetected || rbiPolicyWindowActive || (isExpiryDay && expiry.isMonthlyExpiry)) {
    riskLevel = "HIGH_EVENT_RISK";
  } else if (isExpiryDay) {
    riskLevel = "EXPIRY_VOLATILITY";
  }

  const summary =
    riskLevel === "HIGH_EVENT_RISK"
      ? `HIGH EVENT RISK: ${events
          .filter((e) => e.severity === "HIGH")
          .map((e) => e.title)
          .join(" · ")}`
      : riskLevel === "EXPIRY_VOLATILITY"
        ? `Expiry Day (${expiry.expiryYmd}) — tighten stop discipline; no verified earnings/RBI block.`
        : `Clear calendar — next NSE expiry ${expiry.expiryYmd} (${expiry.daysAway}d); no verified results or RBI window active.`;

  return {
    asOfIstDate: istDateYmd,
    riskLevel,
    isExpiryDay,
    isMonthlyExpiry: expiry.isMonthlyExpiry,
    nextExpiryDateIst: expiry.expiryYmd,
    daysToWeeklyExpiry: expiry.daysAway,
    rbiPolicyWindowActive,
    symbolResultsDetected,
    events,
    summary,
  };
}

/**
 * 5. OPTIONAL F&O OI CONTEXT — UNAVAILABLE FACTORY
 * Always returns explicit `status: "unavailable"` with null numeric fields. NEVER estimates.
 */
export function createUnavailableFnoOiContext(
  symbol: string,
  isFnoEligible: boolean,
  reason?: string
): FnoOiContext {
  return {
    available: false,
    status: "unavailable",
    symbol: symbol.toUpperCase(),
    isFnoEligible,
    source: "Optional NSE F&O OI Adapter",
    asOfIso: null,
    pcr: null,
    maxPain: null,
    totalCallOi: null,
    totalPutOi: null,
    callOiChange: null,
    putOiChange: null,
    oiInterpretation: "unavailable",
    reason:
      reason ??
      (isFnoEligible
        ? "Live NSE option-chain OI feed unavailable — shown as unavailable (never estimated)."
        : `${symbol.toUpperCase()} is cash-only / non-F&O — F&O OI context unavailable (never estimated).`),
  };
}

/**
 * 6. SETUP QUALITY SCORE (STRICTLY SEPARATE FROM OUTCOME PROBABILITIES)
 *
 * Scores structural confluence only (0–100, Grade A–F) across 5 transparent components:
 * - Price Structure & Trigger Close (max 25)
 * - Time-of-Day Relative Volume (max 25)
 * - Nifty & Sector Relative Strength (max 20)
 * - Market Regime Alignment (max 20)
 * - Event Calendar Clarity (max 10)
 */
export function computeSetupQualityScore(params: {
  direction: "BUY" | "SHORT";
  hasCloseBeyondLevel: boolean;
  hasRetestOrCleanClose: boolean;
  vwapAligned: boolean;
  todRvol: TimeOfDayRvolResult;
  relativeStrength: RelativeStrengthResult;
  regime: RegimeAssessment;
  eventCalendar: EventCalendarAssessment;
  isOverextended: boolean;
  isStale: boolean;
}): SetupQualityAssessment {
  const factors: SetupQualityFactor[] = [];
  const isBuy = params.direction === "BUY";

  // 1. Structure & Trigger (25 pts)
  let structurePts = 0;
  if (params.hasCloseBeyondLevel) structurePts += 11;
  if (params.hasRetestOrCleanClose) structurePts += 7;
  if (params.vwapAligned) structurePts += 7;
  if (params.isOverextended) structurePts = Math.max(0, structurePts - 15);
  factors.push({
    name: "Price Structure & VWAP",
    points: structurePts,
    maxPoints: 25,
    detail: params.isOverextended
      ? "Overextended >1.5x ATR past trigger"
      : `${params.hasCloseBeyondLevel ? "Confirmed bar close" : "Trigger forming"}${params.vwapAligned ? " · VWAP aligned" : " · VWAP unaligned"}`,
  });

  // 2. Time-of-Day Relative Volume (25 pts)
  const rvol = params.todRvol.todRvol;
  let volPts = 0;
  if (rvol !== null) {
    if (rvol >= 1.8) volPts = 25;
    else if (rvol >= 1.4) volPts = 20;
    else if (rvol >= 1.15) volPts = 14;
    else if (rvol >= 0.9) volPts = 7;
    else volPts = 2;
  }
  factors.push({
    name: "Time-of-Day RVOL",
    points: volPts,
    maxPoints: 25,
    detail:
      rvol !== null
        ? `${rvol.toFixed(2)}x (${params.todRvol.basis === "TIME_OF_DAY" ? `same ${params.todRvol.slotLabelIst} across ${params.todRvol.priorSessionsSampled} sessions` : "rolling 20-bar fallback"})`
        : "Volume baseline unavailable",
  });

  // 3. Relative Strength vs Nifty & Sector (20 pts)
  const rs = params.relativeStrength.compositeRsPct;
  let rsPts = 10; // Neutral baseline when unavailable
  if (rs !== null) {
    const directionalRs = isBuy ? rs : -rs;
    if (directionalRs >= 1.0) rsPts = 20;
    else if (directionalRs >= 0.4) rsPts = 16;
    else if (directionalRs >= -0.25) rsPts = 10;
    else if (directionalRs >= -0.75) rsPts = 4;
    else rsPts = 0;
  }
  factors.push({
    name: "Nifty & Sector RS",
    points: rsPts,
    maxPoints: 20,
    detail: params.relativeStrength.summary,
  });

  // 4. Multi-Factor Regime Alignment (20 pts)
  let regimePts = 10;
  if (params.regime.regime === "HIGH_VOLATILITY_RISK_OFF") {
    regimePts = 0;
  } else if (
    (isBuy && params.regime.regime === "TRENDING_BULL") ||
    (!isBuy && params.regime.regime === "TRENDING_BEAR")
  ) {
    regimePts = 20;
  } else if (params.regime.regime === "RANGE_BOUND") {
    regimePts = 12;
  } else if (
    (isBuy && params.regime.regime === "TRENDING_BEAR") ||
    (!isBuy && params.regime.regime === "TRENDING_BULL")
  ) {
    regimePts = 2;
  }
  factors.push({
    name: "Market Regime (VIX/Breadth/ADX)",
    points: regimePts,
    maxPoints: 20,
    detail: `${params.regime.regime} · VIX ${params.regime.vixLevel !== null ? params.regime.vixLevel.toFixed(1) : "N/A"} · ADX ${params.regime.niftyAdx14 !== null ? params.regime.niftyAdx14.toFixed(1) : "N/A"}`,
  });

  // 5. Event Calendar Clarity (10 pts)
  let eventPts = 10;
  if (params.eventCalendar.riskLevel === "HIGH_EVENT_RISK") eventPts = 0;
  else if (params.eventCalendar.riskLevel === "EXPIRY_VOLATILITY") eventPts = 6;
  factors.push({
    name: "Event Calendar Clarity",
    points: eventPts,
    maxPoints: 10,
    detail: params.eventCalendar.summary,
  });

  let rawScore = factors.reduce((s, f) => s + f.points, 0);
  if (params.isStale) rawScore = Math.min(rawScore, 20);
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  const grade: SetupQualityAssessment["grade"] =
    score >= 82 ? "A" : score >= 68 ? "B" : score >= 52 ? "C" : score >= 36 ? "D" : "F";

  return {
    score,
    grade,
    factors,
    disclaimer:
      "Setup Quality Score (0–100) measures structural confluence only — NOT win probability (see separate Outcome Probabilities).",
  };
}

/**
 * 7. TRADE REJECTION ENGINE ("Why no trade?")
 *
 * Evaluates every candidate against ordered hard gates.
 * Default decision is NO TRADE unless EVERY required gate passes.
 */
export function evaluateTradeRejectionGates(params: {
  symbol: string;
  direction: "BUY" | "SHORT";
  strategyId: string;
  rawStage: string;
  isInvalidated: boolean;
  isStale: boolean;
  hasCompleteOhlcv: boolean;
  isStrategyAutoDisabled: boolean;
  isOverextended: boolean;
  extensionAtr: number;
  sizing: PositionSizingResult;
  todRvol: TimeOfDayRvolResult;
  relativeStrength: RelativeStrengthResult;
  regime: RegimeAssessment;
  eventCalendar: EventCalendarAssessment;
}): TradeRejectionReport {
  const gates: RejectionGateResult[] = [];
  const isBuy = params.direction === "BUY";

  // Gate 1: Data Freshness & Closed Candles
  const dataPassed = !params.isStale && params.hasCompleteOhlcv;
  gates.push({
    gateId: "DATA_FRESHNESS",
    label: "Closed Candles & Feed Freshness",
    passed: dataPassed,
    severity: "HARD_BLOCK",
    measuredValue: params.isStale ? "STALE" : params.hasCompleteOhlcv ? "VERIFIED" : "INCOMPLETE",
    reason: dataPassed
      ? "Verified closed OHLCV feed within freshness window."
      : params.isStale
        ? "Candle feed is stale beyond freshness tolerance — entries blocked."
        : "Incomplete OHLCV or missing volume bars — entries blocked.",
  });

  // Gate 2: Phase 3 Walk-Forward Auto-Disabled Guard
  const stratPassed = !params.isStrategyAutoDisabled;
  gates.push({
    gateId: "STRATEGY_VALIDATION",
    label: "Walk-Forward Strategy Guard",
    passed: stratPassed,
    severity: "HARD_BLOCK",
    measuredValue: stratPassed ? "ACTIVE" : "AUTO-DISABLED",
    reason: stratPassed
      ? `${params.strategyId} not auto-disabled in latest walk-forward validation.`
      : `${params.strategyId} is AUTO-DISABLED by Phase 3 walk-forward validation (negative out-of-sample net expectancy after Groww costs).`,
  });

  // Gate 3: Risk & Capital Gatekeeper (₹2,500 capital / ₹50 risk / ₹100 daily cap / >=1.5R net)
  const riskPassed = params.sizing.allowed;
  gates.push({
    gateId: "RISK_CAPITAL_GATEKEEPER",
    label: "Risk & Capital Gatekeeper (₹2,500 / ₹50 / ₹100)",
    passed: riskPassed,
    severity: "HARD_BLOCK",
    measuredValue: riskPassed
      ? `${params.sizing.quantity} sh · ₹${params.sizing.netRiskInr.toFixed(1)} risk · ${params.sizing.netRiskRewardT1.toFixed(2)}R`
      : `BLOCKED (${params.sizing.netRiskRewardT1.toFixed(2)}R)`,
    reason: riskPassed
      ? `Fits ₹2,500 margin & ₹50 max risk cap (${params.sizing.quantity} shares, net ${params.sizing.netRiskRewardT1.toFixed(2)}R after Groww costs).`
      : params.sizing.rejectionReasons[0] ?? "Failed capital, max risk, or net R:R gate.",
  });

  // Gate 4: Anti-Chasing Overextension Guard
  const extPassed = !params.isOverextended;
  gates.push({
    gateId: "OVEREXTENSION_GUARD",
    label: "Anti-Chasing Extension (<=1.5x ATR)",
    passed: extPassed,
    severity: "HARD_BLOCK",
    measuredValue: `${params.extensionAtr.toFixed(2)}x ATR`,
    reason: extPassed
      ? `Entry is ${params.extensionAtr.toFixed(2)}x ATR from trigger (within 1.5x ATR limit).`
      : `Overextended ${params.extensionAtr.toFixed(2)}x ATR past trigger level — do not chase.`,
  });

  // Gate 5: Time-of-Day Relative Volume (TOD-RVOL)
  const rvolVal = params.todRvol.todRvol;
  const rvolThreshold = 1.05;
  const rvolPassed = rvolVal !== null && rvolVal >= rvolThreshold;
  gates.push({
    gateId: "TOD_RVOL_CONFIRMATION",
    label: "Time-of-Day Relative Volume (>=1.05x)",
    passed: rvolPassed,
    severity: "HARD_BLOCK",
    measuredValue:
      rvolVal !== null
        ? `${rvolVal.toFixed(2)}x (${params.todRvol.basis === "TIME_OF_DAY" ? "TOD" : "Roll"})`
        : "UNAVAILABLE",
    reason: rvolPassed
      ? `Volume expanding at ${rvolVal!.toFixed(2)}x (${params.todRvol.basis === "TIME_OF_DAY" ? `same ${params.todRvol.slotLabelIst} baseline` : "20-bar rolling fallback"}).`
      : rvolVal === null
        ? "Volume baseline unavailable — cannot confirm participation."
        : `Time-of-day RVOL (${rvolVal.toFixed(2)}x) below ${rvolThreshold}x institutional participation floor.`,
  });

  // Gate 6: Nifty & Sector Relative Strength Alignment
  const compositeRs = params.relativeStrength.compositeRsPct;
  const directionalRs = compositeRs !== null ? (isBuy ? compositeRs : -compositeRs) : null;
  const rsPassed = directionalRs === null || directionalRs >= -0.75;
  gates.push({
    gateId: "RELATIVE_STRENGTH_ALIGNMENT",
    label: "Nifty & Sector Relative Strength",
    passed: rsPassed,
    severity: "HARD_BLOCK",
    measuredValue:
      compositeRs !== null
        ? `${compositeRs >= 0 ? "+" : ""}${compositeRs.toFixed(2)}% (${params.relativeStrength.status})`
        : "UNAVAILABLE",
    reason: rsPassed
      ? compositeRs !== null
        ? `Relative strength compatible with ${params.direction} (${params.relativeStrength.summary}).`
        : "Relative strength benchmark unavailable — neutral pass."
      : `Severe relative weakness/strength conflict for ${params.direction}: composite RS ${compositeRs!.toFixed(2)}% opposes trade direction.`,
  });

  // Gate 7: Multi-Factor Regime Engine (VIX + Breadth + Nifty ADX)
  const regimeAllowed =
    params.regime.regime !== "HIGH_VOLATILITY_RISK_OFF" &&
    (params.regime.allowedDirections.length === 0 ||
      params.regime.allowedDirections.includes(params.direction));
  const regimePassed =
    params.regime.regime !== "HIGH_VOLATILITY_RISK_OFF" && regimeAllowed;
  gates.push({
    gateId: "REGIME_ENGINE_ALIGNMENT",
    label: "Market Regime (VIX / Breadth / ADX)",
    passed: regimePassed,
    severity: "HARD_BLOCK",
    measuredValue: `${params.regime.regime}${params.regime.vixLevel !== null ? ` · VIX ${params.regime.vixLevel.toFixed(1)}` : ""}`,
    reason: regimePassed
      ? `${params.direction} permitted under ${params.regime.regime} regime.`
      : params.regime.regime === "HIGH_VOLATILITY_RISK_OFF"
        ? `Blocked by HIGH_VOLATILITY_RISK_OFF regime (India VIX ${params.regime.vixLevel?.toFixed(2) ?? ">=24"}).`
        : `Counter-trend ${params.direction} blocked in ${params.regime.regime} regime (Nifty ADX ${params.regime.niftyAdx14?.toFixed(1) ?? "—"}).`,
  });

  // Gate 8: Event Calendar Risk (Results / RBI MPC / Monthly Expiry)
  const eventPassed = params.eventCalendar.riskLevel !== "HIGH_EVENT_RISK";
  gates.push({
    gateId: "EVENT_CALENDAR_RISK",
    label: "Event Calendar (Expiry / RBI / Results)",
    passed: eventPassed,
    severity: "HARD_BLOCK",
    measuredValue: params.eventCalendar.riskLevel,
    reason: eventPassed
      ? params.eventCalendar.summary
      : `Blocked by ${params.eventCalendar.summary}`,
  });

  // Gate 9: Signal Lifecycle Confirmation Stage
  const stagePassed = !params.isInvalidated && params.rawStage === "CONFIRMED";
  gates.push({
    gateId: "ENTRY_STAGE_CONFIRMATION",
    label: "Strategy Confirmation Stage",
    passed: stagePassed,
    severity: "HARD_BLOCK",
    measuredValue: params.isInvalidated ? "INVALIDATED" : params.rawStage,
    reason: stagePassed
      ? "Candle close, VWAP, and volume confirmation satisfied for ENTRY READY."
      : params.isInvalidated
        ? "Setup invalidated by price snapping back through structural level."
        : `Setup is only in '${params.rawStage}' stage — waiting for full bar close & confirmation before entry.`,
  });

  const failedGates = gates.filter((g) => !g.passed);
  const passedGates = gates.filter((g) => g.passed);
  const accepted = failedGates.length === 0;

  return {
    accepted,
    decision: accepted ? "APPROVED" : "NO TRADE",
    primaryReason: accepted
      ? "All 9 Phase 4 Signal Quality, Regime, Calendar & Risk gates passed."
      : `${failedGates[0].label}: ${failedGates[0].reason}`,
    failedGates,
    passedGates,
  };
}
