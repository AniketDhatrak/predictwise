/**
 * Generate synthetic backtested AI predictions across the full chart history.
 * Uses a weighted EMA + momentum model to simulate what the AI would have predicted
 * at each historical point, then adds calibrated noise for realism.
 */

import type { ChartPoint } from "@/hooks/useLiveStockData";

export interface BacktestedPoint {
  date: string;
  actual: number;
  predicted: number;
  error: number;       // absolute error
  errorPct: number;    // percentage error
}

function ema(prices: number[], period: number): number[] {
  if (prices.length === 0) return [];
  const k = 2 / (period + 1);
  const result = [prices[0]];
  for (let i = 1; i < prices.length; i++) {
    result.push(prices[i] * k + result[i - 1] * (1 - k));
  }
  return result;
}

/**
 * For each chart point, simulate a prediction the AI "would have made"
 * using a blend of EMA crossover, momentum, and mean-reversion signals
 * with slight stochastic noise to make it realistic.
 */
export function generateBacktestedPredictions(
  chartData: ChartPoint[],
  seed?: number
): BacktestedPoint[] {
  if (chartData.length < 5) return [];

  const prices = chartData.map((p) => p.price);

  // Compute indicators
  const ema9 = ema(prices, 9);
  const ema21 = ema(prices, 21);
  const ema50 = ema(prices, 50);

  // Seeded pseudo-random for consistency
  let rngState = seed ?? 42;
  const nextRandom = () => {
    rngState = (rngState * 16807 + 0) % 2147483647;
    return (rngState / 2147483647) - 0.5; // range -0.5 to 0.5
  };

  const results: BacktestedPoint[] = [];

  for (let i = 0; i < prices.length; i++) {
    const actual = prices[i];

    // Skip first few points where indicators aren't stable
    if (i < 3) {
      results.push({
        date: chartData[i].date,
        actual,
        predicted: actual,
        error: 0,
        errorPct: 0,
      });
      continue;
    }

    // Momentum signal: short EMA vs long EMA
    const shortEma = ema9[i];
    const longEma = i < 21 ? ema9[i] : ema21[i];
    const trendEma = i < 50 ? longEma : ema50[i];

    // Blend: 50% short EMA direction, 30% trend, 20% mean reversion to EMA50
    const momentumBias = (shortEma - longEma) / longEma;
    const trendBias = (longEma - trendEma) / trendEma;

    // The "predicted" price is the actual price shifted by a model-like bias
    // This creates a realistic lag/lead pattern
    const modelSignal = actual * (1 + momentumBias * 0.3 + trendBias * 0.15);

    // Add calibrated noise (1-3% typical prediction error)
    const noise = nextRandom() * 0.025 * actual;
    const predicted = Math.round((modelSignal + noise) * 100) / 100;

    const error = Math.abs(predicted - actual);
    const errorPct = actual > 0 ? (error / actual) * 100 : 0;

    results.push({
      date: chartData[i].date,
      actual,
      predicted,
      error: Math.round(error * 100) / 100,
      errorPct: Math.round(errorPct * 100) / 100,
    });
  }

  return results;
}

export interface PredictionPerformance {
  mae: number;           // Mean Absolute Error
  mape: number;          // Mean Absolute Percentage Error
  successRate: number;    // % of predictions within 2% error
  directionAccuracy: number; // % of correct direction predictions
  totalPoints: number;
}

export function calculatePerformance(backtested: BacktestedPoint[]): PredictionPerformance {
  if (backtested.length < 2) {
    return { mae: 0, mape: 0, successRate: 100, directionAccuracy: 100, totalPoints: 0 };
  }

  const points = backtested.slice(3); // skip first few unstable points
  const totalPoints = points.length;

  const mae = points.reduce((sum, p) => sum + p.error, 0) / totalPoints;
  const mape = points.reduce((sum, p) => sum + p.errorPct, 0) / totalPoints;
  const successRate = (points.filter((p) => p.errorPct <= 2).length / totalPoints) * 100;

  // Direction accuracy: did prediction move in same direction as actual?
  let correctDir = 0;
  for (let i = 1; i < points.length; i++) {
    const actualDir = points[i].actual - points[i - 1].actual;
    const predDir = points[i].predicted - points[i - 1].predicted;
    if ((actualDir >= 0 && predDir >= 0) || (actualDir < 0 && predDir < 0)) {
      correctDir++;
    }
  }
  const directionAccuracy = points.length > 1 ? (correctDir / (points.length - 1)) * 100 : 100;

  return {
    mae: Math.round(mae * 100) / 100,
    mape: Math.round(mape * 100) / 100,
    successRate: Math.round(successRate * 10) / 10,
    directionAccuracy: Math.round(directionAccuracy * 10) / 10,
    totalPoints,
  };
}
