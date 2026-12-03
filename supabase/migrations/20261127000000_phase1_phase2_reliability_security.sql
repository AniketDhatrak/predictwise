-- PredictWise Phase 1 (Reliability) & Phase 2 (Security) Migration
-- Strictly additive & idempotent.
-- 1. Model version registry + timestamp/delay/gap telemetry on prediction_snapshots
-- 2. Watchlist priority on tracked_symbols + scheduler_job_logs table
-- 3. Cross-instance atomic per-user API rate limiting (api_rate_limits + RPC)
-- 4. Strict per-user RLS enforcement on paper_trades & push_subscriptions

-- 1. Model Versions Registry
CREATE TABLE IF NOT EXISTS public.model_versions (
  version TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  validation_status TEXT NOT NULL DEFAULT 'UNBACKTESTED'
    CHECK (validation_status IN ('UNBACKTESTED', 'EXPERIMENTAL', 'CALIBRATED', 'RETIRED')),
  feature_schema_version TEXT NOT NULL DEFAULT 'v2.1',
  deployed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.model_versions (version, description, validation_status, feature_schema_version)
VALUES (
  'pw-causal-15m-v2.1',
  'Closed-candle causal OHLCV 15m projection engine (EMA9/20, Session VWAP, Wilder RSI/ATR/ADX, MACD, RVOL)',
  'UNBACKTESTED',
  'closed-ohlcv-v2.1'
)
ON CONFLICT (version) DO NOTHING;

-- 2. Extend prediction_snapshots with model_version & full input timestamp/delay/gap provenance
-- (DDL ALTER TABLE ADD COLUMN does not trigger row-level immutability triggers)
ALTER TABLE public.prediction_snapshots
  ADD COLUMN IF NOT EXISTS model_version TEXT NOT NULL DEFAULT 'pw-causal-15m-v2.1',
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_completed_candle_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delay_ms INTEGER,
  ADD COLUMN IF NOT EXISTS missing_candle_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS live_quote_price NUMERIC(14, 4),
  ADD COLUMN IF NOT EXISTS live_quote_timestamp TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_prediction_snapshots_one_per_slot
  ON public.prediction_snapshots (symbol, session_date_ist, slot_time_ist, trigger_type)
  WHERE trigger_type = 'SCHEDULED_15M';

-- 3. Priority & Watchlist Support on tracked_symbols (removes 25-symbol cap)
ALTER TABLE public.tracked_symbols
  ADD COLUMN IF NOT EXISTS is_watchlist BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS priority INTEGER NOT NULL DEFAULT 50;

CREATE INDEX IF NOT EXISTS idx_tracked_symbols_priority
  ON public.tracked_symbols (is_watchlist DESC, priority DESC, last_analysed_at DESC);

-- 4. Missed-slot recovery tracking & Scheduler Job Logs
ALTER TABLE public.prediction_missed_slots
  ADD COLUMN IF NOT EXISTS recovered BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recovered_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.scheduler_job_logs (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  session_date_ist DATE NOT NULL,
  slot_time_ist TEXT NOT NULL,
  reason TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'RETRYING', 'SUCCEEDED', 'FAILED_MISSED')),
  attempt SMALLINT NOT NULL DEFAULT 1,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scheduler_job_logs_recorded
  ON public.scheduler_job_logs (recorded_at DESC);

-- 5. Cross-Instance Per-User Rate Limiting Table + Atomic RPC
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_bucket_key TEXT,
  p_window_seconds INTEGER,
  p_max_requests INTEGER
)
RETURNS TABLE (
  allowed BOOLEAN,
  current_count INTEGER,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_window INTERVAL := make_interval(secs => GREATEST(1, p_window_seconds));
  v_row public.api_rate_limits%ROWTYPE;
  v_elapsed INTEGER;
BEGIN
  INSERT INTO public.api_rate_limits (bucket_key, window_start, request_count, updated_at)
  VALUES (p_bucket_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
    SET
      request_count = CASE
        WHEN public.api_rate_limits.window_start + v_window <= v_now THEN 1
        ELSE public.api_rate_limits.request_count + 1
      END,
      window_start = CASE
        WHEN public.api_rate_limits.window_start + v_window <= v_now THEN v_now
        ELSE public.api_rate_limits.window_start
      END,
      updated_at = v_now
  RETURNING * INTO v_row;

  v_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (v_now - v_row.window_start))::INTEGER);

  RETURN QUERY SELECT
    (v_row.request_count <= p_max_requests) AS allowed,
    v_row.request_count AS current_count,
    GREATEST(1, p_window_seconds - v_elapsed) AS retry_after_seconds;
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- 6. Strict RLS Hardening (Authenticated read for shared market telemetry, strict per-user ownership for personal tables)
ALTER TABLE public.model_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduler_job_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read model_versions" ON public.model_versions;
CREATE POLICY "Authenticated read model_versions" ON public.model_versions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated read scheduler_job_logs" ON public.scheduler_job_logs;
CREATE POLICY "Authenticated read scheduler_job_logs" ON public.scheduler_job_logs
  FOR SELECT TO authenticated USING (true);

-- Harden paper_trades & push_subscriptions: strict auth.uid() = user_id with non-null user_id
DROP POLICY IF EXISTS "Users manage own paper_trades" ON public.paper_trades;
CREATE POLICY "Users select own paper_trades" ON public.paper_trades
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own paper_trades" ON public.paper_trades
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND user_id IS NOT NULL);
CREATE POLICY "Users update own paper_trades" ON public.paper_trades
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own paper_trades" ON public.paper_trades
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own push_subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users select own push_subscriptions" ON public.push_subscriptions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own push_subscriptions" ON public.push_subscriptions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND user_id IS NOT NULL);
CREATE POLICY "Users update own push_subscriptions" ON public.push_subscriptions
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own push_subscriptions" ON public.push_subscriptions
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Restrict prediction & market tables to authenticated users (service_role bypasses RLS for writes)
DROP POLICY IF EXISTS "Public read tracked_symbols" ON public.tracked_symbols;
CREATE POLICY "Authenticated read tracked_symbols" ON public.tracked_symbols
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Public read prediction_snapshots" ON public.prediction_snapshots;
CREATE POLICY "Authenticated read prediction_snapshots" ON public.prediction_snapshots
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Public read prediction_outcomes" ON public.prediction_outcomes;
CREATE POLICY "Authenticated read prediction_outcomes" ON public.prediction_outcomes
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Public read prediction_missed_slots" ON public.prediction_missed_slots;
CREATE POLICY "Authenticated read prediction_missed_slots" ON public.prediction_missed_slots
  FOR SELECT TO authenticated USING (true);
