-- Phase 3: Own Candle Database (1m/5m/15m/1d), Signal-Time Feature/Outcome Dataset,
-- and Chronological Walk-Forward Validation Runs

-- 1. Persistent OHLCV Candle Database (1m / 5m / 15m / 1d)
CREATE TABLE IF NOT EXISTS public.market_candles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL CHECK (timeframe IN ('1m', '5m', '15m', '1d')),
  ts_ms BIGINT NOT NULL,
  bar_time TIMESTAMPTZ NOT NULL,
  open DOUBLE PRECISION NOT NULL,
  high DOUBLE PRECISION NOT NULL,
  low DOUBLE PRECISION NOT NULL,
  close DOUBLE PRECISION NOT NULL,
  volume BIGINT NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (symbol, timeframe, ts_ms)
);

CREATE INDEX IF NOT EXISTS idx_market_candles_sym_tf_ts
  ON public.market_candles (symbol, timeframe, ts_ms DESC);

-- 2. Immutable Signal-Time Feature & Outcome Dataset (strictly point-in-time features)
CREATE TABLE IF NOT EXISTS public.signal_feature_outcomes (
  id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL CHECK (timeframe IN ('1m', '5m', '15m', '1d')),
  strategy_id TEXT NOT NULL,
  model_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('BUY', 'SHORT')),
  regime TEXT NOT NULL,
  signal_ts_ms BIGINT NOT NULL,
  signal_time TIMESTAMPTZ NOT NULL,
  entry_ts_ms BIGINT,
  entry_price DOUBLE PRECISION NOT NULL,
  stop_loss DOUBLE PRECISION NOT NULL,
  target1 DOUBLE PRECISION NOT NULL,
  predicted_prob_win DOUBLE PRECISION NOT NULL,
  features_json JSONB NOT NULL,
  outcome TEXT CHECK (outcome IN ('PENDING', 'WIN_T1', 'SL_HIT', 'GAP_THROUGH_SL', 'EXPIRED')),
  actual_win BOOLEAN,
  quantity INTEGER,
  gross_pnl_inr DOUBLE PRECISION,
  costs_inr DOUBLE PRECISION,
  net_pnl_inr DOUBLE PRECISION,
  r_multiple DOUBLE PRECISION,
  exit_ts_ms BIGINT,
  split_bucket TEXT CHECK (split_bucket IN ('TRAIN', 'VALIDATION', 'TEST', 'LIVE')),
  logged_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_signal_feature_outcomes_sym_ts
  ON public.signal_feature_outcomes (symbol, signal_ts_ms DESC);
CREATE INDEX IF NOT EXISTS idx_signal_feature_outcomes_strategy
  ON public.signal_feature_outcomes (strategy_id, split_bucket);

-- 3. Stored Chronological Walk-Forward Validation Runs & Auto-Disable Registry
CREATE TABLE IF NOT EXISTS public.walkforward_validation_runs (
  id TEXT PRIMARY KEY,
  timeframe TEXT NOT NULL,
  symbols TEXT[] NOT NULL,
  total_bars_evaluated INTEGER NOT NULL,
  train_bars INTEGER NOT NULL,
  validation_bars INTEGER NOT NULL,
  test_bars INTEGER NOT NULL,
  auto_disabled_strategies TEXT[] NOT NULL DEFAULT '{}',
  logistic_beats_baselines BOOLEAN NOT NULL DEFAULT FALSE,
  report_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_walkforward_runs_created
  ON public.walkforward_validation_runs (created_at DESC);
