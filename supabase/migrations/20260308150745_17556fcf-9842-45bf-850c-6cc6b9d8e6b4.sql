
-- Predictions storage for learning loop
CREATE TABLE public.predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol TEXT NOT NULL,
  predicted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  horizon_days INTEGER NOT NULL DEFAULT 1,
  predicted_price NUMERIC NOT NULL,
  actual_price NUMERIC,
  actual_recorded_at TIMESTAMPTZ,
  model_breakdown JSONB NOT NULL DEFAULT '{}',
  ensemble_weights JSONB NOT NULL DEFAULT '{}',
  market_regime TEXT,
  confidence NUMERIC,
  signal TEXT,
  mae NUMERIC,
  mape NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Model weights tracking
CREATE TABLE public.model_weights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol TEXT NOT NULL DEFAULT '_global',
  model_name TEXT NOT NULL,
  weight NUMERIC NOT NULL DEFAULT 0.2,
  cumulative_error NUMERIC NOT NULL DEFAULT 0,
  prediction_count INTEGER NOT NULL DEFAULT 0,
  last_updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(symbol, model_name)
);

-- Seed default model weights
INSERT INTO model_weights (symbol, model_name, weight) VALUES
  ('_global', 'technical_momentum', 0.25),
  ('_global', 'fundamental_value', 0.20),
  ('_global', 'statistical_mean_reversion', 0.20),
  ('_global', 'sentiment_driven', 0.15),
  ('_global', 'pattern_recognition', 0.20);

-- Accuracy metrics aggregate
CREATE TABLE public.prediction_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol TEXT NOT NULL,
  period TEXT NOT NULL DEFAULT 'weekly',
  avg_mae NUMERIC,
  avg_rmse NUMERIC,
  avg_mape NUMERIC,
  best_model TEXT,
  worst_model TEXT,
  total_predictions INTEGER NOT NULL DEFAULT 0,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Allow public access for edge functions (no auth required for this data)
ALTER TABLE public.predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_weights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prediction_metrics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read predictions" ON public.predictions FOR SELECT USING (true);
CREATE POLICY "Allow service insert predictions" ON public.predictions FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow service update predictions" ON public.predictions FOR UPDATE USING (true);

CREATE POLICY "Allow public read model_weights" ON public.model_weights FOR SELECT USING (true);
CREATE POLICY "Allow service insert model_weights" ON public.model_weights FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow service update model_weights" ON public.model_weights FOR UPDATE USING (true);

CREATE POLICY "Allow public read prediction_metrics" ON public.prediction_metrics FOR SELECT USING (true);
CREATE POLICY "Allow service insert prediction_metrics" ON public.prediction_metrics FOR INSERT WITH CHECK (true);
