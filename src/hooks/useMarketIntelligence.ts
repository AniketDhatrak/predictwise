import { useQuery } from "@tanstack/react-query";
import { allStocks } from "@/data/mockData";
import { useMarketData } from "@/hooks/useMarketData";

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

function buildMarketData(marketData: ReturnType<typeof useMarketData>) {
  return {
    niftyValue: marketData.niftyValue,
    niftyChangePct: marketData.niftyChange,
    sensexValue: marketData.sensexValue,
    sensexChangePct: marketData.sensexChange,
    sectors: marketData.sectors,
  };
}

// Alias exports to match consumer imports
export function useSwingScanner() {
  const marketData = useMarketData();
  return useQuery({
    queryKey: ["swing-trade-scanner", marketData.isLive],
    queryFn: () => {
      const stocks = buildStocksPayload(marketData.liveData);
      const market = buildMarketData(marketData);
      return fetchIntelligence("swing_scan", { stocks, market });
    },
    enabled: marketData.isLive,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}
export const useSwingTradeScanner = useSwingScanner;

export function useCompounderScanner() {
  const marketData = useMarketData();
  return useQuery({
    queryKey: ["compound-finder", marketData.isLive],
    queryFn: () => {
      const stocks = buildStocksPayload(marketData.liveData);
      return fetchIntelligence("compounder_scan", { stocks });
    },
    enabled: marketData.isLive,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}
export const useCompoundFinder = useCompounderScanner;

export function useAnomalyDetector() {
  const marketData = useMarketData();
  return useQuery({
    queryKey: ["anomaly-detector", marketData.isLive],
    queryFn: () => {
      const stocks = buildStocksPayload(marketData.liveData);
      return fetchIntelligence("anomaly_detect", { stocks });
    },
    enabled: marketData.isLive,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

export function useMarketRisk() {
  const marketData = useMarketData();
  return useQuery({
    queryKey: ["market-risk", marketData.isLive],
    queryFn: () => {
      const stocks = buildStocksPayload(marketData.liveData);
      const market = buildMarketData(marketData);
      return fetchIntelligence("market_risk", { stocks, market });
    },
    enabled: marketData.isLive,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}
export const useMarketRiskIndicator = useMarketRisk;

export function usePortfolioOptimizer(holdings?: any[]) {
  const marketData = useMarketData();
  return useQuery({
    queryKey: ["portfolio-optimizer", holdings, marketData.isLive],
    queryFn: () => {
      const stocks = buildStocksPayload(marketData.liveData);
      const market = buildMarketData(marketData);
      return fetchIntelligence("optimize_portfolio", { holdings, stocks, market });
    },
    enabled: marketData.isLive && !!holdings && holdings.length > 0,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

export function useAITopPicks() {
  const marketData = useMarketData();
  return useQuery({
    queryKey: ["ai-top-picks", new Date().toISOString().slice(0, 10), marketData.isLive],
    queryFn: () => {
      const stocks = buildStocksPayload(marketData.liveData);
      const market = buildMarketData(marketData);
      return fetchIntelligence("top_picks", { stocks, market });
    },
    enabled: marketData.isLive,
    staleTime: 30 * 60_000, // cache 30 min
    retry: 1,
  });
}

export function useInvestmentSuggestion(budget: number, risk: string, mode: string, portfolio: any[], enabled: boolean) {
  const marketData = useMarketData();
  return useQuery({
    queryKey: ["investment-suggestion", budget, risk, mode, portfolio.length, marketData.isLive],
    queryFn: () => {
      const stocks = buildStocksPayload(marketData.liveData);
      const market = buildMarketData(marketData);
      return fetchIntelligence("invest_suggest", { budget, riskPreference: risk, investmentMode: mode, portfolio, stocks, market });
    },
    enabled: enabled && marketData.isLive,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}
  const marketData = useMarketData();
  return useQuery({
    queryKey: ["investment-suggestion", budget, risk, mode, portfolio.length, marketData.isLive],
    queryFn: () => {
      const stocks = buildStocksPayload(marketData.liveData);
      const market = buildMarketData(marketData);
      return fetchIntelligence("invest_suggest", { budget, riskPreference: risk, investmentMode: mode, portfolio, stocks, market });
    },
    enabled: enabled && marketData.isLive,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}
