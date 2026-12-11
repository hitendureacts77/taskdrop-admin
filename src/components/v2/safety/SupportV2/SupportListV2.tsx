import Link from 'next/link';
import type { SupportMetrics, TicketFilters, TicketRow } from '@/lib/data/support';
import { istDateTime, timeAgo } from '@/lib/format';
import { isTestRow } from '@/lib/test-data';
import { MAX_BULK } from '@/lib/bulk';
import { hoursSince, ticketNo } from '@/lib/support-calc';
import { reopenTicketsV2, resolveTicketsV2 } from '@/lib/v2/bulk-actions';
import { BulkSelect, BulkTick } from '../../BulkSelect';
import * as v2 from '../../ui';
import { statusOf, categoryWords, TABS, PriorityPill, WaitCell, MetricsStrip, FilterForm } from './shared';
import type { TicketTab } from './shared';

/** Help requests (v2): metrics, filters and a table that turns into cards on a phone. Urgent first, then longest waiting. */
export function SupportListV2({
  rows,
  counts,
  status,
  now: nowIso,
  canAct = false,
  metrics,
  filters = {},
  staff = [],
  meId = '',
}: {
  rows: TicketRow[];
  counts: Record<TicketTab, number | null>;
  status: TicketTab;
  now: string;
  canAct?: boolean;
  metrics?: SupportMetrics;
  filters?: TicketFilters;
  staff?: { id: string; name: string }[];
  meId?: string;
}) {
  const now = new Date(nowIso);
  const total = counts[status] ?? rows.length;
  const filtered = Boolean(filters.q || filters.priority || filters.category || filters.assignee);
  // Only answered requests can be resolved together (E6): one still waiting for a reply is never closed in bulk.
  const selectable = canAct && rows.some((t) => t.status === 'answered');
  const keep = new URLSearchParams();
  if (status !== 'waiting') keep.set('status', status);
  return (
    <>
      <v2.PageHeader
        crumbs={[{ label: 'Help & safety', href: '/support' }, { label: 'Help requests' }]}
        title="Help requests"
        sub="Questions and problems people sent from the app. Open one to read it and reply."
        right={
          <Link className="v2-btn sm" href="/support/replies">
            Saved replies
          </Link>
        }
      />
      {metrics ? <MetricsStrip m={metrics} /> : null}
      <v2.Tabs
        label="Show"
        items={TABS.map((t) => ({
          href: t.key === 'waiting' ? '/support' : `/support?status=${t.key}`,
          label: t.label,
          count: counts[t.key] ?? undefined,
          hot: t.key === 'waiting' && (counts.waiting ?? 0) > 0,
          active: t.key === status,
        }))}
      />
      <FilterForm status={status} filters={filters} staff={staff} meId={meId} />
      <v2.Card
        title={`${filtered ? rows.length.toLocaleString('en-IN') : total.toLocaleString('en-IN')} conversation${(filtered ? rows.length : total) === 1 ? '' : 's'}`}
        sub={`${filtered ? 'Matching your filters. ' : `Showing ${rows.length.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}. `}Urgent first, then the longest waiting.`}
      >
        <BulkSelect
          enabled={selectable}
          action={resolveTicketsV2}
          undo={reopenTicketsV2}
          area="people"
          label="Resolve"
          title="Resolve the selected help requests?"
          body={
            <p>
              They move to Resolved, and each person gets the usual “your help request was resolved” notification. Undo puts the requests back, but does not take the notification back. If someone writes
              again, theirs opens again.
            </p>
          }
          confirmLabel="Resolve"
          max={MAX_BULK}
        >
          <v2.DataTable
            caption="Help requests"
            selectable={selectable}
            columns={[{ label: 'Request' }, { label: 'From' }, { label: 'About' }, { label: 'Priority' }, { label: 'Assigned to' }, { label: 'Waiting' }, { label: 'Status' }, { label: 'Last message' }]}
            rows={rows.map((t) => {
              const st = statusOf(t.status);
              return {
                key: t.id,
                href: `/support/${t.id}`,
                select: selectable && t.status === 'answered' ? <BulkTick value={t.id} what={t.subject} /> : undefined,
                test: isTestRow({ userId: t.userId, title: t.subject }),
                late: Boolean(t.waitingSince) && hoursSince(t.waitingSince!, now) > 24,
                cells: [
                  <span key="s">
                    {t.number != null ? <span className="wp5-no">{ticketNo(t.number)} </span> : null}
                    <b>{t.subject}</b>
                    {t.taskId ? (
                      <small className="wp5-sub">
                        Task: <Link href={`/tasks/${t.taskId}`}>{t.taskTitle ?? 'open the task'}</Link>
                      </small>
                    ) : null}
                  </span>,
                  <Link key="u" href={`/users/${t.userId}`}>
                    {t.user}
                  </Link>,
                  categoryWords(t.category),
                  <PriorityPill key="pr" p={t.priority} />,
                  t.assignee ?? <span key="as" className="v2-muted">Nobody</span>,
                  <WaitCell key="w" since={t.waitingSince} now={now} />,
                  <v2.Pill key="p" tone={st.tone}>
                    {st.label}
                  </v2.Pill>,
                  <span key="t" title={istDateTime(t.updatedAt)}>
                    {timeAgo(t.updatedAt, now)}
                  </span>,
                ],
              };
            })}
            empty={filtered ? 'Nothing matches those filters' : status === 'waiting' ? 'Nobody is waiting for a reply' : 'Nothing here'}
          />
        </BulkSelect>
      </v2.Card>
    </>
  );
}
