import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/apiClient";
import type { StockPick } from "@/types/market";
import type { ChartPoint } from "@/hooks/useLiveStockData";

export interface ModelPrediction {
  predictedPrice: number;
  predicted1W: number;
  predicted1M: number;
  predicted3M: number;
  confidence: number;
}

export interface StockPrediction {
  predictedPrice: number;
  predictedHigh: number;
  predictedLow: number;
  predicted1W: number;
  predicted1M: number;
  predicted3M: number;
  confidence: number;
  signal: "Strong Buy" | "Buy" | "Hold" | "Sell" | "Strong Sell";
  reasoning: string;
  futurePrices: { date: string; price: number }[];
  historicalPredictions: { date: string; price: number }[];
  modelBreakdown?: Record<string, ModelPrediction>;
  ensembleWeights?: Record<string, number>;
  marketRegime?: string;
  keyFactors?: string[];
  riskFactors?: string[];
}

export interface PredictionMetrics {
  avg_mae: number;
  avg_rmse: number;
  avg_mape: number;
  best_model: string;
  worst_model: string;
  total_predictions: number;
}

export interface DailyResult {
  symbol: string;
  predictedPrice: number;
  actualPrice: number;
  accuracy: number;
  error: number;
  date: string;
  signal: string;
  confidence: number;
}

export interface LeaderboardEntry {
  symbol: string;
  accuracy: number;
  predictions: number;
  avgError: number;
}

export interface DashboardData {
  totalPredictions: number;
  evaluatedPredictions: number;
  avgError: number;
  overallAccuracy: number;
  leaderboard: LeaderboardEntry[];
  dailyResults: DailyResult[];
  aiVsMarket: {
    symbol: string;
    predicted: number;
    actual: number;
    accuracy: number;
    date: string;
  } | null;
}

export interface MetricsResponse {
  metrics: PredictionMetrics | null;
  weights: unknown[];
  recentPredictions: unknown[];
  accuracyByPeriod: Record<string, number | null>;
}

async function fetchPrediction(stock: StockPick): Promise<StockPrediction> {
  const resp = await apiFetch(
    `/api/stock/${encodeURIComponent(stock.symbol)}/next-day-forecast`
  );
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || `Forecast failed: ${resp.status}`);
  }
  const data = await resp.json();
  const fc = data.forecast;
  const target = Number(fc?.projectedCloseTarget ?? stock.cmp);
  const low = Number(fc?.expectedRangeLow ?? stock.cmp);
  const high = Number(fc?.expectedRangeHigh ?? stock.cmp);
  const dir = String(fc?.direction ?? "NEUTRAL");
  return {
    predictedPrice: target,
    predictedHigh: high,
    predictedLow: low,
    predicted1W: target,
    predicted1M: target,
    predicted3M: target,
    confidence: Number(fc?.confidenceScore ?? 0),
    signal: dir === "BULLISH" ? "Buy" : dir === "BEARISH" ? "Sell" : "Hold",
    reasoning: `[UNBACKTESTED] ${fc?.rationale ?? "Derived from verified daily & intraday OHLCV."}`,
    futurePrices: [],
    historicalPredictions: [],
    marketRegime: fc?.regime,
  };
}

async function fetchMetrics(symbol: string): Promise<MetricsResponse> {
  const resp = await apiFetch(`/api/predictions/snapshots/${encodeURIComponent(symbol)}`);
  if (!resp.ok) return { metrics: null, weights: [], recentPredictions: [], accuracyByPeriod: {} };
  const json = await resp.json();
  const acc = json.overallSymbolAccuracy;
  return {
    metrics: acc
      ? {
          avg_mae: acc.meanPathMaePct ?? 0,
          avg_rmse: 0,
          avg_mape: acc.meanPriceErrorPct ?? 0,
          best_model: json.scheduler?.modelVersion ?? "pw-causal-15m-v2.1",
          worst_model: "—",
          total_predictions: acc.totalSnapshots ?? 0,
        }
      : null,
    weights: [],
    recentPredictions: json.snapshots ?? [],
    accuracyByPeriod: {},
  };
}

async function fetchDashboard(): Promise<DashboardData> {
  const resp = await apiFetch("/api/predictions/accuracy");
  if (!resp.ok) throw new Error("Failed to load prediction accuracy");
  const json = await resp.json();
  const acc = json.accuracy;
  return {
    totalPredictions: acc?.totalSnapshots ?? 0,
    evaluatedPredictions: acc?.completedCount ?? 0,
    avgError: acc?.meanPriceErrorPct ?? 0,
    overallAccuracy: acc?.directionalAccuracyPct ?? 0,
    leaderboard: (acc?.byStock ?? []).map(
      (s: { key: string; directionalAccuracyPct: number | null; completed: number; meanPriceErrorPct: number | null }) => ({
        symbol: s.key,
        accuracy: s.directionalAccuracyPct ?? 0,
        predictions: s.completed,
        avgError: s.meanPriceErrorPct ?? 0,
      })
    ),
    dailyResults: [],
    aiVsMarket: null,
  };
}

export function useStockPrediction(stock: StockPick | undefined, chartData: ChartPoint[]) {
  return useQuery({
    queryKey: ["stock-prediction", stock?.symbol],
    queryFn: () => fetchPrediction(stock!),
    enabled: !!stock && chartData.length > 0,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

export function usePredictionMetrics(symbol: string | undefined) {
  return useQuery({
    queryKey: ["prediction-metrics", symbol],
    queryFn: () => fetchMetrics(symbol!),
    enabled: !!symbol,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

export function useDashboardData() {
  return useQuery({
    queryKey: ["ai-dashboard"],
    queryFn: fetchDashboard,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}
