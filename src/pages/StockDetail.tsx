import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  AlertTriangle,
  Wifi,
  ShieldAlert,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import TradingViewChart from "@/components/TradingViewChart";
import PredictedLineChart from "@/components/PredictedLineChart";
import IntradayTechnicalSetupChart from "@/components/IntradayTechnicalSetupChart";
import NextDayForecastCard from "@/components/NextDayForecastCard";
import UniversalStockAnalysisPanel from "@/components/UniversalStockAnalysisPanel";
import BacktestingPanel from "@/components/BacktestingPanel";
import FourLayerAnalysisPanel from "@/components/FourLayerAnalysisPanel";
import RiskTradePlanner from "@/components/RiskTradePlanner";
import AiTechnicalSetupPanel from "@/components/AiTechnicalSetupPanel";
import MultiAiConsensusPanel, {
  type MultiAiConsensusApiPayload,
} from "@/components/MultiAiConsensusPanel";
import YahooHistoricalDataPanel from "@/components/YahooHistoricalDataPanel";
import TradingAgentsTeamPanel from "@/components/TradingAgentsTeamPanel";
import type { AiTechnicalSetupAndPredictionOutput } from "@/lib/aiTechnicalSetupEngine";
import type { OHLCVCandle } from "@/lib/indicators";
import type { FourLayerReconciliation } from "@/lib/fourLayerEngine";
import type { MutuallyExclusiveTradeProbabilities } from "@/lib/probabilityEngine";
import type { FnoCashSpilloverReport } from "@/lib/phase5Engine";
import type {
  IntradayFeatureSet,
  IntradayTradeSignal,
  UniversalStockAnalysisResult,
} from "@/lib/intradayEngine";
import type {
  NextDayForecastResult,
  IntradayTechnicalSetup,
} from "@/lib/nextDayAndTechnicalEngine";
import { apiFetch } from "@/lib/apiClient";

interface OhlcvApiResponse {
  symbol: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  candles: OHLCVCandle[];
  quote: {
    price: number;
    previousClose: number;
    change: number;
    changePct: number;
    dayHigh: number;
    dayLow: number;
    volume: number;
  } | null;
  source: string;
  isDelayed: boolean;
  delayNotice: string;
  fetchedAt: string;
  receivedAt?: string;
  dataTimestamp?: string;
  lastCompletedCandleAt?: string | null;
  delayMs?: number;
  missingCandleCount?: number;
  formingCandleDropped?: boolean;
  latencyMs: number;
  signalsDisabled: boolean;
  signalsDisabledReason: string | null;
  indicators: IntradayFeatureSet;
}

interface FourLayerApiResponse {
  symbol: string;
  name: string;
  sector: string;
  dataSource: string;
  delayNotice: string;
  aiModelUsed: string;
  reconciliation: FourLayerReconciliation;
  tradeProbabilities: MutuallyExclusiveTradeProbabilities;
}

interface UniversalAnalysisApiResponse {
  symbol: string;
  inTop6Recommendation: boolean;
  source: string;
  delayNotice: string;
  fetchedAt: string;
  fnoCashSpillover?: FnoCashSpilloverReport;
  analysis: UniversalStockAnalysisResult;
}

interface NextDayAndTechnicalApiResponse {
  symbol: string;
  source: string;
  intradaySource: string | null;
  fetchedAt: string;
  forecast: NextDayForecastResult;
  technicalSetup: IntradayTechnicalSetup;
}

export default function StockDetail() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const symbol = (id || "RELIANCE").trim().toUpperCase();
  const customHeadline = searchParams.get("headline") || "";

  const [timeframe, setTimeframe] = useState<"5m" | "15m" | "1d">("5m");
  const [ohlcv, setOhlcv] = useState<OhlcvApiResponse | null>(null);
  const [dailyOhlcv, setDailyOhlcv] = useState<OhlcvApiResponse | null>(null);
  const [fourLayer, setFourLayer] = useState<FourLayerApiResponse | null>(null);
  const [universalAnalysis, setUniversalAnalysis] = useState<UniversalAnalysisApiResponse | null>(null);
  const [nextDayTech, setNextDayTech] = useState<NextDayAndTechnicalApiResponse | null>(null);
  const [aiTechSetup, setAiTechSetup] = useState<AiTechnicalSetupAndPredictionOutput | null>(null);
  const [multiAiConsensus, setMultiAiConsensus] = useState<MultiAiConsensusApiPayload | null>(null);
  const [selectedPlannerSignal, setSelectedPlannerSignal] = useState<IntradayTradeSignal | null>(null);
  const [loadingChart, setLoadingChart] = useState(true);
  const [loadingFourLayer, setLoadingFourLayer] = useState(true);
  const [loadingUniversal, setLoadingUniversal] = useState(true);
  const [loadingNextDayTech, setLoadingNextDayTech] = useState(true);
  const [loadingAiTechSetup, setLoadingAiTechSetup] = useState(true);
  const [loadingMultiAi, setLoadingMultiAi] = useState(true);
  const [chartError, setChartError] = useState<string | null>(null);

  const loadOhlcv = useCallback(async () => {
    setLoadingChart(true);
    setChartError(null);
    try {
      const [tfRes, dailyRes] = await Promise.all([
        apiFetch(`/api/market/ohlcv/${encodeURIComponent(symbol)}?timeframe=${timeframe}`),
        apiFetch(`/api/market/ohlcv/${encodeURIComponent(symbol)}?timeframe=1d&range=6mo`),
      ]);
      const tfJson = await tfRes.json();
      if (!tfRes.ok) throw new Error(tfJson.detail || tfJson.error || "Unable to fetch verified OHLCV");
      setOhlcv(tfJson);

      if (dailyRes.ok) {
        setDailyOhlcv(await dailyRes.json());
      }
    } catch (err) {
      setChartError(err instanceof Error ? err.message : "Failed to load market candles");
    } finally {
      setLoadingChart(false);
    }
  }, [symbol, timeframe]);

  const loadFourLayer = useCallback(async () => {
    setLoadingFourLayer(true);
    try {
      const url = `/api/four-layer/${encodeURIComponent(symbol)}${
        customHeadline ? `?headline=${encodeURIComponent(customHeadline)}` : ""
      }`;
      const res = await apiFetch(url);
      if (res.ok) {
        setFourLayer(await res.json());
      }
    } finally {
      setLoadingFourLayer(false);
    }
  }, [symbol, customHeadline]);

  const loadUniversalAnalysis = useCallback(async () => {
    setLoadingUniversal(true);
    setSelectedPlannerSignal(null);
    try {
      const res = await apiFetch(`/api/stock/${encodeURIComponent(symbol)}/analysis`);
      if (res.ok) {
        setUniversalAnalysis(await res.json());
      } else {
        setUniversalAnalysis(null);
      }
    } catch {
      setUniversalAnalysis(null);
    } finally {
      setLoadingUniversal(false);
    }
  }, [symbol]);

  const loadNextDayTech = useCallback(async () => {
    setLoadingNextDayTech(true);
    try {
      const res = await apiFetch(`/api/stock/${encodeURIComponent(symbol)}/next-day-forecast`);
      if (res.ok) {
        setNextDayTech(await res.json());
      } else {
        setNextDayTech(null);
      }
    } catch {
      setNextDayTech(null);
    } finally {
      setLoadingNextDayTech(false);
    }
  }, [symbol]);

  const loadAiTechSetup = useCallback(
    async (forceRefresh = false) => {
      setLoadingAiTechSetup(true);
      try {
        const res = await apiFetch(
          `/api/stock/${encodeURIComponent(symbol)}/ai-technical-setup?timeframe=${timeframe}${
            forceRefresh ? "&refresh=1" : ""
          }`
        );
        if (res.ok) {
          setAiTechSetup(await res.json());
        } else {
          setAiTechSetup(null);
        }
      } catch {
        setAiTechSetup(null);
      } finally {
        setLoadingAiTechSetup(false);
      }
    },
    [symbol, timeframe]
  );

  const loadMultiAiConsensus = useCallback(
    async (forceRefresh = false) => {
      setLoadingMultiAi(true);
      try {
        const res = await apiFetch(
          `/api/stock/${encodeURIComponent(symbol)}/multi-ai-consensus?timeframe=${timeframe}${
            forceRefresh ? "&refresh=1" : ""
          }`
        );
        if (res.ok) {
          setMultiAiConsensus(await res.json());
        } else {
          setMultiAiConsensus(null);
        }
      } catch {
        setMultiAiConsensus(null);
      } finally {
        setLoadingMultiAi(false);
      }
    },
    [symbol, timeframe]
  );

  useEffect(() => {
    loadOhlcv();
  }, [loadOhlcv]);

  useEffect(() => {
    loadFourLayer();
  }, [loadFourLayer]);

  useEffect(() => {
    loadUniversalAnalysis();
  }, [loadUniversalAnalysis]);

  useEffect(() => {
    loadNextDayTech();
  }, [loadNextDayTech]);

  useEffect(() => {
    loadAiTechSetup(false);
  }, [loadAiTechSetup]);

  useEffect(() => {
    loadMultiAiConsensus(false);
  }, [loadMultiAiConsensus]);

  const chartPoints = useMemo(() => {
    const src = ohlcv?.candles ?? [];
    return src.map((c) => ({
      date: timeframe === "1d" ? c.date : c.date.slice(0, 16).replace("T", " "),
      price: c.close,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    }));
  }, [ohlcv, timeframe]);

  const dailyChartPoints = useMemo(() => {
    return (dailyOhlcv?.candles ?? []).map((c) => ({
      date: c.date,
      price: c.close,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    }));
  }, [dailyOhlcv]);

  const quote = ohlcv?.quote;
  const ind = ohlcv?.indicators;
  const up = (quote?.changePct ?? 0) >= 0;

  // Build ATR-grounded default planner levels for this stock
  const plannerSignal = useMemo(() => {
    if (!quote || quote.price <= 0) return null;
    const atr = ind?.atr14 ?? Math.max(1, quote.price * 0.012);
    const entry = Math.round(quote.price * 100) / 100;
    const sl = Math.round((entry - atr * 1.15) * 100) / 100;
    const t1 = Math.round((entry + atr * 1.9) * 100) / 100;
    const t2 = Math.round((entry + atr * 3.0) * 100) / 100;
    return {
      id: `manual-${symbol}`,
      symbol,
      name: fourLayer?.name ?? symbol,
      sector: fourLayer?.sector ?? "NSE",
      direction: "BUY" as const,
      strategyId: "VWAP_RECLAIM_REJECTION" as const,
      strategyName: "Stock Detail ATR Plan",
      stage: "SETUP FORMING" as const,
      executable: false,
      timestamp: new Date().toISOString(),
      expiryTimestamp: new Date().toISOString(),
      entryTrigger: entry,
      confirmationCondition: "",
      stopLoss: sl,
      structuralInvalidation: "",
      target1: t1,
      target2: t2,
      trailingExitRule: "",
      riskRewardT1: 1.65,
      riskRewardT2: 2.6,
      estimatedHoldingPeriod: "Intraday",
      positionSizing: {
        allowed: true,
        decision: "APPROVED" as const,
        quantity: 1,
        capitalRequired: entry,
        grossRiskInr: atr * 1.15,
        netRiskInr: atr * 1.15,
        grossRewardT1Inr: atr * 1.9,
        netRewardT1Inr: atr * 1.9,
        grossRewardT2Inr: atr * 3.0,
        netRewardT2Inr: atr * 3.0,
        grossRiskRewardT1: 1.65,
        netRiskRewardT1: 1.6,
        grossRiskRewardT2: 2.6,
        netRiskRewardT2: 2.5,
        estimatedCosts: {
          brokerage: 0,
          stt: 0,
          exchangeTxCharges: 0,
          sebiCharges: 0,
          stampDuty: 0,
          gst: 0,
          slippage: 0,
          totalCosts: 0,
        },
        remainingDailyRiskBudget: 100,
        isDailyLockoutActive: false,
        rejectionCodes: [],
        rejectionReasons: [],
      },
      probabilities: fourLayer?.tradeProbabilities ?? {
        probTarget1BeforeSL: 42,
        probT1OnlyBeforeSL: 26,
        probTarget2BeforeSL: 16,
        probSLBeforeTarget1: 44,
        probNeitherBeforeExpiry: 14,
        totalPct: 100,
        horizonLabel: "Intraday",
        sampleSize: 0,
        isExperimental: true,
        calibrationStatus: "UNBACKTESTED" as const,
        methodology: "ATR barrier prior",
      },
      setupScore: 50,
      dataQuality: "VERIFIED_INTRADAY" as const,
      sampleSize: 0,
      supportingEvidence: [],
      opposingFactors: [],
      marketSectorAlignment: "",
      newsCatalystSummary: "",
      cancelReasons: [],
      indicators: {
        vwap: ind?.vwap ?? null,
        ema9: ind?.ema9 ?? null,
        ema20: ind?.ema20 ?? null,
        ema50: ind?.ema50 ?? null,
        rsi14: ind?.rsi14 ?? null,
        atr14: ind?.atr14 ?? null,
        adx14: ind?.adx14 ?? null,
        relativeVolume: ind?.relativeVolume ?? null,
      },
    };
  }, [quote, ind, symbol, fourLayer]);

  const handlePaperTrade = async (payload: {
    symbol: string;
    direction: "BUY" | "SHORT";
    strategyId: string;
    entryPrice: number;
    stopLoss: number;
    target1: number;
    target2: number;
    quantity: number;
    predictedProbWin: number;
  }) => {
    const res = await apiFetch("/api/paper-trades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Trade blocked by Risk Engine");
      return;
    }
    toast.success(`Logged paper ${payload.direction} for ${payload.quantity} ${payload.symbol}`);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="container mx-auto space-y-6 px-4 py-6 lg:px-8">
        {/* Breadcrumb & Provenance */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Trading Terminal
          </Link>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {ohlcv && (
              <span className="inline-flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                {ohlcv.source} · {ohlcv.latencyMs}ms · Last closed:{" "}
                {ohlcv.lastCompletedCandleAt
                  ? new Date(ohlcv.lastCompletedCandleAt).toLocaleTimeString("en-IN")
                  : "—"}
                {typeof ohlcv.missingCandleCount === "number"
                  ? ` · Missing bars: ${ohlcv.missingCandleCount}`
                  : ""}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                loadOhlcv();
                loadFourLayer();
                loadUniversalAnalysis();
                loadNextDayTech();
                loadAiTechSetup(true);
                loadMultiAiConsensus(true);
              }}
              className="inline-flex items-center gap-1 rounded border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/80"
            >
              <RefreshCw className={`h-3 w-3 ${loadingChart ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Stale Lockout Alert */}
        {ohlcv?.signalsDisabled && ohlcv.signalsDisabledReason && (
          <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{ohlcv.signalsDisabledReason}</span>
          </div>
        )}

        {/* Stock Header & Live OHLCV Quote */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {symbol}
              </h1>
              <span className="text-xs text-muted-foreground">
                {fourLayer?.name ?? symbol} · {fourLayer?.sector ?? "NSE Equity"}
              </span>
            </div>
            {customHeadline && (
              <p className="mt-1 text-xs text-primary">
                Catalyst context: {customHeadline}
              </p>
            )}
          </div>

          {quote && (
            <div className="text-right font-mono tabular-nums">
              <div className="text-2xl font-bold text-foreground sm:text-3xl">
                ₹{quote.price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className={`inline-flex items-center gap-1 text-xs font-semibold ${up ? "text-emerald-400" : "text-red-400"}`}>
                {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                {up ? "+" : ""}
                {quote.change.toFixed(2)} ({up ? "+" : ""}
                {quote.changePct.toFixed(2)}%) · Vol {quote.volume.toLocaleString("en-IN")}
              </div>
            </div>
          )}
        </div>

        {/* Canonical OHLCV Technical Telemetry Strip */}
        {ind && (
          <section
            aria-label="Verified OHLCV Technical Indicators"
            className="grid grid-cols-2 gap-2.5 font-mono text-xs tabular-nums sm:grid-cols-4 lg:grid-cols-8"
          >
            {[
              { label: "Session VWAP", val: ind.vwap ? `₹${ind.vwap.toFixed(2)}` : "N/A (No Vol)" },
              { label: "EMA 9 / 20", val: `${ind.ema9?.toFixed(1) ?? "—"} / ${ind.ema20?.toFixed(1) ?? "—"}` },
              { label: "EMA 50", val: ind.ema50 ? `₹${ind.ema50.toFixed(1)}` : "—" },
              { label: "Wilder RSI(14)", val: ind.rsi14 ? ind.rsi14.toFixed(1) : "—" },
              { label: "Wilder ATR(14)", val: ind.atr14 ? `₹${ind.atr14.toFixed(2)}` : "—" },
              { label: "ADX(14)", val: ind.adx14 ? ind.adx14.toFixed(1) : "—" },
              { label: "Rel. Volume", val: ind.relativeVolume ? `${ind.relativeVolume.toFixed(2)}x` : "—" },
              {
                label: "Prev Day H / L",
                val:
                  ind.prevDayHigh && ind.prevDayLow
                    ? `${ind.prevDayHigh.toFixed(0)} / ${ind.prevDayLow.toFixed(0)}`
                    : "—",
              },
            ].map((item) => (
              <div key={item.label} className="rounded-md border border-border bg-card p-2.5">
                <div className="font-sans text-[10px] text-muted-foreground">{item.label}</div>
                <div className="mt-0.5 font-semibold text-foreground">{item.val}</div>
              </div>
            ))}
          </section>
        )}

        {/* Candle Chart with Timeframe Controls */}
        <section className="rounded-lg border border-border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Verified OHLCV Candlestick &amp; Volume Chart
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Real Open/High/Low/Close/Volume candles · Deduplicated &amp; timestamp-validated
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-md border border-border bg-background p-0.5">
              {(["5m", "15m", "1d"] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`rounded px-2.5 py-1 font-mono text-xs font-medium ${
                    timeframe === tf
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tf.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {chartError ? (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 p-6 text-center text-xs text-red-300">
              <AlertTriangle className="mx-auto mb-2 h-5 w-5" />
              {chartError}
            </div>
          ) : chartPoints.length > 0 ? (
            <TradingViewChart
              symbol={symbol}
              chartData={chartPoints}
              isIntradayOverride={timeframe !== "1d"}
              disableLegacyIntradayFetch
              predictionDays={1}
              onPredictionDaysChange={() => {}}
              currentPrice={quote?.price ?? 0}
            />
          ) : (
            <div className="h-72 animate-pulse rounded-md bg-muted/40" />
          )}
        </section>

        {/* All-Time Historical Market Data Explorer (Yahoo Finance Free API: 1996–Present, Splits/Dividends, CSV & DB Backfill) */}
        <YahooHistoricalDataPanel symbol={symbol} />

        {/* Separate Interactive Predicted Line Chart (Immutable 15m Forecast History — Price Chart above stays unchanged) */}
        <PredictedLineChart symbol={symbol} />

        {/* Phase 3 (AI Technical Setup) & Phase 4 (Predictive Chart Analysis) for EVERY Stock */}
        <AiTechnicalSetupPanel
          data={aiTechSetup}
          isLoading={loadingAiTechSetup}
          timeframe={timeframe}
          onTimeframeChange={setTimeframe}
          onRefresh={() => loadAiTechSetup(true)}
          onLoadPlanInRiskPlanner={(plan, sym, stockName, sector, condition) => {
            if (!plannerSignal) return;
            setSelectedPlannerSignal({
              ...plannerSignal,
              id: `aitech-${sym}-${plan.direction}`,
              symbol: sym,
              name: stockName,
              sector,
              direction: plan.direction,
              strategyName: `AI Technical ${plan.direction} Plan`,
              entryTrigger: plan.entryTrigger,
              stopLoss: plan.stopLoss,
              target1: plan.target1,
              target2: plan.target2,
              riskRewardT1: plan.riskRewardT1,
              confirmationCondition: condition,
            });
            toast.info(`Loaded AI Technical ${plan.direction} setup for ${sym} into Risk Trade Planner`);
            document.getElementById("risk-trade-planner")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        />

        {/* Phase 5: Multiple Independent AI Analysis Engines & Final Decision Consensus */}
        <MultiAiConsensusPanel
          data={multiAiConsensus}
          isLoading={loadingMultiAi}
          onRefresh={() => loadMultiAiConsensus(true)}
        />

        {/* Phase 2 TradingAgents-Inspired 9-Specialist Team (On-Demand — Zero Auto LLM Quota Burn) */}
        <TradingAgentsTeamPanel defaultSymbol={symbol} embedded />

        {/* Complete Intraday Technical Analysis Setup Chart (VWAP, EMAs, SuperTrend, Bollinger, CPR, Pivots, PDH/PDL, ORB, Fibonacci, S/R, Auto Trendlines) */}
        <IntradayTechnicalSetupChart
          symbol={symbol}
          candles={ohlcv?.candles ?? []}
          setup={nextDayTech?.technicalSetup ?? null}
          isLoading={loadingNextDayTech}
        />

        {/* Next Trading Day Forecast (Automatically active when NSE market is closed) */}
        <NextDayForecastCard
          forecast={nextDayTech?.forecast ?? null}
          isLoading={loadingNextDayTech}
          onLoadPlanInRiskPlanner={(plan, sym, name, sector) => {
            if (!plannerSignal) return;
            setSelectedPlannerSignal({
              ...plannerSignal,
              id: `nextday-${sym}-${plan.direction}`,
              symbol: sym,
              name,
              sector,
              direction: plan.direction,
              strategyName: `Next-Day ${plan.direction} Plan`,
              entryTrigger: plan.triggerPrice,
              stopLoss: plan.stopLoss,
              target1: plan.target1,
              target2: plan.target2,
              riskRewardT1: plan.riskRewardT1,
              confirmationCondition: plan.condition,
            });
            toast.info(`Loaded Next-Day ${plan.direction} plan for ${sym} into Risk Trade Planner`);
            document.getElementById("risk-trade-planner")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        />

        {/* Universal Full Intraday Analysis (Same 7-Strategy Engine for EVERY NSE Stock, Separate from Top-6 Picks) */}
        <UniversalStockAnalysisPanel
          analysis={universalAnalysis?.analysis ?? null}
          inTop6Recommendation={universalAnalysis?.inTop6Recommendation ?? false}
          isLoading={loadingUniversal}
          source={universalAnalysis?.source}
          delayNotice={universalAnalysis?.delayNotice}
          fnoCashSpillover={universalAnalysis?.fnoCashSpillover ?? null}
          onSelectSignalForPlanner={(sig) => {
            setSelectedPlannerSignal(sig);
            toast.info(`Loaded ${sig.strategyName} (${sig.direction}) into Risk Trade Planner`);
            document.getElementById("risk-trade-planner")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        />

        {/* Four-Layer Evidence Analysis & Historical Event Analogues */}
        {loadingFourLayer && !fourLayer ? (
          <div className="h-64 animate-pulse rounded-lg border border-border bg-card/60" />
        ) : fourLayer ? (
          <FourLayerAnalysisPanel
            symbol={symbol}
            reconciliation={fourLayer.reconciliation}
            tradeProbabilities={fourLayer.tradeProbabilities}
            aiModelUsed={fourLayer.aiModelUsed}
            dataSource={fourLayer.dataSource}
            delayNotice={fourLayer.delayNotice}
          />
        ) : null}

        {/* Interactive Risk & Trade Planner pre-populated with selected strategy or ATR levels */}
        <div id="risk-trade-planner">
          <RiskTradePlanner
            selectedSignal={selectedPlannerSignal ?? plannerSignal}
            onExecutePaperTrade={handlePaperTrade}
          />
        </div>

        {/* Genuine Zero-Look-Ahead Chronological Walk-Forward Backtest */}
        {dailyChartPoints.length >= 25 && (
          <BacktestingPanel
            chartData={dailyChartPoints}
            symbol={symbol}
            currentPrice={quote?.price ?? 0}
          />
        )}
      </main>
    </div>
  );
}
