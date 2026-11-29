import Link from 'next/link';
import { ClickCard, ClickRow } from '../Clickable';
import type { PlatformStats, PromotionRow, SettingRow, TaskRow, UserRow } from '@/lib/data';
import { inr, istDate, istDateTime, pct } from '@/lib/format';
import { readableSetting } from '@/lib/setting-input';
import { PROMOTION_STATUS, taskStatus } from '@/lib/labels';
import { ConfirmAction, type FormAction } from '../ConfirmAction';
import { ConfigHeader } from './AdminConfigViews';
import { Card, Empty, JobLink, Money, Notice, PageHeader, PersonLink, Pill, SearchBox, StatLink, Tabs } from '../ui';

// -------------------------------------------------------------- promotions --

export function PromotionsView({ rows, stop }: { rows: PromotionRow[]; /** Only given to money staff. */ stop?: FormAction }) {
  const active = rows.filter((r) => r.status === 'active');
  const paid = rows.filter((r) => r.status === 'active' || r.status === 'expired');
  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Promotions' }]}
        title="Promotions"
        sub="Posters paying to show their job higher. What they pay is TaskDrop’s own earnings (the “Promotions” line)."
      />
      <div className="figures figures-cards">
        <ClickCard className="figure card" href="#latest">
          <span className="figure-label">Showing now</span>
          <span className="figure-num plain">{active.length}</span>
          <span className="muted small">promoted jobs</span>
          <a href="#latest" className="figure-link">
            See them below →
          </a>
        </ClickCard>
        <ClickCard className="figure card" href="/money/entries?when=all&kind=ad_revenue">
          <span className="figure-label">Paid for (latest {rows.length})</span>
          <Money minor={paid.reduce((a, r) => a + r.amountMinor, 0)} className="figure-num" />
          <Link href="/money/entries?when=all&kind=ad_revenue" className="figure-link">
            Promotion earnings →
          </Link>
        </ClickCard>
      </div>
      <Card title="Latest promotions" id="latest" flush>
        {rows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th className="th">Job</th>
                  <th className="th">Paid by</th>
                  <th className="th num">Amount</th>
                  <th className="th">For</th>
                  <th className="th">Status</th>
                  <th className="th">Runs</th>
                  {stop ? <th className="th" /> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = PROMOTION_STATUS[r.status] ?? { label: r.status, tone: 'grey' as const };
                  return (
                    <ClickRow key={r.id} href={`/tasks/${r.taskId}`}>
                      <td className="td">
                        <JobLink id={r.taskId} title={r.title} />
                      </td>
                      <td className="td">
                        <PersonLink id={r.userId} name={r.user} />
                      </td>
                      <td className="td num">
                        <Money minor={r.amountMinor} />
                      </td>
                      <td className="td">
                        {r.days} day{r.days === 1 ? '' : 's'}
                      </td>
                      <td className="td">
                        <Pill tone={st.tone}>{st.label}</Pill>
                      </td>
                      <td className="td nowrap small">{r.startsAt ? `${istDate(r.startsAt)} – ${r.endsAt ? istDate(r.endsAt) : '…'}` : 'Not started'}</td>
                      {stop ? (
                        <td className="td">
                          {r.status === 'active' || r.status === 'pending' ? (
                            <ConfirmAction
                              action={stop}
                              hidden={{ promotionId: r.id }}
                              trigger="Stop"
                              tone="danger"
                              title={`Stop the promotion on “${r.title}”?`}
                              consequence={<>It stops showing now. What it had not used is refunded through Razorpay to the card or UPI {r.user} paid with; what it already delivered stays as TaskDrop’s earnings. {r.user} is told. This cannot be undone.</>}
                              field={{ name: 'reason', label: 'Why (the advertiser sees this)', placeholder: 'e.g. misleading picture', required: true }}
                              confirmLabel="Stop the promotion"
                            />
                          ) : null}
                        </td>
                      ) : null}
                    </ClickRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No promotions yet">When a poster boosts a job, it shows up here.</Empty>
        )}
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- settings --

type Info = { label: string; help: string; kind: 'percent' | 'days' | 'seconds' | 'count' | 'bool' | 'raw' | 'budgets' | 'lengths' | 'rupees'; editable: boolean; consequence?: string };

const SETTINGS: Record<string, Info> = {
  worker_commission_pct: {
    label: 'Commission TaskDrop keeps',
    help:
      'Share of the job price TaskDrop keeps when a poster approves. Read-only here: the database re-reads it when approved earnings finish clearing, so changing it would move money on jobs already approved. Change it in a migration when nothing is clearing.',
    kind: 'percent',
    editable: false,
  },
  poster_service_fee_pct: {
    label: 'Service fee posters pay',
    help: 'Added on top of the job price when a poster pays.',
    kind: 'percent',
    editable: true,
    consequence: 'Applies to payments made from now on. Jobs already paid for keep the fee they paid.',
  },
  post_start_cancel_penalty_pct: {
    label: 'Paid to the worker if a started job is cancelled',
    help: 'Share of the price the worker keeps when a poster cancels after work began.',
    kind: 'percent',
    editable: true,
    consequence: 'Applies to cancellations from now on.',
  },
  review_window_days: {
    label: 'Days a poster has to approve',
    help: 'After the worker marks a job done, the money releases on its own after this many days.',
    kind: 'days',
    editable: true,
    consequence: 'Applies to jobs marked done from now on.',
  },
  clearing_period_days: {
    label: 'Days before a worker can withdraw',
    help: 'How long approved earnings stay “clearing” before they can be withdrawn.',
    kind: 'days',
    editable: true,
    consequence: 'Applies to jobs approved from now on.',
  },
  max_video_seconds: { label: 'Longest video on a job post', help: 'In seconds.', kind: 'seconds', editable: true },
  sms_daily_cap: {
    label: 'Sign-in codes a day',
    help: 'The most text messages with a sign-in code that go out in one day (India time). It stops bots from running up the SMS bill; people can still sign in with Google.',
    kind: 'count',
    editable: true,
    consequence: 'Takes effect on the next code. At 80% of the limit, and again when it is reached, you get an alert.',
  },
  new_account_max_task_minor: {
    label: 'Biggest job a new account can post',
    help: 'Until an account is both old enough and has finished enough jobs, one job can be worth at most this. It grows by this much for each finished job reviewed 4 stars or more.',
    kind: 'rupees',
    editable: true,
    consequence: 'Applies to jobs posted and offers chosen from now on. Jobs already posted are not changed.',
  },
  new_account_max_withdraw_day_minor: {
    label: 'Most a new account can withdraw in a day',
    help: 'The total of one new account’s withdrawals in an India day. It grows the same way as the job limit.',
    kind: 'rupees',
    editable: true,
    consequence: 'Applies to withdrawals requested from now on. The 7-day clearing of earnings is unchanged.',
  },
  new_account_days: {
    label: 'Days an account counts as new',
    help: 'An account is new until it is this many days old and has also finished the number of jobs below.',
    kind: 'days',
    editable: true,
    consequence: 'Applies from now on, to everyone.',
  },
  new_account_tasks: {
    label: 'Finished jobs that end “new”',
    help: 'An account stops being new once it has finished this many jobs (as poster or worker) and is old enough.',
    kind: 'count',
    editable: true,
    consequence: 'Applies from now on, to everyone.',
  },
  promotion_daily_budgets_minor: {
    label: 'Promotion daily budgets',
    help: 'The daily budgets offered when someone promotes a job. People earning see the lowest three, people hiring the highest three.',
    kind: 'budgets',
    editable: true,
    consequence: 'The app offers exactly these from the next time the Promote screen opens, and the server refuses any other amount. Campaigns already running are not changed.',
  },
  promotion_durations_days: {
    label: 'Promotion lengths',
    help: 'How many days a promotion can run for.',
    kind: 'lengths',
    editable: true,
    consequence: 'The app offers exactly these from the next time the Promote screen opens. Campaigns already running are not changed.',
  },
  dev_otp_for_all: {
    label: 'Developer sign-in switch (dev_otp_for_all)',
    help: 'A testing switch for sign-in codes that affects every account. Turn it on or off on the App switches tab; it should be Off once real people use the app.',
    kind: 'bool',
    editable: false,
  },
};

function show(kind: Info['kind'], v: unknown): string {
  if (kind === 'percent') return pct(Number(v));
  if (kind === 'days') return `${Number(v)} day${Number(v) === 1 ? '' : 's'}`;
  if (kind === 'seconds') return `${Number(v)} seconds`;
  if (kind === 'bool') return v === true || v === 'true' ? 'On' : 'Off';
  if (kind === 'count') return String(Number(v));
  if (kind === 'rupees') return `₹${(Number(v) / 100).toLocaleString('en-IN')}`;
  if (kind === 'budgets') return Array.isArray(v) ? v.map((n) => `₹${Number(n) / 100}`).join(', ') : String(v);
  if (kind === 'lengths') return Array.isArray(v) ? v.map((n) => `${Number(n)} day${Number(n) === 1 ? '' : 's'}`).join(', ') : String(v);
  return typeof v === 'string' ? v : JSON.stringify(v);
}

function inputValue(kind: Info['kind'], v: unknown): string {
  if (kind === 'percent') return String(Number((Number(v) * 100).toFixed(2)));
  if (kind === 'bool') return v === true || v === 'true' ? 'On' : 'Off';
  if (kind === 'rupees') return String(Number(v) / 100);
  if (kind === 'budgets') return Array.isArray(v) ? v.map((n) => Number(n) / 100).join(', ') : '';
  if (kind === 'lengths') return Array.isArray(v) ? v.map((n) => Number(n)).join(', ') : '';
  return String(Number(v));
}

export function SettingsView({ rows, update }: { rows: SettingRow[]; update?: FormAction }) {
  // Shown in the order SETTINGS lists them, which is the order of the design.
  const order = Object.keys(SETTINGS);
  const known = rows.filter((r) => SETTINGS[r.key]).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const other = rows.filter((r) => !SETTINGS[r.key]);
  return (
    <>
      <ConfigHeader active="settings" />
      <Notice tone="gold" icon="alert" title="These change the app for everyone, straight away.">
        The database reads them every time money moves, so a change here is live the moment you confirm it.
      </Notice>
      <Card title="Money and timing" sub="The numbers the whole app runs on. Every change asks you to confirm, and says what it affects." flush>
        <ul className="settings">
          {known.map((r) => {
            const info = SETTINGS[r.key]!;
            const unit = info.kind === 'percent' ? ' (in %)' : info.kind === 'days' ? ' (days)' : info.kind === 'bool' ? ' (On or Off)' : info.kind === 'rupees' ? ' (rupees)' : info.kind === 'budgets' ? ' (rupees, separated by commas)' : info.kind === 'lengths' ? ' (days, separated by commas)' : '';
            return (
              <li key={r.key} className="setting">
                <div className="setting-text">
                  <strong>{info.label}</strong>
                  <span className="muted small">{info.help}</span>
                  <span className="muted small">Last changed {istDateTime(r.updated_at)}</span>
                </div>
                <div className="setting-value">{show(info.kind, r.value)}</div>
                {info.editable && update ? (
                  <ConfirmAction
                    action={update}
                    hidden={{ key: r.key }}
                    trigger="Change"
                    tone="quiet"
                    title={`Change “${info.label}”?`}
                    consequence={
                      <>
                        Now: <strong>{show(info.kind, r.value)}</strong>. {info.consequence ?? 'Applies from now on.'}
                      </>
                    }
                    field={{ name: 'value', label: `New value${unit}`, defaultValue: inputValue(info.kind, r.value), required: true, inputMode: info.kind === 'bool' || info.kind === 'budgets' || info.kind === 'lengths' ? 'text' : 'decimal' }}
                    confirmLabel="Save the new value"
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      </Card>
      {other.length ? (
        <Card title="Advanced (ads pricing and others)" sub="Read-only here. Change these in a database migration so the reason is written down." flush>
          <ul className="settings">
            {other.map((r) => (
              <li key={r.key} className="setting">
                <div className="setting-text">
                  <code>{r.key}</code>
                </div>
                <div className="setting-value setting-value-wrap">{readableSetting(r.value, istDateTime)}</div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

// ----------------------------------------------------------------- reports --

export function ReportsView({ s, days, earnedMinor }: { s: PlatformStats; days: number; earnedMinor: number }) {
  const tabs = [7, 30, 90, 365].map((n) => ({ href: `/reports?days=${n}`, label: n === 365 ? '1 year' : `${n} days`, active: n === days }));
  return (
    <>
      <PageHeader crumbs={[{ label: 'Reports' }]} title="Reports" sub={`How TaskDrop did over the last ${days === 365 ? 'year' : `${days} days`}. Every number opens the list behind it.`} />
      <Tabs label="Period" items={tabs} />
      <Card title="Money">
        <div className="figures">
          <ClickCard className="figure" href="/tasks?filter=finished">
            <span className="figure-label">Value of jobs finished</span>
            <Money minor={s.gmvMinor} className="figure-num" />
            <span className="muted small">Agreed prices of jobs approved in this period</span>
            <Link href="/tasks?filter=finished" className="figure-link">
              Finished jobs →
            </Link>
          </ClickCard>
          <ClickCard className="figure" href="/money">
            <span className="figure-label">TaskDrop earned</span>
            <Money minor={earnedMinor} className="figure-num" />
            <Link href="/money" className="figure-link">
              Earnings →
            </Link>
          </ClickCard>
        </div>
      </Card>
      <div className="stats">
        <StatLink href="/tasks" icon="jobs" label="Jobs posted" value={s.tasksPosted.toLocaleString('en-IN')} sub="Posted in this period" />
        <StatLink href="/tasks?filter=finished" icon="check" label="Jobs finished" value={s.tasksCompleted.toLocaleString('en-IN')} sub="Approved in this period" />
        <StatLink href="/tasks?filter=cancelled" icon="undo" label="Jobs cancelled" value={s.tasksCancelled.toLocaleString('en-IN')} sub="Cancelled in this period, posted any time" />
        <StatLink href="/tasks?filter=open" icon="clock" label="Getting quotes now" value={s.tasksOpen.toLocaleString('en-IN')} />
        <StatLink href="/tasks?filter=disputed" icon="scale" label="Open disputes" value={s.disputesOpen.toLocaleString('en-IN')} />
      </div>
      <div className="stats">
        <StatLink href="/tasks" icon="send" label="Quotes sent" value={s.quotesPlaced.toLocaleString('en-IN')} sub={`${pct(s.quotedRate > 1 ? s.quotedRate / 100 : s.quotedRate)} of jobs got a quote`} />
        <StatLink href="/users?filter=new_today" icon="people" label="New people" value={s.newUsers.toLocaleString('en-IN')} />
        <StatLink href="/users" icon="people" label="People in total" value={s.totalUsers.toLocaleString('en-IN')} sub={`${s.activeUsers.toLocaleString('en-IN')} active in this period`} />
        <StatLink href="/users?filter=workers" icon="star" label="Average worker rating" value={s.avgWorkerRating ? `★ ${s.avgWorkerRating.toFixed(1)}` : '—'} />
      </div>
    </>
  );
}

// ------------------------------------------------------------------ search --

export function SearchView({ q, tasks, people, hideMoney = false }: { q: string; tasks: TaskRow[]; people: UserRow[]; /** Sales does not see wallets. */ hideMoney?: boolean }) {
  return (
    <>
      <PageHeader crumbs={[{ label: 'Search' }]} title="Search" right={<SearchBox action="/search" defaultValue={q} placeholder="Search jobs and people" />} />
      {!q ? (
        <Empty title="Type a job title or a person’s name" />
      ) : (
        <div className="grid-2">
          <Card title={`Jobs (${tasks.length})`} right={<Link href={`/tasks?q=${encodeURIComponent(q)}`}>All →</Link>}>
            {tasks.length ? (
              <ul className="plain-list">
                {tasks.map((t) => {
                  const st = taskStatus(t.status);
                  return (
                    <ClickCard as="li" key={t.id} href={`/tasks/${t.id}`}>
                      <JobLink id={t.id} title={t.title} />
                      <Pill tone={st.tone}>{st.label}</Pill>
                    </ClickCard>
                  );
                })}
              </ul>
            ) : (
              <p className="muted">No jobs match.</p>
            )}
          </Card>
          <Card title={`People (${people.length})`} right={<Link href={`/users?q=${encodeURIComponent(q)}`}>All →</Link>}>
            {people.length ? (
              <ul className="plain-list">
                {people.map((u) => (
                  <ClickCard as="li" key={u.id} href={`/users/${u.id}`}>
                    <PersonLink id={u.id} name={u.name} />
                    <span className="muted small">{!hideMoney && u.walletMinor ? inr(u.walletMinor) : ''}</span>
                  </ClickCard>
                ))}
              </ul>
            ) : (
              <p className="muted">Nobody matches.</p>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
