/**
 * Plain names for the settings rows on the v2 Money & timing page (design setMoney). The editable
 * set and its limits are today's (lib/actions.ts EDITABLE, updateSetting); this file only words them.
 */
import { pct } from '@/lib/format';

export type SettingKind = 'percent' | 'days' | 'seconds' | 'count' | 'bool' | 'budgets' | 'lengths' | 'rupees';
export type SettingInfo = { label: string; help: string; kind: SettingKind; editable: boolean; note?: string; readOnlyNote?: string; isNew?: boolean };

/** In the design's order. */
export const MONEY_SETTINGS: Record<string, SettingInfo> = {
  worker_commission_pct: { label: 'Commission TaskDrop keeps', help: 'Taken from the task price when the customer approves. Workers see it in what they earn.', kind: 'percent', editable: false },
  poster_service_fee_pct: { label: 'Service fee customers pay', help: 'Added on top of the task price. Customers see it when they pay.', kind: 'percent', editable: true, note: 'Applies to payments made from now on. Tasks already paid for keep the fee they paid.' },
  post_start_cancel_penalty_pct: { label: 'Fine if a customer cancels after work started', help: 'The customer pays this share of the task price to the worker for their time. No fine if the worker is late. A worker who leaves pays nothing.', kind: 'percent', editable: true, note: 'Applies to cancellations from now on.' },
  review_window_days: { label: 'Days a customer has to approve', help: 'After this the money goes to the worker by itself. Customers who do nothing are paid out.', kind: 'days', editable: true, note: 'Applies to tasks marked done from now on.' },
  max_video_seconds: { label: 'Longest video on a task post', help: 'Customers cannot attach a longer video.', kind: 'seconds', editable: false, readOnlyNote: 'Fixed at 60 seconds. Changing it needs an app update.' },
  sms_daily_cap: { label: 'Text-message code limit a day (old)', help: 'Limit on text-message sign-in codes. Sign-in is WhatsApp only now and WhatsApp codes are not counted, so this only matters if text codes ever come back.', kind: 'count', editable: true, note: 'Takes effect on the next text-message code.' },
  new_account_max_task_minor: { label: 'Biggest task a new account can post', help: 'New customers see this limit when they post. It grows with each finished task rated 4 stars or more.', kind: 'rupees', editable: true, note: 'Applies to tasks posted from now on.' },
  new_account_days: { label: 'Days an account counts as new', help: 'Until it is this old and has finished the tasks below.', kind: 'days', editable: true },
  new_account_tasks: { label: 'Finished tasks that end “new”', help: 'As customer or worker.', kind: 'count', editable: true },
  promotion_daily_budgets_minor: { label: 'Promotion daily budgets', help: 'The choices customers see when they promote a task.', kind: 'budgets', editable: true, note: 'The Promote screen offers exactly these from its next opening. Running campaigns are not changed.' },
  promotion_durations_days: { label: 'Promotion lengths', help: 'The choices customers see when they promote a task.', kind: 'lengths', editable: true, note: 'Running campaigns are not changed.' },
};

/** Keys shown on other tabs or handled elsewhere: never in Advanced. */
export const SHOWN_ELSEWHERE = new Set([
  'dev_otp_for_all',
  'launch_areas_on',
  'launch_areas_message',
  'walkthrough_video_url',
  'money_paused',
  'money_flow',
  'money_payout_rail',
]);

/** Readable names for the read-only Advanced list. `old` = pre-Plan B leftover, `off` = authenticator piece. */
export const ADVANCED_NAMES: Record<string, { label: string; tag?: 'old' | 'off' }> = {
  ad_min_charge_minor: { label: 'Ad: minimum charge' },
  ad_cpm_divisor: { label: 'Ad: cost per 1,000 views divisor' },
  ad_events_keep_days: { label: 'Ad: keep view events for (days)' },
  admin_session_hours: { label: 'Staff session length (hours)' },
  admin_session_idle_minutes: { label: 'Sign staff out after idle (minutes)' },
  admin_require_mfa: { label: 'Authenticator for money actions', tag: 'off' },
  money_provider: { label: 'Payment provider' },
  money_payout_rail: { label: 'How workers are paid out' },
  promotion_bidding: { label: 'Promotion bidding' },
  sms_phone_daily_cap: { label: 'Text-message codes per phone per day (old)' },
  search_semantic_min: { label: 'Smart search: match strictness' },
  public_cache: { label: 'Kept copies of public lists' },
  public_snapshots_last_ok: { label: 'Public lists last refreshed' },
};

export function advancedName(key: string): { label: string; tag?: 'old' | 'off' } {
  if (ADVANCED_NAMES[key]) return ADVANCED_NAMES[key]!;
  if (key.startsWith('n8n')) return { label: 'Old n8n key (unused)', tag: 'old' };
  const words = key.replace(/_minor$/, '').replace(/_/g, ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1) };
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

export function showSetting(kind: SettingKind, v: unknown): string {
  if (kind === 'percent') return pct(Number(v));
  if (kind === 'days') return days(Number(v));
  if (kind === 'seconds') return `${Number(v)} s`;
  if (kind === 'bool') return v === true || v === 'true' ? 'On' : 'Off';
  if (kind === 'count') return Number(v).toLocaleString('en-IN');
  if (kind === 'rupees') return `₹${(Number(v) / 100).toLocaleString('en-IN')}`;
  if (kind === 'budgets') return Array.isArray(v) ? v.map((n) => `₹${(Number(n) / 100).toLocaleString('en-IN')}`).join(', ') : String(v);
  if (kind === 'lengths') return Array.isArray(v) ? `${v.map((n) => Number(n)).join(', ')} days` : String(v);
  return String(v);
}

/** What goes in the "New value" box: the unit the admin types (%, rupees, lists). */
export function inputForSetting(kind: SettingKind, v: unknown): string {
  if (kind === 'percent') return String(Number((Number(v) * 100).toFixed(2)));
  if (kind === 'bool') return v === true || v === 'true' ? 'On' : 'Off';
  if (kind === 'rupees') return String(Number(v) / 100);
  if (kind === 'budgets') return Array.isArray(v) ? v.map((n) => Number(n) / 100).join(', ') : '';
  if (kind === 'lengths') return Array.isArray(v) ? v.map((n) => Number(n)).join(', ') : '';
  return String(Number(v));
}

export const UNIT: Record<SettingKind, string> = {
  percent: ' (in %)',
  days: ' (days)',
  seconds: ' (seconds)',
  count: '',
  bool: ' (On or Off)',
  rupees: ' (rupees)',
  budgets: ' (rupees, separated by commas)',
  lengths: ' (days, separated by commas)',
};
