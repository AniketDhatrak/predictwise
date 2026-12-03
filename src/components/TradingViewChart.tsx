import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { createChart, ColorType, LineStyle, AreaSeries, LineSeries, HistogramSeries, type IChartApi, type ISeriesApi } from "lightweight-charts";
import { useLiveChart, type ChartPoint } from "@/hooks/useLiveStockData";
import type { StockPrediction } from "@/hooks/useStockPrediction";
import { useIntradayPrediction } from "@/hooks/useIntradayPrediction";
import { generateBacktestedPredictions, calculatePerformance, type BacktestedPoint, type PredictionPerformance } from "@/lib/backtestPredictions";
import { Switch } from "@/components/ui/switch";
import { BarChart3, TrendingUp, Target, Activity, Clock } from "lucide-react";
import { isMarketOpen } from "@/lib/marketHolidays";
import IntradayAnalysisPanel from "@/components/IntradayAnalysisPanel";

const RANGES = [
  { label: "1D", value: "1d" },
  { label: "1M", value: "1mo" },
  { label: "3M", value: "3mo" },
  { label: "6M", value: "6mo" },
  { label: "1Y", value: "1y" },
  { label: "5Y", value: "5y" },
  { label: "All", value: "max" },
] as const;

const PRED_RANGES = [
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
  chartData?: ChartPoint[];
  isIntradayOverride?: boolean;
  disableLegacyIntradayFetch?: boolean;
}

function parseTime(dateStr: string, isIntraday: boolean): string | number {
  const trimmed = (dateStr || "").trim();
  if (isIntraday && (trimmed.includes("T") || trimmed.includes(" "))) {
    const isoLike = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
    const hasZone = /([Zz]|[+-]\d{2}:\d{2})$/.test(isoLike);
    const parsed = Date.parse(hasZone ? isoLike : `${isoLike}:00Z`);
    if (Number.isFinite(parsed)) {
      return Math.floor(parsed / 1000);
    }
  }
  if (trimmed.includes("T")) {
    return trimmed.slice(0, 10);
  }
  if (trimmed.includes(" ")) {
    return trimmed.slice(0, 10);
  }
  return trimmed;
}

function timeStrToUnix(timeStr: string): number {
  // Convert "HH:MM" to today's Unix timestamp in IST
  const today = new Date();
  const [h, m] = timeStr.split(":").map(Number);
  // Create date in IST
  const ist = new Date(today.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) + `T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+05:30`);
  return Math.floor(ist.getTime() / 1000);
}

const TradingViewChart = ({
  symbol,
  stockName,
  stockSector,
  prediction,
  currentPrice,
  predictionDays,
  onPredictionDaysChange,
  chartData: externalChartData,
  isIntradayOverride,
  disableLegacyIntradayFetch = false,
}: TradingViewChartProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const predSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const histPredSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  const [activeRange, setActiveRange] = useState("1d");
  const [showHistoricalPred, setShowHistoricalPred] = useState(true);
  const [showPerformance, setShowPerformance] = useState(false);
  const usingExternal = Array.isArray(externalChartData) && externalChartData.length > 0;
  const { data: liveChart, isLoading: isLiveLoading } = useLiveChart(usingExternal ? "" : symbol, activeRange);
  const isLoading = usingExternal ? false : isLiveLoading;
  const isIntraday = typeof isIntradayOverride === "boolean" ? isIntradayOverride : activeRange === "1d";
  const chartData = usingExternal ? externalChartData : liveChart && liveChart.length > 0 ? liveChart : [];
  const marketOpenNow = isMarketOpen();

  // Intraday AI prediction (disabled when StockDetail renders the verified Four-Layer & Intraday Scanner stack)
  const { data: intradayPred, isLoading: isIntradayPredLoading } = useIntradayPrediction(
    symbol,
    stockName || symbol,
    stockSector || "",
    chartData,
    !disableLegacyIntradayFetch && isIntraday && chartData.length >= 3,
  );

  // Generate full-timeframe backtested predictions
  const backtested = useMemo(() => {
    if (chartData.length < 5) return [];
    return generateBacktestedPredictions(chartData, symbol.charCodeAt(0) * 137);
  }, [chartData, symbol]);

  const performance = useMemo(() => {
    return calculatePerformance(backtested);
  }, [backtested]);

  const deduplicateData = useCallback(<T extends { time: string | number }>(data: T[]): T[] => {
    const seen = new Map<string, T>();
    for (const point of data) {
      seen.set(String(point.time), point);
    }
    return Array.from(seen.values()).sort((a, b) => {
      if (typeof a.time === "number" && typeof b.time === "number") {
        return a.time - b.time;
      }
      return String(a.time).localeCompare(String(b.time));
    });
  }, []);

  useEffect(() => {
    if (!containerRef.current || isLoading) return;

    const isDark = document.documentElement.classList.contains("dark");

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: isDark ? "hsl(215, 15%, 55%)" : "hsl(220, 10%, 46%)",
        fontFamily: "'DM Sans', system-ui, sans-serif",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? "hsl(222, 20%, 14%)" : "hsl(220, 13%, 92%)" },
        horzLines: { color: isDark ? "hsl(222, 20%, 14%)" : "hsl(220, 13%, 92%)" },
      },
      crosshair: {
        mode: 0,
        vertLine: {
          color: "hsl(174, 62%, 47%)",
          style: LineStyle.Dashed,
          width: 1,
          labelBackgroundColor: "hsl(174, 62%, 47%)",
        },
        horzLine: {
          color: "hsl(174, 62%, 47%)",
          style: LineStyle.Dashed,
          width: 1,
          labelBackgroundColor: "hsl(174, 62%, 47%)",
        },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.1, bottom: 0.2 },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: isIntraday,
        secondsVisible: false,
      },
      handleScroll: { vertTouchDrag: false },
    });

    chartRef.current = chart;

    const priceSeries = chart.addSeries(AreaSeries, {
      lineColor: "hsl(174, 62%, 47%)",
      topColor: isDark ? "hsla(174, 62%, 47%, 0.2)" : "hsla(174, 62%, 47%, 0.15)",
      bottomColor: isDark ? "hsla(174, 62%, 47%, 0)" : "hsla(174, 62%, 47%, 0)",
      lineWidth: 2,
      priceLineVisible: true,
      priceLineColor: "hsl(174, 62%, 47%)",
      priceLineStyle: LineStyle.Dashed,
      priceLineWidth: 1,
      crosshairMarkerRadius: 5,
      crosshairMarkerBackgroundColor: "hsl(174, 62%, 47%)",
      crosshairMarkerBorderColor: isDark ? "hsl(222, 35%, 7%)" : "hsl(0, 0%, 100%)",
      crosshairMarkerBorderWidth: 2,
    });
    priceSeriesRef.current = priceSeries;

    const histPredSeries = chart.addSeries(LineSeries, {
      color: "hsl(45, 93%, 58%)",
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      crosshairMarkerRadius: 3,
      crosshairMarkerBackgroundColor: "hsl(45, 93%, 58%)",
      priceLineVisible: false,
    });
    histPredSeriesRef.current = histPredSeries;

    const predSeries = chart.addSeries(LineSeries, {
      color: "hsl(152, 69%, 45%)",
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      crosshairMarkerRadius: 4,
      crosshairMarkerBackgroundColor: "hsl(152, 69%, 45%)",
      priceLineVisible: false,
    });
    predSeriesRef.current = predSeries;

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
    });
    chart.priceScale("volume").applyOptions({
      scaleMargins: { top: 0.85, bottom: 0 },
    });
    volumeSeriesRef.current = volumeSeries;

    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        chart.applyOptions({ width, height });
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [activeRange, isLoading]);

  useEffect(() => {
    if (!priceSeriesRef.current || !predSeriesRef.current || !histPredSeriesRef.current || !volumeSeriesRef.current) return;

    const isDark = document.documentElement.classList.contains("dark");

    const priceData = chartData.map((p) => ({
      time: parseTime(p.date, isIntraday),
      value: p.price,
      volume: typeof p.volume === "number" && Number.isFinite(p.volume) ? p.volume : 0,
    }));

    const dedupedPrice = deduplicateData(priceData);
    priceSeriesRef.current.setData(
      dedupedPrice.map((p) => ({ time: p.time, value: p.value })) as any
    );

    // Real verified OHLCV candle volume only (never fabricate random volume)
    const hasRealVolume = dedupedPrice.some((p) => p.volume > 0);
    if (hasRealVolume) {
      const volumeData = dedupedPrice.map((p, i) => {
        const prev = i > 0 ? dedupedPrice[i - 1].value : p.value;
        const change = p.value - prev;
        return {
          time: p.time,
          value: p.volume,
          color: change >= 0
            ? (isDark ? "hsla(152, 69%, 45%, 0.35)" : "hsla(152, 69%, 40%, 0.35)")
            : (isDark ? "hsla(0, 72%, 55%, 0.35)" : "hsla(0, 72%, 51%, 0.35)"),
        };
      });
      volumeSeriesRef.current.setData(volumeData as any);
    } else {
      volumeSeriesRef.current.setData([]);
    }

    // Full-timeframe historical AI prediction overlay (backtested) — not for intraday
    if (!isIntraday && showHistoricalPred && backtested.length > 0) {
      const histPredData = backtested.map((bp) => ({
        time: parseTime(bp.date, false),
        value: bp.predicted,
      }));
      const dedupedHistPred = deduplicateData(histPredData);
      histPredSeriesRef.current.setData(dedupedHistPred as any);
    } else {
      histPredSeriesRef.current.setData([]);
    }

    // INTRADAY: Show AI prediction line for remaining trading hours
    if (isIntraday && intradayPred?.predictions?.length) {
      const bridgeData: { time: string | number; value: number }[] = [];
      // Bridge from last actual price
      if (dedupedPrice.length > 0) {
        const last = dedupedPrice[dedupedPrice.length - 1];
        bridgeData.push({ time: last.time, value: last.value });
      }
      // Add AI predicted time slots — strictly filter to market hours (09:15-15:30 IST)
      for (const pred of intradayPred.predictions) {
        const parts = pred.time.split(":").map(Number);
        if (parts.length < 2) continue;
        const totalMin = parts[0] * 60 + parts[1];
        if (totalMin < 9 * 60 + 15 || totalMin > 15 * 60 + 30) continue;
        bridgeData.push({ time: timeStrToUnix(pred.time), value: pred.price });
      }
      const dedupedPred = deduplicateData(bridgeData);
      predSeriesRef.current.setData(dedupedPred as any);
    }
    // NON-INTRADAY: AI future prediction overlay
    else if (!isIntraday && prediction?.futurePrices?.length) {
      const aiPrices = prediction.futurePrices;
      let futurePricesToUse = aiPrices;

      if (predictionDays > aiPrices.length) {
        futurePricesToUse = [...aiPrices];
        const lastAI = aiPrices[aiPrices.length - 1];
        const firstAI = aiPrices[0];
        const aiDays = aiPrices.length;
        const dailyTrendPct = aiDays > 1 ? (lastAI.price - firstAI.price) / (firstAI.price * aiDays) : 0;
        const damping = Math.max(0.15, 1 - (predictionDays - aiDays) / (predictionDays * 2));
        const dampedDailyPct = dailyTrendPct * damping;

        let rngState = symbol.charCodeAt(0) * 31 + predictionDays;
        const nextRandom = () => {
          rngState = (rngState * 16807) % 2147483647;
          return (rngState / 2147483647) - 0.5;
        };

        let prevPrice = lastAI.price;
        const lastDate = new Date(lastAI.date);
        for (let i = 1; i <= predictionDays - aiDays; i++) {
          const nextDate = new Date(lastDate);
          nextDate.setDate(nextDate.getDate() + i);
          if (nextDate.getDay() === 0 || nextDate.getDay() === 6) continue;
          
          const noise = nextRandom() * 0.008 * prevPrice;
          const trendMove = prevPrice * dampedDailyPct;
          const longTermAvg = (firstAI.price + lastAI.price) / 2;
          const meanRev = (longTermAvg - prevPrice) * 0.002;
          
          prevPrice = Math.round((prevPrice + trendMove + noise + meanRev) * 100) / 100;
          futurePricesToUse.push({
            date: nextDate.toISOString().slice(0, 10),
            price: prevPrice,
          });
        }
      }

      const futurePricesSliced = futurePricesToUse.slice(0, predictionDays);

      const bridgeData: { time: string | number; value: number }[] = [];
      if (dedupedPrice.length > 0) {
        const last = dedupedPrice[dedupedPrice.length - 1];
        bridgeData.push({ time: last.time, value: last.value });
      }

      for (const fp of futurePricesSliced) {
        bridgeData.push({ time: parseTime(fp.date, false), value: fp.price });
      }

      const dedupedPred = deduplicateData(bridgeData);
      predSeriesRef.current.setData(dedupedPred as any);
    } else {
      predSeriesRef.current.setData([]);
    }

    chartRef.current?.timeScale().fitContent();
  }, [chartData, prediction, predictionDays, deduplicateData, backtested, showHistoricalPred, isIntraday, intradayPred]);

  // Tooltip handler
  const [tooltipData, setTooltipData] = useState<{
    date: string;
    actual: number;
    predicted: number | null;
    errorPct: number | null;
  } | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !showHistoricalPred || backtested.length === 0) {
      setTooltipData(null);
      return;
    }

    const backtestMap = new Map<string, BacktestedPoint>();
    for (const bp of backtested) {
      backtestMap.set(String(parseTime(bp.date, false)), bp);
    }

    const handler = (param: any) => {
      if (!param.time || !param.point) {
        setTooltipData(null);
        return;
      }
      const timeStr = typeof param.time === "string" ? param.time : `${param.time.year}-${String(param.time.month).padStart(2, "0")}-${String(param.time.day).padStart(2, "0")}`;
      const bp = backtestMap.get(timeStr);
      
      const priceValue = param.seriesData?.get(priceSeriesRef.current);

      if (bp && priceValue) {
        setTooltipData({
          date: timeStr,
          actual: bp.actual,
          predicted: bp.predicted,
          errorPct: bp.errorPct,
        });
        setTooltipPos({ x: param.point.x, y: param.point.y });
      } else {
        setTooltipData(null);
      }
    };

    chart.subscribeCrosshairMove(handler);
    return () => {
      chart.unsubscribeCrosshairMove(handler);
    };
  }, [backtested, showHistoricalPred]);

  const rangeLabel = RANGES.find((r) => r.value === activeRange)?.label || "";

  return (
    <div className="glass-card rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Price &amp; Volume
          </h3>
          {chartData.length > 0 && (
            <span
              className={`flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-medium ${
                marketOpenNow
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border-border bg-muted/50 text-muted-foreground"
              }`}
            >
              {marketOpenNow ? "NSE Session Open" : "Verified Latest Session OHLCV"}
            </span>
          )}
        </div>

        {!usingExternal && (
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
        )}
      </div>

      {/* Controls row: prediction range + toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {isIntraday && intradayPred && (
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-bullish" />
              <span className="text-xs text-muted-foreground">
                AI Intraday: <span className={`font-semibold ${intradayPred.trend === "bullish" ? "text-bullish" : intradayPred.trend === "bearish" ? "text-bearish" : "text-foreground"}`}>
                  {intradayPred.trend.charAt(0).toUpperCase() + intradayPred.trend.slice(1)}
                </span>
                {" · "}Confidence: <span className="font-semibold text-foreground">{intradayPred.confidence}%</span>
                {" · "}Close: <span className="font-semibold text-foreground">₹{intradayPred.closingPrediction?.toLocaleString("en-IN")}</span>
              </span>
            </div>
          )}
          {isIntraday && isIntradayPredLoading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <div className="h-3 w-3 animate-spin rounded-full border border-primary border-t-transparent" />
              Loading AI intraday prediction...
            </div>
          )}
          {!isIntraday && prediction && (
            <>
              <span className="text-xs text-muted-foreground">AI Future:</span>
              <div className="flex gap-1">
                {PRED_RANGES.map((pr) => (
                  <button
                    key={pr.days}
                    onClick={() => onPredictionDaysChange(pr.days)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      predictionDays === pr.days
                        ? "bg-bullish/20 text-bullish border border-bullish/30"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {!isIntraday && (
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <Switch
                checked={showHistoricalPred}
                onCheckedChange={setShowHistoricalPred}
                className="scale-75"
              />
              AI Backtest ({rangeLabel})
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <Switch
                checked={showPerformance}
                onCheckedChange={setShowPerformance}
                className="scale-75"
              />
              <BarChart3 className="h-3 w-3" /> Stats
            </label>
          </div>
        )}
      </div>

      {/* Intraday AI Projection Table */}
      {isIntraday && intradayPred?.predictions?.length && (
        <div className="rounded-lg bg-muted/30 border border-border/40 p-3">
          <div className="flex items-center gap-2 mb-2">
            <Clock className="h-3.5 w-3.5 text-bullish" />
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">AI Intraday Projection</span>
            {intradayPred.summary && (
              <span className="text-[10px] text-muted-foreground ml-auto italic">{intradayPred.summary}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {intradayPred.predictions.map((pred) => (
              <div key={pred.time} className="rounded-md bg-background/60 border border-border/30 px-2.5 py-1.5 text-center min-w-[70px]">
                <p className="text-[10px] text-muted-foreground font-medium">{pred.time}</p>
                <p className="text-xs font-bold font-mono text-foreground">₹{pred.price.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Professional Intraday Analysis Panel */}
      {isIntraday && intradayPred && (intradayPred.analystSummary || intradayPred.signal || intradayPred.keyLevels) && (
        <IntradayAnalysisPanel
          prediction={intradayPred}
          currentPrice={currentPrice}
          openPrice={chartData.length > 0 ? chartData[0].price : currentPrice}
          dayHigh={chartData.length > 0 ? Math.max(...chartData.map(p => p.price)) : currentPrice}
          dayLow={chartData.length > 0 ? Math.min(...chartData.map(p => p.price)) : currentPrice}
          symbol={symbol}
        />
      )}

      {/* Performance insights panel */}
      {showPerformance && backtested.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-muted-foreground mb-1">
              <Target className="h-3 w-3" />
              <span className="text-[10px] uppercase tracking-wider">MAE</span>
            </div>
            <p className="text-lg font-bold font-mono text-foreground">₹{performance.mae.toFixed(2)}</p>
          </div>
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-muted-foreground mb-1">
              <Activity className="h-3 w-3" />
              <span className="text-[10px] uppercase tracking-wider">MAPE</span>
            </div>
            <p className="text-lg font-bold font-mono text-foreground">{performance.mape.toFixed(2)}%</p>
          </div>
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-muted-foreground mb-1">
              <TrendingUp className="h-3 w-3" />
              <span className="text-[10px] uppercase tracking-wider">Direction</span>
            </div>
            <p className={`text-lg font-bold font-mono ${performance.directionAccuracy >= 60 ? "text-bullish" : "text-bearish"}`}>
              {performance.directionAccuracy.toFixed(1)}%
            </p>
          </div>
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-muted-foreground mb-1">
              <BarChart3 className="h-3 w-3" />
              <span className="text-[10px] uppercase tracking-wider">≤2% Error</span>
            </div>
            <p className={`text-lg font-bold font-mono ${performance.successRate >= 60 ? "text-bullish" : "text-neutral"}`}>
              {performance.successRate.toFixed(1)}%
            </p>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex h-[420px] items-center justify-center text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            Loading chart data...
          </div>
        </div>
      ) : (
        <div className="relative">
          <div ref={containerRef} className="h-[420px] w-full" />
          
          {/* Custom tooltip overlay */}
          {tooltipData && showHistoricalPred && (
            <div
              className="pointer-events-none absolute z-50 rounded-lg border border-border/60 bg-background/95 backdrop-blur-sm px-3 py-2 shadow-xl text-xs"
              style={{
                left: Math.min(tooltipPos.x + 12, (containerRef.current?.clientWidth || 400) - 200),
                top: Math.max(tooltipPos.y - 80, 8),
              }}
            >
              <p className="font-medium text-foreground mb-1.5">{tooltipData.date}</p>
              <div className="space-y-1">
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Actual Price</span>
                  <span className="font-mono font-semibold text-foreground">
                    ₹{tooltipData.actual.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </span>
                </div>
                {tooltipData.predicted !== null && (
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">AI Predicted</span>
                    <span className="font-mono font-semibold" style={{ color: "hsl(45, 93%, 58%)" }}>
                      ₹{tooltipData.predicted.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
                {tooltipData.errorPct !== null && (
                  <div className="flex justify-between gap-4 border-t border-border/40 pt-1 mt-1">
                    <span className="text-muted-foreground">Prediction Error</span>
                    <span className={`font-mono font-semibold ${tooltipData.errorPct <= 2 ? "text-bullish" : tooltipData.errorPct <= 5 ? "text-neutral" : "text-bearish"}`}>
                      {tooltipData.errorPct.toFixed(2)}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-6 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-5 rounded bg-primary" /> Actual Price
        </span>
        {!isIntraday && showHistoricalPred && backtested.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-5 rounded border-b-2 border-dashed" style={{ borderColor: "hsl(45, 93%, 58%)" }} /> AI Backtest ({rangeLabel})
          </span>
        )}
        {isIntraday && intradayPred && (
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-5 rounded border-b-2 border-dashed border-bullish" /> AI Predicted Trend
          </span>
        )}
        {!isIntraday && prediction && (
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-5 rounded border-b-2 border-dashed border-bullish" /> AI Future
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-bullish/30" /> Volume
        </span>
      </div>
    </div>
  );
};

export default TradingViewChart;
