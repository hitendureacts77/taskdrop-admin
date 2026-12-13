'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, isUuid } from '../data';
import { createClient as createServiceClient } from '../supabase/service';
import { contactQuery } from '../contact-query';
import { staffGate } from '../staff';
import { actionLimit } from '../action-guard';
import type { ActionResult } from '@/components/ConfirmAction';
import { call, str } from './shared';
import { isAgeLock } from '../age-lock';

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
  return { ok: true, message: `${name} is suspended. They are signed out and cannot sign in.` };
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
  // An age lock is the legal 18+ check: only Admin and Support lift it, through "Fix a wrong birth date" (2.25 F4).
  // The database refuses it too (user repo migration 402).
  if (me.staffRole !== 'admin' && me.staffRole !== 'support') {
    const { data: open } = await createServiceClient()
      .from('user_suspensions')
      .select('reason')
      .eq('user_id', userId)
      .is('lifted_at', null)
      .maybeSingle();
    if (isAgeLock((open as { reason?: string } | null)?.reason)) {
      return { ok: false, message: 'This is an age lock. Only Admin and Support can lift it, with Fix a wrong birth date.' };
    }
  }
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
  // The 18+ check is a legal control: only Admin and Support may lift it (the database checks the same, migration 350).
  if (me.staffRole !== 'admin' && me.staffRole !== 'support') return { ok: false, message: 'Only Admin and Support can fix a birth date. Ask one of them.' };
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
