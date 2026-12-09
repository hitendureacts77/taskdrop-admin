import Link from 'next/link';
import type { PersonSummary, SupportMetrics, TicketDetail, TicketFilters, TicketRow } from '@/lib/data/support';
import { istDateTime, timeAgo } from '@/lib/format';
import type { FormAction } from '@/components/ConfirmAction';
import { isTestRow } from '@/lib/test-data';
import { MAX_BULK } from '@/lib/bulk';
import { hoursSince, ticketNo, waitTone, waitWords, type Priority } from '@/lib/support-calc';
import { reopenTicketsV2, resolveTicketsV2 } from '@/lib/v2/bulk-actions';
import { BulkSelect, BulkTick } from '../BulkSelect';
import { Confirm } from '../Confirm';
import * as v2 from '../ui';
import { ReplyBoxV2 } from './ReplyBoxV2';
import { InternalNoteV2, TicketAssignV2 } from './TicketControlsV2';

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

const statusOf = (s: string) => STATUS[s] ?? { label: 'Other', tone: 'mut' as const };
export const categoryWords = (c: string) => CATEGORY[c] ?? 'Something else';

const TABS: { key: TicketTab; label: string }[] = [
  { key: 'waiting', label: 'Waiting for a reply' },
  { key: 'answered', label: 'Answered' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'all', label: 'All' },
];

function PriorityPill({ p }: { p: Priority }) {
  const x = PRIORITY[p];
  return <v2.Pill tone={x.tone}>{x.label}</v2.Pill>;
}

/** How long they have waited, coloured: green under 4 h, amber 4 to 24 h, red over 24 h. Dash when staff answered last. */
function WaitCell({ since, now }: { since: string | null; now: Date }) {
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

function MetricsStrip({ m }: { m: SupportMetrics }) {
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

function FilterForm({ status, filters, staff, meId }: { status: TicketTab; filters: TicketFilters; staff: { id: string; name: string }[]; meId: string }) {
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

function Attachments({ refs }: { refs: string[] }) {
  if (!refs.length) return null;
  return (
    <ul className="wp5-att">
      {refs.map((r, i) => (
        <li key={r} title={r}>
          Photo {i + 1}
        </li>
      ))}
    </ul>
  );
}

function PersonCard({ p, now }: { p: PersonSummary; now: Date }) {
  return (
    <v2.Card title={`About ${p.name}`} sub="Who is asking.">
      <v2.KV
        rows={[
          ['Joined', p.joinedAt ? istDateTime(p.joinedAt) : 'Not recorded'],
          ['Tasks posted', `${p.tasksPosted.toLocaleString('en-IN')} (${p.tasksDone.toLocaleString('en-IN')} done)`],
          ['Phone', p.phone ?? 'Not known'],
          ['Email', p.email ?? 'Not known'],
          ['Open disputes', p.openDisputes.length ? p.openDisputes.map((d) => <Link key={d.taskId} href={`/tasks/${d.taskId}`}>{d.title}</Link>) : 'None'],
        ]}
      />
      {p.contactsMasked ? <p className="wp5-small">Phone and email are hidden for your role; only Admin and Support see them.</p> : null}
      <h4 className="wp5-h4">Last tasks</h4>
      {p.lastTasks.length ? (
        <ul className="wp5-mini">
          {p.lastTasks.map((t) => (
            <li key={t.id}>
              <Link href={`/tasks/${t.id}`}>{t.title}</Link> <span className="v2-muted">{t.status.toLowerCase().replace(/_/g, ' ')} · {timeAgo(t.createdAt, now)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="wp5-small">No tasks posted.</p>
      )}
      <h4 className="wp5-h4">Earlier help requests</h4>
      {p.earlier.length ? (
        <ul className="wp5-mini">
          {p.earlier.map((e) => (
            <li key={e.id}>
              <Link href={`/support/${e.id}`}>
                {ticketNo(e.number)} {e.subject}
              </Link>{' '}
              <span className="v2-muted">
                {statusOf(e.status).label.toLowerCase()}
                {e.rating != null ? ` · rated ${e.rating}/5` : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="wp5-small">This is their first.</p>
      )}
    </v2.Card>
  );
}

/**
 * One help request (v2). `reply` and `resolve` are left out for a role that may not answer: read only (B133).
 * `next` is the longest-waiting other request (E5); `saved` the saved replies, null when there are none to offer (E7).
 */
export function TicketV2({
  t,
  reply,
  resolve,
  assign,
  setPriority,
  addNote,
  staff = [],
  meId = '',
  person = null,
  now: nowIso,
  next = null,
  saved = null,
  canEditSaved = false,
}: {
  t: TicketDetail;
  reply?: FormAction;
  resolve?: FormAction;
  assign?: FormAction;
  setPriority?: FormAction;
  addNote?: FormAction;
  staff?: { id: string; name: string }[];
  meId?: string;
  person?: PersonSummary | null;
  now?: string;
  next?: { id: string; subject: string } | null;
  saved?: { id: string; title: string; body: string }[] | null;
  canEditSaved?: boolean;
}) {
  const st = statusOf(t.status);
  const now = nowIso ? new Date(nowIso) : new Date();
  const first = t.user.split(' ')[0] || t.user;
  const canAnswer = Boolean(reply && resolve);
  return (
    <>
      <v2.PageHeader
        crumbs={[{ label: 'Help requests', href: '/support?status=all' }, { label: t.number != null ? `${ticketNo(t.number)} ${t.subject}` : t.subject }]}
        title={
          <>
            {t.number != null ? <span className="wp5-no">{ticketNo(t.number)} </span> : null}
            {t.subject} <v2.TestTag show={isTestRow({ userId: t.userId, title: t.subject })} /> <v2.Pill tone={st.tone}>{st.label}</v2.Pill> <PriorityPill p={t.priority} />
          </>
        }
        sub={
          <>
            From <Link href={`/users/${t.userId}`}>{t.user}</Link> · about {categoryWords(t.category).toLowerCase()}
            {t.page ? ` · sent from ${t.page}` : ''} · opened {istDateTime(t.createdAt)}
            {t.taskId ? (
              <>
                {' '}
                · task <Link href={`/tasks/${t.taskId}`}>{t.taskTitle ?? 'open the task'}</Link>
              </>
            ) : null}
          </>
        }
      />
      {!canAnswer ? (
        <v2.Note tone="blue" title="View only">
          Your role can read this conversation, but only Admin, Support and Sales can reply or resolve it.
        </v2.Note>
      ) : null}
      <v2.Grid cols="main">
        <div className="wp5-stack">
          <v2.Card title="Conversation" sub={`${first} on the left, staff on the right. Yellow notes are only for staff.`}>
            {t.messages.length ? (
              <ol className="wp5-chat">
                {t.messages.map((m) => (
                  <li key={m.id} className={m.internal ? 'note' : m.fromStaff ? 'staff' : 'person'}>
                    {m.internal ? <strong className="wp5-only">Only staff see this</strong> : null}
                    <p>{m.body}</p>
                    <Attachments refs={m.attachments} />
                    <small>
                      {m.internal ? `Note by ${m.author}` : m.fromStaff ? 'TaskDrop team' : m.author} · {istDateTime(m.createdAt)}
                    </small>
                  </li>
                ))}
              </ol>
            ) : (
              <v2.Empty title="No messages yet" icon="inbox" />
            )}
          </v2.Card>
          {reply ? (
            <v2.Card title={`Reply to ${first}`} sub="They get a notification in the app.">
              <ReplyBoxV2 key={t.id} action={reply} ticketId={t.id} saved={saved} canEditSaved={canEditSaved} next={next} />
            </v2.Card>
          ) : null}
          {addNote ? (
            <v2.Card title="Internal note" sub="Only staff see this. The person is not told.">
              <InternalNoteV2 key={t.id} ticketId={t.id} action={addNote} />
            </v2.Card>
          ) : null}
        </div>
        <div className="wp5-side">
          {assign && setPriority ? (
            <v2.Card title="Who and how urgent">
              <TicketAssignV2 ticketId={t.id} assigneeId={t.assigneeId} staff={staff} priority={t.priority} assign={assign} setPriority={setPriority} meId={meId} />
            </v2.Card>
          ) : null}
          <v2.Card title="Next in line">
            {next ? (
              <>
                <p className="wp5-small">{next.subject}</p>
                <Link className="v2-btn sm" href={`/support/${next.id}`}>
                  Next waiting request →
                </Link>
              </>
            ) : (
              <p className="wp5-small">No other request is waiting for a reply.</p>
            )}
          </v2.Card>
          <v2.Card title="Done?">
            {t.status !== 'resolved' ? (
              <>
                <p className="wp5-small">Resolve it when there’s nothing left to do. They can still write back.</p>
                {resolve ? (
                  <Confirm
                    action={resolve}
                    hidden={{ ticketId: t.id }}
                    label="Mark as resolved"
                    tier={2}
                    area="people"
                    title="Mark this help request as resolved?"
                    body={<p>It moves to Resolved and {first} is asked how we did. If {first} writes again, it opens again. No money is involved.</p>}
                    confirmLabel="Resolve"
                  />
                ) : null}
              </>
            ) : (
              <p className="wp5-small">
                <v2.Pill tone="ok">Already resolved</v2.Pill> They can still write back; it opens again if they do.
                {t.rating != null ? ` They rated it ${t.rating}/5${t.ratingNote ? `: “${t.ratingNote}”` : ''}.` : ''}
              </p>
            )}
          </v2.Card>
          <v2.Card title="About this request">
            <v2.KV
              rows={[
                ['Ticket', t.number != null ? ticketNo(t.number) : 'Not numbered'],
                ['From', <Link key="u" href={`/users/${t.userId}`}>{t.user}</Link>],
                ['About', categoryWords(t.category)],
                ['Sent from', t.page ?? 'Not recorded'],
                ['Opened', istDateTime(t.createdAt)],
                ['First reply', t.firstResponseAt ? istDateTime(t.firstResponseAt) : 'Not yet'],
                ['Last message', istDateTime(t.updatedAt)],
                ['Reopened', t.reopenedCount ? `${t.reopenedCount} time${t.reopenedCount === 1 ? '' : 's'}` : 'Never'],
              ]}
            />
          </v2.Card>
          {person ? <PersonCard p={person} now={now} /> : null}
        </div>
      </v2.Grid>
    </>
  );
}
