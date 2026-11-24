# Intraday Intelligence Upgrade

- [x] Audit current data, recommendation, chart, and intraday paths; record feed and validation gaps.
- [ ] Correct intraday timestamps and use provider volume instead of synthetic chart data.
- [ ] Remove mock-backed recommendations and disable unvalidated intraday signals until an authorized feed is configured.
- [ ] Add tested position sizing and hard risk-limit planning.
- [ ] Connect a licensed 1-minute/5-minute NSE candle provider (waiting for provider choice/credentials).
- [ ] After provider access: build the server-side strategy scanner, immutable prediction/outcome tracking, calibrated probabilities, source health, and alerts.
- [ ] After provider access: add backtesting and performance views using out-of-sample outcomes only.