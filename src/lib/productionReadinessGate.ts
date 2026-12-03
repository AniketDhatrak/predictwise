/**
 * Phase 14 — Evidence Before Production Deployment (17-Point Pre-Production Gate)
 *
 * No model, feature, pattern, or AI agent enhancement may move from RESEARCH /
 * EXPERIMENTAL / CHALLENGER into live production without passing ALL 17 evidence
 * gates — including explicit single-stock & top-2-trade profit concentration risk
 * checks — and explicit human sign-off.
 */

export type ProductionLifecycleLabel =
  | "UNBACKTESTED"
  | "RESEARCH"
  | "EXPERIMENTAL"
  | "CHALLENGER"
  | "ELIGIBLE_FOR_MANUAL_PROMOTION";

export interface TradeProfitAttributionSample {
  symbol: string;
  netPnlInr: number;
  regime: string;
  foldIndex?: number;
}

export interface ConcentrationRiskReport {
  totalTrades: number;
  totalPositiveProfitInr: number;
  uniqueSymbolsTraded: number;
  topSymbol: string | null;
  topSymbolProfitSharePct: number;
  topTwoTradesProfitSharePct: number;
  herfindahlSymbolIndex: number; // 0..1 (1 = 100% concentrated in 1 stock)
  passesConcentrationCheck: boolean;
  reason: string;
}

export interface ReadinessCheckItem {
  id: number;
  code:
    | "COMPARE_VS_CURRENT_ENGINE"
    | "COMPARE_VS_SIMPLE_BASELINES"
    | "CHRONOLOGICAL_WALK_FORWARD"
    | "UNSEEN_OOS_DATA"
    | "TRANSACTION_COSTS_INCLUDED"
    | "SLIPPAGE_INCLUDED"
    | "MULTI_REGIME_EVALUATION"
    | "PROBABILITY_CALIBRATION"
    | "SAMPLE_SIZE_ADEQUACY"
    | "RISK_ADJUSTED_EXPECTANCY"
    | "DRAWDOWN_WITHIN_CEILING"
    | "FOLD_STABILITY"
    | "CONCENTRATION_RISK_CHECK"
    | "FEATURE_IMPORTANCE_EVALUATED"
    | "ABLATION_TESTING_PERFORMED"
    | "PATTERN_PERFORMANCE_EVALUATED"
    | "RESULTS_DOCUMENTED";
  label: string;
  passed: boolean;
  detail: string;
}

export interface ProductionReadinessInput {
  candidateName: string;
  candidateVersion: string;
  sampleSize: number;
  minSampleSize?: number;
  comparedAgainstCurrentEngine: boolean;
  beatsCurrentEngineAfterCosts: boolean;
  comparedAgainstSimpleBaselines: boolean;
  beatsSimpleBaselinesAfterCosts: boolean;
  chronologicalWalkForwardVerified: boolean;
  zeroOverlapUnseenOosVerified: boolean;
  transactionCostsIncluded: boolean;
  realisticSlippageIncluded: boolean;
  regimesEvaluatedCount: number;
  collapsedInAnyRegime: boolean;
  brierScore: number | null;
  expectedCalibrationError: number | null;
  netExpectancyInr: number;
  sharpeProxy: number | null;
  maxDrawdownPct: number;
  maxAllowedDrawdownPct?: number;
  profitableFoldsCount: number;
  totalFoldsCount: number;
  tradeSamples: TradeProfitAttributionSample[];
  featureImportanceEvaluated: boolean;
  ablationTestingPerformed: boolean;
  patternPerformanceEvaluated: boolean;
  resultsDocumented: boolean;
  manualSignOffGranted?: boolean;
}

export interface ProductionReadinessReport {
  evaluatedAt: string;
  candidateName: string;
  candidateVersion: string;
  lifecycleStatus: ProductionLifecycleLabel;
  productionPromotionBlocked: boolean;
  autoDeploymentAllowed: false;
  passedCount: number;
  totalChecks: 17;
  checks: ReadinessCheckItem[];
  concentrationRisk: ConcentrationRiskReport;
  blockingReasons: string[];
  honestyDisclosure: string;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;
const r4 = (v: number): number => Math.round(v * 10000) / 10000;

/**
 * Phase 14 Gate #13: Verify that backtest/OOS profits are NOT concentrated in a tiny
 * number of stocks or 1–2 outlier trades.
 *
 * Rules:
 * - Requires at least 3 distinct symbols when sampleSize >= 10 (otherwise single-stock overfit).
 * - No single stock may contribute > 45% of total positive gross profits.
 * - Top 2 individual trades combined may not contribute > 40% of total positive profits.
 */
export function evaluateProfitConcentrationRisk(
  trades: TradeProfitAttributionSample[]
): ConcentrationRiskReport {
  const totalTrades = trades.length;
  if (totalTrades === 0) {
    return {
      totalTrades: 0,
      totalPositiveProfitInr: 0,
      uniqueSymbolsTraded: 0,
      topSymbol: null,
      topSymbolProfitSharePct: 0,
      topTwoTradesProfitSharePct: 0,
      herfindahlSymbolIndex: 0,
      passesConcentrationCheck: false,
      reason: "No trade samples provided for concentration audit.",
    };
  }

  const uniqueSymbols = new Set(trades.map((t) => t.symbol.trim().toUpperCase()));
  const winningTrades = trades.filter((t) => t.netPnlInr > 0);
  const totalPositiveProfitInr = winningTrades.reduce((s, t) => s + t.netPnlInr, 0);

  if (totalPositiveProfitInr <= 0) {
    return {
      totalTrades,
      totalPositiveProfitInr: 0,
      uniqueSymbolsTraded: uniqueSymbols.size,
      topSymbol: null,
      topSymbolProfitSharePct: 0,
      topTwoTradesProfitSharePct: 0,
      herfindahlSymbolIndex: 0,
      passesConcentrationCheck: false,
      reason: "Candidate generated zero net positive profits; concentration stability cannot pass.",
    };
  }

  const bySymbol = new Map<string, number>();
  for (const t of winningTrades) {
    const sym = t.symbol.trim().toUpperCase();
    bySymbol.set(sym, (bySymbol.get(sym) ?? 0) + t.netPnlInr);
  }

  let topSymbol: string | null = null;
  let topSymbolProfit = 0;
  let hhi = 0;
  for (const [sym, pnl] of bySymbol.entries()) {
    const share = pnl / totalPositiveProfitInr;
    hhi += share * share;
    if (pnl > topSymbolProfit) {
      topSymbolProfit = pnl;
      topSymbol = sym;
    }
  }

  const sortedWins = [...winningTrades].sort((a, b) => b.netPnlInr - a.netPnlInr);
  const topTwoProfit =
    (sortedWins[0]?.netPnlInr ?? 0) + (sortedWins[1]?.netPnlInr ?? 0);

  const topSymbolProfitSharePct = r2((topSymbolProfit / totalPositiveProfitInr) * 100);
  const topTwoTradesProfitSharePct = r2((topTwoProfit / totalPositiveProfitInr) * 100);
  const herfindahlSymbolIndex = r4(hhi);

  const failures: string[] = [];
  if (uniqueSymbols.size < 3) {
    failures.push(`Only ${uniqueSymbols.size} unique stock(s) traded (minimum 3 required for diversification).`);
  }
  if (topSymbolProfitSharePct > 45) {
    failures.push(
      `Single-stock concentration: ${topSymbol} accounts for ${topSymbolProfitSharePct}% of positive profits (> 45% ceiling).`
    );
  }
  if (topTwoTradesProfitSharePct > 40) {
    failures.push(
      `Outlier-trade concentration: top 2 trades account for ${topTwoTradesProfitSharePct}% of positive profits (> 40% ceiling).`
    );
  }

  return {
    totalTrades,
    totalPositiveProfitInr: r2(totalPositiveProfitInr),
    uniqueSymbolsTraded: uniqueSymbols.size,
    topSymbol,
    topSymbolProfitSharePct,
    topTwoTradesProfitSharePct,
    herfindahlSymbolIndex,
    passesConcentrationCheck: failures.length === 0,
    reason:
      failures.length === 0
        ? `Diversified across ${uniqueSymbols.size} symbols (top stock ${topSymbolProfitSharePct}%, top 2 trades ${topTwoTradesProfitSharePct}%, HHI ${herfindahlSymbolIndex}).`
        : failures.join(" "),
  };
}

/**
 * Evaluates all 17 mandatory Phase 14 Pre-Production Evidence Gates.
 */
export function evaluateProductionReadinessGate(
  input: ProductionReadinessInput
): ProductionReadinessReport {
  const minSample = input.minSampleSize ?? 30;
  const maxDdCeiling = input.maxAllowedDrawdownPct ?? 15;
  const concentrationRisk = evaluateProfitConcentrationRisk(input.tradeSamples);

  const checks: ReadinessCheckItem[] = [
    {
      id: 1,
      code: "COMPARE_VS_CURRENT_ENGINE",
      label: "Compared vs Existing PredictWise Engine",
      passed: input.comparedAgainstCurrentEngine && input.beatsCurrentEngineAfterCosts,
      detail: !input.comparedAgainstCurrentEngine
        ? "Not yet benchmarked against the current PredictWise rule engine."
        : input.beatsCurrentEngineAfterCosts
          ? "Outperformed existing PredictWise engine on post-cost OOS expectancy."
          : "Did NOT outperform the existing PredictWise rule engine after costs.",
    },
    {
      id: 2,
      code: "COMPARE_VS_SIMPLE_BASELINES",
      label: "Compared vs Simple Baselines",
      passed: input.comparedAgainstSimpleBaselines && input.beatsSimpleBaselinesAfterCosts,
      detail: !input.comparedAgainstSimpleBaselines
        ? "Missing comparison against naive majority, persistence, random, and EMA baselines."
        : input.beatsSimpleBaselinesAfterCosts
          ? "Outperformed all simple baselines on post-cost OOS expectancy."
          : "Failed to beat simple baselines after costs.",
    },
    {
      id: 3,
      code: "CHRONOLOGICAL_WALK_FORWARD",
      label: "Chronological Walk-Forward Validation",
      passed: input.chronologicalWalkForwardVerified,
      detail: input.chronologicalWalkForwardVerified
        ? "Strictly chronological expanding/rolling walk-forward split verified."
        : "Chronological walk-forward validation not verified.",
    },
    {
      id: 4,
      code: "UNSEEN_OOS_DATA",
      label: "Unseen Out-of-Sample Data (Zero Leakage)",
      passed: input.zeroOverlapUnseenOosVerified,
      detail: input.zeroOverlapUnseenOosVerified
        ? "Purged/embargoed zero-overlap OOS folds verified."
        : "Zero-overlap unseen OOS guarantee not verified.",
    },
    {
      id: 5,
      code: "TRANSACTION_COSTS_INCLUDED",
      label: "Realistic Indian Brokerage & Statutory Taxes Included",
      passed: input.transactionCostsIncluded,
      detail: input.transactionCostsIncluded
        ? "Groww intraday brokerage, STT, NSE tx, SEBI, stamp duty, and GST deducted."
        : "Transaction costs were NOT deducted.",
    },
    {
      id: 6,
      code: "SLIPPAGE_INCLUDED",
      label: "Realistic Execution Slippage Included",
      passed: input.realisticSlippageIncluded,
      detail: input.realisticSlippageIncluded
        ? "Conservative entry/exit slippage and SL-before-T1 tie-breaking applied."
        : "Execution slippage not modeled.",
    },
    {
      id: 7,
      code: "MULTI_REGIME_EVALUATION",
      label: "Evaluated Across Multiple Market Regimes",
      passed: input.regimesEvaluatedCount >= 2 && !input.collapsedInAnyRegime,
      detail:
        input.regimesEvaluatedCount < 2
          ? `Only ${input.regimesEvaluatedCount} regime(s) evaluated (minimum 2 required).`
          : input.collapsedInAnyRegime
            ? `Evaluated across ${input.regimesEvaluatedCount} regimes, but performance collapsed in at least one regime.`
            : `Stable across ${input.regimesEvaluatedCount} market regimes without catastrophic collapse.`,
    },
    {
      id: 8,
      code: "PROBABILITY_CALIBRATION",
      label: "Probability Calibration Checked (Brier & ECE)",
      passed:
        typeof input.brierScore === "number" &&
        Number.isFinite(input.brierScore) &&
        input.brierScore <= 0.25 &&
        typeof input.expectedCalibrationError === "number" &&
        Number.isFinite(input.expectedCalibrationError) &&
        input.expectedCalibrationError <= 0.12,
      detail:
        typeof input.brierScore !== "number" ||
        !Number.isFinite(input.brierScore) ||
        typeof input.expectedCalibrationError !== "number" ||
        !Number.isFinite(input.expectedCalibrationError)
          ? "Brier score and/or ECE not computed."
          : `Brier=${input.brierScore.toFixed(4)} (<=0.25) · ECE=${input.expectedCalibrationError.toFixed(4)} (<=0.12).`,
    },
    {
      id: 9,
      code: "SAMPLE_SIZE_ADEQUACY",
      label: "Adequate Out-of-Sample Size",
      passed: input.sampleSize >= minSample,
      detail:
        input.sampleSize >= minSample
          ? `OOS sample N=${input.sampleSize} meets minimum threshold (${minSample}).`
          : `SAMPLE TOO SMALL: OOS N=${input.sampleSize} < ${minSample}.`,
    },
    {
      id: 10,
      code: "RISK_ADJUSTED_EXPECTANCY",
      label: "Positive Risk-Adjusted Net Expectancy",
      passed: input.netExpectancyInr > 0 && (input.sharpeProxy === null || input.sharpeProxy > 0),
      detail: `Net Expectancy=₹${r2(input.netExpectancyInr)}/trade${input.sharpeProxy !== null ? ` · Sharpe proxy=${r2(input.sharpeProxy)}` : ""}.`,
    },
    {
      id: 11,
      code: "DRAWDOWN_WITHIN_CEILING",
      label: "Drawdown Within Risk Ceiling",
      passed: input.maxDrawdownPct <= maxDdCeiling,
      detail: `Max Drawdown=${r2(input.maxDrawdownPct)}% (ceiling <= ${maxDdCeiling}%).`,
    },
    {
      id: 12,
      code: "FOLD_STABILITY",
      label: "Stability Across Chronological Windows",
      passed:
        input.totalFoldsCount >= 2 &&
        input.profitableFoldsCount / Math.max(1, input.totalFoldsCount) >= 0.6,
      detail:
        input.totalFoldsCount < 2
          ? `Insufficient chronological folds (${input.totalFoldsCount}; need >= 2).`
          : `${input.profitableFoldsCount}/${input.totalFoldsCount} chronological folds profitable (>= 60% required).`,
    },
    {
      id: 13,
      code: "CONCENTRATION_RISK_CHECK",
      label: "Profit Concentration Risk Check (Stocks & Outlier Trades)",
      passed: concentrationRisk.passesConcentrationCheck,
      detail: concentrationRisk.reason,
    },
    {
      id: 14,
      code: "FEATURE_IMPORTANCE_EVALUATED",
      label: "Feature Importance Evaluated",
      passed: input.featureImportanceEvaluated,
      detail: input.featureImportanceEvaluated
        ? "Univariate / permutation feature importance computed on causal features."
        : "Feature importance not evaluated.",
    },
    {
      id: 15,
      code: "ABLATION_TESTING_PERFORMED",
      label: "Feature Group Ablation Testing Performed",
      passed: input.ablationTestingPerformed,
      detail: input.ablationTestingPerformed
        ? "Leave-one-group-out ablation study executed to confirm signal contribution."
        : "Ablation testing not performed.",
    },
    {
      id: 16,
      code: "PATTERN_PERFORMANCE_EVALUATED",
      label: "Pattern Performance Evaluated Independently",
      passed: input.patternPerformanceEvaluated,
      detail: input.patternPerformanceEvaluated
        ? "Quantitative candlestick & intraday pattern reliability tracked separately."
        : "Pattern performance not evaluated.",
    },
    {
      id: 17,
      code: "RESULTS_DOCUMENTED",
      label: "Results & Limitations Transparently Documented",
      passed: input.resultsDocumented,
      detail: input.resultsDocumented
        ? "Full Phase 16 research & limitations report documented."
        : "Results documentation incomplete.",
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const blockingReasons = checks.filter((c) => !c.passed).map((c) => `#${c.id} ${c.label}: ${c.detail}`);

  let lifecycleStatus: ProductionLifecycleLabel;
  if (input.sampleSize === 0) {
    lifecycleStatus = "UNBACKTESTED";
  } else if (passedCount === 17) {
    lifecycleStatus = "ELIGIBLE_FOR_MANUAL_PROMOTION";
  } else if (input.sampleSize < minSample) {
    lifecycleStatus = "EXPERIMENTAL";
  } else if (passedCount >= 12) {
    lifecycleStatus = "CHALLENGER";
  } else {
    lifecycleStatus = "RESEARCH";
  }

  const productionPromotionBlocked =
    lifecycleStatus !== "ELIGIBLE_FOR_MANUAL_PROMOTION" || !input.manualSignOffGranted;

  return {
    evaluatedAt: new Date().toISOString(),
    candidateName: input.candidateName,
    candidateVersion: input.candidateVersion,
    lifecycleStatus,
    productionPromotionBlocked,
    autoDeploymentAllowed: false,
    passedCount,
    totalChecks: 17,
    checks,
    concentrationRisk,
    blockingReasons,
    honestyDisclosure:
      lifecycleStatus === "ELIGIBLE_FOR_MANUAL_PROMOTION"
        ? input.manualSignOffGranted
          ? "All 17 evidence gates passed and manual sign-off recorded. Automatic silent deployment remains disabled."
          : "All 17 evidence gates passed, but live promotion remains blocked pending explicit human review & sign-off."
        : `Candidate remains locked in ${lifecycleStatus} (${passedCount}/17 gates passed). Complexity is never deployed without measurable out-of-sample post-cost improvement.`,
  };
}
