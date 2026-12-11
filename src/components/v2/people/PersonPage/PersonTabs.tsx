import Link from 'next/link';
import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import { FinishButton, FollowUpForm } from '@/components/GrowthForms';
import type { UserDetail } from '@/lib/data';
import { inr, istDate, istDateTime, timeAgo } from '@/lib/format';
import type { FollowUp, Read } from '@/lib/growth';
import { signOutEverywhere } from '@/lib/session-actions';
import type { UserAuditEntry, UserDevice, UserPayment, UserSignIn } from '@/lib/user360';
import { Lock } from '../Lock';
import { PLATFORM_LABEL } from './shared';

function paymentStatus(status: string): { label: string; tone: v2.Tone } {
  if (status === 'paid') return { label: 'Paid', tone: 'ok' };
  if (status === 'failed') return { label: 'Failed', tone: 'danger' };
  if (status === 'cancelled') return { label: 'Cancelled', tone: 'mut' };
  return { label: 'Waiting', tone: 'wait' };
}

export function MoneyTab({ payments }: { payments: UserPayment[] | null }) {
  const paidIn = (payments ?? []).filter((p) => p.status === 'paid').reduce((s, p) => s + p.amountMinor, 0);
  return (
    <>
      <v2.Grid cols={4} className="wp3-keep2">
        <v2.Tile label="Paid in" value={payments ? inr(paidIn) : '—'} foot="shown payments" />
      </v2.Grid>
      <v2.Grid cols="main" className="wp3-mt">
        <v2.Card title="Payments in" sub="Money customers paid in. The latest 50.">
          {payments === null ? (
            <v2.SetupNotice what="Their payments could not be loaded just now. Reload the page. If it keeps happening, ask the developer to check the panel's server access." />
          ) : (
            <v2.DataTable
              columns={[{ label: 'When' }, { label: 'For' }, { label: 'Status' }, { label: 'Amount', right: true }]}
              rows={payments.map((p) => {
                const st = paymentStatus(p.status);
                return {
                  key: p.id,
                  cells: [
                    <span key="w" className="small nowrap">{istDateTime(p.paidAt ?? p.createdAt)}</span>,
                    p.purpose === 'escrow' ? (
                      p.taskId ? (
                        <Link key="f" href={`/tasks/${p.taskId}`}>
                          Funding a task
                        </Link>
                      ) : (
                        'Funding a task'
                      )
                    ) : (
                      'Another payment'
                    ),
                    <v2.Pill key="s" tone={st.tone}>{st.label}</v2.Pill>,
                    inr(p.amountMinor),
                  ],
                };
              })}
              empty="No payments in"
            />
          )}
        </v2.Card>
      </v2.Grid>
    </>
  );
}

export function FollowUpsTab({ userId, items, staff, me, now }: { userId: string; items: Read<FollowUp[]>; staff: { id: string; name: string }[]; me: string; now: Date }) {
  if (items.setup) return <v2.SetupNotice what="Their follow-ups could not be loaded just now. Reload the page." />;
  return (
    <v2.Grid cols="main">
      <v2.Card title="Follow-ups about this person">
        {items.error ? <v2.ErrorState detail={items.error} /> : null}
        <v2.DataTable
          columns={[{ label: 'What' }, { label: 'Owner' }, { label: 'Due' }, { label: 'Done by' }, { label: '' }]}
          rows={items.data.map((f) => {
            const done = f.status === 'done';
            const overdue = !done && f.dueAt && new Date(f.dueAt).getTime() < now.getTime();
            return {
              key: f.id,
              cells: [
                <span key="w">
                  <b>{f.title}</b>
                  {f.detail ? <span className="small v2-muted block">{f.detail}</span> : null}
                </span>,
                f.owner,
                f.dueAt ? overdue ? <v2.Pill key="d" tone="danger">Overdue · {istDate(f.dueAt)}</v2.Pill> : <span key="d" className="small">{istDateTime(f.dueAt)}</span> : '—',
                done ? f.completedBy ?? 'Done' : '—',
                <Lock key="a" area="people">
                  <FinishButton taskId={f.id} reopen={done} />
                </Lock>,
              ],
            };
          })}
          empty="No follow-ups. Add one on the right."
        />
      </v2.Card>
      <v2.Card title="Add a follow-up">
        <Lock area="people">
          <FollowUpForm staff={staff} me={me} userId={userId} />
        </Lock>
      </v2.Card>
    </v2.Grid>
  );
}

export function DevicesTab({ u, now, list, signIn, canSignOut }: { u: UserDetail; now: Date; list: UserDevice[] | null; signIn: UserSignIn | null; canSignOut: boolean }) {
  const first = u.name.split(' ')[0] ?? u.name;
  return (
    <v2.Grid cols="main">
      <v2.Card title="Devices" sub="Installs this person has used, newest first. App version and system show once they open a build that reports them.">
        {list === null ? (
          <v2.SetupNotice what="Their devices could not be loaded just now. Reload the page. If it keeps happening, ask the developer to check the panel's server access." />
        ) : (
          <v2.DataTable
            columns={[{ label: 'Platform' }, { label: 'App version' }, { label: 'Phone or browser' }, { label: 'First seen' }, { label: 'Last active' }]}
            rows={list.map((d, i) => ({
              key: String(i),
              cells: [
                PLATFORM_LABEL[d.platform] ?? d.platform,
                d.appVersion ? <span key="v" className="v2-mono">{d.appVersion}</span> : <span key="v" className="v2-muted">Not reported</span>,
                d.osVersion ?? '—',
                <span key="f" className="small nowrap">{istDateTime(d.registeredAt)}</span>,
                <span key="l" className="small nowrap">{timeAgo(d.lastSeenAt, now)}</span>,
              ],
            }))}
            empty="No device has reported in or allowed notifications"
          />
        )}
      </v2.Card>
      <v2.Card title="Sign-in" sub="How this person can get into their account.">
        {signIn === null ? (
          <v2.SetupNotice what="Sign-in methods could not be loaded just now. Reload the page. If it keeps happening, ask the developer to check the panel's server access." />
        ) : (
          <>
            <v2.KV
              rows={[
                ['Signs in with', signIn.methods.length ? signIn.methods.join(' · ') : 'No sign-in method found'],
                ['Last signed in', signIn.lastSignInAt ? istDateTime(signIn.lastSignInAt) : 'Has not signed in yet'],
              ]}
            />
            {canSignOut && !u.deletion ? (
              <div className="wp3-mt">
                <Confirm
                  action={signOutEverywhere}
                  hidden={{ userId: u.id, name: first }}
                  label="Sign out everywhere"
                  tier={2}
                  area="admin"
                  tone="warn"
                  title={`Sign ${u.name} out on every device?`}
                  body={<p>Ends all of their sessions. They can sign in again with the same method. A phone or browser that is already open stops working on its next request. Nothing else about the account changes.</p>}
                  reason={{ label: 'Why', placeholder: 'e.g. lost phone, asked by support' }}
                  confirmLabel="Sign out everywhere"
                />
              </div>
            ) : null}
          </>
        )}
      </v2.Card>
    </v2.Grid>
  );
}

export function AuditTab({ entries }: { entries: UserAuditEntry[] }) {
  return (
    <v2.Card title="Admin actions on this person" sub="From the audit log. Newest first, the latest 50.">
      <v2.DataTable
        columns={[{ label: 'When' }, { label: 'Who' }, { label: 'What' }]}
        rows={entries.map((e) => ({
          key: String(e.id),
          cells: [
            <span key="w" className="small nowrap">{istDateTime(e.at)}</span>,
            e.actor,
            <span key="a">
              {e.action}
              {e.detail ? <span className="small v2-muted block">{e.detail}</span> : null}
            </span>,
          ],
        }))}
        empty="Nothing recorded"
      />
    </v2.Card>
  );
}
