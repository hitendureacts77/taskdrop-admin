import 'server-only';
import { createClient as createSessionClient } from '../supabase/server';
import { one, serviceOrNull } from './shared';
import { namesFor } from './people';
import { isTestTitle, notTestIdFilter } from '../test-data';

// -------------------------------------------------------------- promotions --

export type PromotionRow = {
  id: string;
  taskId: string;
  title: string;
  userId: string;
  user: string;
  amountMinor: number;
  days: number;
  status: string;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  /** What staff stopping it left owed back (user repo migration 257); 0 when nothing is owed. */
  refundDueMinor: number;
  /** What Razorpay has already accepted back for it; null when it could not be read. */
  refundedMinor: number | null;
};

/** `hideTest` (admin v2 "Hide test data"): leave out fake seed payers and "[e2e]" jobs. */
export async function getPromotions(limit = 100, opts: { hideTest?: boolean } = {}): Promise<PromotionRow[]> {
  const supabase = await createSessionClient();
  let q = supabase
    .from('task_promotions')
    .select('id, task_id, user_id, amount_minor, days, status, starts_at, ends_at, created_at, payment_id, refund_due_minor, tasks(title)');
  if (opts.hideTest) q = q.or(notTestIdFilter('user_id'));
  const { data, error } = await q.order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error(`Could not read promotions: ${error.message}`);
  type Row = {
    id: string;
    task_id: string;
    user_id: string;
    amount_minor: number;
    days: number;
    status: string;
    starts_at: string | null;
    ends_at: string | null;
    created_at: string;
    payment_id: string | null;
    refund_due_minor: number | null;
    tasks: { title: string } | { title: string }[] | null;
  };
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => !opts.hideTest || !isTestTitle(one(r.tasks)?.title));
  const names = await namesFor(rows.map((r) => r.user_id));
  // Payments are owner-only under RLS, so what was already refunded is read with the service key.
  const owedPay = rows.filter((r) => Number(r.refund_due_minor ?? 0) > 0 && r.payment_id).map((r) => r.payment_id as string);
  const refunded = new Map<string, number>();
  const service = owedPay.length ? serviceOrNull() : null;
  if (service) {
    const { data: pays } = await service.from('payments').select('id, refunded_minor').in('id', owedPay);
    for (const p of (pays ?? []) as { id: string; refunded_minor: number | null }[]) refunded.set(p.id, Number(p.refunded_minor ?? 0));
  }
  return rows.map((r) => ({
    id: r.id,
    taskId: r.task_id,
    title: one(r.tasks)?.title ?? 'Task',
    userId: r.user_id,
    user: names.get(r.user_id) ?? 'Someone',
    amountMinor: Number(r.amount_minor),
    days: r.days,
    status: r.status,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    createdAt: r.created_at,
    refundDueMinor: Number(r.refund_due_minor ?? 0),
    refundedMinor: Number(r.refund_due_minor ?? 0) > 0 ? (r.payment_id ? (refunded.get(r.payment_id) ?? null) : null) : 0,
  }));
}
