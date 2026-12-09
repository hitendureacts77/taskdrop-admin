import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getDisputes, getRefundsOwed, getTickets, type RefundOwed } from './data';
import { copyrightNeed, disputeNeed, helpNeed, payoutNeed, refundNeed, type NeedsItem } from './needs-you';
import { staffCanSee, type StaffRole } from './staff-roles';
import { isTestRow } from './test-data';
import { createClient as createSessionClient } from './supabase/server';

/**
 * Everything waiting on a person, from the same reads the Refunds,
 * Disputes, Help requests and Copyright pages use, so this list can never
 * disagree with them. Ranking and deadlines are in needs-you.ts.
 *
 * One source failing never hides the others: its items are simply missing and
 * the rest are shown. Null only when every source failed (the caller then keeps
 * whatever it showed before).
 */

/** Waiting copyright notices: lean on purpose (this runs every minute per open panel). */
async function waitingNotices(): Promise<NeedsItem[]> {
  // Newer than the generated types.
  const db = (await createSessionClient()) as unknown as SupabaseClient;
  const { data, error } = await db
    .from('copyright_notices')
    .select('id, received_at, complainant, work')
    .eq('status', 'received')
    .order('received_at', { ascending: true })
    .limit(200);
  // Before migration 085 the table doesn't exist: nothing is waiting.
  if (error) return [];
  return ((data ?? []) as { id: string; received_at: string; complainant: string | null; work: string | null }[]).map((n) =>
    copyrightNeed({ id: n.id, complainant: n.complainant, work: n.work, since: n.received_at }),
  );
}

export type PayoutWaiting = { id: string; taskId: string | null; title: string | null; workerId: string | null; worker: string | null; amountMinor: number; status: string; since: string };

/**
 * Worker payouts due, being sent or failed (migration 364, admin_payouts_waiting): who, how much, since when. No bank
 * or UPI details and no audit row per read; the Payouts page keeps its own audited list. The database refuses Sales.
 * Null when it cannot be read (function not there yet, or refused), so callers show nothing rather than "none".
 */
export async function getPayoutsWaiting(): Promise<PayoutWaiting[] | null> {
  const db = (await createSessionClient()) as unknown as SupabaseClient;
  const { data, error } = await db.rpc('admin_payouts_waiting', { p_limit: 200 });
  if (error || !Array.isArray(data)) return null;
  type R = { id: string; task_id: string | null; task_title: string | null; worker_id: string | null; worker_name: string | null; amount_minor: number | string; status: string; since: string };
  return (data as R[]).map((r) => ({
    id: r.id,
    taskId: r.task_id,
    title: r.task_title,
    workerId: r.worker_id,
    worker: r.worker_name,
    amountMinor: Number(r.amount_minor) || 0,
    status: r.status,
    since: r.since,
  }));
}

/** `refundsRead`: a caller that already started the refund list's read hands it in, so it is not read twice. */
export async function getNeedsYou(role: StaffRole = 'admin', refundsRead?: Promise<RefundOwed[] | null>): Promise<NeedsItem[] | null> {
  const nowIso = new Date().toISOString();

  // A role that cannot see company money never reads those sources (the database refuses it too, migration 099).
  const money = staffCanSee(role, 'money');
  const none = Promise.resolve(null);
  const [refunds, disputes, tickets, notices, payouts] = await Promise.allSettled([
    money ? (refundsRead ?? getRefundsOwed()) : none,
    money ? getDisputes() : Promise.resolve([] as Awaited<ReturnType<typeof getDisputes>>),
    getTickets('waiting'),
    waitingNotices(),
    money ? getPayoutsWaiting() : none,
  ]);
  if ([refunds, disputes, tickets, notices].every((r) => r.status === 'rejected')) return null;

  const items: NeedsItem[] = [];

  // Null without the service key: refunds can't be listed, so none are claimed.
  if (refunds.status === 'fulfilled' && refunds.value) {
    for (const r of refunds.value) {
      items.push({ ...refundNeed({ taskId: r.taskId, poster: r.poster, dueMinor: r.dueMinor, title: r.title, since: r.cancelledAt }, nowIso), test: isTestRow({ posterId: r.posterId, title: r.title }) });
    }
  }
  if (disputes.status === 'fulfilled') {
    for (const d of disputes.value) {
      items.push({
        ...disputeNeed({
          taskId: d.taskId,
          title: d.title,
          poster: d.poster,
          worker: d.worker,
          // Nothing is frozen if the poster never paid.
          frozenMinor: d.funded ? d.escrowMinor || d.lockedMinor : 0,
          since: d.since,
        }),
        test: isTestRow({ posterId: d.posterId, userId: d.workerId, title: d.title }),
      });
    }
  }
  if (tickets.status === 'fulfilled') {
    for (const t of tickets.value) items.push({ ...helpNeed({ id: t.id, user: t.user, subject: t.subject, since: t.waitingSince ?? t.updatedAt, number: t.number, priority: t.priority }), test: isTestRow({ userId: t.userId }) });
  }
  if (notices.status === 'fulfilled') items.push(...notices.value);
  if (payouts.status === 'fulfilled' && payouts.value) {
    for (const p of payouts.value) {
      items.push({ ...payoutNeed({ id: p.id, worker: p.worker, amountMinor: p.amountMinor, title: p.title, status: p.status, since: p.since }), test: isTestRow({ userId: p.workerId, title: p.title }) });
    }
  }

  // Refunds and disputes are company money: a role that cannot see money gets none of them.
  return staffCanSee(role, 'money') ? items : items.filter((i) => i.area !== 'money');
}
