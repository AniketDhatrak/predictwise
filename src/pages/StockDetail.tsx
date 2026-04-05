import { useState, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, TrendingUp, TrendingDown, Shield, AlertTriangle, Zap, CheckCircle2, Wifi, WifiOff, Loader2 } from "lucide-react";
import Navbar from "@/components/Navbar";
import SentimentBadge from "@/components/SentimentBadge";
import AIStockInsight from "@/components/AIStockInsight";
import AIChatPanel from "@/components/AIChatPanel";
import TradingViewChart from "@/components/TradingViewChart";
import AIPredictionPanel from "@/components/AIPredictionPanel";
import PredictionInsightCards from "@/components/PredictionInsightCards";
import EnsembleBreakdown from "@/components/EnsembleBreakdown";
import PredictionAccuracyPanel from "@/components/PredictionAccuracyPanel";
import BacktestingPanel from "@/components/BacktestingPanel";
import IntradayAccuracyTracker from "@/components/IntradayAccuracyTracker";
import { allStocks, type StockPick } from "@/data/mockData";
import { useMarketData } from "@/hooks/useMarketData";
import { useLiveQuotes, useLiveChart } from "@/hooks/useLiveStockData";
import { useStockPrediction } from "@/hooks/useStockPrediction";
import { useIntradayPrediction } from "@/hooks/useIntradayPrediction";
import { isMarketClosed, getNextSessionLabel } from "@/lib/marketHolidays";

const riskConfig = {
  Low: { icon: Shield, className: "text-bullish" },
  Medium: { icon: AlertTriangle, className: "text-neutral" },
  High: { icon: Zap, className: "text-bearish" },
};

const ScoreBar = ({ label, value, max = 100 }: { label: string; value: number; max?: number }) => (
  <div className="space-y-1">
    <div className="flex justify-between text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold font-mono">{value}{max === 100 ? "%" : ""}</span>
    </div>
    <div className="h-1.5 rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary" style={{ width: `${(value / max) * 100}%` }} />
    </div>
  </div>
);

function makeDefaultStock(symbol: string): StockPick {
  return {
    id: symbol, symbol, name: symbol, sector: "Unknown",
    cmp: 0, change: 0, changePct: 0, aiScore: 70, riskLevel: "Medium",
    expectedReturn1M: 0, expectedReturn3M: 0, expectedReturn1Y: 0, holdingDuration: "N/A",
    reasons: [],
    fundamentals: { roe: 0, roce: 0, debtToEquity: 0, revenueGrowth: 0, profitGrowth: 0 },
    technicals: { rsi: 50, ma20: 0, ma50: 0, ma200: 0, volumeBreakout: false },
    sentimentScore: 50,
  };
}

const StockDetail = () => {
  const { id } = useParams();
  const [predictionDays, setPredictionDays] = useState(1);
  const { sentiment } = useMarketData();

  const mockStock = allStocks.find(s => s.id === id || s.symbol === id);
  const symbol = mockStock?.symbol || id || "";

  const { data: liveData, isError: isLiveError, isLoading: isQuoteLoading } = useLiveQuotes(symbol ? [symbol] : []);
  const { data: liveChart } = useLiveChart(symbol, "3mo");
  const { data: intradayChart } = useLiveChart(symbol, "1d");

  const liveStock = liveData?.stocks?.[symbol];
  const isLive = !!liveStock;

  const stock: StockPick = useMemo(() => {
    const base = mockStock || makeDefaultStock(symbol);
    if (liveStock) {
      return {
        ...base,
        name: liveStock.name || base.name,
        cmp: liveStock.cmp ?? base.cmp,
        change: liveStock.change ?? base.change,
        changePct: liveStock.changePct ?? base.changePct,
        volume: liveStock.volume,
        marketCapValue: liveStock.marketCap,
        technicals: {
          ...base.technicals,
          ma50: liveStock.fiftyDayAvg || base.technicals.ma50,
          ma200: liveStock.twoHundredDayAvg || base.technicals.ma200,
        },
      };
    }
    return base;
  }, [mockStock, liveStock, symbol]);

  const displayCmp = stock.cmp;
  const displayChange = stock.change;
  const displayChangePct = stock.changePct;

  const chartDataForPrediction = liveChart && liveChart.length > 0 ? liveChart : [];

  const { data: prediction, isLoading: isPredLoading, isError: isPredError } = useStockPrediction(
    stock.cmp > 0 ? stock : undefined,
    chartDataForPrediction
  );

  const intradayChartData = intradayChart && intradayChart.length > 0 ? intradayChart : [];
  const { data: intradayPred } = useIntradayPrediction(
    symbol,
    stock.name,
    stock.sector,
    intradayChartData,
    stock.cmp > 0 && intradayChartData.length >= 3
  );

  const marketClosed = isMarketClosed();
  const nextSession = getNextSessionLabel();

  if (!mockStock && isQuoteLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="ml-3 text-muted-foreground">Loading stock data...</span>
        </div>
      </div>
    );
  }

  if (!mockStock && !liveStock && !isQuoteLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container py-20 text-center">
          <p className="text-muted-foreground">Could not load data for "{id}".</p>
          <Link to="/dashboard" className="mt-4 inline-block text-primary hover:underline">Back to Dashboard</Link>
        </div>
      </div>
    );
  }

  const hasMockData = !!mockStock;
  const isPositive = displayChangePct >= 0;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container px-4 py-6 sm:py-8">
        <div className="mb-4 flex items-center justify-between sm:mb-6">
          <Link to="/dashboard" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground sm:text-sm">
            <ArrowLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Back
          </Link>
          {isLive ? (
            <span className="flex items-center gap-1.5 rounded-full bg-bullish/10 px-2.5 py-1 text-[10px] font-medium text-bullish sm:px-3 sm:text-xs">
              <Wifi className="h-3 w-3" /> Live
            </span>
          ) : (
            <span className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[10px] font-medium text-muted-foreground sm:px-3 sm:text-xs">
              <WifiOff className="h-3 w-3" /> {isLiveError ? "Mock data" : "Loading..."}
            </span>
          )}
        </div>

        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div>
              <h1 className="text-xl font-extrabold sm:text-2xl lg:text-3xl">{stock.symbol}</h1>
              <p className="text-xs text-muted-foreground sm:text-sm">
                {stock.name}
                {stock.sector !== "Unknown" && ` · ${stock.sector}`}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-xl font-bold font-mono sm:text-2xl lg:text-3xl">₹{displayCmp.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
              <p className={`flex items-center gap-1 text-xs font-semibold sm:text-sm sm:justify-end ${isPositive ? "text-bullish" : "text-bearish"}`}>
                {isPositive ? <TrendingUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <TrendingDown className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                {isPositive ? "+" : ""}{displayChange.toFixed(2)} ({isPositive ? "+" : ""}{displayChangePct.toFixed(2)}%)
              </p>
            </div>
          </div>
        </div>

        {/* Chart + Insight Cards */}
        <div className="space-y-4 mb-6 sm:space-y-6">
          <TradingViewChart
            symbol={stock.symbol}
            stockName={stock.name}
            stockSector={stock.sector}
            prediction={prediction}
            currentPrice={displayCmp}
            predictionDays={predictionDays}
            onPredictionDaysChange={setPredictionDays}
          />

          <PredictionInsightCards
            prediction={prediction}
            isLoading={isPredLoading}
            currentPrice={displayCmp}
            isMarketClosed={marketClosed}
            nextSessionLabel={nextSession}
          />

          {intradayPred?.predictions && intradayChartData.length > 0 && (
            <IntradayAccuracyTracker
              predictions={intradayPred.predictions}
              actualData={intradayChartData}
              currentPrice={displayCmp}
              closingPrediction={intradayPred.closingPrediction}
            />
          )}
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          {/* Main content */}
          <div className="space-y-4 sm:space-y-6">
            {hasMockData && (
              <>
                <div className="glass-card rounded-xl p-4 sm:p-5">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Expected Return Timeline</h3>
                  <div className="grid grid-cols-3 gap-2 sm:gap-4">
                    {[
                      { label: "1 Month", val: stock.expectedReturn1M },
                      { label: "3 Months", val: stock.expectedReturn3M },
                      { label: "1 Year", val: stock.expectedReturn1Y },
                    ].map(({ label, val }) => (
                      <div key={label} className="rounded-lg bg-muted/50 p-3 text-center sm:p-4">
                        <p className="text-[10px] text-muted-foreground sm:text-xs">{label}</p>
                        <p className="mt-1 text-lg font-bold text-bullish sm:text-2xl">+{val}%</p>
                      </div>
                    ))}
                  </div>
                </div>

                <AIStockInsight stock={stock} />

                <div className="glass-card rounded-xl p-4 sm:p-5">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Why This Stock?</h3>
                  <ul className="space-y-2">
                    {stock.reasons.map((r, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs sm:text-sm">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary sm:h-4 sm:w-4" /> {r}
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}

            {!hasMockData && (
              <div className="glass-card rounded-xl p-5 text-center">
                <p className="text-xs text-muted-foreground sm:text-sm">
                  Detailed fundamentals and AI analysis will be available for stocks in our curated list.
                  Chart and AI predictions are powered by live market data.
                </p>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-4 sm:space-y-6">
            <AIPredictionPanel
              prediction={prediction}
              isLoading={isPredLoading}
              isError={isPredError}
              currentPrice={displayCmp}
            />

            {prediction?.modelBreakdown && (
              <EnsembleBreakdown prediction={prediction} currentPrice={displayCmp} />
            )}

            <PredictionAccuracyPanel symbol={stock.symbol} />
            <BacktestingPanel symbol={stock.symbol} />

            {hasMockData && (
              <>
                <div className="glass-card rounded-xl p-4 sm:p-5">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">AI Analysis</h3>
                  <div className="mb-3 flex items-center justify-between sm:mb-4">
                    <span className="text-xs text-muted-foreground sm:text-sm">AI Confidence</span>
                    <span className="text-xl font-bold text-primary sm:text-2xl">{stock.aiScore}%</span>
                  </div>
                  <div className="mb-3 flex items-center justify-between sm:mb-4">
                    <span className="text-xs text-muted-foreground sm:text-sm">Risk Level</span>
                    {(() => {
                      const Risk = riskConfig[stock.riskLevel];
                      const RiskIcon = Risk.icon;
                      return (
                        <span className={`flex items-center gap-1 text-sm font-semibold ${Risk.className}`}>
                          <RiskIcon className="h-4 w-4" /> {stock.riskLevel}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground sm:text-sm">Market Sentiment</span>
                    <SentimentBadge sentiment={sentiment} size="sm" />
                  </div>
                </div>

                <div className="glass-card rounded-xl p-4 sm:p-5">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Fundamentals</h3>
                  <div className="space-y-3">
                    <ScoreBar label="ROE" value={stock.fundamentals.roe} />
                    <ScoreBar label="ROCE" value={stock.fundamentals.roce} />
                    <ScoreBar label="Revenue Growth" value={stock.fundamentals.revenueGrowth} max={30} />
                    <ScoreBar label="Profit Growth" value={stock.fundamentals.profitGrowth} max={40} />
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Debt/Equity</span>
                      <span className="font-semibold font-mono">{stock.fundamentals.debtToEquity}</span>
                    </div>
                    {liveStock?.pe && (
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">P/E Ratio <span className="text-primary">(Live)</span></span>
                        <span className="font-semibold font-mono">{liveStock.pe.toFixed(1)}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="glass-card rounded-xl p-4 sm:p-5">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Technicals</h3>
                  <div className="space-y-3">
                    <ScoreBar label="RSI" value={stock.technicals.rsi} />
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">20 DMA</span>
                      <span className="font-semibold font-mono">₹{stock.technicals.ma20.toLocaleString("en-IN")}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">50 DMA {isLive && <span className="text-primary">(Live)</span>}</span>
                      <span className="font-semibold font-mono">₹{stock.technicals.ma50.toLocaleString("en-IN")}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">200 DMA {isLive && <span className="text-primary">(Live)</span>}</span>
                      <span className="font-semibold font-mono">₹{stock.technicals.ma200.toLocaleString("en-IN")}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Volume Breakout</span>
                      <span className={`font-semibold ${stock.technicals.volumeBreakout ? "text-bullish" : "text-muted-foreground"}`}>
                        {stock.technicals.volumeBreakout ? "Yes ✓" : "No"}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {!hasMockData && liveStock && (
              <div className="glass-card rounded-xl p-4 sm:p-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Live Market Data</h3>
                <div className="space-y-3">
                  {liveStock.volume && (
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Volume</span>
                      <span className="font-semibold font-mono">{liveStock.volume.toLocaleString("en-IN")}</span>
                    </div>
                  )}
                  {liveStock.marketCap && (
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Market Cap</span>
                      <span className="font-semibold font-mono">₹{(liveStock.marketCap / 10000000).toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr</span>
                    </div>
                  )}
                  {liveStock.pe && (
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">P/E Ratio</span>
                      <span className="font-semibold font-mono">{liveStock.pe.toFixed(1)}</span>
                    </div>
                  )}
                  {liveStock.fiftyDayAvg && (
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">50 DMA</span>
                      <span className="font-semibold font-mono">₹{liveStock.fiftyDayAvg.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  {liveStock.twoHundredDayAvg && (
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">200 DMA</span>
                      <span className="font-semibold font-mono">₹{liveStock.twoHundredDayAvg.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {hasMockData && (
              <div className="glass-card rounded-xl p-4 sm:p-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Sentiment</h3>
                <ScoreBar label="News Sentiment Score" value={stock.sentimentScore} />
              </div>
            )}
          </div>
        </div>
      </div>
      <AIChatPanel />
    </div>
  );
};

export default StockDetail;
