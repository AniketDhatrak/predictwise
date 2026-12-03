import { useState, useCallback } from "react";
import { Sparkles, ChevronDown, ChevronUp } from "lucide-react";
import ReactMarkdown from "react-markdown";
import type { StockPick } from "@/types/market";
import { apiFetch } from "@/lib/apiClient";

interface AIStockInsightProps {
  stock: StockPick;
}

const AIStockInsight = ({ stock }: AIStockInsightProps) => {
  const [insight, setInsight] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);

  const fetchInsight = useCallback(async () => {
    if (hasFetched) return;
    setIsLoading(true);
    setHasFetched(true);

    const prompt = `Provide a concise, factual research summary of ${stock.symbol} (${stock.name}) in the ${stock.sector} sector based only on verified market data (CMP ₹${stock.cmp}, Change ${stock.changePct.toFixed(2)}%, RSI ${stock.technicals?.rsi ?? "N/A"}). Do not fabricate price targets or historical win rates. Label any unbacktested view as UNBACKTESTED.`;

    try {
      const resp = await apiFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: stock.symbol,
          messages: [{ role: "user", content: prompt }],
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!resp.ok) {
        throw new Error(data.error || "Failed to generate analysis");
      }
      setInsight(data.reply || "No analysis returned.");
    } catch (err) {
      setInsight(
        err instanceof Error
          ? `Unable to generate AI insight: ${err.message}`
          : "Unable to generate AI insight at the moment."
      );
    } finally {
      setIsLoading(false);
    }
  }, [stock, hasFetched]);

  const handleToggle = () => {
    if (!isExpanded && !hasFetched) fetchInsight();
    setIsExpanded(!isExpanded);
  };

  return (
    <div className="glass-card rounded-xl p-5">
      <button type="button" onClick={handleToggle} className="flex w-full items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Sparkles className="h-4 w-4 text-primary" />
          AI Research Summary (Server-Side)
        </h3>
        {isExpanded ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        )}
      </button>

      {isExpanded && (
        <div className="mt-4">
          {isLoading && !insight ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
              Generating verified research summary...
            </div>
          ) : (
            <div className="prose prose-sm prose-invert max-w-none text-sm [&_p]:mb-2 [&_ul]:mb-2 [&_li]:mb-0.5 [&_strong]:text-foreground">
              <ReactMarkdown>{insight}</ReactMarkdown>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AIStockInsight;
