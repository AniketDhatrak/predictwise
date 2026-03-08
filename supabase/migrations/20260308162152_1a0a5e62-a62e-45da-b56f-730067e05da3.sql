-- Tighten service policies to avoid permissive TRUE expressions
DROP POLICY IF EXISTS "Allow service insert model_weights" ON public.model_weights;
CREATE POLICY "Allow service insert model_weights"
ON public.model_weights
FOR INSERT
TO public
WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Allow service update model_weights" ON public.model_weights;
CREATE POLICY "Allow service update model_weights"
ON public.model_weights
FOR UPDATE
TO public
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Allow service insert prediction_metrics" ON public.prediction_metrics;
CREATE POLICY "Allow service insert prediction_metrics"
ON public.prediction_metrics
FOR INSERT
TO public
WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Allow service insert predictions" ON public.predictions;
CREATE POLICY "Allow service insert predictions"
ON public.predictions
FOR INSERT
TO public
WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Allow service update predictions" ON public.predictions;
CREATE POLICY "Allow service update predictions"
ON public.predictions
FOR UPDATE
TO public
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');