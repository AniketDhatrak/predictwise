export interface ETF {
  id: string;
  symbol: string;
  name: string;
  category: string;
  cmp: number;
  change: number;
  changePct: number;
  aum: number;
  expenseRatio: number;
  trackingIndex: string;
}

export const etfs: ETF[] = [
  { id: "etf1", symbol: "NIFTYBEES", name: "Nippon India ETF Nifty 50 BeES", category: "Index", cmp: 238.50, change: 2.80, changePct: 1.19, aum: 24500, expenseRatio: 0.04, trackingIndex: "Nifty 50" },
  { id: "etf2", symbol: "BANKBEES", name: "Nippon India ETF Bank BeES", category: "Sectoral", cmp: 478.20, change: 8.40, changePct: 1.79, aum: 12800, expenseRatio: 0.19, trackingIndex: "Nifty Bank" },
  { id: "etf3", symbol: "GOLDBEES", name: "Nippon India ETF Gold BeES", category: "Commodity", cmp: 58.90, change: 0.25, changePct: 0.43, aum: 18200, expenseRatio: 0.79, trackingIndex: "Gold" },
  { id: "etf4", symbol: "JUNIORBEES", name: "Nippon India ETF Junior BeES", category: "Index", cmp: 685.40, change: 12.10, changePct: 1.80, aum: 4200, expenseRatio: 0.15, trackingIndex: "Nifty Next 50" },
  { id: "etf5", symbol: "ITBEES", name: "Nippon India ETF Nifty IT", category: "Sectoral", cmp: 42.80, change: 0.92, changePct: 2.19, aum: 2800, expenseRatio: 0.22, trackingIndex: "Nifty IT" },
  { id: "etf6", symbol: "SETFNIF50", name: "SBI ETF Nifty 50", category: "Index", cmp: 242.10, change: 2.90, changePct: 1.21, aum: 19800, expenseRatio: 0.07, trackingIndex: "Nifty 50" },
  { id: "etf7", symbol: "LIQUIDBEES", name: "Nippon India ETF Liquid BeES", category: "Debt", cmp: 1000.02, change: 0.01, changePct: 0.001, aum: 32500, expenseRatio: 0.69, trackingIndex: "Liquid" },
  { id: "etf8", symbol: "SILVERBEES", name: "Nippon India Silver ETF", category: "Commodity", cmp: 82.40, change: -0.15, changePct: -0.18, aum: 3200, expenseRatio: 0.59, trackingIndex: "Silver" },
  { id: "etf9", symbol: "MIDCAPETF", name: "Motilal Oswal Midcap 100 ETF", category: "Index", cmp: 52.60, change: 1.20, changePct: 2.33, aum: 1800, expenseRatio: 0.22, trackingIndex: "Nifty Midcap 100" },
  { id: "etf10", symbol: "PHARMABEES", name: "Nippon India ETF Nifty Pharma", category: "Sectoral", cmp: 18.95, change: -0.12, changePct: -0.63, aum: 950, expenseRatio: 0.22, trackingIndex: "Nifty Pharma" },
];
