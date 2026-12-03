-- PredictWise Phase 0: Reliability, Schema Consistency & RLS Hardening Migration
-- Strictly additive & idempotent.
-- 1. Reconciles `scheduler_job_logs` columns and status CHECK constraint with `predictionStore.ts`.
-- 2. Reconciles `model_versions` columns (`engine_type`, `calibration_status`, `created_at`) with `predictionStore.ts`.
-- 3. Expands `prediction_snapshots.direction` CHECK constraint to support both `NEUTRAL` and `SIDEWAYS`.
-- 4. Enables Row Level Security (RLS) on all Phase 3 & Phase 5 tables so anon browser keys cannot read/write directly.

-- 1. Reconcile public.scheduler_job_logs schema with server/predictionStore.ts
ALTER TABLE public.scheduler_job_logs
  ADD COLUMN IF NOT EXISTS job_key TEXT,
  ADD COLUMN IF NOT EXISTS trigger_type TEXT NOT NULL DEFAULT 'SCHEDULED_15M',
  ADD COLUMN IF NOT EXISTS model_version TEXT NOT NULL DEFAULT 'pw-causal-15m-v2.1',
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Backfill job_key from legacy job_id if any rows exist
UPDATE public.scheduler_job_logs
  SET job_key = COALESCE(job_key, job_id),
      trigger_type = COALESCE(trigger_type, reason, 'SCHEDULED_15M'),
      error_message = COALESCE(error_message, error),
      created_at = COALESCE(created_at, recorded_at, now())
  WHERE job_key IS NULL;

-- Make legacy NOT NULL columns default-safe when writing via canonical columns
ALTER TABLE public.scheduler_job_logs
  ALTER COLUMN job_id SET DEFAULT '',
  ALTER COLUMN reason SET DEFAULT 'SCHEDULED_15M';

-- Replace restrictive status CHECK constraint so both queue states and scheduler log states are valid
ALTER TABLE public.scheduler_job_logs
  DROP CONSTRAINT IF EXISTS scheduler_job_logs_status_check;

ALTER TABLE public.scheduler_job_logs
  ADD CONSTRAINT scheduler_job_logs_status_check
  CHECK (status IN (
    'COMPLETED',
    'SKIPPED_IDEMPOTENT',
    'RETRY_SCHEDULED',
    'FAILED',
    'BLOCKED',
    'QUEUED',
    'RUNNING',
    'RETRYING',
    'SUCCEEDED',
    'FAILED_MISSED'
  ));

CREATE INDEX IF NOT EXISTS idx_scheduler_job_logs_created_at
  ON public.scheduler_job_logs (created_at DESC);

-- 2. Reconcile public.model_versions schema with server/predictionStore.ts
ALTER TABLE public.model_versions
  ADD COLUMN IF NOT EXISTS engine_type TEXT NOT NULL DEFAULT 'rule-causal-15m',
  ADD COLUMN IF NOT EXISTS calibration_status TEXT NOT NULL DEFAULT 'UNBACKTESTED',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.model_versions
  SET calibration_status = COALESCE(calibration_status, validation_status, 'UNBACKTESTED'),
      created_at = COALESCE(created_at, deployed_at, now())
  WHERE calibration_status IS NULL OR created_at IS NULL;

-- 3. Allow both NEUTRAL and SIDEWAYS in prediction_snapshots.direction
ALTER TABLE public.prediction_snapshots
  DROP CONSTRAINT IF EXISTS prediction_snapshots_direction_check;

ALTER TABLE public.prediction_snapshots
  ADD CONSTRAINT prediction_snapshots_direction_check
  CHECK (direction IN ('BULLISH', 'BEARISH', 'NEUTRAL', 'SIDEWAYS'));

-- 4. Enable Row Level Security on all Phase 3 & Phase 5 tables (server uses service_role; block direct anon access)
ALTER TABLE public.market_candles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signal_feature_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.walkforward_validation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auto_paper_portfolios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_policy_settings ENABLE ROW LEVEL SECURITY;
