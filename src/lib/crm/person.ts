import 'server-only';
import { namesFor } from '../data';
import { getOwnerMap, type OwnerRef } from '../crm-owners';
import { getStaffList } from '../growth';
import { db } from './db';
import { getTags, getTagsFor } from './tags';
import type { Tag } from './tags';

export type Note = { id: string; body: string; pinned: boolean; followUpAt: string | null; doneAt: string | null; author: string; createdAt: string };
export type Suspension = { id: string; reason: string; by: string; at: string; liftedAt: string | null; liftedBy: string | null; liftNote: string | null };
export type SentMessage = { id: string; title: string; body: string; at: string; by: string };

export type PersonCrm = {
  tags: Tag[];
  allTags: Tag[];
  notes: Note[];
  suspension: Suspension | null;
  suspensionHistory: Suspension[];
  messages: SentMessage[];
  owner: OwnerRef | null;
  staff: { id: string; name: string }[];
};

export async function getPersonCrm(userId: string): Promise<PersonCrm> {
  const supabase = await db();
  const [tags, allTags, notes, susp, msgs, owners, staff] = await Promise.all([
    getTagsFor([userId]),
    getTags(),
    supabase.from('crm_notes').select('id, body, pinned, follow_up_at, done_at, author_id, created_at').eq('user_id', userId).order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(100),
    supabase.from('user_suspensions').select('id, reason, suspended_by, suspended_at, lifted_at, lifted_by, lift_note').eq('user_id', userId).order('suspended_at', { ascending: false }).limit(20),
    supabase.from('crm_broadcasts').select('id, title, body, sent_at, sent_by').eq('to_user', userId).order('sent_at', { ascending: false }).limit(20),
    getOwnerMap([userId]),
    getStaffList(),
  ]);
  const noteRows = (notes.data ?? []) as { id: string; body: string; pinned: boolean; follow_up_at: string | null; done_at: string | null; author_id: string | null; created_at: string }[];
  const suspRows = (susp.data ?? []) as { id: string; reason: string; suspended_by: string | null; suspended_at: string; lifted_at: string | null; lifted_by: string | null; lift_note: string | null }[];
  const msgRows = (msgs.data ?? []) as { id: string; title: string; body: string; sent_at: string; sent_by: string | null }[];
  const names = await namesFor([
    ...noteRows.map((n) => n.author_id ?? ''),
    ...suspRows.flatMap((s) => [s.suspended_by ?? '', s.lifted_by ?? '']),
    ...msgRows.map((m) => m.sent_by ?? ''),
  ]);
  const who = (id: string | null) => (id ? names.get(id) ?? 'An admin' : 'An admin');
  const history = suspRows.map((s) => ({ id: s.id, reason: s.reason, by: who(s.suspended_by), at: s.suspended_at, liftedAt: s.lifted_at, liftedBy: s.lifted_by ? who(s.lifted_by) : null, liftNote: s.lift_note }));
  return {
    tags: tags.get(userId) ?? [],
    allTags,
    notes: noteRows.map((n) => ({ id: n.id, body: n.body, pinned: n.pinned, followUpAt: n.follow_up_at, doneAt: n.done_at, author: who(n.author_id), createdAt: n.created_at })),
    suspension: history.find((h) => !h.liftedAt) ?? null,
    suspensionHistory: history.filter((h) => h.liftedAt),
    messages: msgRows.map((m) => ({ id: m.id, title: m.title, body: m.body, at: m.sent_at, by: who(m.sent_by) })),
    owner: owners.get(userId) ?? null,
    staff,
  };
}


export type TimelineEvent = { at: string; label: string; detail?: string; href?: string; tone: 'blue' | 'green' | 'gold' | 'red' | 'grey' };

/** Everything that has happened to a person, newest first, from the records already in the database. */
export async function getTimeline(userId: string, joinedAt: string): Promise<TimelineEvent[]> {
  const supabase = await db();
  const [posted, worked, reviews, tickets, notes, susp, msgs] = await Promise.all([
    supabase.from('tasks').select('id, title, status, created_at').eq('poster_id', userId).order('created_at', { ascending: false }).limit(15),
    supabase.from('assignments').select('created_at, tasks(id, title)').eq('worker_id', userId).order('created_at', { ascending: false }).limit(15),
    supabase.from('reviews').select('rating, about_role, created_at, task_id').eq('subject_id', userId).order('created_at', { ascending: false }).limit(10),
    supabase.from('support_tickets').select('id, subject, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10),
    supabase.from('crm_notes').select('body, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10),
    supabase.from('user_suspensions').select('reason, suspended_at, lifted_at').eq('user_id', userId).order('suspended_at', { ascending: false }).limit(10),
    supabase.from('crm_broadcasts').select('id, title, sent_at').eq('to_user', userId).order('sent_at', { ascending: false }).limit(10),
  ]);
  const ev: TimelineEvent[] = [{ at: joinedAt, label: 'Joined TaskDrop', tone: 'green' }];
  for (const t of (posted.data ?? []) as { id: string; title: string; created_at: string }[]) ev.push({ at: t.created_at, label: 'Posted a task', detail: t.title, href: `/tasks/${t.id}`, tone: 'blue' });
  type W = { created_at: string; tasks: { id: string; title: string } | { id: string; title: string }[] | null };
  for (const a of (worked.data ?? []) as unknown as W[]) {
    const t = Array.isArray(a.tasks) ? a.tasks[0] : a.tasks;
    if (t) ev.push({ at: a.created_at, label: 'Was hired for a task', detail: t.title, href: `/tasks/${t.id}`, tone: 'blue' });
  }
  for (const r of (reviews.data ?? []) as { rating: number; about_role: string; created_at: string; task_id: string }[]) {
    ev.push({ at: r.created_at, label: `Got a ${r.rating}★ review as a ${r.about_role}`, href: `/tasks/${r.task_id}`, tone: r.rating >= 4 ? 'green' : r.rating <= 2 ? 'red' : 'grey' });
  }
  for (const t of (tickets.data ?? []) as { id: string; subject: string; created_at: string }[]) ev.push({ at: t.created_at, label: 'Asked for help', detail: t.subject, href: `/support/${t.id}`, tone: 'gold' });
  for (const n of (notes.data ?? []) as { body: string; created_at: string }[]) ev.push({ at: n.created_at, label: 'Admin note added', detail: n.body.length > 90 ? `${n.body.slice(0, 90)}…` : n.body, tone: 'grey' });
  for (const s of (susp.data ?? []) as { reason: string; suspended_at: string; lifted_at: string | null }[]) {
    ev.push({ at: s.suspended_at, label: 'Suspended', detail: s.reason, tone: 'red' });
    if (s.lifted_at) ev.push({ at: s.lifted_at, label: 'Suspension lifted', tone: 'green' });
  }
  for (const m of (msgs.data ?? []) as { id: string; title: string; sent_at: string }[]) ev.push({ at: m.sent_at, label: 'Sent a message', detail: m.title, tone: 'blue' });
  return ev.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);
}
