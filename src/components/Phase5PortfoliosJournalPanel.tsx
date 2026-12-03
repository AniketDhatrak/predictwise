import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { BookOpen, Briefcase, CheckCircle2, Plus, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import type {
  AutoPaperTrade,
  ConfidenceIntervalStat,
  PaperPortfolioId,
  PaperPortfolioProfile,
  TradeJournalEntry,
} from "@/lib/phase5Engine";

interface PortfolioSummaryItem {
  profile: PaperPortfolioProfile;
  currentEquityInr: number;
  realizedPnlInr: number;
  totalCostsInr: number;
  openCount: number;
  closedCount: number;
  winRateCi: ConfidenceIntervalStat;
  profitFactor: number | null;
  maxDrawdownInr: number;
  openTrades: AutoPaperTrade[];
  closedTrades: AutoPaperTrade[];
}

export default function Phase5PortfoliosJournalPanel() {
  const [portfolios, setPortfolios] = useState<PortfolioSummaryItem[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [journal, setJournal] = useState<TradeJournalEntry[]>([]);
  const [selectedPid, setSelectedPid] = useState<PaperPortfolioId>("STANDARD");
  const [syncing, setSyncing] = useState(false);
  const [savingJournal, setSavingJournal] = useState(false);

  // Manual / linked journal form state
  const [jSymbol, setJSymbol] = useState("BEL");
  const [jDirection, setJDirection] = useState<"BUY" | "SHORT">("BUY");
  const [jPortfolioId, setJPortfolioId] = useState<PaperPortfolioId | "MANUAL_GROWW">("MANUAL_GROWW");
  const [jStrategy, setJStrategy] = useState("ORB_15_30");
  const [jEntry, setJEntry] = useState("280");
  const [jExit, setJExit] = useState("");
  const [jQty, setJQty] = useState("8");
  const [jNetPnl, setJNetPnl] = useState("");
  const [jThesis, setJThesis] = useState("");
  const [jNotes, setJNotes] = useState("");
  const [jTags, setJTags] = useState("RULE_FOLLOWED");
  const [followedStop, setFollowedStop] = useState(true);
  const [respectedRiskCap, setRespectedRiskCap] = useState(true);
  const [waitedForClose, setWaitedForClose] = useState(true);
  const [noRevengeTrade, setNoRevengeTrade] = useState(true);

  const loadData = useCallback(async () => {
    const [pRes, jRes] = await Promise.all([
      apiFetch("/api/phase5/portfolios"),
      apiFetch("/api/phase5/journal"),
    ]);
    if (pRes.ok) {
      const pj = await pRes.json();
      setPortfolios(pj.portfolios ?? []);
      setLastSyncedAt(pj.lastSyncedAt ?? null);
    }
    if (jRes.ok) {
      const jj = await jRes.json();
      setJournal(jj.entries ?? []);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSyncPortfolios = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch("/api/phase5/portfolios/sync", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Portfolio sync failed");
        return;
      }
      setPortfolios(json.portfolios ?? []);
      setLastSyncedAt(json.lastSyncedAt ?? null);
      toast.success(
        json.admittedCount > 0
          ? `Admitted ${json.admittedCount} automatic paper trade(s) across profiles.`
          : `Synced (${json.evaluatedCount} evaluations): 0 setups passed active risk & validation guards (NO TRADE preserved).`
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const entryPrice = Number(jEntry);
    const quantity = Math.max(1, Math.round(Number(jQty)));
    const exitPrice = jExit.trim() ? Number(jExit) : null;
    const netPnlInr = jNetPnl.trim() ? Number(jNetPnl) : null;
    if (!jSymbol.trim() || !Number.isFinite(entryPrice) || entryPrice <= 0) {
      toast.error("Provide a valid NSE symbol and positive entry price.");
      return;
    }

    setSavingJournal(true);
    try {
      const res = await apiFetch("/api/phase5/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portfolioId: jPortfolioId,
          symbol: jSymbol.trim().toUpperCase(),
          direction: jDirection,
          strategyId: jStrategy,
          entryPrice,
          exitPrice: exitPrice && Number.isFinite(exitPrice) && exitPrice > 0 ? exitPrice : null,
          quantity,
          netPnlInr: netPnlInr !== null && Number.isFinite(netPnlInr) ? netPnlInr : null,
          preTradeThesis: jThesis.trim(),
          postTradeNotes: jNotes.trim(),
          tags: jTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 6),
          ruleAdherence: {
            followedStop,
            respectedRiskCap,
            waitedForClose,
            noRevengeTrade,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not save trade journal entry");
        return;
      }
      toast.success(`Saved journal entry for ${json.entry.symbol}`);
      setJThesis("");
      setJNotes("");
      await loadData();
    } finally {
      setSavingJournal(false);
    }
  };

  const activePortfolio = portfolios.find((p) => p.profile.id === selectedPid) ?? portfolios[0];

  return (
    <div className="space-y-6">
      {/* Automatic Paper Trading Portfolios */}
      <section
        aria-label="Automatic Paper Trading Portfolios"
        className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
              <Briefcase className="h-4 w-4 text-primary" />
              Automatic Paper Portfolios — Conservative · Standard · Aggressive
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Three ₹2,500 simulated portfolios evaluating live scanner setups automatically with Groww fees, slippage, SL-before-target resolution, and 15:15 IST square-off. All profiles strictly enforce ≤₹50 risk/trade &amp; ≤₹100 daily loss cap.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {lastSyncedAt && (
              <span className="font-mono text-[11px] text-muted-foreground">
                Synced {new Date(lastSyncedAt).toLocaleTimeString("en-IN", { hour12: false })}
              </span>
            )}
            <button
              type="button"
              onClick={handleSyncPortfolios}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Run Auto-Paper Sync"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {portfolios.map((item) => {
            const isSelected = item.profile.id === selectedPid;
            return (
              <button
                key={item.profile.id}
                type="button"
                onClick={() => setSelectedPid(item.profile.id)}
                className={`rounded-md border p-3.5 text-left transition-colors ${
                  isSelected
                    ? "border-primary bg-primary/5"
                    : "border-border bg-background/40 hover:bg-muted/20"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-foreground">
                    {item.profile.id}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                    ₹{item.currentEquityInr.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground line-clamp-2">
                  {item.profile.description}
                </p>
                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-border/60 pt-2 font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="text-[10px] text-muted-foreground">Net P&amp;L</div>
                    <div className={item.realizedPnlInr >= 0 ? "text-emerald-400" : "text-red-400"}>
                      {item.realizedPnlInr >= 0 ? "+" : ""}₹{item.realizedPnlInr.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Open / Closed</div>
                    <div className="text-foreground">
                      {item.openCount} / {item.closedCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Max DD</div>
                    <div className="text-red-400">₹{item.maxDrawdownInr.toFixed(0)}</div>
                  </div>
                </div>
                <div className="mt-1.5 font-mono text-[10px] text-amber-300">
                  {item.winRateCi.flagLabel}
                  {item.winRateCi.ratePct !== null ? ` · Win ${item.winRateCi.ratePct.toFixed(1)}%` : ""}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Portfolio Positions & History */}
        {activePortfolio && (
          <div className="rounded-md border border-border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/25 px-3.5 py-2 text-xs">
              <span className="font-semibold text-foreground">
                {activePortfolio.profile.label} — Positions &amp; Closed History
              </span>
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                Risk Cap ₹{activePortfolio.profile.riskConfig.maxRiskPerTrade} · Daily Cap ₹
                {activePortfolio.profile.riskConfig.dailyLossLimit} · Leverage{" "}
                {activePortfolio.profile.leverageMultiplier}x · Min Quality{" "}
                {activePortfolio.profile.minSetupQualityScore}
              </span>
            </div>
            {activePortfolio.openTrades.length === 0 && activePortfolio.closedTrades.length === 0 ? (
              <div className="p-4 text-xs text-muted-foreground">
                0 automatic trades logged in {activePortfolio.profile.id}. When Phase 3 walk-forward guards auto-disable negative-expectancy strategies or Phase 4 gates fail, portfolios strictly stay in cash (NO TRADE).
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/20 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Symbol</th>
                      <th className="px-3 py-2 font-medium">Strategy</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium text-right">Qty · Entry / Exit</th>
                      <th className="px-3 py-2 font-medium text-right">Net P&amp;L (₹)</th>
                      <th className="px-3 py-2 font-medium">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70 font-mono text-[11px] tabular-nums">
                    {[...activePortfolio.openTrades, ...activePortfolio.closedTrades].map((t) => (
                      <tr key={t.id}>
                        <td className="px-3 py-2 font-semibold text-foreground">
                          {t.symbol}{" "}
                          <span className={t.direction === "BUY" ? "text-emerald-400" : "text-red-400"}>
                            {t.direction}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{t.strategyId}</td>
                        <td className="px-3 py-2 text-foreground">{t.status}</td>
                        <td className="px-3 py-2 text-right">
                          {t.quantity} sh · ₹{t.entryPrice.toFixed(2)}
                          {t.exitPrice !== null ? ` -> ₹${t.exitPrice.toFixed(2)}` : ""}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-semibold ${
                            t.netPnlInr === null
                              ? "text-muted-foreground"
                              : t.netPnlInr >= 0
                                ? "text-emerald-400"
                                : "text-red-400"
                          }`}
                        >
                          {t.netPnlInr !== null
                            ? `${t.netPnlInr >= 0 ? "+" : ""}₹${t.netPnlInr.toFixed(2)}`
                            : "OPEN"}
                        </td>
                        <td className="px-3 py-2 font-sans text-muted-foreground">
                          {t.exitReason ?? t.entryReason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Structured Trade Journal */}
      <section
        aria-label="Structured Trade Journal"
        className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <div className="border-b border-border pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <BookOpen className="h-4 w-4 text-primary" />
            Trade Journal &amp; Rule-Adherence Log
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Record manual Groww executions or review auto-resolved paper trades with thesis, post-trade notes, tags, and rule discipline checks.
          </p>
        </div>

        <form onSubmit={handleSaveJournal} className="grid grid-cols-1 gap-3 rounded-md border border-border bg-background/40 p-3.5 md:grid-cols-4">
          <div>
            <label className="block text-[11px] text-muted-foreground">Symbol</label>
            <input
              value={jSymbol}
              onChange={(e) => setJSymbol(e.target.value.toUpperCase())}
              className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              placeholder="BEL"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] text-muted-foreground">Side &amp; Source</label>
            <div className="mt-1 flex gap-1.5">
              <select
                value={jDirection}
                onChange={(e) => setJDirection(e.target.value as "BUY" | "SHORT")}
                className="w-24 rounded border border-border bg-background px-2 py-1.5 text-xs text-foreground"
              >
                <option value="BUY">BUY</option>
                <option value="SHORT">SHORT</option>
              </select>
              <select
                value={jPortfolioId}
                onChange={(e) =>
                  setJPortfolioId(e.target.value as PaperPortfolioId | "MANUAL_GROWW")
                }
                className="flex-1 rounded border border-border bg-background px-2 py-1.5 text-xs text-foreground"
              >
                <option value="MANUAL_GROWW">Manual Groww</option>
                <option value="CONSERVATIVE">Conservative</option>
                <option value="STANDARD">Standard</option>
                <option value="AGGRESSIVE">Aggressive</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-muted-foreground">Strategy</label>
            <select
              value={jStrategy}
              onChange={(e) => setJStrategy(e.target.value)}
              className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5 font-mono text-xs text-foreground"
            >
              <option value="ORB_15_30">ORB_15_30</option>
              <option value="PDHL_BREAKOUT">PDHL_BREAKOUT</option>
              <option value="CONSOLIDATION_VOL_BREAKOUT">CONSOLIDATION_VOL_BREAKOUT</option>
              <option value="VWAP_RECLAIM_REJECTION">VWAP_RECLAIM_REJECTION</option>
              <option value="TREND_PULLBACK">TREND_PULLBACK</option>
              <option value="SR_BREAKDOWN">SR_BREAKDOWN</option>
              <option value="FAILED_BREAKOUT_TRAP">FAILED_BREAKOUT_TRAP</option>
            </select>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <label className="block text-[11px] text-muted-foreground">Entry ₹</label>
              <input
                type="number"
                step="0.05"
                value={jEntry}
                onChange={(e) => setJEntry(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5 font-mono text-xs text-foreground"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted-foreground">Exit ₹</label>
              <input
                type="number"
                step="0.05"
                value={jExit}
                onChange={(e) => setJExit(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5 font-mono text-xs text-foreground"
                placeholder="opt"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted-foreground">Qty</label>
              <input
                type="number"
                min="1"
                value={jQty}
                onChange={(e) => setJQty(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5 font-mono text-xs text-foreground"
                required
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] text-muted-foreground">Pre-Trade Thesis</label>
            <input
              value={jThesis}
              onChange={(e) => setJThesis(e.target.value)}
              className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
              placeholder="Closed 5m candle above ORB high with 1.8x TOD-RVOL and Nifty trending bull"
            />
          </div>
          <div>
            <label className="block text-[11px] text-muted-foreground">Net P&amp;L ₹ (Optional)</label>
            <input
              type="number"
              step="0.05"
              value={jNetPnl}
              onChange={(e) => setJNetPnl(e.target.value)}
              className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              placeholder="e.g. 64.50"
            />
          </div>
          <div>
            <label className="block text-[11px] text-muted-foreground">Tags (comma separated)</label>
            <input
              value={jTags}
              onChange={(e) => setJTags(e.target.value)}
              className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              placeholder="RULE_FOLLOWED, CLEAN_EXIT"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] text-muted-foreground">Post-Trade Review Notes</label>
            <input
              value={jNotes}
              onChange={(e) => setJNotes(e.target.value)}
              className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
              placeholder="What worked, slippage on Groww fill, or rule violations to fix..."
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={savingJournal}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {savingJournal ? "Saving..." : "Log Journal Entry"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[11px] text-muted-foreground md:col-span-4">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={followedStop} onChange={(e) => setFollowedStop(e.target.checked)} />
              Honored hard SL
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={respectedRiskCap} onChange={(e) => setRespectedRiskCap(e.target.checked)} />
              Respected ₹50 risk / ₹100 daily cap
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={waitedForClose} onChange={(e) => setWaitedForClose(e.target.checked)} />
              Waited for closed candle
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={noRevengeTrade} onChange={(e) => setNoRevengeTrade(e.target.checked)} />
              Zero revenge trading
            </label>
          </div>
        </form>

        {/* Journal Table */}
        {journal.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No journal entries logged yet. Log your first manual Groww execution above or let closed auto paper trades populate entries automatically.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/30 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Symbol &amp; Source</th>
                  <th className="px-3 py-2 font-medium">Entry / Exit</th>
                  <th className="px-3 py-2 font-medium text-right">Net P&amp;L</th>
                  <th className="px-3 py-2 font-medium">Thesis &amp; Post-Trade Notes</th>
                  <th className="px-3 py-2 font-medium text-right">Discipline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {journal.map((entry) => {
                  const adherenceCount = [
                    entry.ruleAdherence.followedStop,
                    entry.ruleAdherence.respectedRiskCap,
                    entry.ruleAdherence.waitedForClose,
                    entry.ruleAdherence.noRevengeTrade,
                  ].filter(Boolean).length;
                  return (
                    <tr key={entry.id} className="hover:bg-muted/15">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-mono font-semibold text-foreground">
                          {entry.symbol}{" "}
                          <span className={entry.direction === "BUY" ? "text-emerald-400" : "text-red-400"}>
                            {entry.direction}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {entry.portfolioId} · {entry.strategyId}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums whitespace-nowrap">
                        {entry.quantity} sh · ₹{entry.entryPrice.toFixed(2)}
                        {entry.exitPrice !== null ? ` -> ₹${entry.exitPrice.toFixed(2)}` : ""}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                          entry.netPnlInr === null
                            ? "text-muted-foreground"
                            : entry.netPnlInr >= 0
                              ? "text-emerald-400"
                              : "text-red-400"
                        }`}
                      >
                        {entry.netPnlInr !== null
                          ? `${entry.netPnlInr >= 0 ? "+" : ""}₹${entry.netPnlInr.toFixed(2)}`
                          : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-muted-foreground max-w-md">
                        {entry.preTradeThesis && (
                          <div className="text-foreground">{entry.preTradeThesis}</div>
                        )}
                        {entry.postTradeNotes && <div>{entry.postTradeNotes}</div>}
                        {entry.tags.length > 0 && (
                          <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                            {entry.tags.join(" · ")}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[11px] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          {adherenceCount}/4 rules
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
