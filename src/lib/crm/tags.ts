import 'server-only';
import { isUuid } from '../data';
import { readAll } from '../data/paging';
import { isTestUserId } from '../test-data';
import { db } from './db';
import { deletedIds } from './members';

export type Tag = { id: string; name: string; color: string };
export type TagWithCount = Tag & { people: number; /** v2 "Hide test data": everyone with it is a test account. */ testOnly?: boolean };

/** `hideTest` (admin v2 "Hide test data") leaves test accounts out of the counts; off, the counts are as before. */
export async function getTags(opts?: { hideTest?: boolean }): Promise<TagWithCount[]> {
  const supabase = await db();
  const [tags, links, deleted] = await Promise.all([
    supabase.from('crm_tags').select('id, name, color').order('name'),
    readAll<{ tag_id: string; user_id: string }>((from, to) => supabase.from('crm_user_tags').select('tag_id, user_id').order('tag_id').order('user_id').range(from, to), 'Could not count tags'),
    deletedIds(),
  ]);
  if (tags.error) throw new Error(`Could not read tags: ${tags.error.message}`);
  const counts = new Map<string, number>();
  const testCounts = new Map<string, number>();
  for (const l of links) {
    if (!deleted.has(l.user_id)) {
      if (opts?.hideTest && isTestUserId(l.user_id)) testCounts.set(l.tag_id, (testCounts.get(l.tag_id) ?? 0) + 1);
      else counts.set(l.tag_id, (counts.get(l.tag_id) ?? 0) + 1);
    }
  }
  return ((tags.data ?? []) as Tag[]).map((t) => {
    const people = counts.get(t.id) ?? 0;
    return opts?.hideTest ? { ...t, people, testOnly: people === 0 && (testCounts.get(t.id) ?? 0) > 0 } : { ...t, people };
  });
}

export async function getTagsFor(ids: string[]): Promise<Map<string, Tag[]>> {
  const out = new Map<string, Tag[]>();
  if (!ids.length) return out;
  const supabase = await db();
  const { data, error } = await supabase.from('crm_user_tags').select('user_id, crm_tags(id, name, color)').in('user_id', ids);
  if (error) throw new Error(`Could not read tags: ${error.message}`);
  for (const r of (data ?? []) as unknown as { user_id: string; crm_tags: Tag | Tag[] | null }[]) {
    const t = Array.isArray(r.crm_tags) ? r.crm_tags[0] : r.crm_tags;
    if (!t) continue;
    out.set(r.user_id, [...(out.get(r.user_id) ?? []), t]);
  }
  return out;
}

/** Which of these people are suspended right now, and why. */
export async function getSuspendedAmong(ids: string[]): Promise<Map<string, { reason: string; at: string }>> {
  const out = new Map<string, { reason: string; at: string }>();
  if (!ids.length) return out;
  const supabase = await db();
  const { data, error } = await supabase.from('user_suspensions').select('user_id, reason, suspended_at').in('user_id', ids).is('lifted_at', null);
  if (error) throw new Error(`Could not read suspensions: ${error.message}`);
  for (const r of (data ?? []) as { user_id: string; reason: string; suspended_at: string }[]) out.set(r.user_id, { reason: r.reason, at: r.suspended_at });
  return out;
}

/** People who carry a tag, or are suspended: the lists behind the People filters. */
export async function idsWithTag(tagId: string): Promise<string[]> {
  if (!isUuid(tagId)) return [];
  const supabase = await db();
  const rows = await readAll<{ user_id: string }>((from, to) => supabase.from('crm_user_tags').select('user_id').eq('tag_id', tagId).order('user_id').range(from, to), 'Could not read who has that tag');
  return rows.map((r) => r.user_id);
}

export async function idsSuspended(): Promise<string[]> {
  const supabase = await db();
  const rows = await readAll<{ user_id: string }>((from, to) => supabase.from('user_suspensions').select('user_id').is('lifted_at', null).order('id').range(from, to), 'Could not read who is suspended');
  return [...new Set(rows.map((r) => r.user_id))];
}
