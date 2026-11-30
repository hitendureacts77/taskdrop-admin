'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActionResult } from '@/components/ConfirmAction';
import { actionLimit } from '../action-guard';
import { bulkIds, bulkMessage } from '../bulk';
import { requireAdmin } from '../data';
import { staffGate } from '../staff';
import { createClient } from '../supabase/server';

/**
 * Admin v2 bulk actions (E6): dismiss several reports, resolve several answered help requests, and put them back.
 * Nothing here moves money. Each row goes through the same database function as the one-at-a-time button (which
 * checks the staff role again), so each one is checked and recorded by itself. Bulk is refused while the database
 * lacks the matching "put back" function (migration 272): without it the action could not be undone.
 */

const NOBODY = '00000000-0000-0000-0000-000000000000';
const NEEDS_UPDATE = 'This needs a database update that has not been applied yet.';
const missing = (e: { code?: string; message: string }) => /could not find the function|schema cache|PGRST202/i.test(`${e.code ?? ''} ${e.message}`);
const words = (m: string) => m.replace(/^(error:\s*)/i, '');

async function start(form: FormData): Promise<{ db: SupabaseClient; ids: string[] } | { refused: string }> {
  const me = await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { refused: denied };
  const ids = bulkIds(form.get('ids'));
  if (typeof ids === 'string') return { refused: ids };
  const slow = await actionLimit(me.id, 'bulk');
  if (slow) return { refused: slow };
  return { db: (await createClient()) as unknown as SupabaseClient, ids };
}

/** Runs one database call per id, in order; keeps the ids that worked and the first reason one did not. */
async function each(ids: string[], run: (id: string) => PromiseLike<{ error: { message: string } | null }>): Promise<{ done: string[]; why: string | null }> {
  const done: string[] = [];
  let why: string | null = null;
  for (const id of ids) {
    const { error } = await run(id);
    if (error) why ??= words(error.message);
    else done.push(id);
  }
  return { done, why };
}

function answer(done: string[], asked: number, why: string | null, did: string): ActionResult {
  return { ok: done.length > 0, message: bulkMessage(done.length, asked, why, did), undo: done.length ? { ids: done.join(',') } : undefined };
}

export async function dismissReportsV2(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await start(form);
  if ('refused' in s) return { ok: false, message: s.refused };
  const probe = await s.db.rpc('admin_reopen_report', { p_report: NOBODY });
  if (probe.error && missing(probe.error)) return { ok: false, message: NEEDS_UPDATE };
  const note = String(form.get('reason') ?? '').trim().slice(0, 500) || null;
  const { done, why } = await each(s.ids, (id) => s.db.rpc('admin_resolve_report', { p_report: id, p_status: 'dismissed', p_note: note }));
  revalidatePath('/reports-queue');
  return answer(done, s.ids.length, why, 'dismissed');
}

export async function reopenReportsV2(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await start(form);
  if ('refused' in s) return { ok: false, message: s.refused };
  const { done, why } = await each(s.ids, (id) => s.db.rpc('admin_reopen_report', { p_report: id }));
  revalidatePath('/reports-queue');
  return { ok: done.length > 0, message: bulkMessage(done.length, s.ids.length, why, 'put back in Open') };
}

/**
 * Resolves answered help requests only: one still waiting for a reply is never closed in bulk. Each person gets the
 * usual "resolved" notification, which Undo does not take back.
 */
export async function resolveTicketsV2(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await start(form);
  if ('refused' in s) return { ok: false, message: s.refused };
  const probe = await s.db.rpc('admin_reopen_support_ticket', { p_ticket: NOBODY });
  if (probe.error && missing(probe.error)) return { ok: false, message: NEEDS_UPDATE };
  const { data, error } = await s.db.from('support_tickets').select('id').eq('status', 'answered').in('id', s.ids);
  if (error) return { ok: false, message: words(error.message) };
  const answered = new Set(((data ?? []) as { id: string }[]).map((r) => r.id));
  let unlogged = 0;
  const { done, why } = await each(
    s.ids.filter((id) => answered.has(id)),
    async (id) => {
      const r = await s.db.rpc('resolve_support_ticket', { p_ticket_id: id });
      if (!r.error) {
        const log = await s.db.rpc('admin_log_event', { p_action: 'support.resolve', p_target: id, p_detail: 'Marked a help request as resolved (several at once)' });
        if (log.error) unlogged += 1;
      }
      return r;
    },
  );
  revalidatePath('/support', 'layout');
  const skipped = s.ids.length - answered.size;
  const out = answer(done, s.ids.length, why ?? (skipped ? 'only answered requests can be resolved together' : null), 'marked as resolved')!;
  return unlogged ? { ...out, message: `${out.message} ${unlogged} could not be written to the audit log.` } : out;
}

export async function reopenTicketsV2(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const s = await start(form);
  if ('refused' in s) return { ok: false, message: s.refused };
  const { done, why } = await each(s.ids, (id) => s.db.rpc('admin_reopen_support_ticket', { p_ticket: id }));
  revalidatePath('/support', 'layout');
  return { ok: done.length > 0, message: bulkMessage(done.length, s.ids.length, why, 'put back') };
}
