import { RefundsView } from '@/components/views/QueuesViews';
import { RefundsV2 } from '@/components/v2/money/RefundsV2';
import { sendRefund } from '@/lib/actions';
import { getPlanBRefunds, getRefundsOwed, requireSeeing } from '@/lib/data';
import { canSeePaymentIds, withoutPaymentIds, withoutRefundIds } from '@/lib/role-hiding';
import { isTestRow } from '@/lib/test-data';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Refunds' };

export default async function RefundsPage() {
  const me = await requireSeeing('money');
  const [fetched, v2, planBAll] = await Promise.all([getRefundsOwed(), getV2(), getPlanBRefunds()]);
  // Razorpay payment ids never leave the server for Viewer (owner decision 4, plan 1.41).
  const rows = fetched ? withoutPaymentIds(me.staffRole, fetched) : fetched;
  if (!v2) return <RefundsView rows={rows} sendRefund={sendRefund} />;
  const hide = await getHideTestData();
  const kept = rows && hide ? rows.filter((r) => !isTestRow({ id: r.taskId, posterId: r.posterId, title: r.title })) : rows;
  const planBSafe = planBAll ? withoutRefundIds(me.staffRole, planBAll) : null;
  const planB = planBSafe && hide ? planBSafe.filter((r) => !isTestRow({ id: r.taskId, posterId: r.posterId, title: r.title })) : planBSafe;
  return (
    <RefundsV2
      rows={kept}
      all={rows?.length ?? 0}
      sendRefund={sendRefund}
      idsHidden={!canSeePaymentIds(me.staffRole)}
      planB={planB}
      planBHidden={planBSafe && planB ? planBSafe.length - planB.length : 0}
    />
  );
}
