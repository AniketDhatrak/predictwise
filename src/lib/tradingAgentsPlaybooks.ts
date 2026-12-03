/**
 * Declarative NSE Specialist Playbooks & Causal Multi-Year Historical Analogue Engine
 *
 * Clean-room adaptation of verified TauricResearch/TradingAgents v1.0.1
 * (`specs/skills/<skill>/SKILL.md` research playbooks) combined with strictly causal
 * out-of-sample historical analogue evaluation over real Yahoo Finance / CandleDB bars.
 *
 * Pure module (zero network calls, zero filesystem I/O) — fully unit-testable.
 */

import type { OHLCVCandle } from "./indicators";
import {
  calculateEMASeries,
  calculateWilderRSISeries,
  calculateTrueATRSeries,
} from "./indicators";
import { estimateIndianIntradayCosts, DEFAULT_RISK_CONFIG, type RiskConfig } from "./riskEngine";
import type { HistoricalOutcomeSample } from "./tradingAgentsIntelligence";

export type TradingAgentsPlaybookId =
  | "auto"
  | "intraday_breakout"
  | "third_candle_momentum"
  | "catalyst_reaction"
  | "thesis_review"
  | "risk_veto_audit";

export type ResolvedPlaybookId = Exclude<TradingAgentsPlaybookId, "auto">;

export interface TradingAgentsPlaybook {
  id: ResolvedPlaybookId;
  title: string;
  shortLabel: string;
  description: string;
  focusEvidenceIds: string[];
  bullDirective: string;
  bearDirective: string;
  specialistChecklist: string[];
  invalidationPriority: string;
}

export const TRADING_AGENTS_PLAYBOOKS: Record<ResolvedPlaybookId, TradingAgentsPlaybook> = {
  intraday_breakout: {
    id: "intraday_breakout",
    title: "Intraday Breakout & VWAP Momentum Playbook",
    shortLabel: "Intraday Breakout",
    description:
      "Evaluates VWAP alignment, relative volume expansion (>=1.3x), EMA trend alignment, and clean R:R structure for NSE intraday continuations.",
    focusEvidenceIds: ["e1", "e2", "e4", "e5"],
    bullDirective:
      "Verify VWAP hold, volume expansion >=1.3x, clean resistance clearance, and supportive Nifty/sector regime from [e1,e2,e4].",
    bearDirective:
      "Challenge breakout durability: test for false breakout exhaustion, overhead PDH/resistance supply, RSI divergence, or weak volume follow-through.",
    specialistChecklist: [
      "Confirm price vs VWAP and EMA9/EMA21 alignment in [e1]",
      "Confirm pattern stage is CONFIRMED (never treat FORMING as confirmed) in [e2]",
      "Verify Nifty regime is not opposing the setup direction in [e4]",
      "Verify historical out-of-sample sample size N>=30 or report SAMPLE TOO SMALL in [e5]",
    ],
    invalidationPriority: "Immediate invalidation on decisive close back across VWAP or breakout pivot.",
  },
  third_candle_momentum: {
    id: "third_candle_momentum",
    title: "3-Candle Breakout & Opening Momentum Playbook",
    shortLabel: "3-Candle Momentum",
    description:
      "Specialized checklist for 3-candle consecutive breakout / 3rd-candle range break setups with strict wick-rejection and volume confirmation checks.",
    focusEvidenceIds: ["e2", "e1", "e4", "e5"],
    bullDirective:
      "Assess 3-candle directional progression, closing strength near candle extremes, expanding volume, and room to next resistance/PDH.",
    bearDirective:
      "Stress-test for 3rd-candle climax exhaustion, extended distance from VWAP/EMA9, and trap reversals after opening volatility.",
    specialistChecklist: [
      "Inspect 3-candle sequence confirmation and body-to-wick quality in [e2]",
      "Check extension from VWAP/EMA9 and ATR stop distance in [e1]",
      "Check whether broad index regime supports momentum follow-through in [e4]",
      "Audit historical analogue hit rate and Groww post-cost expectancy in [e5]",
    ],
    invalidationPriority: "Invalidated if price breaks the 2nd/3rd candle base or fails to hold breakout volume.",
  },
  catalyst_reaction: {
    id: "catalyst_reaction",
    title: "Corporate Catalyst & Earnings Reaction Playbook",
    shortLabel: "Catalyst Reaction",
    description:
      "Audits verified NSE/BSE corporate filings and news catalysts for materiality, priced-in gap risk, and actual OHLCV price/volume confirmation.",
    focusEvidenceIds: ["e3", "e1", "e2", "e4"],
    bullDirective:
      "Verify source credibility (exchange filing / Tier-1 news) in [e3] and confirm price/volume reaction in [e1] shows genuine institutional accumulation.",
    bearDirective:
      "Test for 'buy the rumor, sell the news' fade, gap-and-crap exhaustion, or unverified/stale headlines in [e3] contradicting price action in [e1].",
    specialistChecklist: [
      "Confirm verified catalyst materiality and trust tier in [e3]",
      "Verify market reaction confirms headline direction (news alone never triggers a trade)",
      "Check gap volatility and ATR stop width under Groww intraday slippage in [e1]",
      "Confirm sector/Nifty tape does not overwhelm stock-specific news in [e4]",
    ],
    invalidationPriority: "Invalidated if post-catalyst gap fails to hold opening range or VWAP.",
  },
  thesis_review: {
    id: "thesis_review",
    title: "Adversarial Pre-Mortem & Thesis Review Playbook",
    shortLabel: "Thesis Review",
    description:
      "Adapted from TradingAgents v1.0.1 thesis-review skill: forces explicit pre-mortem failure scenarios, falsification triggers, and asymmetric risk scrutiny.",
    focusEvidenceIds: ["e1", "e2", "e3", "e4", "e5"],
    bullDirective:
      "State only the falsifiable quantitative conditions that must remain true for the setup to reach Target 1 within the expected horizon.",
    bearDirective:
      "Run a strict pre-mortem assuming the trade stopped out in 60 minutes: identify the #1 structural, liquidity, regime, or historical base-rate cause.",
    specialistChecklist: [
      "Identify strongest contradicting evidence across [e1..e5]",
      "Quantify exact stop-loss invalidation price and post-cost R:R ratio",
      "Check whether historical base-rate sample is insufficient (N<30) or negative expectancy",
      "Explicitly document unresolved specialist disagreements without forcing consensus",
    ],
    invalidationPriority: "Any unresolved contradiction between quant trend, regime, and R:R downgrades to WAIT/NO TRADE.",
  },
  risk_veto_audit: {
    id: "risk_veto_audit",
    title: "Capital Preservation & Hard Risk Veto Playbook",
    shortLabel: "Risk Veto Audit",
    description:
      "Prioritizes downside protection during choppy regimes, thin liquidity, stale/delayed feeds, or tight R:R conditions where Risk Analyst veto dominates.",
    focusEvidenceIds: ["e1", "e4", "e5", "e6"],
    bullDirective:
      "Identify whether an exception-grade confluence exists despite elevated macro/liquidity risk; do not overstate marginal edges.",
    bearDirective:
      "Audit every capital-loss vector: liquidity slippage, spread width, regime chop, gap risk, and stop-hunting proximity.",
    specialistChecklist: [
      "Audit data freshness, candle completeness, and liquidity turnover in [e1,e6]",
      "Audit post-cost R:R >= 1.5 and Groww brokerage/STT drag",
      "Audit regime chop / high volatility veto conditions in [e4]",
      "Verify hard Risk Analyst veto authority cannot be overridden",
    ],
    invalidationPriority: "Hard Risk Veto overrides all bullish or bearish opinions immediately.",
  },
};

export const PLAYBOOK_OPTIONS: Array<{
  id: TradingAgentsPlaybookId;
  label: string;
  description: string;
}> = [
  {
    id: "auto",
    label: "Auto (Context-Selected)",
    description: "Automatically selects the best NSE specialist playbook from active patterns, catalysts, and market regime.",
  },
  ...Object.values(TRADING_AGENTS_PLAYBOOKS).map((pb) => ({
    id: pb.id,
    label: pb.shortLabel,
    description: pb.description,
  })),
];

export interface PlaybookResolution {
  requested: TradingAgentsPlaybookId;
  playbook: TradingAgentsPlaybook;
  selectionReason: string;
}

/**
 * Deterministically resolves which TradingAgents specialist playbook governs an analysis run.
 */
export function selectTradingAgentsPlaybook(params: {
  requested?: TradingAgentsPlaybookId;
  hasThirdCandleBreakout: boolean;
  hasActiveCatalyst: boolean;
  isStaleOrLowLiquidity: boolean;
  isChoppyRegime: boolean;
  riskRewardT1: number | null;
}): PlaybookResolution {
  const requested: TradingAgentsPlaybookId = params.requested ?? "auto";
  if (requested !== "auto" && requested in TRADING_AGENTS_PLAYBOOKS) {
    const playbook = TRADING_AGENTS_PLAYBOOKS[requested];
    return {
      requested,
      playbook,
      selectionReason: `Explicitly selected "${playbook.shortLabel}" playbook.`,
    };
  }

  if (params.isStaleOrLowLiquidity || (params.riskRewardT1 !== null && params.riskRewardT1 < 1.35)) {
    return {
      requested: "auto",
      playbook: TRADING_AGENTS_PLAYBOOKS.risk_veto_audit,
      selectionReason:
        "Auto-selected Risk Veto Audit due to data/liquidity caution or sub-1.35 R:R geometry.",
    };
  }
  if (params.hasThirdCandleBreakout) {
    return {
      requested: "auto",
      playbook: TRADING_AGENTS_PLAYBOOKS.third_candle_momentum,
      selectionReason:
        "Auto-selected 3-Candle Momentum playbook because a verified 3-candle breakout signal is active.",
    };
  }
  if (params.hasActiveCatalyst) {
    return {
      requested: "auto",
      playbook: TRADING_AGENTS_PLAYBOOKS.catalyst_reaction,
      selectionReason:
        "Auto-selected Catalyst Reaction playbook because verified NSE/BSE corporate news is active.",
    };
  }
  if (params.isChoppyRegime) {
    return {
      requested: "auto",
      playbook: TRADING_AGENTS_PLAYBOOKS.thesis_review,
      selectionReason:
        "Auto-selected Adversarial Thesis Review playbook because broad market regime is choppy/range-bound.",
    };
  }
  return {
    requested: "auto",
    playbook: TRADING_AGENTS_PLAYBOOKS.intraday_breakout,
    selectionReason:
      "Auto-selected Intraday Breakout & VWAP Momentum playbook for standard NSE trend/momentum evaluation.",
  };
}

export interface HistoricalAnalogueSummary {
  symbol: string;
  sourceLabel: string;
  totalBarsScanned: number;
  matchedAnalogues: number;
  sampleSufficient: boolean;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  directionEvaluated: "LONG" | "SHORT";
  hitRatePct: number | null;
  stopLossRatePct: number | null;
  avgNetPnlInr: number | null;
  reliabilityStatement: string;
  samples: HistoricalOutcomeSample[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Strictly causal out-of-sample historical analogue evaluator over verified historical OHLCV bars
 * (e.g., Yahoo Finance all-time daily history or stored CandleDatabase history).
 *
 * Zero look-ahead guarantees:
 * - Only evaluates historical candidate indices `i` whose entire forward horizon `[i+1 .. i+horizonBars]`
 *   closed strictly BEFORE `asOfMs` (purged gap of `horizonBars`).
 * - Deducts real Indian equity trading costs (`estimateIndianIntradayCosts`) on every simulated analogue.
 * - Explicitly flags `SAMPLE TOO SMALL — NO RELIABLE HISTORICAL ESTIMATE` when matched analogues `N < 30`.
 */
export function computeHistoricalAnalogueStats(params: {
  symbol: string;
  candles: OHLCVCandle[];
  direction: "LONG" | "SHORT";
  asOfMs: number;
  horizonBars?: number;
  regimeLabel?: string;
  patternLabel?: string;
  sourceLabel?: string;
  riskConfig?: RiskConfig;
}): HistoricalAnalogueSummary {
  const horizonBars = Math.max(1, Math.min(20, params.horizonBars ?? 5));
  const riskCfg = params.riskConfig ?? DEFAULT_RISK_CONFIG;
  const sourceLabel = params.sourceLabel ?? "Verified Yahoo Finance Historical OHLCV";

  // Strictly filter to bars closed before asOfMs, sorted chronologically
  const bars = params.candles
    .filter((c) => Number.isFinite(c.close) && c.close > 0 && c.timestamp < params.asOfMs)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (bars.length < 70 + horizonBars) {
    return {
      symbol: params.symbol,
      sourceLabel,
      totalBarsScanned: bars.length,
      matchedAnalogues: 0,
      sampleSufficient: false,
      dateRangeStart: bars.length > 0 ? new Date(bars[0].timestamp).toISOString().slice(0, 10) : null,
      dateRangeEnd:
        bars.length > 0 ? new Date(bars[bars.length - 1].timestamp).toISOString().slice(0, 10) : null,
      directionEvaluated: params.direction,
      hitRatePct: null,
      stopLossRatePct: null,
      avgNetPnlInr: null,
      reliabilityStatement: `SAMPLE TOO SMALL — NO RELIABLE HISTORICAL ESTIMATE (only ${bars.length} prior bars available; need >= ${70 + horizonBars}).`,
      samples: [],
    };
  }

  const closes = bars.map((b) => b.close);
  const ema20 = calculateEMASeries(closes, 20);
  const ema50 = calculateEMASeries(closes, 50);
  const rsi14 = calculateWilderRSISeries(closes, 14);
  const atr14 = calculateTrueATRSeries(bars, 14);

  // Determine current state from the latest historical bar prior to asOfMs
  const refIdx = bars.length - 1;
  const refRsi = rsi14[refIdx] ?? 50;
  const refBullTrend = (ema20[refIdx] ?? closes[refIdx]) >= (ema50[refIdx] ?? closes[refIdx]);
  const rsiBandLow = Math.max(15, refRsi - 14);
  const rsiBandHigh = Math.min(85, refRsi + 14);

  const samples: HistoricalOutcomeSample[] = [];
  let hits = 0;
  let stops = 0;
  let totalNetPnl = 0;

  // Step through historical bars with purge gap so forward outcomes never overlap the live timestamp
  const maxCandidateIdx = bars.length - 1 - horizonBars - 1;
  for (let i = 55; i <= maxCandidateIdx; i++) {
    const e20 = ema20[i];
    const e50 = ema50[i];
    const rsi = rsi14[i];
    const atr = atr14[i];
    if (e20 === null || e50 === null || rsi === null || atr === null || atr <= 0) continue;

    const barBullTrend = e20 >= e50;
    // Match trend alignment and RSI regime band
    if (barBullTrend !== refBullTrend) continue;
    if (rsi < rsiBandLow || rsi > rsiBandHigh) continue;

    // Require non-overlapping spacing of at least horizonBars to avoid serial-correlation double counting
    const entry = bars[i].close;
    const stopDist = Math.max(entry * 0.006, atr * 1.25);
    const targetDist = stopDist * 1.6;
    const sl = params.direction === "LONG" ? entry - stopDist : entry + stopDist;
    const t1 = params.direction === "LONG" ? entry + targetDist : entry - targetDist;

    let targetHit = false;
    let stopLossHit = false;
    let exitPrice = bars[i + horizonBars].close;

    for (let k = 1; k <= horizonBars; k++) {
      const fwd = bars[i + k];
      if (params.direction === "LONG") {
        if (fwd.low <= sl) {
          stopLossHit = true;
          exitPrice = sl;
          break;
        }
        if (fwd.high >= t1) {
          targetHit = true;
          exitPrice = t1;
          break;
        }
      } else {
        if (fwd.high >= sl) {
          stopLossHit = true;
          exitPrice = sl;
          break;
        }
        if (fwd.low <= t1) {
          targetHit = true;
          exitPrice = t1;
          break;
        }
      }
    }

    const dir: "BUY" | "SHORT" = params.direction === "LONG" ? "BUY" : "SHORT";
    const qty = Math.max(
      1,
      Math.min(
        Math.floor((riskCfg.capital * 4) / Math.max(1, entry)),
        Math.floor(riskCfg.maxRiskPerTrade / Math.max(0.05, stopDist))
      )
    );
    const grossPnl = dir === "BUY" ? (exitPrice - entry) * qty : (entry - exitPrice) * qty;
    const costObj = estimateIndianIntradayCosts(entry, exitPrice, qty, dir, riskCfg);
    const netPnlInr = round2(grossPnl - costObj.totalCosts);
    const directionCorrect = dir === "BUY" ? exitPrice > entry : exitPrice < entry;

    if (targetHit) hits++;
    if (stopLossHit) stops++;
    totalNetPnl += netPnlInr;

    samples.push({
      symbol: params.symbol,
      setupType: `HISTORICAL_ANALOGUE_${params.direction}`,
      regime: params.regimeLabel ?? (refBullTrend ? "TRENDING_BULL" : "TRENDING_BEAR"),
      pattern: params.patternLabel ?? "EMA_RSI_STATE_ANALOGUE",
      rvol: null,
      timestampMs: bars[i].timestamp,
      directionCorrect,
      targetHit,
      stopLossHit,
      netPnlInr,
      predictedProbWin: 0.5,
      inSample: false,
      costsIncluded: true,
    });

    // Advance by horizonBars to keep samples non-overlapping (purged)
    i += horizonBars;
  }

  const n = samples.length;
  const sampleSufficient = n >= 30;
  const dateRangeStart = new Date(bars[0].timestamp).toISOString().slice(0, 10);
  const dateRangeEnd = new Date(bars[bars.length - 1].timestamp).toISOString().slice(0, 10);
  const hitRatePct = n > 0 ? round2((hits / n) * 100) : null;
  const stopLossRatePct = n > 0 ? round2((stops / n) * 100) : null;
  const avgNetPnlInr = n > 0 ? round2(totalNetPnl / n) : null;

  const reliabilityStatement = sampleSufficient
    ? `Verified out-of-sample historical analogue base rate (N=${n} non-overlapping setups from ${dateRangeStart} to ${dateRangeEnd}, costs included): Target hit ${hitRatePct}%, SL hit ${stopLossRatePct}%, avg net ₹${avgNetPnlInr}.`
    : `SAMPLE TOO SMALL — NO RELIABLE HISTORICAL ESTIMATE (N=${n} < 30 matched non-overlapping analogues across ${dateRangeStart}..${dateRangeEnd}).`;

  return {
    symbol: params.symbol,
    sourceLabel,
    totalBarsScanned: bars.length,
    matchedAnalogues: n,
    sampleSufficient,
    dateRangeStart,
    dateRangeEnd,
    directionEvaluated: params.direction,
    hitRatePct,
    stopLossRatePct,
    avgNetPnlInr,
    reliabilityStatement,
    samples,
  };
}
