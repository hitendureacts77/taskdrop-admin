import 'server-only';
import { namesFor } from '../data';
import { db, rpc, select, num, str } from './core';
import type { Read } from './core';

export type FollowUp = {
  id: string;
  title: string;
  detail: string | null;
  userId: string | null;
  person: string | null;
  taskId: string | null;
  dueAt: string | null;
  ownerId: string | null;
  owner: string;
  status: string;
  source: string;
  completedBy: string | null;
  completedAt: string | null;
  createdAt: string;
};

const FOLLOW_UP_COLS = 'id, title, detail, user_id, task_id, due_at, owner_id, status, source, completed_by, completed_at, created_at';

export type FollowUpFilter = { view: 'mine' | 'all' | 'done'; me: string } | { userId: string };

export async function getFollowUps(view: 'mine' | 'all' | 'done', me: string): Promise<Read<FollowUp[]>> {
  return readFollowUps({ view, me });
}

/** Every follow-up about one person, newest first. */
export async function getUserFollowUps(userId: string): Promise<Read<FollowUp[]>> {
  return readFollowUps({ userId });
}

async function readFollowUps(f: FollowUpFilter): Promise<Read<FollowUp[]>> {
  return select<FollowUp[]>(
    'crm_tasks',
    (q) => {
      const base = q.select(FOLLOW_UP_COLS);
      if ('userId' in f) return base.eq('user_id', f.userId).order('created_at', { ascending: false }).limit(50);
      const filtered = f.view === 'done' ? base.eq('status', 'done').order('completed_at', { ascending: false }) : base.eq('status', 'open').order('due_at', { ascending: true, nullsFirst: false });
      return (f.view === 'mine' ? filtered.eq('owner_id', f.me) : filtered).limit(200);
    },
    [],
    async (rows) => {
      const ids = [...new Set(rows.flatMap((x) => [str(x.user_id), str(x.owner_id), str(x.completed_by)]).filter(Boolean))];
      const names = await namesFor(ids);
      return rows.map((x) => ({
        id: str(x.id),
        title: str(x.title),
        detail: x.detail ? str(x.detail) : null,
        userId: x.user_id ? str(x.user_id) : null,
        person: x.user_id ? names.get(str(x.user_id)) ?? 'A person' : null,
        taskId: x.task_id ? str(x.task_id) : null,
        dueAt: x.due_at ? str(x.due_at) : null,
        ownerId: x.owner_id ? str(x.owner_id) : null,
        owner: x.owner_id ? names.get(str(x.owner_id)) ?? 'An admin' : 'Nobody',
        status: str(x.status),
        source: str(x.source),
        completedBy: x.completed_by ? names.get(str(x.completed_by)) ?? 'An admin' : null,
        completedAt: x.completed_at ? str(x.completed_at) : null,
        createdAt: str(x.created_at),
      }));
    },
  );
}

export async function getPipeline(): Promise<Read<Record<string, { people: number; atRisk: number }>>> {
  return rpc('admin_pipeline_counts', {}, {}, (rows) => Object.fromEntries(rows.map((r) => [str(r.stage), { people: num(r.people), atRisk: num(r.at_risk) }])));
}

/** Staff who can be given a follow-up: everyone holding the admin role. */
export async function getStaffList(): Promise<{ id: string; name: string }[]> {
  const supabase = await db();
  const { data } = await supabase.from('user_roles').select('user_id').eq('role', 'admin');
  const ids = ((data ?? []) as { user_id: string }[]).map((r) => r.user_id);
  const names = await namesFor(ids);
  return ids.map((id) => ({ id, name: names.get(id) ?? 'An admin' })).sort((a, b) => a.name.localeCompare(b.name));
}
