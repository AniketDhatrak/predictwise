import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Loader2, TrendingDown, TrendingUp, WifiOff } from "lucide-react";
import Navbar from "@/components/Navbar";
import TradingViewChart from "@/components/TradingViewChart";
import IntradayRiskPlanner from "@/components/IntradayRiskPlanner";
import { useLiveQuotes } from "@/hooks/useLiveStockData";
import { getISTDateTime } from "@/lib/marketTime";

const StockDetail = () => {
  const { id } = useParams();
  const symbol = (id ?? "").trim().toUpperCase();
  const [predictionDays, setPredictionDays] = useState(7);
  const { data, isLoading, isError } = useLiveQuotes(symbol ? [symbol] : []);
  const stock = Object.values(data?.stocks ?? {}).find((quote) => quote.symbol.toUpperCase() === symbol);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container flex items-center justify-center gap-3 py-20 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Loading current market quote…
        </div>
      </div>
    );
  }

  if (!stock) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container py-20 text-center">
          <WifiOff className="mx-auto mb-3 h-6 w-6 text-neutral" />
          <h1 className="text-lg font-semibold">Market quote unavailable</h1>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
            {isError ? "The market-data service could not be reached." : `No current quote was returned for ${symbol || "this symbol"}.`}
            No sample price or recommendation is substituted.
          </p>
          <Link to="/stocks" className="mt-5 inline-flex items-center gap-1 text-sm text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" /> Back to stocks
          </Link>
        </div>
      </div>
    );
  }

  const positive = stock.changePct >= 0;
  const asOf = stock.marketTimestamp ? getISTDateTime(stock.marketTimestamp) : null;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container space-y-5 px-4 py-6 sm:space-y-6 sm:py-8">
        <div className="flex items-center justify-between gap-4">
          <Link to="/stocks" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <span className="text-right text-[10px] text-muted-foreground">
            Yahoo Finance · delay unknown{asOf ? ` · quote as of ${asOf} IST` : " · timestamp unavailable"}
          </span>
        </div>

        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold">{stock.symbol}</h1>
            <p className="text-sm text-muted-foreground">{stock.name}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-2xl font-bold font-mono">₹{stock.cmp.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
            <p className={`flex items-center gap-1 text-sm font-semibold sm:justify-end ${positive ? "text-bullish" : "text-bearish"}`}>
              {positive ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
              {stock.change >= 0 ? "+" : ""}{stock.change.toFixed(2)} ({positive ? "+" : ""}{stock.changePct.toFixed(2)}%)
            </p>
          </div>
        </header>

        <TradingViewChart
          symbol={stock.symbol}
          stockName={stock.name}
          prediction={null}
          currentPrice={stock.cmp}
          predictionDays={predictionDays}
          onPredictionDaysChange={setPredictionDays}
        />

        <IntradayRiskPlanner />

        <section className="border-t border-border/50 pt-4" aria-label="Forecast validation status">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Forecast validation</p>
          <p className="mt-1 text-sm text-muted-foreground">
            AI forecasts, entry signals, and accuracy scores are withheld until data is authorized and immutable predictions can be compared with later market outcomes.
          </p>
        </section>
      </div>
    </div>
  );
};

export default StockDetail;
