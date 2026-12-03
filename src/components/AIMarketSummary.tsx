import { useState, useCallback } from "react";
import { Sparkles, RefreshCw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useMarketData } from "@/hooks/useMarketData";
import { apiFetch } from "@/lib/apiClient";

const AIMarketSummary = () => {
  const [summary, setSummary] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const { isLive, niftyValue, niftyChange, sensexValue, sensexChange, sentiment, sectors } =
    useMarketData();

  const fetchSummary = useCallback(async () => {
    if (!isLive) return;
    setIsLoading(true);
    setHasFetched(true);
    setSummary("");

    const prompt = `Give a brief factual market summary (100 words max) for Indian equities today.
NIFTY: ${niftyValue.toLocaleString("en-IN")} (${niftyChange > 0 ? "+" : ""}${niftyChange.toFixed(2)}%), SENSEX: ${sensexValue.toLocaleString("en-IN")} (${sensexChange > 0 ? "+" : ""}${sensexChange.toFixed(2)}%), Regime/Sentiment: ${sentiment}.
Strong sectors: ${sectors.filter((s) => s.momentum === "Strong").map((s) => `${s.name} +${s.change}%`).join(", ") || "None"}.
Weak sectors: ${sectors.filter((s) => s.momentum === "Weak").map((s) => `${s.name} ${s.change}%`).join(", ") || "None"}.
Do not fabricate targets or probabilities.`;

    try {
      const resp = await apiFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: prompt }],
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!resp.ok) throw new Error(json.error || "Failed");
      setSummary(json.reply || "No summary returned.");
    } catch {
      setSummary("Unable to generate market summary at the moment.");
    } finally {
      setIsLoading(false);
    }
  }, [isLive, niftyValue, niftyChange, sensexValue, sensexChange, sentiment, sectors]);

  return (
    <div className="glass-card rounded-xl p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          AI Market Summary
        </h3>
        <button
          type="button"
          onClick={fetchSummary}
          disabled={isLoading || !isLive}
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
          {hasFetched ? "Refresh" : "Generate"}
        </button>
      </div>

      {!isLive ? (
        <p className="text-sm text-muted-foreground">Waiting for live market data...</p>
      ) : !hasFetched ? (
        <p className="text-sm text-muted-foreground">
          Click &ldquo;Generate&rdquo; for a server-side summary of today&rsquo;s verified market telemetry.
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
