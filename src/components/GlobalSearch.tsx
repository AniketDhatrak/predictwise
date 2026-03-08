import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Search, TrendingUp, TrendingDown, X, Loader2 } from "lucide-react";

const STOCK_DATA_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stock-data`;
const AUTH_HEADER = `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`;

interface SearchResult {
  symbol: string;
  yahooSymbol: string;
  name: string;
  exchange: string;
  cmp?: number;
  change?: number;
  changePct?: number;
}

const GlobalSearch = () => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigate = useNavigate();

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const searchAPI = useCallback(async (q: string) => {
    if (!q.trim()) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    // Abort previous request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    try {
      const resp = await fetch(STOCK_DATA_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: AUTH_HEADER,
        },
        body: JSON.stringify({ action: "search", query: q }),
        signal: controller.signal,
      });

      if (!resp.ok) throw new Error("Search failed");
      const data = await resp.json();
      setResults(data.results || []);
      setOpen(true);
    } catch (e: any) {
      if (e.name !== "AbortError") {
        console.error("Search error:", e);
        setResults([]);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleChange = (value: string) => {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!value.trim()) {
      setResults([]);
      setOpen(false);
      return;
    }
    setIsLoading(true);
    setOpen(true);
    debounceRef.current = setTimeout(() => searchAPI(value), 300);
  };

  const handleSelect = (item: SearchResult) => {
    setOpen(false);
    setQuery("");
    setResults([]);
    // Navigate to stock detail — use symbol as id for dynamic stocks
    navigate(`/stock/${item.symbol}`);
  };

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={() => query && results.length > 0 && setOpen(true)}
          placeholder="Search any stock (e.g. Reliance, TCS, INFY)..."
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
        {query && !isLoading && (
          <button onClick={() => { setQuery(""); setResults([]); setOpen(false); }}>
            <X className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <div className="absolute top-full left-0 z-50 mt-1 w-full rounded-xl border border-border bg-card shadow-xl max-h-[400px] overflow-y-auto">
          {results.map((item, i) => (
            <button
              key={`${item.yahooSymbol}-${i}`}
              onClick={() => handleSelect(item)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 first:rounded-t-xl last:rounded-b-xl"
            >
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-primary">
                {item.exchange || "NSE"}
              </span>
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <p className="text-xs text-muted-foreground">{item.symbol}</p>
              </div>
              {item.cmp != null && (
                <div className="text-right">
                  <p className="text-sm font-semibold font-mono">
                    ₹{item.cmp.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </p>
                  {item.changePct != null && (
                    <p className={`flex items-center justify-end gap-0.5 text-xs font-semibold ${item.changePct >= 0 ? "text-bullish" : "text-bearish"}`}>
                      {item.changePct >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {item.changePct >= 0 ? "+" : ""}{item.changePct.toFixed(2)}%
                    </p>
                  )}
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {open && query && !isLoading && results.length === 0 && (
        <div className="absolute top-full left-0 z-50 mt-1 w-full rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground shadow-xl">
          No stocks found for "{query}"
        </div>
      )}
    </div>
  );
};

export default GlobalSearch;
