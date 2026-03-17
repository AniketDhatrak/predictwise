import { useState, useCallback, useEffect } from "react";
import { allStocks } from "@/data/mockData";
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

/**
 * Build stock context from live data stored in window cache, or minimal catalog data.
 * The chat edge function uses this as grounding context.
 */
function buildStockContext(userMessage?: string): string {
  // Use minimal catalog info; prices come from live API on the backend
  const marketOverview = `Market data is sourced from live APIs. Do not assume static values.`;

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
        `${s.symbol} (${s.name}) - Sector: ${s.sector}, Risk: ${s.riskLevel}`
    )
    .join("\n");

  return `${marketOverview}\n\nAvailable Stocks:\n${stockData}`;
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
        // Ignore silent history load failures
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
      // Ignore clear errors
    } finally {
      setConversationId(null);
      removeStoredValue(CHAT_CONVERSATION_KEY);
    }
  }, [clientSessionId, conversationId]);

  return { messages, isLoading, isHistoryLoading, sendMessage, clearChat };
}
