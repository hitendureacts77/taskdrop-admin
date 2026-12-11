'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, isUuid } from '../data';
import { createClient } from '../supabase/server';
import { isOldWalletSegment, parseCriteria, type Criteria } from '../crm';
import { staffGate } from '../staff';
import { actionLimit, broadcastDuplicate } from '../action-guard';
import type { ActionResult } from '@/components/ConfirmAction';
import { call, audit, NOT_LOGGED, str } from './shared';

function criteriaFrom(form: FormData): Criteria {
  const raw = str(form, 'query');
  return parseCriteria(Object.fromEntries(new URLSearchParams(raw)));
}

export async function saveSegment(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('people');
  if (denied) return { ok: false, message: denied };
  const name = str(form, 'name');
  const criteria = criteriaFrom(form);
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
    args.p_criteria = criteriaFrom(form);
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
    if (isOldWalletSegment(data.criteria)) return { ok: false, message: 'That segment used the old wallet filter and no longer works. Make a new one.' };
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
