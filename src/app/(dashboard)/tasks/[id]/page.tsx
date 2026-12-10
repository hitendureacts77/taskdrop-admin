import { notFound } from 'next/navigation';
import { TaskView } from '@/components/views/TaskView';
import { TaskPageV2 } from '@/components/v2/jobs/TaskPageV2';
import { cancelTaskWithRefund, resolveDispute } from '@/lib/actions';
import { decideDisputeV2 } from '@/lib/v2/jobs-actions';
import { canSeePaymentIds, withoutHoldPaymentId, withoutTaskPaymentId } from '@/lib/role-hiding';
import { staffCan, staffCanSee } from '@/lib/staff-roles';
import { getDisputeReasons, getMoneySettings, getTask, requireAdmin } from '@/lib/data';
import { getTaskHold } from '@/lib/data/tasks';
import { isTaskHidden } from '@/lib/growth';
import { getTaskPhotos } from '@/lib/photos';
import { getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Task' };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const { id } = await params;
  const hideMoney = !staffCanSee(me.staffRole, 'money');
  const [fetched, settings, v2] = await Promise.all([getTask(id), getMoneySettings(), getV2()]);
  if (!fetched) notFound();
  // What TaskDrop earns from the job and the card payment are emptied before anything is drawn.
  const task = hideMoney ? { ...fetched, ledger: [], payment: null } : { ...fetched, payment: withoutTaskPaymentId(me.staffRole, fetched.payment) };
  // Three independent reads, made together.
  // Pictures are a nicety: if they cannot be read (no service key, ImageKit down) the job page still opens.
  const [disputes, moderation, photos, hold] = await Promise.all([
    // v2 also reads it after the decision: a job that had a dispute says how an admin decided it (B6).
    task.status === 'DISPUTED' || v2 ? getDisputeReasons([task.id]) : null,
    isTaskHidden(task.id),
    getTaskPhotos(task.id).catch(() => null),
    // v2 only, and never for a role that may not see money (Sales).
    v2 && !hideMoney ? getTaskHold(task.id).catch(() => null) : null,
  ]);
  const dispute = disputes?.get(task.id) ?? null;
  const canMoney = staffCan(me.staffRole, 'money');
  if (v2) {
    return (
      <TaskPageV2
        t={task}
        settings={settings}
        now={new Date().toISOString()}
        hold={withoutHoldPaymentId(me.staffRole, hold)}
        idsHidden={!canSeePaymentIds(me.staffRole)}
        dispute={dispute}
        moderation={moderation}
        photos={photos}
        hideMoney={hideMoney}
        canMoney={canMoney}
        decide={decideDisputeV2}
        // Every role gets the button; Confirm greys it out with why for a role that may not move money, and the action and the database refuse it too.
        cancelTask={cancelTaskWithRefund}
      />
    );
  }
  return <TaskView t={task} settings={settings} now={new Date().toISOString()} resolveDispute={resolveDispute} dispute={dispute} moderation={moderation} cancelTask={canMoney ? cancelTaskWithRefund : undefined} hideMoney={hideMoney} photos={photos} />;
}
