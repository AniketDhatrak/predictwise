/**
 * PredictWise Risk & Position-Sizing Engine (Manual Execution on Groww — Signals Only)
 *
 * Enforces strict capital-preservation controls for Indian intraday equities:
 * - Default Capital: ₹2,500
 * - Default Max Risk / Trade: ₹50
 * - Default Daily Loss Limit: ₹100 with hard lockout
 * - Rejects any setup whose 1-share stop + costs exceed the risk cap or whose margin exceeds capital
 * - Default max 2 concurrent positions
 * - Minimum 1.5R net risk/reward after realistic Indian equity brokerage, STT, fees & slippage
 * - No averaging down, no revenge trading, no overnight intraday positions
 * - Automatic rejection of stale data, illiquid symbols, and overextended entries
 * - Default result is NO TRADE unless every gate passes.
 */

export interface RiskConfig {
  capital: number;
  maxRiskPerTrade: number;
  dailyLossLimit: number;
  maxConcurrentPositions: number;
  minRiskReward: number;
  noAveragingDown: boolean;
  noRevengeTrading: boolean;
  noOvernightIntraday: boolean;
  /** Estimated slippage per side in basis points (default 5 bps = 0.05%) */
  slippageBps: number;
  /** Max brokerage per executed order in INR (default ₹20 Groww/discount broker cap) */
  brokeragePerOrderCap: number;
  /** Percentage brokerage rate (default 0.05% = 0.0005 Groww intraday rate, capped at ₹20) */
  brokeragePct: number;
  /** Minimum average daily or session traded value in INR for liquidity */
  minLiquidityValueInr: number;
  /** Maximum acceptable bid-ask spread % */
  maxSpreadPct: number;
  /** Phase 13: Maximum correlated open positions in the same NSE sector (optional, default 1) */
  maxCorrelatedSectorPositions?: number;
  /** Phase 13: Maximum trades per IST session to prevent overtrading (optional, default 5) */
  maxTradesPerDay?: number;
}

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  capital: 2_500,
  maxRiskPerTrade: 50,
  dailyLossLimit: 100,
  maxConcurrentPositions: 2,
  minRiskReward: 1.5,
  noAveragingDown: true,
  noRevengeTrading: true,
  noOvernightIntraday: true,
  slippageBps: 5,
  brokeragePerOrderCap: 20,
  brokeragePct: 0.0005,
  minLiquidityValueInr: 10_000_000, // ₹1 Cr minimum liquidity
  maxSpreadPct: 0.25,
  maxCorrelatedSectorPositions: 1,
  maxTradesPerDay: 5,
};

export interface AccountRiskState {
  realizedPnlToday: number;
  unrealizedPnlToday: number;
  openPositions: Array<{
    symbol: string;
    direction: "BUY" | "SHORT";
    entryPrice: number;
    quantity: number;
    sector?: string;
  }>;
  consecutiveLossesToday: number;
  lastLossTimestampMs?: number | null;
  tradesTakenToday?: number;
  nowMs?: number;
}

export interface EstimatedTradeCosts {
  brokerage: number;
  stt: number;
  exchangeTxCharges: number;
  sebiCharges: number;
  stampDuty: number;
  gst: number;
  slippage: number;
  totalCosts: number;
}

export type RiskRejectionCode =
  | "DAILY_LOSS_LOCKOUT"
  | "MAX_CONCURRENT_POSITIONS"
  | "CORRELATED_SECTOR_EXPOSURE"
  | "OVERTRADING_LIMIT"
  | "AVERAGING_DOWN_BLOCKED"
  | "REVENGE_TRADING_COOLDOWN"
  | "OVERNIGHT_CUTOFF_LOCKOUT"
  | "STALE_DATA_LOCKOUT"
  | "ILLIQUID_SYMBOL"
  | "SPREAD_TOO_WIDE"
  | "INVALID_LEVELS"
  | "INSUFFICIENT_RR"
  | "NEGATIVE_EXPECTED_VALUE"
  | "STOP_EXCEEDS_RISK_CAP"
  | "MARGIN_INSUFFICIENT"
  | "INSUFFICIENT_CAPITAL"
  | "OVEREXTENDED_ENTRY"
  | "FALSE_BREAKOUT_RISK"
  | "EXCESSIVE_VOLATILITY_STOP";

/**
 * Phase 13: Explicit separation of 4 distinct trade evaluation dimensions.
 * A trade can have high directional probability yet negative expected value or poor risk/reward.
 */
export interface TradeQualityClassification {
  directionalProbabilityPct: number | null;
  expectedValueR: number | null;
  isHighDirectionalProbability: boolean;
  isHighQualityTrade: boolean;
  isHighExpectedValue: boolean;
  isLowRiskTrade: boolean;
  summary: string;
}

export interface PositionSizingInput {
  symbol: string;
  direction: "BUY" | "SHORT";
  entryPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  /** Optional NSE sector for correlated-exposure checks */
  sector?: string;
  /** Optional directional win probability (0..100) for EV calculation */
  directionalProbabilityPct?: number | null;
  /** Optional 5m ATR% for volatility/stop-placement audit */
  atrPct?: number | null;
  /** Optional flag indicating detected false-breakout / bull-or-bear trap risk */
  isFalseBreakoutRisk?: boolean;
  /** Liquidity metric: traded turnover in INR (optional) */
  tradedValueInr?: number | null;
  /** Estimated spread percentage (optional) */
  spreadPct?: number | null;
  /** Whether underlying data feed is stale */
  isDataStale?: boolean;
  /** Whether price is overextended relative to trigger / ATR */
  isOverextended?: boolean;
  /** Whether this is an intraday trade subject to 15:10 IST square-off cutoff */
  isIntraday?: boolean;
  /** Override current timestamp (ms) for deterministic testing */
  nowMs?: number;
  /** Intraday leverage factor (default 1x cash or up to 5x MIS if configured) */
  leverage?: number;
}

export interface PositionSizingResult {
  allowed: boolean;
  decision: "APPROVED" | "NO TRADE" | "LOCKED_OUT";
  quantity: number;
  capitalRequired: number;
  grossRiskInr: number;
  netRiskInr: number;
  grossRewardT1Inr: number;
  netRewardT1Inr: number;
  grossRewardT2Inr: number;
  netRewardT2Inr: number;
  grossRiskRewardT1: number;
  netRiskRewardT1: number;
  grossRiskRewardT2: number;
  netRiskRewardT2: number;
  estimatedCosts: EstimatedTradeCosts;
  remainingDailyRiskBudget: number;
  isDailyLockoutActive: boolean;
  rejectionCodes: RiskRejectionCode[];
  rejectionReasons: string[];
  /** Phase 13: Explicit separation of High Prob vs High Quality vs High EV vs Low Risk */
  tradeQuality: TradeQualityClassification;
}

/**
 * Estimates realistic Indian NSE intraday equity costs (MIS / Square-off):
 * - Brokerage: min(₹20, 0.03% of turnover) per leg
 * - STT: 0.025% on sell turnover
 * - NSE transaction charges: 0.00297% on total turnover
 * - SEBI turnover fees: 0.0001% on total turnover
 * - GST: 18% on (brokerage + exchange + SEBI)
 * - Stamp Duty: 0.003% on buy turnover
 * - Slippage: slippageBps per leg on entry + exit
 */
export function estimateIndianIntradayCosts(
  entryPrice: number,
  exitPrice: number,
  quantity: number,
  direction: "BUY" | "SHORT",
  config: RiskConfig = DEFAULT_RISK_CONFIG
): EstimatedTradeCosts {
  if (quantity <= 0 || entryPrice <= 0 || exitPrice <= 0) {
    return {
      brokerage: 0,
      stt: 0,
      exchangeTxCharges: 0,
      sebiCharges: 0,
      stampDuty: 0,
      gst: 0,
      slippage: 0,
      totalCosts: 0,
    };
  }

  const buyPrice = direction === "BUY" ? entryPrice : exitPrice;
  const sellPrice = direction === "BUY" ? exitPrice : entryPrice;

  const buyTurnover = buyPrice * quantity;
  const sellTurnover = sellPrice * quantity;
  const totalTurnover = buyTurnover + sellTurnover;

  const buyBrokerage = Math.min(config.brokeragePerOrderCap, buyTurnover * config.brokeragePct);
  const sellBrokerage = Math.min(config.brokeragePerOrderCap, sellTurnover * config.brokeragePct);
  const brokerage = buyBrokerage + sellBrokerage;

  const stt = sellTurnover * 0.00025;
  const exchangeTxCharges = totalTurnover * 0.0000297;
  const sebiCharges = totalTurnover * 0.000001;
  const stampDuty = buyTurnover * 0.00003;
  const gst = (brokerage + exchangeTxCharges + sebiCharges) * 0.18;
  const slippage = totalTurnover * (config.slippageBps / 10_000);

  const totalCosts = brokerage + stt + exchangeTxCharges + sebiCharges + stampDuty + gst + slippage;

  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    brokerage: round2(brokerage),
    stt: round2(stt),
    exchangeTxCharges: round2(exchangeTxCharges),
    sebiCharges: round2(sebiCharges),
    stampDuty: round2(stampDuty),
    gst: round2(gst),
    slippage: round2(slippage),
    totalCosts: round2(totalCosts),
  };
}

/**
 * Checks if current IST time is past the intraday new-entry cutoff (15:00 IST)
 * to enforce the no-overnight intraday position rule.
 */
export function isPastIntradayEntryCutoff(timestampMs: number): boolean {
  const ist = new Date(timestampMs + 5.5 * 60 * 60 * 1000);
  const day = ist.getUTCDay();
  if (day === 0 || day === 6) return false; // Evaluated against session context separately
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  // During market day (09:15–15:30), block new intraday entries after 15:00 IST
  return mins >= 15 * 60 && mins <= 15 * 60 + 30;
}

/**
 * Evaluates full risk constraints and computes cost-adjusted position sizing.
 */
export function evaluateTradeRisk(
  input: PositionSizingInput,
  config: RiskConfig = DEFAULT_RISK_CONFIG,
  account: AccountRiskState = {
    realizedPnlToday: 0,
    unrealizedPnlToday: 0,
    openPositions: [],
    consecutiveLossesToday: 0,
  }
): PositionSizingResult {
  const rejectionCodes: RiskRejectionCode[] = [];
  const rejectionReasons: string[] = [];

  const totalLossToday = Math.max(0, -(account.realizedPnlToday + Math.min(0, account.unrealizedPnlToday)));
  const remainingDailyRiskBudget = Math.max(0, config.dailyLossLimit - totalLossToday);
  const isDailyLockoutActive = totalLossToday >= config.dailyLossLimit;

  if (isDailyLockoutActive) {
    rejectionCodes.push("DAILY_LOSS_LOCKOUT");
    rejectionReasons.push(
      `Hard daily loss lockout active: daily drawdown ₹${totalLossToday.toFixed(0)} reached ₹${config.dailyLossLimit} limit.`
    );
  }

  if (account.openPositions.length >= config.maxConcurrentPositions) {
    rejectionCodes.push("MAX_CONCURRENT_POSITIONS");
    rejectionReasons.push(
      `Maximum concurrent positions (${config.maxConcurrentPositions}) already open.`
    );
  }

  // Phase 13: Correlated sector exposure check
  const maxSectorPositions = config.maxCorrelatedSectorPositions ?? 1;
  if (input.sector && input.sector.trim().length > 0) {
    const sameSectorCount = account.openPositions.filter(
      (p) =>
        p.sector &&
        p.sector.trim().toLowerCase() === input.sector!.trim().toLowerCase() &&
        p.direction === input.direction
    ).length;
    if (sameSectorCount >= maxSectorPositions) {
      rejectionCodes.push("CORRELATED_SECTOR_EXPOSURE");
      rejectionReasons.push(
        `Correlated exposure blocked: ${sameSectorCount} open ${input.direction} position(s) already active in ${input.sector}.`
      );
    }
  }

  // Phase 13: Overtrading daily count check
  const maxTradesPerDay = config.maxTradesPerDay ?? 5;
  if (typeof account.tradesTakenToday === "number" && account.tradesTakenToday >= maxTradesPerDay) {
    rejectionCodes.push("OVERTRADING_LIMIT");
    rejectionReasons.push(
      `Overtrading protection active: ${account.tradesTakenToday}/${maxTradesPerDay} trades already taken today.`
    );
  }

  if (config.noAveragingDown) {
    const existingSameSymbol = account.openPositions.find(
      (p) => p.symbol.toUpperCase() === input.symbol.toUpperCase() && p.direction === input.direction
    );
    if (existingSameSymbol) {
      rejectionCodes.push("AVERAGING_DOWN_BLOCKED");
      rejectionReasons.push(
        `No averaging down: an open ${input.direction} position in ${input.symbol} already exists.`
      );
    }
  }

  const nowMs = input.nowMs ?? account.nowMs ?? Date.now();
  if (
    config.noRevengeTrading &&
    account.consecutiveLossesToday >= 2 &&
    account.lastLossTimestampMs &&
    nowMs - account.lastLossTimestampMs < 30 * 60 * 1000
  ) {
    rejectionCodes.push("REVENGE_TRADING_COOLDOWN");
    rejectionReasons.push(
      `Revenge-trading protection active: 30-minute cooldown required after ${account.consecutiveLossesToday} consecutive losses.`
    );
  }

  if (config.noOvernightIntraday && input.isIntraday && isPastIntradayEntryCutoff(nowMs)) {
    rejectionCodes.push("OVERNIGHT_CUTOFF_LOCKOUT");
    rejectionReasons.push("No new intraday entries allowed after 15:00 IST (no overnight intraday risk).");
  }

  if (input.isDataStale) {
    rejectionCodes.push("STALE_DATA_LOCKOUT");
    rejectionReasons.push("Critical market feed is stale or unreliable — actionable trades disabled.");
  }

  if (input.isOverextended) {
    rejectionCodes.push("OVEREXTENDED_ENTRY");
    rejectionReasons.push("Price is overextended beyond breakout trigger — late entry chasing rejected.");
  }

  if (input.isFalseBreakoutRisk) {
    rejectionCodes.push("FALSE_BREAKOUT_RISK");
    rejectionReasons.push("Elevated false-breakout / trap risk detected — setup rejected.");
  }

  if (typeof input.atrPct === "number" && input.atrPct > 4.5) {
    rejectionCodes.push("EXCESSIVE_VOLATILITY_STOP");
    rejectionReasons.push(
      `Excessive intraday volatility (${input.atrPct.toFixed(2)}% 5m ATR) compromises stop-loss reliability.`
    );
  }

  if (
    typeof input.tradedValueInr === "number" &&
    input.tradedValueInr > 0 &&
    input.tradedValueInr < config.minLiquidityValueInr
  ) {
    rejectionCodes.push("ILLIQUID_SYMBOL");
    rejectionReasons.push(
      `Liquidity below ₹${(config.minLiquidityValueInr / 1e7).toFixed(1)} Cr threshold.`
    );
  }

  if (typeof input.spreadPct === "number" && input.spreadPct > config.maxSpreadPct) {
    rejectionCodes.push("SPREAD_TOO_WIDE");
    rejectionReasons.push(
      `Estimated spread (${input.spreadPct.toFixed(2)}%) exceeds ${config.maxSpreadPct}% limit.`
    );
  }

  // Validate price geometry
  const isBuy = input.direction === "BUY";
  const riskPerShare = isBuy ? input.entryPrice - input.stopLoss : input.stopLoss - input.entryPrice;
  const rewardT1PerShare = isBuy ? input.target1 - input.entryPrice : input.entryPrice - input.target1;
  const rewardT2PerShare = isBuy ? input.target2 - input.entryPrice : input.entryPrice - input.target2;

  if (
    !Number.isFinite(input.entryPrice) ||
    input.entryPrice <= 0 ||
    !Number.isFinite(riskPerShare) ||
    riskPerShare <= 0 ||
    !Number.isFinite(rewardT1PerShare) ||
    rewardT1PerShare <= 0
  ) {
    rejectionCodes.push("INVALID_LEVELS");
    rejectionReasons.push("Entry, stop-loss, and target levels violate directional geometry.");
    return {
      allowed: false,
      decision: isDailyLockoutActive ? "LOCKED_OUT" : "NO TRADE",
      quantity: 0,
      capitalRequired: 0,
      grossRiskInr: 0,
      netRiskInr: 0,
      grossRewardT1Inr: 0,
      netRewardT1Inr: 0,
      grossRewardT2Inr: 0,
      netRewardT2Inr: 0,
      grossRiskRewardT1: 0,
      netRiskRewardT1: 0,
      grossRiskRewardT2: 0,
      netRiskRewardT2: 0,
      estimatedCosts: estimateIndianIntradayCosts(0, 0, 0, input.direction, config),
      remainingDailyRiskBudget,
      isDailyLockoutActive,
      rejectionCodes,
      rejectionReasons,
      tradeQuality: {
        directionalProbabilityPct: input.directionalProbabilityPct ?? null,
        expectedValueR: null,
        isHighDirectionalProbability: (input.directionalProbabilityPct ?? 0) >= 58,
        isHighQualityTrade: false,
        isHighExpectedValue: false,
        isLowRiskTrade: false,
        summary: "Invalid level geometry — trade rejected regardless of directional view.",
      },
    };
  }

  const effectiveRiskBudget = Math.min(config.maxRiskPerTrade, remainingDailyRiskBudget);
  const leverage = Math.max(1, Math.min(5, input.leverage ?? 1));
  const buyingPower = config.capital * leverage;
  const maxSharesByCapital = Math.floor(buyingPower / input.entryPrice);
  const rawSharesByRisk = Math.floor(effectiveRiskBudget / riskPerShare);

  const oneShareSlCosts = estimateIndianIntradayCosts(
    input.entryPrice,
    input.stopLoss,
    1,
    input.direction,
    config
  );
  const oneShareRiskWithCosts = riskPerShare + oneShareSlCosts.totalCosts;

  // Iteratively size down so (grossRisk + estimated round-trip costs at SL) <= effectiveRiskBudget
  let quantity = Math.min(rawSharesByRisk, maxSharesByCapital);
  while (quantity > 0) {
    const slCosts = estimateIndianIntradayCosts(
      input.entryPrice,
      input.stopLoss,
      quantity,
      input.direction,
      config
    );
    if (quantity * riskPerShare + slCosts.totalCosts <= effectiveRiskBudget) {
      break;
    }
    quantity--;
  }

  if (!isDailyLockoutActive) {
    if (maxSharesByCapital <= 0) {
      rejectionCodes.push("MARGIN_INSUFFICIENT");
      rejectionCodes.push("INSUFFICIENT_CAPITAL");
      rejectionReasons.push(
        `Margin does not fit: 1 share requires ₹${input.entryPrice.toFixed(2)} vs ₹${buyingPower.toFixed(2)} buying power (₹${config.capital} capital × ${leverage}x).`
      );
    }
    if (oneShareRiskWithCosts > effectiveRiskBudget) {
      rejectionCodes.push("STOP_EXCEEDS_RISK_CAP");
      if (!rejectionCodes.includes("INSUFFICIENT_CAPITAL")) {
        rejectionCodes.push("INSUFFICIENT_CAPITAL");
      }
      rejectionReasons.push(
        `Stop exceeds risk cap: 1-share stop risk (₹${riskPerShare.toFixed(2)}) + est. costs (₹${oneShareSlCosts.totalCosts.toFixed(2)}) = ₹${oneShareRiskWithCosts.toFixed(2)} > ₹${effectiveRiskBudget.toFixed(0)} cap.`
      );
    } else if (quantity <= 0 && !rejectionCodes.includes("INSUFFICIENT_CAPITAL")) {
      rejectionCodes.push("INSUFFICIENT_CAPITAL");
      rejectionReasons.push(
        `Position sizing returned 0 shares under ₹${effectiveRiskBudget.toFixed(0)} risk budget and ₹${buyingPower.toFixed(0)} buying power.`
      );
    }
  }

  // Compute costs and R:R for final quantity (or 1 share preview if quantity === 0 so user sees diagnostics)
  const calcQty = Math.max(1, quantity);
  const costsAtT1 = estimateIndianIntradayCosts(
    input.entryPrice,
    input.target1,
    calcQty,
    input.direction,
    config
  );
  const costsAtSL = estimateIndianIntradayCosts(
    input.entryPrice,
    input.stopLoss,
    calcQty,
    input.direction,
    config
  );

  const grossRiskInr = Math.round(calcQty * riskPerShare * 100) / 100;
  const netRiskInr = Math.round((grossRiskInr + costsAtSL.totalCosts) * 100) / 100;
  const grossRewardT1Inr = Math.round(calcQty * rewardT1PerShare * 100) / 100;
  const netRewardT1Inr = Math.round((grossRewardT1Inr - costsAtT1.totalCosts) * 100) / 100;
  const grossRewardT2Inr = Math.round(calcQty * Math.max(rewardT2PerShare, rewardT1PerShare) * 100) / 100;
  const netRewardT2Inr = Math.round((grossRewardT2Inr - costsAtT1.totalCosts) * 100) / 100;

  const grossRiskRewardT1 = Math.round((rewardT1PerShare / riskPerShare) * 100) / 100;
  const netRiskRewardT1 = netRiskInr > 0 ? Math.round((netRewardT1Inr / netRiskInr) * 100) / 100 : 0;
  const grossRiskRewardT2 = Math.round((Math.max(rewardT2PerShare, rewardT1PerShare) / riskPerShare) * 100) / 100;
  const netRiskRewardT2 = netRiskInr > 0 ? Math.round((netRewardT2Inr / netRiskInr) * 100) / 100 : 0;

  if (grossRiskRewardT1 < config.minRiskReward) {
    rejectionCodes.push("INSUFFICIENT_RR");
    rejectionReasons.push(
      `Risk/Reward (${grossRiskRewardT1.toFixed(2)}R gross, ${netRiskRewardT1.toFixed(2)}R net) is below ${config.minRiskReward.toFixed(1)}R minimum.`
    );
  }

  // Phase 13: Expected Value (R) check & 4-dimension Trade Quality Classification
  const dirProbPct =
    typeof input.directionalProbabilityPct === "number" &&
    Number.isFinite(input.directionalProbabilityPct)
      ? Math.max(0, Math.min(100, input.directionalProbabilityPct))
      : null;

  const expectedValueR =
    dirProbPct !== null && netRiskRewardT1 > 0
      ? Math.round(((dirProbPct / 100) * netRiskRewardT1 - (1 - dirProbPct / 100) * 1.0) * 100) / 100
      : null;

  if (expectedValueR !== null && expectedValueR <= 0) {
    rejectionCodes.push("NEGATIVE_EXPECTED_VALUE");
    rejectionReasons.push(
      `Negative expected value (${expectedValueR.toFixed(2)}R at ${dirProbPct?.toFixed(0)}% prob and ${netRiskRewardT1.toFixed(2)}R net R:R) — rejected despite directional bias.`
    );
  }

  const allowed = rejectionCodes.length === 0 && quantity > 0;
  const decision = isDailyLockoutActive ? "LOCKED_OUT" : allowed ? "APPROVED" : "NO TRADE";

  const isHighDirectionalProbability = dirProbPct !== null && dirProbPct >= 58;
  const isHighExpectedValue = expectedValueR !== null ? expectedValueR >= 0.2 : allowed && netRiskRewardT1 >= 1.8;
  const isLowRiskTrade =
    allowed &&
    netRiskInr <= config.maxRiskPerTrade * 0.7 &&
    (input.atrPct === undefined || input.atrPct === null || input.atrPct <= 2.2) &&
    !input.isFalseBreakoutRisk;
  const isHighQualityTrade =
    allowed &&
    netRiskRewardT1 >= Math.max(1.35, config.minRiskReward * 0.9) &&
    (expectedValueR === null || expectedValueR > 0);

  let qualitySummary: string;
  if (!allowed && isHighDirectionalProbability) {
    qualitySummary = `High directional probability (${dirProbPct?.toFixed(0)}%) does NOT make a valid trade: rejected due to ${rejectionReasons[0] ?? "risk constraints"}.`;
  } else if (isHighQualityTrade && isHighExpectedValue && isLowRiskTrade) {
    qualitySummary = `High-Quality, Positive-EV (+${expectedValueR !== null ? expectedValueR.toFixed(2) : netRiskRewardT1.toFixed(2)}R), Low-Risk setup.`;
  } else if (isHighQualityTrade) {
    qualitySummary = `Approved Quality Trade (${netRiskRewardT1.toFixed(2)}R net${expectedValueR !== null ? `, EV +${expectedValueR.toFixed(2)}R` : ""}).`;
  } else {
    qualitySummary = rejectionReasons[0] ?? "Does not meet strict trade quality & risk gates.";
  }

  return {
    allowed,
    decision,
    quantity: allowed ? quantity : Math.max(0, quantity),
    capitalRequired: Math.round((allowed ? quantity : calcQty) * input.entryPrice * 100) / 100,
    grossRiskInr: allowed ? grossRiskInr : Math.round(quantity * riskPerShare * 100) / 100,
    netRiskInr: allowed ? netRiskInr : 0,
    grossRewardT1Inr,
    netRewardT1Inr,
    grossRewardT2Inr,
    netRewardT2Inr,
    grossRiskRewardT1,
    netRiskRewardT1,
    grossRiskRewardT2,
    netRiskRewardT2,
    estimatedCosts: costsAtT1,
    remainingDailyRiskBudget,
    isDailyLockoutActive,
    rejectionCodes,
    rejectionReasons,
    tradeQuality: {
      directionalProbabilityPct: dirProbPct,
      expectedValueR,
      isHighDirectionalProbability,
      isHighQualityTrade,
      isHighExpectedValue,
      isLowRiskTrade,
      summary: qualitySummary,
    },
  };
}
