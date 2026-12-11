'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, isUuid } from '../data';
import { staffGate } from '../staff';
import { createClient } from '../supabase/server';
import type { ActionResult } from '@/components/ConfirmAction';
import { friendly } from './shared';
import { moneyMfaGate } from '../mfa';
import { moneyPlace } from '../money-calc';
import { getTaskHold } from '../data/tasks';

/**
 * Where this job's money is held (task_holds.provider), for the words after a decision. Null for an older job.
 * Read with the server key (getTaskHold): staff sessions cannot read task_holds under its table rules.
 */
async function holdProvider(taskId: string): Promise<string | null> {
  return (await getTaskHold(taskId))?.provider ?? null;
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
  const provider = await holdProvider(taskId);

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
    message: 'The job is cancelled and everyone on it is told. Anything the customer paid goes back to their card or UPI by itself (Money → Pay per task moves shows it). Only a task paid by card before pay per task needs Refunds.',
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
  const poster = String(form.get('poster') ?? 'the customer').slice(0, 80);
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
