// Explicit .ts so node --test can run this file directly (npm test).
import { inr } from './format.ts';
import type { StaffArea } from './staff-roles.ts';

/**
 * "Needs you now": everything waiting on a person, ranked by how close it is to
 * missing its deadline. No server or browser code here, so the rules can be
 * tested and shared.
 *
 * The deadlines are TaskDrop's own promises to people (docs/ADMIN_BUILD_PROMPT.md,
 * section 3.1):
 *   refunds                   24 hours   (someone is waiting for their money)
 *   help requests             24 hours
 *   disputes                  48 hours   (the money stays frozen until you decide; owner confirmed 9 Dec (1.41 decision 3),
 *                                         plus one team alert when one goes late: migration 382)
 *   copyright notices         24 hours   (a takedown has to be prompt to be of use; also the restore once the 14 days
 *                                         after a counter-notice are over, counted from that day: plan 1.41 P8)
 *   flagged content           24 hours   (a report sits unseen otherwise; plan 1.41 P9. Owner confirmed 9 Dec
 *                                         (1.41 decisions 3, 5, 9))
 *   worker payouts            24 hours   (the worker did the job and waits for their share; a failed one must be sent
 *                                         again; plan 1.41. Owner confirmed 9 Dec (1.41 decisions 3, 5, 9))
 */

export type NeedsKind = 'refund' | 'dispute' | 'payout' | 'help' | 'flag' | 'copyright';

export type NeedsItem = {
  /** Unique within its kind. */
  id: string;
  kind: NeedsKind;
  title: string;
  sub: string;
  /** When it started waiting for a person (ISO). */
  since: string;
  href: string;
  /** Which staff role can act on it (see staff-roles.ts). */
  area: StaffArea;
  /** Fake seed person or an [e2e] job (lib/test-data.ts): left out when "Hide test data" is on (admin v2). */
  test?: boolean;
};

export const NEEDS_DEADLINE_HOURS: Record<NeedsKind, number> = {
  refund: 24,
  dispute: 48,
  payout: 24,
  help: 24,
  flag: 24,
  copyright: 24,
};

export const NEEDS_AREA: Record<NeedsKind, StaffArea> = {
  refund: 'money',
  dispute: 'money',
  payout: 'money',
  help: 'people',
  flag: 'people',
  copyright: 'people',
};

export const NEEDS_ICON: Record<NeedsKind, string> = {
  refund: 'undo',
  dispute: 'scale',
  payout: 'send',
  help: 'help',
  flag: 'flag',
  copyright: 'alert',
};

export const NEEDS_LABEL: Record<NeedsKind, string> = {
  refund: 'Refund',
  dispute: 'Dispute',
  payout: 'Worker payout',
  help: 'Help request',
  flag: 'Flagged content',
  copyright: 'Copyright',
};

/** ok: plenty of time. soon: the last quarter of the window. late: past it. */
export type SlaState = 'ok' | 'soon' | 'late';

export type Sla = { state: SlaState; dueAt: string; msLeft: number };

const HOUR = 3_600_000;

export function slaOf(item: Pick<NeedsItem, 'kind' | 'since'>, nowMs: number): Sla {
  const window = NEEDS_DEADLINE_HOURS[item.kind] * HOUR;
  const started = Date.parse(item.since);
  // A missing or unreadable date counts as just now, not as ancient.
  const dueMs = (Number.isFinite(started) ? started : nowMs) + window;
  const msLeft = dueMs - nowMs;
  const state: SlaState = msLeft < 0 ? 'late' : msLeft <= window / 4 ? 'soon' : 'ok';
  return { state, dueAt: new Date(dueMs).toISOString(), msLeft };
}

export type RankedNeed = NeedsItem & { sla: Sla };

/** Most overdue first, then the ones about to be, then the oldest of the rest. */
export function rankNeeds(items: NeedsItem[], nowMs: number): RankedNeed[] {
  return items
    .map((i) => ({ ...i, sla: slaOf(i, nowMs) }))
    .sort((a, b) => a.sla.msLeft - b.sla.msLeft || a.since.localeCompare(b.since) || a.id.localeCompare(b.id));
}

export function needsSummary(ranked: RankedNeed[]): { total: number; late: number; soon: number } {
  return {
    total: ranked.length,
    late: ranked.filter((r) => r.sla.state === 'late').length,
    soon: ranked.filter((r) => r.sla.state === 'soon').length,
  };
}

/** "5 h", "40 min", "3 days". */
function span(abs: number): string {
  const min = Math.round(abs / 60_000);
  return min < 60 ? `${min} min` : abs < 48 * HOUR ? `${Math.round(abs / HOUR)} h` : `${Math.round(abs / (24 * HOUR))} days`;
}

/** "5 h left", "2 h late", "40 min left", "3 days late". */
export function describeSla(sla: Sla): string {
  const abs = Math.abs(sla.msLeft);
  if (Math.round(abs / 60_000) < 1) return sla.msLeft < 0 ? 'just overdue' : 'due now';
  return `${span(abs)} ${sla.msLeft < 0 ? 'late' : 'left'}`;
}

/** The headline at the top of the dashboard: how many are past their promise, else when the next one falls due. */
export function lateHeadline(ranked: RankedNeed[]): { late: number; line: string } {
  const { late, total } = needsSummary(ranked);
  if (late) {
    const rest = total - late;
    return { late, line: `${late === 1 ? 'item is' : 'items are'} past the promised time${rest ? `, ${rest} more waiting` : ''}.` };
  }
  // Ranked most urgent first, so with nothing late the first row is the next promise to fall due.
  const next = ranked[0];
  if (!next) return { late: 0, line: 'Nothing late. Nothing is waiting.' };
  return { late: 0, line: Math.round(next.sla.msLeft / 60_000) < 1 ? 'Nothing late. The next promise is due now.' : `Nothing late. Next promise due in ${span(next.sla.msLeft)}.` };
}

/** How long it has been waiting: "12 min", "3 h", "2 days". */
export function waitingFor(since: string, nowMs: number): string {
  const started = Date.parse(since);
  const ms = Math.max(0, nowMs - (Number.isFinite(started) ? started : nowMs));
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min`;
  if (ms < 48 * HOUR) return `${Math.round(ms / HOUR)} h`;
  return `${Math.round(ms / (24 * HOUR))} days`;
}

// ------------------------------------------------------------- the sentences --

const nameOr = (v: string | null | undefined, fallback: string) => (v && v.trim() ? v.trim() : fallback);

export function refundNeed(r: { taskId: string; poster: string | null; dueMinor: number; title: string; since: string | null }, nowIso: string): NeedsItem {
  return {
    id: r.taskId,
    kind: 'refund',
    title: `Send ${inr(r.dueMinor)} back to ${nameOr(r.poster, 'the customer')}`,
    sub: `“${r.title}” was cancelled`,
    since: r.since ?? nowIso,
    href: '/refunds',
    area: NEEDS_AREA.refund,
  };
}

export function disputeNeed(d: { taskId: string; title: string; poster: string | null; worker: string | null; frozenMinor: number; since: string }): NeedsItem {
  const parties = d.worker ? `${nameOr(d.poster, 'Customer')} and ${d.worker}` : nameOr(d.poster, 'Customer');
  return {
    id: d.taskId,
    kind: 'dispute',
    title: `Decide “${d.title}”`,
    sub: d.frozenMinor > 0 ? `${parties} · ${inr(d.frozenMinor)} frozen` : `${parties} · nothing frozen`,
    since: d.since,
    href: `/tasks/${d.taskId}`,
    area: NEEDS_AREA.dispute,
  };
}

/** A worker's share waiting to be sent (due), or one that failed and must be sent again. */
export function payoutNeed(p: { id: string; worker: string | null; amountMinor: number; title: string | null; status: string; since: string }): NeedsItem {
  const failed = p.status === 'failed';
  const who = nameOr(p.worker, 'the worker');
  const job = p.title && p.title.trim() ? `“${p.title.trim().slice(0, 80)}”` : 'a finished task';
  return {
    id: p.id,
    kind: 'payout',
    title: failed ? `Send ${inr(p.amountMinor)} to ${who} again` : `Send ${inr(p.amountMinor)} to ${who}`,
    sub: failed ? `The last try failed · for ${job}` : p.status === 'sending' ? `Being sent now · for ${job}` : `Their share for ${job}`,
    since: p.since,
    href: failed ? '/payouts?tab=failed' : '/payouts',
    area: NEEDS_AREA.payout,
  };
}

export function helpNeed(t: { id: string; user: string | null; subject: string; since: string; number?: number | null; priority?: string }): NeedsItem {
  const tag = [t.number != null ? `#${t.number}` : '', t.priority === 'urgent' ? 'URGENT' : t.priority === 'high' ? 'High' : ''].filter(Boolean).join(' ');
  return {
    id: t.id,
    kind: 'help',
    title: `Reply to ${nameOr(t.user, 'someone')}`,
    sub: `${tag ? `${tag} · ` : ''}${t.subject || 'Help request'}`,
    since: t.since,
    href: `/support/${t.id}`,
    area: NEEDS_AREA.help,
  };
}

export function copyrightNeed(n: { id: string; complainant: string | null; work: string | null; since: string }): NeedsItem {
  const work = n.work && n.work.trim() ? `about “${n.work.trim().slice(0, 80)}”` : 'waiting for a decision';
  return {
    id: n.id,
    kind: 'copyright',
    title: 'Decide a copyright notice',
    sub: `${nameOr(n.complainant, 'A rights holder')} · ${work}`,
    since: n.since,
    href: '/copyright',
    area: NEEDS_AREA.copyright,
  };
}

const FLAG_WHAT: Record<string, string> = { task: 'a task', user: 'a person', message: 'a chat message', review: 'a review' };

/** A report of a task, person, message or review that nobody has looked at yet (plan 1.41 P9). */
export function flagNeed(r: { id: string; targetType: string; reason: string | null; since: string }): NeedsItem {
  const reason = r.reason && r.reason.trim() ? r.reason.trim().slice(0, 100) : 'no reason given';
  return {
    id: r.id,
    kind: 'flag',
    title: `Look at a report of ${FLAG_WHAT[r.targetType] ?? 'something'}`,
    sub: `Reason: ${reason}`,
    since: r.since,
    href: '/reports-queue',
    area: NEEDS_AREA.flag,
  };
}

/**
 * Material taken down after a copyright notice, whose uploader sent a counter-notice: once the waiting time is over
 * (restore_from, an Indian calendar day) and nobody said they went to court, it should be put back (plan 1.41 P8).
 * The id is prefixed so it never clashes with the same notice's "decide" item.
 */
export function copyrightRestoreNeed(n: { id: string; work: string | null; restoreFrom: string }): NeedsItem {
  const work = n.work && n.work.trim() ? `“${n.work.trim().slice(0, 80)}”` : 'the material';
  return {
    id: `restore:${n.id}`,
    kind: 'copyright',
    title: 'Restore material after a counter-notice',
    sub: `The waiting time is over: put back what was removed about ${work}, unless the rights holder went to court`,
    since: `${n.restoreFrom}T00:00:00+05:30`,
    href: '/copyright',
    area: NEEDS_AREA.copyright,
  };
}

/** Today as an Indian calendar day (YYYY-MM-DD): restore_from is compared in Asia/Kolkata, as the database does. */
export function istToday(nowMs: number): string {
  return new Date(nowMs + 5.5 * HOUR).toISOString().slice(0, 10);
}

// ------------------------------------------------------------ admin v2 list --

/** The kind filter on /needs-you (admin v2). An old ?kind=withdrawal address shows everything. */
export type NeedsFilter = 'all' | NeedsKind;

const FILTER_PARAM: Record<string, NeedsFilter> = {
  refund: 'refund',
  dispute: 'dispute',
  payout: 'payout',
  payouts: 'payout',
  help: 'help',
  flag: 'flag',
  flags: 'flag',
  copyright: 'copyright',
};

/** ?kind=... to a filter; anything unknown shows everything. */
export function parseNeedsFilter(v: string | string[] | undefined): NeedsFilter {
  const raw = Array.isArray(v) ? v[0] : v;
  return (raw && Object.hasOwn(FILTER_PARAM, raw.toLowerCase()) ? FILTER_PARAM[raw.toLowerCase()] : null) || 'all';
}

/** The address for a filter. */
export function needsFilterHref(f: NeedsFilter): string {
  return f === 'all' ? '/needs-you' : `/needs-you?kind=${f}`;
}

export const NEEDS_FILTER_LABEL: Record<NeedsKind, string> = {
  dispute: 'Disputes',
  refund: 'Refunds',
  payout: 'Worker payouts',
  help: 'Help requests',
  flag: 'Flagged content',
  copyright: 'Copyright notices',
};

/** The order of the filter chips: money kinds first, as the design shows them. */
export const NEEDS_FILTER_ORDER: NeedsKind[] = ['dispute', 'refund', 'payout', 'help', 'flag', 'copyright'];

/**
 * What the v2 list shows: test rows left out when "Hide test data" is on, then
 * the kind filter. `hidden` counts the test rows left out (for the note).
 * Counts per kind are taken after hiding, so chips, summary and rows agree.
 */
export function visibleNeeds<T extends NeedsItem>(
  items: T[],
  opts: { hideTest: boolean; filter: NeedsFilter },
): { rows: T[]; all: T[]; hidden: number; counts: Record<NeedsKind, number> } {
  const all = opts.hideTest ? items.filter((i) => !i.test) : items;
  const counts: Record<NeedsKind, number> = { refund: 0, dispute: 0, payout: 0, help: 0, flag: 0, copyright: 0 };
  for (const i of all) counts[i.kind] += 1;
  const rows = opts.filter === 'all' ? all : all.filter((i) => i.kind === opts.filter);
  return { rows, all, hidden: items.length - all.length, counts };
}
