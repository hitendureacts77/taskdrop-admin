/**
 * The daily digest is written by the background job as "1 new people", "1 jobs posted" and so on.
 * The job lives in the user repo, so the admin fixes the count words when it shows the line: a lone "1"
 * gets the singular. Anything else is left exactly as written. Pure, so it can be tested.
 */
const SINGULAR: [RegExp, string][] = [
  [/(^|[^\d.,])1 new people\b/g, '$11 new person'],
  [/(^|[^\d.,])1 (?:jobs|tasks)\b/g, '$11 task'],
  [/(^|[^\d.,])1 open disputes\b/g, '$11 open dispute'],
  [/(^|[^\d.,])1 open help requests\b/g, '$11 open help request'],
];

export function singularDigest(body: string): string {
  return SINGULAR.reduce((s, [re, to]) => s.replace(re, to), body);
}

/** The heading over the alert list: it says how many are shown out of how many unread, so it agrees with the tab. */
export function alertsHeading(shown: number, unread: number, view: 'unread' | 'all', cap: number): { title: string; sub: string } {
  const noun = (n: number) => `alert${n === 1 ? '' : 's'}`;
  if (view === 'unread') {
    if (unread > shown) return { title: `Showing the latest ${shown} of ${unread} unread`, sub: 'Newest first. Mark these as read to see the older ones.' };
    return { title: `${shown} unread ${noun(shown)}`, sub: 'Newest first.' };
  }
  if (shown >= cap) return { title: `Showing the latest ${shown} ${noun(shown)}`, sub: `Newest first. Only the latest ${cap} are listed${unread ? `; ${unread} unread in all` : ''}.` };
  return { title: `${shown} ${noun(shown)}`, sub: 'Newest first.' };
}

// ------------------------------------------------------------- admin v2 --

export type AlertTone = 'ok' | 'earn' | 'wait' | 'bad' | 'danger' | 'mut';

/**
 * The morning brief body (migration 314): lines, with the bullets under "Needs a look:" flagged so they can be
 * highlighted, and the AI note from data.ai_note when it is there. Pure, so it can be tested.
 */
export type DigestLine = { text: string; attention: boolean };
export function digestParts(body: string, data: Record<string, unknown> | null): { lines: DigestLine[]; aiNote: string | null; aiAt: string | null } {
  let inList = false;
  const lines: DigestLine[] = [];
  for (const raw of singularDigest(body).split(/\r?\n/)) {
    const text = raw.trimEnd();
    if (!text.trim()) {
      inList = false;
      lines.push({ text: '', attention: false });
      continue;
    }
    if (/^needs a look\b/i.test(text.trim())) {
      inList = true;
      lines.push({ text, attention: false });
      continue;
    }
    lines.push({ text, attention: inList && /^\s*([-•*]|\d+[.)])\s+/.test(text) });
  }
  const note = data && typeof data.ai_note === 'string' ? data.ai_note.trim() : '';
  const at = data && typeof data.ai_at === 'string' ? data.ai_at : null;
  return { lines, aiNote: note || null, aiAt: note ? at : null };
}

/** Every alert kind the background jobs write, in plain words with a pill tone. Unknown kinds read "Other alert". */
export const ALERT_KIND: Record<string, { label: string; tone: AlertTone; money?: boolean; grouped?: boolean }> = {
  self_dealing: { label: 'Possible self-dealing', tone: 'bad', grouped: true },
  job_failed: { label: 'Background job failed', tone: 'danger', grouped: true },
  outbox_stuck: { label: 'Background jobs not receiving events', tone: 'danger', grouped: true },
  digest: { label: 'Morning brief', tone: 'mut', money: true },
  support: { label: 'Help request', tone: 'earn' },
  dispute: { label: 'Dispute', tone: 'bad' },
  dispute_late: { label: 'Dispute more than 48 hours late', tone: 'danger', money: true },
  reconcile: { label: 'Money check', tone: 'wait', money: true },
  // Migration 408 (user repo): money was paid or held, but the hire is not moving. Nothing is reopened or cancelled by a job; a person decides.
  hire_money_stuck: { label: 'Hire with money needs a decision', tone: 'danger', money: true },
  ai_cap_80: { label: 'AI free limit 80% used', tone: 'wait' },
  ai_cap_reached: { label: 'AI free limit used up', tone: 'bad' },
  ai_provider_refused: { label: 'AI provider refused calls', tone: 'bad' },
};

export function alertKind(kind: string): { label: string; tone: AlertTone; money: boolean; grouped: boolean } {
  const k = ALERT_KIND[kind];
  return k ? { label: k.label, tone: k.tone, money: Boolean(k.money), grouped: Boolean(k.grouped) } : { label: 'Other alert', tone: 'mut', money: false, grouped: false };
}

/**
 * Kinds that show company money: left out for a role that may not see money (Sales). The two old withdrawal kinds are
 * no longer written, but alerts already stored keep them out of Sales' sight.
 */
// money_mismatch / money_move_failed: written by the Plan B money jobs (Inngest). The database hides these, and every kind
// not on its allow-list, from Sales (migration 364); this list only keeps the panel's own filter in step.
const RETIRED_MONEY_ALERT_KINDS = ['withdrawal', 'payout_failed', 'money_mismatch', 'money_move_failed'];
export const MONEY_ALERT_KINDS: string[] = [
  ...Object.entries(ALERT_KIND)
    .filter(([, v]) => v.money)
    .map(([k]) => k),
  ...RETIRED_MONEY_ALERT_KINDS,
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOf = (v: unknown): string | null => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : null);

/**
 * Where an alert leads, from the ids the background job stored in `data`.
 * Only well-formed ids become links; money pages are left out when the viewer may not see money.
 */
export function alertLink(kind: string, data: Record<string, unknown> | null | undefined, seesMoney = true): { href: string; label: string } | null {
  const d = data ?? {};
  switch (kind) {
    case 'support': {
      const t = idOf(d.ticket_id);
      return t ? { href: `/support/${t}`, label: 'Open the help request' } : { href: '/support', label: 'Open Help requests' };
    }
    case 'dispute_late':
    case 'dispute': {
      const t = idOf(d.task_id);
      return t ? { href: `/tasks/${t}`, label: 'Open the task' } : { href: '/disputes', label: 'Open Disputes' };
    }
    case 'hire_money_stuck': {
      const t = idOf(d.task_id);
      return t ? { href: `/tasks/${t}`, label: 'Open the task' } : null;
    }
    case 'self_dealing': {
      const t = idOf(d.taskId) ?? idOf(d.task_id);
      return t ? { href: `/tasks/${t}`, label: 'Open the task' } : null;
    }
    case 'reconcile':
      return seesMoney ? { href: '/money/reconcile', label: 'Open the Money check' } : null;
    case 'job_failed':
    case 'outbox_stuck':
      return { href: '/settings/health', label: 'Open System health' };
    case 'digest':
      return seesMoney ? { href: '/reports', label: 'Open Business reports' } : null;
    default:
      return null;
  }
}

/** The background job's short name (e.g. "nightly-reconcile") on a failed-job alert, when it is a plain word. */
export function alertJobKey(kind: string, data: Record<string, unknown> | null | undefined): string | null {
  if (kind !== 'job_failed') return null;
  const j = data?.job;
  return typeof j === 'string' && /^[a-z0-9][a-z0-9_-]{0,60}$/i.test(j) ? j : null;
}

/**
 * The database wrote some alerts with the old words ("Poster: Ravi.", "On job <id> the poster and the worker use the same
 * device"). Staff see the current words: customer for poster, task for job. "Background job(s)" is another thing and stays.
 */
export function plainWords(text: string): string {
  const swap = (m: string, to: string) => (/^[A-Z]/.test(m) ? to.charAt(0).toUpperCase() + to.slice(1) : to);
  return text
    .replace(/\bposters?\b/gi, (m) => swap(m, m.length > 6 ? 'customers' : 'customer'))
    .replace(/(?<!background )\bjobs?\b/gi, (m) => swap(m, m.length > 3 ? 'tasks' : 'task'));
}

const UUID_IN_TEXT = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** Alert text without raw ids: "On job <id> the poster…" reads "On this job the poster…"; any other id is dropped. */
export function plainAlertBody(body: string): string {
  return plainWords(body)
    .replace(new RegExp(`\\b(job|task)\\s+${UUID_IN_TEXT}\\b`, 'gi'), 'this $1')
    .replace(new RegExp(`\\s*\\(?\\b${UUID_IN_TEXT}\\b\\)?`, 'gi'), '')
    .replace(/\(see cron\.job_run_details\)/gi, '(see the background job log)')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Groups repeated alerts of a noisy kind (self-dealing, the same failed job, stuck events) under the
 * newest one, so they do not bury the rest. Other kinds stay one per row. Order is kept (newest first).
 */
export function groupAlerts<T extends { kind: string; title: string }>(alerts: T[]): { head: T; rest: T[] }[] {
  const out: { head: T; rest: T[] }[] = [];
  const at = new Map<string, number>();
  for (const a of alerts) {
    const key = alertKind(a.kind).grouped ? `${a.kind}|${a.kind === 'job_failed' ? a.title : ''}` : null;
    const i = key === null ? undefined : at.get(key);
    if (i !== undefined) out[i]?.rest.push(a);
    else {
      if (key !== null) at.set(key, out.length);
      out.push({ head: a, rest: [] });
    }
  }
  return out;
}
