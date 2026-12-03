import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/apiClient";
import type { StockPick } from "@/types/market";

interface ScannerCandidate {
  symbol: string;
  name: string;
  sector: string;
  entryTrigger: number;
  setupScore: number;
  direction: "BUY" | "SHORT";
  supportingEvidence?: string[];
  indicators?: { rsi14?: number | null };
}

interface ScannerPayload {
  generatedAt?: string;
  reason?: string;
  buyCandidates?: ScannerCandidate[];
  shortCandidates?: ScannerCandidate[];
}

export function useDynamicTopPicks() {
  const { data, isLoading, isError } = useQuery<ScannerPayload>({
    queryKey: ["dynamic-top-picks-live"],
    queryFn: async () => {
      const res = await apiFetch("/api/scanner/latest");
      if (!res.ok) throw new Error(`Scanner failed: ${res.status}`);
      return res.json();
    },
    staleTime: 60_000,
    retry: 1,
  });

  const picks: StockPick[] = useMemo(() => {
    const combined = [...(data?.buyCandidates ?? []), ...(data?.shortCandidates ?? [])];
    return combined.map((c) => ({
      id: c.symbol,
      symbol: c.symbol,
      name: c.name,
      sector: c.sector,
      cmp: c.entryTrigger,
      change: 0,
      changePct: 0,
      aiScore: Math.round(c.setupScore),
      riskLevel: "Medium",
      reasons: c.supportingEvidence ?? [],
      calibrationStatus: "UNBACKTESTED",
      dataSource: "Verified NSE Scanner",
      technicals: {
        rsi: c.indicators?.rsi14 ?? null,
        trend: c.direction === "BUY" ? "Bullish" : "Bearish",
      },
    }));
  }, [data]);

  return {
    picks,
    marketContext: data?.reason || "",
    generatedAt: data?.generatedAt || "",
    isLoading,
    isError,
    isAIPowered: picks.length > 0,
  };
}
