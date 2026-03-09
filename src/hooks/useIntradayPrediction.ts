import { useQuery } from "@tanstack/react-query";
import { isMarketOpen } from "@/lib/marketHolidays";
import type { ChartPoint } from "@/hooks/useLiveStockData";

const INTRADAY_PREDICT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/intraday-predict`;
const AUTH_HEADER = `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`;

export interface IntradayPredictionPoint {
  time: string;
  price: number;
}

export interface IntradayPrediction {
  predictions: IntradayPredictionPoint[];
  confidence: number;
  trend: "bullish" | "bearish" | "sideways" | "volatile";
  closingPrediction: number;
  summary: string;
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
  const resp = await fetch(INTRADAY_PREDICT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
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
  // Extract intraday prices with time labels
  const intradayPrices = chartData.map((p) => {
    // Chart data for 1D comes as "2025-01-15T09:30" format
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
    staleTime: 5 * 60_000, // Refresh every 5 minutes
    refetchInterval: isMarketOpen() ? 5 * 60_000 : false,
    retry: 1,
    enabled: enabled && chartData.length >= 3,
  });
}
