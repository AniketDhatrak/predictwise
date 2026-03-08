import { useState, useRef, useEffect } from "react";
import { MessageSquare, X, Send, Trash2, Sparkles } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useStockChat } from "@/hooks/useStockChat";
import { Button } from "@/components/ui/button";

const suggestedPrompts = [
  "Analyze TCS fundamentals",
  "Top stocks for next 3 months",
  "Best banking stocks right now",
  "Which IT stocks look strong?",
  "Is Reliance a good buy?",
  "Market outlook today",
];

const AIChatPanel = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const { messages, isLoading, isHistoryLoading, sendMessage, clearChat } = useStockChat();
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    setInput("");
    sendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-4 right-4 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 glow-primary sm:bottom-6 sm:right-6 sm:h-14 sm:w-14"
      >
        <MessageSquare className="h-5 w-5 sm:h-6 sm:w-6" />
      </button>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 flex h-[85vh] flex-col overflow-hidden border-t border-border bg-background shadow-2xl animate-fade-in sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[560px] sm:w-[400px] sm:rounded-2xl sm:border">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border bg-card px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" />
          <span className="text-sm font-bold">PredictWise AI Analyst</span>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={clearChat} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" title="Clear chat">
            <Trash2 className="h-4 w-4" />
          </button>
          <button onClick={() => setIsOpen(false)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-4 sm:p-4">
        {isHistoryLoading && messages.length === 0 && (
          <div className="rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
            Loading your previous chat...
          </div>
        )}

        {!isHistoryLoading && messages.length === 0 && (
          <div className="space-y-4">
            <div className="rounded-xl bg-muted/50 p-4">
              <p className="mb-1 text-sm font-semibold">👋 Hello! I'm your AI Stock Analyst</p>
              <p className="text-xs text-muted-foreground">
                Ask me about Indian stocks, market trends, or get AI-powered investment insights.
              </p>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Try asking:</p>
              <div className="flex flex-wrap gap-1.5">
                {suggestedPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => sendMessage(prompt)}
                    className="rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-sm sm:max-w-[85%] ${
                msg.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/70"
              }`}
            >
              {msg.role === "assistant" ? (
                <div className="prose prose-sm prose-invert max-w-none [&_p]:mb-2 [&_ul]:mb-2 [&_li]:mb-0.5 [&_strong]:text-foreground [&_h1]:text-base [&_h2]:text-sm [&_h3]:text-sm">
                  <ReactMarkdown>{msg.content}</ReactMarkdown>
                </div>
              ) : (
                msg.content
              )}
            </div>
          </div>
        ))}

        {isLoading && messages[messages.length - 1]?.role !== "assistant" && (
          <div className="flex justify-start">
            <div className="rounded-xl bg-muted/70 px-4 py-3">
              <div className="flex items-center gap-1.5">
                <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
                <div className="h-2 w-2 animate-pulse rounded-full bg-primary [animation-delay:150ms]" />
                <div className="h-2 w-2 animate-pulse rounded-full bg-primary [animation-delay:300ms]" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="border-t border-border bg-card p-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about any stock or market trend..."
            className="flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            rows={1}
            disabled={isLoading}
          />
          <Button
            size="icon"
            onClick={handleSend}
            disabled={!input.trim() || isLoading}
            className="h-9 w-9 shrink-0"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default AIChatPanel;
