/**
 * The Earnings entries page's "When" tabs as instants, in Indian time. Shared by the page and its spreadsheet, so
 * both always cover the same lines.
 */
import { addIstDays, istMidnight, istParts, startOfIstDay } from './days.ts';

export const ENTRY_WHEN_KEYS = ['today', '7d', 'month', 'lastmonth', 'all'] as const;

export function entryRange(when: string, now: Date = new Date()): { since?: Date; until?: Date } {
  const { y, m } = istParts(now);
  if (when === 'today') return { since: startOfIstDay(now) };
  if (when === '7d') return { since: addIstDays(startOfIstDay(now), -6) };
  if (when === 'month') return { since: istMidnight(y, m, 1) };
  if (when === 'lastmonth') return { since: istMidnight(y, m - 1, 1), until: istMidnight(y, m, 1) };
  return {};
}
