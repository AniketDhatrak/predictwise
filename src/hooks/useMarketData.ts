/**
 * Central hook that derives market overview, breadth, and indices from authenticated /api/market/overview.
 * Zero mock data.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/apiClient";
import type { MarketSentiment, SectorData } from "@/types/market";

interface OverviewApiPayload {
  fetchedAt: string;
  marketOpenIst: boolean;
  indices: Array<{
    name: string;
    symbol: string;
    value: number | null;
    change: number | null;
    changePct: number | null;
  }>;
  regime: string;
  breadth: {
    advancers: number | null;
    decliners: number | null;
    unchanged: number | null;
    ratio: number | null;
  };
  sectors: unknown;
}

function computeSentiment(niftyChangePct: number, sensexChangePct: number, advanceDeclineRatio: number): MarketSentiment {
  const indexScore = niftyChangePct * 0.4 + sensexChangePct * 0.3;
  const breadthScore = (advanceDeclineRatio - 1) * 0.5;
  const combined = indexScore + breadthScore;
  if (combined > 0.5) return "Bullish";
  if (combined < -0.5) return "Bearish";
  return "Neutral";
}

function parseSectorList(raw: unknown): SectorData[] {
  if (!raw) return [];
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "object" && raw !== null
      ? (Array.isArray((raw as Record<string, unknown>).sectors)
          ? ((raw as Record<string, unknown>).sectors as unknown[])
          : Array.isArray((raw as Record<string, unknown>).data)
            ? ((raw as Record<string, unknown>).data as unknown[])
            : [])
      : [];

  const out: SectorData[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = String(rec.sector ?? rec.index ?? rec.name ?? "").trim();
    const change = Number(rec.changePct ?? rec.percentChange ?? rec.pChange ?? NaN);
    if (!name || !Number.isFinite(change)) continue;
    out.push({
      name,
      change: Math.round(change * 100) / 100,
      momentum: change > 1.0 ? "Strong" : change > 0 ? "Moderate" : "Weak",
    });
  }
  return out.sort((a, b) => b.change - a.change);
}

export function useMarketData() {
  const { data, isError, isLoading } = useQuery<OverviewApiPayload>({
    queryKey: ["market-overview"],
    queryFn: async () => {
      const res = await apiFetch("/api/market/overview");
      if (!res.ok) throw new Error(`Overview failed: ${res.status}`);
      return res.json();
    },
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: 1,
  });

  const isLive = !!data && !isError;
  const nifty = data?.indices?.find((i) => i.symbol === "^NSEI");
  const sensex = data?.indices?.find((i) => i.symbol === "^BSESN");

  const niftyValue = nifty?.value ?? 0;
  const niftyChange = nifty?.changePct ?? 0;
  const sensexValue = sensex?.value ?? 0;
  const sensexChange = sensex?.changePct ?? 0;
  const advancers = data?.breadth?.advancers ?? 0;
  const decliners = data?.breadth?.decliners ?? 0;
  const advanceDeclineRatio = decliners > 0 ? advancers / decliners : advancers > 0 ? 2 : 1;

  const sectors = useMemo(() => parseSectorList(data?.sectors), [data?.sectors]);

  const sentiment: MarketSentiment = useMemo(() => {
    if (!isLive) return "Neutral";
    return computeSentiment(niftyChange, sensexChange, advanceDeclineRatio);
  }, [isLive, niftyChange, sensexChange, advanceDeclineRatio]);

  return {
    isLive,
    isLoading,
    isError,
    liveData: undefined,
    niftyValue,
    niftyChange,
    sensexValue,
    sensexChange,
    sentiment,
    sectors,
    advancers,
    decliners,
  };
}
