'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, isUuid } from '../data';
import { createClient } from '../supabase/server';
import { staffGate } from '../staff';
import type { ActionResult } from '@/components/ConfirmAction';
import { call, audit, NOT_LOGGED, str } from './shared';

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
