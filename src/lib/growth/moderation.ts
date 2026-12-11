import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { namesFor } from '../data';
import { createClient as createServiceClient } from '../supabase/service';
import { reportSource, sourceLabel, type ReportSource } from '@/lib/report-source';
import { NOT_THERE, db, select, str } from './core';
import type { Read } from './core';

export type ReportRow = {
  id: string;
  /** Null when the chat check filed it (source rules or ai). */
  reporterId: string | null;
  reporter: string;
  source: ReportSource;
  targetType: string;
  targetId: string;
  targetLabel: string;
  reason: string;
  status: string;
  resolution: string | null;
  handledBy: string | null;
  createdAt: string;
  hidden: boolean;
  /** For a reported message: what it says and whether staff have hidden it. Null when it cannot be read. */
  message: { body: string; hidden: boolean } | null;
  /** For a reported review: the stars, what it says and whether staff have removed it. Null when it cannot be read. */
  review: { rating: number; comment: string; hidden: boolean } | null;
};

/** Reported reviews, with whether staff have removed them (content_hidden is newer than the generated types). */
async function reportedReviews(ids: string[]): Promise<Map<string, { rating: number; comment: string; hidden: boolean }>> {
  const out = new Map<string, { rating: number; comment: string; hidden: boolean }>();
  if (!ids.length) return out;
  try {
    const supabase = (await db()) as unknown as SupabaseClient;
    const [revs, mods] = await Promise.all([
      supabase.from('reviews').select('id, rating, comment').in('id', ids),
      supabase.from('content_hidden').select('review_id').in('review_id', ids),
    ]);
    const hidden = new Set(((mods.data ?? []) as { review_id: string }[]).map((m) => m.review_id));
    for (const r of (revs.data ?? []) as { id: string; rating: number; comment: string | null }[]) {
      out.set(r.id, { rating: r.rating, comment: (r.comment ?? '').slice(0, 1000), hidden: hidden.has(r.id) });
    }
  } catch {
    /* migration 121 not applied: the card just shows no review text */
  }
  return out;
}

/** Reported messages, read with the service key (an admin is not in the thread, so RLS shows nothing). */
async function reportedMessages(ids: string[]): Promise<Map<string, { body: string; hidden: boolean }>> {
  const out = new Map<string, { body: string; hidden: boolean }>();
  if (!ids.length) return out;
  try {
    // content_hidden is newer than the generated types.
    const service = createServiceClient() as unknown as SupabaseClient;
    const [msgs, mods] = await Promise.all([
      service.from('messages').select('id, body').in('id', ids),
      service.from('content_hidden').select('message_id').in('message_id', ids),
    ]);
    const hidden = new Set(((mods.data ?? []) as { message_id: string }[]).map((m) => m.message_id));
    for (const m of (msgs.data ?? []) as { id: string; body: string }[]) out.set(m.id, { body: m.body.startsWith('::media::') ? '(a photo)' : m.body.slice(0, 1000), hidden: hidden.has(m.id) });
  } catch {
    /* no service key, or migration 118 not applied: the card just shows no text */
  }
  return out;
}

export async function getReports(status: 'open' | 'done'): Promise<Read<ReportRow[]>> {
  const r = await select<ReportRow[]>(
    'reports',
    (q) => {
      const base = q.select('id, reporter_id, source, target_type, target_id, reason, status, resolution, handled_by, created_at');
      return (status === 'open' ? base.eq('status', 'open') : base.neq('status', 'open')).order('created_at', { ascending: status === 'open' }).limit(100);
    },
    [],
    async (rows) => {
      const supabase = await db();
      const ids = [...new Set(rows.flatMap((x) => [str(x.reporter_id), str(x.handled_by), x.target_type === 'user' ? str(x.target_id) : '']).filter(Boolean))];
      const names = await namesFor(ids);
      const taskIds = rows.filter((x) => x.target_type === 'task').map((x) => str(x.target_id));
      const titles = new Map<string, string>();
      const hidden = new Set<string>();
      if (taskIds.length) {
        const { data: t } = await supabase.from('tasks').select('id, title').in('id', taskIds);
        for (const x of (t ?? []) as { id: string; title: string }[]) titles.set(x.id, x.title);
        const { data: h } = await supabase.from('content_hidden').select('task_id').in('task_id', taskIds);
        for (const x of (h ?? []) as { task_id: string }[]) hidden.add(x.task_id);
      }
      const messages = await reportedMessages(rows.filter((x) => x.target_type === 'message').map((x) => str(x.target_id)));
      const reviews = await reportedReviews(rows.filter((x) => x.target_type === 'review').map((x) => str(x.target_id)));
      return rows.map((x) => {
        const type = str(x.target_type);
        const target = str(x.target_id);
        return {
          id: str(x.id),
          reporterId: x.reporter_id ? str(x.reporter_id) : null,
          reporter: x.reporter_id ? names.get(str(x.reporter_id)) ?? 'Someone' : sourceLabel(reportSource(x.source, null)) ?? 'TaskDrop',
          source: reportSource(x.source, x.reporter_id ? str(x.reporter_id) : null),
          targetType: type,
          targetId: target,
          targetLabel: type === 'user' ? names.get(target) ?? 'A person' : type === 'task' ? titles.get(target)?.trim() || `#${target.slice(0, 8)}` : type === 'review' ? 'A review' : 'A message',
          reason: str(x.reason),
          status: str(x.status),
          resolution: x.resolution ? str(x.resolution) : null,
          handledBy: x.handled_by ? names.get(str(x.handled_by)) ?? 'An admin' : null,
          createdAt: str(x.created_at),
          hidden: hidden.has(target),
          message: type === 'message' ? messages.get(target) ?? null : null,
          review: type === 'review' ? reviews.get(target) ?? null : null,
        };
      });
    },
  );
  return r;
}

export async function countOpenReports(): Promise<number> {
  const supabase = await db();
  const { count, error } = await supabase.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'open');
  return error ? 0 : count ?? 0;
}

export async function isTaskHidden(taskId: string): Promise<{ hidden: boolean; reason: string | null; setup: boolean }> {
  const supabase = await db();
  const { data, error } = await supabase.from('content_hidden').select('reason').eq('task_id', taskId).maybeSingle();
  if (error) return { hidden: false, reason: null, setup: NOT_THERE.test(`${error.code ?? ''} ${error.message}`) };
  return { hidden: Boolean(data), reason: data ? str((data as { reason: unknown }).reason) : null, setup: false };
}
