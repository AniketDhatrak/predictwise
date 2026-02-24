export type MarketSentiment = "Bullish" | "Neutral" | "Bearish";

export interface StockPick {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  cmp: number;
  change: number;
  changePct: number;
  aiScore: number;
  riskLevel: "Low" | "Medium" | "High";
  expectedReturn1M: number;
  expectedReturn3M: number;
  expectedReturn1Y: number;
  holdingDuration: string;
  reasons: string[];
  fundamentals: { roe: number; roce: number; debtToEquity: number; revenueGrowth: number; profitGrowth: number };
  technicals: { rsi: number; ma20: number; ma50: number; ma200: number; volumeBreakout: boolean };
  sentimentScore: number;
}

export interface SectorData {
  name: string;
  change: number;
  momentum: "Strong" | "Moderate" | "Weak";
}

export const marketSentiment: MarketSentiment = "Bullish";
export const niftyValue = 24856.50;
export const niftyChange = 1.24;
export const sensexValue = 81732.40;
export const sensexChange = 1.18;

export const sectors: SectorData[] = [
  { name: "IT", change: 2.3, momentum: "Strong" },
  { name: "Banking", change: 1.8, momentum: "Strong" },
  { name: "Pharma", change: -0.5, momentum: "Weak" },
  { name: "Auto", change: 1.2, momentum: "Moderate" },
  { name: "FMCG", change: 0.3, momentum: "Weak" },
  { name: "Energy", change: 2.1, momentum: "Strong" },
  { name: "Metals", change: -1.1, momentum: "Weak" },
  { name: "Realty", change: 3.2, momentum: "Strong" },
  { name: "Infra", change: 1.5, momentum: "Moderate" },
  { name: "Telecom", change: 0.8, momentum: "Moderate" },
  { name: "Media", change: -0.3, momentum: "Weak" },
  { name: "PSU Bank", change: 2.5, momentum: "Strong" },
];

export const topPicks: StockPick[] = [
  {
    id: "1", symbol: "TCS", name: "Tata Consultancy Services", sector: "IT",
    cmp: 4125.60, change: 52.30, changePct: 1.28, aiScore: 92, riskLevel: "Low",
    expectedReturn1M: 5.2, expectedReturn3M: 12.8, expectedReturn1Y: 28.5, holdingDuration: "6-12 months",
    reasons: ["Strong Q3 revenue growth of 8.4% YoY", "Robust deal pipeline at $12.2B TCV", "Sector bullish momentum with AI/cloud adoption", "RSI breakout above 60 with volume surge"],
    fundamentals: { roe: 48.2, roce: 62.1, debtToEquity: 0.04, revenueGrowth: 8.4, profitGrowth: 11.2 },
    technicals: { rsi: 62, ma20: 4050, ma50: 3980, ma200: 3750, volumeBreakout: true },
    sentimentScore: 85,
  },
  {
    id: "2", symbol: "HDFCBANK", name: "HDFC Bank", sector: "Banking",
    cmp: 1685.40, change: 28.70, changePct: 1.73, aiScore: 89, riskLevel: "Low",
    expectedReturn1M: 4.1, expectedReturn3M: 10.5, expectedReturn1Y: 24.0, holdingDuration: "6-12 months",
    reasons: ["NII growth of 10.1% YoY", "Improving CASA ratio post-merger", "Technical breakout from consolidation", "Banking sector bullish trend"],
    fundamentals: { roe: 16.8, roce: 0, debtToEquity: 0, revenueGrowth: 10.1, profitGrowth: 35.2 },
    technicals: { rsi: 58, ma20: 1640, ma50: 1610, ma200: 1520, volumeBreakout: false },
    sentimentScore: 82,
  },
  {
    id: "3", symbol: "RELIANCE", name: "Reliance Industries", sector: "Energy",
    cmp: 2945.80, change: -12.40, changePct: -0.42, aiScore: 85, riskLevel: "Medium",
    expectedReturn1M: 3.5, expectedReturn3M: 9.2, expectedReturn1Y: 22.0, holdingDuration: "3-6 months",
    reasons: ["Jio subscriber additions accelerating", "Retail EBITDA margins expanding", "Energy transition investments bearing fruit", "Approaching key support — high risk-reward"],
    fundamentals: { roe: 8.9, roce: 10.2, debtToEquity: 0.38, revenueGrowth: 4.5, profitGrowth: 7.8 },
    technicals: { rsi: 45, ma20: 2960, ma50: 2980, ma200: 2850, volumeBreakout: false },
    sentimentScore: 72,
  },
  {
    id: "4", symbol: "INFY", name: "Infosys", sector: "IT",
    cmp: 1892.30, change: 34.10, changePct: 1.83, aiScore: 88, riskLevel: "Low",
    expectedReturn1M: 4.8, expectedReturn3M: 11.5, expectedReturn1Y: 26.0, holdingDuration: "6-12 months",
    reasons: ["Guidance upgrade for FY25 revenue growth", "Large deal wins in BFSI vertical", "Free cash flow yield of 3.8%", "Trading above all key moving averages"],
    fundamentals: { roe: 32.1, roce: 41.5, debtToEquity: 0.08, revenueGrowth: 6.2, profitGrowth: 9.4 },
    technicals: { rsi: 65, ma20: 1850, ma50: 1800, ma200: 1680, volumeBreakout: true },
    sentimentScore: 80,
  },
  {
    id: "5", symbol: "BHARTIARTL", name: "Bharti Airtel", sector: "Telecom",
    cmp: 1654.90, change: 22.50, changePct: 1.38, aiScore: 86, riskLevel: "Medium",
    expectedReturn1M: 3.9, expectedReturn3M: 10.8, expectedReturn1Y: 25.0, holdingDuration: "6-12 months",
    reasons: ["ARPU growth trajectory intact post tariff hike", "5G monetisation gaining traction", "Africa business turnaround underway", "Strong volume breakout pattern"],
    fundamentals: { roe: 18.5, roce: 14.2, debtToEquity: 1.2, revenueGrowth: 12.5, profitGrowth: 28.4 },
    technicals: { rsi: 59, ma20: 1620, ma50: 1580, ma200: 1420, volumeBreakout: true },
    sentimentScore: 78,
  },
  {
    id: "6", symbol: "LT", name: "Larsen & Toubro", sector: "Infra",
    cmp: 3452.70, change: 45.20, changePct: 1.33, aiScore: 84, riskLevel: "Medium",
    expectedReturn1M: 3.2, expectedReturn3M: 8.5, expectedReturn1Y: 20.0, holdingDuration: "6-12 months",
    reasons: ["Order inflow growth of 22% YoY", "Government capex push beneficiary", "Margin expansion in services segment", "Breakout from ascending triangle"],
    fundamentals: { roe: 14.8, roce: 16.5, debtToEquity: 0.92, revenueGrowth: 15.2, profitGrowth: 18.6 },
    technicals: { rsi: 55, ma20: 3400, ma50: 3350, ma200: 3150, volumeBreakout: false },
    sentimentScore: 75,
  },
];

export const priceHistory = Array.from({ length: 90 }, (_, i) => ({
  date: new Date(Date.now() - (89 - i) * 86400000).toISOString().slice(0, 10),
  price: 4000 + Math.sin(i / 10) * 200 + i * 1.5 + (Math.random() - 0.5) * 50,
  predicted: i > 75 ? 4000 + Math.sin(i / 10) * 200 + i * 2 + (Math.random() - 0.5) * 30 : undefined,
}));
