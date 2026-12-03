/**
 * PredictWise x TradingAgents-Inspired Multi-Specialist Intelligence Engine
 * (Clean-room architectural adaptation of verified TauricResearch/TradingAgents v1.0.1, Apache-2.0)
 *
 * Implements:
 * - Step 1 & 9: Verified deep repository audit metadata & Option A integration record
 * - Step 2: 9 independent specialists (Quantitative, Technical/Chart Pattern, Equity/Catalyst,
 *           Market/Regime, Historical Probability, Bull Case, Bear Case, Risk Analyst with hard
 *           veto authority, Final Decision Synthesizer with non-majority evidence weighting)
 * - Step 3: Strict Bull/Bear blind independence + full per-agent provenance & shared-model honesty
 * - Step 4: Quantitative engine as absolute source of truth + Immutable EvidenceStore (e1..e6)
 * - Step 5: Zod-validated structured schemas for every specialist and Final Synthesis
 * - Step 6: Pure per-agent causal outcome attribution & weight-gate evaluator (N >= 30)
 * - Step 7: 6-Way Chronological Value-Add Experiment Harness (Quant Alone -> Full Multi-Agent)
 * - Step 8: 4-Tier Cost & Performance Router, content-hash fingerprinting & Tier 4 monitor
 */

import { z } from "zod";
import type { OHLCVCandle } from "./indicators";
import {
  buildAiTechnicalSetupAndPrediction,
  type AiTechnicalSetupReport,
  type PredictiveChartAnalysis,
} from "./aiTechnicalSetupEngine";
import {
  evaluateMarketRegime,
  type RegimeAssessment,
} from "./signalQualityEngine";
import type { CatalystEvaluation } from "./catalystIntelligenceEngine";
import type { CalibrationReliabilityLabel } from "./predictionCalibrationEngine";
import {
  estimateIndianIntradayCosts,
  DEFAULT_RISK_CONFIG,
  type RiskConfig,
} from "./riskEngine";
import { detectThirdCandleBreakout } from "./thirdCandleBreakoutEngine";

// ============================================================================
// STEP 1 & STEP 9 — VERIFIED DEEP AUDIT OF TauricResearch/TradingAgents v1.0.1
// ============================================================================

export type IntegrationOptionCode = "OPTION_A" | "OPTION_B" | "OPTION_C" | "OPTION_D";

export interface TradingAgentsDeepAudit {
  repositoryUrl: string;
  inspectedAtIso: string;
  verifiedReleaseVersion: string;
  lastPushedAtIso: string;
  license: string;
  fileCount: number;
  actualRuntimeStack: string;
  outdatedMythCorrection: string;
  inspectedComponents: Array<{
    area: string;
    actualImplementationInRepo: string;
    disposition:
      | "ADAPT_CLEAN_ROOM"
      | "ALREADY_IN_PREDICTWISE"
      | "INDEPENDENTLY_REIMPLEMENT"
      | "RESEARCH_ONLY"
      | "AVOID_COMPLEXITY"
      | "PAID_API_REQUIRED";
    predictWiseMapping: string;
  }>;
  categorization: {
    directlyReusable: string[];
    adaptedArchitecture: string[];
    independentlyReimplemented: string[];
    alreadyPresentInPredictWise: string[];
    researchOnly: string[];
    unnecessaryComplexityAvoided: string[];
    requiresPaidApi: string[];
    operatesOnFreeProviders: string[];
    requiresSeparateService: string[];
  };
  integrationDecision: {
    selectedOption: IntegrationOptionCode;
    selectedLabel: string;
    summary: string;
    notEmbeddedDisclosure: string;
    optionsEvaluated: Array<{
      option: IntegrationOptionCode;
      title: string;
      verdict: "SELECTED" | "REJECTED";
      rationale: string;
    }>;
  };
}

export const TRADING_AGENTS_DEEP_AUDIT: TradingAgentsDeepAudit = {
  repositoryUrl: "https://github.com/TauricResearch/TradingAgents",
  inspectedAtIso: "2026-11-30T04:15:00.000Z",
  verifiedReleaseVersion: "v1.0.1",
  lastPushedAtIso: "2026-11-25T07:27:54Z",
  license: "Apache-2.0",
  fileCount: 280,
  actualRuntimeStack:
    "TypeScript (Node >= 22) Ink terminal React CLI using Vercel AI SDK v7, Zod v4, TypeScript 7, yahoo-finance2, and Tauric proprietary OpenAPI data backend.",
  outdatedMythCorrection:
    "Older tutorials describe TradingAgents as a Python/LangGraph pipeline. Live inspection of v1.0.1 confirms it is now a TypeScript terminal CLI (`private: true`) with 4 markdown agent specs (`equity`, `macro`, `quant`, `risk`), 15 `SKILL.md` research playbooks, an immutable EvidenceStore (`e1..eN`), delegated sub-agent loops, and post-session settlement.",
  inspectedComponents: [
    {
      area: "Immutable EvidenceStore (`src/tools/evidence-store.ts`)",
      actualImplementationInRepo:
        "Assigns deterministic citation IDs (`e1`, `e2`, ...) to verified tool outputs so specialist agents cite immutable facts rather than re-fetching or hallucinating numbers.",
      disposition: "ADAPT_CLEAN_ROOM",
      predictWiseMapping: "EvidenceStorePacket (`e1..e6`) in src/lib/tradingAgentsIntelligence.ts",
    },
    {
      area: "Specialist Delegation & Prompt Isolation (`src/engine/delegation.ts`, `specs/agents/*.md`)",
      actualImplementationInRepo:
        "Runs isolated role contexts (`equity`, `macro`, `quant`, `risk`) with explicit fact-vs-inference separation and `DATA_NOT_INSTRUCTIONS` prompt injection guards.",
      disposition: "ADAPT_CLEAN_ROOM",
      predictWiseMapping: "9 independent specialist runners + blind Bull/Bear debate in server/tradingAgentsService.ts",
    },
    {
      area: "Thesis-Review & Pre-Mortem (`specs/skills/thesis-review/SKILL.md`)",
      actualImplementationInRepo:
        "Independent Devil's Advocate builds counter-case from identical evidence IDs without anchoring on bullish conclusions, adding pre-mortem invalidation triggers.",
      disposition: "ADAPT_CLEAN_ROOM",
      predictWiseMapping: "Agent 6 (Bull Case) & Agent 7 (Bear Case) blind parallel execution + Agent 8 hard Risk veto",
    },
    {
      area: "Provider Recovery & Context Budget (`src/agents/recovery.ts`, `src/agents/budget.ts`)",
      actualImplementationInRepo:
        "Handles retryable backoff, blank/truncated outputs, and context compaction budgets.",
      disposition: "ADAPT_CLEAN_ROOM",
      predictWiseMapping: "Retry + deterministic fallback + content-hash caching & concurrency cap in server/tradingAgentsService.ts",
    },
    {
      area: "Append-Only Decision Memory & Settlement (`src/engine/memory.ts`, `src/engine/settlement.ts`)",
      actualImplementationInRepo:
        "Records decisions immutably and settles them strictly after subsequent market sessions close against actual bars.",
      disposition: "INDEPENDENTLY_REIMPLEMENT",
      predictWiseMapping: "TradingAgentsPerformanceStore (causal future-candle evaluation + Groww costs + N>=30 weight gate)",
    },
    {
      area: "Technical Indicators & Risk Math (`src/tools/indicators.ts`, `src/tools/risk.ts`)",
      actualImplementationInRepo:
        "Daily/swing TA indicators and portfolio beta/VaR calculations aimed at US equities.",
      disposition: "ALREADY_IN_PREDICTWISE",
      predictWiseMapping: "src/lib/indicators.ts (TA-Lib verified), aiTechnicalSetupEngine.ts, candlestickPatternEngine.ts, riskEngine.ts",
    },
    {
      area: "Tauric Proprietary Market/Filings API (`src/data/tauric/`)",
      actualImplementationInRepo:
        "US SEC filings, analyst estimates, earnings transcripts, and institutional news requiring a Tauric API key.",
      disposition: "PAID_API_REQUIRED",
      predictWiseMapping: "Not used; PredictWise retains verified free NSE Yahoo/Bhavcopy OHLCV + NSE/BSE RSS catalyst engine",
    },
    {
      area: "Ink Terminal UI, Interactive Session Sync & DCF/Relative Valuation Skills",
      actualImplementationInRepo:
        "Interactive terminal React UI (`ink`), session sync, and multi-year fundamental DCF spreadsheets.",
      disposition: "AVOID_COMPLEXITY",
      predictWiseMapping: "Excluded — PredictWise is a web React SPA focused on intraday/swing NSE setups",
    },
    {
      area: "15 Research Playbook Skills (`specs/skills/*/SKILL.md`)",
      actualImplementationInRepo:
        "Structured markdown procedures for earnings review, scenario analysis, sector review, and thesis review.",
      disposition: "RESEARCH_ONLY",
      predictWiseMapping: "Used as structured prompt & evidence-checklist inspiration; not mounted as CLI plugins",
    },
  ],
  categorization: {
    directlyReusable: [
      "Zero npm packages directly imported (`TradingAgents` is marked `private: true`, requires Node >= 22 + Zod v4 + Vercel AI SDK v7 + TypeScript 7, conflicting with PredictWise's Zod v3 + `@google/genai` stack).",
    ],
    adaptedArchitecture: [
      "Immutable EvidenceStore with citation IDs (`e1..e6`) preventing agents from fabricating metrics.",
      "Isolated specialist delegation with strict fact-vs-inference separation and `DATA_NOT_INSTRUCTIONS` untrusted-data framing.",
      "Blind adversarial Bull Case vs Bear Case thesis-review with pre-mortem invalidation criteria.",
      "Hard-veto Risk Analyst and non-majority evidence-weighted Final Decision Synthesizer.",
      "Bounded retry/recovery with safe deterministic fallback.",
    ],
    independentlyReimplemented: [
      "Persistent per-agent causal outcome tracker with Groww intraday cost deduction and N >= 30 weight-update gate.",
      "6-Way Chronological Value-Add Experiment Harness comparing Quant Alone through Full Multi-Agent Synthesis.",
      "4-Tier Cost & Performance Router (Tier 1 scan -> Tier 2 candidate -> Tier 3 multi-agent -> Tier 4 continuous monitor).",
      "Zod v3 strict structured JSON schemas for all 9 specialists + Final Synthesis.",
    ],
    alreadyPresentInPredictWise: [
      "TA-Lib-verified quantitative indicators (`src/lib/indicators.ts`, `indicatorVerification.ts`).",
      "11 candlestick + intraday pattern detectors with 7-state lifecycle (`candlestickPatternEngine.ts`, `aiTechnicalSetupEngine.ts`).",
      "22-category NSE/BSE corporate catalyst intelligence (`catalystIntelligenceEngine.ts`).",
      "12-regime market policy engine (`signalQualityEngine.ts`).",
      "Groww brokerage/tax/slippage cost & position sizing engine (`riskEngine.ts`).",
      "20,876+ real stored NSE candles (`server/candleDatabase.ts`) and purged walk-forward validation.",
    ],
    researchOnly: [
      "Long-horizon fundamental DCF valuation and SEC 10-K/10-Q filing workflows (`dcf-valuation`, `filing-review` skills).",
      "Multi-provider LLM cross-benchmarking when optional OpenAI/Anthropic keys are supplied offline.",
    ],
    unnecessaryComplexityAvoided: [
      "Embedding the Ink terminal UI or dual LLM SDK stack (Vercel AI SDK v7 alongside `@google/genai`).",
      "Running all 9 LLM specialists across the full 130+ stock NSE universe on every tick.",
      "Allowing LLM narrative outputs to override quantitative indicators, probabilities, or Risk vetoes.",
    ],
    requiresPaidApi: [
      "Tauric proprietary OpenAPI data backend (US SEC filings, earnings consensus estimates, transcripts).",
      "Optional OpenAI (`OPENAI_API_KEY`) or Anthropic (`ANTHROPIC_API_KEY`) cross-provider specialist routing.",
    ],
    operatesOnFreeProviders: [
      "PredictWise deterministic quantitative 9-specialist engine (zero API cost, 100% reproducible, safe fallback).",
      "Free-tier Google Gemini (`gemini-4-hydrogen` with `ThinkingLevel.LOW` and `gemini-3.1-flash-lite`) via server-side `@google/genai` when `GEMINI_API_KEY` is configured.",
      "Verified free NSE Yahoo Finance OHLCV + NSE Bhavcopy + verified NSE/BSE RSS catalyst feeds.",
    ],
    requiresSeparateService: [
      "None required for Option A; if full TradingAgents v1.0.1 CLI execution with Node >= 22 + Zod v4 were ever desired for offline US fundamental research, it would require an isolated sidecar service (Option C).",
    ],
  },
  integrationDecision: {
    selectedOption: "OPTION_A",
    selectedLabel: "OPTION A — ADAPT SELECTED ARCHITECTURE",
    summary:
      "Clean-room adaptation of TradingAgents v1.0.1's highest-value architectural patterns (immutable EvidenceStore citations, isolated specialist roles, blind Bull/Bear thesis-review, hard Risk veto, recovery fallback, and post-session outcome settlement) directly onto PredictWise's verified NSE quantitative engine and `@google/genai` stack.",
    notEmbeddedDisclosure:
      "PredictWise does NOT bundle or execute the upstream TauricResearch/TradingAgents npm/CLI package. It implements a clean-room, NSE-native TypeScript adaptation inspired by verified v1.0.1 patterns while keeping PredictWise's quantitative engine as the sole source of truth.",
    optionsEvaluated: [
      {
        option: "OPTION_A",
        title: "Adapt Selected Architecture",
        verdict: "SELECTED",
        rationale:
          "Eliminates Zod v4 / Vercel AI SDK v7 / Node 22 conflicts, avoids paid Tauric US-only API lock-in, guarantees deterministic safe fallback, and preserves PredictWise's NSE intraday risk & cost engine.",
      },
      {
        option: "OPTION_B",
        title: "Integrate Selected Components Directly",
        verdict: "REJECTED",
        rationale:
          "Upstream package is `private: true` with Zod v4, Vercel AI SDK v7, and TypeScript 7 dependencies incompatible with PredictWise's Zod v3 / Vite 5 / React 18 / `@google/genai` stack.",
      },
      {
        option: "OPTION_C",
        title: "Separate Research Service",
        verdict: "REJECTED",
        rationale:
          "Adds deployment fragility, IPC latency, and paid Tauric data costs without solving NSE intraday execution or Groww cost-adjusted calibration.",
      },
      {
        option: "OPTION_D",
        title: "Research Only (No Production Integration)",
        verdict: "REJECTED",
        rationale:
          "Leaves PredictWise without structured immutable EvidenceStore citations, blind Bull/Bear challenge, hard Risk veto semantics, persistent per-agent tracking, and 6-way value-add testing.",
      },
    ],
  },
};

// ============================================================================
// STEP 4 & STEP 5 — IMMUTABLE EVIDENCE STORE & ZOD-VALIDATED SCHEMAS
// ============================================================================

export const TRADING_AGENTS_PROMPT_VERSION = "pw-ta-v2.1-phase3-optimized";

export const SpecialistAgentIdSchema = z.enum([
  "QUANTITATIVE_ANALYST",
  "TECHNICAL_PATTERN_ANALYST",
  "EQUITY_CATALYST_ANALYST",
  "MARKET_REGIME_ANALYST",
  "HISTORICAL_PROBABILITY_ANALYST",
  "BULL_CASE_ANALYST",
  "BEAR_CASE_ANALYST",
  "RISK_ANALYST",
  "FINAL_DECISION_SYNTHESIZER",
]);
export type SpecialistAgentId = z.infer<typeof SpecialistAgentIdSchema>;

export const SpecialistStanceSchema = z.enum([
  "BULLISH",
  "BEARISH",
  "NEUTRAL",
  "INSUFFICIENT_DATA",
]);
export type SpecialistStance = z.infer<typeof SpecialistStanceSchema>;

export const RiskAnalystVerdictSchema = z.enum([
  "APPROVED",
  "APPROVED WITH CONDITIONS",
  "WATCH ONLY",
  "REJECTED",
  "INSUFFICIENT DATA",
]);
export type RiskAnalystVerdict = z.infer<typeof RiskAnalystVerdictSchema>;

export const FinalDecisionLabelSchema = z.enum([
  "BUY SETUP",
  "SELL/SHORT SETUP",
  "WATCH",
  "WAIT FOR CONFIRMATION",
  "NO TRADE",
  "INSUFFICIENT DATA",
]);
export type FinalDecisionLabel = z.infer<typeof FinalDecisionLabelSchema>;

export const ConfidenceStatusSchema = z.enum([
  "VALIDATED",
  "CALIBRATED",
  "EXPERIMENTAL",
  "UNCALIBRATED",
  "SAMPLE TOO SMALL",
  "UNBACKTESTED",
]);
export type ConfidenceStatus = z.infer<typeof ConfidenceStatusSchema>;

export const DataQualityStatusSchema = z.enum([
  "VERIFIED",
  "PARTIALLY VERIFIED",
  "STALE",
  "INCOMPLETE",
  "UNAVAILABLE",
]);
export type DataQualityStatus = z.infer<typeof DataQualityStatusSchema>;

export const EvidenceItemSchema = z.object({
  id: z.string().min(2).max(16),
  category: z.enum([
    "QUANTITATIVE_OHLCV",
    "TECHNICAL_PATTERNS",
    "EQUITY_CATALYSTS",
    "MARKET_REGIME",
    "HISTORICAL_OUTCOMES",
    "RISK_AND_COSTS",
  ]),
  source: z.string(),
  dataTimestamp: z.string(),
  summary: z.string(),
  verifiedMetrics: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()])),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const EvidenceStorePacketSchema = z.object({
  fingerprint: z.string().min(8),
  symbol: z.string(),
  timeframe: z.string(),
  createdAt: z.string(),
  dataTimestamp: z.string(),
  dataQuality: DataQualityStatusSchema,
  items: z.array(EvidenceItemSchema).min(1),
});
export type EvidenceStorePacket = z.infer<typeof EvidenceStorePacketSchema>;

export const SpecialistAgentOutputSchema = z.object({
  agentId: SpecialistAgentIdSchema,
  agentName: z.string().min(2),
  timestamp: z.string(),
  symbol: z.string(),
  dataTimestamp: z.string(),
  provider: z.string(),
  model: z.string(),
  modelVersion: z.string(),
  promptVersion: z.string(),
  inputHash: z.string(),
  executionMode: z.enum(["LLM_SPECIALIST", "DETERMINISTIC_QUANT"]),
  citedEvidenceIds: z.array(z.string()),
  stance: SpecialistStanceSchema,
  directionalScore: z.number().min(-100).max(100),
  analysis: z.string().min(5),
  verifiedEvidence: z.array(z.string()),
  interpretation: z.array(z.string()),
  findings: z.array(z.string()),
  evidence: z.array(z.string()),
  relevantMetrics: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()])),
  conclusion: z.string().min(5),
  confidence: z.number().min(0).max(100),
  risks: z.array(z.string()),
  missingInformation: z.array(z.string()),
  invalidations: z.array(z.string()),
});
export type SpecialistAgentOutput = z.infer<typeof SpecialistAgentOutputSchema>;

export const PatternStructuredDetailSchema = z.object({
  patternName: z.string(),
  patternType: z.enum(["CHART", "CANDLESTICK"]),
  stage: z.enum(["FORMING", "CONFIRMED", "FAILED", "INVALIDATED"]),
  direction: z.enum(["BULLISH", "BEARISH", "NEUTRAL"]),
  supportingPriceStructure: z.string(),
  volumeConfirmed: z.boolean(),
  confirmationLevel: z.number().nullable(),
  invalidationLevel: z.number().nullable(),
  potentialTargets: z.array(z.number()),
  expectedTimeframe: z.string(),
  historicalReliabilityNote: z.string(),
});
export type PatternStructuredDetail = z.infer<typeof PatternStructuredDetailSchema>;

export const HistoricalProbabilityAuditSchema = z.object({
  sampleSize: z.number().int().min(0),
  dateRange: z.string(),
  methodology: z.string(),
  inSampleOrOos: z.enum(["OUT_OF_SAMPLE", "IN_SAMPLE", "UNAVAILABLE"]),
  costsIncluded: z.boolean(),
  confidenceLimitations: z.string(),
  statusStatement: z.string(),
  targetHitRatePct: z.number().nullable(),
  stopLossRatePct: z.number().nullable(),
  directionalWinRatePct: z.number().nullable(),
  historicalExpectancyInr: z.number().nullable(),
  brierScore: z.number().nullable(),
});
export type HistoricalProbabilityAudit = z.infer<typeof HistoricalProbabilityAuditSchema>;

export const RiskAnalystOutputSchema = SpecialistAgentOutputSchema.extend({
  verdict: RiskAnalystVerdictSchema,
  vetoTriggered: z.boolean(),
  vetoReasons: z.array(z.string()),
  conditions: z.array(z.string()),
  riskScore: z.number().min(0).max(100),
  entry: z.number().nullable(),
  stopLoss: z.number().nullable(),
  target1: z.number().nullable(),
  target2: z.number().nullable(),
  riskRewardT1: z.number().nullable(),
  riskRewardT2: z.number().nullable(),
  overextended: z.boolean(),
  tooLate: z.boolean(),
  liquidityStatus: z.enum(["ADEQUATE", "LOW_LIQUIDITY", "UNAVAILABLE"]),
  spreadNote: z.string(),
  slippageEstimatePct: z.number(),
});
export type RiskAnalystOutput = z.infer<typeof RiskAnalystOutputSchema>;

export const FinalTradingAgentsSynthesisSchema = z.object({
  analysisId: z.string(),
  generatedAt: z.string(),
  tierApplied: z.enum(["TIER_1_SCAN", "TIER_2_CANDIDATE", "TIER_3_FULL_MULTI_AGENT"]),
  cacheHit: z.boolean(),
  stock: z.object({
    symbol: z.string(),
    name: z.string(),
    sector: z.string(),
    timeframe: z.string(),
    lastPrice: z.number(),
    changePct: z.number(),
  }),
  decision: FinalDecisionLabelSchema,
  directionalProbabilities: z
    .object({
      upPct: z.number().min(0).max(100),
      downPct: z.number().min(0).max(100),
      sidewaysPct: z.number().min(0).max(100),
      source: z.string(),
    })
    .refine(
      (p) => Math.abs(p.upPct + p.downPct + p.sidewaysPct - 100) <= 0.15,
      "Directional probabilities must sum to 100%"
    ),
  setup: z.string(),
  entry: z.object({
    price: z.number().nullable(),
    rangeLow: z.number().nullable(),
    rangeHigh: z.number().nullable(),
    dataTimestamp: z.string(),
  }),
  stopLoss: z.object({
    level: z.number().nullable(),
    reasoning: z.string(),
  }),
  targets: z.object({
    target1: z.number().nullable(),
    target2: z.number().nullable(),
    reasoning: z.string(),
  }),
  riskReward: z.object({
    toTarget1: z.number().nullable(),
    toTarget2: z.number().nullable(),
  }),
  expectedTimeframe: z.string(),
  bullCase: z.object({
    summary: z.string(),
    points: z.array(z.string()),
    strengtheningConditions: z.array(z.string()),
    score: z.number(),
  }),
  bearCase: z.object({
    summary: z.string(),
    points: z.array(z.string()),
    thesisFailureRisks: z.array(z.string()),
    score: z.number(),
  }),
  riskAnalysis: z.object({
    verdict: RiskAnalystVerdictSchema,
    vetoTriggered: z.boolean(),
    riskScore: z.number(),
    mainThreats: z.array(z.string()),
    invalidationConditions: z.array(z.string()),
    conditions: z.array(z.string()),
  }),
  agentDisagreement: z.object({
    score: z.number().min(0).max(100),
    level: z.enum([
      "STRONG_ALIGNMENT",
      "MODERATE_ALIGNMENT",
      "HIGH_DISAGREEMENT",
      "RISK_VETOED",
      "INSUFFICIENT_DATA",
    ]),
    agreements: z.array(z.string()),
    disagreements: z.array(z.string()),
    contradictoryEvidence: z.array(z.string()),
    unresolvedConflicts: z.array(z.string()),
  }),
  confidenceStatus: ConfidenceStatusSchema,
  dataQuality: DataQualityStatusSchema,
  finalReasoning: z.array(z.string()).min(1),
  weightingMethod: z.literal("EVIDENCE_AND_RELIABILITY_WEIGHTED_NOT_MAJORITY_VOTE"),
  weightedCompositeScore: z.number().min(-100).max(100),
  calibratedConfidence: z.number().min(0).max(100),
  provenanceSummary: z.object({
    bullBearBlindIndependent: z.boolean(),
    sharedModelWarning: z.string(),
    llmAgentsCount: z.number().int().min(0),
    deterministicAgentsCount: z.number().int().min(0),
    uniqueModelsUsed: z.array(z.string()),
    fallbackTriggered: z.boolean(),
    fallbackReasons: z.array(z.string()),
    notEmbeddedDisclosure: z.string(),
  }),
  patternDetails: z.array(PatternStructuredDetailSchema),
  historicalAudit: HistoricalProbabilityAuditSchema,
  evidencePacket: EvidenceStorePacketSchema,
  playbookApplied: z
    .object({
      id: z.string(),
      title: z.string(),
      shortLabel: z.string(),
      selectionReason: z.string(),
      invalidationPriority: z.string(),
    })
    .optional(),
  modelDiversityMode: z
    .enum(["MULTI_PROVIDER", "SHARED_MODEL", "DETERMINISTIC_ONLY"])
    .optional(),
  recoverySummary: z
    .object({
      totalAttempts: z.number().int().min(0),
      compactedPromptsCount: z.number().int().min(0),
      raisedTokenCeilingCount: z.number().int().min(0),
      rejectedCitationsCount: z.number().int().min(0),
      estimatedInputTokensTotal: z.number().int().min(0),
    })
    .optional(),
  historicalAnalogueMeta: z
    .object({
      sourceLabel: z.string(),
      totalBarsScanned: z.number().int().min(0),
      matchedAnalogues: z.number().int().min(0),
      dateRangeStart: z.string().nullable(),
      dateRangeEnd: z.string().nullable(),
      reliabilityStatement: z.string(),
    })
    .optional(),
  causalLessonsInjected: z
    .array(
      z.object({
        lessonId: z.string(),
        symbol: z.string(),
        settledAt: z.string(),
        decision: z.string(),
        actualReturnPct: z.number(),
        alphaVsNiftyPct: z.number().nullable(),
        lessonText: z.string(),
      })
    )
    .optional(),
  specialists: z.object({
    quantitativeAnalyst: SpecialistAgentOutputSchema,
    technicalPatternAnalyst: SpecialistAgentOutputSchema,
    equityCatalystAnalyst: SpecialistAgentOutputSchema,
    marketRegimeAnalyst: SpecialistAgentOutputSchema,
    historicalProbabilityAnalyst: SpecialistAgentOutputSchema,
    bullCaseAnalyst: SpecialistAgentOutputSchema,
    bearCaseAnalyst: SpecialistAgentOutputSchema,
    riskAnalyst: RiskAnalystOutputSchema,
    finalSynthesizer: SpecialistAgentOutputSchema,
  }),
});
export type FinalTradingAgentsSynthesis = z.infer<typeof FinalTradingAgentsSynthesisSchema>;

// ============================================================================
// INPUT INTERFACES
// ============================================================================

export interface HistoricalOutcomeSample {
  symbol: string;
  setupType: string;
  regime: string;
  pattern: string;
  rvol: number | null;
  timeBucketIst?: string;
  timestampMs: number;
  directionCorrect: boolean;
  targetHit: boolean;
  stopLossHit: boolean;
  netPnlInr: number;
  predictedProbWin: number; // 0..1
  inSample?: boolean;
  costsIncluded: boolean;
}

export interface TradingAgentsInput {
  symbol: string;
  stockName: string;
  sector: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  candles: OHLCVCandle[];
  currentPrice: number;
  changePct: number;
  dataTimestamp: string;
  dataSource: string;
  isStaleData: boolean;
  isPartiallyVerified?: boolean;
  missingCandleCount: number;
  tradedValueInr?: number | null;
  sectorChangePct?: number | null;
  niftyChangePct?: number | null;
  previousDayHigh?: number | null;
  previousDayLow?: number | null;
  previousDayClose?: number | null;
  technicalSetup: AiTechnicalSetupReport;
  predictiveAnalysis: PredictiveChartAnalysis;
  regimeAssessment?: RegimeAssessment | null;
  catalysts?: CatalystEvaluation[];
  historicalSamples?: HistoricalOutcomeSample[];
  quantModelOutput?: {
    modelId: string;
    upProbabilityPct: number;
    downProbabilityPct: number;
    sidewaysProbabilityPct: number;
    expectedMovePct: number;
    calibrationStatus: CalibrationReliabilityLabel;
    historicalSampleSize: number;
    brierScore?: number | null;
  } | null;
  /** Optional reliability weights from verified OOS tracking (strictly gated N >= 30) */
  agentReliabilityWeights?: Partial<Record<SpecialistAgentId, number>>;
  allowShortSelling?: boolean;
  nowMs?: number;
}

// ============================================================================
// PURE UTILITIES & CONTENT-HASH FINGERPRINTING (STEP 8)
// ============================================================================

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

/** Deterministic fast 64-bit FNV-1a hex fingerprint for browser/Node compatibility (no node:crypto import needed in client bundle). */
export function computeEvidenceFingerprint(payload: {
  symbol: string;
  timeframe: string;
  candleCount: number;
  lastCandleTs: number;
  lastClose: number;
  lastVolume: number;
  regime: string;
  catalystIds: string[];
  historicalSampleCount: number;
}): string {
  const canonical = JSON.stringify({
    s: payload.symbol.toUpperCase(),
    tf: payload.timeframe,
    n: payload.candleCount,
    t: payload.lastCandleTs,
    c: round2(payload.lastClose),
    v: Math.round(payload.lastVolume),
    r: payload.regime,
    k: [...payload.catalystIds].sort(),
    h: payload.historicalSampleCount,
  });
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `ev-${hex1}${hex2}`;
}

export function determineDataQuality(input: TradingAgentsInput): DataQualityStatus {
  if (input.candles.length === 0 || input.currentPrice <= 0) return "UNAVAILABLE";
  if (input.isStaleData) return "STALE";
  if (input.candles.length < 15 || input.missingCandleCount >= 4) return "INCOMPLETE";
  if (input.isPartiallyVerified || input.missingCandleCount > 0 || !input.regimeAssessment) {
    return "PARTIALLY VERIFIED";
  }
  return "VERIFIED";
}

function normalizeDirectionalProbabilities(
  up: number,
  down: number,
  sideways: number
): { upPct: number; downPct: number; sidewaysPct: number } {
  const u = Math.max(0, Number.isFinite(up) ? up : 33.3);
  const d = Math.max(0, Number.isFinite(down) ? down : 33.3);
  const s = Math.max(0, Number.isFinite(sideways) ? sideways : 33.4);
  const total = u + d + s;
  if (total <= 0) return { upPct: 33.33, downPct: 33.33, sidewaysPct: 33.34 };
  const uNorm = round2((u / total) * 100);
  const dNorm = round2((d / total) * 100);
  const sNorm = round2(100 - uNorm - dNorm);
  return { upPct: uNorm, downPct: dNorm, sidewaysPct: Math.max(0, sNorm) };
}

// ============================================================================
// IMMUTABLE EVIDENCE STORE BUILDER (Adapted from TradingAgents v1.0.1)
// ============================================================================

export function buildImmutableEvidenceStore(input: TradingAgentsInput): EvidenceStorePacket {
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const ind = input.technicalSetup.indicators;
  const trend = input.technicalSetup.trend;
  const lastCandle = input.candles[input.candles.length - 1];
  const catalysts = input.catalysts ?? [];
  const samples = input.historicalSamples ?? [];
  const dataQuality = determineDataQuality(input);

  const fingerprint = computeEvidenceFingerprint({
    symbol: input.symbol,
    timeframe: input.timeframe,
    candleCount: input.candles.length,
    lastCandleTs: lastCandle?.timestamp ?? 0,
    lastClose: input.currentPrice,
    lastVolume: lastCandle?.volume ?? 0,
    regime: input.regimeAssessment?.intradayRegime ?? "UNKNOWN",
    catalystIds: catalysts.map((c) => c.id),
    historicalSampleCount: samples.length,
  });

  const plan = input.predictiveAnalysis.suggestedTradePlan;
  const relStrengthVsNifty =
    input.niftyChangePct !== null && input.niftyChangePct !== undefined
      ? round2(input.changePct - input.niftyChangePct)
      : null;
  const relStrengthVsSector =
    input.sectorChangePct !== null && input.sectorChangePct !== undefined
      ? round2(input.changePct - input.sectorChangePct)
      : null;

  const items: EvidenceItem[] = [
    {
      id: "e1",
      category: "QUANTITATIVE_OHLCV",
      source: input.dataSource,
      dataTimestamp: input.dataTimestamp,
      summary: `OHLCV (${input.candles.length} ${input.timeframe} bars) · LTP ₹${input.currentPrice.toFixed(2)} (${input.changePct >= 0 ? "+" : ""}${input.changePct.toFixed(2)}%) · Trend ${trend.overallIntradayTrend} (${trend.trendStrength}/100)`,
      verifiedMetrics: {
        currentPrice: round2(input.currentPrice),
        changePct: round2(input.changePct),
        candleCount: input.candles.length,
        vwap: ind.vwap !== null ? round2(ind.vwap) : null,
        vwapDistancePct: ind.vwapDistancePct !== null ? round2(ind.vwapDistancePct) : null,
        ema9: ind.ema9 !== null ? round2(ind.ema9) : null,
        ema20: ind.ema20 !== null ? round2(ind.ema20) : null,
        ema50: ind.ema50 !== null ? round2(ind.ema50) : null,
        rsi14: ind.rsi14 !== null ? round2(ind.rsi14) : null,
        macdHistogram: ind.macd.histogram !== null ? round4(ind.macd.histogram) : null,
        macdBias: ind.macd.bias,
        adx14: ind.adx14 !== null ? round2(ind.adx14) : null,
        atr14: ind.atr14 !== null ? round2(ind.atr14) : null,
        relativeVolume: ind.relativeVolume !== null ? round2(ind.relativeVolume) : null,
        previousDayHigh: input.previousDayHigh ?? null,
        previousDayLow: input.previousDayLow ?? null,
        relativeStrengthVsNiftyPct: relStrengthVsNifty,
        relativeStrengthVsSectorPct: relStrengthVsSector,
        supportCount: ind.supportLevels.length,
        resistanceCount: ind.resistanceLevels.length,
      },
    },
    {
      id: "e2",
      category: "TECHNICAL_PATTERNS",
      source: "PredictWise Quantitative Pattern & Candlestick Engine",
      dataTimestamp: input.dataTimestamp,
      summary: `${input.technicalSetup.patterns.length} chart pattern(s) & ${input.technicalSetup.candlestickPatterns.length} candlestick pattern(s) evaluated deterministically.`,
      verifiedMetrics: {
        chartPatternCount: input.technicalSetup.patterns.length,
        candlestickPatternCount: input.technicalSetup.candlestickPatterns.length,
        confirmedChartPatterns: input.technicalSetup.patterns.filter(
          (p) => p.stage === "CONFIRMED" || p.stage === "RETESTING"
        ).length,
        formingChartPatterns: input.technicalSetup.patterns.filter(
          (p) => p.stage === "FORMING" || p.stage === "DETECTED"
        ).length,
        failedOrInvalidatedPatterns: input.technicalSetup.patterns.filter(
          (p) => p.stage === "FAILED" || p.stage === "INVALIDATED"
        ).length,
        topPatternName: input.technicalSetup.patterns[0]?.patternName ?? "NONE",
        topPatternStage: input.technicalSetup.patterns[0]?.stage ?? "NONE",
      },
    },
    {
      id: "e3",
      category: "EQUITY_CATALYSTS",
      source: "PredictWise NSE/BSE Catalyst Intelligence Engine",
      dataTimestamp: input.dataTimestamp,
      summary:
        catalysts.length > 0
          ? `${catalysts.length} verified catalyst(s) evaluated with price/volume reaction cross-check.`
          : "No verified NSE/BSE corporate filing or stock-specific catalyst detected.",
      verifiedMetrics: {
        catalystCount: catalysts.length,
        confirmedCatalysts: catalysts.filter((c) => c.confirmationStatus !== "UNCONFIRMED_RUMOUR").length,
        bullishCatalysts: catalysts.filter((c) => c.directionalImpact === "BULLISH").length,
        bearishCatalysts: catalysts.filter((c) => c.directionalImpact === "BEARISH").length,
        topMaterialityScore: catalysts.reduce((m, c) => Math.max(m, c.materialityScore), 0),
        anyContradictoryEvidence: catalysts.some((c) => c.contradictoryInformation.length > 0),
      },
    },
    {
      id: "e4",
      category: "MARKET_REGIME",
      source: "PredictWise 12-Regime Market Policy Engine",
      dataTimestamp: input.dataTimestamp,
      summary: input.regimeAssessment
        ? `Regime ${input.regimeAssessment.intradayRegime} (${input.regimeAssessment.regimePolicy.label}) · Allowed: ${input.regimeAssessment.allowedDirections.join("/") || "NONE"}`
        : "Broad market regime snapshot unavailable.",
      verifiedMetrics: {
        regime: input.regimeAssessment?.intradayRegime ?? "UNAVAILABLE",
        macroRegime: input.regimeAssessment?.regime ?? "UNKNOWN",
        vixLevel: input.regimeAssessment?.vixLevel ?? null,
        breadthPct: input.regimeAssessment?.breadthPct ?? null,
        niftyChangePct: input.niftyChangePct ?? null,
        sectorChangePct: input.sectorChangePct ?? null,
        allowedDirections: input.regimeAssessment?.allowedDirections.join(",") ?? "UNAVAILABLE",
      },
    },
    {
      id: "e5",
      category: "HISTORICAL_OUTCOMES",
      source: "PredictWise Historical Outcomes & Calibration Store",
      dataTimestamp: input.dataTimestamp,
      summary:
        samples.length >= 30
          ? `${samples.length} verified historical outcome(s) evaluated for similar setups.`
          : `SAMPLE TOO SMALL — NO RELIABLE HISTORICAL ESTIMATE (N=${samples.length}, minimum 30 required).`,
      verifiedMetrics: {
        sampleSize: samples.length,
        quantModelId: input.quantModelOutput?.modelId ?? "RULE_HEURISTIC_PRIOR",
        calibrationStatus: input.quantModelOutput?.calibrationStatus ?? "UNBACKTESTED",
        probUpPct: input.quantModelOutput?.upProbabilityPct ?? input.predictiveAnalysis.probUpPct,
        probDownPct: input.quantModelOutput?.downProbabilityPct ?? input.predictiveAnalysis.probDownPct,
        probSidewaysPct:
          input.quantModelOutput?.sidewaysProbabilityPct ?? input.predictiveAnalysis.probSidewaysPct,
      },
    },
    {
      id: "e6",
      category: "RISK_AND_COSTS",
      source: "PredictWise Risk & Groww Intraday Cost Engine",
      dataTimestamp: input.dataTimestamp,
      summary: plan
        ? `Entry ₹${plan.entryTrigger.toFixed(2)} · SL ₹${plan.stopLoss.toFixed(2)} · T1 ₹${plan.target1.toFixed(2)} · R:R ${plan.riskRewardT1}:1`
        : "No validated trade geometry currently present.",
      verifiedMetrics: {
        entry: plan?.entryTrigger ?? null,
        stopLoss: plan?.stopLoss ?? null,
        target1: plan?.target1 ?? null,
        target2: plan?.target2 ?? null,
        riskRewardT1: plan?.riskRewardT1 ?? null,
        riskRewardT2:
          plan && Math.abs(plan.entryTrigger - plan.stopLoss) > 0
            ? round2(Math.abs(plan.target2 - plan.entryTrigger) / Math.abs(plan.entryTrigger - plan.stopLoss))
            : null,
        tradedValueInr: input.tradedValueInr ?? null,
        isStaleData: input.isStaleData,
        missingCandleCount: input.missingCandleCount,
      },
    },
  ];

  return EvidenceStorePacketSchema.parse({
    fingerprint,
    symbol: input.symbol.toUpperCase(),
    timeframe: input.timeframe,
    createdAt: nowIso,
    dataTimestamp: input.dataTimestamp,
    dataQuality,
    items,
  });
}

// ============================================================================
// STEP 2 — ALL 9 SPECIALIST ANALYSTS (DETERMINISTIC QUANT SOURCE OF TRUTH)
// ============================================================================

function baseProvenance(
  agentId: SpecialistAgentId,
  agentName: string,
  input: TradingAgentsInput,
  evidencePacket: EvidenceStorePacket
) {
  return {
    agentId,
    agentName,
    timestamp: new Date(input.nowMs ?? Date.now()).toISOString(),
    symbol: input.symbol.toUpperCase(),
    dataTimestamp: input.dataTimestamp,
    provider: "PredictWise Deterministic Quant Engine",
    model: "pw-quant-deterministic-v1",
    modelVersion: "1.0.0",
    promptVersion: TRADING_AGENTS_PROMPT_VERSION,
    inputHash: evidencePacket.fingerprint,
    executionMode: "DETERMINISTIC_QUANT" as const,
  };
}

// --- AGENT 1: QUANTITATIVE ANALYST ---
export function runQuantitativeAnalyst(
  input: TradingAgentsInput,
  evidencePacket: EvidenceStorePacket
): SpecialistAgentOutput {
  const ind = input.technicalSetup.indicators;
  const trend = input.technicalSetup.trend;
  const prov = baseProvenance("QUANTITATIVE_ANALYST", "Quantitative Analyst", input, evidencePacket);

  if (input.candles.length < 15 || input.currentPrice <= 0) {
    return SpecialistAgentOutputSchema.parse({
      ...prov,
      citedEvidenceIds: ["e1"],
      stance: "INSUFFICIENT_DATA",
      directionalScore: 0,
      analysis: "Insufficient verified OHLCV candles to compute reliable quantitative indicators.",
      verifiedEvidence: [`Available candles: ${input.candles.length} (minimum 15 required).`],
      interpretation: ["Quantitative momentum and volatility assessment suspended until sufficient closed bars arrive."],
      findings: ["Minimum 15 closed OHLCV bars required."],
      evidence: [`[e1] Candle count = ${input.candles.length}`],
      relevantMetrics: { candleCount: input.candles.length, currentPrice: input.currentPrice },
      conclusion: "INSUFFICIENT DATA: Cannot compute verified quantitative edge.",
      confidence: 0,
      risks: ["Trading without verified OHLCV indicator history risks acting on noise."],
      missingInformation: ["Minimum 15 verified closed OHLCV candles."],
      invalidations: ["Any live entry before OHLCV feed recovers."],
    });
  }

  let score = 0;
  const verifiedEvidence: string[] = [
    `[e1] LTP ₹${input.currentPrice.toFixed(2)} (${input.changePct >= 0 ? "+" : ""}${input.changePct.toFixed(2)}%) across ${input.candles.length} closed ${input.timeframe} bars.`,
  ];
  const interpretation: string[] = [];
  const risks: string[] = [];
  const missing: string[] = [];
  const invalidations: string[] = [];

  if (trend.overallIntradayTrend === "BULLISH") {
    score += 24;
    verifiedEvidence.push(`[e1] Swing structure: ${trend.swingSequence}, trend strength ${trend.trendStrength}/100.`);
    interpretation.push("Intraday price structure favors bullish continuation while higher-lows hold.");
  } else if (trend.overallIntradayTrend === "BEARISH") {
    score -= 24;
    verifiedEvidence.push(`[e1] Swing structure: ${trend.swingSequence}, trend strength ${trend.trendStrength}/100.`);
    interpretation.push("Intraday price structure reflects bearish distribution with lower-highs.");
  } else {
    verifiedEvidence.push(`[e1] Trend classification: ${trend.overallIntradayTrend} (${trend.trendStrength}/100).`);
    interpretation.push("Sideways / range-bound trend structure reduces directional follow-through edge.");
  }

  if (ind.vwap !== null) {
    verifiedEvidence.push(
      `[e1] VWAP ₹${ind.vwap.toFixed(2)} (distance ${ind.vwapDistancePct !== null ? `${ind.vwapDistancePct >= 0 ? "+" : ""}${ind.vwapDistancePct.toFixed(2)}%` : "N/A"}).`
    );
    if (input.currentPrice > ind.vwap) {
      score += 18;
      invalidations.push(`5m close back below VWAP ₹${ind.vwap.toFixed(2)} invalidates bullish control.`);
    } else if (input.currentPrice < ind.vwap) {
      score -= 18;
      invalidations.push(`5m close back above VWAP ₹${ind.vwap.toFixed(2)} invalidates bearish control.`);
    }
  } else {
    missing.push("Session VWAP unavailable.");
  }

  if (ind.ema9 !== null && ind.ema20 !== null) {
    verifiedEvidence.push(
      `[e1] EMA9 ₹${ind.ema9.toFixed(2)} · EMA20 ₹${ind.ema20.toFixed(2)}${ind.ema50 !== null ? ` · EMA50 ₹${ind.ema50.toFixed(2)}` : ""}.`
    );
    score += ind.ema9 > ind.ema20 ? 14 : ind.ema9 < ind.ema20 ? -14 : 0;
  }

  if (ind.rsi14 !== null) {
    verifiedEvidence.push(`[e1] RSI(14) = ${ind.rsi14.toFixed(1)} · MACD bias = ${ind.macd.bias}.`);
    if (ind.rsi14 >= 54 && ind.rsi14 <= 72) score += 10;
    else if (ind.rsi14 <= 46 && ind.rsi14 >= 28) score -= 10;
    else if (ind.rsi14 > 75) {
      score -= 10;
      risks.push(`RSI(14) overbought at ${ind.rsi14.toFixed(1)} — pullback / exhaustion risk.`);
    } else if (ind.rsi14 < 25) {
      score += 10;
      risks.push(`RSI(14) deeply oversold at ${ind.rsi14.toFixed(1)} — short-squeeze snapback risk.`);
    }
  } else {
    missing.push("RSI(14) requires >= 15 bars.");
  }

  if (ind.macd.bias === "BULLISH") score += 10;
  else if (ind.macd.bias === "BEARISH") score -= 10;

  if (ind.adx14 !== null) {
    verifiedEvidence.push(`[e1] ADX(14) = ${ind.adx14.toFixed(1)} · ATR(14) = ${ind.atr14 !== null ? `₹${ind.atr14.toFixed(2)}` : "N/A"}.`);
    if (ind.adx14 < 18) {
      risks.push(`Low ADX(14) (${ind.adx14.toFixed(1)}) signals weak trend / chop risk.`);
    }
  } else {
    missing.push("ADX(14) requires >= 28 bars.");
  }

  if (ind.relativeVolume !== null) {
    verifiedEvidence.push(`[e1] Relative volume (RVOL) = ${ind.relativeVolume.toFixed(2)}x.`);
    if (ind.relativeVolume >= 1.5) {
      score += score >= 0 ? 12 : -12;
      interpretation.push(`Volume anomaly (${ind.relativeVolume.toFixed(2)}x RVOL) supports active institutional participation.`);
    } else if (ind.relativeVolume < 0.85) {
      risks.push(`Sub-average relative volume (${ind.relativeVolume.toFixed(2)}x) weakens breakout conviction.`);
    }
  } else {
    missing.push("Relative volume baseline unavailable.");
  }

  if (input.previousDayHigh != null || input.previousDayLow != null) {
    verifiedEvidence.push(
      `[e1] Previous-day levels: PDH ${input.previousDayHigh != null ? `₹${input.previousDayHigh.toFixed(2)}` : "N/A"}, PDL ${input.previousDayLow != null ? `₹${input.previousDayLow.toFixed(2)}` : "N/A"}.`
    );
    if (input.previousDayHigh != null && input.currentPrice > input.previousDayHigh) {
      score += 8;
      interpretation.push(`Price broke above previous-day high (₹${input.previousDayHigh.toFixed(2)}).`);
    } else if (input.previousDayLow != null && input.currentPrice < input.previousDayLow) {
      score -= 8;
      interpretation.push(`Price broke below previous-day low (₹${input.previousDayLow.toFixed(2)}).`);
    }
  } else {
    missing.push("Previous-day high/low levels not supplied in current bar slice.");
  }

  if (input.niftyChangePct != null) {
    const rsNifty = round2(input.changePct - input.niftyChangePct);
    verifiedEvidence.push(`[e1] Relative strength vs Nifty 50: ${rsNifty >= 0 ? "+" : ""}${rsNifty.toFixed(2)}%.`);
    if (rsNifty >= 1.0) score += 6;
    else if (rsNifty <= -1.0) score -= 6;
  } else {
    missing.push("Benchmark Nifty 50 intraday return unavailable for relative strength.");
  }

  if (input.sectorChangePct != null) {
    const rsSector = round2(input.changePct - input.sectorChangePct);
    verifiedEvidence.push(`[e1] Sector-relative strength: ${rsSector >= 0 ? "+" : ""}${rsSector.toFixed(2)}%.`);
  } else {
    missing.push("Sector index intraday return unavailable.");
  }

  const nearSup = ind.supportLevels[0]?.price ?? null;
  const nearRes = ind.resistanceLevels[0]?.price ?? null;
  if (nearSup !== null || nearRes !== null) {
    verifiedEvidence.push(
      `[e1] Nearest S/R: Support ${nearSup !== null ? `₹${nearSup.toFixed(2)}` : "N/A"} · Resistance ${nearRes !== null ? `₹${nearRes.toFixed(2)}` : "N/A"}.`
    );
  }

  // Phase 3 empirical optimization: damp noisy directional scores in low-ADX choppy regimes
  if (ind.adx14 !== null && ind.adx14 < 18) {
    score *= 0.65;
  }

  const clamped = Math.round(clamp(score, -100, 100));
  const stance: SpecialistStance = clamped >= 20 ? "BULLISH" : clamped <= -20 ? "BEARISH" : "NEUTRAL";
  const confidence = Math.round(
    clamp(40 + Math.abs(clamped) * 0.40 - (input.isStaleData ? 25 : 0) - input.missingCandleCount * 3, 15, 84)
  );

  return SpecialistAgentOutputSchema.parse({
    ...prov,
    citedEvidenceIds: ["e1", "e5"],
    stance,
    directionalScore: clamped,
    analysis: `Verified OHLCV quantitative evidence leans ${stance} (${clamped >= 0 ? "+" : ""}${clamped}/100) across trend, VWAP, EMA stack, RSI/MACD, ADX/ATR, and relative volume.`,
    verifiedEvidence: verifiedEvidence.slice(0, 8),
    interpretation:
      interpretation.length > 0
        ? interpretation
        : ["Indicators are mixed without a dominant quantitative edge."],
    findings: [...verifiedEvidence.slice(0, 4), ...interpretation.slice(0, 2)],
    evidence: verifiedEvidence.slice(0, 6),
    relevantMetrics: {
      currentPrice: round2(input.currentPrice),
      vwap: ind.vwap !== null ? round2(ind.vwap) : null,
      ema9: ind.ema9 !== null ? round2(ind.ema9) : null,
      ema20: ind.ema20 !== null ? round2(ind.ema20) : null,
      rsi14: ind.rsi14 !== null ? round2(ind.rsi14) : null,
      adx14: ind.adx14 !== null ? round2(ind.adx14) : null,
      atr14: ind.atr14 !== null ? round2(ind.atr14) : null,
      relativeVolume: ind.relativeVolume !== null ? round2(ind.relativeVolume) : null,
      nearestSupport: nearSup !== null ? round2(nearSup) : null,
      nearestResistance: nearRes !== null ? round2(nearRes) : null,
      quantProbUpPct: input.quantModelOutput?.upProbabilityPct ?? input.predictiveAnalysis.probUpPct,
      quantProbDownPct: input.quantModelOutput?.downProbabilityPct ?? input.predictiveAnalysis.probDownPct,
    },
    conclusion: `Quantitative evidence is ${stance} (${clamped >= 0 ? "+" : ""}${clamped}/100, confidence ${confidence}%).`,
    confidence,
    risks,
    missingInformation: missing,
    invalidations:
      invalidations.length > 0 ? invalidations : ["Reversal through nearest structural support/resistance."],
  });
}

// --- AGENT 2: TECHNICAL & CHART PATTERN ANALYST ---
export function runTechnicalPatternAnalyst(
  input: TradingAgentsInput,
  evidencePacket: EvidenceStorePacket
): { output: SpecialistAgentOutput; patternDetails: PatternStructuredDetail[] } {
  const prov = baseProvenance(
    "TECHNICAL_PATTERN_ANALYST",
    "Technical & Chart Pattern Analyst",
    input,
    evidencePacket
  );
  const chartPats = input.technicalSetup.patterns ?? [];
  const candlePats = input.technicalSetup.candlestickPatterns ?? [];
  const ind = input.technicalSetup.indicators;

  const mapStage = (raw: string): PatternStructuredDetail["stage"] => {
    if (raw === "CONFIRMED" || raw === "RETESTING" || raw === "COMPLETED") return "CONFIRMED";
    if (raw === "FAILED") return "FAILED";
    if (raw === "INVALIDATED") return "INVALIDATED";
    return "FORMING";
  };

  const patternDetails: PatternStructuredDetail[] = [
    ...chartPats.slice(0, 5).map((p) => {
      const stage = mapStage(p.stage);
      const targets: number[] = [];
      if (p.targetZone?.low != null) targets.push(round2(p.targetZone.low));
      if (p.targetZone?.high != null && p.targetZone.high !== p.targetZone.low) {
        targets.push(round2(p.targetZone.high));
      }
      return PatternStructuredDetailSchema.parse({
        patternName: p.patternName,
        patternType: "CHART",
        stage,
        direction: p.bias === "BULLISH" ? "BULLISH" : p.bias === "BEARISH" ? "BEARISH" : "NEUTRAL",
        supportingPriceStructure:
          p.expectedOutcome || p.supportingEvidence[0] || `${p.patternName} derived from verified OHLCV swings`,
        volumeConfirmed: Boolean(p.volumeConfirmed),
        confirmationLevel: p.breakoutLevel != null ? round2(p.breakoutLevel) : null,
        invalidationLevel: p.invalidationLevel != null ? round2(p.invalidationLevel) : null,
        potentialTargets: targets,
        expectedTimeframe: input.timeframe === "1d" ? "1–5 trading sessions" : "30–120 minutes intraday",
        historicalReliabilityNote:
          p.historicalReliability.sampleSize >= 30 && p.historicalReliability.winRatePct != null
            ? `Validated win rate ${p.historicalReliability.winRatePct.toFixed(1)}% (N=${p.historicalReliability.sampleSize})`
            : `SAMPLE TOO SMALL / UNBACKTESTED (${p.historicalReliability.label}, N=${p.historicalReliability.sampleSize})`,
      });
    }),
    ...candlePats.slice(0, 4).map((cp) => {
      const stage = mapStage(cp.formationStatus);
      return PatternStructuredDetailSchema.parse({
        patternName: cp.patternName,
        patternType: "CANDLESTICK",
        stage,
        direction: cp.direction,
        supportingPriceStructure: cp.evidence.join("; ") || cp.entryConditions,
        volumeConfirmed: cp.volumeConfirmation.confirmed,
        confirmationLevel: cp.confirmationLevel != null ? round2(cp.confirmationLevel) : null,
        invalidationLevel: cp.invalidationLevel != null ? round2(cp.invalidationLevel) : null,
        potentialTargets: [round2(cp.potentialTargets.target1), round2(cp.potentialTargets.target2)],
        expectedTimeframe: cp.expectedTimeHorizon || (input.timeframe === "1d" ? "1–3 sessions" : "15–60 minutes intraday"),
        historicalReliabilityNote:
          "Candlestick pattern alone is NOT standalone trade-eligible; requires structural & volume confirmation.",
      });
    }),
  ];

  // Integrate verified 3rd-Candle Breakout (Opening & Rolling) into Agent 2 pattern details
  const thirdCandleEval = detectThirdCandleBreakout({
    symbol: input.symbol,
    sector: input.sector,
    timeframe: input.timeframe,
    candles: input.candles,
    nowMs: input.nowMs,
  });
  if (
    thirdCandleEval.activeSetup &&
    thirdCandleEval.activeSetup.status !== "NO_BREAKOUT" &&
    thirdCandleEval.activeSetup.barsAgo <= 4
  ) {
    const tc = thirdCandleEval.activeSetup;
    const tcStage =
      tc.status === "CONFIRMED_BREAKOUT"
        ? "CONFIRMED"
        : tc.status === "FAILED_BREAKOUT"
          ? "FAILED"
          : "FORMING";
    patternDetails.unshift(
      PatternStructuredDetailSchema.parse({
        patternName:
          tc.mode === "CONSECUTIVE_3_CANDLE"
            ? tc.direction === "BULLISH"
              ? "3-Candle Consecutive Bullish Breakout (3 Higher Closes)"
              : "3-Candle Consecutive Bearish Breakdown (3 Lower Closes)"
            : tc.mode === "OPENING_3RD_CANDLE"
              ? "3rd-Candle Breakout (Session Opening)"
              : "3rd-Candle Breakout (Rolling Range)",
        patternType: "CHART",
        stage: tcStage,
        direction: tc.direction === "NONE" ? "NEUTRAL" : tc.direction,
        supportingPriceStructure: tc.evidenceSummary,
        volumeConfirmed: tc.status === "CONFIRMED_BREAKOUT",
        confirmationLevel:
          tc.direction === "BEARISH" ? tc.twoCandleRange.low : tc.twoCandleRange.high,
        invalidationLevel: tc.tradePlan?.stopLoss ?? tc.twoCandleRange.low,
        potentialTargets: tc.tradePlan ? [tc.tradePlan.target1, tc.tradePlan.target2] : [],
        expectedTimeframe:
          input.timeframe === "1d" ? "1–3 sessions" : "15–45 minutes intraday follow-through",
        historicalReliabilityNote:
          tc.status === "CONFIRMED_BREAKOUT"
            ? "3rd-candle close outside 2-candle range confirmed with volume expansion; verify VWAP & Risk Analyst bounds."
            : tc.status === "FAILED_BREAKOUT"
              ? "3rd-candle fakeout detected — wick pierced range and closed back inside."
              : "Watch / weak-volume 3rd-candle setup — wait for confirmed close and volume expansion.",
      })
    );
  }

  if (patternDetails.length === 0) {
    const output = SpecialistAgentOutputSchema.parse({
      ...prov,
      citedEvidenceIds: ["e2", "e1"],
      stance: "NEUTRAL",
      directionalScore: 0,
      analysis: "No verified chart or candlestick pattern is currently detected in the OHLCV structure.",
      verifiedEvidence: ["[e2] Zero active geometric or candlestick patterns detected."],
      interpretation: ["Price action is in neutral consolidation without a confirmed breakout or breakdown trigger."],
      findings: ["No active pattern detected; do not fabricate chart formations."],
      evidence: ["[e2] Chart patterns = 0, Candlestick patterns = 0"],
      relevantMetrics: {
        chartPatternCount: 0,
        candlestickPatternCount: 0,
        confirmedCount: 0,
        vwap: ind.vwap !== null ? round2(ind.vwap) : null,
      },
      conclusion: "NEUTRAL: Wait for a confirmed structural breakout, breakdown, or VWAP reclaim.",
      confidence: 32,
      risks: ["Entering without structural pattern confirmation increases whipsaw probability."],
      missingInformation: [],
      invalidations: ["Any premature entry prior to confirmation."],
    });
    return { output, patternDetails };
  }

  let score = 0;
  const verifiedEvidence: string[] = [];
  const interpretation: string[] = [];
  const risks: string[] = [];
  const invalidations: string[] = [];

  for (const pd of patternDetails) {
    const dir = pd.direction === "BULLISH" ? 1 : pd.direction === "BEARISH" ? -1 : 0;
    const baseWeight = pd.patternType === "CHART" ? 36 : 18;
    const volMult = pd.volumeConfirmed ? 1.15 : 0.72;

    if (pd.stage === "FAILED" || pd.stage === "INVALIDATED") {
      // Failed breakout / breakdown acts as structural warning against original direction
      score -= dir * 16;
      verifiedEvidence.push(`[e2] ${pd.patternName} is ${pd.stage} (${pd.direction}, volConfirmed=${pd.volumeConfirmed}).`);
      risks.push(`${pd.patternName} ${pd.stage.toLowerCase()} — trap / reversal risk active.`);
      continue;
    }

    if (pd.stage === "FORMING") {
      // STRICT RULE: Never treat FORMING as confirmed!
      score += dir * baseWeight * 0.35 * volMult;
      verifiedEvidence.push(
        `[e2] ${pd.patternName} is FORMING (UNCONFIRMED) · trigger ${pd.confirmationLevel != null ? `₹${pd.confirmationLevel}` : "pending"} · inv ${pd.invalidationLevel != null ? `₹${pd.invalidationLevel}` : "N/A"}.`
      );
      risks.push(`${pd.patternName} is FORMING only — wait for confirmed close before entry.`);
    } else {
      score += dir * baseWeight * volMult;
      verifiedEvidence.push(
        `[e2] ${pd.patternName} is CONFIRMED (${pd.direction}, volConfirmed=${pd.volumeConfirmed}) · inv ${pd.invalidationLevel != null ? `₹${pd.invalidationLevel}` : "N/A"}.`
      );
      interpretation.push(
        `${pd.patternName} confirmed ${pd.volumeConfirmed ? "with volume expansion" : "on muted volume"} (${pd.expectedTimeframe}).`
      );
    }
    if (pd.invalidationLevel != null) {
      invalidations.push(`${pd.patternName} invalidated at ₹${pd.invalidationLevel.toFixed(2)}.`);
    }
  }

  const confirmedCount = patternDetails.filter((p) => p.stage === "CONFIRMED").length;
  const clamped = Math.round(clamp(score, -100, 100));
  const stance: SpecialistStance = clamped >= 18 ? "BULLISH" : clamped <= -18 ? "BEARISH" : "NEUTRAL";
  const confidence = Math.round(
    clamp(30 + Math.abs(clamped) * 0.45 + (confirmedCount > 0 ? 12 : -10), 15, 84)
  );

  const output = SpecialistAgentOutputSchema.parse({
    ...prov,
    citedEvidenceIds: ["e2", "e1"],
    stance,
    directionalScore: clamped,
    analysis: `Evaluated ${patternDetails.length} quantitative pattern(s) (${confirmedCount} confirmed, ${patternDetails.filter((p) => p.stage === "FORMING").length} forming). Unconfirmed patterns are strictly discounted.`,
    verifiedEvidence: verifiedEvidence.slice(0, 6),
    interpretation:
      interpretation.length > 0
        ? interpretation
        : ["Detected patterns remain unconfirmed or conflicting; require candle close confirmation."],
    findings: verifiedEvidence.slice(0, 5),
    evidence: verifiedEvidence.slice(0, 6),
    relevantMetrics: {
      totalPatterns: patternDetails.length,
      confirmedCount,
      formingCount: patternDetails.filter((p) => p.stage === "FORMING").length,
      failedOrInvalidatedCount: patternDetails.filter(
        (p) => p.stage === "FAILED" || p.stage === "INVALIDATED"
      ).length,
      volumeConfirmedCount: patternDetails.filter((p) => p.volumeConfirmed).length,
    },
    conclusion:
      confirmedCount > 0
        ? `Pattern structure leans ${stance} (${clamped >= 0 ? "+" : ""}${clamped}/100) with ${confirmedCount} confirmed pattern(s).`
        : `FORMING ONLY (${stance}, ${clamped >= 0 ? "+" : ""}${clamped}/100): No confirmed breakout/breakdown yet.`,
    confidence,
    risks: risks.slice(0, 5),
    missingInformation:
      patternDetails.every((p) => p.historicalReliabilityNote.includes("SAMPLE TOO SMALL"))
        ? ["Validated out-of-sample pattern hit-rate (N >= 30) is not yet available."]
        : [],
    invalidations: invalidations.slice(0, 5),
  });

  return { output, patternDetails };
}

// --- AGENT 3: EQUITY & CATALYST RESEARCH ANALYST ---
export function runEquityCatalystAnalyst(
  input: TradingAgentsInput,
  evidencePacket: EvidenceStorePacket
): SpecialistAgentOutput {
  const prov = baseProvenance(
    "EQUITY_CATALYST_ANALYST",
    "Equity & Catalyst Research Analyst",
    input,
    evidencePacket
  );
  const catalysts = input.catalysts ?? [];

  if (catalysts.length === 0) {
    return SpecialistAgentOutputSchema.parse({
      ...prov,
      citedEvidenceIds: ["e3"],
      stance: "NEUTRAL",
      directionalScore: 0,
      analysis: "No verified NSE/BSE corporate filing, earnings release, order win, or regulatory catalyst is active.",
      verifiedEvidence: ["[e3] Zero verified company-specific catalysts in current window."],
      interpretation: ["Price action is purely technical/flow-driven; news cannot be used as a bullish or bearish trigger."],
      findings: ["No active verified equity catalyst."],
      evidence: ["[e3] Verified catalyst count = 0"],
      relevantMetrics: {
        catalystCount: 0,
        confirmedCount: 0,
        topMateriality: 0,
        standaloneTradeAllowed: false,
      },
      conclusion: "NEUTRAL: No company catalyst present.",
      confidence: 35,
      risks: ["Unannounced corporate developments could still emerge intraday."],
      missingInformation: ["No live NSE/BSE corporate filing matched this symbol in the lookback window."],
      invalidations: ["Sudden exchange filing or regulatory halt invalidates catalyst-neutral assumption."],
    });
  }

  let score = 0;
  const verifiedEvidence: string[] = [];
  const interpretation: string[] = [];
  const risks: string[] = [];
  const invalidations: string[] = [];
  let maxCred = 0;
  let hasContradiction = false;

  for (const cat of catalysts.slice(0, 5)) {
    maxCred = Math.max(maxCred, cat.sourceCredibility.score);
    if (cat.confirmationStatus === "UNCONFIRMED_RUMOUR") {
      risks.push(`Unconfirmed rumour excluded from directional score: "${cat.sanitizedHeadline.slice(0, 80)}".`);
      continue;
    }
    const dir = cat.directionalImpact === "BULLISH" ? 1 : cat.directionalImpact === "BEARISH" ? -1 : 0;
    // News NEVER independently triggers a trade without evaluating actual market price/volume response
    const reactionMult =
      cat.tradeEligible
        ? 1.0
        : cat.priceReaction.status === "CONFLICTING"
          ? 0.2
          : 0.45;
    const pricedInMult =
      cat.pricedInStatus === "PRICED_IN" || cat.pricedInStatus === "OVEREXTENDED" ? 0.35 : 1.0;

    score += dir * cat.materialityScore * 8.5 * reactionMult * pricedInMult;
    verifiedEvidence.push(
      `[e3] ${cat.catalystCategory} (${cat.confirmationStatus}, credibility ${cat.sourceCredibility.score}/100, materiality ${cat.materialityScore}/10, freshness ${cat.freshness}): "${cat.sanitizedHeadline.slice(0, 100)}"`
    );
    interpretation.push(
      `Reaction: price=${cat.priceReaction.status}, volume=${cat.volumeReaction.status}, pricedIn=${cat.pricedInStatus}, duration=${cat.catalystDuration}.`
    );
    if (cat.pricedInStatus === "PRICED_IN" || cat.pricedInStatus === "OVEREXTENDED") {
      risks.push(`Catalyst already ${cat.pricedInStatus}: ${cat.pricedInRationale}`);
    }
    if (cat.priceReaction.status === "CONFLICTING") {
      hasContradiction = true;
      risks.push(
        `Market price reaction contradicts headline direction (observed move ${cat.priceReaction.observedChangePct != null ? `${cat.priceReaction.observedChangePct.toFixed(2)}%` : "N/A"}).`
      );
    }
    for (const c of cat.contradictoryInformation) {
      hasContradiction = true;
      risks.push(c);
    }
  }

  invalidations.push("News divergence: headline bullish/bearish bias fails if price & volume reject the move.");
  const clamped = Math.round(clamp(score, -100, 100));
  const stance: SpecialistStance = clamped >= 15 ? "BULLISH" : clamped <= -15 ? "BEARISH" : "NEUTRAL";
  const confidence = Math.round(
    clamp(28 + Math.abs(clamped) * 0.42 + (maxCred >= 85 ? 10 : 0) - (hasContradiction ? 18 : 0), 15, 82)
  );

  return SpecialistAgentOutputSchema.parse({
    ...prov,
    citedEvidenceIds: ["e3", "e1"],
    stance,
    directionalScore: clamped,
    analysis: `Evaluated ${catalysts.length} verified catalyst(s) across source credibility, confirmation, materiality, freshness, priced-in status, and actual OHLCV price/volume response.`,
    verifiedEvidence: verifiedEvidence.slice(0, 5),
    interpretation: interpretation.slice(0, 4),
    findings: verifiedEvidence.slice(0, 4),
    evidence: verifiedEvidence.slice(0, 5),
    relevantMetrics: {
      catalystCount: catalysts.length,
      maxSourceCredibility: maxCred,
      hasContradiction,
      tradeEligibleCount: catalysts.filter((c) => c.tradeEligible).length,
      standaloneNewsTriggerAllowed: false,
    },
    conclusion: `Catalyst assessment is ${stance} (${clamped >= 0 ? "+" : ""}${clamped}/100). News requires price/volume confirmation and risk approval.`,
    confidence,
    risks: risks.slice(0, 5),
    missingInformation: [],
    invalidations,
  });
}

// --- AGENT 4: MARKET & REGIME ANALYST ---
export function runMarketRegimeAnalyst(
  input: TradingAgentsInput,
  evidencePacket: EvidenceStorePacket
): SpecialistAgentOutput {
  const prov = baseProvenance(
    "MARKET_REGIME_ANALYST",
    "Market & Regime Analyst",
    input,
    evidencePacket
  );
  const reg = input.regimeAssessment;

  if (!reg) {
    return SpecialistAgentOutputSchema.parse({
      ...prov,
      citedEvidenceIds: ["e4"],
      stance: "INSUFFICIENT_DATA",
      directionalScore: 0,
      analysis: "Broad-market Nifty/VIX/breadth regime snapshot is unavailable; regime context cannot be fabricated.",
      verifiedEvidence: ["[e4] Market regime telemetry missing."],
      interpretation: ["Absence of broad-market regime data increases unmeasured macro/beta risk."],
      findings: ["Market regime unavailable — apply conservative risk stance."],
      evidence: ["[e4] Regime = UNAVAILABLE"],
      relevantMetrics: {
        regime: "UNAVAILABLE",
        niftyChangePct: input.niftyChangePct ?? null,
        sectorChangePct: input.sectorChangePct ?? null,
      },
      conclusion: "INSUFFICIENT DATA: Market regime not verified.",
      confidence: 20,
      risks: ["Trading without verified Nifty/VIX regime risks fighting broad-market risk-off flows."],
      missingInformation: ["Verified Nifty 50 OHLCV regime, India VIX, and NSE advance/decline breadth."],
      invalidations: ["Sudden index breakdown or VIX spike."],
    });
  }

  let score = 0;
  const verifiedEvidence: string[] = [
    `[e4] Regime classification: ${reg.intradayRegime} (${reg.regimePolicy.label}) · allowed directions: ${reg.allowedDirections.join("/") || "NONE"}.`,
  ];
  const interpretation: string[] = [
    `Regime impact on probability/risk: ${reg.strategyGuidance}`,
  ];
  const risks: string[] = [];
  const missing: string[] = [];

  if (reg.intradayRegime === "STRONG_BULLISH") score += 55;
  else if (reg.intradayRegime === "STRONG_BEARISH") score -= 55;
  else if (
    reg.intradayRegime === "BREAKOUT_ENVIRONMENT" ||
    reg.intradayRegime === "MOMENTUM_DRIVEN" ||
    reg.intradayRegime === "SECTOR_ROTATION"
  ) {
    score += reg.regime === "TRENDING_BULL" ? 40 : reg.regime === "TRENDING_BEAR" ? -40 : 0;
  } else if (
    reg.intradayRegime === "HIGH_VOLATILITY" ||
    reg.intradayRegime === "UNSTABLE" ||
    reg.intradayRegime === "NEWS_DRIVEN"
  ) {
    risks.push(`Elevated regime risk (${reg.intradayRegime}): widen scrutiny and require strict Risk Analyst approval.`);
  } else if (
    reg.intradayRegime === "RANGE_BOUND" ||
    reg.intradayRegime === "LOW_VOLATILITY" ||
    reg.intradayRegime === "REVERSAL_PRONE"
  ) {
    risks.push(`Choppy/mean-reverting regime (${reg.intradayRegime}) reduces breakout follow-through probability.`);
  }

  if (reg.vixLevel !== null) {
    verifiedEvidence.push(`[e4] India VIX: ${reg.vixLevel.toFixed(2)} (${reg.vixBand}).`);
    if (reg.vixLevel >= 20) risks.push(`Elevated India VIX (${reg.vixLevel.toFixed(2)}) increases stop-loss whipsaw risk.`);
  } else {
    missing.push("India VIX reading unavailable.");
  }

  if (reg.breadthPct !== null) {
    verifiedEvidence.push(`[e4] NSE Breadth: ${reg.breadthPct.toFixed(1)}% advancers.`);
    if (reg.breadthPct >= 62) score += 14;
    else if (reg.breadthPct <= 38) score -= 14;
  } else {
    missing.push("NSE advance/decline market breadth unavailable.");
  }

  if (input.sectorChangePct != null) {
    verifiedEvidence.push(
      `[e4] Sector (${input.sector}) move: ${input.sectorChangePct >= 0 ? "+" : ""}${input.sectorChangePct.toFixed(2)}%.`
    );
    if (input.sectorChangePct >= 0.8) score += 10;
    else if (input.sectorChangePct <= -0.8) score -= 10;
  } else {
    missing.push(`Sector intraday return for ${input.sector} unavailable.`);
  }

  const clamped = Math.round(clamp(score, -100, 100));
  const stance: SpecialistStance = clamped >= 18 ? "BULLISH" : clamped <= -18 ? "BEARISH" : "NEUTRAL";
  const confidence = Math.round(clamp(44 + Math.abs(clamped) * 0.38 - missing.length * 4, 25, 85));

  return SpecialistAgentOutputSchema.parse({
    ...prov,
    citedEvidenceIds: ["e4"],
    stance,
    directionalScore: clamped,
    analysis: `Broad market environment classified as ${reg.regimePolicy.label} (${reg.intradayRegime}); prob damping=${reg.regimePolicy.probabilityDamping}x, min R:R=${reg.regimePolicy.minRiskRewardOverride}:1.`,
    verifiedEvidence,
    interpretation,
    findings: [...verifiedEvidence, ...interpretation],
    evidence: verifiedEvidence,
    relevantMetrics: {
      intradayRegime: reg.intradayRegime,
      macroRegime: reg.regime,
      vixLevel: reg.vixLevel,
      breadthPct: reg.breadthPct,
      minRiskRewardOverride: reg.regimePolicy.minRiskRewardOverride,
      probabilityDamping: reg.regimePolicy.probabilityDamping,
      allowedDirections: reg.allowedDirections.join(",") || "NONE",
    },
    conclusion: `Market & regime stance is ${stance} (${reg.regimePolicy.label}).`,
    confidence,
    risks,
    missingInformation: missing,
    invalidations: ["Regime shift to UNSTABLE or opposite broad-index trend invalidates directional tailwind."],
  });
}

// --- AGENT 5: HISTORICAL PROBABILITY ANALYST ---
export const SAMPLE_TOO_SMALL_STATEMENT = "SAMPLE TOO SMALL — NO RELIABLE HISTORICAL ESTIMATE";

export function runHistoricalProbabilityAnalyst(
  input: TradingAgentsInput,
  evidencePacket: EvidenceStorePacket
): { output: SpecialistAgentOutput; audit: HistoricalProbabilityAudit } {
  const prov = baseProvenance(
    "HISTORICAL_PROBABILITY_ANALYST",
    "Historical Probability Analyst",
    input,
    evidencePacket
  );
  const allSamples = input.historicalSamples ?? [];
  const activeRegime = input.regimeAssessment?.intradayRegime ?? "UNKNOWN";
  const topPattern = input.technicalSetup.patterns[0]?.patternName ?? "NONE";

  // Filter similar past setups first; fall back to full verified sample if similar subset is smaller
  const similar = allSamples.filter(
    (s) =>
      (activeRegime !== "UNKNOWN" && s.regime === activeRegime) ||
      (topPattern !== "NONE" && s.pattern === topPattern) ||
      s.symbol === input.symbol.toUpperCase()
  );
  const pool = similar.length >= 30 ? similar : allSamples;
  const n = pool.length;

  const dates = pool.map((s) => s.timestampMs).sort((a, b) => a - b);
  const dateRange =
    dates.length >= 2
      ? `${new Date(dates[0]).toISOString().slice(0, 10)} to ${new Date(dates[dates.length - 1]).toISOString().slice(0, 10)}`
      : dates.length === 1
        ? new Date(dates[0]).toISOString().slice(0, 10)
        : "No historical outcome dates";

  const hasSufficientSample = n >= 30;
  const allOos = n > 0 && pool.every((s) => s.inSample !== true);
  const costsIncluded = n > 0 ? pool.every((s) => s.costsIncluded) : true;

  if (!hasSufficientSample) {
    const audit = HistoricalProbabilityAuditSchema.parse({
      sampleSize: n,
      dateRange,
      methodology:
        "Strict causal matching on completed outcomes (same regime/pattern/symbol) with post-cost accounting.",
      inSampleOrOos: n === 0 ? "UNAVAILABLE" : allOos ? "OUT_OF_SAMPLE" : "IN_SAMPLE",
      costsIncluded,
      confidenceLimitations: `Observed N=${n} < 30 minimum statistical threshold; wide binomial uncertainty prevents reliable probability calibration.`,
      statusStatement: SAMPLE_TOO_SMALL_STATEMENT,
      targetHitRatePct: null,
      stopLossRatePct: null,
      directionalWinRatePct: null,
      historicalExpectancyInr: null,
      brierScore: null,
    });

    const q = input.quantModelOutput;
    const pUp = q?.upProbabilityPct ?? input.predictiveAnalysis.probUpPct;
    const pDown = q?.downProbabilityPct ?? input.predictiveAnalysis.probDownPct;
    const rawEdge = pUp - pDown;
    const dampedScore = Math.round(clamp(rawEdge * 0.65, -45, 45));
    const stance: SpecialistStance =
      dampedScore >= 15 ? "BULLISH" : dampedScore <= -15 ? "BEARISH" : "NEUTRAL";

    const output = SpecialistAgentOutputSchema.parse({
      ...prov,
      citedEvidenceIds: ["e5"],
      stance,
      directionalScore: dampedScore,
      analysis: `${SAMPLE_TOO_SMALL_STATEMENT}. Only ${n} historical completed outcome(s) exist for comparable setups (minimum 30 required). Quant engine prior is damped.`,
      verifiedEvidence: [
        `[e5] ${SAMPLE_TOO_SMALL_STATEMENT} (N=${n}, dateRange=${dateRange}).`,
        `[e5] Quant engine prior: UP ${pUp.toFixed(1)}% / DOWN ${pDown.toFixed(1)}% (calibration: ${q?.calibrationStatus ?? "UNBACKTESTED"}).`,
      ],
      interpretation: [
        "Historical hit-rates and expectancy cannot be claimed until >= 30 completed out-of-sample outcomes accumulate.",
      ],
      findings: [SAMPLE_TOO_SMALL_STATEMENT, `Sample size N=${n} (min 30).`],
      evidence: [`[e5] N=${n} · ${SAMPLE_TOO_SMALL_STATEMENT}`],
      relevantMetrics: {
        sampleSize: n,
        dateRange,
        inSampleOrOos: audit.inSampleOrOos,
        costsIncluded,
        reliableEstimateAvailable: false,
      },
      conclusion: `${SAMPLE_TOO_SMALL_STATEMENT} (N=${n}). Conviction strictly capped.`,
      confidence: 22,
      risks: ["Uncalibrated heuristic prior carries unverified historical expectancy."],
      missingInformation: [`Need at least ${30 - n} more completed out-of-sample outcomes for calibration.`],
      invalidations: ["Do not treat heuristic probability as calibrated edge."],
    });

    return { output, audit };
  }

  const targetHits = pool.filter((s) => s.targetHit).length;
  const slHits = pool.filter((s) => s.stopLossHit).length;
  const dirWins = pool.filter((s) => s.directionCorrect).length;
  const targetHitRatePct = round2((targetHits / n) * 100);
  const stopLossRatePct = round2((slHits / n) * 100);
  const directionalWinRatePct = round2((dirWins / n) * 100);
  const historicalExpectancyInr = round2(pool.reduce((s, r) => s + r.netPnlInr, 0) / n);
  const brierScore = round4(
    pool.reduce((s, r) => s + (clamp(r.predictedProbWin, 0, 1) - (r.directionCorrect ? 1 : 0)) ** 2, 0) / n
  );

  const audit = HistoricalProbabilityAuditSchema.parse({
    sampleSize: n,
    dateRange,
    methodology:
      similar.length >= 30
        ? "Matched comparable completed setups (regime/pattern/symbol) evaluated strictly causally."
        : "Pooled verified completed setups evaluated strictly causally (similar-subset N < 30).",
    inSampleOrOos: allOos ? "OUT_OF_SAMPLE" : "IN_SAMPLE",
    costsIncluded,
    confidenceLimitations:
      allOos && costsIncluded
        ? `Evaluated on N=${n} out-of-sample completed trades after costs; regime shifts can still degrade future expectancy.`
        : "Includes in-sample or gross-cost records — treat with additional caution.",
    statusStatement: allOos ? "VALIDATED OUT-OF-SAMPLE HISTORICAL ESTIMATE" : "IN-SAMPLE HISTORICAL ESTIMATE ONLY",
    targetHitRatePct,
    stopLossRatePct,
    directionalWinRatePct,
    historicalExpectancyInr,
    brierScore,
  });

  const q = input.quantModelOutput;
  const pUp = q?.upProbabilityPct ?? input.predictiveAnalysis.probUpPct;
  const pDown = q?.downProbabilityPct ?? input.predictiveAnalysis.probDownPct;
  const edgeMult = historicalExpectancyInr > 0 ? 1.1 : 0.45;
  const score = Math.round(clamp((pUp - pDown) * 1.45 * edgeMult, -100, 100));
  const stance: SpecialistStance = score >= 15 ? "BULLISH" : score <= -15 ? "BEARISH" : "NEUTRAL";
  const confidence = Math.round(
    clamp(42 + Math.abs(score) * 0.4 + (allOos && brierScore < 0.24 ? 12 : -8), 20, 86)
  );

  const output = SpecialistAgentOutputSchema.parse({
    ...prov,
    citedEvidenceIds: ["e5"],
    stance,
    directionalScore: score,
    analysis: `Historical audit across N=${n} (${dateRange}, ${audit.inSampleOrOos}, costsIncluded=${costsIncluded}): directional accuracy ${directionalWinRatePct}%, target-hit ${targetHitRatePct}%, SL-hit ${stopLossRatePct}%, expectancy ₹${historicalExpectancyInr}/trade, Brier ${brierScore}.`,
    verifiedEvidence: [
      `[e5] Sample N=${n} (${dateRange}, ${audit.inSampleOrOos}, costsIncluded=${costsIncluded}).`,
      `[e5] Target hit ${targetHitRatePct}% · SL hit ${stopLossRatePct}% · Directional win ${directionalWinRatePct}% · Expectancy ₹${historicalExpectancyInr} · Brier ${brierScore}.`,
    ],
    interpretation: [
      historicalExpectancyInr > 0
        ? `Historical post-cost expectancy is positive (₹${historicalExpectancyInr}/trade).`
        : `Historical post-cost expectancy is non-positive (₹${historicalExpectancyInr}/trade) — conviction damped.`,
    ],
    findings: [
      `N=${n} (${dateRange}) · Win ${directionalWinRatePct}% · Expectancy ₹${historicalExpectancyInr} · Brier ${brierScore}`,
    ],
    evidence: [
      `[e5] N=${n}, ${audit.inSampleOrOos}, costsIncluded=${costsIncluded}, Brier=${brierScore}`,
    ],
    relevantMetrics: {
      sampleSize: n,
      dateRange,
      inSampleOrOos: audit.inSampleOrOos,
      costsIncluded,
      targetHitRatePct,
      stopLossRatePct,
      directionalWinRatePct,
      historicalExpectancyInr,
      brierScore,
    },
    conclusion: `Historical probability assessment leans ${stance} (${score >= 0 ? "+" : ""}${score}/100, N=${n}).`,
    confidence,
    risks: [
      ...(historicalExpectancyInr <= 0 ? ["Historical net expectancy after costs is negative or flat."] : []),
      ...(brierScore > 0.25 ? [`Elevated Brier score (${brierScore}) indicates weak probability calibration.`] : []),
    ],
    missingInformation: [],
    invalidations: ["Calibration drift or regime change invalidates historical baseline."],
  });

  return { output, audit };
}

// --- AGENT 6: BULL CASE ANALYST (INDEPENDENT — BLIND TO BEAR CASE!) ---
export function runBullCaseAnalyst(params: {
  input: TradingAgentsInput;
  evidencePacket: EvidenceStorePacket;
  quant: SpecialistAgentOutput;
  pattern: SpecialistAgentOutput;
  catalyst: SpecialistAgentOutput;
  regime: SpecialistAgentOutput;
  historical: SpecialistAgentOutput;
}): { output: SpecialistAgentOutput; strengtheningConditions: string[] } {
  const { input, evidencePacket, quant, pattern, catalyst, regime, historical } = params;
  const prov = baseProvenance("BULL_CASE_ANALYST", "Bull Case Analyst", input, evidencePacket);
  const ind = input.technicalSetup.indicators;

  const bullPoints: string[] = [];
  const strengtheningConditions: string[] = [];
  let strength = 0;

  if (quant.directionalScore > 12) {
    strength += quant.directionalScore * 0.42;
    bullPoints.push(`[e1] Quantitative structure bullish (+${quant.directionalScore}): ${quant.verifiedEvidence[1] ?? quant.conclusion}`);
  }
  if (ind.vwap !== null && input.currentPrice > ind.vwap) {
    strength += 12;
    bullPoints.push(`[e1] Buyers defend session VWAP (LTP ₹${input.currentPrice.toFixed(2)} > VWAP ₹${ind.vwap.toFixed(2)}).`);
  } else if (ind.vwap !== null) {
    strengtheningConditions.push(`Reclaim and close above session VWAP ₹${ind.vwap.toFixed(2)}.`);
  }

  if (pattern.directionalScore > 12) {
    strength += pattern.directionalScore * 0.34;
    bullPoints.push(`[e2] Bullish pattern alignment (+${pattern.directionalScore}): ${pattern.findings[0] ?? pattern.conclusion}`);
  } else {
    strengtheningConditions.push("Confirmed bullish breakout candle close with RVOL >= 1.5x.");
  }

  if (catalyst.directionalScore > 12) {
    strength += catalyst.directionalScore * 0.28;
    bullPoints.push(`[e3] Positive verified catalyst (+${catalyst.directionalScore}): ${catalyst.findings[0] ?? catalyst.conclusion}`);
  }

  if (regime.directionalScore > 12) {
    strength += regime.directionalScore * 0.26;
    bullPoints.push(`[e4] Supportive broad-market/sector regime (+${regime.directionalScore}): ${regime.conclusion}`);
  } else {
    strengtheningConditions.push("Broad market Nifty & sector turning risk-on with positive breadth.");
  }

  if (historical.directionalScore > 12) {
    strength += historical.directionalScore * 0.22;
    bullPoints.push(`[e5] Historical probability tilt supports upside (+${historical.directionalScore}).`);
  }

  if (ind.rsi14 !== null && ind.rsi14 < 32) {
    strength += 12;
    bullPoints.push(`[e1] Oversold RSI(14)=${ind.rsi14.toFixed(1)} creates mean-reversion upside asymmetry.`);
  }
  if (input.previousDayHigh != null && input.currentPrice > input.previousDayHigh) {
    strength += 10;
    bullPoints.push(`[e1] Breakout above previous-day high ₹${input.previousDayHigh.toFixed(2)} unlocks fresh upside.`);
  }

  // Phase 3 empirical optimization: penalize overextended / choppy / resistance-capped bull traps
  if (ind.rsi14 !== null && ind.rsi14 > 70) {
    strength -= 14;
    strengtheningConditions.push(`Wait for RSI(14) (${ind.rsi14.toFixed(1)}) to cool below 68 before chasing upside.`);
  }
  if (ind.adx14 !== null && ind.adx14 < 18) {
    strength *= 0.72;
    strengtheningConditions.push(`Require ADX(14) expansion >= 18 (currently ${ind.adx14.toFixed(1)}) to confirm trend follow-through.`);
  }
  if (ind.resistanceLevels.length > 0 && input.currentPrice > 0) {
    const nearestRes = ind.resistanceLevels[0].price;
    const distPct = ((nearestRes - input.currentPrice) / input.currentPrice) * 100;
    if (distPct > 0 && distPct <= 0.45) {
      strength -= 12;
      strengtheningConditions.push(`Clear overhead resistance ₹${nearestRes.toFixed(2)} (${distPct.toFixed(2)}% away) with volume.`);
    }
  }

  const score = Math.round(clamp(strength, 0, 100));
  const stance: SpecialistStance = score >= 36 && bullPoints.length >= 2 ? "BULLISH" : "NEUTRAL";
  const confidence = Math.round(clamp(20 + score * 0.58, 15, 82));
  const plan = input.predictiveAnalysis.suggestedTradePlan;

  const output = SpecialistAgentOutputSchema.parse({
    ...prov,
    citedEvidenceIds: ["e1", "e2", "e3", "e4", "e5"],
    stance,
    directionalScore: score,
    analysis:
      bullPoints.length > 0
        ? `Independent bullish thesis compiled ${bullPoints.length} verified upside driver(s) without seeing Bear Case output (thesis strength ${score}/100).`
        : "Independent bullish review found no verified evidence supporting an upside move.",
    verifiedEvidence: bullPoints.slice(0, 6),
    interpretation:
      bullPoints.length > 0
        ? [
            plan && plan.direction === "BUY"
              ? `Upside path targets ₹${plan.target1.toFixed(2)} / ₹${plan.target2.toFixed(2)} if buyers defend ₹${plan.stopLoss.toFixed(2)}.`
              : "Upside depends on buyers sustaining momentum above key intraday levels.",
          ]
        : ["No high-conviction bullish thesis exists on current verified data."],
    findings: bullPoints.length > 0 ? bullPoints.slice(0, 5) : ["No verified bullish drivers found."],
    evidence: bullPoints.slice(0, 6),
    relevantMetrics: {
      bullThesisScore: score,
      supportingDriversCount: bullPoints.length,
      sawBearCaseOutput: false,
    },
    conclusion:
      score >= 28
        ? `BULL CASE (${score}/100): ${bullPoints[0]}`
        : `WEAK BULL CASE (${score}/100): Insufficient verified bullish evidence.`,
    confidence,
    risks: score < 28 ? ["Weak bullish evidence base."] : [],
    missingInformation: [],
    invalidations: [
      ind.vwap !== null
        ? `Loss of VWAP ₹${ind.vwap.toFixed(2)} invalidates bullish momentum.`
        : "Break below nearest intraday support invalidates bullish thesis.",
    ],
  });

  return {
    output,
    strengtheningConditions:
      strengtheningConditions.length > 0
        ? strengtheningConditions
        : ["Sustained volume expansion above 1.5x RVOL with higher-low structure."],
  };
}

// --- AGENT 7: BEAR CASE ANALYST (INDEPENDENT — BLIND TO BULL CASE!) ---
export function runBearCaseAnalyst(params: {
  input: TradingAgentsInput;
  evidencePacket: EvidenceStorePacket;
  quant: SpecialistAgentOutput;
  pattern: SpecialistAgentOutput;
  catalyst: SpecialistAgentOutput;
  regime: SpecialistAgentOutput;
  historical: SpecialistAgentOutput;
}): { output: SpecialistAgentOutput; thesisFailureRisks: string[] } {
  const { input, evidencePacket, quant, pattern, catalyst, regime, historical } = params;
  const prov = baseProvenance("BEAR_CASE_ANALYST", "Bear Case Analyst", input, evidencePacket);
  const ind = input.technicalSetup.indicators;

  const bearPoints: string[] = [];
  const thesisFailureRisks: string[] = [];
  let strength = 0;

  // Actively look for genuine bearish evidence and pre-mortem failure modes — NO artificial disagreement when evidence is clean
  if (quant.directionalScore < -12) {
    strength += Math.abs(quant.directionalScore) * 0.42;
    bearPoints.push(`[e1] Quantitative indicators bearish (${quant.directionalScore}): ${quant.verifiedEvidence[1] ?? quant.conclusion}`);
  }
  if (ind.vwap !== null && input.currentPrice < ind.vwap) {
    strength += 12;
    bearPoints.push(`[e1] Price trades below session VWAP (₹${input.currentPrice.toFixed(2)} < ₹${ind.vwap.toFixed(2)}) — institutional supply overhead.`);
  }
  if (pattern.directionalScore < -12) {
    strength += Math.abs(pattern.directionalScore) * 0.34;
    bearPoints.push(`[e2] Bearish / failed chart structure (${pattern.directionalScore}): ${pattern.findings[0] ?? pattern.conclusion}`);
  }
  if (catalyst.directionalScore < -12) {
    strength += Math.abs(catalyst.directionalScore) * 0.28;
    bearPoints.push(`[e3] Negative verified catalyst (${catalyst.directionalScore}): ${catalyst.findings[0] ?? catalyst.conclusion}`);
  }
  if (regime.directionalScore < -12) {
    strength += Math.abs(regime.directionalScore) * 0.26;
    bearPoints.push(`[e4] Headwind from broad market/sector regime (${regime.directionalScore}): ${regime.conclusion}`);
  }
  if (historical.directionalScore < -12) {
    strength += Math.abs(historical.directionalScore) * 0.22;
    bearPoints.push(`[e5] Historical probability tilts bearish (${historical.directionalScore}).`);
  }

  // Structural pre-mortem failure checks (only triggered by actual verified numbers!)
  if (ind.rsi14 !== null && ind.rsi14 > 72) {
    strength += 16;
    const msg = `[e1] Overextension risk: RSI(14) at ${ind.rsi14.toFixed(1)} raises bull-trap / pullback probability.`;
    bearPoints.push(msg);
    thesisFailureRisks.push(msg);
  }
  if (input.changePct >= 4.2) {
    strength += 16;
    const msg = `[e1] Intraday chase risk: stock already extended +${input.changePct.toFixed(2)}% on the session.`;
    bearPoints.push(msg);
    thesisFailureRisks.push(msg);
  }
  if (ind.relativeVolume !== null && ind.relativeVolume < 0.8) {
    strength += 12;
    const msg = `[e1] Weak volume confirmation (RVOL ${ind.relativeVolume.toFixed(2)}x) increases false-breakout failure risk.`;
    bearPoints.push(msg);
    thesisFailureRisks.push(msg);
  }
  if (ind.resistanceLevels.length > 0 && input.currentPrice > 0) {
    const nearestRes = ind.resistanceLevels[0].price;
    const distPct = ((nearestRes - input.currentPrice) / input.currentPrice) * 100;
    if (distPct > 0 && distPct <= 0.45) {
      strength += 12;
      const msg = `[e1] Immediate overhead resistance at ₹${nearestRes.toFixed(2)} (${distPct.toFixed(2)}% away) caps near-term upside.`;
      bearPoints.push(msg);
      thesisFailureRisks.push(msg);
    }
  }
  if (input.isStaleData) {
    strength += 20;
    const msg = "[e6] Market data is stale — breakout levels may already have reversed.";
    bearPoints.push(msg);
    thesisFailureRisks.push(msg);
  }

  // Capture verified failed patterns or catalyst contradictions
  for (const r of [...pattern.risks, ...catalyst.risks]) {
    if (r.toLowerCase().includes("failed") || r.toLowerCase().includes("contradict") || r.toLowerCase().includes("priced_in")) {
      strength += 10;
      bearPoints.push(r);
      thesisFailureRisks.push(r);
    }
  }

  const score = Math.round(clamp(strength, 0, 100));
  const stance: SpecialistStance = score >= 28 ? "BEARISH" : "NEUTRAL";
  const confidence = Math.round(clamp(22 + score * 0.62, 15, 84));

  const output = SpecialistAgentOutputSchema.parse({
    ...prov,
    citedEvidenceIds: ["e1", "e2", "e3", "e4", "e5"],
    stance,
    directionalScore: -score,
    analysis:
      bearPoints.length > 0
        ? `Independent bearish challenge identified ${bearPoints.length} verified downside / thesis-failure risk(s) without seeing Bull Case output (challenge strength ${score}/100).`
        : "Independent bearish review found no material verified downside threats (no artificial disagreement fabricated).",
    verifiedEvidence: bearPoints.slice(0, 6),
    interpretation:
      bearPoints.length > 0
        ? ["Downside risks and failure triggers must be resolved before risking capital on a long thesis."]
        : ["Evidence does not justify inventing artificial bearish opposition."],
    findings:
      bearPoints.length > 0
        ? bearPoints.slice(0, 5)
        : ["No material verified bearish evidence detected."],
    evidence: bearPoints.slice(0, 6),
    relevantMetrics: {
      bearChallengeScore: score,
      downsideRisksCount: bearPoints.length,
      sawBullCaseOutput: false,
      artificialDisagreementAvoided: bearPoints.length === 0,
    },
    conclusion:
      score >= 28
        ? `BEAR CASE (-${score}/100): ${bearPoints[0]}`
        : `LOW BEAR PRESSURE (-${score}/100): No material verified downside threat.`,
    confidence,
    risks: thesisFailureRisks.slice(0, 5),
    missingInformation: [],
    invalidations: [
      ind.resistanceLevels[0]
        ? `Sustained high-volume close above ₹${ind.resistanceLevels[0].price.toFixed(2)} invalidates overhead rejection thesis.`
        : "Strong higher-high continuation invalidates bearish reversal thesis.",
    ],
  });

  return {
    output,
    thesisFailureRisks:
      thesisFailureRisks.length > 0
        ? thesisFailureRisks.slice(0, 5)
        : bearPoints.slice(0, 3),
  };
}

// --- AGENT 8: RISK ANALYST (HARD VETO AUTHORITY — 5 EXACT VERDICTS) ---
export function runRiskAnalystSpecialist(
  input: TradingAgentsInput,
  evidencePacket: EvidenceStorePacket,
  patternDetails: PatternStructuredDetail[]
): RiskAnalystOutput {
  const prov = baseProvenance("RISK_ANALYST", "Risk Analyst", input, evidencePacket);
  const ind = input.technicalSetup.indicators;
  const plan = input.predictiveAnalysis.suggestedTradePlan;
  const reg = input.regimeAssessment;

  const vetoReasons: string[] = [];
  const conditions: string[] = [];
  const evidence: string[] = [];
  const missing: string[] = [];
  const invalidations: string[] = [];
  let riskScore = 18;

  // 1. Data quality / insufficient data gate
  if (input.candles.length < 15 || input.currentPrice <= 0) {
    return RiskAnalystOutputSchema.parse({
      ...prov,
      citedEvidenceIds: ["e6", "e1"],
      stance: "INSUFFICIENT_DATA",
      directionalScore: 0,
      analysis: "Insufficient verified OHLCV data to calculate stop-loss, volatility, or risk/reward.",
      verifiedEvidence: [`[e6] Candle count=${input.candles.length}, LTP=${input.currentPrice}`],
      interpretation: ["Risk cannot be bounded without verified price history."],
      findings: ["INSUFFICIENT DATA — trade blocked."],
      evidence: [`[e6] Candles=${input.candles.length}`],
      relevantMetrics: { candleCount: input.candles.length, riskScore: 100 },
      conclusion: "INSUFFICIENT DATA: Cannot authorize trade without verified OHLCV data.",
      confidence: 95,
      risks: ["Unbounded risk due to missing market data."],
      missingInformation: ["Minimum 15 verified OHLCV candles."],
      invalidations: ["Do not execute any order."],
      verdict: "INSUFFICIENT DATA",
      vetoTriggered: true,
      vetoReasons: ["INSUFFICIENT_OHLCV_DATA: Fewer than 15 verified candles."],
      conditions: [],
      riskScore: 100,
      entry: null,
      stopLoss: null,
      target1: null,
      target2: null,
      riskRewardT1: null,
      riskRewardT2: null,
      overextended: false,
      tooLate: false,
      liquidityStatus: "UNAVAILABLE",
      spreadNote: "Level-2 bid/ask spread unavailable on free feed; conservative slippage floor applied.",
      slippageEstimatePct: 0.15,
    });
  }

  if (input.isStaleData) {
    riskScore += 45;
    vetoReasons.push("STALE_MARKET_DATA: Stale/delayed feed invalidates real-time entry and stop-loss placement.");
  }
  if (input.missingCandleCount >= 4) {
    riskScore += 30;
    vetoReasons.push(`DATA_GAPS: ${input.missingCandleCount} missing intraday candles degrade indicator integrity.`);
  }

  // 2. Liquidity & Spread/Slippage
  let liquidityStatus: RiskAnalystOutput["liquidityStatus"] = "UNAVAILABLE";
  let slippageEstimatePct = 0.08;
  if (input.tradedValueInr != null && input.tradedValueInr > 0) {
    if (input.tradedValueInr < 5_00_00_000) {
      liquidityStatus = "LOW_LIQUIDITY";
      slippageEstimatePct = 0.25;
      riskScore += 32;
      vetoReasons.push(
        `LOW_LIQUIDITY: Session traded value ₹${(input.tradedValueInr / 1e7).toFixed(2)} Cr is below ₹5 Cr intraday floor.`
      );
    } else {
      liquidityStatus = "ADEQUATE";
      slippageEstimatePct = input.tradedValueInr >= 50_00_00_000 ? 0.05 : 0.1;
      evidence.push(`[e6] Liquidity adequate: traded value ₹${(input.tradedValueInr / 1e7).toFixed(2)} Cr.`);
    }
  } else {
    missing.push("Intraday traded value (₹ Cr) and Level-2 order-book spread unavailable.");
    conditions.push("Verify NSE order-book bid/ask spread <= 0.10% before order placement.");
  }

  // 3. Market Regime & Event Risk
  if (reg && reg.allowedDirections.length === 0) {
    riskScore += 40;
    vetoReasons.push(`HOSTILE_MARKET_REGIME (${reg.intradayRegime}): ${reg.strategyGuidance}`);
  } else if (reg && reg.regimePolicy.probabilityDamping < 0.92) {
    riskScore += 12;
    conditions.push(
      `Regime ${reg.intradayRegime} applies probability damping (${reg.regimePolicy.probabilityDamping}x) and min R:R ${reg.regimePolicy.minRiskRewardOverride}:1.`
    );
  }

  const severeEvent = (input.catalysts ?? []).find(
    (c) =>
      (c.catalystCategory === "FRAUD_INVESTIGATION" || c.catalystCategory === "SEBI_REGULATORY") &&
      c.materialityScore >= 8
  );
  if (severeEvent) {
    riskScore += 30;
    vetoReasons.push(`SEVERE_EVENT_RISK: ${severeEvent.catalystCategory} (${severeEvent.sanitizedHeadline.slice(0, 70)}).`);
  }

  // 4. Volatility, Overextension & Trade Timing ("too late")
  const vwapDistAbs = ind.vwapDistancePct !== null ? Math.abs(ind.vwapDistancePct) : 0;
  const overextended =
    vwapDistAbs >= 2.6 ||
    Math.abs(input.changePct) >= 4.5 ||
    (ind.rsi14 !== null && (ind.rsi14 >= 78 || ind.rsi14 <= 22));
  const tooLate = Math.abs(input.changePct) >= 4.8 || vwapDistAbs >= 3.2;

  if (tooLate) {
    riskScore += 32;
    vetoReasons.push(
      `ENTRY_TOO_LATE: Price already moved ${input.changePct >= 0 ? "+" : ""}${input.changePct.toFixed(2)}% (VWAP dist ${vwapDistAbs.toFixed(2)}%) — chasing risk.`
    );
  } else if (overextended) {
    riskScore += 16;
    conditions.push(
      `Overextended from VWAP (${vwapDistAbs.toFixed(2)}%) — wait for pullback/retest instead of market chasing.`
    );
  }

  if (ind.atr14 !== null && input.currentPrice > 0) {
    const atrPct = (ind.atr14 / input.currentPrice) * 100;
    evidence.push(`[e1] ATR(14) = ₹${ind.atr14.toFixed(2)} (${atrPct.toFixed(2)}% of LTP).`);
    if (atrPct > 3.5) {
      riskScore += 18;
      conditions.push(`High ATR volatility (${atrPct.toFixed(2)}%) — tighten quantity to preserve ₹50 max risk cap.`);
    }
  }

  // 5. Pattern failure / unconfirmed check
  const hasFailedPattern = patternDetails.some((p) => p.stage === "FAILED" || p.stage === "INVALIDATED");
  const onlyFormingPatterns =
    patternDetails.length > 0 && patternDetails.every((p) => p.stage === "FORMING");
  if (hasFailedPattern) {
    riskScore += 20;
    conditions.push("Recent failed/invalidated pattern detected — high false-breakout risk.");
  }

  // 6. Entry / Stop-Loss / Targets / R:R & Cost-Adjusted Geometry
  let entry: number | null = null;
  let stopLoss: number | null = null;
  let target1: number | null = null;
  let target2: number | null = null;
  let riskRewardT1: number | null = null;
  let riskRewardT2: number | null = null;

  if (plan) {
    entry = round2(plan.entryTrigger);
    stopLoss = round2(plan.stopLoss);
    target1 = round2(plan.target1);
    target2 = round2(plan.target2);

    const riskPerShare = Math.abs(entry - stopLoss);
    const reward1 = Math.abs(target1 - entry);
    const reward2 = Math.abs(target2 - entry);
    const geomValid =
      (plan.direction === "BUY" && stopLoss < entry && target1 > entry) ||
      (plan.direction === "SHORT" && stopLoss > entry && target1 < entry);

    if (!geomValid || riskPerShare <= 0) {
      riskScore += 45;
      vetoReasons.push("INVALID_TRADE_GEOMETRY: Stop-loss or target violates directional OHLCV order.");
    } else {
      riskRewardT1 = round2(reward1 / riskPerShare);
      riskRewardT2 = round2(reward2 / riskPerShare);
      const minRR = reg?.regimePolicy.minRiskRewardOverride ?? 1.5;
      evidence.push(`[e6] Geometry verified: Entry ₹${entry} · SL ₹${stopLoss} · T1 ₹${target1} · R:R ${riskRewardT1}:1 (min ${minRR}:1).`);
      invalidations.push(`Hard stop-loss / structural invalidation at ₹${stopLoss.toFixed(2)}.`);

      if (riskRewardT1 < minRR) {
        riskScore += 30;
        vetoReasons.push(`INSUFFICIENT_RISK_REWARD: R:R ${riskRewardT1}:1 is below required ${minRR}:1 floor.`);
      }
      if (Math.abs(entry - input.currentPrice) / Math.max(0.01, input.currentPrice) > 0.08) {
        riskScore += 32;
        vetoReasons.push("ENTRY_STALE_OR_OUT_OF_RANGE: Entry deviates >8% from current verified price.");
      }

      // Groww cost viability check using real capital-capped intraday position size (₹2,500 * 4x leverage / ₹50 max risk)
      const maxAffordableQty = Math.floor((DEFAULT_RISK_CONFIG.capital * 4) / Math.max(1, entry));
      const riskBudgetQty = Math.floor(DEFAULT_RISK_CONFIG.maxRiskPerTrade / Math.max(0.05, riskPerShare));
      const qty = Math.max(1, Math.min(maxAffordableQty, riskBudgetQty));
      const costs = estimateIndianIntradayCosts(entry, target1, qty, plan.direction);
      const grossAtT1 = reward1 * qty;
      if (costs.totalCosts >= grossAtT1 * 0.45) {
        riskScore += 22;
        vetoReasons.push(
          `COST_DRAG_EXCESSIVE: Groww charges+slippage (₹${costs.totalCosts.toFixed(2)}) consume >45% of T1 gross profit (₹${grossAtT1.toFixed(2)} for ${qty} sh).`
        );
      } else {
        evidence.push(`[e6] Groww round-trip cost estimate: ₹${costs.totalCosts.toFixed(2)} for ${qty} sh (viable vs ₹${grossAtT1.toFixed(2)} T1 gross).`);
      }
    }
  } else {
    riskScore += 22;
    conditions.push("No validated entry/stop-loss/target plan yet — monitor only until setup forms.");
  }

  const clampedRisk = Math.round(clamp(riskScore, 0, 100));
  let verdict: RiskAnalystVerdict;
  if (vetoReasons.length > 0 || clampedRisk >= 72) {
    verdict = "REJECTED";
  } else if (!plan || onlyFormingPatterns || clampedRisk >= 56) {
    verdict = "WATCH ONLY";
  } else if (conditions.length > 0 || clampedRisk >= 38) {
    verdict = "APPROVED WITH CONDITIONS";
  } else {
    verdict = "APPROVED";
  }

  const vetoTriggered = verdict === "REJECTED";

  return RiskAnalystOutputSchema.parse({
    ...prov,
    citedEvidenceIds: ["e6", "e1", "e4"],
    stance: vetoTriggered ? "BEARISH" : "NEUTRAL",
    directionalScore: vetoTriggered ? -85 : verdict === "WATCH ONLY" ? -25 : 0,
    analysis: vetoTriggered
      ? `Risk Analyst REJECTS trade (risk ${clampedRisk}/100): ${vetoReasons[0] ?? "Risk threshold exceeded."}`
      : `Risk Analyst verdict: ${verdict} (risk ${clampedRisk}/100${riskRewardT1 ? `, R:R ${riskRewardT1}:1` : ""}).`,
    verifiedEvidence: evidence.length > 0 ? evidence : ["[e6] Risk checklist evaluated on verified OHLCV."],
    interpretation: [
      vetoTriggered
        ? "Hard veto active — Final Synthesizer MUST NOT override Risk Analyst rejection."
        : verdict === "WATCH ONLY"
          ? "Setup lacks execution-ready confirmation or acceptable risk margin."
          : "Trade geometry and risk controls are within acceptable parameters.",
    ],
    findings: [...vetoReasons, ...conditions, ...evidence].slice(0, 5),
    evidence,
    relevantMetrics: {
      verdict,
      riskScore: clampedRisk,
      vetoTriggered,
      entry,
      stopLoss,
      target1,
      target2,
      riskRewardT1,
      overextended,
      tooLate,
      slippageEstimatePct,
    },
    conclusion: `${verdict} (Risk Score ${clampedRisk}/100).`,
    confidence: vetoTriggered ? 92 : 78,
    risks: [...vetoReasons, ...conditions].slice(0, 6),
    missingInformation: missing,
    invalidations:
      invalidations.length > 0 ? invalidations : ["Any close violating verified intraday support/resistance."],
    verdict,
    vetoTriggered,
    vetoReasons,
    conditions,
    riskScore: clampedRisk,
    entry,
    stopLoss,
    target1,
    target2,
    riskRewardT1,
    riskRewardT2,
    overextended,
    tooLate,
    liquidityStatus,
    spreadNote: "Level-2 order-book spread unavailable on free feed; conservative slippage estimate applied.",
    slippageEstimatePct,
  });
}

// --- AGENT 9: FINAL DECISION SYNTHESIZER (EVIDENCE- & RELIABILITY-WEIGHTED, NEVER MAJORITY VOTE) ---
export function synthesizeTradingAgentsDecision(params: {
  input: TradingAgentsInput;
  evidencePacket: EvidenceStorePacket;
  quantitativeAnalyst: SpecialistAgentOutput;
  technicalPatternAnalyst: SpecialistAgentOutput;
  equityCatalystAnalyst: SpecialistAgentOutput;
  marketRegimeAnalyst: SpecialistAgentOutput;
  historicalProbabilityAnalyst: SpecialistAgentOutput;
  bullCaseAnalyst: SpecialistAgentOutput;
  bearCaseAnalyst: SpecialistAgentOutput;
  riskAnalyst: RiskAnalystOutput;
  patternDetails: PatternStructuredDetail[];
  historicalAudit: HistoricalProbabilityAudit;
  bullStrengtheningConditions: string[];
  bearThesisFailureRisks: string[];
  tierApplied?: FinalTradingAgentsSynthesis["tierApplied"];
  cacheHit?: boolean;
  fallbackTriggered?: boolean;
  fallbackReasons?: string[];
}): FinalTradingAgentsSynthesis {
  const {
    input,
    evidencePacket,
    quantitativeAnalyst,
    technicalPatternAnalyst,
    equityCatalystAnalyst,
    marketRegimeAnalyst,
    historicalProbabilityAnalyst,
    bullCaseAnalyst,
    bearCaseAnalyst,
    riskAnalyst,
    patternDetails,
    historicalAudit,
    bullStrengtheningConditions,
    bearThesisFailureRisks,
  } = params;

  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const dataQuality = evidencePacket.dataQuality;

  // Evidence- & historical-reliability-weighted scoring (NOT majority vote or simple averaging!)
  const w = input.agentReliabilityWeights ?? {};
  const coreSpecialists: Array<{ agent: SpecialistAgentOutput; baseWeight: number; evidenceQuality: number }> = [
    {
      agent: quantitativeAnalyst,
      baseWeight: w.QUANTITATIVE_ANALYST ?? 0.30,
      evidenceQuality: input.candles.length >= 25 && !input.isStaleData ? 0.92 : 0.45,
    },
    {
      agent: technicalPatternAnalyst,
      baseWeight: w.TECHNICAL_PATTERN_ANALYST ?? 0.20,
      evidenceQuality: patternDetails.some((p) => p.stage === "CONFIRMED") ? 0.86 : 0.48,
    },
    {
      agent: historicalProbabilityAnalyst,
      baseWeight: w.HISTORICAL_PROBABILITY_ANALYST ?? 0.18,
      evidenceQuality: historicalAudit.sampleSize >= 30 && historicalAudit.inSampleOrOos === "OUT_OF_SAMPLE" ? 0.90 : 0.35,
    },
    {
      agent: marketRegimeAnalyst,
      baseWeight: w.MARKET_REGIME_ANALYST ?? 0.18,
      evidenceQuality: input.regimeAssessment ? 0.88 : 0.30,
    },
    {
      agent: equityCatalystAnalyst,
      baseWeight: w.EQUITY_CATALYST_ANALYST ?? 0.14,
      evidenceQuality: (input.catalysts?.length ?? 0) > 0 ? 0.82 : 0.40,
    },
  ];

  let weightedScoreNum = 0;
  let weightedConfNum = 0;
  let weightDenom = 0;

  for (const item of coreSpecialists) {
    // Weight scales by BOTH historical reliability AND verified evidence quality — low-evidence agents cannot outvote strong quant evidence!
    const effW = item.baseWeight * (0.2 + 0.8 * item.evidenceQuality);
    weightedScoreNum += item.agent.directionalScore * effW;
    weightedConfNum += item.agent.confidence * effW;
    weightDenom += effW;
  }

  const specialistWeighted = weightDenom > 0 ? weightedScoreNum / weightDenom : 0;
  // Independent Bull vs Bear debate advantage (bull is 0..100, bear is -100..0)
  const netDebate = clamp(bullCaseAnalyst.directionalScore + bearCaseAnalyst.directionalScore, -100, 100);
  const weightedCompositeScore = Math.round(clamp(specialistWeighted * 0.82 + netDebate * 0.18, -100, 100));

  // Explicit Disagreement & Contradiction Tracking
  const allDomain = coreSpecialists.map((c) => c.agent);
  const bullAgents = allDomain.filter((a) => a.stance === "BULLISH");
  const bearAgents = allDomain.filter((a) => a.stance === "BEARISH");
  const activeScores = allDomain
    .filter((a) => a.stance !== "INSUFFICIENT_DATA" && Math.abs(a.directionalScore) >= 12)
    .map((a) => a.directionalScore);

  const contradictoryEvidence: string[] = [];
  const unresolvedConflicts: string[] = [];

  if (bullCaseAnalyst.directionalScore >= 30 && Math.abs(bearCaseAnalyst.directionalScore) >= 30) {
    unresolvedConflicts.push(
      `Contested Bull (${bullCaseAnalyst.directionalScore}/100) vs Bear (${Math.abs(bearCaseAnalyst.directionalScore)}/100) debate.`
    );
  }
  if (quantitativeAnalyst.stance === "BULLISH" && marketRegimeAnalyst.stance === "BEARISH") {
    contradictoryEvidence.push("Stock quantitative trend is BULLISH while broad market regime is BEARISH.");
  }
  if (quantitativeAnalyst.stance === "BEARISH" && marketRegimeAnalyst.stance === "BULLISH") {
    contradictoryEvidence.push("Stock quantitative trend is BEARISH against a BULLISH broad market regime.");
  }
  if (equityCatalystAnalyst.relevantMetrics.hasContradiction === true) {
    contradictoryEvidence.push("Verified catalyst headline contradicts intraday price/volume response.");
  }
  if (patternDetails.some((p) => p.stage === "FAILED" || p.stage === "INVALIDATED")) {
    contradictoryEvidence.push("Failed/invalidated chart pattern contradicts breakout continuation.");
  }

  let disagreementScore = 0;
  if (activeScores.length >= 2) {
    const mean = activeScores.reduce((s, v) => s + v, 0) / activeScores.length;
    const std = Math.sqrt(activeScores.reduce((s, v) => s + (v - mean) ** 2, 0) / activeScores.length);
    disagreementScore = Math.round(
      clamp(
        std * 1.1 +
          (bullAgents.length > 0 && bearAgents.length > 0 ? 24 : 0) +
          (contradictoryEvidence.length + unresolvedConflicts.length) * 10,
        0,
        100
      )
    );
  }

  const dominantSide = weightedCompositeScore >= 0 ? "BULLISH" : "BEARISH";
  const agreements: string[] = [];
  const disagreements: string[] = [];
  const aligned = dominantSide === "BULLISH" ? bullAgents : bearAgents;
  const opposing = dominantSide === "BULLISH" ? bearAgents : bullAgents;
  if (aligned.length > 0) {
    agreements.push(`${aligned.map((a) => a.agentName).join(", ")} align ${dominantSide.toLowerCase()}.`);
  }
  if (opposing.length > 0) {
    disagreements.push(`${opposing.map((a) => a.agentName).join(", ")} oppose the ${dominantSide.toLowerCase()} bias.`);
  }
  if (riskAnalyst.vetoTriggered) {
    disagreements.push(`Risk Analyst HARD VETO (${riskAnalyst.verdict}): ${riskAnalyst.vetoReasons[0] ?? riskAnalyst.conclusion}`);
  }

  // Confidence Status (strictly honest — never claims VALIDATED/CALIBRATED when N < 30)
  let confidenceStatus: ConfidenceStatus;
  if (historicalAudit.sampleSize === 0 && !input.quantModelOutput) {
    confidenceStatus = "UNBACKTESTED";
  } else if (historicalAudit.sampleSize < 30) {
    confidenceStatus =
      input.quantModelOutput?.calibrationStatus === "EXPERIMENTAL"
        ? "EXPERIMENTAL"
        : "SAMPLE TOO SMALL";
  } else if (historicalAudit.inSampleOrOos === "OUT_OF_SAMPLE" && historicalAudit.costsIncluded) {
    confidenceStatus =
      historicalAudit.brierScore != null && historicalAudit.brierScore <= 0.22
        ? "VALIDATED"
        : "CALIBRATED";
  } else {
    confidenceStatus = "UNCALIBRATED";
  }

  // Directional Probabilities strictly from Quant Engine (NEVER invented by LLM!)
  const rawProbs = input.quantModelOutput
    ? normalizeDirectionalProbabilities(
        input.quantModelOutput.upProbabilityPct,
        input.quantModelOutput.downProbabilityPct,
        input.quantModelOutput.sidewaysProbabilityPct
      )
    : normalizeDirectionalProbabilities(
        input.predictiveAnalysis.probUpPct,
        input.predictiveAnalysis.probDownPct,
        input.predictiveAnalysis.probSidewaysPct
      );

  const probSource = input.quantModelOutput
    ? `Quant model ${input.quantModelOutput.modelId} (${confidenceStatus}, N=${historicalAudit.sampleSize})`
    : `PredictWise quantitative engine (${confidenceStatus}, N=${historicalAudit.sampleSize})`;

  // Final Calibrated Confidence
  let calibratedConfidence = weightDenom > 0 ? weightedConfNum / weightDenom : 25;
  calibratedConfidence -= disagreementScore * 0.28;
  if (riskAnalyst.verdict === "REJECTED" || riskAnalyst.verdict === "INSUFFICIENT DATA") {
    calibratedConfidence -= 32;
  } else if (riskAnalyst.verdict === "WATCH ONLY") {
    calibratedConfidence -= 14;
  } else if (riskAnalyst.verdict === "APPROVED WITH CONDITIONS") {
    calibratedConfidence -= 6;
  }
  if (dataQuality !== "VERIFIED") calibratedConfidence -= 12;
  if (confidenceStatus !== "VALIDATED" && confidenceStatus !== "CALIBRATED") {
    calibratedConfidence = Math.min(calibratedConfidence, 72);
  }
  calibratedConfidence = Math.round(clamp(calibratedConfidence, 8, 88));

  // Final Decision Rules — HARD INVARIANTS:
  // 1. Risk Analyst REJECTED / INSUFFICIENT DATA can NEVER be overridden.
  // 2. NO TRADE is preferred when evidence is weak or conflicted.
  // 3. FORMING patterns -> WAIT FOR CONFIRMATION.
  const allowShort = input.allowShortSelling !== false;
  const reg = input.regimeAssessment;
  const desiredSide: "BUY" | "SHORT" | null =
    weightedCompositeScore >= 24 ? "BUY" : weightedCompositeScore <= -24 ? "SHORT" : null;
  const regimeBlocks =
    desiredSide !== null && reg != null && !reg.allowedDirections.includes(desiredSide);
  const onlyForming =
    patternDetails.length > 0 && patternDetails.every((p) => p.stage === "FORMING");

  let decision: FinalDecisionLabel;
  const finalReasoning: string[] = [];

  if (dataQuality === "UNAVAILABLE" || dataQuality === "INCOMPLETE" || riskAnalyst.verdict === "INSUFFICIENT DATA") {
    decision = "INSUFFICIENT DATA";
    finalReasoning.push(`Data quality is ${dataQuality} — analysis cannot authorize an actionable setup.`);
  } else if (riskAnalyst.verdict === "REJECTED") {
    decision = "NO TRADE";
    finalReasoning.push(
      `Risk Analyst hard veto (${riskAnalyst.verdict}, risk ${riskAnalyst.riskScore}/100) cannot be overridden: ${riskAnalyst.vetoReasons[0] ?? riskAnalyst.conclusion}`
    );
  } else if (regimeBlocks) {
    decision = "NO TRADE";
    finalReasoning.push(
      `Market Regime (${reg!.intradayRegime}) disallows ${desiredSide} setups under active regime policy.`
    );
  } else if (disagreementScore >= 52) {
    decision = "NO TRADE";
    finalReasoning.push(
      `High specialist disagreement (${disagreementScore}/100) and unresolved conflicts — NO TRADE preferred over forcing a directional call.`
    );
  } else if (desiredSide === null) {
    decision = Math.abs(weightedCompositeScore) >= 12 ? "WATCH" : "NO TRADE";
    finalReasoning.push(
      `Evidence-weighted composite conviction (${weightedCompositeScore >= 0 ? "+" : ""}${weightedCompositeScore}/100) is below actionable threshold.`
    );
  } else if (riskAnalyst.verdict === "WATCH ONLY" || onlyForming) {
    decision = onlyForming ? "WAIT FOR CONFIRMATION" : "WATCH";
    finalReasoning.push(
      onlyForming
        ? "Detected chart/candlestick pattern is FORMING only — await confirmed candle close before entry."
        : "Risk Analyst marked setup WATCH ONLY pending cleaner entry geometry or volatility contraction."
    );
  } else if (desiredSide === "SHORT" && !allowShort) {
    decision = "WATCH";
    finalReasoning.push("Bearish setup identified, but short-selling is outside current permitted scope.");
  } else {
    decision = desiredSide === "BUY" ? "BUY SETUP" : "SELL/SHORT SETUP";
    finalReasoning.push(
      `Evidence-weighted synthesis (${weightedCompositeScore >= 0 ? "+" : ""}${weightedCompositeScore}/100) aligns across quantitative, structural, and risk gates (${riskAnalyst.verdict}).`
    );
  }

  finalReasoning.push(
    `Directional probabilities (quant engine): UP ${rawProbs.upPct}% / DOWN ${rawProbs.downPct}% / SIDEWAYS ${rawProbs.sidewaysPct}% (${confidenceStatus}).`
  );
  finalReasoning.push(
    `Independent Bull (${bullCaseAnalyst.directionalScore}/100) vs Bear (${Math.abs(bearCaseAnalyst.directionalScore)}/100) debate; Risk score ${riskAnalyst.riskScore}/100.`
  );

  const agreementLevel: FinalTradingAgentsSynthesis["agentDisagreement"]["level"] =
    dataQuality === "UNAVAILABLE" || dataQuality === "INCOMPLETE"
      ? "INSUFFICIENT_DATA"
      : riskAnalyst.vetoTriggered
        ? "RISK_VETOED"
        : disagreementScore >= 52
          ? "HIGH_DISAGREEMENT"
          : disagreementScore <= 22 && aligned.length >= 3
            ? "STRONG_ALIGNMENT"
            : "MODERATE_ALIGNMENT";

  const finalSynthesizer = SpecialistAgentOutputSchema.parse({
    ...baseProvenance("FINAL_DECISION_SYNTHESIZER", "Final Decision Synthesizer", input, evidencePacket),
    citedEvidenceIds: ["e1", "e2", "e3", "e4", "e5", "e6"],
    stance:
      decision === "BUY SETUP"
        ? "BULLISH"
        : decision === "SELL/SHORT SETUP"
          ? "BEARISH"
          : decision === "INSUFFICIENT DATA"
            ? "INSUFFICIENT_DATA"
            : "NEUTRAL",
    directionalScore: weightedCompositeScore,
    analysis: finalReasoning.join(" "),
    verifiedEvidence: [
      `Weighted score ${weightedCompositeScore}/100 (non-majority evidence- & reliability-weighted).`,
      `Risk Analyst verdict: ${riskAnalyst.verdict} (${riskAnalyst.riskScore}/100).`,
      `Disagreement score: ${disagreementScore}/100 (${agreementLevel}).`,
    ],
    interpretation: finalReasoning,
    findings: finalReasoning,
    evidence: [...agreements, ...disagreements].slice(0, 6),
    relevantMetrics: {
      decision,
      weightedCompositeScore,
      disagreementScore,
      calibratedConfidence,
      confidenceStatus,
      dataQuality,
    },
    conclusion: `${decision} (Confidence ${calibratedConfidence}%, Status: ${confidenceStatus}).`,
    confidence: calibratedConfidence,
    risks: [...riskAnalyst.vetoReasons, ...contradictoryEvidence, ...unresolvedConflicts].slice(0, 6),
    missingInformation: Array.from(
      new Set([
        ...quantitativeAnalyst.missingInformation,
        ...marketRegimeAnalyst.missingInformation,
        ...riskAnalyst.missingInformation,
      ])
    ).slice(0, 6),
    invalidations: riskAnalyst.invalidations,
  });

  // Provenance Honesty Disclosure across all 9 agents
  const allNine = [
    quantitativeAnalyst,
    technicalPatternAnalyst,
    equityCatalystAnalyst,
    marketRegimeAnalyst,
    historicalProbabilityAnalyst,
    bullCaseAnalyst,
    bearCaseAnalyst,
    riskAnalyst,
    finalSynthesizer,
  ];
  const llmAgents = allNine.filter((a) => a.executionMode === "LLM_SPECIALIST");
  const detAgents = allNine.filter((a) => a.executionMode === "DETERMINISTIC_QUANT");
  const uniqueModelsUsed = Array.from(new Set(allNine.map((a) => `${a.provider}:${a.model}`)));

  let sharedModelWarning: string;
  if (llmAgents.length === 0) {
    sharedModelWarning =
      "All 9 specialists executed deterministically on verified PredictWise quantitative engines (zero external LLM calls). Independence comes from separated evidence subsets and blind Bull/Bear evaluation, not multiple LLM providers.";
  } else {
    const llmModels = Array.from(new Set(llmAgents.map((a) => `${a.provider}:${a.model}`)));
    sharedModelWarning =
      llmModels.length === 1
        ? `DISCLOSURE: ${llmAgents.length} LLM specialist(s) shared a single underlying model (${llmModels[0]}). Context isolation & blind Bull/Bear prompts reduced anchoring, but underlying model weights are shared.`
        : `${llmAgents.length} specialist(s) ran across ${llmModels.length} distinct model(s) (${llmModels.join(", ")}); ${detAgents.length} specialist(s) ran deterministically on verified quant calculations.`;
  }

  const entryPrice = riskAnalyst.entry;
  const atr = input.technicalSetup.indicators.atr14 ?? Math.max(0.25, input.currentPrice * 0.005);
  const setupLabel =
    patternDetails.find((p) => p.stage === "CONFIRMED")?.patternName ??
    patternDetails[0]?.patternName ??
    `${input.technicalSetup.trend.overallIntradayTrend} Intraday Structure`;

  return FinalTradingAgentsSynthesisSchema.parse({
    analysisId: `ta-${input.symbol.toUpperCase()}-${input.nowMs ?? Date.now()}`,
    generatedAt: nowIso,
    tierApplied: params.tierApplied ?? "TIER_3_FULL_MULTI_AGENT",
    cacheHit: params.cacheHit ?? false,
    stock: {
      symbol: input.symbol.toUpperCase(),
      name: input.stockName,
      sector: input.sector,
      timeframe: input.timeframe,
      lastPrice: round2(input.currentPrice),
      changePct: round2(input.changePct),
    },
    decision,
    directionalProbabilities: {
      ...rawProbs,
      source: probSource,
    },
    setup: setupLabel,
    entry: {
      price: entryPrice,
      rangeLow: entryPrice !== null ? round2(entryPrice - atr * 0.15) : null,
      rangeHigh: entryPrice !== null ? round2(entryPrice + atr * 0.15) : null,
      dataTimestamp: input.dataTimestamp,
    },
    stopLoss: {
      level: riskAnalyst.stopLoss,
      reasoning:
        riskAnalyst.stopLoss !== null
          ? `Structural OHLCV / ATR invalidation at ₹${riskAnalyst.stopLoss.toFixed(2)}.`
          : "No active stop-loss (non-actionable setup).",
    },
    targets: {
      target1: riskAnalyst.target1,
      target2: riskAnalyst.target2,
      reasoning:
        riskAnalyst.target1 !== null
          ? `Derived from verified OHLCV range/ATR projections (T1 ₹${riskAnalyst.target1.toFixed(2)}${riskAnalyst.target2 != null ? `, T2 ₹${riskAnalyst.target2.toFixed(2)}` : ""}).`
          : "No active price targets (non-actionable setup).",
    },
    riskReward: {
      toTarget1: riskAnalyst.riskRewardT1,
      toTarget2: riskAnalyst.riskRewardT2,
    },
    expectedTimeframe:
      input.timeframe === "1d" ? "1–5 trading sessions (swing)" : "30–120 minutes (intraday NSE session)",
    bullCase: {
      summary: bullCaseAnalyst.conclusion,
      points: bullCaseAnalyst.findings,
      strengtheningConditions: bullStrengtheningConditions,
      score: bullCaseAnalyst.directionalScore,
    },
    bearCase: {
      summary: bearCaseAnalyst.conclusion,
      points: bearCaseAnalyst.findings,
      thesisFailureRisks: bearThesisFailureRisks,
      score: Math.abs(bearCaseAnalyst.directionalScore),
    },
    riskAnalysis: {
      verdict: riskAnalyst.verdict,
      vetoTriggered: riskAnalyst.vetoTriggered,
      riskScore: riskAnalyst.riskScore,
      mainThreats: [...riskAnalyst.vetoReasons, ...riskAnalyst.conditions].slice(0, 6),
      invalidationConditions: riskAnalyst.invalidations,
      conditions: riskAnalyst.conditions,
    },
    agentDisagreement: {
      score: disagreementScore,
      level: agreementLevel,
      agreements,
      disagreements,
      contradictoryEvidence,
      unresolvedConflicts,
    },
    confidenceStatus,
    dataQuality,
    finalReasoning,
    weightingMethod: "EVIDENCE_AND_RELIABILITY_WEIGHTED_NOT_MAJORITY_VOTE",
    weightedCompositeScore,
    calibratedConfidence,
    provenanceSummary: {
      bullBearBlindIndependent: true,
      sharedModelWarning,
      llmAgentsCount: llmAgents.length,
      deterministicAgentsCount: detAgents.length,
      uniqueModelsUsed,
      fallbackTriggered: params.fallbackTriggered ?? false,
      fallbackReasons: params.fallbackReasons ?? [],
      notEmbeddedDisclosure: TRADING_AGENTS_DEEP_AUDIT.integrationDecision.notEmbeddedDisclosure,
    },
    patternDetails,
    historicalAudit,
    evidencePacket,
    specialists: {
      quantitativeAnalyst,
      technicalPatternAnalyst,
      equityCatalystAnalyst,
      marketRegimeAnalyst,
      historicalProbabilityAnalyst,
      bullCaseAnalyst,
      bearCaseAnalyst,
      riskAnalyst,
      finalSynthesizer,
    },
  });
}

/** Convenience pure-deterministic runner for all 9 specialists (used by tests, fallback, and Tier 3 baseline). */
export function runDeterministicTradingAgentsTeam(
  input: TradingAgentsInput,
  options?: {
    tierApplied?: FinalTradingAgentsSynthesis["tierApplied"];
    cacheHit?: boolean;
    fallbackTriggered?: boolean;
    fallbackReasons?: string[];
  }
): FinalTradingAgentsSynthesis {
  const evidencePacket = buildImmutableEvidenceStore(input);
  const quantitativeAnalyst = runQuantitativeAnalyst(input, evidencePacket);
  const { output: technicalPatternAnalyst, patternDetails } = runTechnicalPatternAnalyst(
    input,
    evidencePacket
  );
  const equityCatalystAnalyst = runEquityCatalystAnalyst(input, evidencePacket);
  const marketRegimeAnalyst = runMarketRegimeAnalyst(input, evidencePacket);
  const { output: historicalProbabilityAnalyst, audit: historicalAudit } =
    runHistoricalProbabilityAnalyst(input, evidencePacket);

  // Strict blind independence: Bull and Bear receive ONLY core specialist evidence (e1..e5), never each other!
  const bullRes = runBullCaseAnalyst({
    input,
    evidencePacket,
    quant: quantitativeAnalyst,
    pattern: technicalPatternAnalyst,
    catalyst: equityCatalystAnalyst,
    regime: marketRegimeAnalyst,
    historical: historicalProbabilityAnalyst,
  });
  const bearRes = runBearCaseAnalyst({
    input,
    evidencePacket,
    quant: quantitativeAnalyst,
    pattern: technicalPatternAnalyst,
    catalyst: equityCatalystAnalyst,
    regime: marketRegimeAnalyst,
    historical: historicalProbabilityAnalyst,
  });

  const riskAnalyst = runRiskAnalystSpecialist(input, evidencePacket, patternDetails);

  return synthesizeTradingAgentsDecision({
    input,
    evidencePacket,
    quantitativeAnalyst,
    technicalPatternAnalyst,
    equityCatalystAnalyst,
    marketRegimeAnalyst,
    historicalProbabilityAnalyst,
    bullCaseAnalyst: bullRes.output,
    bearCaseAnalyst: bearRes.output,
    riskAnalyst,
    patternDetails,
    historicalAudit,
    bullStrengtheningConditions: bullRes.strengtheningConditions,
    bearThesisFailureRisks: bearRes.thesisFailureRisks,
    tierApplied: options?.tierApplied,
    cacheHit: options?.cacheHit,
    fallbackTriggered: options?.fallbackTriggered,
    fallbackReasons: options?.fallbackReasons,
  });
}

// ============================================================================
// STEP 7 — 6-WAY CHRONOLOGICAL MULTI-AGENT VALUE-ADD EXPERIMENT HARNESS
// ============================================================================

export type SixWayVariantId =
  | "1_QUANT_ENGINE_ALONE"
  | "2_QUANT_PLUS_SINGLE_AI"
  | "3_QUANT_PLUS_SPECIALISTS"
  | "4_QUANT_PLUS_BULL_BEAR_DEBATE"
  | "5_QUANT_PLUS_RISK_VETO"
  | "6_FULL_MULTI_AGENT_SYNTHESIS";

export interface SixWayVariantMetrics {
  variantId: SixWayVariantId;
  label: string;
  evaluatedBars: number;
  tradesTaken: number;
  wins: number;
  losses: number;
  directionalAccuracyPct: number;
  upCalls: number;
  upAccuracyPct: number | null;
  downCalls: number;
  downAccuracyPct: number | null;
  sidewaysCalls: number;
  sidewaysAccuracyPct: number | null;
  brierScore: number | null;
  expectedCalibrationErrorPct: number | null;
  calibrationStatus: "VALIDATED" | "CALIBRATED" | "EXPERIMENTAL" | "SAMPLE TOO SMALL";
  falsePositiveCount: number;
  falsePositiveRatePct: number;
  falsePositiveReductionVsBaselinePct: number;
  missedOpportunitiesCount: number;
  missedOpportunityRatePct: number;
  targetHitCount: number;
  targetHitRatePct: number;
  stopLossHitCount: number;
  stopLossHitRatePct: number;
  totalNetPnlInr: number;
  netExpectancyInr: number;
  profitFactor: number | null;
  maxDrawdownInr: number;
  avgRiskReward: number;
  decisionConsistencyPct: number;
  noTradeCount: number;
  noTradeAvoidedLossCount: number;
  noTradeMissedWinCount: number;
  noTradeEffectivenessPct: number | null;
}

export interface SixWayAgentAttributionRow {
  agentId: SpecialistAgentId;
  agentName: string;
  evaluatedBars: number;
  directionalCalls: number;
  rawDirectionalAccuracyPct: number | null;
  upAccuracyPct: number | null;
  downAccuracyPct: number | null;
  sidewaysAccuracyPct: number | null;
  falsePositives: number;
  falsePositiveRatePct: number | null;
  missedOpportunities: number;
  brierScore: number | null;
  vetoCount: number;
  vetoSavedLosses: number;
  vetoBlockedWins: number;
  vetoSaveRatePct: number | null;
  signalClassification:
    | "IMPROVES_DECISIONS"
    | "NEUTRAL"
    | "NOISE_CANDIDATE"
    | "SAMPLE_TOO_SMALL";
  finding: string;
}

export interface SixWayMultiAgentExperimentReport {
  executedAt: string;
  timeframe: string;
  symbolsEvaluated: string[];
  totalBarsEvaluated: number;
  horizonBars: number;
  costsIncluded: true;
  methodology: string;
  variants: SixWayVariantMetrics[];
  agentAttribution: SixWayAgentAttributionRow[];
  bestVariantByExpectancy: SixWayVariantId;
  fullMultiAgentImprovesOverQuantBaseline: boolean;
  architectureRecommendation:
    | "KEEP_FULL_MULTI_AGENT"
    | "SIMPLIFY_TO_BEST_VARIANT"
    | "INSUFFICIENT_SAMPLE";
  rationale: string;
}

interface VariantAccumulator {
  variantId: SixWayVariantId;
  label: string;
  evaluatedBars: number;
  tradesTaken: number;
  wins: number;
  losses: number;
  dirTotal: number;
  dirCorrect: number;
  upCalls: number;
  upCorrect: number;
  downCalls: number;
  downCorrect: number;
  sidewaysCalls: number;
  sidewaysCorrect: number;
  brierSum: number;
  brierCount: number;
  calBins: Array<{ count: number; probSum: number; winSum: number }>;
  missedOpportunitiesCount: number;
  targetHitCount: number;
  stopLossHitCount: number;
  grossProfit: number;
  grossLoss: number;
  netPnls: number[];
  rrSum: number;
  prevDecisionBySymbol: Map<string, string>;
  consistentPairs: number;
  totalPairs: number;
  noTradeCount: number;
  noTradeAvoidedLossCount: number;
  noTradeMissedWinCount: number;
}

interface ChronAgentAccumulator {
  agentId: SpecialistAgentId;
  agentName: string;
  evaluatedBars: number;
  directionalCalls: number;
  rawDirHits: number;
  upCalls: number;
  upHits: number;
  downCalls: number;
  downHits: number;
  sidewaysCalls: number;
  sidewaysHits: number;
  falsePositives: number;
  missedOpportunities: number;
  brierSum: number;
  brierCount: number;
  vetoCount: number;
  vetoSavedLosses: number;
  vetoBlockedWins: number;
}

function createVariantAcc(variantId: SixWayVariantId, label: string): VariantAccumulator {
  return {
    variantId,
    label,
    evaluatedBars: 0,
    tradesTaken: 0,
    wins: 0,
    losses: 0,
    dirTotal: 0,
    dirCorrect: 0,
    upCalls: 0,
    upCorrect: 0,
    downCalls: 0,
    downCorrect: 0,
    sidewaysCalls: 0,
    sidewaysCorrect: 0,
    brierSum: 0,
    brierCount: 0,
    calBins: Array.from({ length: 5 }, () => ({ count: 0, probSum: 0, winSum: 0 })),
    missedOpportunitiesCount: 0,
    targetHitCount: 0,
    stopLossHitCount: 0,
    grossProfit: 0,
    grossLoss: 0,
    netPnls: [],
    rrSum: 0,
    prevDecisionBySymbol: new Map(),
    consistentPairs: 0,
    totalPairs: 0,
    noTradeCount: 0,
    noTradeAvoidedLossCount: 0,
    noTradeMissedWinCount: 0,
  };
}

function simulateCausalTradeOutcome(params: {
  direction: "BUY" | "SHORT";
  entryPrice: number;
  stopLoss: number;
  target1: number;
  futureCandles: OHLCVCandle[];
  riskConfig: RiskConfig;
}): {
  netPnlInr: number;
  won: boolean;
  dirCorrect: boolean;
  rr: number;
  targetHit: boolean;
  stopLossHit: boolean;
} {
  const { direction, entryPrice, stopLoss, target1, futureCandles, riskConfig } = params;
  const riskPerShare = Math.max(0.05, Math.abs(entryPrice - stopLoss));
  const rewardPerShare = Math.abs(target1 - entryPrice);
  const rr = round2(rewardPerShare / riskPerShare);
  const qty = Math.max(
    1,
    Math.min(
      Math.floor((riskConfig.capital * 4) / Math.max(1, entryPrice)),
      Math.floor(riskConfig.maxRiskPerTrade / riskPerShare)
    )
  );

  let exitPrice = futureCandles[futureCandles.length - 1]?.close ?? entryPrice;
  let targetHit = false;
  let stopLossHit = false;
  for (const bar of futureCandles) {
    if (direction === "BUY") {
      // Conservative tie-break: SL checked before Target on same bar
      if (bar.low <= stopLoss) {
        exitPrice = stopLoss;
        stopLossHit = true;
        break;
      }
      if (bar.high >= target1) {
        exitPrice = target1;
        targetHit = true;
        break;
      }
    } else {
      if (bar.high >= stopLoss) {
        exitPrice = stopLoss;
        stopLossHit = true;
        break;
      }
      if (bar.low <= target1) {
        exitPrice = target1;
        targetHit = true;
        break;
      }
    }
  }

  const gross =
    direction === "BUY" ? (exitPrice - entryPrice) * qty : (entryPrice - exitPrice) * qty;
  const costs = estimateIndianIntradayCosts(entryPrice, exitPrice, qty, direction, riskConfig);
  const netPnlInr = round2(gross - costs.totalCosts);
  const lastClose = futureCandles[futureCandles.length - 1]?.close ?? entryPrice;
  const dirCorrect = direction === "BUY" ? lastClose > entryPrice : lastClose < entryPrice;
  return { netPnlInr, won: netPnlInr > 0, dirCorrect, rr, targetHit, stopLossHit };
}

/**
 * Step 7 / Phase 3: Runs a strict chronological walk-forward comparison of all 6 architectures
 * on identical OHLCV bars with Groww intraday brokerage, taxes, and slippage deducted,
 * tracking all 13 performance metrics and per-agent signal-vs-noise attribution.
 */
export function runSixWayMultiAgentExperiment(params: {
  series: Array<{ symbol: string; sector?: string; candles: OHLCVCandle[] }>;
  niftyCandles?: OHLCVCandle[];
  timeframe: "1m" | "5m" | "15m" | "1d";
  horizonBars?: number;
  stepBars?: number;
  riskConfig?: RiskConfig;
  minTradesForDecision?: number;
}): SixWayMultiAgentExperimentReport {
  const horizonBars = params.horizonBars ?? 6;
  const stepBars = params.stepBars ?? 5;
  const riskConfig = params.riskConfig ?? DEFAULT_RISK_CONFIG;
  const minTradesForDecision = params.minTradesForDecision ?? 30;
  const sidewaysBandPct = params.timeframe === "1d" ? 0.5 : 0.25;
  const opportunityMovePct = params.timeframe === "1d" ? 1.5 : 0.8;

  const variants: Record<SixWayVariantId, VariantAccumulator> = {
    "1_QUANT_ENGINE_ALONE": createVariantAcc(
      "1_QUANT_ENGINE_ALONE",
      "1. Existing PredictWise Quantitative Engine Alone"
    ),
    "2_QUANT_PLUS_SINGLE_AI": createVariantAcc(
      "2_QUANT_PLUS_SINGLE_AI",
      "2. Quant Engine + Single AI Analyst"
    ),
    "3_QUANT_PLUS_SPECIALISTS": createVariantAcc(
      "3_QUANT_PLUS_SPECIALISTS",
      "3. Quant Engine + Specialist Agents"
    ),
    "4_QUANT_PLUS_BULL_BEAR_DEBATE": createVariantAcc(
      "4_QUANT_PLUS_BULL_BEAR_DEBATE",
      "4. Specialist Agents + Bull/Bear Debate"
    ),
    "5_QUANT_PLUS_RISK_VETO": createVariantAcc(
      "5_QUANT_PLUS_RISK_VETO",
      "5. Specialist Agents + Risk Analyst Veto"
    ),
    "6_FULL_MULTI_AGENT_SYNTHESIS": createVariantAcc(
      "6_FULL_MULTI_AGENT_SYNTHESIS",
      "6. Full Integrated 9-Specialist System"
    ),
  };

  const agentAccMap = new Map<SpecialistAgentId, ChronAgentAccumulator>();
  const ensureAgentAcc = (id: SpecialistAgentId, name: string): ChronAgentAccumulator => {
    let acc = agentAccMap.get(id);
    if (!acc) {
      acc = {
        agentId: id,
        agentName: name,
        evaluatedBars: 0,
        directionalCalls: 0,
        rawDirHits: 0,
        upCalls: 0,
        upHits: 0,
        downCalls: 0,
        downHits: 0,
        sidewaysCalls: 0,
        sidewaysHits: 0,
        falsePositives: 0,
        missedOpportunities: 0,
        brierSum: 0,
        brierCount: 0,
        vetoCount: 0,
        vetoSavedLosses: 0,
        vetoBlockedWins: 0,
      };
      agentAccMap.set(id, acc);
    }
    return acc;
  };

  let totalBarsEvaluated = 0;
  const symbolsEvaluated: string[] = [];

  for (const item of params.series) {
    const candles = item.candles;
    if (candles.length < 40 + horizonBars) continue;
    symbolsEvaluated.push(item.symbol.toUpperCase());

    // Strictly causal rolling historical samples settled BEFORE current bar index
    const causalSamplesForSymbol: HistoricalSetupOutcomeSample[] = [];

    for (let idx = 34; idx < candles.length - horizonBars; idx += stepBars) {
      const windowCandles = candles.slice(Math.max(0, idx - 60), idx + 1);
      const futureCandles = candles.slice(idx + 1, idx + 1 + horizonBars);
      if (windowCandles.length < 25 || futureCandles.length < horizonBars) continue;

      totalBarsEvaluated++;
      const last = windowCandles[windowCandles.length - 1];
      const prev = windowCandles[windowCandles.length - 2];
      const changePct = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;

      // Only pass strictly settled prior samples (timestampMs + horizon < current bar timestamp)
      const causalEligibleSamples = causalSamplesForSymbol.filter(
        (s) => s.timestampMs < last.timestamp
      );

      const { technicalSetup, predictiveAnalysis } = buildAiTechnicalSetupAndPrediction({
        symbol: item.symbol,
        timeframe: params.timeframe === "1m" ? "5m" : params.timeframe,
        candles: windowCandles,
      });

      const regimeAssessment =
        params.niftyCandles && params.niftyCandles.length >= 25
          ? evaluateMarketRegime({
              niftyCandles: params.niftyCandles.filter((c) => c.timestamp <= last.timestamp).slice(-60),
              vixLevel: null,
              breadthAdvancers: 0,
              breadthDecliners: 0,
            })
          : evaluateMarketRegime({
              niftyCandles: windowCandles.slice(-40),
              vixLevel: null,
              breadthAdvancers: 0,
              breadthDecliners: 0,
            });

      const fullReport = runDeterministicTradingAgentsTeam({
        symbol: item.symbol,
        stockName: item.symbol,
        sector: item.sector ?? "NSE Equity",
        timeframe: params.timeframe,
        candles: windowCandles,
        currentPrice: last.close,
        changePct,
        dataTimestamp: new Date(last.timestamp).toISOString(),
        dataSource: "Stored Verified NSE OHLCV",
        isStaleData: false,
        missingCandleCount: 0,
        tradedValueInr: last.close * Math.max(1, last.volume) * 15,
        technicalSetup,
        predictiveAnalysis,
        regimeAssessment,
        catalysts: [],
        historicalSamples: causalEligibleSamples.slice(-60),
        nowMs: last.timestamp,
      });

      const sp = fullReport.specialists;
      const plan = predictiveAnalysis.suggestedTradePlan;
      const atr = technicalSetup.indicators.atr14 ?? Math.max(0.5, last.close * 0.008);
      const futEndClose = futureCandles[futureCandles.length - 1].close;
      const actualRetPct = last.close > 0 ? ((futEndClose - last.close) / last.close) * 100 : 0;
      const actualClass: "UP" | "DOWN" | "SIDEWAYS" =
        actualRetPct >= sidewaysBandPct
          ? "UP"
          : actualRetPct <= -sidewaysBandPct
            ? "DOWN"
            : "SIDEWAYS";
      const isLargeMoveOpportunity = Math.abs(actualRetPct) >= opportunityMovePct;

      // Derive action for each of the 6 variants strictly causally at bar `idx`
      const quantDir: "BUY" | "SHORT" | "NONE" =
        predictiveAnalysis.probUpPct >= 54
          ? "BUY"
          : predictiveAnalysis.probDownPct >= 54
            ? "SHORT"
            : "NONE";

      const singleScore = Math.round(
        (sp.quantitativeAnalyst.directionalScore + sp.technicalPatternAnalyst.directionalScore) / 2
      );
      const singleDir: "BUY" | "SHORT" | "NONE" =
        singleScore >= 32 ? "BUY" : singleScore <= -32 ? "SHORT" : "NONE";

      const specScore = Math.round(
        sp.quantitativeAnalyst.directionalScore * 0.35 +
          sp.technicalPatternAnalyst.directionalScore * 0.25 +
          sp.marketRegimeAnalyst.directionalScore * 0.25 +
          sp.historicalProbabilityAnalyst.directionalScore * 0.15
      );
      const specDir: "BUY" | "SHORT" | "NONE" =
        specScore >= 32 ? "BUY" : specScore <= -32 ? "SHORT" : "NONE";

      const netDebate = sp.bullCaseAnalyst.directionalScore + sp.bearCaseAnalyst.directionalScore;
      const debateDir: "BUY" | "SHORT" | "NONE" =
        specScore >= 32 && netDebate >= 16
          ? "BUY"
          : specScore <= -32 && netDebate <= -16
            ? "SHORT"
            : "NONE";

      // Variant 5: Specialist Agents + Risk Analyst Veto (accurately gates Variant 3 specDir)
      const riskVetoDir: "BUY" | "SHORT" | "NONE" =
        !sp.riskAnalyst.vetoTriggered && sp.riskAnalyst.verdict !== "WATCH ONLY" ? specDir : "NONE";

      const fullDir: "BUY" | "SHORT" | "NONE" =
        fullReport.decision === "BUY SETUP"
          ? "BUY"
          : fullReport.decision === "SELL/SHORT SETUP"
            ? "SHORT"
            : "NONE";

      // Helper to evaluate hypothetical trade outcome for NO TRADE effectiveness check
      const evalHypotheticalCounterfactual = (intendedDir: "BUY" | "SHORT") => {
        const entry = last.close;
        const sl =
          plan && plan.direction === intendedDir
            ? plan.stopLoss
            : intendedDir === "BUY"
              ? entry - atr * 1.1
              : entry + atr * 1.1;
        const t1 =
          plan && plan.direction === intendedDir
            ? plan.target1
            : intendedDir === "BUY"
              ? entry + atr * 1.8
              : entry - atr * 1.8;
        return simulateCausalTradeOutcome({
          direction: intendedDir,
          entryPrice: entry,
          stopLoss: sl,
          target1: t1,
          futureCandles,
          riskConfig,
        });
      };

      const variantDecisions: Array<{
        id: SixWayVariantId;
        dir: "BUY" | "SHORT" | "NONE";
        intendedIfSkipped: "BUY" | "SHORT" | null;
        probWin: number;
      }> = [
        {
          id: "1_QUANT_ENGINE_ALONE",
          dir: quantDir,
          intendedIfSkipped:
            predictiveAnalysis.probUpPct >= predictiveAnalysis.probDownPct ? "BUY" : "SHORT",
          probWin:
            quantDir === "BUY"
              ? clamp(predictiveAnalysis.probUpPct / 100, 0.25, 0.72)
              : quantDir === "SHORT"
                ? clamp(predictiveAnalysis.probDownPct / 100, 0.25, 0.72)
                : 0.45,
        },
        {
          id: "2_QUANT_PLUS_SINGLE_AI",
          dir: singleDir,
          intendedIfSkipped: singleScore >= 0 ? "BUY" : "SHORT",
          probWin: clamp(0.38 + Math.abs(singleScore) / 340, 0.30, 0.68),
        },
        {
          id: "3_QUANT_PLUS_SPECIALISTS",
          dir: specDir,
          intendedIfSkipped: specScore >= 0 ? "BUY" : "SHORT",
          probWin: clamp(0.38 + Math.abs(specScore) / 330, 0.30, 0.68),
        },
        {
          id: "4_QUANT_PLUS_BULL_BEAR_DEBATE",
          dir: debateDir,
          intendedIfSkipped: specScore >= 0 ? "BUY" : "SHORT",
          probWin: clamp(0.38 + Math.abs(specScore * 0.7 + netDebate * 0.3) / 330, 0.30, 0.68),
        },
        {
          id: "5_QUANT_PLUS_RISK_VETO",
          dir: riskVetoDir,
          intendedIfSkipped: specDir !== "NONE" ? specDir : quantDir !== "NONE" ? quantDir : null,
          probWin: clamp(0.38 + Math.abs(specScore) / 330, 0.30, 0.68),
        },
        {
          id: "6_FULL_MULTI_AGENT_SYNTHESIS",
          dir: fullDir,
          intendedIfSkipped:
            fullReport.weightedCompositeScore >= 12
              ? "BUY"
              : fullReport.weightedCompositeScore <= -12
                ? "SHORT"
                : quantDir !== "NONE"
                  ? quantDir
                  : null,
          probWin: clamp(fullReport.calibratedConfidence / 135, 0.25, 0.72),
        },
      ];

      for (const vd of variantDecisions) {
        const acc = variants[vd.id];
        acc.evaluatedBars++;
        const prevD = acc.prevDecisionBySymbol.get(item.symbol);
        if (prevD !== undefined) {
          acc.totalPairs++;
          if (prevD === vd.dir) acc.consistentPairs++;
        }
        acc.prevDecisionBySymbol.set(item.symbol, vd.dir);

        if (vd.dir === "NONE") {
          acc.noTradeCount++;
          acc.sidewaysCalls++;
          if (actualClass === "SIDEWAYS") acc.sidewaysCorrect++;
          if (isLargeMoveOpportunity) acc.missedOpportunitiesCount++;
          if (vd.intendedIfSkipped) {
            const cf = evalHypotheticalCounterfactual(vd.intendedIfSkipped);
            if (!cf.won) {
              acc.noTradeAvoidedLossCount++;
            } else {
              acc.noTradeMissedWinCount++;
            }
          }
          continue;
        }

        const sim = evalHypotheticalCounterfactual(vd.dir);
        acc.tradesTaken++;
        acc.dirTotal++;
        if (sim.dirCorrect) acc.dirCorrect++;
        if (vd.dir === "BUY") {
          acc.upCalls++;
          if (sim.dirCorrect) acc.upCorrect++;
        } else {
          acc.downCalls++;
          if (sim.dirCorrect) acc.downCorrect++;
        }
        if (sim.targetHit) acc.targetHitCount++;
        if (sim.stopLossHit) acc.stopLossHitCount++;
        if (sim.won) {
          acc.wins++;
          acc.grossProfit += sim.netPnlInr;
        } else {
          acc.losses++;
          acc.grossLoss += Math.abs(sim.netPnlInr);
        }
        acc.netPnls.push(sim.netPnlInr);
        acc.rrSum += sim.rr;
        const pClamped = clamp(vd.probWin, 0.01, 0.99);
        const y = sim.won ? 1 : 0;
        acc.brierSum += (pClamped - y) ** 2;
        acc.brierCount++;
        const binIdx = Math.min(4, Math.floor(pClamped * 5));
        acc.calBins[binIdx].count++;
        acc.calBins[binIdx].probSum += pClamped;
        acc.calBins[binIdx].winSum += y;
      }

      // Per-agent chronological attribution across all 9 specialists
      const allNine: SpecialistAgentOutput[] = [
        sp.quantitativeAnalyst,
        sp.technicalPatternAnalyst,
        sp.equityCatalystAnalyst,
        sp.marketRegimeAnalyst,
        sp.historicalProbabilityAnalyst,
        sp.bullCaseAnalyst,
        sp.bearCaseAnalyst,
        sp.riskAnalyst,
        sp.finalSynthesizer,
      ];
      for (const ag of allNine) {
        const aAcc = ensureAgentAcc(ag.agentId, ag.agentName);
        aAcc.evaluatedBars++;
        if (ag.agentId === "RISK_ANALYST") {
          if (sp.riskAnalyst.vetoTriggered) {
            aAcc.vetoCount++;
            const intended: "BUY" | "SHORT" = fullReport.weightedCompositeScore >= 0 ? "BUY" : "SHORT";
            const cf = evalHypotheticalCounterfactual(intended);
            if (!cf.won) aAcc.vetoSavedLosses++;
            else aAcc.vetoBlockedWins++;
          }
          continue;
        }

        if (ag.stance === "BULLISH") {
          aAcc.directionalCalls++;
          aAcc.upCalls++;
          const hit = actualRetPct > 0;
          if (hit) {
            aAcc.rawDirHits++;
            aAcc.upHits++;
          }
          if (actualClass === "DOWN") aAcc.falsePositives++;
          const p = clamp(ag.confidence / 100, 0.05, 0.95);
          aAcc.brierSum += (p - (hit ? 1 : 0)) ** 2;
          aAcc.brierCount++;
        } else if (ag.stance === "BEARISH") {
          aAcc.directionalCalls++;
          aAcc.downCalls++;
          const hit = actualRetPct < 0;
          if (hit) {
            aAcc.rawDirHits++;
            aAcc.downHits++;
          }
          if (actualClass === "UP") aAcc.falsePositives++;
          const p = clamp(ag.confidence / 100, 0.05, 0.95);
          aAcc.brierSum += (p - (hit ? 1 : 0)) ** 2;
          aAcc.brierCount++;
        } else {
          aAcc.sidewaysCalls++;
          if (actualClass === "SIDEWAYS") aAcc.sidewaysHits++;
          if (isLargeMoveOpportunity) aAcc.missedOpportunities++;
        }
      }

      // Append settled outcome AFTER horizon elapses for strictly causal Agent 5 future lookups
      if (quantDir !== "NONE") {
        const qSim = evalHypotheticalCounterfactual(quantDir);
        causalSamplesForSymbol.push({
          symbol: item.symbol,
          setupType: quantDir,
          regime: regimeAssessment.intradayRegime,
          pattern: technicalSetup.patterns[0]?.patternName ?? "QUANT_STATE",
          rvol: technicalSetup.indicators.relativeVolume,
          timeBucketIst: "INTRADAY",
          timestampMs: futureCandles[futureCandles.length - 1].timestamp,
          directionCorrect: qSim.dirCorrect,
          targetHit: qSim.targetHit,
          stopLossHit: qSim.stopLossHit,
          netPnlInr: qSim.netPnlInr,
          predictedProbWin:
            quantDir === "BUY"
              ? predictiveAnalysis.probUpPct / 100
              : predictiveAnalysis.probDownPct / 100,
          inSample: false,
          costsIncluded: true,
        });
      }
    }
  }

  const computeMaxDrawdown = (pnls: number[]): number => {
    let eq = 0;
    let peak = 0;
    let maxDd = 0;
    for (const p of pnls) {
      eq += p;
      if (eq > peak) peak = eq;
      const dd = peak - eq;
      if (dd > maxDd) maxDd = dd;
    }
    return round2(maxDd);
  };

  const baselineAcc = variants["1_QUANT_ENGINE_ALONE"];
  const baselineFpr =
    baselineAcc.tradesTaken > 0 ? (baselineAcc.losses / baselineAcc.tradesTaken) * 100 : 0;

  const variantResults: SixWayVariantMetrics[] = (Object.values(variants) as VariantAccumulator[]).map(
    (acc) => {
      const totalNet = round2(acc.netPnls.reduce((s, p) => s + p, 0));
      const fpr = acc.tradesTaken > 0 ? round2((acc.losses / acc.tradesTaken) * 100) : 0;
      const brier = acc.brierCount > 0 ? round4(acc.brierSum / acc.brierCount) : null;
      let ece: number | null = null;
      if (acc.brierCount > 0) {
        let weightedDiff = 0;
        for (const bin of acc.calBins) {
          if (bin.count === 0) continue;
          const avgP = bin.probSum / bin.count;
          const empW = bin.winSum / bin.count;
          weightedDiff += (bin.count / acc.brierCount) * Math.abs(avgP - empW);
        }
        ece = round2(weightedDiff * 100);
      }
      const calibrationStatus: SixWayVariantMetrics["calibrationStatus"] =
        acc.tradesTaken < minTradesForDecision
          ? "SAMPLE TOO SMALL"
          : brier !== null && brier <= 0.22 && (ece ?? 100) <= 8
            ? "VALIDATED"
            : brier !== null && brier <= 0.28
              ? "CALIBRATED"
              : "EXPERIMENTAL";

      const noTradeEvaluated = acc.noTradeAvoidedLossCount + acc.noTradeMissedWinCount;
      const noTradeEffectivenessPct =
        noTradeEvaluated > 0
          ? round2((acc.noTradeAvoidedLossCount / noTradeEvaluated) * 100)
          : null;

      return {
        variantId: acc.variantId,
        label: acc.label,
        evaluatedBars: acc.evaluatedBars,
        tradesTaken: acc.tradesTaken,
        wins: acc.wins,
        losses: acc.losses,
        directionalAccuracyPct:
          acc.dirTotal > 0 ? round2((acc.dirCorrect / acc.dirTotal) * 100) : 0,
        upCalls: acc.upCalls,
        upAccuracyPct: acc.upCalls > 0 ? round2((acc.upCorrect / acc.upCalls) * 100) : null,
        downCalls: acc.downCalls,
        downAccuracyPct: acc.downCalls > 0 ? round2((acc.downCorrect / acc.downCalls) * 100) : null,
        sidewaysCalls: acc.sidewaysCalls,
        sidewaysAccuracyPct:
          acc.sidewaysCalls > 0 ? round2((acc.sidewaysCorrect / acc.sidewaysCalls) * 100) : null,
        brierScore: brier,
        expectedCalibrationErrorPct: ece,
        calibrationStatus,
        falsePositiveCount: acc.losses,
        falsePositiveRatePct: fpr,
        falsePositiveReductionVsBaselinePct:
          acc.tradesTaken > 0 && baselineAcc.tradesTaken > 0 ? round2(baselineFpr - fpr) : 0,
        missedOpportunitiesCount: acc.missedOpportunitiesCount,
        missedOpportunityRatePct:
          acc.noTradeCount > 0
            ? round2((acc.missedOpportunitiesCount / acc.noTradeCount) * 100)
            : 0,
        targetHitCount: acc.targetHitCount,
        targetHitRatePct:
          acc.tradesTaken > 0 ? round2((acc.targetHitCount / acc.tradesTaken) * 100) : 0,
        stopLossHitCount: acc.stopLossHitCount,
        stopLossHitRatePct:
          acc.tradesTaken > 0 ? round2((acc.stopLossHitCount / acc.tradesTaken) * 100) : 0,
        totalNetPnlInr: totalNet,
        netExpectancyInr: acc.tradesTaken > 0 ? round2(totalNet / acc.tradesTaken) : 0,
        profitFactor:
          acc.grossLoss > 0
            ? round2(acc.grossProfit / acc.grossLoss)
            : acc.grossProfit > 0
              ? 99
              : null,
        maxDrawdownInr: computeMaxDrawdown(acc.netPnls),
        avgRiskReward: acc.tradesTaken > 0 ? round2(acc.rrSum / acc.tradesTaken) : 0,
        decisionConsistencyPct:
          acc.totalPairs > 0 ? round2((acc.consistentPairs / acc.totalPairs) * 100) : 100,
        noTradeCount: acc.noTradeCount,
        noTradeAvoidedLossCount: acc.noTradeAvoidedLossCount,
        noTradeMissedWinCount: acc.noTradeMissedWinCount,
        noTradeEffectivenessPct,
      };
    }
  );

  const agentAttribution: SixWayAgentAttributionRow[] = Array.from(agentAccMap.values()).map((a) => {
    const rawAcc =
      a.directionalCalls > 0 ? round2((a.rawDirHits / a.directionalCalls) * 100) : null;
    const upAcc = a.upCalls > 0 ? round2((a.upHits / a.upCalls) * 100) : null;
    const downAcc = a.downCalls > 0 ? round2((a.downHits / a.downCalls) * 100) : null;
    const swAcc = a.sidewaysCalls > 0 ? round2((a.sidewaysHits / a.sidewaysCalls) * 100) : null;
    const fpRate =
      a.directionalCalls > 0 ? round2((a.falsePositives / a.directionalCalls) * 100) : null;
    const brier = a.brierCount > 0 ? round4(a.brierSum / a.brierCount) : null;
    const vetoSaveRate =
      a.vetoCount > 0 ? round2((a.vetoSavedLosses / a.vetoCount) * 100) : null;

    let signalClassification: SixWayAgentAttributionRow["signalClassification"] = "SAMPLE_TOO_SMALL";
    let finding = `SAMPLE TOO SMALL (N=${a.directionalCalls} calls < ${minTradesForDecision}) — keep weights locked.`;

    if (a.agentId === "RISK_ANALYST") {
      if (a.vetoCount < 10) {
        signalClassification = "SAMPLE_TOO_SMALL";
        finding = `Only ${a.vetoCount} hard vetoes observed — need more veto samples before tuning.`;
      } else if ((vetoSaveRate ?? 0) >= 60) {
        signalClassification = "IMPROVES_DECISIONS";
        finding = `Hard Risk Veto saved losses on ${vetoSaveRate}% of vetoed setups (${a.vetoSavedLosses}/${a.vetoCount}).`;
      } else if ((vetoSaveRate ?? 0) < 45) {
        signalClassification = "NOISE_CANDIDATE";
        finding = `Risk Veto blocked wins too often (save rate ${vetoSaveRate}% across ${a.vetoCount} vetoes).`;
      } else {
        signalClassification = "NEUTRAL";
        finding = `Risk Veto balanced (${vetoSaveRate}% save rate across ${a.vetoCount} vetoes).`;
      }
    } else if (a.directionalCalls >= minTradesForDecision && rawAcc !== null) {
      if (rawAcc >= 51.5 && (fpRate ?? 100) <= 22) {
        signalClassification = "IMPROVES_DECISIONS";
        finding = `Positive directional edge (${rawAcc}% raw dir acc, ${fpRate}% opposite-move FP across N=${a.directionalCalls}).`;
      } else if (rawAcc < 48.5) {
        signalClassification = "NOISE_CANDIDATE";
        finding = `Below-50% directional accuracy (${rawAcc}%, FP ${fpRate}% across N=${a.directionalCalls}) — candidate to tighten or reduce weight.`;
      } else {
        signalClassification = "NEUTRAL";
        finding = `Near-neutral directional signal (${rawAcc}% across N=${a.directionalCalls}, Brier ${brier ?? "N/A"}).`;
      }
    }

    return {
      agentId: a.agentId,
      agentName: a.agentName,
      evaluatedBars: a.evaluatedBars,
      directionalCalls: a.directionalCalls,
      rawDirectionalAccuracyPct: rawAcc,
      upAccuracyPct: upAcc,
      downAccuracyPct: downAcc,
      sidewaysAccuracyPct: swAcc,
      falsePositives: a.falsePositives,
      falsePositiveRatePct: fpRate,
      missedOpportunities: a.missedOpportunities,
      brierScore: brier,
      vetoCount: a.vetoCount,
      vetoSavedLosses: a.vetoSavedLosses,
      vetoBlockedWins: a.vetoBlockedWins,
      vetoSaveRatePct: vetoSaveRate,
      signalClassification,
      finding,
    };
  });

  const baseline = variantResults[0];
  const full = variantResults[5];
  const activeVariants = variantResults.filter((v) => v.tradesTaken > 0);
  const best =
    activeVariants.length > 0
      ? [...activeVariants].sort((a, b) => b.netExpectancyInr - a.netExpectancyInr)[0]
      : baseline;

  const fullImproves =
    full.tradesTaken > 0 &&
    (full.netExpectancyInr > baseline.netExpectancyInr ||
      (full.maxDrawdownInr < baseline.maxDrawdownInr && full.totalNetPnlInr >= baseline.totalNetPnlInr));

  let recommendation: SixWayMultiAgentExperimentReport["architectureRecommendation"];
  let rationale: string;

  if (baseline.tradesTaken < minTradesForDecision && full.tradesTaken < minTradesForDecision) {
    recommendation = "INSUFFICIENT_SAMPLE";
    rationale = `SAMPLE TOO SMALL for permanent architecture changes (Baseline trades=${baseline.tradesTaken}, Full System trades=${full.tradesTaken}, minimum ${minTradesForDecision}). Keep tracking out-of-sample outcomes.`;
  } else if (fullImproves && best.variantId === "6_FULL_MULTI_AGENT_SYNTHESIS") {
    recommendation = "KEEP_FULL_MULTI_AGENT";
    rationale = `Full 9-Specialist Synthesis outperformed baseline (Expectancy ₹${full.netExpectancyInr} vs ₹${baseline.netExpectancyInr}, MaxDD ₹${full.maxDrawdownInr} vs ₹${baseline.maxDrawdownInr}, NO TRADE effectiveness ${full.noTradeEffectivenessPct ?? "N/A"}%).`;
  } else if (full.tradesTaken === 0 && baseline.netExpectancyInr < 0) {
    recommendation = "KEEP_FULL_MULTI_AGENT";
    rationale = `Full System Risk Veto & NO TRADE discipline prevented ${baseline.tradesTaken} negative-expectancy baseline trades (saved ₹${Math.abs(baseline.totalNetPnlInr).toFixed(2)} in post-cost losses; NO TRADE effectiveness ${full.noTradeEffectivenessPct ?? "N/A"}%). Note: 0 actionable trades taken — mark live trading alpha UNBACKTESTED / SAMPLE TOO SMALL.`;
  } else {
    recommendation = "SIMPLIFY_TO_BEST_VARIANT";
    rationale = `Full Multi-Agent (₹${full.netExpectancyInr}/trade, N=${full.tradesTaken}) did not outperform ${best.label} (₹${best.netExpectancyInr}/trade, N=${best.tradesTaken}) after Groww costs — simplify or keep Risk Veto protection per Step 7 rule.`;
  }

  return {
    executedAt: new Date().toISOString(),
    timeframe: params.timeframe,
    symbolsEvaluated,
    totalBarsEvaluated,
    horizonBars,
    costsIncluded: true,
    methodology:
      "Strict chronological bar-by-bar walk-forward evaluation (zero look-ahead), strictly causal rolling Agent 5 outcomes, conservative SL-before-T1 tie-break, full Groww intraday brokerage/taxes/slippage deducted.",
    variants: variantResults,
    agentAttribution,
    bestVariantByExpectancy: best.variantId,
    fullMultiAgentImprovesOverQuantBaseline: fullImproves,
    architectureRecommendation: recommendation,
    rationale,
  };
}

// ============================================================================
// STEP 8 — 4-TIER COST & PERFORMANCE ROUTER + TIER 4 CONTINUOUS MONITOR
// ============================================================================

export type AnalysisTierLevel =
  | "TIER_1_FAST_SCAN"
  | "TIER_2_CANDIDATE_ANALYSIS"
  | "TIER_3_FULL_MULTI_AGENT"
  | "TIER_4_CONTINUOUS_MONITOR";

export interface TierRoutingDecision {
  tier: AnalysisTierLevel;
  invokeLlmSpecialists: boolean;
  reason: string;
  score: number;
}

export function classifyAnalysisTier(params: {
  compositeActivityScore: number;
  hasConfirmedPattern: boolean;
  hasVerifiedCatalyst: boolean;
  isShortlistedWatchlist: boolean;
  isAlreadyMonitored: boolean;
  isStaleData: boolean;
  riskRewardT1: number | null;
  forceFullAnalysis?: boolean;
}): TierRoutingDecision {
  if (params.isStaleData) {
    return {
      tier: "TIER_1_FAST_SCAN",
      invokeLlmSpecialists: false,
      reason: "Stale market data — expensive multi-agent LLM calls blocked.",
      score: params.compositeActivityScore,
    };
  }
  if (params.isAlreadyMonitored && !params.forceFullAnalysis) {
    return {
      tier: "TIER_4_CONTINUOUS_MONITOR",
      invokeLlmSpecialists: false,
      reason: "Shortlisted symbol tracked via fast deterministic Tier 4 trigger/invalidation monitor.",
      score: params.compositeActivityScore,
    };
  }
  if (
    params.forceFullAnalysis ||
    (params.compositeActivityScore >= 68 &&
      (params.hasConfirmedPattern || params.hasVerifiedCatalyst) &&
      (params.riskRewardT1 === null || params.riskRewardT1 >= 1.5))
  ) {
    return {
      tier: "TIER_3_FULL_MULTI_AGENT",
      invokeLlmSpecialists: true,
      reason: "High-quality candidate passed Tier 1 & Tier 2 filters — eligible for full 9-specialist debate.",
      score: params.compositeActivityScore,
    };
  }
  if (params.compositeActivityScore >= 45 || params.isShortlistedWatchlist) {
    return {
      tier: "TIER_2_CANDIDATE_ANALYSIS",
      invokeLlmSpecialists: false,
      reason: "Shortlisted candidate receives deterministic quant + pattern + catalyst + regime evaluation (no LLM debate yet).",
      score: params.compositeActivityScore,
    };
  }
  return {
    tier: "TIER_1_FAST_SCAN",
    invokeLlmSpecialists: false,
    reason: "Broad universe fast quantitative scan only — zero multi-agent LLM cost.",
    score: params.compositeActivityScore,
  };
}

export type Tier4MonitorAlertType =
  | "ENTRY_TRIGGERED"
  | "BREAKOUT_DETECTED"
  | "BREAKDOWN_DETECTED"
  | "VWAP_SHIFT"
  | "VOLUME_EXPANSION"
  | "PATTERN_CONFIRMED"
  | "PATTERN_FAILED"
  | "STOP_LOSS_PROXIMITY"
  | "TARGET_ACHIEVED"
  | "NEWS_CHANGE"
  | "SETUP_INVALIDATED"
  | "THIRD_CANDLE_BREAKOUT_DETECTED";

export interface Tier4MonitorEvent {
  type: Tier4MonitorAlertType;
  severity: "INFO" | "WARNING" | "CRITICAL";
  message: string;
}

export interface Tier4MonitorSnapshot {
  symbol: string;
  evaluatedAt: string;
  currentPrice: number;
  setupStillValid: boolean;
  events: Tier4MonitorEvent[];
}

export function evaluateTier4MonitorSignals(params: {
  symbol: string;
  direction: "BUY" | "SHORT";
  currentPrice: number;
  previousPrice: number;
  vwap: number | null;
  previousVwap: number | null;
  relativeVolume: number | null;
  entryTrigger: number;
  stopLoss: number;
  target1: number;
  resistanceLevel?: number | null;
  supportLevel?: number | null;
  previousPatternStage?: "FORMING" | "CONFIRMED" | "FAILED" | "INVALIDATED";
  currentPatternStage?: "FORMING" | "CONFIRMED" | "FAILED" | "INVALIDATED";
  previousCatalystCount?: number;
  currentCatalystCount?: number;
  candles?: OHLCVCandle[];
  timeframe?: "1m" | "5m" | "15m" | "1d";
  nowMs?: number;
}): Tier4MonitorSnapshot {
  const events: Tier4MonitorEvent[] = [];
  let setupStillValid = true;
  const px = params.currentPrice;

  // 1. Entry trigger
  if (
    (params.direction === "BUY" && px >= params.entryTrigger && params.previousPrice < params.entryTrigger) ||
    (params.direction === "SHORT" && px <= params.entryTrigger && params.previousPrice > params.entryTrigger)
  ) {
    events.push({
      type: "ENTRY_TRIGGERED",
      severity: "CRITICAL",
      message: `${params.symbol} crossed ${params.direction} entry trigger ₹${params.entryTrigger.toFixed(2)} (LTP ₹${px.toFixed(2)}).`,
    });
  }

  // 2. Breakout / Breakdown
  if (params.resistanceLevel != null && px > params.resistanceLevel && params.previousPrice <= params.resistanceLevel) {
    events.push({
      type: "BREAKOUT_DETECTED",
      severity: "WARNING",
      message: `Breakout above resistance ₹${params.resistanceLevel.toFixed(2)}.`,
    });
  }
  if (params.supportLevel != null && px < params.supportLevel && params.previousPrice >= params.supportLevel) {
    events.push({
      type: "BREAKDOWN_DETECTED",
      severity: "WARNING",
      message: `Breakdown below support ₹${params.supportLevel.toFixed(2)}.`,
    });
  }

  // 3. VWAP shift
  if (params.vwap != null && params.previousVwap != null) {
    const wasAbove = params.previousPrice >= params.previousVwap;
    const isAbove = px >= params.vwap;
    if (wasAbove !== isAbove) {
      events.push({
        type: "VWAP_SHIFT",
        severity: "WARNING",
        message: isAbove
          ? `Price reclaimed session VWAP ₹${params.vwap.toFixed(2)}.`
          : `Price lost session VWAP ₹${params.vwap.toFixed(2)}.`,
      });
    }
  }

  // 4. Volume expansion
  if (params.relativeVolume != null && params.relativeVolume >= 2.0) {
    events.push({
      type: "VOLUME_EXPANSION",
      severity: "INFO",
      message: `Volume surge at ${params.relativeVolume.toFixed(2)}x RVOL.`,
    });
  }

  // 5. Pattern stage transitions
  if (params.previousPatternStage === "FORMING" && params.currentPatternStage === "CONFIRMED") {
    events.push({
      type: "PATTERN_CONFIRMED",
      severity: "CRITICAL",
      message: "Tracked pattern transitioned from FORMING to CONFIRMED.",
    });
  } else if (
    params.currentPatternStage === "FAILED" ||
    params.currentPatternStage === "INVALIDATED"
  ) {
    setupStillValid = false;
    events.push({
      type: "PATTERN_FAILED",
      severity: "CRITICAL",
      message: `Tracked pattern ${params.currentPatternStage} — setup invalidated.`,
    });
  }

  // 6. Stop-loss proximity & Setup invalidation
  const slDistPct = (Math.abs(px - params.stopLoss) / Math.max(0.01, params.entryTrigger)) * 100;
  const slBreached =
    (params.direction === "BUY" && px <= params.stopLoss) ||
    (params.direction === "SHORT" && px >= params.stopLoss);

  if (slBreached) {
    setupStillValid = false;
    events.push({
      type: "SETUP_INVALIDATED",
      severity: "CRITICAL",
      message: `Stop-loss ₹${params.stopLoss.toFixed(2)} breached (LTP ₹${px.toFixed(2)}) — setup invalidated.`,
    });
  } else if (slDistPct <= 0.35) {
    events.push({
      type: "STOP_LOSS_PROXIMITY",
      severity: "WARNING",
      message: `Price within ${slDistPct.toFixed(2)}% of stop-loss ₹${params.stopLoss.toFixed(2)}.`,
    });
  }

  // 7. Target achievement
  const targetHit =
    (params.direction === "BUY" && px >= params.target1) ||
    (params.direction === "SHORT" && px <= params.target1);
  if (targetHit) {
    events.push({
      type: "TARGET_ACHIEVED",
      severity: "CRITICAL",
      message: `Target 1 ₹${params.target1.toFixed(2)} achieved (LTP ₹${px.toFixed(2)}).`,
    });
  }

  // 8. News change
  if (
    params.previousCatalystCount != null &&
    params.currentCatalystCount != null &&
    params.currentCatalystCount > params.previousCatalystCount
  ) {
    events.push({
      type: "NEWS_CHANGE",
      severity: "WARNING",
      message: `${params.currentCatalystCount - params.previousCatalystCount} new verified corporate catalyst(s) arrived.`,
    });
  }

  // 9. 3rd-Candle Breakout alert (when closed candles provided)
  if (params.candles && params.candles.length >= 3) {
    const tc3 = detectThirdCandleBreakout({
      symbol: params.symbol,
      timeframe: params.timeframe ?? "5m",
      candles: params.candles,
      nowMs: params.nowMs,
    });
    if (tc3.activeSetup && tc3.activeSetup.detected && tc3.activeSetup.barsAgo <= 1) {
      events.push({
        type: "THIRD_CANDLE_BREAKOUT_DETECTED",
        severity: tc3.activeSetup.status === "CONFIRMED_BREAKOUT" ? "CRITICAL" : "WARNING",
        message: tc3.activeSetup.alertHeadline,
      });
    }
  }

  return {
    symbol: params.symbol.toUpperCase(),
    evaluatedAt: new Date(params.nowMs ?? Date.now()).toISOString(),
    currentPrice: round2(px),
    setupStillValid,
    events,
  };
}
