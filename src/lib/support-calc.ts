/**
 * Help inbox rules (pure, no imports so it can be unit-tested on its own): ticket number words, priority order,
 * how long someone has waited (and its colour), sorting and the numbers in the metrics strip.
 */

export const PRIORITIES = ['normal', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

export function asPriority(v: unknown): Priority {
  return v === 'high' || v === 'urgent' ? v : 'normal';
}

const RANK: Record<Priority, number> = { urgent: 2, high: 1, normal: 0 };

/** "#1042", or "" for a ticket from before numbers existed. */
export function ticketNo(n: number | null | undefined): string {
  return n == null ? '' : `#${n}`;
}

export type WaitTone = 'ok' | 'wait' | 'bad';

/** Green under 4 hours, amber 4 to 24 hours, red over 24 hours. */
export function waitTone(hours: number): WaitTone {
  if (hours > 24) return 'bad';
  if (hours >= 4) return 'wait';
  return 'ok';
}

/**
 * Since when has the person waited? The time of their last message, but only when no staff reply came after it.
 * `messages` are the public ones (internal notes left out). Null when staff answered last or nobody wrote.
 */
export function waitingSince(messages: { fromStaff: boolean; createdAt: string }[]): string | null {
  let last: { fromStaff: boolean; createdAt: string } | null = null;
  for (const m of messages) if (!last || new Date(m.createdAt).getTime() >= new Date(last.createdAt).getTime()) last = m;
  return last && !last.fromStaff ? last.createdAt : null;
}

export function hoursSince(iso: string, now: Date): number {
  return Math.max(0, (now.getTime() - new Date(iso).getTime()) / 3_600_000);
}

/** "3 h", "1 d 4 h", "20 min": how long, in short words. */
export function waitWords(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 24) return `${Math.floor(hours)} h`;
  const d = Math.floor(hours / 24);
  const h = Math.floor(hours - d * 24);
  return h ? `${d} d ${h} h` : `${d} d`;
}

type Sortable = { priority: string; waitingSince: string | null; updatedAt: string };

/** Urgent first, then high, then the longest waiting; tickets not waiting come after, newest first. */
export function sortTickets<T extends Sortable>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const p = RANK[asPriority(b.priority)] - RANK[asPriority(a.priority)];
    if (p) return p;
    if (a.waitingSince && b.waitingSince) return new Date(a.waitingSince).getTime() - new Date(b.waitingSince).getTime();
    if (a.waitingSince) return -1;
    if (b.waitingSince) return 1;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Hours from the ticket opening to the first staff reply, for tickets that got one. */
export function firstResponseHours(rows: { createdAt: string; firstResponseAt: string | null }[]): number[] {
  const out: number[] = [];
  for (const r of rows) {
    if (!r.firstResponseAt) continue;
    const h = (new Date(r.firstResponseAt).getTime() - new Date(r.createdAt).getTime()) / 3_600_000;
    if (h >= 0) out.push(h);
  }
  return out;
}

export function averageRating(ratings: (number | null | undefined)[]): number | null {
  const r = ratings.filter((x): x is number => typeof x === 'number' && x >= 1 && x <= 5);
  return r.length ? Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 10) / 10 : null;
}

/** Free text from the search box: "#1042" or "1042" is a ticket number, anything else is words. */
export function parseSearch(raw: string): { number: number | null; words: string } {
  const q = raw.trim();
  const m = /^#?\s*(\d{1,9})$/.exec(q);
  if (m) return { number: Number(m[1]), words: '' };
  return { number: null, words: q.replace(/[%,()]/g, ' ').trim().slice(0, 80) };
}
