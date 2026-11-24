export const DEFAULT_INTRADAY_RISK_SETTINGS = {
  maxRiskPerTrade: 200,
  maxDailyLoss: 400,
  maxOpenPositions: 2,
  minimumRiskReward: 1.5,
} as const;

export type TradeDirection = "long" | "short";

export interface IntradayTradePlanInput {
  direction: TradeDirection;
  entry: number;
  stopLoss: number;
  target1: number;
  target2: number;
  capital: number;
  estimatedCostPerShare: number;
  liquidityLimit: number;
  dailyLossSoFar: number;
  openPositions: number;
  maxRiskPerTrade: number;
  maxDailyLoss: number;
  maxOpenPositions: number;
  minimumRiskReward: number;
}

export interface IntradayTradePlanResult {
  eligible: boolean;
  reason: string;
  quantity: number;
  maxLoss: number;
  estimatedCosts: number;
  riskReward: number;
  target2RiskReward: number;
}

function noTrade(reason: string): IntradayTradePlanResult {
  return {
    eligible: false,
    reason,
    quantity: 0,
    maxLoss: 0,
    estimatedCosts: 0,
    riskReward: 0,
    target2RiskReward: 0,
  };
}

export function calculateIntradayTradePlan(input: IntradayTradePlanInput): IntradayTradePlanResult {
  const values = [
    input.entry,
    input.stopLoss,
    input.target1,
    input.target2,
    input.capital,
    input.estimatedCostPerShare,
    input.liquidityLimit,
    input.dailyLossSoFar,
    input.openPositions,
    input.maxRiskPerTrade,
    input.maxDailyLoss,
    input.maxOpenPositions,
    input.minimumRiskReward,
  ];
  if (values.some((value) => !Number.isFinite(value))) return noTrade("Enter valid numbers for every field.");
  if (input.entry <= 0 || input.stopLoss <= 0 || input.target1 <= 0 || input.target2 <= 0) {
    return noTrade("Entry, stop-loss, and both targets must be above zero.");
  }
  if (input.capital <= 0 || input.liquidityLimit <= 0 || input.estimatedCostPerShare < 0) {
    return noTrade("Capital and liquidity limit must be positive; costs cannot be negative.");
  }
  if (input.dailyLossSoFar < 0 || input.openPositions < 0) {
    return noTrade("Daily loss and open positions cannot be negative.");
  }
  if (input.openPositions >= input.maxOpenPositions) {
    return noTrade(`Position limit reached (${input.maxOpenPositions} open).`);
  }
  if (input.dailyLossSoFar >= input.maxDailyLoss) {
    return noTrade(`Daily loss limit reached (₹${input.maxDailyLoss}).`);
  }

  const stopDistance = input.direction === "long"
    ? input.entry - input.stopLoss
    : input.stopLoss - input.entry;
  const target1Distance = input.direction === "long"
    ? input.target1 - input.entry
    : input.entry - input.target1;
  const target2Distance = input.direction === "long"
    ? input.target2 - input.entry
    : input.entry - input.target2;

  if (stopDistance <= 0) return noTrade("Stop-loss must be beyond entry in the risk direction.");
  if (target1Distance <= 0 || target2Distance <= target1Distance) {
    return noTrade("Target 1 and Target 2 must be beyond entry, with Target 2 farther away.");
  }

  const riskPerShare = stopDistance + input.estimatedCostPerShare;
  const netRewardPerShare = target1Distance - input.estimatedCostPerShare;
  if (netRewardPerShare <= 0) return noTrade("Estimated costs exceed the Target 1 reward.");

  const riskReward = netRewardPerShare / riskPerShare;
  if (riskReward < input.minimumRiskReward) {
    return noTrade(`Risk/reward is below the ${input.minimumRiskReward.toFixed(1)}R minimum.`);
  }

  const remainingDailyRisk = input.maxDailyLoss - input.dailyLossSoFar;
  const riskBudget = Math.min(input.maxRiskPerTrade, remainingDailyRisk);
  const quantity = Math.floor(Math.min(
    riskBudget / riskPerShare,
    input.capital / input.entry,
    input.liquidityLimit,
  ));
  if (quantity < 1) return noTrade("Risk, capital, costs, or liquidity allows no whole-share position.");

  return {
    eligible: true,
    reason: "Risk checks passed for this manually entered plan.",
    quantity,
    maxLoss: Math.round(quantity * riskPerShare * 100) / 100,
    estimatedCosts: Math.round(quantity * input.estimatedCostPerShare * 100) / 100,
    riskReward: Math.round(riskReward * 100) / 100,
    target2RiskReward: Math.round(((target2Distance - input.estimatedCostPerShare) / riskPerShare) * 100) / 100,
  };
}