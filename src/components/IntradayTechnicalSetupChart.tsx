import { useEffect, useMemo, useRef, useState } from "react";
import {
  createChart,
  ColorType,
  LineStyle,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  type UTCTimestamp,
} from "lightweight-charts";
import { Layers, SlidersHorizontal, TrendingUp, TrendingDown } from "lucide-react";
import type { OHLCVCandle } from "@/lib/indicators";
import type { IntradayTechnicalSetup } from "@/lib/nextDayAndTechnicalEngine";

interface IntradayTechnicalSetupChartProps {
  symbol: string;
  candles: OHLCVCandle[];
  setup: IntradayTechnicalSetup | null;
  isLoading?: boolean;
}

type OverlayKey =
  | "vwap"
  | "emas"
  | "supertrend"
  | "bollinger"
  | "cpr"
  | "pivots"
  | "pdhl"
  | "orb"
  | "fibonacci"
  | "sr"
  | "trendlines";

const OVERLAY_DEFS: Array<{ key: OverlayKey; label: string; colorDot: string; defaultOn: boolean }> = [
  { key: "vwap", label: "VWAP & ±1σ", colorDot: "#f59e0b", defaultOn: true },
  { key: "emas", label: "EMA 9 / 20 / 50", colorDot: "#38bdf8", defaultOn: true },
  { key: "supertrend", label: "SuperTrend (10,3)", colorDot: "#22c55e", defaultOn: true },
  { key: "cpr", label: "CPR (TC/P/BC)", colorDot: "#a855f7", defaultOn: true },
  { key: "pdhl", label: "PDH / PDL / PDC", colorDot: "#f97316", defaultOn: true },
  { key: "orb", label: "ORB 15m H/L", colorDot: "#14b8a6", defaultOn: true },
  { key: "sr", label: "Support & Resistance", colorDot: "#ec4899", defaultOn: true },
  { key: "trendlines", label: "Auto Trendlines", colorDot: "#eab308", defaultOn: true },
  { key: "pivots", label: "Pivots R1–R3 / S1–S3", colorDot: "#6366f1", defaultOn: false },
  { key: "bollinger", label: "Bollinger (20,2σ)", colorDot: "#64748b", defaultOn: false },
  { key: "fibonacci", label: "Fibonacci (23.6–78.6%)", colorDot: "#fbbf24", defaultOn: false },
];

export default function IntradayTechnicalSetupChart({
  symbol,
  candles,
  setup,
  isLoading = false,
}: IntradayTechnicalSetupChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Record<OverlayKey, boolean>>(() => {
    const init = {} as Record<OverlayKey, boolean>;
    for (const d of OVERLAY_DEFS) init[d.key] = d.defaultOn;
    return init;
  });

  const toggleOverlay = (key: OverlayKey) => {
    setActive((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAll = (val: boolean) => {
    const next = {} as Record<OverlayKey, boolean>;
    for (const d of OVERLAY_DEFS) next[d.key] = val;
    setActive(next);
  };

  // Deduplicated sorted candles for lightweight-charts
  const cleanCandles = useMemo(() => {
    const map = new Map<number, OHLCVCandle>();
    for (const c of candles) {
      const sec = Math.floor(c.timestamp / 1000);
      if (Number.isFinite(sec) && c.close > 0) {
        map.set(sec, c);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([sec, c]) => ({ sec: sec as UTCTimestamp, ...c }));
  }, [candles]);

  useEffect(() => {
    if (!containerRef.current || cleanCandles.length === 0 || !setup) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#94a3b8",
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(148, 163, 184, 0.10)" },
        horzLines: { color: "rgba(148, 163, 184, 0.10)" },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.08, bottom: 0.18 },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: { mode: 0 },
      handleScroll: { vertTouchDrag: false },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#10b981",
      downColor: "#ef4444",
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
    });

    candleSeries.setData(
      cleanCandles.map((c) => ({
        time: c.sec,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
    });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } });
    volSeries.setData(
      cleanCandles.map((c) => ({
        time: c.sec,
        value: c.volume,
        color: c.close >= c.open ? "rgba(16, 185, 129, 0.25)" : "rgba(239, 68, 68, 0.25)",
      }))
    );

    const dedupLine = (pts: Array<{ timeSec: number; value: number }>) => {
      const m = new Map<number, number>();
      for (const p of pts) m.set(p.timeSec, p.value);
      return Array.from(m.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([t, v]) => ({ time: t as UTCTimestamp, value: v }));
    };

    // 1. Session VWAP & ±1σ Bands
    if (active.vwap && setup.series.vwap.length > 0) {
      chart
        .addSeries(LineSeries, {
          color: "#f59e0b",
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          title: "VWAP",
        })
        .setData(dedupLine(setup.series.vwap));

      chart
        .addSeries(LineSeries, {
          color: "rgba(245, 158, 11, 0.45)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
        })
        .setData(dedupLine(setup.series.vwapUpper1));

      chart
        .addSeries(LineSeries, {
          color: "rgba(245, 158, 11, 0.45)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
        })
        .setData(dedupLine(setup.series.vwapLower1));
    }

    // 2. EMA 9 / 20 / 50
    if (active.emas) {
      if (setup.series.ema9.length > 0) {
        chart
          .addSeries(LineSeries, {
            color: "#38bdf8",
            lineWidth: 1,
            priceLineVisible: false,
            title: "EMA 9",
          })
          .setData(dedupLine(setup.series.ema9));
      }
      if (setup.series.ema20.length > 0) {
        chart
          .addSeries(LineSeries, {
            color: "#818cf8",
            lineWidth: 2,
            priceLineVisible: false,
            title: "EMA 20",
          })
          .setData(dedupLine(setup.series.ema20));
      }
      if (setup.series.ema50.length > 0) {
        chart
          .addSeries(LineSeries, {
            color: "#f472b6",
            lineWidth: 2,
            priceLineVisible: false,
            title: "EMA 50",
          })
          .setData(dedupLine(setup.series.ema50));
      }
    }

    // 3. SuperTrend (10,3) colored dynamically per bar
    if (active.supertrend && setup.series.supertrend.length > 0) {
      const stSeries = chart.addSeries(LineSeries, {
        lineWidth: 2,
        priceLineVisible: false,
        title: "SuperTrend",
      });
      const stMap = new Map<number, { value: number; trend: "UP" | "DOWN" }>();
      for (const p of setup.series.supertrend) {
        stMap.set(p.timeSec, { value: p.value, trend: p.trend });
      }
      stSeries.setData(
        Array.from(stMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([t, p]) => ({
            time: t as UTCTimestamp,
            value: p.value,
            color: p.trend === "UP" ? "#22c55e" : "#ef4444",
          }))
      );
    }

    // 4. Bollinger Bands (20, 2σ)
    if (active.bollinger && setup.series.bbUpper.length > 0) {
      chart
        .addSeries(LineSeries, {
          color: "rgba(148, 163, 184, 0.55)",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          priceLineVisible: false,
          lastValueVisible: false,
        })
        .setData(dedupLine(setup.series.bbUpper));
      chart
        .addSeries(LineSeries, {
          color: "rgba(148, 163, 184, 0.55)",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          priceLineVisible: false,
          lastValueVisible: false,
        })
        .setData(dedupLine(setup.series.bbLower));
    }

    // 5. Auto-Detected Support & Resistance Trendlines
    if (active.trendlines) {
      if (setup.trendlines.resistance && setup.trendlines.resistance.points.length >= 2) {
        chart
          .addSeries(LineSeries, {
            color: "#fb7185",
            lineWidth: 2,
            lineStyle: LineStyle.LargeDashed,
            priceLineVisible: false,
            lastValueVisible: false,
            title: "Res TL",
          })
          .setData(dedupLine(setup.trendlines.resistance.points));
      }
      if (setup.trendlines.support && setup.trendlines.support.points.length >= 2) {
        chart
          .addSeries(LineSeries, {
            color: "#34d399",
            lineWidth: 2,
            lineStyle: LineStyle.LargeDashed,
            priceLineVisible: false,
            lastValueVisible: false,
            title: "Sup TL",
          })
          .setData(dedupLine(setup.trendlines.support.points));
      }
    }

    // Horizontal Institutional Price Lines
    const addHLine = (price: number, color: string, title: string, style: LineStyle = LineStyle.Dashed) => {
      if (!Number.isFinite(price) || price <= 0) return;
      candleSeries.createPriceLine({
        price,
        color,
        lineWidth: 1,
        lineStyle: style,
        axisLabelVisible: true,
        title,
      });
    };

    // 6. Central Pivot Range (CPR)
    if (active.cpr && setup.pivots) {
      addHLine(setup.pivots.tc, "#a855f7", "CPR TC", LineStyle.Solid);
      addHLine(setup.pivots.pp, "#c084fc", "Pivot", LineStyle.Dashed);
      addHLine(setup.pivots.bc, "#a855f7", "CPR BC", LineStyle.Solid);
    }

    // 7. Classic Floor Pivots (R1-R3, S1-S3)
    if (active.pivots && setup.pivots) {
      addHLine(setup.pivots.r1, "#6366f1", "R1", LineStyle.Dotted);
      addHLine(setup.pivots.r2, "#6366f1", "R2", LineStyle.Dotted);
      addHLine(setup.pivots.s1, "#6366f1", "S1", LineStyle.Dotted);
      addHLine(setup.pivots.s2, "#6366f1", "S2", LineStyle.Dotted);
    }

    // 8. Previous Day High / Low / Close
    if (active.pdhl && setup.prevDay) {
      addHLine(setup.prevDay.high, "#f97316", "PDH", LineStyle.Solid);
      addHLine(setup.prevDay.low, "#f97316", "PDL", LineStyle.Solid);
      addHLine(setup.prevDay.close, "#fb923c", "PDC", LineStyle.Dotted);
    }

    // 9. Opening Range (15m ORB High / Low)
    if (active.orb && setup.openingRange15) {
      addHLine(setup.openingRange15.high, "#14b8a6", "ORB 15m H", LineStyle.Dashed);
      addHLine(setup.openingRange15.low, "#14b8a6", "ORB 15m L", LineStyle.Dashed);
    }

    // 10. Swing Support & Resistance Zones
    if (active.sr) {
      setup.resistanceLevels.slice(0, 2).forEach((lvl, i) => addHLine(lvl, "#ec4899", `Res ${i + 1}`, LineStyle.Dashed));
      setup.supportLevels.slice(0, 2).forEach((lvl, i) => addHLine(lvl, "#10b981", `Sup ${i + 1}`, LineStyle.Dashed));
    }

    // 11. Fibonacci Retracements (23.6%, 38.2%, 50%, 61.8%, 78.6%)
    if (active.fibonacci && setup.fibonacci) {
      setup.fibonacci.levels
        .filter((l) => !["0%", "100%"].includes(l.ratio))
        .forEach((l) => addHLine(l.price, "#fbbf24", `Fib ${l.ratio}`, LineStyle.Dotted));
    }

    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        chart.applyOptions({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [cleanCandles, setup, active]);

  if (isLoading && !setup) {
    return (
      <section className="rounded-lg border border-border bg-card p-5">
        <div className="h-6 w-72 animate-pulse rounded bg-muted/60" />
        <div className="mt-4 h-96 animate-pulse rounded-md bg-muted/40" />
      </section>
    );
  }

  if (!setup || cleanCandles.length === 0) return null;

  return (
    <section
      aria-label="Intraday Technical Analysis Lines Setup"
      className="rounded-lg border border-border bg-card p-4 space-y-4"
    >
      {/* Header & Bias Telemetry */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <SlidersHorizontal className="h-4 w-4 text-primary" />
            Intraday Technical Analysis Setup — All TA Lines &amp; Overlays ({symbol})
          </h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Interactive candlestick chart with VWAP ±1σ, EMA 9/20/50, SuperTrend (10,3), Bollinger (20,2σ), CPR, Floor Pivots, PDH/PDL/PDC, ORB 15m, Fibonacci, Swing S/R &amp; Auto Trendlines.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold ${
              setup.summary.supertrendBias === "BULLISH"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : setup.summary.supertrendBias === "BEARISH"
                  ? "border-red-500/40 bg-red-500/10 text-red-300"
                  : "border-border bg-muted/40 text-muted-foreground"
            }`}
          >
            {setup.summary.supertrendBias === "BULLISH" ? (
              <TrendingUp className="h-3 w-3" />
            ) : (
              <TrendingDown className="h-3 w-3" />
            )}
            SuperTrend: {setup.summary.supertrendBias}
          </span>
          <span className="rounded border border-border bg-background/60 px-2 py-0.5 text-muted-foreground">
            EMA: <strong className="text-foreground">{setup.summary.emaStack.replace(/_/g, " ")}</strong>
          </span>
          <span className="rounded border border-border bg-background/60 px-2 py-0.5 text-muted-foreground">
            VWAP: <strong className="text-foreground">{setup.summary.priceVsVwap.replace(/_/g, " ")}</strong>
          </span>
        </div>
      </div>

      {/* Interactive Technical Line Toggles */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Toggle technical analysis lines">
        <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <Layers className="h-3.5 w-3.5" />
          TA Lines:
        </span>
        {OVERLAY_DEFS.map((def) => {
          const isOn = active[def.key];
          return (
            <button
              key={def.key}
              type="button"
              onClick={() => toggleOverlay(def.key)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                isOn
                  ? "border-primary/50 bg-primary/15 text-foreground"
                  : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: def.colorDot, opacity: isOn ? 1 : 0.35 }}
              />
              {def.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setAll(true)}
          className="ml-auto rounded border border-border px-2 py-1 text-[10px] font-medium text-muted-foreground hover:text-foreground"
        >
          Show All
        </button>
        <button
          type="button"
          onClick={() => setAll(false)}
          className="rounded border border-border px-2 py-1 text-[10px] font-medium text-muted-foreground hover:text-foreground"
        >
          Clear Lines
        </button>
      </div>

      {/* Candlestick + Technical Overlays Canvas */}
      <div
        ref={containerRef}
        className="h-[390px] w-full rounded-md border border-border/70 bg-background/40"
      />

      {/* Complete Institutional Technical Levels Reference Table */}
      <div className="grid grid-cols-1 gap-3 font-mono text-[11px] tabular-nums md:grid-cols-2 lg:grid-cols-4">
        {/* CPR & Classic Floor Pivots */}
        <div className="rounded-md border border-border bg-background/50 p-3 space-y-1">
          <div className="font-sans text-xs font-semibold text-foreground">CPR &amp; Classic Floor Pivots</div>
          {setup.pivots ? (
            <>
              <div className="flex justify-between">
                <span className="text-purple-400">CPR (BC / PP / TC)</span>
                <span>₹{setup.pivots.bc} / ₹{setup.pivots.pp} / ₹{setup.pivots.tc}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>CPR Type ({setup.pivots.cprWidthPct}%)</span>
                <span className="text-foreground">{setup.pivots.cprType.replace(/_/g, " ")}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-red-400">R1 / R2 / R3</span>
                <span>₹{setup.pivots.r1} / ₹{setup.pivots.r2} / ₹{setup.pivots.r3}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-400">S1 / S2 / S3</span>
                <span>₹{setup.pivots.s1} / ₹{setup.pivots.s2} / ₹{setup.pivots.s3}</span>
              </div>
            </>
          ) : (
            <div className="text-muted-foreground">Prior session data unavailable.</div>
          )}
        </div>

        {/* Previous Day & Opening Range */}
        <div className="rounded-md border border-border bg-background/50 p-3 space-y-1">
          <div className="font-sans text-xs font-semibold text-foreground">PDH / PDL &amp; Opening Range (ORB)</div>
          <div className="flex justify-between">
            <span className="text-orange-400">Prev Day High (PDH)</span>
            <span>{setup.prevDay ? `₹${setup.prevDay.high}` : "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-orange-400">Prev Day Low (PDL)</span>
            <span>{setup.prevDay ? `₹${setup.prevDay.low}` : "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-teal-400">ORB 15m (H / L)</span>
            <span>
              {setup.openingRange15
                ? `₹${setup.openingRange15.high} / ₹${setup.openingRange15.low}`
                : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-teal-400">ORB 30m (H / L)</span>
            <span>
              {setup.openingRange30
                ? `₹${setup.openingRange30.high} / ₹${setup.openingRange30.low}`
                : "—"}
            </span>
          </div>
        </div>

        {/* Swing Support/Resistance & Trendlines */}
        <div className="rounded-md border border-border bg-background/50 p-3 space-y-1">
          <div className="font-sans text-xs font-semibold text-foreground">Swing S/R &amp; Auto Trendlines</div>
          <div className="flex justify-between">
            <span className="text-pink-400">Resistance Zones</span>
            <span>
              {setup.resistanceLevels.length > 0
                ? setup.resistanceLevels.map((v) => `₹${v}`).join(" · ")
                : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-emerald-400">Support Zones</span>
            <span>
              {setup.supportLevels.length > 0
                ? setup.supportLevels.map((v) => `₹${v}`).join(" · ")
                : "—"}
            </span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Res Trendline</span>
            <span className="text-foreground">
              {setup.trendlines.resistance ? `Slope ${setup.trendlines.resistance.slopePerBar}/bar` : "None"}
            </span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Sup Trendline</span>
            <span className="text-foreground">
              {setup.trendlines.support ? `Slope ${setup.trendlines.support.slopePerBar}/bar` : "None"}
            </span>
          </div>
        </div>

        {/* Auto Fibonacci Retracement */}
        <div className="rounded-md border border-border bg-background/50 p-3 space-y-1">
          <div className="font-sans text-xs font-semibold text-foreground">
            Fibonacci ({setup.fibonacci?.direction ?? "AUTO"})
          </div>
          {setup.fibonacci ? (
            <>
              <div className="flex justify-between text-muted-foreground">
                <span>Swing H / L</span>
                <span className="text-foreground">
                  ₹{setup.fibonacci.swingHigh} / ₹{setup.fibonacci.swingLow}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-0.5">
                {setup.fibonacci.levels
                  .filter((l) => ["23.6%", "38.2%", "50%", "61.8%"].includes(l.ratio))
                  .map((l) => (
                    <div key={l.ratio} className="flex justify-between">
                      <span className="text-amber-300">{l.ratio}</span>
                      <span>₹{l.price}</span>
                    </div>
                  ))}
              </div>
            </>
          ) : (
            <div className="text-muted-foreground">Insufficient swing range.</div>
          )}
        </div>
      </div>
    </section>
  );
}
