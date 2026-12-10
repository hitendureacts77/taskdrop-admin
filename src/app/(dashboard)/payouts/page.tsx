import { PayoutsV2 } from '@/components/v2/money/PayoutsV2';
import { markPayoutFailed, markPayoutSent } from '@/lib/actions';
import { getPayoutQueue, getPayoutTotals, requireSeeing, type PayoutStatus } from '@/lib/data';
import { canSeeBankDetails, maskPayoutDestination } from '@/lib/role-hiding';
import { getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Payouts' };

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireSeeing('money');
  // Admin and Finance see bank details and may mark paid; Support and Viewer read a masked list (owner decision 8, plan 1.41).
  const full = canSeeBankDetails(me.staffRole);
  const sp = await searchParams;
  const tab: PayoutStatus = sp.tab === 'sent' || sp.tab === 'failed' ? sp.tab : 'due';
  const [v2, rows, totals] = await Promise.all([getV2(), getPayoutQueue(tab, !full), getPayoutTotals(!full)]);
  const shown = full ? rows : { ...rows, data: rows.data.map((r) => maskPayoutDestination(me.staffRole, r)) };
  if (!v2) return <p>Payouts are on the new admin look only. Switch to it to pay workers.</p>;
  return <PayoutsV2 tab={tab} rows={shown} totals={totals} markSent={markPayoutSent} markFailed={markPayoutFailed} canPay={full} />;
}
