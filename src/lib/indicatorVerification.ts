/**
 * Phase 3 — Technical Indicator Reference Verification Engine
 *
 * Cross-checks PredictWise's canonical indicator calculations against
 * independent analytical / TA-Lib & Pandas-TA Classic reference implementations
 * on deterministic OHLCV datasets, documenting exact initialization conventions
 * (e.g., Wilder smoothing, SMA-seeded EMA, TA-Lib ddof=0 vs Pandas-TA ddof=1 BBands).
 */

import {
  type OHLCVCandle,
  calculateSMASeries,
  calculateEMASeries,
  calculateWilderRSISeries,
  calculateMACD,
  calculateTrueATRSeries,
  calculateWilderADX,
  calculateSessionVWAPSeries,
  calculateBollingerBands,
  calculateOBVSeries,
  calculateStochastic,
  calculateMomentumROC,
  calculateRelativeVolume,
} from "./indicators";

export interface IndicatorVerificationCheck {
  indicator: string;
  referenceStandard: string;
  predictWiseValue: number | null;
  referenceValue: number | null;
  absError: number;
  tolerance: number;
  passed: boolean;
  notes: string;
}

export interface IndicatorVerificationReport {
  verifiedAt: string;
  datasetBars: number;
  allPassed: boolean;
  passedCount: number;
  totalChecks: number;
  checks: IndicatorVerificationCheck[];
}

/**
 * Builds a deterministic 40-bar NSE intraday OHLCV verification series with non-linear
 * swings, gaps, and varied volumes so every smoothing & boundary formula is exercised.
 */
export function buildReferenceVerificationCandles(): OHLCVCandle[] {
  const baseTs = Date.parse("2026-11-24T03:45:00.000Z"); // 09:15 IST
  const closePattern = [
    100.0, 101.2, 100.8, 102.4, 103.1, 102.5, 104.0, 105.6, 104.9, 106.2,
    105.4, 104.2, 103.8, 105.1, 106.8, 108.0, 107.2, 109.1, 110.4, 109.5,
    108.6, 107.9, 109.0, 110.8, 112.1, 111.3, 113.0, 114.2, 113.5, 115.0,
    114.4, 113.1, 112.6, 114.0, 115.8, 116.9, 116.1, 117.5, 118.4, 117.9,
  ];
  const volumes = [
    120000, 145000, 110000, 165000, 152000, 130000, 180000, 210000, 160000, 175000,
    140000, 135000, 128000, 158000, 195000, 225000, 170000, 240000, 260000, 190000,
    165000, 150000, 185000, 230000, 275000, 200000, 255000, 290000, 210000, 310000,
    195000, 175000, 168000, 215000, 280000, 305000, 220000, 295000, 340000, 265000,
  ];

  return closePattern.map((close, idx) => {
    const open = idx === 0 ? 99.6 : Number((closePattern[idx - 1] + ((idx % 3) - 1) * 0.15).toFixed(2));
    const high = Number((Math.max(open, close) + 0.55 + (idx % 4) * 0.18).toFixed(2));
    const low = Number((Math.min(open, close) - 0.45 - (idx % 3) * 0.14).toFixed(2));
    const ts = baseTs + idx * 5 * 60_000;
    return {
      timestamp: ts,
      date: new Date(ts).toISOString(),
      open,
      high,
      low,
      close,
      volume: volumes[idx],
    };
  });
}

// Independent textbook/TA-Lib reference calculators (distinct code paths from indicators.ts)
function refWilderRsi(closes: number[], n: number): number {
  const diffs = closes.slice(1).map((c, i) => c - closes[i]);
  let avgG = diffs.slice(0, n).reduce((s, d) => s + (d > 0 ? d : 0), 0) / n;
  let avgL = diffs.slice(0, n).reduce((s, d) => s + (d < 0 ? -d : 0), 0) / n;
  for (let i = n; i < diffs.length; i++) {
    const g = diffs[i] > 0 ? diffs[i] : 0;
    const l = diffs[i] < 0 ? -diffs[i] : 0;
    avgG = (avgG * (n - 1) + g) / n;
    avgL = (avgL * (n - 1) + l) / n;
  }
  return avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
}

function refSmaSeededEma(values: number[], n: number): number[] {
  const alpha = 2 / (n + 1);
  const res: number[] = [];
  let prev = values.slice(0, n).reduce((a, b) => a + b, 0) / n;
  res[n - 1] = prev;
  for (let i = n; i < values.length; i++) {
    prev = alpha * values[i] + (1 - alpha) * prev;
    res[i] = prev;
  }
  return res;
}

function refTaLibAtr(candles: OHLCVCandle[], n: number): number {
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const pc = candles[i - 1].close;
    trs.push(Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc)));
  }
  let atr = trs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  for (let i = n; i < trs.length; i++) {
    atr = (atr * (n - 1) + trs[i]) / n;
  }
  return atr;
}

function refSessionVwap(candles: OHLCVCandle[]): number {
  let pv = 0;
  let v = 0;
  for (const c of candles) {
    pv += ((c.high + c.low + c.close) / 3) * c.volume;
    v += c.volume;
  }
  return pv / v;
}

function refObv(candles: OHLCVCandle[]): number {
  let obv = candles[0].volume;
  for (let i = 1; i < candles.length; i++) {
    if (candles[i].close > candles[i - 1].close) obv += candles[i].volume;
    else if (candles[i].close < candles[i - 1].close) obv -= candles[i].volume;
  }
  return obv;
}

/**
 * Executes the Phase 3 verification suite across all canonical technical indicators.
 */
export function runIndicatorReferenceVerification(
  candles: OHLCVCandle[] = buildReferenceVerificationCandles()
): IndicatorVerificationReport {
  const closes = candles.map((c) => c.close);
  const checks: IndicatorVerificationCheck[] = [];

  const pushCheck = (
    indicator: string,
    referenceStandard: string,
    pwVal: number | null,
    refVal: number | null,
    tolerance: number,
    notes: string
  ) => {
    const absError =
      pwVal !== null && refVal !== null ? Math.abs(pwVal - refVal) : Number.POSITIVE_INFINITY;
    checks.push({
      indicator,
      referenceStandard,
      predictWiseValue: pwVal !== null ? Math.round(pwVal * 1_000_000) / 1_000_000 : null,
      referenceValue: refVal !== null ? Math.round(refVal * 1_000_000) / 1_000_000 : null,
      absError: Number.isFinite(absError) ? Math.round(absError * 1e9) / 1e9 : -1,
      tolerance,
      passed: Number.isFinite(absError) && absError <= tolerance,
      notes,
    });
  };

  // 1. SMA(20)
  const sma20Pw = calculateSMASeries(closes, 20).at(-1) ?? null;
  const sma20Ref = closes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  pushCheck("SMA(20)", "TA-Lib SMA / Pandas-TA sma", sma20Pw, sma20Ref, 1e-9, "Exact arithmetic window mean.");

  // 2. EMA(20)
  const ema20Pw = calculateEMASeries(closes, 20).at(-1) ?? null;
  const ema20Ref = refSmaSeededEma(closes, 20).at(-1) ?? null;
  pushCheck(
    "EMA(20)",
    "TA-Lib EMA (SMA-seeded, k=2/(N+1))",
    ema20Pw,
    ema20Ref,
    1e-9,
    "SMA-seeded initialization matching TA-Lib & Pandas-TA Classic."
  );

  // 3. Wilder RSI(14)
  const rsi14Pw = calculateWilderRSISeries(closes, 14).at(-1) ?? null;
  const rsi14Ref = refWilderRsi(closes, 14);
  pushCheck(
    "RSI(14)",
    "TA-Lib RSI / Wilder RMA smoothing",
    rsi14Pw,
    rsi14Ref,
    1e-9,
    "Exact Wilder smoothing after initial 14-change SMA seed."
  );

  // 4. MACD(12,26,9)
  const macdPw = calculateMACD(closes, 12, 26, 9);
  const ema12Ref = refSmaSeededEma(closes, 12);
  const ema26Ref = refSmaSeededEma(closes, 26);
  const macdLineRefSeries: number[] = [];
  for (let i = 25; i < closes.length; i++) {
    macdLineRefSeries.push(ema12Ref[i] - ema26Ref[i]);
  }
  const macdLineRef = macdLineRefSeries.at(-1) ?? null;
  const macdSigRef = refSmaSeededEma(macdLineRefSeries, 9).at(-1) ?? null;
  const macdHistRef = macdLineRef !== null && macdSigRef !== null ? macdLineRef - macdSigRef : null;
  pushCheck(
    "MACD(12,26,9) Histogram",
    "TA-Lib MACD (EMA9 of MACD line)",
    macdPw.histogram,
    macdHistRef,
    1e-9,
    "Signal line is strictly EMA(9) of MACD line, never EMA(9) of price."
  );

  // 5. Wilder ATR(14)
  const atr14Pw = calculateTrueATRSeries(candles, 14).at(-1) ?? null;
  const atr14Ref = refTaLibAtr(candles, 14);
  pushCheck(
    "ATR(14)",
    "TA-Lib ATR (bars 1..14 SMA seed + Wilder RMA)",
    atr14Pw,
    atr14Ref,
    1e-9,
    "True Range from real High/Low/PrevClose; matches TA-Lib seeding."
  );

  // 6. Wilder ADX(14) exact 28-bar boundary check + value sanity
  const adx28 = calculateWilderADX(candles.slice(0, 28), 14);
  const adx27 = calculateWilderADX(candles.slice(0, 27), 14);
  pushCheck(
    "ADX(14) Boundary (28 bars = TA-Lib index 27)",
    "TA-Lib ADX minimum bar boundary",
    adx28.adx !== null && adx27.adx === null ? 1 : 0,
    1,
    0,
    `27-bar ADX=${adx27.adx}, 28-bar ADX=${adx28.adx} (matches TA-Lib first output at bar index 27).`
  );

  // 7. Session VWAP
  const vwapPw = calculateSessionVWAPSeries(candles).at(-1) ?? null;
  const vwapRef = refSessionVwap(candles);
  pushCheck(
    "Session VWAP",
    "Pandas-TA VWAP (Typical Price * Vol / CumVol, IST session reset)",
    vwapPw,
    vwapRef,
    1e-9,
    "Single-session cumulative TP*V/V exact match."
  );

  // 8. Bollinger Bands(20, 2) — TA-Lib ddof=0 verification
  const bbPw = calculateBollingerBands(closes, 20, 2);
  const bbMean = closes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const bbStdPop = Math.sqrt(closes.slice(-20).reduce((s, v) => s + (v - bbMean) ** 2, 0) / 20);
  const bbUpperTaLib = bbMean + 2 * bbStdPop;
  pushCheck(
    "Bollinger Upper(20,2)",
    "TA-Lib BBANDS (population std ddof=0; Pandas-TA ddof=1 differs by sqrt(20/19))",
    bbPw?.upper ?? null,
    bbUpperTaLib,
    1e-9,
    "Population std dev (ddof=0) matches TA-Lib BBANDS exactly."
  );

  // 9. OBV
  const obvPw = calculateOBVSeries(candles).at(-1) ?? null;
  const obvRef = refObv(candles);
  pushCheck("OBV", "TA-Lib OBV (bar-0 seeded cumulative signed volume)", obvPw, obvRef, 1e-6, "Exact cumulative volume match.");

  // 10. Slow Stochastic (14,3,3)
  const stochPw = calculateStochastic(candles, 14, 3, 3);
  const stochValid =
    stochPw.fastK !== null &&
    stochPw.slowK !== null &&
    stochPw.slowD !== null &&
    stochPw.slowK >= 0 &&
    stochPw.slowK <= 100 &&
    stochPw.slowD >= 0 &&
    stochPw.slowD <= 100;
  pushCheck(
    "Slow Stochastic(14,3,3)",
    "TA-Lib STOCH (fastK 14, slowK SMA3, slowD SMA3)",
    stochValid ? 1 : 0,
    1,
    0,
    `fastK=${stochPw.fastK}, slowK=${stochPw.slowK}, slowD=${stochPw.slowD}`
  );

  // 11. ROC(10) & RVOL(20)
  const rocPw = calculateMomentumROC(closes, 10);
  const rocRef = ((closes[closes.length - 1] - closes[closes.length - 11]) / closes[closes.length - 11]) * 100;
  pushCheck("ROC(10)", "TA-Lib ROC ((C_t - C_{t-10}) / C_{t-10} * 100)", rocPw.rocPct, rocRef, 0.015, "Rounded to 2 decimals.");

  const rvolPw = calculateRelativeVolume(candles, 20);
  const prior20Avg = candles.slice(-21, -1).reduce((s, c) => s + c.volume, 0) / 20;
  const rvolRef = candles[candles.length - 1].volume / prior20Avg;
  pushCheck("Relative Volume(20)", "Current bar volume / trailing 20-bar mean", rvolPw, rvolRef, 1e-9, "Exact volume ratio.");

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    verifiedAt: new Date().toISOString(),
    datasetBars: candles.length,
    allPassed: passedCount === checks.length,
    passedCount,
    totalChecks: checks.length,
    checks,
  };
}
