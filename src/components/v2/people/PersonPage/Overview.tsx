import Link from 'next/link';
import type { ReactNode } from 'react';
import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import { MiniButton, BroadcastForm, NoteForm, TagForm } from '@/components/CrmForms';
import { OwnerForm } from '@/components/CrmOwnerForms';
import { TagChip } from '@/components/views/PersonCrm';
import type { PersonCrm, TimelineEvent } from '@/lib/crm';
import { deleteAccount, deleteNote, removeTag, updateNote } from '@/lib/crm-actions';
import type { UserDetail } from '@/lib/data';
import { inr, istDate, istDateTime, phone } from '@/lib/format';
import { taskStatus, type Tone as OldTone } from '@/lib/labels';
import { isTestTitle } from '@/lib/test-data';
import type { UserWarning } from '@/lib/user360';
import { Lock } from '../Lock';
import { TONE, BLOCKER_FOR_ADMIN } from './shared';

export function Overview({
  u,
  now,
  crm,
  timeline,
  hideMoney,
  hideTest,
  warnings,
}: {
  u: UserDetail;
  now: Date;
  crm: PersonCrm;
  timeline: TimelineEvent[];
  hideMoney: boolean;
  hideTest: boolean;
  warnings: { setup: boolean; rows: UserWarning[] };
}) {
  const first = u.name.split(' ')[0] ?? u.name;
  // Hide test data: leave out [e2e] jobs from their job lists.
  const posted = hideTest ? u.posted.filter((t) => !isTestTitle(t.title)) : u.posted;
  const worked = hideTest ? u.worked.filter((t) => !isTestTitle(t.title)) : u.worked;

  return (
    <v2.Grid cols="main">
      <div className="wp3-stack">
        <v2.Card title="Notes & follow-ups" sub="Private to staff. Add a reminder date and it shows on the Customer hub when it’s due.">
          <Lock area="people">
            <NoteForm userId={u.id} />
          </Lock>
          {crm.notes.length ? (
            <ul className="wp3-notes">
              {crm.notes.map((n) => {
                const overdue = n.followUpAt && !n.doneAt && new Date(n.followUpAt).getTime() <= now.getTime();
                return (
                  <li key={n.id} className={n.pinned ? 'pinned' : undefined}>
                    <div className="wp3-spread">
                      <span className="small v2-muted">
                        {n.pinned ? '📌 ' : ''}
                        {n.author} · {istDateTime(n.createdAt)}
                        {n.followUpAt ? (
                          <>
                            {' · '}
                            {n.doneAt ? (
                              <>follow-up done {istDate(n.doneAt)}</>
                            ) : (
                              <b className={overdue ? 'wp3-due' : undefined}>
                                follow up {istDate(n.followUpAt)}
                                {overdue ? ' (due)' : ''}
                              </b>
                            )}
                          </>
                        ) : null}
                      </span>
                      <Lock area="people">
                        <span className="v2-row wp3-note-acts">
                          <MiniButton action={updateNote} hidden={{ noteId: n.id, userId: u.id, what: n.pinned ? 'unpin' : 'pin' }}>
                            {n.pinned ? 'Unpin' : 'Pin'}
                          </MiniButton>
                          {n.followUpAt ? (
                            <MiniButton action={updateNote} hidden={{ noteId: n.id, userId: u.id, what: n.doneAt ? 'reopen' : 'done' }}>
                              {n.doneAt ? 'Reopen' : 'Done'}
                            </MiniButton>
                          ) : null}
                          <MiniButton action={deleteNote} hidden={{ noteId: n.id, userId: u.id }} title="Delete note">
                            Delete
                          </MiniButton>
                        </span>
                      </Lock>
                    </div>
                    <p className="wp3-note-body">{n.body}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="small v2-muted">No notes yet.</p>
          )}
        </v2.Card>

        <v2.Card title={`Tasks ${first} posted`}>
          <v2.DataTable
            columns={[{ label: 'Task' }, { label: 'Status' }, { label: 'Price', right: true }, { label: 'Posted' }]}
            rows={posted.map((t) => {
              const st = taskStatus(t.status);
              return {
                key: t.id,
                href: `/tasks/${t.id}`,
                test: isTestTitle(t.title),
                cells: [t.title, <v2.Pill key="s" tone={TONE[st.tone as OldTone] ?? 'mut'}>{st.label}</v2.Pill>, t.priceMinor !== null ? inr(t.priceMinor) : '—', <span key="d" className="small nowrap">{istDate(t.createdAt)}</span>],
              };
            })}
            empty="Hasn’t posted a task"
          />
        </v2.Card>

        <v2.Card title={`Tasks ${first} worked on`}>
          <v2.DataTable
            columns={[{ label: 'Task' }, { label: 'Status' }, ...(hideMoney ? [] : [{ label: 'Customer paid', right: true }]), { label: 'Hired' }]}
            rows={worked.map((t) => {
              const st = taskStatus(t.status);
              return {
                key: `${t.id}-${t.createdAt}`,
                href: `/tasks/${t.id}`,
                test: isTestTitle(t.title),
                cells: [
                  t.title,
                  <v2.Pill key="s" tone={TONE[st.tone as OldTone] ?? 'mut'}>{st.label}</v2.Pill>,
                  ...(hideMoney ? [] : [inr(t.escrowMinor)]),
                  <span key="d" className="small nowrap">{istDate(t.createdAt)}</span>,
                ],
              };
            })}
            empty="Hasn’t worked on a task"
          />
        </v2.Card>

        <v2.Card title={`${first}’s activity`} sub="Everything that has happened to them, newest first.">
          <ol className="wp3-tl">
            {timeline.map((e, i) => (
              <li key={i} className={`t-${e.tone}`}>
                <span>
                  <b>{e.label}</b>
                  {e.detail ? (
                    <>
                      {' · '}
                      {e.href ? <Link href={e.href}>{e.detail}</Link> : <span>{e.detail}</span>}
                    </>
                  ) : e.href ? (
                    <>
                      {' · '}
                      <Link href={e.href}>open</Link>
                    </>
                  ) : null}
                </span>
                <small>{istDateTime(e.at)}</small>
              </li>
            ))}
          </ol>
        </v2.Card>
      </div>

      <div className="wp3-stack">
        {u.deletion ? null : (
          <>
            <v2.Card title="Looked after by" sub={crm.owner ? crm.owner.name : 'Nobody yet. Pick someone to keep in touch with this customer.'}>
              <Lock area="people">
                <OwnerForm userId={u.id} current={crm.owner?.id ?? null} staff={crm.staff} />
              </Lock>
            </v2.Card>

            <v2.Card title="Tags" sub="Labels only staff see. Use them to group people, then message or export the group.">
              {crm.tags.length ? (
                <ul className="wp3-taglist">
                  {crm.tags.map((t) => (
                    <li key={t.id}>
                      <TagChip tag={t} />
                      <Lock area="people">
                        <MiniButton action={removeTag} hidden={{ userId: u.id, tagId: t.id }} title={`Remove tag “${t.name}”`}>
                          ✕
                        </MiniButton>
                      </Lock>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="small v2-muted">No tags.</p>
              )}
              <Lock area="people">
                <TagForm userId={u.id} suggestions={crm.allTags.filter((t) => !crm.tags.some((x) => x.id === t.id)).map((t) => t.name)} />
              </Lock>
            </v2.Card>

            <v2.Card title={`Message ${first}`} sub="Goes to their TaskDrop notifications, and a push on their phone." id="message">
              <Lock area="people">
                <BroadcastForm audiences={[]} fixedPerson={{ id: u.id, name: u.name }} />
              </Lock>
              <p className="small wp3-subhead">Sent to {first}</p>
              {crm.messages.length ? (
                <ul className="wp3-list">
                  {crm.messages.map((m) => (
                    <li key={m.id}>
                      <span>
                        <b>{m.title}</b> · “{m.body}”
                        <span className="small v2-muted block">
                          {m.by} · {istDateTime(m.at)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="small v2-muted">Nothing sent yet.</p>
              )}
            </v2.Card>
          </>
        )}

        <v2.Card title="Contact">
          {u.contactKnown ? (
            <v2.KV
              rows={[
                ['Phone', u.phone ? (u.contactsMasked ? u.phone : phone(u.phone)) : '—'],
                ['Email', u.email ?? '—'],
                ...(u.bio ? ([['Bio', `“${u.bio}”`]] as [ReactNode, ReactNode][]) : []),
              ]}
            />
          ) : (
            <v2.SetupNotice what="Phone and email could not be loaded just now. Reload the page. If it keeps happening, ask the developer to check the panel's server access." />
          )}
          {u.contactKnown ? (
            <p className="small v2-muted wp3-mt">
              {u.contactsMasked ? 'Partly hidden. Full phone and email are shown to Admin and Support only.' : 'Shown in full for Admin and Support. Opening this page was written to the audit log.'}
            </p>
          ) : null}
        </v2.Card>

        <v2.Card title="Ratings">
          <v2.Grid cols={2}>
            <v2.Tile small label="As a worker" value={u.workerReviews ? `${u.workerRating.toFixed(1)}★` : '—'} foot={u.workerReviews ? `${u.workerReviews} reviews` : 'No reviews'} />
            <v2.Tile small label="As a customer" value={u.posterReviews ? `${u.posterRating.toFixed(1)}★` : '—'} foot={u.posterReviews ? `${u.posterReviews} reviews` : 'No reviews'} />
          </v2.Grid>
          {u.reviews.length ? (
            <ul className="wp3-list wp3-mt">
              {u.reviews.map((r, i) => (
                <li key={i}>
                  <span className="small">
                    <b>{'★'.repeat(Math.max(0, Math.min(5, Math.round(r.rating))))}</b> {r.author} · as {r.aboutRole}
                    {r.comment ? <> · “{r.comment}”</> : null}
                  </span>
                  <Link href={`/tasks/${r.taskId}`} className="small">
                    Task →
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </v2.Card>

        <v2.Card
          title={
            <>
              Warnings <v2.NewTag />
            </>
          }
          sub="Warnings staff sent them. They read each one in their notifications."
        >
          {warnings.setup ? (
            <v2.SetupNotice what="Their warnings could not be loaded just now. Reload the page." />
          ) : warnings.rows.length ? (
            <ul className="wp3-list">
              {warnings.rows.map((w) => (
                <li key={w.id}>
                  <span className="small">
                    <b>“{w.reason}”</b>
                    <span className="v2-muted block">
                      by {w.by} · {istDateTime(w.at)}
                      {w.fromReport ? ' · from a flagged-content report' : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="small v2-muted">None.</p>
          )}
        </v2.Card>

        <v2.Card title="Past suspensions">
          {crm.suspensionHistory.length ? (
            <ul className="wp3-list">
              {crm.suspensionHistory.map((s) => (
                <li key={s.id}>
                  <span className="small">
                    <b>“{s.reason}”</b>
                    <span className="v2-muted block">
                      by {s.by} · {istDate(s.at)} · lifted {s.liftedAt ? istDate(s.liftedAt) : ''}
                      {s.liftedBy ? ` by ${s.liftedBy}` : ''}
                      {s.liftNote ? ` · note: “${s.liftNote}”` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="small v2-muted">None.</p>
          )}
        </v2.Card>

        {u.deletion || hideMoney ? null : (
          <v2.Card title="Delete account" sub="When someone asks through support, or to close an account for good.">
            {u.deletionBlockers.length ? (
              <>
                <p className="small">
                  <b>Can’t delete it yet:</b>
                </p>
                <ul className="small wp3-ul">
                  {u.deletionBlockers.map((b) => (
                    <li key={b.code}>{BLOCKER_FOR_ADMIN[b.code]?.(first) ?? b.message}</li>
                  ))}
                </ul>
              </>
            ) : (
              <Confirm
                action={deleteAccount}
                hidden={{ userId: u.id, name: first }}
                label="Delete account"
                tier={3}
                area="admin"
                tone="danger"
                small
                title={`Delete ${u.name}’s account?`}
                body={
                  <ul>
                    <li>{first} is signed out everywhere and their name, photo, contact details, saved payment details and sign-in methods are removed. They are not sent a message.</li>
                    <li>Open tasks they posted that nobody has paid for are closed, and their chat messages are erased.</li>
                    <li>Tasks that went ahead and payments stay, shown as “Deleted user”, as the law requires.</li>
                    <li>
                      <b>This can’t be undone.</b> Their phone number or Google account would make a new, empty account if used again.
                    </li>
                  </ul>
                }
                reason={{ label: 'Why? (kept on record)', placeholder: 'e.g. asked by email on 6 Oct' }}
                word="DELETE"
                confirmLabel="Delete account"
              />
            )}
          </v2.Card>
        )}
        <p className="small v2-muted">
          Person id <span className="v2-mono">{u.id}</span>
        </p>
      </div>
    </v2.Grid>
  );
}
