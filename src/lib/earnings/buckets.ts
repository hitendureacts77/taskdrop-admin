import 'server-only';

// Day keys are "YYYY-MM-DD" Indian calendar dates. They compare correctly as
// strings, and doing arithmetic on them in UTC avoids every timezone trap.

export const toDate = (key: string) => new Date(`${key}T00:00:00Z`);
export const toKey = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(key: string, n: number): string {
  const d = toDate(key);
  d.setUTCDate(d.getUTCDate() + n);
  return toKey(d);
}

export function addMonths(key: string, n: number): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return toKey(new Date(Date.UTC(y, m - 1 + n, 1)));
}

export const monthStart = (key: string) => `${key.slice(0, 7)}-01`;

export function fmt(key: string, opts: Intl.DateTimeFormatOptions): string {
  return toDate(key).toLocaleDateString('en-IN', { timeZone: 'UTC', ...opts });
}

export const dayMonth = (key: string) => fmt(key, { day: 'numeric', month: 'short' });
export const dayMonthYear = (key: string) => fmt(key, { day: 'numeric', month: 'short', year: 'numeric' });
const weekdayDayMonth = (key: string) => fmt(key, { weekday: 'short', day: 'numeric', month: 'short' });

export function daysBetween(a: string, b: string): number {
  return Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86400000);
}


export type Unit = 'day' | 'week' | 'month';
export type Bucket = { from: string; to: string; short: string; long: string };

export function dayBuckets(today: string, n: number, shift: number, weekdayLabels: boolean): Bucket[] {
  const out: Bucket[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = addDays(today, -(i + shift));
    const isToday = k === today;
    out.push({
      from: k,
      to: addDays(k, 1),
      short: isToday ? 'Today' : weekdayLabels ? fmt(k, { weekday: 'short', day: 'numeric' }) : dayMonth(k),
      long: isToday ? `Today, ${dayMonth(k)}` : weekdayDayMonth(k),
    });
  }
  return out;
}

/** n days starting on a given day (for calendar months). */
export function daysFrom(startKey: string, n: number, today: string): Bucket[] {
  const out: Bucket[] = [];
  for (let i = 0; i < n; i++) {
    const k = addDays(startKey, i);
    const isToday = k === today;
    out.push({ from: k, to: addDays(k, 1), short: isToday ? 'Today' : dayMonth(k), long: isToday ? `Today, ${dayMonth(k)}` : weekdayDayMonth(k) });
  }
  return out;
}

export function daysInMonthOf(key: string): number {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Seven-day blocks ending today (the last block is "this week", i.e. the last 7 days). */
export function weekBuckets(today: string, n: number, shiftDays: number): Bucket[] {
  const out: Bucket[] = [];
  for (let j = 0; j < n; j++) {
    const end = addDays(today, -(n - 1 - j) * 7 - shiftDays);
    const from = addDays(end, -6);
    const isNow = end === today;
    out.push({
      from,
      to: addDays(end, 1),
      short: isNow ? 'This week' : dayMonth(from),
      long: `${dayMonth(from)} – ${isNow ? 'today' : dayMonth(end)}`,
    });
  }
  return out;
}

export function monthBuckets(today: string, n: number, shiftMonths: number): Bucket[] {
  const cur = monthStart(today);
  const out: Bucket[] = [];
  for (let j = 0; j < n; j++) {
    const from = addMonths(cur, -(n - 1 - j) - shiftMonths);
    const isNow = from === cur;
    out.push({
      from,
      to: addMonths(from, 1),
      short: isNow ? 'This month' : fmt(from, { month: 'short' }),
      long: isNow ? `${fmt(from, { month: 'long', year: 'numeric' })} (so far)` : fmt(from, { month: 'long', year: 'numeric' }),
    });
  }
  return out;
}

export function spanOf(buckets: Bucket[]): string {
  if (!buckets.length) return '';
  const first = buckets[0]!.from;
  const last = addDays(buckets[buckets.length - 1]!.to, -1);
  return `${dayMonth(first)}${first.slice(0, 4) !== last.slice(0, 4) ? ` ${first.slice(0, 4)}` : ''} – ${dayMonthYear(last)}`;
}

export type Tick = { index: number; text: string };

/** Which points get a date under the chart, so the axis reads cleanly at every range. */
export function ticksFor(unit: Unit, buckets: Bucket[]): Tick[] {
  const n = buckets.length;
  const at = (i: number, text?: string): Tick => ({ index: i, text: text ?? buckets[i]!.short });
  if (n <= 1) return n ? [at(0)] : [];

  if (unit === 'day' && n <= 8) return buckets.map((_, i) => at(i));
  if (unit === 'week' || unit === 'day') {
    const every = unit === 'week' ? 2 : Math.max(1, Math.round(n / 6));
    const out: Tick[] = [];
    for (let i = n - 1; i >= 0; i -= every) out.unshift(at(i));
    if (out[0]!.index >= Math.ceil(every / 2)) out.unshift(at(0));
    else if (out[0]!.index !== 0) out[0] = at(0);
    return out;
  }

  // months
  const year = (b: Bucket) => b.from.slice(0, 4);
  const shortYear = (b: Bucket) => `'${b.from.slice(2, 4)}`;
  if (n <= 13) {
    return buckets.map((b, i) => {
      if (i === n - 1) return at(i);
      const withYear = i === 0 || b.from.slice(5, 7) === '01';
      return at(i, withYear ? `${b.short} ${shortYear(b)}` : b.short);
    });
  }
  // Long ranges: one mark per year, on January, plus the start and "now".
  const out: Tick[] = [at(0, `${buckets[0]!.short} ${year(buckets[0]!)}`)];
  buckets.forEach((b, i) => {
    if (i > 0 && i < n - 1 && b.from.slice(5, 7) === '01' && i - out[out.length - 1]!.index >= 4) out.push(at(i, year(b)));
  });
  if (n - 1 - out[out.length - 1]!.index < 4 && out.length > 1) out.pop();
  out.push(at(n - 1, 'Now'));
  return out;
}
