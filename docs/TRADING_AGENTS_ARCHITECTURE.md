# PredictWise — TradingAgents-Inspired 9-Specialist Intelligence Architecture

PredictWise integrates a clean-room, NSE-native TypeScript adaptation of the verified **TauricResearch/TradingAgents v1.0.1** (Apache-2.0) architecture directly onto PredictWise's quantitative engine, verified NSE OHLCV storage, Groww cost model, and 15-minute causal scheduler.

PredictWise does **not** bundle or execute the upstream `TradingAgents` CLI or paid US-only Tauric APIs. All prices, indicators, patterns, trade geometry, historical statistics, and risk vetoes remain strictly governed by PredictWise's deterministic quantitative engine.

---

## 1. Specialist Team & Separated Responsibilities

Every Tier 3 analysis executes 9 clearly separated, Zod-validated specialist roles against an immutable `EvidenceStorePacket` (`e1..e6`):

| # | Specialist | Evidence Scope | Core Responsibility |
|---|---|---|---|
| 1 | **Quantitative Analyst** | `[e1]` | Trend, EMA9/21/50, VWAP, Wilder RSI, ATR, MACD, RVOL, S/R, and relative strength strictly from verified OHLCV candles. |
| 2 | **Technical & Chart Pattern Analyst** | `[e2, e1]` | Verified candlestick & intraday breakout patterns (including 3-Candle Breakout) with strict 7-state lifecycle (`FORMING` never treated as `CONFIRMED`). |
| 3 | **Equity & Catalyst Research Analyst** | `[e3, e1]` | Verified NSE/BSE corporate filings & news materiality, trust tier, priced-in check, and price/volume confirmation. News alone cannot trigger a trade. |
| 4 | **Market & Regime Analyst** | `[e4]` | Nifty-50 (`^NSEI`) / sector regime alignment (`STRONG_BULLISH`, `CHOPPY_RANGE`, `HIGH_VOLATILITY_TRAP`, etc.) and regime risk impact. |
| 5 | **Historical Probability Analyst** | `[e5]` | 100% deterministic out-of-sample base rate combining persisted evaluated outcomes + strictly causal 5-year Yahoo Finance historical analogues (`computeHistoricalAnalogueStats`). Never LLM-rewritten. Explicitly reports `SAMPLE TOO SMALL — NO RELIABLE HISTORICAL ESTIMATE` when `N < 30`. |
| 6 | **Bull Case Analyst** | `[e1..e5]` | Independent bullish thesis & strengthening conditions. **Blind to Bear Case** (`sawBearCaseOutput: false`). Routed to `PRIMARY` LLM provider slot. |
| 7 | **Bear Case Analyst** | `[e1..e5]` | Independent bearish / pre-mortem failure thesis & invalidation risks. **Blind to Bull Case** (`sawBullCaseOutput: false`). Routed to `ALTERNATE` LLM provider slot when `>= 2` providers are configured. |
| 8 | **Risk Analyst (Hard Veto)** | `[e1..e6]` | Deterministic capital preservation & execution audit (data freshness, liquidity turnover, Groww post-cost R:R, stop placement, regime chop). Verdicts: `APPROVED`, `APPROVED WITH CONDITIONS`, `WATCH ONLY`, `REJECTED`, `INSUFFICIENT DATA`. **Hard veto cannot be overridden.** |
| 9 | **Final Decision Synthesizer** | All 8 outputs | Evidence- and reliability-weighted synthesis (`EVIDENCE_AND_RELIABILITY_WEIGHTED_NOT_MAJORITY_VOTE`). Tracks disagreements explicitly without majority voting. Decisions: `BUY SETUP`, `SELL/SHORT SETUP`, `WATCH`, `WAIT FOR CONFIRMATION`, `NO TRADE`, `INSUFFICIENT DATA`. |

---

## 2. Data Integrity, Security & Anti-Hallucination Invariants

- **Quantitative Source of Truth:** All OHLCV values, indicator metrics, entries, stop-losses, targets, R:R ratios, probabilities, and timestamps originate exclusively from PredictWise's deterministic engines (`src/lib/indicators.ts`, `src/lib/aiTechnicalSetupEngine.ts`, `src/lib/riskEngine.ts`).
- **Prompt Injection Defense:** External news and corporate filings are sanitized via `sanitizeExternalNewsForAi` and wrapped with `DATA_NOT_INSTRUCTIONS` framing.
- **Strict Citation Verification (`src/lib/llmRecoveryBudget.ts`):** `filterValidEvidenceCitations` strips any evidence ID outside each specialist's allowlist (`e1..e6`) and records rejected citation counts in `recoverySummary`.
- **Bounded Directional Influence:** LLM specialist directional scores are strictly clamped within `±30` points of the deterministic quantitative baseline so hallucinated optimism or pessimism can never invert verified OHLCV evidence.
- **Hard Risk Veto Floor:** Risk Analyst verdicts are computed deterministically and can never be downgraded by LLM text or bullish consensus.

---

## 3. Cost-Efficient 4-Tier Staged Workflow

PredictWise never runs expensive multi-agent LLM debates across all 130+ NSE stocks on every tick:

1. **Tier 1 — Fast Quantitative Scan (Zero LLM calls):** Broad NSE universe scanned deterministically via `continuousScannerService` and `GET /api/trading-agents/staged-candidates`.
2. **Tier 2 — Shortlisted Candidate Analysis (Zero LLM calls):** Qualified movers undergo deterministic quantitative, pattern, catalyst, and regime screening via `classifyAnalysisTier`.
3. **Tier 3 — Full 9-Specialist Debate (On-Demand / Qualified Only):** Runs full specialist analysis, blind Bull/Bear debate, NSE playbook checklist, and hard Risk veto via `POST /api/trading-agents/analyze`. Protected by:
   - Content-hash caching (`90s` TTL keyed by immutable `EvidenceStore` fingerprint + playbook)
   - In-flight request deduplication
   - Bounded concurrency cap (`maxConcurrent = 3`)
   - Per-IP rate limiting (`aiRateLimiter`)
   - Context token budgeting & pointer compaction (`compactEvidencePrompt`)
   - Unified recovery policy (`executeWithRecoveryPolicy`: backoff on transient/429 errors, raised output token ceiling on blank/truncated JSON, one-shot compaction retry on context overflow, clean deterministic fallback on failure).
4. **Tier 4 — Live Setup Monitoring (Zero LLM calls):** Continuous deterministic monitoring via `POST /api/trading-agents/tier4-monitor` for entry trigger hits, VWAP reclaim/loss, volume surges, 3-candle breakouts, stop-loss/target hits, pattern invalidations, and fresh verified corporate news.

---

## 4. NSE Specialist Playbooks & Causal Post-Settlement Memory

- **Declarative Playbooks (`src/lib/tradingAgentsPlaybooks.ts`):**
  - `auto` (context-routed), `intraday_breakout`, `third_candle_momentum`, `catalyst_reaction`, `thesis_review` (adversarial pre-mortem), and `risk_veto_audit`.
- **Nifty-50 (`^NSEI`) Relative-Alpha Settlement (`server/tradingAgentsService.ts`):**
  - Pending decisions settle automatically during `predictionScheduler` ticks (and manually via `POST /api/trading-agents/evaluate-outcomes`) strictly against future verified closed candles `(createdAtMs, horizonEndMs]` after Groww brokerage/tax/slippage deduction and Nifty-50 benchmark alpha calculation.
  - Specialist reliability weights remain locked at conservative priors until `N >= 30` completed out-of-sample outcomes accumulate.
- **Append-Only Causal Lessons (`data/trading_agents_lessons.jsonl`):**
  - Each settled decision appends one concise factual lesson confined inside `data/`.
  - `getCausalLessons({ symbol, asOfMs })` strictly enforces `settledAtMs <= asOfMs`, guaranteeing zero look-ahead leakage.

---

## 5. Multi-Provider Free LLM Router Configuration

All provider keys are server-side only (`process.env`, never exposed to the client) and call fixed HTTPS allowlisted endpoints. The system runs 100% deterministically with zero API keys configured.

| Environment Variable | Provider & Model | Role Behavior |
|---|---|---|
| `GEMINI_API_KEY` | Google Gemini (`gemini-4-hydrogen`, `gemini-3.1-flash-lite`) | Primary specialist & Bull Case slot |
| `GROQ_API_KEY` | Groq (`llama-3.3-70b-versatile`) | Alternate / Bear Case diversity slot + failover |
| `OPENROUTER_API_KEY` | OpenRouter Free (`meta-llama/llama-3.3-70b-instruct:free`) | Alternate / Bear Case diversity slot + failover |
| `DEEPSEEK_API_KEY` | DeepSeek (`deepseek-chat`) | Alternate / Bear Case diversity slot + failover |

When `>= 2` providers are configured, Bull Case (Agent 6) and Bear Case (Agent 7) execute on distinct model families (`modelDiversityMode: "MULTI_PROVIDER"`). Single-provider setups explicitly disclose `"SHARED_MODEL"`.

---

## 6. REST API & UI Integration

### Server Endpoints (`server.ts`)
- `GET /api/trading-agents/audit` — Architecture audit, cache/concurrency telemetry, provider diversity status, playbooks, and lesson count.
- `GET /api/trading-agents/staged-candidates` — Live Tier 1 → Tier 2 → Tier 3 staged funnel shortlist (zero LLM calls).
- `POST /api/trading-agents/analyze` — Runs Tier 3 9-specialist synthesis with Yahoo 5Y historical analogues, NSE playbook, and Zod-validated output.
- `POST /api/trading-agents/tier4-monitor` — Deterministic Tier 4 live setup trigger, VWAP/volume, SL/target, pattern, and news monitor.
- `GET /api/trading-agents/performance` — Persistent per-agent causal scorecard (`N >= 30` weight lock, Nifty alpha, veto saves).
- `GET /api/trading-agents/lessons` — Settled causal post-settlement lessons (filterable by `symbol` & `limit`).
- `POST /api/trading-agents/evaluate-outcomes` — Settles elapsed pending decisions against verified future OHLCV + `^NSEI` candles.
- `POST /api/trading-agents/experiment` — Runs the 6-way chronological multi-agent value-add experiment (`Quant Alone` → `Full Multi-Agent`).

### UI Integration
- **Stock Detail (`/stock/:id` — `src/pages/StockDetail.tsx`):** Embedded `<TradingAgentsTeamPanel defaultSymbol={symbol} embedded />` with on-demand Tier 3 analysis, playbook selector, blind Bull/Bear debate, hard Risk veto, EvidenceStore citations, Tier 4 live setup monitor, and symbol-scoped causal lessons.
- **Calibration / AI Performance Lab (`/ai-performance` — `src/components/TradingAgentsTeamPanel.tsx`):** Full multi-agent workbench including the Staged Tier 1–3 Shortlist Funnel, Tier 3 9-Specialist Lab, Tier 4 Live Monitor, 6-Way Chronological Experiment, Per-Agent Causal Scorecard (with Nifty-50 alpha), Causal Post-Settlement Lessons table, and Live Audit Matrix.

---

## 7. Verification Suite

Unit & integration coverage lives in `tests/tradingIntelligence.test.ts` (Tests 78–88), verifying EvidenceStore immutability, all 9 specialist Zod schemas, blind Bull/Bear independence, hard Risk Analyst veto, content-hash caching, 6-way chronological experiment, Tier 1–4 routing, context pointer compaction, unified recovery policy, citation hallucination filtering, NSE playbook auto-selection, strictly causal historical analogues (`N < 30` gate), Nifty-50 alpha settlement, and zero-look-ahead causal lesson memory.
