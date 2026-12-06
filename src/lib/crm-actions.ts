'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, isUuid } from './data';
import { createClient } from './supabase/server';
import { createClient as createServiceClient } from './supabase/service';
import { contactQuery } from './contact-query';
import { parseCriteria, type Criteria } from './crm';
import { staffGate } from './staff';
import { staffCanSee, type StaffRole } from './staff-roles';
import { withoutWallet } from './crm-calc';
import { actionLimit, broadcastDuplicate } from './action-guard';
import type { ActionResult } from '@/components/ConfirmAction';

/**
 * Every CRM write. Each one re-checks that the caller is an admin, then calls a
 * database function that checks again; nothing writes to a CRM table directly.
 */

function friendly(message: string): string {
  if (/admins only/i.test(message)) return 'Only admins can do this. Sign in again with an admin account.';
  return message.replace(/^(error:\s*)/i, '');
}

async function call(fn: string, args: Record<string, unknown>): Promise<{ error: string | null; data: unknown }> {
  const supabase = await createClient();
  // The CRM functions are newer than the generated types.
  const { data, error } = await (supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>)(fn, args);
  return { error: error ? friendly(error.message) : null, data };
}

/** Writes one audit line for a change that has no database audit trigger (S7-1). True when it was recorded. */
async function audit(action: string, target: string, detail: string): Promise<boolean> {
  const r = await call('admin_log_event', { p_action: action, p_target: target, p_detail: detail.slice(0, 480) });
  return !r.error;
}

const NOT_LOGGED = ' The change is saved, but writing it to the audit log failed.';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

// ----------------------------------------------------------------- notes --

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

// ------------------------------------------------------------------ tags --

/** A tag's name for the audit line; null when it cannot be read. */
async function tagLabel(tagId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => { maybeSingle: () => Promise<{ data: { name: string } | null }> } } } })
    .from('crm_tags')
    .select('name')
    .eq('id', tagId)
    .maybeSingle();
  return data?.name ?? null;
}

export async function assignTag(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const userId = str(form, 'userId');
  const name = str(form, 'name');
  if (!isUuid(userId)) return { ok: false, message: 'That person id looks wrong. Refresh the page.' };
  if (!name) return { ok: false, message: 'Type a tag name.' };
  const r = await call('crm_assign_tag', { p_user: userId, p_name: name.slice(0, 30) });
  if (r.error) return { ok: false, message: r.error };
  // crm_user_tags has no audit trigger, so the change is logged here (B108).
  const logged = await audit('crm.tag_add', userId, `Tag “${name.slice(0, 30)}”`);
  revalidatePath(`/users/${userId}`);
  revalidatePath('/users');
  revalidatePath('/crm');
  return { ok: true, message: `Tagged “${name}”.${logged ? '' : NOT_LOGGED}` };
}

export async function removeTag(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const userId = str(form, 'userId');
  const tagId = str(form, 'tagId');
  if (!isUuid(userId) || !isUuid(tagId)) return { ok: false, message: 'That id looks wrong. Refresh the page.' };
  const tagName = await tagLabel(tagId);
  const r = await call('crm_remove_tag', { p_user: userId, p_tag: tagId });
  if (r.error) return { ok: false, message: r.error };
  const logged = await audit('crm.tag_remove', userId, tagName ? `Tag “${tagName}”` : `Tag ${tagId}`);
  revalidatePath(`/users/${userId}`);
  revalidatePath('/users');
  revalidatePath('/crm');
  return { ok: true, message: logged ? 'Tag removed.' : `Tag removed.${NOT_LOGGED}` };
}

export async function deleteTag(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const tagId = str(form, 'tagId');
  if (!isUuid(tagId)) return { ok: false, message: 'That tag id looks wrong. Refresh the page.' };
  const tagName = await tagLabel(tagId);
  const r = await call('crm_delete_tag', { p_tag: tagId });
  if (r.error) return { ok: false, message: r.error };
  const logged = await audit('crm.tag_delete', tagId, tagName ? `Deleted the tag “${tagName}” from everyone` : 'Deleted a tag from everyone');
  revalidatePath('/crm');
  revalidatePath('/users');
  return { ok: true, message: logged ? 'Tag deleted from everyone.' : `Tag deleted from everyone.${NOT_LOGGED}` };
}

// ------------------------------------------------------------ suspension --

export async function suspendUser(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const slow = await actionLimit(me.id, 'suspend');
  if (slow) return { ok: false, message: slow };
  const userId = str(form, 'userId');
  const name = str(form, 'name').slice(0, 80) || 'They';
  const reason = str(form, 'reason');
  if (!isUuid(userId)) return { ok: false, message: 'That person id looks wrong. Refresh the page.' };
  if (!reason) return { ok: false, message: 'Say why, so the next admin knows.' };
  const r = await call('crm_suspend_user', { p_user: userId, p_reason: reason.slice(0, 500) });
  if (r.error) return { ok: false, message: r.error };
  revalidatePath(`/users/${userId}`);
  revalidatePath('/users');
  revalidatePath('/crm');
  return { ok: true, message: `${name} is suspended. They are signed out and cannot sign in or withdraw.` };
}

export async function unsuspendUser(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const slow = await actionLimit(me.id, 'suspend');
  if (slow) return { ok: false, message: slow };
  const userId = str(form, 'userId');
  const name = str(form, 'name').slice(0, 80) || 'They';
  const note = str(form, 'note');
  if (!isUuid(userId)) return { ok: false, message: 'That person id looks wrong. Refresh the page.' };
  const r = await call('crm_unsuspend_user', { p_user: userId, p_note: note ? note.slice(0, 500) : null });
  if (r.error) return { ok: false, message: r.error };
  revalidatePath(`/users/${userId}`);
  revalidatePath('/users');
  revalidatePath('/crm');
  return { ok: true, message: `${name} can sign in again, and has been told.` };
}

const FIXED: Record<string, string> = {
  account: 'Birth date saved. They can sign in now.',
  still_suspended: 'Birth date saved. They are still suspended for another reason.',
  next_sign_in:
    'Saved. There is no account yet: ask them to sign up with that number or email within 30 days. On a locked phone they tap “Support fixed my birth date”.',
};

/**
 * Correct a birth date that was typed wrong, for a person the age check locked out (user repo migration 335). With a
 * person's page: that account. From the People page: the number or email they sign in with, which never goes into a
 * web address or the audit line.
 */
export async function fixBirthDate(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const slow = await actionLimit(me.id, 'suspend');
  if (slow) return { ok: false, message: slow };
  const userId = str(form, 'userId');
  const birthDate = str(form, 'birthDate');
  const reason = str(form, 'reason');
  const contact = userId ? null : contactQuery(str(form, 'contact'));
  if (userId && !isUuid(userId)) return { ok: false, message: 'That person id looks wrong. Refresh the page.' };
  if (!userId && !contact) return { ok: false, message: 'Type the whole phone number or the whole email address.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return { ok: false, message: 'Pick their real date of birth.' };
  if (!reason) return { ok: false, message: 'Say how you checked their age.' };
  const r = await call('admin_fix_birth_date', {
    p_birth_date: birthDate,
    p_reason: reason.slice(0, 400),
    p_user: userId || null,
    p_phone: contact?.kind === 'phone' ? contact.value : null,
    p_email: contact?.kind === 'email' ? contact.value : null,
  });
  if (r.error) return { ok: false, message: r.error };
  if (userId) revalidatePath(`/users/${userId}`);
  revalidatePath('/users');
  revalidatePath('/crm');
  return { ok: true, message: FIXED[String(r.data)] ?? 'Birth date saved.' };
}

// -------------------------------------------------------------- deletion --

/**
 * Deletes someone's account for them (migration 087: admin_delete_account).
 * The database empties the account and hands back the storage paths no kept
 * record needs; it cannot delete storage objects itself, so they go here with
 * the service role -- only paths inside that person's own folder.
 */
export async function deleteAccount(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const denied = await staffGate('admin');
  if (denied) return { ok: false, message: denied };
  const slow = await actionLimit(me.id, 'delete-account');
  if (slow) return { ok: false, message: slow };
  const userId = str(form, 'userId');
  const name = str(form, 'name').slice(0, 80) || 'Their';
  const reason = str(form, 'reason');
  if (!isUuid(userId)) return { ok: false, message: 'That person id looks wrong. Refresh the page.' };
  if (!reason) return { ok: false, message: 'Say why, so the next admin knows.' };
  const r = await call('admin_delete_account', { p_user: userId, p_reason: reason.slice(0, 500) });
  if (r.error) return { ok: false, message: r.error };

  const listed = (r.data as { files?: unknown } | null)?.files;
  const files = (Array.isArray(listed) ? listed : []).filter(
    (p): p is string => typeof p === 'string' && p.startsWith(`${userId}/`) && !p.includes('..'),
  );
  let leftBehind = 0;
  if (files.length) {
    try {
      const service = createServiceClient();
      for (let i = 0; i < files.length; i += 100) {
        const chunk = files.slice(i, i + 100);
        const { error } = await service.storage.from('task-media').remove(chunk);
        if (error) leftBehind += chunk.length;
      }
    } catch {
      leftBehind = files.length; // no SUPABASE_SERVICE_ROLE_KEY on this server
    }
  }

  revalidatePath(`/users/${userId}`);
  revalidatePath('/users');
  revalidatePath('/crm');
  const done = `${name}’s account is deleted. They are signed out everywhere and can’t sign in to it again.`;
  return leftBehind
    ? { ok: true, message: `${done} ${leftBehind} of their photos could not be removed: delete the folder ${userId}/ in Supabase Storage → task-media.` }
    : { ok: true, message: done };
}

// -------------------------------------------------------------- segments --

function criteriaFrom(form: FormData, role?: StaffRole): Criteria {
  const raw = str(form, 'query');
  const c = parseCriteria(Object.fromEntries(new URLSearchParams(raw)));
  // Sales is money-blind: a typed-in wallet filter is dropped on the server too (S7-26).
  return role && !staffCanSee(role, 'money') ? withoutWallet(c) : c;
}

export async function saveSegment(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const name = str(form, 'name');
  const criteria = criteriaFrom(form, me.staffRole);
  if (!name) return { ok: false, message: 'Give the segment a name.' };
  const r = await call('crm_save_segment', { p_name: name.slice(0, 60), p_criteria: criteria });
  if (r.error) return { ok: false, message: r.error };
  const logged = await audit('crm.segment_save', 'segment', `Saved the segment “${name.slice(0, 60)}”`);
  revalidatePath('/crm/segments');
  revalidatePath('/crm/messages');
  return { ok: true, message: `Saved as “${name}”. It updates itself as people change.${logged ? '' : NOT_LOGGED}` };
}

export async function deleteSegment(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = str(form, 'segmentId');
  if (!isUuid(id)) return { ok: false, message: 'That segment id looks wrong. Refresh the page.' };
  const r = await call('crm_delete_segment', { p_id: id });
  if (r.error) return { ok: false, message: r.error };
  const logged = await audit('crm.segment_delete', 'segment', 'Deleted a saved segment');
  revalidatePath('/crm/segments');
  revalidatePath('/crm/messages');
  return { ok: true, message: logged ? 'Segment deleted.' : `Segment deleted.${NOT_LOGGED}` };
}

// -------------------------------------------------------------- messages --

/**
 * One message to one person or to an audience. The audience is worked out here
 * from its key, never taken from the browser as a list of people.
 */
export async function sendBroadcast(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const title = str(form, 'title');
  const body = str(form, 'body');
  const audience = str(form, 'audience');
  const label = str(form, 'label').slice(0, 120);
  if (!title) return { ok: false, message: 'Write a title: it is the first line they see.' };
  if (title.length > 80) return { ok: false, message: 'Keep the title to 80 characters.' };
  if (!body) return { ok: false, message: 'Write the message.' };
  if (body.length > 500) return { ok: false, message: 'Keep the message to 500 characters.' };

  const args: Record<string, unknown> = { p_title: title, p_body: body, p_label: label || null };
  if (audience.startsWith('user:')) {
    const id = audience.slice(5);
    if (!isUuid(id)) return { ok: false, message: 'That person id looks wrong. Refresh the page.' };
    args.p_user = id;
  } else if (audience === 'all') {
    args.p_criteria = {};
  } else if (audience === 'workers') {
    args.p_criteria = { role: 'worker' };
  } else if (audience === 'posters') {
    args.p_criteria = { role: 'poster' };
  } else if (audience.startsWith('tag:')) {
    const id = audience.slice(4);
    if (!isUuid(id)) return { ok: false, message: 'That tag id looks wrong. Refresh the page.' };
    args.p_criteria = { tag_id: id };
  } else if (audience === 'filters') {
    args.p_criteria = criteriaFrom(form, me.staffRole);
  } else if (audience.startsWith('segment:')) {
    const id = audience.slice(8);
    if (!isUuid(id)) return { ok: false, message: 'That segment id looks wrong. Refresh the page.' };
    const supabase = await createClient();
    const { data } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => { maybeSingle: () => Promise<{ data: { criteria: Criteria } | null }> } } } })
      .from('crm_segments')
      .select('criteria')
      .eq('id', id)
      .maybeSingle();
    if (!data) return { ok: false, message: 'That segment no longer exists. Refresh the page.' };
    if (data.criteria?.min_wallet_minor && !staffCanSee(me.staffRole, 'money')) return { ok: false, message: 'That segment is not available to your staff role.' };
    args.p_criteria = data.criteria;
  } else {
    return { ok: false, message: 'Choose who this goes to.' };
  }

  // Limit first (it counts every try), then refuse a repeat of the same text to the same people (B123).
  const slow = await actionLimit(me.id, 'broadcast');
  if (slow) return { ok: false, message: slow };
  const target = { toUser: (args.p_user as string | undefined) ?? null, criteria: args.p_criteria ?? null };
  const repeat = await broadcastDuplicate(me.id, target, title, body);
  if (repeat) return { ok: false, message: repeat };

  const r = await call('crm_send_broadcast', args);
  if (r.error) return { ok: false, message: r.error };
  const n = Number(r.data);
  revalidatePath('/crm');
  revalidatePath('/crm/messages');
  if (args.p_user) revalidatePath(`/users/${args.p_user}`);
  return { ok: true, message: `Sent to ${n.toLocaleString('en-IN')} ${n === 1 ? 'person' : 'people'}. It is in their notifications, and phones with the app get a push.` };
}

// ---------------------------------------------------------------- owners --

/**
 * Hand customers to a member of staff, or take their owner off (empty owner).
 * The people come from checkboxes named "ids"; at most 500 at a time.
 */
export async function assignOwners(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const ids = [...new Set(form.getAll('ids').map((v) => String(v).trim()))].filter(isUuid);
  const owner = str(form, 'owner');
  if (!ids.length) return { ok: false, message: 'Tick at least one person first.' };
  if (ids.length > 500) return { ok: false, message: 'Choose at most 500 people at a time.' };
  if (owner && !isUuid(owner)) return { ok: false, message: 'That owner id looks wrong. Refresh the page.' };
  const r = await call('crm_assign_owner', { p_users: ids, p_owner: owner || null });
  if (r.error) return { ok: false, message: r.error };
  const n = Number(r.data) || ids.length;
  const people = `${n.toLocaleString('en-IN')} ${n === 1 ? 'person' : 'people'}`;
  revalidatePath('/crm');
  revalidatePath('/crm/segments');
  for (const id of ids.slice(0, 20)) revalidatePath(`/users/${id}`);
  return { ok: true, message: owner ? `Done: ${people} now looked after by the chosen member of staff.` : `Done: ${people} no longer have an owner.` };
}
