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
  marketCap?: "Large" | "Mid" | "Small";
  volume?: number;
  marketCapValue?: number;
}

export interface SectorData {
  name: string;
  change: number;
  momentum: "Strong" | "Moderate" | "Weak";
}

export interface MutualFund {
  id: string;
  name: string;
  category: "Equity" | "Debt" | "Hybrid";
  riskLevel: "Low" | "Medium" | "High";
  nav: number;
  navChange: number;
  return1Y: number;
  return3Y: number;
  return5Y: number;
  aum: number;
  fundHouse: string;
}

export interface Commodity {
  id: string;
  name: string;
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  unit: string;
  trend: "Up" | "Down" | "Flat";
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
    sentimentScore: 85, marketCap: "Large", volume: 3240000, marketCapValue: 1502000,
  },
  {
    id: "2", symbol: "HDFCBANK", name: "HDFC Bank", sector: "Banking",
    cmp: 1685.40, change: 28.70, changePct: 1.73, aiScore: 89, riskLevel: "Low",
    expectedReturn1M: 4.1, expectedReturn3M: 10.5, expectedReturn1Y: 24.0, holdingDuration: "6-12 months",
    reasons: ["NII growth of 10.1% YoY", "Improving CASA ratio post-merger", "Technical breakout from consolidation", "Banking sector bullish trend"],
    fundamentals: { roe: 16.8, roce: 0, debtToEquity: 0, revenueGrowth: 10.1, profitGrowth: 35.2 },
    technicals: { rsi: 58, ma20: 1640, ma50: 1610, ma200: 1520, volumeBreakout: false },
    sentimentScore: 82, marketCap: "Large", volume: 8500000, marketCapValue: 1280000,
  },
  {
    id: "3", symbol: "RELIANCE", name: "Reliance Industries", sector: "Energy",
    cmp: 2945.80, change: -12.40, changePct: -0.42, aiScore: 85, riskLevel: "Medium",
    expectedReturn1M: 3.5, expectedReturn3M: 9.2, expectedReturn1Y: 22.0, holdingDuration: "3-6 months",
    reasons: ["Jio subscriber additions accelerating", "Retail EBITDA margins expanding", "Energy transition investments bearing fruit", "Approaching key support — high risk-reward"],
    fundamentals: { roe: 8.9, roce: 10.2, debtToEquity: 0.38, revenueGrowth: 4.5, profitGrowth: 7.8 },
    technicals: { rsi: 45, ma20: 2960, ma50: 2980, ma200: 2850, volumeBreakout: false },
    sentimentScore: 72, marketCap: "Large", volume: 6200000, marketCapValue: 1990000,
  },
  {
    id: "4", symbol: "INFY", name: "Infosys", sector: "IT",
    cmp: 1892.30, change: 34.10, changePct: 1.83, aiScore: 88, riskLevel: "Low",
    expectedReturn1M: 4.8, expectedReturn3M: 11.5, expectedReturn1Y: 26.0, holdingDuration: "6-12 months",
    reasons: ["Guidance upgrade for FY25 revenue growth", "Large deal wins in BFSI vertical", "Free cash flow yield of 3.8%", "Trading above all key moving averages"],
    fundamentals: { roe: 32.1, roce: 41.5, debtToEquity: 0.08, revenueGrowth: 6.2, profitGrowth: 9.4 },
    technicals: { rsi: 65, ma20: 1850, ma50: 1800, ma200: 1680, volumeBreakout: true },
    sentimentScore: 80, marketCap: "Large", volume: 5100000, marketCapValue: 785000,
  },
  {
    id: "5", symbol: "BHARTIARTL", name: "Bharti Airtel", sector: "Telecom",
    cmp: 1654.90, change: 22.50, changePct: 1.38, aiScore: 86, riskLevel: "Medium",
    expectedReturn1M: 3.9, expectedReturn3M: 10.8, expectedReturn1Y: 25.0, holdingDuration: "6-12 months",
    reasons: ["ARPU growth trajectory intact post tariff hike", "5G monetisation gaining traction", "Africa business turnaround underway", "Strong volume breakout pattern"],
    fundamentals: { roe: 18.5, roce: 14.2, debtToEquity: 1.2, revenueGrowth: 12.5, profitGrowth: 28.4 },
    technicals: { rsi: 59, ma20: 1620, ma50: 1580, ma200: 1420, volumeBreakout: true },
    sentimentScore: 78, marketCap: "Large", volume: 4300000, marketCapValue: 960000,
  },
  {
    id: "6", symbol: "LT", name: "Larsen & Toubro", sector: "Infra",
    cmp: 3452.70, change: 45.20, changePct: 1.33, aiScore: 84, riskLevel: "Medium",
    expectedReturn1M: 3.2, expectedReturn3M: 8.5, expectedReturn1Y: 20.0, holdingDuration: "6-12 months",
    reasons: ["Order inflow growth of 22% YoY", "Government capex push beneficiary", "Margin expansion in services segment", "Breakout from ascending triangle"],
    fundamentals: { roe: 14.8, roce: 16.5, debtToEquity: 0.92, revenueGrowth: 15.2, profitGrowth: 18.6 },
    technicals: { rsi: 55, ma20: 3400, ma50: 3350, ma200: 3150, volumeBreakout: false },
    sentimentScore: 75, marketCap: "Large", volume: 2100000, marketCapValue: 475000,
  },
];

// Extended stocks for All Stocks page
export const allStocks: StockPick[] = [
  ...topPicks,
  {
    id: "7", symbol: "WIPRO", name: "Wipro Ltd", sector: "IT",
    cmp: 542.80, change: 8.20, changePct: 1.53, aiScore: 72, riskLevel: "Medium",
    expectedReturn1M: 2.8, expectedReturn3M: 7.5, expectedReturn1Y: 18.0, holdingDuration: "3-6 months",
    reasons: ["New CEO driving turnaround", "AI services pipeline building"],
    fundamentals: { roe: 15.2, roce: 19.8, debtToEquity: 0.22, revenueGrowth: 3.1, profitGrowth: 5.4 },
    technicals: { rsi: 52, ma20: 530, ma50: 520, ma200: 490, volumeBreakout: false },
    sentimentScore: 65, marketCap: "Large", volume: 6800000, marketCapValue: 282000,
  },
  {
    id: "8", symbol: "ICICIBANK", name: "ICICI Bank", sector: "Banking",
    cmp: 1245.60, change: 18.90, changePct: 1.54, aiScore: 87, riskLevel: "Low",
    expectedReturn1M: 4.0, expectedReturn3M: 10.2, expectedReturn1Y: 23.0, holdingDuration: "6-12 months",
    reasons: ["Best-in-class asset quality", "Strong digital platform"],
    fundamentals: { roe: 17.5, roce: 0, debtToEquity: 0, revenueGrowth: 11.8, profitGrowth: 25.6 },
    technicals: { rsi: 61, ma20: 1220, ma50: 1190, ma200: 1100, volumeBreakout: true },
    sentimentScore: 84, marketCap: "Large", volume: 9200000, marketCapValue: 870000,
  },
  {
    id: "9", symbol: "SUNPHARMA", name: "Sun Pharma", sector: "Pharma",
    cmp: 1678.40, change: -15.30, changePct: -0.90, aiScore: 74, riskLevel: "Medium",
    expectedReturn1M: 2.1, expectedReturn3M: 6.8, expectedReturn1Y: 16.5, holdingDuration: "3-6 months",
    reasons: ["Specialty portfolio growing rapidly", "US generics stable"],
    fundamentals: { roe: 16.2, roce: 18.4, debtToEquity: 0.12, revenueGrowth: 9.8, profitGrowth: 14.2 },
    technicals: { rsi: 42, ma20: 1700, ma50: 1720, ma200: 1600, volumeBreakout: false },
    sentimentScore: 62, marketCap: "Large", volume: 3100000, marketCapValue: 402000,
  },
  {
    id: "10", symbol: "TATAMOTORS", name: "Tata Motors", sector: "Auto",
    cmp: 985.20, change: 12.60, changePct: 1.29, aiScore: 80, riskLevel: "Medium",
    expectedReturn1M: 3.5, expectedReturn3M: 9.0, expectedReturn1Y: 21.0, holdingDuration: "6-12 months",
    reasons: ["JLR margins improving", "EV push in India"],
    fundamentals: { roe: 22.4, roce: 15.8, debtToEquity: 0.85, revenueGrowth: 18.2, profitGrowth: 42.5 },
    technicals: { rsi: 56, ma20: 970, ma50: 950, ma200: 880, volumeBreakout: false },
    sentimentScore: 76, marketCap: "Large", volume: 7500000, marketCapValue: 365000,
  },
  {
    id: "11", symbol: "MARUTI", name: "Maruti Suzuki", sector: "Auto",
    cmp: 12450.00, change: 185.50, changePct: 1.51, aiScore: 82, riskLevel: "Low",
    expectedReturn1M: 3.8, expectedReturn3M: 9.5, expectedReturn1Y: 22.0, holdingDuration: "6-12 months",
    reasons: ["SUV mix improvement", "Export momentum strong"],
    fundamentals: { roe: 18.9, roce: 24.2, debtToEquity: 0.02, revenueGrowth: 14.5, profitGrowth: 22.8 },
    technicals: { rsi: 58, ma20: 12200, ma50: 12000, ma200: 11200, volumeBreakout: true },
    sentimentScore: 79, marketCap: "Large", volume: 1200000, marketCapValue: 390000,
  },
  {
    id: "12", symbol: "HINDUNILVR", name: "Hindustan Unilever", sector: "FMCG",
    cmp: 2580.40, change: -8.20, changePct: -0.32, aiScore: 70, riskLevel: "Low",
    expectedReturn1M: 1.5, expectedReturn3M: 5.2, expectedReturn1Y: 14.0, holdingDuration: "12+ months",
    reasons: ["Rural recovery thesis", "Premium portfolio strength"],
    fundamentals: { roe: 42.5, roce: 58.2, debtToEquity: 0.01, revenueGrowth: 2.8, profitGrowth: 4.5 },
    technicals: { rsi: 38, ma20: 2600, ma50: 2650, ma200: 2550, volumeBreakout: false },
    sentimentScore: 58, marketCap: "Large", volume: 1800000, marketCapValue: 607000,
  },
  {
    id: "13", symbol: "COALINDIA", name: "Coal India", sector: "Energy",
    cmp: 485.30, change: 12.80, changePct: 2.71, aiScore: 76, riskLevel: "Medium",
    expectedReturn1M: 3.0, expectedReturn3M: 8.0, expectedReturn1Y: 18.0, holdingDuration: "3-6 months",
    reasons: ["Dividend yield attractive", "Volume growth sustained"],
    fundamentals: { roe: 52.1, roce: 68.4, debtToEquity: 0.08, revenueGrowth: 6.5, profitGrowth: 8.2 },
    technicals: { rsi: 64, ma20: 472, ma50: 460, ma200: 420, volumeBreakout: true },
    sentimentScore: 70, marketCap: "Large", volume: 11000000, marketCapValue: 299000,
  },
  {
    id: "14", symbol: "PERSISTENT", name: "Persistent Systems", sector: "IT",
    cmp: 5842.50, change: 142.30, changePct: 2.49, aiScore: 90, riskLevel: "Medium",
    expectedReturn1M: 5.5, expectedReturn3M: 14.0, expectedReturn1Y: 32.0, holdingDuration: "6-12 months",
    reasons: ["Consistent 20%+ revenue growth", "Healthcare vertical booming"],
    fundamentals: { roe: 28.4, roce: 34.2, debtToEquity: 0.05, revenueGrowth: 22.5, profitGrowth: 28.4 },
    technicals: { rsi: 68, ma20: 5650, ma50: 5400, ma200: 4800, volumeBreakout: true },
    sentimentScore: 88, marketCap: "Mid", volume: 820000, marketCapValue: 89000,
  },
  {
    id: "15", symbol: "IRFC", name: "Indian Railway Finance", sector: "Infra",
    cmp: 168.40, change: 5.60, changePct: 3.44, aiScore: 68, riskLevel: "High",
    expectedReturn1M: 4.2, expectedReturn3M: 10.0, expectedReturn1Y: 25.0, holdingDuration: "3-6 months",
    reasons: ["Railway capex beneficiary", "PSU re-rating theme"],
    fundamentals: { roe: 13.2, roce: 5.8, debtToEquity: 8.5, revenueGrowth: 18.5, profitGrowth: 22.1 },
    technicals: { rsi: 72, ma20: 158, ma50: 148, ma200: 120, volumeBreakout: true },
    sentimentScore: 74, marketCap: "Mid", volume: 45000000, marketCapValue: 65000,
  },
  {
    id: "16", symbol: "TATAELXSI", name: "Tata Elxsi", sector: "IT",
    cmp: 7250.80, change: -85.40, changePct: -1.16, aiScore: 71, riskLevel: "High",
    expectedReturn1M: 2.0, expectedReturn3M: 6.5, expectedReturn1Y: 15.0, holdingDuration: "6-12 months",
    reasons: ["Design-led digital services", "Autonomous driving projects"],
    fundamentals: { roe: 38.5, roce: 50.2, debtToEquity: 0.01, revenueGrowth: 8.2, profitGrowth: 6.8 },
    technicals: { rsi: 35, ma20: 7400, ma50: 7500, ma200: 7200, volumeBreakout: false },
    sentimentScore: 55, marketCap: "Mid", volume: 320000, marketCapValue: 45000,
  },
  {
    id: "17", symbol: "ZOMATO", name: "Zomato Ltd", sector: "Media",
    cmp: 245.60, change: 8.90, changePct: 3.76, aiScore: 78, riskLevel: "High",
    expectedReturn1M: 5.0, expectedReturn3M: 12.0, expectedReturn1Y: 30.0, holdingDuration: "6-12 months",
    reasons: ["Blinkit hypergrowth", "Path to profitability clear"],
    fundamentals: { roe: 4.2, roce: 5.8, debtToEquity: 0.01, revenueGrowth: 55.2, profitGrowth: 120.0 },
    technicals: { rsi: 66, ma20: 235, ma50: 220, ma200: 180, volumeBreakout: true },
    sentimentScore: 82, marketCap: "Large", volume: 28000000, marketCapValue: 215000,
  },
  {
    id: "18", symbol: "Dixon", name: "Dixon Technologies", sector: "IT",
    cmp: 12850.00, change: 320.00, changePct: 2.55, aiScore: 83, riskLevel: "High",
    expectedReturn1M: 5.8, expectedReturn3M: 15.0, expectedReturn1Y: 35.0, holdingDuration: "6-12 months",
    reasons: ["India EMS boom beneficiary", "Apple supply chain entry"],
    fundamentals: { roe: 22.8, roce: 28.4, debtToEquity: 0.18, revenueGrowth: 42.5, profitGrowth: 55.2 },
    technicals: { rsi: 70, ma20: 12400, ma50: 11800, ma200: 10200, volumeBreakout: true },
    sentimentScore: 85, marketCap: "Mid", volume: 520000, marketCapValue: 76000,
  },
];

export const mutualFunds: MutualFund[] = [
  { id: "mf1", name: "SBI Bluechip Fund", category: "Equity", riskLevel: "Medium", nav: 82.45, navChange: 0.34, return1Y: 18.5, return3Y: 14.2, return5Y: 16.8, aum: 48520, fundHouse: "SBI MF" },
  { id: "mf2", name: "HDFC Mid-Cap Opportunities", category: "Equity", riskLevel: "High", nav: 145.20, navChange: 0.82, return1Y: 28.4, return3Y: 22.1, return5Y: 20.5, aum: 42800, fundHouse: "HDFC MF" },
  { id: "mf3", name: "Axis Long Term Equity", category: "Equity", riskLevel: "Medium", nav: 92.30, navChange: -0.15, return1Y: 15.2, return3Y: 12.8, return5Y: 14.5, aum: 32100, fundHouse: "Axis MF" },
  { id: "mf4", name: "ICICI Pru Balanced Advantage", category: "Hybrid", riskLevel: "Low", nav: 62.80, navChange: 0.12, return1Y: 12.8, return3Y: 10.5, return5Y: 12.2, aum: 56200, fundHouse: "ICICI Pru MF" },
  { id: "mf5", name: "Kotak Corporate Bond Fund", category: "Debt", riskLevel: "Low", nav: 35.42, navChange: 0.02, return1Y: 7.8, return3Y: 7.2, return5Y: 8.1, aum: 15400, fundHouse: "Kotak MF" },
  { id: "mf6", name: "Mirae Asset Large Cap", category: "Equity", riskLevel: "Medium", nav: 105.60, navChange: 0.45, return1Y: 20.2, return3Y: 16.5, return5Y: 18.2, aum: 38900, fundHouse: "Mirae Asset MF" },
  { id: "mf7", name: "Parag Parikh Flexicap", category: "Equity", riskLevel: "Medium", nav: 72.85, navChange: 0.28, return1Y: 22.5, return3Y: 18.8, return5Y: 21.2, aum: 52400, fundHouse: "PPFAS MF" },
  { id: "mf8", name: "Nippon Small Cap Fund", category: "Equity", riskLevel: "High", nav: 168.90, navChange: 1.45, return1Y: 35.2, return3Y: 28.5, return5Y: 25.8, aum: 28600, fundHouse: "Nippon MF" },
  { id: "mf9", name: "HDFC Short Term Debt", category: "Debt", riskLevel: "Low", nav: 28.65, navChange: 0.01, return1Y: 7.2, return3Y: 6.8, return5Y: 7.5, aum: 18200, fundHouse: "HDFC MF" },
  { id: "mf10", name: "DSP Equity & Bond Fund", category: "Hybrid", riskLevel: "Medium", nav: 248.50, navChange: 0.65, return1Y: 16.8, return3Y: 13.5, return5Y: 15.2, aum: 8900, fundHouse: "DSP MF" },
  { id: "mf11", name: "Quant Active Fund", category: "Equity", riskLevel: "High", nav: 582.30, navChange: 4.20, return1Y: 42.5, return3Y: 32.8, return5Y: 28.5, aum: 9200, fundHouse: "Quant MF" },
  { id: "mf12", name: "Tata Digital India Fund", category: "Equity", riskLevel: "High", nav: 42.80, navChange: 0.92, return1Y: 25.8, return3Y: 18.2, return5Y: 22.5, aum: 11500, fundHouse: "Tata MF" },
];

export const commodities: Commodity[] = [
  { id: "c1", name: "Gold", symbol: "GOLD", price: 72450, change: 320, changePct: 0.44, unit: "₹/10g", trend: "Up" },
  { id: "c2", name: "Silver", symbol: "SILVER", price: 88250, change: -180, changePct: -0.20, unit: "₹/kg", trend: "Down" },
  { id: "c3", name: "Crude Oil", symbol: "CRUDEOIL", price: 6842, change: 85, changePct: 1.26, unit: "₹/barrel", trend: "Up" },
  { id: "c4", name: "Copper", symbol: "COPPER", price: 812.40, change: 5.60, changePct: 0.69, unit: "₹/kg", trend: "Up" },
  { id: "c5", name: "Natural Gas", symbol: "NATGAS", price: 228.50, change: -4.20, changePct: -1.81, unit: "₹/mmBtu", trend: "Down" },
  { id: "c6", name: "Aluminium", symbol: "ALUMINIUM", price: 232.80, change: 1.40, changePct: 0.60, unit: "₹/kg", trend: "Up" },
  { id: "c7", name: "Zinc", symbol: "ZINC", price: 268.90, change: -2.10, changePct: -0.78, unit: "₹/kg", trend: "Down" },
  { id: "c8", name: "Nickel", symbol: "NICKEL", price: 1542.00, change: 18.50, changePct: 1.21, unit: "₹/kg", trend: "Up" },
];

export const priceHistory = Array.from({ length: 90 }, (_, i) => ({
  date: new Date(Date.now() - (89 - i) * 86400000).toISOString().slice(0, 10),
  price: 4000 + Math.sin(i / 10) * 200 + i * 1.5 + (Math.random() - 0.5) * 50,
  predicted: i > 75 ? 4000 + Math.sin(i / 10) * 200 + i * 2 + (Math.random() - 0.5) * 30 : undefined,
}));

// Searchable items for global search
export type SearchableItem = {
  id: string;
  type: "stock" | "mutualfund" | "commodity";
  name: string;
  symbol: string;
  price: number;
  change: number;
  changePct: number;
};

export const getSearchableItems = (): SearchableItem[] => [
  ...allStocks.map(s => ({ id: s.id, type: "stock" as const, name: s.name, symbol: s.symbol, price: s.cmp, change: s.change, changePct: s.changePct })),
  ...mutualFunds.map(f => ({ id: f.id, type: "mutualfund" as const, name: f.name, symbol: f.fundHouse, price: f.nav, change: f.navChange, changePct: (f.navChange / f.nav) * 100 })),
  ...commodities.map(c => ({ id: c.id, type: "commodity" as const, name: c.name, symbol: c.symbol, price: c.price, change: c.change, changePct: c.changePct })),
];
