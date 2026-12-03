# PREDICTWISE — ULTIMATE PERSONAL INTRADAY TRADING INTELLIGENCE UPGRADE

## Objective

Transform the existing PredictWise application into a reliable, continuously operating, personal intraday trading intelligence and prediction system for the Indian NSE stock market.

I am building this primarily for my own intraday trading. This is NOT a commercial website, SaaS platform, marketing product, or trading community.

The objective is to find the **6–7 highest-quality intraday trading opportunities**, identify potential upward and downward movements, analyse technical chart setups and patterns, monitor catalysts and news, provide probability-based predictions, send actionable notifications, and systematically learn from the actual outcomes.

Do not merely redesign the interface or add AI-generated text. Implement the actual data pipelines, analysis engines, scheduler, notification system, prediction tracking, validation, and learning framework.

---

# PHASE 0 — AUDIT AND FIX EXISTING SYSTEM BEFORE ADDING FEATURES

Before implementation, inspect the entire existing codebase, architecture, APIs, database, scheduler, prediction engine, technical indicators, chart components, notification system, Supabase configuration, tests and deployment setup.

Do not blindly rewrite the application.

Fix existing reliability issues identified during the previous audit, including:

### A. Scheduler and queue integration

- Fix the API mismatches between `predictionScheduler.ts` and `schedulerQueue.ts`.
- Use the actual queue methods, job identifiers, status fields and method signatures.
- Fix queue draining, success/failure handling, retries, queue statistics and recovery.
- Add scheduler integration tests, not only isolated queue unit tests.
- Verify that scheduled prediction jobs actually execute in production.

### B. Database and prediction persistence

- Fix the mismatch between the `scheduler_job_logs` migration schema and `predictionStore.ts`.
- Make sure every database table, migration and application query use consistent column names and types.
- Verify actual database writes and reads.
- Do not silently ignore persistence failures.
- Do not report Supabase storage as healthy merely because environment credentials exist.
- Add a reliable database connection and persistence health status.
- Handle database failure safely and visibly.

### C. Reliability

- Implement safe retries with exponential backoff.
- Recover missed scheduled intervals.
- Prevent duplicate jobs and duplicate predictions.
- Ensure scheduler restart recovery.
- Prevent prediction jobs from silently failing.
- Add monitoring for stuck jobs, failed jobs and data delays.

### D. Security and access

- Resolve the application's current authentication/security architecture conflicts.
- Ensure APIs, Supabase RLS and Edge Functions work with the actual authentication architecture.
- Do not expose privileged API keys, database credentials, AI API keys or secrets in frontend code.
- Fix rate-limit RPC response mismatches.
- Configure trusted proxy/IP handling correctly.
- Make the personal-use application appropriately private and protected.

### E. Testing

Run and fix:

- Unit tests
- Integration tests
- Scheduler tests
- Database persistence tests
- Prediction pipeline tests
- API tests
- Notification tests
- Production build
- Type checking
- Migration validation

Do not report a feature as complete unless it has actually been implemented and tested.

---

# PHASE 1 — CONTINUOUS NSE STOCK SCANNER

Create a continuously operating stock-scanning engine for the NSE equity market.

## 1. Market universe

Scan an appropriately broad NSE universe of eligible stocks instead of relying on a small hardcoded list.

Filter out or deprioritize:

- Illiquid stocks
- Stocks with insufficient historical or intraday data
- Stocks with stale feeds
- Stocks with extremely low trading volume
- Stocks with unreliable spreads
- Stocks with abnormal data gaps
- Stocks that are difficult to trade intraday
- Stocks with insufficient risk/reward
- Stocks with unclear direction or conflicting signals

Maintain a watchlist/universe of eligible stocks and dynamically update the universe when appropriate.

## 2. Continuous stock scanning

Continuously refresh market data during market hours.

The system should scan for:

- Momentum
- Breakouts
- Breakdown opportunities
- Reversal setups
- Trend continuation
- Volume expansion
- Unusual volume
- Price-volume divergence
- VWAP reclaim
- VWAP breakdown
- EMA crossover or trend alignment
- Range breakout
- Support/resistance breakout
- Previous day high/low breakout
- Opening range breakout
- Gap-up continuation
- Gap-down continuation
- Failed breakout
- Reversal from major support
- Rejection from resistance
- Relative strength against the market
- Relative weakness against the market
- Sector strength and weakness
- Intraday volatility expansion
- Abnormal price movement
- News-driven momentum
- News-driven selloffs

Do not restrict the scanner to stocks already on my watchlist.

## 3. Data refresh priorities

Use a tiered refresh strategy to balance API limits and speed.

### Tier 1 — Top 6–7 selected tradable opportunities

Refresh these stocks at the highest practical frequency permitted by the data source and API limits.

Maintain:

- Live price/quote
- Intraday candles
- Volume
- VWAP
- Technical indicators
- Market depth if legitimately available
- News and catalyst updates
- Sector performance
- Relative strength
- Current prediction
- Pattern status
- Trade setup status

### Tier 2 — Potential candidates

Continuously refresh stocks showing emerging signals or developing setups.

### Tier 3 — Broad market scan

Refresh the broader universe using a more efficient scanning schedule.

Promote stocks dynamically from Tier 3 to Tier 2 and Tier 1 based on their quality and tradability.

Do not allow a fixed list to prevent a better opportunity from being discovered.

---

# PHASE 2 — DYNAMIC TOP 6–7 TRADABLE STOCKS

Create a dedicated section called:

## TOP INTRADAY OPPORTUNITIES

At any given time during market hours, highlight a maximum of 6–7 stocks with the strongest validated opportunities.

The list should dynamically change as market conditions change.

Each selected stock should include:

- Stock name
- NSE symbol
- Current price
- Direction: BUY / SHORT / WAIT
- Probability of upward movement
- Probability of downward movement
- Probability of sideways movement
- Overall setup score
- Confidence score
- Risk/reward ratio
- Expected movement
- Expected time horizon
- Entry range
- Stop-loss
- Target 1
- Target 2
- Target 3, if appropriate
- Technical setup
- Detected pattern
- Catalyst/news
- Volume confirmation
- VWAP position
- Market and sector context
- Data freshness
- Prediction timestamp
- Setup expiry
- Reasons supporting the trade
- Reasons against the trade

Do not force 6–7 recommendations.

If only two stocks qualify, show two.

If no stock qualifies, explicitly show:

**NO HIGH-QUALITY TRADE SETUP CURRENTLY AVAILABLE.**

Do not manufacture opportunities to fill the list.

## Opportunity ranking

Develop a robust ranking score based on factors such as:

- Technical setup quality
- Pattern reliability
- Directional probability
- Volume confirmation
- Relative volume
- Price momentum
- Relative strength/weakness
- Market alignment
- Sector alignment
- News catalyst
- Catalyst materiality
- Liquidity
- Risk/reward
- Entry quality
- Stop-loss distance
- Historical performance of the setup
- Time of day
- Data quality
- AI agreement
- Model calibration

The ranking system must penalize:

- Stale data
- Missing candles
- Low liquidity
- Unconfirmed breakouts
- Conflicting technical signals
- Weak risk/reward
- Excessive volatility
- Poor stop placement
- News uncertainty
- False breakouts
- High uncertainty
- Low historical reliability

---

# PHASE 3 — AI TECHNICAL SETUP FOR EVERY STOCK

Every stock that I open, search, select, analyse or view must have an AI-generated technical setup.

This must not be limited to the Top 6–7 recommendations.

Create a dedicated section:

## AI TECHNICAL SETUP

Analyse the stock's actual chart, candles, volume, price structure, indicators and current market conditions.

For every stock, provide:

### 1. Current trend

Identify:

- Overall intraday trend
- Short-term trend
- Trend strength
- Bullish, bearish or neutral structure
- Higher highs/higher lows
- Lower highs/lower lows
- Consolidation
- Range-bound movement
- Trend exhaustion
- Possible reversal

### 2. Technical indicators

Use properly calculated indicators based on actual market data, including:

- VWAP
- EMA 9
- EMA 20
- EMA 50 where sufficient data is available
- RSI
- MACD
- ATR
- ADX
- Relative volume
- Volume moving averages
- Bollinger Bands, where useful
- Support and resistance
- Pivot levels, where useful
- Previous day high
- Previous day low
- Opening price
- Intraday high and low
- Opening range
- Price-volume relationship

Do not use approximations when actual candle data is available.

Validate indicator calculations and make sure they use correctly timestamped candles.

### 3. AI chart-pattern detection

Create an AI-assisted chart-pattern recognition system that identifies patterns from actual candle and price data.

Detect patterns such as:

- Bull flag
- Bear flag
- Ascending triangle
- Descending triangle
- Symmetrical triangle
- Rectangle/range breakout
- Cup and handle, where the timeframe and data support it
- Head and shoulders
- Inverse head and shoulders
- Double top
- Double bottom
- Higher-high/higher-low trend continuation
- Lower-high/lower-low trend continuation
- Channel breakout
- Channel breakdown
- Rising wedge
- Falling wedge
- Broadening formation
- Support bounce
- Resistance rejection
- VWAP reclaim
- VWAP rejection
- Opening range breakout
- Opening range breakdown
- Failed breakout
- Failed breakdown
- Reversal pattern
- Momentum expansion
- Volume breakout

The pattern recognition must use actual OHLCV data and not simply ask an LLM to guess based on a stock name or a screenshot.

For every detected pattern, display:

- Pattern name
- Bullish / bearish / neutral
- Pattern stage: Forming / Confirmed / Failed / Completed
- Pattern detection time
- Relevant price levels
- Breakout level
- Breakdown level
- Confirmation conditions
- Invalidation level
- Target zone
- Expected outcome
- Probability of the predicted outcome
- Historical reliability, if sufficient sample size exists
- Supporting evidence
- Conflicting evidence
- Whether volume confirms the pattern

Clearly distinguish a pattern that is merely forming from a confirmed pattern.

Never present a pattern as confirmed if its confirmation criteria have not been met.

---

# PHASE 4 — PREDICTIVE CHART ANALYSIS

For every analysed stock, provide an AI prediction of the most likely upcoming price behaviour.

The analysis should include:

### Directional outcome

- Bullish
- Bearish
- Sideways
- Possible reversal
- Breakout
- Breakdown

### Predicted movement

- Expected price range
- Expected percentage movement
- Expected time horizon
- Probability of upside
- Probability of downside
- Probability of sideways movement

Probabilities must be mutually exclusive and sum to 100%.

Example:

UP: 58%

DOWN: 27%

SIDEWAYS: 15%

These numbers must be generated from the analytical system and validated against historical performance. Do not use arbitrary probabilities.

### Predictable chart outcome

Explain the most likely next chart scenario in practical terms.

Example:

"Price is consolidating above VWAP with increasing relative volume. A sustained move above ₹245.80 with volume confirmation may lead to ₹248–₹251. If price loses ₹243.60 and fails to reclaim VWAP, the bullish setup becomes invalid and downside toward ₹240 is possible."

Every prediction must include:

- Primary scenario
- Alternative scenario
- Bullish confirmation
- Bearish confirmation
- Invalidation
- Expected movement
- Probability
- Confidence
- Supporting technical evidence
- Supporting volume evidence
- Market context
- Catalyst
- Data freshness

Avoid generic statements such as "stock may go up or down."

Make the prediction specific, conditional and measurable.

---

# PHASE 5 — MULTIPLE INDEPENDENT AI ANALYSIS ENGINES

Implement genuine multi-model analysis.

Do not claim to use multiple AI models if the system merely makes multiple prompts to the same model.

Use multiple available LLM providers/models where configured.

Each model should independently analyse the same structured data without seeing the other models' conclusions initially.

## AI Model 1 — Technical Chart Analyst

Analyse:

- Candles
- Price action
- Indicators
- Trend
- Pattern recognition
- Support/resistance
- Breakout/breakdown probability

## AI Model 2 — News & Catalyst Analyst

Analyse:

- Breaking news
- Corporate announcements
- Results
- Orders
- Contracts
- Regulatory developments
- Government policies
- Sector developments
- Management announcements
- Material events

Estimate:

- Positive impact
- Negative impact
- Neutral impact
- Event materiality
- Expected price impact
- Whether the event is already priced in
- Catalyst duration
- Risk of reversal

## AI Model 3 — Market Context Analyst

Analyse:

- Overall market direction
- Market breadth
- Sector strength/weakness
- Stock relative strength
- Market regime
- Volatility
- Risk-on/risk-off conditions
- Index movement and correlation, where relevant

## AI Model 4 — Pattern & Probability Analyst

Independently analyse:

- Current chart structure
- Pattern recognition
- Historical pattern outcomes
- Similar historical setups
- Probable next price movement
- Pattern failure probability

## AI Model 5 — Risk & Counterargument Analyst

Act as an opposing analyst.

Challenge the proposed trade.

Look for:

- False breakout risk
- Weak volume
- Late entry
- Poor risk/reward
- Conflicting indicators
- Overextended price
- News uncertainty
- Market reversal risk
- Nearby resistance
- Nearby support
- Unfavourable volatility
- Liquidity concerns
- Alternative scenarios

## AI Model 6 — Final Decision Engine

Combine the independent analyses.

It must:

- Identify agreement and disagreement
- Reject unsupported claims
- Check data quality
- Validate price levels against actual market data
- Evaluate probability calibration
- Evaluate historical performance
- Consider risk/reward
- Consider liquidity
- Consider market context
- Decide whether the opportunity qualifies for the Top 6–7

Do not use simple majority voting as the only decision mechanism.

Weight models according to their historically validated performance and calibration.

If AI models disagree materially, lower confidence and display the disagreement.

If the data is inadequate, return:

**INSUFFICIENT DATA — NO TRADE SIGNAL.**

## AI transparency

Show a compact AI consensus summary:

- Technical AI: Bullish / Bearish / Neutral
- News AI: Positive / Negative / Neutral
- Market AI: Bullish / Bearish / Neutral
- Pattern AI: Pattern + expected outcome
- Risk AI: Acceptable / Elevated / Rejected
- Final AI consensus
- Confidence
- Agreement level
- Disagreement
- Reasons

Do not pretend every AI is a separate trained predictive model.

---

# PHASE 6 — HISTORICAL LEARNING SYSTEM

Build a genuine outcome-based learning and evaluation system.

Every prediction must be saved and later evaluated against actual market prices.

The learning system must not merely use the current price to evaluate old predictions.

## Store every prediction

Persist:

- Stock symbol
- Prediction timestamp
- Price at prediction
- Data snapshot
- Technical indicators
- Pattern
- Pattern stage
- Predicted direction
- Probability
- Expected price range
- Entry
- Stop-loss
- Targets
- Risk/reward
- News/catalyst
- AI model outputs
- Model disagreement
- Final prediction
- Model version
- Strategy version
- Market regime
- Outcome horizon
- Data source
- Data quality
- Prediction status

## Evaluate actual outcomes

For every prediction, calculate:

- Direction correct/incorrect
- Target reached
- Stop-loss reached
- Maximum favourable excursion
- Maximum adverse excursion
- Actual percentage movement
- Predicted versus actual movement
- Price-path error
- Time to target
- Time to invalidation
- Risk/reward outcome
- Prediction expiry

Track:

- Accuracy by stock
- Accuracy by pattern
- Accuracy by technical setup
- Accuracy by strategy
- Accuracy by AI model
- Accuracy by time of day
- Accuracy by market regime
- Accuracy by probability range
- Accuracy by news type
- Accuracy by sector
- BUY accuracy
- SHORT accuracy
- Sideways prediction accuracy

## Learning and improving

Use historical prediction results to improve:

- Pattern reliability
- Indicator weights
- Opportunity rankings
- Probability calibration
- Strategy performance
- Stock selection
- Time-of-day decisions
- Risk/reward filters
- Entry/exit quality

Use appropriate statistical and machine-learning methods where sufficient data exists.

Potential methods:

- Probability calibration
- Logistic regression
- Gradient boosting
- Feature weighting
- Historical pattern matching
- Time-series features
- Regime-specific models
- Walk-forward validation

Do not simply tell an LLM to "learn from previous trades."

Do not blindly train on a small dataset.

Do not automatically increase confidence after a few winning trades.

Prevent:

- Look-ahead bias
- Data leakage
- Survivorship bias
- Overfitting
- Using future prices in historical predictions
- Training on data that was used to evaluate the same model
- Artificially inflated accuracy

Maintain a model/strategy version history.

Every improvement should be tested against a separate chronological validation period before becoming active.

If a new model performs worse than the existing model, do not deploy it automatically.

---

# PHASE 7 — PREDICTION TRACKING AND IMMUTABLE HISTORY

Keep the existing Price Chart unchanged.

Add or improve the separate:

## PREDICTED LINE CHART

Save every generated prediction as an immutable historical snapshot.

Never overwrite, delete, replace or modify old prediction records simply because the prediction changed.

During market hours, generate predictions at the configured 15-minute intervals for tracked stocks.

Every prediction must contain:

- Timestamp
- Price at prediction
- Direction
- Probability
- Forecast price path
- Expected range
- Indicators
- Technical setup
- Detected pattern
- Market context
- News context
- AI analysis
- Data quality
- Model version

Overlay historical predictions with actual price movements.

Allow me to compare:

- Earlier predictions
- New predictions
- Actual price
- Bullish predictions
- Bearish predictions
- Pattern predictions
- Different AI model outputs

Store outcomes separately from the original prediction snapshot.

Historical predictions must remain unchanged.

---

# PHASE 8 — PUSH NOTIFICATION SYSTEM

Implement actual push notifications to my device.

Do not create only an in-app notification panel.

Use the appropriate secure push-notification architecture for the existing application, including service worker/PWA support where needed.

Implement:

- Notification permission flow
- Push subscription management
- Secure subscription storage
- Push notification delivery
- Notification click actions
- Deep links to the relevant stock analysis
- Delivery/error logs
- Retry handling
- Duplicate prevention
- Notification cooldowns
- Quiet/notification preferences
- Subscription recovery

Do not claim notifications are working unless they have been tested end-to-end.

---

# PHASE 9 — MANDATORY 9:30 AM DAILY MARKET SCAN

At exactly **9:30 AM IST on every NSE trading day**, perform a complete high-priority analysis of the current market.

Do not use a simple fixed stock list.

Scan the available market data and identify the best current opportunities.

Evaluate:

- Opening price action
- Gap-up stocks
- Gap-down stocks
- Opening range
- First 15-minute candle
- Volume expansion
- Relative volume
- VWAP
- Momentum
- Breakouts
- Breakdown setups
- Reversal opportunities
- Market breadth
- Sector strength
- Sector weakness
- News catalysts
- Corporate announcements
- Abnormal price movement
- Liquidity
- Technical patterns
- Risk/reward
- AI consensus
- Data quality

## 9:30 notification

Send me a push notification at 9:30 AM IST regardless of whether opportunities exist.

If opportunities qualify, the notification should include the best candidates, ranked by quality.

If no opportunities qualify, send:

**9:30 MARKET SCAN — NO HIGH-CONFIDENCE SETUPS FOUND**

Do not silently skip the notification when no stock qualifies.

## Notification format

Example:

PREDICTWISE — 9:30 MARKET SCAN

TOP OPPORTUNITIES

1. STOCK NAME (SYMBOL)
Direction: BUY
Probability: 76%
Entry: ₹XXX–₹XXX
Stop Loss: ₹XXX
Target: ₹XXX / ₹XXX
Risk/Reward: 1:2.4
Pattern: Opening Range Breakout
Confirmation: Volume expansion + VWAP
Reason: Strong relative strength, sector momentum and confirmed breakout.
Invalidation: Sustained move below ₹XXX.

2. STOCK NAME (SYMBOL)
Direction: SHORT
Probability: 72%
Entry: ₹XXX–₹XXX
Stop Loss: ₹XXX
Target: ₹XXX / ₹XXX
Pattern: Support Breakdown
Reason: Weak sector, volume expansion on breakdown and negative catalyst.

Only include qualifying opportunities.

Limit the initial notification to the best opportunities and avoid overwhelming me.

---

# PHASE 10 — CONTINUOUS INTRADAY ALERTS

Do not restrict notifications to 9:30 AM.

Monitor the market throughout NSE trading hours.

Send an alert whenever a new, genuinely high-quality opportunity emerges due to:

- Confirmed breakout
- Confirmed breakdown
- Volume surge
- Relative volume expansion
- Bullish reversal
- Bearish reversal
- VWAP reclaim
- VWAP breakdown
- Support breakout
- Resistance rejection
- Opening range breakout
- Opening range breakdown
- Failed breakout
- Failed breakdown
- Bullish pattern confirmation
- Bearish pattern confirmation
- Material corporate news
- Positive catalyst
- Negative catalyst
- Unexpected event
- Significant sector movement
- Unusual price movement
- Momentum shift
- Change in market regime
- Major change in a previously selected opportunity
- Previously recommended setup becoming invalid
- Target reached
- Stop-loss/invalidation reached

## Alert quality requirements

Do not send an alert merely because an indicator changed.

Alert only when the event is:

- Material
- Actionable
- Supported by actual data
- Confirmed or clearly labelled as developing
- Relevant to intraday trading
- Sufficiently liquid
- Supported by an acceptable risk/reward

Use cooldowns to prevent repeated notifications for the same setup.

However, allow a new alert when the setup materially changes or a new confirmation occurs.

## Intraday alert format

PREDICTWISE — LIVE OPPORTUNITY

Stock: NAME (SYMBOL)

Direction: BUY / SHORT

Probability: XX%

Pattern: Pattern name

Setup: Technical setup

Current Price: ₹XXX

Entry Zone: ₹XXX–₹XXX

Stop Loss: ₹XXX

Targets: ₹XXX / ₹XXX

Expected Horizon: XX minutes

Risk/Reward: X.X

Confirmation: What has just happened

Catalyst: News / volume / pattern / technical

Invalidation: What would make this trade invalid

Why now: Specific evidence

Risk: Specific counterargument

AI Consensus: X/X models agree

Data Status: Live / Delayed / Incomplete

Only send actionable, high-quality alerts.

Do not send notifications for weak setups.

---

# PHASE 11 — NEWS AND EVENT INTELLIGENCE

Improve the existing news engine.

Continuously monitor credible sources for:

- NSE announcements
- BSE announcements where relevant
- Company filings
- Corporate announcements
- Results
- Order wins
- Contracts
- Mergers and acquisitions
- Fundraising
- Promoter actions
- Regulatory developments
- SEBI developments
- RBI developments
- Government announcements
- Sector news
- Major economic developments
- Legal or regulatory issues
- Unexpected negative events

For every relevant news event:

1. Identify the affected stock.
2. Verify the event.
3. Determine whether the news is genuinely material.
4. Estimate bullish, bearish or neutral impact.
5. Determine whether the impact is short-term or longer-term.
6. Estimate potential intraday price impact.
7. Analyse volume and price response.
8. Determine whether the news may already be priced in.
9. Identify related stocks, if justified.
10. Validate the opportunity using technical data.
11. Generate a notification only if it meets the quality threshold.

Do not generate BUY/SHORT signals from headlines alone.

---

# PHASE 12 — MARKET REGIME DETECTION

Determine the current intraday market regime.

Possible regimes:

- Strong bullish
- Strong bearish
- Range-bound
- High volatility
- Low volatility
- Momentum-driven
- Reversal-prone
- News-driven
- Sector rotation
- Uncertain

The regime must affect:

- Opportunity selection
- Technical setup weighting
- Probability
- Stop-loss
- Risk/reward
- Alert frequency
- Strategy selection

For example, avoid applying a breakout strategy aggressively during a choppy range-bound session if historical performance demonstrates that it performs poorly under that condition.

---

# PHASE 13 — RISK ENGINE

Do not focus exclusively on prediction accuracy.

A system can predict direction correctly but still generate losing trades.

Evaluate:

- Risk/reward
- Entry quality
- Stop-loss placement
- Volatility
- Liquidity
- Spread, where available
- Position sizing
- Maximum risk
- Daily loss limit
- Exposure
- Correlated positions
- Overtrading
- Late entries
- Risk of false breakout

Clearly distinguish:

- High directional probability
- High-quality trade
- High expected value
- Low-risk trade

These are not the same thing.

Reject opportunities that have poor risk/reward even if directional probability appears high.

Use my existing risk settings where configured. Do not silently modify my capital, risk limits or trading rules.

---

# PHASE 14 — TOP OPPORTUNITIES DASHBOARD

Create a clean dashboard focused on decision-making.

Sections:

### 1. Market Overview

- Market status
- Current market regime
- Market breadth
- Strong sectors
- Weak sectors
- Volatility
- Major catalysts

### 2. Top 6–7 Intraday Opportunities

Ranked list of the highest-quality current opportunities.

### 3. Bullish Opportunities

Stocks with validated BUY setups.

### 4. Bearish Opportunities

Stocks with validated SHORT setups.

### 5. Emerging Setups

Developing patterns and setups that are not yet confirmed.

### 6. Live Alerts

Important events and changes.

### 7. Prediction Accuracy

Actual historical performance.

### 8. Learning & Model Performance

Performance of patterns, strategies and models.

### 9. No-Trade Zone

Stocks rejected and why.

---

# PHASE 15 — REDUCE MARKETING AND WEBSITE CONTENT

This is a personal trading application.

Remove unnecessary marketing language, promotional banners, sales-style copy, slogans, feature advertisements, excessive descriptions, decorative cards and generic AI-generated content.

Do not use phrases such as:

- "Unlock the power"
- "Revolutionary trading intelligence"
- "Your ultimate trading companion"
- "Take your trading to the next level"
- "Discover the future"
- "AI-powered insights that empower you"

Do not add testimonials, pricing, subscription plans, marketing pages, sales funnels or promotional content.

The UI should feel like a professional personal trading workstation.

Use concise labels and practical information.

Prioritize:

- Data
- Charts
- Signals
- Probabilities
- Technical setups
- Patterns
- Risk
- Notifications
- Actual performance

Use compact, clean layouts.

Every screen should answer:

1. What is happening?
2. What stock is worth watching?
3. What is the likely direction?
4. What is the probability?
5. What is the setup?
6. What is the entry?
7. What is the stop-loss?
8. What is the target?
9. What would invalidate the trade?
10. Why should I trust or distrust the prediction?

Remove unnecessary content that does not help answer these questions.

---

# PHASE 16 — PERFORMANCE, ACCURACY AND TRANSPARENCY

The system must never fabricate:

- Prices
- Volume
- News
- Candles
- Indicators
- Patterns
- Probability
- Historical accuracy
- Model agreement
- Backtesting results
- Data-source availability

Display data freshness and data source clearly.

Use actual market data.

If a feed is delayed, label it.

If data is incomplete, reduce confidence or reject the prediction.

If a pattern has too little historical evidence, label it:

**SAMPLE TOO SMALL**

If a strategy has not been validated, label it:

**UNBACKTESTED**

If prediction accuracy cannot be established, do not display an invented accuracy percentage.

Do not artificially increase confidence to make the dashboard look more useful.

---

# PHASE 17 — IMPLEMENTATION STRATEGY

Implement in controlled phases.

## Priority 1 — Reliability

Fix scheduler, queue, persistence, security, data validation, API failures and tests.

## Priority 2 — Live scanning

Build the dynamic stock universe and continuous scanner.

## Priority 3 — Top 6–7 opportunity ranking

Build a reliable dynamic shortlist without forcing recommendations.

## Priority 4 — AI technical setup

Generate detailed technical setups and actual chart-pattern recognition for every stock.

## Priority 5 — Multiple independent AI engines

Implement true independent analyses, consensus, disagreement and risk challenges.

## Priority 6 — Push notifications

Implement the 9:30 AM scan and continuous high-quality intraday alerts.

## Priority 7 — Prediction tracking

Record immutable predictions and evaluate them against subsequent real prices.

## Priority 8 — Learning system

Improve probabilities, pattern recognition and rankings using validated historical outcomes.

## Priority 9 — Personal workstation UI

Remove marketing-style content and optimize the interface for fast trading decisions.

Do not implement all phases superficially.

Implement actual backend functionality, database changes, frontend components, scheduled processes, notifications and tests.

---

# FINAL ACCEPTANCE CRITERIA

Before marking this upgrade complete, verify all of the following:

- The scheduler actually executes jobs.
- Scheduler failures are visible.
- Jobs survive or recover from restarts.
- Database persistence is verified.
- Predictions persist after reload and server restart.
- The system scans a broad eligible NSE universe.
- The Top 6–7 list updates dynamically.
- It never forces recommendations.
- Every stock has an AI technical setup.
- Actual chart patterns are detected from real OHLCV data.
- Forming and confirmed patterns are differentiated.
- Patterns have confirmation and invalidation levels.
- Probabilities are evidence-based and calibrated when sufficient data exists.
- Multiple AI models independently analyse data.
- AI disagreement is visible.
- Risk analysis challenges every proposed trade.
- Every prediction is saved immutably.
- Every prediction is evaluated using future actual prices only.
- Learning uses proper chronological validation.
- The 9:30 AM IST notification runs every NSE trading day.
- The 9:30 notification is sent even when no opportunities exist.
- Intraday alerts work throughout market hours.
- Duplicate notifications are prevented.
- Notifications contain actionable information.
- Push notifications work on my actual device.
- Notification permissions and subscription recovery work.
- Data freshness is visible.
- News is verified and linked to actual market impact.
- Failed data sources are visible.
- Marketing content is removed.
- Tests pass.
- Production build passes.
- No mock or synthetic market data is used in production.
- No fake backtest or accuracy claims exist.
- All experimental models are clearly labelled.
- The app remains usable when AI or data providers fail.

---

# FINAL INSTRUCTION

First audit the current implementation and existing features.

Do not remove working functionality.

Do not create duplicate engines or duplicate scheduler systems.

Do not make unnecessary UI changes outside the requirements.

Do not stop after creating a plan or mockup.

Implement the changes in the existing codebase, test them, fix issues found, and verify actual end-to-end behaviour.

If a feature cannot be completed due to an API, provider, permission, subscription or deployment limitation, implement the parts that are possible, clearly document the exact limitation and do not pretend the feature works.

At the end, provide a concise implementation report containing:

1. What was implemented
2. What existing bugs were fixed
3. Which AI models/providers are actually integrated
4. Which market data sources are actually working
5. Whether 9:30 AM notification is verified
6. Whether live intraday push notifications are verified
7. Whether the Top 6–7 scanner is working
8. Whether technical pattern detection is working
9. Whether historical prediction tracking is working
10. What tests were run and their results
11. Remaining limitations
12. Features that are still UNBACKTESTED
13. Any database migrations or configuration required

Do not claim predictive accuracy improvements without real out-of-sample or walk-forward evidence.

The objective is a reliable personal trading intelligence system that helps me make better decisions through continuous data analysis, technical setups, probability-based predictions, notifications and transparent learning—not a visually impressive website that makes unverified predictions.
