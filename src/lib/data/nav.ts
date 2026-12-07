import 'server-only';
import { cache } from 'react';
import { createClient as createSessionClient } from '../supabase/server';
import { navCountsFor, staffCanSee, type StaffRole } from '../staff-roles';
import { getRefundsOwed, type RefundOwed } from './money';

// -------------------------------------------------------------- nav counts --

export type NavCounts = { disputes: number; refunds: number; support: number };

/**
 * The little numbers in the sidebar. Never throws: a missing count shows as nothing.
 * Read once per request: the layout and the page both ask for it.
 */
export const getNavCounts = cache(() => readNavCounts(getRefundsOwed()));

/**
 * The sidebar counts as a staff role may see them (B129): a role that may not see money gets its
 * dispute and refund counts as 0, and the refund list (a service-key read) is not even
 * read for it. A money role shares getNavCounts()'s per-request read with the page.
 */
export const getNavCountsFor = cache(async (role: StaffRole): Promise<NavCounts> => {
  if (staffCanSee(role, 'money')) return getNavCounts();
  return navCountsFor(role, await readNavCounts(Promise.resolve(null)));
});

/** For callers that already hold the refund list's read (the live snapshot), so it is not read twice. */
export const getNavCountsWith = readNavCounts;

async function readNavCounts(refundsRead: Promise<RefundOwed[] | null>): Promise<NavCounts> {
  refundsRead.catch(() => undefined); // read below; a failure there only leaves its count at 0
  const out: NavCounts = { disputes: 0, refunds: 0, support: 0 };
  const supabase = await createSessionClient();
  await Promise.allSettled([
    (async () => {
      const { count } = await supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('status', 'DISPUTED');
      out.disputes = count ?? 0;
    })(),
    (async () => {
      const { count } = await supabase.from('support_tickets').select('id', { count: 'exact', head: true }).eq('status', 'waiting');
      out.support = count ?? 0;
    })(),
    (async () => {
      const refunds = await refundsRead;
      out.refunds = refunds?.length ?? 0;
    })(),
  ]);
  return out;
}
