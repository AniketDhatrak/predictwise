import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  Bell,
  BellOff,
  CandlestickChart,
  CheckCircle2,
  ExternalLink,
  Radio,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import type {
  ThirdCandleBreakoutAnalysis,
  ThirdCandleBreakoutDirection,
  ThirdCandleBreakoutMode,
  ThirdCandleSetupEvaluation,
  ThirdCandleUniverseScanReport,
} from "@/lib/thirdCandleBreakoutEngine";

export interface ThirdCandleBreakoutSummary {
  detectedCount: number;
  confirmedCount: number;
  consecutiveBreakoutCount: number;
  topSymbol: string | null;
  topDirection: ThirdCandleBreakoutDirection;
  topMode: ThirdCandleBreakoutMode | null;
  topHeadline: string | null;
  topMovePct: number | null;
  isMonitoringLive: boolean;
  lastCheckedIst: string | null;
}

interface ThirdCandleBreakoutPanelProps {
  /** Optional focused stock symbol to inspect alongside the NSE breakout radar */
  focusSymbol?: string;
  /** Compact mode hides non-essential descriptions when embedded inside another lab */
  compact?: boolean;
  /** Optional callback to sync live 3-candle breakout indicator state into the dashboard header */
  onBreakoutSummaryChange?: (summary: ThirdCandleBreakoutSummary) => void;
}

function statusBadgeStyle(status: ThirdCandleSetupEvaluation["status"]): string {
  switch (status) {
    case "CONFIRMED_BREAKOUT":
      return "border-emerald-500/40 bg-emerald-500/10 text-emerald-300";
    case "FORMING_WATCH":
      return "border-sky-500/40 bg-sky-500/10 text-sky-300";
    case "BREAKOUT_WEAK_VOLUME":
      return "border-amber-500/40 bg-amber-500/10 text-amber-300";
    case "FAILED_BREAKOUT":
      return "border-red-500/40 bg-red-500/10 text-red-300";
    default:
      return "border-border bg-secondary text-muted-foreground";
  }
}

function modeShortLabel(mode: ThirdCandleBreakoutMode): string {
  switch (mode) {
    case "CONSECUTIVE_3_CANDLE":
      return "3 Consecutive Closes";
    case "OPENING_3RD_CANDLE":
      return "Opening 3rd";
    case "ROLLING_3RD_CANDLE":
      return "Rolling 3rd";
  }
}

function statusHumanLabel(setup: ThirdCandleSetupEvaluation): string {
  if (setup.mode === "CONSECUTIVE_3_CANDLE") {
    const seqLabel = setup.direction === "BULLISH" ? "3 HIGHER CLOSES" : "3 LOWER CLOSES";
    if (setup.status === "CONFIRMED_BREAKOUT") return `CONFIRMED ${seqLabel} BREAKOUT`;
    if (setup.status === "BREAKOUT_WEAK_VOLUME") return `${seqLabel} (WEAK VOLUME)`;
  }
  switch (setup.status) {
    case "CONFIRMED_BREAKOUT":
      return "CONFIRMED 3RD-CANDLE BREAKOUT";
    case "FORMING_WATCH":
      return "2-CANDLE RANGE READY (WATCH C3)";
    case "BREAKOUT_WEAK_VOLUME":
      return "BREAKOUT (WEAK VOLUME)";
    case "FAILED_BREAKOUT":
      return "FAILED / FAKEOUT TRAP";
    default:
      return "NO BREAKOUT";
  }
}

function formatNowIstTime(): string {
  const ist = new Date(Date.now() + 330 * 60_000);
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mm = String(ist.getUTCMinutes()).padStart(2, "0");
  const ss = String(ist.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss} IST`;
}

export default function ThirdCandleBreakoutPanel({
  focusSymbol,
  compact = false,
  onBreakoutSummaryChange,
}: ThirdCandleBreakoutPanelProps) {
  const [timeframe, setTimeframe] = useState<"5m" | "15m">("5m");
  const [pollIntervalSec, setPollIntervalSec] = useState<15 | 30 | 60>(30);
  const [liveAlertsEnabled, setLiveAlertsEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<ThirdCandleUniverseScanReport | null>(null);
  const [focusAnalysis, setFocusAnalysis] = useState<ThirdCandleBreakoutAnalysis | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(
    focusSymbol ? focusSymbol.toUpperCase() : null
  );
  const [statusFilter, setStatusFilter] = useState<"ALL" | "CONFIRMED" | "WATCH_AND_TRAP">("ALL");
  const [modeFilter, setModeFilter] = useState<"ALL" | "CONSECUTIVE" | "RANGE">("ALL");
  const [lastCheckedIst, setLastCheckedIst] = useState<string | null>(null);
  const [secondsUntilNextScan, setSecondsUntilNextScan] = useState<number>(30);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const seenFingerprintsRef = useRef<Set<string>>(new Set());

  const runScan = useCallback(
    async (manualTrigger = false) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch(
          `/api/alerts/third-candle-breakouts?timeframe=${encodeURIComponent(timeframe)}&notify=${
            liveAlertsEnabled ? "true" : "false"
          }`
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || `HTTP ${res.status}`);
        }
        const scanReport: ThirdCandleUniverseScanReport | null = json.report ?? null;
        setReport(scanReport);
        const checkedAt = formatNowIstTime();
        setLastCheckedIst(checkedAt);
        setSecondsUntilNextScan(pollIntervalSec);

        if (scanReport && liveAlertsEnabled) {
          const actionable = scanReport.alerts.filter((a) => {
            const s = a.activeSetup;
            if (!s) return false;
            return (
              s.status === "CONFIRMED_BREAKOUT" ||
              s.status === "BREAKOUT_WEAK_VOLUME" ||
              s.status === "FORMING_WATCH"
            );
          });

          const freshBreakouts = actionable.filter((a) => {
            const fp = a.activeSetup?.alertFingerprint;
            return fp ? !seenFingerprintsRef.current.has(fp) : false;
          });

          for (const item of freshBreakouts) {
            if (item.activeSetup) {
              seenFingerprintsRef.current.add(item.activeSetup.alertFingerprint);
            }
          }

          // Trigger an immediate deduplicated toast alert whenever 3-candle breakouts are detected
          // (both on initial active detection and when brand-new patterns arrive on live poll ticks)
          const toastCandidates = freshBreakouts.filter(
            (a) =>
              a.activeSetup?.status === "CONFIRMED_BREAKOUT" ||
              a.activeSetup?.mode === "CONSECUTIVE_3_CANDLE"
          );
          const toNotify = toastCandidates.length > 0 ? toastCandidates : freshBreakouts;

          if (toNotify.length > 0) {
            const top = toNotify[0];
            const st = top.activeSetup!;
            const isBearish = st.direction === "BEARISH";
            const closes = st.breakoutMetrics.consecutiveCloses;
            const seqDetail = closes
              ? `Closes: ₹${closes[0].toFixed(2)} → ₹${closes[1].toFixed(2)} → ₹${closes[2].toFixed(2)}`
              : st.actionableGuidance;

            const headline =
              toNotify.length === 1
                ? st.alertHeadline
                : `${toNotify.length} 3-Candle Breakout Alert${toNotify.length > 1 ? "s" : ""} — ${top.symbol} (${
                    st.mode === "CONSECUTIVE_3_CANDLE"
                      ? isBearish
                        ? "3 Lower Closes ↓"
                        : "3 Higher Closes ↑"
                      : st.direction
                  })`;

            const toastOpts = {
              id: `3candle-${st.alertFingerprint}`,
              description: `${seqDetail} · Vol ${st.breakoutMetrics.volumeRatioVsTwoCandleAvg.toFixed(2)}x · ${st.breakoutCandleTimeIst}`,
              duration: 7000,
            };

            if (isBearish) {
              toast.warning(headline, toastOpts);
            } else {
              toast.success(headline, toastOpts);
            }
          } else if (manualTrigger) {
            toast.info(
              `3-Candle Monitor (${timeframe}): ${scanReport.consecutiveBreakoutCount} 3-consecutive-close & ${scanReport.confirmedCount} confirmed breakouts across ${scanReport.scannedSymbolsCount} NSE symbols.`
            );
          }
        }

        // Also fetch single-symbol analysis when focusSymbol is provided
        if (focusSymbol && focusSymbol.trim()) {
          const sym = focusSymbol.trim().toUpperCase();
          const fRes = await apiFetch(
            `/api/alerts/third-candle-breakouts?timeframe=${encodeURIComponent(
              timeframe
            )}&symbol=${encodeURIComponent(sym)}&notify=${liveAlertsEnabled ? "true" : "false"}`
          );
          if (fRes.ok) {
            const fJson = await fRes.json();
            setFocusAnalysis(fJson.analysis ?? null);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to scan 3-candle breakouts";
        setErrorMsg(msg);
      } finally {
        setLoading(false);
      }
    },
    [timeframe, liveAlertsEnabled, focusSymbol, pollIntervalSec]
  );

  // Run immediately on mount and whenever timeframe changes
  useEffect(() => {
    runScan(false);
  }, [runScan]);

  // Real-time background polling timer
  useEffect(() => {
    if (!liveAlertsEnabled) return;
    setSecondsUntilNextScan(pollIntervalSec);
    const pollTimer = setInterval(() => {
      runScan(false);
    }, pollIntervalSec * 1000);
    const countdownTimer = setInterval(() => {
      setSecondsUntilNextScan((prev) => (prev <= 1 ? pollIntervalSec : prev - 1));
    }, 1000);
    return () => {
      clearInterval(pollTimer);
      clearInterval(countdownTimer);
    };
  }, [liveAlertsEnabled, pollIntervalSec, runScan]);

  const activeBreakouts = useMemo(
    () =>
      (report?.alerts ?? []).filter(
        (a) =>
          a.activeSetup?.status === "CONFIRMED_BREAKOUT" ||
          a.activeSetup?.status === "BREAKOUT_WEAK_VOLUME"
      ),
    [report]
  );

  // Sync live visual indicator summary up to IntradayScanner dashboard header
  useEffect(() => {
    if (!onBreakoutSummaryChange) return;
    const top = activeBreakouts[0] ?? null;
    onBreakoutSummaryChange({
      detectedCount: report?.detectedCount ?? 0,
      confirmedCount: report?.confirmedCount ?? 0,
      consecutiveBreakoutCount: report?.consecutiveBreakoutCount ?? 0,
      topSymbol: top?.symbol ?? null,
      topDirection: top?.activeSetup?.direction ?? "NONE",
      topMode: top?.activeSetup?.mode ?? null,
      topHeadline: top?.activeSetup?.alertHeadline ?? null,
      topMovePct: top?.activeSetup?.breakoutMetrics.threeCandleMovePct ?? null,
      isMonitoringLive: liveAlertsEnabled,
      lastCheckedIst,
    });
  }, [report, activeBreakouts, liveAlertsEnabled, lastCheckedIst, onBreakoutSummaryChange]);

  const filteredAlerts: ThirdCandleBreakoutAnalysis[] = (report?.alerts ?? [])
    .map((a) => {
      if (modeFilter === "CONSECUTIVE") {
        if (!a.consecutiveThreeCandle?.detected) return null;
        return { ...a, activeSetup: a.consecutiveThreeCandle };
      }
      if (modeFilter === "RANGE") {
        const rangeSetup = a.openingThreeCandle ?? a.rollingThreeCandle;
        if (!rangeSetup || rangeSetup.status === "NO_BREAKOUT") return null;
        return { ...a, activeSetup: rangeSetup };
      }
      return a;
    })
    .filter((a): a is ThirdCandleBreakoutAnalysis => {
      if (!a || !a.activeSetup) return false;
      const st = a.activeSetup;
      if (statusFilter === "CONFIRMED") {
        return st.status === "CONFIRMED_BREAKOUT" || st.status === "BREAKOUT_WEAK_VOLUME";
      }
      if (statusFilter === "WATCH_AND_TRAP") {
        return st.status === "FORMING_WATCH" || st.status === "FAILED_BREAKOUT";
      }
      return true;
    });

  const inspectedAnalysis: ThirdCandleBreakoutAnalysis | null =
    (selectedSymbol
      ? filteredAlerts.find((a) => a.symbol === selectedSymbol) ??
        report?.alerts.find((a) => a.symbol === selectedSymbol) ??
        (focusAnalysis?.symbol === selectedSymbol ? focusAnalysis : null)
      : null) ??
    focusAnalysis ??
    filteredAlerts[0] ??
    null;

  const activeSetup = inspectedAnalysis?.activeSetup ?? null;
  const topActive = activeBreakouts[0] ?? null;
  const topActiveIsBull = topActive?.activeSetup?.direction === "BULLISH";

  return (
    <section
      id="third-candle-monitor"
      aria-label="Real-Time 3-Candle Breakout Monitor and Alerts"
      className="rounded-lg border border-border bg-card p-5 space-y-4"
    >
      {/* Header & Real-Time Monitor Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-foreground">
              <CandlestickChart className="h-4 w-4 text-primary" />
              Real-Time 3-Candle Breakout Monitor &amp; Alert Radar
            </h2>
            <span
              data-testid="third-candle-live-status"
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                liveAlertsEnabled
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-border bg-secondary text-muted-foreground"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  liveAlertsEnabled ? "animate-pulse bg-emerald-400" : "bg-muted-foreground"
                }`}
              />
              {liveAlertsEnabled
                ? `LIVE · NEXT ${secondsUntilNextScan}s`
                : "MONITOR PAUSED"}
            </span>
            {lastCheckedIst && (
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                Checked {lastCheckedIst}
              </span>
            )}
          </div>
          {!compact && (
            <p className="mt-1 text-xs text-muted-foreground">
              Continuously detects 3 consecutive candles closing strictly higher/lower than the prior bar (C1→C2→C3) alongside Opening &amp; Rolling 3rd-Candle Range breakouts, triggering live visual indicators and instant toast alerts.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Timeframe toggle */}
          <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
            {(["5m", "15m"] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`rounded px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                  timeframe === tf
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Polling cadence selector */}
          <div
            className="inline-flex items-center rounded-md border border-border bg-background p-0.5 text-xs"
            aria-label="Monitor refresh cadence"
          >
            {([15, 30, 60] as const).map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setPollIntervalSec(sec)}
                className={`rounded px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  pollIntervalSec === sec
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLiveAlertsEnabled((v) => !v)}
            aria-pressed={liveAlertsEnabled}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              liveAlertsEnabled
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-border bg-secondary text-muted-foreground"
            }`}
          >
            {liveAlertsEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            {liveAlertsEnabled ? "Toast Alerts ON" : "Alerts Paused"}
          </button>

          <button
            type="button"
            onClick={() => runScan(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Scanning..." : "Scan Now"}
          </button>
        </div>
      </div>

      {/* Live Visual Breakout Indicator Banner */}
      {topActive && topActive.activeSetup && (
        <div
          data-testid="third-candle-visual-indicator"
          role="status"
          aria-live="polite"
          className={`rounded-md border px-4 py-3 ${
            topActiveIsBull
              ? "border-emerald-500/45 bg-emerald-500/10"
              : "border-red-500/45 bg-red-500/10"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="relative mt-0.5 flex h-3 w-3 shrink-0">
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                    topActiveIsBull ? "bg-emerald-400" : "bg-red-400"
                  }`}
                />
                <span
                  className={`relative inline-flex h-3 w-3 rounded-full ${
                    topActiveIsBull ? "bg-emerald-400" : "bg-red-400"
                  }`}
                />
              </span>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-foreground">
                  <Radio
                    className={`h-3.5 w-3.5 ${
                      topActiveIsBull ? "text-emerald-400" : "text-red-400"
                    }`}
                  />
                  <span>
                    3-CANDLE BREAKOUT DETECTED ({activeBreakouts.length} Active ·{" "}
                    {report?.consecutiveBreakoutCount ?? 0} Consecutive 3-Bar Closes)
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Lead Signal:{" "}
                  <strong className="text-foreground">{topActive.symbol}</strong> —{" "}
                  {topActive.activeSetup.alertHeadline}
                  {topActive.activeSetup.breakoutMetrics.consecutiveCloses && (
                    <span className="ml-2 font-mono text-[11px] text-foreground tabular-nums">
                      [₹{topActive.activeSetup.breakoutMetrics.consecutiveCloses[0].toFixed(2)} → ₹
                      {topActive.activeSetup.breakoutMetrics.consecutiveCloses[1].toFixed(2)} → ₹
                      {topActive.activeSetup.breakoutMetrics.consecutiveCloses[2].toFixed(2)}]
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* Quick-select live breakout symbol buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              {activeBreakouts.slice(0, 5).map((item) => {
                const s = item.activeSetup!;
                const bull = s.direction === "BULLISH";
                const active = inspectedAnalysis?.symbol === item.symbol;
                return (
                  <button
                    key={`banner-${item.symbol}`}
                    type="button"
                    onClick={() => setSelectedSymbol(item.symbol)}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      active
                        ? bull
                          ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
                          : "border-red-400 bg-red-500/25 text-red-200"
                        : bull
                          ? "border-emerald-500/35 bg-background/80 text-emerald-300 hover:bg-emerald-500/15"
                          : "border-red-500/35 bg-background/80 text-red-300 hover:bg-red-500/15"
                    }`}
                  >
                    {bull ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    {item.symbol}
                    {s.breakoutMetrics.threeCandleMovePct != null && (
                      <span>
                        {s.breakoutMetrics.threeCandleMovePct >= 0 ? "+" : ""}
                        {s.breakoutMetrics.threeCandleMovePct.toFixed(1)}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* KPI Strip */}
      {report && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 font-mono tabular-nums">
          <div className="rounded-md border border-border bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">Symbols Scanned</div>
            <div className="mt-0.5 text-sm font-bold text-foreground">
              {report.scannedSymbolsCount} ({report.timeframe})
            </div>
          </div>
          <div className="rounded-md border border-primary/35 bg-primary/5 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">3 Consecutive Closes</div>
            <div className="mt-0.5 text-sm font-bold text-primary">
              {report.consecutiveBreakoutCount}
            </div>
          </div>
          <div className="rounded-md border border-emerald-500/25 bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">Confirmed Breakouts</div>
            <div className="mt-0.5 text-sm font-bold text-emerald-400">{report.confirmedCount}</div>
          </div>
          <div className="rounded-md border border-amber-500/25 bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">Weak-Vol Breakouts</div>
            <div className="mt-0.5 text-sm font-bold text-amber-300">{report.weakVolumeCount}</div>
          </div>
          <div className="rounded-md border border-sky-500/25 bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">2-Candle Watch</div>
            <div className="mt-0.5 text-sm font-bold text-sky-400">{report.formingWatchCount}</div>
          </div>
          <div className="rounded-md border border-red-500/25 bg-background/60 px-3 py-2">
            <div className="font-sans text-[11px] text-muted-foreground">Fakeout Traps</div>
            <div className="mt-0.5 text-sm font-bold text-red-400">{report.failedTrapCount}</div>
          </div>
        </div>
      )}

      {/* Main Split: Detected Table + 3-Candle Structural Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Ranked Breakout Feed */}
        <div className="xl:col-span-7 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-foreground">
              Detected 3-Candle Signals ({filteredAlerts.length})
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {/* Mode filter */}
              {(
                [
                  { id: "ALL", label: "All Modes" },
                  { id: "CONSECUTIVE", label: "3 Consecutive Closes" },
                  { id: "RANGE", label: "Opening / Rolling" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModeFilter(m.id)}
                  className={`rounded border px-2 py-0.5 font-medium transition-colors ${
                    modeFilter === m.id
                      ? "border-primary/50 bg-primary/15 text-primary"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {m.label}
                </button>
              ))}
              <span className="text-border">|</span>
              {(
                [
                  { id: "ALL", label: "All Status" },
                  { id: "CONFIRMED", label: "Breakouts" },
                  { id: "WATCH_AND_TRAP", label: "Watch / Traps" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`rounded border px-2 py-0.5 font-medium transition-colors ${
                    statusFilter === f.id
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="rounded-md border border-border bg-background/40 p-4 text-xs text-muted-foreground">
              No active 3-candle breakouts detected across {report?.scannedSymbolsCount ?? 0} stored{" "}
              {timeframe} NSE stocks for this filter. Real-time monitor polls every {pollIntervalSec}s and will raise a visual alert &amp; toast automatically as soon as 3 consecutive higher/lower closes or a 3rd-candle range breakout closes.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Symbol</th>
                    <th className="px-2 py-2 font-medium">Pattern &amp; Status</th>
                    <th className="px-2 py-2 text-right font-medium">C3 Close</th>
                    <th className="px-2 py-2 text-right font-medium">Vol Ratio</th>
                    <th className="px-2 py-2 text-right font-medium">Quality</th>
                    <th className="px-3 py-2 text-right font-medium">Time (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                  {filteredAlerts.slice(0, 12).map((item) => {
                    const st = item.activeSetup!;
                    const isSelected = inspectedAnalysis?.symbol === item.symbol;
                    return (
                      <tr
                        key={`${item.symbol}-${st.alertFingerprint}`}
                        onClick={() => setSelectedSymbol(item.symbol)}
                        className={`cursor-pointer transition-colors hover:bg-muted/30 ${
                          isSelected ? "bg-primary/10" : ""
                        }`}
                      >
                        <td className="px-3 py-2 font-sans">
                          <div className="flex items-center gap-1.5 font-semibold text-foreground">
                            {st.direction === "BULLISH" ? (
                              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                            ) : st.direction === "BEARISH" ? (
                              <TrendingDown className="h-3.5 w-3.5 text-red-400" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 text-sky-400" />
                            )}
                            {item.symbol}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {modeShortLabel(st.mode)}
                          </div>
                        </td>
                        <td className="px-2 py-2 font-sans">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeStyle(
                              st.status
                            )}`}
                          >
                            {st.mode === "CONSECUTIVE_3_CANDLE"
                              ? st.direction === "BULLISH"
                                ? st.status === "CONFIRMED_BREAKOUT"
                                  ? "3 HIGHER CLOSES ↑"
                                  : "3 HIGHER (WEAK VOL)"
                                : st.status === "CONFIRMED_BREAKOUT"
                                  ? "3 LOWER CLOSES ↓"
                                  : "3 LOWER (WEAK VOL)"
                              : st.status === "CONFIRMED_BREAKOUT"
                                ? `${st.direction} CONFIRMED`
                                : st.status === "BREAKOUT_WEAK_VOLUME"
                                  ? `${st.direction} WEAK VOL`
                                  : st.status === "FORMING_WATCH"
                                    ? "WATCH C3"
                                    : "FAKEOUT TRAP"}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right text-foreground">
                          ₹{(st.candle3?.close ?? item.lastClosedPrice).toFixed(2)}
                        </td>
                        <td
                          className={`px-2 py-2 text-right ${
                            st.breakoutMetrics.volumeRatioVsTwoCandleAvg >= 1.25
                              ? "text-emerald-400"
                              : "text-amber-300"
                          }`}
                        >
                          {st.breakoutMetrics.volumeRatioVsTwoCandleAvg.toFixed(2)}x
                        </td>
                        <td className="px-2 py-2 text-right font-semibold text-foreground">
                          {st.qualityScore}/100
                        </td>
                        <td className="px-3 py-2 text-right text-muted-foreground">
                          {st.breakoutCandleTimeIst}
                          {st.isLatestClosedCandle ? " (LIVE)" : st.barsAgo > 0 ? ` (-${st.barsAgo}b)` : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Detailed 3-Candle Structural Breakdown */}
        <div className="xl:col-span-5 rounded-md border border-border bg-background/60 p-4 space-y-3">
          {inspectedAnalysis && activeSetup ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 pb-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-foreground">
                      {inspectedAnalysis.symbol}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {inspectedAnalysis.sector} · {inspectedAnalysis.timeframe}
                    </span>
                  </div>
                  <span
                    className={`mt-1 inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${statusBadgeStyle(
                      activeSetup.status
                    )}`}
                  >
                    {statusHumanLabel(activeSetup)}
                  </span>
                </div>
                <Link
                  to={`/stock/${encodeURIComponent(inspectedAnalysis.symbol)}`}
                  className="inline-flex items-center gap-1 rounded border border-border bg-secondary px-2 py-1 text-[11px] font-medium text-foreground hover:bg-secondary/80"
                >
                  Inspect Chart
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>

              {/* Consecutive 3-Candle Close Ladder (shown whenever CONSECUTIVE_3_CANDLE detected) */}
              {activeSetup.breakoutMetrics.consecutiveCloses && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 font-mono text-[11px] tabular-nums ${
                    activeSetup.direction === "BULLISH"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                      : "border-red-500/35 bg-red-500/10 text-red-200"
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-sans font-semibold">
                    <Activity className="h-3.5 w-3.5" />
                    3-Candle Sequence:
                  </span>
                  <span>
                    {activeSetup.breakoutMetrics.referencePriorClose != null && (
                      <span className="text-muted-foreground">
                        ₹{activeSetup.breakoutMetrics.referencePriorClose.toFixed(2)} →{" "}
                      </span>
                    )}
                    ₹{activeSetup.breakoutMetrics.consecutiveCloses[0].toFixed(2)} → ₹
                    {activeSetup.breakoutMetrics.consecutiveCloses[1].toFixed(2)} →{" "}
                    <strong className="text-foreground">
                      ₹{activeSetup.breakoutMetrics.consecutiveCloses[2].toFixed(2)}
                    </strong>
                    {activeSetup.breakoutMetrics.threeCandleMovePct != null && (
                      <span className="ml-1.5 font-bold">
                        ({activeSetup.breakoutMetrics.threeCandleMovePct >= 0 ? "+" : ""}
                        {activeSetup.breakoutMetrics.threeCandleMovePct.toFixed(2)}%)
                      </span>
                    )}
                  </span>
                </div>
              )}

              {/* Exact C1 / C2 / C3 OHLCV Grid */}
              <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                {[
                  { label: "Candle 1", c: activeSetup.candle1 },
                  { label: "Candle 2", c: activeSetup.candle2 },
                  { label: "Candle 3 (Trigger)", c: activeSetup.candle3 },
                ].map(({ label, c }) => (
                  <div
                    key={label}
                    className="rounded border border-border/70 bg-card/80 p-2 space-y-0.5"
                  >
                    <div className="font-sans text-[10px] font-semibold text-muted-foreground">
                      {label}
                    </div>
                    {c ? (
                      <>
                        <div className="text-[10px] text-muted-foreground">{c.timeIst}</div>
                        <div className="text-foreground">
                          H ₹{c.high.toFixed(2)} · L ₹{c.low.toFixed(2)}
                        </div>
                        <div className={c.isGreen ? "text-emerald-400" : "text-red-400"}>
                          C ₹{c.close.toFixed(2)} ({c.bodyPctOfRange.toFixed(0)}% body)
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          Vol {c.volume.toLocaleString("en-IN")}
                        </div>
                      </>
                    ) : (
                      <div className="pt-2 font-sans text-[11px] text-sky-300">
                        Waiting for C3 close...
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* 2-Candle Range & Breakout Context */}
              <div className="rounded border border-border/70 bg-card/60 p-2.5 text-xs space-y-1">
                <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px] tabular-nums">
                  <span className="text-muted-foreground">
                    2-Candle Range:{" "}
                    <strong className="text-foreground">
                      ₹{activeSetup.twoCandleRange.low.toFixed(2)} – ₹
                      {activeSetup.twoCandleRange.high.toFixed(2)}
                    </strong>{" "}
                    ({activeSetup.twoCandleRange.widthPct.toFixed(2)}%)
                  </span>
                  <span className="text-muted-foreground">
                    VWAP:{" "}
                    <strong
                      className={
                        activeSetup.breakoutMetrics.vwapAligned === true
                          ? "text-emerald-400"
                          : activeSetup.breakoutMetrics.vwapAligned === false
                            ? "text-amber-300"
                            : "text-foreground"
                      }
                    >
                      {activeSetup.breakoutMetrics.vwapLevel != null
                        ? `₹${activeSetup.breakoutMetrics.vwapLevel.toFixed(2)}`
                        : "—"}
                    </strong>
                  </span>
                </div>
                <p className="text-[11px] text-foreground">{activeSetup.evidenceSummary}</p>
              </div>

              {/* Structured Trade Plan (if breakout detected) */}
              {activeSetup.tradePlan && (
                <div className="grid grid-cols-2 gap-2 rounded border border-emerald-500/25 bg-emerald-500/5 p-2.5 font-mono text-[11px] tabular-nums sm:grid-cols-4">
                  <div>
                    <div className="font-sans text-[10px] text-muted-foreground">
                      {activeSetup.tradePlan.direction} Trigger
                    </div>
                    <div className="font-bold text-foreground">
                      ₹{activeSetup.tradePlan.entry.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-muted-foreground">Stop-Loss</div>
                    <div className="font-bold text-red-400">
                      ₹{activeSetup.tradePlan.stopLoss.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-muted-foreground">
                      T1 ({activeSetup.tradePlan.riskRewardT1}:1)
                    </div>
                    <div className="font-bold text-emerald-400">
                      ₹{activeSetup.tradePlan.target1.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-muted-foreground">
                      T2 ({activeSetup.tradePlan.riskRewardT2}:1)
                    </div>
                    <div className="font-bold text-emerald-300">
                      ₹{activeSetup.tradePlan.target2.toFixed(2)}
                    </div>
                  </div>
                </div>
              )}

              {/* Guidance & Trap Risk Flags */}
              <div className="space-y-1.5 text-[11px]">
                <div className="flex items-start gap-1.5 text-foreground">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{activeSetup.actionableGuidance}</span>
                </div>
                {activeSetup.trapRiskFlags.map((flag, i) => (
                  <div key={i} className="flex items-start gap-1.5 text-amber-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{flag}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="text-xs text-muted-foreground">
              Select a stock or run a scan to inspect the exact 3-candle close progression (C1, C2, C3), 2-candle breakout range, volume ratio, VWAP alignment, and Groww cost-checked trade plan.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
