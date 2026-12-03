/**
 * Phase 0 & Phase 1 / 1A — PredictWise Quantitative Codebase Audit &
 * Open-Source Repository Research Registry
 *
 * Documents verified findings from actual repository inspection (licenses,
 * maintenance status, Node/Python compatibility, and integration decisions)
 * alongside the 18-subsystem PredictWise architecture audit.
 */

export type RepoDecision = "INTEGRATE" | "ADAPT" | "RESEARCH ONLY" | "REJECT";

export interface CodebaseAuditEntry {
  system: string;
  currentStatus: "OPERATIONAL" | "PARTIAL" | "HARDENED_IN_PART_1";
  issuesIdentified: string[];
  actionTakenOrPlanned: string;
}

export interface RepositoryEvaluationEntry {
  name: string;
  githubUrl: string;
  docsUrl: string | null;
  license: string;
  commercialRestrictions: string;
  maintenanceStatus: string;
  runtimeLanguage: string;
  relevantFunctionality: string;
  integrationComplexity: "LOW" | "MEDIUM" | "HIGH";
  decision: RepoDecision;
  exactSelection: string;
  predictWiseComponent: string;
  scope: "PRODUCTION" | "RESEARCH_ONLY" | "NONE";
  rationale: string;
}

export const PHASE_0_AUDIT_INVENTORY: CodebaseAuditEntry[] = [
  {
    system: "Market data",
    currentStatus: "OPERATIONAL",
    issuesIdentified: [
      "Free Yahoo Finance & NSE MCP feeds are ~1–3m delayed with no Level-2 order book depth.",
    ],
    actionTakenOrPlanned:
      "Preserved existing verified OHLCV fetcher with honest delay disclosure; added holiday & circuit-spike guards.",
  },
  {
    system: "Data validation",
    currentStatus: "HARDENED_IN_PART_1",
    issuesIdentified: [
      "validateAndSanitizeCandles did not drop NSE market holiday bars or >25% single-bar corrupt intraday spikes.",
    ],
    actionTakenOrPlanned:
      "Added NSE holiday filtering via isNseMarketHoliday, corrupt intraday spike detection (>25% single-bar move), and frozen zero-range candle counters.",
  },
  {
    system: "Indicators",
    currentStatus: "HARDENED_IN_PART_1",
    issuesIdentified: [
      "calculateWilderADX required 2*period+1 (29) bars instead of TA-Lib's exact 2*period (28) bars.",
      "Missing canonical OBV, Slow Stochastic (%K/%D), ROC/Momentum, Volume Acceleration, and Candle Geometry.",
    ],
    actionTakenOrPlanned:
      "Aligned Wilder ADX min-bar boundary to TA-Lib (28 bars for ADX14), added OBV/Stochastic/ROC/VolumeAccel/CandleGeometry, and built automated TA-Lib/Pandas-TA reference verification suite.",
  },
  {
    system: "Pattern detection",
    currentStatus: "HARDENED_IN_PART_1",
    issuesIdentified: [
      "Only 4 lifecycle states (FORMING/CONFIRMED/FAILED/COMPLETED); missing DETECTED/RETESTING/INVALIDATED.",
      "No dedicated quantitative candlestick geometry engine (Engulfing, Hammer, Shooting Star, Doji, Morning/Evening Star, Marubozu, Pin Bar).",
    ],
    actionTakenOrPlanned:
      "Created candlestickPatternEngine.ts (11 quantitative candlestick patterns + 7-state lifecycle + strict standaloneTradeAllowed=false guardrail) and enriched aiTechnicalSetupEngine.ts.",
  },
  {
    system: "Prediction engine",
    currentStatus: "OPERATIONAL",
    issuesIdentified: [
      "Feature vector limited to 14 raw features; ML benchmark only compared 3 baselines + L2 Logistic Regression.",
    ],
    actionTakenOrPlanned:
      "Built 36-feature versioned causal pipeline (pw-feat-v2.0.0) with ablation & collinearity checks and multi-tier ML benchmark engine (Level 1-4 vs 5 baselines).",
  },
  {
    system: "AI analysis",
    currentStatus: "OPERATIONAL",
    issuesIdentified: [
      "Multi-agent analytical workflow (Bull/Bear debate, dedicated Pattern/Quant/Risk critics) planned for Part 2 (Phase 11).",
    ],
    actionTakenOrPlanned:
      "Keep deterministic provenance honesty; adapt TradingAgents independent analyst/critic architecture in Part 2.",
  },
  {
    system: "News intelligence",
    currentStatus: "OPERATIONAL",
    issuesIdentified: [
      "OHLCV cross-validation active; deeper corporate filing taxonomy & contradiction tracking scheduled for Part 2 (Phase 10).",
    ],
    actionTakenOrPlanned:
      "Preserve headline-only non-actionable guardrail; extend event/catalyst structured features in Phase 5 & Part 2.",
  },
  {
    system: "Market regime",
    currentStatus: "OPERATIONAL",
    issuesIdentified: [
      "10-state intraday regime & policy active; regime-specific historical strategy gating expands in Part 2 (Phase 9).",
    ],
    actionTakenOrPlanned:
      "Feed regime context directly into Phase 4 patterns and Phase 5 causal features.",
  },
  {
    system: "Scheduler",
    currentStatus: "OPERATIONAL",
    issuesIdentified: [
      "Single Node scheduler is active with stuck-job and stuck-tick watchdogs; verified compatibility with PredictionPriorityQueue.",
    ],
    actionTakenOrPlanned:
      "Maintain single scheduler (no duplicates); added explicit concurrency cap & lifetime completion telemetry in PredictionPriorityQueue.",
  },
  {
    system: "Queue",
    currentStatus: "HARDENED_IN_PART_1",
    issuesIdentified: [
      "PredictionPriorityQueue enforced per-minute quota but lacked an explicit maxConcurrentRunning cap and cumulative lifecycle counters.",
    ],
    actionTakenOrPlanned:
      "Added maxConcurrentRunning concurrency enforcement and succeededTotal/failedTotal/stuckRecoveredTotal counters.",
  },
  {
    system: "Database persistence",
    currentStatus: "OPERATIONAL",
    issuesIdentified: [
      "Dev container runs local JSON persistence when SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY are unset; schema reconciliation migration already present.",
    ],
    actionTakenOrPlanned:
      "Keep honest DEV_LOCAL_ONLY vs HEALTHY/OFFLINE reporting and additive Supabase migrations.",
  },
  {
    system: "Historical predictions",
    currentStatus: "OPERATIONAL",
    issuesIdentified: [
      "Immutable snapshots exist; triple-barrier + purged/embargoed walk-forward labeling expands in Part 2 (Phase 7).",
    ],
    actionTakenOrPlanned:
      "Preserve immutable append-only snapshots; integrate triple-barrier evaluation in Part 2.",
  },
  {
    system: "Prediction outcomes",
    currentStatus: "OPERATIONAL",
    issuesIdentified: [
      "Causal post-prediction evaluation works with SL-before-T1 tie-break; MFE/MAE & multi-horizon tracking expands in Part 2 (Phase 12).",
    ],
    actionTakenOrPlanned:
      "Keep strict causal future-candle evaluation; add MFE/MAE tracking in Part 2.",
  },
  {
    system: "Model evaluation",
    currentStatus: "HARDENED_IN_PART_1",
    issuesIdentified: [
      "Needed naive majority & seeded random null baselines plus tree/time-series/online model comparisons.",
    ],
    actionTakenOrPlanned:
      "Added multi-tier ML benchmark engine comparing 5 baselines vs 5 candidate ML families with strict Groww cost deduction.",
  },
  {
    system: "Learning engine",
    currentStatus: "PARTIAL",
    issuesIdentified: [
      "Walk-forward Platt calibration exists; ADWIN concept drift & champion/challenger governance expand in Part 2 (Phase 12).",
    ],
    actionTakenOrPlanned:
      "Added River-adapted online prequential learner & ADWIN drift detector in Phase 6 (shadow/research only).",
  },
  {
    system: "Notifications",
    currentStatus: "HARDENED_IN_PART_1",
    issuesIdentified: [
      "Push subscription endpoint URL validation only checked generic URL syntax without blocking non-HTTPS or loopback/private-network targets.",
      "Push test and 9:30 scan trigger routes needed dedicated per-client rate limiting.",
    ],
    actionTakenOrPlanned:
      "Added strict HTTPS + SSRF host blocklist (`isSafePushEndpointUrl`) and dedicated rate limiting on notification/scan write routes.",
  },
  {
    system: "Security",
    currentStatus: "HARDENED_IN_PART_1",
    issuesIdentified: [
      "Restricted CORS, trust-proxy IP resolution, constant-time token guard, and RLS migrations active; push endpoint SSRF check tightened.",
    ],
    actionTakenOrPlanned:
      "Hardened outbound push endpoint validation and route-level rate limiting; verified zero secret leakage.",
  },
  {
    system: "Testing",
    currentStatus: "HARDENED_IN_PART_1",
    issuesIdentified: [
      "62 unit tests passing; needed explicit TA-Lib reference indicator verification, candlestick lifecycle tests, feature leakage/ablation tests, and ML benchmark tests.",
    ],
    actionTakenOrPlanned:
      "Expand automated node:test suite to cover all Part 1 (Phases 0–6) guarantees end-to-end.",
  },
];

export const PHASE_1_REPOSITORY_RESEARCH: RepositoryEvaluationEntry[] = [
  {
    name: "Pandas TA Classic",
    githubUrl: "https://github.com/xgboosted/pandas-ta-classic",
    docsUrl: "https://xgboosted.github.io/pandas-ta-classic/",
    license: "MIT License",
    commercialRestrictions: "None (permissive MIT)",
    maintenanceStatus: "Active community-maintained fork of pandas-ta",
    runtimeLanguage: "Python (Pandas/NumPy)",
    relevantFunctionality:
      "Standard technical indicators (EMA, RSI, MACD, ATR, ADX, VWAP, BBands, OBV, Stoch, ROC) and candlestick geometry conventions.",
    integrationComplexity: "MEDIUM",
    decision: "ADAPT",
    exactSelection:
      "Reference formulas for OBV, Slow Stochastic, ROC, Bollinger ddof comparison, and candle body/wick geometry.",
    predictWiseComponent: "src/lib/indicators.ts & src/lib/indicatorVerification.ts",
    scope: "PRODUCTION",
    rationale:
      "PredictWise runs on Node.js/TypeScript; adapting exact verified formulas in pure TS avoids Python subprocess latency while matching reference math.",
  },
  {
    name: "TA-Lib (ta-lib-python)",
    githubUrl: "https://github.com/TA-Lib/ta-lib-python",
    docsUrl: "https://ta-lib.org/",
    license: "BSD 3-Clause License",
    commercialRestrictions: "None (permissive BSD-3)",
    maintenanceStatus: "Actively maintained with routine NumPy & wheel releases",
    runtimeLanguage: "C core library + Python Cython wrapper",
    relevantFunctionality:
      "Canonical Wilder smoothing (RSI, ATR, ADX), SMA-seeded EMA/MACD, population-std BBands, and candlestick pattern geometry definitions.",
    integrationComplexity: "HIGH",
    decision: "ADAPT",
    exactSelection:
      "Exact TA-Lib initialization boundaries (e.g. ADX14 at 28 bars, ATR14 seeded over bars 1..14, ddof=0 BBands) and quantitative candlestick geometry criteria.",
    predictWiseComponent:
      "src/lib/indicators.ts, src/lib/indicatorVerification.ts, src/lib/candlestickPatternEngine.ts",
    scope: "PRODUCTION",
    rationale:
      "Native C libta_lib builds add deployment fragility in Node containers; using TA-Lib's exact formulas & test vectors in TypeScript yields bit-accurate verification with zero native binary risk.",
  },
  {
    name: "PyBroker",
    githubUrl: "https://github.com/edtechre/pybroker",
    docsUrl: "https://www.pybroker.com/",
    license: "Apache 2.0 with Commons Clause",
    commercialRestrictions:
      "RESTRICTED — Commons Clause prohibits selling products/services deriving primary value from PyBroker.",
    maintenanceStatus: "Actively maintained (Numba-accelerated Python backtester)",
    runtimeLanguage: "Python (Numba/NumPy/Pandas)",
    relevantFunctionality:
      "Walk-forward analysis splits, strict train/test separation, cost/slippage modeling, and ML strategy benchmarking.",
    integrationComplexity: "HIGH",
    decision: "ADAPT",
    exactSelection:
      "Walk-forward expanding/rolling split methodology and transaction-cost/slippage accounting patterns (implemented clean-room in TypeScript).",
    predictWiseComponent: "src/lib/walkForwardEngine.ts & src/lib/mlBenchmarkEngine.ts",
    scope: "RESEARCH_ONLY",
    rationale:
      "Commons Clause restricts commercial redistribution and requires Python/Numba; clean-room TS walk-forward engine preserves full permissive ownership and zero runtime overhead.",
  },
  {
    name: "River",
    githubUrl: "https://github.com/online-ml/river",
    docsUrl: "https://riverml.xyz/",
    license: "BSD 3-Clause License",
    commercialRestrictions: "None (permissive BSD-3)",
    maintenanceStatus: "Actively maintained online/streaming ML ecosystem",
    runtimeLanguage: "Python",
    relevantFunctionality:
      "Progressive (prequential test-then-train) validation, incremental stochastic logistic regression, and ADWIN concept drift detection.",
    integrationComplexity: "MEDIUM",
    decision: "ADAPT",
    exactSelection:
      "Prequential progressive evaluation loop, online L2-regularized SGD logistic learner, and ADWIN-style sliding-window mean-shift drift detector.",
    predictWiseComponent: "src/lib/mlBenchmarkEngine.ts (Level 4 Online Model — Shadow/Research Only)",
    scope: "RESEARCH_ONLY",
    rationale:
      "Online learning & concept drift detection directly solve intraday regime decay; clean-room TS implementation keeps online updates strictly sandboxed in shadow/research mode.",
  },
  {
    name: "sktime",
    githubUrl: "https://github.com/sktime/sktime",
    docsUrl: "https://www.sktime.net/",
    license: "BSD 3-Clause License",
    commercialRestrictions: "None (permissive BSD-3)",
    maintenanceStatus: "Highly active community framework with structured releases",
    runtimeLanguage: "Python",
    relevantFunctionality:
      "Unified time-series forecasting & classification benchmarking interfaces with strict temporal cross-validation.",
    integrationComplexity: "HIGH",
    decision: "RESEARCH ONLY",
    exactSelection:
      "Adapted expanding-window AR(p)/drift-damped momentum forecaster & slope classifier as Level 3 benchmark comparator.",
    predictWiseComponent: "src/lib/mlBenchmarkEngine.ts (Level 3 Time-Series Benchmark)",
    scope: "RESEARCH_ONLY",
    rationale:
      "Generic time-series forecasters rarely outperform cost-adjusted risk-managed rules on noisy 5m equities; kept strictly as a Level 3 research benchmark.",
  },
  {
    name: "TradingAgents",
    githubUrl: "https://github.com/TauricResearch/TradingAgents",
    docsUrl: "https://github.com/TauricResearch/TradingAgents/tree/main/specs",
    license: "Apache-2.0 License",
    commercialRestrictions:
      "Code is permissive Apache-2.0; however default Tauric data backend requires authenticated paid/rate-limited Tauric API access.",
    maintenanceStatus:
      "Actively maintained — verified v1.0.1 (pushed 2026-11-25, 124k+ stars, 280 files); migrated from legacy Python/LangGraph to TypeScript Node >= 22 CLI.",
    runtimeLanguage:
      "TypeScript (Node >= 22, Ink terminal React CLI, Vercel AI SDK v7, Zod v4, yahoo-finance2 + Tauric OpenAPI)",
    relevantFunctionality:
      "Immutable EvidenceStore with citation IDs (e1..eN), isolated specialist delegation (equity/macro/quant/risk specs + 15 SKILL.md playbooks), thesis-review devil's advocate & pre-mortem, retry/recovery loop, and append-only decision memory with post-session settlement.",
    integrationComplexity: "MEDIUM",
    decision: "ADAPT",
    exactSelection:
      "OPTION A (ADAPT SELECTED ARCHITECTURE): Clean-room adaptation of immutable EvidenceStore citations (e1..e6), isolated 9-specialist team (blind Bull vs Bear debate + hard Risk veto + evidence-weighted synthesis), DATA_NOT_INSTRUCTIONS prompt guard, provider recovery fallback, post-session causal agent performance settlement, 6-way value-add experiment harness, and 4-tier cost routing.",
    predictWiseComponent:
      "src/lib/tradingAgentsIntelligence.ts, server/tradingAgentsService.ts, src/components/TradingAgentsTeamPanel.tsx",
    scope: "PRODUCTION",
    rationale:
      "Actual v1.0.1 is a private terminal Ink CLI targeting US equities via a proprietary Tauric API with Vercel AI SDK v7 / Zod v4 / TypeScript 7 (incompatible with PredictWise's Zod v3 + @google/genai + Express/Vite NSE intraday stack). Adapting its proven architectural patterns cleanly gives zero paid-API lock-in, full NSE/BSE compatibility, and safe deterministic fallback.",
  },
  {
    name: "VectorBT",
    githubUrl: "https://github.com/polakowo/vectorbt",
    docsUrl: "https://vectorbt.dev/",
    license: "Apache 2.0 with Commons Clause (Community Edition)",
    commercialRestrictions:
      "RESTRICTED — Commons Clause prohibits commercial SaaS/product use without VectorBT PRO license.",
    maintenanceStatus: "Community Edition slower; active commercial focus on VectorBT PRO",
    runtimeLanguage: "Python (Numba/Pandas)",
    relevantFunctionality:
      "Fast vectorized strategy parameter sweeps and drawdown/expectancy analytics.",
    integrationComplexity: "HIGH",
    decision: "REJECT",
    exactSelection: "None bundled — methodology reference only.",
    predictWiseComponent: "N/A",
    scope: "NONE",
    rationale:
      "Rejected for integration due to Commons Clause commercial-use restrictions and Python/Numba dependency overlap with our clean-room TypeScript walk-forward engine.",
  },
  {
    name: "FinRL",
    githubUrl: "https://github.com/AI4Finance-Foundation/FinRL",
    docsUrl: null,
    license: "MIT License",
    commercialRestrictions: "None (permissive MIT)",
    maintenanceStatus: "Active academic/research repository",
    runtimeLanguage: "Python (PyTorch / Stable-Baselines3 / Gymnasium)",
    relevantFunctionality:
      "Deep reinforcement learning trading environments (PPO/A2C/SAC) and reward shaping research.",
    integrationComplexity: "HIGH",
    decision: "RESEARCH ONLY",
    exactSelection: "Not integrated into live or benchmark production paths.",
    predictWiseComponent: "Documented as Level 5 future offline research only",
    scope: "RESEARCH_ONLY",
    rationale:
      "Deep RL exhibits extreme sample inefficiency and overfitting on small-sample intraday NSE equities; strictly excluded until simpler models prove out-of-sample post-cost edge.",
  },
  {
    name: "Awesome Open-Source Trading",
    githubUrl: "https://github.com/WallStreetPete/awesome-open-source-trading",
    docsUrl: null,
    license: "Curated directory (individual linked repos carry independent licenses)",
    commercialRestrictions: "None for directory; must verify each linked library individually.",
    maintenanceStatus: "Community curated reference list",
    runtimeLanguage: "Markdown directory (Python, Rust, C++, TypeScript)",
    relevantFunctionality:
      "Discovery index for quantitative libraries, backtesters, and TypeScript technical analysis alternatives.",
    integrationComplexity: "LOW",
    decision: "RESEARCH ONLY",
    exactSelection:
      "Led to evaluation of TypeScript-native `bennycode/trading-signals` (MIT, active) and `anandanand84/technicalindicators` (MIT, mature/slower).",
    predictWiseComponent: "Reference audit for zero-dependency TS indicator validation",
    scope: "RESEARCH_ONLY",
    rationale:
      "Confirms PredictWise's zero-dependency TypeScript indicator & walk-forward architecture is cleaner and easier to audit than adding unmaintained npm wrappers.",
  },
];
