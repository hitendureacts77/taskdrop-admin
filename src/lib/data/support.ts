import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient as createSessionClient } from '../supabase/server';
import { namesFor } from './people';
import { isUuid } from './tasks';
import { stableOrder } from './paging';
import { notTestIdFilter } from '../test-data';

// ----------------------------------------------------------------- support --

export type TicketRow = { id: string; subject: string; category: string; status: string; userId: string; user: string; createdAt: string; updatedAt: string };

/** `hideTest` (admin v2, Hide test data) leaves out fake-seed people and [e2e] subjects. */
export async function getTickets(status: 'waiting' | 'answered' | 'resolved' | 'all', hideTest = false): Promise<TicketRow[]> {
  const supabase = await createSessionClient();
  let q = supabase
    .from('support_tickets')
    .select('id, subject, category, status, user_id, created_at, updated_at')
    .limit(200);
  if (status !== 'all') q = q.eq('status', status);
  if (hideTest) q = q.or(notTestIdFilter('user_id')).not('subject', 'ilike', '[e2e]%');
  const { data, error } = await stableOrder(q, 'updated_at', status === 'waiting');
  if (error) throw new Error(`Could not read help requests: ${error.message}`);
  const rows = (data ?? []) as { id: string; subject: string; category: string; status: string; user_id: string; created_at: string; updated_at: string }[];
  const names = await namesFor(rows.map((r) => r.user_id));
  return rows.map((r) => ({
    id: r.id,
    subject: r.subject,
    category: r.category,
    status: r.status,
    userId: r.user_id,
    user: names.get(r.user_id) ?? 'Someone',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/** How many help requests sit under a tab; the list shows at most 200 (B132). */
export async function countTickets(status: 'waiting' | 'answered' | 'resolved' | 'all', hideTest = false): Promise<number | null> {
  const supabase = await createSessionClient();
  let q = supabase.from('support_tickets').select('id', { count: 'exact', head: true });
  if (status !== 'all') q = q.eq('status', status);
  if (hideTest) q = q.or(notTestIdFilter('user_id')).not('subject', 'ilike', '[e2e]%');
  const { count, error } = await q;
  return error ? null : count;
}

/** Admin v2 "Next waiting request" (E5): the request that has waited longest, other than the one on screen. */
export async function nextWaitingTicket(currentId: string, hideTest = false): Promise<{ id: string; subject: string } | null> {
  if (!isUuid(currentId)) return null;
  const supabase = await createSessionClient();
  let q = supabase.from('support_tickets').select('id, subject').eq('status', 'waiting').neq('id', currentId).limit(1);
  if (hideTest) q = q.or(notTestIdFilter('user_id')).not('subject', 'ilike', '[e2e]%');
  const { data, error } = await stableOrder(q, 'updated_at', true);
  // The button is a shortcut: a failed read must not stop the conversation from opening.
  if (error) return null;
  return ((data ?? []) as { id: string; subject: string }[])[0] ?? null;
}

export type SavedReply = { id: string; title: string; body: string };

/** Saved replies (E7, migration 270), by title. `setup` = the table is not in this database yet. */
export async function getSavedReplies(): Promise<{ rows: SavedReply[]; setup: boolean; error: string | null }> {
  // Newer than the generated types.
  const db = (await createSessionClient()) as unknown as SupabaseClient;
  const { data, error } = await db.from('support_saved_replies').select('id, title, body').order('title', { ascending: true }).order('id', { ascending: true }).limit(30);
  if (error) {
    const setup = /does not exist|could not find the table|schema cache|PGRST20[245]|42P01/i.test(`${error.code ?? ''} ${error.message}`);
    return { rows: [], setup, error: setup ? null : error.message };
  }
  return { rows: (data ?? []) as SavedReply[], setup: false, error: null };
}

export type TicketDetail = TicketRow & { page: string | null; messages: { id: string; body: string; fromStaff: boolean; author: string; createdAt: string }[] };

export async function getTicket(id: string): Promise<TicketDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createSessionClient();
  const { data: t } = await supabase
    .from('support_tickets')
    .select('id, subject, category, status, user_id, page, created_at, updated_at')
    .eq('id', id)
    .maybeSingle();
  if (!t) return null;
  const ticket = t as { id: string; subject: string; category: string; status: string; user_id: string; page: string | null; created_at: string; updated_at: string };
  // support_messages: id, ticket_id, sender_id, from_staff, body, created_at.
  // Read untyped in case the generated types predate the table.
  type Untyped = {
    from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => { order: (c: string, o: { ascending: boolean }) => PromiseLike<{ data: unknown }> } } };
  };
  const { data: msgs } = await (supabase as unknown as Untyped)
    .from('support_messages')
    .select('id, sender_id, from_staff, body, created_at')
    .eq('ticket_id', id)
    .order('created_at', { ascending: true });
  const rows = (msgs ?? []) as { id: string; sender_id: string | null; from_staff: boolean; body: string; created_at: string }[];
  const names = await namesFor([ticket.user_id, ...rows.map((m) => m.sender_id ?? '')]);
  return {
    id: ticket.id,
    subject: ticket.subject,
    category: ticket.category,
    status: ticket.status,
    userId: ticket.user_id,
    user: names.get(ticket.user_id) ?? 'Someone',
    page: ticket.page,
    createdAt: ticket.created_at,
    updatedAt: ticket.updated_at,
    messages: rows.map((m) => ({
      id: m.id,
      body: m.body,
      fromStaff: Boolean(m.from_staff),
      author: m.from_staff ? 'TaskDrop support' : (m.sender_id && names.get(m.sender_id)) || names.get(ticket.user_id) || 'Them',
      createdAt: m.created_at,
    })),
  };
}
