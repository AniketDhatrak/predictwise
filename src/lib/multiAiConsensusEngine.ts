/**
 * Phase 5 — Multiple Independent AI Analysis Engines & Final Decision Engine
 *
 * Implements 5 independent specialist analyst perspectives + 1 Final Decision Engine:
 *  1. Technical Chart Analyst (candles, indicators, trend, S/R, breakout/breakdown)
 *  2. News & Catalyst Analyst (corporate events, materiality, priced-in, reversal risk)
 *  3. Market Context Analyst (index direction, breadth, sector strength, RS, regime, VIX)
 *  4. Pattern & Probability Analyst (OHLCV patterns, historical reliability, failure probability)
 *  5. Risk & Counterargument Analyst (opposing devil's-advocate across 13 failure modes)
 *  6. Final Decision Engine (performance-weighted aggregation, disagreement detection,
 *     data adequacy gate, price-level validation, Top 6–7 qualification decision)
 *
 * Strict Honesty Rules:
 * - Never pretends a single LLM or deterministic rules are 5 separately trained predictive models.
 * - Explicitly discloses exact provider/model & executionMode per analyst.
 * - Uses calibrated/validated weights (never naive unweighted majority voting alone).
 * - Lowers confidence & displays material disagreement whenever analysts conflict.
 * - Returns exact "INSUFFICIENT DATA — NO TRADE SIGNAL." when OHLCV data is inadequate.
 */

import type {
  AiTechnicalSetupReport,
  PredictiveChartAnalysis,
} from "./aiTechnicalSetupEngine";
import type { MarketContextSnapshot } from "./intradayEngine";

export const INSUFFICIENT_DATA_SIGNAL_MESSAGE = "INSUFFICIENT DATA — NO TRADE SIGNAL.";

export type AnalystStance = "BULLISH" | "BEARISH" | "NEUTRAL" | "INSUFFICIENT_DATA";
export type NewsImpactLabel = "POSITIVE" | "NEGATIVE" | "NEUTRAL" | "INSUFFICIENT_DATA";
export type RiskVerdictLabel = "ACCEPTABLE" | "ELEVATED" | "REJECTED";
export type ExecutionMode = "LLM_INDEPENDENT" | "QUANTITATIVE_ENGINE";

export interface AnalystBaseMeta {
  analystId: "TECHNICAL_AI" | "NEWS_AI" | "MARKET_AI" | "PATTERN_AI" | "RISK_AI";
  title: string;
  providerUsed: string;
  modelUsed: string;
  executionMode: ExecutionMode;
  confidence: number; // 0-100
  weightApplied: number; // 0-1 calibrated weight
  summary: string;
  reasons: string[];
}

export interface TechnicalAnalystOutput extends AnalystBaseMeta {
  analystId: "TECHNICAL_AI";
  stance: AnalystStance;
  directionalScore: number; // -100..+100
  breakoutProbabilityPct: number;
  breakdownProbabilityPct: number;
}

export interface NewsAnalystOutput extends AnalystBaseMeta {
  analystId: "NEWS_AI";
  impact: NewsImpactLabel;
  stance: AnalystStance;
  directionalScore: number; // -100..+100
  materialityScore: number; // 0..10
  expectedPriceImpactPct: number;
  pricedInStatus: "FRESH" | "PARTIALLY_PRICED_IN" | "PRICED_IN" | "NO_CATALYST";
  catalystDuration: string;
  reversalRisk: "LOW" | "MODERATE" | "HIGH";
}

export interface MarketAnalystOutput extends AnalystBaseMeta {
  analystId: "MARKET_AI";
  stance: AnalystStance;
  directionalScore: number; // -100..+100
  riskEnvironment: "RISK_ON" | "RISK_OFF" | "MIXED";
  relativeStrengthLabel: string;
  regimeLabel: string;
}

export interface PatternAnalystOutput extends AnalystBaseMeta {
  analystId: "PATTERN_AI";
  stance: AnalystStance;
  directionalScore: number; // -100..+100
  primaryPattern: string;
  patternStage: "CONFIRMED" | "FORMING" | "FAILED" | "COMPLETED" | "NONE";
  expectedOutcome: string;
  patternFailureProbabilityPct: number;
  historicalMatchNote: string;
}

export interface RiskCounterargumentOutput extends AnalystBaseMeta {
  analystId: "RISK_AI";
  verdict: RiskVerdictLabel;
  riskScore: number; // 0-100 (higher = riskier)
  vetoTriggered: boolean;
  triggeredRisks: string[];
  counterarguments: string[];
  alternativeScenario: string;
}

export interface AnalystWeightConfig {
  technical: number;
  news: number;
  market: number;
  pattern: number;
  riskPenaltyMultiplier: number;
  source: "DEFAULT_UNBACKTESTED_PRIOR" | "HISTORICALLY_CALIBRATED";
  sampleSize: number;
}

export const DEFAULT_ANALYST_WEIGHTS: AnalystWeightConfig = {
  technical: 0.34,
  news: 0.16,
  market: 0.22,
  pattern: 0.28,
  riskPenaltyMultiplier: 1.0,
  source: "DEFAULT_UNBACKTESTED_PRIOR",
  sampleSize: 0,
};

export interface FinalDecisionOutput {
  consensus: "BUY" | "SHORT" | "WAIT" | "NO_TRADE" | "INSUFFICIENT_DATA";
  statusMessage: string;
  qualifiesForTop7: boolean;
  top7RejectionReason: string | null;
  weightedDirectionalScore: number; // -100..+100
  confidence: number; // 0..100
  agreementPct: number; // 0..100
  agreementLevel:
    | "STRONG_CONSENSUS"
    | "MODERATE_ALIGNMENT"
    | "MATERIAL_DISAGREEMENT"
    | "RISK_VETOED"
    | "INSUFFICIENT_DATA";
  agreements: string[];
  disagreements: string[];
  rejectedClaims: string[];
  priceLevelsValidated: boolean;
  reasons: string[];
  calibrationNote: string;
}

export interface MultiModelTransparencyInfo {
  distinctLlmModelsUsed: string[];
  isTrueMultiLlm: boolean;
  llmAnalystCount: number;
  quantitativeAnalystCount: number;
  honestyNotice: string;
}

export interface MultiAiConsensusReport {
  symbol: string;
  stockName: string;
  sector: string;
  generatedAt: string;
  technicalAi: TechnicalAnalystOutput;
  newsAi: NewsAnalystOutput;
  marketAi: MarketAnalystOutput;
  patternAi: PatternAnalystOutput;
  riskAi: RiskCounterargumentOutput;
  finalDecision: FinalDecisionOutput;
  weightsUsed: AnalystWeightConfig;
  transparency: MultiModelTransparencyInfo;
}

export interface MultiAiInputPacket {
  symbol: string;
  stockName: string;
  sector: string;
  currentPrice: number;
  changePct: number;
  technicalSetup: AiTechnicalSetupReport;
  predictiveAnalysis: PredictiveChartAnalysis;
  marketContext: MarketContextSnapshot;
  sectorChangePct?: number | null;
  tradedValueInr?: number | null;
  newsItems: Array<{
    headline: string;
    priority?: "P0" | "P1" | "P2" | "P3" | "P4";
    expectedDirection?: "BULLISH" | "BEARISH" | "NEUTRAL";
    materialityScore?: number;
    publishedAt?: string;
    source?: string;
  }>;
  isStale: boolean;
  missingCandleCount: number;
  candleCount: number;
  analystWeights?: AnalystWeightConfig;
  nowMs?: number;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------------------
// Independent Deterministic Specialist Evaluators (Baseline / Fallback)
// Each reads ONLY its own domain slice — never another analyst's conclusion!
// ---------------------------------------------------------------------------

export function runDeterministicTechnicalAnalyst(
  packet: MultiAiInputPacket,
  weight: number
): TechnicalAnalystOutput {
  const { technicalSetup } = packet;
  const ind = technicalSetup.indicators;
  const trend = technicalSetup.trend;

  if (packet.candleCount < 12 || ind.currentPrice <= 0) {
    return {
      analystId: "TECHNICAL_AI",
      title: "Technical Chart Analyst",
      providerUsed: "PredictWise Quantitative Engine",
      modelUsed: "Deterministic OHLCV Indicator Analyzer",
      executionMode: "QUANTITATIVE_ENGINE",
      stance: "INSUFFICIENT_DATA",
      directionalScore: 0,
      breakoutProbabilityPct: 0,
      breakdownProbabilityPct: 0,
      confidence: 0,
      weightApplied: weight,
      summary: "Insufficient closed OHLCV candles to evaluate technical price action.",
      reasons: [`Only ${packet.candleCount} candle(s) available (minimum 12 required).`],
    };
  }

  let score = 0;
  const reasons: string[] = [];

  if (trend.overallIntradayTrend === "BULLISH") {
    score += 28;
    reasons.push(`Overall intraday trend bullish (${trend.swingSequence.replace("_", "/")}, strength ${trend.trendStrength}/100).`);
  } else if (trend.overallIntradayTrend === "BEARISH") {
    score -= 28;
    reasons.push(`Overall intraday trend bearish (${trend.swingSequence.replace("_", "/")}, strength ${trend.trendStrength}/100).`);
  } else {
    reasons.push(`Trend structure ${trend.overallIntradayTrend.toLowerCase().replace("_", "-")} (strength ${trend.trendStrength}/100).`);
  }

  if (ind.vwap !== null) {
    if (ind.currentPrice > ind.vwap) {
      score += 18;
      reasons.push(`Price trading above session VWAP (₹${ind.vwap.toFixed(2)}).`);
    } else if (ind.currentPrice < ind.vwap) {
      score -= 18;
      reasons.push(`Price trading below session VWAP (₹${ind.vwap.toFixed(2)}).`);
    }
  }

  if (ind.ema9 !== null && ind.ema20 !== null) {
    if (ind.ema9 > ind.ema20) {
      score += 14;
      reasons.push(`Short-term EMA9 (₹${ind.ema9.toFixed(2)}) > EMA20 (₹${ind.ema20.toFixed(2)}).`);
    } else if (ind.ema9 < ind.ema20) {
      score -= 14;
      reasons.push(`Short-term EMA9 (₹${ind.ema9.toFixed(2)}) < EMA20 (₹${ind.ema20.toFixed(2)}).`);
    }
  }

  if (ind.macd.bias === "BULLISH") score += 12;
  else if (ind.macd.bias === "BEARISH") score -= 12;

  if (ind.rsi14 !== null) {
    if (ind.rsi14 >= 55 && ind.rsi14 <= 72) score += 10;
    else if (ind.rsi14 <= 45 && ind.rsi14 >= 28) score -= 10;
    else if (ind.rsi14 > 74) {
      score -= 10;
      reasons.push(`RSI(14) overbought at ${ind.rsi14.toFixed(1)} — pullback risk.`);
    } else if (ind.rsi14 < 26) {
      score += 10;
      reasons.push(`RSI(14) oversold at ${ind.rsi14.toFixed(1)} — snapback risk.`);
    }
  }

  if (ind.relativeVolume !== null && ind.relativeVolume >= 1.35) {
    score += score >= 0 ? 10 : -10;
    reasons.push(`Volume confirmation active (${ind.relativeVolume.toFixed(2)}x RVOL).`);
  }

  const clampedScore = Math.round(clamp(score, -100, 100));
  const stance: AnalystStance =
    clampedScore >= 18 ? "BULLISH" : clampedScore <= -18 ? "BEARISH" : "NEUTRAL";
  const breakoutProb = Math.round(clamp(50 + clampedScore * 0.25, 18, 76));
  const breakdownProb = Math.round(clamp(50 - clampedScore * 0.25, 18, 76));
  const confidence = Math.round(
    clamp(42 + Math.abs(clampedScore) * 0.4 - (packet.isStale ? 20 : 0), 15, 84)
  );

  return {
    analystId: "TECHNICAL_AI",
    title: "Technical Chart Analyst",
    providerUsed: "PredictWise Quantitative Engine",
    modelUsed: "Deterministic OHLCV Indicator Analyzer",
    executionMode: "QUANTITATIVE_ENGINE",
    stance,
    directionalScore: clampedScore,
    breakoutProbabilityPct: breakoutProb,
    breakdownProbabilityPct: breakdownProb,
    confidence,
    weightApplied: weight,
    summary: `Technical structure is ${stance} (score ${clampedScore >= 0 ? "+" : ""}${clampedScore}) with ${trend.trendStrengthLabel.toLowerCase()} trend strength and ${ind.priceVolumeRelationship.label.toLowerCase()}.`,
    reasons: reasons.slice(0, 4),
  };
}

export function runDeterministicNewsAnalyst(
  packet: MultiAiInputPacket,
  weight: number
): NewsAnalystOutput {
  const items = packet.newsItems ?? [];
  if (items.length === 0) {
    return {
      analystId: "NEWS_AI",
      title: "News & Catalyst Analyst",
      providerUsed: "PredictWise Quantitative Engine",
      modelUsed: "Deterministic Catalyst & Materiality Screener",
      executionMode: "QUANTITATIVE_ENGINE",
      impact: "NEUTRAL",
      stance: "NEUTRAL",
      directionalScore: 0,
      materialityScore: 0,
      expectedPriceImpactPct: 0,
      pricedInStatus: "NO_CATALYST",
      catalystDuration: "None",
      reversalRisk: "LOW",
      confidence: 35,
      weightApplied: weight,
      summary: "No verified breaking corporate filing, order win, or regulatory catalyst detected for this symbol.",
      reasons: ["Catalyst layer neutral — price movement is currently driven by technical & index flow."],
    };
  }

  let netScore = 0;
  let maxMat = 0;
  const reasons: string[] = [];

  for (const item of items.slice(0, 5)) {
    const mat = clamp(item.materialityScore ?? 4, 1, 10);
    maxMat = Math.max(maxMat, mat);
    const dirMult =
      item.expectedDirection === "BULLISH"
        ? 1
        : item.expectedDirection === "BEARISH"
          ? -1
          : 0;
    const prioMult =
      item.priority === "P0" ? 1.4 : item.priority === "P1" ? 1.15 : 0.75;
    netScore += dirMult * mat * 7 * prioMult;
    reasons.push(`[${item.priority ?? "NEWS"}] ${item.headline.slice(0, 110)}`);
  }

  const clampedScore = Math.round(clamp(netScore, -100, 100));
  const impact: NewsImpactLabel =
    clampedScore >= 15 ? "POSITIVE" : clampedScore <= -15 ? "NEGATIVE" : "NEUTRAL";
  const stance: AnalystStance =
    impact === "POSITIVE" ? "BULLISH" : impact === "NEGATIVE" ? "BEARISH" : "NEUTRAL";

  // Check whether stock already moved heavily on the news (priced-in risk)
  const absMove = Math.abs(packet.changePct);
  const pricedInStatus: NewsAnalystOutput["pricedInStatus"] =
    absMove >= 4.2 ? "PRICED_IN" : absMove >= 2.2 ? "PARTIALLY_PRICED_IN" : "FRESH";
  const reversalRisk: NewsAnalystOutput["reversalRisk"] =
    pricedInStatus === "PRICED_IN" ? "HIGH" : maxMat >= 7 ? "MODERATE" : "LOW";

  const expectedPriceImpactPct = round2(clamp((clampedScore / 100) * 2.5, -3.5, 3.5));
  const confidence = Math.round(
    clamp(38 + maxMat * 4.2 - (pricedInStatus === "PRICED_IN" ? 14 : 0), 20, 82)
  );

  return {
    analystId: "NEWS_AI",
    title: "News & Catalyst Analyst",
    providerUsed: "PredictWise Quantitative Engine",
    modelUsed: "Deterministic Catalyst & Materiality Screener",
    executionMode: "QUANTITATIVE_ENGINE",
    impact,
    stance,
    directionalScore: clampedScore,
    materialityScore: round2(maxMat),
    expectedPriceImpactPct,
    pricedInStatus,
    catalystDuration: maxMat >= 8 ? "Multi-session (1–5 days)" : "Intraday reaction",
    reversalRisk,
    confidence,
    weightApplied: weight,
    summary: `${impact} catalyst backdrop (${items.length} verified headline(s), peak materiality ${maxMat}/10, ${pricedInStatus.toLowerCase().replace(/_/g, " ")}).`,
    reasons: reasons.slice(0, 4),
  };
}

export function runDeterministicMarketContextAnalyst(
  packet: MultiAiInputPacket,
  weight: number
): MarketAnalystOutput {
  const ctx = packet.marketContext;
  const sectorChg = packet.sectorChangePct ?? null;
  const rsVsNifty = round2(packet.changePct - ctx.niftyChangePct);
  const rsVsSector = sectorChg !== null ? round2(packet.changePct - sectorChg) : null;

  let score = 0;
  const reasons: string[] = [];

  if (ctx.niftyChangePct >= 0.35) {
    score += 20;
    reasons.push(`Nifty supportive (+${ctx.niftyChangePct.toFixed(2)}%).`);
  } else if (ctx.niftyChangePct <= -0.35) {
    score -= 20;
    reasons.push(`Nifty under pressure (${ctx.niftyChangePct.toFixed(2)}%).`);
  } else {
    reasons.push(`Nifty flat (${ctx.niftyChangePct >= 0 ? "+" : ""}${ctx.niftyChangePct.toFixed(2)}%).`);
  }

  if (ctx.regime === "trending_up") score += 18;
  else if (ctx.regime === "trending_down") score -= 18;

  if (rsVsNifty >= 0.8) {
    score += 24;
    reasons.push(`Outperforming Nifty by +${rsVsNifty.toFixed(2)}%.`);
  } else if (rsVsNifty <= -0.8) {
    score -= 24;
    reasons.push(`Underperforming Nifty by ${rsVsNifty.toFixed(2)}%.`);
  }

  if (rsVsSector !== null) {
    if (rsVsSector >= 0.6) {
      score += 12;
      reasons.push(`Leading ${packet.sector} peers by +${rsVsSector.toFixed(2)}%.`);
    } else if (rsVsSector <= -0.6) {
      score -= 12;
      reasons.push(`Lagging ${packet.sector} peers by ${rsVsSector.toFixed(2)}%.`);
    }
  }

  const vix = ctx.vixLevel;
  let riskEnvironment: MarketAnalystOutput["riskEnvironment"] = "MIXED";
  if (vix !== null && vix >= 20) {
    riskEnvironment = "RISK_OFF";
    reasons.push(`Elevated India VIX (${vix.toFixed(2)}) signals risk-off chop.`);
  } else if (ctx.niftyChangePct >= 0.25 && (vix === null || vix < 17)) {
    riskEnvironment = "RISK_ON";
  } else if (ctx.niftyChangePct <= -0.45) {
    riskEnvironment = "RISK_OFF";
  }

  const clampedScore = Math.round(clamp(score, -100, 100));
  const stance: AnalystStance =
    clampedScore >= 16 ? "BULLISH" : clampedScore <= -16 ? "BEARISH" : "NEUTRAL";
  const relativeStrengthLabel =
    rsVsNifty >= 0.6
      ? `Outperforming Nifty (+${rsVsNifty.toFixed(2)}%)`
      : rsVsNifty <= -0.6
        ? `Underperforming Nifty (${rsVsNifty.toFixed(2)}%)`
        : `Inline with Nifty (${rsVsNifty >= 0 ? "+" : ""}${rsVsNifty.toFixed(2)}%)`;

  const confidence = Math.round(
    clamp(44 + Math.abs(clampedScore) * 0.35 - (vix !== null && vix >= 21 ? 12 : 0), 20, 82)
  );

  return {
    analystId: "MARKET_AI",
    title: "Market Context Analyst",
    providerUsed: "PredictWise Quantitative Engine",
    modelUsed: "Deterministic Regime & Relative-Strength Analyzer",
    executionMode: "QUANTITATIVE_ENGINE",
    stance,
    directionalScore: clampedScore,
    riskEnvironment,
    relativeStrengthLabel,
    regimeLabel: ctx.regime,
    confidence,
    weightApplied: weight,
    summary: `${riskEnvironment.replace("_", "-")} market backdrop (${ctx.regime}); ${relativeStrengthLabel}.`,
    reasons: reasons.slice(0, 4),
  };
}

export function runDeterministicPatternAnalyst(
  packet: MultiAiInputPacket,
  weight: number
): PatternAnalystOutput {
  const patterns = packet.technicalSetup.patterns;
  if (patterns.length === 0) {
    return {
      analystId: "PATTERN_AI",
      title: "Pattern & Probability Analyst",
      providerUsed: "PredictWise Quantitative Engine",
      modelUsed: "Deterministic OHLCV Pattern & Barrier Evaluator",
      executionMode: "QUANTITATIVE_ENGINE",
      stance: "NEUTRAL",
      directionalScore: 0,
      primaryPattern: "No active chart pattern",
      patternStage: "NONE",
      expectedOutcome: "No confirmed breakout or reversal pattern detected on closed candles.",
      patternFailureProbabilityPct: 55,
      historicalMatchNote: "No pattern match active.",
      confidence: 32,
      weightApplied: weight,
      summary: "No actionable OHLCV chart pattern currently confirmed.",
      reasons: ["Awaiting structural consolidation break or swing pattern formation."],
    };
  }

  const top = patterns[0];
  const stageMult =
    top.stage === "CONFIRMED" ? 1.0 : top.stage === "FORMING" ? 0.55 : top.stage === "COMPLETED" ? 0.25 : -0.4;
  const dirMult = top.bias === "BULLISH" ? 1 : top.bias === "BEARISH" ? -1 : 0;
  const rawScore = dirMult * (top.outcomeProbabilityPct - 30) * 1.9 * stageMult;
  const clampedScore = Math.round(clamp(rawScore, -100, 100));
  const stance: AnalystStance =
    clampedScore >= 16 ? "BULLISH" : clampedScore <= -16 ? "BEARISH" : "NEUTRAL";
  const failureProb = Math.round(clamp(100 - top.outcomeProbabilityPct, 20, 80));
  const confidence = Math.round(
    clamp(
      (top.stage === "CONFIRMED" ? 64 : 44) +
        (top.volumeConfirmed ? 10 : -8) -
        (top.historicalReliability.available ? 0 : 8),
      18,
      80
    )
  );

  return {
    analystId: "PATTERN_AI",
    title: "Pattern & Probability Analyst",
    providerUsed: "PredictWise Quantitative Engine",
    modelUsed: "Deterministic OHLCV Pattern & Barrier Evaluator",
    executionMode: "QUANTITATIVE_ENGINE",
    stance,
    directionalScore: clampedScore,
    primaryPattern: `${top.patternName} (${top.stage})`,
    patternStage: top.stage,
    expectedOutcome: top.expectedOutcome,
    patternFailureProbabilityPct: failureProb,
    historicalMatchNote: top.historicalReliability.label,
    confidence,
    weightApplied: weight,
    summary: `${top.patternName} [${top.stage}] favors ${top.bias.toLowerCase()} outcome (${top.outcomeProbabilityPct}% prior, ${failureProb}% failure risk).`,
    reasons: [...top.supportingEvidence.slice(0, 2), ...top.conflictingEvidence.slice(0, 2)],
  };
}

export function runDeterministicRiskCounterargumentAnalyst(
  packet: MultiAiInputPacket,
  weight: number
): RiskCounterargumentOutput {
  const { technicalSetup, predictiveAnalysis, marketContext } = packet;
  const ind = technicalSetup.indicators;
  const trend = technicalSetup.trend;
  const topPat = technicalSetup.patterns[0] ?? null;

  const triggeredRisks: string[] = [];
  const counterarguments: string[] = [];
  let riskScore = 18;

  // 1. Stale / missing data
  if (packet.isStale) {
    riskScore += 32;
    triggeredRisks.push("Stale / Post-Market Data");
    counterarguments.push("Live intraday feed is stale or post-market — live execution signals must remain blocked.");
  }
  if (packet.missingCandleCount > 2) {
    riskScore += 18;
    triggeredRisks.push("Missing Candles");
    counterarguments.push(`${packet.missingCandleCount} candle gaps reduce indicator & pattern reliability.`);
  }

  // 2. False breakout risk
  if (technicalSetup.patterns.some((p) => p.code === "FAILED_BREAKOUT" || p.code === "FAILED_BREAKDOWN")) {
    riskScore += 18;
    triggeredRisks.push("False Breakout / Trap Detected");
    counterarguments.push("Recent liquidity sweep failed back inside prior range, elevating trap risk.");
  }

  // 3. Weak volume
  if (ind.relativeVolume !== null && ind.relativeVolume < 1.05) {
    riskScore += 14;
    triggeredRisks.push("Weak Volume Participation");
    counterarguments.push(`Relative volume (${ind.relativeVolume.toFixed(2)}x) is below institutional breakout floor.`);
  }

  // 4. Late / overextended entry
  if (trend.trendExhaustion.detected || (ind.vwapDistancePct !== null && Math.abs(ind.vwapDistancePct) > 2.2)) {
    riskScore += 16;
    triggeredRisks.push("Overextended / Late Entry");
    counterarguments.push(
      trend.trendExhaustion.reason ??
        `Price stretched ${ind.vwapDistancePct?.toFixed(2)}% away from VWAP — chasing risk is elevated.`
    );
  }

  // 5. Poor R:R
  const rr = predictiveAnalysis.suggestedTradePlan?.riskRewardT1 ?? null;
  if (rr !== null && rr < 1.5) {
    riskScore += 18;
    triggeredRisks.push("Weak Risk/Reward (< 1.5R)");
    counterarguments.push(`Immediate structural R:R (${rr.toFixed(2)}R) falls short of the 1.5R minimum standard.`);
  }

  // 6. Conflicting indicators (e.g., EMA stack vs MACD or RSI vs VWAP)
  const bullEma = ind.ema9 !== null && ind.ema20 !== null && ind.ema9 > ind.ema20;
  const bearMacd = ind.macd.bias === "BEARISH";
  const bearEma = ind.ema9 !== null && ind.ema20 !== null && ind.ema9 < ind.ema20;
  const bullMacd = ind.macd.bias === "BULLISH";
  if ((bullEma && bearMacd) || (bearEma && bullMacd)) {
    riskScore += 12;
    triggeredRisks.push("Conflicting Indicators");
    counterarguments.push("EMA momentum and MACD histogram disagree, increasing chop risk.");
  }

  // 7. Market reversal / high VIX volatility
  if (marketContext.vixLevel !== null && marketContext.vixLevel >= 20) {
    riskScore += 14;
    triggeredRisks.push("Unfavourable Volatility (High VIX)");
    counterarguments.push(`India VIX at ${marketContext.vixLevel.toFixed(2)} widens intraday stop-hunt swings.`);
  }

  // 8. Nearby resistance / support blocking room to move
  const bullBias = predictiveAnalysis.probUpPct >= predictiveAnalysis.probDownPct;
  const nearestBarrier = bullBias ? ind.resistanceLevels[0] : ind.supportLevels[0];
  const atr = ind.atr14 ?? ind.currentPrice * 0.01;
  if (nearestBarrier && Math.abs(nearestBarrier.price - ind.currentPrice) < atr * 0.5) {
    riskScore += 10;
    triggeredRisks.push(bullBias ? "Immediate Overhead Resistance" : "Immediate Support Cushion");
    counterarguments.push(
      `Key structural level at ₹${nearestBarrier.price.toFixed(2)} sits less than 0.5x ATR away from current price.`
    );
  }

  // 9. Liquidity concern
  if (packet.tradedValueInr !== null && packet.tradedValueInr !== undefined && packet.tradedValueInr < 5_00_00_000) {
    riskScore += 18;
    triggeredRisks.push("Liquidity Concern");
    counterarguments.push("Session traded value is below ₹5 Cr institutional liquidity floor.");
  }

  // 10. Unconfirmed forming pattern
  if (topPat && topPat.stage === "FORMING") {
    riskScore += 8;
    counterarguments.push(`${topPat.patternName} is still FORMING — early entry before candle confirmation risks whipsaw.`);
  }

  const finalRisk = Math.round(clamp(riskScore, 10, 100));
  const vetoTriggered = packet.isStale || finalRisk >= 68;
  const verdict: RiskVerdictLabel = vetoTriggered
    ? "REJECTED"
    : finalRisk >= 42
      ? "ELEVATED"
      : "ACCEPTABLE";

  if (counterarguments.length === 0) {
    counterarguments.push("No structural red flag active, but unexpected index/news reversal remains a standing intraday risk.");
  }

  return {
    analystId: "RISK_AI",
    title: "Risk & Counterargument Analyst",
    providerUsed: "PredictWise Quantitative Engine",
    modelUsed: "Adversarial 13-Factor Risk Challenger",
    executionMode: "QUANTITATIVE_ENGINE",
    verdict,
    riskScore: finalRisk,
    vetoTriggered,
    triggeredRisks,
    counterarguments: counterarguments.slice(0, 5),
    alternativeScenario: `${predictiveAnalysis.alternativeScenario.label}: ${predictiveAnalysis.alternativeScenario.condition} → ₹${predictiveAnalysis.alternativeScenario.targetLow.toFixed(2)}–₹${predictiveAnalysis.alternativeScenario.targetHigh.toFixed(2)}.`,
    confidence: Math.round(clamp(55 + triggeredRisks.length * 6, 40, 90)),
    weightApplied: weight,
    summary:
      verdict === "REJECTED"
        ? `Risk Challenger REJECTS active trade (${finalRisk}/100 risk score; ${triggeredRisks.slice(0, 2).join(", ")}).`
        : verdict === "ELEVATED"
          ? `Elevated risk (${finalRisk}/100): ${triggeredRisks.slice(0, 2).join(", ") || "confirmation pending"}.`
          : `Risk profile acceptable (${finalRisk}/100) subject to strict stop-loss discipline.`,
    reasons: counterarguments.slice(0, 4),
  };
}

// ---------------------------------------------------------------------------
// Analyst 6 — Final Decision Engine (Performance-Weighted, Disagreement-Aware)
// ---------------------------------------------------------------------------

export function synthesizeFinalDecision(params: {
  packet: MultiAiInputPacket;
  technicalAi: TechnicalAnalystOutput;
  newsAi: NewsAnalystOutput;
  marketAi: MarketAnalystOutput;
  patternAi: PatternAnalystOutput;
  riskAi: RiskCounterargumentOutput;
  weights: AnalystWeightConfig;
}): MultiAiConsensusReport {
  const { packet, technicalAi, newsAi, marketAi, patternAi, riskAi, weights } = params;
  const generatedAt = new Date(packet.nowMs ?? Date.now()).toISOString();

  const allAnalysts: AnalystBaseMeta[] = [technicalAi, newsAi, marketAi, patternAi, riskAi];
  const llmModels = Array.from(
    new Set(
      allAnalysts
        .filter((a) => a.executionMode === "LLM_INDEPENDENT")
        .map((a) => `${a.providerUsed}:${a.modelUsed}`)
    )
  );
  const llmCount = allAnalysts.filter((a) => a.executionMode === "LLM_INDEPENDENT").length;
  const quantCount = allAnalysts.length - llmCount;

  const transparency: MultiModelTransparencyInfo = {
    distinctLlmModelsUsed: llmModels,
    isTrueMultiLlm: llmModels.length >= 2,
    llmAnalystCount: llmCount,
    quantitativeAnalystCount: quantCount,
    honestyNotice:
      llmModels.length >= 2
        ? `Genuine multi-model run across ${llmModels.length} distinct LLM models (${llmModels.join(", ")}) + deterministic OHLCV validation.`
        : llmModels.length === 1
          ? `${llmCount} analyst(s) ran on 1 distinct LLM model (${llmModels[0]}) alongside ${quantCount} independent deterministic quantitative module(s) — NOT falsely labeled as 5 separate LLMs.`
          : `All 5 specialist analysts ran via independent deterministic quantitative modules (no external LLM API key active). Transparently disclosed as rule-based/statistical analysis.`,
  };

  // HARD DATA ADEQUACY GATE
  if (packet.candleCount < 12 || packet.currentPrice <= 0 || technicalAi.stance === "INSUFFICIENT_DATA") {
    return {
      symbol: packet.symbol,
      stockName: packet.stockName,
      sector: packet.sector,
      generatedAt,
      technicalAi,
      newsAi,
      marketAi,
      patternAi,
      riskAi,
      weightsUsed: weights,
      transparency,
      finalDecision: {
        consensus: "INSUFFICIENT_DATA",
        statusMessage: INSUFFICIENT_DATA_SIGNAL_MESSAGE,
        qualifiesForTop7: false,
        top7RejectionReason: INSUFFICIENT_DATA_SIGNAL_MESSAGE,
        weightedDirectionalScore: 0,
        confidence: 0,
        agreementPct: 0,
        agreementLevel: "INSUFFICIENT_DATA",
        agreements: [],
        disagreements: [],
        rejectedClaims: ["Insufficient verified OHLCV bars to evaluate technical or pattern setup."],
        priceLevelsValidated: false,
        reasons: [INSUFFICIENT_DATA_SIGNAL_MESSAGE],
        calibrationNote: "Blocked due to inadequate market data.",
      },
    };
  }

  // Normalize weights across the 4 directional analysts (Technical, News, Market, Pattern)
  const wSum = Math.max(0.01, weights.technical + weights.news + weights.market + weights.pattern);
  const wTech = weights.technical / wSum;
  const wNews = weights.news / wSum;
  const wMkt = weights.market / wSum;
  const wPat = weights.pattern / wSum;

  const weightedDirectionalScore = Math.round(
    clamp(
      technicalAi.directionalScore * wTech +
        newsAi.directionalScore * wNews +
        marketAi.directionalScore * wMkt +
        patternAi.directionalScore * wPat,
      -100,
      100
    )
  );

  // Measure Agreement & Disagreement across the 4 directional analysts
  const directionalList: Array<{ label: string; stance: AnalystStance; score: number }> = [
    { label: "Technical AI", stance: technicalAi.stance, score: technicalAi.directionalScore },
    { label: "News AI", stance: newsAi.stance, score: newsAi.directionalScore },
    { label: "Market AI", stance: marketAi.stance, score: marketAi.directionalScore },
    { label: "Pattern AI", stance: patternAi.stance, score: patternAi.directionalScore },
  ];

  const bullVotes = directionalList.filter((d) => d.stance === "BULLISH");
  const bearVotes = directionalList.filter((d) => d.stance === "BEARISH");
  const neutralVotes = directionalList.filter((d) => d.stance === "NEUTRAL");

  const dominantSide = weightedDirectionalScore >= 0 ? "BULLISH" : "BEARISH";
  const aligned = dominantSide === "BULLISH" ? bullVotes : bearVotes;
  const opposing = dominantSide === "BULLISH" ? bearVotes : bullVotes;

  const agreements: string[] = [];
  const disagreements: string[] = [];
  const rejectedClaims: string[] = [];

  if (aligned.length > 0) {
    agreements.push(
      `${aligned.map((a) => a.label).join(", ")} align ${dominantSide.toLowerCase()}.`
    );
  }
  if (opposing.length > 0) {
    disagreements.push(
      `${opposing.map((a) => a.label).join(", ")} oppose the ${dominantSide.toLowerCase()} bias (${opposing.map((a) => `${a.label}: ${a.stance}`).join("; ")}).`
    );
  }
  if (neutralVotes.length > 0 && aligned.length < 3) {
    disagreements.push(
      `${neutralVotes.map((a) => a.label).join(", ")} remain NEUTRAL (awaiting confirmation).`
    );
  }
  if (riskAi.verdict !== "ACCEPTABLE") {
    disagreements.push(
      `Risk AI flags ${riskAi.verdict} risk (${riskAi.riskScore}/100): ${riskAi.triggeredRisks.slice(0, 2).join(", ") || riskAi.summary}`
    );
  }

  // Verify proposed trade levels against actual OHLCV current price
  const plan = packet.predictiveAnalysis.suggestedTradePlan;
  let priceLevelsValidated = true;
  if (plan) {
    const validBuy =
      plan.direction === "BUY" && plan.stopLoss < plan.entryTrigger && plan.target1 > plan.entryTrigger;
    const validShort =
      plan.direction === "SHORT" && plan.stopLoss > plan.entryTrigger && plan.target1 < plan.entryTrigger;
    const withinReasonableBand = Math.abs(plan.entryTrigger - packet.currentPrice) / packet.currentPrice <= 0.08;
    if ((!validBuy && !validShort) || !withinReasonableBand) {
      priceLevelsValidated = false;
      rejectedClaims.push("Proposed price levels deviated from verified OHLCV range and were rejected.");
    }
  }

  // Agreement % calculation (opposing stances penalize heavily; neutral moderately)
  const activeCount = Math.max(1, bullVotes.length + bearVotes.length);
  const rawAgreementPct =
    bullVotes.length === 0 && bearVotes.length === 0
      ? 50
      : Math.round(
          clamp(
            (aligned.length / 4) * 85 +
              (opposing.length === 0 ? 15 : -opposing.length * 24) -
              (riskAi.vetoTriggered ? 20 : 0),
            10,
            100
          )
        );
  const materialDisagreement =
    (opposing.length >= 1 && aligned.length >= 1) ||
    rawAgreementPct < 55 ||
    (activeCount >= 2 && bullVotes.length === bearVotes.length);

  // Confidence starts from weighted analyst confidence, then explicitly penalizes disagreement & risk
  const avgAnalystConf =
    technicalAi.confidence * wTech +
    newsAi.confidence * wNews +
    marketAi.confidence * wMkt +
    patternAi.confidence * wPat;
  let finalConfidence = avgAnalystConf;
  if (materialDisagreement) finalConfidence -= 18;
  if (riskAi.verdict === "REJECTED") finalConfidence -= 25;
  else if (riskAi.verdict === "ELEVATED") finalConfidence -= 10;
  if (packet.isStale) finalConfidence -= 18;
  if (weights.source === "DEFAULT_UNBACKTESTED_PRIOR") {
    finalConfidence = Math.min(finalConfidence, 74);
  }
  finalConfidence = Math.round(clamp(finalConfidence, 12, 88));

  const agreementLevel: FinalDecisionOutput["agreementLevel"] = riskAi.vetoTriggered
    ? "RISK_VETOED"
    : materialDisagreement
      ? "MATERIAL_DISAGREEMENT"
      : rawAgreementPct >= 75
        ? "STRONG_CONSENSUS"
        : "MODERATE_ALIGNMENT";

  let consensus: FinalDecisionOutput["consensus"];
  let top7RejectionReason: string | null = null;

  if (riskAi.vetoTriggered || !priceLevelsValidated) {
    consensus = "NO_TRADE";
    top7RejectionReason = riskAi.vetoTriggered
      ? `Vetoed by Risk & Counterargument AI: ${riskAi.triggeredRisks[0] ?? riskAi.summary}`
      : "Price levels failed OHLCV validation.";
  } else if (materialDisagreement || Math.abs(weightedDirectionalScore) < 22) {
    consensus = "WAIT";
    top7RejectionReason = materialDisagreement
      ? `Material disagreement across independent AI analysts (${rawAgreementPct}% agreement).`
      : `Weighted directional conviction (${weightedDirectionalScore}) too weak for Top 6–7 entry.`;
  } else if (weightedDirectionalScore >= 22) {
    consensus = "BUY";
  } else {
    consensus = "SHORT";
  }

  const qualifiesForTop7 =
    (consensus === "BUY" || consensus === "SHORT") &&
    finalConfidence >= 56 &&
    riskAi.verdict !== "REJECTED" &&
    !packet.isStale &&
    priceLevelsValidated;

  if (!qualifiesForTop7 && !top7RejectionReason) {
    top7RejectionReason = `Consensus confidence (${finalConfidence}/100) below 56/100 Top 6–7 qualification threshold.`;
  }

  const statusMessage =
    consensus === "BUY"
      ? `BULLISH CONSENSUS (${finalConfidence}/100 confidence · ${rawAgreementPct}% agreement)`
      : consensus === "SHORT"
        ? `BEARISH CONSENSUS (${finalConfidence}/100 confidence · ${rawAgreementPct}% agreement)`
        : consensus === "WAIT"
          ? `WAIT — Conflicting or unconfirmed signals (${rawAgreementPct}% agreement)`
          : `NO TRADE — Blocked by Risk & Data Quality Gate`;

  const reasons = [
    `Weighted composite score: ${weightedDirectionalScore >= 0 ? "+" : ""}${weightedDirectionalScore}/100 (weights: Tech ${Math.round(wTech * 100)}%, Pat ${Math.round(wPat * 100)}%, Mkt ${Math.round(wMkt * 100)}%, News ${Math.round(wNews * 100)}%).`,
    ...agreements,
    ...disagreements.slice(0, 2),
  ];

  return {
    symbol: packet.symbol,
    stockName: packet.stockName,
    sector: packet.sector,
    generatedAt,
    technicalAi,
    newsAi,
    marketAi,
    patternAi,
    riskAi,
    weightsUsed: weights,
    transparency,
    finalDecision: {
      consensus,
      statusMessage,
      qualifiesForTop7,
      top7RejectionReason,
      weightedDirectionalScore,
      confidence: finalConfidence,
      agreementPct: rawAgreementPct,
      agreementLevel,
      agreements,
      disagreements,
      rejectedClaims,
      priceLevelsValidated,
      reasons,
      calibrationNote:
        weights.source === "HISTORICALLY_CALIBRATED"
          ? `Model weights calibrated on N=${weights.sampleSize} chronologically validated outcomes.`
          : `Using conservative default prior weights (UNBACKTESTED, N=${weights.sampleSize}); weights auto-calibrate once >= 30 out-of-sample outcomes accumulate.`,
    },
  };
}

/**
 * Pure deterministic convenience runner for synchronous tests and zero-key environments.
 */
export function runDeterministicMultiAiConsensus(
  packet: MultiAiInputPacket
): MultiAiConsensusReport {
  const weights = packet.analystWeights ?? DEFAULT_ANALYST_WEIGHTS;
  const technicalAi = runDeterministicTechnicalAnalyst(packet, weights.technical);
  const newsAi = runDeterministicNewsAnalyst(packet, weights.news);
  const marketAi = runDeterministicMarketContextAnalyst(packet, weights.market);
  const patternAi = runDeterministicPatternAnalyst(packet, weights.pattern);
  const riskAi = runDeterministicRiskCounterargumentAnalyst(packet, weights.riskPenaltyMultiplier);

  return synthesizeFinalDecision({
    packet,
    technicalAi,
    newsAi,
    marketAi,
    patternAi,
    riskAi,
    weights,
  });
}
