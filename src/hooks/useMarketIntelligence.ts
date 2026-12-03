import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/apiClient";

/**
 * Market intelligence hooks backed strictly by authenticated server /api/* endpoints.
 * Zero static mock data and zero unauthenticated anon-key Edge Function calls.
 */
async function fetchLiveScanner() {
  const res = await apiFetch("/api/scanner/latest");
  if (!res.ok) throw new Error(`Scanner request failed (${res.status})`);
  return res.json();
}

async function fetchLiveOverview() {
  const res = await apiFetch("/api/market/overview");
  if (!res.ok) throw new Error(`Market overview failed (${res.status})`);
  return res.json();
}

export function useSwingScanner() {
  return useQuery({
    queryKey: ["swing-trade-scanner-live"],
    queryFn: fetchLiveScanner,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}
export const useSwingTradeScanner = useSwingScanner;

export function useCompounderScanner() {
  return useQuery({
    queryKey: ["compound-finder-live"],
    queryFn: async () => {
      const res = await apiFetch("/api/stocks/universe");
      if (!res.ok) throw new Error(`Universe request failed (${res.status})`);
      return res.json();
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });
}
export const useCompoundFinder = useCompounderScanner;

export function useAnomalyDetector() {
  return useQuery({
    queryKey: ["anomaly-detector-live"],
    queryFn: async () => {
      const res = await apiFetch("/api/news/live");
      if (!res.ok) throw new Error(`News request failed (${res.status})`);
      return res.json();
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

export function useMarketRisk() {
  return useQuery({
    queryKey: ["market-risk-live"],
    queryFn: fetchLiveOverview,
    staleTime: 2 * 60_000,
    retry: 1,
  });
}
export const useMarketRiskIndicator = useMarketRisk;

export function useAITopPicks() {
  return useQuery({
    queryKey: ["ai-top-picks-live"],
    queryFn: fetchLiveScanner,
    staleTime: 2 * 60_000,
    retry: 1,
  });
}

export function useSmartOpportunities() {
  return useQuery({
    queryKey: ["smart-opportunities-live"],
    queryFn: fetchLiveScanner,
    staleTime: 2 * 60_000,
    retry: 1,
  });
}
