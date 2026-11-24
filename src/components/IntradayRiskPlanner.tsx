import { useMemo, useState } from "react";
import { Calculator, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  calculateIntradayTradePlan,
  DEFAULT_INTRADAY_RISK_SETTINGS,
  type TradeDirection,
} from "@/lib/intradayRisk";

const RiskField = ({
  id,
  label,
  value,
  onChange,
  step = "0.01",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  step?: string;
}) => (
  <div className="space-y-1.5">
    <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
    <Input
      id={id}
      type="number"
      min="0"
      step={step}
      inputMode="decimal"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-9 font-mono text-sm"
    />
  </div>
);

const IntradayRiskPlanner = () => {
  const [direction, setDirection] = useState<TradeDirection>("long");
  const [entry, setEntry] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [target1, setTarget1] = useState("");
  const [target2, setTarget2] = useState("");
  const [capital, setCapital] = useState("");
  const [estimatedCostPerShare, setEstimatedCostPerShare] = useState("");
  const [liquidityLimit, setLiquidityLimit] = useState("");
  const [dailyLossSoFar, setDailyLossSoFar] = useState("0");
  const [openPositions, setOpenPositions] = useState("0");
  const [maxRiskPerTrade, setMaxRiskPerTrade] = useState(String(DEFAULT_INTRADAY_RISK_SETTINGS.maxRiskPerTrade));
  const [maxDailyLoss, setMaxDailyLoss] = useState(String(DEFAULT_INTRADAY_RISK_SETTINGS.maxDailyLoss));
  const [maxOpenPositions, setMaxOpenPositions] = useState(String(DEFAULT_INTRADAY_RISK_SETTINGS.maxOpenPositions));
  const [minimumRiskReward, setMinimumRiskReward] = useState(String(DEFAULT_INTRADAY_RISK_SETTINGS.minimumRiskReward));

  const requiredValues = [entry, stopLoss, target1, target2, capital, estimatedCostPerShare, liquidityLimit];
  const hasCompletePlan = requiredValues.every((value) => value.trim() !== "");
  const plan = useMemo(() => {
    if (!hasCompletePlan) return null;
    return calculateIntradayTradePlan({
      direction,
      entry: Number(entry),
      stopLoss: Number(stopLoss),
      target1: Number(target1),
      target2: Number(target2),
      capital: Number(capital),
      estimatedCostPerShare: Number(estimatedCostPerShare),
      liquidityLimit: Number(liquidityLimit),
      dailyLossSoFar: Number(dailyLossSoFar),
      openPositions: Number(openPositions),
      maxRiskPerTrade: Number(maxRiskPerTrade),
      maxDailyLoss: Number(maxDailyLoss),
      maxOpenPositions: Number(maxOpenPositions),
      minimumRiskReward: Number(minimumRiskReward),
    });
  }, [
    direction,
    entry,
    stopLoss,
    target1,
    target2,
    capital,
    estimatedCostPerShare,
    liquidityLimit,
    dailyLossSoFar,
    openPositions,
    maxRiskPerTrade,
    maxDailyLoss,
    maxOpenPositions,
    minimumRiskReward,
    hasCompletePlan,
  ]);

  return (
    <section className="glass-card space-y-4 rounded-xl p-4 sm:p-5" aria-labelledby="intraday-risk-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="intraday-risk-title" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            <Calculator className="h-4 w-4 text-primary" /> Trade Risk Planner
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">Manual plan sizing only. No signal or order is generated.</p>
        </div>
        <div className="flex gap-1" role="group" aria-label="Trade direction">
          <Button type="button" size="sm" variant={direction === "long" ? "default" : "outline"} onClick={() => setDirection("long")}>
            Buy
          </Button>
          <Button type="button" size="sm" variant={direction === "short" ? "destructive" : "outline"} onClick={() => setDirection("short")}>
            Short
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <RiskField id="plan-entry" label="Entry trigger (₹)" value={entry} onChange={setEntry} />
        <RiskField id="plan-stop" label="Stop-loss (₹)" value={stopLoss} onChange={setStopLoss} />
        <RiskField id="plan-target1" label="Target 1 (₹)" value={target1} onChange={setTarget1} />
        <RiskField id="plan-target2" label="Target 2 (₹)" value={target2} onChange={setTarget2} />
        <RiskField id="plan-capital" label="Capital available (₹)" value={capital} onChange={setCapital} step="1" />
        <RiskField id="plan-cost" label="Estimated costs / share (₹)" value={estimatedCostPerShare} onChange={setEstimatedCostPerShare} />
        <RiskField id="plan-liquidity" label="Liquidity quantity cap" value={liquidityLimit} onChange={setLiquidityLimit} step="1" />
        <RiskField id="plan-daily-loss" label="Daily loss so far (₹)" value={dailyLossSoFar} onChange={setDailyLossSoFar} step="1" />
        <RiskField id="plan-open-positions" label="Open positions" value={openPositions} onChange={setOpenPositions} step="1" />
        <RiskField id="plan-risk-per-trade" label="Max risk / trade (₹)" value={maxRiskPerTrade} onChange={setMaxRiskPerTrade} step="1" />
        <RiskField id="plan-daily-limit" label="Max daily loss (₹)" value={maxDailyLoss} onChange={setMaxDailyLoss} step="1" />
        <RiskField id="plan-max-positions" label="Max open positions" value={maxOpenPositions} onChange={setMaxOpenPositions} step="1" />
        <RiskField id="plan-min-rr" label="Minimum risk/reward (R)" value={minimumRiskReward} onChange={setMinimumRiskReward} />
      </div>

      <div className={`rounded-md border px-3 py-3 ${plan?.eligible ? "border-bullish/30 bg-bullish/5" : "border-neutral/30 bg-neutral/5"}`} aria-live="polite">
        <div className="flex items-start gap-2">
          <ShieldAlert className={`mt-0.5 h-4 w-4 shrink-0 ${plan?.eligible ? "text-bullish" : "text-neutral"}`} />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold">
              {plan?.eligible ? "Risk checks passed" : "INSUFFICIENT INPUT / NO TRADE"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {plan?.reason ?? "Enter entry, stop, both targets, capital, estimated costs, and a liquidity cap."}
            </p>
          </div>
          {plan?.eligible && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-right text-xs sm:grid-cols-4">
              <Result label="Quantity" value={plan.quantity.toLocaleString("en-IN")} />
              <Result label="Max loss" value={`₹${plan.maxLoss.toLocaleString("en-IN")}`} />
              <Result label="Target 1 R" value={`${plan.riskReward.toFixed(2)}R`} />
              <Result label="Target 2 R" value={`${plan.target2RiskReward.toFixed(2)}R`} />
            </div>
          )}
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-muted-foreground">
        Defaults: ₹200 maximum risk per trade, ₹400 maximum daily loss, two open positions, and 1.5R minimum. Include realistic costs; no averaging down or overnight positions. Risk settings and loss totals are entered manually and are not synced between devices. Plan expiry: 15:30 IST.
      </p>
    </section>
  );
};

function Result({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className="font-mono font-semibold">{value}</p>
    </div>
  );
}

export default IntradayRiskPlanner;