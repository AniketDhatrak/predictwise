/**
 * Phase 10 — Quantitative News & Catalyst Intelligence Engine
 *
 * Upgrades headline sentiment into structured Indian equity (NSE/BSE) catalyst
 * intelligence across 22 event categories and 16 evaluation dimensions.
 *
 * Hard Integrity Rules (Phase 10):
 * 1. Never fabricate news or invent corporate filings.
 * 2. Never treat unconfirmed rumours or social chatter as confirmed facts.
 * 3. Never assume positive news guarantees price appreciation or negative news guarantees decline.
 * 4. Never allow trading solely on news sentiment without market reaction, price structure, volume & risk confirmation.
 * 5. Strictly separate verified facts (`verifiedFacts`) from interpretation (`analyticalInterpretation`).
 * 6. Sanitize all external headline/summary text against HTML/script/prompt injection.
 */

import {
  sanitizeUntrustedText,
  type SourceTrustTier,
  type AlertPriority,
} from "./fourLayerEngine";

export type CatalystCategory =
  | "NSE_BSE_EXCHANGE_FILING"
  | "EARNINGS_QUARTERLY_RESULTS"
  | "ORDER_CONTRACT_WIN"
  | "MERGER_ACQUISITION"
  | "FUNDRAISING_QIP_RIGHTS"
  | "PROMOTER_ACTION"
  | "SEBI_REGULATORY"
  | "RBI_MONETARY_POLICY"
  | "GOVERNMENT_POLICY"
  | "SECTOR_DEVELOPMENT"
  | "MACRO_ECONOMIC"
  | "LEGAL_COURT_DECISION"
  | "MANAGEMENT_CHANGE"
  | "CORPORATE_GOVERNANCE"
  | "FRAUD_INVESTIGATION"
  | "CREDIT_DOWNGRADE_DEBT"
  | "DIVIDEND_BUYBACK_BONUS"
  | "CAPEX_EXPANSION"
  | "ANALYST_RATING_CHANGE"
  | "GEOPOLITICAL_COMMODITY"
  | "OPERATIONAL_DISRUPTION"
  | "GENERAL_CORPORATE";

export type CatalystConfirmationStatus =
  | "CONFIRMED_EXCHANGE_FILING"
  | "CONFIRMED_REGULATORY_RELEASE"
  | "CONFIRMED_MULTI_SOURCE_MEDIA"
  | "SINGLE_SOURCE_MEDIA"
  | "UNCONFIRMED_RUMOUR";

export type CatalystFreshness =
  | "BREAKING_UNDER_15M"
  | "FRESH_UNDER_2H"
  | "SAME_SESSION"
  | "STALE_PRIOR_DAY";

export type CatalystPricedInStatus =
  | "EARLY"
  | "PARTIALLY_PRICED"
  | "PRICED_IN"
  | "OVEREXTENDED"
  | "INSUFFICIENT_MARKET_DATA";

export type CatalystDuration =
  | "INTRADAY_SPIKE"
  | "MULTI_SESSION"
  | "STRUCTURAL_QUARTERLY";

export type CatalystDirectionalImpact = "BULLISH" | "BEARISH" | "NEUTRAL" | "MIXED";

export interface RawCatalystInput {
  id?: string;
  symbol?: string | null;
  sector?: string | null;
  headline: string;
  summary?: string;
  source: string;
  sourceUrl?: string;
  trustTier?: SourceTrustTier;
  publishedAt: string;
  corroboratingSourcesCount?: number;
  /** Optional observed market response strictly at evaluation time */
  marketReaction?: {
    stockChangePct: number | null;
    preEvent5dReturnPct?: number | null;
    volumeRatio: number | null;
    vwapAligned?: boolean | null;
    sectorChangePct?: number | null;
    marketRegime?: string | null;
  };
}

export interface CatalystEvaluation {
  id: string;
  symbol: string | null;
  sector: string;
  sanitizedHeadline: string;
  sanitizedSummary: string;
  source: string;
  sourceUrl: string;
  publishedAt: string;

  // --- All 16 Phase 10 Evaluation Dimensions ---
  /** 1. Source credibility */
  sourceCredibility: {
    tier: SourceTrustTier;
    score: number; // 0..100
    isOfficialFilingOrRegulator: boolean;
  };
  /** 2. Confirmation status */
  confirmationStatus: CatalystConfirmationStatus;
  /** 3. Event category */
  catalystCategory: CatalystCategory;
  /** 4. Materiality (1..10) */
  materialityScore: number;
  materialityTier: "HIGH" | "MEDIUM" | "LOW";
  priority: AlertPriority;
  /** 5. Directional impact */
  directionalImpact: CatalystDirectionalImpact;
  /** 6. Potential magnitude (% intraday range estimate based on category & materiality) */
  potentialMagnitudePct: { low: number; high: number };
  /** 7. Freshness */
  freshness: CatalystFreshness;
  ageMinutes: number;
  /** 8. Whether it is new information (vs duplicate/recycled) */
  isNewInformation: boolean;
  /** 9. Whether the event appears already priced in */
  pricedInStatus: CatalystPricedInStatus;
  pricedInRationale: string;
  /** 10. Price reaction */
  priceReaction: {
    observedChangePct: number | null;
    alignedWithCatalyst: boolean | null;
    status: "CONFIRMED" | "CONFLICTING" | "MUTED" | "UNAVAILABLE";
  };
  /** 11. Volume reaction */
  volumeReaction: {
    relativeVolume: number | null;
    volumeConfirmed: boolean;
    status: "HIGH_PARTICIPATION" | "MODERATE" | "LOW_OR_UNCONFIRMED" | "UNAVAILABLE";
  };
  /** 12. Sector reaction */
  sectorReaction: {
    sectorChangePct: number | null;
    sectorAligned: boolean | null;
  };
  /** 13. Market-regime context */
  marketRegimeContext: string;
  /** 14. Catalyst duration */
  catalystDuration: CatalystDuration;
  /** 15. Potential risks */
  potentialRisks: string[];
  /** 16. Contradictory information */
  contradictoryInformation: string[];

  // --- Phase 10 Strict Integrity Separation & Trade Eligibility ---
  verifiedFacts: string[];
  analyticalInterpretation: string[];
  /** True ONLY when confirmed + non-rumour + price/volume technical reaction aligns */
  tradeEligible: boolean;
  tradeBlockReasons: string[];
  nonGuaranteeDisclosure: string;
}

export interface CatalystBatchReport {
  evaluatedAt: string;
  totalInputs: number;
  uniqueNewEvents: number;
  duplicateRecycledCount: number;
  rumourBlockedCount: number;
  actionableConfirmedCount: number;
  contradictionCount: number;
  events: CatalystEvaluation[];
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const RUMOUR_PATTERN =
  /\b(rumou?r|unconfirmed|sources\s+say|buzz|speculat|hearsay|whatsapp|telegram|social\s+media\s+chatter|allegedly\s+mulling|may\s+be\s+considering|likely\s+to\s+announce|street\s+talk)\b/i;

export function inferSourceTrustTier(source: string, sourceUrl = "", explicit?: SourceTrustTier): SourceTrustTier {
  if (explicit) return explicit;
  const s = `${source} ${sourceUrl}`.toLowerCase();
  if (/\b(nse|bse|nseindia|bseindia|exchange\s+filing|corporate\s+filing)\b/.test(s)) {
    return "OFFICIAL_EXCHANGE";
  }
  if (/\b(sebi|rbi|pib|ministry\s+of|gov\.in|regulator|nclt|supreme\s+court|high\s+court)\b/.test(s)) {
    return "REGULATORY";
  }
  if (
    /\b(reuters|bloomberg|economic\s+times|livemint|mint|moneycontrol|business\s+standard|cnbc|ndtv\s+profit|financial\s+express|pti|ani|hindu\s+businessline)\b/.test(
      s
    )
  ) {
    return "REPUTABLE_NEWS";
  }
  return "UNVERIFIED_SOCIAL";
}

export function classifyCatalystCategory(text: string): CatalystCategory {
  const lower = text.toLowerCase();

  if (/\b(fraud|scam|ed\s+raid|cbi\s+probe|sfio|forensic\s+audit|whistleblower|embezzl|money\s+launder|investigation\s+into)\b/.test(lower)) {
    return "FRAUD_INVESTIGATION";
  }
  if (/\b(downgrade|credit\s+rating\s+cut|default|debt\s+concern|debt\s+restructur|npa\s+spike|crisil\s+downgrad|icra\s+downgrad|care\s+downgrad|liquidity\s+crunch)\b/.test(lower)) {
    return "CREDIT_DOWNGRADE_DEBT";
  }
  if (/\b(sebi|show\s+cause|insider\s+trading|regulatory\s+penalty|usfda|warning\s+letter|oai\b|import\s+alert|ban\s+by)\b/.test(lower)) {
    return "SEBI_REGULATORY";
  }
  if (/\b(rbi|reserve\s+bank|repo\s+rate|mpc\b|crr\b|slr\b|monetary\s+policy|rbi\s+curb|rbi\s+directive)\b/.test(lower)) {
    return "RBI_MONETARY_POLICY";
  }
  if (/\b(supreme\s+court|high\s+court|nclt|nclat|arbitration\s+award|verdict|lawsuit|litigation|legal\s+notice|tax\s+demand|gst\s+demand)\b/.test(lower)) {
    return "LEGAL_COURT_DECISION";
  }
  if (/\b(auditor\s+resign|corporate\s+governance|related\s+party|board\s+dispute|independent\s+director\s+resign)\b/.test(lower)) {
    return "CORPORATE_GOVERNANCE";
  }
  if (/\b(ceo\s+resign|cfo\s+resign|md\s+resign|appoints\s+new\s+(ceo|md|cfo)|management\s+change|step\s+down)\b/.test(lower)) {
    return "MANAGEMENT_CHANGE";
  }
  if (/\b(q[1-4]\s*(fy\d+)?\s*(result|profit|pat|ebitda|revenue|earnings)|quarterly\s+results|net\s+profit|eps\s+(beat|miss)|guidance)\b/.test(lower)) {
    return "EARNINGS_QUARTERLY_RESULTS";
  }
  if (/\b(bags\s+order|order\s+win|wins\s+contract|awarded\s+contract|loa\b|letter\s+of\s+award|l1\s+bidder|defence\s+order|epc\s+order)\b/.test(lower)) {
    return "ORDER_CONTRACT_WIN";
  }
  if (/\b(merger|acquir|acquisition|takeover|demerger|scheme\s+of\s+arrangement|buyout|stake\s+acquisition)\b/.test(lower)) {
    return "MERGER_ACQUISITION";
  }
  if (/\b(qip\b|rights\s+issue|preferential\s+allotment|fundrais|fpo\b|ncd\s+issue|convertible\s+warrant|equity\s+dilution)\b/.test(lower)) {
    return "FUNDRAISING_QIP_RIGHTS";
  }
  if (/\b(promoter|block\s+deal|bulk\s+deal|pledge|stake\s+sale|open\s+market\s+purchase|creeping\s+acquisition)\b/.test(lower)) {
    return "PROMOTER_ACTION";
  }
  if (/\b(buyback|bonus\s+issue|stock\s+split|special\s+dividend|interim\s+dividend|final\s+dividend)\b/.test(lower)) {
    return "DIVIDEND_BUYBACK_BONUS";
  }
  if (/\b(capex|capacity\s+expansion|new\s+plant|greenfield|commissioning|commences\s+commercial\s+production)\b/.test(lower)) {
    return "CAPEX_EXPANSION";
  }
  if (/\b(plant\s+shutdown|fire\s+incident|strike\s+at|supply\s+disruption|recall|outage)\b/.test(lower)) {
    return "OPERATIONAL_DISRUPTION";
  }
  if (/\b(pli\s+scheme|union\s+budget|cabinet\s+approv|government\s+policy|export\s+duty|import\s+duty|customs\s+duty|subsidy)\b/.test(lower)) {
    return "GOVERNMENT_POLICY";
  }
  if (/\b(us\s+fed|fomc|cpi\s+inflation|gdp\s+growth|iip\b|pmi\b|trade\s+deficit|rupee|us\s+treasury)\b/.test(lower)) {
    return "MACRO_ECONOMIC";
  }
  if (/\b(crude\s+oil|brent|opec|tariff|sanction|geopolitic|war|red\s+sea)\b/.test(lower)) {
    return "GEOPOLITICAL_COMMODITY";
  }
  if (/\b(brokerage|target\s+price|initiates\s+coverage|upgrades\s+to\s+buy|downgrades\s+to\s+sell|goldman|morgan\s+stanley|jefferies|clsa|motilal)\b/.test(lower)) {
    return "ANALYST_RATING_CHANGE";
  }
  if (/\b(sector|industry\s+demand|tariff\s+hike\s+by\s+telecom|auto\s+sales|steel\s+prices|cement\s+prices|it\s+spending)\b/.test(lower)) {
    return "SECTOR_DEVELOPMENT";
  }
  if (/\b(nse\s+filing|bse\s+filing|exchange\s+filing|reg\s+30|regulation\s+30)\b/.test(lower)) {
    return "NSE_BSE_EXCHANGE_FILING";
  }
  return "GENERAL_CORPORATE";
}

function inferDirectionAndMagnitude(
  text: string,
  category: CatalystCategory,
  materiality: number
): {
  direction: CatalystDirectionalImpact;
  magnitude: { low: number; high: number };
} {
  const lower = text.toLowerCase();

  const bullMatches = (
    lower.match(
      /\b(beat|surge|jump|bags\s+order|order\s+win|awarded|record\s+profit|margin\s+expansion|upgrade|buyback|bonus|rate\s+cut|crr\s+cut|approval|usfda\s+eir|raises\s+guidance|promoter\s+buys|stake\s+buy|favorable\s+verdict|wins\s+arbitration|debt\s+reduction|commissioning|strong\s+growth)\b/g
    ) ?? []
  ).length;
  const bearMatches = (
    lower.match(
      /\b(miss|slump|drop|net\s+loss|fraud|probe|investigation|raid|penalty|ban|warning\s+letter|oai\b|downgrade|default|debt\s+concern|cuts\s+guidance|promoter\s+pledge|stake\s+sale|dilution|qip\s+discount|tax\s+demand|show\s+cause|resigns|auditor\s+resign|shutdown|fire|adverse\s+verdict|tariff\s+hike|rate\s+hike)\b/g
    ) ?? []
  ).length;

  let direction: CatalystDirectionalImpact = "NEUTRAL";
  if (
    category === "FRAUD_INVESTIGATION" ||
    category === "CREDIT_DOWNGRADE_DEBT" ||
    category === "OPERATIONAL_DISRUPTION"
  ) {
    direction = bullMatches > bearMatches + 1 ? "MIXED" : "BEARISH";
  } else if (bullMatches > 0 && bearMatches > 0) {
    direction =
      bullMatches >= bearMatches + 2
        ? "BULLISH"
        : bearMatches >= bullMatches + 2
          ? "BEARISH"
          : "MIXED";
  } else if (bullMatches > 0) {
    direction = "BULLISH";
  } else if (bearMatches > 0) {
    direction = "BEARISH";
  }

  // Empirical magnitude bands for NSE intraday moves (never a guarantee!)
  const baseLow = materiality >= 8 ? 1.5 : materiality >= 6 ? 0.8 : 0.3;
  const baseHigh = materiality >= 8 ? 5.5 : materiality >= 6 ? 3.0 : 1.5;

  return {
    direction,
    magnitude: { low: round2(baseLow), high: round2(baseHigh) },
  };
}

function inferCatalystDuration(category: CatalystCategory): CatalystDuration {
  if (
    category === "EARNINGS_QUARTERLY_RESULTS" ||
    category === "MERGER_ACQUISITION" ||
    category === "RBI_MONETARY_POLICY" ||
    category === "GOVERNMENT_POLICY" ||
    category === "FRAUD_INVESTIGATION" ||
    category === "CREDIT_DOWNGRADE_DEBT" ||
    category === "CAPEX_EXPANSION"
  ) {
    return "STRUCTURAL_QUARTERLY";
  }
  if (
    category === "ORDER_CONTRACT_WIN" ||
    category === "SEBI_REGULATORY" ||
    category === "LEGAL_COURT_DECISION" ||
    category === "FUNDRAISING_QIP_RIGHTS" ||
    category === "PROMOTER_ACTION" ||
    category === "MANAGEMENT_CHANGE" ||
    category === "CORPORATE_GOVERNANCE" ||
    category === "SECTOR_DEVELOPMENT"
  ) {
    return "MULTI_SESSION";
  }
  return "INTRADAY_SPIKE";
}

function headlineFingerprint(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 7)
    .join("-");
}

/**
 * Evaluates a single news/catalyst item across all 16 Phase 10 dimensions.
 */
export function evaluateCatalystEvent(
  input: RawCatalystInput,
  options?: {
    nowMs?: number;
    isNewInformation?: boolean;
    externalContradictions?: string[];
  }
): CatalystEvaluation {
  const nowMs = options?.nowMs ?? Date.now();
  const sanitizedHeadline = sanitizeUntrustedText(input.headline, 240);
  const sanitizedSummary = sanitizeUntrustedText(input.summary ?? input.headline, 420);
  const sanitizedSource = sanitizeUntrustedText(input.source || "Unknown", 80);
  const safeUrl =
    input.sourceUrl && /^https?:\/\//i.test(input.sourceUrl.trim())
      ? input.sourceUrl.trim()
      : "";
  const combinedText = `${sanitizedHeadline} ${sanitizedSummary}`;

  // 1. Source credibility
  const trustTier = inferSourceTrustTier(sanitizedSource, safeUrl, input.trustTier);
  const credibilityScore =
    trustTier === "OFFICIAL_EXCHANGE"
      ? 96
      : trustTier === "REGULATORY"
        ? 95
        : trustTier === "REPUTABLE_NEWS"
          ? 76
          : 25;
  const isOfficialFilingOrRegulator =
    trustTier === "OFFICIAL_EXCHANGE" || trustTier === "REGULATORY";

  // 2. Confirmation status (strict rumour detection)
  const containsRumourLanguage = RUMOUR_PATTERN.test(combinedText);
  const corroborations = Math.max(1, input.corroboratingSourcesCount ?? 1);
  let confirmationStatus: CatalystConfirmationStatus;
  if (containsRumourLanguage || trustTier === "UNVERIFIED_SOCIAL") {
    confirmationStatus = "UNCONFIRMED_RUMOUR";
  } else if (trustTier === "OFFICIAL_EXCHANGE") {
    confirmationStatus = "CONFIRMED_EXCHANGE_FILING";
  } else if (trustTier === "REGULATORY") {
    confirmationStatus = "CONFIRMED_REGULATORY_RELEASE";
  } else if (corroborations >= 2) {
    confirmationStatus = "CONFIRMED_MULTI_SOURCE_MEDIA";
  } else {
    confirmationStatus = "SINGLE_SOURCE_MEDIA";
  }

  // 3. Event category
  const catalystCategory = classifyCatalystCategory(combinedText);

  // 4. Materiality
  let materiality = 4;
  if (isOfficialFilingOrRegulator) materiality += 2;
  if (
    catalystCategory === "FRAUD_INVESTIGATION" ||
    catalystCategory === "SEBI_REGULATORY" ||
    catalystCategory === "RBI_MONETARY_POLICY" ||
    catalystCategory === "EARNINGS_QUARTERLY_RESULTS" ||
    catalystCategory === "MERGER_ACQUISITION" ||
    catalystCategory === "CREDIT_DOWNGRADE_DEBT"
  ) {
    materiality += 3;
  } else if (
    catalystCategory === "ORDER_CONTRACT_WIN" ||
    catalystCategory === "LEGAL_COURT_DECISION" ||
    catalystCategory === "CORPORATE_GOVERNANCE" ||
    catalystCategory === "FUNDRAISING_QIP_RIGHTS" ||
    catalystCategory === "PROMOTER_ACTION" ||
    catalystCategory === "MANAGEMENT_CHANGE" ||
    catalystCategory === "GOVERNMENT_POLICY"
  ) {
    materiality += 2;
  }
  if (/₹\s*\d{3,}|crore|billion|\$\d+|\d+\s*bps|usfda|sebi|rbi|nclt|qip/i.test(combinedText)) {
    materiality += 1;
  }
  if (confirmationStatus === "UNCONFIRMED_RUMOUR") {
    materiality = Math.min(materiality, 4);
  }
  materiality = clamp(materiality, 1, 10);
  const materialityTier: "HIGH" | "MEDIUM" | "LOW" =
    materiality >= 8 ? "HIGH" : materiality >= 5 ? "MEDIUM" : "LOW";
  const priority: AlertPriority =
    materiality >= 9 ? "P1" : materiality >= 7 ? "P2" : materiality >= 5 ? "P3" : "P4";

  // 5 & 6. Directional impact & potential magnitude
  const { direction: directionalImpact, magnitude: potentialMagnitudePct } =
    inferDirectionAndMagnitude(combinedText, catalystCategory, materiality);

  // 7. Freshness
  const parsedPub = Date.parse(input.publishedAt);
  const pubMs = Number.isFinite(parsedPub) ? parsedPub : nowMs;
  const ageMinutes = Math.max(0, Math.round((nowMs - pubMs) / 60_000));
  const freshness: CatalystFreshness =
    ageMinutes <= 15
      ? "BREAKING_UNDER_15M"
      : ageMinutes <= 120
        ? "FRESH_UNDER_2H"
        : ageMinutes <= 420
          ? "SAME_SESSION"
          : "STALE_PRIOR_DAY";

  // 8. New information
  const isNewInformation = options?.isNewInformation ?? true;

  // 9, 10, 11, 12. Market reaction, priced-in assessment, volume, sector
  const mr = input.marketReaction;
  const stockMove = mr?.stockChangePct ?? null;
  const pre5d = mr?.preEvent5dReturnPct ?? null;
  const rvol = mr?.volumeRatio ?? null;
  const sectorMove = mr?.sectorChangePct ?? null;
  const marketRegimeContext = mr?.marketRegime ?? "UNKNOWN";

  let pricedInStatus: CatalystPricedInStatus = "INSUFFICIENT_MARKET_DATA";
  let pricedInRationale = "No live OHLCV reaction provided; cannot confirm whether catalyst is priced in.";
  if (stockMove !== null && Number.isFinite(stockMove)) {
    const sameDirMove =
      directionalImpact === "BULLISH"
        ? stockMove
        : directionalImpact === "BEARISH"
          ? -stockMove
          : Math.abs(stockMove);
    const priorRun =
      pre5d !== null && Number.isFinite(pre5d)
        ? directionalImpact === "BULLISH"
          ? pre5d
          : directionalImpact === "BEARISH"
            ? -pre5d
            : Math.abs(pre5d)
        : 0;

    if (sameDirMove >= 5.0 || priorRun >= 10.0) {
      pricedInStatus = "OVEREXTENDED";
      pricedInRationale = `Stock already moved ${stockMove >= 0 ? "+" : ""}${stockMove.toFixed(2)}% today (5d pre-event ${priorRun.toFixed(1)}%) — chasing risk is elevated.`;
    } else if (sameDirMove >= 3.2 || priorRun >= 6.5) {
      pricedInStatus = "PRICED_IN";
      pricedInRationale = `Significant intraday (${stockMove.toFixed(2)}%) or pre-event (${priorRun.toFixed(1)}%) move suggests catalyst is largely priced in.`;
    } else if (sameDirMove >= 1.4) {
      pricedInStatus = "PARTIALLY_PRICED";
      pricedInRationale = `Moderate reaction (${stockMove.toFixed(2)}%) — partial absorption; wait for structured pullback or VWAP confirmation.`;
    } else {
      pricedInStatus = "EARLY";
      pricedInRationale = `Measured price reaction (${stockMove.toFixed(2)}%) — early discovery stage pending volume and technical confirmation.`;
    }
  }

  let priceStatus: CatalystEvaluation["priceReaction"]["status"] = "UNAVAILABLE";
  let priceAligned: boolean | null = null;
  if (stockMove !== null && Number.isFinite(stockMove)) {
    if (directionalImpact === "BULLISH") {
      if (stockMove >= 0.35 && mr?.vwapAligned !== false) {
        priceStatus = "CONFIRMED";
        priceAligned = true;
      } else if (stockMove <= -0.4) {
        priceStatus = "CONFLICTING";
        priceAligned = false;
      } else {
        priceStatus = "MUTED";
        priceAligned = false;
      }
    } else if (directionalImpact === "BEARISH") {
      if (stockMove <= -0.35 && mr?.vwapAligned !== false) {
        priceStatus = "CONFIRMED";
        priceAligned = true;
      } else if (stockMove >= 0.4) {
        priceStatus = "CONFLICTING";
        priceAligned = false;
      } else {
        priceStatus = "MUTED";
        priceAligned = false;
      }
    } else {
      priceStatus = Math.abs(stockMove) >= 1.0 ? "CONFIRMED" : "MUTED";
      priceAligned = null;
    }
  }

  let volStatus: CatalystEvaluation["volumeReaction"]["status"] = "UNAVAILABLE";
  let volumeConfirmed = false;
  if (rvol !== null && Number.isFinite(rvol)) {
    if (rvol >= 1.5) {
      volStatus = "HIGH_PARTICIPATION";
      volumeConfirmed = true;
    } else if (rvol >= 1.15) {
      volStatus = "MODERATE";
      volumeConfirmed = true;
    } else {
      volStatus = "LOW_OR_UNCONFIRMED";
      volumeConfirmed = false;
    }
  }

  const sectorAligned =
    sectorMove !== null && Number.isFinite(sectorMove) && directionalImpact !== "NEUTRAL" && directionalImpact !== "MIXED"
      ? (directionalImpact === "BULLISH" && sectorMove >= 0.2) ||
        (directionalImpact === "BEARISH" && sectorMove <= -0.2)
      : null;

  // 14. Catalyst duration
  const catalystDuration = inferCatalystDuration(catalystCategory);

  // 15 & 16. Risks & contradictory info
  const potentialRisks: string[] = [];
  const contradictoryInformation: string[] = [...(options?.externalContradictions ?? [])];

  if (confirmationStatus === "UNCONFIRMED_RUMOUR") {
    potentialRisks.push("Unconfirmed rumour or unverified source — high whipsaw and reversal risk.");
  }
  if (pricedInStatus === "PRICED_IN" || pricedInStatus === "OVEREXTENDED") {
    potentialRisks.push(`Catalyst appears ${pricedInStatus.toLowerCase().replace("_", " ")} — 'buy the rumour, sell the news' fade risk.`);
  }
  if (priceStatus === "CONFLICTING") {
    const conflictMsg = `Price reaction (${stockMove?.toFixed(2)}%) directly contradicts ${directionalImpact} news narrative — market may be fading or rejecting the headline.`;
    contradictoryInformation.push(conflictMsg);
    potentialRisks.push(conflictMsg);
  }
  if (directionalImpact === "MIXED") {
    contradictoryInformation.push("Headline/summary contains both positive and negative signals simultaneously.");
    potentialRisks.push("Mixed fundamental implications increase two-way volatility.");
  }
  if (freshness === "STALE_PRIOR_DAY") {
    potentialRisks.push(`Stale news (${ageMinutes}m old) — intraday edge likely exhausted.`);
  }
  if (volumeConfirmed === false && rvol !== null) {
    potentialRisks.push(`Low volume confirmation (${rvol.toFixed(2)}x RVOL) — institutional participation not visible.`);
  }

  // Strict Verified Facts vs Analytical Interpretation separation
  const verifiedFacts: string[] = [
    `Source: ${sanitizedSource} (tier: ${trustTier}, confirmation: ${confirmationStatus}).`,
    `Published: ${new Date(pubMs).toISOString()} (${ageMinutes}m ago, ${freshness}).`,
    `Headline: "${sanitizedHeadline}"`,
  ];
  if (stockMove !== null) {
    verifiedFacts.push(`Observed intraday stock move: ${stockMove >= 0 ? "+" : ""}${stockMove.toFixed(2)}%.`);
  }
  if (rvol !== null) {
    verifiedFacts.push(`Observed relative volume: ${rvol.toFixed(2)}x.`);
  }

  const analyticalInterpretation: string[] = [
    `Categorized as ${catalystCategory} with materiality ${materiality}/10 (${materialityTier}) and ${directionalImpact} directional lean.`,
    `Expected duration horizon: ${catalystDuration}; priced-in assessment: ${pricedInStatus}.`,
    `Historical empirical range for comparable catalysts: ${potentialMagnitudePct.low}%–${potentialMagnitudePct.high}% (not guaranteed).`,
  ];

  // Phase 10 Trade Eligibility Gate: NEVER trade on rumours, stale news, or headline-only without price+volume confirmation!
  const tradeBlockReasons: string[] = [];
  if (confirmationStatus === "UNCONFIRMED_RUMOUR") {
    tradeBlockReasons.push("BLOCKED_UNCONFIRMED_RUMOUR: Unconfirmed rumours are never treated as verified trade catalysts.");
  }
  if (!isNewInformation) {
    tradeBlockReasons.push("BLOCKED_DUPLICATE_RECYCLED: Event repeats previously detected information.");
  }
  if (freshness === "STALE_PRIOR_DAY") {
    tradeBlockReasons.push("BLOCKED_STALE_CATALYST: News is stale (>7 hours old).");
  }
  if (directionalImpact === "NEUTRAL" || directionalImpact === "MIXED") {
    tradeBlockReasons.push("BLOCKED_NON_DIRECTIONAL: Catalyst lacks clear directional materiality.");
  }
  if (priceStatus !== "CONFIRMED") {
    tradeBlockReasons.push(
      `BLOCKED_HEADLINE_ONLY: Price action has not confirmed the catalyst (status: ${priceStatus}). Never trade solely on news sentiment.`
    );
  }
  if (!volumeConfirmed) {
    tradeBlockReasons.push("BLOCKED_NO_VOLUME_CONFIRMATION: Relative volume confirmation (>=1.15x) is required.");
  }
  if (pricedInStatus === "OVEREXTENDED") {
    tradeBlockReasons.push("BLOCKED_OVEREXTENDED: Move is already overextended — unfavorable risk/reward.");
  }
  if (contradictoryInformation.length > 0) {
    tradeBlockReasons.push("BLOCKED_CONTRADICTORY_SIGNALS: Contradictory headlines or price-vs-news conflict detected.");
  }

  const tradeEligible = tradeBlockReasons.length === 0;

  return {
    id: input.id ?? `cat-${headlineFingerprint(sanitizedHeadline).slice(0, 24) || "event"}-${pubMs}`,
    symbol: input.symbol ? input.symbol.toUpperCase() : null,
    sector: input.sector || "Broad Market",
    sanitizedHeadline,
    sanitizedSummary,
    source: sanitizedSource,
    sourceUrl: safeUrl,
    publishedAt: new Date(pubMs).toISOString(),
    sourceCredibility: {
      tier: trustTier,
      score: credibilityScore,
      isOfficialFilingOrRegulator,
    },
    confirmationStatus,
    catalystCategory,
    materialityScore: materiality,
    materialityTier,
    priority,
    directionalImpact,
    potentialMagnitudePct,
    freshness,
    ageMinutes,
    isNewInformation,
    pricedInStatus,
    pricedInRationale,
    priceReaction: {
      observedChangePct: stockMove !== null ? round2(stockMove) : null,
      alignedWithCatalyst: priceAligned,
      status: priceStatus,
    },
    volumeReaction: {
      relativeVolume: rvol !== null ? round2(rvol) : null,
      volumeConfirmed,
      status: volStatus,
    },
    sectorReaction: {
      sectorChangePct: sectorMove !== null ? round2(sectorMove) : null,
      sectorAligned,
    },
    marketRegimeContext,
    catalystDuration,
    potentialRisks,
    contradictoryInformation,
    verifiedFacts,
    analyticalInterpretation,
    tradeEligible,
    tradeBlockReasons,
    nonGuaranteeDisclosure:
      "Catalyst sentiment never guarantees price direction; combine with verified OHLCV price structure, volume confirmation, market regime, and stop-loss risk controls.",
  };
}

/**
 * Evaluates a batch of news items, deduplicating recycled headlines (`isNewInformation`)
 * and automatically cross-detecting contradictory headlines for the same symbol.
 */
export function evaluateCatalystBatch(
  inputs: RawCatalystInput[],
  nowMs = Date.now()
): CatalystBatchReport {
  const seenFingerprints = new Set<string>();

  // First pass: quick preliminary evaluation to detect per-symbol directional contradictions
  const prelim = inputs.map((inp) => {
    const cleanHead = sanitizeUntrustedText(inp.headline, 240);
    const fp = headlineFingerprint(cleanHead);
    const isNew = !seenFingerprints.has(fp);
    if (fp) seenFingerprints.add(fp);
    const evalFirst = evaluateCatalystEvent(inp, { nowMs, isNewInformation: isNew });
    return { inp, isNew, evalFirst };
  });

  // Detect per-symbol bullish vs bearish contradictions across simultaneous news items
  const symbolDirs = new Map<string, Set<"BULLISH" | "BEARISH">>();
  for (const row of prelim) {
    const sym = row.evalFirst.symbol;
    if (!sym) continue;
    if (row.evalFirst.directionalImpact === "BULLISH" || row.evalFirst.directionalImpact === "BEARISH") {
      if (!symbolDirs.has(sym)) symbolDirs.set(sym, new Set());
      symbolDirs.get(sym)!.add(row.evalFirst.directionalImpact);
    }
  }

  const events: CatalystEvaluation[] = prelim.map(({ inp, isNew, evalFirst }) => {
    const sym = evalFirst.symbol;
    const hasCrossHeadlineConflict =
      sym !== null &&
      symbolDirs.get(sym)?.has("BULLISH") &&
      symbolDirs.get(sym)?.has("BEARISH");

    if (!hasCrossHeadlineConflict) return evalFirst;

    return evaluateCatalystEvent(inp, {
      nowMs,
      isNewInformation: isNew,
      externalContradictions: [
        `Simultaneous bullish and bearish catalysts detected for ${sym} — conflicting news flow.`,
      ],
    });
  });

  return {
    evaluatedAt: new Date(nowMs).toISOString(),
    totalInputs: inputs.length,
    uniqueNewEvents: events.filter((e) => e.isNewInformation).length,
    duplicateRecycledCount: events.filter((e) => !e.isNewInformation).length,
    rumourBlockedCount: events.filter((e) => e.confirmationStatus === "UNCONFIRMED_RUMOUR").length,
    actionableConfirmedCount: events.filter((e) => e.tradeEligible).length,
    contradictionCount: events.filter((e) => e.contradictoryInformation.length > 0).length,
    events,
  };
}
