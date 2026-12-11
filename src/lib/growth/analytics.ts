import 'server-only';
import { namesFor } from '../data';
import { istDayKey } from '../days';
import type { DailyRow, FunnelRow, MarketplaceRow, RetentionRow, StaffPerf } from '../growth-calc';
import { db, rpc, num, str } from './core';
import type { Read } from './core';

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
