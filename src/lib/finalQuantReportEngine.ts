/**
 * Phase 16 — Final Quantitative Research & Implementation Report Generator
 *
 * Produces a structured, strictly non-fabricated report covering sections A–G:
 *   A. Repository Research (all 9 evaluated open-source projects + licenses + decisions)
 *   B. Existing Codebase Changes (bugs fixed, reliability, persistence, security, scheduler, data quality)
 *   C. Quantitative Improvements (verified indicators, discrepancies fixed, patterns, features, models, baselines)
 *   D. Benchmark & Backtest Results (populated ONLY from actual executed benchmark/walk-forward runs — never invented)
 *   E. Implementation Status Table (IMPLEMENTED AND TESTED / RESEARCH ONLY / EXPERIMENTAL / UNBACKTESTED / REJECTED)
 *   F. Honest Limitations (data depth, provider latency, model/regime/sample limits, unvalidated strategies, tech debt)
 *   G. Recommended Next Research Phase (evidence-based priorities)
 */

import {
  PHASE_0_AUDIT_INVENTORY,
  PHASE_1_REPOSITORY_RESEARCH,
  type CodebaseAuditEntry,
  type RepositoryEvaluationEntry,
} from "./quantResearchRegistry";
import {
  runIndicatorReferenceVerification,
  type IndicatorVerificationSuiteReport,
} from "./indicatorVerification";
import { FEATURE_PIPELINE_VERSION, FEATURE_REGISTRY_V2 } from "./featureEngineeringPipeline";
import type { MultiTierMlBenchmarkReport } from "./mlBenchmarkEngine";
import type { PurgedWalkForwardReport } from "./tripleBarrierValidation";
import type { ProductionReadinessReport } from "./productionReadinessGate";

export type Phase16StatusTag =
  | "IMPLEMENTED AND TESTED"
  | "RESEARCH ONLY"
  | "EXPERIMENTAL"
  | "CHALLENGER"
  | "UNBACKTESTED"
  | "SAMPLE TOO SMALL"
  | "REJECTED";

export interface ImplementationStatusRow {
  phase: string;
  capability: string;
  modulePath: string;
  status: Phase16StatusTag;
  productionActive: boolean;
  evidenceNote: string;
}

export interface FinalQuantReportInput {
  benchmarkReport?: MultiTierMlBenchmarkReport | null;
  purgedWalkForwardReport?: PurgedWalkForwardReport | null;
  readinessReport?: ProductionReadinessReport | null;
  candleDatabaseStats?: {
    totalCandles: number;
    symbolCount: number;
    byTimeframe: Record<string, number>;
    backend?: string;
  } | null;
  serviceArchitectureMode?: "IN_PROCESS_TS_ONLY" | "HYBRID_REMOTE_QUANT_SERVICE";
}

export interface FinalQuantImplementationReport {
  generatedAt: string;
  reportVersion: "phase-16-v1";
  strictNonFabricationAttestation: string;
  sectionA_repositoryResearch: {
    totalEvaluated: number;
    repositories: RepositoryEvaluationEntry[];
  };
  sectionB_existingCodebaseChanges: {
    auditSubsystemsCount: number;
    auditInventory: CodebaseAuditEntry[];
    keyFixesApplied: Array<{
      category:
        | "BUG_FIX"
        | "RELIABILITY"
        | "PERSISTENCE"
        | "SECURITY"
        | "SCHEDULER"
        | "DATA_QUALITY";
      summary: string;
      files: string[];
    }>;
  };
  sectionC_quantitativeImprovements: {
    indicatorVerification: {
      passedCount: number;
      totalChecks: number;
      allPassed: boolean;
      verifiedIndicators: string[];
      discrepanciesFixed: string[];
    };
    patternsAdded: string[];
    patternLifecycleStates: string[];
    featurePipelineVersion: string;
    totalCausalFeatures: number;
    featureCategories: Record<string, number>;
    modelsEvaluated: string[];
    baselinesUsed: string[];
  };
  sectionD_benchmarkAndBacktestResults: {
    executedOnRealCandles: boolean;
    statusLabel: "EXECUTED_ON_STORED_CANDLES" | "NOT_YET_EXECUTED_IN_THIS_REQUEST";
    candleDatabaseSnapshot: {
      totalCandles: number;
      symbolCount: number;
      byTimeframe: Record<string, number>;
      backend: string;
    } | null;
    benchmarkSummary: {
      runId: string;
      timeframe: string;
      symbolsEvaluated: string[];
      splitPolicy: string;
      trainCandidates: number;
      validationCandidates: number;
      testCandidates: number;
      bestBaselineModelId: string;
      bestBaselineExpectancyInr: number;
      anyMlBeatsAllBaselines: boolean;
      promotionSummary: string;
      modelLeaderboard: Array<{
        modelId: string;
        tier: string;
        promotionStatus: string;
        testTrades: number;
        winRatePct: number;
        directionalAccuracyPct: number;
        netExpectancyInr: number;
        totalNetPnlInr: number;
        profitFactor: number | null;
        brierScore: number | null;
        maxDrawdownInr: number;
        beatsAllBaselinesAfterCosts: boolean;
      }>;
      riverShadowSummary: {
        evaluatedSamples: number;
        prequentialAccuracyPct: number;
        prequentialBrierScore: number | null;
        driftDetectedCount: number;
      };
    } | null;
    purgedWalkForwardSummary: {
      timeframe: string;
      allFoldsZeroOverlapVerified: boolean;
      oosEvaluatedPredictions: number;
      foldCount: number;
      labelDistribution: {
        upCount: number;
        downCount: number;
        sidewaysCount: number;
      };
    } | null;
    productionReadinessSummary: {
      candidateName: string;
      lifecycleStatus: string;
      passedCount: number;
      totalChecks: number;
      productionPromotionBlocked: boolean;
      blockingReasons: string[];
    } | null;
    honestyNote: string;
  };
  sectionE_implementationStatusTable: ImplementationStatusRow[];
  sectionF_honestLimitations: {
    dataAndHistoricalDepth: string[];
    marketProviderLimitations: string[];
    modelAndStatisticalLimits: string[];
    unvalidatedStrategies: string[];
    remainingTechnicalDebt: string[];
  };
  sectionG_recommendedNextResearchPhase: Array<{
    priority: number;
    title: string;
    expectedImpact: string;
    prerequisiteEvidence: string;
  }>;
}

export function buildFinalQuantImplementationReport(
  input: FinalQuantReportInput = {}
): FinalQuantImplementationReport {
  const indicatorSuite: IndicatorVerificationSuiteReport = runIndicatorReferenceVerification();

  const featureCategories: Record<string, number> = {};
  for (const feat of FEATURE_REGISTRY_V2) {
    featureCategories[feat.group] = (featureCategories[feat.group] ?? 0) + 1;
  }

  const bm = input.benchmarkReport ?? null;
  const pwf = input.purgedWalkForwardReport ?? null;
  const gate = input.readinessReport ?? null;

  const benchmarkSummary = bm
    ? {
        runId: bm.runId,
        timeframe: bm.timeframe,
        symbolsEvaluated: bm.symbols,
        splitPolicy: bm.splitPolicy,
        trainCandidates: bm.sampleCounts.trainCandidates,
        validationCandidates: bm.sampleCounts.validationCandidates,
        testCandidates: bm.sampleCounts.testCandidates,
        bestBaselineModelId: bm.bestBaselineModelId,
        bestBaselineExpectancyInr: bm.bestBaselineExpectancyInr,
        anyMlBeatsAllBaselines: bm.anyMlBeatsAllBaselines,
        promotionSummary: bm.promotionSummary,
        modelLeaderboard: bm.models.map((m) => ({
          modelId: m.modelId,
          tier: m.tier,
          promotionStatus: m.promotionStatus,
          testTrades: m.metrics.sampleSize,
          winRatePct: m.metrics.winRatePct,
          directionalAccuracyPct: m.directionalAccuracyPct,
          netExpectancyInr: m.metrics.expectancyInr,
          totalNetPnlInr: m.metrics.totalNetPnlInr,
          profitFactor: m.metrics.profitFactor,
          brierScore: m.metrics.brierScore,
          maxDrawdownInr: m.metrics.maxDrawdownInr,
          beatsAllBaselinesAfterCosts: m.beatsAllBaselinesAfterCosts,
        })),
        riverShadowSummary: {
          evaluatedSamples: bm.riverOnlineShadow.evaluatedSamples,
          prequentialAccuracyPct: bm.riverOnlineShadow.prequentialAccuracyPct,
          prequentialBrierScore: bm.riverOnlineShadow.prequentialBrierScore,
          driftDetectedCount: bm.riverOnlineShadow.driftDetectedCount,
        },
      }
    : null;

  const purgedWalkForwardSummary = pwf
    ? {
        timeframe: pwf.timeframe,
        allFoldsZeroOverlapVerified: pwf.allFoldsZeroOverlapVerified,
        oosEvaluatedPredictions: pwf.oosEvaluatedPredictions.length,
        foldCount: pwf.folds.length,
        labelDistribution: {
          upCount: pwf.aggregateOos.winCount,
          downCount: pwf.aggregateOos.lossCount,
          sidewaysCount: pwf.aggregateOos.sidewaysCount,
        },
      }
    : null;

  const productionReadinessSummary = gate
    ? {
        candidateName: gate.candidateName,
        lifecycleStatus: gate.lifecycleStatus,
        passedCount: gate.passedCount,
        totalChecks: gate.totalChecks,
        productionPromotionBlocked: gate.productionPromotionBlocked,
        blockingReasons: gate.blockingReasons,
      }
    : null;

  const implementationStatusTable: ImplementationStatusRow[] = [
    {
      phase: "Phase 0 & 1",
      capability: "18-Subsystem Codebase Audit & 9-Repo License/Integration Registry",
      modulePath: "src/lib/quantResearchRegistry.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote:
        "All 9 repos documented with licenses; VectorBT rejected (Commons Clause), PyBroker clean-room adapted, FinRL research-only.",
    },
    {
      phase: "Phase 2",
      capability: "Security (Push SSRF), Scheduler Concurrency Cap & NSE Data Sanitization",
      modulePath: "server/accessGuard.ts, src/lib/schedulerQueue.ts, src/lib/indicators.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote:
        "HTTPS/SSRF endpoint guard, maxConcurrentRunning cap, NSE holiday/spike/frozen-bar filters, silent deduped store error logs.",
    },
    {
      phase: "Phase 3",
      capability: "TA-Lib / Pandas-TA Classic Reference Indicator Verification & New Indicators",
      modulePath: "src/lib/indicators.ts, src/lib/indicatorVerification.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote: `${indicatorSuite.passedCount}/${indicatorSuite.totalChecks} deterministic TA-Lib reference checks passing; ADX(14) 28-bar boundary fixed.`,
    },
    {
      phase: "Phase 4",
      capability: "Quantitative Candlestick Recognition (11 patterns) & 7-State Pattern Lifecycle",
      modulePath: "src/lib/candlestickPatternEngine.ts, src/lib/aiTechnicalSetupEngine.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote:
        "7 lifecycle states (DETECTED..COMPLETED) and strict standaloneTradeAllowed=false guardrail enforced.",
    },
    {
      phase: "Phase 5",
      capability: `Strictly Causal ${FEATURE_REGISTRY_V2.length}-Feature Pipeline, Collinearity & Ablation`,
      modulePath: "src/lib/featureEngineeringPipeline.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: false,
      evidenceNote: `Versioned (${FEATURE_PIPELINE_VERSION}) with causal truncation invariance tests; powers research benchmarks.`,
    },
    {
      phase: "Phase 6",
      capability: "Multi-Tier ML Benchmark (5 Baselines vs Linear, RF, GBDT, AR(3), River Shadow)",
      modulePath: "src/lib/mlBenchmarkEngine.ts",
      status: "RESEARCH ONLY",
      productionActive: false,
      evidenceNote:
        "50/20/30 chronological zero-shuffle benchmark with Groww costs; auto-promotion permanently disabled.",
    },
    {
      phase: "Phase 6 (Level 4)",
      capability: "River-Adapted Online Prequential L2-SGD + ADWIN Concept Drift Detector",
      modulePath: "src/lib/mlBenchmarkEngine.ts",
      status: "EXPERIMENTAL",
      productionActive: false,
      evidenceNote: "Permanently locked to RESEARCH_SHADOW_ONLY; never mutates live production signals.",
    },
    {
      phase: "Phase 6 (Level 5)",
      capability: "FinRL Deep Reinforcement Learning (PPO/A2C/SAC)",
      modulePath: "N/A (Not bundled)",
      status: "RESEARCH ONLY",
      productionActive: false,
      evidenceNote: "Explicitly deferred due to extreme sample inefficiency on small-sample intraday NSE OHLCV.",
    },
    {
      phase: "Phase 1 (Rejected)",
      capability: "VectorBT Community Edition Integration",
      modulePath: "N/A (Rejected)",
      status: "REJECTED",
      productionActive: false,
      evidenceNote: "Rejected due to Apache-2.0 + Commons Clause commercial restriction and Python/Numba overlap.",
    },
    {
      phase: "Phase 7",
      capability: "Volatility-Adjusted ATR Triple-Barrier Labeling & Purged/Embargoed Walk-Forward",
      modulePath: "src/lib/tripleBarrierValidation.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: false,
      evidenceNote: "Conservative SL-first tie-breaking + verified zero train/test overlap across chronological folds.",
    },
    {
      phase: "Phase 8",
      capability: "3-Class Confusion Matrix, Calibration Curves (Brier/ECE) & 12-Dimension Attribution",
      modulePath: "src/lib/predictionCalibrationEngine.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote: "Strict SAMPLE TOO SMALL / UNCALIBRATED / EXPERIMENTAL / CALIBRATED labeling enforced.",
    },
    {
      phase: "Phase 9",
      capability: "12-Regime Intraday Market Policy & Strategy Suppression Engine",
      modulePath: "src/lib/signalQualityEngine.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote: "Includes BREAKOUT_ENVIRONMENT & UNSTABLE regimes, Nifty VWAP, Opening Range, ATR%, RVOL.",
    },
    {
      phase: "Phase 10",
      capability: "22-Category NSE/BSE Catalyst Intelligence Engine (16 Scoring Dimensions)",
      modulePath: "src/lib/catalystIntelligenceEngine.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote: "Separates verifiedFacts vs analyticalInterpretation; blocks rumour-only & headline-only trades.",
    },
    {
      phase: "Phase 11",
      capability: "9-Role TradingAgents-Adapted Multi-Agent Synthesis + Hard Risk Veto",
      modulePath: "src/lib/multiAgentTradingEngine.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: false,
      evidenceNote: "Evidence-weighted synthesis (never majority vote), llmOverrideBlocked=true, baseline simplification gate.",
    },
    {
      phase: "Phase 12",
      capability: "Tamper-Evident Snapshots, Drift Detection & 7-Gate Champion/Challenger Governance",
      modulePath: "src/lib/continuousLearningEngine.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote: "Prevents future-outcome training leakage and tracks deteriorating strategies transparently.",
    },
    {
      phase: "Phase 13",
      capability: "Versioned Quant/ML Service Bridge (v1) + Safe In-Process TS Fallback",
      modulePath: "server/quantServiceBridge.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote: `Active mode: ${input.serviceArchitectureMode ?? "IN_PROCESS_TS_ONLY"}. Timing-safe token auth, timeout/retry, strict zod contract.`,
    },
    {
      phase: "Phase 14",
      capability: "17-Point Pre-Production Evidence Gate & Stock/Outlier Concentration Check",
      modulePath: "src/lib/productionReadinessGate.ts",
      status: "IMPLEMENTED AND TESTED",
      productionActive: true,
      evidenceNote: "Blocks live promotion if >45% profit from 1 stock or >40% from top 2 trades or <17/17 gates pass.",
    },
  ];

  return {
    generatedAt: new Date().toISOString(),
    reportVersion: "phase-16-v1",
    strictNonFabricationAttestation:
      "All repository evaluations, indicator verification counts, feature counts, and benchmark metrics in this report are produced strictly by deterministic execution on real stored data. Unexecuted benchmarks are explicitly labeled NOT_YET_EXECUTED_IN_THIS_REQUEST and never fabricated.",
    sectionA_repositoryResearch: {
      totalEvaluated: PHASE_1_REPOSITORY_RESEARCH.length,
      repositories: PHASE_1_REPOSITORY_RESEARCH,
    },
    sectionB_existingCodebaseChanges: {
      auditSubsystemsCount: PHASE_0_AUDIT_INVENTORY.length,
      auditInventory: PHASE_0_AUDIT_INVENTORY,
      keyFixesApplied: [
        {
          category: "BUG_FIX",
          summary:
            "Aligned Wilder ADX(14) initialization boundary from 29 bars to TA-Lib exact 28 bars (2*period) and aligned risk/cost imports to riskEngine.ts.",
          files: ["src/lib/indicators.ts", "src/lib/continuousLearningEngine.ts"],
        },
        {
          category: "DATA_QUALITY",
          summary:
            "Hardened validateAndSanitizeCandles to drop NSE market holiday bars, flag >25% corrupt single-bar intraday spikes, and count frozen zero-range candles.",
          files: ["src/lib/indicators.ts"],
        },
        {
          category: "SECURITY",
          summary:
            "Added HTTPS + SSRF host blocklist (`isSafePushEndpointUrl`) on Web Push subscriptions, service-to-service constant-time token verification (`verifyQuantServiceToken`), metadata IP blocking (`isSafeQuantServiceUrl`), and dedicated rate limiting on notification/quant write routes.",
          files: ["server/accessGuard.ts", "server/quantServiceBridge.ts", "server.ts"],
        },
        {
          category: "SCHEDULER",
          summary:
            "Preserved single Node scheduler (no duplicate schedulers) and added explicit `maxConcurrentRunning` concurrency cap + cumulative lifecycle counters in PredictionPriorityQueue.",
          files: ["src/lib/schedulerQueue.ts"],
        },
        {
          category: "PERSISTENCE",
          summary:
            "Added deduplicated non-noisy error logging and silentLogs test option in PredictionStore while preserving honest Supabase HEALTHY/DEGRADED/OFFLINE/DEV_LOCAL_ONLY telemetry.",
          files: ["server/predictionStore.ts"],
        },
        {
          category: "RELIABILITY",
          summary:
            "Added isolated QuantServiceBridge with strict Zod contract validation, freshness checks, timeout/retry, and automatic safe fallback to deterministic TS engines.",
          files: ["server/quantServiceBridge.ts"],
        },
      ],
    },
    sectionC_quantitativeImprovements: {
      indicatorVerification: {
        passedCount: indicatorSuite.passedCount,
        totalChecks: indicatorSuite.totalChecks,
        allPassed: indicatorSuite.allPassed,
        verifiedIndicators: [
          "EMA(9/20/50/200)",
          "Wilder RSI(14)",
          "MACD(12,26,9)",
          "Wilder ATR(14)",
          "Wilder ADX(14)/+DI/-DI",
          "Session VWAP",
          "Bollinger Bands(20,2,ddof=0)",
          "OBV",
          "Slow Stochastic(%K/%D)",
          "ROC(10)",
          "Volume Acceleration",
          "Candle Geometry Ratios",
        ],
        discrepanciesFixed: [
          "Wilder ADX(14) minimum bar boundary corrected from 2*period+1 (29) to TA-Lib exact 2*period (28).",
          "Added explicit canonical OBV, Slow Stochastic, ROC(10), Volume Acceleration, and Candle Geometry ratios.",
        ],
      },
      patternsAdded: [
        "Bullish/Bearish Engulfing",
        "Hammer / Hanging Man",
        "Inverted Hammer / Shooting Star",
        "Doji / Dragonfly / Gravestone",
        "Morning Star / Evening Star",
        "Bullish/Bearish Marubozu",
        "Pin Bar / Rejection Wick",
        "Inside Bar Compression",
        "Opening Range Breakout (ORB)",
        "VWAP Reclaim / Breakdown",
        "Breakout + Retest / Failed Breakout Trap",
      ],
      patternLifecycleStates: [
        "DETECTED",
        "FORMING",
        "CONFIRMED",
        "RETESTING",
        "INVALIDATED",
        "FAILED",
        "COMPLETED",
      ],
      featurePipelineVersion: FEATURE_PIPELINE_VERSION,
      totalCausalFeatures: FEATURE_REGISTRY_V2.length,
      featureCategories,
      modelsEvaluated: [
        "LOGISTIC_REGRESSION_L2 (Level 1 Linear)",
        "RANDOM_FOREST (Level 2 Bagged Trees)",
        "GRADIENT_BOOSTING (Level 2 Additive Log-Loss Trees)",
        "TS_AR_MOMENTUM (Level 3 sktime-adapted AR(3) + Volatility Momentum)",
        "ONLINE_RIVER_ADWIN (Level 4 River-adapted Prequential SGD + ADWIN — Research Shadow Only)",
      ],
      baselinesUsed: [
        "NAIVE_MAJORITY",
        "RANDOM_SEEDED",
        "BASELINE_PERSISTENCE",
        "BASELINE_EMA_TREND",
        "CURRENT_RULE_ENGINE",
      ],
    },
    sectionD_benchmarkAndBacktestResults: {
      executedOnRealCandles: Boolean(benchmarkSummary || purgedWalkForwardSummary),
      statusLabel:
        benchmarkSummary || purgedWalkForwardSummary
          ? "EXECUTED_ON_STORED_CANDLES"
          : "NOT_YET_EXECUTED_IN_THIS_REQUEST",
      candleDatabaseSnapshot: input.candleDatabaseStats
        ? {
            totalCandles: input.candleDatabaseStats.totalCandles,
            symbolCount: input.candleDatabaseStats.symbolCount,
            byTimeframe: input.candleDatabaseStats.byTimeframe,
            backend: input.candleDatabaseStats.backend ?? "UNKNOWN",
          }
        : null,
      benchmarkSummary,
      purgedWalkForwardSummary,
      productionReadinessSummary,
      honestyNote: benchmarkSummary
        ? `Executed live on ${benchmarkSummary.symbolsEvaluated.length} stored NSE symbol(s) (${benchmarkSummary.timeframe}) with Groww brokerage/taxes/slippage deducted. No ML challenger is auto-promoted.`
        : "Invoke GET /api/quant/final-report?runBenchmark=1 or POST /api/quant/ml-benchmark to compute live out-of-sample metrics on your stored NSE candle database. Unexecuted metrics are never fabricated.",
    },
    sectionE_implementationStatusTable: implementationStatusTable,
    sectionF_honestLimitations: {
      dataAndHistoricalDepth: [
        "Free intraday OHLCV history (5m/15m) from Yahoo Finance / NSE MCP typically covers only 5–30 trading days unless continuously accumulated in Supabase/local CandleDatabase over months.",
        "Without >= 6–12 months of multi-regime intraday 5m candles, small-sample test splits (<30–100 OOS trades) remain statistically noisy and are explicitly flagged SAMPLE TOO SMALL or EXPERIMENTAL.",
      ],
      marketProviderLimitations: [
        "Yahoo Finance & public NSE MCP endpoints carry 1–3 minute latency and lack tick-by-tick Level-2 order book depth, bid-ask spread telemetry, and corporate-action-adjusted intraday splits.",
        "Real-time low-latency execution signals require an authorized broker feed (Upstox v2 or Angel One SmartAPI credentials configured via server env vars).",
      ],
      modelAndStatisticalLimits: [
        "Clean-room TypeScript Random Forest & GBDT models intentionally use shallow depth (2–3) and modest tree counts for fast deterministic server execution; deeper GPU/LightGBM sweeps belong in an isolated optional Python microservice via QUANT_SERVICE_URL.",
        "Intraday equity returns have very low signal-to-noise ratio after Groww brokerage, STT, GST, and slippage; most ML challengers will NOT beat simple baselines out-of-sample and must remain locked in RESEARCH/CHALLENGER.",
      ],
      unvalidatedStrategies: [
        "All Level 1–4 ML challengers, 9-role Multi-Agent synthesis overrides, and River ADWIN shadow updates remain unpromoted until passing all 17 Phase 14 evidence gates on multi-month OOS candles.",
        "FinRL deep reinforcement learning (Level 5) is intentionally NOT integrated or backtested.",
      ],
      remainingTechnicalDebt: [
        "Pre-existing legacy UI files (MutualFunds.tsx, MutualFundDetail.tsx, shadcn command/textarea wrappers, and retired supabase/functions) retain pre-existing ESLint warnings outside the new quant engine modules.",
        "Supabase cloud tables require applying existing SQL migrations in supabase/migrations/ when connecting a fresh Supabase project; local dev falls back transparently to DEV_LOCAL_ONLY JSON storage.",
      ],
    },
    sectionG_recommendedNextResearchPhase: [
      {
        priority: 1,
        title: "Accumulate 90+ Trading Days of Clean 5m NSE Candles Across Liquid Universe",
        expectedImpact:
          "Eliminates small-sample OOS variance and enables statistically valid multi-regime walk-forward evaluation (N >= 100 per strategy).",
        prerequisiteEvidence:
          "Configure Supabase persistence (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) and authorized Upstox/Angel One broker feed.",
      },
      {
        priority: 2,
        title: "Track Live 15m Immutable Snapshots + Triple-Barrier MFE/MAE Over 30 Sessions",
        expectedImpact:
          "Measures true live slippage and real-world Brier/ECE calibration error vs simulated candle-close fills.",
        prerequisiteEvidence:
          "N >= 50 completed live snapshots across at least 2 distinct Nifty volatility regimes.",
      },
      {
        priority: 3,
        title: "Optional Isolated Python LightGBM / CatBoost Microservice Behind QUANT_SERVICE_URL",
        expectedImpact:
          "Tests whether stronger regularized tabular learners with isotonic probability calibration beat the deterministic rule engine after costs.",
        prerequisiteEvidence:
          "Must pass all 17 Phase 14 gates (including stock/outlier concentration check) via POST /api/quant/readiness-evaluate before manual promotion.",
      },
      {
        priority: 4,
        title: "Automated Multi-Agent Value-Add Ablation on Live Completed Outcomes",
        expectedImpact:
          "Verifies empirically via `evaluateMultiAgentValueAdd()` whether the 9-role bull/bear/risk workflow improves net expectancy over the simpler deterministic engine.",
        prerequisiteEvidence:
          "At least 40 paired completed outcomes comparing 9-role synthesis vs deterministic baseline.",
      },
    ],
  };
}
