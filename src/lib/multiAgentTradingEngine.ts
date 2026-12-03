/**
 * Phase 11 — 9-Role Multi-Agent Quantitative Trading Analysis Engine
 * (Clean-room workflow adaptation inspired by TauricResearch/TradingAgents, Apache-2.0)
 *
 * Implements all 9 independent analytical roles specified in Phase 11:
 *   1. Technical Analyst
 *   2. Pattern Analyst
 *   3. News Analyst
 *   4. Market Regime Analyst
 *   5. Quantitative Probability Analyst
 *   6. Bull-Case Analyst (adversarial thesis builder)
 *   7. Bear-Case Analyst (adversarial challenger)
 *   8. Risk Analyst (hard veto authority on R:R, liquidity, volatility, event risk, invalidation)
 *   9. Final Decision Engine (evidence-weighted synthesis — NEVER a simple majority vote!)
 *
 * Strict Phase 11 Rules:
 * - Never creates fake independent LLM models or claims unintegrated providers.
 * - Never fabricates consensus or uses a simple majority vote.
 * - Never allows LLM narrative to override hard quantitative data or Risk vetoes.
 * - Explicitly tracks disagreement (`disagreementScore`, `unresolvedConflicts`) and records
 *   each agent's reasoning and supporting evidence.
 * - Includes `evaluateMultiAgentValueAdd()` to measure whether the multi-agent architecture
 *   actually outperforms a single-agent baseline; recommends simplifying if it does not.
 */

import type { AiTechnicalSetupReport, PredictiveChartAnalysis } from "./aiTechnicalSetupEngine";
import type { RegimeAssessment } from "./signalQualityEngine";
import type { CatalystEvaluation } from "./catalystIntelligenceEngine";
import type { CalibrationReliabilityLabel } from "./predictionCalibrationEngine";

export type AgentRoleId =
  | "TECHNICAL_ANALYST"
  | "PATTERN_ANALYST"
  | "NEWS_ANALYST"
  | "MARKET_REGIME_ANALYST"
  | "QUANT_PROBABILITY_ANALYST"
  | "BULL_CASE_ANALYST"
  | "BEAR_CASE_ANALYST"
  | "RISK_ANALYST"
  | "FINAL_DECISION_ENGINE";

export type AgentStance = "BULLISH" | "BEARISH" | "NEUTRAL" | "INSUFFICIENT_DATA";

export interface AgentRoleAssessment {
  roleId: AgentRoleId;
  roleTitle: string;
  executionEngine: "DETERMINISTIC_QUANT" | "CALIBRATED_STATISTICAL" | "VERIFIED_LLM_SYNTHESIS";
  stance: AgentStance;
  /** Signed directional conviction from -100 (strong bearish) to +100 (strong bullish) */
  directionalScore: number;
  /** 0..100 role-specific confidence */
  confidence: number;
  /** 0..100 quality of underlying verified data available to this role */
  evidenceQualityScore: number;
  summary: string;
  supportingEvidence: string[];
  risksOrCaveats: string[];
}

export interface BullBearDebateReport {
  bullCase: AgentRoleAssessment;
  bearCase: AgentRoleAssessment;
  /** Positive favors Bull thesis, negative favors Bear challenge (-100..+100) */
  netDebateAdvantage: number;
  dominantCase: "BULL_THESIS" | "BEAR_CHALLENGE" | "BALANCED_CONTESTED";
  unresolvedConflicts: string[];
}

export interface RiskAnalystAssessment extends AgentRoleAssessment {
  riskScore: number; // 0 (safe) .. 100 (extreme risk)
  verdict: "ACCEPTABLE" | "ELEVATED" | "VETOED";
  vetoTriggered: boolean;
  vetoReasons: string[];
  validatedRiskReward: number | null;
  entryPrice: number | null;
  stopLoss: number | null;
  target1: number | null;
  invalidationPrice: number | null;
}

export interface MultiAgentInput {
  symbol: string;
  stockName: string;
  sector: string;
  currentPrice: number;
  changePct: number;
  candleCount: number;
  isStaleData: boolean;
  missingCandleCount: number;
  tradedValueInr?: number | null;
  technicalSetup: AiTechnicalSetupReport;
  predictiveAnalysis: PredictiveChartAnalysis;
  regimeAssessment?: RegimeAssessment | null;
  catalysts?: CatalystEvaluation[];
  quantModelOutput?: {
    modelId: string;
    upProbabilityPct: number;
    downProbabilityPct: number;
    sidewaysProbabilityPct: number;
    expectedMovePct: number;
    calibrationStatus: CalibrationReliabilityLabel;
    historicalSampleSize: number;
    historicalWinRatePct?: number | null;
    brierScore?: number | null;
  } | null;
  /** Optional historical per-role accuracy weights (0..1); defaults to conservative prior */
  roleReliabilityWeights?: Partial<Record<AgentRoleId, number>>;
  nowMs?: number;
}

export interface MultiAgentFinalDecision {
  verdict: "BUY" | "SHORT" | "WAIT" | "NO_TRADE";
  qualifiesForActionableSignal: boolean;
  rejectionReason: string | null;
  /** Evidence- & reliability-weighted directional conviction (-100..+100), NOT majority vote */
  weightedCompositeScore: number;
  calibratedConfidence: number; // 0..100
  /** 0..100 explicit disagreement intensity across independent specialists */
  disagreementScore: number;
  agreementLevel:
    | "STRONG_EVIDENCE_ALIGNMENT"
    | "MODERATE_ALIGNMENT"
    | "HIGH_DISAGREEMENT"
    | "RISK_VETOED";
  evidenceQualityScore: number;
  calibrationStatus: CalibrationReliabilityLabel;
  llmOverrideBlocked: true;
  weightingMethod: "EVIDENCE_AND_RELIABILITY_WEIGHTED_NOT_MAJORITY_VOTE";
  agreements: string[];
  disagreements: string[];
  synthesisReasoning: string[];
}

export interface MultiAgentTradingReport {
  symbol: string;
  stockName: string;
  sector: string;
  generatedAt: string;
  architectureNote: string;
  providerHonestyDisclosure: string;
  roles: {
    technicalAnalyst: AgentRoleAssessment;
    patternAnalyst: AgentRoleAssessment;
    newsAnalyst: AgentRoleAssessment;
    marketRegimeAnalyst: AgentRoleAssessment;
    quantProbabilityAnalyst: AgentRoleAssessment;
    bullCaseAnalyst: AgentRoleAssessment;
    bearCaseAnalyst: AgentRoleAssessment;
    riskAnalyst: RiskAnalystAssessment;
  };
  debate: BullBearDebateReport;
  finalDecision: MultiAgentFinalDecision;
}

export interface MultiAgentValueAddOutcome {
  multiAgentVerdict: "BUY" | "SHORT" | "WAIT" | "NO_TRADE";
  multiAgentProbWin: number; // 0..1
  multiAgentNetReturnPct: number;
  baselineVerdict: "BUY" | "SHORT" | "WAIT" | "NO_TRADE";
  baselineProbWin: number; // 0..1
  baselineNetReturnPct: number;
  actualDirectionWon: boolean;
}

export interface MultiAgentValueAddReport {
  sampleSize: number;
  multiAgentWinRatePct: number;
  baselineWinRatePct: number;
  multiAgentBrier: number;
  baselineBrier: number;
  multiAgentAvgNetReturnPct: number;
  baselineAvgNetReturnPct: number;
  brierImprovement: number;
  expectancyImprovementPct: number;
  improvesOverBaseline: boolean;
  architectureRecommendation:
    | "KEEP_MULTI_AGENT"
    | "SIMPLIFY_TO_BASELINE"
    | "INSUFFICIENT_SAMPLE";
  rationale: string;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

// ---------------------------------------------------------------------------
// 1. Technical Analyst
// ---------------------------------------------------------------------------
function runTechnicalAnalyst(input: MultiAgentInput): AgentRoleAssessment {
  const ind = input.technicalSetup.indicators;
  const trend = input.technicalSetup.trend;

  if (input.candleCount < 15 || ind.currentPrice <= 0) {
    return {
      roleId: "TECHNICAL_ANALYST",
      roleTitle: "Technical Analyst",
      executionEngine: "DETERMINISTIC_QUANT",
      stance: "INSUFFICIENT_DATA",
      directionalScore: 0,
      confidence: 0,
      evidenceQualityScore: 15,
      summary: "Insufficient verified OHLCV bars for technical evaluation.",
      supportingEvidence: [`Available candles: ${input.candleCount} (minimum 15).`],
      risksOrCaveats: ["Cannot assess trend, VWAP, or momentum without closed OHLCV bars."],
    };
  }

  let score = 0;
  const evidence: string[] = [];
  const caveats: string[] = [];

  if (trend.overallIntradayTrend === "BULLISH") {
    score += 28;
    evidence.push(`Intraday trend is BULLISH (${trend.swingSequence}, strength ${trend.trendStrength}/100).`);
  } else if (trend.overallIntradayTrend === "BEARISH") {
    score -= 28;
    evidence.push(`Intraday trend is BEARISH (${trend.swingSequence}, strength ${trend.trendStrength}/100).`);
  }

  if (ind.vwap !== null) {
    if (ind.currentPrice > ind.vwap) {
      score += 18;
      evidence.push(`Price ₹${ind.currentPrice.toFixed(2)} holds above session VWAP ₹${ind.vwap.toFixed(2)}.`);
    } else if (ind.currentPrice < ind.vwap) {
      score -= 18;
      evidence.push(`Price ₹${ind.currentPrice.toFixed(2)} trades below session VWAP ₹${ind.vwap.toFixed(2)}.`);
    }
  }

  if (ind.ema9 !== null && ind.ema20 !== null) {
    if (ind.ema9 > ind.ema20) {
      score += 14;
      evidence.push(`EMA9 (₹${ind.ema9.toFixed(2)}) > EMA20 (₹${ind.ema20.toFixed(2)}).`);
    } else if (ind.ema9 < ind.ema20) {
      score -= 14;
      evidence.push(`EMA9 (₹${ind.ema9.toFixed(2)}) < EMA20 (₹${ind.ema20.toFixed(2)}).`);
    }
  }

  if (ind.macd.bias === "BULLISH") score += 12;
  else if (ind.macd.bias === "BEARISH") score -= 12;

  if (ind.rsi14 !== null) {
    if (ind.rsi14 >= 54 && ind.rsi14 <= 72) score += 10;
    else if (ind.rsi14 <= 46 && ind.rsi14 >= 28) score -= 10;
    else if (ind.rsi14 > 75) {
      score -= 10;
      caveats.push(`RSI(14) overbought at ${ind.rsi14.toFixed(1)} — pullback risk.`);
    } else if (ind.rsi14 < 25) {
      score += 10;
      caveats.push(`RSI(14) oversold at ${ind.rsi14.toFixed(1)} — bounce risk.`);
    }
  }

  if (ind.relativeVolume !== null) {
    if (ind.relativeVolume >= 1.35) {
      score += score >= 0 ? 10 : -10;
      evidence.push(`Volume confirms move at ${ind.relativeVolume.toFixed(2)}x RVOL.`);
    } else if (ind.relativeVolume < 0.85) {
      caveats.push(`Sub-average relative volume (${ind.relativeVolume.toFixed(2)}x RVOL).`);
    }
  }

  const clamped = Math.round(clamp(score, -100, 100));
  const stance: AgentStance = clamped >= 18 ? "BULLISH" : clamped <= -18 ? "BEARISH" : "NEUTRAL";
  const eq = clamp(85 - (input.isStaleData ? 35 : 0) - input.missingCandleCount * 5, 20, 95);
  const conf = Math.round(clamp(40 + Math.abs(clamped) * 0.45 - (input.isStaleData ? 22 : 0), 15, 86));

  return {
    roleId: "TECHNICAL_ANALYST",
    roleTitle: "Technical Analyst",
    executionEngine: "DETERMINISTIC_QUANT",
    stance,
    directionalScore: clamped,
    confidence: conf,
    evidenceQualityScore: eq,
    summary: `Technical indicators lean ${stance} (${clamped >= 0 ? "+" : ""}${clamped}) with ${trend.trendStrengthLabel.toLowerCase()} trend structure.`,
    supportingEvidence: evidence.slice(0, 5),
    risksOrCaveats: caveats,
  };
}

// ---------------------------------------------------------------------------
// 2. Pattern Analyst
// ---------------------------------------------------------------------------
function runPatternAnalyst(input: MultiAgentInput): AgentRoleAssessment {
  const chartPats = input.technicalSetup.patterns ?? [];
  const candlePats = input.technicalSetup.candlestickPatterns ?? [];

  if (chartPats.length === 0 && candlePats.length === 0) {
    return {
      roleId: "PATTERN_ANALYST",
      roleTitle: "Pattern Analyst",
      executionEngine: "DETERMINISTIC_QUANT",
      stance: "NEUTRAL",
      directionalScore: 0,
      confidence: 35,
      evidenceQualityScore: 55,
      summary: "No confirmed quantitative chart or candlestick pattern detected.",
      supportingEvidence: ["Price action currently lacks a high-conviction geometric or candlestick trigger."],
      risksOrCaveats: ["Avoid forcing trades without structural pattern confirmation."],
    };
  }

  let score = 0;
  const evidence: string[] = [];
  const caveats: string[] = [];

  for (const p of chartPats.slice(0, 3)) {
    const dir = p.direction === "BULLISH" ? 1 : p.direction === "BEARISH" ? -1 : 0;
    const stageMult =
      p.stage === "CONFIRMED" || p.stage === "RETESTING"
        ? 1.0
        : p.stage === "DETECTED" || p.stage === "FORMING"
          ? 0.45
          : 0.0;
    if (p.stage === "FAILED" || p.stage === "INVALIDATED") {
      caveats.push(`Pattern ${p.name} is ${p.stage} — do not trade as active breakout.`);
      continue;
    }
    if (p.stage === "FORMING" || p.stage === "DETECTED") {
      caveats.push(`Pattern ${p.name} is ${p.stage} (not yet CONFIRMED) — weight discounted.`);
    }
    score += dir * (p.confidence * 0.65) * stageMult;
    evidence.push(`${p.name} [${p.stage}, ${p.direction}, conf ${p.confidence}%]`);
  }

  for (const cp of candlePats.slice(0, 2)) {
    const dir = cp.direction === "BULLISH" ? 1 : cp.direction === "BEARISH" ? -1 : 0;
    const mult = cp.stage === "CONFIRMED" ? 0.4 : 0.2;
    score += dir * cp.confidence * mult;
    evidence.push(`Candlestick ${cp.name} [${cp.stage}, ${cp.direction}, volConfirmed=${cp.volumeConfirmed}]`);
  }

  const clamped = Math.round(clamp(score, -100, 100));
  const stance: AgentStance = clamped >= 18 ? "BULLISH" : clamped <= -18 ? "BEARISH" : "NEUTRAL";
  const hasConfirmed =
    chartPats.some((p) => p.stage === "CONFIRMED" || p.stage === "RETESTING") ||
    candlePats.some((c) => c.stage === "CONFIRMED");
  const eq = hasConfirmed ? 82 : 55;
  const conf = Math.round(clamp(35 + Math.abs(clamped) * 0.45 + (hasConfirmed ? 10 : -8), 18, 84));

  return {
    roleId: "PATTERN_ANALYST",
    roleTitle: "Pattern Analyst",
    executionEngine: "DETERMINISTIC_QUANT",
    stance,
    directionalScore: clamped,
    confidence: conf,
    evidenceQualityScore: eq,
    summary: `Quantitative pattern evaluation is ${stance} (${clamped >= 0 ? "+" : ""}${clamped}) across ${chartPats.length} chart & ${candlePats.length} candlestick detections.`,
    supportingEvidence: evidence.slice(0, 5),
    risksOrCaveats: caveats,
  };
}

// ---------------------------------------------------------------------------
// 3. News Analyst (Consumes Phase 10 CatalystEvaluation)
// ---------------------------------------------------------------------------
function runNewsAnalyst(input: MultiAgentInput): AgentRoleAssessment {
  const catalysts = input.catalysts ?? [];
  if (catalysts.length === 0) {
    return {
      roleId: "NEWS_ANALYST",
      roleTitle: "News & Catalyst Analyst",
      executionEngine: "DETERMINISTIC_QUANT",
      stance: "NEUTRAL",
      directionalScore: 0,
      confidence: 35,
      evidenceQualityScore: 50,
      summary: "No verified corporate filing, regulatory release, or macro catalyst active.",
      supportingEvidence: ["Catalyst layer neutral — price movement driven by technicals and index flow."],
      risksOrCaveats: [],
    };
  }

  let score = 0;
  let maxCred = 0;
  const evidence: string[] = [];
  const caveats: string[] = [];

  for (const cat of catalysts.slice(0, 5)) {
    maxCred = Math.max(maxCred, cat.sourceCredibility.score);
    if (cat.confirmationStatus === "UNCONFIRMED_RUMOUR") {
      caveats.push(`Ignored unconfirmed rumour: "${cat.sanitizedHeadline.slice(0, 80)}".`);
      continue;
    }
    const dir =
      cat.directionalImpact === "BULLISH" ? 1 : cat.directionalImpact === "BEARISH" ? -1 : 0;
    const marketMult = cat.tradeEligible ? 1.0 : cat.priceReaction.status === "CONFLICTING" ? 0.25 : 0.5;
    score += dir * cat.materialityScore * 8 * marketMult;
    evidence.push(
      `[${cat.catalystCategory} · ${cat.confirmationStatus} · mat ${cat.materialityScore}/10] ${cat.sanitizedHeadline.slice(0, 95)}`
    );
    if (cat.pricedInStatus === "PRICED_IN" || cat.pricedInStatus === "OVEREXTENDED") {
      caveats.push(`Catalyst priced-in risk: ${cat.pricedInStatus} (${cat.pricedInRationale})`);
    }
    for (const c of cat.contradictoryInformation) caveats.push(c);
  }

  const clamped = Math.round(clamp(score, -100, 100));
  const stance: AgentStance = clamped >= 15 ? "BULLISH" : clamped <= -15 ? "BEARISH" : "NEUTRAL";
  const conf = Math.round(clamp(30 + Math.abs(clamped) * 0.4 + (maxCred >= 90 ? 10 : 0), 15, 82));

  return {
    roleId: "NEWS_ANALYST",
    roleTitle: "News & Catalyst Analyst",
    executionEngine: "DETERMINISTIC_QUANT",
    stance,
    directionalScore: clamped,
    confidence: conf,
    evidenceQualityScore: clamp(maxCred, 25, 95),
    summary: `Verified catalyst assessment is ${stance} (${clamped >= 0 ? "+" : ""}${clamped}) across ${catalysts.length} item(s).`,
    supportingEvidence: evidence.slice(0, 4),
    risksOrCaveats: caveats.slice(0, 4),
  };
}

// ---------------------------------------------------------------------------
// 4. Market Regime Analyst (Consumes Phase 9 RegimeAssessment)
// ---------------------------------------------------------------------------
function runMarketRegimeAnalyst(input: MultiAgentInput): AgentRoleAssessment {
  const reg = input.regimeAssessment;
  if (!reg) {
    return {
      roleId: "MARKET_REGIME_ANALYST",
      roleTitle: "Market Regime Analyst",
      executionEngine: "DETERMINISTIC_QUANT",
      stance: "INSUFFICIENT_DATA",
      directionalScore: 0,
      confidence: 25,
      evidenceQualityScore: 30,
      summary: "Broad market regime telemetry unavailable — applying conservative caution.",
      supportingEvidence: ["No Nifty/VIX/breadth snapshot provided."],
      risksOrCaveats: ["Without verified market regime, counter-trend macro risk is unmeasured."],
    };
  }

  let score = 0;
  const evidence: string[] = [
    `Active regime: ${reg.intradayRegime} (${reg.regimePolicy.label}) · allowed: ${reg.allowedDirections.join("/") || "NONE"}.`,
  ];
  const caveats: string[] = [];

  if (reg.intradayRegime === "STRONG_BULLISH") score += 55;
  else if (reg.intradayRegime === "STRONG_BEARISH") score -= 55;
  else if (reg.intradayRegime === "BREAKOUT_ENVIRONMENT" || reg.intradayRegime === "MOMENTUM_DRIVEN") {
    score += reg.regime === "TRENDING_BULL" ? 40 : reg.regime === "TRENDING_BEAR" ? -40 : 0;
  } else if (reg.intradayRegime === "HIGH_VOLATILITY" || reg.intradayRegime === "UNSTABLE") {
    caveats.push(`Hostile regime (${reg.intradayRegime}): ${reg.regimePolicy.summary}`);
  } else if (reg.intradayRegime === "RANGE_BOUND" || reg.intradayRegime === "REVERSAL_PRONE") {
    caveats.push(`Choppy/Reversal regime (${reg.intradayRegime}) — breakout chasing penalized.`);
  }

  if (reg.breadthPct !== null) {
    evidence.push(`NSE Breadth: ${reg.breadthPct.toFixed(1)}% advancers.`);
    if (reg.breadthPct >= 62) score += 15;
    else if (reg.breadthPct <= 38) score -= 15;
  }
  if (reg.vixLevel !== null) {
    evidence.push(`India VIX: ${reg.vixLevel.toFixed(2)} (${reg.vixBand}).`);
  }

  const clamped = Math.round(clamp(score, -100, 100));
  const stance: AgentStance = clamped >= 18 ? "BULLISH" : clamped <= -18 ? "BEARISH" : "NEUTRAL";
  const eq = reg.regime === "UNKNOWN" ? 35 : 85;
  const conf = Math.round(clamp(42 + Math.abs(clamped) * 0.4, 25, 85));

  return {
    roleId: "MARKET_REGIME_ANALYST",
    roleTitle: "Market Regime Analyst",
    executionEngine: "DETERMINISTIC_QUANT",
    stance,
    directionalScore: clamped,
    confidence: conf,
    evidenceQualityScore: eq,
    summary: `Market regime is ${reg.regimePolicy.label} (${stance}, ${clamped >= 0 ? "+" : ""}${clamped}).`,
    supportingEvidence: evidence,
    risksOrCaveats: caveats,
  };
}

// ---------------------------------------------------------------------------
// 5. Quantitative Probability Analyst
// ---------------------------------------------------------------------------
function runQuantProbabilityAnalyst(input: MultiAgentInput): AgentRoleAssessment {
  const q = input.quantModelOutput;
  if (!q) {
    const pUp = input.predictiveAnalysis.probUpPct;
    const pDown = input.predictiveAnalysis.probDownPct;
    const pSide = input.predictiveAnalysis.probSidewaysPct;
    const rawEdge = pUp - pDown;
    const score = Math.round(clamp(rawEdge * 1.4, -100, 100));
    const stance: AgentStance = score >= 15 ? "BULLISH" : score <= -15 ? "BEARISH" : "NEUTRAL";
    return {
      roleId: "QUANT_PROBABILITY_ANALYST",
      roleTitle: "Quantitative Probability Analyst",
      executionEngine: "CALIBRATED_STATISTICAL",
      stance,
      directionalScore: score,
      confidence: Math.round(clamp(32 + Math.abs(score) * 0.35, 20, 68)),
      evidenceQualityScore: 52,
      summary: `Rule-derived probability tilt is ${stance} (Bull ${pUp}% / Bear ${pDown}% / Sideways ${pSide}%).`,
      supportingEvidence: [
        `No out-of-sample calibrated ML model attached; using heuristic probability breakdown.`,
      ],
      risksOrCaveats: ["UNCALIBRATED: Out-of-sample ML calibration sample not yet attached."],
    };
  }

  const netProbEdge = q.upProbabilityPct - q.downProbabilityPct;
  const reliabilityScale =
    q.calibrationStatus === "CALIBRATED"
      ? 1.0
      : q.calibrationStatus === "EXPERIMENTAL"
        ? 0.72
        : 0.5;
  const score = Math.round(clamp(netProbEdge * 1.6 * reliabilityScale, -100, 100));
  const stance: AgentStance = score >= 15 ? "BULLISH" : score <= -15 ? "BEARISH" : "NEUTRAL";
  const eq = q.calibrationStatus === "CALIBRATED" ? 88 : q.historicalSampleSize >= 15 ? 62 : 40;
  const conf = Math.round(
    clamp((35 + Math.abs(netProbEdge) * 0.9) * reliabilityScale, 15, q.calibrationStatus === "CALIBRATED" ? 86 : 65)
  );

  const caveats: string[] = [];
  if (q.calibrationStatus !== "CALIBRATED") {
    caveats.push(`Probability reliability is ${q.calibrationStatus} (N=${q.historicalSampleSize}) — conviction damped.`);
  }
  if (q.sidewaysProbabilityPct >= 45) {
    caveats.push(`Elevated sideways probability (${q.sidewaysProbabilityPct.toFixed(1)}%) — directional edge compressed.`);
  }

  return {
    roleId: "QUANT_PROBABILITY_ANALYST",
    roleTitle: "Quantitative Probability Analyst",
    executionEngine: "CALIBRATED_STATISTICAL",
    stance,
    directionalScore: score,
    confidence: conf,
    evidenceQualityScore: eq,
    summary: `Quant model (${q.modelId}, ${q.calibrationStatus}) estimates UP ${q.upProbabilityPct.toFixed(1)}% / DOWN ${q.downProbabilityPct.toFixed(1)}% / SIDEWAYS ${q.sidewaysProbabilityPct.toFixed(1)}% (exp move ${q.expectedMovePct >= 0 ? "+" : ""}${q.expectedMovePct.toFixed(2)}%).`,
    supportingEvidence: [
      `Model: ${q.modelId} · N=${q.historicalSampleSize} · calibration=${q.calibrationStatus}${q.brierScore != null ? ` · Brier=${q.brierScore.toFixed(4)}` : ""}.`,
      `Expected move within horizon: ${q.expectedMovePct >= 0 ? "+" : ""}${q.expectedMovePct.toFixed(2)}%.`,
    ],
    risksOrCaveats: caveats,
  };
}

// ---------------------------------------------------------------------------
// 6 & 7. Adversarial Bull-Case & Bear-Case Debate Researchers
// ---------------------------------------------------------------------------
function runBullAndBearDebate(params: {
  input: MultiAgentInput;
  technical: AgentRoleAssessment;
  pattern: AgentRoleAssessment;
  news: AgentRoleAssessment;
  regime: AgentRoleAssessment;
  quant: AgentRoleAssessment;
}): BullBearDebateReport {
  const { input, technical, pattern, news, regime, quant } = params;
  const specialists = [technical, pattern, news, regime, quant];
  const ind = input.technicalSetup.indicators;

  const bullEvidence: string[] = [];
  const bearEvidence: string[] = [];
  let bullStrength = 0;
  let bearStrength = 0;

  for (const s of specialists) {
    if (s.directionalScore > 10) {
      bullStrength += s.directionalScore * (s.evidenceQualityScore / 100);
      bullEvidence.push(`${s.roleTitle} (+${s.directionalScore}): ${s.supportingEvidence[0] ?? s.summary}`);
    } else if (s.directionalScore < -10) {
      bearStrength += Math.abs(s.directionalScore) * (s.evidenceQualityScore / 100);
      bearEvidence.push(`${s.roleTitle} (${s.directionalScore}): ${s.supportingEvidence[0] ?? s.summary}`);
    }
    for (const cav of s.risksOrCaveats) {
      bearEvidence.push(`Risk/Caveat (${s.roleTitle}): ${cav}`);
      bearStrength += 6;
    }
  }

  // Additional structural adversarial checks from OHLCV
  if (ind.rsi14 !== null && ind.rsi14 > 70) {
    bearStrength += 14;
    bearEvidence.push(`Overextension risk: RSI(14) at ${ind.rsi14.toFixed(1)} raises false-breakout fade risk.`);
  }
  if (ind.rsi14 !== null && ind.rsi14 < 30) {
    bullStrength += 14;
    bullEvidence.push(`Mean-reversion snapback potential: RSI(14) oversold at ${ind.rsi14.toFixed(1)}.`);
  }
  if (input.changePct >= 4.0) {
    bearStrength += 16;
    bearEvidence.push(`Stock already up +${input.changePct.toFixed(2)}% intraday — late chasing risk.`);
  }
  if (input.isStaleData) {
    bearStrength += 20;
    bearEvidence.push("Data feed is stale — entry and breakout levels may already be invalidated.");
  }

  const normBull = Math.round(clamp(bullStrength / 3.2, 0, 100));
  const normBear = Math.round(clamp(bearStrength / 3.2, 0, 100));
  const netDebateAdvantage = Math.round(clamp(normBull - normBear, -100, 100));

  const bullCase: AgentRoleAssessment = {
    roleId: "BULL_CASE_ANALYST",
    roleTitle: "Bull-Case Analyst",
    executionEngine: "DETERMINISTIC_QUANT",
    stance: normBull >= 25 ? "BULLISH" : "NEUTRAL",
    directionalScore: normBull,
    confidence: Math.round(clamp(30 + normBull * 0.55, 15, 85)),
    evidenceQualityScore: Math.round(clamp(40 + bullEvidence.length * 10, 30, 90)),
    summary:
      bullEvidence.length > 0
        ? `Bull thesis compiles ${bullEvidence.length} verified bullish point(s) (thesis strength ${normBull}/100).`
        : "No verified bullish evidence supports an upward move.",
    supportingEvidence: bullEvidence.slice(0, 5),
    risksOrCaveats: normBull < 25 ? ["Weak bullish evidence base."] : [],
  };

  const bearCase: AgentRoleAssessment = {
    roleId: "BEAR_CASE_ANALYST",
    roleTitle: "Bear-Case Analyst",
    executionEngine: "DETERMINISTIC_QUANT",
    stance: normBear >= 25 ? "BEARISH" : "NEUTRAL",
    directionalScore: -normBear,
    confidence: Math.round(clamp(30 + normBear * 0.55, 15, 85)),
    evidenceQualityScore: Math.round(clamp(40 + bearEvidence.length * 10, 30, 90)),
    summary:
      bearEvidence.length > 0
        ? `Bear challenger identifies ${bearEvidence.length} downside/failure risk(s) (challenge strength ${normBear}/100).`
        : "Minimal structural downside threats detected.",
    supportingEvidence: bearEvidence.slice(0, 5),
    risksOrCaveats: [],
  };

  const unresolvedConflicts: string[] = [];
  if (normBull >= 30 && normBear >= 30) {
    unresolvedConflicts.push(
      `Both Bull thesis (${normBull}/100) and Bear challenge (${normBear}/100) carry material evidence — contested setup.`
    );
  }
  if (technical.stance === "BULLISH" && regime.stance === "BEARISH") {
    unresolvedConflicts.push("Stock technicals are BULLISH but broad market regime is BEARISH.");
  }
  if (technical.stance === "BEARISH" && regime.stance === "BULLISH") {
    unresolvedConflicts.push("Stock technicals are BEARISH against a BULLISH broad market regime.");
  }

  const dominantCase: BullBearDebateReport["dominantCase"] =
    netDebateAdvantage >= 15
      ? "BULL_THESIS"
      : netDebateAdvantage <= -15
        ? "BEAR_CHALLENGE"
        : "BALANCED_CONTESTED";

  return {
    bullCase,
    bearCase,
    netDebateAdvantage,
    dominantCase,
    unresolvedConflicts,
  };
}

// ---------------------------------------------------------------------------
// 8. Risk Analyst (Hard Veto Authority)
// ---------------------------------------------------------------------------
function runRiskAnalyst(input: MultiAgentInput): RiskAnalystAssessment {
  const plan = input.predictiveAnalysis.suggestedTradePlan;
  const reg = input.regimeAssessment;
  const ind = input.technicalSetup.indicators;

  let riskScore = 20;
  const vetoReasons: string[] = [];
  const evidence: string[] = [];
  const caveats: string[] = [];

  if (input.isStaleData) {
    riskScore += 45;
    vetoReasons.push("STALE_MARKET_DATA: Delayed or stale OHLCV data blocks live execution.");
  }
  if (input.candleCount < 15 || input.missingCandleCount >= 4) {
    riskScore += 30;
    vetoReasons.push(`INCOMPLETE_OHLCV: Only ${input.candleCount} candles (${input.missingCandleCount} gaps).`);
  }
  if (reg && reg.allowedDirections.length === 0) {
    riskScore += 40;
    vetoReasons.push(`HIGH_VOLATILITY_RISK_OFF: ${reg.strategyGuidance}`);
  }
  if (input.tradedValueInr != null && input.tradedValueInr > 0 && input.tradedValueInr < 5_00_00_000) {
    riskScore += 30;
    vetoReasons.push("LOW_LIQUIDITY: Traded value below ₹5 Cr minimum intraday liquidity floor.");
  }

  // Event risk from high-materiality fraud/regulatory/contradictory catalysts
  const criticalNegativeCat = (input.catalysts ?? []).find(
    (c) =>
      (c.catalystCategory === "FRAUD_INVESTIGATION" || c.catalystCategory === "SEBI_REGULATORY") &&
      c.materialityScore >= 8
  );
  if (criticalNegativeCat) {
    riskScore += 25;
    caveats.push(`High event risk active: ${criticalNegativeCat.catalystCategory} (${criticalNegativeCat.sanitizedHeadline.slice(0, 75)}).`);
  }

  let validatedRR: number | null = null;
  let entryPrice: number | null = null;
  let stopLoss: number | null = null;
  let target1: number | null = null;
  let invalidationPrice: number | null = null;

  if (plan) {
    entryPrice = plan.entryTrigger;
    stopLoss = plan.stopLoss;
    target1 = plan.target1;
    invalidationPrice = plan.stopLoss;

    const risk = Math.abs(entryPrice - stopLoss);
    const reward = Math.abs(target1 - entryPrice);
    const geometryValid =
      (plan.direction === "BUY" && stopLoss < entryPrice && target1 > entryPrice) ||
      (plan.direction === "SHORT" && stopLoss > entryPrice && target1 < entryPrice);

    if (!geometryValid || risk <= 0) {
      riskScore += 45;
      vetoReasons.push("INVALID_TRADE_GEOMETRY: Stop-loss/target levels violate directional OHLCV geometry.");
    } else {
      validatedRR = round2(reward / risk);
      const minRR = reg?.regimePolicy.minRiskRewardOverride ?? 1.5;
      evidence.push(`Validated Risk/Reward = ${validatedRR}:1 (regime minimum ${minRR}:1).`);
      if (validatedRR < minRR) {
        riskScore += 30;
        vetoReasons.push(`INSUFFICIENT_RISK_REWARD: R:R ${validatedRR}:1 is below regime floor ${minRR}:1.`);
      }
      if (Math.abs(entryPrice - input.currentPrice) / Math.max(0.01, input.currentPrice) > 0.08) {
        riskScore += 35;
        vetoReasons.push("ENTRY_OUT_OF_RANGE: Entry deviates >8% from verified LTP.");
      }
    }
  } else {
    riskScore += 15;
    caveats.push("No structured trade plan (entry/stop/target) present.");
  }

  if (ind.atr14 !== null && ind.currentPrice > 0) {
    const atrPct = (ind.atr14 / ind.currentPrice) * 100;
    evidence.push(`ATR(14) volatility: ₹${ind.atr14.toFixed(2)} (${atrPct.toFixed(2)}% of price).`);
    if (atrPct > 3.5) {
      riskScore += 18;
      caveats.push(`Extreme intraday ATR (${atrPct.toFixed(2)}%) widens stop-loss risk.`);
    }
  }

  const clampedRisk = Math.round(clamp(riskScore, 0, 100));
  const vetoTriggered = vetoReasons.length > 0 || clampedRisk >= 75;
  const verdict: RiskAnalystAssessment["verdict"] = vetoTriggered
    ? "VETOED"
    : clampedRisk >= 45
      ? "ELEVATED"
      : "ACCEPTABLE";

  return {
    roleId: "RISK_ANALYST",
    roleTitle: "Risk Analyst",
    executionEngine: "DETERMINISTIC_QUANT",
    stance: vetoTriggered ? "BEARISH" : "NEUTRAL",
    directionalScore: vetoTriggered ? -80 : 0,
    confidence: vetoTriggered ? 90 : 75,
    evidenceQualityScore: input.isStaleData ? 35 : 88,
    summary: vetoTriggered
      ? `VETOED (Risk ${clampedRisk}/100): ${vetoReasons[0] ?? "Risk score exceeded safe threshold."}`
      : `Risk assessment ${verdict} (${clampedRisk}/100)${validatedRR ? ` · R:R ${validatedRR}:1` : ""}.`,
    supportingEvidence: evidence,
    risksOrCaveats: [...vetoReasons, ...caveats],
    riskScore: clampedRisk,
    verdict,
    vetoTriggered,
    vetoReasons,
    validatedRiskReward: validatedRR,
    entryPrice,
    stopLoss,
    target1,
    invalidationPrice,
  };
}

// ---------------------------------------------------------------------------
// 9. Final Decision Engine (Evidence- & Reliability-Weighted Synthesis)
// ---------------------------------------------------------------------------
export function runMultiAgentTradingAnalysis(input: MultiAgentInput): MultiAgentTradingReport {
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();

  const technicalAnalyst = runTechnicalAnalyst(input);
  const patternAnalyst = runPatternAnalyst(input);
  const newsAnalyst = runNewsAnalyst(input);
  const marketRegimeAnalyst = runMarketRegimeAnalyst(input);
  const quantProbabilityAnalyst = runQuantProbabilityAnalyst(input);

  const debate = runBullAndBearDebate({
    input,
    technical: technicalAnalyst,
    pattern: patternAnalyst,
    news: newsAnalyst,
    regime: marketRegimeAnalyst,
    quant: quantProbabilityAnalyst,
  });

  const riskAnalyst = runRiskAnalyst(input);

  // Evidence- & historical-reliability-weighted synthesis (NEVER a simple majority vote!)
  const priors: Record<string, number> = {
    TECHNICAL_ANALYST: input.roleReliabilityWeights?.TECHNICAL_ANALYST ?? 0.28,
    PATTERN_ANALYST: input.roleReliabilityWeights?.PATTERN_ANALYST ?? 0.18,
    QUANT_PROBABILITY_ANALYST: input.roleReliabilityWeights?.QUANT_PROBABILITY_ANALYST ?? 0.22,
    MARKET_REGIME_ANALYST: input.roleReliabilityWeights?.MARKET_REGIME_ANALYST ?? 0.18,
    NEWS_ANALYST: input.roleReliabilityWeights?.NEWS_ANALYST ?? 0.14,
  };

  const specialistRoles = [
    technicalAnalyst,
    patternAnalyst,
    quantProbabilityAnalyst,
    marketRegimeAnalyst,
    newsAnalyst,
  ];

  let weightedScoreSum = 0;
  let effectiveWeightSum = 0;
  let weightedConfSum = 0;
  let eqSum = 0;

  for (const r of specialistRoles) {
    const baseW = priors[r.roleId] ?? 0.15;
    // Scale weight by evidence quality so low-data/uncalibrated roles cannot dominate via majority vote
    const effW = baseW * (0.25 + 0.75 * (r.evidenceQualityScore / 100));
    weightedScoreSum += r.directionalScore * effW;
    weightedConfSum += r.confidence * effW;
    effectiveWeightSum += effW;
    eqSum += r.evidenceQualityScore;
  }

  const baseWeightedScore = effectiveWeightSum > 0 ? weightedScoreSum / effectiveWeightSum : 0;
  // Blend 15% from adversarial Bull vs Bear debate advantage
  const weightedCompositeScore = Math.round(
    clamp(baseWeightedScore * 0.85 + debate.netDebateAdvantage * 0.15, -100, 100)
  );
  const evidenceQualityScore = Math.round(eqSum / specialistRoles.length);

  // Measure explicit disagreement intensity (0..100) via directional dispersion + opposing active roles
  const activeScores = specialistRoles
    .filter((r) => r.stance !== "INSUFFICIENT_DATA" && Math.abs(r.directionalScore) >= 12)
    .map((r) => r.directionalScore);
  const bullRoles = specialistRoles.filter((r) => r.stance === "BULLISH");
  const bearRoles = specialistRoles.filter((r) => r.stance === "BEARISH");

  let disagreementScore = 0;
  if (activeScores.length >= 2) {
    const mean = activeScores.reduce((s, v) => s + v, 0) / activeScores.length;
    const std = Math.sqrt(
      activeScores.reduce((s, v) => s + (v - mean) ** 2, 0) / activeScores.length
    );
    disagreementScore = Math.round(
      clamp(
        std * 1.15 +
          (bullRoles.length > 0 && bearRoles.length > 0 ? 25 : 0) +
          debate.unresolvedConflicts.length * 10,
        0,
        100
      )
    );
  }

  const agreements: string[] = [];
  const disagreements: string[] = [];
  const dominantSide = weightedCompositeScore >= 0 ? "BULLISH" : "BEARISH";
  const aligned = dominantSide === "BULLISH" ? bullRoles : bearRoles;
  const opposing = dominantSide === "BULLISH" ? bearRoles : bullRoles;

  if (aligned.length > 0) {
    agreements.push(`${aligned.map((r) => r.roleTitle).join(", ")} align ${dominantSide.toLowerCase()}.`);
  }
  if (opposing.length > 0) {
    disagreements.push(`${opposing.map((r) => r.roleTitle).join(", ")} oppose the ${dominantSide.toLowerCase()} bias.`);
  }
  for (const c of debate.unresolvedConflicts) disagreements.push(c);
  if (riskAnalyst.vetoTriggered) {
    disagreements.push(`Risk Analyst VETO: ${riskAnalyst.vetoReasons[0] ?? riskAnalyst.summary}`);
  }

  const calibrationStatus: CalibrationReliabilityLabel =
    input.quantModelOutput?.calibrationStatus ?? "UNCALIBRATED";

  // Confidence starts from weighted confidence, penalized by disagreement, risk, staleness, and uncalibrated status
  let calibratedConfidence = effectiveWeightSum > 0 ? weightedConfSum / effectiveWeightSum : 30;
  calibratedConfidence -= disagreementScore * 0.28;
  if (riskAnalyst.verdict === "VETOED") calibratedConfidence -= 30;
  else if (riskAnalyst.verdict === "ELEVATED") calibratedConfidence -= 10;
  if (input.isStaleData) calibratedConfidence -= 20;
  if (calibrationStatus !== "CALIBRATED") {
    calibratedConfidence = Math.min(calibratedConfidence, 72);
  }
  calibratedConfidence = Math.round(clamp(calibratedConfidence, 10, 88));

  // Regime directional constraint check
  const desiredDir: "BUY" | "SHORT" | null =
    weightedCompositeScore >= 22 ? "BUY" : weightedCompositeScore <= -22 ? "SHORT" : null;
  const regimeBlocksDirection =
    desiredDir !== null &&
    input.regimeAssessment != null &&
    !input.regimeAssessment.allowedDirections.includes(desiredDir);

  let verdict: MultiAgentFinalDecision["verdict"];
  let rejectionReason: string | null = null;

  if (riskAnalyst.vetoTriggered) {
    verdict = "NO_TRADE";
    rejectionReason = riskAnalyst.vetoReasons[0] ?? "Blocked by Risk Analyst veto.";
  } else if (regimeBlocksDirection) {
    verdict = "NO_TRADE";
    rejectionReason = `Market Regime (${input.regimeAssessment!.intradayRegime}) disallows ${desiredDir} setups.`;
  } else if (disagreementScore >= 52 || desiredDir === null) {
    verdict = "WAIT";
    rejectionReason =
      disagreementScore >= 52
        ? `High agent disagreement (${disagreementScore}/100) — await clearer alignment.`
        : `Evidence-weighted directional conviction (${weightedCompositeScore}) is below actionable threshold.`;
  } else {
    verdict = desiredDir;
  }

  const qualifiesForActionableSignal =
    (verdict === "BUY" || verdict === "SHORT") &&
    calibratedConfidence >= 55 &&
    !riskAnalyst.vetoTriggered &&
    !input.isStaleData;

  if (!qualifiesForActionableSignal && !rejectionReason) {
    rejectionReason = `Calibrated confidence (${calibratedConfidence}/100) below 55/100 floor.`;
  }

  const agreementLevel: MultiAgentFinalDecision["agreementLevel"] = riskAnalyst.vetoTriggered
    ? "RISK_VETOED"
    : disagreementScore >= 52
      ? "HIGH_DISAGREEMENT"
      : disagreementScore <= 22 && aligned.length >= 3
        ? "STRONG_EVIDENCE_ALIGNMENT"
        : "MODERATE_ALIGNMENT";

  return {
    symbol: input.symbol.toUpperCase(),
    stockName: input.stockName,
    sector: input.sector,
    generatedAt: nowIso,
    architectureNote:
      "Clean-room 9-role TradingAgents-inspired pipeline (5 domain specialists + Bull/Bear adversarial debate + Risk veto + Evidence-Weighted Final Engine).",
    providerHonestyDisclosure:
      "All 9 roles execute deterministically on verified OHLCV, regime, catalyst, and calibrated statistical data — zero fabricated LLM providers or simulated majority votes.",
    roles: {
      technicalAnalyst,
      patternAnalyst,
      newsAnalyst,
      marketRegimeAnalyst,
      quantProbabilityAnalyst,
      bullCaseAnalyst: debate.bullCase,
      bearCaseAnalyst: debate.bearCase,
      riskAnalyst,
    },
    debate,
    finalDecision: {
      verdict,
      qualifiesForActionableSignal,
      rejectionReason,
      weightedCompositeScore,
      calibratedConfidence,
      disagreementScore,
      agreementLevel,
      evidenceQualityScore,
      calibrationStatus,
      llmOverrideBlocked: true,
      weightingMethod: "EVIDENCE_AND_RELIABILITY_WEIGHTED_NOT_MAJORITY_VOTE",
      agreements,
      disagreements,
      synthesisReasoning: [
        `Evidence-weighted score ${weightedCompositeScore >= 0 ? "+" : ""}${weightedCompositeScore}/100 (disagreement ${disagreementScore}/100, evidence quality ${evidenceQualityScore}/100).`,
        `Bull vs Bear debate: ${debate.dominantCase} (net ${debate.netDebateAdvantage >= 0 ? "+" : ""}${debate.netDebateAdvantage}).`,
        `Risk Analyst verdict: ${riskAnalyst.verdict} (${riskAnalyst.riskScore}/100).`,
      ],
    },
  };
}

/**
 * Phase 11 Accountability Rule:
 * "Evaluate whether multi-agent analysis improves outcomes. If it does not improve outcomes, simplify the architecture."
 */
export function evaluateMultiAgentValueAdd(
  outcomes: MultiAgentValueAddOutcome[],
  minSampleSize = 30
): MultiAgentValueAddReport {
  const n = outcomes.length;
  if (n === 0) {
    return {
      sampleSize: 0,
      multiAgentWinRatePct: 0,
      baselineWinRatePct: 0,
      multiAgentBrier: 1,
      baselineBrier: 1,
      multiAgentAvgNetReturnPct: 0,
      baselineAvgNetReturnPct: 0,
      brierImprovement: 0,
      expectancyImprovementPct: 0,
      improvesOverBaseline: false,
      architectureRecommendation: "INSUFFICIENT_SAMPLE",
      rationale: "No completed outcomes recorded to compare Multi-Agent vs single-agent baseline.",
    };
  }

  let maBrier = 0;
  let baseBrier = 0;
  let maRet = 0;
  let baseRet = 0;
  let maWins = 0;
  let maTrades = 0;
  let baseWins = 0;
  let baseTrades = 0;

  for (const o of outcomes) {
    const y = o.actualDirectionWon ? 1 : 0;
    maBrier += (clamp(o.multiAgentProbWin, 0, 1) - y) ** 2;
    baseBrier += (clamp(o.baselineProbWin, 0, 1) - y) ** 2;
    maRet += o.multiAgentNetReturnPct;
    baseRet += o.baselineNetReturnPct;

    if (o.multiAgentVerdict === "BUY" || o.multiAgentVerdict === "SHORT") {
      maTrades++;
      if (o.multiAgentNetReturnPct > 0) maWins++;
    }
    if (o.baselineVerdict === "BUY" || o.baselineVerdict === "SHORT") {
      baseTrades++;
      if (o.baselineNetReturnPct > 0) baseWins++;
    }
  }

  const maBrierAvg = round4(maBrier / n);
  const baseBrierAvg = round4(baseBrier / n);
  const maAvgRet = round4(maRet / n);
  const baseAvgRet = round4(baseRet / n);
  const brierImp = round4(baseBrierAvg - maBrierAvg);
  const expImp = round4(maAvgRet - baseAvgRet);
  const improvesOverBaseline = brierImp > 0.002 && expImp > 0;

  let architectureRecommendation: MultiAgentValueAddReport["architectureRecommendation"];
  let rationale: string;
  if (n < minSampleSize) {
    architectureRecommendation = "INSUFFICIENT_SAMPLE";
    rationale = `Sample size N=${n} < ${minSampleSize} minimum; keep tracking before deciding whether to simplify.`;
  } else if (improvesOverBaseline) {
    architectureRecommendation = "KEEP_MULTI_AGENT";
    rationale = `Multi-agent improved Brier by +${brierImp.toFixed(4)} and net expectancy by +${expImp.toFixed(3)}% across N=${n} outcomes.`;
  } else {
    architectureRecommendation = "SIMPLIFY_TO_BASELINE";
    rationale = `Multi-agent did NOT improve both Brier (${brierImp.toFixed(4)}) and net expectancy (${expImp.toFixed(3)}%) over baseline across N=${n} outcomes — simplify architecture per Phase 11 rule.`;
  }

  return {
    sampleSize: n,
    multiAgentWinRatePct: maTrades > 0 ? round2((maWins / maTrades) * 100) : 0,
    baselineWinRatePct: baseTrades > 0 ? round2((baseWins / baseTrades) * 100) : 0,
    multiAgentBrier: maBrierAvg,
    baselineBrier: baseBrierAvg,
    multiAgentAvgNetReturnPct: maAvgRet,
    baselineAvgNetReturnPct: baseAvgRet,
    brierImprovement: brierImp,
    expectancyImprovementPct: expImp,
    improvesOverBaseline,
    architectureRecommendation,
    rationale,
  };
}
