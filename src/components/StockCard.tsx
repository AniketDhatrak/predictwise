import { Link } from "react-router-dom";
import { TrendingUp, TrendingDown, Shield, AlertTriangle, Zap } from "lucide-react";
import type { StockPick } from "@/data/mockData";

const riskConfig = {
  Low: { icon: Shield, className: "text-bullish bg-bullish/10" },
  Medium: { icon: AlertTriangle, className: "text-neutral bg-neutral/10" },
  High: { icon: Zap, className: "text-bearish bg-bearish/10" },
};

const StockCard = ({ stock }: { stock: StockPick }) => {
  const risk = riskConfig[stock.riskLevel];
  const RiskIcon = risk.icon;
  const isPositive = stock.changePct >= 0;

  return (
    <Link
      to={`/stock/${stock.id}`}
      className="glass-card group block rounded-xl p-5 transition-all hover:glow-primary hover:border-primary/30"
    >
      <div className="mb-3 flex items-start justify-between">
        <div>
          <h3 className="text-base font-bold">{stock.symbol}</h3>
          <p className="text-xs text-muted-foreground">{stock.name}</p>
        </div>
        <div className={`rounded-full px-2.5 py-1 text-xs font-semibold ${risk.className}`}>
          <span className="flex items-center gap-1">
            <RiskIcon className="h-3 w-3" />
            {stock.riskLevel}
          </span>
        </div>
      </div>

      <div className="mb-4 flex items-baseline gap-2">
        <span className="text-xl font-bold font-mono">₹{stock.cmp.toLocaleString("en-IN")}</span>
        <span className={`flex items-center gap-0.5 text-sm font-semibold ${isPositive ? "text-bullish" : "text-bearish"}`}>
          {isPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
          {isPositive ? "+" : ""}{stock.changePct.toFixed(2)}%
        </span>
      </div>

      <div className="mb-4 flex items-center gap-3">
        <div className="flex-1">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">AI Score</span>
            <span className="font-bold text-primary">{stock.aiScore}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${stock.aiScore}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-2.5 text-center">
        <div>
          <p className="text-[10px] text-muted-foreground">1M</p>
          <p className="text-sm font-bold text-bullish">+{stock.expectedReturn1M}%</p>
        </div>
        <div>
          <p className="text-[10px] text-muted-foreground">3M</p>
          <p className="text-sm font-bold text-bullish">+{stock.expectedReturn3M}%</p>
        </div>
        <div>
          <p className="text-[10px] text-muted-foreground">1Y</p>
          <p className="text-sm font-bold text-bullish">+{stock.expectedReturn1Y}%</p>
        </div>
      </div>

      <div className="mt-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{stock.sector}</span> · Hold {stock.holdingDuration}
      </div>
    </Link>
  );
};

export default StockCard;
