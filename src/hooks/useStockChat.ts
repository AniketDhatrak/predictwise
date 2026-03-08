import { useState, useCallback, useEffect } from "react";
import { allStocks, sectors, marketSentiment, niftyValue, niftyChange, sensexValue, sensexChange } from "@/data/mockData";
import { supabase } from "@/integrations/supabase/client";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

const CHAT_SESSION_KEY = "predictwise_chat_session_id";
const CHAT_CONVERSATION_KEY = "predictwise_chat_conversation_id";

function getStoredValue(key: string) {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(key) || "";
}

function setStoredValue(key: string, value: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(key, value);
}

function removeStoredValue(key: string) {
  if (typeof window === "undefined") return;
  localStorage.removeItem(key);
}

function getOrCreateSessionId() {
  const existing = getStoredValue(CHAT_SESSION_KEY);
  if (existing) return existing;
  const generated = crypto.randomUUID();
  setStoredValue(CHAT_SESSION_KEY, generated);
  return generated;
}

function buildStockContext(userMessage?: string): string {
  const marketOverview = `Market Sentiment: ${marketSentiment}
NIFTY 50: ${niftyValue.toLocaleString("en-IN")} (${niftyChange > 0 ? "+" : ""}${niftyChange}%)
SENSEX: ${sensexValue.toLocaleString("en-IN")} (${sensexChange > 0 ? "+" : ""}${sensexChange}%)`;

  const sectorSummary = sectors
    .map((s) => `${s.name}: ${s.change > 0 ? "+" : ""}${s.change}% (${s.momentum})`)
    .join("\n");

  let relevantStocks = allStocks;
  if (userMessage) {
    const msg = userMessage.toLowerCase();
    const matched = allStocks.filter(
      (s) =>
        msg.includes(s.symbol.toLowerCase()) ||
        msg.includes(s.name.toLowerCase()) ||
        msg.includes(s.sector.toLowerCase())
    );
    if (matched.length > 0) relevantStocks = matched;
    else relevantStocks = allStocks.slice(0, 6);
  }

  const stockData = relevantStocks
    .map(
      (s) =>
        `${s.symbol} (${s.name}) - Sector: ${s.sector}, CMP: ₹${s.cmp.toLocaleString("en-IN")}, Change: ${s.changePct > 0 ? "+" : ""}${s.changePct}%, AI Score: ${s.aiScore}%, Risk: ${s.riskLevel}, ROE: ${s.fundamentals.roe}%, ROCE: ${s.fundamentals.roce}%, Revenue Growth: ${s.fundamentals.revenueGrowth}%, Profit Growth: ${s.fundamentals.profitGrowth}%, D/E: ${s.fundamentals.debtToEquity}, RSI: ${s.technicals.rsi}, 20DMA: ₹${s.technicals.ma20}, 50DMA: ₹${s.technicals.ma50}, 200DMA: ₹${s.technicals.ma200}, Volume Breakout: ${s.technicals.volumeBreakout ? "Yes" : "No"}, Sentiment: ${s.sentimentScore}%, Expected Returns: 1M=${s.expectedReturn1M}%, 3M=${s.expectedReturn3M}%, 1Y=${s.expectedReturn1Y}%`
    )
    .join("\n");

  return `${marketOverview}\n\nSector Performance:\n${sectorSummary}\n\nStock Data:\n${stockData}`;
}

async function getAuthHeader() {
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  return `Bearer ${accessToken || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`;
}

export function useStockChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(() => {
    const stored = getStoredValue(CHAT_CONVERSATION_KEY);
    return stored || null;
  });
  const [clientSessionId] = useState(() => getOrCreateSessionId());

  useEffect(() => {
    const loadHistory = async () => {
      if (!conversationId || !clientSessionId) return;
      setIsHistoryLoading(true);
      try {
        const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stock-chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: await getAuthHeader(),
          },
          body: JSON.stringify({
            action: "history",
            conversationId,
            clientSessionId,
          }),
        });

        if (!resp.ok) return;
        const data = await resp.json();
        if (Array.isArray(data.messages)) {
          const safeMessages = data.messages.filter(
            (m: ChatMessage) => (m.role === "assistant" || m.role === "user") && typeof m.content === "string"
          );
          setMessages(safeMessages);
        }
      } catch {
        // Ignore silent history load failures to keep chat usable.
      } finally {
        setIsHistoryLoading(false);
      }
    };

    loadHistory();
  }, [conversationId, clientSessionId]);

  const sendMessage = useCallback(
    async (input: string) => {
      const userMsg: ChatMessage = { role: "user", content: input };
      const allMessages = [...messages, userMsg];

      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      const stockContext = buildStockContext(input);
      let assistantSoFar = "";

      const upsertAssistant = (nextChunk: string) => {
        assistantSoFar += nextChunk;
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last?.role === "assistant") {
            return prev.map((m, i) =>
              i === prev.length - 1 ? { ...m, content: assistantSoFar } : m
            );
          }
          return [...prev, { role: "assistant", content: assistantSoFar }];
        });
      };

      try {
        const resp = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stock-chat`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: await getAuthHeader(),
            },
            body: JSON.stringify({
              messages: allMessages.map((m) => ({
                role: m.role,
                content: m.content,
              })),
              stockContext,
              conversationId,
              clientSessionId,
            }),
          }
        );

        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ error: "Request failed" }));
          throw new Error(err.error || `Error ${resp.status}`);
        }

        const newConversationId = resp.headers.get("x-conversation-id");
        if (newConversationId && newConversationId !== conversationId) {
          setConversationId(newConversationId);
          setStoredValue(CHAT_CONVERSATION_KEY, newConversationId);
        }

        if (!resp.body) throw new Error("No response body");

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let textBuffer = "";
        let streamDone = false;

        while (!streamDone) {
          const { done, value } = await reader.read();
          if (done) break;
          textBuffer += decoder.decode(value, { stream: true });

          let newlineIndex: number;
          while ((newlineIndex = textBuffer.indexOf("\n")) !== -1) {
            let line = textBuffer.slice(0, newlineIndex);
            textBuffer = textBuffer.slice(newlineIndex + 1);

            if (line.endsWith("\r")) line = line.slice(0, -1);
            if (line.startsWith(":") || line.trim() === "") continue;
            if (!line.startsWith("data: ")) continue;

            const jsonStr = line.slice(6).trim();
            if (jsonStr === "[DONE]") {
              streamDone = true;
              break;
            }

            try {
              const parsed = JSON.parse(jsonStr);
              const content = parsed.choices?.[0]?.delta?.content as string | undefined;
              if (content) upsertAssistant(content);
            } catch {
              textBuffer = line + "\n" + textBuffer;
              break;
            }
          }
        }

        if (textBuffer.trim()) {
          for (let raw of textBuffer.split("\n")) {
            if (!raw) continue;
            if (raw.endsWith("\r")) raw = raw.slice(0, -1);
            if (raw.startsWith(":") || raw.trim() === "") continue;
            if (!raw.startsWith("data: ")) continue;
            const jsonStr = raw.slice(6).trim();
            if (jsonStr === "[DONE]") continue;
            try {
              const parsed = JSON.parse(jsonStr);
              const content = parsed.choices?.[0]?.delta?.content as string | undefined;
              if (content) upsertAssistant(content);
            } catch {
              // ignore
            }
          }
        }
      } catch (e) {
        const errorMsg =
          e instanceof Error ? e.message : "Something went wrong. Please try again.";
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `⚠️ ${errorMsg}` },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [clientSessionId, conversationId, messages]
  );

  const clearChat = useCallback(async () => {
    setMessages([]);

    if (!conversationId) return;

    try {
      await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/stock-chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: await getAuthHeader(),
        },
        body: JSON.stringify({
          action: "clear",
          conversationId,
          clientSessionId,
        }),
      });
    } catch {
      // Ignore clear errors in UI; local clear is enough for UX.
    } finally {
      setConversationId(null);
      removeStoredValue(CHAT_CONVERSATION_KEY);
    }
  }, [clientSessionId, conversationId]);

  return { messages, isLoading, isHistoryLoading, sendMessage, clearChat };
}
