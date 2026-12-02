'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, isUuid, getRazorpayXState } from './data';
import { moneyMfaGate } from './mfa';
import { createClient } from './supabase/server';
import { staffGate } from './staff';
import { parseTierList } from './tiers';
import { checkReference } from './utr';
import { parseNumberInput } from './setting-input';
import type { ActionResult } from '@/components/ConfirmAction';

/**
 * The payout service failed: log the full error on the server and show staff
 * a short reference instead of the raw error text (audit 2.20, Low).
 */
function payoutServiceError(error: unknown): string {
  const ref = Math.random().toString(36).slice(2, 10);
  console.error(`[payout-service ${ref}]`, error);
  return `Could not reach the payout service. Try again shortly (reference ${ref}).`;
}

/**
 * The only two places the panel moves money. Both go through the database's
 * own admin functions (which check private.is_admin() again and lock the row),
 * never through direct table writes, so a wallet is refunded or credited by the
 * same code path the scripts use.
 */

function friendly(message: string): string {
  if (/authenticator code/i.test(message)) return 'Enter your authenticator code on the Security page first, then try again.';
  if (/already (paid|failed|cancelled)/i.test(message)) return 'Someone already settled this one. Refresh to see where it stands.';
  if (/no longer exists/i.test(message)) return 'That no longer exists. Refresh the page.';
  if (/admins only/i.test(message)) return 'Only admins can do this. Sign in again with an admin account.';
  if (/only RazorpayX can settle/i.test(message)) {
    return 'RazorpayX already has this withdrawal, so only RazorpayX can settle it. Press “Check with RazorpayX” to get its latest status.';
  }
  if (/invalid input value for enum (assignment_status|cancelled_by|cancel_reason)|null value in column "phase"/i.test(message)) {
    return "The database's dispute function has a bug, so nothing was changed. Apply migration 066 (included with this update), then decide again.";
  }
  return `The database said: ${message}`;
}

export async function markPayout(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  // Money needs an authenticator code on top of sign-in (lib/mfa.ts).
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const id = String(form.get('id') ?? '');
  const status = String(form.get('status') ?? '');
  const name = String(form.get('name') ?? 'the worker').slice(0, 80);
  const amount = String(form.get('amount') ?? '').slice(0, 30);
  const typed = String(form.get('note') ?? '').trim().slice(0, 160);
  // How it was sent, kept with the bank reference so the Settled list says "UPI · 6241…".
  const CHANNEL: Record<string, string> = { upi: 'UPI', bank: 'Bank transfer', other: 'Other' };
  const channel = CHANNEL[String(form.get('channel') ?? '')];
  const note = status === 'paid' && channel && typed ? `${channel} · ${typed}` : typed;

  if (!isUuid(id)) return { ok: false, message: 'That payout id looks wrong. Refresh the page.' };
  if (status !== 'processing' && status !== 'paid' && status !== 'failed') return { ok: false, message: 'Unknown action.' };
  if (status === 'paid' && !typed) return { ok: false, message: 'Type the UPI or bank reference (UTR) so this transfer can be traced later.' };
  if (status === 'paid') {
    const rawChannel = String(form.get('channel') ?? '');
    const checked = checkReference(rawChannel === 'upi' || rawChannel === 'bank' ? rawChannel : 'other', typed);
    if (!checked.ok) return { ok: false, message: checked.message };
  }
  if (status === 'failed' && !typed) return { ok: false, message: "Say why it didn't go through, so the worker can be told." };

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_mark_payout', {
    p_payout_id: id,
    p_status: status,
    ...(note ? { p_note: note } : {}),
  });
  if (error) return { ok: false, message: friendly(error.message) };

  revalidatePath('/payouts', 'layout');
  revalidatePath('/');
  revalidatePath('/money');
  const msg =
    status === 'paid'
      ? `Recorded: ${amount} sent to ${name}${channel ? ` by ${channel.toLowerCase()}` : ''}.`
      : status === 'failed'
        ? `${amount} is back in ${name}'s TaskDrop wallet. They can withdraw it again.`
        : `Marked as being sent. ${name} can no longer cancel it.`;
  return { ok: true, message: msg };
}

/** The Payouts page's switch: pay withdrawals by hand, or let RazorpayX send them. */
export async function setPayoutMethod(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('admin');
  if (denied) return { ok: false, message: denied };
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const method = String(form.get('method') ?? '');
  if (method !== 'manual' && method !== 'razorpayx') return { ok: false, message: 'Unknown payout method.' };

  if (method === 'razorpayx') {
    const rx = await getRazorpayXState();
    if (!rx.configured) {
      return { ok: false, message: 'RazorpayX is not set up yet. Add RAZORPAYX_ACCOUNT_NUMBER, the API keys and the webhook secret in Supabase first.' };
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_set_payout_method' as never, { p_method: method } as never);
  if (error) {
    if (/could not find the function|does not exist/i.test(error.message)) {
      return { ok: false, message: 'Apply migration 086 (payout method) to the database first, then try again.' };
    }
    return { ok: false, message: friendly(error.message) };
  }

  revalidatePath('/payouts', 'layout');
  revalidatePath('/');
  return {
    ok: true,
    message:
      method === 'razorpayx'
        ? 'RazorpayX now sends every new withdrawal. Withdrawals still waiting were handed to RazorpayX too.'
        : 'Withdrawals are now paid by hand. New requests wait here for you.',
  };
}

type Outcome = { id: string; status: string; providerStatus?: string | null; note?: string | null; retryLater?: boolean };

/**
 * "Check with RazorpayX": send every withdrawal that has not reached
 * RazorpayX yet (same idempotency key as before, so nothing goes twice), and
 * ask RazorpayX about the ones it has gone quiet on. The razorpayx-payouts
 * function checks admin again.
 */
export async function checkWithRazorpayX(_prev: ActionResult, _form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  // Money needs an authenticator code on top of sign-in (lib/mfa.ts).
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke('razorpayx-payouts', { body: { action: 'check-all' } });
  if (error) return { ok: false, message: payoutServiceError(error) };
  if (data?.configured === false) {
    return { ok: false, message: 'RazorpayX is not set up yet. Add RAZORPAYX_ACCOUNT_NUMBER, the API keys and the webhook secret first.' };
  }
  const rows = (data?.payouts ?? []) as Outcome[];
  revalidatePath('/payouts', 'layout');
  revalidatePath('/money');
  if (!rows.length) return { ok: true, message: 'Nothing is waiting: every withdrawal is settled.' };
  const paid = rows.filter((r) => r.status === 'paid').length;
  const back = rows.filter((r) => r.status === 'failed').length;
  const retry = rows.filter((r) => r.retryLater).length;
  const moving = rows.length - paid - back - retry;
  const parts = [
    paid ? `${paid} paid` : '',
    moving ? `${moving} on the way` : '',
    back ? `${back} came back to the worker’s earnings` : '',
    retry ? `${retry} got no answer from RazorpayX and will be tried again` : '',
  ].filter(Boolean);
  return { ok: retry === 0, message: `Checked ${rows.length}: ${parts.join(', ')}.` };
}

/**
 * Give a stuck withdrawal back to the worker. The function does it only if
 * RazorpayX confirms it has no payout for it; otherwise it records RazorpayX's
 * real status instead, so the worker can never be paid twice.
 */
export async function giveBackPayout(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('money');
  if (denied) return { ok: false, message: denied };
  // Money needs an authenticator code on top of sign-in (lib/mfa.ts).
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const id = String(form.get('id') ?? '');
  const name = String(form.get('name') ?? 'the worker').slice(0, 80);
  const amount = String(form.get('amount') ?? '').slice(0, 30);
  if (!isUuid(id)) return { ok: false, message: 'That payout id looks wrong. Refresh the page.' };

  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke('razorpayx-payouts', { body: { action: 'give-back', payoutId: id } });
  if (error) return { ok: false, message: payoutServiceError(error) };
  if (data?.configured === false) return { ok: false, message: 'RazorpayX is not set up yet, so it cannot be asked about this withdrawal.' };
  const out = (data ?? {}) as Outcome;
  revalidatePath('/payouts', 'layout');
  revalidatePath('/money');
  if (out.status === 'failed') return { ok: true, message: `${amount} is back in ${name}’s earnings. RazorpayX confirmed it never sent it.` };
  if (out.status === 'paid') return { ok: false, message: `RazorpayX already paid this one, so it was recorded as paid instead.` };
  if (out.retryLater) return { ok: false, message: `Nothing was changed. ${out.note ?? 'RazorpayX didn’t answer; try again shortly.'}` };
  return { ok: false, message: out.note ?? 'RazorpayX has this withdrawal, so its own status was recorded instead.' };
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

  revalidatePath('/disputes');
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath('/');
  return {
    ok: true,
    message:
      outcome === 'worker'
        ? 'Decided for the worker. Their share is in their earnings and the job is finished.'
        : 'Decided for the poster. Everything they paid, service fee included, is back in their TaskDrop wallet. (An older job paid by card instead shows up in Refunds.)',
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
    message: 'The job is cancelled and the poster is told. If it was paid from their TaskDrop wallet the money is already back there. A job paid by card is refunded from the Refunds page.',
  };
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
    return { ok: true, message: 'The promotion is stopped. It had used all of its budget (or was never paid), so nothing is owed back.' };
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
 *  - worker_commission_pct: the database re-reads it when clearing earnings
 *    settle, so changing it moves money on jobs that are already approved.
 *    Change it in a migration, when nothing is clearing.
 *  - dev_otp_for_all: a sign-in switch for every account; too dangerous for one click.
 */
const EDITABLE: Record<string, { kind: 'percent' | 'days' | 'count' | 'bool' | 'rupee_list' | 'day_list' | 'rupees'; min?: number; max?: number }> = {
  poster_service_fee_pct: { kind: 'percent', min: 0, max: 20 },
  post_start_cancel_penalty_pct: { kind: 'percent', min: 0, max: 50 },
  review_window_days: { kind: 'days', min: 1, max: 30 },
  clearing_period_days: { kind: 'days', min: 0, max: 30 },
  max_video_seconds: { kind: 'count', min: 5, max: 600 },
  // Real sign-in SMS per day (migration 132 in the app repo). Low enough to cap a bot's cost, high enough not to block a busy day.
  sms_daily_cap: { kind: 'count', min: 20, max: 20000 },
  // What PromoteScreen offers and start_promotion accepts (migration 114). Budgets are typed in rupees and stored in paise.
  promotion_daily_budgets_minor: { kind: 'rupee_list', min: 10, max: 5000 },
  promotion_durations_days: { kind: 'day_list', min: 1, max: 30 },
  // Limits for new accounts (migration 133 in the app repo). Typed in rupees, stored in paise.
  new_account_max_task_minor: { kind: 'rupees', min: 500, max: 100000 },
  new_account_max_withdraw_day_minor: { kind: 'rupees', min: 500, max: 100000 },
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
