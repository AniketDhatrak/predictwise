// Indian stock market holidays for 2025-2026 (NSE/BSE)
const HOLIDAYS_2025 = [
  "2025-01-26", "2025-02-26", "2025-03-14", "2025-03-31",
  "2025-04-10", "2025-04-14", "2025-04-18", "2025-05-01",
  "2025-06-27", "2025-08-15", "2025-08-27", "2025-10-02",
  "2025-10-21", "2025-10-22", "2025-11-05", "2025-11-26",
  "2025-12-25",
];

const HOLIDAYS_2026 = [
  "2026-01-26", "2026-02-17", "2026-03-03", "2026-03-20",
  "2026-03-30", "2026-04-03", "2026-04-14", "2026-05-01",
  "2026-06-17", "2026-07-17", "2026-08-15", "2026-08-28",
  "2026-10-02", "2026-10-10", "2026-10-20", "2026-10-26",
  "2026-11-25", "2026-12-25",
];

const ALL_HOLIDAYS = new Set([...HOLIDAYS_2025, ...HOLIDAYS_2026]);

export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

export function isNseMarketHoliday(istDateStr: string): boolean {
  return ALL_HOLIDAYS.has(istDateStr);
}

export function isMarketHoliday(date: Date): boolean {
  const dateStr = date.toISOString().slice(0, 10);
  return ALL_HOLIDAYS.has(dateStr);
}

export function isMarketOpen(date?: Date): boolean {
  const d = date || new Date();
  // Convert to IST
  const ist = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  
  if (isWeekend(ist) || isMarketHoliday(ist)) return false;
  
  const hours = ist.getHours();
  const minutes = ist.getMinutes();
  const timeInMinutes = hours * 60 + minutes;
  
  // Market hours: 9:15 AM to 3:30 PM IST
  return timeInMinutes >= 555 && timeInMinutes <= 930;
}

export function isMarketClosed(): boolean {
  return !isMarketOpen();
}

export function getNextTradingDay(): Date {
  const now = new Date();
  const candidate = new Date(now);
  candidate.setDate(candidate.getDate() + 1);
  
  while (isWeekend(candidate) || isMarketHoliday(candidate)) {
    candidate.setDate(candidate.getDate() + 1);
  }
  
  return candidate;
}

export function getNextSessionLabel(): string | undefined {
  if (!isMarketClosed()) return undefined;
  
  const next = getNextTradingDay();
  const today = new Date();
  const diffDays = Math.ceil((next.getTime() - today.getTime()) / 86400000);
  
  if (diffDays <= 1) return "next trading session";
  
  return `${next.toLocaleDateString("en-IN", { weekday: "long", month: "short", day: "numeric" })}`;
}
