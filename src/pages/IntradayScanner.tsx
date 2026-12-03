import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import Navbar from "@/components/Navbar";
import ProviderHealthBar, { type ProviderStatusItem } from "@/components/ProviderHealthBar";
import IntradayScannerPanel, { type ExtendedIntradayScanOutput } from "@/components/IntradayScannerPanel";
import RiskTradePlanner from "@/components/RiskTradePlanner";
import SignalQualityContextBar from "@/components/SignalQualityContextBar";
import WhyNoTradePanel from "@/components/WhyNoTradePanel";
import ContinuousScannerStatusBar from "@/components/ContinuousScannerStatusBar";
import TopIntradayOpportunitiesPanel from "@/components/TopIntradayOpportunitiesPanel";
import { TrendingDown, TrendingUp } from "lucide-react";
import ThirdCandleBreakoutPanel, {
  type ThirdCandleBreakoutSummary,
} from "@/components/ThirdCandleBreakoutPanel";
import {
  DEFAULT_SCANNER_MIN_PRICE,
  DEFAULT_SCANNER_MAX_PRICE,
  type IntradayTradeSignal,
} from "@/lib/intradayEngine";
import type { AccountRiskState } from "@/lib/riskEngine";
import type { FnoCashSpilloverReport } from "@/lib/phase5Engine";
import { apiFetch } from "@/lib/apiClient";

const PRICE_RANGE_STORAGE_KEY = "predictwise_scanner_price_range_v1";

function loadSavedPriceRange(): { minPrice: number; maxPrice: number } {
  try {
    const raw = localStorage.getItem(PRICE_RANGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const min = Number(parsed?.minPrice);
      const max = Number(parsed?.maxPrice);
      if (Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max > 0 && min <= max) {
        return { minPrice: min, maxPrice: max };
      }
    }
  } catch {
    // Ignore storage read error
  }
  return { minPrice: DEFAULT_SCANNER_MIN_PRICE, maxPrice: DEFAULT_SCANNER_MAX_PRICE };
}

interface ScannerApiResponse extends ExtendedIntradayScanOutput {
  accountState?: AccountRiskState;
  marketOpenIst?: boolean;
  providers?: ProviderStatusItem[];
  fnoCashSpillover?: FnoCashSpilloverReport;
}

export default function IntradayScanner() {
  const [scanData, setScanData] = useState<ScannerApiResponse | null>(null);
  const [priceRange, setPriceRange] = useState<{ minPrice: number; maxPrice: number }>(loadSavedPriceRange);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSignal, setSelectedSignal] = useState<IntradayTradeSignal | null>(null);
  const [thirdCandleSummary, setThirdCandleSummary] = useState<ThirdCandleBreakoutSummary | null>(null);

  const loadScanner = useCallback(
    async (forceRefresh = false) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          minPrice: String(priceRange.minPrice),
          maxPrice: String(priceRange.maxPrice),
          ...(forceRefresh ? { refresh: "1" } : {}),
        });
        const res = await apiFetch(`/api/scanner/latest?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.detail || json.error || `HTTP ${res.status}`);
        }
        setScanData(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to run intraday scanner");
      } finally {
        setIsLoading(false);
      }
    },
    [priceRange]
  );

  const handleApplyPriceRange = (minPrice: number, maxPrice: number) => {
    const next = { minPrice, maxPrice };
    setPriceRange(next);
    try {
      localStorage.setItem(PRICE_RANGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write error
    }
  };

  useEffect(() => {
    loadScanner();
  }, [loadScanner]);

  const handleLogPaperTrade = async (payload: {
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
    try {
      const res = await apiFetch("/api/paper-trades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Risk gatekeeper rejected paper trade");
        return;
      }
      toast.success(
        `Paper ${payload.direction} logged: ${payload.quantity} ${payload.symbol} @ ₹${payload.entryPrice.toFixed(2)}`
      );
      await loadScanner();
    } catch {
      toast.error("Failed to record paper trade");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="container mx-auto space-y-6 px-4 py-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Intraday Scanner, Breakout Radar &amp; Risk Planner
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              7 independently testable OHLCV strategies · Closed candles only · Max 3 BUY / 3 SHORT candidates · ₹2,500 capital · ₹50 max risk/trade · ₹100 daily loss lockout · Manual Groww execution (UNBACKTESTED)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {thirdCandleSummary && thirdCandleSummary.detectedCount > 0 && thirdCandleSummary.topSymbol && (
              <button
                type="button"
                data-testid="header-third-candle-indicator"
                onClick={() =>
                  document.getElementById("third-candle-monitor")?.scrollIntoView({ behavior: "smooth" })
                }
                className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  thirdCandleSummary.topDirection === "BEARISH"
                    ? "border-red-500/45 bg-red-500/15 text-red-200 hover:bg-red-500/25"
                    : "border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                }`}
              >
                <span className="relative flex h-2 w-2">
                  <span
                    className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                      thirdCandleSummary.topDirection === "BEARISH" ? "bg-red-400" : "bg-emerald-400"
                    }`}
                  />
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      thirdCandleSummary.topDirection === "BEARISH" ? "bg-red-400" : "bg-emerald-400"
                    }`}
                  />
                </span>
                {thirdCandleSummary.topDirection === "BEARISH" ? (
                  <TrendingDown className="h-3.5 w-3.5 text-red-400" />
                ) : (
                  <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                )}
                <span>
                  3-Candle Alert: {thirdCandleSummary.topSymbol}
                  {thirdCandleSummary.detectedCount > 1
                    ? ` +${thirdCandleSummary.detectedCount - 1}`
                    : ""}
                </span>
              </button>
            )}
            {scanData?.marketContext && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums text-muted-foreground">
                <span>
                  Nifty{" "}
                  <strong className={scanData.marketContext.niftyChangePct >= 0 ? "text-emerald-400" : "text-red-400"}>
                    {scanData.marketContext.niftyChangePct >= 0 ? "+" : ""}
                    {scanData.marketContext.niftyChangePct.toFixed(2)}%
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  BankNifty{" "}
                  <strong className={scanData.marketContext.bankNiftyChangePct >= 0 ? "text-emerald-400" : "text-red-400"}>
                    {scanData.marketContext.bankNiftyChangePct >= 0 ? "+" : ""}
                    {scanData.marketContext.bankNiftyChangePct.toFixed(2)}%
                  </strong>
                </span>
                {scanData.marketContext.vixLevel !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      India VIX <strong className="text-foreground">{scanData.marketContext.vixLevel.toFixed(2)}</strong>
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <ProviderHealthBar
          providers={scanData?.providers ?? []}
          marketOpenIst={scanData?.marketOpenIst}
          onRefresh={() => loadScanner(true)}
          isRefreshing={isLoading}
          staleLockoutReason={
            scanData?.decision === "INSUFFICIENT DATA" ? scanData.reason : null
          }
        />

        <ContinuousScannerStatusBar
          onSweepCompleted={() => loadScanner(false)}
        />

        {scanData?.autoDisabledStrategies && scanData.autoDisabledStrategies.length > 0 && (
          <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            <strong className="font-semibold text-red-300">
              Phase 3 Walk-Forward Guard Active ({scanData.autoDisabledStrategies.length} Auto-Disabled):
            </strong>{" "}
            <span className="font-mono">{scanData.autoDisabledStrategies.join(", ")}</span> blocked from live execution due to negative out-of-sample net expectancy after Groww costs.
          </div>
        )}

        {scanData && (scanData.regimeAssessment || scanData.eventCalendar) && (
          <SignalQualityContextBar
            regime={scanData.regimeAssessment}
            eventCalendar={scanData.eventCalendar}
            fnoSpillover={scanData.fnoCashSpillover}
          />
        )}

        <ThirdCandleBreakoutPanel onBreakoutSummaryChange={setThirdCandleSummary} />

        <TopIntradayOpportunitiesPanel
          data={scanData?.topOpportunities ?? null}
          isLoading={isLoading}
          priceRange={priceRange}
          onRefresh={() => loadScanner(true)}
          onSelectForPlanner={(sig) => {
            setSelectedSignal(sig);
            document.getElementById("risk-planner-section")?.scrollIntoView({ behavior: "smooth" });
          }}
          onLogPaperTrade={(sig) =>
            handleLogPaperTrade({
              symbol: sig.symbol,
              direction: sig.direction,
              strategyId: sig.strategyId,
              entryPrice: sig.entryTrigger,
              stopLoss: sig.stopLoss,
              target1: sig.target1,
              target2: sig.target2,
              quantity: Math.max(1, sig.positionSizing.quantity),
              predictedProbWin: sig.probabilities.probTarget1BeforeSL / 100,
            })
          }
        />

        <IntradayScannerPanel
          data={scanData}
          isLoading={isLoading}
          error={error}
          minPrice={priceRange.minPrice}
          maxPrice={priceRange.maxPrice}
          onApplyPriceRange={handleApplyPriceRange}
          onRefresh={() => loadScanner(true)}
          onSelectForPlanner={(sig) => {
            setSelectedSignal(sig);
            document.getElementById("risk-planner-section")?.scrollIntoView({ behavior: "smooth" });
          }}
          onLogPaperTrade={(sig) =>
            handleLogPaperTrade({
              symbol: sig.symbol,
              direction: sig.direction,
              strategyId: sig.strategyId,
              entryPrice: sig.entryTrigger,
              stopLoss: sig.stopLoss,
              target1: sig.target1,
              target2: sig.target2,
              quantity: Math.max(1, sig.positionSizing.quantity),
              predictedProbWin: sig.probabilities.probTarget1BeforeSL / 100,
            })
          }
        />

        {scanData && (
          <WhyNoTradePanel
            rejectedCandidates={scanData.rejectedCandidates ?? []}
            decision={scanData.decision}
          />
        )}

        <div id="risk-planner-section">
          <RiskTradePlanner
            selectedSignal={selectedSignal}
            accountState={scanData?.accountState}
            onExecutePaperTrade={handleLogPaperTrade}
          />
        </div>
      </main>
    </div>
  );
}
