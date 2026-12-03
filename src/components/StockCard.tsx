import { Link } from "react-router-dom";
import { TrendingUp, TrendingDown, Shield, AlertTriangle, Zap } from "lucide-react";
import type { StockPick } from "@/types/market";

const riskConfig = {
  Low: { icon: Shield, className: "text-bullish bg-bullish/10" },
  Medium: { icon: AlertTriangle, className: "text-neutral bg-neutral/10" },
  High: { icon: Zap, className: "text-bearish bg-bearish/10" },
};

const StockCard = ({ stock }: { stock: StockPick }) => {
  const risk = riskConfig[stock.riskLevel] ?? riskConfig.Medium;
  const RiskIcon = risk.icon;
  const isPositive = stock.changePct >= 0;
  const hasScore = typeof stock.aiScore === "number" && Number.isFinite(stock.aiScore);
  const statusLabel = stock.calibrationStatus ?? "UNBACKTESTED";

  return (
    <Link
      to={`/stock/${encodeURIComponent(stock.symbol)}`}
      className="glass-card group block rounded-xl p-5 transition-all hover:glow-primary hover:border-primary/30"
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-bold">{stock.symbol}</h3>
          <p className="truncate text-xs text-muted-foreground">{stock.name}</p>
        </div>
        <div className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${risk.className}`}>
          <span className="flex items-center gap-1">
            <RiskIcon className="h-3 w-3" />
            {stock.riskLevel}
          </span>
        </div>
      </div>

      <div className="mb-4 flex items-baseline gap-2">
        <span className="text-xl font-bold font-mono tabular-nums">
          ₹{stock.cmp.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
        <span className={`flex items-center gap-0.5 text-sm font-semibold font-mono tabular-nums ${isPositive ? "text-bullish" : "text-bearish"}`}>
          {isPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
          {isPositive ? "+" : ""}
          {stock.changePct.toFixed(2)}%
        </span>
      </div>

      {hasScore ? (
        <div className="mb-4 flex items-center gap-3">
          <div className="flex-1">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Setup Score ({statusLabel})</span>
              <span className="font-bold text-primary font-mono">{stock.aiScore}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${Math.max(0, Math.min(100, stock.aiScore!))}%` }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="mb-4 rounded-md border border-border/70 bg-muted/30 px-2.5 py-1.5 text-[11px] text-muted-foreground">
          Model Status: <span className="font-mono font-semibold text-amber-300">{statusLabel}</span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-2.5 text-center font-mono tabular-nums">
        <div>
          <p className="font-sans text-[10px] text-muted-foreground">RSI(14)</p>
          <p className="text-xs font-bold text-foreground">
            {stock.technicals?.rsi != null ? stock.technicals.rsi.toFixed(1) : "—"}
          </p>
        </div>
        <div>
          <p className="font-sans text-[10px] text-muted-foreground">Volume</p>
          <p className="text-xs font-bold text-foreground">
            {stock.volume ? stock.volume.toLocaleString("en-IN") : "—"}
          </p>
        </div>
        <div>
          <p className="font-sans text-[10px] text-muted-foreground">Trend</p>
          <p className="text-xs font-bold text-foreground">
            {stock.technicals?.trend ?? (isPositive ? "Bullish" : "Bearish")}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate font-medium text-foreground">{stock.sector}</span>
        <span className="shrink-0 font-mono text-[10px]">
          {stock.dataSource ?? "Verified NSE"}
        </span>
      </div>
    </Link>
  );
};

export default StockCard;
