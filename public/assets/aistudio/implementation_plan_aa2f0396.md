# PredictWise — Ultimate Accuracy & Trading Intelligence Upgrade

PredictWise is being upgraded from a prototype market dashboard into a verified, evidence-backed Indian stock market trading intelligence and risk management terminal. This upgrade eliminates synthetic backtesting, look-ahead leakage, simulated price jitter, and uncalibrated AI confidence scores—replacing them with genuine NSE MCP integrations, canonical OHLCV technical indicators, a 7-strategy intraday trade scanner, a strict risk-sizing and daily-lockout engine, a four-layer evidence reconciliation framework, statistical outcome probabilities, and verified multi-source news push notifications.

### User Review & Critical Decisions

> [!IMPORTANT]
> The following architectural decisions incorporate your confirmed answers from Phase 1 while preserving all existing working screens and functionality.

- **Confirmed Decision 1 — Hybrid Intraday & EOD Market Data Pipeline**: We will integrate both live **NSE Bhavcopy MCP** (5-year daily EOD history) and **NSE CM Market Live MCP** (~1–3 minute delayed market snapshots and breadth) alongside **Yahoo Finance 1-minute/5-minute intraday OHLCV candles** as the free, active intraday candle source, plus a plug-and-play **Angel One SmartAPI Broker Adapter** ready to accept your credentials in the future.
- **Confirmed Decision 2 — Verified Multi-Source News & Event Intelligence**: Live news ingestion will aggregate official **NSE/BSE corporate announcements**, **RBI/SEBI/ministry regulatory feeds**, **GDELT global macro events**, and **Google News financial RSS** with optional **Marketaux API** support, passing every event through source verification, deduplication, symbol mapping, prompt-injection sanitization, and already-priced-in detection.
- **Confirmed Decision 3 — Resilient Server-Side Execution**: All MCP JSON-RPC/SSE sessions, rate limiters, retry/backoff queues, news ingestion, and probability evaluations will run through a local **Express backend API layer** mounted alongside Vite on port 3000, while keeping **Supabase Edge Functions and PostgreSQL persistence** synchronized as a cloud store and fallback.

---

### 1. Overview & Core Concept

- **What It Does**: Provides Indian equity traders with verified NSE market snapshots, multi-timeframe OHLCV charts, an automated 7-strategy intraday setup scanner with 5 distinct confirmation stages, a strict position-sizing and daily-loss lockout calculator, four-layer evidence analysis (Historical Analogues, AI Fundamentals, Market/Technicals, and Sentiment/Positioning), calibrated mutually-exclusive outcome probabilities, and P1–P4 Chrome/PWA push alerts.
- **Target Audience / Persona**: Disciplined Indian intraday and swing traders who require transparent data provenance, real risk controls (default ₹200 max risk per trade, ₹400 daily loss limit), and statistical validation rather than unverified AI opinions.
- **Key Value**: Prevents bad trades by refusing to fabricate data or force signals—explicitly outputting `NO TRADE` or `INSUFFICIENT DATA` whenever market feeds are stale, setups are overextended, risk-reward is below 1.5R, or daily loss limits are breached.

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Market Overview & Provider Health Verification**: Upon opening the terminal, the trader sees live Nifty 50, Bank Nifty, Sensex, India VIX, full-exchange market breadth from NSE CM Market Live MCP, market regime classification, and an explicit data-source health bar showing source timestamps, latency, and delayed vs. intraday feed status.
  2. **Intraday Scanner, Breakout Radar & Top 3 BUY / 3 SHORT Candidates**: Traders filter real-time setups across 7 independently testable strategies. Each candidate displays its exact progression stage (`SETUP FORMING → BREAKOUT DETECTED → CONFIRMED → ENTRY READY → INVALIDATED / EXPIRED`), entry trigger, structural stop-loss, Target 1, Target 2, trailing exit rule, position quantity sized to allowable risk, and mutually exclusive probabilities.
  3. **Four-Layer Stock & Catalyst Deep-Dive**: Selecting any stock or news alert opens the synchronized candle chart (with real Volume, Session VWAP, EMA 9/20/50, Opening Range, and Entry/SL/Target lines) alongside the **Four-Layer Evidence Panel** (Historical Event Analogues across 5m/15m/30m/60m/EOD/next-session horizons, Fundamental Materiality, Technical Structure, and Sentiment/Priced-In status) reconciled into an evidence table that highlights agreements and contradictions.
  4. **Risk Planner, Paper Trade Journal & Outcome Calibration**: Traders configure risk rules (max risk/trade, daily loss limit, max concurrent positions, brokerage/STT/slippage estimate), log or paper-trade valid `ENTRY READY` setups, and monitor out-of-sample Brier score, log loss, win rate, profit factor, and strategy health in the Accuracy & Calibration dashboard.
  5. **Live News Intelligence & Chrome Push Notifications**: Traders manage watchlists, P1–P4 notification priorities, quiet hours, and sound alerts, receiving desktop/mobile push notifications via the Service Worker even when the tab is backgrounded.

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: High-density, utilitarian financial trading terminal designed for rapid scannability, zero decorative clutter, and clear semantic hierarchy.
  - *Color Palette & Mood*: Deep slate carbon canvas (`--background`: `#0B0F17`), elevated structural panels (`--card`: `#111827` with crisp `1px` hairline borders `#1E293B`), primary crisp text (`#F8FAFC`), muted metadata (`#94A3B8`), and semantic financial accents paired with explicit directional labels: Bullish Emerald (`#10B981`), Bearish Crimson (`#EF4444`), Warning/Experimental Amber (`#F59E0B`), and Action Cyan (`#06B6D4`).
  - *Typography & Hierarchy*: Preserves the project's clean display and body typography (`Plus Jakarta Sans` / `Space Grotesk` for structural headers and prose) paired strictly with `JetBrains Mono` and `tabular-nums` (`font-variant-numeric: tabular-nums`) on all prices, percentages, timestamps, R-multiples, probabilities, and OHLCV tables so decimal points align vertically without jitter.
  - *Component Styling & Layout*: Full 1440px desktop terminal workspace with single-elevation flat panels, compact 38px–42px data table rows, and unboxed typographic metadata separated by `·` dot dividers instead of cluttered badge sandwiches.
- **Interactive Feedback & Motion**:
  - Instant ($\le 150\text{ms}$) filter and tab transitions.
  - Explicit visual lockout banners when feeds are stale (`STALE FEED — SIGNALS DISABLED`), when providers disconnect (with manual retry and failover indicator), or when the daily loss limit is reached (`DAILY LOSS LIMIT LOCKOUT ACTIVE`).

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Separating Statistical Outcome Probabilities from AI Narrative**:
  - *Chosen Approach*: AI models (`@google/genai` server-side) are strictly restricted to fundamental explanation, news summarization, and qualitative risk identification. All outcome probabilities (`Target 1 before SL`, `Target 2 before SL`, `SL before Target 1`, `Neither before expiry`) are computed by a deterministic statistical calibration engine using historical analogue distributions, strategy base rates, volatility-normalized distance, and regime alignment, marked `EXPERIMENTAL` whenever sample size $N < 30$.
  - *Why*: LLM-generated confidence percentages are uncalibrated and systematically overconfident. Separating statistical calculation from AI commentary ensures honesty and measurable Brier scores.
  - *Alternatives Considered*: Prompting the LLM to output calibrated probabilities (rejected because LLMs cannot compute empirical out-of-sample distributions).

- **Decision 2 — Streamable HTTP MCP Adapter with Multi-Tier Intraday Failover**:
  - *Chosen Approach*: Connect directly to `https://mcp.nseindia.in/bhavcopy/cm/mcp` and `https://mcp.nseindia.in/cmmkt/mcp` via a server-side MCP session manager that handles `initialize`, `Mcp-Session-Id` headers, SSE `event: message` parsing, token-bucket rate limiting, and exponential backoff. Pair this with Yahoo Finance 1m/5m intraday OHLCV candles and a configurable Angel One SmartAPI adapter.
  - *Why*: NSE CM Market Live MCP provides authoritative exchange snapshots and market breadth (~1–3 min delayed, explicitly labeled as delayed), NSE Bhavcopy MCP provides 5-year EOD history for historical analogues and walk-forward backtests, and the intraday OHLCV provider supplies true 1m/5m volume and candle closes required for Opening Range and VWAP breakout confirmation.

- **Decision 3 — Strict 5-Stage Signal State Machine & Risk Gatekeeper**:
  - *Chosen Approach*: Every strategy evaluation passes through a 5-stage pipeline (`SETUP FORMING → BREAKOUT DETECTED → CONFIRMED → ENTRY READY → INVALIDATED / EXPIRED`). Even if a breakout is detected, the Risk Gatekeeper blocks transition to `ENTRY READY` if relative volume is weak, price is overextended ($> 1.5\times \text{ATR}$ beyond trigger), R:R is $< 1.5\text{R}$, spread/illiquidity is high, feed age exceeds the freshness threshold, or the user's daily loss limit (₹400 default) or max concurrent position cap (2 default) is reached.
  - *Why*: Protects capital by ensuring a raw price crossover is never presented as an executable trade.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Component Diagram**:

```
┌─────────────────────────────────────────────────────────────────────────────────────┐
│                        PREDICTWISE TRADING TERMINAL (CLIENT UI)                     │
│                                                                                     │
│  ┌──────────────────────┐  ┌──────────────────────────┐  ┌───────────────────────┐  │
│  │ Market Overview Bar  │  │ Intraday Scanner & Radar │  │ Top 3 BUY / 3 SHORT   │  │
│  │ • Nifty/BankNifty/VIX│  │ • 7 Testable Strategies  │  │ • Entry / SL / T1 / T2│  │
│  │ • NSE MCP Breadth    │  │ • 5-Stage Progression    │  │ • Risk Qty & R:R      │  │
│  │ • Provider Health    │  │ • NO TRADE Gatekeeper    │  │ • Outcome Probs       │  │
│  └──────────┬───────────┘  └────────────┬─────────────┘  └───────────┬───────────┘  │
│             │                           │                            │              │
│  ┌──────────┴───────────────────────────┴────────────────────────────┴───────────┐  │
│  │                  Stock Detail & Four-Layer Evidence Workspace                 │  │
│  │  ┌────────────────────────────┐  ┌─────────────────────────────────────────┐  │  │
│  │  │ Multi-Timeframe OHLCV Chart│  │ Four-Layer Evidence & Reconciliation    │  │  │
│  │  │ • Volume, Session VWAP     │  │ • Layer A: Historical Event Analogues   │  │  │
│  │  │ • EMA 9/20/50, RSI, ATR    │  │ • Layer B: AI Fundamental Materiality   │  │  │
│  │  │ • Opening Range & Levels   │  │ • Layer C: Market & Technical Structure │  │  │
│  │  └────────────────────────────┘  │ • Layer D: Sentiment & Priced-In Status │  │  │
│  │                                  └─────────────────────────────────────────┘  │  │
│  └──────────────────────────────────────┬────────────────────────────────────────┘  │
│                                         │                                           │
│  ┌──────────────────────┐  ┌────────────┴─────────────┐  ┌───────────────────────┐  │
│  │ Risk & Trade Planner │  │ Live News & PWA Push     │  │ Accuracy, Calibration │  │
│  │ • ₹200 Risk / ₹400 DL│  │ • P1-P4 Priority Engine  │  │ & Walk-Forward Engine │  │
│  │ • Cost/Slippage Calc │  │ • Service Worker Alerts  │  │ • Brier, LogLoss, PF  │  │
│  └──────────────────────┘  └──────────────────────────┘  └───────────────────────┘  │
└─────────────────────────────────────────┬───────────────────────────────────────────┘
                                          │ REST / JSON (Port 3000 /api/* & Supabase)
┌─────────────────────────────────────────┴───────────────────────────────────────────┐
│                SERVER-SIDE TRADING & DATA ADAPTER LAYER (EXPRESS + EDGE)            │
│                                                                                     │
│  ┌────────────────────────────────────┐   ┌──────────────────────────────────────┐  │
│  │ Modular Market Data & MCP Manager  │   │ Quantitative & Risk Engine           │  │
│  │ • NSE Bhavcopy MCP (5Y EOD History)│   │ • Canonical OHLCV Validator          │  │
│  │ • NSE CM Live MCP (Delayed Quotes) │   │ • Wilder RSI/ATR/ADX, Session VWAP   │  │
│  │ • Yahoo 1m/5m Intraday OHLCV       │   │ • 7 Strategy Evaluators              │  │
│  │ • Angel One SmartAPI Ready Adapter │   │ • Horizon-Accurate Outcome Evaluator │  │
│  │ • Cache, Rate Limit, Health Monitor│   │ • Empirical Probability Calibrator   │  │
│  └────────────────────────────────────┘   └──────────────────────────────────────┘  │
│                                                                                     │
│  ┌────────────────────────────────────┐   ┌──────────────────────────────────────┐  │
│  │ Verified News & Event Intelligence │   │ Persistence & Security Layer         │  │
│  │ • NSE/BSE Filings + RBI/SEBI RSS   │   │ • Supabase PostgreSQL (Strict RLS)   │  │
│  │ • GDELT + Google Financial News    │   │ • Restricted CORS & Rate Limiters    │  │
│  │ • Deduplication & Symbol Mapper    │   │ • Web Push Subscription Dispatcher   │  │
│  │ • Prompt-Injection Sanitizer       │   │ • Historical Event & Signal Tables   │  │
│  └────────────────────────────────────┘   └──────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

- **Data Model & State**:
  - **OHLCV & Provider Health**: Normalized candles (`timestamp`, `open`, `high`, `low`, `close`, `volume`, `source`, `isDelayed`, `latencyMs`) validated for monotonic order, duplicate timestamps, high/low integrity, and staleness thresholds.
  - **Intraday Signals & Risk State**: Structured signal entities containing strategy ID, stage (`SETUP_FORMING` to `INVALIDATED`), trigger, stop-loss, structural invalidation level, Target 1, Target 2, trailing exit rule, net R:R after brokerage/STT/slippage, calculated share quantity, mutually exclusive outcome probabilities, four-layer evidence breakdown, and expiry timestamp.
  - **Historical Event Database & News Feed**: Normalized corporate filings and macro catalysts tagged with NSE symbol, sector, event category (Earnings, Order Win, Regulatory, Macro/RBI/Fed, Capex, M&A), financial materiality ratio, measured historical price reactions at `5m`, `15m`, `30m`, `60m`, `EOD`, and `Next Session`, and current priced-in classification (`EARLY`, `PARTIALLY PRICED`, `LATE`, `OVEREXTENDED`, `NO TRADE`).
  - **Paper Trades, Resolved Outcomes & Calibration Metrics**: Horizon-matched prediction evaluations tracking actual historical price at the exact target horizon, Brier score, log loss, directional win rate, net expectancy after costs, profit factor, and strategy version status (`ACTIVE`, `EXPERIMENTAL`, `DOWNGRADED`).

- **Interactive Component & State Mapping**:
  - **Phase 1 — Core Defect & Security Remediation**:
    - Replace synthetic look-ahead backtesting with causal walk-forward historical simulation including realistic Indian equity brokerage, STT, exchange fees, and slippage.
    - Fix prediction outcome resolution so expired predictions evaluate against the actual historical price at `created_at + timeframe_horizon` (via NSE Bhavcopy MCP / historical series) rather than today's spot price.
    - Replace the misleading "8 independent AI models" claim with a clear separation between **Quantitative Statistical Signals** (Trend/EMA, Momentum/RSI-MACD, Volatility/ATR-VWAP) and **AI Analytical Perspectives**, remove all false "SEBI-grade" regulatory claims, disable simulated price jitter in production, and harden Supabase RLS, CORS, and rate limiting.
  - **Phase 2 — Modular Market Data & Dual NSE MCP Integration**:
    - Build the server-side MCP session client connecting to **NSE Bhavcopy MCP** (`get_stock_history`, `get_index_history`, `screen_stocks`, `_ltp_by_date`) and **NSE CM Market Live MCP** (`get_live_quote`, `get_bulk_quote`, `get_market_breadth`, `get_market_mood`, `get_index_snapshot`, `get_sector_heatmap`), paired with 1m/5m intraday OHLCV fetching and the configurable Angel One SmartAPI adapter.
    - Expose live Provider Health badges showing exact feed source, delay notice (`~1–3m Delayed Exchange Snapshot` vs `1m/5m Intraday OHLCV`), latency in milliseconds, and automatic signal lockout on stale data.
  - **Phase 3 — 7-Strategy Intraday Trade Engine & Risk Gatekeeper**:
    - Implement all 7 independently testable strategies: (1) Opening Range Breakout 15m/30m, (2) Previous-Day High/Low Breakout/Breakdown, (3) Consolidation & Volume Breakout, (4) VWAP Reclaim/Rejection, (5) Trend Pullback/Continuation, (6) Support/Resistance Breakdown, and (7) Failed Breakout / Bull-Bear Trap Reversal.
    - Enforce the 5-stage state machine, rank at most **3 BUY and 3 SHORT** valid setups, and wire the interactive Risk & Position Calculator (configurable ₹200 max risk/trade, ₹400 daily loss limit, max 2 concurrent trades, minimum 1.5R net of costs, hard daily lockout).
  - **Phase 4 — Four-Layer Analysis, Historical Event Matching, News & PWA Push**:
    - Build the Historical Event Analogue matcher and Four-Layer Reconciliation table for every stock prediction and news catalyst.
    - Integrate live verified news ingestion (NSE/BSE announcements, RBI/SEBI releases, GDELT, Google News RSS, optional Marketaux) with prompt-injection sanitization, already-priced-in detection, P1–P4 notification filtering, and a Web Push Service Worker with quiet hours, cooldown, deduplication, and click-through to the full four-layer analysis.
  - **Phase 5 — Paper Trading, Calibration Dashboard & Automated Test Suite**:
    - Add interactive paper-trade execution and outcome tracking, strategy degradation auto-downgrade, and a comprehensive Vitest suite covering OHLCV integrity, reference indicator math (VWAP, Wilder RSI, Wilder ATR, ADX, Opening Range), R:R and risk lockout rules, intrabar SL/target ordering, historical event matching, news deduplication, probability calibration, and look-ahead-free backtesting.
