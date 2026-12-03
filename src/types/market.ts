/**
 * Shared Market & Equity Domain Types (Zero Mock Data)
 */

export type MarketSentiment = "Bullish" | "Bearish" | "Neutral";

export interface StockPick {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  cmp: number;
  change: number;
  changePct: number;
  aiScore?: number | null;
  riskLevel: "Low" | "Medium" | "High";
  expectedReturn1M?: number | null;
  expectedReturn3M?: number | null;
  expectedReturn1Y?: number | null;
  holdingDuration?: string;
  reasons?: string[];
  marketCap?: "Large" | "Mid" | "Small" | string;
  pe?: number | null;
  volume?: number;
  dataSource?: string;
  dataTimestamp?: string;
  calibrationStatus?: "UNBACKTESTED" | "EXPERIMENTAL" | "PROVISIONAL" | "CALIBRATED";
  fundamentals?: {
    revenueGrowth?: number | null;
    profitGrowth?: number | null;
    roe?: number | null;
    roce?: number | null;
    debtToEquity?: number | null;
    promoterHolding?: number | null;
  };
  technicals?: {
    rsi?: number | null;
    macd?: string;
    movingAvg50?: number | null;
    movingAvg200?: number | null;
    support?: number | null;
    resistance?: number | null;
    trend?: MarketSentiment;
    volumeSignal?: string;
  };
}

export interface SectorData {
  name: string;
  change: number;
  momentum: "Strong" | "Moderate" | "Weak";
  lastPrice?: number;
  source?: string;
}

export interface MutualFund {
  id: string;
  schemeCode: string;
  name: string;
  category: string;
  riskLevel: "Low" | "Medium" | "High";
  fundHouse: string;
  nav: number;
  navChange: number;
  return1Y?: number;
  return3Y?: number;
  return5Y?: number;
}

export interface UniverseStockItem {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  rsi14: number | null;
  vwap: number | null;
  ema9: number | null;
  ema20: number | null;
  relativeVolume: number | null;
  dataSource: string;
  dataTimestamp: string;
  lastCompletedCandleAt: string | null;
  delayMs: number;
  signalsDisabled: boolean;
}
