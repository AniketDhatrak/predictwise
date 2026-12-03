# PredictWise — Indian Equities (NSE/BSE) Quantitative & Reliability Terminal

PredictWise is a **signals-only** research and intraday analysis terminal for Indian equities (NSE/BSE), designed for **manual execution on Groww** (no automated order placement) using **100% free data sources** with health monitoring, explicit fallbacks, closed-candle indicator integrity, immutable prediction snapshots, and JWT-authenticated security controls.

> **Important Disclosure**: PredictWise is an educational and quantitative research tool, **not** a SEBI-registered investment advisor. Default output is **NO TRADE** unless every data-quality and capital-risk gate passes. Any strategy, probability, or forecast without a stored chronological out-of-sample walk-forward test is explicitly labeled **`UNBACKTESTED`** or **`EXPERIMENTAL`**.

---

## Risk & Capital Guardrails (Groww Manual Execution)

| Parameter | Default Value | Enforcement |
| --- | --- | --- |
| Account Capital | **₹2,500** | Enforced in `src/lib/riskEngine.ts` (`DEFAULT_RISK_CONFIG`) |
| Max Risk per Trade | **₹50** | Rejects any setup whose stop-loss (including Groww brokerage + statutory taxes + slippage) exceeds ₹50 (`STOP_EXCEEDS_RISK_CAP`) |
| Daily Loss Limit | **₹100** | Hard intraday lockout (`DAILY_LOSS_LOCKOUT`) once realized + unrealized daily loss reaches ₹100 |
| Margin / Capital Fit | **Strict** | Rejects any trade where required margin exceeds available ₹2,500 capital (`MARGIN_INSUFFICIENT`) |
| Minimum Reward:Risk | **1.5R net** | Computed after Groww intraday brokerage (0.05% capped at ₹20/order), STT, NSE txn fees, SEBI charges, stamp duty, GST, and slippage |
| Default Scanner Price Band | **₹25 – ₹350** | User-configurable in Scanner & Screener |
| Execution Mode | **Signals Only** | Zero broker order placement; user manually verifies and executes on Groww |

---

## Free Data Sources, Quotas, Failure Modes, Fallbacks & Licenses

Every external data provider is tracked in `/api/health/providers` and surfaced in the UI via `ProviderHealthBar`.

| Data Source | Role in PredictWise | Free Terms & Quotas | Failure Mode | Fallback Chain | License / Attribution |
| --- | --- | --- | --- | --- | --- |
| **Upstox Market Data API v2 (Optional, User-Supplied)** (`api.upstox.com/v2/historical-candle`) | **Priority 1** authorized 1m/5m/15m/1d NSE equity OHLCV candles when user supplies `UPSTOX_ACCESS_TOKEN` | Free API access for Upstox account holders (standard Upstox API rate limits apply; daily token refresh required) | Token missing, expired (`401`), rate-limited (`429`), or unmapped ISIN | Defaults cleanly to `READY_FOR_CREDENTIALS`; automatically falls back to NSE Bhavcopy MCP (`1d`) and Yahoo Finance (`1m`/`5m`/`15m`/`1d`) | Subject to Upstox API Terms & Conditions. |
| **NSE Bhavcopy MCP** (`nse-bhavcopy-mcp.onrender.com/mcp`) | **Priority 2 (Daily EOD)** official NSE equity 1d OHLCV candles, exchange breadth, delivery volume, and horizon-exact historical closes | Free public MCP server on Render free tier; updated post-market EOD; cold-start sleep possible | Cold-start timeout or holiday/non-trading-day empty response | Deterministic backoff + Yahoo Finance daily OHLCV last fallback | Public NSE Bhavcopy EOD archives via community MCP wrapper; informational use only. |
| **NSE CM Market Live MCP** (`nse-cmmkt-live-mcp.onrender.com/mcp`) | Exchange-wide market mood, sectoral performance heatmap, live breadth context | Free public MCP server on Render free tier; ~1–3 minute delayed exchange feed; cold-start wake latency (5–30s) | Cold-start timeout, HTTP 502/503 during Render spin-up, or upstream NSE block | Deterministic exponential backoff (`250ms -> 500ms -> 1000ms`), 60s response cache, and automatic fallback to verified NSE universe OHLCV aggregation (never mock data) | Public NSE India market statistics via community MCP wrapper; informational use only. |
| **Yahoo Finance Chart & Search API** (`query1.finance.yahoo.com` / `query2.finance.yahoo.com`) | **Last Fallback** for 1m/5m/15m/1d NSE OHLCV candles (`.NS` / `^NSEI` / `^NSEBANK` / `^INDIAVIX`) & symbol search | Free public unauthenticated JSON endpoint; soft IP rate limits (~60–120 req/min burst); ~1–15m intraday delay depending on feed | HTTP 429 rate limiting, schema shifts, missing intraday bars, or forming (incomplete) final candle | 1) Automatic failover from `query1` → `query2`; 2) NSE Bhavcopy MCP EOD fallback for daily bars; 3) Stale/incomplete bars (`missingCandleCount > 5` or stale age) set `signalsDisabled = true` and emit **`NO TRADE` / `INSUFFICIENT DATA`** | Unofficial public Yahoo Finance data; personal/educational non-commercial use only. Not licensed for commercial redistribution. |
| **RBI / SEBI / GDELT / Financial RSS News Feeds** (Economic Times, Moneycontrol, LiveMint, RBI Press Releases, GDELT 2.0 Doc API) | Live verified Indian corporate, regulatory, and global macro catalysts | Free public RSS & GDELT open API; no API key required; rate limits governed by 2–5 min server-side cache | Feed XML parse error, upstream timeout, or hostile text / prompt injection inside headlines | Per-feed `Promise.allSettled` isolation so any failing feed is skipped cleanly; all external text passes `sanitizeUntrustedText` + `sanitizeExternalNewsForAi` before any LLM call | RSS headlines & GDELT 2.0 public metadata (links back to original publishers); copyright remains with respective publishers. |
| **Google Gemini API (Free Tier)** (`gemini-2.5-flash` via `@google/genai`, server-side only) | Optional Layer B fundamental catalyst summary & `/api/chat` | Free tier via Google AI Studio (`GEMINI_API_KEY` kept strictly server-side; ~15 RPM / 1,500 RPD subject to Google AI Studio free terms) | Missing API key, quota 429, or upstream timeout | Deterministic rule-based structured research fallback (never fabricates prices, targets, or win rates); app operates fully without `GEMINI_API_KEY` | Subject to Google Gemini API Terms of Service. |
| **Angel One SmartAPI (Optional, User-Supplied)** | Optional future low-latency tick feed when user supplies credentials | Free API access for Angel One trading account holders (subject to Angel One rate limits & static IP whitelist) | Credentials absent or session expired | Defaults cleanly to `READY_FOR_CREDENTIALS` status; Upstox / NSE MCP / Yahoo fallback chain remains active | Subject to Angel One SmartAPI Terms & Conditions. |
| **F&O-to-Cash Spillover Context** (NSE Settlement Calendar + Verified Regulatory/Market Feeds) | Surfaces **ONLY** important F&O updates (F&O Ban/MWPL, NSE Expiry pinning, SEBI F&O circulars, derivative unwinding) that can materially impact **intraday cash equities** — no F&O trade recommendations | Free public NSE calendar & verified RSS/regulatory feeds | No material F&O event detected or feed temporarily unreachable | Cleanly displays `No important F&O update currently impacting intraday cash stocks` — **never generates F&O trades or estimates missing OI** | Public NSE India / SEBI informational notices only. |
| **Supabase (Free Tier — Primary Persistence)** | Primary PostgreSQL storage (`market_candles`, `signal_feature_outcomes`, `walkforward_validation_runs`, `prediction_snapshots`, `prediction_outcomes`, `tracked_symbols`, `prediction_missed_slots`, `scheduler_job_logs`, `model_versions`, `paper_trades`, `auto_paper_portfolios`, `trade_journal_entries`, `alert_policy_settings`, `push_subscriptions`, `api_rate_limits`) | Free tier: 500 MB DB, 50k MAU, 500k Edge Function invocations/month (free projects pause after 7 days of inactivity) | Unconfigured env vars in local preview or paused free project | Startup readback hydrates state from Supabase when configured. Local JSON files (`data/*.json`) are **dev-only** when Supabase service-role credentials are absent | Apache 2.0 / PostgreSQL License (Supabase open-source stack). |

---

## Phase 1 (Reliability) & Phase 2 (Security) Architecture

### Phase 1 — Reliability
1. **Single Scheduler of Truth**: `server/predictionScheduler.ts` is the sole 15-minute NSE intraday forecasting scheduler (09:15–15:15 IST, stopping at 15:30 IST). The legacy Supabase Edge Function `prediction-scheduler` forecasting logic is retired (returns HTTP `410 Gone`). Every snapshot stores `modelVersion` (`pw-causal-15m-v2.1`) and enforces one prediction per symbol per slot via deterministic idempotency keys.
2. **Supabase Primary Persistence with Startup Readback**: `server/predictionStore.ts` hydrates snapshots, outcomes, tracked symbols, missed slots, job logs, and model versions from Supabase on server startup before serving traffic. Prediction snapshots are append-only/immutable. Local JSON persistence is strictly dev-only.
3. **Priority Job Queue (No 25-Symbol Silent Drop)**: `src/lib/schedulerQueue.ts` replaces the hard 25-symbol cap with a deterministic priority queue (`Watchlist: 100 > Missed-Slot Recovery: 80 > Tracked: 50`), quota pacing (`40 jobs/min`), deterministic exponential backoff retries (zero `Math.random`), automatic missed-slot recovery, and full UI telemetry on `/ai-performance`.
4. **Closed Candles Only & Input Provenance**: `src/lib/indicators.ts` and `server/intradayProvider.ts` drop forming/unclosed intraday bars before computing VWAP, EMA, RSI, ATR, and volume confirmation, while preserving a separately timestamped live quote. Every prediction stores `dataTimestamp`, `receivedAt`, `lastCompletedCandleAt`, `delayMs`, `missingCandleCount`, and `modelVersion`. Stale or incomplete feeds (`missingCandleCount > 5`) block signals.
5. **Zero Mock Data & Zero `Math.random`**: Deleted `src/data/mockData.ts`, removed all synthetic fallbacks from Top Picks, Screener, Sector Analysis, Cards, and Chat, and removed all `Math.random()` calls from production paths.
6. **Build-Gated Trading Tests**: `npm test` runs both Vitest and `tests/tradingIntelligence.test.ts` (`tsx --test`), and `npm run build` fails if core trading logic tests break.

### Phase 2 — Security (Direct Single-User Mode — Sign-In/Login Removed per User Request)
1. **No Sign-In / Login Gate**: All login/sign-up UI (`AuthGate`, `AuthContext`, Sign Out controls) and login endpoints have been removed so the terminal opens directly at `/dashboard`. Supabase Edge Functions remain configured with `verify_jwt = true` in `supabase/config.toml` and RLS policies remain available in `supabase/migrations/20261127000000_phase1_phase2_reliability_security.sql` if multi-user accounts are ever re-enabled.
2. **Cross-Instance Rate Limiting**: `server/rateLimiter.ts` calls the atomic PostgreSQL RPC `check_and_increment_rate_limit` across instances keyed by client IP and tier (`120 req/min` general API, `20 req/min` AI endpoints), falling back to an in-memory fixed window only when Supabase service-role credentials are unconfigured/unreachable.
3. **Input Validation, Server-Side Keys & Prompt-Injection Defense**: Request payloads are validated via Zod; `GEMINI_API_KEY` stays strictly server-side; external news headlines are sanitized via `sanitizeExternalNewsForAi` before any AI call; CORS uses an explicit origin allowlist (no wildcard `*`), and responses include `X-Content-Type-Options: nosniff` and `X-Frame-Options: SAMEORIGIN`.

---

### Phase 3 — Data & Chronological Walk-Forward Validation
1. **Own Candle Database (`1m` / `5m` / `15m` / `1d`)**: `server/candleDatabase.ts` + `supabase/migrations/20261128000000_phase3_candle_db_validation.sql` (`public.market_candles`) persist validated closed candles fed by **Upstox API v2** (`server/upstoxAdapter.ts` when `UPSTOX_ACCESS_TOKEN` is supplied) → **NSE Bhavcopy / Live MCP** → **Yahoo Finance strictly as last fallback**.
2. **Point-in-Time Signal Feature & Outcome Dataset**: `src/lib/featureDataset.ts` (`extractSignalTimeFeatures`) slices `candles.slice(0, signalBarIndex + 1)` strictly at signal time (zero look-ahead leakage) and persists feature vectors + resolved outcomes to `public.signal_feature_outcomes` via `server/validationStore.ts`.
3. **Chronological Walk-Forward Backtesting**: `src/lib/walkForwardEngine.ts` evaluates strictly chronological **Train (50%) / Validation (20%) / Out-of-Sample Test (30%)** splits with next-candle open entry, conservative stop-before-target tie-break, gap-through-SL handling, Groww brokerage + statutory taxes + 5 bps/side slippage, and ₹2,500 capital / ₹50 max risk sizing caps. Reports per strategy, per model, and per regime: sample size, win rate, net expectancy (₹), profit factor, max drawdown (₹), Brier score, log loss, and 5-bin reliability diagram.
4. **Baselines First + L2 Logistic Regression + Auto-Disable**: Benchmarks **Persistence**, **EMA 9/20 Trend**, and **Current 7-Strategy Rule Engine** against **L2 Logistic Regression** (fitted strictly on Train, threshold calibrated on Validation, tested OOS on Test). LightGBM/XGBoost is explicitly gated and NOT added unless Logistic Regression beats all baselines out-of-sample after Groww costs with `N >= 30`. Strategies with negative out-of-sample net expectancy after costs (`N >= 5`) are automatically marked `AUTO_DISABLED` and blocked (`NO TRADE`) in live scanning and universal stock analysis.

### Phase 4 — Signal Quality & Trade Rejection Engine
1. **Time-of-Day Relative Volume (`TOD-RVOL`)**: `src/lib/signalQualityEngine.ts` (`calculateTimeOfDayRelativeVolume`) compares the latest closed bar's volume against the historical average volume at the **exact same IST `HH:MM` time slot** across prior sessions (`basis: "TIME_OF_DAY"`), explicitly falling back to trailing 20-bar rolling RVOL (`"ROLLING_FALLBACK"`) when fewer than 2 prior sessions exist at that slot, or `"UNAVAILABLE"` when volume is missing.
2. **Nifty 50 & Sector Relative Strength (`RS`)**: `calculateRelativeStrength` computes stock excess return vs Nifty 50 (`vsNiftyPct`) and vs Sector (`vsSectorPct`, sourced from NSE CM Live MCP sectoral indices or real scanned sector peer median — never fabricated).
3. **Multi-Factor Regime Engine (`VIX + Breadth + Nifty ADX`)**: `evaluateMarketRegime` combines India VIX (`^INDIAVIX`), NSE exchange advance/decline breadth, and Nifty 50 Wilder ADX(14) + EMA9/EMA20 into deterministic regimes (`TRENDING_BULL`, `TRENDING_BEAR`, `RANGE_BOUND`, `HIGH_VOLATILITY_RISK_OFF`, `UNKNOWN`) with automatic direction gating and VIX >= 24 risk-off protection.
4. **Indian Market Event Calendar (`Expiry + RBI MPC + Results`)**: `evaluateIndianEventCalendar` deterministically tracks NSE weekly/monthly F&O expiry dates (Thursday / holiday-shifted Wednesday), bi-monthly RBI MPC policy windows, and verified headline-extracted corporate results/earnings events (never fabricated).
5. **F&O Cash-Stock Spillover Only (No F&O Trade Analysis)**: Per user scope, PredictWise does **not** analyze or recommend F&O trades; `analyzeFnoCashSpillover` in `src/lib/phase5Engine.ts` monitors only material F&O events (F&O Ban/MWPL, NSE weekly/monthly expiry pinning, SEBI F&O circulars, derivative unwinding) when they can affect intraday NSE cash stocks.
6. **Trade Rejection Engine ("Why No Trade?") & Strict Quality/Probability Separation**: `evaluateTradeRejectionGates` runs 9 ordered gates (Data Freshness, Walk-Forward Strategy Guard, ₹2,500/₹50/₹100 Risk Gatekeeper, Overextension, TOD-RVOL, Relative Strength, Regime Engine, Event Calendar, Confirmation Stage) and emits a structured `TradeRejectionReport` for every rejected candidate (`WhyNoTradePanel`). `computeSetupQualityScore` (`0–100`, Grade `A–F`) measures structural confluence only and is kept strictly separate from Outcome Probabilities (`UNBACKTESTED` / `EXPERIMENTAL`).

### Phase 5 — Usability, Automatic Paper Portfolios, Revision Log, Smart Push Alerts & Accuracy Lab
1. **Automatic Paper Trading Portfolios (`CONSERVATIVE` / `STANDARD` / `AGGRESSIVE`)**: `src/lib/phase5Engine.ts` + `server/autoPaperPortfolioStore.ts` + `supabase/migrations/20261129000000_phase5_portfolios_journal_alerts.sql` run three parallel ₹2,500 virtual portfolios — all strictly hard-capped at `<= ₹50` max risk/trade and `<= ₹100` daily loss limit (`CONSERVATIVE`: ₹25/trade & ₹60/day; `STANDARD`: ₹50/trade & ₹100/day; `AGGRESSIVE`: 2x MIS capped at ₹50/trade & ₹100/day) with Groww brokerage/taxes/slippage, conservative SL-before-T1 intrabar resolution, and 15:15 IST auto-square-off.
2. **Structured Trade Journal**: Automatically logs resolved paper trades and lets the trader record manual Groww executions with pre-trade thesis, post-trade notes, tags, and a 4-point rule-adherence checklist (`followedStop`, `respectedRiskCap`, `waitedForClose`, `noRevengeTrade`).
3. **Prediction Revision Log & Stability Score (0–100)**: `computePredictionRevisionAnalysis` diffs consecutive immutable 15m prediction snapshots for direction flips, full reversals, target shifts, confidence swings, and regime changes to produce a deterministic 0–100 stability score (`STABLE` / `MODERATE` / `CHOPPY` / `INSUFFICIENT_HISTORY`).
4. **Smart Push Alerts with Cooldowns & Daily Limits**: `server/pushService.ts` enforces configurable per-symbol cooldown (default 30m), category cooldown (default 15m), hard IST daily alert cap (default 10/day), IST quiet hours (22:00–08:00), F&O-to-cash spillover alert toggle, and full delivered/suppressed audit logging via `/api/push/policy`.
5. **Accuracy Lab Dashboard (95% Wilson Confidence Intervals & `SAMPLE TOO SMALL` Flags)**: `/api/phase5/accuracy-lab` and `/ai-performance` display live 15m prediction accuracy, live paper trade win rates, and chronological walk-forward out-of-sample model/strategy/regime stats alongside exact 95% Wilson score confidence intervals (`[low%–high%]`) and explicit `UNBACKTESTED (N=0)` / `SAMPLE TOO SMALL (N < 30)` flags.

---

## What Remains `UNBACKTESTED` or `EXPERIMENTAL`

- Any strategy, regime bucket, or model with `N = 0` out-of-sample test trades is labeled **`UNBACKTESTED`**.
- Any strategy, regime bucket, or model with `0 < N < 30` resolved out-of-sample trades (and non-negative expectancy) is labeled **`EXPERIMENTAL`** until deeper candle history accumulates `N >= 30` resolved OOS trades.
- Intraday 5m/15m walk-forward history fetched from Yahoo fallback is bounded to ~30–60 trading days unless accumulated over time in `market_candles` or hydrated via user-supplied Upstox API v2 credentials.

---

## Development & Environment Setup

```bash
npm install
npm test        # Runs Vitest + tests/tradingIntelligence.test.ts
npm run build   # Gates build on trading tests + Vite production bundle
npm run dev     # Starts Express + Vite on http://localhost:3000
```

### Required Production Environment Variables
- `SUPABASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase Auth & JWT verification
- `SUPABASE_SERVICE_ROLE_KEY` — Server-side primary persistence & cross-instance rate-limit RPC
- `GEMINI_API_KEY` *(optional, server-side only)* — Live AI catalyst & chat summaries
- Apply migrations in `supabase/migrations/` (`20261127000000_phase1_phase2_reliability_security.sql`, `20261128000000_phase3_candle_db_validation.sql`, `20261129000000_phase5_portfolios_journal_alerts.sql`) when running with Supabase persistence.
