import 'server-only';
import { createClient } from '../supabase/server';
import { istDayKey } from '../days';
import { emptySplit, addToSplit, mergeInto } from './split';
import type { Split, RangeKey } from './split';
import { toDate, toKey, addDays, addMonths, monthStart, fmt, dayMonth, dayMonthYear, daysBetween, dayBuckets, daysFrom, daysInMonthOf, weekBuckets, monthBuckets, spanOf, ticksFor } from './buckets';
import type { Unit, Bucket, Tick } from './buckets';

type DailyRow = { day: string; kind: string; amount_minor: number };

async function dailyTotals(sinceKey: string): Promise<Map<string, Split>> {
  const supabase = await createClient();
  const byDay = new Map<string, Split>();
  const add = (day: string, kind: string, amount: number) => {
    const s = byDay.get(day) ?? emptySplit();
    addToSplit(s, kind, amount);
    byDay.set(day, s);
  };

  // Preferred: added up by the database (migration 060).
  // Bound: rpc is a method that needs its client as `this`.
  type RpcFn = (
    fn: string,
    args: Record<string, unknown>,
  ) => { range: (a: number, b: number) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }> };
  const rpc = (supabase.rpc as unknown as RpcFn).bind(supabase);
  let usedRpc = true;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await rpc('admin_earnings_daily', { p_since: sinceKey }).range(from, from + 999);
    if (error) {
      // PGRST202: the function isn't there yet. Anything else is a real failure.
      if (error.code === 'PGRST202' || /could not find the function/i.test(error.message)) {
        usedRpc = false;
        byDay.clear();
        break;
      }
      throw new Error(`Could not read the company ledger: ${error.message}`);
    }
    const page = (data ?? []) as DailyRow[];
    for (const r of page) add(String(r.day).slice(0, 10), r.kind, Number(r.amount_minor));
    if (page.length < 1000) break;
  }
  if (usedRpc) return byDay;

  // Fallback: read every ledger row since then and add them up here.
  const sinceInstant = new Date(toDate(sinceKey).getTime() - 330 * 60 * 1000); // IST midnight
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('platform_ledger')
      .select('kind, amount_minor, created_at')
      .gte('created_at', sinceInstant.toISOString())
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`Could not read the company ledger: ${error.message}`);
    const page = (data ?? []) as { kind: string; amount_minor: number; created_at: string }[];
    for (const r of page) add(istDayKey(r.created_at), r.kind, Number(r.amount_minor));
    if (page.length < 1000) break;
  }
  return byDay;
}

async function firstEarningDay(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('platform_ledger')
    .select('created_at')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  const row = data as { created_at: string } | null;
  return row ? istDayKey(row.created_at) : null;
}


export type SeriesPoint = {
  short: string;
  long: string;
  split: Split;
  /** The matching point in the comparison period, when there is one. */
  prev: number | null;
  prevLong: string | null;
};

export type EarningsSeries = {
  range: RangeKey;
  unit: Unit;
  points: SeriesPoint[];
  ticks: Tick[];
  sum: number;
  prevSum: number | null;
  rangeSplit: Split;
  /** "29 Aug – 27 Sep 2026" */
  span: string;
  prevSpan: string | null;
  /** "Previous month" -- what the grey line is, in words. */
  prevName: string | null;
  firstEarningDay: string | null;
  today: Split;
  yesterday: number;
};

export async function getEarningsSeries(range: RangeKey, now: Date = new Date()): Promise<EarningsSeries> {
  const today = istDayKey(now);
  // Read while the daily totals are, except for "all time", which needs it to pick its buckets.
  const firstRead = firstEarningDay();
  firstRead.catch(() => undefined);

  let unit: Unit;
  let cur: Bucket[];
  let prev: Bucket[] | null = null;
  /** When the comparison line can't show the whole comparison period point for point (31 Jan vs 28 Feb), its total comes from here. */
  let prevWhole: Bucket | null = null;
  let prevName: string | null = null;
  const monthWord = (key: string) => fmt(key, { month: 'long' });
  const monthYear = (key: string) => fmt(key, { month: 'long', year: 'numeric' });
  switch (range) {
    case '7d':
      unit = 'day';
      cur = dayBuckets(today, 7, 0, true);
      prev = dayBuckets(today, 7, 7, true);
      prevName = 'The 7 days before';
      break;
    case 'month': {
      // 1st of this month to today, against the same dates last month.
      unit = 'day';
      const start = monthStart(today);
      const n = daysBetween(start, today) + 1;
      const prevStart = addMonths(start, -1);
      cur = daysFrom(start, n, today);
      prev = daysFrom(prevStart, Math.min(n, daysInMonthOf(prevStart)), today);
      prevName = `Same days in ${monthWord(prevStart)}`;
      break;
    }
    case 'lastmonth': {
      unit = 'day';
      const start = addMonths(monthStart(today), -1);
      const n = daysInMonthOf(start);
      const prevStart = addMonths(start, -1);
      cur = daysFrom(start, n, today);
      prev = daysFrom(prevStart, Math.min(n, daysInMonthOf(prevStart)), today);
      prevWhole = { from: prevStart, to: start, short: '', long: '' };
      prevName = monthYear(prevStart);
      break;
    }
    case '3m':
      unit = 'week';
      cur = weekBuckets(today, 13, 0);
      prev = weekBuckets(today, 13, 91);
      prevName = 'The 3 months before';
      break;
    case '1y':
      unit = 'month';
      cur = monthBuckets(today, 12, 0);
      prev = monthBuckets(today, 12, 12);
      {
        // This month is only partly over, so compare it with the same days a year ago.
        const [y, m, d] = today.split('-').map(Number) as [number, number, number];
        const lastYear = toKey(new Date(Date.UTC(y - 1, m - 1, Math.min(d, new Date(Date.UTC(y - 1, m, 0)).getUTCDate()))));
        const last = prev[prev.length - 1]!;
        prev[prev.length - 1] = { ...last, to: addDays(lastYear, 1), long: `${last.long} (to ${dayMonth(lastYear)})` };
      }
      prevName = 'The 12 months before';
      break;
    case '5y':
      unit = 'month';
      cur = monthBuckets(today, 60, 0);
      break;
    default: {
      // All time: from the first rupee TaskDrop earned, at a sensible grain.
      const start = (await firstRead) ?? today;
      const span = daysBetween(start, today) + 1;
      if (span <= 62) {
        unit = 'day';
        cur = dayBuckets(today, Math.max(span, 7), 0, false);
      } else if (span <= 26 * 7) {
        unit = 'week';
        cur = weekBuckets(today, Math.ceil(span / 7), 0);
      } else {
        unit = 'month';
        const months = (Number(today.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(start.slice(5, 7)) + 1;
        cur = monthBuckets(today, months, 0);
      }
    }
  }

  const earliest = (prev ?? cur)[0]!.from < cur[0]!.from ? (prev ?? cur)[0]!.from : cur[0]!.from;
  const since = earliest < addDays(today, -1) ? earliest : addDays(today, -1);
  const [first, byDay] = await Promise.all([firstRead, dailyTotals(since)]);

  const sumBucket = (b: Bucket): Split => {
    const s = emptySplit();
    for (const [day, split] of byDay) if (day >= b.from && day < b.to) mergeInto(s, split);
    return s;
  };

  const points: SeriesPoint[] = cur.map((b, i) => {
    const p = prev?.[i];
    return {
      short: b.short,
      long: b.long,
      split: sumBucket(b),
      prev: p ? sumBucket(p).total : null,
      prevLong: p ? p.long : null,
    };
  });

  const rangeSplit = emptySplit();
  for (const p of points) mergeInto(rangeSplit, p.split);

  return {
    range,
    unit,
    points,
    ticks: ticksFor(unit, cur),
    sum: rangeSplit.total,
    prevSum: prevWhole ? sumBucket(prevWhole).total : prev ? points.reduce((a, p) => a + (p.prev ?? 0), 0) : null,
    rangeSplit,
    span: spanOf(cur),
    prevSpan: prevWhole ? spanOf([prevWhole]) : prev ? spanOf(prev) : null,
    prevName: prev ? prevName : null,
    firstEarningDay: first,
    today: byDay.get(today) ?? emptySplit(),
    yesterday: byDay.get(addDays(today, -1))?.total ?? 0,
  };
}

/** "21 Sep 2026" for a day key. */
export function prettyDay(key: string): string {
  return dayMonthYear(key);
}
