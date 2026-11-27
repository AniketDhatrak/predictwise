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
  marketTimestamp?: string | null;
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
  open?: number;
  high?: number;
  low?: number;
  volume?: number;
}

export interface MarketStock {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  cmp: number;
  change: number;
  changePct: number;
  volume: number;
  marketCap: "Large" | "Mid" | "Small";
  marketCapValue: number;
  pe: number | null;
  fiftyDayAvg: number | null;
  twoHundredDayAvg: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
}

export interface LiveMutualFund {
  id: string;
  name: string;
  category: "Equity" | "Debt" | "Hybrid";
  riskLevel: "Low" | "Medium" | "High";
  fundHouse: string;
  nav: number;
  navChange: number;
  return1Y: number;
  return3Y: number;
  return5Y: number;
  schemeCode: string;
}

async function fetchLiveQuotes(symbols: string[]): Promise<LiveQuotesResponse> {
  const resp = await fetch(STOCK_DATA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
    body: JSON.stringify({ action: "quotes", symbols }),
  });
  if (!resp.ok) throw new Error(`Failed to fetch quotes: ${resp.status}`);
  return resp.json();
}

async function fetchLiveChart(symbol: string, range = "3mo"): Promise<ChartPoint[]> {
  const resp = await fetch(STOCK_DATA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
    body: JSON.stringify({ action: "chart", symbol, range }),
  });
  if (!resp.ok) throw new Error(`Failed to fetch chart: ${resp.status}`);
  const data = await resp.json();
  return data.chart || [];
}

async function fetchMarketStocks(): Promise<MarketStock[]> {
  const resp = await fetch(STOCK_DATA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
    body: JSON.stringify({ action: "market_stocks" }),
  });
  if (!resp.ok) throw new Error(`Failed to fetch market stocks: ${resp.status}`);
  const data = await resp.json();
  return data.stocks || [];
}

async function fetchMutualFunds(): Promise<LiveMutualFund[]> {
  const resp = await fetch(STOCK_DATA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
    body: JSON.stringify({ action: "mutual_funds" }),
  });
  if (!resp.ok) throw new Error(`Failed to fetch mutual funds: ${resp.status}`);
  const data = await resp.json();
  return data.funds || [];
}

export function useLiveQuotes(symbols: string[]) {
  return useQuery({
    queryKey: ["live-quotes", symbols],
    queryFn: () => fetchLiveQuotes(symbols),
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 2,
  });
}

export function useLiveChart(symbol: string, range = "3mo") {
  const isIntraday = range === "1d";
  return useQuery({
    queryKey: ["live-chart", symbol, range],
    queryFn: () => fetchLiveChart(symbol, range),
    staleTime: isIntraday ? 60_000 : 5 * 60_000,
    refetchInterval: isIntraday ? 60_000 : undefined,
    retry: 2,
  });
}

export function useMarketStocks() {
  return useQuery({
    queryKey: ["market-stocks"],
    queryFn: fetchMarketStocks,
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: 2,
  });
}

export function useMutualFunds() {
  return useQuery({
    queryKey: ["mutual-funds"],
    queryFn: fetchMutualFunds,
    staleTime: 5 * 60_000,
    retry: 2,
  });
}

export type { LiveStockQuote, LiveIndices, LiveQuotesResponse, ChartPoint };
