import { useMemo } from "react";
import { Activity, Target, TrendingUp, Clock } from "lucide-react";
import type { IntradayPredictionPoint } from "@/hooks/useIntradayPrediction";
import type { ChartPoint } from "@/hooks/useLiveStockData";

interface Props {
  predictions: IntradayPredictionPoint[];
  actualData: ChartPoint[];
  currentPrice: number;
  closingPrediction: number;
}

interface AccuracyMetrics {
  mae: number;
  directionAccuracy: number;
  deviation: number;
  matchedPoints: number;
  timeline: { time: string; accuracy: number }[];
}

function computeMetrics(
  predictions: IntradayPredictionPoint[],
  actualData: ChartPoint[]
): AccuracyMetrics {
  const actualMap = new Map<string, number>();
  actualData.forEach((p) => {
    const t = p.date.includes("T") ? p.date.slice(11, 16) : "";
    if (t) actualMap.set(t, p.price);
  });

  let totalError = 0;
  let correctDir = 0;
  let matched = 0;
  const timeline: { time: string; accuracy: number }[] = [];
  let prevActual: number | null = null;
  let prevPred: number | null = null;

  for (const pred of predictions) {
    const actual = actualMap.get(pred.time);
    if (actual == null) continue;
    matched++;
    const err = Math.abs(pred.price - actual);
    totalError += err;
    const acc = Math.max(0, 100 - (err / actual) * 100);
    timeline.push({ time: pred.time, accuracy: Math.round(acc * 10) / 10 });

    if (prevActual != null && prevPred != null) {
      const actualDir = actual > prevActual ? 1 : actual < prevActual ? -1 : 0;
      const predDir = pred.price > prevPred ? 1 : pred.price < prevPred ? -1 : 0;
      if (actualDir === predDir) correctDir++;
    }
    prevActual = actual;
    prevPred = pred.price;
  }

  const mae = matched > 0 ? totalError / matched : 0;
  const dirPairs = Math.max(matched - 1, 1);
  const directionAccuracy = matched > 1 ? (correctDir / dirPairs) * 100 : 0;
  const lastActual = actualData.length > 0 ? actualData[actualData.length - 1].price : 0;
  const lastPred = predictions.length > 0 ? predictions[predictions.length - 1].price : 0;
  const deviation = lastActual > 0 ? ((lastPred - lastActual) / lastActual) * 100 : 0;

  return { mae, directionAccuracy, deviation, matchedPoints: matched, timeline };
}

const IntradayAccuracyTracker = ({ predictions, actualData, currentPrice, closingPrediction: _closingPrediction }: Props) => {
  const metrics = useMemo(
    () => computeMetrics(predictions, actualData),
    [predictions, actualData]
  );

  if (metrics.matchedPoints < 2) return null;

  const overallAccuracy = metrics.mae > 0 && currentPrice > 0
    ? Math.max(0, 100 - (metrics.mae / currentPrice) * 100)
    : 0;

  const now = new Date();
  const lastUpdated = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;

  return (
    <div className="glass-card rounded-xl p-4 space-y-3 sm:p-5">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
          <Activity className="h-4 w-4 text-primary" /> Intraday Accuracy Tracker
        </h3>
        <span className="flex items-center gap-1 text-[9px] text-muted-foreground">
          <Clock className="h-2.5 w-2.5" /> {lastUpdated} IST
        </span>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <MetricCard
          label="Current Accuracy"
          value={`${overallAccuracy.toFixed(1)}%`}
          color={overallAccuracy >= 95 ? "text-bullish" : overallAccuracy >= 90 ? "text-primary" : "text-bearish"}
        />
        <MetricCard
          label="MAE"
          value={`₹${metrics.mae.toFixed(2)}`}
          color={metrics.mae < currentPrice * 0.01 ? "text-bullish" : "text-bearish"}
        />
        <MetricCard
          label="Direction Accuracy"
          value={`${metrics.directionAccuracy.toFixed(0)}%`}
          color={metrics.directionAccuracy >= 60 ? "text-bullish" : "text-bearish"}
          icon={<TrendingUp className="h-3 w-3" />}
        />
        <MetricCard
          label="Deviation"
          value={`${metrics.deviation >= 0 ? "+" : ""}${metrics.deviation.toFixed(2)}%`}
          color={Math.abs(metrics.deviation) < 1 ? "text-bullish" : "text-bearish"}
          icon={<Target className="h-3 w-3" />}
        />
      </div>

      {/* Mini Accuracy Timeline */}
      {metrics.timeline.length > 3 && (
        <div className="space-y-1.5">
          <p className="text-[9px] font-medium text-muted-foreground uppercase">Accuracy Timeline</p>
          <div className="flex items-end gap-[2px] h-8">
            {metrics.timeline.map((pt, i) => {
              const h = Math.max(4, (pt.accuracy / 100) * 32);
              const isGood = pt.accuracy >= 98;
              return (
                <div
                  key={i}
                  className={`flex-1 rounded-sm transition-colors ${isGood ? "bg-bullish/60" : pt.accuracy >= 95 ? "bg-primary/50" : "bg-bearish/50"}`}
                  style={{ height: `${h}px` }}
                  title={`${pt.time}: ${pt.accuracy}%`}
                />
              );
            })}
          </div>
          <div className="flex justify-between text-[8px] text-muted-foreground">
            <span>{metrics.timeline[0]?.time}</span>
            <span>{metrics.timeline[metrics.timeline.length - 1]?.time}</span>
          </div>
        </div>
      )}

      <p className="text-[9px] text-muted-foreground">
        Based on {metrics.matchedPoints} matched prediction points vs actual market prices.
      </p>
    </div>
  );
};

function MetricCard({ label, value, color, icon }: { label: string; value: string; color: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-muted/50 p-2.5 text-center">
      <p className="text-[8px] text-muted-foreground sm:text-[9px]">{label}</p>
      <p className={`mt-0.5 text-sm font-bold font-mono ${color} sm:text-base flex items-center justify-center gap-1`}>
        {icon}{value}
      </p>
    </div>
  );
}

export default IntradayAccuracyTracker;
