import { useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, Area, ComposedChart,
} from "recharts";
import { useLiveChart, type ChartPoint } from "@/hooks/useLiveStockData";
import type { StockPrediction } from "@/hooks/useStockPrediction";

const RANGES = [
  { label: "1D", value: "1d", interval: "5m" },
  { label: "1M", value: "1mo", interval: "1d" },
  { label: "3M", value: "3mo", interval: "1d" },
  { label: "6M", value: "6mo", interval: "1d" },
  { label: "1Y", value: "1y", interval: "1wk" },
  { label: "5Y", value: "5y", interval: "1mo" },
  { label: "All", value: "max", interval: "1mo" },
] as const;

interface StockChartProps {
  symbol: string;
  prediction?: StockPrediction | null;
  currentPrice: number;
}

const StockChart = ({ symbol, prediction, currentPrice }: StockChartProps) => {
  const [activeRange, setActiveRange] = useState("3mo");
  const { data: liveChart, isLoading } = useLiveChart(symbol, activeRange);

  const chartData = liveChart && liveChart.length > 0 ? liveChart : [];

  // Merge prediction future prices into chart data
  const mergedData = (() => {
    const historical = chartData.map((p) => ({
      date: p.date,
      price: p.price,
      predicted: null as number | null,
    }));

    if (prediction?.futurePrices?.length) {
      // Add current price as bridge point
      if (historical.length > 0) {
        const last = historical[historical.length - 1];
        last.predicted = last.price;
      }

      for (const fp of prediction.futurePrices) {
        historical.push({
          date: fp.date,
          price: null as any,
          predicted: fp.price,
        });
      }
    }

    return historical;
  })();

  const isLive = chartData.length > 0;
  const rangeLabel = RANGES.find((r) => r.value === activeRange)?.label || "3M";

  return (
    <div className="glass-card rounded-xl p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Price Chart {isLive && <span className="text-primary">· Live</span>}
        </h3>
        <div className="flex gap-1">
          {RANGES.map((r) => (
            <button
              key={r.value}
              onClick={() => setActiveRange(r.value)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                activeRange === r.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex h-[360px] items-center justify-center text-sm text-muted-foreground">
          Loading chart data...
        </div>
      ) : mergedData.length === 0 ? (
        <div className="flex h-[360px] items-center justify-center text-sm text-muted-foreground">
          No chart data available for {rangeLabel}
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={360}>
          <ComposedChart data={mergedData}>
            <defs>
              <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="hsl(174 62% 47%)" stopOpacity={0.15} />
                <stop offset="95%" stopColor="hsl(174 62% 47%)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="predGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="hsl(152 69% 45%)" stopOpacity={0.1} />
                <stop offset="95%" stopColor="hsl(152 69% 45%)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(220 13% 18%)" />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10 }}
              tickFormatter={(v) => {
                if (activeRange === "1d") return v.slice(11, 16);
                if (activeRange === "1mo" || activeRange === "3mo") return v.slice(5);
                return v.slice(0, 7);
              }}
              stroke="hsl(220 10% 46%)"
            />
            <YAxis tick={{ fontSize: 10 }} stroke="hsl(220 10% 46%)" domain={["auto", "auto"]} />
            <Tooltip
              contentStyle={{
                background: "hsl(220 20% 8%)",
                border: "1px solid hsl(220 13% 18%)",
                borderRadius: 10,
                fontSize: 12,
              }}
              labelStyle={{ color: "hsl(220 10% 46%)" }}
              formatter={(value: number, name: string) => {
                if (value == null) return ["-", name];
                return [`₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`, name === "predicted" ? "AI Predicted" : "Price"];
              }}
            />
            <ReferenceLine y={currentPrice} stroke="hsl(220 10% 46%)" strokeDasharray="3 3" strokeOpacity={0.5} />
            <Area
              type="monotone"
              dataKey="price"
              fill="url(#priceGradient)"
              stroke="none"
            />
            <Line
              type="monotone"
              dataKey="price"
              stroke="hsl(174 62% 47%)"
              strokeWidth={2}
              dot={false}
              name="Price"
              connectNulls={false}
            />
            <Area
              type="monotone"
              dataKey="predicted"
              fill="url(#predGradient)"
              stroke="none"
            />
            <Line
              type="monotone"
              dataKey="predicted"
              stroke="hsl(152 69% 45%)"
              strokeWidth={2}
              strokeDasharray="6 3"
              dot={false}
              name="AI Predicted"
              connectNulls={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      )}

      {prediction && (
        <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-primary rounded" /> Actual Price
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded border-b-2 border-dashed border-bullish" /> AI Predicted
          </span>
        </div>
      )}
    </div>
  );
};

export default StockChart;
