import { useState, useEffect, useCallback } from "react";
import { Sparkles, ChevronDown, ChevronUp } from "lucide-react";
import ReactMarkdown from "react-markdown";
import type { StockPick } from "@/data/mockData";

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

    const prompt = `Provide a brief analysis of ${stock.symbol} (${stock.name}) in the ${stock.sector} sector.

Data: CMP ₹${stock.cmp}, Change ${stock.changePct}%, AI Score ${stock.aiScore}%, Risk ${stock.riskLevel}, ROE ${stock.fundamentals.roe}%, ROCE ${stock.fundamentals.roce}%, Revenue Growth ${stock.fundamentals.revenueGrowth}%, Profit Growth ${stock.fundamentals.profitGrowth}%, D/E ${stock.fundamentals.debtToEquity}, RSI ${stock.technicals.rsi}, Volume Breakout: ${stock.technicals.volumeBreakout ? "Yes" : "No"}, Sentiment ${stock.sentimentScore}%, Expected Returns: 1M=${stock.expectedReturn1M}%, 3M=${stock.expectedReturn3M}%, 1Y=${stock.expectedReturn1Y}%.

Keep the response concise (150 words max). Use the structured format: Summary, Key Strengths, Potential Risks, Outlook, Confidence.`;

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
              setInsight(result);
            }
          } catch {
            buffer = line + "\n" + buffer;
            break;
          }
        }
      }
    } catch {
      setInsight("Unable to generate AI insight at the moment.");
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
      <button onClick={handleToggle} className="flex w-full items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Sparkles className="h-4 w-4 text-primary" />
          AI Analysis Summary
        </h3>
        {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>

      {isExpanded && (
        <div className="mt-4">
          {isLoading && !insight ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
              Generating AI analysis...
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
