import { useMemo } from "react";
import { useAITopPicks as useAITopPicksQuery } from "@/hooks/useMarketIntelligence";
import { allStocks, type StockPick } from "@/data/mockData";

/**
 * Returns dynamic AI-generated top picks, mapped to real StockPick objects
 * so they work with StockCard routing (stock.id).
 * Falls back to static topPicks only if AI hasn't loaded yet.
 */
export function useDynamicTopPicks() {
  const { data, isLoading, isError } = useAITopPicksQuery();

  const picks: StockPick[] = useMemo(() => {
    if (!data?.picks?.length) return [];

    return data.picks
      .map((aiPick: any) => {
        // Find matching stock in allStocks for id/fundamentals/technicals
        const base = allStocks.find(
          (s) => s.symbol === aiPick.symbol
        );
        if (!base) return null;

        // Merge AI-generated data over the base stock
        return {
          ...base,
          cmp: aiPick.cmp ?? base.cmp,
          changePct: aiPick.changePct ?? base.changePct,
          change: (aiPick.changePct ?? base.changePct) * base.cmp / 100,
          aiScore: aiPick.aiScore ?? base.aiScore,
          riskLevel: aiPick.riskLevel ?? base.riskLevel,
          expectedReturn1M: aiPick.expectedReturn1M ?? base.expectedReturn1M,
          expectedReturn3M: aiPick.expectedReturn3M ?? base.expectedReturn3M,
          expectedReturn1Y: aiPick.expectedReturn1Y ?? base.expectedReturn1Y,
          holdingDuration: aiPick.holdingDuration ?? base.holdingDuration,
          reasons: aiPick.reasons?.length ? aiPick.reasons : base.reasons,
        } as StockPick;
      })
      .filter(Boolean) as StockPick[];
  }, [data]);

  return {
    picks,
    marketContext: data?.marketContext || "",
    generatedAt: data?.generatedAt || "",
    isLoading,
    isError,
    isAIPowered: !!data?.picks?.length,
  };
}
