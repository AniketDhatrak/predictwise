import { useQuery } from "@tanstack/react-query";
import { getApiAccessToken } from "@/lib/apiClient";
import type { ChartPoint } from "@/hooks/useLiveStockData";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
const PREDICT_URL = SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/mf-predict` : "";

export interface MFModelPrediction {
  predictedNav: number;
  predicted1M: number;
  predicted3M: number;
  predicted6M: number;
  predicted1Y: number;
  predicted5Y: number;
  confidence: number;
}

export interface MFPrediction {
  predictedNav: number;
  predicted1M: number;
  predicted3M: number;
  predicted6M: number;
  predicted1Y: number;
  predicted5Y: number;
  confidence: number;
  signal: "Strong Buy" | "Buy" | "Hold" | "Sell" | "Strong Sell";
  reasoning: string;
  keyFactors: string[];
  riskFactors: string[];
  expectedReturn1M: number;
  expectedReturn3M: number;
  expectedReturn6M: number;
  expectedReturn1Y: number;
  expectedReturn5Y: number;
  futurePrices: { date: string; price: number }[];
  modelBreakdown?: Record<string, MFModelPrediction>;
  ensembleWeights?: Record<string, number>;
  marketRegime?: string;
}

interface MFPredictInput {
  schemeCode: string;
  name: string;
  category: string;
  riskLevel: string;
  fundHouse: string;
  nav: number;
  navChange: number;
  return1Y: number;
  return3Y: number;
  return5Y: number;
}

async function fetchMFPrediction(fund: MFPredictInput, chartData: ChartPoint[]): Promise<MFPrediction> {
  const token = getApiAccessToken();
  if (!PREDICT_URL || !token) {
    throw new Error("Authenticated Supabase session required for mutual fund prediction.");
  }
  const resp = await fetch(PREDICT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      ...fund,
      chartData: chartData.slice(-120),
    }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || `Prediction failed: ${resp.status}`);
  }
  return (await resp.json()).prediction;
}

export function useMutualFundPrediction(fund: MFPredictInput | undefined, chartData: ChartPoint[]) {
  return useQuery({
    queryKey: ["mf-prediction", fund?.schemeCode],
    queryFn: () => fetchMFPrediction(fund!, chartData),
    enabled: !!fund && chartData.length > 0,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}
