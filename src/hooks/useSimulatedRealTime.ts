/**
 * Simulated price jitter has been permanently removed from production views.
 * Returns input data unmodified so no UI component can ever fabricate ticks.
 */
export function useSimulatedPrices<T extends { price?: number; cmp?: number; nav?: number }>(
  data: T[],
  _intervalMs = 3000
): T[] {
  return data;
}
