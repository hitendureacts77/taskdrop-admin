import { RefundsView } from '@/components/views/QueuesViews';
import { RefundsV2 } from '@/components/v2/money/RefundsV2';
import { sendRefund } from '@/lib/actions';
import { getRefundsOwed, requireSeeing } from '@/lib/data';
import { canSeePaymentIds, withoutPaymentIds } from '@/lib/role-hiding';
import { isTestRow } from '@/lib/test-data';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Refunds' };

export default async function RefundsPage() {
  const me = await requireSeeing('money');
  const [fetched, v2] = await Promise.all([getRefundsOwed(), getV2()]);
  // Razorpay payment ids never leave the server for Viewer (owner decision 4, plan 1.41).
  const rows = fetched ? withoutPaymentIds(me.staffRole, fetched) : fetched;
  if (!v2) return <RefundsView rows={rows} sendRefund={sendRefund} />;
  const hide = await getHideTestData();
  const kept = rows && hide ? rows.filter((r) => !isTestRow({ id: r.taskId, posterId: r.posterId, title: r.title })) : rows;
  return <RefundsV2 rows={kept} all={rows?.length ?? 0} sendRefund={sendRefund} idsHidden={!canSeePaymentIds(me.staffRole)} />;
}
