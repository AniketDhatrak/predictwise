-- PredictWise Universal Stock Analysis & Immutable 15-Minute Prediction History Migration
-- Safe additive migration: creates tracked_symbols, immutable prediction_snapshots,
-- separate prediction_outcomes, and missed_prediction_intervals with strict RLS.

-- 1. Tracked NSE Symbols Registry (populated whenever any stock is searched, opened, or analysed)
CREATE TABLE IF NOT EXISTS public.tracked_symbols (
  symbol TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sector TEXT NOT NULL DEFAULT 'NSE',
  auto_schedule_15m BOOLEAN NOT NULL DEFAULT true,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_analysed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Immutable 15-Minute Prediction Snapshots (Append-Only Ledger)
CREATE TABLE IF NOT EXISTS public.prediction_snapshots (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  sector TEXT NOT NULL DEFAULT 'NSE',
  session_date_ist DATE NOT NULL,
  slot_time_ist TEXT NOT NULL,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('SCHEDULED_15M', 'ON_DEMAND', 'CAUSAL_BACKFILL')),
  generated_at TIMESTAMPTZ NOT NULL,
  horizon_minutes SMALLINT NOT NULL DEFAULT 15 CHECK (horizon_minutes > 0),
  horizon_start_at TIMESTAMPTZ NOT NULL,
  horizon_end_at TIMESTAMPTZ NOT NULL,
  start_price NUMERIC(14, 4) NOT NULL CHECK (start_price > 0),
  target_price NUMERIC(14, 4) NOT NULL CHECK (target_price > 0),
  expected_range_low NUMERIC(14, 4) NOT NULL CHECK (expected_range_low > 0),
  expected_range_high NUMERIC(14, 4) NOT NULL CHECK (expected_range_high >= expected_range_low),
  projected_path_json JSONB NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('BULLISH', 'BEARISH', 'NEUTRAL')),
  probability_pct NUMERIC(5, 2) NOT NULL CHECK (probability_pct BETWEEN 0 AND 100),
  confidence_score SMALLINT NOT NULL CHECK (confidence_score BETWEEN 0 AND 100),
  strategy_id TEXT NOT NULL,
  strategy_name TEXT NOT NULL,
  indicators_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  market_context_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  data_source TEXT NOT NULL,
  data_timestamp TIMESTAMPTZ NOT NULL,
  data_quality_flags TEXT[] NOT NULL DEFAULT '{}',
  rationale TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prediction_snapshots_symbol_session
  ON public.prediction_snapshots (symbol, session_date_ist DESC, generated_at ASC);

CREATE INDEX IF NOT EXISTS idx_prediction_snapshots_horizon_end
  ON public.prediction_snapshots (horizon_end_at DESC);

-- Physically enforce immutability: block UPDATE and DELETE on prediction_snapshots at the DB level
CREATE OR REPLACE FUNCTION public.prevent_prediction_snapshot_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'prediction_snapshots rows are strictly immutable and cannot be updated or deleted (snapshot id=%)', OLD.id;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_prediction_snapshots ON public.prediction_snapshots;
CREATE TRIGGER trg_immutable_prediction_snapshots
  BEFORE UPDATE OR DELETE ON public.prediction_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_prediction_snapshot_mutation();

-- 3. Separate Causal Outcome Evaluations (Never mutates the original forecast snapshot)
CREATE TABLE IF NOT EXISTS public.prediction_outcomes (
  snapshot_id TEXT PRIMARY KEY REFERENCES public.prediction_snapshots(id) ON DELETE RESTRICT,
  symbol TEXT NOT NULL,
  session_date_ist DATE NOT NULL,
  slot_time_ist TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'CORRECT', 'PARTIALLY_CORRECT', 'INCORRECT', 'EXPIRED')),
  completed BOOLEAN NOT NULL DEFAULT false,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actual_end_price NUMERIC(14, 4),
  actual_high_in_horizon NUMERIC(14, 4),
  actual_low_in_horizon NUMERIC(14, 4),
  actual_move_pct NUMERIC(8, 4),
  predicted_move_pct NUMERIC(8, 4),
  actual_path_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  price_error_inr NUMERIC(14, 4),
  price_error_pct NUMERIC(8, 4),
  path_mae_pct NUMERIC(8, 4),
  direction_correct BOOLEAN,
  within_expected_range BOOLEAN,
  brier_score NUMERIC(6, 4),
  notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_prediction_outcomes_symbol_status
  ON public.prediction_outcomes (symbol, status, session_date_ist DESC);

-- 4. Missed Scheduler Interval Telemetry (for honest gap tracking)
CREATE TABLE IF NOT EXISTS public.prediction_missed_slots (
  id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  session_date_ist DATE NOT NULL,
  slot_time_ist TEXT NOT NULL,
  reason TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Least-Privilege RLS (Public read-only; writes strictly restricted to service_role)
ALTER TABLE public.tracked_symbols ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prediction_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prediction_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prediction_missed_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read tracked_symbols" ON public.tracked_symbols;
CREATE POLICY "Public read tracked_symbols" ON public.tracked_symbols FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read prediction_snapshots" ON public.prediction_snapshots;
CREATE POLICY "Public read prediction_snapshots" ON public.prediction_snapshots FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read prediction_outcomes" ON public.prediction_outcomes;
CREATE POLICY "Public read prediction_outcomes" ON public.prediction_outcomes FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read prediction_missed_slots" ON public.prediction_missed_slots;
CREATE POLICY "Public read prediction_missed_slots" ON public.prediction_missed_slots FOR SELECT USING (true);
