import { DollarRate, StorageData } from '../types';

/**
 * Data layer for the reports: turns the stored data into per-month totals in ARS and USD.
 *
 * Rate rule: the dollar rate of a month is the LATEST rate dated inside that month. When a month has
 * none, the most recent earlier rate is carried forward (or the nearest later one when nothing is earlier).
 */

export type AreaKey = 'creditCards' | 'debts' | 'services' | 'investments' | 'expenses';

export const AREAS: { key: AreaKey; label: string; color: string }[] = [
  { key: 'creditCards', label: 'Credit Cards', color: '#667eea' },
  { key: 'debts', label: 'Debts', color: '#ef4444' },
  { key: 'services', label: 'Services', color: '#10b981' },
  { key: 'investments', label: 'Investments', color: '#f59e0b' },
  { key: 'expenses', label: 'Expenses', color: '#0ea5e9' },
];

export type Currency = 'ARS' | 'USD';

export interface MonthRate {
  rate: number;
  date: string; // YYYY-MM-DD of the rate that was used
  source: 'month' | 'carried' | 'nearest';
}

/** An amount as entered (ars + usd) plus its equivalent in each currency at the month's rate */
export interface Amount {
  ars: number;
  usd: number;
  arsEq: number; // everything in pesos
  usdEq: number; // everything in dollars
}

export interface MonthReport {
  month: string;
  rate: MonthRate | null;
  areas: Record<AreaKey, Amount>;
  expenseCategories: Record<string, Amount>;
  total: Amount;
}

export const emptyAmount = (): Amount => ({ ars: 0, usd: 0, arsEq: 0, usdEq: 0 });

export function addAmounts(a: Amount, b: Amount): Amount {
  return { ars: a.ars + b.ars, usd: a.usd + b.usd, arsEq: a.arsEq + b.arsEq, usdEq: a.usdEq + b.usdEq };
}

export function pick(amount: Amount, currency: Currency): number {
  return currency === 'ARS' ? amount.arsEq : amount.usdEq;
}

/** The latest valid rate of the month; see the rule at the top of this file */
export function getMonthRate(rates: DollarRate[], month: string): MonthRate | null {
  const valid = (rates ?? []).filter((r) => r && typeof r.date === 'string' && r.realValue > 0);
  if (valid.length === 0) return null;

  const latestOf = (list: DollarRate[]) =>
    list.reduce((best, r) => (r.date >= best.date ? r : best), list[0]);

  const inMonth = valid.filter((r) => r.date.slice(0, 7) === month);
  if (inMonth.length > 0) {
    const r = latestOf(inMonth);
    return { rate: r.realValue, date: r.date, source: 'month' };
  }

  const earlier = valid.filter((r) => r.date.slice(0, 7) < month);
  if (earlier.length > 0) {
    const r = latestOf(earlier);
    return { rate: r.realValue, date: r.date, source: 'carried' };
  }

  const later = valid.filter((r) => r.date.slice(0, 7) > month);
  const nearest = later.reduce((best, r) => (r.date < best.date ? r : best), later[0]);
  return { rate: nearest.realValue, date: nearest.date, source: 'nearest' };
}

function makeAmount(ars: number, usd: number, monthRate: number | null, usdConversionRate?: number): Amount {
  if (!monthRate) return { ars, usd, arsEq: ars, usdEq: usd };
  return {
    ars,
    usd,
    arsEq: ars + usd * monthRate,
    usdEq: usd + ars / (usdConversionRate && usdConversionRate > 0 ? usdConversionRate : monthRate),
  };
}

/** Totals of one month. Expenses generated from credit cards / debts are not counted again. */
export function computeMonth(data: StorageData, month: string): MonthReport {
  const rate = getMonthRate(data.dollarRates, month);
  const r = rate ? rate.rate : null;

  const activeCard = new Set((data.creditCards ?? []).filter((c) => c.isActive).map((c) => c.id));
  const activeDebt = new Set((data.debts ?? []).filter((d) => d.isActive).map((d) => d.id));
  const activeInvestment = new Map((data.investments ?? []).filter((i) => i.isActive).map((i) => [i.id, i]));

  const sum = (items: Amount[]) => items.reduce(addAmounts, emptyAmount());

  const creditCards = sum(
    (data.creditCardsMonthly ?? [])
      .filter((m) => m.month === month && activeCard.has(m.creditCardId))
      .map((m) => makeAmount(m.amountPesos || 0, m.amountDollars || 0, r))
  );

  const debts = sum(
    (data.debtsMonthly ?? [])
      .filter((m) => m.month === month && activeDebt.has(m.debtId))
      .map((m) =>
        makeAmount(
          (m.subpayments ?? []).reduce((s, sp) => s + (sp.amountARS || 0), 0),
          (m.subpayments ?? []).reduce((s, sp) => s + (sp.amountUSD || 0), 0),
          r
        )
      )
  );

  const services = sum(
    (data.services ?? []).filter((s) => s.month === month).map((s) => makeAmount(s.amountPesos || 0, 0, r))
  );

  const investments = sum(
    (data.investmentsMonthly ?? [])
      .filter((m) => m.month === month && activeInvestment.has(m.investmentId))
      .map((m) => {
        const inv = activeInvestment.get(m.investmentId)!;
        const value = m.amountPerPayment || 0;
        return inv.currency === 'USD' ? makeAmount(0, value, r) : makeAmount(value, 0, r);
      })
  );

  // Done expenses are converted to dollars with the rate saved when they were paid (if there is one)
  const expenseCategories: Record<string, Amount> = {};
  const manualExpenses = (data.expenses ?? []).filter((e) => e.month === month && !e.isFromRule);
  for (const e of manualExpenses) {
    const saved = e.status === 'done' ? e.dollarRateAtDone : undefined;
    const category = (e.category || '').trim() || 'Uncategorized';
    expenseCategories[category] = addAmounts(
      expenseCategories[category] ?? emptyAmount(),
      makeAmount(e.amountPesos || 0, e.amountDollars || 0, r, saved)
    );
  }
  const expenses = sum(Object.values(expenseCategories));

  const areas: Record<AreaKey, Amount> = { creditCards, debts, services, investments, expenses };
  const total = sum(Object.values(areas));

  return { month, rate, areas, expenseCategories, total };
}

export function monthsOfYear(year: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
}

/** Years that have any data (plus the given one), newest first */
export function availableYears(data: StorageData, include: number): number[] {
  const years = new Set<number>([include]);
  const add = (month?: string) => {
    const y = Number((month ?? '').slice(0, 4));
    if (y >= 2000 && y <= 2100) years.add(y);
  };
  (data.creditCardsMonthly ?? []).forEach((m) => add(m.month));
  (data.debtsMonthly ?? []).forEach((m) => add(m.month));
  (data.investmentsMonthly ?? []).forEach((m) => add(m.month));
  (data.services ?? []).forEach((m) => add(m.month));
  (data.expenses ?? []).forEach((m) => add(m.month));
  (data.dollarRates ?? []).forEach((r) => add(r.date));
  return Array.from(years).sort((a, b) => b - a);
}

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function shortMonth(month: string): string {
  const idx = Number(month.slice(5, 7)) - 1;
  return MONTH_SHORT[idx] ?? month;
}

/** 1,234,567 -> 1.2M, 12,300 -> 12.3k */
export function compactNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${+(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${+(value / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${+value.toFixed(abs >= 100 ? 0 : 2)}`;
}

export function formatAmount(value: number, currency: Currency, decimals = 0): string {
  const text = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${value < 0 ? '-' : ''}${currency === 'USD' ? 'US$' : '$'}${text}`;
}

/** Percent change from `from` to `to`; null when there is nothing to compare against */
export function percentChange(from: number, to: number): number | null {
  if (!from) return null;
  return ((to - from) / Math.abs(from)) * 100;
}
