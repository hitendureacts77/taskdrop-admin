import { SupportView } from '@/components/views/QueuesViews';
import { SupportListV2, type TicketTab } from '@/components/v2/safety/SupportV2';
import { countTickets, getTickets, requireAdmin } from '@/lib/data';
import { getSupportMetrics, getSupportStaff, type TicketFilters } from '@/lib/data/support';
import { staffCan } from '@/lib/staff-roles';
import { asPriority } from '@/lib/support-calc';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Help requests' };

type SP = Promise<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const TOPICS = ['payment', 'task', 'account', 'safety', 'bug', 'other'];

export default async function SupportPage({ searchParams }: { searchParams: SP }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const s = first(sp.status);
  const status = s === 'answered' || s === 'resolved' || s === 'all' ? s : 'waiting';
  if (await getV2()) {
    const hide = await getHideTestData();
    const tabs: TicketTab[] = ['waiting', 'answered', 'resolved', 'all'];
    const p = first(sp.priority);
    const topic = first(sp.topic);
    const filters: TicketFilters = {
      q: (first(sp.q) ?? '').slice(0, 80) || undefined,
      priority: p === 'high' || p === 'urgent' || p === 'normal' ? asPriority(p) : undefined,
      category: topic && TOPICS.includes(topic) ? topic : undefined,
      assignee: first(sp.assignee) || undefined,
      meId: me.id,
    };
    const [rows, metrics, staff, ...counts] = await Promise.all([getTickets(status, hide, filters), getSupportMetrics(hide), getSupportStaff(), ...tabs.map((t) => countTickets(t, hide))]);
    const byTab = Object.fromEntries(tabs.map((t, i) => [t, counts[i]])) as Record<TicketTab, number | null>;
    return (
      <SupportListV2
        rows={rows}
        counts={byTab}
        status={status}
        now={new Date().toISOString()}
        canAct={staffCan(me.staffRole, 'people')}
        metrics={metrics}
        filters={filters}
        staff={staff}
        meId={me.id}
      />
    );
  }
  const [rows, total] = await Promise.all([getTickets(status), countTickets(status)]);
  return <SupportView rows={rows} total={total} status={status} now={new Date().toISOString()} />;
}
