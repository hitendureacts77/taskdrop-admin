import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient as createSessionClient } from '../supabase/server';
import { namesFor } from './people';
import { isUuid } from './tasks';
import { stableOrder } from './paging';
import { likeTerm } from './search';
import { serviceOrNull } from './shared';
import { notTestIdFilter } from '../test-data';
import { staffSeesContacts, maskEmail, maskPhone, signInContacts } from '../contact-mask';
import { asPriority, averageRating, firstResponseHours, median, parseSearch, sortTickets, waitingSince, type Priority } from '../support-calc';
import type { StaffRole } from '../staff-roles';

// ----------------------------------------------------------------- support --

/** The columns migration 280 added (number, priority, assignee ...). Newer than the generated types, so read untyped. */
const NEW_COLS = 'id, number, subject, category, status, user_id, task_id, priority, assignee_id, first_response_at, resolved_at, rating, created_at, updated_at';
const OLD_COLS = 'id, subject, category, status, user_id, created_at, updated_at';

export type TicketRow = {
  id: string;
  /** The "#1042" number; null before migration 280 is applied. */
  number: number | null;
  subject: string;
  category: string;
  status: string;
  userId: string;
  user: string;
  createdAt: string;
  updatedAt: string;
  priority: Priority;
  assigneeId: string | null;
  assignee: string | null;
  taskId: string | null;
  taskTitle: string | null;
  /** When the person's last message was sent, while no staff reply came after it; null otherwise. */
  waitingSince: string | null;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  rating: number | null;
};

export type TicketFilters = {
  priority?: Priority;
  category?: string;
  /** 'me', 'none' (unassigned) or a staff id; empty = everyone. */
  assignee?: string;
  /** Search box: "#1042", or words from the subject or the person's name. */
  q?: string;
  /** The signed-in staff member, for assignee = 'me'. */
  meId?: string;
};

type Raw = {
  id: string;
  number?: number | null;
  subject: string;
  category: string;
  status: string;
  user_id: string;
  task_id?: string | null;
  priority?: string | null;
  assignee_id?: string | null;
  first_response_at?: string | null;
  resolved_at?: string | null;
  rating?: number | null;
  created_at: string;
  updated_at: string;
};

const isMissingColumn = (e: { code?: string; message?: string } | null) => Boolean(e) && /column|42703|PGRST204/i.test(`${e!.code ?? ''} ${e!.message ?? ''}`);

function db(client: unknown) {
  return client as SupabaseClient;
}

/** `hideTest` (admin v2, Hide test data) leaves out fake-seed people and [e2e] subjects. */
export async function getTickets(status: 'waiting' | 'answered' | 'resolved' | 'all', hideTest = false, filters: TicketFilters = {}): Promise<TicketRow[]> {
  const supabase = db(await createSessionClient());
  const search = parseSearch(filters.q ?? '');
  // People whose name matches the words, so the search finds "Asha" as well as a subject.
  let nameIds: string[] = [];
  if (search.words) {
    const term = likeTerm(search.words);
    if (term) {
      const { data } = await supabase.from('profiles').select('id').ilike('display_name', `%${term}%`).limit(50);
      nameIds = ((data ?? []) as { id: string }[]).map((p) => p.id);
    }
  }
  const build = (cols: string, withNew: boolean) => {
    let q = supabase.from('support_tickets').select(cols).limit(200);
    if (status !== 'all') q = q.eq('status', status);
    if (hideTest) q = q.or(notTestIdFilter('user_id')).not('subject', 'ilike', '[e2e]%');
    if (filters.category) q = q.eq('category', filters.category);
    if (withNew) {
      if (filters.priority) q = q.eq('priority', filters.priority);
      if (filters.assignee === 'none') q = q.is('assignee_id', null);
      else if (filters.assignee === 'me' && filters.meId) q = q.eq('assignee_id', filters.meId);
      else if (filters.assignee && isUuid(filters.assignee)) q = q.eq('assignee_id', filters.assignee);
      if (search.number != null) q = q.eq('number', search.number);
    }
    if (search.words) {
      const term = likeTerm(search.words);
      q = q.or([`subject.ilike.%${term}%`, ...(nameIds.length ? [`user_id.in.(${nameIds.join(',')})`] : [])].join(','));
    }
    return stableOrder(q, 'updated_at', status === 'waiting');
  };
  let res = await build(NEW_COLS, true);
  // Before migration 280 the new columns do not exist: show the old inbox rather than an error.
  if (res.error && isMissingColumn(res.error)) res = await build(OLD_COLS, false);
  if (res.error) throw new Error(`Could not read help requests: ${res.error.message}`);
  const rows = (res.data ?? []) as unknown as Raw[];

  const ids = rows.map((r) => r.id);
  const taskIds = [...new Set(rows.map((r) => r.task_id).filter((x): x is string => Boolean(x)))];
  const [names, tasks, msgs] = await Promise.all([
    namesFor([...rows.map((r) => r.user_id), ...rows.map((r) => r.assignee_id ?? '')]),
    taskIds.length ? supabase.from('tasks').select('id, title').in('id', taskIds) : null,
    // Public messages only (never internal notes), newest first, to find who wrote last.
    ids.length ? supabase.from('support_messages').select('ticket_id, from_staff, created_at, internal').in('ticket_id', ids).order('created_at', { ascending: false }).limit(5000) : null,
  ]);
  const titles = new Map(((tasks?.data ?? []) as { id: string; title: string }[]).map((t) => [t.id, t.title]));
  const byTicket = new Map<string, { fromStaff: boolean; createdAt: string }[]>();
  for (const m of ((msgs?.data ?? []) as { ticket_id: string; from_staff: boolean; created_at: string; internal?: boolean | null }[])) {
    if (m.internal) continue;
    const list = byTicket.get(m.ticket_id) ?? [];
    list.push({ fromStaff: Boolean(m.from_staff), createdAt: m.created_at });
    byTicket.set(m.ticket_id, list);
  }
  const out: TicketRow[] = rows.map((r) => ({
    id: r.id,
    number: r.number ?? null,
    subject: r.subject,
    category: r.category,
    status: r.status,
    userId: r.user_id,
    user: names.get(r.user_id) ?? 'Someone',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    priority: asPriority(r.priority),
    assigneeId: r.assignee_id ?? null,
    assignee: r.assignee_id ? (names.get(r.assignee_id) ?? 'Staff') : null,
    taskId: r.task_id ?? null,
    taskTitle: r.task_id ? (titles.get(r.task_id) ?? null) : null,
    // A resolved ticket waits for nobody. Without any message rows, a waiting ticket waits since it was last touched.
    waitingSince: r.status === 'resolved' ? null : byTicket.has(r.id) ? waitingSince(byTicket.get(r.id)!) : r.status === 'waiting' ? r.updated_at : null,
    firstResponseAt: r.first_response_at ?? null,
    resolvedAt: r.resolved_at ?? null,
    rating: r.rating ?? null,
  }));
  return sortTickets(out);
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

export type SupportMetrics = {
  open: number | null;
  waitingOver24h: number | null;
  /** Median hours from opening to the first staff reply, tickets opened in the last 7 days; null = none yet. */
  medianFirstResponseHours: number | null;
  resolved7d: number | null;
  /** Average of all ratings given in the last 30 days. */
  averageRating: number | null;
};

/** The numbers above the inbox. Each one is null when it cannot be read (for example before migration 280). */
export async function getSupportMetrics(hideTest = false): Promise<SupportMetrics> {
  const supabase = db(await createSessionClient());
  const day = 24 * 3600_000;
  const d7 = new Date(Date.now() - 7 * day).toISOString();
  const d30 = new Date(Date.now() - 30 * day).toISOString();
  const d24 = new Date(Date.now() - day).toISOString();
  type Chain = { or: (f: string) => Chain; not: (c: string, o: string, v: string) => Chain };
  const filt = <Q,>(q: Q): Q => (hideTest ? ((q as unknown as Chain).or(notTestIdFilter('user_id')).not('subject', 'ilike', '[e2e]%') as unknown as Q) : q);
  const [open, late, first, resolved, rated] = await Promise.all([
    filt(supabase.from('support_tickets').select('id', { count: 'exact', head: true }).neq('status', 'resolved')),
    // Waiting for a reply and not touched for a day: the same "late" the table colours red.
    filt(supabase.from('support_tickets').select('id', { count: 'exact', head: true }).eq('status', 'waiting').lt('updated_at', d24)),
    filt(supabase.from('support_tickets').select('created_at, first_response_at').gte('created_at', d7).not('first_response_at', 'is', null).limit(1000)),
    filt(supabase.from('support_tickets').select('id', { count: 'exact', head: true }).gte('resolved_at', d7)),
    filt(supabase.from('support_tickets').select('rating').gte('rated_at', d30).not('rating', 'is', null).limit(2000)),
  ]);
  const med = first.error ? null : median(firstResponseHours(((first.data ?? []) as { created_at: string; first_response_at: string | null }[]).map((r) => ({ createdAt: r.created_at, firstResponseAt: r.first_response_at }))));
  return {
    open: open.error ? null : open.count,
    waitingOver24h: late.error ? null : late.count,
    medianFirstResponseHours: med,
    resolved7d: resolved.error ? null : resolved.count,
    averageRating: rated.error ? null : averageRating(((rated.data ?? []) as { rating: number }[]).map((r) => r.rating)),
  };
}

export type SavedReply = { id: string; title: string; body: string };

/** Saved replies (E7, migration 270), by title. `setup` = the table is not in this database yet. */
export async function getSavedReplies(): Promise<{ rows: SavedReply[]; setup: boolean; error: string | null }> {
  // Newer than the generated types.
  const client = db(await createSessionClient());
  const { data, error } = await client.from('support_saved_replies').select('id, title, body').order('title', { ascending: true }).order('id', { ascending: true }).limit(30);
  if (error) {
    const setup = /does not exist|could not find the table|schema cache|PGRST20[245]|42P01/i.test(`${error.code ?? ''} ${error.message}`);
    return { rows: [], setup, error: setup ? null : error.message };
  }
  return { rows: (data ?? []) as SavedReply[], setup: false, error: null };
}

/** Staff who can take a help request: Admin, Support and Sales (the roles that may reply). */
export async function getSupportStaff(): Promise<{ id: string; name: string }[]> {
  const supabase = db(await createSessionClient());
  const { data } = await supabase.from('user_roles').select('user_id').eq('role', 'admin');
  const ids = ((data ?? []) as { user_id: string }[]).map((r) => r.user_id);
  if (!ids.length) return [];
  const [names, roles] = await Promise.all([namesFor(ids), supabase.from('admin_staff').select('user_id, staff_role').in('user_id', ids)]);
  const role = new Map(((roles.data ?? []) as { user_id: string; staff_role: string }[]).map((r) => [r.user_id, r.staff_role]));
  return ids
    // No row = a full admin (the default role).
    .filter((id) => ['admin', 'support', 'sales'].includes(role.get(id) ?? 'admin'))
    .map((id) => ({ id, name: names.get(id) ?? 'Staff' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type TicketMessage = { id: string; body: string; fromStaff: boolean; internal: boolean; author: string; createdAt: string; attachments: string[] };

export type TicketDetail = TicketRow & { page: string | null; reopenedCount: number; ratingNote: string | null; messages: TicketMessage[] };

export async function getTicket(id: string): Promise<TicketDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = db(await createSessionClient());
  const NEW = `${NEW_COLS}, page, reopened_count, rating_note`;
  let read = await supabase.from('support_tickets').select(NEW).eq('id', id).maybeSingle();
  if (read.error && isMissingColumn(read.error)) read = await supabase.from('support_tickets').select(`${OLD_COLS}, page`).eq('id', id).maybeSingle();
  // A failed read is an error page, never a "not found" (the request exists).
  if (read.error) throw new Error(`Could not read the help request: ${read.error.message}`);
  if (!read.data) return null;
  const t = read.data as unknown as Raw & { page: string | null; reopened_count?: number | null; rating_note?: string | null };
  const send = async (cols: string) => supabase.from('support_messages').select(cols).eq('ticket_id', id).order('created_at', { ascending: true });
  let m = await send('id, sender_id, from_staff, body, created_at, internal, attachments');
  if (m.error && isMissingColumn(m.error)) m = await send('id, sender_id, from_staff, body, created_at');
  // Never show a conversation as empty because its messages failed to load: staff would reply blind.
  if (m.error) throw new Error(`Could not read the messages: ${m.error.message}`);
  const rows = (m.data ?? []) as unknown as { id: string; sender_id: string | null; from_staff: boolean; body: string; created_at: string; internal?: boolean | null; attachments?: string[] | null }[];
  const [names, task] = await Promise.all([
    namesFor([t.user_id, t.assignee_id ?? '', ...rows.map((x) => x.sender_id ?? '')]),
    t.task_id ? supabase.from('tasks').select('title').eq('id', t.task_id).maybeSingle() : null,
  ]);
  const messages: TicketMessage[] = rows.map((x) => ({
    id: x.id,
    body: x.body,
    fromStaff: Boolean(x.from_staff),
    internal: Boolean(x.internal),
    author: x.from_staff ? (x.sender_id && names.get(x.sender_id)) || 'TaskDrop support' : (x.sender_id && names.get(x.sender_id)) || names.get(t.user_id) || 'Them',
    createdAt: x.created_at,
    attachments: x.attachments ?? [],
  }));
  return {
    id: t.id,
    number: t.number ?? null,
    subject: t.subject,
    category: t.category,
    status: t.status,
    userId: t.user_id,
    user: names.get(t.user_id) ?? 'Someone',
    page: t.page,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    priority: asPriority(t.priority),
    assigneeId: t.assignee_id ?? null,
    assignee: t.assignee_id ? (names.get(t.assignee_id) ?? 'Staff') : null,
    taskId: t.task_id ?? null,
    taskTitle: (task?.data as { title?: string } | null)?.title ?? null,
    waitingSince: t.status === 'resolved' ? null : waitingSince(messages.filter((x) => !x.internal)),
    firstResponseAt: t.first_response_at ?? null,
    resolvedAt: t.resolved_at ?? null,
    rating: t.rating ?? null,
    ratingNote: t.rating_note ?? null,
    reopenedCount: t.reopened_count ?? 0,
    messages,
  };
}

export type PersonSummary = {
  id: string;
  name: string;
  joinedAt: string | null;
  tasksPosted: number;
  tasksDone: number;
  lastTasks: { id: string; title: string; status: string; createdAt: string }[];
  openDisputes: { taskId: string; title: string; createdAt: string }[];
  earlier: { id: string; number: number | null; subject: string; status: string; rating: number | null; createdAt: string }[];
  /** Null unless the staff role may see contacts (H33: Admin and Support). Others get masked values. */
  phone: string | null;
  email: string | null;
  contactsMasked: boolean;
};

/**
 * The side panel for a help request. Full phone and email only for Admin and Support, and only when `revealContacts`
 * says the page already wrote the audit row (logContactView); everyone else gets the masked form.
 */
export async function getPersonSummary(userId: string, currentTicketId: string, role: StaffRole, revealContacts: boolean): Promise<PersonSummary | null> {
  if (!isUuid(userId)) return null;
  const supabase = db(await createSessionClient());
  const service = serviceOrNull();
  const [prof, posted, done, last, earlier, auth] = await Promise.all([
    supabase.from('profiles').select('id, display_name, created_at').eq('id', userId).maybeSingle(),
    supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('poster_id', userId),
    supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('poster_id', userId).in('status', ['COMPLETED', 'AUTO_COMPLETED']),
    supabase.from('tasks').select('id, title, status, created_at').eq('poster_id', userId).order('created_at', { ascending: false }).limit(5),
    supabase.from('support_tickets').select('id, number, subject, status, rating, created_at').eq('user_id', userId).neq('id', currentTicketId).order('created_at', { ascending: false }).limit(5),
    service ? service.auth.admin.getUserById(userId) : null,
  ]);
  if (!prof.data) return null;
  const p = prof.data as { id: string; display_name: string; created_at: string | null };
  // Tasks they posted and tasks they were hired on that are in dispute.
  const mine = await supabase.from('tasks').select('id').eq('poster_id', userId).limit(200);
  const hired = await supabase.from('assignments').select('task_id').eq('worker_id', userId).limit(200);
  const taskIds = [...new Set([...((mine.data ?? []) as { id: string }[]).map((t) => t.id), ...((hired.data ?? []) as { task_id: string }[]).map((a) => a.task_id)])];
  const disputes = taskIds.length ? await supabase.from('tasks').select('id, title, status, created_at').in('id', taskIds).eq('status', 'DISPUTED').limit(10) : null;
  const { email: fullEmail, phone: fullPhone } = signInContacts(auth?.data?.user?.email, auth?.data?.user?.phone);
  const full = staffSeesContacts(role) && revealContacts;
  return {
    id: p.id,
    name: p.display_name,
    joinedAt: p.created_at,
    tasksPosted: posted.count ?? 0,
    tasksDone: done.count ?? 0,
    lastTasks: ((last.data ?? []) as { id: string; title: string; status: string; created_at: string }[]).map((t) => ({ id: t.id, title: t.title, status: t.status, createdAt: t.created_at })),
    openDisputes: ((disputes?.data ?? []) as { id: string; title: string; created_at: string }[]).map((t) => ({ taskId: t.id, title: t.title, createdAt: t.created_at })),
    earlier: ((earlier.data ?? []) as { id: string; number?: number | null; subject: string; status: string; rating?: number | null; created_at: string }[]).map((e) => ({
      id: e.id,
      number: e.number ?? null,
      subject: e.subject,
      status: e.status,
      rating: e.rating ?? null,
      createdAt: e.created_at,
    })),
    phone: full ? fullPhone : maskPhone(fullPhone),
    email: full ? fullEmail : maskEmail(fullEmail),
    contactsMasked: !full,
  };
}
