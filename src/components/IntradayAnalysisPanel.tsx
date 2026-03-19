import {
  TrendingUp, TrendingDown, Shield, Target, Activity, AlertTriangle, Zap,
  BarChart3, ArrowUpRight, ArrowDownRight, Minus, Clock, Eye, RefreshCw
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { IntradayPrediction } from "@/hooks/useIntradayPrediction";

interface IntradayAnalysisPanelProps {
  prediction: IntradayPrediction;
  currentPrice: number;
  openPrice: number;
  dayHigh: number;
  dayLow: number;
  symbol: string;
}

const signalColors: Record<string, string> = {
  "Strong Buy": "bg-bullish/15 text-bullish border-bullish/30",
  "Buy": "bg-bullish/10 text-bullish border-bullish/20",
  "Hold": "bg-neutral/10 text-neutral border-neutral/20",
  "Sell": "bg-bearish/10 text-bearish border-bearish/20",
  "Strong Sell": "bg-bearish/15 text-bearish border-bearish/30",
};

const signalIcons: Record<string, React.ReactNode> = {
  "Strong Buy": <ArrowUpRight className="h-4 w-4" />,
  "Buy": <TrendingUp className="h-4 w-4" />,
  "Hold": <Minus className="h-4 w-4" />,
  "Sell": <TrendingDown className="h-4 w-4" />,
  "Strong Sell": <ArrowDownRight className="h-4 w-4" />,
};

function classifyBreakout(breakout: IntradayPrediction["breakout"]): { label: string; color: string } {
  if (!breakout?.detected) return { label: "No Breakout", color: "text-muted-foreground" };
  const desc = (breakout.description || "").toLowerCase();
  if (desc.includes("strong") || desc.includes("confirmed") || breakout.type === "volume_breakout") {
    return { label: "Strong Breakout", color: "text-bullish" };
  }
  if (desc.includes("fake") || desc.includes("false") || desc.includes("trap")) {
    return { label: "Fake Breakout", color: "text-bearish" };
  }
  return { label: "Weak Breakout", color: "text-neutral" };
}

const IntradayAnalysisPanel = ({
  prediction,
  currentPrice,
  openPrice,
  dayHigh,
  dayLow,
  symbol,
}: IntradayAnalysisPanelProps) => {
  const { analystSummary, keyLevels, signal, breakout, tradeSetup, momentum, priceRange, marketContext } = prediction;
  const breakoutClass = classifyBreakout(breakout);

  return (
    <div className="space-y-4">
      {/* Real-time update indicator */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-bullish animate-pulse" />
          <span className="text-[10px] text-muted-foreground font-medium">Live Intraday Analysis</span>
        </div>
        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <RefreshCw className="h-2.5 w-2.5" /> Auto-refreshes every 5 min
        </span>
      </div>

      {/* Analyst Summary */}
      {analystSummary && (
        <Card className="border-primary/20 bg-primary/5">
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Eye className="h-4 w-4 text-primary" />
              <span className="uppercase tracking-wider text-xs font-semibold text-muted-foreground">Intraday Outlook</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-sm leading-relaxed text-foreground">{analystSummary}</p>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {/* Key Levels */}
        {keyLevels && (
          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Target className="h-3.5 w-3.5 text-primary" />
                Key Levels
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-2.5">
              <div className="space-y-1.5">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Support</p>
                <div className="flex gap-2">
                  <span className="rounded-md bg-bullish/10 border border-bullish/20 px-2.5 py-1 text-xs font-mono font-semibold text-bullish">
                    S1: ₹{keyLevels.support1.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </span>
                  <span className="rounded-md bg-bullish/10 border border-bullish/20 px-2.5 py-1 text-xs font-mono font-semibold text-bullish">
                    S2: ₹{keyLevels.support2.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Resistance</p>
                <div className="flex gap-2">
                  <span className="rounded-md bg-bearish/10 border border-bearish/20 px-2.5 py-1 text-xs font-mono font-semibold text-bearish">
                    R1: ₹{keyLevels.resistance1.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </span>
                  <span className="rounded-md bg-bearish/10 border border-bearish/20 px-2.5 py-1 text-xs font-mono font-semibold text-bearish">
                    R2: ₹{keyLevels.resistance2.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-border/40">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">VWAP</span>
                <span className="text-xs font-mono font-bold text-primary">
                  ₹{keyLevels.vwap.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-muted-foreground">Day High / Low</span>
                <span className="text-xs font-mono text-foreground">
                  ₹{dayHigh.toLocaleString("en-IN", { maximumFractionDigits: 2 })} / ₹{dayLow.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-muted-foreground">Open</span>
                <span className="text-xs font-mono text-foreground">₹{openPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Buy/Sell Signal */}
        {signal && (
          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Zap className="h-3.5 w-3.5 text-primary" />
                AI Signal
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="flex items-center gap-3 mb-3">
                <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold ${signalColors[signal.action] || "bg-muted text-foreground"}`}>
                  {signalIcons[signal.action]}
                  {signal.action}
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-muted-foreground uppercase">Confidence</p>
                  <p className="text-lg font-bold font-mono text-foreground">{signal.confidence}%</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">{signal.reasoning}</p>
            </CardContent>
          </Card>
        )}

        {/* Breakout Detection with classification */}
        {breakout && (
          <Card className={breakout.detected ? "border-primary/30 bg-primary/5" : ""}>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <AlertTriangle className="h-3.5 w-3.5 text-primary" />
                Breakout Detection
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {breakout.detected ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-primary border-primary/30 bg-primary/10">
                      {breakout.type.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}
                    </Badge>
                    <Badge variant="outline" className={`${breakoutClass.color} border-current/20`}>
                      {breakoutClass.label}
                    </Badge>
                  </div>
                  <p className="text-xs font-mono text-muted-foreground">Level: ₹{breakout.level.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p>
                  <p className="text-xs text-foreground leading-relaxed">{breakout.description}</p>
                </div>
              ) : (
                <div className="space-y-1">
                  <Badge variant="secondary" className="text-muted-foreground">No Breakout</Badge>
                  <p className="text-xs text-muted-foreground">{breakout.description}</p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Trade Setup */}
        {tradeSetup && (
          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Shield className="h-3.5 w-3.5 text-primary" />
                Trade Setup
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-2">
              <Badge variant="outline" className="text-primary border-primary/30">{tradeSetup.action}</Badge>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md bg-muted/50 p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Entry Zone</p>
                  <p className="font-mono font-semibold text-foreground">
                    ₹{tradeSetup.entryLow.toLocaleString("en-IN")} – ₹{tradeSetup.entryHigh.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="rounded-md bg-bullish/10 p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Target</p>
                  <p className="font-mono font-semibold text-bullish">₹{tradeSetup.target.toLocaleString("en-IN")}</p>
                </div>
                <div className="rounded-md bg-bearish/10 p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Stop Loss</p>
                  <p className="font-mono font-semibold text-bearish">₹{tradeSetup.stopLoss.toLocaleString("en-IN")}</p>
                </div>
                <div className="rounded-md bg-muted/50 p-2">
                  <p className="text-[10px] text-muted-foreground uppercase">Risk:Reward</p>
                  <p className="font-mono font-semibold text-foreground">{tradeSetup.riskReward}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Momentum Indicators */}
        {momentum && (
          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Activity className="h-3.5 w-3.5 text-primary" />
                Momentum Indicators
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">RSI</span>
                <span className="font-mono font-semibold text-foreground">
                  {momentum.rsi.toFixed(1)}
                  <span className={`ml-1 text-[10px] ${momentum.rsi > 70 ? "text-bearish" : momentum.rsi < 30 ? "text-bullish" : "text-muted-foreground"}`}>
                    ({momentum.rsiZone})
                  </span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className={`h-full rounded-full transition-all ${momentum.rsi > 70 ? "bg-bearish" : momentum.rsi < 30 ? "bg-bullish" : "bg-primary"}`}
                  style={{ width: `${Math.min(momentum.rsi, 100)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">MACD</span>
                <span className="font-semibold text-foreground">{momentum.macdSignal}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Volume</span>
                <span className="font-semibold text-foreground">{momentum.volumeAnalysis}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Trend</span>
                <span className="font-semibold text-foreground">{momentum.trendStrength}</span>
              </div>
            </CardContent>
          </Card>
        )}

        {/* AI Prediction Range */}
        {priceRange && (
          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <BarChart3 className="h-3.5 w-3.5 text-primary" />
                Intraday Prediction
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-3">
              <div className="text-center">
                <p className="text-[10px] text-muted-foreground uppercase mb-1">Expected Range</p>
                <p className="text-base font-bold font-mono text-foreground">
                  ₹{priceRange.low.toLocaleString("en-IN")} – ₹{priceRange.high.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md bg-bullish/10 p-2 text-center">
                  <p className="text-[10px] text-muted-foreground uppercase">Bullish</p>
                  <p className="text-lg font-bold font-mono text-bullish">{priceRange.bullishProbability}%</p>
                </div>
                <div className="rounded-md bg-bearish/10 p-2 text-center">
                  <p className="text-[10px] text-muted-foreground uppercase">Bearish</p>
                  <p className="text-lg font-bold font-mono text-bearish">{priceRange.bearishProbability}%</p>
                </div>
              </div>
              <div className="relative h-2 rounded-full bg-muted overflow-hidden">
                <div className="absolute left-0 top-0 h-full rounded-full bg-bullish" style={{ width: `${priceRange.bullishProbability}%` }} />
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Market Context */}
      {marketContext && (
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <TrendingUp className="h-3.5 w-3.5 text-primary" />
              Market Context
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-xs text-foreground leading-relaxed">{marketContext}</p>
          </CardContent>
        </Card>
      )}

      {/* Compliance Disclaimer */}
      <div className="rounded-lg border border-border/40 bg-muted/20 px-4 py-3">
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          <strong>Disclaimer:</strong> This analysis is generated using AI models and market data. It is intended for informational purposes only and should not be considered financial advice. Please consult a SEBI-registered investment advisor before making any trading decisions.
        </p>
      </div>
    </div>
  );
};

export default IntradayAnalysisPanel;
