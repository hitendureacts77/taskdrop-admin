'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActionResult } from '@/components/ConfirmAction';
import { isUuid, requireAdmin } from '../data';
import { staffGate } from '../staff';
import { createClient } from '../supabase/server';

/**
 * Saved replies for help requests (E7). Both writes go through database functions (migration 270) that check the
 * people area again and record the change in the audit log. The table has no direct write rights.
 */

async function call(fn: string, args: Record<string, unknown>): Promise<string | null> {
  const db = (await createClient()) as unknown as SupabaseClient;
  const { error } = await db.rpc(fn, args);
  if (!error) return null;
  if (/could not find the function|schema cache|does not exist\b.*function|PGRST202/i.test(`${error.code ?? ''} ${error.message}`)) return 'This needs a database update that has not been applied yet.';
  return error.message.replace(/^(error:\s*)/i, '');
}

function revalidate() {
  revalidatePath('/settings/replies');
  revalidatePath('/support', 'layout');
}

export async function saveSavedReply(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = String(form.get('replyId') ?? '').trim();
  const title = String(form.get('title') ?? '').trim();
  const body = String(form.get('body') ?? '').trim();
  if (id && !isUuid(id)) return { ok: false, message: 'That saved reply id looks wrong. Refresh the page.' };
  if (!title || title.length > 80) return { ok: false, message: 'Give the reply a title of 1 to 80 characters.' };
  if (!body || body.length > 4000) return { ok: false, message: 'Write the reply text (up to 4,000 characters).' };
  const err = await call('admin_save_support_reply', { p_id: id || null, p_title: title, p_body: body });
  if (err) return { ok: false, message: err };
  revalidate();
  return { ok: true, message: id ? 'Saved reply changed.' : 'Saved reply added.' };
}

export async function deleteSavedReply(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const id = String(form.get('replyId') ?? '').trim();
  if (!isUuid(id)) return { ok: false, message: 'That saved reply id looks wrong. Refresh the page.' };
  const err = await call('admin_delete_support_reply', { p_id: id });
  if (err) return { ok: false, message: err };
  revalidate();
  return { ok: true, message: 'Saved reply removed.' };
}
