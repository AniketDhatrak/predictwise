/**
 * Verified Live News Ingestion, Deduplication, Symbol Mapping & Materiality Engine
 *
 * Aggregates REAL live news from public verified feeds (ZERO mocked headlines):
 * 1. Official Regulatory & Exchange RSS/Feeds (RBI Press Releases, SEBI, PIB Finance)
 * 2. GDELT 2.0 Global & Indian Market Macro Feed (Fed, Crude, Tariffs, Geopolitics, China, Nifty)
 * 3. Google News India Financial & Corporate RSS (NSE/BSE corporate earnings, orders, block deals)
 * 4. Optional Marketaux Financial News API (when MARKETAUX_API_KEY env var is configured)
 *
 * Security & Integrity:
 * - Treats all external article text as untrusted input (`sanitizeUntrustedText`)
 * - Labels source trust tier (`OFFICIAL_EXCHANGE`, `REGULATORY`, `REPUTABLE_NEWS`, `UNVERIFIED_SOCIAL`)
 * - Deduplicates via normalized title fingerprints
 * - Maps directly & indirectly affected NSE symbols & sectors
 * - Assigns P1 / P2 / P3 / P4 priority + historical analogue lookup + already-priced-in assessment
 */

import {
  sanitizeUntrustedText,
  classifyEventCategory,
  findHistoricalEventAnalogues,
  assessPricedInStatus,
  type EventCategory,
  type SourceTrustTier,
  type AlertPriority,
  type PricedInStatus,
  type HistoricalEventAnalysisResult,
} from "../src/lib/fourLayerEngine";
import type { ProviderHealthStatus } from "./mcpClient";

export interface NewsTechnicalValidation {
  validated: boolean;
  symbolChecked: string | null;
  priceResponsePct: number | null;
  volumeRatio: number | null;
  vwapAligned: boolean | null;
  signalAllowed: boolean;
  statusLabel:
    | "TECHNICAL_CONFIRMED"
    | "HEADLINE_ONLY_NO_SIGNAL"
    | "PRICE_CONFLICTS_NEWS"
    | "NO_LIVE_OHLCV";
  reason: string;
}

export interface NewsOhlcvSnapshot {
  changePct: number | null;
  lastClose: number;
  vwap: number | null;
  volumeRatio: number | null;
  atrPct: number | null;
  preEvent5dReturnPct?: number | null;
}

export interface VerifiedNewsEvent {
  id: string;
  headline: string;
  summary: string;
  source: string;
  sourceUrl: string;
  trustTier: SourceTrustTier;
  publishedAt: string;
  detectedAt: string;
  eventType: EventCategory;
  priority: AlertPriority;
  materialityScore: number; // 1..10
  directSymbols: string[];
  indirectSymbols: string[];
  relatedStocks: string[];
  beneficiaries: string[];
  negativelyAffected: string[];
  sector: string;
  scope: "INDIAN_CORPORATE" | "INDIAN_REGULATORY" | "GLOBAL_MACRO";
  expectedDirection: "BULLISH" | "BEARISH" | "NEUTRAL";
  pricedInStatus: PricedInStatus;
  pricedInRationale: string;
  historicalAnalogues: HistoricalEventAnalysisResult;
  shortTermImplication: string;
  longerTermImplication: string;
  impactHorizon: "SHORT_TERM" | "LONGER_TERM" | "BOTH";
  estimatedIntradayImpactPct: number | null;
  expectedHorizon: string;
  technicalValidation: NewsTechnicalValidation;
  isActionable: boolean;
}

export const newsProviderHealth: ProviderHealthStatus = {
  id: "verified-news-aggregator",
  name: "Multi-Source Verified News (RBI / SEBI / GDELT / Financial RSS)",
  role: "Live Corporate Filings, Regulatory Releases & Global Macro Catalysts",
  status: "DISCONNECTED",
  isDelayed: false,
  delayNotice: "Live multi-source RSS + GDELT Doc 2.0 + optional Marketaux",
  latencyMs: null,
  lastSuccessAt: null,
  lastError: null,
  requestsTotal: 0,
  errorCount: 0,
  cacheHits: 0,
};

const NSE_ENTITY_DICTIONARY: Array<{
  symbol: string;
  sector: string;
  aliases: RegExp;
}> = [
  { symbol: "RELIANCE", sector: "Energy", aliases: /\breliance\s+industries|\bril\b|\bjio\b|\breliance\s+retail/i },
  { symbol: "TCS", sector: "IT", aliases: /\btcs\b|tata\s+consultancy/i },
  { symbol: "INFY", sector: "IT", aliases: /\binfosys\b|\binfy\b/i },
  { symbol: "HDFCBANK", sector: "Banking", aliases: /\bhdfc\s+bank|\bhdfcbank\b/i },
  { symbol: "ICICIBANK", sector: "Banking", aliases: /\bicici\s+bank|\bicicibank\b/i },
  { symbol: "SBIN", sector: "Banking", aliases: /\bstate\s+bank\s+of\s+india|\bsbi\b|\bsbin\b/i },
  { symbol: "KOTAKBANK", sector: "Banking", aliases: /\bkotak\s+mahindra|\bkotakbank\b/i },
  { symbol: "AXISBANK", sector: "Banking", aliases: /\baxis\s+bank|\baxisbank\b/i },
  { symbol: "INDUSINDBK", sector: "Banking", aliases: /\bindusind\s+bank|\bindusindbk\b/i },
  { symbol: "PNB", sector: "Banking", aliases: /\bpunjab\s+national\s+bank|\bpnb\b/i },
  { symbol: "BANKBARODA", sector: "Banking", aliases: /\bbank\s+of\s+baroda|\bbankbaroda\b/i },
  { symbol: "CANBK", sector: "Banking", aliases: /\bcanara\s+bank|\bcanbk\b/i },
  { symbol: "FEDERALBNK", sector: "Banking", aliases: /\bfederal\s+bank|\bfederalbnk\b/i },
  { symbol: "IDFCFIRSTB", sector: "Banking", aliases: /\bidfc\s+first\s+bank|\bidfcfirstb\b/i },
  { symbol: "BAJFINANCE", sector: "Financials", aliases: /\bbajaj\s+finance|\bbajfinance\b/i },
  { symbol: "JIOFIN", sector: "Financials", aliases: /\bjio\s+financial|\bjiofin\b/i },
  { symbol: "PFC", sector: "Financials", aliases: /\bpower\s+finance\s+corp|\bpfc\s+shares/i },
  { symbol: "RECLTD", sector: "Financials", aliases: /\brec\s+limited|\brec\s+ltd|\brecltd\b/i },
  { symbol: "IRFC", sector: "Financials", aliases: /\birfc\b|indian\s+railway\s+finance/i },
  { symbol: "BHARTIARTL", sector: "Telecom", aliases: /\bbharti\s+airtel|\bairtel\b/i },
  { symbol: "LT", sector: "Infrastructure", aliases: /\blarsen\s*&?\s*toubro|\bl&t\b/i },
  { symbol: "RVNL", sector: "Infrastructure", aliases: /\brvnl\b|rail\s+vikas\s+nigam/i },
  { symbol: "BHEL", sector: "Infrastructure", aliases: /\bbhel\b|bharat\s+heavy\s+electricals/i },
  { symbol: "SIEMENS", sector: "Infrastructure", aliases: /\bsiemens\s+india|\bsiemens\s+ltd/i },
  { symbol: "ABB", sector: "Infrastructure", aliases: /\babb\s+india/i },
  { symbol: "ITC", sector: "FMCG", aliases: /\bitc\s+ltd|\bitc\s+limited|\bitc\s+shares/i },
  { symbol: "HINDUNILVR", sector: "FMCG", aliases: /\bhindustan\s+unilever|\bhul\b/i },
  { symbol: "NESTLEIND", sector: "FMCG", aliases: /\bnestle\s+india|\bnestleind\b/i },
  { symbol: "BRITANNIA", sector: "FMCG", aliases: /\bbritannia\s+industries|\bbritannia\b/i },
  { symbol: "DABUR", sector: "FMCG", aliases: /\bdabur\b/i },
  { symbol: "SUNPHARMA", sector: "Pharma", aliases: /\bsun\s+pharma|\bsunpharma\b/i },
  { symbol: "DRREDDY", sector: "Pharma", aliases: /\bdr\.?\s+reddy|\bdrreddy\b/i },
  { symbol: "CIPLA", sector: "Pharma", aliases: /\bcipla\b/i },
  { symbol: "LUPIN", sector: "Pharma", aliases: /\blupin\b/i },
  { symbol: "AUROPHARMA", sector: "Pharma", aliases: /\baurobindo\s+pharma|\bauropharma\b/i },
  { symbol: "TATAMOTORS", sector: "Auto", aliases: /\btata\s+motors|\bjlr\b/i },
  { symbol: "MARUTI", sector: "Auto", aliases: /\bmaruti\s+suzuki|\bmaruti\b/i },
  { symbol: "M&M", sector: "Auto", aliases: /\bmahindra\s*&\s*mahindra|\bm&m\b/i },
  { symbol: "BAJAJ-AUTO", sector: "Auto", aliases: /\bbajaj\s+auto/i },
  { symbol: "EICHERMOT", sector: "Auto", aliases: /\beicher\s+motors|\broyal\s+enfield/i },
  { symbol: "HEROMOTOCO", sector: "Auto", aliases: /\bhero\s+motocorp/i },
  { symbol: "TATASTEEL", sector: "Metals", aliases: /\btata\s+steel|\btatasteel\b/i },
  { symbol: "HINDALCO", sector: "Metals", aliases: /\bhindalco\b/i },
  { symbol: "JSWSTEEL", sector: "Metals", aliases: /\bjsw\s+steel|\bjswsteel\b/i },
  { symbol: "SAIL", sector: "Metals", aliases: /\bsteel\s+authority\s+of\s+india|\bsail\s+shares/i },
  { symbol: "VEDL", sector: "Metals", aliases: /\bvedanta\b|\bvedl\b/i },
  { symbol: "COALINDIA", sector: "Energy", aliases: /\bcoal\s+india|\bcoalindia\b/i },
  { symbol: "BEL", sector: "Defence", aliases: /\bbharat\s+electronics|\bbel\s+shares|\bbel\s+bags/i },
  { symbol: "HAL", sector: "Defence", aliases: /\bhindustan\s+aeronautics|\bhal\s+shares|\bhal\s+bags/i },
  { symbol: "NTPC", sector: "Power", aliases: /\bntpc\b/i },
  { symbol: "POWERGRID", sector: "Power", aliases: /\bpower\s+grid|\bpowergrid\b/i },
  { symbol: "TATAPOWER", sector: "Power", aliases: /\btata\s+power|\btatapower\b/i },
  { symbol: "SUZLON", sector: "Power", aliases: /\bsuzlon\b/i },
  { symbol: "ADANIENT", sector: "Infrastructure", aliases: /\badani\s+enterprises|\badani\s+group/i },
  { symbol: "ADANIPORTS", sector: "Infrastructure", aliases: /\badani\s+ports/i },
  { symbol: "ONGC", sector: "Energy", aliases: /\bongc\b/i },
  { symbol: "BPCL", sector: "Energy", aliases: /\bbpcl\b|bharat\s+petroleum/i },
  { symbol: "IOC", sector: "Energy", aliases: /\bindian\s+oil|\bioc\s+shares/i },
  { symbol: "GAIL", sector: "Energy", aliases: /\bgail\s+india|\bgail\s+shares/i },
  { symbol: "WIPRO", sector: "IT", aliases: /\bwipro\b/i },
  { symbol: "HCLTECH", sector: "IT", aliases: /\bhcl\s*tech/i },
  { symbol: "TECHM", sector: "IT", aliases: /\btech\s+mahindra|\btechm\b/i },
  { symbol: "LTIM", sector: "IT", aliases: /\bltimindtree|\bltim\b/i },
  { symbol: "TITAN", sector: "Consumer", aliases: /\btitan\s+company|\btitan\s+shares/i },
  { symbol: "TRENT", sector: "Consumer", aliases: /\btrent\s+ltd|\btrent\s+shares|\bzudio\b/i },
  { symbol: "ETERNAL", sector: "Consumer", aliases: /\bzomato\b|\beternal\s+ltd|\bblinkit\b/i },
  { symbol: "ASIANPAINT", sector: "Consumer", aliases: /\basian\s+paints|\basianpaint\b/i },
  { symbol: "DLF", sector: "Realty", aliases: /\bdlf\s+ltd|\bdlf\s+shares|\bdlf\s+sales/i },
  { symbol: "ULTRACEMCO", sector: "Infrastructure", aliases: /\bultratech\s+cement|\bultracemco\b/i },
];

function mapSymbolsAndSector(text: string): {
  directSymbols: string[];
  indirectSymbols: string[];
  relatedStocks: string[];
  sector: string;
  beneficiaries: string[];
  negativelyAffected: string[];
} {
  const directSymbols: string[] = [];
  let sector = "Broad Market";

  for (const entry of NSE_ENTITY_DICTIONARY) {
    if (entry.aliases.test(text)) {
      directSymbols.push(entry.symbol);
      if (sector === "Broad Market") sector = entry.sector;
    }
  }

  const lower = text.toLowerCase();
  let indirectSymbols: string[] = [];
  let beneficiaries: string[] = [...directSymbols];
  let negativelyAffected: string[] = [];

  if (/crude|brent|oil\s+price|opec/.test(lower)) {
    sector = "Energy";
    indirectSymbols = ["ONGC", "BPCL", "IOC", "RELIANCE", "ASIANPAINT"];
    if (/surge|jump|rise|rally|spike/.test(lower)) {
      beneficiaries = ["ONGC", "RELIANCE"];
      negativelyAffected = ["BPCL", "IOC", "ASIANPAINT"];
    } else if (/fall|drop|slump|ease/.test(lower)) {
      beneficiaries = ["BPCL", "IOC", "ASIANPAINT"];
      negativelyAffected = ["ONGC"];
    }
  } else if (/rbi|repo\s+rate|crr|liquidity|banking|nbfc/.test(lower)) {
    sector = "Banking";
    indirectSymbols = ["HDFCBANK", "ICICIBANK", "SBIN", "BAJFINANCE", "BANKBARODA"];
    if (/cut|ease|inject|boost/.test(lower)) {
      beneficiaries = ["HDFCBANK", "ICICIBANK", "SBIN", "BAJFINANCE"];
    } else if (/hike|tighten|penalty|curb/.test(lower)) {
      negativelyAffected = directSymbols.length > 0 ? directSymbols : ["HDFCBANK", "BAJFINANCE"];
    }
  } else if (/us\s+fed|fomc|tariff|dollar|rupee|nasdaq|us\s+it/.test(lower)) {
    sector = "IT";
    indirectSymbols = ["TCS", "INFY", "HCLTECH", "WIPRO", "TECHM"];
  } else if (/china|steel|metal|copper|aluminium/.test(lower)) {
    sector = "Metals";
    indirectSymbols = ["TATASTEEL", "HINDALCO", "JSWSTEEL", "SAIL"];
  } else if (/defence|ministry\s+of\s+defence|armed\s+forces/.test(lower)) {
    sector = "Defence";
    indirectSymbols = ["HAL", "BEL"];
  } else if (/pharma|usfda|drug|fda/.test(lower)) {
    sector = "Pharma";
    indirectSymbols = ["SUNPHARMA", "DRREDDY", "CIPLA", "LUPIN"];
  } else if (/railway|rail\s+order|metro\s+project|infra\s+capex/.test(lower)) {
    sector = "Infrastructure";
    indirectSymbols = ["LT", "RVNL", "IRFC", "BHEL"];
  } else if (/power\s+demand|renewable|solar|wind|grid/.test(lower)) {
    sector = "Power";
    indirectSymbols = ["NTPC", "POWERGRID", "TATAPOWER", "SUZLON"];
  }

  const dedupDirect = Array.from(new Set(directSymbols));
  const dedupIndirect = Array.from(new Set(indirectSymbols.filter((s) => !dedupDirect.includes(s))));
  const relatedStocks = Array.from(
    new Set([...dedupDirect, ...dedupIndirect, ...beneficiaries, ...negativelyAffected])
  ).slice(0, 8);

  return {
    directSymbols: dedupDirect,
    indirectSymbols: dedupIndirect,
    relatedStocks,
    sector,
    beneficiaries: Array.from(new Set(beneficiaries)),
    negativelyAffected: Array.from(new Set(negativelyAffected)),
  };
}

function inferDirectionAndMateriality(
  text: string,
  trustTier: SourceTrustTier,
  eventType: EventCategory
): {
  direction: "BULLISH" | "BEARISH" | "NEUTRAL";
  materiality: number;
  priority: AlertPriority;
} {
  const lower = text.toLowerCase();
  const bullMatches = (
    lower.match(
      /\b(surge|jump|beat|bags\s+order|order\s+win|awarded|record\s+profit|upgrade|buyback|bonus|stimulus|rate\s+cut|crr\s+cut|approval|expansion|raises\s+guidance|rally|strong\s+growth|promoter\s+buys|stake\s+buy|strategic\s+acquisition|margin\s+expansion|block\s+deal\s+buy)\b/g
    ) ?? []
  ).length;
  const bearMatches = (
    lower.match(
      /\b(slump|drop|miss|net\s+loss|penalty|ban|probe|warning\s+letter|oai|downgrade|tariff\s+hike|cuts\s+guidance|default|fraud|crash|selloff|weak\s+margin|curb|promoter\s+pledge|dilution|qip\s+discount|tax\s+demand|sebi\s+show\s+cause|recall|plant\s+shutdown|fire\s+incident|resigns\s+abruptly)\b/g
    ) ?? []
  ).length;

  const direction: "BULLISH" | "BEARISH" | "NEUTRAL" =
    bullMatches > bearMatches ? "BULLISH" : bearMatches > bullMatches ? "BEARISH" : "NEUTRAL";

  let materiality = 5;
  if (trustTier === "OFFICIAL_EXCHANGE" || trustTier === "REGULATORY") materiality += 2;
  if (
    eventType === "REGULATORY_ACTION" ||
    eventType === "RBI_MACRO_RATE" ||
    eventType === "ORDER_WIN" ||
    eventType === "EARNINGS_BEAT" ||
    eventType === "EARNINGS_MISS" ||
    eventType === "MERGER_ACQUISITION" ||
    eventType === "CORPORATE_GOVERNANCE"
  ) {
    materiality += 2;
  }
  if (/₹\s*\d{3,}|crore|billion|\$\d+|bps|usfda|sebi|rbi|qip|acquisition|merger|block\s+deal/i.test(text)) {
    materiality += 1;
  }
  materiality = Math.max(1, Math.min(10, materiality));

  const priority: AlertPriority =
    materiality >= 9
      ? "P1"
      : materiality >= 7
        ? "P2"
        : materiality >= 5
          ? "P3"
          : "P4";

  return { direction, materiality, priority };
}

function parseRssItems(
  xml: string,
  defaultSource: string,
  trustTier: SourceTrustTier,
  scope: VerifiedNewsEvent["scope"]
): Array<{
  headline: string;
  summary: string;
  source: string;
  sourceUrl: string;
  publishedAt: string;
  trustTier: SourceTrustTier;
  scope: VerifiedNewsEvent["scope"];
}> {
  const items: Array<{
    headline: string;
    summary: string;
    source: string;
    sourceUrl: string;
    publishedAt: string;
    trustTier: SourceTrustTier;
    scope: VerifiedNewsEvent["scope"];
  }> = [];

  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const getTag = (tag: string) => {
      const m = new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, "i").exec(block);
      return m ? m[1].trim() : "";
    };

    const rawTitle = getTag("title")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
    const rawDesc = getTag("description")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
    const link = getTag("link");
    const pubDate = getTag("pubDate");
    const sourceTag = getTag("source") || defaultSource;

    const headline = sanitizeUntrustedText(rawTitle, 220);
    const summary = sanitizeUntrustedText(rawDesc || rawTitle, 360);
    if (!headline || headline.length < 12) continue;

    const parsedDate = Date.parse(pubDate);
    const publishedAt = Number.isFinite(parsedDate)
      ? new Date(parsedDate).toISOString()
      : new Date().toISOString();

    items.push({
      headline,
      summary,
      source: sanitizeUntrustedText(sourceTag, 60) || defaultSource,
      sourceUrl: link.startsWith("http") ? link : "",
      publishedAt,
      trustTier,
      scope,
    });
  }
  return items;
}

function fingerprintHeadline(headline: string): string {
  return headline
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 7)
    .join("-");
}

let newsCache: { items: VerifiedNewsEvent[]; expiresAt: number } | null = null;

/**
 * Fetches, verifies, sanitizes, deduplicates, maps symbols, and enriches real financial & regulatory news.
 */
export async function fetchVerifiedLiveNews(forceRefresh = false): Promise<{
  events: VerifiedNewsEvent[];
  fetchedAt: string;
  sourcesQueried: string[];
  sourcesSucceeded: string[];
}> {
  if (!forceRefresh && newsCache && newsCache.expiresAt > Date.now()) {
    newsProviderHealth.cacheHits++;
    return {
      events: newsCache.items,
      fetchedAt: newsProviderHealth.lastSuccessAt ?? new Date().toISOString(),
      sourcesQueried: ["RBI RSS", "SEBI RSS", "Google Finance India RSS", "GDELT Global Macro"],
      sourcesSucceeded: ["Cache"],
    };
  }

  const t0 = Date.now();
  newsProviderHealth.requestsTotal++;
  const sourcesQueried: string[] = [
    "RBI Official Press Releases",
    "SEBI Regulatory Feed",
    "Google News NSE/BSE Corporate",
    "Google News Global Macro India",
    "GDELT 2.0 Global Market Events",
  ];
  const sourcesSucceeded: string[] = [];

  const fetchWithTimeout = async (url: string, timeoutMs = 8_000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "PredictWise-NewsBot/2.0" },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  };

  type RawItem = {
    headline: string;
    summary: string;
    source: string;
    sourceUrl: string;
    publishedAt: string;
    trustTier: SourceTrustTier;
    scope: VerifiedNewsEvent["scope"];
  };

  const rawCollectors: Array<Promise<RawItem[]>> = [
    // 1. RBI Official Press Releases RSS
    fetchWithTimeout("https://www.rbi.org.in/pressreleases_rss.xml")
      .then((xml) => {
        sourcesSucceeded.push("RBI Official Press Releases");
        return parseRssItems(xml, "RBI Official", "REGULATORY", "INDIAN_REGULATORY").slice(0, 8);
      })
      .catch(() => []),

    // 2. SEBI Regulatory RSS
    fetchWithTimeout("https://www.sebi.gov.in/sebirss.xml")
      .then((xml) => {
        sourcesSucceeded.push("SEBI Regulatory Feed");
        return parseRssItems(xml, "SEBI Official", "REGULATORY", "INDIAN_REGULATORY").slice(0, 8);
      })
      .catch(() => []),

    // 3. Google News India NSE/BSE Corporate Filings, Earnings, Orders
    fetchWithTimeout(
      "https://news.google.com/rss/search?q=(NSE+OR+BSE+OR+Nifty+OR+Reliance+OR+TCS+OR+HDFC+OR+Infosys+OR+ICICI)+(earnings+OR+order+OR+results+OR+dividend+OR+SEBI+OR+RBI)&hl=en-IN&gl=IN&ceid=IN:en"
    )
      .then((xml) => {
        sourcesSucceeded.push("Google News NSE/BSE Corporate");
        return parseRssItems(xml, "Indian Financial Press", "REPUTABLE_NEWS", "INDIAN_CORPORATE").slice(0, 18);
      })
      .catch(() => []),

    // 4. Google News Global Macro impacting Indian Equities (Fed, Crude, Tariffs, Geopolitics, China)
    fetchWithTimeout(
      "https://news.google.com/rss/search?q=(Federal+Reserve+OR+Brent+crude+OR+US+tariffs+OR+China+stimulus+OR+rupee)+(India+markets+OR+Nifty+OR+Sensex)&hl=en-IN&gl=IN&ceid=IN:en"
    )
      .then((xml) => {
        sourcesSucceeded.push("Google News Global Macro India");
        return parseRssItems(xml, "Global Macro Wire", "REPUTABLE_NEWS", "GLOBAL_MACRO").slice(0, 10);
      })
      .catch(() => []),

    // 5. GDELT 2.0 Doc API for real global macro & India market catalysts
    fetchWithTimeout(
      "https://api.gdeltproject.org/api/v2/doc/doc?query=(Nifty+OR+Sensex+OR+RBI+OR+NSE+India+OR+Brent+crude)&mode=ArtList&maxrecords=10&format=json"
    )
      .then((text) => {
        const json = JSON.parse(text) as {
          articles?: Array<{ title?: string; url?: string; domain?: string; seendate?: string }>;
        };
        if (Array.isArray(json.articles) && json.articles.length > 0) {
          sourcesSucceeded.push("GDELT 2.0 Global Market Events");
          return json.articles.slice(0, 8).map((a) => {
            const iso =
              a.seendate && a.seendate.length >= 14
                ? `${a.seendate.slice(0, 4)}-${a.seendate.slice(4, 6)}-${a.seendate.slice(6, 8)}T${a.seendate.slice(9, 11)}:${a.seendate.slice(11, 13)}:00Z`
                : new Date().toISOString();
            const headline = sanitizeUntrustedText(a.title ?? "", 220);
            return {
              headline,
              summary: headline,
              source: sanitizeUntrustedText(a.domain ?? "GDELT Wire", 50),
              sourceUrl: a.url ?? "",
              publishedAt: iso,
              trustTier: "REPUTABLE_NEWS" as SourceTrustTier,
              scope: "GLOBAL_MACRO" as const,
            };
          });
        }
        return [];
      })
      .catch(() => []),
  ];

  // Optional 6. Marketaux API when configured via server env
  if (process.env.MARKETAUX_API_KEY) {
    sourcesQueried.push("Marketaux Financial News API");
    rawCollectors.push(
      fetchWithTimeout(
        `https://api.marketaux.com/v1/news/all?countries=in&filter_entities=true&limit=10&api_token=${encodeURIComponent(process.env.MARKETAUX_API_KEY)}`
      )
        .then((text) => {
          const json = JSON.parse(text) as {
            data?: Array<{ title?: string; description?: string; source?: string; url?: string; published_at?: string }>;
          };
          if (Array.isArray(json.data)) {
            sourcesSucceeded.push("Marketaux Financial News API");
            return json.data.map((d) => ({
              headline: sanitizeUntrustedText(d.title ?? "", 220),
              summary: sanitizeUntrustedText(d.description ?? d.title ?? "", 360),
              source: sanitizeUntrustedText(d.source ?? "Marketaux", 60),
              sourceUrl: d.url ?? "",
              publishedAt: d.published_at ?? new Date().toISOString(),
              trustTier: "REPUTABLE_NEWS" as SourceTrustTier,
              scope: "INDIAN_CORPORATE" as const,
            }));
          }
          return [];
        })
        .catch(() => [])
    );
  }

  const collected = (await Promise.all(rawCollectors)).flat();
  const seenFingerprints = new Set<string>();
  const detectedAt = new Date().toISOString();
  const events: VerifiedNewsEvent[] = [];

  for (const item of collected) {
    if (!item.headline || item.headline.length < 14) continue;
    const fp = fingerprintHeadline(item.headline);
    if (!fp || seenFingerprints.has(fp)) continue;
    seenFingerprints.add(fp);

    const combinedText = `${item.headline} ${item.summary}`;
    const eventType = classifyEventCategory(combinedText);
    const mapping = mapSymbolsAndSector(combinedText);
    const { direction, materiality, priority } = inferDirectionAndMateriality(
      combinedText,
      item.trustTier,
      eventType
    );

    const primarySym = mapping.directSymbols[0] ?? mapping.indirectSymbols[0] ?? "NIFTY";
    const historicalAnalogues = findHistoricalEventAnalogues({
      symbol: primarySym,
      sector: mapping.sector,
      eventType,
      materialityScore: materiality,
    });

    const ageMinutes = Math.max(
      1,
      (Date.now() - Date.parse(item.publishedAt || detectedAt)) / 60_000
    );
    const pricedIn = assessPricedInStatus({
      preEvent5dReturnPct: 0,
      currentSessionChangePct: 0,
      atrPct: 1.8,
      expectedDirection: direction,
      minutesSincePublished: ageMinutes,
    });

    const impactHorizon: VerifiedNewsEvent["impactHorizon"] =
      eventType === "CAPEX_EXPANSION" || eventType === "MERGER_ACQUISITION"
        ? "LONGER_TERM"
        : eventType === "ORDER_WIN" ||
            eventType === "RBI_MACRO_RATE" ||
            eventType === "GLOBAL_MACRO_TARIFF_CRUDE" ||
            eventType === "EARNINGS_BEAT" ||
            eventType === "EARNINGS_MISS"
          ? "BOTH"
          : "SHORT_TERM";

    // Phase 11 rule: NEVER generate BUY/SHORT signals from headlines alone.
    // Raw unvalidated headlines always start with `signalAllowed = false` and `isActionable = false`
    // until cross-checked against live verified OHLCV price/volume/VWAP reaction.
    const defaultTechnicalValidation: NewsTechnicalValidation = {
      validated: false,
      symbolChecked: mapping.directSymbols[0] ?? mapping.indirectSymbols[0] ?? null,
      priceResponsePct: null,
      volumeRatio: null,
      vwapAligned: null,
      signalAllowed: false,
      statusLabel: "HEADLINE_ONLY_NO_SIGNAL",
      reason:
        "Headline ingested without live OHLCV verification — news alone NEVER triggers a BUY/SHORT signal.",
    };

    events.push({
      id: `evt-${fp.slice(0, 32)}-${Date.parse(item.publishedAt || detectedAt) % 100000}`,
      headline: item.headline,
      summary: item.summary,
      source: item.source,
      sourceUrl: item.sourceUrl,
      trustTier: item.trustTier,
      publishedAt: item.publishedAt,
      detectedAt,
      eventType,
      priority,
      materialityScore: materiality,
      directSymbols: mapping.directSymbols,
      indirectSymbols: mapping.indirectSymbols,
      relatedStocks: mapping.relatedStocks,
      beneficiaries: mapping.beneficiaries,
      negativelyAffected: mapping.negativelyAffected,
      sector: mapping.sector,
      scope: item.scope,
      expectedDirection: direction,
      pricedInStatus: pricedIn.status,
      pricedInRationale: pricedIn.rationale,
      historicalAnalogues,
      shortTermImplication:
        direction === "BULLISH"
          ? `Potential positive catalyst for ${primarySym} (${mapping.sector}); verify live VWAP/volume breakout before entry.`
          : direction === "BEARISH"
            ? `Potential downside pressure on ${primarySym} (${mapping.sector}); avoid catching falling knives without support reclaim.`
            : `Monitor price/volume reaction in ${mapping.sector} before assigning directional bias.`,
      longerTermImplication:
        eventType === "ORDER_WIN" || eventType === "CAPEX_EXPANSION"
          ? "Multi-quarter revenue visibility dependent on execution margins and working capital cycle."
          : eventType === "RBI_MACRO_RATE" || eventType === "GLOBAL_MACRO_TARIFF_CRUDE"
            ? "Macro liquidity/cost transmission plays out over 1–3 quarters across sector multiples."
            : "Evaluate sustained earnings revisions over next 1–2 quarterly filings.",
      impactHorizon,
      estimatedIntradayImpactPct: null,
      expectedHorizon:
        eventType === "RBI_MACRO_RATE" || eventType === "GLOBAL_MACRO_TARIFF_CRUDE"
          ? "Intraday volatility spike + 1–5 sessions drift"
          : "First 15–60 mins reaction + EOD/next-session follow-through",
      technicalValidation: defaultTechnicalValidation,
      isActionable: false,
    });
  }

  // Sort by priority (P1 first) then recency
  const priorityRank: Record<AlertPriority, number> = { P1: 1, P2: 2, P3: 3, P4: 4 };
  events.sort((a, b) => {
    const pDiff = priorityRank[a.priority] - priorityRank[b.priority];
    if (pDiff !== 0) return pDiff;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });

  const latencyMs = Date.now() - t0;
  newsProviderHealth.latencyMs = latencyMs;
  if (sourcesSucceeded.length > 0) {
    newsProviderHealth.status = sourcesSucceeded.length >= 2 ? "HEALTHY" : "DEGRADED";
    newsProviderHealth.lastSuccessAt = detectedAt;
    newsProviderHealth.lastError = null;
  } else {
    newsProviderHealth.status = "DISCONNECTED";
    newsProviderHealth.errorCount++;
    newsProviderHealth.lastError = "All external news RSS/API feeds failed to respond";
  }

  const trimmed = events.slice(0, 40);
  newsCache = { items: trimmed, expiresAt: Date.now() + 90_000 };

  return {
    events: trimmed,
    fetchedAt: detectedAt,
    sourcesQueried,
    sourcesSucceeded,
  };
}

/**
 * Helper to derive a compact OHLCV snapshot from closed 5m/15m/1d candles
 * for Phase 11 news-vs-price validation without extra API calls.
 */
export function buildNewsOhlcvSnapshotFromCandles(
  candles: Array<{ close: number; high: number; low: number; volume: number }>,
  changePct: number | null
): NewsOhlcvSnapshot | null {
  if (!candles || candles.length === 0) return null;
  const last = candles[candles.length - 1];
  const recent = candles.slice(-20);
  let tpvSum = 0;
  let volSum = 0;
  let rangePctSum = 0;
  for (const c of recent) {
    const tp = (c.high + c.low + c.close) / 3;
    tpvSum += tp * c.volume;
    volSum += c.volume;
    if (c.close > 0) {
      rangePctSum += ((c.high - c.low) / c.close) * 100;
    }
  }
  const vwap = volSum > 0 ? tpvSum / volSum : null;
  const avgVol = recent.length > 1 ? (volSum - last.volume) / (recent.length - 1) : 0;
  const volumeRatio = avgVol > 0 ? Math.round((last.volume / avgVol) * 100) / 100 : null;
  const avgBarRangePct = recent.length > 0 ? rangePctSum / recent.length : 0.4;
  // Approximate daily ATR% from intraday bar range (capped realistically)
  const atrPct = Math.max(0.6, Math.min(8, Math.round(avgBarRangePct * 4.5 * 100) / 100));

  return {
    changePct,
    lastClose: last.close,
    vwap: vwap !== null ? Math.round(vwap * 100) / 100 : null,
    volumeRatio,
    atrPct,
  };
}

/**
 * Phase 11 — News-vs-OHLCV Technical Validation & Priced-In Assessment:
 * Cross-checks every news event against real cached OHLCV price change, session VWAP,
 * relative volume, and ATR%. Enforces strict rule:
 *   NEVER allow BUY/SHORT signals from headlines alone — technical & volume confirmation required.
 */
export function enrichNewsEventsWithOhlcv(
  events: VerifiedNewsEvent[],
  ohlcvBySymbol: Record<string, NewsOhlcvSnapshot>,
  nowMs = Date.now()
): VerifiedNewsEvent[] {
  return events.map((event) => {
    const candidateSymbols = [
      ...event.directSymbols,
      ...event.beneficiaries,
      ...event.negativelyAffected,
      ...event.indirectSymbols,
    ];
    let matchedSymbol: string | null = null;
    let snap: NewsOhlcvSnapshot | null = null;
    for (const sym of candidateSymbols) {
      const upper = sym.toUpperCase();
      if (ohlcvBySymbol[upper]) {
        matchedSymbol = upper;
        snap = ohlcvBySymbol[upper];
        break;
      }
    }

    if (!snap || !matchedSymbol) {
      return {
        ...event,
        technicalValidation: {
          validated: false,
          symbolChecked: candidateSymbols[0] ?? null,
          priceResponsePct: null,
          volumeRatio: null,
          vwapAligned: null,
          signalAllowed: false,
          statusLabel: "NO_LIVE_OHLCV",
          reason:
            "No live OHLCV snapshot cached for affected symbol — treated as headline context only (no BUY/SHORT signal).",
        },
        isActionable: false,
      };
    }

    const changePct = snap.changePct ?? 0;
    const atrPct = snap.atrPct ?? 1.8;
    const ageMinutes = Math.max(
      1,
      (nowMs - Date.parse(event.publishedAt || event.detectedAt)) / 60_000
    );

    const pricedIn = assessPricedInStatus({
      preEvent5dReturnPct: snap.preEvent5dReturnPct ?? 0,
      currentSessionChangePct: changePct,
      atrPct,
      expectedDirection: event.expectedDirection,
      minutesSincePublished: ageMinutes,
    });

    const vwapAligned =
      snap.vwap !== null
        ? event.expectedDirection === "BULLISH"
          ? snap.lastClose >= snap.vwap
          : event.expectedDirection === "BEARISH"
            ? snap.lastClose <= snap.vwap
            : null
        : null;

    const priceAligned =
      (event.expectedDirection === "BULLISH" && changePct >= 0.35) ||
      (event.expectedDirection === "BEARISH" && changePct <= -0.35);

    const priceConflicts =
      (event.expectedDirection === "BULLISH" && changePct <= -0.5) ||
      (event.expectedDirection === "BEARISH" && changePct >= 0.5);

    const volumeConfirmed = snap.volumeRatio !== null ? snap.volumeRatio >= 1.2 : false;

    let statusLabel: NewsTechnicalValidation["statusLabel"] = "HEADLINE_ONLY_NO_SIGNAL";
    let signalAllowed = false;
    let reason = "";

    if (event.expectedDirection === "NEUTRAL") {
      statusLabel = "HEADLINE_ONLY_NO_SIGNAL";
      signalAllowed = false;
      reason = "Neutral or ambiguous news impact — wait for directional price/volume structure.";
    } else if (priceConflicts) {
      statusLabel = "PRICE_CONFLICTS_NEWS";
      signalAllowed = false;
      reason = `${matchedSymbol} moved ${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}% against ${event.expectedDirection} headline — price action overrides news (no signal).`;
    } else if (
      priceAligned &&
      (vwapAligned === true || vwapAligned === null) &&
      volumeConfirmed &&
      pricedIn.status !== "OVEREXTENDED"
    ) {
      statusLabel = "TECHNICAL_CONFIRMED";
      signalAllowed = true;
      reason = `${matchedSymbol} confirms ${event.expectedDirection} catalyst (${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%, ${snap.volumeRatio?.toFixed(2)}x vol, VWAP aligned, ${pricedIn.status}).`;
    } else if (pricedIn.status === "OVEREXTENDED") {
      statusLabel = "HEADLINE_ONLY_NO_SIGNAL";
      signalAllowed = false;
      reason = `${matchedSymbol} already extended (${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}% vs ${atrPct.toFixed(1)}% ATR) — move largely priced in, chasing blocked.`;
    } else {
      statusLabel = "HEADLINE_ONLY_NO_SIGNAL";
      signalAllowed = false;
      reason = `${matchedSymbol} lacks full price/VWAP/volume confirmation (${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%, vol ${snap.volumeRatio !== null ? `${snap.volumeRatio.toFixed(2)}x` : "N/A"}) — headline alone cannot trigger BUY/SHORT.`;
    }

    const estimatedImpact =
      event.expectedDirection === "NEUTRAL"
        ? null
        : Math.round(
            Math.min(
              6,
              Math.max(0.4, (event.materialityScore / 10) * atrPct * 1.1)
            ) * 100
          ) / 100;

    return {
      ...event,
      pricedInStatus: pricedIn.status,
      pricedInRationale: pricedIn.rationale,
      estimatedIntradayImpactPct:
        estimatedImpact !== null
          ? event.expectedDirection === "BEARISH"
            ? -estimatedImpact
            : estimatedImpact
          : null,
      technicalValidation: {
        validated: true,
        symbolChecked: matchedSymbol,
        priceResponsePct: Math.round(changePct * 100) / 100,
        volumeRatio: snap.volumeRatio,
        vwapAligned,
        signalAllowed,
        statusLabel,
        reason,
      },
      isActionable:
        signalAllowed &&
        event.materialityScore >= 7 &&
        event.expectedDirection !== "NEUTRAL" &&
        pricedIn.status !== "OVEREXTENDED",
    };
  });
}
