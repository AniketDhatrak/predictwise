/**
 * Central hook that derives ALL market data from live APIs.
 * Eliminates static/mock sentiment, index values, and sector data.
 */
import { useMemo } from "react";
import { useLiveQuotes, type LiveQuotesResponse } from "@/hooks/useLiveStockData";
import type { MarketSentiment, SectorData } from "@/data/mockData";
import { allStocks } from "@/data/mockData";

// Sector mapping for stocks in our catalog
const SECTOR_STOCKS: Record<string, string[]> = {
  IT: ["TCS", "INFY", "WIPRO", "TATAELXSI", "PERSISTENT", "Dixon"],
  Banking: ["HDFCBANK", "ICICIBANK"],
  Energy: ["RELIANCE", "COALINDIA"],
  Telecom: ["BHARTIARTL"],
  Infra: ["LT", "IRFC"],
  Auto: ["TATAMOTORS", "MARUTI"],
  Pharma: ["SUNPHARMA"],
  FMCG: ["HINDUNILVR"],
  Media: ["ZOMATO"],
};

function computeSentiment(niftyChangePct: number, sensexChangePct: number, advanceDeclineRatio: number): MarketSentiment {
  // Weight: 40% NIFTY, 30% SENSEX, 30% advance/decline
  const indexScore = niftyChangePct * 0.4 + sensexChangePct * 0.3;
  const breadthScore = (advanceDeclineRatio - 1) * 0.5; // >1 = bullish, <1 = bearish
  const combined = indexScore + breadthScore;

  if (combined > 0.5) return "Bullish";
  if (combined < -0.5) return "Bearish";
  return "Neutral";
}

function computeSectors(liveData: LiveQuotesResponse | undefined): SectorData[] {
  if (!liveData?.stocks) return [];

  return Object.entries(SECTOR_STOCKS).map(([sectorName, symbols]) => {
    const changes: number[] = [];
    for (const sym of symbols) {
      const stock = liveData.stocks[sym];
      if (stock?.changePct !== undefined && stock.cmp > 0) {
        changes.push(stock.changePct);
      }
    }
    const avgChange = changes.length > 0
      ? changes.reduce((a, b) => a + b, 0) / changes.length
      : 0;

    const momentum: "Strong" | "Moderate" | "Weak" =
      avgChange > 1.0 ? "Strong" : avgChange > 0 ? "Moderate" : "Weak";

    return { name: sectorName, change: Math.round(avgChange * 100) / 100, momentum };
  }).sort((a, b) => b.change - a.change);
}

export function useMarketData() {
  const allSymbols = useMemo(() => allStocks.map((s) => s.symbol), []);
  const { data: liveData, isError, isLoading } = useLiveQuotes(allSymbols);

  const isLive = !!liveData && !isError;

  const nifty = liveData?.indices?.nifty;
  const sensex = liveData?.indices?.sensex;

  // Use 0 as default — don't fake values
  const niftyValue = nifty?.value ?? 0;
  const niftyChange = nifty?.changePct ?? 0;
  const sensexValue = sensex?.value ?? 0;
  const sensexChange = sensex?.changePct ?? 0;

  const sectors = useMemo(() => computeSectors(liveData), [liveData]);

  const { advancers, decliners } = useMemo(() => {
    if (!liveData?.stocks) return { advancers: 0, decliners: 0 };
    const stocks = Object.values(liveData.stocks).filter((s) => s.cmp > 0);
    return {
      advancers: stocks.filter((s) => s.changePct > 0).length,
      decliners: stocks.filter((s) => s.changePct < 0).length,
    };
  }, [liveData]);

  const advanceDeclineRatio = decliners > 0 ? advancers / decliners : advancers > 0 ? 2 : 1;

  const sentiment: MarketSentiment = useMemo(() => {
    if (!isLive) return "Neutral";
    return computeSentiment(niftyChange, sensexChange, advanceDeclineRatio);
  }, [isLive, niftyChange, sensexChange, advanceDeclineRatio]);

  return {
    isLive,
    isLoading,
    isError,
    liveData,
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
