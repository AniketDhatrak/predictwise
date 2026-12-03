-- Phase 5: Automatic Paper Portfolios, Trade Journal & Smart Push Alert Policy

CREATE TABLE IF NOT EXISTS public.auto_paper_portfolios (
  id TEXT PRIMARY KEY,
  portfolio_id TEXT NOT NULL CHECK (portfolio_id IN ('CONSERVATIVE', 'STANDARD', 'AGGRESSIVE')),
  symbol TEXT NOT NULL,
  status TEXT NOT NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auto_paper_portfolios_pid_opened
  ON public.auto_paper_portfolios (portfolio_id, opened_at DESC);

CREATE TABLE IF NOT EXISTS public.trade_journal_entries (
  id TEXT PRIMARY KEY,
  trade_id TEXT,
  portfolio_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_trade_journal_symbol_updated
  ON public.trade_journal_entries (symbol, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.alert_policy_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  per_symbol_cooldown_minutes INTEGER NOT NULL DEFAULT 30,
  category_cooldown_minutes INTEGER NOT NULL DEFAULT 15,
  max_daily_alerts INTEGER NOT NULL DEFAULT 10,
  quiet_hours_start_ist INTEGER NOT NULL DEFAULT 22,
  quiet_hours_end_ist INTEGER NOT NULL DEFAULT 8,
  allow_fno_spillover_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
