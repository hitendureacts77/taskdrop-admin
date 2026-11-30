/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
/** The pages each area owns (07-build-plan-v2.md section 4), with the ids of detail pages read live. */
import type { Route } from './render';
import { service, SEED } from './supa';

async function firstId(table: string, filter?: (q: any) => any): Promise<string | null> {
  let q = service().from(table).select('id').order('created_at', { ascending: false }).limit(1);
  if (filter) q = filter(q);
  const { data } = await q;
  return (data?.[0] as { id?: string } | undefined)?.id ?? null;
}

export const AREAS: Record<string, () => Promise<Route[]>> = {
  money: async () => {
    const payout = await firstId('payouts');
    return [
      { path: '/money', name: 'Earnings & escrow', money: true },
      { path: '/money/entries', name: 'Entries', money: true },
      { path: '/money/reconcile', name: 'Money check', money: true },
      { path: '/payouts', name: 'Payouts', money: true },
      ...(payout ? [{ path: `/payouts/${payout}`, name: 'Payout detail', money: true }] : []),
      { path: '/refunds', name: 'Refunds', money: true },
    ];
  },
  disputes: async () => {
    const task = await firstId('tasks', (q) => q.eq('status', 'DISPUTED'));
    const any = task ?? (await firstId('tasks'));
    return [
      { path: '/disputes', name: 'Disputes', money: true },
      { path: '/tasks', name: 'Jobs' },
      ...(any ? [{ path: `/tasks/${any}`, name: 'Job page' }] : []),
    ];
  },
  people: async () => [
    { path: '/users', name: 'People' },
    { path: `/users/${SEED(1)}`, name: 'Person page' },
    { path: '/devices', name: 'Devices' },
  ],
  dashboard: async () => [
    { path: '/', name: 'Dashboard' },
    { path: '/needs-you', name: 'Needs you' },
  ],
  safety: async () => {
    const ticket = await firstId('support_tickets');
    return [
      { path: '/support', name: 'Help requests' },
      ...(ticket ? [{ path: `/support/${ticket}`, name: 'Help thread' }] : []),
      { path: '/reports-queue', name: 'Flagged content' },
      { path: '/copyright', name: 'Copyright notices' },
      { path: '/alerts', name: 'Team alerts' },
    ];
  },
  crm: async () => [
    { path: '/crm', name: 'Customer hub' },
    { path: '/crm/leads', name: 'Leads' },
    { path: '/crm/messages', name: 'Messages' },
    { path: '/crm/segments', name: 'Segments' },
    { path: '/crm/tasks', name: 'Follow-ups' },
  ],
  reports: async () => [
    { path: '/reports', name: 'Business reports', money: true },
    { path: '/team/performance', name: 'Team performance' },
  ],
  settings: async () => [
    { path: '/settings', name: 'Settings', settings: true },
    { path: '/settings/controls', name: 'Money & timing', settings: true },
    { path: '/settings/switches', name: 'App switches', settings: true },
    { path: '/settings/team', name: 'Team & access', settings: true },
    { path: '/settings/replies', name: 'Saved replies', settings: true },
    { path: '/security', name: 'My security' },
  ],
  'rules-audit': async () => [
    { path: '/settings/rules', name: 'Rules', settings: true },
    { path: '/settings/integrations', name: 'Integrations', settings: true },
    { path: '/settings/health', name: 'System health', settings: true },
    { path: '/settings/audit', name: 'Audit log', settings: true },
  ],
  'catalog-feedback-promotions': async () => [
    { path: '/catalog', name: 'Catalog' },
    { path: '/feedback', name: 'Feedback' },
    { path: '/promotions', name: 'Promotions', money: true },
  ],
  'search-badges-signin': async () => [
    { path: '/search?q=kiran', name: 'Search' },
    { path: '/not-authorized', name: 'Not authorized' },
  ],
};
