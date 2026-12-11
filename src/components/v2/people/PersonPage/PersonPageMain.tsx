import type { ReactNode } from 'react';
import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import { TagChip } from '@/components/views/PersonCrm';
import { FixBirthDate } from '../FixBirthDate';
import { USER_TABS, type UserTab } from '@/components/views/UserTabs';
import type { PersonCrm, TimelineEvent } from '@/lib/crm';
import { isAgeLock } from '@/lib/age-lock';
import { suspendUser, unsuspendUser } from '@/lib/crm-actions';
import type { UserDetail } from '@/lib/data';
import { isTestName } from '@/lib/data';
import { istDate, istDateTime, timeAgo } from '@/lib/format';
import type { FollowUp, Read } from '@/lib/growth';
import { initials } from '@/lib/labels';
import { isTestUserId } from '@/lib/test-data';
import type { UserAuditEntry, UserDevice, UserPayment, UserSignIn, UserWarning } from '@/lib/user360';
import { warnPerson } from '@/lib/v2/people-actions';
import { Overview } from './Overview';
import { MoneyTab, FollowUpsTab, DevicesTab, AuditTab } from './PersonTabs';

export type PersonTabs = {
  payments?: UserPayment[] | null;
  followUps?: { items: Read<FollowUp[]>; me: string };
  devices?: { list: UserDevice[] | null; signIn: UserSignIn | null; canSignOut: boolean };
  audit?: UserAuditEntry[];
};

export function PersonPage({
  u,
  now: nowIso,
  crm,
  timeline,
  tab,
  hideMoney,
  hideTest,
  warnings,
  data,
}: {
  u: UserDetail;
  now: string;
  crm: PersonCrm;
  timeline: TimelineEvent[];
  tab: UserTab;
  hideMoney: boolean;
  hideTest: boolean;
  warnings: { setup: boolean; rows: UserWarning[] };
  data: PersonTabs;
}) {
  const now = new Date(nowIso);
  const first = u.name.split(' ')[0] ?? u.name;
  const isAdmin = u.roles.includes('admin');
  const isTest = isTestUserId(u.id) || isTestName(u.name);

  const header = (
    <>
      <v2.PageHeader
        crumbs={[{ label: 'People', href: '/users' }, { label: u.name }]}
        title={
          <span className="wp3-who lg">
            <span className={`wp3-av lg${u.isWorker ? ' b' : ''}`} aria-hidden="true">
              {initials(u.name)}
            </span>
            <span>
              {u.name}
              <v2.TestTag show={isTest} />
            </span>
          </span>
        }
        sub={
          <>
            <span className="v2-row wp3-pills">
              {isAdmin ? <v2.Pill tone="wait">Admin</v2.Pill> : null}
              {u.isWorker ? <v2.Pill tone="earn">Worker</v2.Pill> : null}
              <v2.Pill tone="ok">Customer</v2.Pill>
              {u.availableNow ? <v2.Pill tone="ok">Available now</v2.Pill> : null}
              {crm.suspension ? <v2.Pill tone="danger">Suspended</v2.Pill> : null}
              {u.deletion ? <v2.Pill tone="mut">Deleted</v2.Pill> : null}
              {crm.tags.map((t) => (
                <TagChip key={t.id} tag={t} />
              ))}
            </span>
            <span className="small v2-muted block wp3-meta">
              {u.username ? `@${u.username} · ` : ''}
              {u.place ? `${u.place} · ` : ''}joined {istDate(u.joinedAt)}
              {u.lastSeenAt ? ` · last seen ${timeAgo(u.lastSeenAt, now)}` : ''}
            </span>
          </>
        }
        right={
          u.deletion ? null : (
            <div className="v2-row">
              <Confirm
                action={warnPerson}
                hidden={{ userId: u.id }}
                label={
                  <>
                    Warn <v2.NewTag />
                  </>
                }
                tier={2}
                area="people"
                tone="warn"
                title={`Warn ${u.name}?`}
                body={<p>{first} sees this message in their TaskDrop notifications, with a reminder to follow the community rules. It is kept on their record and in the audit log.</p>}
                reason={{ label: 'Message they read', placeholder: 'e.g. Please keep payments inside the app.' }}
                confirmLabel="Send warning"
              />
              {isAdmin || crm.suspension ? null : (
                <Confirm
                  action={suspendUser}
                  hidden={{ userId: u.id, name: first }}
                  label="Suspend"
                  tier={2}
                  area="people"
                  tone="danger"
                  title={`Suspend ${u.name}?`}
                  body={
                    <ul>
                      <li>{first} is signed out on every device now and can’t sign in, post, send offers or chat until you let them back in. They are not sent a message.</li>
                      <li>Their offers on open tasks are withdrawn, and they are taken off any task they were invited to.</li>
                      <li>
                        A task they were hired for that has not started goes back to open, and the customer is told (and refunded if they had already paid). A task already in progress is
                        sent to Disputes for you to decide, and the customer’s money stays held.
                      </li>
                      <li>Tasks they posted themselves stay as they are.</li>
                      <li>You can undo the suspension any time with “Let back in”; withdrawn offers and tasks that were reopened do not come back. Admins can’t be suspended.</li>
                    </ul>
                  }
                  reason={{ label: 'Reason (kept on their record)', placeholder: 'e.g. posting spam tasks' }}
                  confirmLabel={`Suspend ${first}`}
                />
              )}
            </div>
          )
        }
      />

      {u.deletion ? (
        <v2.Note title="This account was deleted">
          {u.deletion.by ? <>Deleted by {u.deletion.by}</> : <>The person deleted it themselves</>}, {istDateTime(u.deletion.at)}
          {u.deletion.reason ? <> · “{u.deletion.reason}”</> : null}. Their name, contact details and sign-in are gone and it can’t be signed in to again. Paid tasks,
          payments stay for the records, as “Deleted user”.
        </v2.Note>
      ) : crm.suspension ? (
        <v2.Blocker
          title={`${u.name} is suspended.`}
          action={
            isAgeLock(crm.suspension.reason) ? (
            <FixBirthDate userId={u.id} />
            ) : (
            <Confirm
              action={unsuspendUser}
              hidden={{ userId: u.id, name: first }}
              label={`Let ${first} back in`}
              tier={2}
              area="people"
              tone="plain"
              title={`Let ${u.name} back in?`}
              body={<p>They can use TaskDrop as normal straight away, and get a notification saying so.</p>}
              fields={
                <>
                  <label htmlFor="wp3-lift-note">Note (optional)</label>
                  <textarea id="wp3-lift-note" name="note" rows={2} maxLength={500} placeholder="e.g. sorted it out on a call" />
                </>
              }
              confirmLabel="Let them back in"
            />
            )
          }
        >
          “{crm.suspension.reason}” · by {crm.suspension.by} · {istDateTime(crm.suspension.at)}. {first} can’t sign in. Their tasks and money are exactly where they were.
        </v2.Blocker>
      ) : null}

      <v2.Tabs
        label="Sections"
        items={USER_TABS.filter((t) => !(hideMoney && t.key === 'money')).map((t) => ({
          href: `/users/${u.id}${t.key === 'overview' ? '' : `?tab=${t.key}`}`,
          label: t.label,
          active: t.key === tab,
        }))}
      />
    </>
  );

  let body: ReactNode;
  if (tab === 'money' && !hideMoney) body = <MoneyTab payments={data.payments ?? null} />;
  else if (tab === 'followups' && data.followUps) body = <FollowUpsTab userId={u.id} items={data.followUps.items} staff={crm.staff} me={data.followUps.me} now={now} />;
  else if (tab === 'devices' && data.devices) body = <DevicesTab u={u} now={now} {...data.devices} />;
  else if (tab === 'audit' && data.audit) body = <AuditTab entries={data.audit} />;
  else body = <Overview u={u} now={now} crm={crm} timeline={timeline} hideMoney={hideMoney} hideTest={hideTest} warnings={warnings} />;

  return (
    <>
      {header}
      {body}
    </>
  );
}
