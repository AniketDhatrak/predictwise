import { useQuery } from "@tanstack/react-query";
import { allStocks, sectors, niftyValue, niftyChange, sensexValue, sensexChange } from "@/data/mockData";
import { useLiveQuotes } from "@/hooks/useLiveStockData";

const INTEL_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/market-intelligence`;
const AUTH_HEADER = `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`;

async function fetchIntelligence(action: string, extraBody: Record<string, any> = {}) {
  const resp = await fetch(INTEL_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
    body: JSON.stringify({ action, ...extraBody }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || `Failed: ${resp.status}`);
  }
  return resp.json();
}

function buildStocksPayload(liveData?: any) {
  return allStocks.map((s) => {
    const live = liveData?.stocks?.[s.symbol];
    return {
      symbol: s.symbol,
      name: s.name,
      sector: s.sector,
      cmp: live?.cmp ?? s.cmp,
      changePct: live?.changePct ?? s.changePct,
      volume: live?.volume ?? s.volume,
      fundamentals: s.fundamentals,
      technicals: s.technicals,
      sentimentScore: s.sentimentScore,
      marketCap: s.marketCap,
    };
  });
}

function buildMarketData(liveData?: any) {
  const nifty = liveData?.indices?.nifty;
  const sensex = liveData?.indices?.sensex;
  return {
    niftyValue: nifty?.value ?? niftyValue,
    niftyChangePct: nifty?.changePct ?? niftyChange,
    sensexValue: sensex?.value ?? sensexValue,
    sensexChangePct: sensex?.changePct ?? sensexChange,
    sectors,
  };
}

export function useSwingScanner() {
  const symbols = allStocks.map((s) => s.symbol);
  const { data: liveData } = useLiveQuotes(symbols);

  return useQuery({
    queryKey: ["swing-scan", !!liveData],
    queryFn: () => fetchIntelligence("swing_scan", {
      stocks: buildStocksPayload(liveData),
      marketData: buildMarketData(liveData),
    }),
    staleTime: 10 * 60_000,
    retry: 1,
    enabled: true,
  });
}

export function useCompounderScanner() {
  const symbols = allStocks.map((s) => s.symbol);
  const { data: liveData } = useLiveQuotes(symbols);

  return useQuery({
    queryKey: ["compounder-scan", !!liveData],
    queryFn: () => fetchIntelligence("compounder_scan", {
      stocks: buildStocksPayload(liveData),
    }),
    staleTime: 10 * 60_000,
    retry: 1,
    enabled: true,
  });
}

export function useAnomalyDetector() {
  const symbols = allStocks.map((s) => s.symbol);
  const { data: liveData } = useLiveQuotes(symbols);

  return useQuery({
    queryKey: ["anomaly-detect", !!liveData],
    queryFn: () => fetchIntelligence("anomaly_detect", {
      stocks: buildStocksPayload(liveData),
    }),
    staleTime: 10 * 60_000,
    retry: 1,
    enabled: true,
  });
}

export function useMarketRisk() {
  const symbols = allStocks.map((s) => s.symbol);
  const { data: liveData } = useLiveQuotes(symbols);

  return useQuery({
    queryKey: ["market-risk", !!liveData],
    queryFn: () => fetchIntelligence("market_risk", {
      stocks: buildStocksPayload(liveData),
      marketData: buildMarketData(liveData),
    }),
    staleTime: 10 * 60_000,
    retry: 1,
    enabled: true,
  });
}

export function usePortfolioOptimizer(portfolio: { symbol: string; quantity: number; avgPrice: number; currentPrice?: number }[]) {
  return useQuery({
    queryKey: ["portfolio-optimize", portfolio],
    queryFn: () => fetchIntelligence("optimize_portfolio", { portfolio }),
    staleTime: 5 * 60_000,
    retry: 1,
    enabled: portfolio.length > 0,
  });
}

export function useInvestmentSuggestion(
  budget: number,
  riskPreference: string,
  investmentMode: string,
  portfolio: { symbol: string; quantity: number; avgPrice: number; currentPrice?: number }[],
  enabled: boolean,
) {
  const symbols = allStocks.map((s) => s.symbol);
  const { data: liveData } = useLiveQuotes(symbols);

  return useQuery({
    queryKey: ["invest-suggest", budget, riskPreference, investmentMode, portfolio.length, !!liveData],
    queryFn: () => fetchIntelligence("invest_suggest", {
      budget,
      riskPreference,
      investmentMode,
      portfolio,
      stocks: buildStocksPayload(liveData),
      marketData: buildMarketData(liveData),
    }),
    staleTime: 5 * 60_000,
    retry: 1,
    enabled,
  });
}
