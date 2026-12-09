'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { scopeAlerts } from './alerts';
import { bulkIds } from './bulk';
import { isUuid, requireAdmin } from './data';
import { chunk } from './data/paging';
import { staffCanSee } from './staff-roles';
import { createClient } from './supabase/server';
import { getHideTestData } from './v2-gate-server';
import type { ActionResult } from '@/components/ConfirmAction';

/**
 * Team alerts: each staff member marks alerts read for themselves only (migration 364). The read marks live in
 * admin_alert_reads (one row per person per alert); the database lets a person add or remove only their own rows, so
 * nobody can clear someone else's list. Every role may do it, Viewer too: it changes nothing anyone else sees.
 */

const ALERTS_AT_ONCE = 100;
const UNDO_AT_MOST = 500;
const clean = (m: string) => m.replace(/^(error:\s*)/i, '');

/** Adds this person's read marks for the given alerts; returns the ids that were unread for them. */
async function markMine(db: SupabaseClient, ids: string[]): Promise<{ changed: string[]; error: string | null }> {
  if (ids.length === 0) return { changed: [], error: null };
  // Only the ones still unread for me, so the count and Undo are exact.
  const unread: string[] = [];
  for (const part of chunk(ids, ALERTS_AT_ONCE)) {
    const { data, error } = await db.from('admin_alerts_mine').select('id').is('read_at', null).in('id', part);
    if (error) return { changed: [], error: clean(error.message) };
    for (const r of (data ?? []) as { id: string }[]) unread.push(r.id);
  }
  for (const part of chunk(unread, ALERTS_AT_ONCE)) {
    const { error } = await db.from('admin_alert_reads').upsert(part.map((alert_id) => ({ alert_id })), { onConflict: 'alert_id,user_id', ignoreDuplicates: true });
    if (error) return { changed: [], error: clean(error.message) };
  }
  return { changed: unread, error: null };
}

/** Old look (v1): one alert or "all", for this person only. */
export async function markAlertsRead(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const id = String(form.get('alertId') ?? '').trim();
  if (id !== 'all' && !isUuid(id)) return { ok: false, message: 'That alert id looks wrong. Refresh the page.' };
  const db = (await createClient()) as unknown as SupabaseClient;
  let ids = [id];
  if (id === 'all') {
    const { data, error } = await scopeAlerts(db.from('admin_alerts_mine').select('id'), { seesMoney: staffCanSee(me.staffRole, 'money'), hideTest: false })
      .is('read_at', null)
      .limit(1000);
    if (error) return { ok: false, message: clean(error.message) };
    ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
  }
  const { changed, error } = await markMine(db, ids);
  if (error) return { ok: false, message: error };
  revalidatePath('/alerts');
  if (changed.length === 0) return { ok: false, message: id === 'all' ? 'You had no unread alerts.' : 'That alert was already read.' };
  return { ok: true, message: id === 'all' ? 'All your alerts are marked as read.' : 'Marked as read.' };
}

/**
 * New look (v2): `ids` (one alert, or a grouped set, comma separated, at most 100) or `ids=all`. "All" covers only
 * what this person's list shows (Sales never sees money alerts; "Hide test data" is respected). The result carries the
 * ids it changed, so Undo can make exactly those unread again.
 */
export async function markAlertsReadV2(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const raw = String(form.get('ids') ?? '').trim();
  const all = raw === 'all';
  let ids = all ? [] : [...new Set(raw.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))];
  if (!all && (ids.length === 0 || ids.length > ALERTS_AT_ONCE || !ids.every(isUuid))) return { ok: false, message: 'That alert id looks wrong. Refresh the page.' };
  const db = (await createClient()) as unknown as SupabaseClient;
  if (all) {
    const { data, error } = await scopeAlerts(db.from('admin_alerts_mine').select('id'), { seesMoney: staffCanSee(me.staffRole, 'money'), hideTest: await getHideTestData() })
      .is('read_at', null)
      .limit(1000);
    if (error) return { ok: false, message: clean(error.message) };
    ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
  }
  const { changed, error } = await markMine(db, ids);
  if (error) return { ok: false, message: error };
  revalidatePath('/alerts');
  const n = changed.length;
  if (!n) return { ok: false, message: all ? 'You had no unread alerts.' : 'Already read.' };
  const undo = n <= UNDO_AT_MOST ? { ids: changed.join(',') } : undefined;
  return { ok: true, message: all ? `${n.toLocaleString('en-IN')} alert${n === 1 ? '' : 's'} marked as read for you.` : n === 1 ? 'Marked as read.' : `${n} alerts marked as read.`, undo };
}

/** Undo for "mark read": the same alerts become unread again, for this person only. */
export async function markAlertsUnreadV2(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const ids = bulkIds(form.get('ids'), UNDO_AT_MOST);
  if (typeof ids === 'string') return { ok: false, message: ids };
  const db = (await createClient()) as unknown as SupabaseClient;
  let back = 0;
  for (const part of chunk(ids, ALERTS_AT_ONCE)) {
    // The row rule limits this to my own read marks.
    const { error, count } = await db.from('admin_alert_reads').delete({ count: 'exact' }).in('alert_id', part);
    if (error) return { ok: false, message: clean(error.message) };
    back += count ?? 0;
  }
  revalidatePath('/alerts');
  return back ? { ok: true, message: `${back} alert${back === 1 ? '' : 's'} unread again.` } : { ok: false, message: 'Nothing to undo.' };
}
