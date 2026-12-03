import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Search, X, Loader2, ArrowUpRight } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";

interface SearchResult {
  symbol: string;
  name: string;
  sector?: string;
  exchange: string;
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

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    try {
      const resp = await apiFetch(`/api/stocks/search?q=${encodeURIComponent(q.trim())}`, {
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error("Search failed");
      const data = (await resp.json()) as { results?: SearchResult[] };
      setResults(data.results || []);
      setOpen(true);
    } catch (e: unknown) {
      if ((e as { name?: string })?.name !== "AbortError") {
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
    debounceRef.current = setTimeout(() => searchAPI(value), 220);
  };

  const handleSelect = (symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    setOpen(false);
    setQuery("");
    setResults([]);
    navigate(`/stock/${encodeURIComponent(clean)}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && query.trim()) {
      e.preventDefault();
      if (results.length > 0) {
        handleSelect(results[0].symbol);
      } else {
        handleSelect(query.trim().toUpperCase().replace(/[^A-Z0-9&-]/g, ""));
      }
    }
  };

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => query && results.length > 0 && setOpen(true)}
          placeholder="Search any NSE stock (e.g. RELIANCE, HAL, TRENT)..."
          aria-label="Search any NSE stock"
          className="flex-1 bg-transparent text-xs sm:text-sm outline-none placeholder:text-muted-foreground"
        />
        {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
        {query && !isLoading && (
          <button
            type="button"
            aria-label="Clear stock search"
            onClick={() => {
              setQuery("");
              setResults([]);
              setOpen(false);
            }}
          >
            <X className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <div className="absolute top-full left-0 z-50 mt-1 w-full rounded-xl border border-border bg-card shadow-xl max-h-[380px] overflow-y-auto">
          {results.map((item, i) => (
            <button
              key={`${item.symbol}-${i}`}
              type="button"
              onClick={() => handleSelect(item.symbol)}
              className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/60 first:rounded-t-xl last:rounded-b-xl border-b border-border/40 last:border-b-0"
            >
              <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-primary shrink-0">
                {item.exchange || "NSE"}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-foreground">{item.symbol}</span>
                  {item.sector && (
                    <span className="truncate text-[10px] text-muted-foreground">{item.sector}</span>
                  )}
                </div>
                <p className="truncate text-xs text-muted-foreground">{item.name}</p>
              </div>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}

      {open && query && !isLoading && results.length === 0 && (
        <div className="absolute top-full left-0 z-50 mt-1 w-full rounded-xl border border-border bg-card p-3.5 text-center text-xs text-muted-foreground shadow-xl">
          Press Enter to open universal analysis for{" "}
          <span className="font-mono font-semibold text-foreground">{query.trim().toUpperCase()}</span>
        </div>
      )}
    </div>
  );
};

export default GlobalSearch;
