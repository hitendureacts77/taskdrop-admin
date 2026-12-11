import 'server-only';

/**
 * TaskDrop's own earnings over time, from platform_ledger.
 *
 * Every range is built from one list of per-day totals (Indian calendar days),
 * which are then grouped into days, weeks or months. The per-day totals come
 * from admin_earnings_daily() when migration 060 is applied -- one small query
 * however long the history -- and otherwise from reading the ledger rows and
 * adding them up here, which gives the same numbers but gets slower as the
 * ledger grows.
 */


export type Split = { commission: number; fee: number; promotions: number; other: number; total: number };
export const emptySplit = (): Split => ({ commission: 0, fee: 0, promotions: 0, other: 0, total: 0 });

export function addToSplit(s: Split, kind: string, amount: number) {
  if (kind === 'worker_commission') s.commission += amount;
  else if (kind === 'poster_fee') s.fee += amount;
  else if (kind === 'ad_revenue') s.promotions += amount;
  else s.other += amount; // corrections, and any kind added later
  s.total += amount;
}

export function mergeInto(into: Split, from: Split) {
  into.commission += from.commission;
  into.fee += from.fee;
  into.promotions += from.promotions;
  into.other += from.other;
  into.total += from.total;
}


export type RangeKey = '7d' | 'month' | 'lastmonth' | '3m' | '1y' | '5y' | 'all';

/** Calendar words a person would use, each with a named, dated comparison (never just "previous period"). */
export const RANGES: { key: RangeKey; label: string }[] = [
  { key: '7d', label: '7 days' },
  { key: 'month', label: 'This month' },
  { key: 'lastmonth', label: 'Last month' },
  { key: '3m', label: '3 months' },
  { key: '1y', label: '1 year' },
  { key: '5y', label: '5 years' },
  { key: 'all', label: 'All time' },
];

export function parseRange(v: string | string[] | undefined, fallback: RangeKey = 'month'): RangeKey {
  const s = Array.isArray(v) ? v[0] : v;
  return RANGES.some((r) => r.key === s) ? (s as RangeKey) : fallback;
}
