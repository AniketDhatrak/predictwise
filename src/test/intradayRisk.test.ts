import { describe, expect, it } from "vitest";
import { calculateIntradayTradePlan, DEFAULT_INTRADAY_RISK_SETTINGS } from "@/lib/intradayRisk";

const validPlan = {
  direction: "long" as const,
  entry: 100,
  stopLoss: 95,
  target1: 107.5,
  target2: 110,
  capital: 5000,
  estimatedCostPerShare: 1,
  liquidityLimit: 25,
  dailyLossSoFar: 0,
  openPositions: 0,
  maxRiskPerTrade: DEFAULT_INTRADAY_RISK_SETTINGS.maxRiskPerTrade,
  maxDailyLoss: DEFAULT_INTRADAY_RISK_SETTINGS.maxDailyLoss,
  maxOpenPositions: DEFAULT_INTRADAY_RISK_SETTINGS.maxOpenPositions,
  minimumRiskReward: DEFAULT_INTRADAY_RISK_SETTINGS.minimumRiskReward,
};

describe("intraday risk controls", () => {
  it("defaults maximum risk per trade to ₹200", () => {
    expect(DEFAULT_INTRADAY_RISK_SETTINGS.maxRiskPerTrade).toBe(200);
  });

  it("defaults maximum daily loss to ₹400", () => {
    expect(DEFAULT_INTRADAY_RISK_SETTINGS.maxDailyLoss).toBe(400);
  });

  it("defaults to no more than two simultaneous positions", () => {
    expect(DEFAULT_INTRADAY_RISK_SETTINGS.maxOpenPositions).toBe(2);
    expect(calculateIntradayTradePlan({ ...validPlan, openPositions: 2 }).eligible).toBe(false);
  });

  it("defaults the minimum risk/reward to 1.5R and rejects less", () => {
    expect(DEFAULT_INTRADAY_RISK_SETTINGS.minimumRiskReward).toBe(1.5);
    expect(calculateIntradayTradePlan({ ...validPlan, target1: 107.49 }).eligible).toBe(false);
  });

  it("blocks new plans once the ₹400 daily loss limit is reached", () => {
    const result = calculateIntradayTradePlan({ ...validPlan, dailyLossSoFar: 400 });
    expect(result.eligible).toBe(false);
    expect(result.reason).toContain("₹400");
  });

  it("sizes against risk, capital, and liquidity using estimated costs", () => {
    const result = calculateIntradayTradePlan(validPlan);
    expect(result.eligible).toBe(true);
    expect(result.quantity).toBe(25);
    expect(result.maxLoss).toBe(150);
    expect(result.estimatedCosts).toBe(25);
    expect(result.riskReward).toBe(1.5);
  });
});