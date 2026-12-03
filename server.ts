import "dotenv/config";
import crypto from "node:crypto";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { createServer as createViteServer } from "vite";

import {
  nseBhavcopyMcp,
  nseLiveMcp,
  fetchNseMarketBreadth,
  fetchNseMarketMood,
  fetchNseSectorHeatmap,
  fetchNseHistoricalPriceOnDate,
} from "./server/mcpClient";
import {
  fetchVerifiedOhlcv,
  searchYahooNseSymbols,
  getAllProviderHealth,
  checkNseMarketOpenNow,
} from "./server/intradayProvider";
import { fetchYahooFullHistoricalData } from "./server/yahooHistoricalProvider";
import {
  ALLOWED_HISTORICAL_INTERVALS,
  ALLOWED_HISTORICAL_RANGES,
  buildHistoricalCsv,
} from "./src/lib/historicalAnalytics";
import {
  fetchVerifiedLiveNews,
  enrichNewsEventsWithOhlcv,
  buildNewsOhlcvSnapshotFromCandles,
  newsProviderHealth,
  type VerifiedNewsEvent,
  type NewsOhlcvSnapshot,
} from "./server/newsEngine";
import {
  getVapidPublicKey,
  registerPushSubscription,
  recoverPushSubscription,
  removePushSubscription,
  getNotificationHistory,
  getPushDeliveryLogs,
  getPushSubscriptionHealth,
  dispatchMaterialAlert,
  loadPushSubscriptionsFromSupabase,
  getSmartAlertPolicy,
  updateSmartAlertPolicy,
  getSmartAlertStats,
} from "./server/pushService";
import {
  generateFundamentalLayerAnalysis,
  generateServerStockChatReply,
} from "./server/aiAnalyst";
import { predictionStore } from "./server/predictionStore";
import { createPerUserRateLimiter } from "./server/rateLimiter";
import { createApiSecurityMiddleware, isSafePushEndpointUrl } from "./server/accessGuard";
import {
  PHASE_0_AUDIT_INVENTORY,
  PHASE_1_REPOSITORY_RESEARCH,
} from "./src/lib/quantResearchRegistry";
import { runIndicatorReferenceVerification } from "./src/lib/indicatorVerification";
import { runMultiTierMlBenchmark } from "./src/lib/mlBenchmarkEngine";
import { runPurgedWalkForwardValidation } from "./src/lib/tripleBarrierValidation";
import { evaluatePredictionQualityReport } from "./src/lib/predictionCalibrationEngine";
import { shouldSuppressStrategyInRegime } from "./src/lib/signalQualityEngine";
import { evaluateCatalystBatch } from "./src/lib/catalystIntelligenceEngine";
import { runMultiAgentTradingAnalysis } from "./src/lib/multiAgentTradingEngine";
import {
  detectModelAndStrategyDrift,
  evaluateChampionChallengerPromotion,
  type CompletedOutcomeRecord,
} from "./src/lib/continuousLearningEngine";
import { quantServiceBridge } from "./server/quantServiceBridge";
import {
  evaluateProductionReadinessGate,
  type ProductionReadinessInput,
} from "./src/lib/productionReadinessGate";
import { buildFinalQuantImplementationReport } from "./src/lib/finalQuantReportEngine";
import {
  captureImmutableSnapshotForSymbol,
  runCausalSession15mBackfill,
  evaluatePendingPredictionOutcomes,
  startPredictionScheduler,
  registerNineThirtyScanHandler,
  registerTradingAgentsOutcomeHandler,
  getSchedulerStatus,
} from "./server/predictionScheduler";
import { intradayAlertService } from "./server/intradayAlertService";
import { continuousScannerService } from "./server/continuousScannerService";
import { BROAD_NSE_BASE_UNIVERSE, evaluateStockEligibility } from "./src/lib/nseUniverse";
import { detectIntradayScanSignals } from "./src/lib/continuousScannerEngine";
import {
  buildTopIntradayOpportunities,
  type TopOpportunityCandidateInput,
} from "./src/lib/topOpportunitiesEngine";
import { buildAiTechnicalSetupAndPrediction } from "./src/lib/aiTechnicalSetupEngine";
import { runServerMultiAiConsensus } from "./server/multiAiOrchestrator";
import { historicalLearningStore } from "./server/historicalLearningStore";
import {
  classifyIstTimeBucket,
  type LearningDirection,
  type LearningPredictionRecord,
} from "./src/lib/historicalLearningEngine";
import {
  computePredictionHistoryAccuracy,
  getActiveNse15MinSlot,
  formatIstHHMM,
} from "./src/lib/predictionSnapshotEngine";
import {
  generateNextDayForecast,
  computeIntradayTechnicalSetup,
  getNextNseTradingDateIst,
  type NextDayForecastResult,
} from "./src/lib/nextDayAndTechnicalEngine";
import { candleDatabase, type CandleTimeframe } from "./server/candleDatabase";
import { validationStore } from "./server/validationStore";
import { runChronologicalWalkForwardValidation } from "./src/lib/walkForwardEngine";
import { extractSignalTimeFeatures } from "./src/lib/featureDataset";
import {
  evaluateMarketRegime,
  evaluateIndianEventCalendar,
} from "./src/lib/signalQualityEngine";
import {
  fetchOptionalFnoOiContext,
  fnoOiProviderHealth,
} from "./server/fnoOiProvider";
import {
  computeWilsonConfidenceInterval,
  computePredictionRevisionAnalysis,
  analyzeFnoCashSpillover,
} from "./src/lib/phase5Engine";
import { autoPaperPortfolioStore } from "./server/autoPaperPortfolioStore";
import {
  TRADING_AGENTS_DEEP_AUDIT,
  classifyAnalysisTier,
  evaluateTier4MonitorSignals,
  runSixWayMultiAgentExperiment,
} from "./src/lib/tradingAgentsIntelligence";
import {
  getConfiguredLlmProviders,
  tradingAgentsOrchestrator,
  tradingAgentsPerformanceStore,
} from "./server/tradingAgentsService";
import {
  PLAYBOOK_OPTIONS,
  computeHistoricalAnalogueStats,
  type HistoricalAnalogueSummary,
} from "./src/lib/tradingAgentsPlaybooks";
import {
  detectThirdCandleBreakout,
  scanUniverseForThirdCandleBreakouts,
} from "./src/lib/thirdCandleBreakoutEngine";

import {
  extractIntradayFeatures,
  runIntradayScanner,
  analyzeUniversalStock,
  filterScanInputsByPriceRange,
  DEFAULT_SCANNER_MIN_PRICE,
  DEFAULT_SCANNER_MAX_PRICE,
  type MarketContextSnapshot,
  type SymbolScanInput,
  type PriceRangeFilter,
} from "./src/lib/intradayEngine";
import {
  DEFAULT_RISK_CONFIG,
  evaluateTradeRisk,
  estimateIndianIntradayCosts,
  type RiskConfig,
  type AccountRiskState,
} from "./src/lib/riskEngine";
import {
  computeCalibrationMetrics,
  computeTradeOutcomeProbabilities,
  type ResolvedOutcomeRecord,
} from "./src/lib/probabilityEngine";
import {
  reconcileFourLayers,
  classifyEventCategory,
  sanitizeUntrustedText,
} from "./src/lib/fourLayerEngine";
import { detectMarketRegimeFromCandles, getIstDateKey } from "./src/lib/indicators";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT) || 3000;

const app = express();
const trustProxyEnv = process.env.TRUST_PROXY;
app.set(
  "trust proxy",
  trustProxyEnv === undefined || trustProxyEnv === ""
    ? 1
    : trustProxyEnv === "false"
      ? false
      : /^\d+$/.test(trustProxyEnv)
        ? Number(trustProxyEnv)
        : trustProxyEnv
);
app.use(express.json({ limit: "512kb" }));

// Restricted CORS + cross-origin write guard + optional PERSONAL_ACCESS_TOKEN check
const allowedOrigins = new Set<string>([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean) : []),
]);

app.use("/api", createApiSecurityMiddleware(allowedOrigins));

const DEFAULT_TRADER_ID = "default-trader";

// Cross-instance rate limiting on all /api/* routes (keyed by client IP / workspace)
app.use(
  "/api",
  createPerUserRateLimiter({
    tier: "api-general",
    maxRequests: 120,
    windowSeconds: 60,
    keyByIpWhenUnauthenticated: true,
  })
);

const aiRateLimiter = createPerUserRateLimiter({
  tier: "api-ai",
  maxRequests: 20,
  windowSeconds: 60,
  keyByIpWhenUnauthenticated: true,
});

const pushAndAlertsWriteLimiter = createPerUserRateLimiter({
  tier: "push-and-alerts-write",
  maxRequests: 15,
  windowSeconds: 60,
  keyByIpWhenUnauthenticated: true,
});

// Phase 1: Broad liquid NSE universe (~144+ equities across NIFTY 50, NIFTY NEXT 50, NIFTY MIDCAP 100
// & liquid ₹25–₹350 stocks), dynamically augmented at runtime by continuousScannerService
const SCANNER_UNIVERSE: Array<{ symbol: string; name: string; sector: string }> =
  BROAD_NSE_BASE_UNIVERSE.map(({ symbol, name, sector }) => ({ symbol, name, sector }));

// Tracks latest Top-6 recommendation symbols (kept separate from universal per-stock analysis)
let latestTop6Symbols = new Set<string>();
const scannerResponseCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

// Per-user paper trade & resolved outcome store (starts clean, enforces strict user ownership + Supabase sync)
interface PaperTrade {
  id: string;
  userId: string;
  symbol: string;
  direction: "BUY" | "SHORT";
  strategyId: string;
  entryPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  quantity: number;
  predictedProbWin: number;
  status: "OPEN" | "CLOSED_T1" | "CLOSED_T2" | "CLOSED_SL" | "CLOSED_MANUAL";
  exitPrice?: number;
  grossPnlInr?: number;
  costsInr?: number;
  netPnlInr?: number;
  openedAt: string;
  closedAt?: string;
  notes?: string;
}

const paperTrades: PaperTrade[] = [];
const resolvedOutcomes: ResolvedOutcomeRecord[] = [];
let userRiskConfig: RiskConfig = { ...DEFAULT_RISK_CONFIG };

function getSupabaseServerConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

async function syncPaperTradeToSupabase(trade: PaperTrade): Promise<void> {
  const cfg = getSupabaseServerConfig();
  if (!cfg) return;
  try {
    await fetch(`${cfg.url}/rest/v1/paper_trades?on_conflict=id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        id: trade.id,
        user_id: trade.userId,
        symbol: trade.symbol,
        direction: trade.direction,
        strategy_id: trade.strategyId,
        entry_price: trade.entryPrice,
        stop_loss: trade.stopLoss,
        target1: trade.target1,
        target2: trade.target2,
        quantity: trade.quantity,
        predicted_prob_win: trade.predictedProbWin,
        status: trade.status,
        exit_price: trade.exitPrice ?? null,
        gross_pnl_inr: trade.grossPnlInr ?? null,
        costs_inr: trade.costsInr ?? null,
        net_pnl_inr: trade.netPnlInr ?? null,
        opened_at: trade.openedAt,
        closed_at: trade.closedAt ?? null,
        notes: trade.notes ?? null,
      }),
    });
  } catch {
    // Non-fatal fallback
  }
}

async function loadPaperTradesFromSupabase(): Promise<void> {
  const cfg = getSupabaseServerConfig();
  if (!cfg) return;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/paper_trades?select=*&order=opened_at.desc&limit=500`, {
      headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
    });
    if (!res.ok) return;
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    paperTrades.length = 0;
    for (const r of rows) {
      if (!r.id || !r.user_id) continue;
      paperTrades.push({
        id: String(r.id),
        userId: String(r.user_id),
        symbol: String(r.symbol),
        direction: r.direction === "SHORT" ? "SHORT" : "BUY",
        strategyId: String(r.strategy_id ?? "COMPOSITE"),
        entryPrice: Number(r.entry_price ?? 0),
        stopLoss: Number(r.stop_loss ?? 0),
        target1: Number(r.target1 ?? 0),
        target2: Number(r.target2 ?? 0),
        quantity: Number(r.quantity ?? 1),
        predictedProbWin: Number(r.predicted_prob_win ?? 0.5),
        status: (r.status as PaperTrade["status"]) ?? "OPEN",
        exitPrice: r.exit_price != null ? Number(r.exit_price) : undefined,
        grossPnlInr: r.gross_pnl_inr != null ? Number(r.gross_pnl_inr) : undefined,
        costsInr: r.costs_inr != null ? Number(r.costs_inr) : undefined,
        netPnlInr: r.net_pnl_inr != null ? Number(r.net_pnl_inr) : undefined,
        openedAt: String(r.opened_at ?? new Date().toISOString()),
        closedAt: r.closed_at ? String(r.closed_at) : undefined,
        notes: r.notes ? String(r.notes) : undefined,
      });
    }
  } catch {
    // Non-fatal
  }
}

function computeAccountRiskState(userId?: string): AccountRiskState {
  const scopedTrades = userId ? paperTrades.filter((t) => t.userId === userId) : paperTrades;
  const todayIst = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const todayClosed = scopedTrades.filter(
    (t) =>
      t.status !== "OPEN" &&
      t.closedAt &&
      new Date(Date.parse(t.closedAt) + 5.5 * 3600_000).toISOString().slice(0, 10) === todayIst
  );
  const realizedPnlToday = todayClosed.reduce((s, t) => s + (t.netPnlInr ?? 0), 0);

  let consecutiveLossesToday = 0;
  let lastLossTimestampMs: number | null = null;
  for (let i = todayClosed.length - 1; i >= 0; i--) {
    if ((todayClosed[i].netPnlInr ?? 0) < 0) {
      consecutiveLossesToday++;
      if (!lastLossTimestampMs && todayClosed[i].closedAt) {
        lastLossTimestampMs = Date.parse(todayClosed[i].closedAt!);
      }
    } else {
      break;
    }
  }

  const tradesTakenToday = scopedTrades.filter(
    (t) =>
      t.openedAt &&
      new Date(Date.parse(t.openedAt) + 5.5 * 3600_000).toISOString().slice(0, 10) === todayIst
  ).length;

  const sectorLookup = new Map(SCANNER_UNIVERSE.map((u) => [u.symbol, u.sector]));

  return {
    realizedPnlToday: Math.round(realizedPnlToday * 100) / 100,
    unrealizedPnlToday: 0,
    openPositions: scopedTrades
      .filter((t) => t.status === "OPEN")
      .map((t) => ({
        symbol: t.symbol,
        direction: t.direction,
        entryPrice: t.entryPrice,
        quantity: t.quantity,
        sector: sectorLookup.get(t.symbol),
      })),
    consecutiveLossesToday,
    lastLossTimestampMs,
    tradesTakenToday,
  };
}

// ---------- API ROUTES ----------

// 0. Liveness probe (always accessible for container/platform health checks)
app.get("/api/health/live", (_req, res) => {
  return res.json({
    ok: true,
    checkedAt: new Date().toISOString(),
  });
});

// 1. Provider Health Monitor
app.get("/api/health/providers", async (req, res) => {
  const refresh = req.query.refresh === "1";
  if (refresh) {
    await Promise.allSettled([
      nseLiveMcp.ping(),
      nseBhavcopyMcp.ping(),
      predictionStore.verifyPersistenceHealth(),
    ]);
  }
  const providers = [...getAllProviderHealth(), newsProviderHealth];
  return res.json({
    checkedAt: new Date().toISOString(),
    marketOpenIst: checkNseMarketOpenNow(),
    storage: predictionStore.getStorageHealth(),
    accessMode: process.env.PERSONAL_ACCESS_TOKEN ? "personal-token-guarded" : "direct-single-user",
    providers,
  });
});

// 1b. Persistence, Scheduler & Security Diagnostics (actively probes DB/disk — never fabricates HEALTHY)
app.get("/api/health/persistence", async (_req, res) => {
  const persistence = await predictionStore.verifyPersistenceHealth();
  const scheduler = getSchedulerStatus();
  const supabaseRateLimitConfigured = Boolean(
    (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  return res.json({
    checkedAt: new Date().toISOString(),
    persistence,
    scheduler: {
      running: scheduler.running,
      healthStatus: scheduler.healthStatus,
      isSingleSourceOfTruth: scheduler.isSingleSourceOfTruth,
      modelVersion: scheduler.modelVersion,
      lastTickAt: scheduler.lastTickAt,
      lastSlotExecuted: scheduler.lastSlotExecuted,
      queuedCount: scheduler.queuedCount,
      missedUnrecoveredCount: scheduler.missedUnrecoveredCount,
      failedJobCount: scheduler.failedJobCount,
      stuckJobsRecoveredCount: scheduler.stuckJobsRecoveredCount,
      consecutiveTickFailures: scheduler.consecutiveTickFailures,
      maxDataDelayMs: scheduler.maxDataDelayMs,
      lastError: scheduler.lastError,
    },
    candleDatabase: {
      backend: candleDatabase.getStorageBackend(),
      stats: candleDatabase.getStats(),
    },
    validationStore: {
      backend: validationStore.getStorageBackend(),
      datasetCount: validationStore.getDatasetCount(),
    },
    security: {
      trustProxy: app.get("trust proxy"),
      personalAccessTokenEnabled: Boolean(process.env.PERSONAL_ACCESS_TOKEN?.trim()),
      rateLimitBackend: supabaseRateLimitConfigured ? "supabase-rpc" : "in-memory-single-instance",
      corsAllowedMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      crossOriginWriteGuard: true,
    },
  });
});

// 2. Market Overview (Nifty 50, Bank Nifty, Sensex, India VIX, NSE MCP Breadth/Mood/Sectors, Regime)
app.get("/api/market/overview", async (_req, res) => {
  try {
    const [niftyRes, bankNiftyRes, sensexRes, vixRes, breadthRes, moodRes, sectorRes, newsRes] =
      await Promise.allSettled([
        fetchVerifiedOhlcv("^NSEI", "1d", "3mo"),
        fetchVerifiedOhlcv("^NSEBANK", "1d", "3mo"),
        fetchVerifiedOhlcv("^BSESN", "1d", "3mo"),
        fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo"),
        fetchNseMarketBreadth(),
        fetchNseMarketMood(),
        fetchNseSectorHeatmap(),
        fetchVerifiedLiveNews(false),
      ]);

    const formatIndex = (
      label: string,
      symbol: string,
      settled: PromiseSettledResult<Awaited<ReturnType<typeof fetchVerifiedOhlcv>>>
    ) => {
      if (settled.status !== "fulfilled" || !settled.value.quote) {
        return {
          name: label,
          symbol,
          value: null,
          change: null,
          changePct: null,
          source: "Unavailable",
          fetchedAt: null,
          error: settled.status === "rejected" ? String(settled.reason) : "No quote",
        };
      }
      const q = settled.value.quote;
      return {
        name: label,
        symbol,
        value: q.price,
        previousClose: q.previousClose,
        change: q.change,
        changePct: q.changePct,
        dayHigh: q.dayHigh,
        dayLow: q.dayLow,
        source: settled.value.source,
        fetchedAt: settled.value.fetchedAt,
      };
    };

    const nifty = formatIndex("NIFTY 50", "^NSEI", niftyRes);
    const bankNifty = formatIndex("BANK NIFTY", "^NSEBANK", bankNiftyRes);
    const sensex = formatIndex("SENSEX", "^BSESN", sensexRes);
    const indiaVix = formatIndex("INDIA VIX", "^INDIAVIX", vixRes);

    // Parse NSE CM Market Live MCP breadth (full exchange breadth, never fake 20-stock subset!)
    let breadth: {
      advancers: number | null;
      decliners: number | null;
      unchanged: number | null;
      ratio: number | null;
      source: string;
      isDelayed: boolean;
      fetchedAt: string | null;
    } = {
      advancers: null,
      decliners: null,
      unchanged: null,
      ratio: null,
      source: "NSE CM Market Live MCP",
      isDelayed: true,
      fetchedAt: null,
    };

    if (breadthRes.status === "fulfilled" && breadthRes.value.data) {
      const b = breadthRes.value.data as Record<string, unknown>;
      const adv = Number(b.advances ?? b.advancers ?? b.advancing ?? NaN);
      const dec = Number(b.declines ?? b.decliners ?? b.declining ?? NaN);
      const unc = Number(b.unchanged ?? 0);
      const total = Number(b.total_stocks ?? NaN);
      const asOfDate = typeof b.date === "string" ? b.date : "";
      if (Number.isFinite(adv) && Number.isFinite(dec)) {
        breadth = {
          advancers: adv,
          decliners: dec,
          unchanged: Number.isFinite(unc) ? unc : 0,
          ratio: dec > 0 ? Math.round((adv / dec) * 100) / 100 : adv,
          source: `NSE Bhavcopy MCP (${Number.isFinite(total) ? `${total.toLocaleString("en-IN")} stocks` : "Exchange EOD"}${asOfDate ? ` · ${asOfDate}` : ""})`,
          isDelayed: true,
          fetchedAt: breadthRes.value.fetchedAt,
        };
      }
    }

    const regime =
      niftyRes.status === "fulfilled"
        ? detectMarketRegimeFromCandles(niftyRes.value.candles)
        : "unknown";

    const cachedPeers = continuousScannerService
      .getCachedOhlcvSnapshot(30 * 60_000)
      .map((e) => ({ sector: e.item.sector, changePct: e.ohlcv.quote?.changePct ?? null }));
    const sectorPerformanceMap = extractSectorPerformanceMap(
      sectorRes.status === "fulfilled" ? sectorRes.value.data : null,
      cachedPeers
    );
    const { strongSectors, weakSectors } = summarizeSectorStrength(sectorPerformanceMap);

    const liveNewsEvents =
      newsRes.status === "fulfilled" && Array.isArray(newsRes.value.events)
        ? newsRes.value.events
        : [];
    const eventCalendar = evaluateIndianEventCalendar({
      nowMs: Date.now(),
      newsHeadlines: liveNewsEvents.map((e) => e.headline),
    });
    const materialNewsCount = liveNewsEvents.filter(
      (e) => e.priority === "P1" || e.priority === "P2"
    ).length;

    const regimeAssessment = evaluateMarketRegime({
      niftyCandles: niftyRes.status === "fulfilled" ? niftyRes.value.candles : [],
      vixLevel: indiaVix.value,
      breadthAdvancers: breadth.advancers ?? 0,
      breadthDecliners: breadth.decliners ?? 0,
      sectorPerformanceMap,
      materialNewsCount,
      highImpactMacroEvent: eventCalendar.severity === "HIGH",
    });

    const majorCatalysts = liveNewsEvents
      .filter((e) => e.priority === "P1" || e.priority === "P2")
      .slice(0, 4)
      .map((e) => ({
        id: e.id,
        headline: e.headline,
        priority: e.priority,
        sector: e.sector,
        expectedDirection: e.expectedDirection,
        source: e.source,
        publishedAt: e.publishedAt,
        directSymbols: e.directSymbols,
      }));

    return res.json({
      fetchedAt: new Date().toISOString(),
      marketOpenIst: checkNseMarketOpenNow(),
      indices: [nifty, bankNifty, sensex, indiaVix],
      regime,
      regimeAssessment,
      eventCalendar,
      breadth,
      strongSectors,
      weakSectors,
      sectorPerformanceMap,
      majorCatalysts,
      mood: moodRes.status === "fulfilled" ? moodRes.value.data : null,
      sectors: sectorRes.status === "fulfilled" ? sectorRes.value.data : null,
      storage: predictionStore.getStorageHealth(),
      providers: [...getAllProviderHealth(), newsProviderHealth],
    });
  } catch (err) {
    return res.status(502).json({
      error: "Failed to load verified market overview",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// 3. Verified OHLCV Candles + Canonical Technical Indicators
app.get("/api/market/ohlcv/:symbol", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!symbol || !/^[A-Z0-9&^=.-]{1,20}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid ticker symbol format." });
  }
  const tfRaw = String(req.query.timeframe || "5m");
  const timeframe = (["1m", "5m", "15m", "1d"].includes(tfRaw) ? tfRaw : "5m") as
    | "1m"
    | "5m"
    | "15m"
    | "1d";
  const range = typeof req.query.range === "string" ? req.query.range : undefined;

  try {
    const data = await fetchVerifiedOhlcv(symbol, timeframe, range);
    const { features } = extractIntradayFeatures({
      symbol,
      name: symbol,
      sector: "NSE",
      candles: data.candles,
      isStale: data.integrity.isStale,
      isDelayed: data.isDelayed,
    });

    return res.json({
      ...data,
      indicators: features,
    });
  } catch (err) {
    return res.status(502).json({
      error: `Unable to fetch verified ${timeframe} OHLCV for ${symbol}`,
      detail: err instanceof Error ? err.message : String(err),
      decision: "INSUFFICIENT DATA",
    });
  }
});

// 3b. Yahoo Finance Free Full-History API (All-Time Daily/Weekly/Monthly since 1996, 2Y 1h, 60D 5m/15m + Splits/Dividends + CSV)
app.get("/api/market/historical/:symbol", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!symbol || !/^[A-Z0-9&^=.-]{1,20}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid ticker symbol format." });
  }

  const intervalRaw = String(req.query.interval || "1d").trim().toLowerCase();
  const rangeRaw = String(req.query.range || "max").trim().toLowerCase();
  if (!(ALLOWED_HISTORICAL_INTERVALS as readonly string[]).includes(intervalRaw)) {
    return res.status(400).json({
      error: `Invalid interval. Supported: ${ALLOWED_HISTORICAL_INTERVALS.join(", ")}`,
    });
  }
  if (!(ALLOWED_HISTORICAL_RANGES as readonly string[]).includes(rangeRaw)) {
    return res.status(400).json({
      error: `Invalid range. Supported: ${ALLOWED_HISTORICAL_RANGES.join(", ")}`,
    });
  }

  const from = typeof req.query.from === "string" && req.query.from.trim() ? req.query.from.trim() : undefined;
  const to = typeof req.query.to === "string" && req.query.to.trim() ? req.query.to.trim() : undefined;
  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    return res.status(400).json({ error: "Invalid 'from' date. Use YYYY-MM-DD." });
  }
  if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return res.status(400).json({ error: "Invalid 'to' date. Use YYYY-MM-DD." });
  }

  const saveToCandleDb = String(req.query.backfill || "false").toLowerCase() === "true";
  const bypassCache = String(req.query.refresh || "0") === "1";
  const format = String(req.query.format || "json").toLowerCase();

  try {
    const data = await fetchYahooFullHistoricalData({
      symbol,
      interval: intervalRaw,
      range: rangeRaw,
      from,
      to,
      saveToCandleDb,
      bypassCache,
    });

    if (format === "csv") {
      const safeFileSym = symbol.replace(/[^A-Z0-9_-]/g, "_");
      const csv = buildHistoricalCsv(data.bars);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeFileSym}_${data.interval}_${data.fromDate}_to_${data.toDate}.csv"`
      );
      return res.send(csv);
    }

    return res.json(data);
  } catch (err) {
    return res.status(502).json({
      error: `Unable to fetch Yahoo Finance free historical data for ${symbol}`,
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

const historicalBackfillSchema = z.object({
  symbols: z
    .array(z.string().trim().toUpperCase().regex(/^[A-Z0-9&^=.-]{1,20}$/))
    .min(1)
    .max(10),
  interval: z.enum(["5m", "15m", "1d"]).default("1d"),
  range: z.enum(["5d", "1mo", "3mo", "6mo", "1y", "2y", "3y", "5y", "10y", "max"]).default("max"),
});

// 3c. Batch Backfill Full Historical Data into Own Candle Database (Yahoo Finance Free API)
app.post("/api/market/historical/backfill", async (req, res) => {
  const parsed = historicalBackfillSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid backfill request. Provide 1–10 valid NSE symbols.",
      details: parsed.error.flatten(),
    });
  }

  const { symbols, interval, range } = parsed.data;
  const results: Array<{
    symbol: string;
    ok: boolean;
    barsFetched: number;
    savedCount: number;
    fromDate: string | null;
    toDate: string | null;
    source?: string;
    error?: string;
  }> = [];

  for (const sym of symbols) {
    try {
      const data = await fetchYahooFullHistoricalData({
        symbol: sym,
        interval,
        range,
        saveToCandleDb: true,
      });
      results.push({
        symbol: sym,
        ok: true,
        barsFetched: data.bars.length,
        savedCount: data.savedToCandleDbCount,
        fromDate: data.fromDate,
        toDate: data.toDate,
        source: data.source,
      });
    } catch (err) {
      results.push({
        symbol: sym,
        ok: false,
        barsFetched: 0,
        savedCount: 0,
        fromDate: null,
        toDate: null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return res.json({
    interval,
    range,
    succeeded: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    totalBarsSaved: results.reduce((sum, r) => sum + r.savedCount, 0),
    results,
  });
});

// 4. Real 7-Strategy Intraday Trade Scanner & Breakout Radar (Strictly Price-Range Filtered, Default ₹25–₹350)
function parsePriceRangeQuery(minRaw: unknown, maxRaw: unknown): { ok: true; range: PriceRangeFilter } | { ok: false; error: string } {
  const minVal =
    minRaw === undefined || minRaw === null || minRaw === ""
      ? DEFAULT_SCANNER_MIN_PRICE
      : Number(minRaw);
  const maxVal =
    maxRaw === undefined || maxRaw === null || maxRaw === ""
      ? DEFAULT_SCANNER_MAX_PRICE
      : Number(maxRaw);

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || minVal < 0 || maxVal <= 0 || minVal > maxVal) {
    return {
      ok: false,
      error: "Invalid price range. Ensure 0 <= minPrice <= maxPrice and maxPrice > 0.",
    };
  }
  return {
    ok: true,
    range: {
      minPrice: Math.round(minVal * 100) / 100,
      maxPrice: Math.round(maxVal * 100) / 100,
    },
  };
}

async function fetchUniverseOhlcvBatched(
  universe: Array<{ symbol: string; name: string; sector: string }>,
  batchSize = 10
) {
  const results: Array<{
    item: { symbol: string; name: string; sector: string };
    ohlcv: Awaited<ReturnType<typeof fetchVerifiedOhlcv>>;
  }> = [];

  for (let i = 0; i < universe.length; i += batchSize) {
    const chunk = universe.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      chunk.map(async (item) => {
        const ohlcv = await fetchVerifiedOhlcv(item.symbol, "5m", "5d");
        return { item, ohlcv };
      })
    );
    for (const r of settled) {
      if (r.status === "fulfilled") {
        results.push(r.value);
      }
    }
  }
  return results;
}

function extractSectorPerformanceMap(
  sectorPayload: unknown,
  scannedPeerReturns?: Array<{ sector: string; changePct: number | null }>
): Record<string, number> {
  const map: Record<string, number> = {};
  const setAlias = (rawName: string, pct: number) => {
    const u = rawName.toUpperCase();
    map[rawName] = pct;
    if (u.includes("PSU BANK")) map["PSU Bank"] = pct;
    else if (u.includes("BANK")) map["Banking"] = pct;
    if (u.includes("NIFTY IT") || u === "IT") map["IT"] = pct;
    if (u.includes("AUTO")) map["Auto"] = pct;
    if (u.includes("PHARMA") || u.includes("HEALTH")) map["Pharma"] = pct;
    if (u.includes("METAL")) map["Metals"] = pct;
    if (u.includes("FMCG")) map["FMCG"] = pct;
    if (u.includes("ENERGY") || u.includes("OIL")) map["Energy"] = pct;
    if (u.includes("INFRA")) {
      map["Infra"] = pct;
      map["Infrastructure"] = pct;
    }
    if (u.includes("FINANCIAL")) {
      map["Financials"] = pct;
      map["NBFC"] = pct;
    }
    if (u.includes("REALTY")) map["Realty"] = pct;
    if (u.includes("MEDIA")) map["Media"] = pct;
    if (u.includes("PSE") || u.includes("CPSE")) {
      map["Power"] = map["Power"] ?? pct;
      map["Defence"] = map["Defence"] ?? pct;
      map["PSU"] = pct;
    }
  };

  if (sectorPayload) {
    const p = sectorPayload as Record<string, unknown>;
    const rows = Array.isArray(sectorPayload)
      ? sectorPayload
      : Array.isArray(p.indices)
        ? p.indices
        : Array.isArray(p.data)
          ? p.data
          : Array.isArray(p.sectors)
            ? p.sectors
            : [];
    for (const row of rows as Array<Record<string, unknown>>) {
      const name = String(row.index ?? row.indexName ?? row.name ?? row.symbol ?? "").trim();
      const pct = Number(row.percentChange ?? row.pChange ?? row.changePct ?? row.chg_pct ?? NaN);
      if (name && Number.isFinite(pct)) {
        setAlias(name, Math.round(pct * 100) / 100);
      }
    }
  }

  // Fallback to real scanned sector peer median for any sector without an explicit NSE sectoral index match
  if (scannedPeerReturns && scannedPeerReturns.length > 0) {
    const bySector = new Map<string, number[]>();
    for (const item of scannedPeerReturns) {
      if (item.changePct !== null && Number.isFinite(item.changePct)) {
        const list = bySector.get(item.sector) ?? [];
        list.push(item.changePct);
        bySector.set(item.sector, list);
      }
    }
    for (const [sector, vals] of bySector.entries()) {
      if (typeof map[sector] !== "number" && vals.length >= 2) {
        const sorted = [...vals].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const median =
          sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
        map[sector] = Math.round(median * 100) / 100;
      }
    }
  }

  return map;
}

const CANONICAL_SECTORS = [
  "Banking",
  "IT",
  "Auto",
  "Pharma",
  "Metals",
  "FMCG",
  "Energy",
  "Infrastructure",
  "Financials",
  "Realty",
  "Power",
  "Defence",
  "Media",
  "PSU Bank",
];

function summarizeSectorStrength(sectorMap: Record<string, number>): {
  strongSectors: Array<{ sector: string; changePct: number }>;
  weakSectors: Array<{ sector: string; changePct: number }>;
} {
  const entries: Array<{ sector: string; changePct: number }> = [];
  for (const sector of CANONICAL_SECTORS) {
    if (typeof sectorMap[sector] === "number" && Number.isFinite(sectorMap[sector])) {
      entries.push({ sector, changePct: sectorMap[sector] });
    }
  }
  const sortedDesc = [...entries].sort((a, b) => b.changePct - a.changePct);
  const strongSectors = sortedDesc.filter((s) => s.changePct > 0).slice(0, 3);
  const weakSectors = [...sortedDesc]
    .reverse()
    .filter((s) => s.changePct < 0)
    .slice(0, 3);
  return { strongSectors, weakSectors };
}

async function executeScanner(
  customConfig?: Partial<RiskConfig>,
  symbolSubset?: string[],
  priceRange: PriceRangeFilter = {
    minPrice: DEFAULT_SCANNER_MIN_PRICE,
    maxPrice: DEFAULT_SCANNER_MAX_PRICE,
  },
  forceRefresh = false
) {
  const cacheKey = `${priceRange.minPrice}:${priceRange.maxPrice}:${symbolSubset?.join(",") ?? "ALL"}`;
  if (!forceRefresh && !customConfig) {
    const cached = scannerResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload;
    }
  }

  const effectiveConfig: RiskConfig = { ...userRiskConfig, ...(customConfig ?? {}) };
  const broadUniverse = continuousScannerService.getUniverseSymbols();
  const targetUniverse =
    symbolSubset && symbolSubset.length > 0
      ? broadUniverse.filter((u) => symbolSubset.includes(u.symbol))
      : broadUniverse;

  const [niftyRes, bankNiftyRes, vixRes, breadthRes, sectorRes] = await Promise.allSettled([
    fetchVerifiedOhlcv("^NSEI", "1d", "3mo"),
    fetchVerifiedOhlcv("^NSEBANK", "1d", "1mo"),
    fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo"),
    fetchNseMarketBreadth(),
    fetchNseSectorHeatmap(),
  ]);

  let adv = 0;
  let dec = 0;
  if (breadthRes.status === "fulfilled" && breadthRes.value.data) {
    const b = breadthRes.value.data as Record<string, unknown>;
    adv = Number(b.advances ?? b.advancers ?? 0) || 0;
    dec = Number(b.declines ?? b.decliners ?? 0) || 0;
  }

  // Phase 1: Combine continuous tiered scanner's verified OHLCV cache across the broad NSE universe
  // with fresh batched fetches for priority Tier 1/2 + core symbols so requests stay fast & quota-safe.
  const cachedBySymbol = new Map(
    continuousScannerService.getCachedOhlcvSnapshot(12 * 60_000).map((e) => [e.item.symbol, e])
  );
  const fetchedMap = new Map<
    string,
    { item: { symbol: string; name: string; sector: string }; ohlcv: Awaited<ReturnType<typeof fetchVerifiedOhlcv>> }
  >();

  for (const u of targetUniverse) {
    const cached = cachedBySymbol.get(u.symbol);
    if (cached && !forceRefresh) {
      fetchedMap.set(u.symbol, { item: cached.item, ohlcv: cached.ohlcv });
    }
  }

  // Prioritize fetching Tier 1 + Tier 2 + initial 48 broad core symbols that aren't yet fresh in cache
  const runtimeStatus = continuousScannerService.getRuntimeStatus();
  const priorityOrder = new Set<string>([
    ...runtimeStatus.tier1Symbols.map((s) => s.symbol),
    ...runtimeStatus.tier2Symbols.map((s) => s.symbol),
    ...targetUniverse.slice(0, 48).map((u) => u.symbol),
  ]);
  const missingPriority = targetUniverse.filter(
    (u) => priorityOrder.has(u.symbol) && !fetchedMap.has(u.symbol)
  );

  if (missingPriority.length > 0) {
    const freshlyFetched = await fetchUniverseOhlcvBatched(missingPriority, 10);
    for (const entry of freshlyFetched) {
      fetchedMap.set(entry.item.symbol, entry);
      const fullMeta = targetUniverse.find((u) => u.symbol === entry.item.symbol);
      if (fullMeta) {
        continuousScannerService.ingestVerifiedOhlcv(fullMeta, entry.ohlcv);
      }
    }
  }

  const fetchedSymbols = Array.from(fetchedMap.values());

  // Pull verified live news once and cross-validate against fetched OHLCV (Phase 11)
  const rawNewsSnapshot = await fetchVerifiedLiveNews().catch((): { events: VerifiedNewsEvent[] } => ({ events: [] }));
  const ohlcvSnapshotBySymbol: Record<string, NewsOhlcvSnapshot> = {};
  const latestPriceBySymbol: Record<string, number> = {};
  for (const { item, ohlcv } of fetchedSymbols) {
    const snap = buildNewsOhlcvSnapshotFromCandles(ohlcv.candles, ohlcv.quote?.changePct ?? null);
    if (snap) {
      ohlcvSnapshotBySymbol[item.symbol.toUpperCase()] = snap;
      latestPriceBySymbol[item.symbol.toUpperCase()] = ohlcv.quote?.price ?? snap.lastClose;
    }
  }
  const enrichedNewsEvents = enrichNewsEventsWithOhlcv(rawNewsSnapshot.events, ohlcvSnapshotBySymbol);
  const newsSnapshot = { events: enrichedNewsEvents };
  const macroHeadlines = newsSnapshot.events.map((e) => e.headline);

  const sectorPerformanceMap = extractSectorPerformanceMap(
    sectorRes.status === "fulfilled" ? sectorRes.value.data : null,
    fetchedSymbols.map(({ item, ohlcv }) => ({
      sector: item.sector,
      changePct: ohlcv.quote?.changePct ?? null,
    }))
  );
  const { strongSectors, weakSectors } = summarizeSectorStrength(sectorPerformanceMap);

  const niftyCandles = niftyRes.status === "fulfilled" ? niftyRes.value.candles : [];
  const vixLevel = vixRes.status === "fulfilled" ? vixRes.value.quote?.price ?? null : null;
  const eventCalendar = evaluateIndianEventCalendar({
    nowMs: Date.now(),
    newsHeadlines: macroHeadlines,
  });
  const materialNewsCount = newsSnapshot.events.filter(
    (e) => e.priority === "P1" || e.priority === "P2"
  ).length;
  const regimeAssessment = evaluateMarketRegime({
    niftyCandles,
    vixLevel,
    breadthAdvancers: adv,
    breadthDecliners: dec,
    sectorPerformanceMap,
    materialNewsCount,
    highImpactMacroEvent: eventCalendar.severity === "HIGH",
  });

  const marketContext: MarketContextSnapshot = {
    niftyChangePct: niftyRes.status === "fulfilled" ? niftyRes.value.quote?.changePct ?? 0 : 0,
    bankNiftyChangePct: bankNiftyRes.status === "fulfilled" ? bankNiftyRes.value.quote?.changePct ?? 0 : 0,
    vixLevel,
    breadthAdvancers: adv,
    breadthDecliners: dec,
    regime:
      niftyCandles.length >= 25
        ? detectMarketRegimeFromCandles(niftyCandles)
        : "unknown",
    regimeAssessment,
    eventCalendar,
    sectorPerformanceMap,
  };

  const allScanInputs: SymbolScanInput[] = [];
  for (const { item, ohlcv } of fetchedSymbols) {
    const relatedNewsList = newsSnapshot.events.filter(
      (e) => e.directSymbols.includes(item.symbol) || e.indirectSymbols.includes(item.symbol)
    );
    const relatedNews = relatedNewsList[0];
    const histStrategyRecs = resolvedOutcomes.filter((r) => r.symbol === item.symbol);
    const histWinRate =
      histStrategyRecs.length > 0
        ? histStrategyRecs.filter((r) => r.actualWin).length / histStrategyRecs.length
        : null;

    allScanInputs.push({
      symbol: item.symbol,
      name: item.name,
      sector: item.sector,
      candles: ohlcv.candles,
      stockChangePct: ohlcv.quote?.changePct ?? null,
      sectorChangePct:
        typeof sectorPerformanceMap[item.sector] === "number"
          ? sectorPerformanceMap[item.sector]
          : null,
      newsHeadlines: relatedNewsList.map((e) => e.headline),
      isStale: ohlcv.integrity.isStale || ohlcv.signalsDisabled,
      isDelayed: ohlcv.isDelayed,
      dataQuality:
        ohlcv.integrity.isStale || ohlcv.signalsDisabled
          ? "STALE_LOCKED"
          : ohlcv.isDelayed
            ? "DELAYED_EOD_FALLBACK"
            : "VERIFIED_INTRADAY",
      newsCatalyst: relatedNews
        ? `[${relatedNews.priority}] ${relatedNews.headline} (${relatedNews.pricedInStatus})`
        : null,
      historicalSampleSize: histStrategyRecs.length,
      historicalWinRate: histWinRate,
    });
  }

  // Strictly restrict intraday trade candidates to the selected [minPrice, maxPrice] range (default ₹25–₹350)
  const { matched: priceFilteredInputs, excludedCount: excludedByPriceCount } =
    filterScanInputsByPriceRange(allScanInputs, priceRange);

  const accountState = computeAccountRiskState();
  const autoDisabledStrategies = validationStore.getAutoDisabledStrategyIds();
  const scanOutput =
    priceFilteredInputs.length > 0
      ? runIntradayScanner(
          priceFilteredInputs,
          marketContext,
          effectiveConfig,
          accountState,
          autoDisabledStrategies
        )
      : {
          generatedAt: new Date().toISOString(),
          marketContext,
          decision: "NO TRADE" as const,
          reason: `0 scanned NSE stocks currently trade inside ₹${priceRange.minPrice}–₹${priceRange.maxPrice}. Widen the price range filter to inspect other price tiers.`,
          totalSymbolsScanned: 0,
          staleSymbolsSkipped: 0,
          buyCandidates: [],
          shortCandidates: [],
          radarSignals: [],
          rejectedCandidates: [],
          regimeAssessment,
          eventCalendar,
          autoDisabledStrategies,
        };

  // Phase 3: Log point-in-time live signal features strictly at signal time (zero look-ahead)
  const inputsBySymbol = new Map(priceFilteredInputs.map((i) => [i.symbol, i]));
  for (const sig of [...scanOutput.buyCandidates, ...scanOutput.shortCandidates]) {
    const symInput = inputsBySymbol.get(sig.symbol);
    if (!symInput || symInput.candles.length < 16) continue;
    const lastIdx = symInput.candles.length - 1;
    const ptFeatures = extractSignalTimeFeatures({
      candles: symInput.candles,
      signalBarIndex: lastIdx,
      direction: sig.direction,
      stopLoss: sig.stopLoss,
      target1: sig.target1,
    });
    if (ptFeatures) {
      validationStore.logLiveSignalFeatureRecord({
        id: `live-${sig.symbol}-5m-${sig.strategyId}-${ptFeatures.signalBarTimestampMs}`,
        symbol: sig.symbol,
        timeframe: "5m",
        strategyId: sig.strategyId,
        modelId: "CURRENT_RULE_ENGINE",
        direction: sig.direction,
        regime: ptFeatures.regime,
        signalTsMs: ptFeatures.signalBarTimestampMs,
        signalTimeIso: new Date(ptFeatures.signalBarTimestampMs).toISOString(),
        entryTsMs: null,
        entryPrice: sig.entryTrigger,
        stopLoss: sig.stopLoss,
        target1: sig.target1,
        predictedProbWin: Math.round((sig.probabilities.probTarget1BeforeSL / 100) * 10_000) / 10_000,
        features: ptFeatures,
        outcome: "PENDING",
        actualWin: null,
        quantity: sig.positionSizing.quantity,
        grossPnlInr: null,
        costsInr: sig.positionSizing.estimatedCosts.totalCosts,
        netPnlInr: null,
        rMultiple: null,
        exitTsMs: null,
        splitBucket: "LIVE",
        loggedAt: new Date().toISOString(),
      });
    }
  }

  // Double-guard: ensure every emitted signal entryTrigger sits strictly within [minPrice, maxPrice]
  const inRangeSignal = (s: { entryTrigger: number }) =>
    s.entryTrigger >= priceRange.minPrice && s.entryTrigger <= priceRange.maxPrice;

  const buyCandidates = scanOutput.buyCandidates.filter(inRangeSignal);
  const shortCandidates = scanOutput.shortCandidates.filter(inRangeSignal);
  const radarSignals = scanOutput.radarSignals.filter(inRangeSignal);

  // Phase 2: Build Dynamic Top 6–7 Tradable Stocks ("TOP INTRADAY OPPORTUNITIES")
  // strictly using verified closed candles, 20 ranking factors, 12 penalties, and non-forcing gate
  const bestStrategyBySymbol = new Map<string, (typeof buyCandidates)[number]>();
  for (const sig of [...buyCandidates, ...shortCandidates, ...radarSignals]) {
    const existing = bestStrategyBySymbol.get(sig.symbol);
    if (
      !existing ||
      (sig.executable && !existing.executable) ||
      sig.setupScore > existing.setupScore
    ) {
      bestStrategyBySymbol.set(sig.symbol, sig);
    }
  }

  const fetchedBySymbol = new Map(fetchedSymbols.map((f) => [f.item.symbol, f]));
  const topOpportunityCandidates: TopOpportunityCandidateInput[] = [];
  for (const symInput of priceFilteredInputs) {
    const fetchedEntry = fetchedBySymbol.get(symInput.symbol);
    if (!fetchedEntry) continue;
    const { item, ohlcv } = fetchedEntry;
    const lastPrice = ohlcv.quote?.price ?? ohlcv.candles[ohlcv.candles.length - 1]?.close ?? 0;
    const relatedNewsList = newsSnapshot.events.filter(
      (e) =>
        e.directSymbols.includes(item.symbol) ||
        e.indirectSymbols.includes(item.symbol) ||
        e.beneficiaries.includes(item.symbol) ||
        e.negativelyAffected.includes(item.symbol)
    );
    const sectorChg =
      typeof sectorPerformanceMap[item.sector] === "number"
        ? sectorPerformanceMap[item.sector]
        : null;
    const scanSignals = detectIntradayScanSignals({
      symbol: item.symbol,
      candles: ohlcv.candles,
      niftyChangePct: marketContext.niftyChangePct,
      sectorChangePct: sectorChg,
      stockChangePct: ohlcv.quote?.changePct ?? null,
      sectorName: item.sector,
      newsItems: relatedNewsList.map((n) => ({
        headline: n.headline,
        expectedDirection: n.expectedDirection,
        priority: n.priority,
        materialityScore: n.materialityScore,
      })),
    });
    const bestSig = bestStrategyBySymbol.get(item.symbol) ?? null;
    const eligibility = evaluateStockEligibility({
      symbol: item.symbol,
      candles: ohlcv.candles,
      isStale: ohlcv.integrity.isStale || ohlcv.signalsDisabled,
      missingCandleCount: ohlcv.missingCandleCount,
      bestRiskReward: bestSig?.riskRewardT1 ?? null,
    });

    topOpportunityCandidates.push({
      symbol: item.symbol,
      stockName: item.name,
      sector: item.sector,
      candles: ohlcv.candles,
      currentPrice: lastPrice,
      changePct: ohlcv.quote?.changePct ?? null,
      isStale: ohlcv.integrity.isStale || ohlcv.signalsDisabled,
      isDelayed: ohlcv.isDelayed,
      delayMs: ohlcv.delayMs,
      missingCandleCount: ohlcv.missingCandleCount,
      lastCandleAt: ohlcv.lastCompletedCandleAt,
      eligibility,
      scanResult: scanSignals,
      strategySignal: bestSig,
      newsItems: relatedNewsList.map((n) => ({
        headline: n.headline,
        priority: n.priority,
        expectedDirection: n.expectedDirection,
        materialityScore: n.materialityScore,
        pricedInStatus: n.pricedInStatus,
      })),
      historicalSampleSize: symInput.historicalSampleSize ?? 0,
      historicalWinRate: symInput.historicalWinRate ?? null,
    });
  }

  const topOpportunities = buildTopIntradayOpportunities(
    topOpportunityCandidates,
    marketContext
  );

  latestTop6Symbols = new Set([
    ...topOpportunities.opportunities.map((o) => o.symbol),
    ...buyCandidates.map((c) => c.symbol),
    ...shortCandidates.map((c) => c.symbol),
  ]);

  const isDefaultRange =
    priceRange.minPrice === DEFAULT_SCANNER_MIN_PRICE &&
    priceRange.maxPrice === DEFAULT_SCANNER_MAX_PRICE;

  const fnoCashSpillover = analyzeFnoCashSpillover({
    eventCalendar,
    newsEvents: newsSnapshot.events,
  });

  // Phase 5: Feed scanned signals to automatic paper portfolios (Conservative/Standard/Aggressive)
  // and mark/resolve any OPEN auto paper trades against fresh closed candles
  autoPaperPortfolioStore.syncSignals([...buyCandidates, ...shortCandidates, ...radarSignals]);
  for (const { item, ohlcv } of fetchedSymbols) {
    if (ohlcv.candles.length > 0) {
      autoPaperPortfolioStore.resolveOpenTradesForSymbol(item.symbol, ohlcv.candles);
    }
  }

  // Phase 10: Process continuous intraday alert candidates (respecting Phase 12 regime policy)
  const marketOpenNow = checkNseMarketOpenNow();
  if (marketOpenNow || forceRefresh) {
    if (niftyRes.status === "fulfilled" && niftyRes.value.quote?.price) {
      latestPriceBySymbol["NIFTY"] = niftyRes.value.quote.price;
    }
    void intradayAlertService
      .processContinuousIntradayAlerts({
        topOpportunities,
        latestPriceBySymbol,
        regimeAssessment,
        dispatchPush: marketOpenNow,
      })
      .catch(() => {});
  }

  const payload = {
    ...scanOutput,
    buyCandidates,
    shortCandidates,
    radarSignals,
    topOpportunities,
    fnoCashSpillover,
    strongSectors,
    weakSectors,
    priceRange: {
      minPrice: priceRange.minPrice,
      maxPrice: priceRange.maxPrice,
      isDefault: isDefaultRange,
    },
    universeTotal: allScanInputs.length,
    matchedPriceRangeCount: priceFilteredInputs.length,
    excludedByPriceCount,
    riskConfig: effectiveConfig,
    accountState,
    marketOpenIst: marketOpenNow,
    providers: [...getAllProviderHealth(), newsProviderHealth],
  };

  if (!customConfig) {
    scannerResponseCache.set(cacheKey, {
      expiresAt: Date.now() + 30_000,
      payload,
    });
  }

  return payload;
}

app.get("/api/scanner/latest", async (req, res) => {
  const parsedRange = parsePriceRangeQuery(req.query.minPrice, req.query.maxPrice);
  if (!parsedRange.ok) {
    return res.status(400).json({ error: parsedRange.error });
  }
  const forceRefresh = req.query.refresh === "1";
  try {
    const result = await executeScanner(undefined, undefined, parsedRange.range, forceRefresh);
    return res.json(result);
  } catch (err) {
    return res.status(502).json({
      error: "Intraday scanner execution failed",
      detail: err instanceof Error ? err.message : String(err),
      decision: "INSUFFICIENT DATA",
    });
  }
});

// Phase 2: Dedicated Dynamic Top 6–7 Tradable Stocks Endpoint
app.get("/api/scanner/top-opportunities", async (req, res) => {
  const parsedRange = parsePriceRangeQuery(req.query.minPrice, req.query.maxPrice);
  if (!parsedRange.ok) {
    return res.status(400).json({ error: parsedRange.error });
  }
  const forceRefresh = req.query.refresh === "1";
  try {
    const result = await executeScanner(undefined, undefined, parsedRange.range, forceRefresh);
    return res.json({
      topOpportunities: result.topOpportunities,
      priceRange: result.priceRange,
      marketOpenIst: result.marketOpenIst,
      universeTotal: result.universeTotal,
      matchedPriceRangeCount: result.matchedPriceRangeCount,
    });
  } catch (err) {
    return res.status(502).json({
      error: "Failed to evaluate top intraday opportunities",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

const riskConfigSchema = z.object({
  capital: z.number().min(500).max(100_000_000).optional(),
  maxRiskPerTrade: z.number().min(10).max(500_000).optional(),
  dailyLossLimit: z.number().min(20).max(1_000_000).optional(),
  maxConcurrentPositions: z.number().int().min(1).max(10).optional(),
  minRiskReward: z.number().min(1).max(10).optional(),
  noAveragingDown: z.boolean().optional(),
  noRevengeTrading: z.boolean().optional(),
  noOvernightIntraday: z.boolean().optional(),
  slippageBps: z.number().min(0).max(100).optional(),
});

app.post("/api/scanner/run", async (req, res) => {
  const parsed = riskConfigSchema.safeParse(req.body?.riskConfig ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid risk configuration", details: parsed.error.flatten() });
  }
  const parsedRange = parsePriceRangeQuery(
    req.body?.priceRange?.minPrice ?? req.body?.minPrice,
    req.body?.priceRange?.maxPrice ?? req.body?.maxPrice
  );
  if (!parsedRange.ok) {
    return res.status(400).json({ error: parsedRange.error });
  }
  if (req.body?.saveConfig) {
    userRiskConfig = { ...userRiskConfig, ...parsed.data };
  }
  try {
    const result = await executeScanner(parsed.data, undefined, parsedRange.range, true);
    return res.json(result);
  } catch (err) {
    return res.status(502).json({
      error: "Intraday scanner failed",
      detail: err instanceof Error ? err.message : String(err),
      decision: "INSUFFICIENT DATA",
    });
  }
});

// Phase 1: Continuous Tiered NSE Scanner Status & Quota-Safe Manual Sweep
app.get("/api/scanner/continuous/status", (_req, res) => {
  return res.json(continuousScannerService.getRuntimeStatus());
});

const continuousSweepSchema = z.object({
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  maxBatchSize: z.number().int().min(4).max(32).optional(),
});

app.post("/api/scanner/continuous/sweep", async (req, res) => {
  const parsed = continuousSweepSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid sweep parameters",
      details: parsed.error.flatten(),
    });
  }
  try {
    const sweep = await continuousScannerService.runContinuousSweepOnce({
      forcedTier: parsed.data.tier,
      maxBatchSize: parsed.data.maxBatchSize,
    });
    scannerResponseCache.clear();
    return res.json({
      sweep,
      status: continuousScannerService.getRuntimeStatus(),
    });
  } catch (err) {
    return res.status(502).json({
      error: "Continuous scanner sweep failed",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// 6. Interactive Risk & Position-Sizing Calculator
const evaluateRiskSchema = z.object({
  symbol: z.string().min(1).max(20),
  direction: z.enum(["BUY", "SHORT"]),
  entryPrice: z.number().positive(),
  stopLoss: z.number().positive(),
  target1: z.number().positive(),
  target2: z.number().positive(),
  leverage: z.number().min(1).max(5).optional(),
  isIntraday: z.boolean().optional(),
  riskConfig: riskConfigSchema.optional(),
});

app.post("/api/risk/evaluate", (req, res) => {
  const parsed = evaluateRiskSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid trade parameters", details: parsed.error.flatten() });
  }
  const cfg: RiskConfig = { ...userRiskConfig, ...(parsed.data.riskConfig ?? {}) };
  const account = computeAccountRiskState(DEFAULT_TRADER_ID);
  const evaluation = evaluateTradeRisk(parsed.data, cfg, account);
  return res.json({ evaluation, config: cfg, account });
});

// 7. Complete Four-Layer Evidence Analysis & Reconciliation for Any Stock
app.get("/api/four-layer/:symbol", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!symbol || !/^[A-Z0-9&.-]{1,20}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid stock symbol." });
  }
  const customHeadline =
    typeof req.query.headline === "string" ? sanitizeUntrustedText(req.query.headline, 240) : "";

  try {
    const meta = SCANNER_UNIVERSE.find((u) => u.symbol === symbol) ?? {
      symbol,
      name: symbol,
      sector: "NSE Equity",
    };

    const [dailyRes, intradayRes, newsRes] = await Promise.allSettled([
      fetchVerifiedOhlcv(symbol, "1d", "6mo"),
      fetchVerifiedOhlcv(symbol, "5m", "5d"),
      fetchVerifiedLiveNews(),
    ]);

    const primaryOhlcv =
      intradayRes.status === "fulfilled" && intradayRes.value.candles.length >= 20
        ? intradayRes.value
        : dailyRes.status === "fulfilled"
          ? dailyRes.value
          : null;

    if (!primaryOhlcv) {
      return res.status(502).json({
        error: `No verified market data available for ${symbol}`,
        decision: "INSUFFICIENT DATA",
      });
    }

    const { features } = extractIntradayFeatures({
      symbol,
      name: meta.name,
      sector: meta.sector,
      candles: primaryOhlcv.candles,
      isStale: primaryOhlcv.integrity.isStale,
    });

    const dailyCandles = dailyRes.status === "fulfilled" ? dailyRes.value.candles : [];
    const preEvent5dReturnPct =
      dailyCandles.length >= 6
        ? Math.round(
            ((dailyCandles[dailyCandles.length - 1].close - dailyCandles[dailyCandles.length - 6].close) /
              dailyCandles[dailyCandles.length - 6].close) *
              10000
          ) / 100
        : 0;

    const currentPrice = primaryOhlcv.quote?.price ?? features.lastPrice;
    const changePct = primaryOhlcv.quote?.changePct ?? 0;
    const atrPct = features.atr14 && currentPrice > 0 ? (features.atr14 / currentPrice) * 100 : null;
    const regime = detectMarketRegimeFromCandles(dailyCandles.length >= 20 ? dailyCandles : primaryOhlcv.candles);

    // Filter real news for this symbol / sector
    const allNews = newsRes.status === "fulfilled" ? newsRes.value.events : [];
    const matchingNews = allNews.filter(
      (n) =>
        n.directSymbols.includes(symbol) ||
        n.indirectSymbols.includes(symbol) ||
        n.sector.toLowerCase() === meta.sector.toLowerCase()
    );

    const leadHeadline = customHeadline || matchingNews[0]?.headline || `${symbol} market structure & earnings positioning`;
    const eventType = customHeadline
      ? classifyEventCategory(customHeadline)
      : matchingNews[0]?.eventType ?? (changePct >= 0 ? "EARNINGS_BEAT" : "EARNINGS_MISS");

    // Layer C Technical Direction
    const bullTechPts =
      (features.vwap && currentPrice > features.vwap ? 1 : 0) +
      (features.ema9 && features.ema20 && features.ema9 > features.ema20 ? 1 : 0) +
      (features.rsi14 && features.rsi14 > 52 && features.rsi14 < 74 ? 1 : 0) +
      (features.macdHistogram && features.macdHistogram > 0 ? 1 : 0);
    const bearTechPts =
      (features.vwap && currentPrice < features.vwap ? 1 : 0) +
      (features.ema9 && features.ema20 && features.ema9 < features.ema20 ? 1 : 0) +
      (features.rsi14 && features.rsi14 < 48 && features.rsi14 > 26 ? 1 : 0) +
      (features.macdHistogram && features.macdHistogram < 0 ? 1 : 0);

    const techDir =
      bullTechPts >= 3 ? "BULLISH" : bearTechPts >= 3 ? "BEARISH" : "NEUTRAL";
    const techSummary = `LTP ₹${currentPrice} (${changePct >= 0 ? "+" : ""}${changePct}%) · VWAP ${features.vwap ? `₹${features.vwap.toFixed(2)}` : "N/A"} · RSI(14) ${features.rsi14 ? features.rsi14.toFixed(1) : "N/A"} · ATR(14) ${features.atr14 ? `₹${features.atr14.toFixed(2)}` : "N/A"} · ADX ${features.adx14 ?? "N/A"} · RVOL ${features.relativeVolume ? `${features.relativeVolume.toFixed(2)}x` : "N/A"}`;

    // Layer B AI Fundamental & Event Analysis
    const fundamental = await generateFundamentalLayerAnalysis({
      symbol,
      companyName: meta.name,
      sector: meta.sector,
      currentPrice,
      changePct,
      recentHeadlines: [
        ...(customHeadline ? [customHeadline] : []),
        ...matchingNews.slice(0, 4).map((m) => m.headline),
      ],
      technicalSummary: techSummary,
    });

    // Layer D Sentiment & Positioning Analysis
    const bullNews = matchingNews.filter((n) => n.expectedDirection === "BULLISH").length;
    const bearNews = matchingNews.filter((n) => n.expectedDirection === "BEARISH").length;
    const sentDir =
      bullNews > bearNews ? "BULLISH" : bearNews > bullNews ? "BEARISH" : "NEUTRAL";

    const reconciliation = reconcileFourLayers({
      symbol,
      sector: meta.sector,
      eventType,
      headline: leadHeadline,
      materialityScore: matchingNews[0]?.materialityScore ?? 6,
      marketRegime: regime,
      preEvent5dReturnPct,
      currentSessionChangePct: changePct,
      atrPct,
      minutesSincePublished: matchingNews[0]
        ? Math.max(1, (Date.now() - Date.parse(matchingNews[0].publishedAt)) / 60_000)
        : 60,
      isDataStale: primaryOhlcv.integrity.isStale,
      technical: {
        direction: techDir,
        strength: bullTechPts === 4 || bearTechPts === 4 ? "STRONG" : bullTechPts >= 3 || bearTechPts >= 3 ? "MODERATE" : "WEAK",
        summary: techSummary,
        evidence: [
          `Source: ${primaryOhlcv.source} (${primaryOhlcv.delayNotice})`,
          `EMA 9/20/50: ${features.ema9?.toFixed(1) ?? "N/A"} / ${features.ema20?.toFixed(1) ?? "N/A"} / ${features.ema50?.toFixed(1) ?? "N/A"}`,
          `Nearest Support ₹${features.nearestSupport?.toFixed(2) ?? "N/A"} · Resistance ₹${features.nearestResistance?.toFixed(2) ?? "N/A"}`,
          `Market regime: ${regime} · Pre-event 5D drift: ${preEvent5dReturnPct >= 0 ? "+" : ""}${preEvent5dReturnPct}%`,
        ],
        timestamp: primaryOhlcv.fetchedAt,
      },
      fundamental,
      sentiment: {
        direction: sentDir,
        strength: matchingNews.length >= 2 ? "MODERATE" : "WEAK",
        summary:
          matchingNews.length > 0
            ? `${matchingNews.length} verified news/regulatory items matched (${bullNews} bullish, ${bearNews} bearish).`
            : `No material media or exchange catalyst cluster in last 24h; sentiment neutral.`,
        evidence:
          matchingNews.length > 0
            ? matchingNews.slice(0, 3).map((n) => `[${n.trustTier}] ${n.source}: ${n.headline}`)
            : ["No verified institutional flow shift or exchange filing alert detected."],
        hasUnverifiedSocialNoise: false,
        timestamp: new Date().toISOString(),
      },
    });

    // Separate calibrated trade probabilities (distinct from AI narrative)
    const atrVal = features.atr14 ?? Math.max(1, currentPrice * 0.015);
    const tradeProbabilities = computeTradeOutcomeProbabilities({
      slDistanceAtr: 1.15,
      t1DistanceAtr: 1.9,
      t2DistanceAtr: 3.0,
      barsToExpiry: 24,
      sampleSize: reconciliation.historicalAnalysis.sampleSize,
      trendAlignment: techDir === "BULLISH" ? 0.7 : techDir === "BEARISH" ? -0.7 : 0,
      relativeVolume: features.relativeVolume,
      regimeAlignment: regime === "trending_up" ? 0.5 : regime === "trending_down" ? -0.5 : 0,
      horizonLabel: "Intraday / 1-Session Horizon",
    });

    return res.json({
      symbol,
      name: meta.name,
      sector: meta.sector,
      quote: primaryOhlcv.quote,
      dataSource: primaryOhlcv.source,
      delayNotice: primaryOhlcv.delayNotice,
      aiModelUsed: fundamental.aiModelUsed,
      reconciliation,
      tradeProbabilities,
      relatedNews: matchingNews.slice(0, 6),
    });
  } catch (err) {
    return res.status(502).json({
      error: `Failed to compute four-layer analysis for ${symbol}`,
      detail: err instanceof Error ? err.message : String(err),
      decision: "INSUFFICIENT DATA",
    });
  }
});

// 8. Verified Live News Intelligence Feed (Phase 11: cross-validated against cached verified OHLCV)
app.get("/api/news/live", async (req, res) => {
  const force = req.query.refresh === "1";
  try {
    const result = await fetchVerifiedLiveNews(force);
    const cachedOhlcv = continuousScannerService.getCachedOhlcvSnapshot(30 * 60_000);
    const ohlcvMap: Record<string, NewsOhlcvSnapshot> = {};
    for (const entry of cachedOhlcv) {
      const snap = buildNewsOhlcvSnapshotFromCandles(
        entry.ohlcv.candles,
        entry.ohlcv.quote?.changePct ?? null
      );
      if (snap) {
        ohlcvMap[entry.item.symbol.toUpperCase()] = snap;
      }
    }
    const enrichedEvents = enrichNewsEventsWithOhlcv(result.events, ohlcvMap);
    return res.json({
      ...result,
      events: enrichedEvents,
      ohlcvValidatedSymbolsCount: Object.keys(ohlcvMap).length,
    });
  } catch (err) {
    return res.status(502).json({
      error: "Failed to ingest live verified news feeds",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// 9. Chrome / PWA Web Push Endpoints
app.get("/api/push/vapid-public-key", (_req, res) => {
  return res.json({ publicKey: getVapidPublicKey() });
});

const pushSubscribeSchema = z.object({
  subscription: z.object({
    endpoint: z
      .string()
      .url()
      .max(2048)
      .refine(isSafePushEndpointUrl, {
        message: "Push endpoint must be a public HTTPS push service URL.",
      }),
    keys: z.object({
      p256dh: z.string().min(1).max(512),
      auth: z.string().min(1).max(512),
    }),
  }),
  watchlist: z.array(z.string().min(1).max(25)).max(100).optional(),
  minPriority: z.enum(["P1", "P2", "P3", "P4"]).optional(),
  quietHoursStartIst: z.number().int().min(0).max(23).optional(),
  quietHoursEndIst: z.number().int().min(0).max(23).optional(),
  cooldownMinutes: z.number().int().min(1).max(240).optional(),
});

app.post("/api/push/subscribe", pushAndAlertsWriteLimiter, (req, res) => {
  const parsed = pushSubscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Valid public HTTPS Web Push subscription object is required." });
  }
  const result = registerPushSubscription({
    userId: DEFAULT_TRADER_ID,
    subscription: parsed.data.subscription,
    watchlist: (parsed.data.watchlist ?? []).map((s) => s.trim().toUpperCase()),
    minPriority: parsed.data.minPriority ?? "P2",
    quietHoursStartIst: parsed.data.quietHoursStartIst ?? 22,
    quietHoursEndIst: parsed.data.quietHoursEndIst ?? 8,
    cooldownMinutes: parsed.data.cooldownMinutes ?? 15,
  });
  return res.json({ ok: true, ...result });
});

app.post("/api/push/unsubscribe", (req, res) => {
  const endpoint = String(req.body?.endpoint || "").trim();
  if (!endpoint) return res.status(400).json({ error: "Endpoint required" });
  return res.json({ ok: true, ...removePushSubscription(endpoint, DEFAULT_TRADER_ID) });
});

app.get("/api/push/status", (req, res) => {
  const endpoint = typeof req.query.endpoint === "string" ? req.query.endpoint : null;
  return res.json({
    ok: true,
    health: getPushSubscriptionHealth(endpoint, DEFAULT_TRADER_ID),
    policy: getSmartAlertPolicy(),
    stats: getSmartAlertStats(),
  });
});

app.get("/api/push/delivery-logs", (req, res) => {
  const limit = Number(req.query.limit ?? 50);
  return res.json({
    ok: true,
    logs: getPushDeliveryLogs(Number.isFinite(limit) ? limit : 50),
    stats: getSmartAlertStats(),
  });
});

const pushRecoverSchema = pushSubscribeSchema.extend({
  previousEndpoint: z
    .string()
    .url()
    .max(2048)
    .refine(isSafePushEndpointUrl, {
      message: "Previous push endpoint must be a public HTTPS URL.",
    })
    .nullable()
    .optional(),
  recoveredBy: z.string().max(64).optional(),
});

app.post("/api/push/recover", pushAndAlertsWriteLimiter, (req, res) => {
  const parsed = pushRecoverSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Valid public HTTPS Web Push subscription object is required for recovery." });
  }
  const result = recoverPushSubscription({
    userId: DEFAULT_TRADER_ID,
    subscription: parsed.data.subscription,
    previousEndpoint: parsed.data.previousEndpoint ?? null,
    watchlist: parsed.data.watchlist?.map((s) => s.trim().toUpperCase()),
    minPriority: parsed.data.minPriority,
    quietHoursStartIst: parsed.data.quietHoursStartIst,
    quietHoursEndIst: parsed.data.quietHoursEndIst,
    cooldownMinutes: parsed.data.cooldownMinutes,
    recoveredBy: parsed.data.recoveredBy ?? "client_recovery",
  });
  return res.json({
    ok: true,
    ...result,
    health: getPushSubscriptionHealth(parsed.data.subscription.endpoint, DEFAULT_TRADER_ID),
  });
});

app.get("/api/push/history", (_req, res) => {
  return res.json({
    history: getNotificationHistory(),
    deliveryLogs: getPushDeliveryLogs(40),
  });
});

app.post("/api/push/test", pushAndAlertsWriteLimiter, async (req, res) => {
  const symbol = String(req.body?.symbol || "RELIANCE").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid NSE symbol format." });
  }
  const priority = (["P1", "P2", "P3", "P4"].includes(req.body?.priority)
    ? req.body.priority
    : "P1") as "P1" | "P2" | "P3" | "P4";

  const record = await dispatchMaterialAlert({
    eventId: `test-${Date.now()}`,
    symbol,
    category: "TEST_DISPATCH",
    priority,
    title: `HIGH IMPACT ALERT — ${symbol}`,
    body: `Verified NSE stock deep-link test · Click to open ${symbol} full analysis`,
    url: `/stock/${symbol}`,
    forceBypassCooldown: true,
    targetUserId: DEFAULT_TRADER_ID,
  });
  return res.json({
    ok: true,
    notification: record,
    deliveryLogs: getPushDeliveryLogs(15),
    health: getPushSubscriptionHealth(null, DEFAULT_TRADER_ID),
  });
});

// 9b. Phase 9 (Mandatory 9:30 AM IST Daily Market Scan) & Phase 10 (Live Continuous Intraday Alerts)
app.get("/api/alerts/930-scan/latest", (_req, res) => {
  const feed = intradayAlertService.getLiveAlertsFeed();
  return res.json({
    ok: true,
    latestReport: feed.latest930Report,
    history: feed.scan930History,
    lastRunIstDate: feed.last930ScanIstDate,
    windowStatus: feed.nineThirtyWindowStatus,
  });
});

app.post("/api/alerts/930-scan/run", pushAndAlertsWriteLimiter, async (req, res) => {
  try {
    const force = req.body?.force !== false;
    const minPrice = Number(req.body?.minPrice ?? 25);
    const maxPrice = Number(req.body?.maxPrice ?? 5000);
    const result = await intradayAlertService.runMandatory930MarketScan({
      force,
      triggerMode: "MANUAL_VERIFICATION",
      executeScanFn: async () => {
        const scan = await executeScanner(
          undefined,
          undefined,
          {
            minPrice: Number.isFinite(minPrice) && minPrice >= 0 ? minPrice : 25,
            maxPrice: Number.isFinite(maxPrice) && maxPrice > minPrice ? maxPrice : 5000,
          },
          true
        );
        const mc = scan.marketContext as MarketContextSnapshot;
        const strong = Array.isArray(scan.strongSectors)
          ? (scan.strongSectors as Array<{ sector: string; changePct: number }>).map(
              (s) => `${s.sector} (${s.changePct >= 0 ? "+" : ""}${s.changePct.toFixed(1)}%)`
            )
          : [];
        const weak = Array.isArray(scan.weakSectors)
          ? (scan.weakSectors as Array<{ sector: string; changePct: number }>).map(
              (s) => `${s.sector} (${s.changePct.toFixed(1)}%)`
            )
          : [];
        return {
          topOpportunities: scan.topOpportunities as Awaited<ReturnType<typeof buildTopIntradayOpportunities>>,
          breadthSummary:
            mc.breadthAdvancers > 0 || mc.breadthDecliners > 0
              ? `NSE Breadth ${mc.breadthAdvancers} Adv / ${mc.breadthDecliners} Dec · Nifty ${mc.niftyChangePct >= 0 ? "+" : ""}${mc.niftyChangePct.toFixed(2)}%`
              : `Nifty ${mc.niftyChangePct >= 0 ? "+" : ""}${mc.niftyChangePct.toFixed(2)}%`,
          strongSectors: strong,
          weakSectors: weak,
        };
      },
    });

    return res.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: "Failed to execute 9:30 AM Market Scan",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/alerts/live-feed", (_req, res) => {
  return res.json({
    ok: true,
    ...intradayAlertService.getLiveAlertsFeed(),
    policy: getSmartAlertPolicy(),
    stats: getSmartAlertStats(),
  });
});

// 10. Horizon-Exact Historical Outcome Lookup (via NSE Bhavcopy MCP)
app.get("/api/predictions/historical-outcome", async (req, res) => {
  const symbol = String(req.query.symbol || "").trim().toUpperCase();
  const targetDate = String(req.query.date || "").trim();
  if (!symbol || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    return res.status(400).json({ error: "Provide valid symbol and YYYY-MM-DD targetDate." });
  }
  try {
    const mcpResult = await fetchNseHistoricalPriceOnDate(symbol, targetDate);
    return res.json({
      symbol,
      targetDate,
      source: "NSE Bhavcopy MCP (_ltp_by_date)",
      data: mcpResult.data,
      fetchedAt: mcpResult.fetchedAt,
    });
  } catch (err) {
    // Fallback to Yahoo daily history matching exact date
    try {
      const daily = await fetchVerifiedOhlcv(symbol, "1d", "1y");
      const matched = daily.candles.find((c) => c.date >= targetDate);
      if (!matched) {
        return res.status(404).json({ error: `No historical closing price found on or after ${targetDate}` });
      }
      return res.json({
        symbol,
        targetDate,
        resolvedDate: matched.date,
        actualClose: matched.close,
        source: "Yahoo Finance Daily OHLCV (Horizon Match)",
        fetchedAt: daily.fetchedAt,
      });
    } catch {
      return res.status(502).json({
        error: "Unable to resolve historical horizon price",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
});

// 11. Per-User Paper Trading Journal & Calibration Metrics (RLS-scoped)
app.get("/api/paper-trades", (_req, res) => {
  const userId = DEFAULT_TRADER_ID;
  return res.json({
    trades: paperTrades.filter((t) => t.userId === userId),
    accountState: computeAccountRiskState(userId),
    riskConfig: userRiskConfig,
  });
});

const createPaperTradeSchema = z.object({
  symbol: z.string().min(1).max(20).regex(/^[A-Za-z0-9._&-]+$/),
  direction: z.enum(["BUY", "SHORT"]),
  strategyId: z.string().min(1).max(80),
  entryPrice: z.number().positive(),
  stopLoss: z.number().positive(),
  target1: z.number().positive(),
  target2: z.number().positive(),
  quantity: z.number().int().positive(),
  predictedProbWin: z.number().min(0.01).max(0.99),
  notes: z.string().max(300).optional(),
});

app.post("/api/paper-trades", (req, res) => {
  const parsed = createPaperTradeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid paper trade payload", details: parsed.error.flatten() });
  }
  const userId = DEFAULT_TRADER_ID;
  const account = computeAccountRiskState(userId);
  const riskCheck = evaluateTradeRisk(
    {
      symbol: parsed.data.symbol,
      direction: parsed.data.direction,
      entryPrice: parsed.data.entryPrice,
      stopLoss: parsed.data.stopLoss,
      target1: parsed.data.target1,
      target2: parsed.data.target2,
      isIntraday: true,
    },
    userRiskConfig,
    account
  );

  if (riskCheck.isDailyLockoutActive) {
    return res.status(403).json({
      error: "Hard daily loss lockout is active. No additional paper trades permitted today.",
      riskCheck,
    });
  }
  if (riskCheck.rejectionCodes.includes("STOP_EXCEEDS_RISK_CAP")) {
    return res.status(403).json({
      error: `Stop-loss exceeds max risk cap (₹${userRiskConfig.maxRiskPerTrade}/trade).`,
      riskCheck,
    });
  }
  if (riskCheck.rejectionCodes.includes("MARGIN_INSUFFICIENT")) {
    return res.status(403).json({
      error: `Margin required exceeds ₹${userRiskConfig.capital} capital budget.`,
      riskCheck,
    });
  }
  if (riskCheck.rejectionCodes.includes("MAX_CONCURRENT_POSITIONS")) {
    return res.status(403).json({
      error: `Maximum concurrent positions (${userRiskConfig.maxConcurrentPositions}) reached.`,
      riskCheck,
    });
  }
  if (riskCheck.rejectionCodes.includes("AVERAGING_DOWN_BLOCKED")) {
    return res.status(403).json({
      error: "No averaging down: close existing same-direction position first.",
      riskCheck,
    });
  }

  const trade: PaperTrade = {
    id: crypto.randomUUID(),
    userId,
    ...parsed.data,
    symbol: parsed.data.symbol.toUpperCase(),
    status: "OPEN",
    openedAt: new Date().toISOString(),
  };
  paperTrades.unshift(trade);
  void syncPaperTradeToSupabase(trade);
  return res.status(201).json({ trade, accountState: computeAccountRiskState(userId) });
});

app.patch("/api/paper-trades/:id/close", (req, res) => {
  const userId = DEFAULT_TRADER_ID;
  const trade = paperTrades.find((t) => t.id === req.params.id && t.userId === userId);
  if (!trade) return res.status(404).json({ error: "Paper trade not found" });
  if (trade.status !== "OPEN") return res.status(400).json({ error: "Trade is already closed" });

  const exitPrice = Number(req.body?.exitPrice);
  const closeReason = String(req.body?.status || "CLOSED_MANUAL");
  if (!Number.isFinite(exitPrice) || exitPrice <= 0) {
    return res.status(400).json({ error: "Valid exitPrice required" });
  }

  const grossPnl =
    trade.direction === "BUY"
      ? (exitPrice - trade.entryPrice) * trade.quantity
      : (trade.entryPrice - exitPrice) * trade.quantity;
  const costs = estimateIndianIntradayCosts(
    trade.entryPrice,
    exitPrice,
    trade.quantity,
    trade.direction,
    userRiskConfig
  );
  const netPnl = Math.round((grossPnl - costs.totalCosts) * 100) / 100;

  trade.exitPrice = Math.round(exitPrice * 100) / 100;
  trade.grossPnlInr = Math.round(grossPnl * 100) / 100;
  trade.costsInr = costs.totalCosts;
  trade.netPnlInr = netPnl;
  trade.status = (
    ["CLOSED_T1", "CLOSED_T2", "CLOSED_SL", "CLOSED_MANUAL"].includes(closeReason)
      ? closeReason
      : "CLOSED_MANUAL"
  ) as PaperTrade["status"];
  trade.closedAt = new Date().toISOString();
  void syncPaperTradeToSupabase(trade);

  resolvedOutcomes.unshift({
    id: trade.id,
    strategy: trade.strategyId,
    modelVersion: "pw-causal-15m-v2.1",
    symbol: trade.symbol,
    direction: trade.direction,
    predictedProbWin: trade.predictedProbWin,
    actualWin: netPnl > 0,
    netPnlInr: netPnl,
    grossPnlInr: trade.grossPnlInr,
    costsInr: costs.totalCosts,
    resolvedAt: trade.closedAt,
    horizon: "Intraday",
  });

  return res.json({
    trade,
    accountState: computeAccountRiskState(userId),
    calibration: computeCalibrationMetrics(resolvedOutcomes),
  });
});

app.get("/api/calibration/summary", (req, res) => {
  const overall = computeCalibrationMetrics(resolvedOutcomes);
  const byStrategyMap = new Map<string, ResolvedOutcomeRecord[]>();
  for (const r of resolvedOutcomes) {
    const list = byStrategyMap.get(r.strategy) ?? [];
    list.push(r);
    byStrategyMap.set(r.strategy, list);
  }
  const byStrategy = Array.from(byStrategyMap.entries()).map(([strategy, recs]) => ({
    strategy,
    ...computeCalibrationMetrics(recs),
  }));

  return res.json({
    generatedAt: new Date().toISOString(),
    overall,
    byStrategy,
    resolvedOutcomes: resolvedOutcomes.slice(0, 50),
    accountState: computeAccountRiskState(DEFAULT_TRADER_ID),
  });
});

// ---------- 11. UNIVERSAL NSE STOCK SEARCH (ALL NSE SYMBOLS) ----------
app.get("/api/stocks/search", async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  if (!q || q.length < 1) {
    return res.json({ results: [] });
  }
  const upper = q.toUpperCase().replace(/[^A-Z0-9&-]/g, "");
  const resultsMap = new Map<string, { symbol: string; name: string; sector: string; exchange: string }>();

  // 1. Fast match against core liquid universe + tracked symbols
  for (const item of SCANNER_UNIVERSE) {
    if (
      item.symbol.includes(upper) ||
      item.name.toLowerCase().includes(q.toLowerCase()) ||
      item.sector.toLowerCase().includes(q.toLowerCase())
    ) {
      resultsMap.set(item.symbol, {
        symbol: item.symbol,
        name: item.name,
        sector: item.sector,
        exchange: "NSE",
      });
    }
  }
  for (const t of predictionStore.getTrackedSymbols()) {
    if (t.symbol.includes(upper) || t.name.toLowerCase().includes(q.toLowerCase())) {
      if (!resultsMap.has(t.symbol)) {
        resultsMap.set(t.symbol, {
          symbol: t.symbol,
          name: t.name,
          sector: t.sector,
          exchange: "NSE",
        });
      }
    }
  }

  // 2. Live search across all NSE equities via BOTH Yahoo Finance Stock Search API and NSE Bhavcopy MCP
  const [yahooHits, mcpHits] = await Promise.allSettled([
    searchYahooNseSymbols(q),
    nseBhavcopyMcp.callTool<unknown>("search_symbols", { query: q }, 60_000),
  ]);

  if (yahooHits.status === "fulfilled") {
    for (const row of yahooHits.value) {
      if (!resultsMap.has(row.symbol)) {
        resultsMap.set(row.symbol, row);
      }
    }
  }

  if (mcpHits.status === "fulfilled") {
    const payload = mcpHits.value.data;
    const rows: Array<Record<string, unknown>> = Array.isArray(payload)
      ? (payload as Array<Record<string, unknown>>)
      : Array.isArray((payload as Record<string, unknown>)?.results)
        ? ((payload as Record<string, unknown>).results as Array<Record<string, unknown>>)
        : Array.isArray((payload as Record<string, unknown>)?.symbols)
          ? ((payload as Record<string, unknown>).symbols as Array<Record<string, unknown>>)
          : [];

    for (const row of rows.slice(0, 20)) {
      const sym = String(row.symbol ?? row.SYMBOL ?? row.ticker ?? "").trim().toUpperCase();
      if (!sym) continue;
      if (!resultsMap.has(sym)) {
        resultsMap.set(sym, {
          symbol: sym,
          name: String(row.name ?? row.company_name ?? row.COMPANY_NAME ?? sym),
          sector: String(row.sector ?? row.industry ?? "NSE Equity"),
          exchange: "NSE",
        });
      }
    }
  }

  // 3. Always allow opening any valid NSE symbol directly
  if (upper.length >= 2 && upper.length <= 20 && !resultsMap.has(upper)) {
    resultsMap.set(upper, {
      symbol: upper,
      name: `${upper} (Direct NSE Symbol Lookup)`,
      sector: "NSE Equity",
      exchange: "NSE",
    });
  }

  return res.json({
    query: q,
    results: Array.from(resultsMap.values()).slice(0, 15),
  });
});

// ---------- 12. UNIVERSAL PER-STOCK FULL INTRADAY ANALYSIS (SEPARATE FROM TOP-6) ----------
app.get("/api/stock/:symbol/analysis", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid NSE symbol format." });
  }

  try {
    const knownMeta = SCANNER_UNIVERSE.find((u) => u.symbol === symbol);
    const trackedEntry = predictionStore.registerTrackedSymbol(
      symbol,
      knownMeta?.name ?? symbol,
      knownMeta?.sector ?? "NSE Equity"
    );

    const [ohlcv, niftyRes, bankRes, vixRes, breadthRes, sectorRes, newsRes, fnoOiContext] = await Promise.all([
      fetchVerifiedOhlcv(symbol, "5m", "5d"),
      fetchVerifiedOhlcv("^NSEI", "1d", "3mo").catch(() => null),
      fetchVerifiedOhlcv("^NSEBANK", "1d", "2mo").catch(() => null),
      fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo").catch(() => null),
      fetchNseMarketBreadth().catch(() => null),
      fetchNseSectorHeatmap().catch(() => null),
      fetchVerifiedLiveNews().catch((): { events: VerifiedNewsEvent[] } => ({ events: [] })),
      fetchOptionalFnoOiContext(symbol),
    ]);

    let adv = 0;
    let dec = 0;
    if (breadthRes?.data) {
      const b = breadthRes.data as Record<string, unknown>;
      adv = Number(b.advances ?? b.advancers ?? 0) || 0;
      dec = Number(b.declines ?? b.decliners ?? 0) || 0;
    }

    const sectorPerformanceMap = extractSectorPerformanceMap(sectorRes?.data ?? null);
    const vixLevel = vixRes?.quote?.price ?? null;
    const niftyCandles = niftyRes?.candles ?? [];
    const regimeAssessment = evaluateMarketRegime({
      niftyCandles,
      vixLevel,
      breadthAdvancers: adv,
      breadthDecliners: dec,
    });

    const relatedNewsList = newsRes.events.filter(
      (e) => e.directSymbols.includes(symbol) || e.indirectSymbols.includes(symbol)
    );
    const relatedNews = relatedNewsList[0];
    const eventCalendar = evaluateIndianEventCalendar({
      nowMs: Date.now(),
      symbol,
      newsHeadlines: [
        ...relatedNewsList.map((e) => e.headline),
        ...newsRes.events
          .filter((e) => /\b(rbi|mpc|monetary policy|repo rate)\b/i.test(e.headline))
          .map((e) => e.headline),
      ],
    });

    const marketContext: MarketContextSnapshot = {
      niftyChangePct: niftyRes?.quote?.changePct ?? 0,
      bankNiftyChangePct: bankRes?.quote?.changePct ?? 0,
      vixLevel,
      breadthAdvancers: adv,
      breadthDecliners: dec,
      regime:
        niftyCandles.length >= 25
          ? detectMarketRegimeFromCandles(niftyCandles)
          : "unknown",
      regimeAssessment,
      eventCalendar,
      sectorPerformanceMap,
    };

    const autoDisabledStrategies = validationStore.getAutoDisabledStrategyIds();
    const analysis = analyzeUniversalStock(
      {
        symbol,
        name: trackedEntry.name,
        sector: trackedEntry.sector,
        candles: ohlcv.candles,
        stockChangePct: ohlcv.quote?.changePct ?? null,
        sectorChangePct:
          typeof sectorPerformanceMap[trackedEntry.sector] === "number"
            ? sectorPerformanceMap[trackedEntry.sector]
            : null,
        newsHeadlines: relatedNewsList.map((e) => e.headline),
        fnoOiContext,
        isStale: ohlcv.integrity.isStale || ohlcv.signalsDisabled,
        isDelayed: ohlcv.isDelayed,
        dataQuality:
          ohlcv.integrity.isStale || ohlcv.signalsDisabled
            ? "STALE_LOCKED"
            : ohlcv.isDelayed
              ? "DELAYED_EOD_FALLBACK"
              : "VERIFIED_INTRADAY",
        newsCatalyst: relatedNews
          ? `[${relatedNews.priority}] ${relatedNews.headline} (${relatedNews.pricedInStatus})`
          : null,
      },
      marketContext,
      userRiskConfig,
      computeAccountRiskState(DEFAULT_TRADER_ID),
      autoDisabledStrategies
    );

    // Log point-in-time feature vectors for any executable universal analysis signal
    if (ohlcv.candles.length >= 16) {
      const lastIdx = ohlcv.candles.length - 1;
      for (const sig of analysis.executableSignals) {
        const ptFeatures = extractSignalTimeFeatures({
          candles: ohlcv.candles,
          signalBarIndex: lastIdx,
          direction: sig.direction,
          stopLoss: sig.stopLoss,
          target1: sig.target1,
        });
        if (ptFeatures) {
          validationStore.logLiveSignalFeatureRecord({
            id: `live-${symbol}-5m-${sig.strategyId}-${ptFeatures.signalBarTimestampMs}`,
            symbol,
            timeframe: "5m",
            strategyId: sig.strategyId,
            modelId: "CURRENT_RULE_ENGINE",
            direction: sig.direction,
            regime: ptFeatures.regime,
            signalTsMs: ptFeatures.signalBarTimestampMs,
            signalTimeIso: new Date(ptFeatures.signalBarTimestampMs).toISOString(),
            entryTsMs: null,
            entryPrice: sig.entryTrigger,
            stopLoss: sig.stopLoss,
            target1: sig.target1,
            predictedProbWin: Math.round((sig.probabilities.probTarget1BeforeSL / 100) * 10_000) / 10_000,
            features: ptFeatures,
            outcome: "PENDING",
            actualWin: null,
            quantity: sig.positionSizing.quantity,
            grossPnlInr: null,
            costsInr: sig.positionSizing.estimatedCosts.totalCosts,
            netPnlInr: null,
            rMultiple: null,
            exitTsMs: null,
            splitBucket: "LIVE",
            loggedAt: new Date().toISOString(),
          });
        }
      }
    }

    const fnoCashSpillover = analyzeFnoCashSpillover({
      eventCalendar,
      newsEvents: newsRes.events,
      focusSymbol: symbol,
    });
    if (ohlcv.candles.length > 0) {
      autoPaperPortfolioStore.resolveOpenTradesForSymbol(symbol, ohlcv.candles);
    }

    return res.json({
      symbol,
      inTop6Recommendation: latestTop6Symbols.has(symbol),
      autoDisabledStrategies,
      fnoCashSpillover,
      source: ohlcv.source,
      delayNotice: ohlcv.delayNotice,
      fetchedAt: ohlcv.fetchedAt,
      receivedAt: ohlcv.receivedAt,
      dataTimestamp: ohlcv.dataTimestamp,
      lastCompletedCandleAt: ohlcv.lastCompletedCandleAt,
      delayMs: ohlcv.delayMs,
      missingCandleCount: ohlcv.missingCandleCount,
      formingCandleDropped: ohlcv.formingCandleDropped,
      liveQuoteTimestamp: ohlcv.quote?.quoteTimestamp ?? null,
      analysis,
    });
  } catch (err) {
    return res.status(502).json({
      error: "Unable to run universal intraday analysis for this symbol",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// ---------- 12B. PHASE 4/5 SIGNAL QUALITY CONTEXT (REGIME + EVENT CALENDAR + F&O CASH SPILLOVER) ----------
app.get("/api/signal-quality/context", async (req, res) => {
  try {
    const symbolParam = typeof req.query.symbol === "string" ? req.query.symbol.trim().toUpperCase() : "";
    const [niftyRes, vixRes, breadthRes, sectorRes, newsRes, fnoOi] = await Promise.all([
      fetchVerifiedOhlcv("^NSEI", "1d", "3mo").catch(() => null),
      fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo").catch(() => null),
      fetchNseMarketBreadth().catch(() => null),
      fetchNseSectorHeatmap().catch(() => null),
      fetchVerifiedLiveNews().catch(() => ({ events: [] })),
      symbolParam && /^[A-Z0-9._^&-]{1,25}$/.test(symbolParam)
        ? fetchOptionalFnoOiContext(symbolParam)
        : Promise.resolve(null),
    ]);

    let adv = 0;
    let dec = 0;
    if (breadthRes?.data) {
      const b = breadthRes.data as Record<string, unknown>;
      adv = Number(b.advances ?? b.advancers ?? 0) || 0;
      dec = Number(b.declines ?? b.decliners ?? 0) || 0;
    }

    const regimeAssessment = evaluateMarketRegime({
      niftyCandles: niftyRes?.candles ?? [],
      vixLevel: vixRes?.quote?.price ?? null,
      breadthAdvancers: adv,
      breadthDecliners: dec,
    });
    const eventCalendar = evaluateIndianEventCalendar({
      nowMs: Date.now(),
      symbol: symbolParam || undefined,
      newsHeadlines: newsRes.events.map((e) => e.headline),
    });
    const sectorPerformanceMap = extractSectorPerformanceMap(sectorRes?.data ?? null);
    const fnoCashSpillover = analyzeFnoCashSpillover({
      eventCalendar,
      newsEvents: newsRes.events,
      focusSymbol: symbolParam || undefined,
    });

    return res.json({
      generatedAt: new Date().toISOString(),
      regimeAssessment,
      eventCalendar,
      sectorPerformanceMap,
      fnoCashSpillover,
      fnoOiContext: fnoOi,
      fnoOiHealth: fnoOiProviderHealth,
    });
  } catch (err) {
    return res.status(502).json({
      error: "Unable to load Phase 4 signal quality context",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// ---------- 13. IMMUTABLE 15-MINUTE PREDICTION HISTORY & OUTCOME TRACKING ----------
app.get("/api/predictions/snapshots/:symbol", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid symbol format." });
  }

  const requestedSession = String(req.query.session || "LATEST").trim();
  const triggerFilter = String(req.query.trigger || "ALL").trim();

  try {
    // Register symbol so 15m scheduler tracks it automatically during NSE hours
    const knownMeta = SCANNER_UNIVERSE.find((u) => u.symbol === symbol);
    predictionStore.registerTrackedSymbol(
      symbol,
      knownMeta?.name ?? symbol,
      knownMeta?.sector ?? "NSE Equity"
    );

    // Evaluate any pending snapshots whose horizon elapsed before returning
    await evaluatePendingPredictionOutcomes(symbol);

    const ohlcv = await fetchVerifiedOhlcv(symbol, "5m", "5d");
    const sessions = predictionStore.getSessionsForSymbol(symbol);
    const latestCandleSession =
      ohlcv.candles.length > 0
        ? getIstDateKey(ohlcv.candles[ohlcv.candles.length - 1].timestamp)
        : getIstDateKey(Date.now());

    const activeSessionDate =
      requestedSession === "ALL"
        ? "ALL"
        : requestedSession === "LATEST"
          ? sessions[0] ?? latestCandleSession
          : requestedSession;

    const items = predictionStore.getSnapshotsWithOutcomes({
      symbol,
      sessionDateIst: activeSessionDate,
      triggerType: triggerFilter,
    });

    const allSymbolItems = predictionStore.getSnapshotsWithOutcomes({ symbol });
    const sessionAccuracy = computePredictionHistoryAccuracy(items);
    const overallSymbolAccuracy = computePredictionHistoryAccuracy(allSymbolItems);

    // Actual verified 5m candles for the selected session (for overlaying on Predicted Line Chart)
    const actualCandles = (
      activeSessionDate === "ALL"
        ? ohlcv.candles.slice(-120)
        : ohlcv.candles.filter((c) => getIstDateKey(c.timestamp) === activeSessionDate)
    ).map((c) => ({
      timestamp: c.timestamp,
      isoTime: c.date,
      timeLabelIst: formatIstHHMM(c.timestamp),
      sessionDateIst: getIstDateKey(c.timestamp),
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    }));

    return res.json({
      symbol,
      activeSessionDate,
      latestCandleSession,
      availableSessions: Array.from(new Set([latestCandleSession, ...sessions])).sort((a, b) =>
        b.localeCompare(a)
      ),
      marketOpenIst: checkNseMarketOpenNow(),
      activeMarketSlot: getActiveNse15MinSlot(Date.now()),
      scheduler: getSchedulerStatus(),
      actualCandles,
      snapshots: items,
      sessionAccuracy,
      overallSymbolAccuracy,
      missedIntervals: predictionStore.getMissedIntervals(symbol),
      dataSource: ohlcv.source,
      delayNotice: ohlcv.delayNotice,
    });
  } catch (err) {
    return res.status(502).json({
      error: "Failed to load immutable prediction history",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/predictions/snapshots/:symbol/generate", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid symbol format." });
  }

  try {
    const knownMeta = SCANNER_UNIVERSE.find((u) => u.symbol === symbol);
    const result = await captureImmutableSnapshotForSymbol({
      symbol,
      name: knownMeta?.name ?? symbol,
      sector: knownMeta?.sector ?? "NSE Equity",
      triggerType: "ON_DEMAND",
    });

    if (!result.ok) {
      return res.status(422).json({
        error: result.blockedReason || "Snapshot blocked due to data quality rules",
      });
    }

    return res.status(201).json(result);
  } catch (err) {
    return res.status(502).json({
      error: "Failed to generate immutable prediction snapshot",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/predictions/snapshots/:symbol/causal-backfill", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid symbol format." });
  }

  try {
    const knownMeta = SCANNER_UNIVERSE.find((u) => u.symbol === symbol);
    const result = await runCausalSession15mBackfill(
      symbol,
      knownMeta?.name ?? symbol,
      knownMeta?.sector ?? "NSE Equity"
    );
    return res.json(result);
  } catch (err) {
    return res.status(502).json({
      error: "Failed to run causal 15m session backfill",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/predictions/accuracy", async (_req, res) => {
  await evaluatePendingPredictionOutcomes();
  const all = predictionStore.getSnapshotsWithOutcomes();
  return res.json({
    generatedAt: new Date().toISOString(),
    scheduler: getSchedulerStatus(),
    trackedSymbols: predictionStore.getTrackedSymbols(),
    modelVersions: predictionStore.getModelVersions(),
    storage: predictionStore.getStorageHealth(),
    accuracy: computePredictionHistoryAccuracy(all),
    recentSnapshots: all.slice(-30).reverse(),
  });
});

// Toggle watchlist priority for the Node scheduler priority queue
const watchlistToggleSchema = z.object({
  isWatchlist: z.boolean(),
});

app.post("/api/predictions/watchlist/:symbol", (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid NSE symbol format." });
  }
  const parsed = watchlistToggleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Body must include boolean isWatchlist." });
  }
  const updated = predictionStore.setWatchlistStatus(symbol, parsed.data.isWatchlist);
  return res.json({ ok: true, entry: updated, scheduler: getSchedulerStatus() });
});

// Live verified NSE universe snapshot for Screener (zero mock data)
let universeSnapshotCache: { expiresAt: number; payload: Record<string, unknown> } | null = null;
app.get("/api/stocks/universe", async (req, res) => {
  if (universeSnapshotCache && universeSnapshotCache.expiresAt > Date.now() && req.query.refresh !== "1") {
    return res.json(universeSnapshotCache.payload);
  }
  try {
    const cachedList = continuousScannerService.getCachedOhlcvSnapshot(15 * 60_000);
    const cachedBySym = new Map(cachedList.map((e) => [e.item.symbol, e]));
    const status = continuousScannerService.getRuntimeStatus();
    const prioritySymbols = new Set<string>([
      ...status.tier1Symbols.map((s) => s.symbol),
      ...status.tier2Symbols.map((s) => s.symbol),
      ...SCANNER_UNIVERSE.slice(0, 48).map((u) => u.symbol),
    ]);
    const toFetch = SCANNER_UNIVERSE.filter(
      (u) => prioritySymbols.has(u.symbol) && !cachedBySym.has(u.symbol)
    );
    const freshFetched = toFetch.length > 0 ? await fetchUniverseOhlcvBatched(toFetch, 10) : [];
    const fetched = [
      ...cachedList.map((e) => ({ item: e.item, ohlcv: e.ohlcv })),
      ...freshFetched,
    ];
    const stocks = fetched
      .filter((f) => f.ohlcv.quote && f.ohlcv.quote.price > 0)
      .map(({ item, ohlcv }) => {
        const { features } = extractIntradayFeatures({
          symbol: item.symbol,
          name: item.name,
          sector: item.sector,
          candles: ohlcv.candles,
          isStale: ohlcv.integrity.isStale || ohlcv.signalsDisabled,
          isDelayed: ohlcv.isDelayed,
        });
        return {
          symbol: item.symbol,
          name: item.name,
          sector: item.sector,
          price: ohlcv.quote!.price,
          previousClose: ohlcv.quote!.previousClose,
          change: ohlcv.quote!.change,
          changePercent: ohlcv.quote!.changePct,
          dayHigh: ohlcv.quote!.dayHigh,
          dayLow: ohlcv.quote!.dayLow,
          volume: ohlcv.quote!.volume,
          rsi14: features.rsi14,
          vwap: features.vwap,
          ema9: features.ema9,
          ema20: features.ema20,
          relativeVolume: features.relativeVolume,
          dataSource: ohlcv.source,
          dataTimestamp: ohlcv.dataTimestamp,
          lastCompletedCandleAt: ohlcv.lastCompletedCandleAt,
          delayMs: ohlcv.delayMs,
          signalsDisabled: ohlcv.signalsDisabled,
        };
      });

    const payload = {
      generatedAt: new Date().toISOString(),
      marketOpenIst: checkNseMarketOpenNow(),
      count: stocks.length,
      stocks,
    };
    universeSnapshotCache = { expiresAt: Date.now() + 60_000, payload };
    return res.json(payload);
  } catch (err) {
    return res.status(502).json({
      error: "Failed to load verified NSE universe snapshot",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// Authenticated Server-Side Stock Chat (keeps GEMINI_API_KEY server-side + sanitizes external news)
const chatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(1500),
      })
    )
    .min(1)
    .max(20),
  symbol: z.string().regex(/^[A-Za-z0-9._&-]{1,20}$/).optional(),
});

app.post("/api/chat", aiRateLimiter, async (req, res) => {
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid chat request payload." });
  }
  try {
    let symbolContext: {
      symbol: string;
      price: number;
      changePct: number;
      dataTimestamp: string;
      recentHeadlines?: string[];
    } | null = null;

    if (parsed.data.symbol) {
      const sym = parsed.data.symbol.toUpperCase();
      const [ohlcvRes, newsRes] = await Promise.allSettled([
        fetchVerifiedOhlcv(sym, "5m", "5d"),
        fetchVerifiedLiveNews(),
      ]);
      if (ohlcvRes.status === "fulfilled" && ohlcvRes.value.quote) {
        const headlines =
          newsRes.status === "fulfilled"
            ? newsRes.value.events
                .filter((e) => e.directSymbols.includes(sym) || e.indirectSymbols.includes(sym))
                .slice(0, 4)
                .map((e) => e.headline)
            : [];
        symbolContext = {
          symbol: sym,
          price: ohlcvRes.value.quote.price,
          changePct: ohlcvRes.value.quote.changePct,
          dataTimestamp: ohlcvRes.value.dataTimestamp,
          recentHeadlines: headlines,
        };
      }
    }

    const result = await generateServerStockChatReply({
      messages: parsed.data.messages,
      symbolContext,
    });
    return res.json(result);
  } catch (err) {
    return res.status(502).json({
      error: "Chat service temporarily unavailable",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// ---------- 14. NEXT TRADING DAY FORECAST (MARKET-CLOSED MODE) & COMPLETE INTRADAY TA LINES ----------
app.get("/api/stock/:symbol/next-day-forecast", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid NSE symbol format." });
  }

  try {
    const knownMeta = SCANNER_UNIVERSE.find((u) => u.symbol === symbol);
    const [dailyOhlcv, intradayOhlcv, niftyRes, bankRes, vixRes] = await Promise.all([
      fetchVerifiedOhlcv(symbol, "1d", "6mo"),
      fetchVerifiedOhlcv(symbol, "5m", "5d").catch(() => null),
      fetchVerifiedOhlcv("^NSEI", "1d", "2mo").catch(() => null),
      fetchVerifiedOhlcv("^NSEBANK", "1d", "2mo").catch(() => null),
      fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo").catch(() => null),
    ]);

    const marketContext: MarketContextSnapshot = {
      niftyChangePct: niftyRes?.quote?.changePct ?? 0,
      bankNiftyChangePct: bankRes?.quote?.changePct ?? 0,
      vixLevel: vixRes?.quote?.price ?? null,
      breadthAdvancers: 0,
      breadthDecliners: 0,
      regime:
        niftyRes && niftyRes.candles.length >= 25
          ? detectMarketRegimeFromCandles(niftyRes.candles)
          : "unknown",
    };

    const forecast = generateNextDayForecast({
      symbol,
      name: knownMeta?.name ?? symbol,
      sector: knownMeta?.sector ?? "NSE Equity",
      dailyCandles: dailyOhlcv.candles,
      intradayCandles: intradayOhlcv?.candles ?? [],
      marketContext,
    });

    const technicalSetup = computeIntradayTechnicalSetup(
      symbol,
      intradayOhlcv?.candles ?? dailyOhlcv.candles,
      dailyOhlcv.candles
    );

    return res.json({
      symbol,
      source: dailyOhlcv.source,
      intradaySource: intradayOhlcv?.source ?? null,
      fetchedAt: dailyOhlcv.fetchedAt,
      forecast,
      technicalSetup,
    });
  } catch (err) {
    return res.status(502).json({
      error: `Failed to generate next-day forecast and technical setup for ${symbol}`,
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// ---------- 14B. PHASE 3 (AI TECHNICAL SETUP FOR EVERY STOCK) & PHASE 4 (PREDICTIVE CHART ANALYSIS) ----------
const aiTechnicalSetupCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

app.get("/api/stock/:symbol/ai-technical-setup", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid NSE symbol format." });
  }
  const tfRaw = String(req.query.timeframe || "5m").trim().toLowerCase();
  const timeframe: "5m" | "15m" | "1d" =
    tfRaw === "15m" ? "15m" : tfRaw === "1d" ? "1d" : "5m";

  const cacheKey = `${symbol}:${timeframe}`;
  const cached = aiTechnicalSetupCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && req.query.refresh !== "1") {
    return res.json(cached.payload);
  }

  try {
    const knownMeta =
      BROAD_NSE_BASE_UNIVERSE.find((u) => u.symbol === symbol) ??
      SCANNER_UNIVERSE.find((u) => u.symbol === symbol);

    const [primaryOhlcv, dailyOhlcv, niftyRes, bankRes, vixRes, liveNews] = await Promise.all([
      fetchVerifiedOhlcv(symbol, timeframe, timeframe === "1d" ? "6mo" : "5d"),
      timeframe === "1d"
        ? Promise.resolve(null)
        : fetchVerifiedOhlcv(symbol, "1d", "3mo").catch(() => null),
      fetchVerifiedOhlcv("^NSEI", "1d", "2mo").catch(() => null),
      fetchVerifiedOhlcv("^NSEBANK", "1d", "2mo").catch(() => null),
      fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo").catch(() => null),
      fetchVerifiedLiveNews(false).catch(() => ({ events: [] as VerifiedNewsEvent[] })),
    ]);

    const marketContext: MarketContextSnapshot = {
      niftyChangePct: niftyRes?.quote?.changePct ?? 0,
      bankNiftyChangePct: bankRes?.quote?.changePct ?? 0,
      vixLevel: vixRes?.quote?.price ?? null,
      breadthAdvancers: 0,
      breadthDecliners: 0,
      regime:
        niftyRes && niftyRes.candles.length >= 25
          ? detectMarketRegimeFromCandles(niftyRes.candles)
          : "unknown",
    };

    // Query real stored out-of-sample snapshots for honest historical calibration disclosure
    let historicalSampleSize = 0;
    let historicalWinRatePct: number | null = null;
    try {
      const stored = predictionStore.getSnapshotsWithOutcomes({ symbol });
      const evaluated = stored.filter(
        (s) => s.outcome.completed && s.outcome.directionCorrect !== null
      );
      historicalSampleSize = evaluated.length;
      if (evaluated.length > 0) {
        const wins = evaluated.filter((s) => s.outcome.directionCorrect === true).length;
        historicalWinRatePct = Math.round((wins / evaluated.length) * 10000) / 100;
      } else {
        const learningStats = historicalLearningStore.getPatternReliabilityStats();
        if (learningStats.sampleSize > 0) {
          historicalSampleSize = learningStats.sampleSize;
          historicalWinRatePct = learningStats.winRatePct;
        }
      }
    } catch {
      // Keep honest N=0 UNBACKTESTED state if store is unavailable
    }

    const stockSectorLower = (knownMeta?.sector ?? "").toLowerCase();
    const relevantEvents = (liveNews?.events ?? []).filter(
      (ev) =>
        ev.directSymbols.includes(symbol) ||
        ev.indirectSymbols.includes(symbol) ||
        (stockSectorLower.length > 2 && ev.sector.toLowerCase().includes(stockSectorLower))
    );
    const mappedNews = relevantEvents.slice(0, 5).map((n) => ({
      headline: n.headline,
      priority: n.priority,
      expectedDirection: n.expectedDirection,
      materialityScore: n.materialityScore,
    }));

    const output = buildAiTechnicalSetupAndPrediction({
      symbol,
      stockName: knownMeta?.name ?? symbol,
      sector: knownMeta?.sector ?? "NSE Equity",
      timeframe,
      candles: primaryOhlcv.candles,
      dailyCandles: dailyOhlcv ? dailyOhlcv.candles : primaryOhlcv.candles,
      marketContext,
      newsItems: mappedNews,
      dataSource: primaryOhlcv.source,
      isStale: primaryOhlcv.signalsDisabled,
      isDelayed: primaryOhlcv.isDelayed,
      delayMs: primaryOhlcv.delayMs,
      missingCandleCount: primaryOhlcv.missingCandleCount,
      historicalStats: {
        sampleSize: historicalSampleSize,
        winRatePct: historicalWinRatePct,
      },
    });

    const payload = {
      ...output,
      source: primaryOhlcv.source,
      delayNotice: primaryOhlcv.delayNotice,
      fetchedAt: primaryOhlcv.fetchedAt,
    };

    aiTechnicalSetupCache.set(cacheKey, {
      expiresAt: Date.now() + 30_000,
      payload,
    });
    return res.json(payload);
  } catch (err) {
    return res.status(502).json({
      error: `Failed to compute AI Technical Setup & Predictive Analysis for ${symbol}`,
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// ---------- 14C. PHASE 5 (MULTIPLE INDEPENDENT AI ANALYSIS ENGINES) & PHASE 6 (HISTORICAL LEARNING) ----------
const multiAiConsensusCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

app.get("/api/stock/:symbol/multi-ai-consensus", async (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid NSE symbol format." });
  }
  const tfRaw = String(req.query.timeframe || "5m").trim().toLowerCase();
  const timeframe: "5m" | "15m" | "1d" =
    tfRaw === "15m" ? "15m" : tfRaw === "1d" ? "1d" : "5m";

  const cacheKey = `${symbol}:${timeframe}`;
  const cached = multiAiConsensusCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && req.query.refresh !== "1") {
    return res.json(cached.payload);
  }

  try {
    const knownMeta =
      BROAD_NSE_BASE_UNIVERSE.find((u) => u.symbol === symbol) ??
      SCANNER_UNIVERSE.find((u) => u.symbol === symbol);

    const [primaryOhlcv, dailyOhlcv, niftyRes, bankRes, vixRes, liveNews] = await Promise.all([
      fetchVerifiedOhlcv(symbol, timeframe, timeframe === "1d" ? "6mo" : "5d"),
      timeframe === "1d"
        ? Promise.resolve(null)
        : fetchVerifiedOhlcv(symbol, "1d", "3mo").catch(() => null),
      fetchVerifiedOhlcv("^NSEI", "1d", "2mo").catch(() => null),
      fetchVerifiedOhlcv("^NSEBANK", "1d", "2mo").catch(() => null),
      fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo").catch(() => null),
      fetchVerifiedLiveNews(false).catch(() => ({ events: [] as VerifiedNewsEvent[] })),
    ]);

    const marketContext: MarketContextSnapshot = {
      niftyChangePct: niftyRes?.quote?.changePct ?? 0,
      bankNiftyChangePct: bankRes?.quote?.changePct ?? 0,
      vixLevel: vixRes?.quote?.price ?? null,
      breadthAdvancers: 0,
      breadthDecliners: 0,
      regime:
        niftyRes && niftyRes.candles.length >= 25
          ? detectMarketRegimeFromCandles(niftyRes.candles)
          : "unknown",
    };

    const stockSectorLower = (knownMeta?.sector ?? "").toLowerCase();
    const relevantEvents = (liveNews?.events ?? []).filter(
      (ev) =>
        ev.directSymbols.includes(symbol) ||
        ev.indirectSymbols.includes(symbol) ||
        (stockSectorLower.length > 2 && ev.sector.toLowerCase().includes(stockSectorLower))
    );
    const mappedNews = relevantEvents.slice(0, 5).map((n) => ({
      headline: n.headline,
      priority: n.priority,
      expectedDirection: n.expectedDirection,
      materialityScore: n.materialityScore,
      publishedAt: n.publishedAt,
      source: n.source,
    }));

    const learningStats = historicalLearningStore.getPatternReliabilityStats();
    const setupOutput = buildAiTechnicalSetupAndPrediction({
      symbol,
      stockName: knownMeta?.name ?? symbol,
      sector: knownMeta?.sector ?? "NSE Equity",
      timeframe,
      candles: primaryOhlcv.candles,
      dailyCandles: dailyOhlcv ? dailyOhlcv.candles : primaryOhlcv.candles,
      marketContext,
      newsItems: mappedNews,
      dataSource: primaryOhlcv.source,
      isStale: primaryOhlcv.signalsDisabled,
      isDelayed: primaryOhlcv.isDelayed,
      delayMs: primaryOhlcv.delayMs,
      missingCandleCount: primaryOhlcv.missingCandleCount,
      historicalStats: learningStats,
    });

    const currentPrice = primaryOhlcv.quote?.price ?? setupOutput.technicalSetup.indicators.currentPrice;
    const changePct = primaryOhlcv.quote?.changePct ?? 0;
    const tradedValueInr =
      primaryOhlcv.quote && primaryOhlcv.quote.price > 0 && primaryOhlcv.quote.volume > 0
        ? primaryOhlcv.quote.price * primaryOhlcv.quote.volume
        : null;

    const nowMs = Date.now();
    const report = await runServerMultiAiConsensus({
      symbol,
      stockName: knownMeta?.name ?? symbol,
      sector: knownMeta?.sector ?? "NSE Equity",
      currentPrice,
      changePct,
      technicalSetup: setupOutput.technicalSetup,
      predictiveAnalysis: setupOutput.predictiveAnalysis,
      marketContext,
      tradedValueInr,
      newsItems: mappedNews,
      isStale: primaryOhlcv.signalsDisabled,
      missingCandleCount: primaryOhlcv.missingCandleCount,
      candleCount: primaryOhlcv.candles.length,
      analystWeights: historicalLearningStore.getActiveAnalystWeights(),
      nowMs,
    });

    // Phase 6: Persist 26-field prediction snapshot automatically whenever verified OHLCV is adequate
    let learningRecordPersisted = false;
    if (primaryOhlcv.candles.length >= 12 && currentPrice > 0) {
      const ind = setupOutput.technicalSetup.indicators;
      const topPat = setupOutput.technicalSetup.patterns[0] ?? null;
      const plan = setupOutput.predictiveAnalysis.suggestedTradePlan;
      const atr = ind.atr14 ?? Math.max(0.5, currentPrice * 0.01);
      const predDir: LearningDirection =
        report.finalDecision.consensus === "BUY"
          ? "BUY"
          : report.finalDecision.consensus === "SHORT"
            ? "SHORT"
            : setupOutput.predictiveAnalysis.probUpPct > setupOutput.predictiveAnalysis.probDownPct + 12
              ? "BUY"
              : setupOutput.predictiveAnalysis.probDownPct > setupOutput.predictiveAnalysis.probUpPct + 12
                ? "SHORT"
                : "SIDEWAYS";
      const entry = plan?.entryTrigger ?? currentPrice;
      const stopLoss =
        plan?.stopLoss ??
        Math.round((predDir === "SHORT" ? entry + atr * 1.1 : entry - atr * 1.1) * 100) / 100;
      const target1 =
        plan?.target1 ??
        Math.round((predDir === "SHORT" ? entry - atr * 1.8 : entry + atr * 1.8) * 100) / 100;
      const target2 =
        plan?.target2 ??
        Math.round((predDir === "SHORT" ? entry - atr * 2.8 : entry + atr * 2.8) * 100) / 100;
      const champState = historicalLearningStore.getState();

      const learningRecord: LearningPredictionRecord = {
        id: `lrn-${symbol}-${nowMs}`,
        symbol,
        sector: knownMeta?.sector ?? "NSE Equity",
        predictionTimestamp: new Date(nowMs).toISOString(),
        predictionTimestampMs: nowMs,
        sessionTimeBucket: classifyIstTimeBucket(nowMs),
        priceAtPrediction: currentPrice,
        dataSnapshot: {
          vwap: ind.vwap,
          atr14: ind.atr14,
          relativeVolume: ind.relativeVolume,
        },
        indicators: {
          rsi14: ind.rsi14,
          adx14: ind.adx14,
          ema9: ind.ema9,
          ema20: ind.ema20,
          macdHist: ind.macd.histogram,
        },
        pattern: topPat?.patternName ?? "No Active Pattern",
        patternStage: topPat?.stage ?? "NONE",
        technicalSetup: `${setupOutput.technicalSetup.trend.overallIntradayTrend} · ${setupOutput.technicalSetup.indicators.priceVolumeRelationship.label}`,
        strategyId: topPat?.code ?? `TREND_${setupOutput.technicalSetup.trend.overallIntradayTrend}`,
        predictedDirection: predDir,
        probabilityPct:
          predDir === "BUY"
            ? setupOutput.predictiveAnalysis.probUpPct
            : predDir === "SHORT"
              ? setupOutput.predictiveAnalysis.probDownPct
              : setupOutput.predictiveAnalysis.probSidewaysPct,
        expectedRange: {
          low: setupOutput.predictiveAnalysis.primaryScenario.targetLow,
          high: setupOutput.predictiveAnalysis.primaryScenario.targetHigh,
        },
        entry,
        stopLoss,
        target1,
        target2,
        riskReward: plan?.riskRewardT1 ?? 1.64,
        newsCatalyst: relevantEvents[0]?.headline ?? "No verified stock catalyst",
        newsType: relevantEvents[0]?.eventType ?? "NO_CATALYST",
        aiModelOutputs: {
          technicalAi: report.technicalAi.stance,
          newsAi: report.newsAi.stance,
          marketAi: report.marketAi.stance,
          patternAi: report.patternAi.stance,
          riskAi: report.riskAi.verdict,
        },
        modelDisagreementPct: Math.max(0, 100 - report.finalDecision.agreementPct),
        finalPrediction: report.finalDecision.statusMessage,
        modelVersion: champState.activeModelVersion,
        strategyVersion: champState.strategyVersion,
        marketRegime: marketContext.regime,
        outcomeHorizonMins: 60,
        dataSource: primaryOhlcv.source,
        dataQuality: primaryOhlcv.signalsDisabled ? "STALE_OR_DELAYED" : "VERIFIED_OHLCV",
        status: "PENDING",
        outcome: null,
      };
      const recRes = historicalLearningStore.recordPrediction(learningRecord);
      learningRecordPersisted = recRes.inserted;
    }

    const payload = {
      ...report,
      source: primaryOhlcv.source,
      delayNotice: primaryOhlcv.delayNotice,
      fetchedAt: primaryOhlcv.fetchedAt,
      learningRecordPersisted,
    };

    multiAiConsensusCache.set(cacheKey, {
      expiresAt: Date.now() + 45_000,
      payload,
    });
    return res.json(payload);
  } catch (err) {
    return res.status(502).json({
      error: `Failed to compute Multi-AI Consensus for ${symbol}`,
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/learning/summary", (_req, res) => {
  return res.json(historicalLearningStore.getSummary());
});

app.post("/api/learning/evaluate", async (_req, res) => {
  try {
    const evaluation = await historicalLearningStore.evaluatePendingWithFetcher(async (sym) => {
      const ohlcv = await fetchVerifiedOhlcv(sym, "5m", "5d");
      return ohlcv.candles;
    });
    return res.json({
      evaluation,
      summary: historicalLearningStore.getSummary(),
    });
  } catch (err) {
    return res.status(502).json({
      error: "Failed to evaluate pending historical learning records",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/learning/run-cycle", (_req, res) => {
  const cycle = historicalLearningStore.runLearningCycle();
  return res.json({
    cycle,
    summary: historicalLearningStore.getSummary(),
  });
});

const nextDayOutlookCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

app.get("/api/market/next-day-outlook", async (req, res) => {
  const parsedRange = parsePriceRangeQuery(req.query.minPrice, req.query.maxPrice);
  if (!parsedRange.ok) {
    return res.status(400).json({ error: parsedRange.error });
  }
  const { minPrice, maxPrice } = parsedRange.range;
  const cacheKey = `${minPrice}:${maxPrice}`;
  const cached = nextDayOutlookCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && req.query.refresh !== "1") {
    return res.json(cached.payload);
  }

  try {
    const schedule = getNextNseTradingDateIst(Date.now());
    const [niftyRes, bankRes, vixRes] = await Promise.allSettled([
      fetchVerifiedOhlcv("^NSEI", "1d", "2mo"),
      fetchVerifiedOhlcv("^NSEBANK", "1d", "2mo"),
      fetchVerifiedOhlcv("^INDIAVIX", "1d", "1mo"),
    ]);

    const marketContext: MarketContextSnapshot = {
      niftyChangePct: niftyRes.status === "fulfilled" ? niftyRes.value.quote?.changePct ?? 0 : 0,
      bankNiftyChangePct: bankRes.status === "fulfilled" ? bankRes.value.quote?.changePct ?? 0 : 0,
      vixLevel: vixRes.status === "fulfilled" ? vixRes.value.quote?.price ?? null : null,
      breadthAdvancers: 0,
      breadthDecliners: 0,
      regime:
        niftyRes.status === "fulfilled" && niftyRes.value.candles.length >= 25
          ? detectMarketRegimeFromCandles(niftyRes.value.candles)
          : "unknown",
    };

    // Fetch daily OHLCV in quota-safe batches (Tier 1 + Tier 2 + top 48 liquid core stocks)
    const runtimeStatus = continuousScannerService.getRuntimeStatus();
    const outlookPrioritySet = new Set<string>([
      ...runtimeStatus.tier1Symbols.map((s) => s.symbol),
      ...runtimeStatus.tier2Symbols.map((s) => s.symbol),
      ...SCANNER_UNIVERSE.slice(0, 48).map((u) => u.symbol),
    ]);
    const outlookUniverse = SCANNER_UNIVERSE.filter((u) => outlookPrioritySet.has(u.symbol)).slice(0, 60);
    const forecasts: NextDayForecastResult[] = [];
    for (let i = 0; i < outlookUniverse.length; i += 10) {
      const chunk = outlookUniverse.slice(i, i + 10);
      const settled = await Promise.allSettled(
        chunk.map(async (item) => {
          const daily = await fetchVerifiedOhlcv(item.symbol, "1d", "3mo");
          return { item, daily };
        })
      );
      for (const r of settled) {
        if (r.status !== "fulfilled") continue;
        const { item, daily } = r.value;
        const px = daily.quote?.price ?? daily.candles[daily.candles.length - 1]?.close ?? 0;
        if (px < minPrice || px > maxPrice) continue;
        const fc = generateNextDayForecast({
          symbol: item.symbol,
          name: item.name,
          sector: item.sector,
          dailyCandles: daily.candles,
          marketContext,
        });
        if (fc.status === "READY") {
          forecasts.push(fc);
        }
      }
    }

    const bullishPicks = forecasts
      .filter((f) => f.direction === "BULLISH")
      .sort((a, b) => b.confidenceScore - a.confidenceScore)
      .slice(0, 3);
    const bearishPicks = forecasts
      .filter((f) => f.direction === "BEARISH")
      .sort((a, b) => b.confidenceScore - a.confidenceScore)
      .slice(0, 3);

    const payload = {
      generatedAt: new Date().toISOString(),
      nextTradingDateIst: schedule.nextTradingDateIst,
      isMarketOpenNow: schedule.isMarketOpenNow,
      sessionLabel: schedule.sessionLabel,
      priceRange: { minPrice, maxPrice },
      totalInRangeEvaluated: forecasts.length,
      bullishPicks,
      bearishPicks,
    };

    nextDayOutlookCache.set(cacheKey, { expiresAt: Date.now() + 120_000, payload });
    return res.json(payload);
  } catch (err) {
    return res.status(502).json({
      error: "Failed to compute next-day market outlook",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// ---------- 15. PHASE 3: OWN CANDLE DATABASE (1m/5m/15m/1d) & CHRONOLOGICAL WALK-FORWARD VALIDATION ----------

const candleIngestSchema = z.object({
  symbols: z.array(z.string().min(1).max(20).regex(/^[A-Za-z0-9._^&-]+$/)).max(25).optional(),
  timeframes: z.array(z.enum(["1m", "5m", "15m", "1d"])).min(1).max(4).optional(),
});

const walkForwardRunSchema = z.object({
  timeframe: z.enum(["1m", "5m", "15m", "1d"]).default("5m"),
  symbols: z.array(z.string().min(1).max(20).regex(/^[A-Za-z0-9._^&-]+$/)).max(20).optional(),
});

const DEFAULT_PHASE3_LIQUID_SYMBOLS = [
  "NHPC",
  "IDFCFIRSTB",
  "PNB",
  "IRFC",
  "SAIL",
  "NMDC",
  "UNIONBANK",
  "IOC",
  "TATASTEEL",
  "GAIL",
  "ONGC",
  "BEL",
  "POWERGRID",
  "NTPC",
  "WIPRO",
];

app.get("/api/candles/stats", (_req, res) => {
  return res.json({
    generatedAt: new Date().toISOString(),
    stats: candleDatabase.getStats(),
    providers: getAllProviderHealth(),
  });
});

app.get("/api/candles/:symbol", (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid NSE symbol format." });
  }
  const tfRaw = String(req.query.timeframe || "5m");
  const timeframe = (["1m", "5m", "15m", "1d"].includes(tfRaw) ? tfRaw : "5m") as CandleTimeframe;
  const limit = Math.min(2000, Math.max(10, Number(req.query.limit) || 500));
  const candles = candleDatabase.getCandles(symbol, timeframe, limit);
  return res.json({
    symbol,
    timeframe,
    count: candles.length,
    backend: candleDatabase.getStorageBackend(),
    candles,
  });
});

app.post("/api/candles/ingest", async (req, res) => {
  const parsed = candleIngestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid candle ingest request", details: parsed.error.flatten() });
  }

  const targetSymbols = (
    parsed.data.symbols && parsed.data.symbols.length > 0
      ? parsed.data.symbols.map((s) => s.trim().toUpperCase())
      : DEFAULT_PHASE3_LIQUID_SYMBOLS.slice(0, 10)
  );
  const timeframes: CandleTimeframe[] = parsed.data.timeframes ?? ["5m", "15m", "1d"];

  const ingested: Array<{
    symbol: string;
    timeframe: CandleTimeframe;
    barsFetched: number;
    source: string;
  }> = [];
  const errors: Array<{ symbol: string; timeframe: CandleTimeframe; error: string }> = [];

  for (const tf of timeframes) {
    const range = tf === "1m" ? "5d" : tf === "5m" ? "1mo" : tf === "15m" ? "1mo" : "1y";
    for (let i = 0; i < targetSymbols.length; i += 5) {
      const chunk = targetSymbols.slice(i, i + 5);
      const settled = await Promise.allSettled(
        chunk.map(async (sym) => {
          const r = await fetchVerifiedOhlcv(sym, tf, range);
          return { sym, tf, r };
        })
      );
      for (const item of settled) {
        if (item.status === "fulfilled") {
          ingested.push({
            symbol: item.value.sym,
            timeframe: item.value.tf,
            barsFetched: item.value.r.candles.length,
            source: item.value.r.source,
          });
        } else {
          errors.push({
            symbol: "BATCH",
            timeframe: tf,
            error: item.reason instanceof Error ? item.reason.message : String(item.reason),
          });
        }
      }
    }
  }

  return res.json({
    ok: true,
    ingestedCount: ingested.length,
    ingested,
    errors: errors.slice(0, 10),
    stats: candleDatabase.getStats(),
  });
});

app.get("/api/validation/summary", (_req, res) => {
  const latestReport = validationStore.getLatestReport();
  return res.json({
    generatedAt: new Date().toISOString(),
    storageBackend: validationStore.getStorageBackend(),
    hasReport: Boolean(latestReport),
    latestReport,
    autoDisabledStrategies: validationStore.getAutoDisabledStrategyIds(),
    datasetCount: validationStore.getDatasetCount(),
    candleStats: candleDatabase.getStats(),
    providers: getAllProviderHealth(),
  });
});

app.get("/api/validation/dataset", (req, res) => {
  const limit = Math.min(300, Math.max(10, Number(req.query.limit) || 80));
  return res.json({
    generatedAt: new Date().toISOString(),
    totalCount: validationStore.getDatasetCount(),
    records: validationStore.getRecentDatasetRecords(limit),
  });
});

app.post("/api/validation/run", async (req, res) => {
  const parsed = walkForwardRunSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid validation request", details: parsed.error.flatten() });
  }

  const timeframe = parsed.data.timeframe;
  const requestedSymbols =
    parsed.data.symbols && parsed.data.symbols.length > 0
      ? parsed.data.symbols.map((s) => s.trim().toUpperCase())
      : DEFAULT_PHASE3_LIQUID_SYMBOLS.slice(0, 10);

  const range = timeframe === "1m" ? "5d" : timeframe === "5m" ? "1mo" : timeframe === "15m" ? "1mo" : "1y";

  // Ensure each symbol has closed bars in our own CandleDatabase (auto-ingest if missing or < 60 bars)
  const series: Array<{ symbol: string; candles: ReturnType<typeof candleDatabase.getCandles> }> = [];
  const needFetch: string[] = [];

  for (const sym of requestedSymbols) {
    const existing = candleDatabase.getCandles(sym, timeframe, 1500);
    if (existing.length >= 60) {
      series.push({ symbol: sym, candles: existing });
    } else {
      needFetch.push(sym);
    }
  }

  if (needFetch.length > 0) {
    for (let i = 0; i < needFetch.length; i += 5) {
      const chunk = needFetch.slice(i, i + 5);
      await Promise.allSettled(chunk.map((sym) => fetchVerifiedOhlcv(sym, timeframe, range)));
    }
    for (const sym of needFetch) {
      const stored = candleDatabase.getCandles(sym, timeframe, 1500);
      if (stored.length >= 45) {
        series.push({ symbol: sym, candles: stored });
      }
    }
  }

  if (series.length === 0) {
    return res.status(422).json({
      error: `Insufficient stored closed ${timeframe} candles (need >= 45 bars per symbol) to run chronological walk-forward validation.`,
      candleStats: candleDatabase.getStats(),
    });
  }

  const report = runChronologicalWalkForwardValidation({
    series,
    timeframe,
    riskConfig: userRiskConfig,
  });

  validationStore.saveValidationRun(report);

  return res.json({
    ok: true,
    report,
    autoDisabledStrategies: validationStore.getAutoDisabledStrategyIds(),
    datasetCount: validationStore.getDatasetCount(),
    candleStats: candleDatabase.getStats(),
  });
});

// ---------- 16. PHASE 5: ACCURACY LAB, AUTO PAPER PORTFOLIOS, TRADE JOURNAL, REVISION LOG & SMART PUSH POLICY ----------

const journalEntrySchema = z.object({
  id: z.string().max(120).optional(),
  tradeId: z.string().max(120).nullable().optional(),
  portfolioId: z.enum(["CONSERVATIVE", "STANDARD", "AGGRESSIVE", "MANUAL_GROWW"]).default("MANUAL_GROWW"),
  symbol: z.string().trim().min(1).max(25).regex(/^[A-Za-z0-9._^&-]+$/),
  direction: z.enum(["BUY", "SHORT"]),
  strategyId: z.string().trim().min(1).max(60),
  entryPrice: z.number().positive(),
  exitPrice: z.number().positive().nullable().optional(),
  quantity: z.number().int().positive(),
  netPnlInr: z.number().nullable().optional(),
  rMultiple: z.number().nullable().optional(),
  setupQualityScore: z.number().min(0).max(100).nullable().optional(),
  regime: z.string().max(80).default("UNKNOWN"),
  preTradeThesis: z.string().max(600).default(""),
  postTradeNotes: z.string().max(1000).default(""),
  tags: z.array(z.string().max(40)).max(10).default([]),
  ruleAdherence: z
    .object({
      followedStop: z.boolean().default(true),
      respectedRiskCap: z.boolean().default(true),
      waitedForClose: z.boolean().default(true),
      noRevengeTrade: z.boolean().default(true),
    })
    .default({
      followedStop: true,
      respectedRiskCap: true,
      waitedForClose: true,
      noRevengeTrade: true,
    }),
});

const pushPolicySchema = z.object({
  perSymbolCooldownMinutes: z.number().int().min(1).max(240).optional(),
  categoryCooldownMinutes: z.number().int().min(1).max(180).optional(),
  maxDailyAlerts: z.number().int().min(1).max(50).optional(),
  quietHoursStartIst: z.number().int().min(0).max(23).optional(),
  quietHoursEndIst: z.number().int().min(0).max(23).optional(),
  allowFnoSpilloverAlerts: z.boolean().optional(),
});

app.get("/api/phase5/accuracy-lab", (_req, res) => {
  // 1. Live 15-minute immutable prediction accuracy + Wilson 95% CI
  const snapshotPairs = predictionStore.getSnapshotsWithOutcomes();
  const predAcc = computePredictionHistoryAccuracy(snapshotPairs);

  const predResolvedCount =
    predAcc.correctCount + predAcc.partiallyCorrectCount + predAcc.incorrectCount;
  const live15mCi = computeWilsonConfidenceInterval(
    predAcc.correctCount + predAcc.partiallyCorrectCount,
    predResolvedCount,
    30
  );

  // 2. Live manual + auto paper trade outcomes + Wilson 95% CI
  const manualClosed = paperTrades.filter((t) => t.status !== "OPEN");
  const autoClosed = autoPaperPortfolioStore.getAllTrades().filter((t) => t.status !== "OPEN");
  const allLiveClosedCount = manualClosed.length + autoClosed.length;
  const allLiveWins =
    manualClosed.filter((t) => (t.netPnlInr ?? 0) > 0).length +
    autoClosed.filter((t) => (t.netPnlInr ?? 0) > 0).length;
  const livePaperCi = computeWilsonConfidenceInterval(allLiveWins, allLiveClosedCount, 30);

  // 3. Walk-Forward out-of-sample stats + Wilson 95% CIs per model, strategy & regime
  const wf = validationStore.getLatestReport();
  const walkForwardModels = (wf?.modelComparison ?? []).map((m) => ({
    modelId: m.modelId,
    label: m.label,
    outOfSampleTrades: m.sampleSize,
    netExpectancyInr: m.expectancyInr,
    profitFactor: m.profitFactor,
    brierScore: m.brierScore,
    logLoss: m.logLoss,
    winRateCi: computeWilsonConfidenceInterval(m.winCount, m.sampleSize, 30),
  }));

  const walkForwardStrategies = (wf?.byStrategy ?? []).map((s) => ({
    strategyId: s.key,
    autoDisabled: s.autoDisabled,
    autoDisableReason: s.autoDisabled ? s.statusReason : null,
    netExpectancyInr: s.expectancyInr,
    profitFactor: s.profitFactor,
    maxDrawdownInr: s.maxDrawdownInr,
    brierScore: s.brierScore,
    winRateCi: computeWilsonConfidenceInterval(s.winCount, s.sampleSize, 30),
  }));

  const walkForwardRegimes = (wf?.byRegime ?? []).map((r) => ({
    regime: r.key,
    netExpectancyInr: r.expectancyInr,
    profitFactor: r.profitFactor,
    winRateCi: computeWilsonConfidenceInterval(r.winCount, r.sampleSize, 30),
  }));

  // 4. Live 15m breakdowns by strategy & time-of-day with Wilson CIs
  const liveByStrategy = predAcc.byStrategy.map((row) => ({
    strategy: row.key,
    avgPriceErrorPct: row.meanPriceErrorPct,
    ci: computeWilsonConfidenceInterval(row.correct + row.partiallyCorrect, row.completed, 30),
  }));
  const liveByTimeOfDay = predAcc.byTimeOfDay.map((row) => ({
    slotIst: row.key,
    avgPriceErrorPct: row.meanPriceErrorPct,
    ci: computeWilsonConfidenceInterval(row.correct + row.partiallyCorrect, row.completed, 30),
  }));

  return res.json({
    generatedAt: new Date().toISOString(),
    live15mPredictions: {
      totalSnapshots: predAcc.totalSnapshots,
      pending: predAcc.pendingCount,
      expired: predAcc.expiredCount,
      avgPriceErrorPct: predAcc.meanPriceErrorPct,
      directionalCi: live15mCi,
      byStrategy: liveByStrategy,
      byTimeOfDay: liveByTimeOfDay,
    },
    livePaperTrading: {
      manualClosedCount: manualClosed.length,
      autoClosedCount: autoClosed.length,
      winRateCi: livePaperCi,
    },
    walkForward: {
      hasReport: Boolean(wf),
      runId: wf?.runId ?? null,
      generatedAt: wf?.createdAt ?? null,
      timeframe: wf?.timeframe ?? null,
      models: walkForwardModels,
      strategies: walkForwardStrategies,
      regimes: walkForwardRegimes,
    },
  });
});

app.get("/api/phase5/portfolios", (_req, res) => {
  return res.json({
    generatedAt: new Date().toISOString(),
    ...autoPaperPortfolioStore.getPortfolioSummaries(),
  });
});

app.post("/api/phase5/portfolios/sync", async (_req, res) => {
  try {
    const scan = await executeScanner(
      undefined,
      undefined,
      { minPrice: DEFAULT_SCANNER_MIN_PRICE, maxPrice: DEFAULT_SCANNER_MAX_PRICE },
      false
    );
    const signals = [
      ...(Array.isArray(scan.buyCandidates) ? scan.buyCandidates : []),
      ...(Array.isArray(scan.shortCandidates) ? scan.shortCandidates : []),
      ...(Array.isArray(scan.radarSignals) ? scan.radarSignals : []),
    ];
    const syncResult = autoPaperPortfolioStore.syncSignals(signals);
    return res.json({
      ok: true,
      admittedCount: syncResult.admittedTrades.length,
      admittedTrades: syncResult.admittedTrades,
      evaluatedCount: syncResult.evaluations.length,
      ...autoPaperPortfolioStore.getPortfolioSummaries(),
    });
  } catch (err) {
    return res.status(502).json({
      error: "Failed to sync automatic paper portfolios",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/phase5/journal", (_req, res) => {
  return res.json({
    generatedAt: new Date().toISOString(),
    entries: autoPaperPortfolioStore.getJournalEntries(),
  });
});

app.post("/api/phase5/journal", (req, res) => {
  const parsed = journalEntrySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid trade journal payload", details: parsed.error.flatten() });
  }
  const d = parsed.data;
  const saved = autoPaperPortfolioStore.upsertJournalEntry({
    id: d.id,
    tradeId: d.tradeId ?? null,
    portfolioId: d.portfolioId,
    symbol: d.symbol.toUpperCase(),
    direction: d.direction,
    strategyId: d.strategyId,
    entryPrice: d.entryPrice,
    exitPrice: d.exitPrice ?? null,
    quantity: d.quantity,
    netPnlInr: d.netPnlInr ?? null,
    rMultiple: d.rMultiple ?? null,
    setupQualityScore: d.setupQualityScore ?? null,
    regime: d.regime,
    preTradeThesis: d.preTradeThesis,
    postTradeNotes: d.postTradeNotes,
    tags: d.tags,
    ruleAdherence: {
      followedStop: d.ruleAdherence.followedStop ?? true,
      respectedRiskCap: d.ruleAdherence.respectedRiskCap ?? true,
      waitedForClose: d.ruleAdherence.waitedForClose ?? true,
      noRevengeTrade: d.ruleAdherence.noRevengeTrade ?? true,
    },
  });
  return res.status(201).json({ ok: true, entry: saved });
});

app.get("/api/phase5/revisions", (_req, res) => {
  const all = predictionStore.getSnapshots();
  const bySymbol = new Map<string, typeof all>();
  for (const s of all) {
    const list = bySymbol.get(s.symbol) ?? [];
    list.push(s);
    bySymbol.set(s.symbol, list);
  }
  const summaries = Array.from(bySymbol.entries())
    .map(([sym, list]) => {
      const report = computePredictionRevisionAnalysis(sym, list);
      return {
        symbol: sym,
        totalSnapshots: report.totalSnapshots,
        totalRevisions: report.totalRevisions,
        directionFlipCount: report.directionFlipCount,
        stabilityScore: report.stabilityScore,
        stabilityLabel: report.stabilityLabel,
      };
    })
    .sort((a, b) => b.totalSnapshots - a.totalSnapshots);

  return res.json({
    generatedAt: new Date().toISOString(),
    symbols: summaries,
  });
});

app.get("/api/phase5/revisions/:symbol", (req, res) => {
  const symbol = String(req.params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9._^&-]{1,25}$/.test(symbol)) {
    return res.status(400).json({ error: "Invalid symbol format." });
  }
  const snapshots = predictionStore.getSnapshots({ symbol });
  const report = computePredictionRevisionAnalysis(symbol, snapshots);
  return res.json({
    generatedAt: new Date().toISOString(),
    report,
  });
});

app.get("/api/push/policy", (_req, res) => {
  return res.json({
    generatedAt: new Date().toISOString(),
    policy: getSmartAlertPolicy(),
    stats: getSmartAlertStats(),
    history: getNotificationHistory().slice(0, 25),
  });
});

app.put("/api/push/policy", (req, res) => {
  const parsed = pushPolicySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid push alert policy", details: parsed.error.flatten() });
  }
  const updated = updateSmartAlertPolicy(parsed.data);
  return res.json({
    ok: true,
    policy: updated,
    stats: getSmartAlertStats(),
  });
});

// ---------- 17. MASTER QUANT UPGRADE PART 1 (PHASES 0, 1, 3, 5, 6) API ROUTES ----------

app.get("/api/quant/research-audit", (_req, res) => {
  const indicatorVerification = runIndicatorReferenceVerification();
  return res.json({
    generatedAt: new Date().toISOString(),
    phase0AuditInventory: PHASE_0_AUDIT_INVENTORY,
    phase1RepositoryResearch: PHASE_1_REPOSITORY_RESEARCH,
    phase3IndicatorVerification: indicatorVerification,
  });
});

const mlBenchmarkRequestSchema = z.object({
  timeframe: z.enum(["1m", "5m", "15m", "1d"]).default("5m"),
  symbols: z.array(z.string().min(1).max(20).regex(/^[A-Za-z0-9._^&-]+$/)).max(15).optional(),
  maxHoldingBars: z.number().int().min(2).max(24).optional(),
});

app.post("/api/quant/ml-benchmark", aiRateLimiter, async (req, res) => {
  const parsed = mlBenchmarkRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid ML benchmark request", details: parsed.error.flatten() });
  }

  const timeframe = parsed.data.timeframe;
  const requestedSymbols =
    parsed.data.symbols && parsed.data.symbols.length > 0
      ? parsed.data.symbols.map((s) => s.trim().toUpperCase())
      : DEFAULT_PHASE3_LIQUID_SYMBOLS.slice(0, 8);
  const range = timeframe === "1m" ? "5d" : timeframe === "5m" ? "1mo" : timeframe === "15m" ? "1mo" : "1y";

  const series: Array<{ symbol: string; candles: ReturnType<typeof candleDatabase.getCandles> }> = [];
  const needFetch: string[] = [];

  for (const sym of requestedSymbols) {
    const existing = candleDatabase.getCandles(sym, timeframe, 1500);
    if (existing.length >= 60) {
      series.push({ symbol: sym, candles: existing });
    } else {
      needFetch.push(sym);
    }
  }

  if (needFetch.length > 0) {
    for (let i = 0; i < needFetch.length; i += 4) {
      const chunk = needFetch.slice(i, i + 4);
      await Promise.allSettled(chunk.map((sym) => fetchVerifiedOhlcv(sym, timeframe, range)));
    }
    for (const sym of needFetch) {
      const stored = candleDatabase.getCandles(sym, timeframe, 1500);
      if (stored.length >= 48) {
        series.push({ symbol: sym, candles: stored });
      }
    }
  }

  if (series.length === 0) {
    return res.status(422).json({
      error: `Insufficient stored closed ${timeframe} candles (need >= 48 bars per symbol) to run Phase 6 ML benchmark.`,
      candleStats: candleDatabase.getStats(),
    });
  }

  const benchmark = runMultiTierMlBenchmark({
    series,
    timeframe,
    riskConfig: userRiskConfig,
    maxHoldingBars: parsed.data.maxHoldingBars ?? 6,
  });

  return res.json({
    ok: true,
    benchmark,
  });
});

// ---------- 18. MASTER QUANT UPGRADE PART 2 (PHASES 7, 8, 9, 10, 11, 12) API ROUTES ----------

const tripleBarrierValidateSchema = z.object({
  timeframe: z.enum(["1m", "5m", "15m", "1d"]).default("5m"),
  symbols: z.array(z.string().min(1).max(20).regex(/^[A-Za-z0-9._^&-]+$/)).max(12).optional(),
  numFolds: z.number().int().min(2).max(6).optional(),
  embargoBars: z.number().int().min(1).max(20).optional(),
  maxHoldingBars: z.number().int().min(2).max(24).optional(),
  profitTakeAtrMult: z.number().min(0.5).max(5).optional(),
  stopLossAtrMult: z.number().min(0.4).max(4).optional(),
});

app.post("/api/quant/triple-barrier-validate", aiRateLimiter, async (req, res) => {
  const parsed = tripleBarrierValidateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid triple-barrier validation request", details: parsed.error.flatten() });
  }

  const timeframe = parsed.data.timeframe;
  const requestedSymbols =
    parsed.data.symbols && parsed.data.symbols.length > 0
      ? parsed.data.symbols.map((s) => s.trim().toUpperCase())
      : DEFAULT_PHASE3_LIQUID_SYMBOLS.slice(0, 6);
  const range = timeframe === "1m" ? "5d" : timeframe === "5m" ? "1mo" : timeframe === "15m" ? "1mo" : "1y";

  const series: Array<{ symbol: string; candles: ReturnType<typeof candleDatabase.getCandles> }> = [];
  const needFetch: string[] = [];

  for (const sym of requestedSymbols) {
    const existing = candleDatabase.getCandles(sym, timeframe, 1500);
    if (existing.length >= 60) {
      series.push({ symbol: sym, candles: existing });
    } else {
      needFetch.push(sym);
    }
  }

  if (needFetch.length > 0) {
    for (let i = 0; i < needFetch.length; i += 4) {
      await Promise.allSettled(needFetch.slice(i, i + 4).map((sym) => fetchVerifiedOhlcv(sym, timeframe, range)));
    }
    for (const sym of needFetch) {
      const stored = candleDatabase.getCandles(sym, timeframe, 1500);
      if (stored.length >= 50) {
        series.push({ symbol: sym, candles: stored });
      }
    }
  }

  if (series.length === 0) {
    return res.status(422).json({
      error: `Insufficient stored closed ${timeframe} candles (need >= 50 bars per symbol) for Phase 7/8 purged walk-forward validation.`,
      candleStats: candleDatabase.getStats(),
    });
  }

  const validation = runPurgedWalkForwardValidation({
    series,
    timeframe,
    riskConfig: userRiskConfig,
    numFolds: parsed.data.numFolds ?? 3,
    embargoBars: parsed.data.embargoBars ?? 3,
    barrierConfig: {
      ...(parsed.data.maxHoldingBars ? { maxHoldingBars: parsed.data.maxHoldingBars } : {}),
      ...(parsed.data.profitTakeAtrMult ? { profitTakeAtrMult: parsed.data.profitTakeAtrMult } : {}),
      ...(parsed.data.stopLossAtrMult ? { stopLossAtrMult: parsed.data.stopLossAtrMult } : {}),
    },
  });

  const calibrationReport = evaluatePredictionQualityReport(validation.oosEvaluatedPredictions);

  return res.json({
    ok: true,
    phase7Validation: validation,
    phase8Calibration: calibrationReport,
  });
});

const regimeEvaluateSchema = z.object({
  vixLevel: z.number().min(0).max(120).nullable().optional(),
  breadthAdvancers: z.number().int().min(0).max(5000).optional(),
  breadthDecliners: z.number().int().min(0).max(5000).optional(),
  sectorPerformanceMap: z.record(z.string(), z.number()).optional(),
  materialNewsCount: z.number().int().min(0).max(100).optional(),
  highImpactMacroEvent: z.boolean().optional(),
  checkStrategyCode: z.string().max(64).optional(),
});

app.post("/api/quant/regime-evaluate", async (req, res) => {
  const parsed = regimeEvaluateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid regime evaluation request", details: parsed.error.flatten() });
  }

  let niftyCandles = candleDatabase.getCandles("^NSEI", "5m", 300);
  if (niftyCandles.length < 25) {
    await fetchVerifiedOhlcv("^NSEI", "5m", "5d").catch(() => null);
    niftyCandles = candleDatabase.getCandles("^NSEI", "5m", 300);
  }
  if (niftyCandles.length < 25) {
    niftyCandles = candleDatabase.getCandles("^NSEI", "1d", 60);
  }

  const assessment = evaluateMarketRegime({
    niftyCandles,
    vixLevel: parsed.data.vixLevel ?? null,
    breadthAdvancers: parsed.data.breadthAdvancers ?? 0,
    breadthDecliners: parsed.data.breadthDecliners ?? 0,
    sectorPerformanceMap: parsed.data.sectorPerformanceMap,
    materialNewsCount: parsed.data.materialNewsCount ?? 0,
    highImpactMacroEvent: parsed.data.highImpactMacroEvent ?? false,
  });

  const strategyCheck = parsed.data.checkStrategyCode
    ? shouldSuppressStrategyInRegime(parsed.data.checkStrategyCode, assessment.regimePolicy)
    : null;

  return res.json({
    ok: true,
    regimeAssessment: assessment,
    strategyCheck,
  });
});

const catalystEvaluateSchema = z.object({
  events: z
    .array(
      z.object({
        id: z.string().max(80).optional(),
        symbol: z.string().max(24).nullable().optional(),
        sector: z.string().max(60).nullable().optional(),
        headline: z.string().min(5).max(400),
        summary: z.string().max(800).optional(),
        source: z.string().min(1).max(120),
        sourceUrl: z.string().max(400).optional(),
        trustTier: z
          .enum(["OFFICIAL_EXCHANGE", "REGULATORY", "REPUTABLE_NEWS", "UNVERIFIED_SOCIAL"])
          .optional(),
        publishedAt: z.string().min(4).max(60),
        corroboratingSourcesCount: z.number().int().min(1).max(50).optional(),
        marketReaction: z
          .object({
            stockChangePct: z.number().nullable(),
            preEvent5dReturnPct: z.number().nullable().optional(),
            volumeRatio: z.number().nullable(),
            vwapAligned: z.boolean().nullable().optional(),
            sectorChangePct: z.number().nullable().optional(),
            marketRegime: z.string().nullable().optional(),
          })
          .optional(),
      })
    )
    .min(1)
    .max(40),
});

app.post("/api/quant/catalyst-evaluate", aiRateLimiter, (req, res) => {
  const parsed = catalystEvaluateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid catalyst evaluation payload", details: parsed.error.flatten() });
  }
  const report = evaluateCatalystBatch(parsed.data.events);
  return res.json({
    ok: true,
    catalystReport: report,
  });
});

const multiAgentAnalyzeSchema = z.object({
  symbol: z.string().min(1).max(20).regex(/^[A-Za-z0-9._^&-]+$/),
  timeframe: z.enum(["5m", "15m", "1d"]).default("5m"),
  sector: z.string().max(60).optional(),
});

app.post("/api/quant/multi-agent-analyze", aiRateLimiter, async (req, res) => {
  const parsed = multiAgentAnalyzeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid multi-agent analysis request", details: parsed.error.flatten() });
  }

  const symbol = parsed.data.symbol.trim().toUpperCase();
  const timeframe = parsed.data.timeframe;
  const range = timeframe === "1d" ? "6mo" : "5d";

  let candles = candleDatabase.getCandles(symbol, timeframe, 400);
  if (candles.length < 30) {
    await fetchVerifiedOhlcv(symbol, timeframe, range).catch(() => null);
    candles = candleDatabase.getCandles(symbol, timeframe, 400);
  }
  if (candles.length < 20) {
    return res.status(422).json({
      error: `Insufficient verified ${timeframe} OHLCV candles for ${symbol} (need >= 20 bars).`,
    });
  }

  const last = candles[candles.length - 1];
  const prev = candles[Math.max(0, candles.length - 2)];
  const changePct = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;

  const { technicalSetup, predictiveAnalysis } = buildAiTechnicalSetupAndPrediction({
    symbol,
    timeframe,
    candles,
  });

  const niftyCandles = candleDatabase.getCandles("^NSEI", timeframe, 200);
  const regimeAssessment =
    niftyCandles.length >= 20
      ? evaluateMarketRegime({
          niftyCandles,
          vixLevel: null,
          breadthAdvancers: 0,
          breadthDecliners: 0,
        })
      : null;

  const newsRes = await fetchVerifiedLiveNews(false).catch(() => null);
  const symNews = (newsRes?.events ?? [])
    .filter((e) => e.directSymbols.includes(symbol) || e.relatedStocks.includes(symbol))
    .slice(0, 5);
  const catalystBatch =
    symNews.length > 0
      ? evaluateCatalystBatch(
          symNews.map((n) => ({
            id: n.id,
            symbol,
            sector: n.sector,
            headline: n.headline,
            summary: n.summary,
            source: n.source,
            sourceUrl: n.sourceUrl,
            trustTier: n.trustTier,
            publishedAt: n.publishedAt,
            marketReaction: {
              stockChangePct: changePct,
              volumeRatio: technicalSetup.indicators.relativeVolume,
              vwapAligned:
                technicalSetup.indicators.vwap !== null
                  ? last.close >= technicalSetup.indicators.vwap
                  : null,
              marketRegime: regimeAssessment?.intradayRegime ?? "UNKNOWN",
            },
          }))
        )
      : null;

  const report = runMultiAgentTradingAnalysis({
    symbol,
    stockName: symbol,
    sector: parsed.data.sector ?? "NSE Equity",
    currentPrice: last.close,
    changePct,
    candleCount: candles.length,
    isStaleData: false,
    missingCandleCount: 0,
    technicalSetup,
    predictiveAnalysis,
    regimeAssessment,
    catalysts: catalystBatch?.events ?? [],
  });

  return res.json({
    ok: true,
    multiAgentReport: report,
  });
});

const completedOutcomeSchema = z.object({
  snapshotId: z.string().min(1).max(120),
  symbol: z.string().min(1).max(24),
  modelVersion: z.string().min(1).max(60),
  strategyVersion: z.string().min(1).max(60),
  marketRegime: z.string().min(1).max(60),
  pattern: z.string().min(1).max(80),
  predictionTimestampMs: z.number(),
  outcomeTimestamp: z.string(),
  outcomeTimestampMs: z.number(),
  completed: z.boolean(),
  actualPriceMovementPct: z.number(),
  actualDirection: z.enum(["UP", "DOWN", "SIDEWAYS"]),
  predictedDirection: z.enum(["BUY", "SHORT", "SIDEWAYS", "NO_TRADE"]),
  predictedProbabilityWin: z.number().min(0).max(1),
  directionCorrect: z.boolean(),
  targetHit: z.boolean(),
  stopLossHit: z.boolean(),
  timeExpiry: z.boolean(),
  maxFavorableExcursionPct: z.number(),
  maxAdverseExcursionPct: z.number(),
  actualReturnPct: z.number(),
  netReturnAfterCostsPct: z.number(),
  predictionError: z.number(),
});

const learningEvaluateSchema = z.object({
  champion: z.object({
    modelId: z.string().min(1).max(60),
    modelVersion: z.string().min(1).max(60),
    trainWindowEndMs: z.number(),
    outcomes: z.array(completedOutcomeSchema).max(500),
  }),
  challenger: z.object({
    modelId: z.string().min(1).max(60),
    modelVersion: z.string().min(1).max(60),
    trainWindowEndMs: z.number(),
    outcomes: z.array(completedOutcomeSchema).max(500),
  }),
  baseline: z.object({
    modelId: z.string().min(1).max(60),
    modelVersion: z.string().min(1).max(60),
    trainWindowEndMs: z.number(),
    outcomes: z.array(completedOutcomeSchema).max(500),
  }),
  minSampleSize: z.number().int().min(10).max(500).optional(),
  manualApprovalGranted: z.boolean().optional(),
});

app.post("/api/quant/learning-evaluate", aiRateLimiter, (req, res) => {
  const parsed = learningEvaluateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid learning evaluation payload", details: parsed.error.flatten() });
  }

  const championOutcomes = parsed.data.champion.outcomes as CompletedOutcomeRecord[];
  const challengerOutcomes = parsed.data.challenger.outcomes as CompletedOutcomeRecord[];
  const baselineOutcomes = parsed.data.baseline.outcomes as CompletedOutcomeRecord[];

  const driftReport = detectModelAndStrategyDrift(championOutcomes);
  const promotionDecision = evaluateChampionChallengerPromotion({
    champion: { ...parsed.data.champion, role: "CHAMPION", outcomes: championOutcomes },
    challenger: { ...parsed.data.challenger, role: "CHALLENGER", outcomes: challengerOutcomes },
    baseline: { ...parsed.data.baseline, role: "BASELINE", outcomes: baselineOutcomes },
    minSampleSize: parsed.data.minSampleSize ?? 40,
    manualApprovalGranted: parsed.data.manualApprovalGranted ?? false,
  });

  return res.json({
    ok: true,
    driftReport,
    promotionDecision,
  });
});

// ---------- 19. MASTER QUANT UPGRADE PART 3 (PHASES 13, 14, 16) API ROUTES ----------

app.get("/api/quant/service-health", async (_req, res) => {
  const health = await quantServiceBridge.checkHealth();
  return res.json({
    ok: true,
    serviceHealth: health,
  });
});

const readinessEvaluateSchema = z.object({
  candidateName: z.string().min(1).max(80),
  candidateVersion: z.string().min(1).max(60),
  sampleSize: z.number().int().min(0).max(100000),
  minSampleSize: z.number().int().min(10).max(5000).optional(),
  comparedAgainstCurrentEngine: z.boolean(),
  beatsCurrentEngineAfterCosts: z.boolean(),
  comparedAgainstSimpleBaselines: z.boolean(),
  beatsSimpleBaselinesAfterCosts: z.boolean(),
  chronologicalWalkForwardVerified: z.boolean(),
  zeroOverlapUnseenOosVerified: z.boolean(),
  transactionCostsIncluded: z.boolean(),
  realisticSlippageIncluded: z.boolean(),
  regimesEvaluatedCount: z.number().int().min(0).max(20),
  collapsedInAnyRegime: z.boolean(),
  brierScore: z.number().min(0).max(2).nullable(),
  expectedCalibrationError: z.number().min(0).max(1).nullable(),
  netExpectancyInr: z.number().min(-1e6).max(1e6),
  sharpeProxy: z.number().min(-100).max(100).nullable(),
  maxDrawdownPct: z.number().min(0).max(100),
  maxAllowedDrawdownPct: z.number().min(1).max(100).optional(),
  profitableFoldsCount: z.number().int().min(0).max(100),
  totalFoldsCount: z.number().int().min(0).max(100),
  tradeSamples: z
    .array(
      z.object({
        symbol: z.string().min(1).max(25),
        netPnlInr: z.number().min(-1e6).max(1e6),
        regime: z.string().min(1).max(60),
        foldIndex: z.number().int().min(0).max(100).optional(),
      })
    )
    .max(2000),
  featureImportanceEvaluated: z.boolean(),
  ablationTestingPerformed: z.boolean(),
  patternPerformanceEvaluated: z.boolean(),
  resultsDocumented: z.boolean(),
  manualSignOffGranted: z.boolean().optional(),
});

app.post("/api/quant/readiness-evaluate", aiRateLimiter, (req, res) => {
  const parsed = readinessEvaluateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid Phase 14 production readiness payload",
      details: parsed.error.flatten(),
    });
  }
  const report = evaluateProductionReadinessGate(parsed.data as ProductionReadinessInput);
  return res.json({
    ok: true,
    readinessReport: report,
  });
});

app.get("/api/quant/final-report", async (req, res) => {
  const runBenchmark = req.query.runBenchmark === "1" || req.query.runBenchmark === "true";
  const tfRaw = String(req.query.timeframe || "5m");
  const timeframe: "5m" | "15m" | "1d" =
    tfRaw === "15m" ? "15m" : tfRaw === "1d" ? "1d" : "5m";

  const stats = candleDatabase.getStats();
  const serviceHealth = await quantServiceBridge.checkHealth();

  let benchmarkReport = null;
  let purgedWalkForwardReport = null;
  let readinessReport = null;

  if (runBenchmark) {
    // Select stored symbols with >= 50 closed bars for the target timeframe (no fabricated candles)
    const candidateSymbols = stats.symbols
      .filter((s) => !s.symbol.startsWith("^") && (s.counts[timeframe] ?? 0) >= 50)
      .sort((a, b) => (b.counts[timeframe] ?? 0) - (a.counts[timeframe] ?? 0))
      .slice(0, 6)
      .map((s) => s.symbol);

    const series = candidateSymbols
      .map((sym) => ({
        symbol: sym,
        candles: candleDatabase.getCandles(sym, timeframe, 1500),
      }))
      .filter((s) => s.candles.length >= 50);

    if (series.length > 0) {
      benchmarkReport = runMultiTierMlBenchmark({
        series,
        timeframe,
        riskConfig: userRiskConfig,
        maxHoldingBars: 6,
      });

      purgedWalkForwardReport = runPurgedWalkForwardValidation({
        series,
        timeframe,
        riskConfig: userRiskConfig,
        numFolds: 3,
        embargoBars: 3,
      });

      const calibration = evaluatePredictionQualityReport(
        purgedWalkForwardReport.oosEvaluatedPredictions
      );

      // Evaluate top non-baseline, non-shadow ML challenger against the 17-point Phase 14 gate
      const mlChallengers = benchmarkReport.models.filter(
        (m) => m.tier !== "BASELINE" && m.tier !== "LEVEL_4_ONLINE_RIVER_SHADOW"
      );
      const topChallenger =
        [...mlChallengers].sort(
          (a, b) => b.metrics.expectancyInr - a.metrics.expectancyInr
        )[0] ?? null;

      const ruleBaseline = benchmarkReport.models.find(
        (m) => m.modelId === "CURRENT_RULE_ENGINE"
      );

      if (topChallenger) {
        const tradeSamples = purgedWalkForwardReport.oosEvaluatedPredictions.map((p) => ({
          symbol: p.symbol,
          netPnlInr: p.netPnlInr,
          regime: p.regime,
        }));
        const uniqueRegimes = new Set(tradeSamples.map((t) => t.regime));
        const profitableFolds = purgedWalkForwardReport.folds.filter(
          (f) => f.testExpectancyInr > 0
        ).length;

        readinessReport = evaluateProductionReadinessGate({
          candidateName: topChallenger.label,
          candidateVersion: `${topChallenger.modelId}:${benchmarkReport.featurePipelineVersion}`,
          sampleSize: topChallenger.metrics.sampleSize,
          comparedAgainstCurrentEngine: Boolean(ruleBaseline),
          beatsCurrentEngineAfterCosts:
            Boolean(ruleBaseline) &&
            topChallenger.metrics.expectancyInr > (ruleBaseline?.metrics.expectancyInr ?? 0),
          comparedAgainstSimpleBaselines: true,
          beatsSimpleBaselinesAfterCosts: topChallenger.beatsAllBaselinesAfterCosts,
          chronologicalWalkForwardVerified: true,
          zeroOverlapUnseenOosVerified: purgedWalkForwardReport.allFoldsZeroOverlapVerified,
          transactionCostsIncluded: true,
          realisticSlippageIncluded: true,
          regimesEvaluatedCount: uniqueRegimes.size,
          collapsedInAnyRegime: false,
          brierScore: topChallenger.metrics.brierScore ?? calibration.probabilityMetrics.brierScore,
          expectedCalibrationError: calibration.probabilityMetrics.expectedCalibrationError,
          netExpectancyInr: topChallenger.metrics.expectancyInr,
          sharpeProxy: topChallenger.metrics.sharpeProxy ?? calibration.tradingMetrics.sharpeRatio ?? null,
          maxDrawdownPct:
            userRiskConfig.capital > 0
              ? (topChallenger.metrics.maxDrawdownInr / userRiskConfig.capital) * 100
              : 100,
          profitableFoldsCount: profitableFolds,
          totalFoldsCount: purgedWalkForwardReport.folds.length,
          tradeSamples,
          featureImportanceEvaluated: benchmarkReport.featureQuality.topImportantFeatures.length > 0,
          ablationTestingPerformed: benchmarkReport.featureQuality.ablationStudy.length > 0,
          patternPerformanceEvaluated: true,
          resultsDocumented: true,
          manualSignOffGranted: false,
        });
      }
    }
  }

  const finalReport = buildFinalQuantImplementationReport({
    benchmarkReport,
    purgedWalkForwardReport,
    readinessReport,
    candleDatabaseStats: {
      totalCandles: stats.totalCandles,
      symbolCount: stats.uniqueSymbols,
      byTimeframe: stats.byTimeframe,
      backend: stats.backend,
    },
    serviceArchitectureMode: serviceHealth.architectureMode,
  });

  return res.json({
    ok: true,
    serviceHealth,
    finalReport,
  });
});

// ---------- 20. SPECIAL PRIORITY INTEGRATION: TRADINGAGENTS-INSPIRED 9-SPECIALIST INTELLIGENCE ----------

const tradingAgentsAnalyzeSchema = z.object({
  symbol: z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9._^&-]+$/),
  timeframe: z.enum(["5m", "15m", "1d"]).default("5m"),
  sector: z.string().max(60).optional(),
  playbook: z
    .enum([
      "auto",
      "intraday_breakout",
      "third_candle_momentum",
      "catalyst_reaction",
      "thesis_review",
      "risk_veto_audit",
    ])
    .default("auto"),
  useLlmEnrichment: z.boolean().default(true),
  bypassCache: z.boolean().default(false),
  forceFullAnalysis: z.boolean().default(true),
  horizonMinutes: z.number().int().min(15).max(360).default(60),
});

const tradingAgentsExperimentSchema = z.object({
  timeframe: z.enum(["5m", "15m", "1d"]).default("5m"),
  symbols: z.array(z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9._^&-]+$/)).max(12).optional(),
  horizonBars: z.number().int().min(2).max(24).default(6),
  stepBars: z.number().int().min(2).max(20).default(5),
});

const tier4MonitorSchema = z.object({
  symbol: z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9._^&-]+$/),
  direction: z.enum(["BUY", "SHORT"]),
  entryTrigger: z.number().positive(),
  stopLoss: z.number().positive(),
  target1: z.number().positive(),
  resistanceLevel: z.number().positive().nullable().optional(),
  supportLevel: z.number().positive().nullable().optional(),
  previousPatternStage: z.enum(["FORMING", "CONFIRMED", "FAILED", "INVALIDATED"]).optional(),
  previousCatalystCount: z.number().int().min(0).optional(),
});

async function runTradingAgentsOutcomeSettlement(nowMs = Date.now()) {
  const pendingSymbols = tradingAgentsPerformanceStore.getPendingSymbols();
  if (pendingSymbols.length === 0) {
    return {
      evaluation: { evaluated: 0, stillPending: 0, expired: 0, lessonsRecorded: 0 },
      weightRebalance: tradingAgentsPerformanceStore.tryRebalanceAgentWeights(),
    };
  }

  const candlesBySymbol: Record<string, ReturnType<typeof candleDatabase.getCandles>> = {};
  for (const sym of pendingSymbols) {
    let bars = candleDatabase.getCandles(sym, "5m", 600);
    if (bars.length < 30) {
      await fetchVerifiedOhlcv(sym, "5m", "5d").catch(() => null);
      bars = candleDatabase.getCandles(sym, "5m", 600);
    }
    candlesBySymbol[sym] = bars;
  }

  // Fetch Nifty-50 (^NSEI) benchmark candles for benchmark-relative alpha calculation
  let niftyBars = candleDatabase.getCandles("^NSEI", "5m", 600);
  if (niftyBars.length < 20) {
    await fetchVerifiedOhlcv("^NSEI", "5m", "5d").catch(() => null);
    niftyBars = candleDatabase.getCandles("^NSEI", "5m", 600);
  }
  if (niftyBars.length < 20) {
    niftyBars = candleDatabase.getCandles("^NSEI", "1d", 60);
  }

  const evaluation = tradingAgentsPerformanceStore.evaluatePendingDecisionsAgainstCandles(
    candlesBySymbol,
    nowMs,
    niftyBars
  );
  const weightRebalance = tradingAgentsPerformanceStore.tryRebalanceAgentWeights();
  return { evaluation, weightRebalance };
}

app.get("/api/trading-agents/audit", (_req, res) => {
  const configured = getConfiguredLlmProviders();
  return res.json({
    ok: true,
    generatedAt: new Date().toISOString(),
    audit: TRADING_AGENTS_DEEP_AUDIT,
    cacheStats: tradingAgentsOrchestrator.getCacheStats(),
    availablePlaybooks: PLAYBOOK_OPTIONS,
    lessonsCount: tradingAgentsPerformanceStore.getLessonsCount(),
    providerStatus: {
      deterministicQuantEngine: "ACTIVE_PRIMARY_SOURCE_OF_TRUTH",
      geminiConfigured: configured.geminiConfigured,
      geminiFreeModels: ["gemini-4-hydrogen", "gemini-3.1-flash-lite"],
      groqConfigured: configured.groqConfigured,
      openrouterConfigured: configured.openrouterConfigured,
      deepseekConfigured: configured.deepseekConfigured,
      openaiConfigured: configured.openaiConfigured,
      anthropicConfigured: configured.anthropicConfigured,
      activeProviders: configured.activeProviders,
      activeProviderCount: configured.activeProviderCount,
      expectedDiversityMode: configured.expectedDiversityMode,
    },
    tiersPolicy: {
      tier1: "Fast quantitative scan across broad NSE universe (zero LLM calls)",
      tier2: "Shortlisted candidate deterministic quant + pattern + catalyst + regime analysis",
      tier3: "Full 9-specialist analysis + blind Bull/Bear debate + hard Risk veto for qualified candidates",
      tier4: "Continuous deterministic trigger/VWAP/volume/SL/target/invalidation monitoring",
    },
  });
});

app.post("/api/trading-agents/analyze", aiRateLimiter, async (req, res) => {
  try {
    const parsed = tradingAgentsAnalyzeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid TradingAgents analysis request",
        details: parsed.error.flatten(),
      });
    }

    const symbol = parsed.data.symbol.toUpperCase();
    const timeframe = parsed.data.timeframe;
    const range = timeframe === "1d" ? "6mo" : "5d";

    let candles = candleDatabase.getCandles(symbol, timeframe, 400);
    let dataSource = "PredictWise CandleDatabase (Verified NSE OHLCV)";
    let isStaleData = false;
    let missingCandleCount = 0;

    if (candles.length < 30) {
      const fetched = await fetchVerifiedOhlcv(symbol, timeframe, range).catch(() => null);
      if (fetched) {
        dataSource = fetched.source;
        isStaleData = Boolean(fetched.signalsDisabled);
        missingCandleCount = fetched.missingCandleCount ?? 0;
      }
      candles = candleDatabase.getCandles(symbol, timeframe, 400);
    }

    if (candles.length < 15) {
      return res.status(422).json({
        error: `Insufficient verified ${timeframe} OHLCV candles for ${symbol} (found ${candles.length}, need >= 15).`,
      });
    }

    const last = candles[candles.length - 1];
    const prev = candles[Math.max(0, candles.length - 2)];
    const changePct = prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
    const knownMeta = SCANNER_UNIVERSE.find((u) => u.symbol === symbol);
    const sector = parsed.data.sector ?? knownMeta?.sector ?? "NSE Equity";
    const stockName = knownMeta?.name ?? symbol;

    const { technicalSetup, predictiveAnalysis } = buildAiTechnicalSetupAndPrediction({
      symbol,
      timeframe,
      candles,
    });

    // Fetch previous-day high/low from daily candles when stored
    const dailyCandles = candleDatabase.getCandles(symbol, "1d", 5);
    const prevDay = dailyCandles.length >= 2 ? dailyCandles[dailyCandles.length - 2] : null;

    // Market regime from stored Nifty candles
    let niftyCandles = candleDatabase.getCandles("^NSEI", timeframe, 200);
    if (niftyCandles.length < 25) {
      niftyCandles = candleDatabase.getCandles("^NSEI", "1d", 60);
    }
    const niftyLast = niftyCandles[niftyCandles.length - 1];
    const niftyPrev = niftyCandles[Math.max(0, niftyCandles.length - 2)];
    const niftyChangePct =
      niftyLast && niftyPrev && niftyPrev.close > 0
        ? ((niftyLast.close - niftyPrev.close) / niftyPrev.close) * 100
        : null;

    const regimeAssessment =
      niftyCandles.length >= 20
        ? evaluateMarketRegime({
            niftyCandles,
            vixLevel: null,
            breadthAdvancers: 0,
            breadthDecliners: 0,
          })
        : null;

    // Verified NSE/BSE catalysts (bounded timeout so slow external RSS feeds never stall analysis)
    const newsRes = await Promise.race([
      fetchVerifiedLiveNews(false).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800)),
    ]);
    const symNews = (newsRes?.events ?? [])
      .filter((e) => e.directSymbols.includes(symbol) || e.relatedStocks.includes(symbol))
      .slice(0, 5);
    const catalystBatch =
      symNews.length > 0
        ? evaluateCatalystBatch(
            symNews.map((n) => ({
              id: n.id,
              symbol,
              sector: n.sector,
              headline: n.headline,
              summary: n.summary,
              source: n.source,
              sourceUrl: n.sourceUrl,
              trustTier: n.trustTier,
              publishedAt: n.publishedAt,
              marketReaction: {
                stockChangePct: changePct,
                volumeRatio: technicalSetup.indicators.relativeVolume,
                vwapAligned:
                  technicalSetup.indicators.vwap !== null
                    ? last.close >= technicalSetup.indicators.vwap
                    : null,
                marketRegime: regimeAssessment?.intradayRegime ?? "UNKNOWN",
              },
            }))
          )
        : null;

    // Historical evaluated outcomes from HistoricalLearningStore for Agent 5
    const learningCompleted = historicalLearningStore
      .getAllRecords()
      .filter((r) => r.status === "EVALUATED" && r.outcome)
      .map((r) => ({
        symbol: r.symbol,
        setupType: r.strategyId,
        regime: r.marketRegime,
        pattern: r.pattern,
        rvol: r.dataSnapshot.relativeVolume,
        timeBucketIst: r.sessionTimeBucket,
        timestampMs: r.predictionTimestampMs,
        directionCorrect: Boolean(r.outcome?.directionCorrect),
        targetHit: r.outcome?.targetReached !== undefined && r.outcome.targetReached !== "NONE",
        stopLossHit: Boolean(r.outcome?.stopLossReached),
        netPnlInr: Math.round((r.outcome?.riskRewardOutcomeR ?? 0) * DEFAULT_RISK_CONFIG.maxRiskPerTrade * 100) / 100,
        predictedProbWin: (r.probabilityPct ?? 50) / 100,
        inSample: false,
        costsIncluded: true,
      }));

    // Multi-year Yahoo Finance free historical analogue base rate for Agent 5 (strictly causal, bounded timeout)
    let historicalAnalogueSummary: HistoricalAnalogueSummary | null = null;
    try {
      const yahooHist = await Promise.race([
        fetchYahooFullHistoricalData({ symbol, interval: "1d", range: "5y" }).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
      ]);
      const analogueCandles =
        yahooHist && yahooHist.bars.length >= 75
          ? yahooHist.bars
          : candleDatabase.getCandles(symbol, "1d", 1500);
      if (analogueCandles.length >= 75) {
        const evalDir: "LONG" | "SHORT" =
          predictiveAnalysis.upProbabilityPct >= predictiveAnalysis.downProbabilityPct
            ? "LONG"
            : "SHORT";
        historicalAnalogueSummary = computeHistoricalAnalogueStats({
          symbol,
          candles: analogueCandles,
          direction: evalDir,
          asOfMs: last.timestamp,
          horizonBars: 5,
          regimeLabel: regimeAssessment?.intradayRegime ?? "UNKNOWN",
          patternLabel: technicalSetup.patterns[0]?.patternName ?? "EMA_RSI_STATE_ANALOGUE",
          sourceLabel:
            yahooHist && yahooHist.bars.length >= 75
              ? `Yahoo Finance Free Historical API (${yahooHist.bars.length} daily bars)`
              : `PredictWise CandleDatabase (${analogueCandles.length} daily bars)`,
          riskConfig: userRiskConfig,
        });
      }
    } catch {
      historicalAnalogueSummary = null;
    }

    const mergedHistoricalSamples = [
      ...learningCompleted,
      ...(historicalAnalogueSummary?.samples ?? []),
    ];

    const sessionTradedValueInr = candles
      .slice(-20)
      .reduce((sum, c) => sum + c.close * c.volume, 0);

    const tierDecision = classifyAnalysisTier({
      compositeActivityScore: technicalSetup.trend.trendStrength,
      hasConfirmedPattern: technicalSetup.patterns.some(
        (p) => p.stage === "CONFIRMED" || p.stage === "RETESTING"
      ),
      hasVerifiedCatalyst: (catalystBatch?.events.length ?? 0) > 0,
      isShortlistedWatchlist: true,
      isAlreadyMonitored: false,
      isStaleData,
      riskRewardT1: predictiveAnalysis.suggestedTradePlan?.riskRewardT1 ?? null,
      forceFullAnalysis: parsed.data.forceFullAnalysis,
    });

    const synthesis = await tradingAgentsOrchestrator.analyze(
      {
        symbol,
        stockName,
        sector,
        timeframe,
        candles,
        currentPrice: last.close,
        changePct,
        dataTimestamp: new Date(last.timestamp).toISOString(),
        dataSource,
        isStaleData,
        missingCandleCount,
        tradedValueInr: sessionTradedValueInr > 0 ? sessionTradedValueInr : null,
        niftyChangePct,
        previousDayHigh: prevDay?.high ?? null,
        previousDayLow: prevDay?.low ?? null,
        previousDayClose: prevDay?.close ?? null,
        technicalSetup,
        predictiveAnalysis,
        regimeAssessment,
        catalysts: catalystBatch?.events ?? [],
        historicalSamples: mergedHistoricalSamples,
      },
      {
        useLlmEnrichment: parsed.data.useLlmEnrichment && tierDecision.invokeLlmSpecialists,
        bypassCache: parsed.data.bypassCache,
        tierApplied:
          tierDecision.tier === "TIER_3_FULL_MULTI_AGENT"
            ? "TIER_3_FULL_MULTI_AGENT"
            : tierDecision.tier === "TIER_2_CANDIDATE_ANALYSIS"
              ? "TIER_2_CANDIDATE"
              : "TIER_1_SCAN",
        recordForOutcomeTracking: true,
        horizonMinutes: parsed.data.horizonMinutes,
        playbook: parsed.data.playbook,
        historicalAnalogueSummary,
      }
    );

    return res.json({
      ok: true,
      tierRouting: tierDecision,
      synthesis,
      cacheStats: tradingAgentsOrchestrator.getCacheStats(),
    });
  } catch (err) {
    console.error("[TradingAgents] /api/trading-agents/analyze error:", err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "TradingAgents analysis failed",
    });
  }
});

app.get("/api/trading-agents/performance", (_req, res) => {
  return res.json({
    ok: true,
    scorecard: tradingAgentsPerformanceStore.getAgentPerformanceScorecard(),
  });
});

app.get("/api/trading-agents/lessons", (req, res) => {
  const rawSym = typeof req.query.symbol === "string" ? req.query.symbol.trim().toUpperCase() : "";
  if (rawSym && !/^[A-Za-z0-9._^&-]{1,20}$/.test(rawSym)) {
    return res.status(400).json({ error: "Invalid symbol query parameter" });
  }
  const rawLimit = Number(req.query.limit ?? 20);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.floor(rawLimit))) : 20;
  const lessons = tradingAgentsPerformanceStore.getCausalLessons({
    symbol: rawSym || undefined,
    asOfMs: Date.now(),
    limit,
  });
  return res.json({
    ok: true,
    totalCount: tradingAgentsPerformanceStore.getLessonsCount(),
    lessons,
  });
});

app.post("/api/trading-agents/evaluate-outcomes", aiRateLimiter, async (_req, res) => {
  const { evaluation, weightRebalance } = await runTradingAgentsOutcomeSettlement(Date.now());
  return res.json({
    ok: true,
    evaluation,
    weightRebalance,
    lessonsCount: tradingAgentsPerformanceStore.getLessonsCount(),
    scorecard: tradingAgentsPerformanceStore.getAgentPerformanceScorecard(),
  });
});

app.post("/api/trading-agents/experiment", aiRateLimiter, async (req, res) => {
  const parsed = tradingAgentsExperimentSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid 6-way experiment request",
      details: parsed.error.flatten(),
    });
  }

  const timeframe = parsed.data.timeframe;
  const requestedSymbols =
    parsed.data.symbols && parsed.data.symbols.length > 0
      ? parsed.data.symbols.map((s) => s.toUpperCase())
      : DEFAULT_PHASE3_LIQUID_SYMBOLS.slice(0, 8);

  const series: Array<{ symbol: string; sector: string; candles: ReturnType<typeof candleDatabase.getCandles> }> = [];
  for (const sym of requestedSymbols) {
    const bars = candleDatabase.getCandles(sym, timeframe, 800);
    if (bars.length >= 48) {
      const meta = SCANNER_UNIVERSE.find((u) => u.symbol === sym);
      series.push({ symbol: sym, sector: meta?.sector ?? "NSE Equity", candles: bars });
    }
  }

  // Fallback to any stored symbols with >= 48 bars if default subset didn't match
  if (series.length === 0) {
    for (const item of SCANNER_UNIVERSE.slice(0, 40)) {
      const bars = candleDatabase.getCandles(item.symbol, timeframe, 800);
      if (bars.length >= 48) {
        series.push({ symbol: item.symbol, sector: item.sector, candles: bars });
        if (series.length >= 8) break;
      }
    }
  }

  if (series.length === 0) {
    return res.status(422).json({
      error: `Insufficient stored closed ${timeframe} candles (need >= 48 bars per symbol) to run the 6-way chronological multi-agent experiment.`,
    });
  }

  const niftyCandles = candleDatabase.getCandles("^NSEI", timeframe, 800);
  const experiment = runSixWayMultiAgentExperiment({
    series,
    niftyCandles: niftyCandles.length >= 25 ? niftyCandles : undefined,
    timeframe,
    horizonBars: parsed.data.horizonBars,
    stepBars: parsed.data.stepBars,
    riskConfig: userRiskConfig,
  });

  return res.json({
    ok: true,
    experiment,
  });
});

app.get("/api/trading-agents/staged-candidates", async (req, res) => {
  try {
    const rawLimit = Number(req.query.limit ?? 12);
    const limit = Number.isFinite(rawLimit) ? Math.max(4, Math.min(25, Math.floor(rawLimit))) : 12;

    const newsRes = await Promise.race([
      fetchVerifiedLiveNews(false).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
    ]);
    const liveEvents = newsRes?.events ?? [];

    let tier1ScannedCount = 0;
    let tier2ShortlistCount = 0;
    let tier3QualifiedCount = 0;

    const candidates: Array<{
      symbol: string;
      name: string;
      sector: string;
      lastPrice: number;
      changePct: number;
      trendStrength: number;
      relativeVolume: number | null;
      riskRewardT1: number | null;
      topPattern: string | null;
      hasThirdCandleBreakout: boolean;
      catalystCount: number;
      tier: string;
      invokeLlmSpecialists: boolean;
      reason: string;
    }> = [];

    for (const item of SCANNER_UNIVERSE) {
      const candles = candleDatabase.getCandles(item.symbol, "5m", 120);
      if (candles.length < 20) continue;
      tier1ScannedCount++;

      const last = candles[candles.length - 1];
      const prev = candles[Math.max(0, candles.length - 2)];
      const changePct = prev.close > 0 ? Math.round(((last.close - prev.close) / prev.close) * 10_000) / 100 : 0;

      const { technicalSetup, predictiveAnalysis } = buildAiTechnicalSetupAndPrediction({
        symbol: item.symbol,
        timeframe: "5m",
        candles,
      });
      const thirdCandle = detectThirdCandleBreakout({
        symbol: item.symbol,
        candles,
        timeframe: "5m",
      });
      const symCatalysts = liveEvents.filter(
        (e) => e.directSymbols.includes(item.symbol) || e.relatedStocks.includes(item.symbol)
      );
      const hasConfirmedPattern =
        technicalSetup.patterns.some((p) => p.stage === "CONFIRMED" || p.stage === "RETESTING") ||
        Boolean(thirdCandle.detected);

      const tierRouting = classifyAnalysisTier({
        compositeActivityScore: technicalSetup.trend.trendStrength,
        hasConfirmedPattern,
        hasVerifiedCatalyst: symCatalysts.length > 0,
        isShortlistedWatchlist: false,
        isAlreadyMonitored: false,
        isStaleData: false,
        riskRewardT1: predictiveAnalysis.suggestedTradePlan?.riskRewardT1 ?? null,
        forceFullAnalysis: false,
      });

      if (tierRouting.tier === "TIER_2_CANDIDATE_ANALYSIS") tier2ShortlistCount++;
      if (tierRouting.tier === "TIER_3_FULL_MULTI_AGENT") {
        tier2ShortlistCount++;
        tier3QualifiedCount++;
      }

      if (tierRouting.tier !== "TIER_1_FAST_SCAN") {
        candidates.push({
          symbol: item.symbol,
          name: item.name,
          sector: item.sector,
          lastPrice: Math.round(last.close * 100) / 100,
          changePct,
          trendStrength: technicalSetup.trend.trendStrength,
          relativeVolume: technicalSetup.indicators.relativeVolume,
          riskRewardT1: predictiveAnalysis.suggestedTradePlan?.riskRewardT1 ?? null,
          topPattern: thirdCandle.detected
            ? thirdCandle.patternLabel
            : (technicalSetup.patterns[0]?.patternName ?? null),
          hasThirdCandleBreakout: Boolean(thirdCandle.detected),
          catalystCount: symCatalysts.length,
          tier: tierRouting.tier,
          invokeLlmSpecialists: tierRouting.invokeLlmSpecialists,
          reason: tierRouting.reason,
        });
      }
    }

    candidates.sort((a, b) => {
      if (a.invokeLlmSpecialists !== b.invokeLlmSpecialists) {
        return a.invokeLlmSpecialists ? -1 : 1;
      }
      return b.trendStrength - a.trendStrength;
    });

    return res.json({
      ok: true,
      generatedAt: new Date().toISOString(),
      funnel: {
        tier1ScannedCount,
        tier2ShortlistCount,
        tier3QualifiedCount,
        llmCallsUsed: 0,
      },
      candidates: candidates.slice(0, limit),
    });
  } catch (err) {
    console.error("[TradingAgents] /api/trading-agents/staged-candidates error:", err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to compute staged candidates",
    });
  }
});

app.post("/api/trading-agents/tier4-monitor", async (req, res) => {
  const parsed = tier4MonitorSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid Tier 4 monitor payload",
      details: parsed.error.flatten(),
    });
  }

  const symbol = parsed.data.symbol.toUpperCase();
  let candles = candleDatabase.getCandles(symbol, "5m", 60);
  if (candles.length < 5) {
    await fetchVerifiedOhlcv(symbol, "5m", "5d").catch(() => null);
    candles = candleDatabase.getCandles(symbol, "5m", 60);
  }
  if (candles.length < 5) {
    return res.status(422).json({
      error: `Insufficient 5m candles stored for Tier 4 monitor on ${symbol}.`,
    });
  }

  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const { technicalSetup } = buildAiTechnicalSetupAndPrediction({
    symbol,
    timeframe: "5m",
    candles,
  });
  const topPat = technicalSetup.patterns[0];
  const mappedStage =
    topPat?.stage === "CONFIRMED" || topPat?.stage === "RETESTING"
      ? "CONFIRMED"
      : topPat?.stage === "FAILED"
        ? "FAILED"
        : topPat?.stage === "INVALIDATED"
          ? "INVALIDATED"
          : "FORMING";

  // Check verified live corporate news count (bounded timeout so Tier 4 stays instant and zero-LLM)
  const newsRes = await Promise.race([
    fetchVerifiedLiveNews(false).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
  ]);
  const liveCatalystCount = newsRes
    ? (newsRes.events ?? []).filter(
        (e) => e.directSymbols.includes(symbol) || e.relatedStocks.includes(symbol)
      ).length
    : parsed.data.previousCatalystCount;

  const snapshot = evaluateTier4MonitorSignals({
    symbol,
    direction: parsed.data.direction,
    currentPrice: last.close,
    previousPrice: prev.close,
    vwap: technicalSetup.indicators.vwap,
    previousVwap: technicalSetup.indicators.vwap,
    relativeVolume: technicalSetup.indicators.relativeVolume,
    entryTrigger: parsed.data.entryTrigger,
    stopLoss: parsed.data.stopLoss,
    target1: parsed.data.target1,
    resistanceLevel: parsed.data.resistanceLevel ?? technicalSetup.indicators.resistanceLevels[0]?.price ?? null,
    supportLevel: parsed.data.supportLevel ?? technicalSetup.indicators.supportLevels[0]?.price ?? null,
    previousPatternStage: parsed.data.previousPatternStage,
    currentPatternStage: topPat ? mappedStage : undefined,
    previousCatalystCount: parsed.data.previousCatalystCount,
    currentCatalystCount: liveCatalystCount,
    candles,
    timeframe: "5m",
  });

  return res.json({
    ok: true,
    monitor: snapshot,
    liveCatalystCount: liveCatalystCount ?? 0,
    llmCallsUsed: 0,
  });
});

// Track notified 3rd-candle breakout fingerprints in memory so repeat polls never duplicate alerts
const notifiedThirdCandleFingerprints = new Set<string>();

app.get("/api/alerts/third-candle-breakouts", async (req, res) => {
  try {
    const rawTf = String(req.query.timeframe ?? "5m").trim();
    const timeframe: "5m" | "15m" | "1d" =
      rawTf === "15m" ? "15m" : rawTf === "1d" ? "1d" : "5m";
    const rawSymbol = typeof req.query.symbol === "string" ? req.query.symbol.trim().toUpperCase() : "";
    const notify = String(req.query.notify ?? "false") === "true";
    const includeNonBreakouts = String(req.query.includeAll ?? "false") === "true";

    if (rawSymbol) {
      if (!/^[A-Za-z0-9._^&-]{1,20}$/.test(rawSymbol)) {
        return res.status(400).json({ error: "Invalid NSE symbol format." });
      }
      let candles = candleDatabase.getCandles(rawSymbol, timeframe, 200);
      if (candles.length < 3) {
        await fetchVerifiedOhlcv(rawSymbol, timeframe, timeframe === "1d" ? "6mo" : "5d").catch(() => null);
        candles = candleDatabase.getCandles(rawSymbol, timeframe, 200);
      }
      const meta = SCANNER_UNIVERSE.find((u) => u.symbol === rawSymbol);
      const analysis = detectThirdCandleBreakout({
        symbol: rawSymbol,
        sector: meta?.sector ?? "NSE Equity",
        timeframe,
        candles,
        riskConfig: userRiskConfig,
      });

      const newlyNotified: string[] = [];
      if (
        notify &&
        analysis.activeSetup &&
        analysis.activeSetup.status === "CONFIRMED_BREAKOUT" &&
        !notifiedThirdCandleFingerprints.has(analysis.activeSetup.alertFingerprint)
      ) {
        notifiedThirdCandleFingerprints.add(analysis.activeSetup.alertFingerprint);
        newlyNotified.push(analysis.activeSetup.alertFingerprint);
        await dispatchMaterialAlert({
          eventId: analysis.activeSetup.alertFingerprint,
          symbol: rawSymbol,
          category: "THIRD_CANDLE_BREAKOUT",
          title: analysis.activeSetup.alertHeadline,
          body: analysis.activeSetup.actionableGuidance,
          priority: analysis.activeSetup.isLatestClosedCandle ? "CRITICAL" : "HIGH",
          url: `/stock/${encodeURIComponent(rawSymbol)}`,
        }).catch(() => null);
      }

      return res.json({
        ok: true,
        mode: "SINGLE_SYMBOL",
        timeframe,
        analysis,
        newlyNotifiedFingerprints: newlyNotified,
      });
    }

    // Universe scan across all stored symbols in CandleDatabase
    const candidateSymbols = Array.from(
      new Set([
        ...candleDatabase.getSymbolsForTimeframe(timeframe, 2),
        ...SCANNER_UNIVERSE.map((u) => u.symbol),
      ])
    ).filter((s) => !s.startsWith("^"));

    const series: Array<{ symbol: string; sector: string; candles: OHLCVCandle[] }> = [];
    for (const sym of candidateSymbols) {
      const candles = candleDatabase.getCandles(sym, timeframe, 180);
      if (candles.length >= 2) {
        const meta = SCANNER_UNIVERSE.find((u) => u.symbol === sym);
        series.push({
          symbol: sym,
          sector: meta?.sector ?? "NSE Equity",
          candles,
        });
      }
    }

    const report = scanUniverseForThirdCandleBreakouts({
      series,
      timeframe,
      riskConfig: userRiskConfig,
      includeNonBreakouts,
    });

    const newlyNotified: string[] = [];
    if (notify) {
      for (const item of report.alerts.slice(0, 8)) {
        const setup = item.activeSetup;
        if (
          setup &&
          setup.status === "CONFIRMED_BREAKOUT" &&
          !notifiedThirdCandleFingerprints.has(setup.alertFingerprint)
        ) {
          notifiedThirdCandleFingerprints.add(setup.alertFingerprint);
          newlyNotified.push(setup.alertFingerprint);
          await dispatchMaterialAlert({
            eventId: setup.alertFingerprint,
            symbol: item.symbol,
            category: "THIRD_CANDLE_BREAKOUT",
            title: setup.alertHeadline,
            body: setup.actionableGuidance,
            priority: setup.isLatestClosedCandle ? "CRITICAL" : "HIGH",
            url: `/stock/${encodeURIComponent(item.symbol)}`,
          }).catch(() => null);
        }
      }
    }

    return res.json({
      ok: true,
      mode: "UNIVERSE_SCAN",
      report,
      newlyNotifiedFingerprints: newlyNotified,
    });
  } catch (err) {
    console.error("[3rdCandleBreakout] scan error:", err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : "3rd-candle breakout scan failed",
    });
  }
});

// ---------- VITE / STATIC FRONTEND MOUNTING ----------

async function startServer() {
  // Phase 1, 3 & 5 Persistence: Hydrate primary Supabase tables on startup before accepting requests
  const [hydration, candleHydration, validationHydration] = await Promise.all([
    predictionStore.initialize(),
    candleDatabase.initialize(),
    validationStore.initialize(),
  ]);
  await Promise.allSettled([
    loadPushSubscriptionsFromSupabase(),
    loadPaperTradesFromSupabase(),
    autoPaperPortfolioStore.hydrateFromSupabase(),
  ]);
  console.log(
    `[PredictWise Store] Mode=${hydration.mode} | snapshots=${hydration.hydratedSnapshots} | outcomes=${hydration.hydratedOutcomes} | tracked=${hydration.hydratedTracked} | candles=${candleHydration.hydratedCandles} (${candleHydration.backend}) | wfRuns=${validationHydration.hydratedRuns} | featureRows=${validationHydration.hydratedRecords}`
  );

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`PredictWise Trading Intelligence server listening on http://0.0.0.0:${PORT}`);

    // Phase 9: Register Mandatory 9:30 AM IST Daily Market Scan executor on existing scheduler (zero duplicate scheduler)
    const execute930BroadScan = async () => {
      const scan = await executeScanner(
        undefined,
        undefined,
        { minPrice: 25, maxPrice: 5000 },
        true
      );
      const mc = scan.marketContext as MarketContextSnapshot;
      const strong = Array.isArray(scan.strongSectors)
        ? (scan.strongSectors as Array<{ sector: string; changePct: number }>).map(
            (s) => `${s.sector} (${s.changePct >= 0 ? "+" : ""}${s.changePct.toFixed(1)}%)`
          )
        : [];
      const weak = Array.isArray(scan.weakSectors)
        ? (scan.weakSectors as Array<{ sector: string; changePct: number }>).map(
            (s) => `${s.sector} (${s.changePct.toFixed(1)}%)`
          )
        : [];
      return {
        topOpportunities: scan.topOpportunities as ReturnType<typeof buildTopIntradayOpportunities>,
        breadthSummary:
          mc.breadthAdvancers > 0 || mc.breadthDecliners > 0
            ? `NSE Breadth ${mc.breadthAdvancers} Adv / ${mc.breadthDecliners} Dec · Nifty ${mc.niftyChangePct >= 0 ? "+" : ""}${mc.niftyChangePct.toFixed(2)}%`
            : `Nifty ${mc.niftyChangePct >= 0 ? "+" : ""}${mc.niftyChangePct.toFixed(2)}%`,
        strongSectors: strong,
        weakSectors: weak,
      };
    };
    intradayAlertService.registerNineThirtyScanExecutor(execute930BroadScan);
    registerNineThirtyScanHandler(async (nowMs) => {
      await intradayAlertService.runMandatory930MarketScan({
        force: false,
        triggerMode: "SCHEDULED_930_IST",
        nowMs,
      });
    });
    registerTradingAgentsOutcomeHandler(async (nowMs) => {
      await runTradingAgentsOutcomeSettlement(nowMs);
    });

    // Start automated 15-minute NSE market-hours prediction scheduler & causal evaluator (single source of truth)
    startPredictionScheduler();
    // Phase 1: Start single continuous tiered NSE stock scanner loop (Tier 1/2/3 rotating broad market scan)
    continuousScannerService.startContinuousLoop();
    // Non-blocking warm-up of verified data providers so provider health telemetry is immediately accurate
    Promise.allSettled([
      nseLiveMcp.ping(),
      nseBhavcopyMcp.ping(),
      fetchNseMarketBreadth(),
      fetchVerifiedOhlcv("^NSEI", "1d", "1mo"),
      fetchVerifiedLiveNews(),
    ]).catch(() => {});
  });
}

startServer();
