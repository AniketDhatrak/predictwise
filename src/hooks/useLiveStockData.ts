import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/apiClient";
import type { UniverseStockItem } from "@/types/market";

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

export interface ChartPoint {
  date: string;
  price: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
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
  const [uniRes, ovRes] = await Promise.all([
    apiFetch("/api/stocks/universe"),
    apiFetch("/api/market/overview"),
  ]);
  if (!uniRes.ok) throw new Error(`Failed to fetch verified quotes: ${uniRes.status}`);

  const uniJson = (await uniRes.json()) as { stocks?: UniverseStockItem[] };
  const filterSet = new Set(symbols.map((s) => s.toUpperCase()));
  const stocks: Record<string, LiveStockQuote> = {};

  for (const s of uniJson.stocks ?? []) {
    if (filterSet.size > 0 && !filterSet.has(s.symbol.toUpperCase())) continue;
    stocks[s.symbol] = {
      symbol: s.symbol,
      name: s.name,
      cmp: s.price,
      change: s.change,
      changePct: s.changePercent,
      volume: s.volume,
      marketCap: 0,
      pe: 0,
      fiftyDayAvg: s.ema20 ?? s.price,
      twoHundredDayAvg: s.ema20 ?? s.price,
    };
  }

  const indices: LiveIndices = {};
  if (ovRes.ok) {
    const ovJson = (await ovRes.json()) as {
      indices?: Array<{ symbol: string; value: number | null; change: number | null; changePct: number | null }>;
    };
    for (const idx of ovJson.indices ?? []) {
      if (idx.symbol === "^NSEI" && idx.value !== null) {
        indices.nifty = { value: idx.value, change: idx.change ?? 0, changePct: idx.changePct ?? 0 };
      }
      if (idx.symbol === "^BSESN" && idx.value !== null) {
        indices.sensex = { value: idx.value, change: idx.change ?? 0, changePct: idx.changePct ?? 0 };
      }
    }
  }

  return { stocks, indices };
}

async function fetchLiveChart(symbol: string, range = "3mo"): Promise<ChartPoint[]> {
  if (!symbol || !symbol.trim()) return [];
  const clean = symbol.trim().toUpperCase();
  const isIntraday = range === "1d" || range === "5d";
  const timeframe = isIntraday ? "5m" : "1d";
  const mappedRange =
    range === "1d"
      ? "1d"
      : range === "5d"
        ? "5d"
        : range === "1mo"
          ? "1mo"
          : range === "6mo"
            ? "6mo"
            : range === "1y"
              ? "1y"
              : "3mo";
  const resp = await apiFetch(
    `/api/market/ohlcv/${encodeURIComponent(clean)}?timeframe=${timeframe}&range=${mappedRange}`
  );
  if (!resp.ok) throw new Error(`Failed to fetch verified chart: ${resp.status}`);
  const data = await resp.json();
  const candles = Array.isArray(data?.candles) ? data.candles : [];
  return candles.map(
    (c: { date?: string; open: number; high: number; low: number; close: number; volume: number }) => ({
      date: c.date || "",
      price: c.close,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    })
  );
}

async function fetchMarketStocks(): Promise<MarketStock[]> {
  const resp = await apiFetch("/api/stocks/universe");
  if (!resp.ok) throw new Error(`Failed to fetch verified NSE stocks: ${resp.status}`);
  const data = (await resp.json()) as { stocks?: UniverseStockItem[] };
  return (data.stocks ?? []).map((s) => ({
    id: s.symbol,
    symbol: s.symbol,
    name: s.name,
    sector: s.sector,
    cmp: s.price,
    change: s.change,
    changePct: s.changePercent,
    volume: s.volume,
    marketCap: s.price >= 500 ? "Large" : s.price >= 150 ? "Mid" : "Small",
    marketCapValue: 0,
    pe: null,
    fiftyDayAvg: s.ema20,
    twoHundredDayAvg: null,
    fiftyTwoWeekHigh: s.dayHigh,
    fiftyTwoWeekLow: s.dayLow,
  }));
}

async function fetchMutualFunds(): Promise<LiveMutualFund[]> {
  // Mutual fund NAV feed is out of scope for NSE equity intraday engine; return empty rather than fabricating NAVs
  return [];
}

export function useLiveQuotes(symbols: string[]) {
  return useQuery({
    queryKey: ["live-quotes", symbols],
    queryFn: () => fetchLiveQuotes(symbols),
    enabled: symbols.length > 0,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 1,
  });
}

export function useLiveChart(symbol: string, range = "3mo") {
  const isIntraday = range === "1d";
  return useQuery({
    queryKey: ["live-chart", symbol, range],
    queryFn: () => fetchLiveChart(symbol, range),
    enabled: Boolean(symbol && symbol.trim()),
    staleTime: isIntraday ? 60_000 : 5 * 60_000,
    refetchInterval: isIntraday ? 60_000 : undefined,
    retry: 1,
  });
}

export function useMarketStocks() {
  return useQuery({
    queryKey: ["market-stocks"],
    queryFn: fetchMarketStocks,
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: 1,
  });
}

export function useMutualFunds() {
  return useQuery({
    queryKey: ["mutual-funds"],
    queryFn: fetchMutualFunds,
    staleTime: 5 * 60_000,
    retry: 0,
  });
}

export type { LiveStockQuote, LiveIndices, LiveQuotesResponse };
