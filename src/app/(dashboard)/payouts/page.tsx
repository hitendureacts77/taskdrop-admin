import { PayoutsV2 } from '@/components/v2/money/PayoutsV2';
import { markPayoutFailed, markPayoutSent } from '@/lib/actions';
import { getPayoutQueue, getPayoutTotals, requireSeeing, type PayoutStatus } from '@/lib/data';
import { getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Payouts' };

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireSeeing('money');
  const sp = await searchParams;
  const tab: PayoutStatus = sp.tab === 'sent' || sp.tab === 'failed' ? sp.tab : 'due';
  const [v2, rows, totals] = await Promise.all([getV2(), getPayoutQueue(tab), getPayoutTotals()]);
  if (!v2) return <p>Payouts are on the new admin look only. Switch to it to pay workers.</p>;
  return <PayoutsV2 tab={tab} rows={rows} totals={totals} markSent={markPayoutSent} markFailed={markPayoutFailed} />;
}
