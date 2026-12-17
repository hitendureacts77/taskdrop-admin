import 'server-only';
import { cache } from 'react';
import { createClient as createSessionClient } from '../supabase/server';
import { serviceOrNull, one } from './shared';
import { namesFor } from './people';
import { ESCROW_KEYS, type EscrowTotals, escrowTotalsOf, figures, isMissingFunction } from './db-totals';

// ------------------------------------------------------------------ escrow --

export type EscrowJob = {
  assignmentId: string;
  taskId: string;
  title: string;
  taskStatus: string;
  posterId: string | null;
  poster: string;
  workerId: string;
  worker: string;
  escrowMinor: number;
  funded: boolean;
  fundedAt: string | null;
  autoCompleteAt: string | null;
};

type TaskBits = { title: string; status: string; poster_id: string; funded_at: string | null; auto_complete_at: string | null };
type AssignmentWithTask = { id: string; task_id: string; worker_id: string; escrow_minor: number; tasks: TaskBits | TaskBits[] | null };

/**
 * Jobs whose money is held right now. An assignment exists from the moment a
 * quote is accepted, but money is only really held once the poster has paid
 * (tasks.funded_at), so each job says which it is.
 */
export async function getEscrowJobs(): Promise<EscrowJob[]> {
  const supabase = await createSessionClient();
  const rows: AssignmentWithTask[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('assignments')
      .select('id, task_id, worker_id, escrow_minor, tasks(title, status, poster_id, funded_at, auto_complete_at)')
      .in('status', ['assigned', 'started'])
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`Could not read escrow: ${error.message}`);
    const page = (data ?? []) as unknown as AssignmentWithTask[];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  const tasks = rows.map((r) => one(r.tasks));
  const names = await namesFor([...rows.map((r) => r.worker_id), ...tasks.map((t) => t?.poster_id ?? '')]);
  return rows.map((r, i) => {
    const t = tasks[i];
    return {
      assignmentId: r.id,
      taskId: r.task_id,
      title: t?.title ?? 'Untitled job',
      taskStatus: t?.status ?? 'LOCKED',
      posterId: t?.poster_id ?? null,
      poster: (t && names.get(t.poster_id)) ?? 'Customer',
      workerId: r.worker_id,
      worker: names.get(r.worker_id) ?? 'Worker',
      escrowMinor: Number(r.escrow_minor),
      funded: Boolean(t?.funded_at),
      fundedAt: t?.funded_at ?? null,
      autoCompleteAt: t?.auto_complete_at ?? null,
    };
  });
}

export type { EscrowTotals };

/**
 * The held-money figures of the dashboard, added up by the database (migration 276), so no job list is read for them.
 * `hideTest` leaves out the staging test data.
 */
export async function getEscrowTotals(hideTest: boolean): Promise<EscrowTotals> {
  const supabase = await createSessionClient();
  // Newer than the generated types (migration 276).
  const { data, error } = await supabase.rpc('admin_escrow_totals' as never, { p_hide_test: hideTest } as never);
  if (isMissingFunction(error)) return escrowTotalsOf(await getEscrowJobs(), hideTest);
  if (error) throw new Error(`Could not read escrow: ${error.message}`);
  return figures(data, ESCROW_KEYS);
}

// -------------------------------------------------------- money owed back to posters --

export type MoneyHeld = {
  /** Null when the service key isn't configured (refunds_outstanding is operator-only). */
  refundsOwed: number | null;
  refundsCount: number | null;
};

/** What is still owed back to posters (money held per task is the escrow figures). */
export async function getMoneyHeld(): Promise<MoneyHeld> {
  const refunds = await getRefundsOwed();
  return {
    refundsOwed: refunds ? refunds.reduce((a, r) => a + r.dueMinor, 0) : null,
    refundsCount: refunds ? refunds.length : null,
  };
}

export type RefundOwed = {
  taskId: string;
  title: string;
  posterId: string | null;
  poster: string;
  paidMinor: number;
  penaltyMinor: number;
  refundedMinor: number;
  dueMinor: number;
  cancelledAt: string | null;
  providerPaymentId: string | null;
};

/** Posters' money to hand back after a cancellation. Null without the service key. */
export const getRefundsOwed = cache(readRefundsOwed);

// One read per request: the sidebar count in the layout, the dashboard's
// "money held" card and the Refunds page all want this same list.
async function readRefundsOwed(): Promise<RefundOwed[] | null> {
  const service = serviceOrNull();
  if (!service) return null;
  const { data, error } = await service
    .from('refunds_outstanding')
    .select('task_id, title, poster_id, amount_minor, penalty_minor, refunded_minor, due_minor, cancelled_at, provider_payment_id')
    .order('cancelled_at', { ascending: true });
  if (error) throw new Error(`Could not read refunds: ${error.message}`);
  type Row = {
    task_id: string | null;
    title: string | null;
    poster_id: string | null;
    amount_minor: number | null;
    penalty_minor: number | null;
    refunded_minor: number | null;
    due_minor: number | null;
    cancelled_at: string | null;
    provider_payment_id: string | null;
  };
  const rows = ((data ?? []) as Row[]).filter((r) => Number(r.due_minor ?? 0) > 0);
  const names = await namesFor(rows.map((r) => r.poster_id ?? ''));
  return rows.map((r) => ({
    taskId: r.task_id ?? '',
    title: r.title ?? 'Cancelled job',
    posterId: r.poster_id,
    poster: (r.poster_id && names.get(r.poster_id)) || 'Customer',
    paidMinor: Number(r.amount_minor ?? 0),
    penaltyMinor: Number(r.penalty_minor ?? 0),
    refundedMinor: Number(r.refunded_minor ?? 0),
    dueMinor: Number(r.due_minor ?? 0),
    cancelledAt: r.cancelled_at,
    providerPaymentId: r.provider_payment_id,
  }));
}

export type PlanBRefund = {
  holdId: string;
  taskId: string;
  title: string;
  posterId: string | null;
  poster: string;
  provider: string;
  state: 'sent' | 'part' | 'sending' | 'failed';
  chargedMinor: number;
  refundMinor: number;
  refundRef: string | null;
  providerPaymentId: string | null;
  at: string | null;
};

/** Pay per task refunds (task_holds): last 30 days, plus any still sending or failed. Null without the service key. */
export const getPlanBRefunds = cache(readPlanBRefunds);

// task_holds is newer than the generated types, so it is read untyped (as getTaskHold does).
async function readPlanBRefunds(): Promise<PlanBRefund[] | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- table missing from database.types.ts
  const service = serviceOrNull() as unknown as { from: (t: string) => any } | null;
  if (!service) return null;
  const { data, error } = await service
    .from('task_holds')
    .select('id, task_id, poster_id, provider, status, failed_from, charged_minor, refund_minor, refund_ref, provider_payment_id, settled_at, updated_at')
    .or('status.in.(refunded,split,refund_asked,split_asked),and(status.eq.failed,failed_from.in.(refund_asked,split_asked))')
    .gt('refund_minor', 0)
    .order('updated_at', { ascending: false })
    .limit(300);
  if (error) throw new Error(`Could not read pay per task refunds: ${error.message}`);
  type Row = {
    id: string;
    task_id: string;
    poster_id: string | null;
    provider: string | null;
    status: string;
    failed_from: string | null;
    charged_minor: number | null;
    refund_minor: number | null;
    refund_ref: string | null;
    provider_payment_id: string | null;
    settled_at: string | null;
    updated_at: string | null;
  };
  const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
  const stateOf = (r: Row): PlanBRefund['state'] =>
    r.status === 'refunded' ? 'sent' : r.status === 'split' ? 'part' : r.status === 'failed' ? 'failed' : 'sending';
  const atOf = (r: Row): string | null => r.settled_at ?? r.updated_at;
  const rows = ((data ?? []) as Row[])
    .filter((r) => {
      const st = stateOf(r);
      if (st === 'sending' || st === 'failed') return true;
      const at = atOf(r);
      return at !== null && new Date(at).getTime() >= cutoff;
    })
    .sort((a, b) => new Date(atOf(b) ?? 0).getTime() - new Date(atOf(a) ?? 0).getTime())
    .slice(0, 100);
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((r) => r.task_id))];
  const [titles, names] = await Promise.all([
    service.from('tasks').select('id, title').in('id', ids),
    namesFor(rows.map((r) => r.poster_id ?? '')),
  ]);
  if (titles.error) throw new Error(`Could not read refund task titles: ${titles.error.message}`);
  const titleOf = new Map(((titles.data ?? []) as { id: string; title: string | null }[]).map((t) => [t.id, t.title]));
  return rows.map((r) => ({
    holdId: r.id,
    taskId: r.task_id,
    title: titleOf.get(r.task_id) || 'Task',
    posterId: r.poster_id,
    poster: (r.poster_id && names.get(r.poster_id)) || 'Customer',
    provider: r.provider ?? '',
    state: stateOf(r),
    chargedMinor: Number(r.charged_minor ?? 0),
    refundMinor: Number(r.refund_minor ?? 0),
    refundRef: r.refund_ref,
    providerPaymentId: r.provider_payment_id,
    at: atOf(r),
  }));
}

// ------------------------------------------------- admin v2: Plan B money moves --

export type V2Read<T> = { data: T; setup: boolean; error: string | null };

const V2_NOT_THERE = /does not exist|could not find the (function|table)|schema cache|PGRST20[24]|42883|42P01/i;

async function v2Rpc<T>(fn: string, args: Record<string, unknown>, empty: T, map: (raw: unknown) => T): Promise<V2Read<T>> {
  const supabase = await createSessionClient();
  // These functions are newer than the generated types (migrations 250 and 251, and Plan B).
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) {
    const setup = V2_NOT_THERE.test(`${error.code ?? ''} ${error.message}`);
    return { data: empty, setup, error: setup ? null : error.message };
  }
  return { data: map(data), setup: false, error: null };
}

const s = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const sn = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const n = (v: unknown): number => (v == null ? 0 : Number(v) || 0);

export type PlanBOverview = {
  provider: string;
  paused: boolean;
  heldMinor: number;
  counts: Record<string, number>;
};

/** Totals for Plan B (pay per task): what is held at the payment company and how many holds sit in each state. */
export async function getPlanBOverview(): Promise<V2Read<PlanBOverview | null>> {
  return v2Rpc('admin_plan_b_overview', {}, null, (raw) => {
    const o = (raw ?? {}) as Record<string, unknown>;
    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries((o.counts ?? {}) as Record<string, unknown>)) counts[k] = n(v);
    return { provider: s(o.provider), paused: o.paused === true, heldMinor: n(o.held_minor), counts };
  });
}

export type PlanBMove = {
  holdId: string;
  taskId: string;
  title: string;
  posterId: string | null;
  poster: string;
  workerId: string | null;
  worker: string;
  status: string;
  failedFrom: string | null;
  chargedMinor: number;
  releaseMinor: number;
  refundMinor: number;
  attempts: number;
  note: string | null;
  expiresAt: string | null;
  settledAt: string | null;
  updatedAt: string;
};

/** Holds that are moving, failed, just settled or expired (migration 251), failed first. */
export async function getPlanBMoves(limit = 60): Promise<V2Read<PlanBMove[]>> {
  return v2Rpc('admin_plan_b_moves', { p_limit: limit }, [], (raw) =>
    (Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []).map((r) => ({
      holdId: s(r.hold_id),
      taskId: s(r.task_id),
      title: s(r.task_title) || 'A job',
      posterId: sn(r.poster_id),
      poster: s(r.poster_name) || 'Customer',
      workerId: sn(r.worker_id),
      worker: s(r.worker_name) || 'Worker',
      status: s(r.status),
      failedFrom: sn(r.failed_from),
      chargedMinor: n(r.charged_minor),
      releaseMinor: n(r.release_minor),
      refundMinor: n(r.refund_minor),
      attempts: n(r.attempts),
      note: sn(r.note),
      expiresAt: sn(r.expires_at),
      settledAt: sn(r.settled_at),
      updatedAt: s(r.updated_at),
    })),
  );
}

// ------------------------------------------- admin v2: Money check "explained" --

export type MoneyCheckNote = { code: string; refType: string; refId: string | null; at: string | null; note: string; by: string; when: string };

/** Notes staff wrote on Money check lines (migration 250). */
export async function getMoneyCheckNotes(): Promise<V2Read<MoneyCheckNote[]>> {
  return v2Rpc('admin_money_check_explained', { p_limit: 1000 }, [], (raw) =>
    (Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []).map((r) => ({
      code: s(r.check_code),
      refType: s(r.ref_type),
      refId: sn(r.ref_id),
      at: sn(r.at),
      note: s(r.note),
      by: s(r.explained_by_name) || 'Staff',
      when: s(r.explained_at),
    })),
  );
}

// ------------------------------------------------- admin v2: Payouts (current Plan B) --

export type PayoutStatus = 'due' | 'sent' | 'failed';

export type PayoutRow = {
  id: string;
  taskId: string;
  title: string;
  workerId: string;
  worker: string;
  amountMinor: number;
  kind: string;
  rail: string;
  status: string;
  method: string;
  upi: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  holderName: string | null;
  utr: string | null;
  note: string | null;
  createdAt: string;
  sentAt: string | null;
  /** Null when the database does not say (before migration 432). */
  suspended: boolean | null;
};

/** Worker payouts by status. The database shows the full UPI / account only on due and failed rows. */
export async function getPayoutQueue(status: PayoutStatus, masked = false): Promise<V2Read<PayoutRow[]>> {
  // masked: Support and Viewer read the same list with bank details masked by the database (migration 382).
  return v2Rpc(masked ? 'admin_worker_payout_queue_masked' : 'admin_worker_payout_queue', { p_status: status }, [], (raw) =>
    (Array.isArray(raw) ? raw : []).map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      return {
        id: s(o.id),
        taskId: s(o.task_id),
        title: s(o.task_title) || 'Task',
        workerId: s(o.worker_id),
        worker: s(o.worker_name) || 'Worker',
        amountMinor: n(o.amount_minor),
        kind: s(o.kind),
        rail: s(o.rail),
        status: s(o.status),
        method: s(o.method),
        upi: sn(o.upi),
        accountNumber: sn(o.account_number),
        ifsc: sn(o.ifsc),
        holderName: sn(o.holder_name),
        utr: sn(o.utr),
        note: sn(o.note),
        createdAt: s(o.created_at),
        sentAt: sn(o.sent_at),
        suspended: typeof o.suspended === 'boolean' ? o.suspended : null,
      };
    }),
  );
}

export type PayoutTotals = { dueMinor: number; dueCount: number; sentTodayMinor: number; failedCount: number };

export async function getPayoutTotals(masked = false): Promise<V2Read<PayoutTotals>> {
  return v2Rpc(masked ? 'admin_worker_payout_totals_masked' : 'admin_worker_payout_totals', {}, { dueMinor: 0, dueCount: 0, sentTodayMinor: 0, failedCount: 0 }, (raw) => {
    const o = (raw ?? {}) as Record<string, unknown>;
    return { dueMinor: n(o.due_minor), dueCount: n(o.due_count), sentTodayMinor: n(o.sent_today_minor), failedCount: n(o.failed_count) };
  });
}
