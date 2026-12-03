/**
 * Phase 1 — Continuous NSE Tiered Scanner Service (Server Background Engine)
 *
 * Manages the single background tiered NSE stock scanner loop:
 * - Broad liquid NSE universe (~144+ symbols across NIFTY 50, NIFTY NEXT 50, NIFTY MIDCAP 100,
 *   and liquid ₹25–₹350 NSE equities) dynamically augmented with active news-mentioned NSE symbols
 *   and user-tracked stocks — never restricted to a small watchlist.
 * - Tier 1 (Top 6–7 active tradable opportunities): refreshed every ~60s during market hours
 * - Tier 2 (Potential / emerging candidates, up to 24): refreshed every ~150s
 * - Tier 3 (Broad NSE universe rotating batches): quota-safe sweep every ~360s
 * - Automatic promotion & demotion based on live setup quality, liquidity, volume expansion,
 *   relative strength, and verified catalysts.
 * - Stores verified OHLCV snapshots per symbol so `/api/scanner/latest` can evaluate the
 *   broad eligible universe rapidly without redundant upstream fetches.
 */

import { fetchVerifiedOhlcv, type MarketCandleResponse } from "./intradayProvider";
import { fetchNseMarketBreadth, fetchNseSectorHeatmap } from "./mcpClient";
import { fetchVerifiedLiveNews, type VerifiedNewsEvent } from "./newsEngine";
import { predictionStore } from "./predictionStore";
import { validationStore } from "./validationStore";
import {
  BROAD_NSE_BASE_UNIVERSE,
  buildMergedNseUniverse,
  evaluateStockEligibility,
  type NseUniverseSymbol,
  type UniverseSourceTag,
} from "../src/lib/nseUniverse";
import {
  TieredUniverseCoordinator,
  DEFAULT_TIER_CONFIG,
  detectIntradayScanSignals,
  type ContinuousScannerStatusSnapshot,
  type SymbolEvaluationObservation,
  type TierTransitionEvent,
} from "../src/lib/continuousScannerEngine";
import {
  runIntradayScanner,
  type MarketContextSnapshot,
  type SymbolScanInput,
} from "../src/lib/intradayEngine";
import { detectMarketRegimeFromCandles } from "../src/lib/indicators";
import {
  evaluateMarketRegime,
  evaluateIndianEventCalendar,
} from "../src/lib/signalQualityEngine";
import { DEFAULT_RISK_CONFIG } from "../src/lib/riskEngine";
import { getActiveNse15MinSlot } from "../src/lib/predictionSnapshotEngine";

export interface ContinuousSweepResult {
  sweptAt: string;
  targetTier: 1 | 2 | 3;
  symbolsAttempted: number;
  symbolsEvaluated: number;
  transitions: TierTransitionEvent[];
  durationMs: number;
  skippedBecauseInFlight?: boolean;
}

export interface ContinuousScannerRuntimeStatus extends ContinuousScannerStatusSnapshot {
  loopActive: boolean;
  marketOpenIst: boolean;
  sweepInFlight: boolean;
  lastError: string | null;
  tickIntervalMs: number;
  maxSymbolsPerTick: number;
  cachedOhlcvCount: number;
}

export interface ContinuousSweepDeps {
  fetchOhlcv: (symbol: string) => Promise<MarketCandleResponse>;
  fetchMarketContext: () => Promise<{
    marketContext: MarketContextSnapshot;
    newsEvents: VerifiedNewsEvent[];
  }>;
  nowMs?: () => number;
}

const LOOP_TICK_INTERVAL_MS = 45_000; // Quota-safe 45s loop tick during NSE market hours
const DEFAULT_BATCH_SIZE = 16; // Max symbols fetched per background tick
const FETCH_CONCURRENCY = 6;
const STUCK_SWEEP_MS = 90_000;

interface CachedSymbolOhlcv {
  item: NseUniverseSymbol;
  ohlcv: MarketCandleResponse;
  fetchedAtMs: number;
}

class ContinuousNseScannerService {
  public readonly coordinator: TieredUniverseCoordinator;
  private readonly ohlcvCache = new Map<string, CachedSymbolOhlcv>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private sweepInFlight = false;
  private sweepStartedAtMs: number | null = null;
  private lastError: string | null = null;
  private lastNewsDiscoveryMs = 0;

  constructor() {
    this.coordinator = new TieredUniverseCoordinator(
      BROAD_NSE_BASE_UNIVERSE,
      DEFAULT_TIER_CONFIG
    );
  }

  /**
   * Synchronizes dynamic symbols from tracked symbols, verified live news mentions,
   * and external mover lists into the broad NSE universe.
   */
  public syncDynamicSymbols(
    additions: Array<{ symbol: string; name?: string; sector?: string; source: UniverseSourceTag }>
  ): number {
    const merged = buildMergedNseUniverse(additions);
    return this.coordinator.syncUniverse(merged);
  }

  /**
   * Returns all currently known universe symbols (broad base + dynamically discovered).
   */
  public getUniverseSymbols(): NseUniverseSymbol[] {
    return this.coordinator.getAllRecords().map((r) => ({
      symbol: r.symbol,
      name: r.name,
      sector: r.sector,
      source: r.source,
      isLiquidCore: r.source !== "DYNAMIC_NSE_MOVER" && r.source !== "USER_TRACKED",
    }));
  }

  /**
   * Returns cached verified OHLCV entries (fresh within maxAgeMs) for fast broad-universe scanning.
   */
  public getCachedOhlcvSnapshot(maxAgeMs = 12 * 60_000): CachedSymbolOhlcv[] {
    const now = Date.now();
    const out: CachedSymbolOhlcv[] = [];
    for (const entry of this.ohlcvCache.values()) {
      if (now - entry.fetchedAtMs <= maxAgeMs) {
        out.push(entry);
      }
    }
    return out;
  }

  /**
   * Allows other routes (e.g. `/api/scanner/latest` or `/api/stocks/:symbol/analysis`)
   * to feed fresh verified OHLCV back into the continuous scanner cache without extra API calls.
   */
  public ingestVerifiedOhlcv(item: NseUniverseSymbol, ohlcv: MarketCandleResponse, nowMs = Date.now()): void {
    const sym = item.symbol.toUpperCase();
    this.coordinator.syncUniverse([item]);
    this.ohlcvCache.set(sym, { item: { ...item, symbol: sym }, ohlcv, fetchedAtMs: nowMs });
  }

  private async defaultFetchMarketContext(): Promise<{
    marketContext: MarketContextSnapshot;
    newsEvents: VerifiedNewsEvent[];
  }> {
    const [niftyRes, bankNiftyRes, vixRes, breadthRes, sectorRes, newsRes] =
      await Promise.allSettled([
        fetchVerifiedOhlcv("^NSEI", "1d", "3mo"),
        fetchVerifiedOhlcv("^NSEBANK", "1d", "1mo"),
        fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo"),
        fetchNseMarketBreadth(),
        fetchNseSectorHeatmap(),
        fetchVerifiedLiveNews(),
      ]);

    let adv = 0;
    let dec = 0;
    if (breadthRes.status === "fulfilled" && breadthRes.value.data) {
      const b = breadthRes.value.data as Record<string, unknown>;
      adv = Number(b.advances ?? b.advancers ?? 0) || 0;
      dec = Number(b.declines ?? b.decliners ?? 0) || 0;
    }

    const sectorMap: Record<string, number> = {};
    if (sectorRes.status === "fulfilled" && sectorRes.value.data) {
      const payload = sectorRes.value.data as Record<string, unknown>;
      const rows = Array.isArray(payload)
        ? payload
        : Array.isArray(payload.indices)
          ? payload.indices
          : Array.isArray(payload.data)
            ? payload.data
            : [];
      for (const row of rows as Array<Record<string, unknown>>) {
        const name = String(row.index ?? row.indexName ?? row.name ?? "").trim();
        const pct = Number(row.percentChange ?? row.pChange ?? row.changePct ?? NaN);
        if (!name || !Number.isFinite(pct)) continue;
        const u = name.toUpperCase();
        const rounded = Math.round(pct * 100) / 100;
        sectorMap[name] = rounded;
        if (u.includes("BANK")) sectorMap["Banking"] = rounded;
        if (u.includes("NIFTY IT") || u === "IT") sectorMap["IT"] = rounded;
        if (u.includes("AUTO")) sectorMap["Auto"] = rounded;
        if (u.includes("PHARMA")) sectorMap["Pharma"] = rounded;
        if (u.includes("METAL")) sectorMap["Metals"] = rounded;
        if (u.includes("FMCG")) sectorMap["FMCG"] = rounded;
        if (u.includes("ENERGY") || u.includes("OIL")) sectorMap["Energy"] = rounded;
        if (u.includes("INFRA")) sectorMap["Infrastructure"] = rounded;
        if (u.includes("FINANCIAL")) sectorMap["Financials"] = rounded;
        if (u.includes("REALTY")) sectorMap["Realty"] = rounded;
        if (u.includes("PSE") || u.includes("CPSE")) {
          sectorMap["Power"] = sectorMap["Power"] ?? rounded;
          sectorMap["Defence"] = sectorMap["Defence"] ?? rounded;
        }
      }
    }

    const newsEvents =
      newsRes.status === "fulfilled" && Array.isArray(newsRes.value.events)
        ? newsRes.value.events
        : [];
    const niftyCandles = niftyRes.status === "fulfilled" ? niftyRes.value.candles : [];
    const vixLevel = vixRes.status === "fulfilled" ? vixRes.value.quote?.price ?? null : null;

    const eventCalendar = evaluateIndianEventCalendar({
      nowMs: Date.now(),
      newsHeadlines: newsEvents.map((e) => e.headline),
    });
    const materialNewsCount = newsEvents.filter(
      (e) => e.priority === "P1" || e.priority === "P2"
    ).length;
    const regimeAssessment = evaluateMarketRegime({
      niftyCandles,
      vixLevel,
      breadthAdvancers: adv,
      breadthDecliners: dec,
      sectorPerformanceMap: sectorMap,
      materialNewsCount,
      highImpactMacroEvent: eventCalendar.severity === "HIGH",
    });

    return {
      newsEvents,
      marketContext: {
        niftyChangePct: niftyRes.status === "fulfilled" ? niftyRes.value.quote?.changePct ?? 0 : 0,
        bankNiftyChangePct:
          bankNiftyRes.status === "fulfilled" ? bankNiftyRes.value.quote?.changePct ?? 0 : 0,
        vixLevel,
        breadthAdvancers: adv,
        breadthDecliners: dec,
        regime: niftyCandles.length >= 25 ? detectMarketRegimeFromCandles(niftyCandles) : "unknown",
        regimeAssessment,
        eventCalendar,
        sectorPerformanceMap: sectorMap,
      },
    };
  }

  /**
   * Executes one quota-bounded tiered sweep. Injectable `deps` enables deterministic unit tests.
   */
  public async runContinuousSweepOnce(
    options: {
      forcedTier?: 1 | 2 | 3;
      maxBatchSize?: number;
      symbolsOverride?: NseUniverseSymbol[];
    } = {},
    deps?: ContinuousSweepDeps
  ): Promise<ContinuousSweepResult> {
    const nowFn = deps?.nowMs ?? (() => Date.now());
    const nowMs = nowFn();

    // Stuck-sweep safety watchdog
    if (this.sweepInFlight) {
      if (this.sweepStartedAtMs !== null && nowMs - this.sweepStartedAtMs > STUCK_SWEEP_MS) {
        this.sweepInFlight = false;
        this.sweepStartedAtMs = null;
      } else {
        return {
          sweptAt: new Date(nowMs).toISOString(),
          targetTier: options.forcedTier ?? 3,
          symbolsAttempted: 0,
          symbolsEvaluated: 0,
          transitions: [],
          durationMs: 0,
          skippedBecauseInFlight: true,
        };
      }
    }

    this.sweepInFlight = true;
    this.sweepStartedAtMs = nowMs;
    const t0 = Date.now();

    try {
      // Sync user-tracked symbols into broad universe (never limiting universe to watchlist)
      const tracked = predictionStore.getTrackedSymbols();
      if (tracked.length > 0) {
        this.syncDynamicSymbols(
          tracked.map((t) => ({
            symbol: t.symbol,
            name: t.name,
            sector: t.sector,
            source: "USER_TRACKED" as const,
          }))
        );
      }

      const { marketContext, newsEvents } = deps
        ? await deps.fetchMarketContext()
        : await this.defaultFetchMarketContext();

      // Dynamic universe discovery from verified live NSE news catalysts (every 5 minutes)
      if (newsEvents.length > 0 && nowMs - this.lastNewsDiscoveryMs >= 5 * 60_000) {
        const discovered: Array<{ symbol: string; sector?: string; source: UniverseSourceTag }> = [];
        for (const ev of newsEvents) {
          for (const sym of [...ev.directSymbols, ...ev.beneficiaries, ...ev.negativelyAffected]) {
            if (sym && /^[A-Z0-9&-]{2,18}$/.test(sym.toUpperCase())) {
              discovered.push({
                symbol: sym.toUpperCase(),
                sector: ev.sector || "NSE Equity",
                source: "DYNAMIC_NEWS_CATALYST",
              });
            }
          }
        }
        if (discovered.length > 0) {
          this.syncDynamicSymbols(discovered);
        }
        this.lastNewsDiscoveryMs = nowMs;
      }

      const maxBatch = Math.max(1, Math.min(40, options.maxBatchSize ?? DEFAULT_BATCH_SIZE));
      const plan = options.symbolsOverride
        ? { targetTier: options.forcedTier ?? (3 as const), symbols: options.symbolsOverride.slice(0, maxBatch) }
        : this.coordinator.planNextRefreshBatch(nowMs, maxBatch, options.forcedTier);

      const fetchOhlcv = deps?.fetchOhlcv ?? ((sym: string) => fetchVerifiedOhlcv(sym, "5m", "5d"));
      const fetched: Array<{ item: NseUniverseSymbol; ohlcv: MarketCandleResponse }> = [];

      for (let i = 0; i < plan.symbols.length; i += FETCH_CONCURRENCY) {
        const chunk = plan.symbols.slice(i, i + FETCH_CONCURRENCY);
        const settled = await Promise.allSettled(
          chunk.map(async (item) => {
            const ohlcv = await fetchOhlcv(item.symbol);
            return { item, ohlcv };
          })
        );
        for (const r of settled) {
          if (r.status === "fulfilled") {
            fetched.push(r.value);
            this.ohlcvCache.set(r.value.item.symbol.toUpperCase(), {
              item: r.value.item,
              ohlcv: r.value.ohlcv,
              fetchedAtMs: nowFn(),
            });
          }
        }
      }

      // Build SymbolScanInputs for the 7-strategy engine on eligible symbols in this batch
      const batchInputs: SymbolScanInput[] = [];
      const eligibilityBySymbol = new Map<string, ReturnType<typeof evaluateStockEligibility>>();
      const scanSignalsBySymbol = new Map<string, ReturnType<typeof detectIntradayScanSignals>>();
      const newsCatalystBySymbol = new Map<string, string | null>();

      for (const { item, ohlcv } of fetched) {
        const sym = item.symbol.toUpperCase();
        const relatedNews = newsEvents.filter(
          (e) =>
            e.directSymbols.includes(sym) ||
            e.indirectSymbols.includes(sym) ||
            e.beneficiaries.includes(sym) ||
            e.negativelyAffected.includes(sym)
        );
        const topNews = relatedNews[0] ?? null;
        const catalystText = topNews
          ? `[${topNews.priority}] ${topNews.headline} (${topNews.pricedInStatus})`
          : null;
        newsCatalystBySymbol.set(sym, catalystText);

        const sectorChangePct =
          typeof marketContext.sectorPerformanceMap?.[item.sector] === "number"
            ? marketContext.sectorPerformanceMap[item.sector]
            : null;

        const scanSignals = detectIntradayScanSignals({
          symbol: sym,
          candles: ohlcv.candles,
          niftyChangePct: marketContext.niftyChangePct,
          sectorChangePct,
          stockChangePct: ohlcv.quote?.changePct ?? null,
          sectorName: item.sector,
          newsItems: relatedNews.map((n) => ({
            headline: n.headline,
            expectedDirection: n.expectedDirection,
            priority: n.priority,
            materialityScore: n.materialityScore,
          })),
        });
        scanSignalsBySymbol.set(sym, scanSignals);

        const hasMarketConflict =
          (scanSignals.dominantDirection === "BULLISH" && marketContext.niftyChangePct <= -0.8) ||
          (scanSignals.dominantDirection === "BEARISH" && marketContext.niftyChangePct >= 0.8);

        const eligibility = evaluateStockEligibility({
          symbol: sym,
          candles: ohlcv.candles,
          isStale: ohlcv.integrity.isStale || ohlcv.signalsDisabled,
          missingCandleCount: ohlcv.missingCandleCount,
          hasConflictingSignals: hasMarketConflict,
        });
        eligibilityBySymbol.set(sym, eligibility);

        if (eligibility.eligible) {
          batchInputs.push({
            symbol: sym,
            name: item.name,
            sector: item.sector,
            candles: ohlcv.candles,
            stockChangePct: ohlcv.quote?.changePct ?? null,
            sectorChangePct,
            newsHeadlines: relatedNews.map((n) => n.headline),
            isStale: ohlcv.integrity.isStale || ohlcv.signalsDisabled,
            isDelayed: ohlcv.isDelayed,
            dataQuality:
              ohlcv.integrity.isStale || ohlcv.signalsDisabled
                ? "STALE_LOCKED"
                : ohlcv.isDelayed
                  ? "DELAYED_EOD_FALLBACK"
                  : "VERIFIED_INTRADAY",
            newsCatalyst: catalystText,
            historicalSampleSize: 0,
            historicalWinRate: null,
          });
        }
      }

      // Run existing 7-strategy engine once on the eligible symbols in this batch (zero duplicate engines)
      const autoDisabledStrategies = validationStore.getAutoDisabledStrategyIds();
      const strategyOutput =
        batchInputs.length > 0
          ? runIntradayScanner(
              batchInputs,
              marketContext,
              DEFAULT_RISK_CONFIG,
              {
                realizedPnlToday: 0,
                unrealizedPnlToday: 0,
                openPositions: [],
                consecutiveLossesToday: 0,
                nowMs: nowFn(),
              },
              autoDisabledStrategies
            )
          : null;

      const bestSignalBySymbol = new Map<string, (typeof strategyOutput extends null ? never : NonNullable<typeof strategyOutput>["buyCandidates"][number])>();
      if (strategyOutput) {
        const allFound = [
          ...strategyOutput.buyCandidates,
          ...strategyOutput.shortCandidates,
          ...strategyOutput.radarSignals,
        ];
        for (const sig of allFound) {
          const existing = bestSignalBySymbol.get(sig.symbol);
          if (
            !existing ||
            (sig.executable && !existing.executable) ||
            sig.setupScore > existing.setupScore
          ) {
            bestSignalBySymbol.set(sig.symbol, sig);
          }
        }
      }

      const observations: SymbolEvaluationObservation[] = fetched.map(({ item }) => {
        const sym = item.symbol.toUpperCase();
        const bestSignal = bestSignalBySymbol.get(sym) ?? null;
        let eligibility = eligibilityBySymbol.get(sym)!;

        // Re-check eligibility with actual structural R:R if a setup was found
        if (bestSignal && eligibility.eligible && bestSignal.riskRewardT1 < 1.5) {
          const cachedOhlcv = this.ohlcvCache.get(sym)?.ohlcv;
          if (cachedOhlcv) {
            eligibility = evaluateStockEligibility({
              symbol: sym,
              candles: cachedOhlcv.candles,
              isStale: cachedOhlcv.integrity.isStale || cachedOhlcv.signalsDisabled,
              missingCandleCount: cachedOhlcv.missingCandleCount,
              bestRiskReward: bestSignal.riskRewardT1,
            });
          }
        }

        return {
          symbol: sym,
          nowMs: nowFn(),
          eligibility,
          scanResult: scanSignalsBySymbol.get(sym)!,
          bestSignal,
          newsCatalyst: newsCatalystBySymbol.get(sym) ?? null,
        };
      });

      const transitions = this.coordinator.applyObservations(observations, plan.targetTier);
      this.lastError = null;

      return {
        sweptAt: new Date(nowFn()).toISOString(),
        targetTier: plan.targetTier,
        symbolsAttempted: plan.symbols.length,
        symbolsEvaluated: observations.length,
        transitions,
        durationMs: Date.now() - t0,
      };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return {
        sweptAt: new Date(nowFn()).toISOString(),
        targetTier: options.forcedTier ?? 3,
        symbolsAttempted: 0,
        symbolsEvaluated: 0,
        transitions: [],
        durationMs: Date.now() - t0,
      };
    } finally {
      this.sweepInFlight = false;
      this.sweepStartedAtMs = null;
    }
  }

  public startContinuousLoop(): void {
    if (this.timer) return;

    // Non-blocking initial warm-up sweep so Tier 1 / Tier 2 / Tier 3 telemetry is populated immediately
    this.runContinuousSweepOnce({ maxBatchSize: 18 }).catch(() => {});

    this.timer = setInterval(() => {
      const marketOpen = Boolean(getActiveNse15MinSlot(Date.now()));
      const snap = this.coordinator.getStatusSnapshot();
      // Continuously sweep during NSE market hours; off-hours only finish initial warm-up up to 2 sweeps
      if (marketOpen || snap.totalSweepsCompleted < 2) {
        this.runContinuousSweepOnce({ maxBatchSize: DEFAULT_BATCH_SIZE }).catch(() => {});
      }
    }, LOOP_TICK_INTERVAL_MS);
  }

  public stopContinuousLoop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public getRuntimeStatus(): ContinuousScannerRuntimeStatus {
    const base = this.coordinator.getStatusSnapshot();
    return {
      ...base,
      loopActive: this.timer !== null,
      marketOpenIst: Boolean(getActiveNse15MinSlot(Date.now())),
      sweepInFlight: this.sweepInFlight,
      lastError: this.lastError,
      tickIntervalMs: LOOP_TICK_INTERVAL_MS,
      maxSymbolsPerTick: DEFAULT_BATCH_SIZE,
      cachedOhlcvCount: this.ohlcvCache.size,
    };
  }
}

export const continuousScannerService = new ContinuousNseScannerService();
export { ContinuousNseScannerService };
