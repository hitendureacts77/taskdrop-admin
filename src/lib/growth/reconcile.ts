import 'server-only';
import { namesFor } from '../data';
import { chunk } from '../data/paging';
import { addIstDays, istDayKey, startOfIstDay } from '../days';
import { mergeOpenProblems, reconcileSubject, type ReconcileContext } from '../growth-calc';
import { db, rpc, num, str } from './core';
import type { Read } from './core';

export type ReconcileRow = { code: string; severity: string; refType: string; refId: string; amountMinor: number | null; at: string | null; detail: string; /** Which task, person or payment the line is about (A1-3). */ subject?: string; href?: string | null };

export async function getReconcile(from: string, to: string): Promise<Read<ReconcileRow[]>> {
  return rpc('admin_reconcile', { p_from: from, p_to: to }, [], (rows) =>
    rows.map((x) => ({
      code: str(x.check_code),
      severity: str(x.severity),
      refType: str(x.ref_type),
      refId: str(x.ref_id),
      amountMinor: x.amount_minor == null ? null : num(x.amount_minor),
      at: x.at ? str(x.at) : null,
      detail: str(x.detail),
    })),
  );
}

/** The longest range admin_reconcile accepts (it refuses `p_to - p_from > 400`). */
const RECONCILE_MAX_DAYS = 400;

/** Names the job, person and amount behind each line. */
async function describeReconcile(rows: ReconcileRow[]): Promise<ReconcileRow[]> {
  if (!rows.length) return rows;
  const supabase = await db();
  const ids = (type: string) => [...new Set(rows.filter((r) => r.refType === type).map((r) => r.refId))];
  const payments = await Promise.all(chunk(ids('payment'), 150).map((c) => supabase.from('payments').select('id, user_id, task_id').in('id', c)));
  const paymentRows = payments.flatMap((p) => (p.data ?? []) as { id: string; user_id: string; task_id: string | null }[]);
  const taskIds = [...new Set([...ids('task'), ...paymentRows.map((p) => p.task_id).filter((x): x is string => Boolean(x))])];
  const [tasks, assigns] = await Promise.all([
    Promise.all(chunk(taskIds, 150).map((c) => supabase.from('tasks').select('id, title, poster_id').in('id', c))),
    Promise.all(chunk(taskIds, 150).map((c) => supabase.from('assignments').select('task_id, worker_id, escrow_minor').in('task_id', c))),
  ]);
  const taskRows = tasks.flatMap((t) => (t.data ?? []) as { id: string; title: string; poster_id: string }[]);
  const assignRows = assigns.flatMap((a) => (a.data ?? []) as { task_id: string; worker_id: string; escrow_minor: number }[]);
  const names = await namesFor([...taskRows.map((t) => t.poster_id), ...assignRows.map((a) => a.worker_id), ...paymentRows.map((p) => p.user_id)]);
  const ctx: ReconcileContext = { tasks: new Map(), payments: new Map() };
  for (const t of taskRows) {
    const a = assignRows.find((x) => x.task_id === t.id);
    ctx.tasks.set(t.id, { title: t.title, poster: names.get(t.poster_id) ?? null, worker: a ? names.get(a.worker_id) ?? null : null, amountMinor: a ? num(a.escrow_minor) : null });
  }
  for (const p of paymentRows) ctx.payments.set(p.id, { person: names.get(p.user_id) ?? 'someone', taskId: p.task_id });
  return rows.map((r) => {
    const s = reconcileSubject(r, ctx);
    return { ...r, subject: s.subject, href: s.href, amountMinor: s.amountMinor };
  });
}

/**
 * Everything the Money check page lists: the range, plus every still-open problem whatever its date (admin_reconcile
 * refuses more than 400 days, so "any date" is the widest range it takes). Each line carries its job, person and amount. The callers are already
 * limited to roles that may see money (the RPC refuses the others and says so in `error`).
 */
export async function getMoneyCheckRows(days: number): Promise<{ read: Read<ReconcileRow[]>; from: string; to: string }> {
  const to = istDayKey(startOfIstDay());
  const from = istDayKey(addIstDays(startOfIstDay(), -(days - 1)));
  const openFrom = istDayKey(addIstDays(startOfIstDay(), -RECONCILE_MAX_DAYS));
  const [windowRows, anyDate] = await Promise.all([getReconcile(from, to), getReconcile(openFrom, to)]);
  // A range from 2020 was refused once and the page silently fell back to the window (B113 recheck): keep the window if "any date" fails.
  const merged: Read<ReconcileRow[]> = anyDate.error || anyDate.setup ? windowRows : { ...windowRows, data: mergeOpenProblems(windowRows.data, anyDate.data) };
  if (merged.error || merged.setup) return { read: merged, from, to };
  let data = merged.data;
  try {
    data = await describeReconcile(data);
  } catch {
    // Names are a convenience; the problems themselves still show.
  }
  return { read: { ...merged, data }, from, to };
}

/** How many problems the Money check lists right now (30-day view), or null when this role cannot read it. */
export async function countMoneyProblems(): Promise<number | null> {
  const { read } = await getMoneyCheckRows(30);
  return read.error || read.setup ? null : read.data.length;
}
