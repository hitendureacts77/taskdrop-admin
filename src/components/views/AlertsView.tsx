import { markAlertsRead } from '@/lib/alerts-actions';
import type { AlertsRead } from '@/lib/alerts';
import { alertsHeading, plainWords, singularDigest } from '@/lib/alerts-text';
import { istDateTime, timeAgo } from '@/lib/format';
import { ConfirmAction } from '../ConfirmAction';
import { Card, Empty, PageHeader, Pill, Tabs } from '../ui';
import { ReadError, SetupNotice } from './SetupNotice';

const KIND: Record<string, string> = {
  support: 'Help request',
  dispute: 'Dispute',
  digest: 'Morning brief',
};

export function AlertsView({ view, read, now: nowIso, canMark }: { view: 'unread' | 'all'; read: AlertsRead; now: string; canMark: boolean }) {
  const now = new Date(nowIso);
  const heading = alertsHeading(read.alerts.length, read.unread, view, 100);
  return (
    <>
      <PageHeader title="Alerts" sub="Messages the background jobs left for the team: help requests, disputes and the daily digest." />
      <Tabs
        label="Show"
        items={[
          { href: '/alerts', label: `Unread${read.unread ? ` (${read.unread})` : ''}`, active: view === 'unread' },
          { href: '/alerts?view=all', label: 'All', active: view === 'all' },
        ]}
      />
      {read.setup ? <SetupNotice what="Alerts" migration="090_outbox_inngest" /> : null}
      {read.error ? <ReadError message={read.error} /> : null}
      {!read.setup && !read.error ? (
        read.alerts.length ? (
          <Card title={heading.title} sub={heading.sub} flush>
            {canMark && read.unread > 0 ? (
              <div style={{ padding: '12px 16px' }}>
                <ConfirmAction
                  action={markAlertsRead}
                  hidden={{ alertId: 'all' }}
                  trigger="Mark all as read"
                  tone="quiet"
                  title="Mark every alert as read?"
                  consequence={<>This only hides them from the Unread list. Nothing else changes.</>}
                  confirmLabel="Yes, mark all read"
                />
              </div>
            ) : null}
            <ul className="plain-list">
              {read.alerts.map((a) => (
                <li key={a.id}>
                  <span>
                    <strong>{plainWords(a.title)}</strong> <Pill tone={a.readAt ? 'grey' : 'blue'}>{KIND[a.kind] ?? a.kind}</Pill>
                    {a.body ? <span className="muted small block">{a.kind === 'digest' ? singularDigest(plainWords(a.body)) : plainWords(a.body)}</span> : null}
                    <span className="muted small block" title={istDateTime(a.createdAt)}>
                      {timeAgo(a.createdAt, now)}
                      {a.readAt ? ' · read' : ''}
                    </span>
                  </span>
                  {canMark && !a.readAt ? (
                    <ConfirmAction
                      action={markAlertsRead}
                      hidden={{ alertId: a.id }}
                      trigger="Mark read"
                      tone="quiet"
                      title="Mark this alert as read?"
                      consequence={<>It leaves the Unread list. Nothing else changes.</>}
                      confirmLabel="Mark read"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Empty title={view === 'unread' ? 'No unread alerts' : 'No alerts yet'} />
        )
      ) : null}
    </>
  );
}
