import { useState } from "react";
import { IndianRupee, Loader2, TrendingUp, Sparkles, ChevronRight, Calendar, Repeat, Layers } from "lucide-react";
import { useInvestmentSuggestion } from "@/hooks/useMarketIntelligence";

interface Props {
  portfolio: { symbol: string; quantity: number; avgPrice: number; currentPrice?: number }[];
}

const riskOptions = ["Conservative", "Moderate", "Aggressive"] as const;
const modeOptions = [
  { value: "one-time", label: "One-time", icon: Calendar, desc: "Lump sum" },
  { value: "monthly", label: "Monthly SIP", icon: Repeat, desc: "Recurring" },
  { value: "hybrid", label: "Hybrid", icon: Layers, desc: "Both" },
] as const;

type InvestMode = typeof modeOptions[number]["value"];

const InvestmentAdvisor = ({ portfolio }: Props) => {
  const [budget, setBudget] = useState("");
  const [risk, setRisk] = useState<string>("Moderate");
  const [mode, setMode] = useState<InvestMode>("one-time");
  const [submitted, setSubmitted] = useState(false);
  const budgetNum = parseFloat(budget) || 0;

  const { data, isLoading, refetch } = useInvestmentSuggestion(budgetNum, risk, mode, portfolio, submitted && budgetNum > 0);

  const handleSubmit = () => {
    if (budgetNum <= 0) return;
    setSubmitted(true);
    if (submitted) refetch();
  };

  const hasHoldings = portfolio.length > 0;

  return (
    <div className="glass-card rounded-xl p-4 space-y-4 sm:p-5">
      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
        <Sparkles className="h-4 w-4 text-primary" /> AI Investment Advisor
      </h3>

      {hasHoldings && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-[10px] text-primary sm:text-[11px]">
          <span className="font-bold">{portfolio.length} holding{portfolio.length > 1 ? 's' : ''}</span> will be analyzed for diversification & overlap
        </div>
      )}

      <div className="space-y-3">
        {/* Investment Mode */}
        <div>
          <label className="text-[10px] text-muted-foreground sm:text-xs">Investment Mode</label>
          <div className="mt-1 grid grid-cols-3 gap-1.5">
            {modeOptions.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.value}
                  onClick={() => { setMode(m.value); setSubmitted(false); }}
                  className={`flex flex-col items-center gap-0.5 rounded-lg px-2 py-2 text-[10px] font-semibold transition-colors sm:text-xs ${
                    mode === m.value
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:bg-muted"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{m.label}</span>
                  <span className={`text-[8px] font-normal ${mode === m.value ? "text-primary-foreground/70" : "text-muted-foreground/60"}`}>{m.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-[10px] text-muted-foreground sm:text-xs">
            {mode === "monthly" ? "Monthly SIP Amount" : mode === "hybrid" ? "Total Budget (Lump + Monthly)" : "Amount to Invest"}
          </label>
          <div className="relative mt-1">
            <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={budget}
              onChange={(e) => { setBudget(e.target.value); setSubmitted(false); }}
              placeholder={mode === "monthly" ? "e.g. 10000/month" : "e.g. 50000"}
              type="number"
              className="w-full rounded-lg border border-border bg-muted/50 pl-8 pr-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        <div>
          <label className="text-[10px] text-muted-foreground sm:text-xs">Risk Preference</label>
          <div className="mt-1 flex gap-1.5">
            {riskOptions.map((r) => (
              <button
                key={r}
                onClick={() => { setRisk(r); setSubmitted(false); }}
                className={`flex-1 rounded-lg px-2 py-1.5 text-[10px] font-semibold transition-colors sm:text-xs ${
                  risk === r
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/50 text-muted-foreground hover:bg-muted"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={handleSubmit}
          disabled={budgetNum <= 0 || isLoading}
          className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TrendingUp className="h-3.5 w-3.5" />}
          {isLoading ? "Analyzing Market..." : "Get AI Suggestions"}
        </button>
      </div>

      {data && (
        <div className="space-y-3 pt-2 border-t border-border/50">
          <p className="text-[11px] text-foreground/80 sm:text-xs">{data.strategy}</p>

          {data.holdingsAnalysis && (
            <div className="rounded-lg border border-border/50 bg-muted/30 p-3 space-y-1">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">Existing Holdings Analysis</p>
              <p className="text-[10px] text-foreground/70 sm:text-[11px]">{data.holdingsAnalysis}</p>
            </div>
          )}

          <p className="text-[9px] text-muted-foreground sm:text-[10px]">
            Risk Profile: <span className="font-bold text-foreground">{data.riskProfile}</span> ·
            Mode: <span className="font-bold text-foreground capitalize">{data.investmentMode || mode}</span> ·
            Total: <span className="font-bold font-mono text-foreground">₹{data.totalAllocated?.toLocaleString("en-IN")}</span>
          </p>

          <div className="space-y-2">
            {data.suggestions?.map((s: any, i: number) => (
              <div key={i} className="rounded-lg border border-border/50 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold sm:text-sm">{s.symbol}</span>
                    <span className="text-[9px] text-muted-foreground sm:text-[10px]">{s.name}</span>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold sm:text-[10px] ${
                    s.riskLevel === "Low" ? "bg-bullish/10 text-bullish" :
                    s.riskLevel === "High" ? "bg-bearish/10 text-bearish" :
                    "bg-muted text-muted-foreground"
                  }`}>{s.riskLevel}</span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded bg-muted/50 px-1.5 py-1">
                    <p className="text-[8px] text-muted-foreground">{mode === "monthly" ? "Monthly" : "Invest"}</p>
                    <p className="text-[10px] font-bold font-mono sm:text-xs">₹{s.allocationAmount?.toLocaleString("en-IN")}</p>
                  </div>
                  <div className="rounded bg-muted/50 px-1.5 py-1">
                    <p className="text-[8px] text-muted-foreground">{mode === "monthly" ? "Units/mo" : "Shares"}</p>
                    <p className="text-[10px] font-bold font-mono sm:text-xs">{s.suggestedShares}</p>
                  </div>
                  <div className="rounded bg-muted/50 px-1.5 py-1">
                    <p className="text-[8px] text-muted-foreground">Return</p>
                    <p className="text-[10px] font-bold font-mono text-bullish sm:text-xs">{s.expectedReturn}</p>
                  </div>
                </div>

                <p className="text-[10px] text-foreground/70 sm:text-[11px]">{s.reasoning}</p>

                {s.keyStrengths?.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {s.keyStrengths.map((str: string, j: number) => (
                      <span key={j} className="inline-flex items-center gap-0.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[8px] text-primary sm:text-[9px]">
                        <ChevronRight className="h-2 w-2" />{str}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default InvestmentAdvisor;
