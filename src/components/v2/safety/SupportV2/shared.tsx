import Link from 'next/link';
import type { SupportMetrics, TicketFilters } from '@/lib/data/support';
import { istDateTime } from '@/lib/format';
import { hoursSince, waitTone, waitWords, type Priority } from '@/lib/support-calc';
import * as v2 from '../../ui';

export type TicketTab = 'waiting' | 'answered' | 'resolved' | 'all';

const STATUS: Record<string, { label: string; tone: v2.Tone }> = {
  waiting: { label: 'Waiting for a reply', tone: 'wait' },
  answered: { label: 'Answered', tone: 'earn' },
  resolved: { label: 'Resolved', tone: 'ok' },
};

const CATEGORY: Record<string, string> = {
  payment: 'Payment',
  task: 'A task',
  account: 'Their account',
  safety: 'Safety',
  bug: 'Something broken',
  other: 'Something else',
};

const PRIORITY: Record<Priority, { label: string; tone: v2.Tone }> = {
  urgent: { label: 'Urgent', tone: 'danger' },
  high: { label: 'High', tone: 'wait' },
  normal: { label: 'Normal', tone: 'mut' },
};

export const statusOf = (s: string) => STATUS[s] ?? { label: 'Other', tone: 'mut' as const };
export const categoryWords = (c: string) => CATEGORY[c] ?? 'Something else';

export const TABS: { key: TicketTab; label: string }[] = [
  { key: 'waiting', label: 'Waiting for a reply' },
  { key: 'answered', label: 'Answered' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'all', label: 'All' },
];

export function PriorityPill({ p }: { p: Priority }) {
  const x = PRIORITY[p];
  return <v2.Pill tone={x.tone}>{x.label}</v2.Pill>;
}

/** How long they have waited, coloured: green under 4 h, amber 4 to 24 h, red over 24 h. Dash when staff answered last. */
export function WaitCell({ since, now }: { since: string | null; now: Date }) {
  if (!since) return <span className="v2-muted">–</span>;
  const h = hoursSince(since, now);
  return (
    <v2.Pill tone={waitTone(h)} title={`Since ${istDateTime(since)}`}>
      {waitWords(h)}
    </v2.Pill>
  );
}

const ratingWords = (r: number | null) => (r == null ? '–' : `${r} / 5`);
const hoursWords = (h: number | null) => (h == null ? '–' : waitWords(h));

export function MetricsStrip({ m }: { m: SupportMetrics }) {
  const n = (v: number | null) => (v == null ? '–' : v.toLocaleString('en-IN'));
  return (
    <v2.Grid cols={5}>
      <v2.Tile small label="Open" value={n(m.open)} foot="Not resolved yet" tone="blue" />
      <v2.Tile small label="Waiting over 24 h" value={n(m.waitingOver24h)} foot="Past our promise" tone={m.waitingOver24h ? 'red' : 'jade'} />
      <v2.Tile small label="First reply, median" value={hoursWords(m.medianFirstResponseHours)} foot="Opened in the last 7 days" tone="gold" />
      <v2.Tile small label="Resolved" value={n(m.resolved7d)} foot="Last 7 days" tone="jade" />
      <v2.Tile small label="Average rating" value={ratingWords(m.averageRating)} foot="Last 30 days" tone="orange" />
    </v2.Grid>
  );
}

export function FilterForm({ status, filters, staff, meId }: { status: TicketTab; filters: TicketFilters; staff: { id: string; name: string }[]; meId: string }) {
  return (
    <form className="v2-filters wp5-filters" action="/support" method="get" role="search">
      {status !== 'waiting' ? <input type="hidden" name="status" value={status} /> : null}
      <input type="search" name="q" defaultValue={filters.q} placeholder="#1042, a name or words" aria-label="Search help requests" />
      <select name="priority" defaultValue={filters.priority ?? ''} aria-label="Priority">
        <option value="">Any priority</option>
        <option value="urgent">Urgent</option>
        <option value="high">High</option>
        <option value="normal">Normal</option>
      </select>
      <select name="topic" defaultValue={filters.category ?? ''} aria-label="Topic">
        <option value="">Any topic</option>
        {Object.entries(CATEGORY).map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
      <select name="assignee" defaultValue={filters.assignee ?? ''} aria-label="Assigned to">
        <option value="">Anyone</option>
        <option value="me">Assigned to me</option>
        <option value="none">Unassigned</option>
        {staff
          .filter((s) => s.id !== meId)
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
      </select>
      <button type="submit" className="v2-btn sm">
        Filter
      </button>
      {filters.q || filters.priority || filters.category || filters.assignee ? (
        <Link className="v2-btn sm" href={status === 'waiting' ? '/support' : `/support?status=${status}`}>
          Clear
        </Link>
      ) : null}
    </form>
  );
}
