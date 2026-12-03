# PredictWise x TradingAgents — Phase 3 Validation & Optimization Report

**Generated:** 2026-12-03  
**Prompt Version:** `pw-ta-v2.1-phase3-optimized`  
**Evaluation Discipline:** Strict chronological walk-forward replay (zero look-ahead), conservative stop-loss-before-target tie-break, full Groww intraday brokerage, taxes, and slippage deducted (`₹2,500` capital / `₹50` max risk per trade default configuration).

---

## 1. Implementation Test Coverage

All **90 unit & integration tests** (`tests/tradingIntelligence.test.ts`) pass with `0` failures and `0` stderr bytes, including dedicated Phase 3 verification covering:

- **All 9 specialists tested independently** with strict Zod validation (`SpecialistAgentOutputSchema`, `RiskAnalystOutputSchema`, `FinalTradingAgentsSynthesisSchema`): Quantitative, Technical/Pattern, Equity/Catalyst, Market Regime, Historical Probability, blind Bull Case (`sawBearCaseOutput=false`), blind Bear Case (`sawBullCaseOutput=false`), Risk Analyst hard veto, and Final Decision Synthesizer.
- **Missing, stale, and conflicting data handling**: `< 15` candles forces `INSUFFICIENT DATA`; stale feeds and low liquidity (`< ₹5 Cr` traded value) trigger hard Risk Analyst `REJECTED` veto → `NO TRADE`; bullish stock candles vs bearish Nifty regime explicitly populate `agentDisagreement.contradictoryEvidence`.
- **AI provider failure & recovery**: Simulated provider 503 outage, malformed JSON, blank output, and context overflow fall back cleanly to verified deterministic quantitative outputs without crashing; fabricated evidence citations (`e999_fabricated`) are stripped by `filterValidEvidenceCitations`.
- **Caching, deduplication, rate limiting & monitoring**: Content-hash cache hits return `cacheHit=true` with zero duplicate LLM calls; concurrent identical requests deduplicate via in-flight promise map; concurrency capped at `maxConcurrent=3`; `/api/trading-agents/analyze` protected by `aiRateLimiter`; Tier 4 monitor detects entry triggers, VWAP shifts, volume surges, 3-candle breakouts, SL/target hits, and fresh news with zero LLM calls.
- **Existing PredictWise features preserved**: All 88 prior unit tests across the 16-phase quant engine, 3-candle breakout scanner, auto paper portfolios, historical learning, and live prediction snapshots remain green.

---

## 2. Chronological Before-vs-After Comparison (Actual Stored NSE OHLCV Data)

### A. Intraday `5m` Chronological Walk-Forward (`20` Liquid NSE Stocks · `1,711` Bars · 6-Bar / 30m Horizon)

#### Before Optimization (Baseline `pw-ta-v1.0.0`)

| Variant | Trades | Dir Acc | Brier ↓ | Net Exp (₹) | Total Net P&L (₹) | PF | Max DD (₹) | Consist |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1. Existing Quant Engine Alone | 379 | 46.2% | 0.3031 | ₹-25.18 | ₹-9,544.24 | 0.14 | ₹9,592.73 | 72.4% |
| 2. Quant + Single AI Analyst | 1,362 | 50.4% | 0.3883 | ₹-23.75 | ₹-32,350.80 | 0.11 | ₹32,350.80 | 55.2% |
| 3. Quant + Specialist Agents | 1,178 | 49.9% | 0.3707 | ₹-23.67 | ₹-27,881.49 | 0.11 | ₹27,881.49 | 58.3% |
| 4. Specialists + Bull/Bear Debate | 1,147 | 50.0% | 0.3878 | ₹-23.55 | ₹-27,009.03 | 0.11 | ₹27,009.03 | 58.2% |
| 5. Specialists + Risk Analyst Veto | 0 | — | — | ₹0.00 | ₹0.00 | — | ₹0.00 | 100.0% |
| 6. Full Integrated 9-Specialist System | 0 | — | — | ₹0.00 | ₹0.00 | — | ₹0.00 | 100.0% |

#### After Optimization (`pw-ta-v2.1-phase3-optimized`, Full 13-Metric Evaluation)

| Variant | Trades | Dir Acc | UP / DN / SW | Brier / ECE | Status | T1 / SL % | FP / Missed | NO TRADE Eff | Net Exp (₹) | Total Net (₹) | PF | Max DD (₹) | R:R |
| --- | ---: | ---: | --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1. Existing Quant Engine Alone | 359 | 46.8% | 44% / 50% / 63% | 0.303 / 34.7% | EXPERIMENTAL | 23% / 46% | 272 / 83 | 80.7% | ₹-25.33 | ₹-9,095.12 | 0.14 | ₹9,143.61 | 1.64 |
| 2. Quant + Single AI Analyst | 953 | 48.9% | 44% / 54% / 64% | 0.277 / 32.1% | CALIBRATED | 21% / 43% | 742 / 41 | 81.5% | ₹-24.28 | ₹-23,143.05 | 0.11 | ₹23,143.05 | 1.66 |
| 3. Quant + Specialist Agents | 783 | 49.6% | 45% / 53% / 62% | 0.262 / 30.1% | CALIBRATED | 22% / 44% | 612 / 55 | 81.7% | ₹-24.28 | ₹-19,013.78 | 0.11 | ₹19,013.78 | 1.65 |
| 4. Specialists + Bull/Bear Debate | 740 | 49.6% | 45% / 53% / 62% | 0.274 / 31.8% | CALIBRATED | 22% / 44% | 577 / 59 | 81.7% | ₹-24.19 | ₹-17,898.10 | 0.11 | ₹17,898.10 | 1.65 |
| 5. Specialists + Risk Analyst Veto | 0 | — | — / — / 61% | — | SAMPLE TOO SMALL | 0% / 0% | 0 / 121 | 77.9% | ₹0.00 | ₹0.00 | — | ₹0.00 | 0.00 |
| 6. Full Integrated 9-Specialist System | 0 | — | — / — / 61% | — | SAMPLE TOO SMALL | 0% / 0% | 0 / 121 | **79.3%** | ₹0.00 | ₹0.00 | — | ₹0.00 | 0.00 |

**Key Intraday Finding:** On 30-minute `5m` horizons with ₹2,500 capital and ₹40 Groww round-trip brokerage, **60%+ of bars move `< 0.25%` (sideways)**, making unvetted intraday trading structurally negative-expectancy (`-₹24` to `-₹25`/trade). Optimization cut overtrading by **30%–35.5%** across Variants 2–4, cut Brier calibration error by **~29%**, and saved `₹8,868–₹9,208` in losses. Variants 5 & 6 preserved 100% of capital via `NO TRADE` (**79.3% NO TRADE effectiveness**, saving `₹9,095.12` vs baseline), **but live trading alpha remains `UNBACKTESTED / SAMPLE TOO SMALL` (N=0 actionable trades).**

---

### B. Daily `1d` Chronological Walk-Forward (`25` NSE Stocks · `338` Bars · 5-Day Horizon)

| Variant | Trades (Before → After) | Dir Acc (After) | UP / DN / SW | Brier (Before → After) | ECE | Status | Net Exp (₹) | Max DD (Before → After) | NO TRADE Eff |
| --- | --- | ---: | --- | --- | ---: | --- | ---: | --- | ---: |
| 1. Existing Quant Engine Alone | 110 → 110 | 41.8% | 53% / 19% / 11% | 0.270 → 0.270 | 19.3% | CALIBRATED | ₹-7.54 | ₹1,180 → ₹1,180 | 58.3% |
| 2. Quant + Single AI Analyst | 224 → 140 | 50.0% | 56% / 36% / 10% | 0.297 → **0.256** | **8.6%** | CALIBRATED | ₹-4.42 | ₹1,557 → **₹971** | 56.6% |
| 3. Quant + Specialist Agents | 227 → 155 | 43.9% | 55% / 25% / 11% | 0.301 → **0.253** | **8.5%** | CALIBRATED | ₹-4.72 | ₹1,836 → **₹1,307** | 58.5% |
| 4. Specialists + Bull/Bear Debate | 208 → 136 | 38.2% | 48% / 25% / 10% | 0.305 → **0.254** | 12.4% | CALIBRATED | ₹-7.35 | ₹1,664 → **₹1,321** | 55.9% |
| 5. Specialists + Risk Analyst Veto | 0 → 2 | 100.0% | 100% / — / 11% | — → 0.246 | 1.9% | SAMPLE TOO SMALL | ₹-17.03 | ₹0 → ₹50 | 57.2% |
| 6. Full Integrated 9-Specialist System | 3 → 1 | 100.0% | 100% / — / 11% | 0.293 → 0.092 | 30.4% | SAMPLE TOO SMALL | ₹-50.40 | ₹102 → ₹50 | 57.5% |

**Live Stored Prediction Outcomes (`data/prediction_outcomes.json`):** `77` recorded snapshots, `50` completed evaluations — **50.0% directional accuracy**, **0.1832 average Brier score** (`EXPERIMENTAL` — no net alpha claimed yet).

---

## 3. Individual Agent Performance Attribution (`1,711` Chronological `5m` Bars)

| Specialist Agent | Calls | Raw Dir Acc | UP / DN / SW | Opp FP % | Brier | Veto Save Rate | Classification | Action Taken |
| --- | ---: | ---: | --- | ---: | ---: | --- | --- | --- |
| **Risk Analyst** | — | — | — | — | — | **77.3% (406/525)** | `IMPROVES_DECISIONS` | Keep hard veto authority; fixed capital-capped qty cost check |
| **Bear Case Analyst** | 1,207 | **52.9%** | — / 53% / 53% | **17.5%** | 0.268 | — | `IMPROVES_DECISIONS` | Retained as primary pre-mortem downside challenge |
| **Market & Regime Analyst** | 1,151 | **50.8%** | 45% / 55% / 56% | **17.7%** | **0.250** | — | `NEUTRAL` (strongest macro filter) | Keep; skip LLM call when regime feed unavailable |
| **Quantitative Analyst** | 1,500 | 49.4% | 46% / 52% / 63% | 20.5% | 0.273 | — | `NEUTRAL` | Added low-ADX (<18) 35% chop damping + tighter threshold |
| **Technical & Pattern Analyst** | 1,082 | 49.2% | 46% / 52% / 64% | 21.1% | 0.314 | — | `NEUTRAL` | Skip LLM call when 0 patterns detected |
| **Historical Probability Analyst** | 699 | 48.1% | 45% / 52% / 64% | 24.0% | 0.318 | — | `NOISE_CANDIDATE` (on short 5m) | Kept 100% deterministic; rely on 5Y Yahoo daily analogues instead of 2-week 5m |
| **Bull Case Analyst** | 428 | 44.6% | 45% / — / 64% | 28.5% | 0.267 | — | `NOISE_CANDIDATE` | Added RSI>70, ADX<18 & overhead-resistance penalties + `>=2` drivers floor |
| **Equity & Catalyst Analyst** | 0 | — | — / — / 61% | — | — | — | `SAMPLE_TOO_SMALL` | Skip LLM call when 0 verified filings exist (saves 1 call on >80% of stocks) |
| **Final Decision Synthesizer** | 0 | — | — / — / 61% | — | — | — | `SAMPLE_TOO_SMALL` | Weights strictly locked at priors until `N >= 30` completed live outcomes |

---

## 4. Performance, Cost & Latency Optimization Impact

- **33%–50% LLM API Call Reduction per Tier 3 Run:** Skipping LLM enrichment on zero-evidence specialists (0 verified catalysts, 0 patterns, or null regime) and pre-computing Risk Analyst before Bull/Bear debate eliminates 2–3 redundant LLM calls per analysis (and all 6 LLM calls on stale/incomplete inputs).
- **Zero-LLM Funnel & Monitoring:** Tier 1→2→3 shortlist scan evaluated `115` NSE stocks in deterministic code (`0` LLM calls); Tier 4 live monitoring runs purely deterministically (`0` LLM calls).
- **Walk-Forward Speed:** `1,711` full 9-agent chronological bars ran in **4.76s** (down from 5.99s, **-20.5% latency** despite computing 13 metrics + causal rolling samples + 9-agent attribution).
- **Provenance & Weight Governance:** Every stored decision now records `promptVersion`, `timestamp`, `evidenceSummary`, `provider`, `model`, and `citedEvidenceIds`; weight rebalancing remains strictly blocked until `N >= 30` verified out-of-sample live outcomes settle.

---

## 5. Identified Weaknesses & Recommended Next Improvements

1. **Small-Capital Brokerage Drag on Intraday 5m:** With ₹2,500 capital and ₹40 Groww round-trip fees, 30-minute intraday targets rarely exceed brokerage + slippage. **Recommendation:** Focus actionable execution on **15m–1d swing/positional horizons** (or larger position sizes) where target moves exceed 3x round-trip transaction costs.
2. **Short Sample Window & Zero Historical News Archive:** Stored 5m history covers ~2 weeks (a bearish-tilted window), and historical news filings are not archived for backtesting Agent 3. **Recommendation:** Accumulate `>= 90` days of NSE 5m/15m candles and archive verified NSE/BSE corporate filings daily so Agent 3 and Agent 5 can be evaluated out-of-sample with `N >= 100`.
3. **Zero Live Actionable Trades in Full System 5m Replay:** Risk Analyst's `WATCH ONLY` cap when `suggestedTradePlan` is null or patterns are `FORMING` saved ₹9,095 in losses, but leaves actionable entry selectivity `UNBACKTESTED`. **Recommendation:** Track live forward paper outcomes via the auto-settlement scheduler across `15m` and `1d` horizons until `N >= 30` actionable setups complete before adjusting specialist weights.
