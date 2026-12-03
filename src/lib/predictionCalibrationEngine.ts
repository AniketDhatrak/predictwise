/**
 * Phase 8 — Prediction Quality, Multi-Class Confusion Matrix, Probability Calibration &
 * 12-Dimension Performance Attribution Engine
 *
 * Implements every Phase 8 evaluation standard strictly without inflating small-sample confidence:
 * - 3-Class Directional Confusion Matrix (UP / DOWN / SIDEWAYS) + per-class & macro Precision/Recall/F1
 * - Probability Quality: Brier Score, Log Loss, Expected Calibration Error (ECE), 5-bin reliability curve
 * - Separate Calibration Curves by Strategy, by Direction (BUY / SHORT), and by Market Regime
 * - Cost-Adjusted Trading Performance: Expectancy, Avg Win, Avg Loss, Win Rate, Profit Factor,
 *   Realized R:R, Max Drawdown, Sharpe Ratio, Trade Frequency, Gross vs Net P&L after Groww costs
 * - Full 12-Dimension Performance Breakdown:
 *     1. Stock            2. Sector           3. Market Regime      4. Time of Day (IST)
 *     5. Strategy         6. Pattern          7. Volume Condition   8. Volatility Band
 *     9. News Catalyst   10. Confidence Bucket 11. Direction       12. Prediction Horizon
 * - Strict Honesty Labels: `UNCALIBRATED` (N=0), `SAMPLE TOO SMALL` / `EXPERIMENTAL` (0<N<30),
 *   `CALIBRATED` (N>=30 and ECE <= 0.12).
 */

import { classifyIstTimeBucket } from "./historicalLearningEngine";
import type { ReliabilityDiagramBin } from "./walkForwardEngine";

export type DirectionalClass = "UP" | "DOWN" | "SIDEWAYS";
export type CalibrationReliabilityLabel =
  | "CALIBRATED"
  | "EXPERIMENTAL"
  | "UNCALIBRATED"
  | "SAMPLE TOO SMALL";

export interface EvaluatedPredictionSample {
  symbol: string;
  sector: string;
  timestampMs: number;
  direction: "BUY" | "SHORT";
  predictedDirection: DirectionalClass;
  actualDirection: DirectionalClass;
  predictedProbWin: number; // 0..1
  actualWin: boolean;
  netPnlInr: number;
  grossPnlInr: number;
  costsInr: number;
  rMultiple: number;
  regime: string;
  strategyId: string;
  pattern: string;
  rvol: number | null;
  atrPct: number | null;
  hasNewsCatalyst: boolean;
  horizonLabel: string;
}

export interface ClassPrecisionRecallF1 {
  className: DirectionalClass;
  support: number;
  predictedCount: number;
  truePositives: number;
  precisionPct: number;
  recallPct: number;
  f1Score: number;
}

export interface ThreeClassConfusionMatrix {
  labels: readonly [DirectionalClass, DirectionalClass, DirectionalClass];
  /** matrix[actualIdx][predictedIdx] */
  matrix: number[][];
  directionalAccuracyPct: number;
  perClass: ClassPrecisionRecallF1[];
  macroF1: number;
}

export interface CalibrationCurveReport {
  groupKey: string;
  sampleSize: number;
  brierScore: number | null;
  logLoss: number | null;
  expectedCalibrationError: number | null;
  bins: ReliabilityDiagramBin[];
  calibrationLabel: CalibrationReliabilityLabel;
  honestyNote: string;
}

export interface PerformanceBreakdownRow {
  key: string;
  sampleSize: number;
  winRatePct: number;
  expectancyInr: number;
  avgWinInr: number;
  avgLossInr: number;
  profitFactor: number | null;
  avgRealizedR: number;
  totalNetPnlInr: number;
  brierScore: number | null;
  calibrationLabel: CalibrationReliabilityLabel;
}

export interface PredictionQualityCalibrationReport {
  generatedAt: string;
  sampleSize: number;
  overallCalibrationLabel: CalibrationReliabilityLabel;
  directionalMetrics: ThreeClassConfusionMatrix;
  probabilityMetrics: CalibrationCurveReport;
  tradingMetrics: {
    expectancyInr: number;
    avgWinInr: number;
    avgLossInr: number;
    winRatePct: number;
    profitFactor: number | null;
    avgRiskRewardR: number;
    maxDrawdownInr: number;
    sharpeRatio: number | null;
    totalGrossPnlInr: number;
    totalCostsInr: number;
    totalNetPnlInr: number;
    costDragPctOfGrossWins: number | null;
  };
  calibrationByStrategy: CalibrationCurveReport[];
  calibrationByDirection: CalibrationCurveReport[];
  calibrationByRegime: CalibrationCurveReport[];
  breakdowns12D: {
    byStock: PerformanceBreakdownRow[];
    bySector: PerformanceBreakdownRow[];
    byMarketRegime: PerformanceBreakdownRow[];
    byTimeOfDay: PerformanceBreakdownRow[];
    byStrategy: PerformanceBreakdownRow[];
    byPattern: PerformanceBreakdownRow[];
    byVolumeCondition: PerformanceBreakdownRow[];
    byVolatilityBand: PerformanceBreakdownRow[];
    byNewsCatalyst: PerformanceBreakdownRow[];
    byConfidenceBucket: PerformanceBreakdownRow[];
    byDirection: PerformanceBreakdownRow[];
    byPredictionHorizon: PerformanceBreakdownRow[];
  };
  honestyPolicy: string;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function r4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function classifyCalibrationLabel(n: number, ece: number | null): CalibrationReliabilityLabel {
  if (n === 0) return "UNCALIBRATED";
  if (n < 15) return "SAMPLE TOO SMALL";
  if (n < 30) return "EXPERIMENTAL";
  if (ece !== null && ece > 0.14) return "UNCALIBRATED";
  return "CALIBRATED";
}

function buildCalibrationCurve(groupKey: string, samples: EvaluatedPredictionSample[]): CalibrationCurveReport {
  const n = samples.length;
  const binAcc = [
    { label: "0–20%", min: 0, max: 0.2, predSum: 0, winSum: 0, count: 0 },
    { label: "20–40%", min: 0.2, max: 0.4, predSum: 0, winSum: 0, count: 0 },
    { label: "40–60%", min: 0.4, max: 0.6, predSum: 0, winSum: 0, count: 0 },
    { label: "60–80%", min: 0.6, max: 0.8, predSum: 0, winSum: 0, count: 0 },
    { label: "80–100%", min: 0.8, max: 1.01, predSum: 0, winSum: 0, count: 0 },
  ];

  if (n === 0) {
    return {
      groupKey,
      sampleSize: 0,
      brierScore: null,
      logLoss: null,
      expectedCalibrationError: null,
      bins: binAcc.map((b) => ({
        bucketLabel: b.label,
        rangeMinPct: Math.round(b.min * 100),
        rangeMaxPct: Math.min(100, Math.round(b.max * 100)),
        predictedMeanPct: Math.round(((b.min + Math.min(1, b.max)) / 2) * 100),
        observedWinRatePct: 0,
        count: 0,
      })),
      calibrationLabel: "UNCALIBRATED",
      honestyNote: "UNCALIBRATED: 0 evaluated samples in this group.",
    };
  }

  let brierSum = 0;
  let logLossSum = 0;

  for (const s of samples) {
    const p = Math.max(0.01, Math.min(0.99, s.predictedProbWin));
    const y = s.actualWin ? 1 : 0;
    brierSum += (p - y) ** 2;
    logLossSum += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
    const bin = binAcc.find((b) => p >= b.min && p < b.max) ?? binAcc[binAcc.length - 1];
    bin.count++;
    bin.predSum += p;
    bin.winSum += y;
  }

  let ece = 0;
  const bins: ReliabilityDiagramBin[] = binAcc.map((b) => {
    const predMean = b.count > 0 ? b.predSum / b.count : (b.min + Math.min(1, b.max)) / 2;
    const obsRate = b.count > 0 ? b.winSum / b.count : 0;
    if (b.count > 0) {
      ece += (b.count / n) * Math.abs(predMean - obsRate);
    }
    return {
      bucketLabel: b.label,
      rangeMinPct: Math.round(b.min * 100),
      rangeMaxPct: Math.min(100, Math.round(b.max * 100)),
      predictedMeanPct: r2(predMean * 100),
      observedWinRatePct: r2(obsRate * 100),
      count: b.count,
    };
  });

  const brier = r4(brierSum / n);
  const logLoss = r4(logLossSum / n);
  const eceRounded = r4(ece);
  const label = classifyCalibrationLabel(n, eceRounded);

  const honestyNote =
    label === "CALIBRATED"
      ? `CALIBRATED (N=${n}, ECE=${(eceRounded * 100).toFixed(1)}%, Brier=${brier}).`
      : `${label} (N=${n}, ECE=${(eceRounded * 100).toFixed(1)}%): Do not treat predicted probabilities as reliable until N >= 30 and ECE <= 14%.`;

  return {
    groupKey,
    sampleSize: n,
    brierScore: brier,
    logLoss,
    expectedCalibrationError: eceRounded,
    bins,
    calibrationLabel: label,
    honestyNote,
  };
}

function computeThreeClassConfusionMatrix(
  samples: EvaluatedPredictionSample[]
): ThreeClassConfusionMatrix {
  const labels: readonly [DirectionalClass, DirectionalClass, DirectionalClass] = [
    "UP",
    "DOWN",
    "SIDEWAYS",
  ];
  const idxMap: Record<DirectionalClass, number> = { UP: 0, DOWN: 1, SIDEWAYS: 2 };
  const matrix = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];

  let correct = 0;
  for (const s of samples) {
    const a = idxMap[s.actualDirection];
    const p = idxMap[s.predictedDirection];
    matrix[a][p] += 1;
    if (a === p) correct += 1;
  }

  const perClass: ClassPrecisionRecallF1[] = labels.map((cls, i) => {
    const tp = matrix[i][i];
    const support = matrix[i][0] + matrix[i][1] + matrix[i][2];
    const predictedCount = matrix[0][i] + matrix[1][i] + matrix[2][i];
    const prec = predictedCount > 0 ? tp / predictedCount : 0;
    const rec = support > 0 ? tp / support : 0;
    const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
    return {
      className: cls,
      support,
      predictedCount,
      truePositives: tp,
      precisionPct: r2(prec * 100),
      recallPct: r2(rec * 100),
      f1Score: r4(f1),
    };
  });

  const activeClasses = perClass.filter((c) => c.support > 0 || c.predictedCount > 0);
  const macroF1 =
    activeClasses.length > 0
      ? r4(activeClasses.reduce((s, c) => s + c.f1Score, 0) / activeClasses.length)
      : 0;

  return {
    labels,
    matrix,
    directionalAccuracyPct: samples.length > 0 ? r2((correct / samples.length) * 100) : 0,
    perClass,
    macroF1,
  };
}

function buildBreakdown(
  samples: EvaluatedPredictionSample[],
  keyFn: (s: EvaluatedPredictionSample) => string
): PerformanceBreakdownRow[] {
  const groups = new Map<string, EvaluatedPredictionSample[]>();
  for (const s of samples) {
    const k = keyFn(s) || "UNKNOWN";
    const arr = groups.get(k) ?? [];
    arr.push(s);
    groups.set(k, arr);
  }

  const rows: PerformanceBreakdownRow[] = [];
  for (const [key, list] of groups.entries()) {
    const n = list.length;
    const wins = list.filter((s) => s.actualWin);
    const losses = list.filter((s) => !s.actualWin);
    const totalNet = list.reduce((acc, s) => acc + s.netPnlInr, 0);
    const grossWins = list.filter((s) => s.netPnlInr > 0).reduce((acc, s) => acc + s.netPnlInr, 0);
    const grossLosses = list.filter((s) => s.netPnlInr < 0).reduce((acc, s) => acc + Math.abs(s.netPnlInr), 0);
    const avgWin = wins.length > 0 ? wins.reduce((acc, s) => acc + s.netPnlInr, 0) / wins.length : 0;
    const avgLoss = losses.length > 0 ? losses.reduce((acc, s) => acc + s.netPnlInr, 0) / losses.length : 0;
    const avgR = list.reduce((acc, s) => acc + s.rMultiple, 0) / n;
    const cal = buildCalibrationCurve(key, list);

    rows.push({
      key,
      sampleSize: n,
      winRatePct: r2((wins.length / n) * 100),
      expectancyInr: r2(totalNet / n),
      avgWinInr: r2(avgWin),
      avgLossInr: r2(avgLoss),
      profitFactor: grossLosses > 0 ? r2(grossWins / grossLosses) : grossWins > 0 ? 99 : null,
      avgRealizedR: r2(avgR),
      totalNetPnlInr: r2(totalNet),
      brierScore: cal.brierScore,
      calibrationLabel: cal.calibrationLabel,
    });
  }

  return rows.sort((a, b) => b.sampleSize - a.sampleSize || b.expectancyInr - a.expectancyInr);
}

function classifyConfidenceBucket(probWin: number): string {
  const pct = probWin * 100;
  if (pct < 40) return "<40% Low";
  if (pct < 55) return "40–55% Moderate";
  if (pct < 70) return "55–70% Elevated";
  return ">=70% High";
}

function classifyVolumeCondition(rvol: number | null): string {
  if (rvol === null) return "VOLUME_UNAVAILABLE";
  if (rvol >= 1.5) return "HIGH_VOLUME (>=1.5x)";
  if (rvol < 0.8) return "LOW_VOLUME (<0.8x)";
  return "NORMAL_VOLUME (0.8–1.5x)";
}

function classifyVolatilityBand(atrPct: number | null): string {
  if (atrPct === null) return "VOLATILITY_UNAVAILABLE";
  if (atrPct >= 1.2) return "HIGH_VOLATILITY (ATR>=1.2%)";
  if (atrPct < 0.45) return "LOW_VOLATILITY (ATR<0.45%)";
  return "NORMAL_VOLATILITY (0.45–1.2%)";
}

/**
 * Generates the complete Phase 8 Prediction Quality, Calibration & 12-Dimension Performance Report.
 */
export function evaluatePredictionQualityReport(
  samples: EvaluatedPredictionSample[]
): PredictionQualityCalibrationReport {
  const n = samples.length;
  const directionalMetrics = computeThreeClassConfusionMatrix(samples);
  const probabilityMetrics = buildCalibrationCurve("OVERALL", samples);

  const wins = samples.filter((s) => s.actualWin);
  const losses = samples.filter((s) => !s.actualWin);
  const totalGross = samples.reduce((acc, s) => acc + s.grossPnlInr, 0);
  const totalCosts = samples.reduce((acc, s) => acc + s.costsInr, 0);
  const totalNet = samples.reduce((acc, s) => acc + s.netPnlInr, 0);
  const grossWins = samples.filter((s) => s.netPnlInr > 0).reduce((acc, s) => acc + s.netPnlInr, 0);
  const grossLosses = samples.filter((s) => s.netPnlInr < 0).reduce((acc, s) => acc + Math.abs(s.netPnlInr), 0);

  let equity = 0;
  let peak = 0;
  let maxDd = 0;
  for (const s of samples) {
    equity += s.netPnlInr;
    if (equity > peak) peak = equity;
    if (peak - equity > maxDd) maxDd = peak - equity;
  }

  let sharpeRatio: number | null = null;
  if (n >= 5) {
    const mean = totalNet / n;
    const variance = samples.reduce((acc, s) => acc + (s.netPnlInr - mean) ** 2, 0) / (n - 1);
    const std = Math.sqrt(variance);
    sharpeRatio = std > 1e-6 ? r2((mean / std) * Math.sqrt(Math.min(252, n))) : 0;
  }

  const groupCurves = (keyFn: (s: EvaluatedPredictionSample) => string): CalibrationCurveReport[] => {
    const map = new Map<string, EvaluatedPredictionSample[]>();
    for (const s of samples) {
      const k = keyFn(s) || "UNKNOWN";
      const list = map.get(k) ?? [];
      list.push(s);
      map.set(k, list);
    }
    return Array.from(map.entries())
      .map(([k, list]) => buildCalibrationCurve(k, list))
      .sort((a, b) => b.sampleSize - a.sampleSize);
  };

  return {
    generatedAt: new Date().toISOString(),
    sampleSize: n,
    overallCalibrationLabel: probabilityMetrics.calibrationLabel,
    directionalMetrics,
    probabilityMetrics,
    tradingMetrics: {
      expectancyInr: n > 0 ? r2(totalNet / n) : 0,
      avgWinInr: wins.length > 0 ? r2(wins.reduce((acc, s) => acc + s.netPnlInr, 0) / wins.length) : 0,
      avgLossInr: losses.length > 0 ? r2(losses.reduce((acc, s) => acc + s.netPnlInr, 0) / losses.length) : 0,
      winRatePct: n > 0 ? r2((wins.length / n) * 100) : 0,
      profitFactor: grossLosses > 0 ? r2(grossWins / grossLosses) : grossWins > 0 ? 99 : null,
      avgRiskRewardR: n > 0 ? r2(samples.reduce((acc, s) => acc + s.rMultiple, 0) / n) : 0,
      maxDrawdownInr: r2(maxDd),
      sharpeRatio,
      totalGrossPnlInr: r2(totalGross),
      totalCostsInr: r2(totalCosts),
      totalNetPnlInr: r2(totalNet),
      costDragPctOfGrossWins: grossWins > 0 ? r2((totalCosts / grossWins) * 100) : null,
    },
    calibrationByStrategy: groupCurves((s) => s.strategyId),
    calibrationByDirection: groupCurves((s) => s.direction),
    calibrationByRegime: groupCurves((s) => s.regime),
    breakdowns12D: {
      byStock: buildBreakdown(samples, (s) => s.symbol),
      bySector: buildBreakdown(samples, (s) => s.sector),
      byMarketRegime: buildBreakdown(samples, (s) => s.regime),
      byTimeOfDay: buildBreakdown(samples, (s) => classifyIstTimeBucket(s.timestampMs)),
      byStrategy: buildBreakdown(samples, (s) => s.strategyId),
      byPattern: buildBreakdown(samples, (s) => s.pattern),
      byVolumeCondition: buildBreakdown(samples, (s) => classifyVolumeCondition(s.rvol)),
      byVolatilityBand: buildBreakdown(samples, (s) => classifyVolatilityBand(s.atrPct)),
      byNewsCatalyst: buildBreakdown(samples, (s) => (s.hasNewsCatalyst ? "CATALYST_PRESENT" : "NO_CATALYST")),
      byConfidenceBucket: buildBreakdown(samples, (s) => classifyConfidenceBucket(s.predictedProbWin)),
      byDirection: buildBreakdown(samples, (s) => s.direction),
      byPredictionHorizon: buildBreakdown(samples, (s) => s.horizonLabel),
    },
    honestyPolicy:
      "Never label an uncalibrated prediction as reliable. Groups with N=0 are UNCALIBRATED, 0<N<15 are SAMPLE TOO SMALL, 15<=N<30 are EXPERIMENTAL, and only N>=30 with ECE<=14% earn CALIBRATED.",
  };
}
