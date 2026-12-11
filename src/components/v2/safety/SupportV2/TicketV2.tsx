import Link from 'next/link';
import type { PersonSummary, TicketDetail } from '@/lib/data/support';
import { istDateTime, timeAgo } from '@/lib/format';
import type { FormAction } from '@/components/ConfirmAction';
import { isTestRow } from '@/lib/test-data';
import { ticketNo } from '@/lib/support-calc';
import { Confirm } from '../../Confirm';
import * as v2 from '../../ui';
import { ReplyBoxV2 } from '../ReplyBoxV2';
import { InternalNoteV2, TicketAssignV2 } from '../TicketControlsV2';
import { statusOf, categoryWords, PriorityPill } from './shared';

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
