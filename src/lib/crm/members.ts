import 'server-only';
import { namesFor } from '../data';
import { applyOwnerFilter, getOwnerMap, type OwnerRef } from '../crm-owners';
import { withoutDeleted, type OwnerFilter } from '../crm-calc';
import { readAll } from '../data/paging';
import { isTestUserId } from '../test-data';
import { db } from './db';
import type { Criteria } from './criteria';
import { getTagsFor, getSuspendedAmong } from './tags';
import type { Tag } from './tags';

export type MemberRow = {
  id: string;
  name: string;
  isWorker: boolean;
  place: string | null;
  joinedAt: string;
  lastSeenAt: string | null;
  tags: Tag[];
  suspended: boolean;
  owner: OwnerRef | null;
};

/** Deleted accounts (a small set). The People list leaves them out, so audiences and counts must too (A1-1). */
export async function deletedIds(): Promise<Set<string>> {
  const supabase = await db();
  const rows = await readAll<{ id: string }>((from, to) => supabase.from('profiles').select('id').not('deleted_at', 'is', null).order('id').range(from, to), 'Could not read deleted accounts');
  return new Set(rows.map((r) => r.id));
}

export async function matchingIds(c: Criteria): Promise<string[]> {
  const supabase = await db();
  // Paged: one request would stop silently at 1,000 people, so the "send to N" count would not match what is sent (B122).
  const rows = await readAll<{ user_id: string }>((from, to) => supabase.rpc('crm_segment_users', { p_criteria: c }).order('user_id').range(from, to), 'Could not work out who matches');
  return withoutDeleted(rows.map((r) => r.user_id), await deletedIds());
}

export async function countMatching(c: Criteria, opts?: { hideTest?: boolean }): Promise<number> {
  const ids = await matchingIds(c);
  return opts?.hideTest ? ids.filter((id) => !isTestUserId(id)).length : ids.length;
}

export async function memberRows(ids: string[]): Promise<MemberRow[]> {
  if (!ids.length) return [];
  const supabase = await db();
  const [profiles, tags, susp, owners] = await Promise.all([
    supabase.from('profiles').select('id, display_name, loc_label, created_at, last_seen_at, worker_onboarded_at').in('id', ids),
    getTagsFor(ids),
    getSuspendedAmong(ids),
    getOwnerMap(ids),
  ]);
  // A failed read must not quietly drop people from a list or an export (B125).
  if (profiles.error) throw new Error(`Could not read people: ${profiles.error.message}`);
  const rows = ((profiles.data ?? []) as { id: string; display_name: string; loc_label: string | null; created_at: string; last_seen_at: string | null; worker_onboarded_at: string | null }[]).map((p) => ({
    id: p.id,
    name: p.display_name,
    isWorker: Boolean(p.worker_onboarded_at),
    place: p.loc_label,
    joinedAt: p.created_at,
    lastSeenAt: p.last_seen_at,
    tags: tags.get(p.id) ?? [],
    suspended: susp.has(p.id),
    owner: owners.get(p.id) ?? null,
  }));
  return rows.sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
}

export async function getMembers(c: Criteria, page: number, pageSize = 30, owner?: { filter: OwnerFilter; me: string }, opts?: { hideTest?: boolean }): Promise<{ rows: MemberRow[]; total: number }> {
  const matched = await matchingIds(c);
  // v2 "Hide test data": test accounts leave the list and the total together.
  const all = opts?.hideTest ? matched.filter((id) => !isTestUserId(id)) : matched;
  const ids = owner ? await applyOwnerFilter(all, owner.filter, owner.me) : all;
  const names = await namesFor(ids);
  const sorted = [...ids].sort((a, b) => (names.get(a) ?? '').localeCompare(names.get(b) ?? ''));
  return { total: ids.length, rows: await memberRows(sorted.slice(page * pageSize, (page + 1) * pageSize)) };
}

/** Saved before the wallet was removed (plan 1.40 C), with a wallet condition the app no longer knows. */
