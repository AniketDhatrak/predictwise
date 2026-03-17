import { useState, useCallback } from "react";
import { Sparkles, RefreshCw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useMarketData } from "@/hooks/useMarketData";

const AIMarketSummary = () => {
  const [summary, setSummary] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const { isLive, liveData, niftyValue, niftyChange, sensexValue, sensexChange, sentiment, sectors } = useMarketData();

  const fetchSummary = useCallback(async () => {
    if (!isLive || !liveData?.stocks) return;
    setIsLoading(true);
    setHasFetched(true);
    setSummary("");

    const stocks = Object.values(liveData.stocks).filter((s) => s.cmp > 0);
    const topGainers = [...stocks].sort((a, b) => b.changePct - a.changePct).slice(0, 3);
    const topLosers = [...stocks].sort((a, b) => a.changePct - b.changePct).slice(0, 3);

    const prompt = `Give a brief daily market summary (100 words max) for Indian markets today.

NIFTY: ${niftyValue.toLocaleString("en-IN")} (${niftyChange > 0 ? "+" : ""}${niftyChange.toFixed(2)}%), SENSEX: ${sensexValue.toLocaleString("en-IN")} (${sensexChange > 0 ? "+" : ""}${sensexChange.toFixed(2)}%)
Sentiment: ${sentiment}
Top gainers: ${topGainers.map(s => `${s.symbol} ${s.changePct > 0 ? '+' : ''}${s.changePct.toFixed(2)}%`).join(", ")}
Top losers: ${topLosers.map(s => `${s.symbol} ${s.changePct.toFixed(2)}%`).join(", ")}
Strong sectors: ${sectors.filter(s => s.momentum === "Strong").map(s => `${s.name} +${s.change}%`).join(", ") || "None"}
Weak sectors: ${sectors.filter(s => s.momentum === "Weak").map(s => `${s.name} ${s.change}%`).join(", ") || "None"}

Be conversational and insightful. No disclaimers needed.`;

    try {
      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stock-chat`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({
            messages: [{ role: "user", content: prompt }],
            stockContext: "",
          }),
        }
      );

      if (!resp.ok || !resp.body) throw new Error("Failed");

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let result = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let idx: number;
        while ((idx = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data: ")) continue;
          const json = line.slice(6).trim();
          if (json === "[DONE]") break;
          try {
            const parsed = JSON.parse(json);
            const c = parsed.choices?.[0]?.delta?.content;
            if (c) {
              result += c;
              setSummary(result);
            }
          } catch {
            buffer = line + "\n" + buffer;
            break;
          }
        }
      }
    } catch {
      setSummary("Unable to generate market summary at the moment.");
    } finally {
      setIsLoading(false);
    }
  }, [isLive, liveData, niftyValue, niftyChange, sensexValue, sensexChange, sentiment, sectors]);

  return (
    <div className="glass-card rounded-xl p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          AI Market Summary
        </h3>
        <button
          onClick={fetchSummary}
          disabled={isLoading || !isLive}
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
          {hasFetched ? "Refresh" : "Generate"}
        </button>
      </div>

      {!isLive ? (
        <p className="text-sm text-muted-foreground">
          Waiting for live market data...
        </p>
      ) : !hasFetched ? (
        <p className="text-sm text-muted-foreground">
          Click "Generate" to get an AI-powered market overview for today.
        </p>
      ) : isLoading && !summary ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
          Analyzing markets...
        </div>
      ) : (
        <div className="prose prose-sm prose-invert max-w-none text-sm [&_p]:mb-1 [&_strong]:text-foreground">
          <ReactMarkdown>{summary}</ReactMarkdown>
        </div>
      )}
    </div>
  );
};

export default AIMarketSummary;
