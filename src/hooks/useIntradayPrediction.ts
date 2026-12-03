import { useQuery } from "@tanstack/react-query";
import { isMarketOpen } from "@/lib/marketHolidays";
import { getApiAccessToken } from "@/lib/apiClient";
import type { ChartPoint } from "@/hooks/useLiveStockData";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
const INTRADAY_PREDICT_URL = SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/intraday-predict` : "";

export interface IntradayPredictionPoint {
  time: string;
  price: number;
}

export interface IntradayKeyLevels {
  support1: number;
  support2: number;
  resistance1: number;
  resistance2: number;
  vwap: number;
}

export interface IntradaySignal {
  action: "Strong Buy" | "Buy" | "Hold" | "Sell" | "Strong Sell";
  confidence: number;
  reasoning: string;
}

export interface IntradayBreakout {
  detected: boolean;
  type: "resistance_breakout" | "support_breakdown" | "consolidation_breakout" | "volume_breakout" | "none";
  level: number;
  description: string;
}

export interface IntradayTradeSetup {
  action: string;
  entryLow: number;
  entryHigh: number;
  target: number;
  stopLoss: number;
  riskReward: string;
}

export interface IntradayMomentum {
  rsi: number;
  rsiZone: string;
  macdSignal: string;
  volumeAnalysis: string;
  trendStrength: string;
}

export interface IntradayPriceRange {
  low: number;
  high: number;
  bullishProbability: number;
  bearishProbability: number;
}

export interface IntradayPrediction {
  predictions: IntradayPredictionPoint[];
  confidence: number;
  trend: "bullish" | "bearish" | "sideways" | "volatile";
  closingPrediction: number;
  summary: string;
  analystSummary?: string;
  keyLevels?: IntradayKeyLevels;
  signal?: IntradaySignal;
  breakout?: IntradayBreakout;
  tradeSetup?: IntradayTradeSetup;
  momentum?: IntradayMomentum;
  priceRange?: IntradayPriceRange;
  marketContext?: string;
}

async function fetchIntradayPrediction(
  symbol: string,
  name: string,
  sector: string,
  intradayPrices: { time: string; price: number }[],
  currentPrice: number,
  openPrice: number,
  dayHigh: number,
  dayLow: number,
): Promise<IntradayPrediction> {
  const token = getApiAccessToken();
  if (!INTRADAY_PREDICT_URL || !token) {
    throw new Error("Authenticated Supabase session required for Edge intraday prediction.");
  }
  const resp = await fetch(INTRADAY_PREDICT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      symbol,
      name,
      sector,
      intradayPrices,
      currentPrice,
      openPrice,
      dayHigh,
      dayLow,
    }),
  });
  if (!resp.ok) throw new Error(`Intraday prediction failed: ${resp.status}`);
  const data = await resp.json();
  return data.prediction;
}

export function useIntradayPrediction(
  symbol: string,
  name: string,
  sector: string,
  chartData: ChartPoint[],
  enabled: boolean,
) {
  const intradayPrices = chartData.map((p) => {
    const timePart = p.date.includes("T") ? p.date.slice(11, 16) : "09:15";
    return { time: timePart, price: p.price };
  });

  const currentPrice = chartData.length > 0 ? chartData[chartData.length - 1].price : 0;
  const openPrice = chartData.length > 0 ? chartData[0].price : 0;
  const dayHigh = chartData.length > 0 ? Math.max(...chartData.map((p) => p.price)) : 0;
  const dayLow = chartData.length > 0 ? Math.min(...chartData.map((p) => p.price)) : 0;

  return useQuery({
    queryKey: ["intraday-prediction", symbol, chartData.length],
    queryFn: () =>
      fetchIntradayPrediction(symbol, name, sector, intradayPrices, currentPrice, openPrice, dayHigh, dayLow),
    staleTime: 5 * 60_000,
    refetchInterval: isMarketOpen() ? 5 * 60_000 : false,
    retry: 1,
    enabled: enabled && chartData.length >= 3,
  });
}
