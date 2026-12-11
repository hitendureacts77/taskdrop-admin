import 'server-only';
import { namesFor } from '../data';
import { isTestUserId, notTestIdFilter } from '../test-data';
import { db } from './db';
import { describeCriteria } from './criteria';
import type { Criteria } from './criteria';
import { getTags } from './tags';
import type { Tag, TagWithCount } from './tags';
import { countMatching } from './members';

export const isOldWalletSegment = (c: unknown) => Boolean(c && typeof c === 'object' && 'min_wallet_minor' in c);

export type Segment = { id: string; name: string; criteria: Criteria; description: string; people: number; createdAt: string };

export async function getSegments(tags: Tag[], opts?: { hideTest?: boolean }): Promise<Segment[]> {
  const supabase = await db();
  const { data, error } = await supabase.from('crm_segments').select('id, name, criteria, created_at').order('created_at', { ascending: false });
  if (error) throw new Error(`Could not read segments: ${error.message}`);
  // A segment saved with the old wallet filter is left out: without that filter it would open as a wider list of people.
  const rows = ((data ?? []) as { id: string; name: string; criteria: Criteria; created_at: string }[]).filter((r) => !isOldWalletSegment(r.criteria));
  return Promise.all(
    rows.map(async (r) => ({ id: r.id, name: r.name, criteria: r.criteria, description: describeCriteria(r.criteria, tags), people: await countMatching(r.criteria, opts).catch(() => 0), createdAt: r.created_at })),
  );
}


export type FollowUp = { id: string; userId: string; person: string; body: string; dueAt: string; overdue: boolean };

export async function getFollowUps(limit = 50): Promise<FollowUp[]> {
  const supabase = await db();
  const { data } = await supabase.from('crm_notes').select('id, user_id, body, follow_up_at').not('follow_up_at', 'is', null).is('done_at', null).order('follow_up_at', { ascending: true }).limit(limit);
  const rows = (data ?? []) as { id: string; user_id: string; body: string; follow_up_at: string }[];
  const names = await namesFor(rows.map((r) => r.user_id));
  const now = Date.now();
  return rows.map((r) => ({ id: r.id, userId: r.user_id, person: names.get(r.user_id) ?? 'Someone', body: r.body, dueAt: r.follow_up_at, overdue: new Date(r.follow_up_at).getTime() <= now }));
}

export type Broadcast = { id: string; title: string; body: string; audience: string; recipients: number; at: string; by: string; toUser: string | null };

/** A message sent by an end-to-end test, or to one test account (v2 "Hide test data"). */
export const isTestBroadcast = (b: Pick<Broadcast, 'title' | 'toUser'>) => /^\s*\[e2e\]/i.test(b.title) || isTestUserId(b.toUser);

export async function getBroadcasts(limit = 30): Promise<Broadcast[]> {
  const supabase = await db();
  const { data, error } = await supabase.from('crm_broadcasts').select('id, title, body, audience, recipients, sent_at, sent_by, to_user').order('sent_at', { ascending: false }).limit(limit);
  if (error) throw new Error(`Could not read messages: ${error.message}`);
  const rows = (data ?? []) as { id: string; title: string; body: string; audience: string; recipients: number; sent_at: string; sent_by: string | null; to_user: string | null }[];
  const names = await namesFor(rows.flatMap((r) => [r.sent_by ?? '', r.to_user ?? '']));
  return rows.map((r) => ({ id: r.id, title: r.title, body: r.body, audience: r.to_user ? `Just ${names.get(r.to_user) ?? 'one person'}` : r.audience, recipients: r.recipients, at: r.sent_at, by: r.sent_by ? names.get(r.sent_by) ?? 'An admin' : 'An admin', toUser: r.to_user }));
}

export type CrmOverview = {
  people: number;
  suspended: { id: string; name: string; reason: string; at: string }[];
  tags: TagWithCount[];
  followUps: FollowUp[];
  notes: { id: string; userId: string; person: string; body: string; at: string }[];
  broadcasts: Broadcast[];
  broadcastsTotal: number;
  notesTotal: number;
};

/**
 * `hideTest` (admin v2 "Hide test data") leaves test accounts and [e2e] messages out of every list and count here,
 * the same way; off (always, with the v2 gate off) the reads are exactly as before.
 */
export async function getCrmOverview(opts?: { hideTest?: boolean }): Promise<CrmOverview> {
  const supabase = await db();
  const hide = Boolean(opts?.hideTest);
  // Each query is built first and narrowed only when hiding test data.
  let peopleQ = supabase.from('profiles').select('id', { count: 'exact', head: true }).is('deleted_at', null);
  let suspQ = supabase.from('user_suspensions').select('user_id, reason, suspended_at').is('lifted_at', null);
  let notesQ = supabase.from('crm_notes').select('id, user_id, body, created_at');
  let notesCountQ = supabase.from('crm_notes').select('id', { count: 'exact', head: true });
  let bcountQ = supabase.from('crm_broadcasts').select('id', { count: 'exact', head: true });
  if (hide) {
    peopleQ = peopleQ.or(notTestIdFilter('id'));
    suspQ = suspQ.or(notTestIdFilter('user_id'));
    notesQ = notesQ.or(notTestIdFilter('user_id'));
    notesCountQ = notesCountQ.or(notTestIdFilter('user_id'));
    bcountQ = bcountQ.or(notTestIdFilter('to_user')).not('title', 'ilike', '[e2e]%');
  }
  const [people, susp, tags, followUps, notes, notesCount, broadcasts, bcount] = await Promise.all([
    peopleQ,
    suspQ.order('suspended_at', { ascending: false }).limit(20),
    getTags(hide ? { hideTest: true } : undefined),
    // Read a little more when hiding, so the list still fills after the test rows go.
    getFollowUps(hide ? 60 : 30).then((rows) => (hide ? rows.filter((f) => !isTestUserId(f.userId)).slice(0, 30) : rows)),
    notesQ.order('created_at', { ascending: false }).limit(6),
    notesCountQ,
    getBroadcasts(hide ? 15 : 5).then((rows) => (hide ? rows.filter((b) => !isTestBroadcast(b)).slice(0, 5) : rows)),
    bcountQ,
  ]);
  const suspRows = (susp.data ?? []) as { user_id: string; reason: string; suspended_at: string }[];
  const noteRows = (notes.data ?? []) as { id: string; user_id: string; body: string; created_at: string }[];
  const names = await namesFor([...suspRows.map((s) => s.user_id), ...noteRows.map((n) => n.user_id)]);
  return {
    people: people.count ?? 0,
    suspended: suspRows.map((s) => ({ id: s.user_id, name: names.get(s.user_id) ?? 'Someone', reason: s.reason, at: s.suspended_at })),
    tags,
    followUps,
    notes: noteRows.map((n) => ({ id: n.id, userId: n.user_id, person: names.get(n.user_id) ?? 'Someone', body: n.body, at: n.created_at })),
    broadcasts,
    broadcastsTotal: bcount.count ?? 0,
    notesTotal: notesCount.count ?? 0,
  };
}
