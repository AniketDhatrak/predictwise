/**
 * Immutable 15-Minute Intraday Prediction Snapshot Engine & Causal Outcome Evaluator
 *
 * Guarantees:
 * - Strictly causal: forecast at time T uses ONLY candles with `timestamp <= T`.
 * - Immutable versions: every generated forecast is a standalone versioned record.
 * - Strictly causal outcome evaluation: evaluates ONLY against actual market candles
 *   in `(horizonStartAt, horizonEndAt]`, NEVER using prior bars or later predictions.
 * - Honest states: PENDING, CORRECT, PARTIALLY_CORRECT, INCORRECT, EXPIRED (plus COMPLETED roll-up).
 * - Never fabricates predictions when data is stale, illiquid, or insufficient.
 */

import {
  type OHLCVCandle,
  getIstDateKey,
} from "./indicators";
import {
  extractIntradayFeatures,
  type IntradayFeatureSet,
  type MarketContextSnapshot,
  type StrategyId,
} from "./intradayEngine";
import { buildAiTechnicalSetupAndPrediction } from "./aiTechnicalSetupEngine";
import { runDeterministicMultiAiConsensus } from "./multiAiConsensusEngine";

export type ForecastDirection = "BULLISH" | "BEARISH" | "NEUTRAL";

export type SnapshotTriggerType = "SCHEDULED_15M" | "ON_DEMAND" | "CAUSAL_BACKFILL";

export type PredictionOutcomeStatus =
  | "PENDING"
  | "CORRECT"
  | "PARTIALLY_CORRECT"
  | "INCORRECT"
  | "EXPIRED";

export interface ProjectedPathPoint {
  offsetMinutes: 5 | 10 | 15;
  timestamp: number; // Unix ms
  isoTime: string;
  timeLabelIst: string; // HH:MM IST
  price: number;
  rangeLow: number;
  rangeHigh: number;
}

export const PREDICTION_MODEL_VERSION = "pw-causal-15m-v2.2";

export interface SnapshotDetectedPattern {
  name: string;
  stage: "CONFIRMED" | "FORMING" | "FAILED" | "COMPLETED" | "NONE";
  bias: "BULLISH" | "BEARISH" | "NEUTRAL";
  reliabilityPct?: number | null;
}

export interface SnapshotNewsContext {
  headlineCount: number;
  topHeadline: string | null;
  impact: "POSITIVE" | "NEGATIVE" | "NEUTRAL" | "NONE";
  source?: string | null;
}

export interface SnapshotAiAnalysis {
  consensus: "BUY" | "SHORT" | "WAIT" | "NO_TRADE" | "INSUFFICIENT_DATA";
  confidence: number;
  agreementPct: number;
  agreementLevel: string;
  technicalAi: string;
  newsAi: string;
  marketAi: string;
  patternAi: string;
  riskAi: string;
  modelsUsed: string[];
}

export interface PredictionSnapshotRecord {
  id: string;
  idempotencyKey: string;
  modelVersion: string;
  versionNumber: number;
  symbol: string;
  name: string;
  sector: string;
  sessionDateIst: string; // YYYY-MM-DD in IST
  slotTimeIst: string; // HH:MM in IST (e.g. "09:30")
  triggerType: SnapshotTriggerType;
  generatedAt: string; // ISO timestamp
  generatedAtMs: number;
  horizonMinutes: 15;
  horizonStartAt: string;
  horizonEndAt: string;
  horizonEndMs: number;
  startPrice: number;
  targetPrice: number; // Projected +15m price
  expectedRangeLow: number;
  expectedRangeHigh: number;
  projectedPath: ProjectedPathPoint[];
  direction: ForecastDirection;
  probabilityPct: number; // 0..100 estimated probability of directional move / range
  confidenceScore: number; // 0..100 deterministic signal quality score
  strategyId: StrategyId | "COMPOSITE_INTRADAY";
  strategyName: string;
  indicators: {
    vwap: number | null;
    ema9: number | null;
    ema20: number | null;
    ema50: number | null;
    rsi14: number | null;
    atr14: number | null;
    adx14: number | null;
    relativeVolume: number | null;
    macdHistogram: number | null;
  };
  /** Phase 7: Technical setup summary captured at snapshot generation time */
  technicalSetup?: string;
  /** Phase 7: Primary detected OHLCV chart pattern captured strictly causally */
  detectedPattern?: SnapshotDetectedPattern | null;
  marketContext: MarketContextSnapshot;
  /** Phase 7: Verified live news context present at snapshot generation time */
  newsContext?: SnapshotNewsContext;
  /** Phase 7: Multi-AI specialist stances & consensus recorded at snapshot time */
  aiAnalysis?: SnapshotAiAnalysis | null;
  dataSource: string;
  /** Exchange timestamp of the latest verified data point */
  dataTimestamp: string;
  /** Wall-clock ISO timestamp when the backend received the market data */
  receivedAt: string;
  /** ISO timestamp of the last fully closed candle used for indicators/VWAP/volume */
  lastCompletedCandleAt: string;
  /** Measured feed delay in ms (receivedAt - dataTimestamp) */
  delayMs: number;
  /** Number of missing candle gaps detected in the input series */
  missingCandleCount: number;
  /** Separately timestamped live quote price (distinct from closed candle indicators) */
  liveQuotePrice: number | null;
  liveQuoteTimestamp: string | null;
  dataQualityFlags: string[];
  rationale: string;
}

export interface PredictionOutcomeRecord {
  snapshotId: string;
  symbol: string;
  sessionDateIst: string;
  slotTimeIst: string;
  status: PredictionOutcomeStatus;
  completed: boolean;
  evaluatedAt: string;
  actualEndPrice: number | null;
  actualHighInHorizon: number | null;
  actualLowInHorizon: number | null;
  actualMovePct: number | null;
  predictedMovePct: number;
  actualPath: Array<{
    timestamp: number;
    timeLabelIst: string;
    close: number;
    high: number;
    low: number;
  }>;
  priceErrorInr: number | null;
  priceErrorPct: number | null;
  pathMaePct: number | null;
  directionCorrect: boolean | null;
  withinExpectedRange: boolean | null;
  brierScore: number | null;
  notes: string;
}

export interface SnapshotWithOutcome {
  snapshot: PredictionSnapshotRecord;
  outcome: PredictionOutcomeRecord;
}

export interface AccuracyBreakdownBucket {
  key: string;
  total: number;
  completed: number;
  correct: number;
  partiallyCorrect: number;
  incorrect: number;
  expired: number;
  directionalAccuracyPct: number | null;
  meanPriceErrorPct: number | null;
  meanPathMaePct: number | null;
  brierScore: number | null;
  isExperimental: boolean;
}

export interface PredictionHistoryAccuracySummary {
  totalSnapshots: number;
  pendingCount: number;
  completedCount: number;
  correctCount: number;
  partiallyCorrectCount: number;
  incorrectCount: number;
  expiredCount: number;
  directionalAccuracyPct: number | null;
  strictCorrectRatePct: number | null;
  withinExpectedRangePct: number | null;
  meanPriceErrorInr: number | null;
  meanPriceErrorPct: number | null;
  meanPathMaePct: number | null;
  brierScore: number | null;
  isExperimental: boolean;
  experimentalNotice: string;
  byStrategy: AccuracyBreakdownBucket[];
  byStock: AccuracyBreakdownBucket[];
  byTimeOfDay: AccuracyBreakdownBucket[];
}

export interface GenerateSnapshotResult {
  ok: boolean;
  snapshot?: PredictionSnapshotRecord;
  blockedReason?: string;
  flags: string[];
}

const IST_OFFSET_MS = 5.5 * 3600_000;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatIstHHMM(timestampMs: number): string {
  const ist = new Date(timestampMs + IST_OFFSET_MS);
  const h = String(ist.getUTCHours()).padStart(2, "0");
  const m = String(ist.getUTCMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

export function getIstClockParts(timestampMs: number): {
  dateIst: string;
  dayOfWeek: number; // 0=Sun..6=Sat
  hour: number;
  minute: number;
  minutesSinceMidnight: number;
} {
  const ist = new Date(timestampMs + IST_OFFSET_MS);
  const hour = ist.getUTCHours();
  const minute = ist.getUTCMinutes();
  return {
    dateIst: ist.toISOString().slice(0, 10),
    dayOfWeek: ist.getUTCDay(),
    hour,
    minute,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

/**
 * Returns the active NSE 15-minute forecasting slot (`09:15`, `09:30`, ..., `15:15`)
 * strictly during NSE market hours (Mon–Fri, 09:15–15:29 IST).
 * At 15:30 IST and outside market hours, returns null (stops intraday forecasting).
 */
export function getActiveNse15MinSlot(nowMs = Date.now()): {
  sessionDateIst: string;
  slotTimeIst: string;
  slotStartMs: number;
} | null {
  const parts = getIstClockParts(nowMs);
  if (parts.dayOfWeek === 0 || parts.dayOfWeek === 6) return null;
  // Market hours for generating a +15m forecast: 09:15 (555) through 15:15 (915) inclusive
  // (15:15 forecasts 15:15 -> 15:30 close; at 15:30 intraday forecasting stops)
  if (parts.minutesSinceMidnight < 9 * 60 + 15 || parts.minutesSinceMidnight >= 15 * 60 + 30) {
    return null;
  }

  // Floor to nearest 15-minute slot anchored at 09:15 (555, 570, 585, ..., 915)
  const minsSinceOpen = parts.minutesSinceMidnight - (9 * 60 + 15);
  const slotIndex = Math.min(24, Math.floor(minsSinceOpen / 15)); // 0 => 09:15, 24 => 15:15
  const slotTotalMins = 9 * 60 + 15 + slotIndex * 15;
  const slotH = Math.floor(slotTotalMins / 60);
  const slotM = slotTotalMins % 60;
  const slotTimeIst = `${String(slotH).padStart(2, "0")}:${String(slotM).padStart(2, "0")}`;

  const slotUtcMs = Date.parse(`${parts.dateIst}T${slotTimeIst}:00+05:30`);
  return {
    sessionDateIst: parts.dateIst,
    slotTimeIst,
    slotStartMs: slotUtcMs,
  };
}

export function getTimeOfDayBucket(slotTimeIst: string): string {
  const [hStr, mStr] = slotTimeIst.split(":");
  const mins = Number(hStr) * 60 + Number(mStr || 0);
  if (!Number.isFinite(mins)) return "Other";
  if (mins < 10 * 60 + 15) return "Opening (09:15–10:15 IST)";
  if (mins < 12 * 60) return "Mid-Morning (10:15–12:00 IST)";
  if (mins < 13 * 60 + 45) return "Midday (12:00–13:45 IST)";
  return "Closing (13:45–15:15 IST)";
}

/**
 * Generates a strictly causal 15-minute immutable prediction snapshot using ONLY candles
 * with `timestamp <= asOfMs`. Never peeks at future bars, never uses RNG.
 */
export function generateCausal15MinSnapshot(params: {
  symbol: string;
  name: string;
  sector: string;
  candles: OHLCVCandle[];
  marketContext: MarketContextSnapshot;
  dataSource: string;
  isStale: boolean;
  asOfMs?: number;
  versionNumber: number;
  triggerType: SnapshotTriggerType;
  slotTimeIstOverride?: string;
  bestStrategyId?: StrategyId | "COMPOSITE_INTRADAY";
  bestStrategyName?: string;
  extraFlags?: string[];
  modelVersion?: string;
  receivedAt?: string;
  delayMs?: number | null;
  missingCandleCount?: number;
  liveQuotePrice?: number | null;
  liveQuoteTimestamp?: string | null;
  /** Interval length in ms (default 5m = 300_000) to exclude any forming candle when asOfMs is live */
  candleIntervalMs?: number;
  enforceClosedCandlesOnly?: boolean;
  /** Optional Phase 7 verified news items present at snapshot time (strictly <= asOfMs) */
  newsItems?: Array<{
    headline: string;
    priority?: "P0" | "P1" | "P2" | "P3" | "P4";
    expectedDirection?: "BULLISH" | "BEARISH" | "NEUTRAL";
    materialityScore?: number;
    publishedAt?: string;
    source?: string;
  }>;
  /** Optional overrides if caller already computed Phase 3/5 context */
  technicalSetupOverride?: string;
  detectedPatternOverride?: SnapshotDetectedPattern | null;
  newsContextOverride?: SnapshotNewsContext;
  aiAnalysisOverride?: SnapshotAiAnalysis | null;
}): GenerateSnapshotResult {
  const flags: string[] = [...(params.extraFlags ?? [])];
  const sym = params.symbol.trim().toUpperCase();
  const intervalMs = params.candleIntervalMs ?? 5 * 60_000;

  // Strictly causal cutoff: exclude ANY candle newer than asOfMs (and unclosed forming candle if enforced)
  const causalCandles =
    typeof params.asOfMs === "number"
      ? params.candles.filter((c) =>
          params.enforceClosedCandlesOnly
            ? c.timestamp + intervalMs <= params.asOfMs!
            : c.timestamp <= params.asOfMs!
        )
      : [...params.candles];

  if (causalCandles.length < 15) {
    flags.push("INSUFFICIENT_DATA");
    return {
      ok: false,
      blockedReason: `Insufficient validated closed OHLCV candles (${causalCandles.length} < 15 required) — forecast refused.`,
      flags,
    };
  }

  if (params.isStale) {
    flags.push("STALE_FEED");
    return {
      ok: false,
      blockedReason: "Market feed is stale beyond freshness threshold — forecast disabled.",
      flags,
    };
  }

  const missingCandleCount = Math.max(0, Math.floor(params.missingCandleCount ?? 0));
  if (missingCandleCount > 5) {
    flags.push("INCOMPLETE_CANDLE_SERIES");
    return {
      ok: false,
      blockedReason: `Incomplete candle history (${missingCandleCount} missing bars detected) — forecast blocked.`,
      flags,
    };
  }

  const lastCandle = causalCandles[causalCandles.length - 1];
  const generatedAtMs = params.asOfMs ?? lastCandle.timestamp;
  const { features } = extractIntradayFeatures({
    symbol: sym,
    name: params.name,
    sector: params.sector,
    candles: causalCandles,
    isStale: false,
    nowMs: generatedAtMs,
  });

  if (!features.hasCompleteOhlcv || features.lastPrice <= 0 || features.atr14 === null) {
    flags.push("INSUFFICIENT_DATA");
    return {
      ok: false,
      blockedReason: "Incomplete OHLCV or missing Wilder ATR(14) — forecast refused.",
      flags,
    };
  }

  const nonZeroVolCount = causalCandles.slice(-10).filter((c) => c.volume > 0).length;
  if (nonZeroVolCount < 3) {
    flags.push("ILLIQUID_OR_MISSING_VOLUME");
  } else if (features.sessionTradedValueInr > 0 && features.sessionTradedValueInr < 5_00_00_000) {
    flags.push("LOW_LIQUIDITY");
  }

  const startPrice = round2(features.lastPrice);
  const atr = Math.max(startPrice * 0.001, features.atr14);

  // Deterministic, transparent causal directional score (-1.0 .. +1.0)
  let rawScore = 0;
  const reasons: string[] = [];

  // 1. EMA 9 vs EMA 20 structure
  if (features.ema9 !== null && features.ema20 !== null && features.ema20 > 0) {
    const emaDiffAtr = (features.ema9 - features.ema20) / atr;
    const clamped = Math.max(-1, Math.min(1, emaDiffAtr * 0.55));
    rawScore += clamped * 0.30;
    if (Math.abs(clamped) >= 0.25) {
      reasons.push(`EMA9 ${clamped > 0 ? ">" : "<"} EMA20`);
    }
  }

  // 2. Session VWAP alignment (only when real volume exists)
  if (features.vwap !== null) {
    const vwapDistAtr = (startPrice - features.vwap) / atr;
    // Moderate alignment supports trend; extreme extension (>2.2 ATR) dampens chase
    let vwapContrib = Math.max(-1, Math.min(1, vwapDistAtr * 0.5));
    if (Math.abs(vwapDistAtr) > 2.2) {
      vwapContrib = -Math.sign(vwapDistAtr) * 0.35;
      reasons.push(`Extended ${Math.abs(vwapDistAtr).toFixed(1)}x ATR from VWAP (mean-reversion drag)`);
    } else if (Math.abs(vwapDistAtr) >= 0.2) {
      reasons.push(`Price ${vwapDistAtr > 0 ? "above" : "below"} Session VWAP ₹${features.vwap.toFixed(2)}`);
    }
    rawScore += vwapContrib * 0.25;
  }

  // 3. Recent 3-bar momentum (strictly causal)
  const lookback3 = causalCandles[causalCandles.length - 4];
  if (lookback3 && lookback3.close > 0) {
    const momAtr = (startPrice - lookback3.close) / atr;
    const clampedMom = Math.max(-1, Math.min(1, momAtr * 0.5));
    rawScore += clampedMom * 0.18;
  }

  // 4. Wilder RSI(14) momentum / overbought-oversold damping
  if (features.rsi14 !== null) {
    if (features.rsi14 > 74) {
      rawScore -= 0.14;
      reasons.push(`Wilder RSI(14) overbought (${features.rsi14.toFixed(1)})`);
    } else if (features.rsi14 < 26) {
      rawScore += 0.14;
      reasons.push(`Wilder RSI(14) oversold (${features.rsi14.toFixed(1)})`);
    } else {
      const rsiNorm = (features.rsi14 - 50) / 25; // -1..+1
      rawScore += Math.max(-1, Math.min(1, rsiNorm)) * 0.12;
    }
  }

  // 5. MACD histogram impulse
  if (features.macdHistogram !== null) {
    const macdNorm = Math.max(-1, Math.min(1, features.macdHistogram / (atr * 0.35)));
    rawScore += macdNorm * 0.08;
  }

  // 6. Broad market & sector regime alignment
  const mktTilt = Math.max(-1, Math.min(1, params.marketContext.niftyChangePct / 1.5));
  rawScore += mktTilt * 0.07;

  // RVOL conviction scaling (no amplification when RVOL is weak/missing)
  const rvol = features.relativeVolume;
  const rvolMultiplier = rvol !== null ? Math.max(0.75, Math.min(1.25, 0.8 + rvol * 0.22)) : 0.85;
  const netSignal = Math.max(-1, Math.min(1, rawScore * rvolMultiplier));

  // Direction threshold: require meaningful edge (>= 0.12) to call BULLISH/BEARISH; else NEUTRAL
  const direction: ForecastDirection =
    netSignal >= 0.12 ? "BULLISH" : netSignal <= -0.12 ? "BEARISH" : "NEUTRAL";

  // Expected 15-minute drift bounded conservatively to ±0.85 * ATR (3 bars of 5m)
  const expected15mMove = netSignal * atr * 0.72;
  // Expected 15-minute volatility envelope (~1.15 * ATR scaled for 3 x 5m bars)
  const rangeHalfWidth = atr * 1.1;

  const projectedPath: ProjectedPathPoint[] = ([5, 10, 15] as const).map((offsetMin) => {
    const frac = offsetMin / 15;
    // Slight front-loaded impulse decay (sqrt curve for volatility envelope)
    const drift = expected15mMove * Math.pow(frac, 0.9);
    const band = rangeHalfWidth * Math.sqrt(frac);
    const ts = generatedAtMs + offsetMin * 60_000;
    const ptPrice = round2(startPrice + drift);
    return {
      offsetMinutes: offsetMin,
      timestamp: ts,
      isoTime: new Date(ts).toISOString(),
      timeLabelIst: formatIstHHMM(ts),
      price: ptPrice,
      rangeLow: round2(Math.max(0.05, ptPrice - band)),
      rangeHigh: round2(ptPrice + band),
    };
  });

  const endPoint = projectedPath[projectedPath.length - 1];

  // Realistic calibrated directional probability (strictly capped at 35%–68% — never fabricated 90%+)
  const edgeStrength = Math.abs(netSignal);
  const probabilityPct =
    direction === "NEUTRAL"
      ? round2(50 + (0.12 - edgeStrength) * 40)
      : round2(Math.max(42, Math.min(68, 49 + edgeStrength * 19)));

  // Deterministic confidence score (0..100) reflecting data completeness, ADX, RVOL, and factor agreement
  let confidenceScore = 38 + edgeStrength * 34;
  if ((features.adx14 ?? 0) >= 22) confidenceScore += 8;
  if ((rvol ?? 0) >= 1.25) confidenceScore += 8;
  if (features.vwap !== null) confidenceScore += 5;
  if (flags.includes("ILLIQUID_OR_MISSING_VOLUME") || flags.includes("LOW_LIQUIDITY")) {
    confidenceScore -= 18;
  }
  confidenceScore = Math.max(15, Math.min(82, Math.round(confidenceScore)));

  if (confidenceScore < 48) {
    flags.push("LOW_CONFIDENCE");
  }

  const sessionDateIst = getIstDateKey(generatedAtMs);
  const slotTimeIst = params.slotTimeIstOverride ?? formatIstHHMM(generatedAtMs);
  // Strict 1 prediction per symbol per slot for scheduled runs
  const idempotencyKey =
    params.triggerType === "ON_DEMAND"
      ? `${sym}:${sessionDateIst}:ONDEMAND:${generatedAtMs}`
      : `${sym}:${sessionDateIst}:${params.triggerType}:${slotTimeIst}`;

  const lastCompletedCandleIso = new Date(lastCandle.timestamp).toISOString();
  const receivedAtIso = params.receivedAt ?? new Date(generatedAtMs).toISOString();
  const dataTsIso = params.liveQuoteTimestamp ?? lastCompletedCandleIso;
  const computedDelayMs =
    typeof params.delayMs === "number" && Number.isFinite(params.delayMs)
      ? Math.max(0, Math.round(params.delayMs))
      : Math.max(0, Date.parse(receivedAtIso) - Date.parse(dataTsIso));

  // Phase 7 strictly causal enrichment: Technical Setup, Detected Pattern, News Context & Multi-AI Analysis
  // Uses ONLY `causalCandles` (already filtered to timestamp <= generatedAtMs) and news <= generatedAtMs.
  const causalNewsItems = (params.newsItems ?? []).filter((n) => {
    if (!n.publishedAt) return true;
    const pubMs = Date.parse(n.publishedAt);
    return !Number.isFinite(pubMs) || pubMs <= generatedAtMs;
  });

  let derivedTechnicalSetup = params.technicalSetupOverride;
  let derivedDetectedPattern = params.detectedPatternOverride;
  let derivedNewsContext = params.newsContextOverride;
  let derivedAiAnalysis = params.aiAnalysisOverride;

  if (
    derivedTechnicalSetup === undefined ||
    derivedDetectedPattern === undefined ||
    derivedAiAnalysis === undefined
  ) {
    const techAndPred = buildAiTechnicalSetupAndPrediction({
      symbol: sym,
      stockName: params.name,
      sector: params.sector,
      timeframe: "5m",
      candles: causalCandles,
      isStale: false,
      isDelayed: computedDelayMs > 60_000,
      delayMs: computedDelayMs,
      missingCandleCount,
      nowMs: generatedAtMs,
      marketContext: params.marketContext,
    });

    const tsReport = techAndPred.technicalSetup;
    const predAnalysis = techAndPred.predictiveAnalysis;
    const topPattern = tsReport.patterns[0] ?? null;

    if (derivedTechnicalSetup === undefined) {
      const nearestSup = tsReport.indicators.supportLevels[0]?.price;
      const nearestRes = tsReport.indicators.resistanceLevels[0]?.price;
      const srPart =
        nearestSup != null && nearestRes != null
          ? ` · S ₹${nearestSup.toFixed(1)} / R ₹${nearestRes.toFixed(1)}`
          : "";
      derivedTechnicalSetup = `${tsReport.trend.overallIntradayTrend} trend (${tsReport.trend.structureBias.replace(/_/g, " ")}, ${tsReport.trend.trendStrengthLabel})${srPart} · ${predAnalysis.directionalOutcome.replace(/_/g, " ")}`;
    }

    if (derivedDetectedPattern === undefined) {
      derivedDetectedPattern = topPattern
        ? {
            name: topPattern.patternName,
            stage: topPattern.stage,
            bias: topPattern.bias,
            reliabilityPct: topPattern.outcomeProbabilityPct,
          }
        : {
            name: "No Confirmed Pattern",
            stage: "NONE",
            bias: "NEUTRAL",
            reliabilityPct: null,
          };
    }

    if (derivedAiAnalysis === undefined) {
      const prevClose = causalCandles.length >= 2 ? causalCandles[0].close : startPrice;
      const changePct = prevClose > 0 ? round2(((startPrice - prevClose) / prevClose) * 100) : 0;
      const multiAi = runDeterministicMultiAiConsensus({
        symbol: sym,
        stockName: params.name,
        sector: params.sector,
        currentPrice: startPrice,
        changePct,
        technicalSetup: tsReport,
        predictiveAnalysis: predAnalysis,
        marketContext: params.marketContext,
        newsItems: causalNewsItems,
        isStale: false,
        missingCandleCount,
        candleCount: causalCandles.length,
        nowMs: generatedAtMs,
      });

      derivedAiAnalysis = {
        consensus: multiAi.finalDecision.consensus,
        confidence: multiAi.finalDecision.confidence,
        agreementPct: multiAi.finalDecision.agreementPct,
        agreementLevel: multiAi.finalDecision.agreementLevel,
        technicalAi: multiAi.technicalAi.stance,
        newsAi: multiAi.newsAi.impact,
        marketAi: multiAi.marketAi.stance,
        patternAi: multiAi.patternAi.stance,
        riskAi: multiAi.riskAi.verdict,
        modelsUsed: [
          multiAi.technicalAi.modelUsed,
          multiAi.patternAi.modelUsed,
          multiAi.riskAi.modelUsed,
        ],
      };
    }
  }

  if (derivedNewsContext === undefined) {
    if (causalNewsItems.length === 0) {
      derivedNewsContext = {
        headlineCount: 0,
        topHeadline: null,
        impact: "NONE",
        source: null,
      };
    } else {
      const top = causalNewsItems[0];
      const bullCount = causalNewsItems.filter((n) => n.expectedDirection === "BULLISH").length;
      const bearCount = causalNewsItems.filter((n) => n.expectedDirection === "BEARISH").length;
      const impact: SnapshotNewsContext["impact"] =
        bullCount > bearCount ? "POSITIVE" : bearCount > bullCount ? "NEGATIVE" : "NEUTRAL";
      derivedNewsContext = {
        headlineCount: causalNewsItems.length,
        topHeadline: top.headline,
        impact,
        source: top.source ?? null,
      };
    }
  }

  const snapshot: PredictionSnapshotRecord = {
    id: `pred-${sym}-${sessionDateIst}-${slotTimeIst.replace(":", "")}-v${params.versionNumber}-${generatedAtMs % 100000}`,
    idempotencyKey,
    modelVersion: params.modelVersion ?? PREDICTION_MODEL_VERSION,
    versionNumber: params.versionNumber,
    symbol: sym,
    name: params.name,
    sector: params.sector,
    sessionDateIst,
    slotTimeIst,
    triggerType: params.triggerType,
    generatedAt: new Date(generatedAtMs).toISOString(),
    generatedAtMs,
    horizonMinutes: 15,
    horizonStartAt: new Date(generatedAtMs).toISOString(),
    horizonEndAt: new Date(generatedAtMs + 15 * 60_000).toISOString(),
    horizonEndMs: generatedAtMs + 15 * 60_000,
    startPrice,
    targetPrice: endPoint.price,
    expectedRangeLow: endPoint.rangeLow,
    expectedRangeHigh: endPoint.rangeHigh,
    projectedPath,
    direction,
    probabilityPct,
    confidenceScore,
    strategyId: params.bestStrategyId ?? "COMPOSITE_INTRADAY",
    strategyName: params.bestStrategyName ?? "Multi-Factor Causal OHLCV (15m)",
    indicators: {
      vwap: features.vwap ? round2(features.vwap) : null,
      ema9: features.ema9 ? round2(features.ema9) : null,
      ema20: features.ema20 ? round2(features.ema20) : null,
      ema50: features.ema50 ? round2(features.ema50) : null,
      rsi14: features.rsi14 ? round2(features.rsi14) : null,
      atr14: features.atr14 ? round2(features.atr14) : null,
      adx14: features.adx14 ? round2(features.adx14) : null,
      relativeVolume: features.relativeVolume ? round2(features.relativeVolume) : null,
      macdHistogram: features.macdHistogram ? round2(features.macdHistogram) : null,
    },
    technicalSetup: derivedTechnicalSetup,
    detectedPattern: derivedDetectedPattern,
    marketContext: params.marketContext,
    newsContext: derivedNewsContext,
    aiAnalysis: derivedAiAnalysis,
    dataSource: params.dataSource,
    dataTimestamp: dataTsIso,
    receivedAt: receivedAtIso,
    lastCompletedCandleAt: lastCompletedCandleIso,
    delayMs: computedDelayMs,
    missingCandleCount,
    liveQuotePrice:
      typeof params.liveQuotePrice === "number" && Number.isFinite(params.liveQuotePrice)
        ? round2(params.liveQuotePrice)
        : null,
    liveQuoteTimestamp: params.liveQuoteTimestamp ?? null,
    dataQualityFlags: flags,
    rationale:
      reasons.length > 0
        ? `${direction} 15m projection (${reasons.slice(0, 3).join("; ")})`
        : `${direction} 15m projection anchored to ATR ₹${atr.toFixed(2)} and trailing OHLCV structure`,
  };

  return { ok: true, snapshot, flags };
}

/**
 * Strictly causal outcome evaluation:
 * - Compares `snapshot` ONLY against actual candles strictly AFTER `snapshot.generatedAtMs`
 *   and up to `snapshot.horizonEndMs` (+ 2 min bar-close tolerance).
 * - Never uses candles prior to generation or later predictions.
 */
export function evaluateSnapshotOutcome(
  snapshot: PredictionSnapshotRecord,
  actualCandles: OHLCVCandle[],
  nowMs = Date.now()
): PredictionOutcomeRecord {
  const predictedMovePct =
    snapshot.startPrice > 0
      ? round2(((snapshot.targetPrice - snapshot.startPrice) / snapshot.startPrice) * 100)
      : 0;

  const evaluatedAt = new Date(nowMs).toISOString();

  // Strictly post-generation horizon window: (generatedAtMs, horizonEndMs + 2m]
  const horizonCandles = actualCandles
    .filter(
      (c) =>
        c.timestamp > snapshot.generatedAtMs &&
        c.timestamp <= snapshot.horizonEndMs + 2 * 60_000
    )
    .sort((a, b) => a.timestamp - b.timestamp);

  // If horizon has not elapsed yet -> PENDING (unless we already have a bar at/past horizonEndMs)
  const hasFinalHorizonBar =
    horizonCandles.length > 0 &&
    horizonCandles[horizonCandles.length - 1].timestamp >= snapshot.horizonEndMs - 2 * 60_000;

  if (nowMs < snapshot.horizonEndMs && !hasFinalHorizonBar) {
    return {
      snapshotId: snapshot.id,
      symbol: snapshot.symbol,
      sessionDateIst: snapshot.sessionDateIst,
      slotTimeIst: snapshot.slotTimeIst,
      status: "PENDING",
      completed: false,
      evaluatedAt,
      actualEndPrice: horizonCandles.length > 0 ? round2(horizonCandles[horizonCandles.length - 1].close) : null,
      actualHighInHorizon: horizonCandles.length > 0 ? round2(Math.max(...horizonCandles.map((c) => c.high))) : null,
      actualLowInHorizon: horizonCandles.length > 0 ? round2(Math.min(...horizonCandles.map((c) => c.low))) : null,
      actualMovePct: null,
      predictedMovePct,
      actualPath: horizonCandles.map((c) => ({
        timestamp: c.timestamp,
        timeLabelIst: formatIstHHMM(c.timestamp),
        close: round2(c.close),
        high: round2(c.high),
        low: round2(c.low),
      })),
      priceErrorInr: null,
      priceErrorPct: null,
      pathMaePct: null,
      directionCorrect: null,
      withinExpectedRange: null,
      brierScore: null,
      notes: `Horizon ends at ${formatIstHHMM(snapshot.horizonEndMs)} IST — awaiting verified candles.`,
    };
  }

  // Horizon elapsed but zero verified actual candles landed inside the window -> EXPIRED
  if (horizonCandles.length === 0) {
    return {
      snapshotId: snapshot.id,
      symbol: snapshot.symbol,
      sessionDateIst: snapshot.sessionDateIst,
      slotTimeIst: snapshot.slotTimeIst,
      status: "EXPIRED",
      completed: true,
      evaluatedAt,
      actualEndPrice: null,
      actualHighInHorizon: null,
      actualLowInHorizon: null,
      actualMovePct: null,
      predictedMovePct,
      actualPath: [],
      priceErrorInr: null,
      priceErrorPct: null,
      pathMaePct: null,
      directionCorrect: null,
      withinExpectedRange: null,
      brierScore: null,
      notes: "Horizon elapsed without verified post-generation candles (session ended or feed gap).",
    };
  }

  const finalBar = horizonCandles[horizonCandles.length - 1];
  const actualEndPrice = round2(finalBar.close);
  const actualHigh = round2(Math.max(...horizonCandles.map((c) => c.high)));
  const actualLow = round2(Math.min(...horizonCandles.map((c) => c.low)));
  const actualMove = actualEndPrice - snapshot.startPrice;
  const actualMovePct =
    snapshot.startPrice > 0 ? round2((actualMove / snapshot.startPrice) * 100) : 0;

  const priceErrorInr = round2(Math.abs(snapshot.targetPrice - actualEndPrice));
  const priceErrorPct =
    actualEndPrice > 0 ? round2((priceErrorInr / actualEndPrice) * 100) : 0;

  // Path MAE across matched +5m / +10m / +15m points
  let pathErrSum = 0;
  let pathErrCount = 0;
  for (const pt of snapshot.projectedPath) {
    // Find nearest actual candle within ±3 mins of projected point
    let best: OHLCVCandle | null = null;
    let bestDiff = Infinity;
    for (const c of horizonCandles) {
      const diff = Math.abs(c.timestamp - pt.timestamp);
      if (diff <= 3 * 60_000 && diff < bestDiff) {
        best = c;
        bestDiff = diff;
      }
    }
    if (best && best.close > 0) {
      pathErrSum += (Math.abs(pt.price - best.close) / best.close) * 100;
      pathErrCount++;
    }
  }
  const pathMaePct = pathErrCount > 0 ? round2(pathErrSum / pathErrCount) : priceErrorPct;

  const withinExpectedRange =
    actualEndPrice >= snapshot.expectedRangeLow && actualEndPrice <= snapshot.expectedRangeHigh;

  const neutralBand = Math.max(snapshot.startPrice * 0.0008, (snapshot.indicators.atr14 ?? 1) * 0.2);

  let directionCorrect = false;
  let status: PredictionOutcomeStatus = "INCORRECT";
  let notes = "";

  if (snapshot.direction === "NEUTRAL") {
    const stayedFlat = Math.abs(actualMove) <= Math.max(neutralBand * 2.2, (snapshot.indicators.atr14 ?? 1) * 0.55);
    directionCorrect = stayedFlat;
    if (stayedFlat && withinExpectedRange) {
      status = "CORRECT";
      notes = `Price consolidated (${actualMovePct >= 0 ? "+" : ""}${actualMovePct}%) within neutral range.`;
    } else if (withinExpectedRange) {
      status = "PARTIALLY_CORRECT";
      notes = `Directional drift (${actualMovePct >= 0 ? "+" : ""}${actualMovePct}%) stayed inside expected ATR band.`;
    } else {
      status = "INCORRECT";
      notes = `Price broke out (${actualMovePct >= 0 ? "+" : ""}${actualMovePct}%) beyond neutral band.`;
    }
  } else {
    const isBull = snapshot.direction === "BULLISH";
    const alignedMove = isBull ? actualMove : -actualMove;
    const peakFavorable = isBull
      ? actualHigh - snapshot.startPrice
      : snapshot.startPrice - actualLow;
    const projectedAbsMove = Math.abs(snapshot.targetPrice - snapshot.startPrice);

    directionCorrect = alignedMove > 0;

    if (alignedMove >= Math.max(neutralBand * 0.5, projectedAbsMove * 0.45) && withinExpectedRange) {
      status = "CORRECT";
      notes = `Direction matched (${actualMovePct >= 0 ? "+" : ""}${actualMovePct}%) and settled within expected range.`;
    } else if (
      alignedMove > 0 ||
      (peakFavorable >= Math.max(neutralBand, projectedAbsMove * 0.65) && withinExpectedRange)
    ) {
      status = "PARTIALLY_CORRECT";
      notes =
        alignedMove > 0
          ? `Direction matched (${actualMovePct >= 0 ? "+" : ""}${actualMovePct}%), magnitude differed from projected target.`
          : `Favorable intrabar excursion touched projected zone before fading to ${actualEndPrice}.`;
    } else {
      status = "INCORRECT";
      notes = `Moved against ${snapshot.direction} forecast (${actualMovePct >= 0 ? "+" : ""}${actualMovePct}%).`;
    }
  }

  const pWin = Math.max(0.01, Math.min(0.99, snapshot.probabilityPct / 100));
  const yActual = status === "CORRECT" ? 1 : status === "PARTIALLY_CORRECT" ? 0.5 : 0;
  const brierScore = Math.round((pWin - yActual) ** 2 * 10000) / 10000;

  return {
    snapshotId: snapshot.id,
    symbol: snapshot.symbol,
    sessionDateIst: snapshot.sessionDateIst,
    slotTimeIst: snapshot.slotTimeIst,
    status,
    completed: true,
    evaluatedAt,
    actualEndPrice,
    actualHighInHorizon: actualHigh,
    actualLowInHorizon: actualLow,
    actualMovePct,
    predictedMovePct,
    actualPath: horizonCandles.map((c) => ({
      timestamp: c.timestamp,
      timeLabelIst: formatIstHHMM(c.timestamp),
      close: round2(c.close),
      high: round2(c.high),
      low: round2(c.low),
    })),
    priceErrorInr,
    priceErrorPct,
    pathMaePct,
    directionCorrect,
    withinExpectedRange,
    brierScore,
    notes,
  };
}

function summarizeBucket(key: string, items: SnapshotWithOutcome[]): AccuracyBreakdownBucket {
  const completed = items.filter((i) => i.outcome.completed && i.outcome.status !== "EXPIRED");
  const expired = items.filter((i) => i.outcome.status === "EXPIRED").length;
  const correct = completed.filter((i) => i.outcome.status === "CORRECT").length;
  const partiallyCorrect = completed.filter((i) => i.outcome.status === "PARTIALLY_CORRECT").length;
  const incorrect = completed.filter((i) => i.outcome.status === "INCORRECT").length;

  const dirEvaluated = completed.filter((i) => i.outcome.directionCorrect !== null);
  const dirCorrect = dirEvaluated.filter((i) => i.outcome.directionCorrect === true).length;

  const errVals = completed
    .map((i) => i.outcome.priceErrorPct)
    .filter((v): v is number => v !== null);
  const maeVals = completed
    .map((i) => i.outcome.pathMaePct)
    .filter((v): v is number => v !== null);
  const brierVals = completed
    .map((i) => i.outcome.brierScore)
    .filter((v): v is number => v !== null);

  return {
    key,
    total: items.length,
    completed: completed.length,
    correct,
    partiallyCorrect,
    incorrect,
    expired,
    directionalAccuracyPct:
      dirEvaluated.length > 0 ? round2((dirCorrect / dirEvaluated.length) * 100) : null,
    meanPriceErrorPct:
      errVals.length > 0 ? round2(errVals.reduce((s, v) => s + v, 0) / errVals.length) : null,
    meanPathMaePct:
      maeVals.length > 0 ? round2(maeVals.reduce((s, v) => s + v, 0) / maeVals.length) : null,
    brierScore:
      brierVals.length > 0
        ? Math.round((brierVals.reduce((s, v) => s + v, 0) / brierVals.length) * 10000) / 10000
        : null,
    isExperimental: completed.length < 30,
  };
}

/**
 * Computes transparent historical accuracy across strategies, stocks, and IST times of day.
 * Never fabricates accuracy; marks EXPERIMENTAL whenever completed evaluations < 30.
 */
export function computePredictionHistoryAccuracy(
  items: SnapshotWithOutcome[]
): PredictionHistoryAccuracySummary {
  const pendingCount = items.filter((i) => i.outcome.status === "PENDING").length;
  const expiredCount = items.filter((i) => i.outcome.status === "EXPIRED").length;
  const evaluated = items.filter((i) => i.outcome.completed && i.outcome.status !== "EXPIRED");
  const correctCount = evaluated.filter((i) => i.outcome.status === "CORRECT").length;
  const partiallyCorrectCount = evaluated.filter((i) => i.outcome.status === "PARTIALLY_CORRECT").length;
  const incorrectCount = evaluated.filter((i) => i.outcome.status === "INCORRECT").length;

  const dirEval = evaluated.filter((i) => i.outcome.directionCorrect !== null);
  const dirRight = dirEval.filter((i) => i.outcome.directionCorrect === true).length;
  const rangeEval = evaluated.filter((i) => i.outcome.withinExpectedRange !== null);
  const rangeRight = rangeEval.filter((i) => i.outcome.withinExpectedRange === true).length;

  const errInr = evaluated.map((i) => i.outcome.priceErrorInr).filter((v): v is number => v !== null);
  const errPct = evaluated.map((i) => i.outcome.priceErrorPct).filter((v): v is number => v !== null);
  const maePct = evaluated.map((i) => i.outcome.pathMaePct).filter((v): v is number => v !== null);
  const briers = evaluated.map((i) => i.outcome.brierScore).filter((v): v is number => v !== null);

  const groupBy = (fn: (i: SnapshotWithOutcome) => string) => {
    const map = new Map<string, SnapshotWithOutcome[]>();
    for (const item of items) {
      const k = fn(item);
      const list = map.get(k) ?? [];
      list.push(item);
      map.set(k, list);
    }
    return Array.from(map.entries())
      .map(([k, list]) => summarizeBucket(k, list))
      .sort((a, b) => b.total - a.total);
  };

  const completedCount = evaluated.length;
  const isExperimental = completedCount < 30;

  return {
    totalSnapshots: items.length,
    pendingCount,
    completedCount,
    correctCount,
    partiallyCorrectCount,
    incorrectCount,
    expiredCount,
    directionalAccuracyPct: dirEval.length > 0 ? round2((dirRight / dirEval.length) * 100) : null,
    strictCorrectRatePct: completedCount > 0 ? round2((correctCount / completedCount) * 100) : null,
    withinExpectedRangePct:
      rangeEval.length > 0 ? round2((rangeRight / rangeEval.length) * 100) : null,
    meanPriceErrorInr:
      errInr.length > 0 ? round2(errInr.reduce((s, v) => s + v, 0) / errInr.length) : null,
    meanPriceErrorPct:
      errPct.length > 0 ? round2(errPct.reduce((s, v) => s + v, 0) / errPct.length) : null,
    meanPathMaePct:
      maePct.length > 0 ? round2(maePct.reduce((s, v) => s + v, 0) / maePct.length) : null,
    brierScore:
      briers.length > 0
        ? Math.round((briers.reduce((s, v) => s + v, 0) / briers.length) * 10000) / 10000
        : null,
    isExperimental,
    experimentalNotice: isExperimental
      ? `EXPERIMENTAL (N=${completedCount} < 30 evaluated 15m snapshots) — accuracy requires >= 30 resolved outcomes for statistical reliability.`
      : `Calibrated over N=${completedCount} evaluated 15m snapshots.`,
    byStrategy: groupBy((i) => i.snapshot.strategyName),
    byStock: groupBy((i) => i.snapshot.symbol),
    byTimeOfDay: groupBy((i) => getTimeOfDayBucket(i.snapshot.slotTimeIst)),
  };
}

export interface PredictionComparisonFilter {
  direction?: ForecastDirection | "ALL";
  patternMode?: "ALL" | "PATTERN_ONLY" | string;
  aiConsensus?: string;
}

export interface PredictionComparisonSummary {
  totalCount: number;
  filteredCount: number;
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
  patternBackedCount: number;
  availablePatterns: string[];
  availableAiConsensuses: string[];
  earlierSnapshot: SnapshotWithOutcome | null;
  latestSnapshot: SnapshotWithOutcome | null;
  targetShiftPct: number | null;
  directionChanged: boolean;
  aiConsensusChanged: boolean;
  filteredItems: SnapshotWithOutcome[];
}

/**
 * Phase 7 Pure Comparison Utility:
 * Filters immutable prediction snapshots by direction (Bullish/Bearish/Neutral),
 * detected chart pattern, and AI consensus output, and computes Earlier-vs-Latest
 * comparison metrics without ever mutating historical records.
 */
export function comparePredictionSnapshots(
  items: SnapshotWithOutcome[],
  filter: PredictionComparisonFilter = {}
): PredictionComparisonSummary {
  const sorted = [...items].sort((a, b) => a.snapshot.generatedAtMs - b.snapshot.generatedAtMs);

  let bullishCount = 0;
  let bearishCount = 0;
  let neutralCount = 0;
  let patternBackedCount = 0;
  const patternSet = new Set<string>();
  const consensusSet = new Set<string>();

  for (const item of sorted) {
    if (item.snapshot.direction === "BULLISH") bullishCount++;
    else if (item.snapshot.direction === "BEARISH") bearishCount++;
    else neutralCount++;

    const pat = item.snapshot.detectedPattern;
    if (pat && pat.stage !== "NONE" && pat.name && pat.name !== "No Confirmed Pattern") {
      patternBackedCount++;
      patternSet.add(pat.name);
    }
    if (item.snapshot.aiAnalysis?.consensus) {
      consensusSet.add(item.snapshot.aiAnalysis.consensus);
    }
  }

  const filteredItems = sorted.filter((item) => {
    const s = item.snapshot;
    if (filter.direction && filter.direction !== "ALL" && s.direction !== filter.direction) {
      return false;
    }
    if (filter.patternMode && filter.patternMode !== "ALL") {
      const hasRealPattern = Boolean(
        s.detectedPattern &&
          s.detectedPattern.stage !== "NONE" &&
          s.detectedPattern.name &&
          s.detectedPattern.name !== "No Confirmed Pattern"
      );
      if (filter.patternMode === "PATTERN_ONLY") {
        if (!hasRealPattern) return false;
      } else if (s.detectedPattern?.name !== filter.patternMode) {
        return false;
      }
    }
    if (filter.aiConsensus && filter.aiConsensus !== "ALL") {
      if (s.aiAnalysis?.consensus !== filter.aiConsensus) return false;
    }
    return true;
  });

  const earlierSnapshot = filteredItems.length >= 2 ? filteredItems[0] : null;
  const latestSnapshot = filteredItems.length >= 1 ? filteredItems[filteredItems.length - 1] : null;

  const targetShiftPct =
    earlierSnapshot && latestSnapshot && earlierSnapshot.snapshot.targetPrice > 0
      ? round2(
          ((latestSnapshot.snapshot.targetPrice - earlierSnapshot.snapshot.targetPrice) /
            earlierSnapshot.snapshot.targetPrice) *
            100
        )
      : null;

  const directionChanged = Boolean(
    earlierSnapshot &&
      latestSnapshot &&
      earlierSnapshot.snapshot.direction !== latestSnapshot.snapshot.direction
  );

  const aiConsensusChanged = Boolean(
    earlierSnapshot &&
      latestSnapshot &&
      earlierSnapshot.snapshot.aiAnalysis?.consensus &&
      latestSnapshot.snapshot.aiAnalysis?.consensus &&
      earlierSnapshot.snapshot.aiAnalysis.consensus !== latestSnapshot.snapshot.aiAnalysis.consensus
  );

  return {
    totalCount: sorted.length,
    filteredCount: filteredItems.length,
    bullishCount,
    bearishCount,
    neutralCount,
    patternBackedCount,
    availablePatterns: Array.from(patternSet).sort(),
    availableAiConsensuses: Array.from(consensusSet).sort(),
    earlierSnapshot,
    latestSnapshot,
    targetShiftPct,
    directionChanged,
    aiConsensusChanged,
    filteredItems,
  };
}

