import { useState, useEffect, useCallback } from "react";

// Simulates real-time price jitter for demo purposes
export function useSimulatedPrices<T extends { price?: number; cmp?: number; nav?: number }>(
  data: T[],
  intervalMs = 3000
): T[] {
  const [items, setItems] = useState(data);

  const jitter = useCallback(() => {
    setItems(prev =>
      prev.map(item => {
        const priceKey = "cmp" in item ? "cmp" : "nav" in item ? "nav" : "price";
        const basePrice = (item as any)[priceKey] as number;
        if (!basePrice) return item;
        const delta = basePrice * (Math.random() - 0.5) * 0.002; // ±0.1%
        const newPrice = +(basePrice + delta).toFixed(2);
        const change = +(delta).toFixed(2);
        return { ...item, [priceKey]: newPrice, change, changePct: +((delta / basePrice) * 100).toFixed(2) };
      })
    );
  }, []);

  useEffect(() => {
    setItems(data);
    const id = setInterval(jitter, intervalMs);
    return () => clearInterval(id);
  }, [data, intervalMs, jitter]);

  return items;
}
