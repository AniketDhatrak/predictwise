/**
 * Phase 6 — Multi-Tier Quantitative ML Prediction Benchmark Engine
 *
 * Strictly compares all model tiers on the EXACT SAME chronological out-of-sample
 * Indian NSE intraday stock test split (TRAIN 50% -> VALIDATION 20% -> TEST 30%)
 * with exact Groww intraday brokerage, taxes, slippage, and conservative SL-first fills
 * (reusing `simulateNextCandleTrade` and `computeWalkForwardMetricBlock` from walkForwardEngine).
 *
 * Model Tiers Implemented (100% deterministic TypeScript, zero fabricated metrics):
 *   Baselines (5):
 *     1. NAIVE_MAJORITY       — Always predicts the majority direction from TRAIN
 *     2. RANDOM_SEEDED        — Deterministic seeded PRNG 50/50 baseline
 *     3. BASELINE_PERSISTENCE — Last closed candle direction continuation
 *     4. BASELINE_EMA_TREND   — EMA(9) vs EMA(20) trend follower
 *     5. CURRENT_RULE_ENGINE  — PredictWise 7-strategy deterministic rule engine
 *   Level 1 Classical Tabular ML:
 *     6. LOGISTIC_REGRESSION_L2 — Regularized L2 logistic classifier on 36 causal features
 *   Level 2 Tree Ensembles (clean-room TypeScript):
 *     7. RANDOM_FOREST        — Seeded bagged ensemble of depth-3 decision trees (sqrt(d) subsampling)
 *     8. GRADIENT_BOOSTING    — Additive depth-2 regression trees on log-loss negative gradients
 *   Level 3 Time-Series Model (sktime-adapted):
 *     9. TS_AR_MOMENTUM       — Ridge-stabilized OLS AR(3) + volatility-scaled momentum model
 *   Level 4 Online / Incremental Learning (River-adapted — RESEARCH SHADOW ONLY):
 *    10. ONLINE_RIVER_ADWIN   — Prequential test-then-train L2 SGD logistic + ADWIN concept drift detector
 *
 * Promotion Discipline:
 * - No ML model is auto-promoted to production.
 * - A challenger earns `CHALLENGER_CANDIDATE` ONLY if it has N >= 30 out-of-sample test trades,
 *   positive net expectancy after Groww costs, AND beats ALL 5 baselines on net expectancy.
 * - `ONLINE_RIVER_ADWIN` is permanently locked to `RESEARCH_SHADOW_ONLY` (never alters live signals).
 */

import {
  type OHLCVCandle,
  calculateEMA,
  calculateTrueATR,
} from "./indicators";
import { DEFAULT_RISK_CONFIG, type RiskConfig } from "./riskEngine";
import {
  extractIntradayFeatures,
  evaluateStrategiesForSymbol,
  type MarketContextSnapshot,
} from "./intradayEngine";
import {
  simulateNextCandleTrade,
  computeWalkForwardMetricBlock,
  fitL2LogisticRegression,
  type WalkForwardMetricBlock,
} from "./walkForwardEngine";
import {
  FEATURE_PIPELINE_VERSION,
  FEATURE_REGISTRY_V2,
  extractCausalFeatureRowV2,
  detectRedundantFeatures,
  computeUnivariateFeatureImportance,
  runFeatureAblationStudy,
  type CausalFeatureRowV2,
  type RedundantFeaturePair,
  type FeatureImportanceEntry,
  type FeatureAblationRow,
} from "./featureEngineeringPipeline";

export type BenchmarkModelId =
  | "NAIVE_MAJORITY"
  | "RANDOM_SEEDED"
  | "BASELINE_PERSISTENCE"
  | "BASELINE_EMA_TREND"
  | "CURRENT_RULE_ENGINE"
  | "LOGISTIC_REGRESSION_L2"
  | "RANDOM_FOREST"
  | "GRADIENT_BOOSTING"
  | "TS_AR_MOMENTUM"
  | "ONLINE_RIVER_ADWIN";

export type BenchmarkTier =
  | "BASELINE"
  | "LEVEL_1_LINEAR"
  | "LEVEL_2_TREE_ENSEMBLE"
  | "LEVEL_3_TIME_SERIES"
  | "LEVEL_4_ONLINE_RIVER_SHADOW";

export type ModelPromotionStatus =
  | "BASELINE"
  | "CHALLENGER_NOT_PROMOTED"
  | "CHALLENGER_CANDIDATE"
  | "RESEARCH_SHADOW_ONLY";

export interface ThreeClassProbabilities {
  upPct: number;
  downPct: number;
  sidewaysPct: number;
}

export interface BenchmarkModelResult {
  modelId: BenchmarkModelId;
  label: string;
  tier: BenchmarkTier;
  promotionStatus: ModelPromotionStatus;
  productionEligible: boolean;
  selectedThreshold: number | null;
  directionalAccuracyPct: number;
  precisionPct: number;
  recallPct: number;
  f1Score: number;
  latestThreeClassProbs: ThreeClassProbabilities;
  metrics: WalkForwardMetricBlock;
  beatsAllBaselinesAfterCosts: boolean;
  comparisonNote: string;
}

export interface AdwinDriftEvent {
  stepIndex: number;
  timestampIso: string;
  olderErrorMean: number;
  recentErrorMean: number;
  meanShift: number;
  thresholdEps: number;
}

export interface RiverOnlineShadowReport {
  algorithm: "River-adapted Prequential L2-SGD + ADWIN Drift Detector";
  shadowOnly: true;
  evaluatedSamples: number;
  prequentialAccuracyPct: number;
  prequentialBrierScore: number | null;
  driftDetectedCount: number;
  driftEvents: AdwinDriftEvent[];
}

export interface MultiTierMlBenchmarkReport {
  runId: string;
  generatedAt: string;
  featurePipelineVersion: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  symbols: string[];
  splitPolicy: "CHRONOLOGICAL_50_20_30_ZERO_SHUFFLE";
  sampleCounts: {
    trainCandidates: number;
    validationCandidates: number;
    testCandidates: number;
    totalFeatures: number;
  };
  models: BenchmarkModelResult[];
  bestBaselineModelId: BenchmarkModelId;
  bestBaselineExpectancyInr: number;
  anyMlBeatsAllBaselines: boolean;
  promotionSummary: string;
  featureQuality: {
    averageCompletenessPct: number;
    redundantPairs: RedundantFeaturePair[];
    topImportantFeatures: FeatureImportanceEntry[];
    ablationStudy: FeatureAblationRow[];
  };
  riverOnlineShadow: RiverOnlineShadowReport;
  honestyNotice: string;
}

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG (Mulberry32)
// ---------------------------------------------------------------------------

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function r4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function sigmoid(z: number): number {
  const c = Math.max(-20, Math.min(20, z));
  return 1 / (1 + Math.exp(-c));
}

function normalizeThreeClassProbs(upRaw: number, downRaw: number, sideRaw: number): ThreeClassProbabilities {
  const u = Math.max(0.01, upRaw);
  const d = Math.max(0.01, downRaw);
  const s = Math.max(0.01, sideRaw);
  const sum = u + d + s;
  const upPct = Math.round((u / sum) * 1000) / 10;
  const downPct = Math.round((d / sum) * 1000) / 10;
  const sidewaysPct = Math.round((100 - upPct - downPct) * 10) / 10;
  return { upPct, downPct, sidewaysPct };
}

// ---------------------------------------------------------------------------
// Clean-Room Level 2: Deterministic CART Decision Tree (Classification & Regression)
// ---------------------------------------------------------------------------

interface TreeNode {
  isLeaf: boolean;
  value: number; // class-1 probability (RF) or residual leaf value (GBDT)
  featureIndex?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function predictTree(node: TreeNode, x: number[]): number {
  let curr = node;
  while (!curr.isLeaf && curr.featureIndex !== undefined && curr.threshold !== undefined) {
    curr = (x[curr.featureIndex] ?? 0) <= curr.threshold ? curr.left! : curr.right!;
  }
  return curr.value;
}

function buildRegressionTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minLeaf: number,
  featurePool: number[],
  rng: () => number,
  subsampleFeatures: number
): TreeNode {
  const n = indices.length;
  const mean = n > 0 ? indices.reduce((s, idx) => s + y[idx], 0) / n : 0;
  if (depth >= maxDepth || n < minLeaf * 2) {
    return { isLeaf: true, value: mean };
  }

  // Variance check
  let totalSq = 0;
  for (const idx of indices) {
    const diff = y[idx] - mean;
    totalSq += diff * diff;
  }
  if (totalSq < 1e-9) {
    return { isLeaf: true, value: mean };
  }

  // Deterministic Fisher-Yates feature subsample
  const pool = [...featurePool];
  const k = Math.min(pool.length, Math.max(1, subsampleFeatures));
  for (let i = 0; i < k; i++) {
    const swapIdx = i + Math.floor(rng() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[swapIdx];
    pool[swapIdx] = tmp;
  }
  const selectedFeatures = pool.slice(0, k);

  let bestFeature = -1;
  let bestThreshold = 0;
  let bestGain = 0;

  for (const fIdx of selectedFeatures) {
    // Evaluate quantile candidate thresholds (25%, 50%, 75%) for fast O(n log n) deterministic splits
    const vals = indices.map((idx) => X[idx][fIdx] ?? 0).sort((a, b) => a - b);
    const candidates = [
      vals[Math.floor(n * 0.25)],
      vals[Math.floor(n * 0.5)],
      vals[Math.floor(n * 0.75)],
    ];

    for (const thr of candidates) {
      let lCount = 0;
      let lSum = 0;
      let rCount = 0;
      let rSum = 0;
      for (const idx of indices) {
        const v = X[idx][fIdx] ?? 0;
        if (v <= thr) {
          lCount++;
          lSum += y[idx];
        } else {
          rCount++;
          rSum += y[idx];
        }
      }
      if (lCount < minLeaf || rCount < minLeaf) continue;

      const lMean = lSum / lCount;
      const rMean = rSum / rCount;
      let sse = 0;
      for (const idx of indices) {
        const v = X[idx][fIdx] ?? 0;
        const diff = y[idx] - (v <= thr ? lMean : rMean);
        sse += diff * diff;
      }
      const gain = totalSq - sse;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = fIdx;
        bestThreshold = thr;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-8) {
    return { isLeaf: true, value: mean };
  }

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (const idx of indices) {
    if ((X[idx][bestFeature] ?? 0) <= bestThreshold) leftIdx.push(idx);
    else rightIdx.push(idx);
  }

  return {
    isLeaf: false,
    value: mean,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildRegressionTree(X, y, leftIdx, depth + 1, maxDepth, minLeaf, featurePool, rng, subsampleFeatures),
    right: buildRegressionTree(X, y, rightIdx, depth + 1, maxDepth, minLeaf, featurePool, rng, subsampleFeatures),
  };
}

function fitRandomForestClassifier(
  trainX: number[][],
  trainY: number[],
  options: { numTrees?: number; maxDepth?: number; seed?: number } = {}
): { predictProba: (x: number[]) => number } {
  const n = trainX.length;
  const d = trainX[0]?.length ?? 0;
  if (n < 6 || d === 0) {
    const base = n > 0 ? trainY.reduce((s, v) => s + v, 0) / n : 0.5;
    return { predictProba: () => base };
  }
  const numTrees = options.numTrees ?? 11;
  const maxDepth = options.maxDepth ?? 3;
  const rng = createSeededRng(options.seed ?? 20260601);
  const featurePool = Array.from({ length: d }, (_, i) => i);
  const subFeats = Math.max(2, Math.round(Math.sqrt(d)));

  const trees: TreeNode[] = [];
  for (let t = 0; t < numTrees; t++) {
    const bootIndices: number[] = [];
    for (let i = 0; i < n; i++) {
      bootIndices.push(Math.floor(rng() * n));
    }
    trees.push(buildRegressionTree(trainX, trainY, bootIndices, 0, maxDepth, 3, featurePool, rng, subFeats));
  }

  return {
    predictProba: (x: number[]) => {
      const avg = trees.reduce((s, tree) => s + predictTree(tree, x), 0) / trees.length;
      return Math.max(0.05, Math.min(0.95, avg));
    },
  };
}

function fitGradientBoostingClassifier(
  trainX: number[][],
  trainY: number[],
  options: { numStages?: number; learningRate?: number; maxDepth?: number; seed?: number } = {}
): { predictProba: (x: number[]) => number } {
  const n = trainX.length;
  const d = trainX[0]?.length ?? 0;
  if (n < 6 || d === 0) {
    const base = n > 0 ? trainY.reduce((s, v) => s + v, 0) / n : 0.5;
    return { predictProba: () => base };
  }
  const numStages = options.numStages ?? 12;
  const lr = options.learningRate ?? 0.15;
  const maxDepth = options.maxDepth ?? 2;
  const rng = createSeededRng(options.seed ?? 20260602);
  const featurePool = Array.from({ length: d }, (_, i) => i);
  const allIndices = Array.from({ length: n }, (_, i) => i);

  const posRate = Math.max(0.05, Math.min(0.95, trainY.reduce((s, v) => s + v, 0) / n));
  const initLogOdds = Math.log(posRate / (1 - posRate));
  const fPreds = new Array<number>(n).fill(initLogOdds);
  const trees: TreeNode[] = [];

  for (let m = 0; m < numStages; m++) {
    // Negative gradient of binary cross-entropy: r_i = y_i - sigmoid(F_i)
    const residuals = fPreds.map((f, i) => trainY[i] - sigmoid(f));
    const tree = buildRegressionTree(
      trainX,
      residuals,
      allIndices,
      0,
      maxDepth,
      4,
      featurePool,
      rng,
      Math.max(4, Math.floor(d * 0.65))
    );
    trees.push(tree);
    for (let i = 0; i < n; i++) {
      fPreds[i] += lr * predictTree(tree, trainX[i]);
    }
  }

  return {
    predictProba: (x: number[]) => {
      let score = initLogOdds;
      for (const tree of trees) {
        score += lr * predictTree(tree, x);
      }
      return Math.max(0.05, Math.min(0.95, sigmoid(score)));
    },
  };
}

// ---------------------------------------------------------------------------
// Clean-Room Level 3: sktime-Adapted Ridge-Stabilized AR(3) + Volatility Momentum
// ---------------------------------------------------------------------------

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    const tmp = M[col];
    M[col] = M[pivot];
    M[pivot] = tmp;
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-10) continue;
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => (Number.isFinite(row[n]) ? row[n] : 0));
}

function fitArMomentumForecaster(
  trainX: number[][],
  trainForwardRet: number[],
  ridgeLambda = 0.5
): { predictReturn: (lags: number[]) => number; residStd: number } {
  // Expects 4-dim input: [1, ret_1bar, ret_3bar, ret_5bar]
  const p = 4;
  const XtX: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty: number[] = new Array<number>(p).fill(0);

  for (let i = 0; i < trainX.length; i++) {
    const row = [1, trainX[i][0] ?? 0, trainX[i][1] ?? 0, trainX[i][2] ?? 0];
    const y = trainForwardRet[i] ?? 0;
    for (let a = 0; a < p; a++) {
      Xty[a] += row[a] * y;
      for (let b = 0; b < p; b++) {
        XtX[a][b] += row[a] * row[b];
      }
    }
  }
  for (let a = 1; a < p; a++) XtX[a][a] += ridgeLambda;
  XtX[0][0] += 1e-4;

  const beta = trainX.length >= 8 ? solveLinearSystem(XtX, Xty) : [0, 0, 0, 0];
  let sqErr = 0;
  for (let i = 0; i < trainX.length; i++) {
    const pred = beta[0] + beta[1] * (trainX[i][0] ?? 0) + beta[2] * (trainX[i][1] ?? 0) + beta[3] * (trainX[i][2] ?? 0);
    sqErr += (trainForwardRet[i] - pred) ** 2;
  }
  const residStd = Math.max(0.15, Math.sqrt(sqErr / Math.max(1, trainX.length)));

  return {
    predictReturn: (lags: number[]) =>
      beta[0] + beta[1] * (lags[0] ?? 0) + beta[2] * (lags[1] ?? 0) + beta[3] * (lags[2] ?? 0),
    residStd,
  };
}

// ---------------------------------------------------------------------------
// Clean-Room Level 4: River-Adapted Prequential L2-SGD + ADWIN Drift Detector
// ---------------------------------------------------------------------------

/**
 * Clean-room ADWIN-style adaptive two-window Hoeffding bound drift detector
 * adapted from River (`river.drift.ADWIN`) for streaming prediction error monitoring.
 */
export class AdwinDriftDetector {
  private window: number[] = [];
  private readonly delta: number;
  private readonly maxWindow: number;
  private readonly minWindow: number;

  constructor(options: { delta?: number; maxWindow?: number; minWindow?: number } = {}) {
    this.delta = options.delta ?? 0.05;
    this.maxWindow = options.maxWindow ?? 120;
    this.minWindow = options.minWindow ?? 12;
  }

  update(errorValue: number): {
    driftDetected: boolean;
    olderMean: number;
    recentMean: number;
    meanShift: number;
    epsCut: number;
  } {
    this.window.push(errorValue);
    if (this.window.length > this.maxWindow) {
      this.window.shift();
    }
    const n = this.window.length;
    if (n < this.minWindow * 2) {
      return { driftDetected: false, olderMean: 0, recentMean: 0, meanShift: 0, epsCut: 1 };
    }

    // Evaluate split points separating older subwindow W0 and recent subwindow W1
    let bestDrift = false;
    let bestOlder = 0;
    let bestRecent = 0;
    let bestShift = 0;
    let bestEps = 1;

    for (let split = this.minWindow; split <= n - this.minWindow; split += 2) {
      const n0 = split;
      const n1 = n - split;
      let sum0 = 0;
      let sum1 = 0;
      for (let i = 0; i < split; i++) sum0 += this.window[i];
      for (let i = split; i < n; i++) sum1 += this.window[i];
      const m0 = sum0 / n0;
      const m1 = sum1 / n1;
      const diff = Math.abs(m1 - m0);
      // Harmonic mean m = 1 / (1/n0 + 1/n1) -> Hoeffding bound eps = sqrt((1/(2m)) * ln(4*n/delta))
      const harmonic = 1 / (1 / n0 + 1 / n1);
      const eps = Math.sqrt((1 / (2 * harmonic)) * Math.log((4 * n) / this.delta));

      if (diff >= eps && diff > bestShift) {
        bestDrift = true;
        bestOlder = m0;
        bestRecent = m1;
        bestShift = diff;
        bestEps = eps;
      }
    }

    if (bestDrift) {
      // Drop older portion of window after drift detection (core ADWIN shrink step)
      this.window = this.window.slice(Math.floor(this.window.length / 2));
    }

    return {
      driftDetected: bestDrift,
      olderMean: r4(bestOlder),
      recentMean: r4(bestRecent),
      meanShift: r4(bestShift),
      epsCut: r4(bestEps),
    };
  }
}

// ---------------------------------------------------------------------------
// Benchmark Candidate Assembly & Evaluation
// ---------------------------------------------------------------------------

interface CandidateExample {
  symbol: string;
  barIndex: number;
  timestampMs: number;
  split: "TRAIN" | "VALIDATION" | "TEST";
  featureRow: CausalFeatureRowV2;
  /** Realized directional return over next 6 bars (%) */
  forwardReturnPct: number;
  /** Binary label: 1 if forward return > 0, else 0 */
  upLabel: number;
  /** Pre-simulated BUY trade outcome (exact Groww costs, SL-first, next-bar open) */
  buySim: ReturnType<typeof simulateNextCandleTrade>;
  /** Pre-simulated SHORT trade outcome */
  shortSim: ReturnType<typeof simulateNextCandleTrade>;
  /** Last closed candle bullish? (for Persistence baseline) */
  lastCandleUp: boolean;
  /** EMA9 > EMA20? (for EMA Trend baseline) */
  emaTrendDirection: "BUY" | "SHORT" | null;
  /** Rule engine signal if any */
  ruleEngineDirection: "BUY" | "SHORT" | null;
  ruleEngineProbWin: number;
}

interface EvaluatedTradeRow {
  direction: "BUY" | "SHORT";
  predictedProbWin: number;
  actualWin: boolean;
  outcome: "WIN_T1" | "SL_HIT" | "GAP_THROUGH_SL" | "EXPIRED";
  grossPnlInr: number;
  costsInr: number;
  netPnlInr: number;
  actualDirectionMatch: boolean;
}

function computeClassificationScores(trades: EvaluatedTradeRow[]): {
  directionalAccuracyPct: number;
  precisionPct: number;
  recallPct: number;
  f1Score: number;
} {
  if (trades.length === 0) {
    return { directionalAccuracyPct: 0, precisionPct: 0, recallPct: 0, f1Score: 0 };
  }
  const dirCorrect = trades.filter((t) => t.actualDirectionMatch).length;
  const tp = trades.filter((t) => t.direction === "BUY" && t.actualWin).length;
  const fp = trades.filter((t) => t.direction === "BUY" && !t.actualWin).length;
  const fn = trades.filter((t) => t.direction === "SHORT" && !t.actualWin).length;

  const precision = tp + fp > 0 ? tp / (tp + fp) : dirCorrect / trades.length;
  const recall = tp + fn > 0 ? tp / (tp + fn) : dirCorrect / trades.length;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    directionalAccuracyPct: r2((dirCorrect / trades.length) * 100),
    precisionPct: r2(precision * 100),
    recallPct: r2(recall * 100),
    f1Score: r4(f1),
  };
}

function selectThresholdOnValidation(
  valExamples: CandidateExample[],
  predictUpProb: (ex: CandidateExample) => number
): number {
  const candidates = [0.52, 0.55, 0.58, 0.62, 0.66];
  let bestThr = 0.55;
  let bestNet = -Infinity;

  for (const thr of candidates) {
    let net = 0;
    let count = 0;
    for (const ex of valExamples) {
      const pUp = predictUpProb(ex);
      if (pUp >= thr && ex.buySim) {
        net += ex.buySim.netPnlInr;
        count++;
      } else if (1 - pUp >= thr && ex.shortSim) {
        net += ex.shortSim.netPnlInr;
        count++;
      }
    }
    if (count >= 3 && net > bestNet) {
      bestNet = net;
      bestThr = thr;
    }
  }
  return bestThr;
}

/**
 * Runs the complete Phase 5 + Phase 6 Multi-Tier Quantitative ML Benchmark on real OHLCV series.
 */
export function runMultiTierMlBenchmark(params: {
  series: Array<{ symbol: string; candles: OHLCVCandle[] }>;
  timeframe?: "1m" | "5m" | "15m" | "1d";
  riskConfig?: RiskConfig;
  maxHoldingBars?: number;
  barStride?: number;
}): MultiTierMlBenchmarkReport {
  const timeframe = params.timeframe ?? "5m";
  const riskConfig = params.riskConfig ?? DEFAULT_RISK_CONFIG;
  const maxHoldingBars = params.maxHoldingBars ?? 6;
  const stride = Math.max(1, params.barStride ?? 2);

  const examples: CandidateExample[] = [];
  const neutralContext: MarketContextSnapshot = {
    niftyChangePct: 0,
    bankNiftyChangePct: 0,
    vixLevel: 14.5,
    breadthAdvancers: 1000,
    breadthDecliners: 1000,
    regime: "unknown",
  };

  for (const { symbol, candles } of params.series) {
    if (candles.length < 48) continue;
    const startIdx = 30;
    const usableEnd = candles.length - maxHoldingBars - 2;
    if (usableEnd <= startIdx + 9) continue;

    const span = usableEnd - startIdx;
    const trainEndIdx = startIdx + Math.floor(span * 0.5);
    const valEndIdx = startIdx + Math.floor(span * 0.7);

    for (let i = startIdx; i <= usableEnd; i += stride) {
      const split: "TRAIN" | "VALIDATION" | "TEST" =
        i <= trainEndIdx ? "TRAIN" : i <= valEndIdx ? "VALIDATION" : "TEST";

      const featureRow = extractCausalFeatureRowV2({
        symbol,
        candles,
        signalBarIndex: i,
        includeCandlestickPatterns: true,
      });
      if (!featureRow) continue;

      const slice = candles.slice(0, i + 1);
      const closes = slice.map((c) => c.close);
      const curr = slice[slice.length - 1];
      const atr = calculateTrueATR(slice, 14) ?? Math.max(0.05, curr.close * 0.008);
      const nextOpen = candles[i + 1]?.open ?? curr.close;

      const buySl = r2(nextOpen - atr * 1.15);
      const buyT1 = r2(nextOpen + atr * 2.0);
      const shortSl = r2(nextOpen + atr * 1.15);
      const shortT1 = r2(nextOpen - atr * 2.0);

      const buySim = simulateNextCandleTrade({
        candles,
        signalBarIndex: i,
        direction: "BUY",
        stopLoss: buySl,
        target1: buyT1,
        maxHoldingBars,
        riskConfig,
      });
      const shortSim = simulateNextCandleTrade({
        candles,
        signalBarIndex: i,
        direction: "SHORT",
        stopLoss: shortSl,
        target1: shortT1,
        maxHoldingBars,
        riskConfig,
      });

      const futureBar = candles[Math.min(candles.length - 1, i + maxHoldingBars)];
      const forwardReturnPct =
        nextOpen > 0 ? ((futureBar.close - nextOpen) / nextOpen) * 100 : 0;

      const ema9 = calculateEMA(closes, 9);
      const ema20 = calculateEMA(closes, 20);
      const emaTrendDirection: "BUY" | "SHORT" | null =
        ema9 !== null && ema20 !== null ? (ema9 > ema20 ? "BUY" : ema9 < ema20 ? "SHORT" : null) : null;

      // Evaluate current deterministic rule engine strictly causally on slice
      let ruleEngineDirection: "BUY" | "SHORT" | null = null;
      let ruleEngineProbWin = 0.5;
      const { features: intradayFeat } = extractIntradayFeatures({
        symbol,
        name: symbol,
        sector: "NSE",
        candles: slice,
        isStale: false,
        isDelayed: false,
      });
      const ruleCandidates = evaluateStrategiesForSymbol(slice, intradayFeat, neutralContext).filter(
        (c) => !c.isInvalidated && (c.stage === "ACTIVE" || c.stage === "TRIGGERED" || c.stage === "EARLY")
      );
      const bestRule = ruleCandidates[0];
      if (bestRule) {
        ruleEngineDirection = bestRule.direction;
        const baseWin = bestRule.stage === "TRIGGERED" || bestRule.stage === "ACTIVE" ? 0.58 : 0.52;
        ruleEngineProbWin = Math.max(
          0.05,
          Math.min(0.95, baseWin + Math.min(0.08, (bestRule.evidence.length - bestRule.opposing.length) * 0.02))
        );
      }

      examples.push({
        symbol,
        barIndex: i,
        timestampMs: curr.timestamp,
        split,
        featureRow,
        forwardReturnPct: r4(forwardReturnPct),
        upLabel: forwardReturnPct > 0 ? 1 : 0,
        buySim,
        shortSim,
        lastCandleUp: curr.close >= curr.open,
        emaTrendDirection,
        ruleEngineDirection,
        ruleEngineProbWin,
      });
    }
  }

  // Strictly sort globally by timestamp inside each split for causal fidelity
  const trainEx = examples.filter((e) => e.split === "TRAIN").sort((a, b) => a.timestampMs - b.timestampMs);
  const valEx = examples.filter((e) => e.split === "VALIDATION").sort((a, b) => a.timestampMs - b.timestampMs);
  const testEx = examples.filter((e) => e.split === "TEST").sort((a, b) => a.timestampMs - b.timestampMs);

  const trainX = trainEx.map((e) => e.featureRow.vector);
  const trainY = trainEx.map((e) => e.upLabel);
  const trainFwdRet = trainEx.map((e) => e.forwardReturnPct);

  // Train Level 1, 2, 3 models strictly on TRAIN
  const logReg = fitL2LogisticRegression(trainX, trainY, { learningRate: 0.08, l2Lambda: 0.2, epochs: 180 });
  const rfModel = fitRandomForestClassifier(trainX, trainY, { numTrees: 11, maxDepth: 3, seed: 20260601 });
  const gbdtModel = fitGradientBoostingClassifier(trainX, trainY, { numStages: 12, learningRate: 0.15, maxDepth: 2, seed: 20260602 });
  const arModel = fitArMomentumForecaster(
    trainEx.map((e) => [
      e.featureRow.values.ret_1bar_pct ?? 0,
      e.featureRow.values.ret_3bar_pct ?? 0,
      e.featureRow.values.ret_5bar_pct ?? 0,
    ]),
    trainFwdRet
  );

  // Calibrate probability thresholds strictly on VALIDATION
  const logRegThr = selectThresholdOnValidation(valEx, (e) => logReg.predictProba(e.featureRow.vector));
  const rfThr = selectThresholdOnValidation(valEx, (e) => rfModel.predictProba(e.featureRow.vector));
  const gbdtThr = selectThresholdOnValidation(valEx, (e) => gbdtModel.predictProba(e.featureRow.vector));
  const arPredictUpProb = (e: CandidateExample) => {
    const predRet = arModel.predictReturn([
      e.featureRow.values.ret_1bar_pct ?? 0,
      e.featureRow.values.ret_3bar_pct ?? 0,
      e.featureRow.values.ret_5bar_pct ?? 0,
    ]);
    return sigmoid((predRet / arModel.residStd) * 1.4);
  };
  const arThr = selectThresholdOnValidation(valEx, arPredictUpProb);

  // Majority direction observed in TRAIN
  const trainUpCount = trainY.filter((y) => y === 1).length;
  const majorityDir: "BUY" | "SHORT" = trainUpCount >= trainY.length / 2 ? "BUY" : "SHORT";
  const majorityPrior = trainY.length > 0 ? Math.max(trainUpCount, trainY.length - trainUpCount) / trainY.length : 0.5;

  const evalDirectionalModel = (
    modelId: BenchmarkModelId,
    label: string,
    tier: BenchmarkTier,
    selectedThreshold: number | null,
    decide: (ex: CandidateExample) => { direction: "BUY" | "SHORT" | null; pUp: number }
  ): BenchmarkModelResult => {
    const tradeRows: EvaluatedTradeRow[] = [];
    let lastPUp = 0.5;

    for (const ex of testEx) {
      const { direction, pUp } = decide(ex);
      lastPUp = pUp;
      if (!direction) continue;
      const sim = direction === "BUY" ? ex.buySim : ex.shortSim;
      if (!sim) continue;
      const predWin = direction === "BUY" ? pUp : 1 - pUp;
      const dirMatch = direction === "BUY" ? ex.forwardReturnPct > 0 : ex.forwardReturnPct < 0;
      tradeRows.push({
        direction,
        predictedProbWin: Math.max(0.05, Math.min(0.95, predWin)),
        actualWin: sim.actualWin,
        outcome: sim.outcome,
        grossPnlInr: sim.grossPnlInr,
        costsInr: sim.costsInr,
        netPnlInr: sim.netPnlInr,
        actualDirectionMatch: dirMatch,
      });
    }

    const metrics = computeWalkForwardMetricBlock({
      key: modelId,
      label,
      trades: tradeRows,
      autoDisableThresholdMinSamples: 5,
    });
    const cls = computeClassificationScores(tradeRows);
    const sideProb = Math.max(0.1, 1 - Math.abs(lastPUp - 0.5) * 1.6);
    const latestThreeClassProbs = normalizeThreeClassProbs(lastPUp * (1 - sideProb * 0.5), (1 - lastPUp) * (1 - sideProb * 0.5), sideProb * 0.5);

    return {
      modelId,
      label,
      tier,
      promotionStatus: tier === "BASELINE" ? "BASELINE" : "CHALLENGER_NOT_PROMOTED",
      productionEligible: tier === "BASELINE" && modelId === "CURRENT_RULE_ENGINE",
      selectedThreshold,
      directionalAccuracyPct: cls.directionalAccuracyPct,
      precisionPct: cls.precisionPct,
      recallPct: cls.recallPct,
      f1Score: cls.f1Score,
      latestThreeClassProbs,
      metrics,
      beatsAllBaselinesAfterCosts: false,
      comparisonNote: "",
    };
  };

  // --- Evaluate 5 Baselines ---
  const randomRng = createSeededRng(20261129);
  const mNaive = evalDirectionalModel("NAIVE_MAJORITY", "Baseline 1: Naive Majority Class", "BASELINE", null, () => ({
    direction: majorityDir,
    pUp: majorityDir === "BUY" ? majorityPrior : 1 - majorityPrior,
  }));

  const mRandom = evalDirectionalModel("RANDOM_SEEDED", "Baseline 2: Deterministic Random (50/50)", "BASELINE", null, () => {
    const dir = randomRng() >= 0.5 ? "BUY" : "SHORT";
    return { direction: dir, pUp: 0.5 };
  });

  const mPersistence = evalDirectionalModel("BASELINE_PERSISTENCE", "Baseline 3: Persistence (Last Bar)", "BASELINE", null, (ex) => ({
    direction: ex.lastCandleUp ? "BUY" : "SHORT",
    pUp: ex.lastCandleUp ? 0.54 : 0.46,
  }));

  const mEma = evalDirectionalModel("BASELINE_EMA_TREND", "Baseline 4: EMA(9/20) Trend", "BASELINE", null, (ex) => ({
    direction: ex.emaTrendDirection,
    pUp: ex.emaTrendDirection === "BUY" ? 0.56 : ex.emaTrendDirection === "SHORT" ? 0.44 : 0.5,
  }));

  const mRules = evalDirectionalModel("CURRENT_RULE_ENGINE", "Baseline 5: Current Rule Engine (7 Strategies)", "BASELINE", null, (ex) => ({
    direction: ex.ruleEngineDirection,
    pUp:
      ex.ruleEngineDirection === "BUY"
        ? ex.ruleEngineProbWin
        : ex.ruleEngineDirection === "SHORT"
          ? 1 - ex.ruleEngineProbWin
          : 0.5,
  }));

  // --- Evaluate Level 1, 2, 3 Challengers ---
  const mLogReg = evalDirectionalModel("LOGISTIC_REGRESSION_L2", "Level 1: L2 Logistic Regression (36 Causal Features)", "LEVEL_1_LINEAR", logRegThr, (ex) => {
    const pUp = logReg.predictProba(ex.featureRow.vector);
    const direction = pUp >= logRegThr ? "BUY" : 1 - pUp >= logRegThr ? "SHORT" : null;
    return { direction, pUp };
  });

  const mRf = evalDirectionalModel("RANDOM_FOREST", "Level 2: Random Forest Ensemble (11 Trees)", "LEVEL_2_TREE_ENSEMBLE", rfThr, (ex) => {
    const pUp = rfModel.predictProba(ex.featureRow.vector);
    const direction = pUp >= rfThr ? "BUY" : 1 - pUp >= rfThr ? "SHORT" : null;
    return { direction, pUp };
  });

  const mGbdt = evalDirectionalModel("GRADIENT_BOOSTING", "Level 2: Gradient Boosted Trees (12 Stages)", "LEVEL_2_TREE_ENSEMBLE", gbdtThr, (ex) => {
    const pUp = gbdtModel.predictProba(ex.featureRow.vector);
    const direction = pUp >= gbdtThr ? "BUY" : 1 - pUp >= gbdtThr ? "SHORT" : null;
    return { direction, pUp };
  });

  const mAr = evalDirectionalModel("TS_AR_MOMENTUM", "Level 3: AR(3) + Volatility Momentum (sktime-adapted)", "LEVEL_3_TIME_SERIES", arThr, (ex) => {
    const pUp = arPredictUpProb(ex);
    const direction = pUp >= arThr ? "BUY" : 1 - pUp >= arThr ? "SHORT" : null;
    return { direction, pUp };
  });

  // --- Evaluate Level 4: River-adapted Prequential Online L2-SGD + ADWIN Drift Detector (SHADOW ONLY) ---
  const d = FEATURE_REGISTRY_V2.length;
  const onlineW = new Array<number>(d).fill(0);
  let onlineBias = 0;
  let onlineLr = 0.03;
  const adwin = new AdwinDriftDetector({ delta: 0.05, maxWindow: 90, minWindow: 10 });
  const driftEvents: AdwinDriftEvent[] = [];
  const onlineTrades: EvaluatedTradeRow[] = [];
  let onlineCorrect = 0;
  let onlineBrierSum = 0;
  let lastOnlinePUp = 0.5;

  // Warm-start online learner strictly on TRAIN + VALIDATION before TEST prequential evaluation
  const warmOnline = [...trainEx, ...valEx];
  for (const ex of warmOnline) {
    const x = ex.featureRow.vector;
    let z = onlineBias;
    for (let j = 0; j < d; j++) z += onlineW[j] * (x[j] ?? 0);
    const p = sigmoid(z);
    const err = p - ex.upLabel;
    for (let j = 0; j < d; j++) {
      onlineW[j] -= onlineLr * (err * (x[j] ?? 0) + 0.01 * onlineW[j]);
    }
    onlineBias -= onlineLr * err;
  }

  for (let idx = 0; idx < testEx.length; idx++) {
    const ex = testEx[idx];
    const x = ex.featureRow.vector;
    // 1. TEST FIRST (prequential — zero look-ahead)
    let z = onlineBias;
    for (let j = 0; j < d; j++) z += onlineW[j] * (x[j] ?? 0);
    const pUp = Math.max(0.05, Math.min(0.95, sigmoid(z)));
    lastOnlinePUp = pUp;

    const predDir: "BUY" | "SHORT" | null = pUp >= 0.55 ? "BUY" : 1 - pUp >= 0.55 ? "SHORT" : null;
    const isDirRight = (pUp >= 0.5 ? 1 : 0) === ex.upLabel;
    if (isDirRight) onlineCorrect++;
    onlineBrierSum += (pUp - ex.upLabel) ** 2;

    if (predDir) {
      const sim = predDir === "BUY" ? ex.buySim : ex.shortSim;
      if (sim) {
        onlineTrades.push({
          direction: predDir,
          predictedProbWin: predDir === "BUY" ? pUp : 1 - pUp,
          actualWin: sim.actualWin,
          outcome: sim.outcome,
          grossPnlInr: sim.grossPnlInr,
          costsInr: sim.costsInr,
          netPnlInr: sim.netPnlInr,
          actualDirectionMatch: predDir === "BUY" ? ex.forwardReturnPct > 0 : ex.forwardReturnPct < 0,
        });
      }
    }

    // 2. MONITOR DRIFT via ADWIN on 0/1 error stream
    const drift = adwin.update(isDirRight ? 0 : 1);
    if (drift.driftDetected) {
      driftEvents.push({
        stepIndex: idx,
        timestampIso: new Date(ex.timestampMs).toISOString(),
        olderErrorMean: drift.olderMean,
        recentErrorMean: drift.recentMean,
        meanShift: drift.meanShift,
        thresholdEps: drift.epsCut,
      });
      // Controlled adaptive step-size bump on concept drift (shadow-only)
      onlineLr = 0.06;
    } else {
      onlineLr = Math.max(0.02, onlineLr * 0.995);
    }

    // 3. THEN TRAIN incrementally after outcome is realized
    const err = pUp - ex.upLabel;
    for (let j = 0; j < d; j++) {
      onlineW[j] -= onlineLr * (err * (x[j] ?? 0) + 0.01 * onlineW[j]);
    }
    onlineBias -= onlineLr * err;
  }

  const onlineMetrics = computeWalkForwardMetricBlock({
    key: "ONLINE_RIVER_ADWIN",
    label: "Level 4: River-adapted Online L2-SGD + ADWIN (Shadow Only)",
    trades: onlineTrades,
    autoDisableThresholdMinSamples: 5,
  });
  const onlineCls = computeClassificationScores(onlineTrades);
  const mOnline: BenchmarkModelResult = {
    modelId: "ONLINE_RIVER_ADWIN",
    label: "Level 4: River-adapted Online L2-SGD + ADWIN (Shadow Only)",
    tier: "LEVEL_4_ONLINE_RIVER_SHADOW",
    promotionStatus: "RESEARCH_SHADOW_ONLY",
    productionEligible: false,
    selectedThreshold: 0.55,
    directionalAccuracyPct: onlineCls.directionalAccuracyPct,
    precisionPct: onlineCls.precisionPct,
    recallPct: onlineCls.recallPct,
    f1Score: onlineCls.f1Score,
    latestThreeClassProbs: normalizeThreeClassProbs(lastOnlinePUp * 0.7, (1 - lastOnlinePUp) * 0.7, 0.3),
    metrics: onlineMetrics,
    beatsAllBaselinesAfterCosts: false,
    comparisonNote: "SHADOW ONLY: Online learner never auto-updates production signals; used strictly for drift research.",
  };

  // --- Compare Challengers against ALL 5 Baselines ---
  const baselines = [mNaive, mRandom, mPersistence, mEma, mRules];
  const validBaselines = baselines.filter((b) => b.metrics.sampleSize > 0);
  const bestBaseline =
    validBaselines.length > 0
      ? [...validBaselines].sort((a, b) => b.metrics.expectancyInr - a.metrics.expectancyInr)[0]
      : mRules;

  const bestBaselineExp = bestBaseline.metrics.expectancyInr;

  const challengers = [mLogReg, mRf, mGbdt, mAr, mOnline];
  let anyMlBeats = false;

  for (const b of baselines) {
    b.comparisonNote =
      b.metrics.sampleSize === 0
        ? "UNBACKTESTED: 0 out-of-sample test trades passed Groww ₹2,500 / ₹50 risk caps."
        : `Baseline out-of-sample expectancy ₹${b.metrics.expectancyInr.toFixed(2)}/trade (N=${b.metrics.sampleSize}).`;
  }

  for (const c of challengers) {
    if (c.modelId === "ONLINE_RIVER_ADWIN") continue;
    const sufficientN = c.metrics.sampleSize >= 30;
    const positiveExp = c.metrics.expectancyInr > 0;
    const beatsExp = c.metrics.expectancyInr > bestBaselineExp;
    const beatsAll = sufficientN && positiveExp && beatsExp;
    c.beatsAllBaselinesAfterCosts = beatsAll;
    if (beatsAll) {
      c.promotionStatus = "CHALLENGER_CANDIDATE";
      c.productionEligible = false; // Still requires human/Phase-14 production gate!
      anyMlBeats = true;
      c.comparisonNote = `CHALLENGER CANDIDATE (not auto-promoted): Beat best baseline (${bestBaseline.modelId} ₹${bestBaselineExp.toFixed(2)}) with ₹${c.metrics.expectancyInr.toFixed(2)}/trade across N=${c.metrics.sampleSize}.`;
    } else {
      c.promotionStatus = "CHALLENGER_NOT_PROMOTED";
      c.productionEligible = false;
      const reasons: string[] = [];
      if (!sufficientN) reasons.push(`sample N=${c.metrics.sampleSize} < 30`);
      if (!positiveExp) reasons.push(`net expectancy ₹${c.metrics.expectancyInr.toFixed(2)} <= 0 after Groww costs`);
      if (!beatsExp) reasons.push(`did not beat best baseline (${bestBaseline.modelId}: ₹${bestBaselineExp.toFixed(2)})`);
      c.comparisonNote = `NOT PROMOTED: ${reasons.join("; ")}.`;
    }
  }

  // --- Phase 5 Feature Quality, Collinearity, Importance & 6-Group Ablation ---
  const allRows = examples.map((e) => e.featureRow);
  const avgCompletenessPct =
    allRows.length > 0
      ? r2((allRows.reduce((s, r) => s + r.completenessRatio, 0) / allRows.length) * 100)
      : 0;

  const redundantPairs = detectRedundantFeatures(trainEx.map((e) => e.featureRow), 0.92).slice(0, 12);
  const topImportantFeatures = computeUnivariateFeatureImportance(
    trainEx.map((e) => e.featureRow),
    trainY
  ).slice(0, 12);

  // 6-Group Leave-One-Group-Out Ablation on VALIDATION split (higher = better: negative log-loss)
  const valXFull = valEx.map((e) => e.featureRow.vector);
  const valY = valEx.map((e) => e.upLabel);
  const ablationStudy =
    trainX.length >= 12 && valXFull.length >= 6
      ? runFeatureAblationStudy(
          trainEx.map((e) => e.featureRow),
          (includedIndices) => {
            const subTrainX = trainX.map((row) => includedIndices.map((idx) => row[idx] ?? 0));
            const subModel = fitL2LogisticRegression(subTrainX, trainY, {
              learningRate: 0.08,
              l2Lambda: 0.2,
              epochs: 120,
            });
            let lossSum = 0;
            for (let i = 0; i < valXFull.length; i++) {
              const subRow = includedIndices.map((idx) => valXFull[i][idx] ?? 0);
              const p = Math.max(0.01, Math.min(0.99, subModel.predictProba(subRow)));
              const y = valY[i];
              lossSum += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
            }
            return -(lossSum / valXFull.length);
          }
        )
      : [];

  return {
    runId: `mlbench-${Date.now()}`,
    generatedAt: new Date().toISOString(),
    featurePipelineVersion: FEATURE_PIPELINE_VERSION,
    timeframe,
    symbols: params.series.map((s) => s.symbol),
    splitPolicy: "CHRONOLOGICAL_50_20_30_ZERO_SHUFFLE",
    sampleCounts: {
      trainCandidates: trainEx.length,
      validationCandidates: valEx.length,
      testCandidates: testEx.length,
      totalFeatures: FEATURE_REGISTRY_V2.length,
    },
    models: [...baselines, mLogReg, mRf, mGbdt, mAr, mOnline],
    bestBaselineModelId: bestBaseline.modelId,
    bestBaselineExpectancyInr: bestBaselineExp,
    anyMlBeatsAllBaselines: anyMlBeats,
    promotionSummary: anyMlBeats
      ? `One or more ML challengers beat all 5 baselines out-of-sample after Groww costs (N>=30), flagged CHALLENGER_CANDIDATE pending Phase 14 approval (never auto-promoted).`
      : `NO ML MODEL PROMOTED: No challenger beat all 5 baselines out-of-sample with N>=30 and positive net expectancy after Groww costs. Production remains on validated rules.`,
    featureQuality: {
      averageCompletenessPct: avgCompletenessPct,
      redundantPairs,
      topImportantFeatures,
      ablationStudy,
    },
    riverOnlineShadow: {
      algorithm: "River-adapted Prequential L2-SGD + ADWIN Drift Detector",
      shadowOnly: true,
      evaluatedSamples: testEx.length,
      prequentialAccuracyPct: testEx.length > 0 ? r2((onlineCorrect / testEx.length) * 100) : 0,
      prequentialBrierScore: testEx.length > 0 ? r4(onlineBrierSum / testEx.length) : null,
      driftDetectedCount: driftEvents.length,
      driftEvents,
    },
    honestyNotice:
      "All metrics computed strictly out-of-sample on chronological splits after Groww brokerage, statutory taxes, and slippage. Small samples (N<30) are labeled EXPERIMENTAL/UNBACKTESTED and never promoted.",
  };
}
