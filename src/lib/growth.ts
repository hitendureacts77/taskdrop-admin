import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { namesFor } from './data';
import { getPayoutQueue } from './data/payouts';
import { chunk } from './data/paging';
import { addIstDays, istDayKey, startOfIstDay } from './days';
import { lockedLateWithdrawals, mergeOpenProblems, reconcileSubject, type ReconcileContext } from './growth-calc';
import type { DailyRow, FunnelRow, MarketplaceRow, RetentionRow, StaffPerf } from './growth-calc';
import { createClient } from './supabase/server';
import { createClient as createServiceClient } from './supabase/service';

/**
 * Reads for the moderation queue, follow-ups, pipeline, team performance,
 * reports and the money check (migrations 093 to 096 in the app repo). Callers
 * must call requireAdmin() first. Every read says plainly when its migration
 * has not been applied yet (`setup: true`) instead of failing the page.
 */

export type Read<T> = { data: T; setup: boolean; error: string | null };

const NOT_THERE = /does not exist|could not find the (function|table)|schema cache|PGRST20[24]|42883|42P01/i;

async function db(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient;
}

async function rpc<T>(fn: string, args: Record<string, unknown>, empty: T, map: (rows: Record<string, unknown>[]) => T): Promise<Read<T>> {
  const supabase = await db();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const setup = NOT_THERE.test(`${error.code ?? ''} ${error.message}`);
    return { data: empty, setup, error: setup ? null : error.message };
  }
  return { data: map(Array.isArray(data) ? (data as Record<string, unknown>[]) : []), setup: false, error: null };
}

async function select<T>(table: string, build: (q: ReturnType<SupabaseClient['from']>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>, empty: T, map: (rows: Record<string, unknown>[]) => Promise<T> | T): Promise<Read<T>> {
  const supabase = await db();
  const { data, error } = await build(supabase.from(table));
  if (error) {
    const setup = NOT_THERE.test(`${error.code ?? ''} ${error.message}`);
    return { data: empty, setup, error: setup ? null : error.message };
  }
  return { data: await map(Array.isArray(data) ? (data as Record<string, unknown>[]) : []), setup: false, error: null };
}

import { reportSource, sourceLabel, type ReportSource } from '@/lib/report-source';

const num = (v: unknown) => Number(v ?? 0);
const str = (v: unknown) => (v == null ? '' : String(v));

// ------------------------------------------------------------ moderation --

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

// ------------------------------------------------------------ follow-ups --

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

// ----------------------------------------------------- team performance --

export type StaffPerfRow = StaffPerf & { name: string; staffRole: string };

export async function getStaffPerformance(fromIso: string, toIso: string): Promise<Read<StaffPerfRow[]>> {
  const r = await rpc<(StaffPerf & { staffRole: string })[]>('admin_staff_performance', { p_from: fromIso, p_to: toIso }, [], (rows) =>
    rows.map((x) => ({
      userId: str(x.user_id),
      tasksDone: num(x.tasks_done),
      tasksOnTime: num(x.tasks_on_time),
      tasksOpen: num(x.tasks_open),
      tasksOverdue: num(x.tasks_overdue),
      notes: num(x.notes),
      ticketReplies: num(x.ticket_replies),
      reportsHandled: num(x.reports_handled),
      disputesDecided: num(x.disputes_decided),
      suspensions: num(x.suspensions),
      broadcasts: num(x.broadcasts),
      customersOwned: num(x.customers_owned),
      firstResponseMinutes: x.first_response_minutes == null ? null : num(x.first_response_minutes),
      staffRole: str(x.staff_role) || 'admin',
    })),
  );
  const names = await namesFor(r.data.map((x) => x.userId));
  return { ...r, data: r.data.map((x) => ({ ...x, name: names.get(x.userId) ?? 'An admin' })) };
}

// ----------------------------------------------------------- analytics --

export async function getBusinessDaily(from: string, to: string): Promise<Read<DailyRow[]>> {
  const out = await rpc('admin_business_daily', { p_from: from, p_to: to }, [], (rows) =>
    rows.map((x) => ({
      day: str(x.day),
      newPeople: num(x.new_people),
      jobsPosted: num(x.jobs_posted),
      jobsFinished: num(x.jobs_finished),
      cancellations: num(x.cancellations),
      disputesDecided: num(x.disputes_decided),
      fundedMinor: num(x.funded_minor),
      topupMinor: num(x.topup_minor),
      revenueMinor: num(x.revenue_minor),
    })),
  );
  return withLiveNewPeople(out, from, to);
}

/** The day-by-day new people from the database include deleted accounts; count only live ones, by India day (L4-12). */
async function withLiveNewPeople(out: Read<DailyRow[]>, from: string, to: string): Promise<Read<DailyRow[]>> {
  if (out.error || out.setup || !out.data.length) return out;
  try {
    const supabase = await db();
    const { data, error } = await supabase
      .from('profiles')
      .select('created_at')
      .is('deleted_at', null)
      .gte('created_at', new Date(`${from}T00:00:00+05:30`).toISOString())
      .lt('created_at', new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86400000).toISOString())
      .limit(50000);
    if (error) return out;
    const perDay = new Map<string, number>();
    for (const r of (data ?? []) as { created_at: string }[]) {
      const k = istDayKey(new Date(r.created_at));
      perDay.set(k, (perDay.get(k) ?? 0) + 1);
    }
    return { ...out, data: out.data.map((d) => ({ ...d, newPeople: perDay.get(d.day) ?? 0 })) };
  } catch {
    return out;
  }
}

export async function getFunnel(from: string, to: string): Promise<Read<FunnelRow | null>> {
  return rpc<FunnelRow | null>('admin_funnel', { p_from: from, p_to: to }, null, (rows) => {
    const x = rows[0];
    return x ? { joined: num(x.joined), engaged: num(x.engaged), funded: num(x.funded), completed: num(x.completed), repeat: num(x.repeat) } : null;
  });
}

export async function getRetention(weeks = 8): Promise<Read<RetentionRow[]>> {
  return rpc('admin_retention', { p_weeks: weeks }, [], (rows) =>
    rows.map((x) => ({ cohortWeek: str(x.cohort_week), weekOffset: num(x.week_offset), cohortSize: num(x.cohort_size), active: num(x.active) })),
  );
}

/** Time to first offer and fill rate, per category and per area (migration 141). */
export async function getMarketplaceNumbers(from: string, to: string): Promise<Read<MarketplaceRow[]>> {
  return rpc('admin_marketplace_numbers', { p_from: from, p_to: to }, [], (rows) =>
    rows.map((x) => ({
      kind: (str(x.group_kind) as MarketplaceRow['kind']) || 'all',
      label: str(x.group_label),
      posted: num(x.tasks_posted),
      withOffer: num(x.tasks_with_offer),
      filled: num(x.tasks_filled),
      medianFirstOfferSeconds: x.median_first_offer_seconds == null ? null : num(x.median_first_offer_seconds),
      p90FirstOfferSeconds: x.p90_first_offer_seconds == null ? null : num(x.p90_first_offer_seconds),
    })),
  );
}

export type PromoRoi = { promotions: number; active: number; spendMinor: number; impressions: number; clicks: number };

export async function getPromotionRoi(from: string, to: string): Promise<Read<PromoRoi | null>> {
  return rpc<PromoRoi | null>('admin_promotion_roi', { p_from: from, p_to: to }, null, (rows) => {
    const x = rows[0];
    return x ? { promotions: num(x.promotions), active: num(x.active), spendMinor: num(x.spend_minor), impressions: num(x.impressions), clicks: num(x.clicks) } : null;
  });
}

// ------------------------------------------------------ reconciliation --

export type ReconcileRow = { code: string; severity: string; refType: string; refId: string; amountMinor: number | null; at: string | null; detail: string; /** Which job, person or payment the line is about (A1-3). */ subject?: string; href?: string | null };

export async function getReconcile(from: string, to: string): Promise<Read<ReconcileRow[]>> {
  return rpc('admin_reconcile', { p_from: from, p_to: to }, [], (rows) =>
    rows.map((x) => ({
      code: str(x.check_code),
      severity: str(x.severity),
      refType: str(x.ref_type),
      refId: str(x.ref_id),
      amountMinor: x.amount_minor == null ? null : num(x.amount_minor),
      at: x.at ? str(x.at) : null,
      detail: str(x.detail),
    })),
  );
}

/** The longest range admin_reconcile accepts (it refuses `p_to - p_from > 400`). */
const RECONCILE_MAX_DAYS = 400;

/** Names the job, person and amount behind each line. */
async function describeReconcile(rows: ReconcileRow[]): Promise<ReconcileRow[]> {
  if (!rows.length) return rows;
  const supabase = await db();
  const ids = (type: string) => [...new Set(rows.filter((r) => r.refType === type).map((r) => r.refId))];
  const [payouts, payments] = await Promise.all([
    Promise.all(chunk(ids('payout'), 150).map((c) => supabase.from('payouts').select('id, user_id').in('id', c))),
    Promise.all(chunk(ids('payment'), 150).map((c) => supabase.from('payments').select('id, user_id, task_id').in('id', c))),
  ]);
  const payoutRows = payouts.flatMap((p) => (p.data ?? []) as { id: string; user_id: string }[]);
  const paymentRows = payments.flatMap((p) => (p.data ?? []) as { id: string; user_id: string; task_id: string | null }[]);
  const taskIds = [...new Set([...ids('task'), ...paymentRows.map((p) => p.task_id).filter((x): x is string => Boolean(x))])];
  const [tasks, assigns] = await Promise.all([
    Promise.all(chunk(taskIds, 150).map((c) => supabase.from('tasks').select('id, title, poster_id').in('id', c))),
    Promise.all(chunk(taskIds, 150).map((c) => supabase.from('assignments').select('task_id, worker_id, escrow_minor').in('task_id', c))),
  ]);
  const taskRows = tasks.flatMap((t) => (t.data ?? []) as { id: string; title: string; poster_id: string }[]);
  const assignRows = assigns.flatMap((a) => (a.data ?? []) as { task_id: string; worker_id: string; escrow_minor: number }[]);
  const names = await namesFor([...taskRows.map((t) => t.poster_id), ...assignRows.map((a) => a.worker_id), ...payoutRows.map((p) => p.user_id), ...paymentRows.map((p) => p.user_id)]);
  const ctx: ReconcileContext = { tasks: new Map(), payouts: new Map(), payments: new Map() };
  for (const t of taskRows) {
    const a = assignRows.find((x) => x.task_id === t.id);
    ctx.tasks.set(t.id, { title: t.title, poster: names.get(t.poster_id) ?? null, worker: a ? names.get(a.worker_id) ?? null : null, amountMinor: a ? num(a.escrow_minor) : null });
  }
  for (const p of payoutRows) ctx.payouts.set(p.id, { person: names.get(p.user_id) ?? 'someone' });
  for (const p of paymentRows) ctx.payments.set(p.id, { person: names.get(p.user_id) ?? 'someone', taskId: p.task_id });
  return rows.map((r) => {
    const s = reconcileSubject(r, ctx);
    return { ...r, subject: s.subject, href: s.href, amountMinor: s.amountMinor };
  });
}

/**
 * Everything the Money check page lists: the range, plus every still-open problem whatever its date (admin_reconcile
 * refuses more than 400 days, so "any date" is the widest range it takes), plus withdrawals somebody claimed and never
 * paid, which the database check does not see. Each line carries its job, person and amount. The callers are already
 * limited to roles that may see money (the RPC refuses the others and says so in `error`).
 */
export async function getMoneyCheckRows(days: number): Promise<{ read: Read<ReconcileRow[]>; from: string; to: string }> {
  const to = istDayKey(startOfIstDay());
  const from = istDayKey(addIstDays(startOfIstDay(), -(days - 1)));
  const openFrom = istDayKey(addIstDays(startOfIstDay(), -RECONCILE_MAX_DAYS));
  const [windowRows, anyDate] = await Promise.all([getReconcile(from, to), getReconcile(openFrom, to)]);
  // A range from 2020 was refused once and the page silently fell back to the window (B113 recheck): keep the window if "any date" fails.
  const merged: Read<ReconcileRow[]> = anyDate.error || anyDate.setup ? windowRows : { ...windowRows, data: mergeOpenProblems(windowRows.data, anyDate.data) };
  if (merged.error || merged.setup) return { read: merged, from, to };
  let data = merged.data;
  try {
    const have = new Set(data.map((r) => `${r.code}|${r.refType}|${r.refId}`));
    const late = lockedLateWithdrawals(await getPayoutQueue(), Date.now(), have);
    if (late.length) data = [...data, ...late].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  } catch {
    // The queue may be closed to this role; the database list stands.
  }
  try {
    data = await describeReconcile(data);
  } catch {
    // Names are a convenience; the problems themselves still show.
  }
  return { read: { ...merged, data }, from, to };
}

/** How many problems the Money check lists right now (30-day view), or null when this role cannot read it. */
export async function countMoneyProblems(): Promise<number | null> {
  const { read } = await getMoneyCheckRows(30);
  return read.error || read.setup ? null : read.data.length;
}
