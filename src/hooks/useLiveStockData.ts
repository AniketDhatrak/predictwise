import { useQuery } from "@tanstack/react-query";

const STOCK_DATA_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stock-data`;
const AUTH_HEADER = `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`;

interface LiveStockQuote {
  symbol: string;
  name: string;
  cmp: number;
  change: number;
  changePct: number;
  volume: number;
  marketCap: number;
  pe: number;
  fiftyDayAvg: number;
  twoHundredDayAvg: number;
}

interface LiveIndices {
  nifty?: { value: number; change: number; changePct: number };
  sensex?: { value: number; change: number; changePct: number };
}

interface LiveQuotesResponse {
  stocks: Record<string, LiveStockQuote>;
  indices: LiveIndices;
}

interface ChartPoint {
  date: string;
  price: number;
}

async function fetchLiveQuotes(symbols: string[]): Promise<LiveQuotesResponse> {
  const resp = await fetch(STOCK_DATA_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: AUTH_HEADER,
    },
    body: JSON.stringify({ action: "quotes", symbols }),
  });
  if (!resp.ok) throw new Error(`Failed to fetch quotes: ${resp.status}`);
  return resp.json();
}

async function fetchLiveChart(symbol: string, range = "3mo"): Promise<ChartPoint[]> {
  const resp = await fetch(STOCK_DATA_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: AUTH_HEADER,
    },
    body: JSON.stringify({ action: "chart", symbol, range }),
  });
  if (!resp.ok) throw new Error(`Failed to fetch chart: ${resp.status}`);
  const data = await resp.json();
  return data.chart || [];
}

export function useLiveQuotes(symbols: string[]) {
  return useQuery({
    queryKey: ["live-quotes", symbols],
    queryFn: () => fetchLiveQuotes(symbols),
    refetchInterval: 60_000, // refresh every minute
    staleTime: 30_000,
    retry: 2,
  });
}

export function useLiveChart(symbol: string, range = "3mo") {
  return useQuery({
    queryKey: ["live-chart", symbol, range],
    queryFn: () => fetchLiveChart(symbol, range),
    staleTime: 5 * 60_000,
    retry: 2,
  });
}

export type { LiveStockQuote, LiveIndices, LiveQuotesResponse, ChartPoint };
