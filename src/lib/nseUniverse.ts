/**
 * Phase 1 — Broad Eligible NSE Equity Universe & Eligibility Pre-Filter
 *
 * Replaces small hardcoded watchlists with a broad liquid NSE cash-equity universe
 * (~145+ actively traded NSE symbols across NIFTY 50, NIFTY NEXT 50, NIFTY MIDCAP 100,
 * and liquid ₹25–₹350 stocks) PLUS dynamic ingestion of active NSE movers, live news
 * symbols, and user-searched symbols.
 *
 * Actively filters out / deprioritizes ineligible symbols with explicit tracked reasons:
 * - Illiquid / extremely low volume or rupee turnover
 * - Insufficient historical or intraday candle data
 * - Stale market feeds
 * - Unreliable spreads / erratic wick noise or abnormal candle gaps
 * - Dead / flat intraday range (difficult to trade intraday)
 * - Unclear direction / conflicting signals / insufficient risk-reward (deprioritized)
 */

import type { OHLCVCandle } from "./indicators";
import { calculateTrueATR, getIstDateKey } from "./indicators";

export type UniverseSourceTag =
  | "BROAD_NSE_CORE"
  | "NIFTY_50"
  | "NIFTY_NEXT_50"
  | "NIFTY_MIDCAP"
  | "DYNAMIC_NSE_MOVER"
  | "DYNAMIC_NEWS_CATALYST"
  | "USER_TRACKED";

export interface NseUniverseSymbol {
  symbol: string;
  name: string;
  sector: string;
  source: UniverseSourceTag;
  /** True if symbol is part of broad NSE liquid universe (never restricted to user watchlist) */
  isLiquidCore: boolean;
  discoveredAt?: string;
}

export type EligibilityRejectionCode =
  | "INSUFFICIENT_CANDLES"
  | "STALE_FEED"
  | "ABNORMAL_DATA_GAPS"
  | "ILLIQUID_LOW_VOLUME"
  | "LOW_TURNOVER"
  | "UNRELIABLE_SPREAD_OR_GAPS"
  | "DEAD_INTRADAY_RANGE"
  | "ABNORMAL_PRICE_SPIKE"
  | "INSUFFICIENT_RISK_REWARD"
  | "CONFLICTING_SIGNALS";

export interface EligibilityFilterReason {
  code: EligibilityRejectionCode;
  label: string;
  detail: string;
  severity: "EXCLUDE" | "DEPRIORITIZE";
}

export interface StockEligibilityInput {
  symbol: string;
  candles: OHLCVCandle[];
  isStale: boolean;
  missingCandleCount?: number;
  /** Optional best available R:R ratio from strategy engine */
  bestRiskReward?: number | null;
  /** Optional conflict flag (e.g., mixed bullish/bearish signals or market conflict) */
  hasConflictingSignals?: boolean;
  /** Minimum closed candles required (default 20) */
  minCandles?: number;
  /** Minimum session traded value in INR (default ₹1.5 Cr for broad scan) */
  minSessionTurnoverInr?: number;
  /** Minimum average bar volume (default 3,000 shares per 5m bar) */
  minAvgBarVolume?: number;
}

export interface StockEligibilityResult {
  symbol: string;
  eligible: boolean;
  status: "ELIGIBLE" | "DEPRIORITIZED" | "EXCLUDED";
  liquidityScore: number; // 0..100
  dataQualityScore: number; // 0..100
  avgBarVolume: number | null;
  sessionTurnoverInr: number | null;
  atrPct: number | null;
  avgWickNoiseRatio: number | null;
  reasons: EligibilityFilterReason[];
}

/**
 * Broad Base Liquid NSE Equity Universe (144 actively traded NSE cash equities)
 * Spanning NIFTY 50, NIFTY NEXT 50, NIFTY MIDCAP 100, and liquid ₹25–₹350 stocks
 * across all major NSE sectors. Dynamically augmented at runtime with live NSE movers
 * and news-mentioned NSE equities.
 */
export const BROAD_NSE_BASE_UNIVERSE: NseUniverseSymbol[] = [
  // ---- LIQUID ₹25–₹350 NSE EQUITIES (HIGH RETAIL & INTRADAY LIQUIDITY) ----
  { symbol: "NHPC", name: "NHPC Limited", sector: "Power", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "IDFCFIRSTB", name: "IDFC First Bank", sector: "Banking", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "PNB", name: "Punjab National Bank", sector: "Banking", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "SUZLON", name: "Suzlon Energy", sector: "Power", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "IRFC", name: "Indian Railway Finance Corp", sector: "Financials", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "SAIL", name: "Steel Authority of India", sector: "Metals", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "NMDC", name: "NMDC Limited", sector: "Metals", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "SJVN", name: "SJVN Limited", sector: "Power", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "NBCC", name: "NBCC (India) Limited", sector: "Infrastructure", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "UNIONBANK", name: "Union Bank of India", sector: "Banking", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "CANBK", name: "Canara Bank", sector: "Banking", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "IOC", name: "Indian Oil Corporation", sector: "Energy", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "TATASTEEL", name: "Tata Steel", sector: "Metals", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "GAIL", name: "GAIL (India) Limited", sector: "Energy", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "MOTHERSON", name: "Samvardhana Motherson", sector: "Auto", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "BANDHANBNK", name: "Bandhan Bank", sector: "Banking", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "RBLBANK", name: "RBL Bank", sector: "Banking", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "LTF", name: "L&T Finance", sector: "Financials", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "FEDERALBNK", name: "Federal Bank", sector: "Banking", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "ASHOKLEY", name: "Ashok Leyland", sector: "Auto", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "NATIONALUM", name: "National Aluminium Co", sector: "Metals", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "BANKBARODA", name: "Bank of Baroda", sector: "Banking", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "ONGC", name: "Oil & Natural Gas Corp", sector: "Energy", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "BHEL", name: "Bharat Heavy Electricals", sector: "Capital Goods", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "IRCON", name: "Ircon International", sector: "Infrastructure", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "HUDCO", name: "HUDCO Limited", sector: "Financials", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "WIPRO", name: "Wipro Limited", sector: "IT", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "BEL", name: "Bharat Electronics", sector: "Defence", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "POWERGRID", name: "Power Grid Corp", sector: "Power", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "JIOFIN", name: "Jio Financial Services", sector: "Financials", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "PETRONET", name: "Petronet LNG", sector: "Energy", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "NTPC", name: "NTPC Limited", sector: "Power", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "BANKINDIA", name: "Bank of India", sector: "Banking", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "INDIANB", name: "Indian Bank", sector: "Banking", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "MAHABANK", name: "Bank of Maharashtra", sector: "Banking", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "CENTRALBK", name: "Central Bank of India", sector: "Banking", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "IOB", name: "Indian Overseas Bank", sector: "Banking", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "UCOBANK", name: "UCO Bank", sector: "Banking", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "YESBANK", name: "Yes Bank", sector: "Banking", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "IDEA", name: "Vodafone Idea", sector: "Telecom", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "INDUSTOWER", name: "Indus Towers", sector: "Telecom", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "ZOMATO", name: "Eternal (Zomato)", sector: "Consumer", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "NYKAA", name: "FSN E-Commerce (Nykaa)", sector: "Consumer", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "DELHIVERY", name: "Delhivery Limited", sector: "Logistics", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "GMRAIRPORT", name: "GMR Airports", sector: "Infrastructure", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "NCC", name: "NCC Limited", sector: "Infrastructure", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "RVNL", name: "Rail Vikas Nigam", sector: "Infrastructure", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "RAILTEL", name: "RailTel Corporation", sector: "Telecom", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "RITES", name: "RITES Limited", sector: "Infrastructure", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "IREDA", name: "IREDA Limited", sector: "Financials", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "PFC", name: "Power Finance Corp", sector: "Financials", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "RECLTD", name: "REC Limited", sector: "Financials", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "TATAPOWER", name: "Tata Power", sector: "Power", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "CESC", name: "CESC Limited", sector: "Power", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "TORNTPOWER", name: "Torrent Power", sector: "Power", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "JSWENERGY", name: "JSW Energy", sector: "Power", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "ADANIPOWER", name: "Adani Power", sector: "Power", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "BPCL", name: "Bharat Petroleum Corp", sector: "Energy", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "HINDPETRO", name: "Hindustan Petroleum Corp", sector: "Energy", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "IGL", name: "Indraprastha Gas", sector: "Energy", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "MGL", name: "Mahanagar Gas", sector: "Energy", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "OIL", name: "Oil India Limited", sector: "Energy", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "COALINDIA", name: "Coal India Limited", sector: "Metals", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "HINDZINC", name: "Hindustan Zinc", sector: "Metals", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "HINDCOPPER", name: "Hindustan Copper", sector: "Metals", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "VEDL", name: "Vedanta Limited", sector: "Metals", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "JINDALSTEL", name: "Jindal Steel & Power", sector: "Metals", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "JSWSTEEL", name: "JSW Steel", sector: "Metals", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "HINDALCO", name: "Hindalco Industries", sector: "Metals", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "EXIDEIND", name: "Exide Industries", sector: "Auto", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "APOLLOTYRE", name: "Apollo Tyres", sector: "Auto", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "SONACOMS", name: "Sona BLW Precision", sector: "Auto", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "BHARATFORG", name: "Bharat Forge", sector: "Auto", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "CROMPTON", name: "Crompton Greaves Consumer", sector: "Consumer", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "VOLTAS", name: "Voltas Limited", sector: "Consumer", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "HAVELLS", name: "Havells India", sector: "Consumer", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "DABUR", name: "Dabur India", sector: "FMCG", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "MARICO", name: "Marico Limited", sector: "FMCG", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "GODREJCP", name: "Godrej Consumer Products", sector: "FMCG", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "TATACONSUM", name: "Tata Consumer Products", sector: "FMCG", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "VBL", name: "Varun Beverages", sector: "FMCG", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "ITC", name: "ITC Limited", sector: "FMCG", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "BIOCON", name: "Biocon Limited", sector: "Pharma", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "LAURUSLABS", name: "Laurus Labs", sector: "Pharma", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "GRANULES", name: "Granules India", sector: "Pharma", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "GLENMARK", name: "Glenmark Pharmaceuticals", sector: "Pharma", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "AUROPHARMA", name: "Aurobindo Pharma", sector: "Pharma", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "LUPIN", name: "Lupin Limited", sector: "Pharma", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "ZYDUSLIFE", name: "Zydus Lifesciences", sector: "Pharma", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "MANAPPURAM", name: "Manappuram Finance", sector: "Financials", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "M&MFIN", name: "M&M Financial Services", sector: "Financials", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "LICHSGFIN", name: "LIC Housing Finance", sector: "Financials", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "ABCAPITAL", name: "Aditya Birla Capital", sector: "Financials", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "POONAWALLA", name: "Poonawalla Fincorp", sector: "Financials", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "PNBHOUSING", name: "PNB Housing Finance", sector: "Financials", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "CHOLAFIN", name: "Cholamandalam Investment", sector: "Financials", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "SHRIRAMFIN", name: "Shriram Finance", sector: "Financials", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "SBICARD", name: "SBI Cards & Payment", sector: "Financials", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "HDFCLIFE", name: "HDFC Life Insurance", sector: "Financials", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "SBILIFE", name: "SBI Life Insurance", sector: "Financials", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "ICICIPRULI", name: "ICICI Prudential Life", sector: "Financials", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "LICI", name: "Life Insurance Corp", sector: "Financials", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "DLF", name: "DLF Limited", sector: "Realty", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "GODREJPROP", name: "Godrej Properties", sector: "Realty", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "LODHA", name: "Macrotech Developers", sector: "Realty", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "OBEROIRLTY", name: "Oberoi Realty", sector: "Realty", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "PRESTIGE", name: "Prestige Estates", sector: "Realty", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "UPL", name: "UPL Limited", sector: "Chemicals", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "CHAMBLFERT", name: "Chambal Fertilisers", sector: "Chemicals", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "TATACHEM", name: "Tata Chemicals", sector: "Chemicals", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "AARTIIND", name: "Aarti Industries", sector: "Chemicals", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "BSOFT", name: "Birlasoft Limited", sector: "IT", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "KPITTECH", name: "KPIT Technologies", sector: "IT", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "COFORGE", name: "Coforge Limited", sector: "IT", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "MPHASIS", name: "Mphasis Limited", sector: "IT", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "TECHM", name: "Tech Mahindra", sector: "IT", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "HCLTECH", name: "HCL Technologies", sector: "IT", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "INFY", name: "Infosys", sector: "IT", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "TCS", name: "Tata Consultancy Services", sector: "IT", source: "NIFTY_50", isLiquidCore: true },

  // ---- NIFTY 50 & SECTOR LEADERS (HIGHER PRICE TIER) ----
  { symbol: "SBIN", name: "State Bank of India", sector: "Banking", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "ICICIBANK", name: "ICICI Bank", sector: "Banking", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "HDFCBANK", name: "HDFC Bank", sector: "Banking", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "AXISBANK", name: "Axis Bank", sector: "Banking", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "KOTAKBANK", name: "Kotak Mahindra Bank", sector: "Banking", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "INDUSINDBK", name: "IndusInd Bank", sector: "Banking", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "AUBANK", name: "AU Small Finance Bank", sector: "Banking", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "RELIANCE", name: "Reliance Industries", sector: "Energy", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "ADANIENT", name: "Adani Enterprises", sector: "Infrastructure", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "ADANIPORTS", name: "Adani Ports & SEZ", sector: "Infrastructure", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "LT", name: "Larsen & Toubro", sector: "Infrastructure", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "BHARTIARTL", name: "Bharti Airtel", sector: "Telecom", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "TATAMOTORS", name: "Tata Motors", sector: "Auto", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "M&M", name: "Mahindra & Mahindra", sector: "Auto", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "MARUTI", name: "Maruti Suzuki", sector: "Auto", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "BAJAJ-AUTO", name: "Bajaj Auto", sector: "Auto", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "EICHERMOT", name: "Eicher Motors", sector: "Auto", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "TVSMOTOR", name: "TVS Motor Company", sector: "Auto", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "SUNPHARMA", name: "Sun Pharmaceutical", sector: "Pharma", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "CIPLA", name: "Cipla Limited", sector: "Pharma", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "DRREDDY", name: "Dr. Reddy's Labs", sector: "Pharma", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "HAL", name: "Hindustan Aeronautics", sector: "Defence", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "MAZDOCK", name: "Mazagon Dock Shipbuilders", sector: "Defence", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "BDL", name: "Bharat Dynamics", sector: "Defence", source: "BROAD_NSE_CORE", isLiquidCore: true },
  { symbol: "CGPOWER", name: "CG Power & Industrial", sector: "Capital Goods", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "SIEMENS", name: "Siemens Limited", sector: "Capital Goods", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "ABB", name: "ABB India", sector: "Capital Goods", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "BAJFINANCE", name: "Bajaj Finance", sector: "Financials", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "BAJAJFINSV", name: "Bajaj Finserv", sector: "Financials", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "HINDUNILVR", name: "Hindustan Unilever", sector: "FMCG", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "TITAN", name: "Titan Company", sector: "Consumer", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "TRENT", name: "Trent Limited", sector: "Consumer", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "ASIANPAINT", name: "Asian Paints", sector: "Consumer", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "ULTRACEMCO", name: "UltraTech Cement", sector: "Infrastructure", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "GRASIM", name: "Grasim Industries", sector: "Infrastructure", source: "NIFTY_50", isLiquidCore: true },
  { symbol: "AMBUJACEM", name: "Ambuja Cements", sector: "Infrastructure", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "ACC", name: "ACC Limited", sector: "Infrastructure", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "INDIGO", name: "InterGlobe Aviation", sector: "Logistics", source: "NIFTY_NEXT_50", isLiquidCore: true },
  { symbol: "CONCOR", name: "Container Corp of India", sector: "Logistics", source: "NIFTY_MIDCAP", isLiquidCore: true },
  { symbol: "IRCTC", name: "IRCTC Limited", sector: "Consumer", source: "NIFTY_MIDCAP", isLiquidCore: true },
];

export const BROAD_NSE_UNIVERSE_BY_SYMBOL = new Map<string, NseUniverseSymbol>(
  BROAD_NSE_BASE_UNIVERSE.map((s) => [s.symbol.toUpperCase(), s])
);

/**
 * Dynamically merges base broad NSE universe with discovered active NSE movers,
 * live news-mentioned NSE equities, and user-tracked symbols.
 * Deduplicates by uppercase NSE symbol and never restricts scanning to watchlist only.
 */
export function buildMergedNseUniverse(
  dynamicAdditions: Array<{
    symbol: string;
    name?: string;
    sector?: string;
    source: UniverseSourceTag;
  }> = [],
  nowIso = new Date().toISOString()
): NseUniverseSymbol[] {
  const map = new Map<string, NseUniverseSymbol>();
  for (const item of BROAD_NSE_BASE_UNIVERSE) {
    map.set(item.symbol.toUpperCase(), item);
  }
  for (const add of dynamicAdditions) {
    const clean = add.symbol
      .trim()
      .toUpperCase()
      .replace(/\.NS$/i, "")
      .replace(/\.BO$/i, "");
    if (!clean || !/^[A-Z0-9&-]{2,20}$/.test(clean)) continue;
    if (clean.startsWith("^")) continue;
    if (!map.has(clean)) {
      map.set(clean, {
        symbol: clean,
        name: add.name?.trim() || `${clean} (NSE)`,
        sector: add.sector?.trim() || "NSE Equity",
        source: add.source,
        isLiquidCore: false,
        discoveredAt: nowIso,
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Pure Eligibility Pre-Filter for Phase 1 Broad NSE Scanner.
 * Actively identifies and excludes or deprioritizes:
 * - Insufficient historical/intraday candle data
 * - Stale market feeds
 * - Missing/abnormal candle gaps
 * - Illiquid / extremely low volume or rupee turnover
 * - Unreliable spreads / excessive wick noise / abrupt gaps
 * - Dead intraday range (difficult to trade intraday)
 * - Insufficient risk/reward or conflicting signals (deprioritized)
 */
export function evaluateStockEligibility(
  input: StockEligibilityInput
): StockEligibilityResult {
  const symbol = input.symbol.toUpperCase();
  const minCandles = input.minCandles ?? 20;
  const minSessionTurnoverInr = input.minSessionTurnoverInr ?? 1_50_00_000; // ₹1.5 Cr
  const minAvgBarVolume = input.minAvgBarVolume ?? 3_000;
  const candles = input.candles ?? [];
  const reasons: EligibilityFilterReason[] = [];

  if (input.isStale) {
    reasons.push({
      code: "STALE_FEED",
      label: "Stale Feed",
      detail: "Market data feed exceeded freshness threshold; excluded from active intraday scanning.",
      severity: "EXCLUDE",
    });
  }

  if (candles.length < minCandles) {
    reasons.push({
      code: "INSUFFICIENT_CANDLES",
      label: "Insufficient Data",
      detail: `Only ${candles.length} closed candles available (minimum ${minCandles} required for reliable VWAP/EMA/ATR).`,
      severity: "EXCLUDE",
    });
  }

  const missingCount = input.missingCandleCount ?? 0;
  if (missingCount >= 6) {
    reasons.push({
      code: "ABNORMAL_DATA_GAPS",
      label: "Candle Data Gaps",
      detail: `${missingCount} missing intraday bars detected in series — indicator continuity compromised.`,
      severity: "EXCLUDE",
    });
  }

  if (candles.length === 0) {
    return {
      symbol,
      eligible: false,
      status: "EXCLUDED",
      liquidityScore: 0,
      dataQualityScore: 0,
      avgBarVolume: null,
      sessionTurnoverInr: null,
      atrPct: null,
      avgWickNoiseRatio: null,
      reasons,
    };
  }

  const lastCandle = candles[candles.length - 1];
  const lastPrice = lastCandle.close;
  const lastSessionKey = getIstDateKey(lastCandle.timestamp);
  const sessionCandles = candles.filter((c) => getIstDateKey(c.timestamp) === lastSessionKey);
  const activeSlice = sessionCandles.length >= 4 ? sessionCandles : candles.slice(-20);

  let nonZeroVolumeBars = 0;
  let totalVolume = 0;
  let sessionTurnoverInr = 0;
  let wickNoiseSum = 0;
  let wickCount = 0;
  let gapSpikeCount = 0;

  for (let i = 0; i < activeSlice.length; i++) {
    const c = activeSlice[i];
    if (c.volume > 0) nonZeroVolumeBars++;
    totalVolume += Math.max(0, c.volume);
    sessionTurnoverInr += Math.max(0, c.volume) * Math.max(0, c.close);

    const range = c.high - c.low;
    const body = Math.abs(c.close - c.open);
    if (range > 0) {
      wickNoiseSum += (range - body) / range;
      wickCount++;
    }
    if (i > 0 && activeSlice[i - 1].close > 0) {
      const barGapPct = Math.abs(c.open - activeSlice[i - 1].close) / activeSlice[i - 1].close;
      if (barGapPct >= 0.015) {
        gapSpikeCount++;
      }
    }
  }

  const avgBarVolume = activeSlice.length > 0 ? totalVolume / activeSlice.length : 0;
  const avgWickNoiseRatio = wickCount > 0 ? wickNoiseSum / wickCount : null;
  const zeroVolRatio = activeSlice.length > 0 ? 1 - nonZeroVolumeBars / activeSlice.length : 1;

  if (nonZeroVolumeBars < Math.min(4, activeSlice.length) || zeroVolRatio > 0.45 || avgBarVolume < minAvgBarVolume) {
    reasons.push({
      code: "ILLIQUID_LOW_VOLUME",
      label: "Illiquid / Low Volume",
      detail: `Average bar volume ${Math.round(avgBarVolume).toLocaleString("en-IN")} shares (${Math.round(zeroVolRatio * 100)}% zero-vol bars) below intraday liquidity floor.`,
      severity: "EXCLUDE",
    });
  } else if (sessionTurnoverInr < minSessionTurnoverInr && sessionCandles.length >= 10) {
    reasons.push({
      code: "LOW_TURNOVER",
      label: "Low Session Turnover",
      detail: `Session rupee turnover ₹${(sessionTurnoverInr / 1_00_00_000).toFixed(2)} Cr is below ₹${(minSessionTurnoverInr / 1_00_00_000).toFixed(1)} Cr intraday floor.`,
      severity: "EXCLUDE",
    });
  }

  // Spread / print quality proxy from OHLCV (excessive zero-body doji/wick noise or repeated open-to-close bar gaps)
  if (gapSpikeCount >= 3 || (avgWickNoiseRatio !== null && avgWickNoiseRatio > 0.88 && zeroVolRatio > 0.2)) {
    reasons.push({
      code: "UNRELIABLE_SPREAD_OR_GAPS",
      label: "Unreliable Spreads / Gaps",
      detail: `Detected ${gapSpikeCount} abrupt bar-to-bar price gaps / erratic wick structure (${avgWickNoiseRatio ? Math.round(avgWickNoiseRatio * 100) : 0}% wick ratio).`,
      severity: "EXCLUDE",
    });
  }

  // ATR% check: dead flat stock (<0.08% 5m ATR) is un-tradable after Groww intraday costs; extreme (>4.5%) is circuit/erratic
  const atr = calculateTrueATR(candles, 14);
  const atrPct = atr !== null && lastPrice > 0 ? (atr / lastPrice) * 100 : null;
  if (atrPct !== null && atrPct < 0.08) {
    reasons.push({
      code: "DEAD_INTRADAY_RANGE",
      label: "Dead / Flat Intraday Range",
      detail: `5m ATR is only ${atrPct.toFixed(3)}% of price — insufficient movement to clear Groww charges and slippage.`,
      severity: "DEPRIORITIZE",
    });
  } else if (atrPct !== null && atrPct > 4.5) {
    reasons.push({
      code: "ABNORMAL_PRICE_SPIKE",
      label: "Extreme Erratic Volatility",
      detail: `5m ATR is ${atrPct.toFixed(2)}% of price — abnormal volatility / circuit risk.`,
      severity: "DEPRIORITIZE",
    });
  }

  if (
    typeof input.bestRiskReward === "number" &&
    Number.isFinite(input.bestRiskReward) &&
    input.bestRiskReward > 0 &&
    input.bestRiskReward < 1.5
  ) {
    reasons.push({
      code: "INSUFFICIENT_RISK_REWARD",
      label: "Insufficient Risk/Reward",
      detail: `Best available structural R:R (${input.bestRiskReward.toFixed(2)}R) is below 1.50R minimum.`,
      severity: "DEPRIORITIZE",
    });
  }

  if (input.hasConflictingSignals) {
    reasons.push({
      code: "CONFLICTING_SIGNALS",
      label: "Conflicting Signals",
      detail: "Directional indicators conflict with broader market/sector trend — deprioritized.",
      severity: "DEPRIORITIZE",
    });
  }

  const hasExclude = reasons.some((r) => r.severity === "EXCLUDE");
  const hasDeprioritize = reasons.some((r) => r.severity === "DEPRIORITIZE");

  const volScore = Math.min(55, Math.round((Math.log10(Math.max(10, avgBarVolume)) / 6) * 55));
  const turnoverScore = Math.min(45, Math.round((Math.log10(Math.max(10_000, sessionTurnoverInr)) / 9) * 45));
  const liquidityScore = hasExclude
    ? Math.max(0, Math.min(35, volScore + turnoverScore - 35))
    : Math.max(0, Math.min(100, volScore + turnoverScore));

  const dataQualityScore = Math.max(
    0,
    Math.min(
      100,
      100 -
        (input.isStale ? 60 : 0) -
        (candles.length < minCandles ? 40 : 0) -
        Math.min(30, missingCount * 5) -
        gapSpikeCount * 10
    )
  );

  return {
    symbol,
    eligible: !hasExclude,
    status: hasExclude ? "EXCLUDED" : hasDeprioritize ? "DEPRIORITIZED" : "ELIGIBLE",
    liquidityScore,
    dataQualityScore,
    avgBarVolume: Math.round(avgBarVolume),
    sessionTurnoverInr: Math.round(sessionTurnoverInr),
    atrPct: atrPct !== null ? Math.round(atrPct * 1000) / 1000 : null,
    avgWickNoiseRatio: avgWickNoiseRatio !== null ? Math.round(avgWickNoiseRatio * 100) / 100 : null,
    reasons,
  };
}
