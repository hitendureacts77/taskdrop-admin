'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '../data';
import { staffGate } from '../staff';
import { createClient } from '../supabase/server';
import type { ActionResult } from '@/components/ConfirmAction';
import { friendly } from './shared';
import { moneyMfaGate } from '../mfa';
import { parseTierList } from '../tiers';
import { parseNumberInput } from '../setting-input';

/**
 * The settings an admin may change from the panel, with the range each one must
 * stay in. Deliberately NOT here:
 *  - worker_commission_pct: changing it moves money on jobs that are already
 *    approved. Change it in a migration, when nothing is waiting to be released.
 *  - dev_otp_for_all: a sign-in switch for every account; too dangerous for one click.
 */
const EDITABLE: Record<string, { kind: 'percent' | 'days' | 'count' | 'bool' | 'rupee_list' | 'day_list' | 'rupees'; min?: number; max?: number }> = {
  poster_service_fee_pct: { kind: 'percent', min: 0, max: 20 },
  post_start_cancel_penalty_pct: { kind: 'percent', min: 0, max: 50 },
  review_window_days: { kind: 'days', min: 1, max: 30 },
  max_video_seconds: { kind: 'count', min: 5, max: 600 },
  // Real sign-in SMS per day (migration 132 in the app repo). Low enough to cap a bot's cost, high enough not to block a busy day.
  sms_daily_cap: { kind: 'count', min: 20, max: 20000 },
  // What PromoteScreen offers and start_promotion accepts (migration 114). Budgets are typed in rupees and stored in paise.
  promotion_daily_budgets_minor: { kind: 'rupee_list', min: 10, max: 5000 },
  promotion_durations_days: { kind: 'day_list', min: 1, max: 30 },
  // Limits for new accounts (migration 133 in the app repo). Typed in rupees, stored in paise.
  new_account_max_task_minor: { kind: 'rupees', min: 500, max: 100000 },
  new_account_days: { kind: 'days', min: 1, max: 365 },
  new_account_tasks: { kind: 'count', min: 0, max: 50 },
};

export async function updateSetting(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const denied = await staffGate('admin');
  if (denied) return { ok: false, message: denied };
  // Money needs an authenticator code on top of sign-in (lib/mfa.ts).
  const mfa = await moneyMfaGate();
  if (mfa) return { ok: false, message: mfa };
  const key = String(form.get('key') ?? '');
  const raw = String(form.get('value') ?? '').trim().replace('%', '');
  const rule = EDITABLE[key];
  if (!rule) return { ok: false, message: 'That setting can’t be changed from the panel.' };

  let value: number | boolean | number[];
  if (rule.kind === 'rupee_list' || rule.kind === 'day_list') {
    const list = parseTierList(raw, rule.min ?? 1, rule.max ?? 1000);
    if (typeof list === 'string') return { ok: false, message: list };
    value = rule.kind === 'rupee_list' ? list.map((r) => r * 100) : list;
  } else if (rule.kind === 'bool') {
    const v = raw.toLowerCase();
    if (!['on', 'off', 'true', 'false', 'yes', 'no'].includes(v)) return { ok: false, message: 'Type On or Off.' };
    value = v === 'on' || v === 'true' || v === 'yes';
  } else {
    const parsed = parseNumberInput(raw);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    const n = parsed.n;
    if (rule.min !== undefined && n < rule.min) return { ok: false, message: `It can’t be below ${rule.min}.` };
    if (rule.max !== undefined && n > rule.max) return { ok: false, message: `It can’t be above ${rule.max}.` };
    if (rule.kind !== 'percent' && !Number.isInteger(n)) return { ok: false, message: 'Use a whole number.' };
    value = rule.kind === 'percent' ? Math.round(n * 100) / 10000 : rule.kind === 'rupees' ? n * 100 : n; // 10 (%) -> 0.1; Rs 5000 -> 500000 paise, as the database stores them
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('settings')
    .update({ value, updated_at: new Date().toISOString() })
    .eq('key', key)
    .select('key');
  if (error) return { ok: false, message: friendly(error.message) };
  // RLS turns a refused update into "0 rows" rather than an error; don't report that as saved.
  if (!data || (data as unknown[]).length === 0) return { ok: false, message: 'Nothing was saved: the database didn’t let this account change settings.' };
  revalidatePath('/settings');
  revalidatePath('/money');
  revalidatePath('/');
  return { ok: true, message: 'Saved. It applies from now on.' };
}
