import { useEffect, useMemo, useState } from "react";
import { ShieldAlert, ShieldCheck, Calculator, Lock, ClipboardCheck } from "lucide-react";
import {
  DEFAULT_RISK_CONFIG,
  evaluateTradeRisk,
  type RiskConfig,
  type AccountRiskState,
} from "@/lib/riskEngine";
import type { IntradayTradeSignal } from "@/lib/intradayEngine";

interface RiskTradePlannerProps {
  selectedSignal?: IntradayTradeSignal | null;
  accountState?: AccountRiskState;
  onExecutePaperTrade?: (payload: {
    symbol: string;
    direction: "BUY" | "SHORT";
    strategyId: string;
    entryPrice: number;
    stopLoss: number;
    target1: number;
    target2: number;
    quantity: number;
    predictedProbWin: number;
  }) => Promise<void> | void;
}

export default function RiskTradePlanner({
  selectedSignal,
  accountState,
  onExecutePaperTrade,
}: RiskTradePlannerProps) {
  const [config, setConfig] = useState<RiskConfig>(DEFAULT_RISK_CONFIG);
  const [symbol, setSymbol] = useState("BEL");
  const [direction, setDirection] = useState<"BUY" | "SHORT">("BUY");
  const [entryPrice, setEntryPrice] = useState(280);
  const [stopLoss, setStopLoss] = useState(275);
  const [target1, setTarget1] = useState(290);
  const [target2, setTarget2] = useState(298);
  const [leverage, setLeverage] = useState(1);
  const [directionalProbPct, setDirectionalProbPct] = useState(55);
  const [simulatedDailyLoss, setSimulatedDailyLoss] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (selectedSignal) {
      setSymbol(selectedSignal.symbol);
      setDirection(selectedSignal.direction);
      setEntryPrice(selectedSignal.entryTrigger);
      setStopLoss(selectedSignal.stopLoss);
      setTarget1(selectedSignal.target1);
      setTarget2(selectedSignal.target2);
      setDirectionalProbPct(Math.round(selectedSignal.probabilities.probTarget1BeforeSL));
    }
  }, [selectedSignal]);

  const effectiveAccount: AccountRiskState = useMemo(() => {
    const base = accountState ?? {
      realizedPnlToday: 0,
      unrealizedPnlToday: 0,
      openPositions: [],
      consecutiveLossesToday: 0,
    };
    return {
      ...base,
      realizedPnlToday: base.realizedPnlToday - Math.abs(simulatedDailyLoss),
    };
  }, [accountState, simulatedDailyLoss]);

  const evaluation = useMemo(
    () =>
      evaluateTradeRisk(
        {
          symbol,
          direction,
          entryPrice,
          stopLoss,
          target1,
          target2,
          leverage,
          isIntraday: true,
          directionalProbabilityPct: directionalProbPct,
        },
        config,
        effectiveAccount
      ),
    [symbol, direction, entryPrice, stopLoss, target1, target2, leverage, directionalProbPct, config, effectiveAccount]
  );

  const handlePaperSubmit = async () => {
    if (!onExecutePaperTrade || !evaluation.allowed || evaluation.quantity <= 0) return;
    setSubmitting(true);
    try {
      await onExecutePaperTrade({
        symbol,
        direction,
        strategyId: selectedSignal?.strategyId ?? "MANUAL_PLANNER",
        entryPrice,
        stopLoss,
        target1,
        target2,
        quantity: evaluation.quantity,
        predictedProbWin: selectedSignal
          ? selectedSignal.probabilities.probTarget1BeforeSL / 100
          : directionalProbPct / 100,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Actionable Trade Planner and Risk Engine"
      className="rounded-lg border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <Calculator className="h-4 w-4 text-primary" />
            Trade Planner &amp; Capital Risk Engine
          </h2>
          <p className="text-xs text-muted-foreground">
            Defaults: ₹2,500 capital · ₹50 max risk/trade · ₹100 daily loss lockout · Signals only (manual Groww execution) · Groww costs &amp; slippage included
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
            evaluation.decision === "APPROVED"
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : evaluation.decision === "LOCKED_OUT"
                ? "border-red-500/50 bg-red-500/20 text-red-300"
                : "border-amber-500/40 bg-amber-500/15 text-amber-300"
          }`}
        >
          {evaluation.decision === "APPROVED" ? (
            <ShieldCheck className="h-3.5 w-3.5" />
          ) : evaluation.decision === "LOCKED_OUT" ? (
            <Lock className="h-3.5 w-3.5" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5" />
          )}
          {evaluation.decision}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Trade & Risk Config Inputs */}
        <div className="space-y-4 lg:col-span-7">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Symbol</span>
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm text-foreground"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Direction</span>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as "BUY" | "SHORT")}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground"
              >
                <option value="BUY">BUY (Long)</option>
                <option value="SHORT">SHORT (Intraday)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Capital (₹)</span>
              <input
                type="number"
                min={500}
                step={500}
                value={config.capital}
                onChange={(e) => setConfig({ ...config, capital: Number(e.target.value) || 0 })}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-foreground"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Entry (₹)</span>
              <input
                type="number"
                step="0.5"
                value={entryPrice}
                onChange={(e) => setEntryPrice(Number(e.target.value) || 0)}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-foreground"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Stop-Loss (₹)</span>
              <input
                type="number"
                step="0.5"
                value={stopLoss}
                onChange={(e) => setStopLoss(Number(e.target.value) || 0)}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-red-400"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Target 1 (₹)</span>
              <input
                type="number"
                step="0.5"
                value={target1}
                onChange={(e) => setTarget1(Number(e.target.value) || 0)}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-emerald-400"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Target 2 (₹)</span>
              <input
                type="number"
                step="0.5"
                value={target2}
                onChange={(e) => setTarget2(Number(e.target.value) || 0)}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-emerald-300"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-border/70 pt-3 sm:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Max Risk / Trade (₹)</span>
              <input
                type="number"
                min={10}
                step={10}
                value={config.maxRiskPerTrade}
                onChange={(e) =>
                  setConfig({ ...config, maxRiskPerTrade: Math.max(10, Number(e.target.value) || 50) })
                }
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-foreground"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Daily Loss Limit (₹)</span>
              <input
                type="number"
                min={20}
                step={20}
                value={config.dailyLossLimit}
                onChange={(e) =>
                  setConfig({ ...config, dailyLossLimit: Math.max(20, Number(e.target.value) || 100) })
                }
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-foreground"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Min R:R Ratio</span>
              <input
                type="number"
                min={1}
                step={0.1}
                value={config.minRiskReward}
                onChange={(e) =>
                  setConfig({ ...config, minRiskReward: Math.max(1, Number(e.target.value) || 1.5) })
                }
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm tabular-nums text-foreground"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">MIS Leverage (x)</span>
              <select
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-sm text-foreground"
              >
                <option value={1}>1x (Cash)</option>
                <option value={2}>2x MIS</option>
                <option value={3}>3x MIS</option>
                <option value={5}>5x MIS</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={config.noAveragingDown}
                onChange={(e) => setConfig({ ...config, noAveragingDown: e.target.checked })}
              />
              No Averaging Down
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={config.noRevengeTrading}
                onChange={(e) => setConfig({ ...config, noRevengeTrading: e.target.checked })}
              />
              Revenge Cooldown
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={config.noOvernightIntraday}
                onChange={(e) => setConfig({ ...config, noOvernightIntraday: e.target.checked })}
              />
              15:00 IST Cutoff
            </label>
            <label className="flex items-center gap-1.5">
              <span>Est. Dir Prob (%):</span>
              <input
                type="number"
                min={1}
                max={95}
                step={1}
                value={directionalProbPct}
                onChange={(e) =>
                  setDirectionalProbPct(Math.max(1, Math.min(95, Number(e.target.value) || 50)))
                }
                className="w-16 rounded border border-input bg-background px-2 py-0.5 font-mono text-xs tabular-nums text-foreground"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span>Test Loss Lockout (₹):</span>
              <input
                type="number"
                min={0}
                step={25}
                value={simulatedDailyLoss}
                onChange={(e) => setSimulatedDailyLoss(Math.max(0, Number(e.target.value) || 0))}
                className="w-20 rounded border border-input bg-background px-2 py-0.5 font-mono text-xs tabular-nums text-foreground"
              />
            </label>
          </div>
        </div>

        {/* Right: Sizing & Cost Output */}
        <div className="flex flex-col justify-between rounded-lg border border-border bg-background/70 p-4 lg:col-span-5">
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-3 border-b border-border/70 pb-3">
              <div>
                <div className="text-muted-foreground">Calculated Quantity</div>
                <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-foreground">
                  {evaluation.quantity} <span className="text-xs font-normal text-muted-foreground">shares</span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-muted-foreground">Remaining Daily Budget</div>
                <div
                  className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${
                    evaluation.isDailyLockoutActive ? "text-red-400" : "text-emerald-400"
                  }`}
                >
                  ₹{evaluation.remainingDailyRiskBudget.toFixed(0)}
                </div>
              </div>
            </div>

            <div className="space-y-1 font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="font-sans text-muted-foreground">Gross / Net Risk at SL</span>
                <span className="text-red-400">
                  ₹{evaluation.grossRiskInr.toFixed(2)} / ₹{evaluation.netRiskInr.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-muted-foreground">Net Reward at T1 / T2</span>
                <span className="text-emerald-400">
                  ₹{evaluation.netRewardT1Inr.toFixed(2)} / ₹{evaluation.netRewardT2Inr.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-muted-foreground">Gross / Net R:R (T1)</span>
                <span className="text-foreground">
                  {evaluation.grossRiskRewardT1.toFixed(2)}R / {evaluation.netRiskRewardT1.toFixed(2)}R
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-muted-foreground">
                  Est. Costs (Brokerage + STT + GST + Slippage)
                </span>
                <span className="text-amber-300">₹{evaluation.estimatedCosts.totalCosts.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-muted-foreground">Capital Required</span>
                <span className="text-foreground">₹{evaluation.capitalRequired.toLocaleString("en-IN")}</span>
              </div>
            </div>

            {evaluation.tradeQuality && (
              <div className="rounded-md border border-border/80 bg-card/70 p-2.5 text-[11px] space-y-1">
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="font-sans font-semibold text-foreground">Trade Quality vs Probability</span>
                  <span
                    className={
                      evaluation.tradeQuality.expectedValueR >= 0 ? "text-emerald-400 font-bold" : "text-red-400 font-bold"
                    }
                  >
                    EV {evaluation.tradeQuality.expectedValueR >= 0 ? "+" : ""}
                    {evaluation.tradeQuality.expectedValueR.toFixed(2)}R
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-muted-foreground">
                  <span>High Prob: {evaluation.tradeQuality.isHighDirectionalProbability ? "YES" : "NO"}</span>
                  <span>High Quality: {evaluation.tradeQuality.isHighQualityTrade ? "YES" : "NO"}</span>
                  <span>High EV: {evaluation.tradeQuality.isHighExpectedValue ? "YES" : "NO"}</span>
                  <span>Low Risk: {evaluation.tradeQuality.isLowRiskTrade ? "YES" : "NO"}</span>
                </div>
                <div className="text-muted-foreground">{evaluation.tradeQuality.summary}</div>
              </div>
            )}

            {evaluation.rejectionReasons.length > 0 && (
              <div
                role="alert"
                className="mt-2 space-y-1 rounded-md border border-red-500/40 bg-red-500/10 p-2.5 text-[11px] text-red-300"
              >
                {evaluation.rejectionReasons.map((r, idx) => (
                  <div key={idx}>• {r}</div>
                ))}
              </div>
            )}
          </div>

          {onExecutePaperTrade && (
            <button
              type="button"
              onClick={handlePaperSubmit}
              disabled={!evaluation.allowed || submitting}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ClipboardCheck className="h-4 w-4" />
              {submitting
                ? "Logging Paper Trade..."
                : evaluation.allowed
                  ? `Log Paper ${direction} (${evaluation.quantity} ${symbol})`
                  : "Trade Blocked by Risk Gatekeeper"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
