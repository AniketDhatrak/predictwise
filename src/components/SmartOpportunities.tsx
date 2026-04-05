import { Link } from "react-router-dom";
import { Gem, TrendingDown, ArrowUpRight, Loader2, Shield, AlertTriangle, Zap, Sparkles } from "lucide-react";
import { useSmartOpportunities } from "@/hooks/useMarketIntelligence";

const riskColors = {
  Low: "text-bullish bg-bullish/10",
  Medium: "text-neutral bg-neutral/10",
  High: "text-bearish bg-bearish/10",
};

const SmartOpportunities = () => {
  const { data, isLoading, isError } = useSmartOpportunities();

  if (isError) return null;

  return (
    <div className="glass-card rounded-xl p-4 space-y-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
          <Gem className="h-4 w-4 text-primary" /> Smart Buy Opportunities
        </h3>
        {data?.marketCondition && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[8px] font-medium text-muted-foreground">
            {data.marketCondition}
          </span>
        )}
      </div>

      {data?.contextNote && (
        <p className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-[10px] text-foreground/80 sm:text-[11px]">
          <Sparkles className="mr-1 inline h-3 w-3 text-primary" />
          {data.contextNote}
        </p>
      )}

      {isLoading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span className="ml-2 text-xs text-muted-foreground">Scanning for opportunities...</span>
        </div>
      )}

      {data?.opportunities?.length === 0 && !isLoading && (
        <p className="py-6 text-center text-xs text-muted-foreground">
          No undervalued opportunities detected in current market conditions.
        </p>
      )}

      <div className="space-y-3">
        {data?.opportunities?.map((opp: any, i: number) => (
          <div key={i} className="rounded-lg border border-border/50 p-3 space-y-2">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold">{opp.symbol}</span>
                  <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[8px] font-bold text-primary">
                    <TrendingDown className="mr-0.5 inline h-2.5 w-2.5" />
                    {opp.undervaluationPct?.toFixed(1)}% Undervalued
                  </span>
                </div>
                <p className="text-[10px] text-muted-foreground">{opp.name}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${riskColors[opp.riskLevel as keyof typeof riskColors] || riskColors.Medium}`}>
                {opp.riskLevel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <MiniStat label="Current" value={`₹${opp.currentPrice?.toLocaleString("en-IN")}`} />
              <MiniStat label="Fair Value" value={`₹${opp.fairValue?.toLocaleString("en-IN")}`} highlight />
              <MiniStat label="Confidence" value={`${opp.confidence}%`} />
              <MiniStat label="Recovery" value={opp.recoveryProbability || "N/A"} />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <ReturnBadge label="1M" value={opp.expectedReturn1M} />
              <ReturnBadge label="3M" value={opp.expectedReturn3M} />
              <ReturnBadge label="1Y" value={opp.expectedReturn1Y} />
            </div>

            <p className="text-[10px] text-foreground/70 sm:text-[11px]">{opp.reasoning}</p>

            {opp.triggers?.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {opp.triggers.map((t: string, j: number) => (
                  <span key={j} className="inline-flex items-center gap-0.5 rounded-full bg-muted px-1.5 py-0.5 text-[8px] text-muted-foreground">
                    {t}
                  </span>
                ))}
              </div>
            )}

            <Link
              to={`/stock/${opp.symbol}`}
              className="flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
            >
              Analyze <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        ))}
      </div>

      <p className="text-[8px] text-muted-foreground italic">
        Based on RSI, support levels, fundamentals, and macro conditions. Not financial advice.
      </p>
    </div>
  );
};

function MiniStat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="rounded bg-muted/50 px-1.5 py-1 text-center">
      <p className="text-[8px] text-muted-foreground">{label}</p>
      <p className={`text-[10px] font-bold font-mono ${highlight ? "text-primary" : ""} sm:text-xs`}>{value}</p>
    </div>
  );
}

function ReturnBadge({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded bg-bullish/5 px-1.5 py-1 text-center">
      <p className="text-[8px] text-muted-foreground">{label}</p>
      <p className="text-[10px] font-bold font-mono text-bullish sm:text-xs">+{value}%</p>
    </div>
  );
}

export default SmartOpportunities;
