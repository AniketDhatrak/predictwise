import { useState, useCallback } from "react";
import { apiFetch } from "@/lib/apiClient";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

function detectLikelyNseSymbol(input: string): string | undefined {
  const stopWords = new Set([
    "BUY",
    "SELL",
    "HOLD",
    "NSE",
    "BSE",
    "RSI",
    "EMA",
    "ATR",
    "VWAP",
    "TOP",
    "BEST",
    "THE",
    "FOR",
    "AND",
    "ARE",
    "HOW",
    "WHAT",
    "WHY",
    "TODAY",
    "STOCK",
    "STOCKS",
    "MARKET",
    "NIFTY",
    "SENSEX",
    "INDIA",
    "GROWW",
  ]);
  const matches = input.match(/\b[A-Z]{2,14}\b/g) ?? [];
  return matches.find((token) => !stopWords.has(token));
}

export function useStockChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const isHistoryLoading = false;

  const sendMessage = useCallback(
    async (input: string) => {
      const trimmed = input.trim();
      if (!trimmed) return;

      const userMsg: ChatMessage = { role: "user", content: trimmed };
      const nextHistory = [...messages, userMsg].slice(-20);
      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      try {
        const symbol = detectLikelyNseSymbol(trimmed);
        const resp = await apiFetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: nextHistory,
            ...(symbol ? { symbol } : {}),
          }),
        });

        const data = (await resp.json().catch(() => ({}))) as { reply?: string; error?: string };
        if (!resp.ok) {
          throw new Error(data.error || `Request failed (${resp.status})`);
        }

        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.reply || "No response received." },
        ]);
      } catch (e) {
        const errorMsg =
          e instanceof Error ? e.message : "Something went wrong. Please try again.";
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Unable to reply right now: ${errorMsg}` },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [messages]
  );

  const clearChat = useCallback(async () => {
    setMessages([]);
  }, []);

  return { messages, isLoading, isHistoryLoading, sendMessage, clearChat };
}
