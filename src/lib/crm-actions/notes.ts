'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, isUuid } from '../data';
import { staffGate } from '../staff';
import type { ActionResult } from '@/components/ConfirmAction';
import { call, audit, NOT_LOGGED, str } from './shared';

export async function addNote(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const userId = str(form, 'userId');
  const body = str(form, 'body');
  const due = str(form, 'followUp');
  if (!isUuid(userId)) return { ok: false, message: 'That person id looks wrong. Refresh the page.' };
  if (!body) return { ok: false, message: 'Write the note first.' };
  let followUp: string | null = null;
  if (due) {
    // A date picked in the admin's browser means that day, Indian time, at 9 in the morning.
    const d = new Date(`${due}T09:00:00+05:30`);
    if (Number.isNaN(d.getTime())) return { ok: false, message: 'That follow-up date is not valid.' };
    followUp = d.toISOString();
  }
  const r = await call('crm_add_note', { p_user: userId, p_body: body.slice(0, 4000), p_follow_up: followUp });
  if (r.error) return { ok: false, message: r.error };
  const logged = await audit('crm.note_add', userId, followUp ? 'Added a note with a follow-up' : 'Added a note');
  revalidatePath(`/users/${userId}`);
  revalidatePath('/crm');
  return { ok: true, message: (followUp ? 'Note saved, with a follow-up reminder.' : 'Note saved.') + (logged ? '' : NOT_LOGGED) };
}

export async function updateNote(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = str(form, 'noteId');
  const userId = str(form, 'userId');
  const what = str(form, 'what');
  if (!isUuid(id)) return { ok: false, message: 'That note id looks wrong. Refresh the page.' };
  const args: Record<string, unknown> = { p_note: id };
  if (what === 'pin') args.p_pinned = true;
  else if (what === 'unpin') args.p_pinned = false;
  else if (what === 'done') args.p_done = true;
  else if (what === 'reopen') args.p_done = false;
  else return { ok: false, message: 'Unknown action.' };
  const r = await call('crm_update_note', args);
  if (r.error) return { ok: false, message: r.error };
  const logged = await audit('crm.note_update', isUuid(userId) ? userId : id, `Note ${what === 'pin' ? 'pinned' : what === 'unpin' ? 'unpinned' : what === 'done' ? 'marked done' : 'reopened'}`);
  if (isUuid(userId)) revalidatePath(`/users/${userId}`);
  revalidatePath('/crm');
  return { ok: true, message: logged ? 'Updated.' : `Updated.${NOT_LOGGED}` };
}

export async function deleteNote(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = str(form, 'noteId');
  const userId = str(form, 'userId');
  if (!isUuid(id)) return { ok: false, message: 'That note id looks wrong. Refresh the page.' };
  const r = await call('crm_delete_note', { p_note: id });
  if (r.error) return { ok: false, message: r.error };
  const logged = await audit('crm.note_delete', isUuid(userId) ? userId : id, 'Deleted a note');
  if (isUuid(userId)) revalidatePath(`/users/${userId}`);
  revalidatePath('/crm');
  return { ok: true, message: logged ? 'Note deleted.' : `Note deleted.${NOT_LOGGED}` };
}
