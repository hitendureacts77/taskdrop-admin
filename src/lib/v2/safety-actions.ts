'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActionResult } from '@/components/ConfirmAction';
import { scopeAlerts } from '../alerts';
import { bulkIds } from '../bulk';
import { recordCounter, rejectNotice, takeDown } from '../copyright-actions';
import { isUuid, requireAdmin } from '../data';
import { chunk } from '../data/paging';
import { resolveReport } from '../growth-actions';
import { roleLabel, staffCanMarkAlerts, staffCanSee } from '../staff-roles';
import { staffGate } from '../staff';
import { createClient } from '../supabase/server';
import { getHideTestData } from '../v2-gate-server';

/**
 * Admin v2 (WP5) writes for Help & safety. The v2 confirm box sends its text
 * box as `reason`; today's report and copyright actions read `note`. These
 * wrappers check the caller first, copy `reason` into `note`, and hand over to
 * today's action, which checks the role again and writes the audit log through
 * its database function. Nothing here touches a table except the team alert
 * read time, which is the same update today's markAlertsRead makes.
 */

/** Alerts marked in one call, and the most an Undo will put back. */
const ALERTS_AT_ONCE = 100;
const UNDO_AT_MOST = 500;

async function peopleGuard(): Promise<string | null> {
  await requireAdmin();
  return staffGate('people');
}

function withNote(form: FormData): FormData {
  const out = new FormData();
  for (const [k, v] of form.entries()) if (k !== 'note') out.append(k, v);
  out.set('note', String(form.get('reason') ?? '').trim());
  return out;
}

/** Mark acted on / Dismiss a flagged item, with an optional note. */
export async function resolveReportV2(prev: ActionResult, form: FormData): Promise<ActionResult> {
  const denied = await peopleGuard();
  if (denied) return { ok: false, message: denied };
  return resolveReport(prev, withNote(form));
}

/** Copyright: take down the job's photo, close the post, or take down a profile photo (note optional). */
export async function takeDownV2(prev: ActionResult, form: FormData): Promise<ActionResult> {
  const denied = await peopleGuard();
  if (denied) return { ok: false, message: denied };
  return takeDown(prev, withNote(form));
}

/** Copyright: reject a notice (reason required). */
export async function rejectNoticeV2(prev: ActionResult, form: FormData): Promise<ActionResult> {
  const denied = await peopleGuard();
  if (denied) return { ok: false, message: denied };
  return rejectNotice(prev, withNote(form));
}

/** Copyright: record a counter-notice (note optional). */
export async function recordCounterV2(prev: ActionResult, form: FormData): Promise<ActionResult> {
  const denied = await peopleGuard();
  if (denied) return { ok: false, message: denied };
  return recordCounter(prev, withNote(form));
}

/**
 * Marks team alerts read: `ids` (one alert, or a grouped set, comma separated,
 * at most 100) or `ids=all`. "All" covers only what this person's list shows:
 * Sales never marks money alerts it cannot see, and "Hide test data" is
 * respected. Each person has their own read marks (migration 364), so Viewer may
 * mark their own (owner decision 6, plan 1.41). The result carries the ids it
 * changed, so Undo can mark exactly those unread again.
 */
export async function markAlertsReadV2(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  if (!staffCanMarkAlerts(me.staffRole)) {
    return { ok: false, message: `Your staff role (${roleLabel(me.staffRole)}) can’t do this. Ask a full admin.` };
  }
  const raw = String(form.get('ids') ?? '').trim();
  const all = raw === 'all';
  const ids = all ? [] : [...new Set(raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (!all && (ids.length === 0 || ids.length > ALERTS_AT_ONCE || !ids.every(isUuid))) return { ok: false, message: 'That alert id looks wrong. Refresh the page.' };

  const supabase = (await createClient()) as unknown as SupabaseClient;
  const scoped = scopeAlerts(supabase.from('admin_alerts').update({ read_at: new Date().toISOString() }, { count: 'exact' }), {
    seesMoney: staffCanSee(me.staffRole, 'money'),
    hideTest: all ? await getHideTestData() : false,
  }).is('read_at', null);
  const { data, error, count } = await (all ? scoped : scoped.in('id', ids)).select('id');
  if (error) return { ok: false, message: error.message.replace(/^(error:\s*)/i, '') };
  revalidatePath('/alerts');
  if (!count) return { ok: false, message: all ? 'There were no unread alerts you can see.' : 'Already read.' };
  const changed = ((data ?? []) as { id: string }[]).map((r) => r.id);
  // Undo is offered only when it can put every one of them back.
  const undo = changed.length === count && count <= UNDO_AT_MOST ? { ids: changed.join(',') } : undefined;
  return { ok: true, message: all ? `${count.toLocaleString('en-IN')} alert${count === 1 ? '' : 's'} marked as read for the whole team.` : count === 1 ? 'Marked as read.' : `${count} alerts marked as read.`, undo };
}

/** Undo for "mark read": the same alerts become unread again, for the whole team. */
export async function markAlertsUnreadV2(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  if (!staffCanMarkAlerts(me.staffRole)) {
    return { ok: false, message: `Your staff role (${roleLabel(me.staffRole)}) can’t do this. Ask a full admin.` };
  }
  const ids = bulkIds(form.get('ids'), UNDO_AT_MOST);
  if (typeof ids === 'string') return { ok: false, message: ids };
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const seesMoney = staffCanSee(me.staffRole, 'money');
  let back = 0;
  // In pieces, so the address never grows past what the database takes.
  for (const part of chunk(ids, ALERTS_AT_ONCE)) {
    const { error, count } = await scopeAlerts(supabase.from('admin_alerts').update({ read_at: null }, { count: 'exact' }), { seesMoney, hideTest: false }).in('id', part);
    if (error) return { ok: false, message: error.message.replace(/^(error:\s*)/i, '') };
    back += count ?? 0;
  }
  revalidatePath('/alerts');
  return back ? { ok: true, message: `${back} alert${back === 1 ? '' : 's'} unread again.` } : { ok: false, message: 'Nothing to undo.' };
}
