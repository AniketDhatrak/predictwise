import { useEffect, useRef, useState } from "react";
import {
  AreaSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
} from "lightweight-charts";
import { useLiveChart, type ChartPoint } from "@/hooks/useLiveStockData";
import type { StockPrediction } from "@/hooks/useStockPrediction";
import { getISTDateTime } from "@/lib/marketTime";

const RANGES = [
  { label: "1D", value: "1d" },
  { label: "1M", value: "1mo" },
  { label: "3M", value: "3mo" },
  { label: "6M", value: "6mo" },
  { label: "1Y", value: "1y" },
  { label: "5Y", value: "5y" },
  { label: "All", value: "max" },
] as const;

const PREDICTION_RANGES = [
  { label: "1D", days: 1 },
  { label: "3D", days: 3 },
  { label: "7D", days: 7 },
  { label: "1M", days: 30 },
  { label: "3M", days: 90 },
  { label: "6M", days: 180 },
  { label: "1Y", days: 365 },
  { label: "5Y", days: 1825 },
] as const;

interface TradingViewChartProps {
  symbol: string;
  stockName?: string;
  stockSector?: string;
  prediction?: StockPrediction | null;
  currentPrice: number;
  predictionDays: number;
  onPredictionDaysChange: (days: number) => void;
}

function parseChartTime(value: string, intraday: boolean): string | number {
  if (intraday && value.includes("T")) {
    const timestamp = new Date(value);
    return Math.floor(timestamp.getTime() / 1000);
  }
  return value.includes("T") ? value.slice(0, 10) : value;
}

function chartColor(token: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
  return value ? `hsl(${value})` : "currentColor";
}

const TradingViewChart = ({
  symbol,
  prediction,
  predictionDays,
  onPredictionDaysChange,
}: TradingViewChartProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const predictionSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const [activeRange, setActiveRange] = useState("1d");
  const { data: chartData = [], isLoading, isError } = useLiveChart(symbol, activeRange);
  const intraday = activeRange === "1d";
  const latestBar = chartData.length > 0 ? chartData[chartData.length - 1] : undefined;
  const lastBarLabel = latestBar ? getISTDateTime(latestBar.date) : null;
  const volumeAvailable = chartData.some((point) => Number.isFinite(point.volume) && (point.volume ?? 0) > 0);
  const intervalLabel = intraday ? "5-minute bars" : activeRange === "5y" || activeRange === "max" ? "weekly bars" : "daily bars";

  useEffect(() => {
    const container = containerRef.current;
    if (!container || isLoading || chartData.length === 0) return;

    const root = document.documentElement;
    const primary = chartColor("primary");
    const foreground = chartColor("muted-foreground");
    const border = chartColor("border");
    const bullish = chartColor("bullish");
    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: foreground, fontFamily: "system-ui, sans-serif", fontSize: 11 },
      grid: { vertLines: { color: border }, horzLines: { color: border } },
      crosshair: { mode: 0 },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.2 } },
      timeScale: { borderVisible: false, timeVisible: intraday, secondsVisible: false },
      handleScroll: { vertTouchDrag: false },
    });
    chartRef.current = chart;

    const price = chart.addSeries(AreaSeries, {
      lineColor: primary,
      topColor: `hsl(var(--primary) / 20%)`,
      bottomColor: `hsl(var(--primary) / 0%)`,
      lineWidth: 2,
      priceLineVisible: true,
      priceLineColor: primary,
      priceLineStyle: LineStyle.Dashed,
      crosshairMarkerRadius: 4,
    });
    priceSeriesRef.current = price;

    const predictionLine = chart.addSeries(LineSeries, {
      color: bullish,
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      crosshairMarkerRadius: 3,
      priceLineVisible: false,
    });
    predictionSeriesRef.current = predictionLine;

    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "volume" });
    chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } });
    volumeSeriesRef.current = volume;
    chart.timeScale().fitContent();

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) chart.applyOptions({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      priceSeriesRef.current = null;
      predictionSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [activeRange, chartData.length, intraday, isLoading]);

  useEffect(() => {
    if (!priceSeriesRef.current || !predictionSeriesRef.current || !volumeSeriesRef.current) return;

    const prices = chartData.map((point) => ({ time: parseChartTime(point.date, intraday), value: point.price }));
    priceSeriesRef.current.setData(prices as never);

    const bullish = chartColor("bullish");
    const bearish = chartColor("bearish");
    const volumes = chartData.flatMap((point, index) => {
      if (!Number.isFinite(point.volume) || (point.volume ?? 0) <= 0) return [];
      const previous = index > 0 ? chartData[index - 1].price : point.price;
      return [{
        time: parseChartTime(point.date, intraday),
        value: point.volume ?? 0,
        color: point.price >= previous ? `hsl(var(--bullish) / 30%)` : `hsl(var(--bearish) / 30%)`,
      }];
    });
    volumeSeriesRef.current.setData(volumes as never);

    if (intraday || !prediction?.futurePrices?.length) {
      predictionSeriesRef.current.setData([]);
    } else {
      const actualLast = chartData[chartData.length - 1];
      const bridge = actualLast
        ? [{ time: parseChartTime(actualLast.date, false), value: actualLast.price }]
        : [];
      const forecast = prediction.futurePrices.slice(0, predictionDays)
        .filter((point) => Number.isFinite(point.price) && point.price > 0)
        .map((point) => ({ time: parseChartTime(point.date, false), value: point.price }));
      predictionSeriesRef.current.setData([...bridge, ...forecast] as never);
    }

    chartRef.current?.timeScale().fitContent();
  }, [chartData, intraday, prediction, predictionDays]);

  const maxForecastDays = prediction?.futurePrices?.length ?? 0;
  const availablePredictionRanges = PREDICTION_RANGES.filter((range) => range.days <= maxForecastDays);

  return (
    <section className="glass-card space-y-4 rounded-xl p-4 sm:p-5" aria-label={`${symbol} price chart`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Price Chart</h2>
          {chartData.length > 0 && (
            <span className="text-[10px] text-muted-foreground">
              Yahoo Finance · {intervalLabel} · delay unknown{lastBarLabel ? ` · as of ${lastBarLabel}` : ""}
            </span>
          )}
        </div>
        <div className="flex gap-1" role="group" aria-label="Chart timeframe">
          {RANGES.map((range) => (
            <button
              key={range.value}
              type="button"
              onClick={() => setActiveRange(range.value)}
              aria-pressed={activeRange === range.value}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${activeRange === range.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      {!intraday && prediction && availablePredictionRanges.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Experimental AI Future:</span>
            {availablePredictionRanges.map((range) => (
              <button
                key={range.days}
                type="button"
                onClick={() => onPredictionDaysChange(range.days)}
                aria-pressed={predictionDays === range.days}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${predictionDays === range.days ? "bg-bullish/20 text-bullish border border-bullish/30" : "bg-muted text-muted-foreground hover:text-foreground"}`}
              >
                {range.label}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-neutral">Not outcome-validated; not a trade signal</span>
        </div>
      )}

      {intraday && (
        <div className="space-y-1 rounded-md border border-neutral/30 bg-neutral/5 px-3 py-3" role="status">
          <p className="text-xs font-semibold text-neutral">INSUFFICIENT DATA / NO TRADE</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            The current feed is Yahoo Finance with unknown delay and unverified trading authorization. No confirmed setup, entry, probability, or intraday accuracy is shown until an authorized, timestamped candle feed and outcome history are configured.
          </p>
        </div>
      )}

      {isLoading ? (
        <div className="flex h-[420px] items-center justify-center text-sm text-muted-foreground" role="status">Loading chart data…</div>
      ) : chartData.length === 0 ? (
        <div className="flex h-[420px] items-center justify-center text-sm text-muted-foreground" role="status">
          {isError ? "Market chart data unavailable for this range." : "No market chart data is available for this range."}
        </div>
      ) : (
        <div ref={containerRef} className="h-[420px] w-full" />
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 rounded bg-primary" /> Actual Price</span>
        {!intraday && prediction && <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 rounded border-b-2 border-dashed border-bullish" /> Experimental AI Future</span>}
        {volumeAvailable ? <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-bullish/30" /> Volume</span> : <span>Volume unavailable from feed</span>}
      </div>
    </section>
  );
};

export default TradingViewChart;
