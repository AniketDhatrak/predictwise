/**
 * 3rd-Candle Breakout Detection & Alert Analysis Engine (Pure, Deterministic, Zero Look-Ahead)
 *
 * Implements both classic NSE intraday 3rd-candle breakout setups strictly on closed OHLCV bars:
 * 1. OPENING_3RD_CANDLE:
 *    - Inspects Candles #1, #2, and #3 of the latest IST NSE trading session (e.g. 09:15, 09:20, 09:25 on 5m
 *      or 09:15, 09:30, 09:45 on 15m).
 *    - Candles #1 & #2 establish the 2-candle opening range [min(low), max(high)].
 *    - Candle #3 closing strictly above max(C1.high, C2.high) = Bullish 3rd-Candle Breakout.
 *    - Candle #3 closing strictly below min(C1.low, C2.low) = Bearish 3rd-Candle Breakdown.
 *    - If only 2 candles have closed in the session, emits FORMING_WATCH with exact breakout triggers.
 *    - If Candle #3 wicks past the 2-candle high/low but closes back inside, flags FAILED_BREAKOUT (fakeout trap).
 *
 * 2. ROLLING_3RD_CANDLE:
 *    - Evaluates the latest closed candle C[n-1] against the preceding 2-candle base [C[n-3], C[n-2]].
 *    - Triggers when Candle #3 breaks & closes cleanly outside the 2-candle range with body & volume confirmation.
 *    - Also flags wick-only fakeouts (FAILED_BREAKOUT) to protect against liquidity sweeps.
 *
 * Strictly causal: never peeks beyond the closed candle being evaluated, computes ATR/VWAP/RSI/RVOL from
 * verified candles only, and computes Groww-aware Entry, Stop-Loss, Target 1 (1.5R), Target 2 (2.5R), and
 * explicit trap-risk warnings.
 */

import {
  calculateRelativeVolume,
  calculateSessionVWAP,
  calculateTrueATR,
  calculateWilderRSI,
  getIstDateKey,
  type OHLCVCandle,
} from "./indicators";
import { DEFAULT_RISK_CONFIG, estimateIndianIntradayCosts, type RiskConfig } from "./riskEngine";

export type ThirdCandleBreakoutMode =
  | "CONSECUTIVE_3_CANDLE"
  | "OPENING_3RD_CANDLE"
  | "ROLLING_3RD_CANDLE";
export type ThirdCandleBreakoutDirection = "BULLISH" | "BEARISH" | "NONE";
export type ThirdCandleBreakoutStatus =
  | "CONFIRMED_BREAKOUT"
  | "BREAKOUT_WEAK_VOLUME"
  | "FORMING_WATCH"
  | "FAILED_BREAKOUT"
  | "NO_BREAKOUT";

export interface CandleSummary {
  index: number;
  timestamp: number;
  timeIst: string;
  iso: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  bodyPctOfRange: number;
  isGreen: boolean;
}

export interface ThirdCandleTradePlan {
  direction: "BUY" | "SHORT";
  entry: number;
  stopLoss: number;
  target1: number;
  target2: number;
  riskPerShare: number;
  riskRewardT1: number;
  riskRewardT2: number;
  estimatedRoundTripCostPerShareInr: number;
  netRewardAfterCostT1Inr: number;
  costViable: boolean;
}

export interface ThirdCandleSetupEvaluation {
  mode: ThirdCandleBreakoutMode;
  detected: boolean;
  alertWorthy: boolean;
  status: ThirdCandleBreakoutStatus;
  direction: ThirdCandleBreakoutDirection;
  sessionDateIst: string;
  breakoutCandleIndex: number;
  breakoutCandleTimeIst: string;
  breakoutCandleIso: string;
  isLatestClosedCandle: boolean;
  barsAgo: number;
  candle1: CandleSummary;
  candle2: CandleSummary;
  candle3: CandleSummary | null;
  twoCandleRange: {
    high: number;
    low: number;
    width: number;
    widthPct: number;
  };
  breakoutMetrics: {
    closeBeyondRangeAmt: number;
    closeBeyondRangePct: number;
    bodyRatio: number;
    volumeRatioVsTwoCandleAvg: number;
    volumeRatioVsSessionAvg: number | null;
    vwapLevel: number | null;
    vwapAligned: boolean | null;
    atr14: number | null;
    rsi14: number | null;
    isCandle2InsideBar: boolean;
    /** Populated for 3-consecutive-close breakout sequences: [c1.close, c2.close, c3.close] */
    consecutiveCloses?: [number, number, number];
    referencePriorClose?: number | null;
    threeCandleMovePct?: number | null;
  };
  tradePlan: ThirdCandleTradePlan | null;
  qualityScore: number; // 0..100
  trapRiskFlags: string[];
  evidenceSummary: string;
  actionableGuidance: string;
  alertHeadline: string;
  alertFingerprint: string;
}

export interface ThirdCandleBreakoutAnalysis {
  symbol: string;
  sector: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  evaluatedAt: string;
  lastClosedPrice: number;
  lastClosedTimeIst: string;
  detected: boolean;
  alertWorthy: boolean;
  activeSetup: ThirdCandleSetupEvaluation | null;
  consecutiveThreeCandle: ThirdCandleSetupEvaluation | null;
  openingThreeCandle: ThirdCandleSetupEvaluation | null;
  rollingThreeCandle: ThirdCandleSetupEvaluation | null;
}

export interface ThirdCandleUniverseScanReport {
  scannedAt: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  scannedSymbolsCount: number;
  detectedCount: number;
  consecutiveBreakoutCount: number;
  confirmedCount: number;
  weakVolumeCount: number;
  formingWatchCount: number;
  failedTrapCount: number;
  alerts: ThirdCandleBreakoutAnalysis[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function formatIstClock(timestampMs: number): string {
  const ist = new Date(timestampMs + 330 * 60_000);
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mm = String(ist.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} IST`;
}

function summarizeCandle(c: OHLCVCandle, index: number): CandleSummary {
  const range = Math.max(0.0001, c.high - c.low);
  const body = Math.abs(c.close - c.open);
  return {
    index,
    timestamp: c.timestamp,
    timeIst: formatIstClock(c.timestamp),
    iso: c.date || new Date(c.timestamp).toISOString(),
    open: round2(c.open),
    high: round2(c.high),
    low: round2(c.low),
    close: round2(c.close),
    volume: Math.round(c.volume),
    bodyPctOfRange: round2((body / range) * 100),
    isGreen: c.close >= c.open,
  };
}

function buildTradePlan(params: {
  direction: "BUY" | "SHORT";
  entry: number;
  rangeHigh: number;
  rangeLow: number;
  candle3: OHLCVCandle;
  atr14: number | null;
  riskConfig: RiskConfig;
}): ThirdCandleTradePlan {
  const { direction, entry, rangeHigh, rangeLow, candle3, atr14, riskConfig } = params;
  const rangeMid = (rangeHigh + rangeLow) / 2;
  const fallbackBuffer = Math.max(entry * 0.004, atr14 ? atr14 * 0.75 : entry * 0.005);

  let stopLoss: number;
  if (direction === "BUY") {
    const structuralStop = Math.min(candle3.low, rangeMid);
    const maxAllowedStop = entry - Math.max(fallbackBuffer * 2.2, entry * 0.015);
    const minStop = entry - Math.max(0.15, entry * 0.0025);
    stopLoss = clamp(structuralStop, maxAllowedStop, minStop);
  } else {
    const structuralStop = Math.max(candle3.high, rangeMid);
    const maxAllowedStop = entry + Math.max(fallbackBuffer * 2.2, entry * 0.015);
    const minStop = entry + Math.max(0.15, entry * 0.0025);
    stopLoss = clamp(structuralStop, minStop, maxAllowedStop);
  }

  const riskPerShare = Math.max(0.1, Math.abs(entry - stopLoss));
  const target1 =
    direction === "BUY" ? entry + riskPerShare * 1.6 : Math.max(0.05, entry - riskPerShare * 1.6);
  const target2 =
    direction === "BUY" ? entry + riskPerShare * 2.5 : Math.max(0.05, entry - riskPerShare * 2.5);

  const qty = Math.max(
    1,
    Math.min(
      Math.floor((riskConfig.capital * 4) / Math.max(1, entry)),
      Math.floor(riskConfig.maxRiskPerTrade / riskPerShare)
    )
  );
  const costEst = estimateIndianIntradayCosts(entry, target1, qty, direction, riskConfig);
  const costPerShare = costEst.totalCosts / Math.max(1, qty);
  const grossRewardT1 = Math.abs(target1 - entry) * qty;
  const netRewardAfterCostT1Inr = round2(grossRewardT1 - costEst.totalCosts);

  return {
    direction,
    entry: round2(entry),
    stopLoss: round2(stopLoss),
    target1: round2(target1),
    target2: round2(target2),
    riskPerShare: round2(riskPerShare),
    riskRewardT1: round2(Math.abs(target1 - entry) / riskPerShare),
    riskRewardT2: round2(Math.abs(target2 - entry) / riskPerShare),
    estimatedRoundTripCostPerShareInr: round2(costPerShare),
    netRewardAfterCostT1Inr,
    costViable: netRewardAfterCostT1Inr > 0 && costPerShare < riskPerShare * 0.45,
  };
}

function evaluateThreeCandleSequence(params: {
  symbol: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  mode: ThirdCandleBreakoutMode;
  allCandles: OHLCVCandle[];
  c1Idx: number;
  c2Idx: number;
  c3Idx: number | null;
  riskConfig: RiskConfig;
}): ThirdCandleSetupEvaluation {
  const { symbol, timeframe, mode, allCandles, c1Idx, c2Idx, c3Idx, riskConfig } = params;
  const c1 = allCandles[c1Idx];
  const c2 = allCandles[c2Idx];
  const c3 = c3Idx !== null ? allCandles[c3Idx] : null;
  const latestIdx = allCandles.length - 1;

  const rangeHigh = Math.max(c1.high, c2.high);
  const rangeLow = Math.min(c1.low, c2.low);
  const rangeWidth = Math.max(0.0001, rangeHigh - rangeLow);
  const rangeMid = (rangeHigh + rangeLow) / 2;
  const widthPct = round2((rangeWidth / Math.max(0.01, rangeMid)) * 100);
  const isCandle2InsideBar = c2.high <= c1.high && c2.low >= c1.low;
  const twoCandleAvgVol = Math.max(1, (c1.volume + c2.volume) / 2);

  // Compute causal context strictly up to c3Idx (or c2Idx if forming)
  const evalEndIdx = c3Idx !== null ? c3Idx : c2Idx;
  const causalSlice = allCandles.slice(0, evalEndIdx + 1);
  const vwapLevel = calculateSessionVWAP(causalSlice);
  const atr14 = calculateTrueATR(causalSlice, 14);
  const rsi14 = calculateWilderRSI(causalSlice, 14);
  const rvol = calculateRelativeVolume(causalSlice, 20);
  const sessionDateIst = getIstDateKey(c1.timestamp);

  const s1 = summarizeCandle(c1, c1Idx);
  const s2 = summarizeCandle(c2, c2Idx);
  const s3 = c3 ? summarizeCandle(c3, c3Idx!) : null;

  // Case A: Only 2 candles have closed in the session — emit FORMING_WATCH before Candle 3 completes
  if (!c3 || !s3) {
    return {
      mode,
      detected: false,
      alertWorthy: true,
      status: "FORMING_WATCH",
      direction: "NONE",
      sessionDateIst,
      breakoutCandleIndex: c2Idx,
      breakoutCandleTimeIst: s2.timeIst,
      breakoutCandleIso: s2.iso,
      isLatestClosedCandle: c2Idx === latestIdx,
      barsAgo: latestIdx - c2Idx,
      candle1: s1,
      candle2: s2,
      candle3: null,
      twoCandleRange: {
        high: round2(rangeHigh),
        low: round2(rangeLow),
        width: round2(rangeWidth),
        widthPct,
      },
      breakoutMetrics: {
        closeBeyondRangeAmt: 0,
        closeBeyondRangePct: 0,
        bodyRatio: round2(s2.bodyPctOfRange / 100),
        volumeRatioVsTwoCandleAvg: 1,
        volumeRatioVsSessionAvg: rvol !== null ? round2(rvol) : null,
        vwapLevel: vwapLevel !== null ? round2(vwapLevel) : null,
        vwapAligned: null,
        atr14: atr14 !== null ? round2(atr14) : null,
        rsi14: rsi14 !== null ? round2(rsi14) : null,
        isCandle2InsideBar,
      },
      tradePlan: null,
      qualityScore: isCandle2InsideBar ? 58 : 48,
      trapRiskFlags: [
        "3rd candle has NOT closed yet — wait for full candle close outside the 2-candle range before acting.",
      ],
      evidenceSummary: `Session 2-candle range set: High ₹${rangeHigh.toFixed(2)} – Low ₹${rangeLow.toFixed(2)} (width ${widthPct.toFixed(2)}%${isCandle2InsideBar ? ", C2 inside bar compression" : ""}).`,
      actionableGuidance: `Watch 3rd candle (${timeframe}) close above ₹${rangeHigh.toFixed(2)} for Bullish breakout or below ₹${rangeLow.toFixed(2)} for Bearish breakdown with >=1.25x volume.`,
      alertHeadline: `${symbol} (${timeframe}): 2-Candle Range Ready — Watch 3rd Candle > ₹${rangeHigh.toFixed(2)} / < ₹${rangeLow.toFixed(2)}`,
      alertFingerprint: `${symbol}:${timeframe}:${mode}:WATCH:${c2.timestamp}`,
    };
  }

  const c3Range = Math.max(0.0001, c3.high - c3.low);
  const c3Body = Math.abs(c3.close - c3.open);
  const bodyRatio = round2(c3Body / c3Range);
  const volRatioVsTwo = round2(c3.volume / twoCandleAvgVol);
  const barsAgo = Math.max(0, latestIdx - c3Idx!);
  const isLatestClosedCandle = barsAgo === 0;

  const bullishCloseBreak = c3.close > rangeHigh;
  const bearishCloseBreak = c3.close < rangeLow;
  const bullishWickTrap = !bullishCloseBreak && c3.high > rangeHigh && c3.close <= rangeHigh;
  const bearishWickTrap = !bearishCloseBreak && c3.low < rangeLow && c3.close >= rangeLow;

  let status: ThirdCandleBreakoutStatus = "NO_BREAKOUT";
  let direction: ThirdCandleBreakoutDirection = "NONE";
  let closeBeyondRangeAmt = 0;
  let closeBeyondRangePct = 0;

  if (bullishCloseBreak) {
    direction = "BULLISH";
    closeBeyondRangeAmt = round2(c3.close - rangeHigh);
    closeBeyondRangePct = round2(((c3.close - rangeHigh) / Math.max(0.01, rangeHigh)) * 100);
    const hasVolume = volRatioVsTwo >= 1.2 || (rvol !== null && rvol >= 1.25);
    const hasCleanBody = bodyRatio >= 0.4 && c3.close > c3.open;
    status = hasVolume && hasCleanBody ? "CONFIRMED_BREAKOUT" : "BREAKOUT_WEAK_VOLUME";
  } else if (bearishCloseBreak) {
    direction = "BEARISH";
    closeBeyondRangeAmt = round2(rangeLow - c3.close);
    closeBeyondRangePct = round2(((rangeLow - c3.close) / Math.max(0.01, rangeLow)) * 100);
    const hasVolume = volRatioVsTwo >= 1.2 || (rvol !== null && rvol >= 1.25);
    const hasCleanBody = bodyRatio >= 0.4 && c3.close < c3.open;
    status = hasVolume && hasCleanBody ? "CONFIRMED_BREAKOUT" : "BREAKOUT_WEAK_VOLUME";
  } else if (bullishWickTrap || bearishWickTrap) {
    status = "FAILED_BREAKOUT";
    direction = bullishWickTrap ? "BULLISH" : "BEARISH";
  }

  // For ROLLING_3RD_CANDLE, require tighter base consolidation & meaningful close break so normal drift isn't flagged as a breakout
  if (
    mode === "ROLLING_3RD_CANDLE" &&
    (status === "CONFIRMED_BREAKOUT" || status === "BREAKOUT_WEAK_VOLUME")
  ) {
    const closeClearanceOk = closeBeyondRangePct >= 0.08 || (atr14 !== null && closeBeyondRangeAmt >= atr14 * 0.12);
    const rollingExpansionOk = volRatioVsTwo >= 1.15 || (rvol !== null && rvol >= 1.25);
    if (!closeClearanceOk) {
      status = "NO_BREAKOUT";
      direction = "NONE";
    } else if (!rollingExpansionOk) {
      status = "BREAKOUT_WEAK_VOLUME";
    }
  }

  const vwapAligned =
    vwapLevel !== null && direction !== "NONE"
      ? direction === "BULLISH"
        ? c3.close >= vwapLevel
        : c3.close <= vwapLevel
      : null;

  const trapRiskFlags: string[] = [];
  if (status === "FAILED_BREAKOUT") {
    trapRiskFlags.push(
      `Fakeout / Liquidity Sweep: 3rd candle wicked past ${
        direction === "BULLISH" ? `₹${rangeHigh.toFixed(2)}` : `₹${rangeLow.toFixed(2)}`
      } but closed back inside the 2-candle range.`
    );
  }
  if (status === "BREAKOUT_WEAK_VOLUME") {
    trapRiskFlags.push(
      `Low breakout volume (${volRatioVsTwo.toFixed(2)}x vs 2-candle avg) or weak candle body (${Math.round(
        bodyRatio * 100
      )}%) — higher false-breakout risk.`
    );
  }
  if (vwapAligned === false && (status === "CONFIRMED_BREAKOUT" || status === "BREAKOUT_WEAK_VOLUME")) {
    trapRiskFlags.push(
      `Counter-VWAP breakout: price is on the wrong side of session VWAP (₹${vwapLevel?.toFixed(2)}).`
    );
  }
  if (widthPct > 2.8) {
    trapRiskFlags.push(
      `Wide 2-candle base (${widthPct.toFixed(2)}%) — extended stop-loss distance reduces R:R.`
    );
  }
  if (
    rsi14 !== null &&
    ((direction === "BULLISH" && rsi14 > 76) || (direction === "BEARISH" && rsi14 < 24))
  ) {
    trapRiskFlags.push(`Overextended RSI(14) at ${rsi14.toFixed(1)} — chase risk elevated.`);
  }
  if (barsAgo > 3 && status !== "NO_BREAKOUT") {
    trapRiskFlags.push(`Occurred ${barsAgo} bars ago (${s3.timeIst}) — verify current price before chasing.`);
  }

  const detected = status === "CONFIRMED_BREAKOUT" || status === "BREAKOUT_WEAK_VOLUME";
  const tradePlan =
    detected && (direction === "BULLISH" || direction === "BEARISH")
      ? buildTradePlan({
          direction: direction === "BULLISH" ? "BUY" : "SHORT",
          entry: c3.close,
          rangeHigh,
          rangeLow,
          candle3: c3,
          atr14,
          riskConfig,
        })
      : null;

  if (tradePlan && !tradePlan.costViable) {
    trapRiskFlags.push(
      `Groww intraday cost drag (₹${tradePlan.estimatedRoundTripCostPerShareInr}/sh) erodes T1 net reward.`
    );
  }

  // Quality score (0..100) strictly grounded in observable candle/volume/VWAP/cost facts
  let qualityScore = 0;
  if (status === "CONFIRMED_BREAKOUT") {
    qualityScore = 62;
    if (volRatioVsTwo >= 1.5) qualityScore += 12;
    else if (volRatioVsTwo >= 1.25) qualityScore += 7;
    if (bodyRatio >= 0.65) qualityScore += 9;
    else if (bodyRatio >= 0.5) qualityScore += 5;
    if (vwapAligned === true) qualityScore += 8;
    if (isCandle2InsideBar) qualityScore += 6;
    if (mode === "OPENING_3RD_CANDLE") qualityScore += 4;
    if (isLatestClosedCandle) qualityScore += 4;
    if (vwapAligned === false) qualityScore -= 12;
    if (widthPct > 2.8) qualityScore -= 8;
    if (tradePlan && !tradePlan.costViable) qualityScore -= 14;
    qualityScore = clamp(Math.round(qualityScore), 25, 96);
  } else if (status === "BREAKOUT_WEAK_VOLUME") {
    qualityScore = 44;
    if (vwapAligned === true) qualityScore += 6;
    if (isCandle2InsideBar) qualityScore += 5;
    if (vwapAligned === false) qualityScore -= 10;
    qualityScore = clamp(Math.round(qualityScore), 15, 62);
  } else if (status === "FAILED_BREAKOUT") {
    qualityScore = 30;
  }

  const modeLabel = mode === "OPENING_3RD_CANDLE" ? "Session Opening 3rd-Candle" : "Rolling 3rd-Candle";
  const dirLabel = direction === "BULLISH" ? "BULLISH BREAKOUT" : direction === "BEARISH" ? "BEARISH BREAKDOWN" : "NO BREAKOUT";

  let evidenceSummary: string;
  let actionableGuidance: string;
  let alertHeadline: string;

  if (detected && tradePlan) {
    const levelBroken = direction === "BULLISH" ? rangeHigh : rangeLow;
    evidenceSummary = `${modeLabel} ${dirLabel} at ${s3.timeIst}: C3 closed ₹${c3.close.toFixed(
      2
    )} (${direction === "BULLISH" ? "+" : "-"}₹${closeBeyondRangeAmt.toFixed(
      2
    )} / ${closeBeyondRangePct.toFixed(2)}% beyond 2-candle ${
      direction === "BULLISH" ? "high" : "low"
    } ₹${levelBroken.toFixed(2)}), Vol ${volRatioVsTwo.toFixed(2)}x vs C1-C2 avg, Body ${Math.round(
      bodyRatio * 100
    )}%${vwapLevel !== null ? `, VWAP ₹${vwapLevel.toFixed(2)} (${vwapAligned ? "aligned" : "opposed"})` : ""}.`;
    actionableGuidance =
      status === "CONFIRMED_BREAKOUT"
        ? `${tradePlan.direction} trigger near ₹${tradePlan.entry.toFixed(2)} · SL ₹${tradePlan.stopLoss.toFixed(
            2
          )} · T1 ₹${tradePlan.target1.toFixed(2)} (${tradePlan.riskRewardT1}:1) · T2 ₹${tradePlan.target2.toFixed(
            2
          )} (${tradePlan.riskRewardT2}:1). Confirm with Risk Analyst & position cap.`
        : `Breakout closed beyond ₹${levelBroken.toFixed(2)} on weak volume (${volRatioVsTwo.toFixed(
            2
          )}x) — wait for volume follow-through or retest hold before entering.`;
    alertHeadline = `${symbol} (${timeframe}) ${modeLabel} ${dirLabel} @ ₹${c3.close.toFixed(
      2
    )} (${volRatioVsTwo.toFixed(2)}x vol · Quality ${qualityScore}/100)`;
  } else if (status === "FAILED_BREAKOUT") {
    evidenceSummary = `${modeLabel} FAILED BREAKOUT at ${s3.timeIst}: C3 pierced ${
      direction === "BULLISH" ? `high ₹${rangeHigh.toFixed(2)}` : `low ₹${rangeLow.toFixed(2)}`
    } intraday but closed back inside 2-candle range at ₹${c3.close.toFixed(2)}.`;
    actionableGuidance = "Avoid breakout chase — wick rejection indicates potential bull/bear trap.";
    alertHeadline = `${symbol} (${timeframe}) 3rd-Candle FAKEOUT Trap detected @ ₹${c3.close.toFixed(2)}`;
  } else {
    evidenceSummary = `No 3rd-candle breakout on ${modeLabel.toLowerCase()} (C3 close ₹${c3.close.toFixed(
      2
    )} remained inside 2-candle range ₹${rangeLow.toFixed(2)}–₹${rangeHigh.toFixed(2)}).`;
    actionableGuidance = "No 3rd-candle breakout trigger active — stay patient until a verified range close occurs.";
    alertHeadline = `${symbol} (${timeframe}): No 3rd-candle breakout`;
  }

  const alertWorthy =
    status === "CONFIRMED_BREAKOUT" ||
    (status === "BREAKOUT_WEAK_VOLUME" && barsAgo <= 2) ||
    (status === "FAILED_BREAKOUT" && barsAgo <= 1);

  return {
    mode,
    detected,
    alertWorthy,
    status,
    direction,
    sessionDateIst,
    breakoutCandleIndex: c3Idx!,
    breakoutCandleTimeIst: s3.timeIst,
    breakoutCandleIso: s3.iso,
    isLatestClosedCandle,
    barsAgo,
    candle1: s1,
    candle2: s2,
    candle3: s3,
    twoCandleRange: {
      high: round2(rangeHigh),
      low: round2(rangeLow),
      width: round2(rangeWidth),
      widthPct,
    },
    breakoutMetrics: {
      closeBeyondRangeAmt,
      closeBeyondRangePct,
      bodyRatio,
      volumeRatioVsTwoCandleAvg: volRatioVsTwo,
      volumeRatioVsSessionAvg: rvol !== null ? round2(rvol) : null,
      vwapLevel: vwapLevel !== null ? round2(vwapLevel) : null,
      vwapAligned,
      atr14: atr14 !== null ? round2(atr14) : null,
      rsi14: rsi14 !== null ? round2(rsi14) : null,
      isCandle2InsideBar,
    },
    tradePlan,
    qualityScore,
    trapRiskFlags,
    evidenceSummary,
    actionableGuidance,
    alertHeadline,
    alertFingerprint: `${symbol}:${timeframe}:${mode}:${status}:${direction}:${c3.timestamp}`,
  };
}

/**
 * Detects a strict 3-Candle Consecutive Breakout on the latest 4 closed candles [c0, c1, c2, c3]:
 * - Bullish: c1.close > c0.close && c2.close > c1.close && c3.close > c2.close (3 consecutive higher closes)
 * - Bearish: c1.close < c0.close && c2.close < c1.close && c3.close < c2.close (3 consecutive lower closes)
 * Evaluates volume confirmation, candle body strength, VWAP alignment, and Groww-aware Entry/SL/T1/T2.
 */
function evaluateConsecutiveThreeCandleBreakout(params: {
  symbol: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  allCandles: OHLCVCandle[];
  riskConfig: RiskConfig;
}): ThirdCandleSetupEvaluation | null {
  const { symbol, timeframe, allCandles, riskConfig } = params;
  const n = allCandles.length;
  if (n < 4) return null;

  const c0 = allCandles[n - 4];
  const c1 = allCandles[n - 3];
  const c2 = allCandles[n - 2];
  const c3 = allCandles[n - 1];

  const threeHigherCloses = c1.close > c0.close && c2.close > c1.close && c3.close > c2.close;
  const threeLowerCloses = c1.close < c0.close && c2.close < c1.close && c3.close < c2.close;

  if (!threeHigherCloses && !threeLowerCloses) {
    return null;
  }

  const direction: ThirdCandleBreakoutDirection = threeHigherCloses ? "BULLISH" : "BEARISH";
  const rangeHigh = Math.max(c1.high, c2.high);
  const rangeLow = Math.min(c1.low, c2.low);
  const rangeWidth = Math.max(0.0001, rangeHigh - rangeLow);
  const rangeMid = (rangeHigh + rangeLow) / 2;
  const widthPct = round2((rangeWidth / Math.max(0.01, rangeMid)) * 100);
  const isCandle2InsideBar = c2.high <= c1.high && c2.low >= c1.low;
  const twoCandleAvgVol = Math.max(1, (c1.volume + c2.volume) / 2);

  const vwapLevel = calculateSessionVWAP(allCandles);
  const atr14 = calculateTrueATR(allCandles, 14);
  const rsi14 = calculateWilderRSI(allCandles, 14);
  const rvol = calculateRelativeVolume(allCandles, 20);
  const sessionDateIst = getIstDateKey(c3.timestamp);

  const s1 = summarizeCandle(c1, n - 3);
  const s2 = summarizeCandle(c2, n - 2);
  const s3 = summarizeCandle(c3, n - 1);

  const c3Range = Math.max(0.0001, c3.high - c3.low);
  const c3Body = Math.abs(c3.close - c3.open);
  const bodyRatio = round2(c3Body / c3Range);
  const volRatioVsTwo = round2(c3.volume / twoCandleAvgVol);
  const threeCandleMovePct = round2(((c3.close - c0.close) / Math.max(0.01, c0.close)) * 100);
  const absMovePct = Math.abs(threeCandleMovePct);

  const brokePriorExtreme =
    direction === "BULLISH" ? c3.close > Math.max(c0.high, c1.high) : c3.close < Math.min(c0.low, c1.low);
  const closeBeyondRangeAmt =
    direction === "BULLISH"
      ? round2(Math.max(0, c3.close - Math.max(c0.close, c2.close)))
      : round2(Math.max(0, Math.min(c0.close, c2.close) - c3.close));
  const closeBeyondRangePct = round2(absMovePct);

  const hasVolume = volRatioVsTwo >= 1.15 || (rvol !== null && rvol >= 1.2) || c3.volume > c2.volume;
  const hasCleanMove = absMovePct >= 0.15 && bodyRatio >= 0.35;
  const status: ThirdCandleBreakoutStatus =
    hasVolume && hasCleanMove && brokePriorExtreme ? "CONFIRMED_BREAKOUT" : "BREAKOUT_WEAK_VOLUME";

  const vwapAligned =
    vwapLevel !== null
      ? direction === "BULLISH"
        ? c3.close >= vwapLevel
        : c3.close <= vwapLevel
      : null;

  const weakReasons: string[] = [];
  if (!hasVolume) weakReasons.push(`muted volume (${volRatioVsTwo.toFixed(2)}x)`);
  if (bodyRatio < 0.35) weakReasons.push(`narrow/flat C3 body (${Math.round(bodyRatio * 100)}%)`);
  if (absMovePct < 0.15) weakReasons.push(`shallow 3-bar move (${absMovePct.toFixed(2)}%)`);
  if (!brokePriorExtreme) weakReasons.push(`C3 close inside prior-bar extreme`);
  const weakReasonSummary = weakReasons.length > 0 ? weakReasons.join(", ") : `unconfirmed follow-through`;

  const trapRiskFlags: string[] = [];
  if (status === "BREAKOUT_WEAK_VOLUME") {
    trapRiskFlags.push(
      `3 consecutive ${direction === "BULLISH" ? "higher" : "lower"} closes flagged with ${weakReasonSummary} — watch for exhaustion pullback or wait for clean follow-through bar.`
    );
  }
  if (vwapAligned === false) {
    trapRiskFlags.push(
      `Counter-VWAP sequence: 3rd close ₹${c3.close.toFixed(2)} is opposed to session VWAP (₹${vwapLevel?.toFixed(2)}).`
    );
  }
  if (
    rsi14 !== null &&
    ((direction === "BULLISH" && rsi14 > 76) || (direction === "BEARISH" && rsi14 < 24))
  ) {
    trapRiskFlags.push(`Overextended RSI(14) at ${rsi14.toFixed(1)} after 3 consecutive bars — chase risk elevated.`);
  }

  const tradePlan = buildTradePlan({
    direction: direction === "BULLISH" ? "BUY" : "SHORT",
    entry: c3.close,
    rangeHigh: Math.max(c0.high, rangeHigh),
    rangeLow: Math.min(c0.low, rangeLow),
    candle3: c3,
    atr14,
    riskConfig,
  });

  if (!tradePlan.costViable) {
    trapRiskFlags.push(
      `Groww intraday cost drag (₹${tradePlan.estimatedRoundTripCostPerShareInr}/sh) erodes T1 net reward.`
    );
  }

  let qualityScore = status === "CONFIRMED_BREAKOUT" ? 68 : 48;
  if (volRatioVsTwo >= 1.45) qualityScore += 10;
  else if (volRatioVsTwo >= 1.15) qualityScore += 5;
  if (bodyRatio >= 0.6) qualityScore += 7;
  if (vwapAligned === true) qualityScore += 8;
  if (brokePriorExtreme) qualityScore += 5;
  if (absMovePct >= 0.6) qualityScore += 4;
  if (vwapAligned === false) qualityScore -= 12;
  if (!tradePlan.costViable) qualityScore -= 12;
  qualityScore = clamp(Math.round(qualityScore), 22, 97);

  const dirWord = direction === "BULLISH" ? "HIGHER" : "LOWER";
  const dirLabel = direction === "BULLISH" ? "BULLISH 3-CANDLE BREAKOUT" : "BEARISH 3-CANDLE BREAKDOWN";
  const sign = threeCandleMovePct >= 0 ? "+" : "";

  const evidenceSummary = `3 Consecutive ${dirWord} Closes at ${s3.timeIst}: ₹${c0.close.toFixed(
    2
  )} → ₹${c1.close.toFixed(2)} → ₹${c2.close.toFixed(2)} → ₹${c3.close.toFixed(
    2
  )} (${sign}${threeCandleMovePct.toFixed(2)}% across 3 bars), Vol ${volRatioVsTwo.toFixed(
    2
  )}x vs prior 2-bar avg, Body ${Math.round(bodyRatio * 100)}%${
    vwapLevel !== null ? `, VWAP ₹${vwapLevel.toFixed(2)} (${vwapAligned ? "aligned" : "opposed"})` : ""
  }.`;

  const actionableGuidance =
    status === "CONFIRMED_BREAKOUT"
      ? `${tradePlan.direction} momentum breakout @ ₹${tradePlan.entry.toFixed(
          2
        )} · SL ₹${tradePlan.stopLoss.toFixed(2)} · T1 ₹${tradePlan.target1.toFixed(
          2
        )} (${tradePlan.riskRewardT1}:1) · T2 ₹${tradePlan.target2.toFixed(2)} (${tradePlan.riskRewardT2}:1).`
      : `3 consecutive ${dirWord.toLowerCase()} closes detected (${sign}${threeCandleMovePct.toFixed(
          2
        )}%) with ${weakReasonSummary} — wait for clean directional candle confirmation or tight pullback hold.`;

  const alertHeadline = `${symbol} (${timeframe}) ${dirLabel} (3 ${dirWord} Closes: ₹${c1.close.toFixed(
    2
  )} → ₹${c2.close.toFixed(2)} → ₹${c3.close.toFixed(2)}, ${sign}${threeCandleMovePct.toFixed(2)}%)`;

  return {
    mode: "CONSECUTIVE_3_CANDLE",
    detected: true,
    alertWorthy: true,
    status,
    direction,
    sessionDateIst,
    breakoutCandleIndex: n - 1,
    breakoutCandleTimeIst: s3.timeIst,
    breakoutCandleIso: s3.iso,
    isLatestClosedCandle: true,
    barsAgo: 0,
    candle1: s1,
    candle2: s2,
    candle3: s3,
    twoCandleRange: {
      high: round2(rangeHigh),
      low: round2(rangeLow),
      width: round2(rangeWidth),
      widthPct,
    },
    breakoutMetrics: {
      closeBeyondRangeAmt,
      closeBeyondRangePct,
      bodyRatio,
      volumeRatioVsTwoCandleAvg: volRatioVsTwo,
      volumeRatioVsSessionAvg: rvol !== null ? round2(rvol) : null,
      vwapLevel: vwapLevel !== null ? round2(vwapLevel) : null,
      vwapAligned,
      atr14: atr14 !== null ? round2(atr14) : null,
      rsi14: rsi14 !== null ? round2(rsi14) : null,
      isCandle2InsideBar,
      consecutiveCloses: [round2(c1.close), round2(c2.close), round2(c3.close)],
      referencePriorClose: round2(c0.close),
      threeCandleMovePct,
    },
    tradePlan,
    qualityScore,
    trapRiskFlags,
    evidenceSummary,
    actionableGuidance,
    alertHeadline,
    alertFingerprint: `${symbol}:${timeframe}:CONSECUTIVE_3_CANDLE:${status}:${direction}:${c3.timestamp}`,
  };
}

/**
 * Primary single-symbol 3rd-Candle Breakout analyzer.
 * Evaluates ALL THREE real-time 3-candle breakout definitions strictly on closed OHLCV bars:
 *  1) Live 3-Candle Consecutive Breakout (3 consecutive candles each closing higher/lower than the previous)
 *  2) Classic NSE Session Opening 3rd-Candle Breakout (latest IST session candles #1, #2 -> #3)
 *  3) Live Rolling 3rd-Candle Range Breakout (latest closed candle breaking prior 2-candle range)
 */
export function detectThirdCandleBreakout(params: {
  symbol: string;
  sector?: string;
  timeframe: "1m" | "5m" | "15m" | "1d";
  candles: OHLCVCandle[];
  riskConfig?: RiskConfig;
  nowMs?: number;
}): ThirdCandleBreakoutAnalysis {
  const symbol = params.symbol.toUpperCase();
  const sector = params.sector ?? "NSE Equity";
  const riskConfig = params.riskConfig ?? DEFAULT_RISK_CONFIG;
  const candles = params.candles;
  const evaluatedAt = new Date(params.nowMs ?? Date.now()).toISOString();

  if (candles.length < 2) {
    return {
      symbol,
      sector,
      timeframe: params.timeframe,
      evaluatedAt,
      lastClosedPrice: candles[candles.length - 1]?.close ?? 0,
      lastClosedTimeIst: candles.length > 0 ? formatIstClock(candles[candles.length - 1].timestamp) : "—",
      detected: false,
      alertWorthy: false,
      activeSetup: null,
      consecutiveThreeCandle: null,
      openingThreeCandle: null,
      rollingThreeCandle: null,
    };
  }

  const last = candles[candles.length - 1];
  const latestSessionDate = getIstDateKey(last.timestamp);

  // Locate start index of latest IST trading session
  let sessionStartIdx = candles.length - 1;
  while (sessionStartIdx > 0 && getIstDateKey(candles[sessionStartIdx - 1].timestamp) === latestSessionDate) {
    sessionStartIdx--;
  }
  const sessionCandleCount = candles.length - sessionStartIdx;

  // 1. Live 3-Candle Consecutive Higher/Lower Closes on latest 4 closed bars
  const consecutiveThreeCandle = evaluateConsecutiveThreeCandleBreakout({
    symbol,
    timeframe: params.timeframe,
    allCandles: candles,
    riskConfig,
  });

  // 2. Classic Session Opening 3rd-Candle Setup (candles #1, #2, #3 of the latest IST session)
  let openingThreeCandle: ThirdCandleSetupEvaluation | null = null;
  if (sessionCandleCount === 2) {
    openingThreeCandle = evaluateThreeCandleSequence({
      symbol,
      timeframe: params.timeframe,
      mode: "OPENING_3RD_CANDLE",
      allCandles: candles,
      c1Idx: sessionStartIdx,
      c2Idx: sessionStartIdx + 1,
      c3Idx: null,
      riskConfig,
    });
  } else if (sessionCandleCount >= 3) {
    openingThreeCandle = evaluateThreeCandleSequence({
      symbol,
      timeframe: params.timeframe,
      mode: "OPENING_3RD_CANDLE",
      allCandles: candles,
      c1Idx: sessionStartIdx,
      c2Idx: sessionStartIdx + 1,
      c3Idx: sessionStartIdx + 2,
      riskConfig,
    });
  }

  // 3. Live Rolling 3rd-Candle Breakout (latest closed bar vs immediately preceding 2 closed bars)
  let rollingThreeCandle: ThirdCandleSetupEvaluation | null = null;
  if (candles.length >= 3) {
    const n = candles.length;
    const isSameAsOpening =
      openingThreeCandle &&
      openingThreeCandle.breakoutCandleIndex === n - 1 &&
      openingThreeCandle.candle3 !== null;
    if (!isSameAsOpening) {
      rollingThreeCandle = evaluateThreeCandleSequence({
        symbol,
        timeframe: params.timeframe,
        mode: "ROLLING_3RD_CANDLE",
        allCandles: candles,
        c1Idx: n - 3,
        c2Idx: n - 2,
        c3Idx: n - 1,
        riskConfig,
      });
    }
  }

  // Choose highest-priority active setup for alerting (prioritizing fresh latest-bar consecutive 3-candle breakouts)
  const rankSetup = (s: ThirdCandleSetupEvaluation | null): number => {
    if (!s) return -1;
    let score = 0;
    if (s.status === "CONFIRMED_BREAKOUT") score += 1000;
    else if (s.status === "BREAKOUT_WEAK_VOLUME") score += 600;
    else if (s.status === "FORMING_WATCH") score += 450;
    else if (s.status === "FAILED_BREAKOUT") score += 250;
    else return 0;
    if (s.mode === "CONSECUTIVE_3_CANDLE") score += 120;
    score += s.isLatestClosedCandle ? 300 : Math.max(0, 120 - s.barsAgo * 15);
    score += s.qualityScore;
    return score;
  };

  const candidates = [consecutiveThreeCandle, rollingThreeCandle, openingThreeCandle];
  let bestSetup: ThirdCandleSetupEvaluation | null = null;
  let bestScore = -1;
  for (const c of candidates) {
    const r = rankSetup(c);
    if (r > bestScore) {
      bestScore = r;
      bestSetup = c;
    }
  }
  const activeSetup = bestScore > 0 ? bestSetup : rollingThreeCandle ?? openingThreeCandle;

  return {
    symbol,
    sector,
    timeframe: params.timeframe,
    evaluatedAt,
    lastClosedPrice: round2(last.close),
    lastClosedTimeIst: formatIstClock(last.timestamp),
    detected: Boolean(activeSetup?.detected),
    alertWorthy: Boolean(activeSetup?.alertWorthy),
    activeSetup,
    consecutiveThreeCandle,
    openingThreeCandle,
    rollingThreeCandle,
  };
}

/**
 * Scans a universe of NSE stocks and returns ranked 3rd-Candle Breakout analyses & alert counts.
 */
export function scanUniverseForThirdCandleBreakouts(params: {
  series: Array<{ symbol: string; sector?: string; candles: OHLCVCandle[] }>;
  timeframe: "1m" | "5m" | "15m" | "1d";
  riskConfig?: RiskConfig;
  includeNonBreakouts?: boolean;
  nowMs?: number;
}): ThirdCandleUniverseScanReport {
  const analyses: ThirdCandleBreakoutAnalysis[] = [];
  for (const item of params.series) {
    if (item.candles.length < 2) continue;
    analyses.push(
      detectThirdCandleBreakout({
        symbol: item.symbol,
        sector: item.sector,
        timeframe: params.timeframe,
        candles: item.candles,
        riskConfig: params.riskConfig,
        nowMs: params.nowMs,
      })
    );
  }

  let consecutiveBreakoutCount = 0;
  let confirmedCount = 0;
  let weakVolumeCount = 0;
  let formingWatchCount = 0;
  let failedTrapCount = 0;

  for (const a of analyses) {
    if (a.consecutiveThreeCandle?.detected) {
      consecutiveBreakoutCount++;
    }
    const st = a.activeSetup?.status;
    if (st === "CONFIRMED_BREAKOUT") confirmedCount++;
    else if (st === "BREAKOUT_WEAK_VOLUME") weakVolumeCount++;
    else if (st === "FORMING_WATCH") formingWatchCount++;
    else if (st === "FAILED_BREAKOUT") failedTrapCount++;
  }

  const statusPriority: Record<ThirdCandleBreakoutStatus, number> = {
    CONFIRMED_BREAKOUT: 4,
    FORMING_WATCH: 3,
    BREAKOUT_WEAK_VOLUME: 2,
    FAILED_BREAKOUT: 1,
    NO_BREAKOUT: 0,
  };

  const filtered = params.includeNonBreakouts
    ? analyses
    : analyses.filter((a) => a.activeSetup && a.activeSetup.status !== "NO_BREAKOUT");

  filtered.sort((a, b) => {
    const sa = a.activeSetup;
    const sb = b.activeSetup;
    const pa = sa ? statusPriority[sa.status] : 0;
    const pb = sb ? statusPriority[sb.status] : 0;
    if (pb !== pa) return pb - pa;
    const consecA = sa?.mode === "CONSECUTIVE_3_CANDLE" ? 1 : 0;
    const consecB = sb?.mode === "CONSECUTIVE_3_CANDLE" ? 1 : 0;
    if (consecB !== consecA) return consecB - consecA;
    const freshA = sa?.isLatestClosedCandle ? 1 : 0;
    const freshB = sb?.isLatestClosedCandle ? 1 : 0;
    if (freshB !== freshA) return freshB - freshA;
    return (sb?.qualityScore ?? 0) - (sa?.qualityScore ?? 0);
  });

  return {
    scannedAt: new Date(params.nowMs ?? Date.now()).toISOString(),
    timeframe: params.timeframe,
    scannedSymbolsCount: analyses.length,
    detectedCount: confirmedCount + weakVolumeCount,
    consecutiveBreakoutCount,
    confirmedCount,
    weakVolumeCount,
    formingWatchCount,
    failedTrapCount,
    alerts: filtered,
  };
}
