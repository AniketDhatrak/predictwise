import { useQuery } from "@tanstack/react-query";
import type { StockPick } from "@/data/mockData";
import type { ChartPoint } from "@/hooks/useLiveStockData";

const PREDICT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stock-predict`;
const LEARN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/prediction-learn`;
const AUTH_HEADER = `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`;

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
  weights: any[];
  recentPredictions: any[];
  accuracyByPeriod: Record<string, number | null>;
}

async function fetchPrediction(stock: StockPick, chartData: ChartPoint[]): Promise<StockPrediction> {
  const resp = await fetch(PREDICT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
    body: JSON.stringify({
      symbol: stock.symbol, name: stock.name, sector: stock.sector,
      cmp: stock.cmp, change: stock.change, changePct: stock.changePct,
      fundamentals: stock.fundamentals, technicals: stock.technicals,
      sentimentScore: stock.sentimentScore, chartData: chartData.slice(-30),
    }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || `Prediction failed: ${resp.status}`);
  }
  return (await resp.json()).prediction;
}

async function fetchMetrics(symbol: string): Promise<MetricsResponse> {
  const resp = await fetch(LEARN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
    body: JSON.stringify({ action: "get_metrics", symbol }),
  });
  if (!resp.ok) return { metrics: null, weights: [], recentPredictions: [], accuracyByPeriod: {} };
  return resp.json();
}

async function fetchDashboard(): Promise<DashboardData> {
  const resp = await fetch(LEARN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
    body: JSON.stringify({ action: "dashboard" }),
  });
  if (!resp.ok) throw new Error("Failed to load dashboard");
  return resp.json();
}

export function useStockPrediction(stock: StockPick | undefined, chartData: ChartPoint[]) {
  return useQuery({
    queryKey: ["stock-prediction", stock?.symbol],
    queryFn: () => fetchPrediction(stock!, chartData),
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
    staleTime: 10 * 60_000,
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
