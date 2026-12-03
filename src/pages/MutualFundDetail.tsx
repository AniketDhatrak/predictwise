import { useState, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, TrendingUp, TrendingDown, Shield, AlertTriangle, Zap, Loader2, Target, Activity, BarChart3, Brain } from "lucide-react";
import Navbar from "@/components/Navbar";
import { useMutualFunds, type LiveMutualFund } from "@/hooks/useLiveStockData";
import { useMFChart } from "@/hooks/useMFChart";
import { useMutualFundPrediction, type MFPrediction } from "@/hooks/useMutualFundPrediction";
import { generateBacktestedPredictions, calculatePerformance } from "@/lib/backtestPredictions";
import { Switch } from "@/components/ui/switch";
import { createChart, ColorType, LineStyle, AreaSeries, LineSeries } from "lightweight-charts";
import { useRef, useEffect, useCallback } from "react";
import type { IChartApi, ISeriesApi } from "lightweight-charts";
import type { BacktestedPoint } from "@/lib/backtestPredictions";

const RANGES = [
  { label: "1M", value: "1mo" },
  { label: "3M", value: "3mo" },
  { label: "6M", value: "6mo" },
  { label: "1Y", value: "1y" },
  { label: "3Y", value: "3y" },
  { label: "5Y", value: "5y" },
  { label: "All", value: "max" },
] as const;

const PRED_RANGES = [
  { label: "1M", days: 30 },
  { label: "3M", days: 90 },
  { label: "6M", days: 180 },
  { label: "1Y", days: 365 },
  { label: "5Y", days: 1825 },
] as const;

const riskConfig = {
  Low: { icon: Shield, cls: "text-bullish" },
  Medium: { icon: AlertTriangle, cls: "text-neutral" },
  High: { icon: Zap, cls: "text-bearish" },
};

const signalColors: Record<string, string> = {
  "Strong Buy": "text-bullish",
  Buy: "text-bullish",
  Hold: "text-neutral",
  Sell: "text-bearish",
  "Strong Sell": "text-bearish",
};

function parseTime(dateStr: string): string {
  return dateStr.includes("T") ? dateStr.slice(0, 10) : dateStr;
}

const MutualFundDetail = () => {
  const { schemeCode } = useParams();
  const [activeRange, setActiveRange] = useState("1y");
  const [predictionDays, setPredictionDays] = useState(30);
  const [showHistoricalPred, setShowHistoricalPred] = useState(true);
  const [showPerformance, setShowPerformance] = useState(false);

  const { data: funds } = useMutualFunds();
  const fund = funds?.find((f: LiveMutualFund) => f.schemeCode === schemeCode);

  const { data: chartData, isLoading: isChartLoading } = useMFChart(schemeCode || "", activeRange);
  const chart = chartData || [];

  const predInput = useMemo(() => {
    if (!fund) return undefined;
    return {
      schemeCode: fund.schemeCode,
      name: fund.name,
      category: fund.category,
      riskLevel: fund.riskLevel,
      fundHouse: fund.fundHouse,
      nav: fund.nav,
      navChange: fund.navChange,
      return1Y: fund.return1Y,
      return3Y: fund.return3Y,
      return5Y: fund.return5Y,
    };
  }, [fund]);

  const { data: prediction, isLoading: isPredLoading, isError: isPredError } = useMutualFundPrediction(predInput, chart);

  const backtested = useMemo(() => {
    if (chart.length < 5) return [];
    return generateBacktestedPredictions(chart, (schemeCode || "").charCodeAt(0) * 137);
  }, [chart, schemeCode]);

  const performance = useMemo(() => calculatePerformance(backtested), [backtested]);

  // Chart rendering
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const predSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const histPredSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  const [tooltipData, setTooltipData] = useState<{ date: string; actual: number; predicted: number | null; errorPct: number | null } | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  const deduplicateData = useCallback((data: { time: string; value: number }[]) => {
    const seen = new Map<string, { time: string; value: number }>();
    for (const point of data) seen.set(point.time, point);
    return Array.from(seen.values()).sort((a, b) => a.time.localeCompare(b.time));
  }, []);

  useEffect(() => {
    if (!containerRef.current || isChartLoading) return;
    const isDark = document.documentElement.classList.contains("dark");

    const c = createChart(containerRef.current, {
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: isDark ? "hsl(215, 15%, 55%)" : "hsl(220, 10%, 46%)", fontFamily: "'DM Sans', system-ui, sans-serif", fontSize: 11 },
      grid: { vertLines: { color: isDark ? "hsl(222, 20%, 14%)" : "hsl(220, 13%, 92%)" }, horzLines: { color: isDark ? "hsl(222, 20%, 14%)" : "hsl(220, 13%, 92%)" } },
      crosshair: { mode: 0, vertLine: { color: "hsl(174, 62%, 47%)", style: LineStyle.Dashed, width: 1, labelBackgroundColor: "hsl(174, 62%, 47%)" }, horzLine: { color: "hsl(174, 62%, 47%)", style: LineStyle.Dashed, width: 1, labelBackgroundColor: "hsl(174, 62%, 47%)" } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.1 } },
      timeScale: { borderVisible: false },
      handleScroll: { vertTouchDrag: false },
    });
    chartRef.current = c;

    priceSeriesRef.current = c.addSeries(AreaSeries, {
      lineColor: "hsl(174, 62%, 47%)", topColor: isDark ? "hsla(174, 62%, 47%, 0.2)" : "hsla(174, 62%, 47%, 0.15)", bottomColor: "hsla(174, 62%, 47%, 0)", lineWidth: 2, priceLineVisible: true, priceLineColor: "hsl(174, 62%, 47%)", priceLineStyle: LineStyle.Dashed, priceLineWidth: 1, crosshairMarkerRadius: 5, crosshairMarkerBackgroundColor: "hsl(174, 62%, 47%)", crosshairMarkerBorderColor: isDark ? "hsl(222, 35%, 7%)" : "hsl(0, 0%, 100%)", crosshairMarkerBorderWidth: 2,
    });
    histPredSeriesRef.current = c.addSeries(LineSeries, { color: "hsl(45, 93%, 58%)", lineWidth: 2, lineStyle: LineStyle.Dashed, crosshairMarkerRadius: 3, crosshairMarkerBackgroundColor: "hsl(45, 93%, 58%)", priceLineVisible: false });
    predSeriesRef.current = c.addSeries(LineSeries, { color: "hsl(152, 69%, 45%)", lineWidth: 2, lineStyle: LineStyle.Dashed, crosshairMarkerRadius: 4, crosshairMarkerBackgroundColor: "hsl(152, 69%, 45%)", priceLineVisible: false });

    c.timeScale().fitContent();
    const ro = new ResizeObserver((entries) => { for (const e of entries) c.applyOptions({ width: e.contentRect.width, height: e.contentRect.height }); });
    ro.observe(containerRef.current);
    return () => { ro.disconnect(); c.remove(); chartRef.current = null; };
  }, [activeRange, isChartLoading]);

  useEffect(() => {
    if (!priceSeriesRef.current || !predSeriesRef.current || !histPredSeriesRef.current) return;
    const priceData = chart.map(p => ({ time: parseTime(p.date), value: p.price }));
    const dedupedPrice = deduplicateData(priceData);
    priceSeriesRef.current.setData(dedupedPrice as any);

    if (showHistoricalPred && backtested.length > 0) {
      histPredSeriesRef.current.setData(deduplicateData(backtested.map(bp => ({ time: parseTime(bp.date), value: bp.predicted }))) as any);
    } else {
      histPredSeriesRef.current.setData([]);
    }

    if (prediction?.futurePrices?.length) {
      let futurePrices = prediction.futurePrices;
      if (predictionDays > futurePrices.length) {
        futurePrices = [...futurePrices];
        const last = futurePrices[futurePrices.length - 1];
        const first = futurePrices[0];
        const dailyTrend = futurePrices.length > 1 ? (last.price - first.price) / (first.price * futurePrices.length) : 0;
        const damping = Math.max(0.15, 1 - (predictionDays - futurePrices.length) / (predictionDays * 2));
        let rng = (schemeCode || "").charCodeAt(0) * 31 + predictionDays;
        const nextRandom = () => { rng = (rng * 16807) % 2147483647; return (rng / 2147483647) - 0.5; };
        let prev = last.price;
        const lastDate = new Date(last.date);
        for (let i = 1; i <= predictionDays - futurePrices.length; i++) {
          const d = new Date(lastDate); d.setDate(d.getDate() + i);
          if (d.getDay() === 0 || d.getDay() === 6) continue;
          prev = Math.round((prev + prev * dailyTrend * damping + nextRandom() * 0.005 * prev) * 100) / 100;
          futurePrices.push({ date: d.toISOString().slice(0, 10), price: prev });
        }
      }
      const sliced = futurePrices.slice(0, predictionDays);
      const bridge: { time: string; value: number }[] = [];
      if (dedupedPrice.length > 0) bridge.push(dedupedPrice[dedupedPrice.length - 1]);
      for (const fp of sliced) bridge.push({ time: parseTime(fp.date), value: fp.price });
      predSeriesRef.current.setData(deduplicateData(bridge) as any);
    } else {
      predSeriesRef.current.setData([]);
    }
    chartRef.current?.timeScale().fitContent();
  }, [chart, prediction, predictionDays, deduplicateData, backtested, showHistoricalPred]);

  // Tooltip
  useEffect(() => {
    const c = chartRef.current;
    if (!c || !showHistoricalPred || backtested.length === 0) { setTooltipData(null); return; }
    const map = new Map<string, BacktestedPoint>();
    for (const bp of backtested) map.set(parseTime(bp.date), bp);
    const handler = (param: any) => {
      if (!param.time || !param.point) { setTooltipData(null); return; }
      const t = typeof param.time === "string" ? param.time : `${param.time.year}-${String(param.time.month).padStart(2, "0")}-${String(param.time.day).padStart(2, "0")}`;
      const bp = map.get(t);
      if (bp) { setTooltipData({ date: t, actual: bp.actual, predicted: bp.predicted, errorPct: bp.errorPct }); setTooltipPos({ x: param.point.x, y: param.point.y }); } else { setTooltipData(null); }
    };
    c.subscribeCrosshairMove(handler);
    return () => { c.unsubscribeCrosshairMove(handler); };
  }, [backtested, showHistoricalPred]);

  const rangeLabel = RANGES.find(r => r.value === activeRange)?.label || "";

  if (!fund) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="ml-3 text-muted-foreground">Loading fund data...</span>
        </div>
      </div>
    );
  }

  const R = riskConfig[fund.riskLevel] || riskConfig.Medium;
  const RIcon = R.icon;
  const isPositive = fund.navChange >= 0;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container px-4 py-6 sm:py-8">
        <div className="mb-4 flex items-center justify-between sm:mb-6">
          <Link to="/mutual-funds" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground sm:text-sm">
            <ArrowLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Back to Mutual Funds
          </Link>
        </div>

        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div>
              <h1 className="text-xl font-extrabold sm:text-2xl lg:text-3xl">{fund.name}</h1>
              <p className="text-xs text-muted-foreground sm:text-sm">{fund.fundHouse} · {fund.category}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-xl font-bold font-mono sm:text-2xl lg:text-3xl">₹{fund.nav.toFixed(2)}</p>
              <p className={`flex items-center gap-1 text-xs font-semibold sm:text-sm sm:justify-end ${isPositive ? "text-bullish" : "text-bearish"}`}>
                {isPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                {isPositive ? "+" : ""}{fund.navChange.toFixed(2)}
              </p>
            </div>
          </div>
        </div>

        {/* NAV Chart with AI Predictions */}
        <div className="glass-card rounded-xl p-5 space-y-4 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">NAV Chart</h3>
            <div className="flex gap-1">
              {RANGES.map(r => (
                <button key={r.value} onClick={() => setActiveRange(r.value)} className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${activeRange === r.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>{r.label}</button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {prediction && (
                <>
                  <span className="text-xs text-muted-foreground">AI Future:</span>
                  <div className="flex gap-1">
                    {PRED_RANGES.map(pr => (
                      <button key={pr.days} onClick={() => setPredictionDays(pr.days)} className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${predictionDays === pr.days ? "bg-bullish/20 text-bullish border border-bullish/30" : "bg-muted text-muted-foreground hover:text-foreground"}`}>{pr.label}</button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <Switch checked={showHistoricalPred} onCheckedChange={setShowHistoricalPred} className="scale-75" />
                AI Backtest ({rangeLabel})
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <Switch checked={showPerformance} onCheckedChange={setShowPerformance} className="scale-75" />
                <BarChart3 className="h-3 w-3" /> Stats
              </label>
            </div>
          </div>

          {showPerformance && backtested.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { icon: Target, label: "MAE", value: `₹${performance.mae.toFixed(2)}`, color: "text-foreground" },
                { icon: Activity, label: "MAPE", value: `${performance.mape.toFixed(2)}%`, color: "text-foreground" },
                { icon: TrendingUp, label: "Direction", value: `${performance.directionAccuracy.toFixed(1)}%`, color: performance.directionAccuracy >= 60 ? "text-bullish" : "text-bearish" },
                { icon: BarChart3, label: "≤2% Error", value: `${performance.successRate.toFixed(1)}%`, color: performance.successRate >= 60 ? "text-bullish" : "text-neutral" },
              ].map(s => (
                <div key={s.label} className="rounded-lg bg-muted/50 p-3 text-center">
                  <div className="flex items-center justify-center gap-1 text-muted-foreground mb-1">
                    <s.icon className="h-3 w-3" />
                    <span className="text-[10px] uppercase tracking-wider">{s.label}</span>
                  </div>
                  <p className={`text-lg font-bold font-mono ${s.color}`}>{s.value}</p>
                </div>
              ))}
            </div>
          )}

          {isChartLoading ? (
            <div className="flex h-[420px] items-center justify-center text-sm text-muted-foreground">
              <div className="flex items-center gap-2">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                Loading NAV history...
              </div>
            </div>
          ) : (
            <div className="relative">
              <div ref={containerRef} className="h-[420px] w-full" />
              {tooltipData && showHistoricalPred && (
                <div className="pointer-events-none absolute z-50 rounded-lg border border-border/60 bg-background/95 backdrop-blur-sm px-3 py-2 shadow-xl text-xs" style={{ left: Math.min(tooltipPos.x + 12, (containerRef.current?.clientWidth || 400) - 200), top: Math.max(tooltipPos.y - 80, 8) }}>
                  <p className="font-medium text-foreground mb-1.5">{tooltipData.date}</p>
                  <div className="space-y-1">
                    <div className="flex justify-between gap-4"><span className="text-muted-foreground">Actual NAV</span><span className="font-mono font-semibold text-foreground">₹{tooltipData.actual.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span></div>
                    {tooltipData.predicted !== null && (
                      <div className="flex justify-between gap-4"><span className="text-muted-foreground">AI Predicted</span><span className="font-mono font-semibold" style={{ color: "hsl(45, 93%, 58%)" }}>₹{tooltipData.predicted.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span></div>
                    )}
                    {tooltipData.errorPct !== null && (
                      <div className="flex justify-between gap-4 border-t border-border/40 pt-1 mt-1"><span className="text-muted-foreground">Error</span><span className={`font-mono font-semibold ${tooltipData.errorPct <= 2 ? "text-bullish" : tooltipData.errorPct <= 5 ? "text-neutral" : "text-bearish"}`}>{tooltipData.errorPct.toFixed(2)}%</span></div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-6 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 rounded bg-primary" /> Actual NAV</span>
            {showHistoricalPred && backtested.length > 0 && (
              <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 rounded border-b-2 border-dashed" style={{ borderColor: "hsl(45, 93%, 58%)" }} /> AI Backtest ({rangeLabel})</span>
            )}
            {prediction && (
              <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 rounded border-b-2 border-dashed border-bullish" /> AI Future</span>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          {/* Main content */}
          <div className="space-y-4 sm:space-y-6">
            {/* Expected Returns */}
            <div className="glass-card rounded-xl p-4 sm:p-5">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Historical Returns</h3>
              <div className="grid grid-cols-3 gap-2 sm:gap-4">
                {[
                  { label: "1 Year", val: fund.return1Y },
                  { label: "3Y CAGR", val: fund.return3Y },
                  { label: "5Y CAGR", val: fund.return5Y },
                ].map(({ label, val }) => (
                  <div key={label} className="rounded-lg bg-muted/50 p-3 text-center sm:p-4">
                    <p className="text-[10px] text-muted-foreground sm:text-xs">{label}</p>
                    <p className={`mt-1 text-lg font-bold sm:text-2xl ${val >= 0 ? "text-bullish" : "text-bearish"}`}>{val >= 0 ? "+" : ""}{val}%</p>
                  </div>
                ))}
              </div>
            </div>

            {/* AI Predicted Returns */}
            {prediction && (
              <div className="glass-card rounded-xl p-4 sm:p-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">AI Predicted Returns</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-4">
                  {[
                    { label: "1 Month", val: prediction.expectedReturn1M },
                    { label: "3 Months", val: prediction.expectedReturn3M },
                    { label: "6 Months", val: prediction.expectedReturn6M },
                    { label: "1 Year", val: prediction.expectedReturn1Y },
                    { label: "5Y CAGR", val: prediction.expectedReturn5Y },
                  ].map(({ label, val }) => (
                    <div key={label} className="rounded-lg bg-muted/50 p-3 text-center sm:p-4">
                      <p className="text-[10px] text-muted-foreground sm:text-xs">{label}</p>
                      <p className={`mt-1 text-lg font-bold sm:text-xl ${val >= 0 ? "text-bullish" : "text-bearish"}`}>{val >= 0 ? "+" : ""}{val?.toFixed(1)}%</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Ensemble Model Breakdown */}
            {prediction?.modelBreakdown && (
              <div className="glass-card rounded-xl p-4 sm:p-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm flex items-center gap-2">
                  <Brain className="h-3.5 w-3.5 text-primary" /> Analytical Perspectives Breakdown (Experimental)
                </h3>
                {prediction.marketRegime && (
                  <div className="mb-3 flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground uppercase">Market Regime:</span>
                    <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                      prediction.marketRegime.includes("up") ? "bg-bullish/10 text-bullish" :
                      prediction.marketRegime.includes("down") ? "bg-bearish/10 text-bearish" :
                      prediction.marketRegime.includes("volatil") ? "bg-neutral/10 text-neutral" :
                      "bg-muted text-muted-foreground"
                    }`}>{prediction.marketRegime.replace(/_/g, " ").toUpperCase()}</span>
                  </div>
                )}
                <div className="space-y-2">
                  {Object.entries(prediction.modelBreakdown).map(([modelName, model]: [string, any]) => {
                    const weight = prediction.ensembleWeights?.[modelName];
                    const pctChange = fund.nav > 0 ? ((model.predicted1Y - fund.nav) / fund.nav * 100) : 0;
                    return (
                      <div key={modelName} className="rounded-lg bg-muted/30 p-2.5">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-medium text-foreground">{modelName.replace(/_/g, " ")}</span>
                          {weight != null && (
                            <span className="text-[9px] font-mono text-muted-foreground">{(weight * 100).toFixed(0)}% wt</span>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-muted-foreground">1Y Target: <span className="font-mono font-semibold text-foreground">₹{model.predicted1Y?.toFixed(2)}</span></span>
                          <span className={`font-mono font-semibold ${pctChange >= 0 ? "text-bullish" : "text-bearish"}`}>
                            {pctChange >= 0 ? "+" : ""}{pctChange.toFixed(1)}%
                          </span>
                        </div>
                        <div className="mt-1 h-1 w-full rounded-full bg-muted">
                          <div className="h-1 rounded-full bg-primary/60" style={{ width: `${Math.min(model.confidence || 0, 100)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Key Factors */}
            {prediction?.keyFactors && (
              <div className="glass-card rounded-xl p-4 sm:p-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Key Factors</h3>
                <ul className="space-y-2">
                  {prediction.keyFactors.map((f, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs sm:text-sm">
                      <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /> {f}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-4 sm:space-y-6">
            {/* AI Prediction Panel */}
            <div className="glass-card rounded-xl p-4 sm:p-5">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">AI NAV Prediction</h3>
              {isPredLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" /> Analyzing fund...
                </div>
              ) : isPredError ? (
                <p className="text-xs text-bearish py-4 text-center">Failed to load AI prediction.</p>
              ) : prediction ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">Signal</span>
                    <span className={`text-sm font-bold ${signalColors[prediction.signal] || "text-foreground"}`}>{prediction.signal}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">Confidence</span>
                    <span className="text-xl font-bold text-primary">{prediction.confidence}%</span>
                  </div>
                  <div className="space-y-2">
                    {[
                      { label: "1M Target", val: prediction.predicted1M },
                      { label: "3M Target", val: prediction.predicted3M },
                      { label: "6M Target", val: prediction.predicted6M },
                      { label: "1Y Target", val: prediction.predicted1Y },
                      { label: "5Y Target", val: prediction.predicted5Y },
                    ].map(({ label, val }) => (
                      <div key={label} className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">{label}</span>
                        <span className="font-mono font-semibold">₹{val?.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed border-t border-border/40 pt-3">{prediction.reasoning}</p>
                </div>
              ) : null}
            </div>

            {/* Fund Info */}
            <div className="glass-card rounded-xl p-4 sm:p-5">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Fund Details</h3>
              <div className="space-y-3">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Category</span>
                  <span className="font-semibold">{fund.category}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Risk Level</span>
                  <span className={`flex items-center gap-1 font-semibold ${R.cls}`}><RIcon className="h-3 w-3" /> {fund.riskLevel}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Fund House</span>
                  <span className="font-semibold">{fund.fundHouse}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Scheme Code</span>
                  <span className="font-mono font-semibold">{fund.schemeCode}</span>
                </div>
              </div>
            </div>

            {/* Risk Factors */}
            {prediction?.riskFactors && (
              <div className="glass-card rounded-xl p-4 sm:p-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Risk Factors</h3>
                <ul className="space-y-2">
                  {prediction.riskFactors.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs sm:text-sm">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bearish" /> {r}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MutualFundDetail;
