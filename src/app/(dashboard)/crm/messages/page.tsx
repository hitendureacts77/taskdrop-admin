import { MessagesView } from '@/components/views/CrmViews';
import { MessagesV2 } from '@/components/v2/crm/Messages';
import { criteriaToQuery, getAudiences, getBroadcasts, hasFilters, parseCriteria } from '@/lib/crm';
import { requireAdmin } from '@/lib/data';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Messages' };

type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function MessagesPage({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  // Arriving from the Segments page with filters in the address means "message exactly these people".
  const parsed = parseCriteria(sp);
  const fromFilters = parsed;
  const filtered = hasFilters(fromFilters);
  const [audiences, history] = await Promise.all([getAudiences(filtered ? fromFilters : undefined), getBroadcasts(30)]);
  const wanted = first(sp.audience);
  const defaultAudience = filtered ? 'filters' : wanted && audiences.some((a) => a.key === wanted) ? wanted : 'all';
  const filtersQuery = filtered ? criteriaToQuery(fromFilters) : '';
  if (await getV2()) {
    // Audience counts stay whole (they are who really gets the message); only the history hides test messages.
    return <MessagesV2 d={{ audiences, defaultAudience, filtersQuery, history, now: new Date().toISOString(), hideTest: await getHideTestData() }} />;
  }
  return <MessagesView d={{ audiences, defaultAudience, filtersQuery, history, now: new Date().toISOString() }} />;
}
