-- PredictWise Ultimate Accuracy & Trading Intelligence Schema + Hardened RLS Migration
-- Extends existing Supabase tables and closes permissive public write policies.

-- 1. Verified OHLCV Candles Cache
CREATE TABLE IF NOT EXISTS public.ohlcv_candles (
  id BIGSERIAL PRIMARY KEY,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL CHECK (timeframe IN ('1m', '5m', '15m', '1d')),
  candle_ts TIMESTAMPTZ NOT NULL,
  open NUMERIC(14, 4) NOT NULL CHECK (open > 0),
  high NUMERIC(14, 4) NOT NULL CHECK (high >= open AND high >= close),
  low NUMERIC(14, 4) NOT NULL CHECK (low <= open AND low <= close AND low > 0),
  close NUMERIC(14, 4) NOT NULL CHECK (close > 0),
  volume BIGINT NOT NULL DEFAULT 0 CHECK (volume >= 0),
  source TEXT NOT NULL,
  is_delayed BOOLEAN NOT NULL DEFAULT false,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (symbol, timeframe, candle_ts)
);

-- 2. Verified Market Snapshots & Breadth
CREATE TABLE IF NOT EXISTS public.market_snapshots (
  id BIGSERIAL PRIMARY KEY,
  snapshot_ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  nifty_price NUMERIC(14, 2),
  bank_nifty_price NUMERIC(14, 2),
  sensex_price NUMERIC(14, 2),
  india_vix NUMERIC(8, 2),
  breadth_advancers INTEGER,
  breadth_decliners INTEGER,
  market_regime TEXT,
  source TEXT NOT NULL,
  is_delayed BOOLEAN NOT NULL DEFAULT true
);

-- 3. Verified News Events & Historical Event Analogues
CREATE TABLE IF NOT EXISTS public.news_events (
  id TEXT PRIMARY KEY,
  headline TEXT NOT NULL,
  summary TEXT,
  source TEXT NOT NULL,
  source_url TEXT,
  trust_tier TEXT NOT NULL CHECK (trust_tier IN ('OFFICIAL_EXCHANGE', 'REGULATORY', 'REPUTABLE_NEWS', 'UNVERIFIED_SOCIAL')),
  event_type TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('P1', 'P2', 'P3', 'P4')),
  materiality_score SMALLINT CHECK (materiality_score BETWEEN 1 AND 10),
  direct_symbols TEXT[] NOT NULL DEFAULT '{}',
  indirect_symbols TEXT[] NOT NULL DEFAULT '{}',
  sector TEXT,
  priced_in_status TEXT,
  published_at TIMESTAMPTZ NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Intraday Trade Signals & Four-Layer Evidence
CREATE TABLE IF NOT EXISTS public.trade_signals (
  id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('BUY', 'SHORT')),
  strategy_id TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('SETUP FORMING', 'BREAKOUT DETECTED', 'CONFIRMED', 'ENTRY READY', 'INVALIDATED / EXPIRED')),
  entry_trigger NUMERIC(14, 2) NOT NULL,
  stop_loss NUMERIC(14, 2) NOT NULL,
  target_1 NUMERIC(14, 2) NOT NULL,
  target_2 NUMERIC(14, 2) NOT NULL,
  risk_reward_t1 NUMERIC(6, 2) NOT NULL,
  prob_t1_before_sl NUMERIC(5, 2),
  prob_t2_before_sl NUMERIC(5, 2),
  prob_sl_first NUMERIC(5, 2),
  prob_neither NUMERIC(5, 2),
  sample_size INTEGER NOT NULL DEFAULT 0,
  is_experimental BOOLEAN NOT NULL DEFAULT true,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

-- 5. User-Owned Paper Trades & Calibration Outcomes
CREATE TABLE IF NOT EXISTS public.paper_trades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('BUY', 'SHORT')),
  strategy_id TEXT NOT NULL,
  entry_price NUMERIC(14, 2) NOT NULL,
  stop_loss NUMERIC(14, 2) NOT NULL,
  target_1 NUMERIC(14, 2) NOT NULL,
  target_2 NUMERIC(14, 2) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  predicted_prob_win NUMERIC(5, 4) NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  exit_price NUMERIC(14, 2),
  gross_pnl_inr NUMERIC(14, 2),
  costs_inr NUMERIC(14, 2),
  net_pnl_inr NUMERIC(14, 2),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

-- 6. Web Push Subscriptions & Notification Delivery Logs
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT UNIQUE NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  watchlist TEXT[] NOT NULL DEFAULT '{}',
  min_priority TEXT NOT NULL DEFAULT 'P2',
  quiet_hours_start_ist SMALLINT NOT NULL DEFAULT 22,
  quiet_hours_end_ist SMALLINT NOT NULL DEFAULT 8,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.provider_health (
  provider_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  latency_ms INTEGER,
  last_success_at TIMESTAMPTZ,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Strict RLS Hardening (Least Privilege: Service Role writes market/calibration tables; users own personal rows)
ALTER TABLE public.ohlcv_candles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paper_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_health ENABLE ROW LEVEL SECURITY;

-- Public read-only access for verified market telemetry (writes strictly restricted to service_role)
DROP POLICY IF EXISTS "Public read ohlcv_candles" ON public.ohlcv_candles;
CREATE POLICY "Public read ohlcv_candles" ON public.ohlcv_candles FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read market_snapshots" ON public.market_snapshots;
CREATE POLICY "Public read market_snapshots" ON public.market_snapshots FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read news_events" ON public.news_events;
CREATE POLICY "Public read news_events" ON public.news_events FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read trade_signals" ON public.trade_signals;
CREATE POLICY "Public read trade_signals" ON public.trade_signals FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read provider_health" ON public.provider_health;
CREATE POLICY "Public read provider_health" ON public.provider_health FOR SELECT USING (true);

-- User-scoped ownership policies for paper_trades & push_subscriptions
DROP POLICY IF EXISTS "Users manage own paper_trades" ON public.paper_trades;
CREATE POLICY "Users manage own paper_trades" ON public.paper_trades
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own push_subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users manage own push_subscriptions" ON public.push_subscriptions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Revoke overly permissive anonymous write policies on existing predictions table if present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'predictions') THEN
    EXECUTE 'ALTER TABLE public.predictions ADD COLUMN IF NOT EXISTS direction_correct BOOLEAN';
    EXECUTE 'ALTER TABLE public.predictions ADD COLUMN IF NOT EXISTS horizon_date DATE';
    EXECUTE 'ALTER TABLE public.predictions ADD COLUMN IF NOT EXISTS brier_score NUMERIC(6,4)';
    EXECUTE 'DROP POLICY IF EXISTS "Anyone can insert predictions" ON public.predictions';
    EXECUTE 'DROP POLICY IF EXISTS "Anyone can update predictions" ON public.predictions';
  END IF;
END $$;
