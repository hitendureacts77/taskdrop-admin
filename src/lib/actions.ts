'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, isUuid } from './data';
import { moneyMfaGate } from './mfa';
import { createClient } from './supabase/server';
import { staffGate } from './staff';
import { parseTierList } from './tiers';
import { parseNumberInput } from './setting-input';
import type { ActionResult } from '@/components/ConfirmAction';
import { moneyPlace } from './money-calc';

/**
 * The places the panel moves money. They go through the database's
 * own admin functions (which check private.is_admin() again and lock the row),
 * never through direct table writes, so a refund or a dispute decision goes through
 * the same code path the scripts use.
 */

function friendly(message: string): string {
  if (/authenticator code/i.test(message)) return 'Enter your authenticator code on the Security page first, then try again.';
  if (/already (paid|failed|cancelled)/i.test(message)) return 'Someone already settled this one. Refresh to see where it stands.';
  if (/no longer exists/i.test(message)) return 'That no longer exists. Refresh the page.';
  if (/admins only/i.test(message)) return 'Only admins can do this. Sign in again with an admin account.';
  if (/not disputed|already closed|already finished/i.test(message)) return 'Someone already handled this one. Refresh to see where it stands.';
  // Messages the database writes for people are plain sentences; anything technical is replaced (1.41 M).
  if (/function|relation|column|violates|constraint|syntax|enum|null value|permission denied|PGRST|JWT/i.test(message)) {
    return 'That didn’t work and nothing was changed. Try again in a minute; if it keeps happening, tell the developer.';
  }
  return message;
}

/** Where this job's money is held (task_holds.provider), for the words after a decision. Null for an older job. */
async function holdProvider(supabase: Awaited<ReturnType<typeof createClient>>, taskId: string): Promise<string | null> {
  // task_holds is newer than the generated types.
  const from = supabase.from as unknown as (t: string) => {
    select: (c: string) => { eq: (k: string, v: string) => { order: (k: string, o: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: { provider: string }[] | null }> } } };
  };
  const { data } = await from.call(supabase, 'task_holds').select('provider').eq('task_id', taskId).order('created_at', { ascending: false }).limit(1);
  return data?.[0]?.provider ?? null;
}

export async function resolveDispute(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  // Money needs an authenticator code on top of sign-in (lib/mfa.ts).
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const taskId = String(form.get('taskId') ?? '');
  const outcome = String(form.get('outcome') ?? '');
  const note = String(form.get('note') ?? '').trim().slice(0, 200);
  if (!isUuid(taskId)) return { ok: false, message: 'That job id looks wrong. Refresh the page.' };
  if (outcome !== 'worker' && outcome !== 'poster') return { ok: false, message: 'Unknown decision.' };
  // A final money decision always leaves a written reason (L4-3).
  if (note.length < 5) return { ok: false, message: 'Write the reason in a few words. It is saved with the decision.' };

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_resolve_dispute', {
    p_task_id: taskId,
    p_outcome: outcome,
    ...(note ? { p_note: note } : {}),
  });
  if (error) return { ok: false, message: friendly(error.message) };
  const provider = await holdProvider(supabase, taskId);

  revalidatePath('/disputes');
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath('/');
  revalidatePath('/payouts');
  return {
    ok: true,
    message:
      outcome === 'worker'
        ? provider
          ? `Decided for the worker. The job is finished and their share is ${moneyPlace(provider).release}. Both people are told.`
          : 'Decided for the worker. The job is finished and both people are told.'
        : provider
          ? 'Decided for the customer. Everything they paid, service fee included, goes back to their card or UPI by itself. Both people are told.'
          : 'Decided for the customer. Both people are told. If it was paid by card before pay per task, send the refund from Refunds.',
  };
}

/** Cancel a job that has not started, and give the poster's money back (migration 098). */
export async function cancelTaskWithRefund(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const taskId = String(form.get('taskId') ?? '');
  const reason = String(form.get('reason') ?? '').trim().slice(0, 200);
  if (!isUuid(taskId)) return { ok: false, message: 'That job id looks wrong. Refresh the page.' };
  if (!reason) return { ok: false, message: 'Say why you are cancelling this job.' };

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_cancel_task_with_refund', { p_task_id: taskId, p_reason: reason });
  if (error) return { ok: false, message: friendly(error.message) };

  revalidatePath(`/tasks/${taskId}`);
  revalidatePath('/tasks');
  revalidatePath('/');
  return {
    ok: true,
    message: 'The job is cancelled and everyone on it is told. Anything the customer paid goes back to their card or UPI by itself (Money → Pay per task moves shows it). Only a job paid by card before pay per task needs Refunds.',
  };
}

/** Staff paid a worker by hand from the bank and type the bank reference (UTR). The database enforces the same rules. */
export async function markPayoutSent(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const payoutId = String(form.get('payoutId') ?? '');
  const utr = String(form.get('utr') ?? '').trim();
  const note = String(form.get('note') ?? '').trim().slice(0, 300);
  if (!isUuid(payoutId)) return { ok: false, message: 'That payout id looks wrong. Refresh the page.' };
  if (!/^[A-Za-z0-9]{6,40}$/.test(utr)) return { ok: false, message: 'The UTR is 6 to 40 letters or digits, with no spaces.' };

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_mark_payout_sent' as never, { p_payout_id: payoutId, p_utr: utr, p_note: note || null } as never);
  if (error) return { ok: false, message: payoutFriendly(error.message) };

  revalidatePath('/payouts');
  revalidatePath('/money');
  return { ok: true, message: 'Marked as sent. The worker is told their money was sent, with the UTR.' };
}

export async function markPayoutFailed(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const payoutId = String(form.get('payoutId') ?? '');
  const note = String(form.get('reason') ?? '').trim().slice(0, 300);
  if (!isUuid(payoutId)) return { ok: false, message: 'That payout id looks wrong. Refresh the page.' };
  if (!note) return { ok: false, message: 'Say what went wrong, so the next person knows.' };

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_mark_payout_failed' as never, { p_payout_id: payoutId, p_note: note } as never);
  if (error) return { ok: false, message: payoutFriendly(error.message) };

  revalidatePath('/payouts');
  revalidatePath('/money');
  return { ok: true, message: 'Marked as failed. It stays in the Failed tab until it is sent.' };
}

function payoutFriendly(message: string): string {
  if (/utr/i.test(message)) return 'The UTR is 6 to 40 letters or digits, with no spaces.';
  if (/only from|cannot be|not due|already/i.test(message)) return 'This payout was already handled by someone else. Refresh to see where it stands.';
  return friendly(message);
}

const rupeesOf = (minor: number) =>
  `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Ask the razorpay function to send a stopped promotion's unused part back to the advertiser's payment
 * (user repo migration 257, action refund-promotion). The amount is decided by the database and the
 * refund is only written down after Razorpay accepts it; a repeat sends nothing more.
 */
async function sendPromotionRefundNow(
  supabase: Awaited<ReturnType<typeof createClient>>,
  promotionId: string,
): Promise<{ ok: true; refundedMinor: number; refundRef: string | null; reason?: string } | { ok: false; detail: string }> {
  const { data, error } = await supabase.functions.invoke('razorpay', { body: { action: 'refund-promotion', promotionId } });
  if (error) {
    let detail = error.message;
    const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
    if (ctx?.json) {
      try {
        const body = (await ctx.json()) as { error?: string };
        if (body?.error) detail = body.error;
      } catch {
        /* keep the generic message */
      }
    }
    return { ok: false, detail };
  }
  const res = (data ?? {}) as { refundedMinor?: number; refundRef?: string | null; reason?: string };
  return { ok: true, refundedMinor: Number(res.refundedMinor ?? 0), refundRef: res.refundRef ?? null, reason: res.reason };
}

/**
 * Stop a promotion early (migration 098). What it had not used is refunded to the payment it came from
 * (migration 257, owner decision 6); what it delivered stays as TaskDrop's earnings.
 */
export async function stopPromotion(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const id = String(form.get('promotionId') ?? '');
  const reason = String(form.get('reason') ?? '').trim().slice(0, 200);
  if (!isUuid(id)) return { ok: false, message: 'That promotion id looks wrong. Refresh the page.' };
  if (!reason) return { ok: false, message: 'Say why you are stopping this promotion.' };

  const supabase = await createClient();
  const { data: stopped, error } = await supabase.rpc('admin_pause_promotion', { p_promotion_id: id, p_reason: reason });
  if (error) return { ok: false, message: friendly(error.message) };

  revalidatePath('/promotions');
  revalidatePath('/money');
  const owed = Number((stopped as { refund_due_minor?: number } | null)?.refund_due_minor ?? 0);
  if (owed <= 0) {
    return { ok: true, message: 'The promotion is stopped and the customer is told. Promotion money is not refunded, so nothing goes back.' };
  }
  const sent = await sendPromotionRefundNow(supabase, id);
  if (!sent.ok) {
    return {
      ok: false,
      message: `The promotion is stopped, but Razorpay didn’t take the ${rupeesOf(owed)} refund yet: ${sent.detail}. Press “Send refund” on its row to try again.`,
    };
  }
  if (!sent.refundedMinor) return { ok: true, message: `The promotion is stopped. ${sent.reason ?? 'Nothing more was owed.'}` };
  return {
    ok: true,
    message: `The promotion is stopped. Razorpay accepted ${rupeesOf(sent.refundedMinor)} back to the advertiser’s payment${sent.refundRef ? ` (ref ${sent.refundRef})` : ''}; it usually arrives in 5–7 working days.`,
  };
}

/** Retry the refund of a stopped promotion's unused part when the first try did not go through (migration 257). */
export async function sendPromotionRefund(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const id = String(form.get('promotionId') ?? '');
  if (!isUuid(id)) return { ok: false, message: 'That promotion id looks wrong. Refresh the page.' };

  const supabase = await createClient();
  const sent = await sendPromotionRefundNow(supabase, id);
  revalidatePath('/promotions');
  revalidatePath('/money');
  if (!sent.ok) return { ok: false, message: `Razorpay didn’t take the refund: ${sent.detail}` };
  if (!sent.refundedMinor) return { ok: false, message: sent.reason ?? 'Nothing was owed, so nothing was sent.' };
  return {
    ok: true,
    message: `Razorpay accepted ${rupeesOf(sent.refundedMinor)} back to the advertiser’s payment${sent.refundRef ? ` (ref ${sent.refundRef})` : ''}. It usually arrives in 5–7 working days.`,
  };
}

/**
 * Send a cancelled job's escrow back to the poster through Razorpay. The
 * amount is worked out by the database (escrow_refund_due), the refund is made
 * by the razorpay edge function with the admin's own session, and it is only
 * written down after Razorpay accepts it -- the same path a poster's own
 * refund button takes.
 */
export async function sendRefund(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  // Money needs an authenticator code on top of sign-in (lib/mfa.ts).
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const taskId = String(form.get('taskId') ?? '');
  const poster = String(form.get('poster') ?? 'the poster').slice(0, 80);
  if (!isUuid(taskId)) return { ok: false, message: 'That job id looks wrong. Refresh the page.' };

  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke('razorpay', { body: { action: 'refund-escrow', taskId } });
  if (error) {
    let detail = error.message;
    const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
    if (ctx?.json) {
      try {
        const body = (await ctx.json()) as { error?: string };
        if (body?.error) detail = body.error;
      } catch {
        /* keep the generic message */
      }
    }
    return { ok: false, message: `Razorpay didn’t take the refund: ${detail}` };
  }
  const res = (data ?? {}) as { refundedMinor?: number; refundRef?: string | null; reason?: string };
  revalidatePath('/refunds');
  revalidatePath('/');
  if (!res.refundedMinor) return { ok: false, message: res.reason ?? 'Nothing was owed, so nothing was sent.' };
  const rupees = `₹${(res.refundedMinor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return {
    ok: true,
    message: `Razorpay accepted ${rupees} back to ${poster}${res.refundRef ? ` (ref ${res.refundRef})` : ''}. It usually reaches them in 5–7 working days.`,
  };
}

/** One audit line for a staff change that has no database audit trigger (S7-1). True when it was recorded. */
async function auditEvent(action: string, target: string, detail: string): Promise<boolean> {
  const supabase = await createClient();
  // `as never`: the generated types predate migration 076.
  const { error } = await supabase.rpc('admin_log_event' as never, { p_action: action, p_target: target, p_detail: detail } as never);
  return !error;
}

const NOT_LOGGED = ' It is saved, but writing it to the audit log failed.';

export async function replyTicket(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = String(form.get('ticketId') ?? '');
  const body = String(form.get('body') ?? '').trim();
  if (!isUuid(id)) return { ok: false, message: 'That conversation id looks wrong.' };
  if (!body) return { ok: false, message: 'Write a reply first.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('reply_support_ticket', { p_ticket_id: id, p_body: body.slice(0, 4000) });
  if (error) return { ok: false, message: friendly(error.message) };
  let logged = await auditEvent('support.reply', id, 'Replied to a help request');
  // Admin v2 "Send and resolve" (E5): the reply is already sent, so a failure here is reported, never hidden.
  let resolved = false;
  let resolveProblem = '';
  if (form.get('then') === 'resolve') {
    const { error: resolveError } = await supabase.rpc('resolve_support_ticket', { p_ticket_id: id });
    if (resolveError) resolveProblem = ` It was not marked resolved: ${friendly(resolveError.message)}`;
    else {
      resolved = true;
      logged = (await auditEvent('support.resolve', id, 'Marked a help request as resolved')) && logged;
    }
  }
  revalidatePath(`/support/${id}`);
  revalidatePath('/support');
  return { ok: true, message: `${resolved ? 'Reply sent and marked as resolved. They get a notification.' : 'Reply sent. They get a notification.'}${resolveProblem}${logged ? '' : NOT_LOGGED}` };
}

export async function resolveTicket(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = String(form.get('ticketId') ?? '');
  if (!isUuid(id)) return { ok: false, message: 'That conversation id looks wrong.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('resolve_support_ticket', { p_ticket_id: id });
  if (error) return { ok: false, message: friendly(error.message) };
  const logged = await auditEvent('support.resolve', id, 'Marked a help request as resolved');
  revalidatePath(`/support/${id}`);
  revalidatePath('/support');
  return { ok: true, message: `Marked as resolved.${logged ? '' : NOT_LOGGED}` };
}

/** Assign a help request: `assignee` empty or "me" = the signed-in staff member (Piece S: assign_support_ticket; there is no unassign, the server reads an empty assignee as me). */
export async function assignTicket(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = String(form.get('ticketId') ?? '');
  const pick = String(form.get('assignee') ?? 'me');
  if (!isUuid(id)) return { ok: false, message: 'That conversation id looks wrong.' };
  // There is no unassign: the server reads an empty assignee as "me".
  if (pick === 'none') return { ok: false, message: 'Pick a staff member.' };
  const assignee = pick === 'me' || pick === '' ? me.id : pick;
  if (!isUuid(assignee)) return { ok: false, message: 'That staff member id looks wrong.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('assign_support_ticket' as never, { p_ticket: id, p_assignee: assignee } as never);
  if (error) return { ok: false, message: friendly(error.message) };
  const logged = await auditEvent('support.assign', id, assignee ? (assignee === me.id ? 'Took a help request' : 'Assigned a help request') : 'Unassigned a help request');
  revalidatePath(`/support/${id}`);
  revalidatePath('/support');
  return { ok: true, message: `${assignee ? (assignee === me.id ? 'It is yours now.' : 'Assigned.') : 'Unassigned.'}${logged ? '' : NOT_LOGGED}` };
}

export async function setTicketPriority(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = String(form.get('ticketId') ?? '');
  const priority = String(form.get('priority') ?? '');
  if (!isUuid(id)) return { ok: false, message: 'That conversation id looks wrong.' };
  if (priority !== 'normal' && priority !== 'high' && priority !== 'urgent') return { ok: false, message: 'Pick normal, high or urgent.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_support_priority' as never, { p_ticket: id, p_priority: priority } as never);
  if (error) return { ok: false, message: friendly(error.message) };
  const logged = await auditEvent('support.priority', id, `Set a help request to ${priority}`);
  revalidatePath(`/support/${id}`);
  revalidatePath('/support');
  return { ok: true, message: `Priority is ${priority}.${logged ? '' : NOT_LOGGED}` };
}

/** An internal note: only staff see it and the person gets no notification (Piece S: add_support_note). */
export async function addTicketNote(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = String(form.get('ticketId') ?? '');
  const body = String(form.get('body') ?? '').trim();
  if (!isUuid(id)) return { ok: false, message: 'That conversation id looks wrong.' };
  if (!body) return { ok: false, message: 'Write the note first.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('add_support_note' as never, { p_ticket: id, p_body: body.slice(0, 4000) } as never);
  if (error) return { ok: false, message: friendly(error.message) };
  const logged = await auditEvent('support.note', id, 'Added an internal note to a help request');
  revalidatePath(`/support/${id}`);
  return { ok: true, message: `Note saved. Only staff see it.${logged ? '' : NOT_LOGGED}` };
}

/**
 * The settings an admin may change from the panel, with the range each one must
 * stay in. Deliberately NOT here:
 *  - worker_commission_pct: changing it moves money on jobs that are already
 *    approved. Change it in a migration, when nothing is waiting to be released.
 *  - dev_otp_for_all: a sign-in switch for every account; too dangerous for one click.
 */
const EDITABLE: Record<string, { kind: 'percent' | 'days' | 'count' | 'bool' | 'rupee_list' | 'day_list' | 'rupees'; min?: number; max?: number }> = {
  poster_service_fee_pct: { kind: 'percent', min: 0, max: 20 },
  post_start_cancel_penalty_pct: { kind: 'percent', min: 0, max: 50 },
  review_window_days: { kind: 'days', min: 1, max: 30 },
  max_video_seconds: { kind: 'count', min: 5, max: 600 },
  // Real sign-in SMS per day (migration 132 in the app repo). Low enough to cap a bot's cost, high enough not to block a busy day.
  sms_daily_cap: { kind: 'count', min: 20, max: 20000 },
  // What PromoteScreen offers and start_promotion accepts (migration 114). Budgets are typed in rupees and stored in paise.
  promotion_daily_budgets_minor: { kind: 'rupee_list', min: 10, max: 5000 },
  promotion_durations_days: { kind: 'day_list', min: 1, max: 30 },
  // Limits for new accounts (migration 133 in the app repo). Typed in rupees, stored in paise.
  new_account_max_task_minor: { kind: 'rupees', min: 500, max: 100000 },
  new_account_days: { kind: 'days', min: 1, max: 365 },
  new_account_tasks: { kind: 'count', min: 0, max: 50 },
};

export async function updateSetting(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('admin');
  if (denied) return { ok: false, message: denied };
  // Money needs an authenticator code on top of sign-in (lib/mfa.ts).
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const key = String(form.get('key') ?? '');
  const raw = String(form.get('value') ?? '').trim().replace('%', '');
  const rule = EDITABLE[key];
  if (!rule) return { ok: false, message: 'That setting can’t be changed from the panel.' };

  let value: number | boolean | number[];
  if (rule.kind === 'rupee_list' || rule.kind === 'day_list') {
    const list = parseTierList(raw, rule.min ?? 1, rule.max ?? 1000);
    if (typeof list === 'string') return { ok: false, message: list };
    value = rule.kind === 'rupee_list' ? list.map((r) => r * 100) : list;
  } else if (rule.kind === 'bool') {
    const v = raw.toLowerCase();
    if (!['on', 'off', 'true', 'false', 'yes', 'no'].includes(v)) return { ok: false, message: 'Type On or Off.' };
    value = v === 'on' || v === 'true' || v === 'yes';
  } else {
    const parsed = parseNumberInput(raw);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    const n = parsed.n;
    if (rule.min !== undefined && n < rule.min) return { ok: false, message: `It can’t be below ${rule.min}.` };
    if (rule.max !== undefined && n > rule.max) return { ok: false, message: `It can’t be above ${rule.max}.` };
    if (rule.kind !== 'percent' && !Number.isInteger(n)) return { ok: false, message: 'Use a whole number.' };
    value = rule.kind === 'percent' ? Math.round(n * 100) / 10000 : rule.kind === 'rupees' ? n * 100 : n; // 10 (%) -> 0.1; Rs 5000 -> 500000 paise, as the database stores them
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('settings')
    .update({ value, updated_at: new Date().toISOString() })
    .eq('key', key)
    .select('key');
  if (error) return { ok: false, message: friendly(error.message) };
  // RLS turns a refused update into "0 rows" rather than an error; don't report that as saved.
  if (!data || (data as unknown[]).length === 0) return { ok: false, message: 'Nothing was saved: the database didn’t let this account change settings.' };
  revalidatePath('/settings');
  revalidatePath('/money');
  revalidatePath('/');
  return { ok: true, message: 'Saved. It applies from now on.' };
}
