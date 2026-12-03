import { useState, useRef, useEffect, useCallback } from "react";
import { Search, X, Loader2 } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { apiFetch } from "@/lib/apiClient";

export type AssetType = "Stock" | "ETF" | "MF";

export interface AssetSuggestion {
  symbol: string;
  name: string;
  price: number;
  assetType: AssetType;
}

interface SearchApiItem {
  symbol: string;
  name: string;
  sector?: string;
  exchange?: string;
}

interface Props {
  onSelect: (asset: AssetSuggestion) => void;
  value: string;
  onChange: (v: string) => void;
}

function highlightMatch(text: string, query: string) {
  if (!query) return text;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span className="text-primary font-bold">{text.slice(idx, idx + query.length)}</span>
      {text.slice(idx + query.length)}
    </>
  );
}

const badgeColor: Record<AssetType, string> = {
  Stock: "bg-primary/15 text-primary border-primary/20",
  ETF: "bg-accent/50 text-accent-foreground border-accent/30",
  MF: "bg-secondary text-secondary-foreground border-secondary/50",
};

const AssetSearchDropdown = ({ onSelect, value, onChange }: Props) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<AssetSuggestion[]>([]);
  const [focusIdx, setFocusIdx] = useState(-1);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = value.trim();
    if (!q) {
      setResults([]);
      setOpen(false);
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      try {
        const res = await apiFetch(`/api/stocks/search?q=${encodeURIComponent(q)}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error("Search failed");
        const json = (await res.json()) as { results?: SearchApiItem[] };
        const mapped: AssetSuggestion[] = (json.results ?? []).slice(0, 12).map((item) => ({
          symbol: item.symbol,
          name: item.name,
          price: 0,
          assetType: "Stock",
        }));
        setResults(mapped);
        setOpen(mapped.length > 0);
        setFocusIdx(-1);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setResults([]);
          setOpen(false);
        }
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [value]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const selectItem = useCallback(
    (item: AssetSuggestion) => {
      onSelect(item);
      onChange("");
      setOpen(false);
    },
    [onSelect, onChange]
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusIdx((p) => Math.min(p + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusIdx((p) => Math.max(p - 1, 0));
    } else if (e.key === "Enter" && focusIdx >= 0) {
      e.preventDefault();
      selectItem(results[focusIdx]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (focusIdx >= 0 && listRef.current) {
      const el = listRef.current.children[focusIdx] as HTMLElement;
      el?.scrollIntoView({ block: "nearest" });
    }
  }, [focusIdx]);

  return (
    <div ref={wrapperRef} className="relative col-span-2 sm:flex-1 sm:min-w-[200px]">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search NSE equities (e.g. BEL, NTPC, TCS)..."
          aria-label="Search NSE equities"
          className="w-full rounded-lg border border-border bg-muted/50 pl-9 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {loading ? (
          <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-primary" />
        ) : (
          value && (
            <button
              type="button"
              aria-label="Clear search input"
              onClick={() => {
                onChange("");
                setResults([]);
                setOpen(false);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )
        )}
      </div>

      {open && results.length > 0 && (
        <div className="absolute z-[999] mt-1 w-full rounded-lg border border-border bg-popover shadow-lg">
          <ScrollArea className="max-h-[280px]">
            <div ref={listRef} className="p-1">
              {results.map((item, i) => (
                <button
                  key={`${item.assetType}-${item.symbol}-${i}`}
                  type="button"
                  onClick={() => selectItem(item)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                    focusIdx === i ? "bg-accent text-accent-foreground" : "hover:bg-muted/60"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold font-mono text-xs">{highlightMatch(item.symbol, value)}</span>
                      <span
                        className={`shrink-0 inline-flex items-center rounded-full border px-1.5 py-0 text-[9px] font-semibold ${badgeColor[item.assetType]}`}
                      >
                        NSE
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground truncate sm:text-[11px]">
                      {highlightMatch(item.name, value)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </ScrollArea>
        </div>
      )}
    </div>
  );
};

export default AssetSearchDropdown;
