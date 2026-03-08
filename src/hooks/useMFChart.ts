import { useQuery } from "@tanstack/react-query";
import type { ChartPoint } from "@/hooks/useLiveStockData";

const STOCK_DATA_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stock-data`;
const AUTH_HEADER = `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`;

async function fetchMFChart(schemeCode: string, range: string): Promise<ChartPoint[]> {
  const resp = await fetch(STOCK_DATA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: AUTH_HEADER },
    body: JSON.stringify({ action: "mf_chart", schemeCode, range }),
  });
  if (!resp.ok) throw new Error(`Failed to fetch MF chart: ${resp.status}`);
  const data = await resp.json();
  return data.chart || [];
}

export function useMFChart(schemeCode: string, range = "1y") {
  return useQuery({
    queryKey: ["mf-chart", schemeCode, range],
    queryFn: () => fetchMFChart(schemeCode, range),
    staleTime: 10 * 60_000,
    retry: 2,
    enabled: !!schemeCode,
  });
}
