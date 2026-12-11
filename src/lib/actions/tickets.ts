'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, isUuid } from '../data';
import { staffGate } from '../staff';
import { createClient } from '../supabase/server';
import type { ActionResult } from '@/components/ConfirmAction';
import { friendly } from './shared';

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
