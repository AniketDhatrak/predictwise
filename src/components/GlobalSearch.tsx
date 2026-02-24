import { useState, useRef, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Search, TrendingUp, TrendingDown, X } from "lucide-react";
import { getSearchableItems } from "@/data/mockData";

const typeLabels = { stock: "Stock", mutualfund: "Mutual Fund", commodity: "Commodity" };
const typeColors = {
  stock: "bg-primary/10 text-primary",
  mutualfund: "bg-bullish/10 text-bullish",
  commodity: "bg-neutral/10 text-neutral",
};

const GlobalSearch = () => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const allItems = useMemo(() => getSearchableItems(), []);

  const results = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return allItems.filter(i => i.name.toLowerCase().includes(q) || i.symbol.toLowerCase().includes(q)).slice(0, 8);
  }, [query, allItems]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSelect = (item: (typeof results)[0]) => {
    setOpen(false);
    setQuery("");
    if (item.type === "stock") navigate(`/stock/${item.id}`);
    else if (item.type === "mutualfund") navigate("/mutual-funds");
    else navigate("/commodities");
  };

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => query && setOpen(true)}
          placeholder="Search stocks, funds, commodities..."
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        {query && (
          <button onClick={() => { setQuery(""); setOpen(false); }}>
            <X className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        )}
        <kbd className="hidden rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground sm:inline">
          ⌘K
        </kbd>
      </div>

      {open && results.length > 0 && (
        <div className="absolute top-full left-0 z-50 mt-1 w-full rounded-xl border border-border bg-card shadow-xl">
          {results.map(item => (
            <button
              key={`${item.type}-${item.id}`}
              onClick={() => handleSelect(item)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 first:rounded-t-xl last:rounded-b-xl"
            >
              <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${typeColors[item.type]}`}>
                {typeLabels[item.type]}
              </span>
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <p className="text-xs text-muted-foreground">{item.symbol}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold font-mono">
                  {item.type === "commodity" ? "" : "₹"}{item.price.toLocaleString("en-IN")}
                </p>
                <p className={`flex items-center justify-end gap-0.5 text-xs font-semibold ${item.changePct >= 0 ? "text-bullish" : "text-bearish"}`}>
                  {item.changePct >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                  {item.changePct >= 0 ? "+" : ""}{item.changePct.toFixed(2)}%
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {open && query && results.length === 0 && (
        <div className="absolute top-full left-0 z-50 mt-1 w-full rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground shadow-xl">
          No results found for "{query}"
        </div>
      )}
    </div>
  );
};

export default GlobalSearch;
