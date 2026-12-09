/**
 * What the per-platform app controls are called, who may change them, and the
 * pure helpers around them (migration 092 in the app repo). No database access,
 * so it is unit-tested.
 */

export const PLATFORMS = [
  { key: 'all', label: 'Everywhere', short: 'All' },
  { key: 'web', label: 'Web', short: 'Web' },
  { key: 'android', label: 'Android', short: 'Android' },
  { key: 'ios', label: 'iPhone / iPad', short: 'iOS' },
] as const;
export type PlatformKey = (typeof PLATFORMS)[number]['key'];

export function asPlatform(v: unknown): PlatformKey | null {
  return PLATFORMS.find((p) => p.key === v)?.key ?? null;
}

export type FeatureSwitch = {
  key: string;
  label: string;
  /** What changes in the user app while it is off, in plain words. */
  help: string;
  /** Who notices. */
  who: string;
  money?: boolean;
  /** Missing means off (a new door that is closed until the owner opens it). */
  defaultOff?: boolean;
  /** Added after the phone app shipped (migration 358): phones on the current app still show the button until the next app update; pressing it says it is switched off. */
  newSwitch?: boolean;
};

/** How to undo any switch on this page. */
export const UNDO_WORDS = 'Turn it back on to undo. Nothing is lost while it is off.';

/**
 * Old switches still in the database that do nothing since pay per task (no wallet, top-up or withdrawal since
 * 9 Dec 2026, migration 339). Shown as one plain line, never as a live switch; kept, not deleted.
 */
export const ENDED_SWITCHES = ['topups', 'withdrawals'] as const;
export const ENDED_WORDS = 'Top-ups and withdrawals ended with pay per task (customers pay for each task; there is no wallet). Their old switches are kept but change nothing.';

/** Yes/no features. `on` means people can use it. Maintenance is separate because on is the bad state. */
export const FEATURE_SWITCHES: FeatureSwitch[] = [
  { key: 'signups_open', label: 'New sign-ups', help: 'Off: nobody new can create an account. People who already have one still sign in.', who: 'New people' },
  { key: 'signin_phone', label: 'Sign in with phone', help: 'Off: the phone-code option is hidden and refused.', who: 'Everyone signing in' },
  { key: 'signin_google', label: 'Sign in with Google', help: 'Off: the Google option is hidden and refused.', who: 'Everyone signing in' },
  { key: 'signin_apple', label: 'Sign in with Apple', help: 'Off: the Apple option is hidden and refused.', who: 'Everyone signing in' },
  { key: 'signin_password', label: 'Sign in with username and password', help: 'Off: the password option is hidden and refused.', who: 'Everyone signing in' },
  { key: 'signin_whatsapp', label: 'Sign in with WhatsApp', help: 'Off: the WhatsApp option is hidden and refused. Needs the WhatsApp secrets set first.', who: 'Everyone signing in', defaultOff: true },
  { key: 'posting', label: 'Posting tasks', help: 'Off: nobody can post a new task. Tasks already posted carry on.', who: 'Customers' },
  { key: 'bidding', label: 'Sending offers', help: 'Off: nobody can send or change an offer, or send a find on a Hunt.', who: 'Workers' },
  { key: 'promotions', label: 'Promoting tasks', help: 'Off: nobody can start promoting a task. Promotions already running finish.', who: 'Customers' },
  { key: 'chat_photos', label: 'Photos in chat', help: 'Off: people can send text only.', who: 'Everyone in chat' },
  { key: 'hunt', label: 'City Hunt', help: 'Off: nobody can start a new Hunt. Hunts already running finish and still take finds.', who: 'Customers', newSwitch: true },
  { key: 'big_days', label: 'Big Days planner', help: 'Off: tasks cannot be posted from the Big Days planner. Plans people saved stay on their phone.', who: 'Customers', newSwitch: true },
  { key: 'crew', label: 'Tasks for more than one worker', help: 'Off: a task can be posted for one worker only. Crews already hired keep working and chatting.', who: 'Customers', newSwitch: true },
  { key: 'repeat_tasks', label: 'Repeating tasks', help: 'Off: nobody can set a task to repeat, and a finished repeating task is not posted again (the customer gets a note).', who: 'Customers', newSwitch: true },
  { key: 'emergency', label: 'Emergency button', help: 'Off: the red Emergency button is refused. People can still post a normal or urgent task.', who: 'Customers', newSwitch: true },
  { key: 'reviews', label: 'Reviews', help: 'Off: nobody can write a new review. Reviews already written stay on profiles.', who: 'Customers and workers after a task', newSwitch: true },
];

/** Maintenance: on is the bad state. */
export const MAINTENANCE_WORDS = {
  help: 'On: the app shows your maintenance message and nobody can do anything until you turn it off.',
  who: 'Everyone',
  undo: 'Turn it off to undo.',
};

/**
 * The one switch where on is the restriction and it merges as OR: it applies to a platform when either the
 * Everywhere row or that platform's row is on, and it defaults off.
 */
export const REQUIRE_PHONE: FeatureSwitch = {
  key: 'require_phone_verified',
  label: 'Require a verified phone number',
  help: 'On: people with no confirmed phone number are asked to confirm it before they post or send an offer. Off: anyone can.',
  who: 'People who signed in with Google only',
};

/** Whether the phone requirement is in force for a platform, and whether it comes from the Everywhere row. */
export function effectiveRequirePhone(rows: Partial<Record<PlatformKey, Record<string, unknown> | null>>, platform: PlatformKey): { on: boolean; viaAll: boolean } {
  const all = rows.all?.require_phone_verified === true;
  const own = platform !== 'all' && rows[platform]?.require_phone_verified === true;
  return { on: all || own, viaAll: all && platform !== 'all' };
}

/** Is a yes/no feature on in one row? A missing row or value means on, except for switches that start off. */
export function switchOn(row: Record<string, unknown> | null | undefined, key: string): boolean {
  const off = FEATURE_SWITCHES.find((s) => s.key === key)?.defaultOff === true;
  return row ? (off ? row[key] === true : row[key] !== false) : !off;
}

export const MONEY_KEYS = new Set(FEATURE_SWITCHES.filter((s) => s.money).map((s) => s.key));

export const TEXT_KEYS = ['maintenance_message', 'min_version', 'update_url', 'banner_text', 'banner_level', 'banner_link', 'banner_ends_at'] as const;
export type TextKey = (typeof TEXT_KEYS)[number];

/** Which staff area is needed for these changes: money only when every key is a money switch. */
export function areaFor(keys: string[]): 'money' | 'admin' {
  return keys.length > 0 && keys.every((k) => MONEY_KEYS.has(k)) ? 'money' : 'admin';
}

export function needsMfa(keys: string[]): boolean {
  return keys.some((k) => MONEY_KEYS.has(k));
}

export type AppControlRow = Record<string, unknown> & { platform: PlatformKey };

/** True when a is an older app version than b ("1.2.3" < "1.10.0"). Missing parts count as 0. */
export function versionLt(a: string, b: string): boolean {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

export type DeviceRow = { platform: string; appVersion: string | null; lastSeenAt: string };

export type DeviceSummary = {
  total: number;
  activeWeek: number;
  byPlatform: { platform: string; devices: number; activeWeek: number; outdated: number }[];
  versions: { platform: string; version: string; devices: number; outdated: boolean }[];
};

/** Devices by platform and app version; `minVersion[platform]` marks the ones that would be told to update. */
export function summarizeDevices(rows: DeviceRow[], now: Date, minVersion: Partial<Record<string, string | null>>): DeviceSummary {
  const weekAgo = now.getTime() - 7 * 86400000;
  const plat = new Map<string, { devices: number; activeWeek: number; outdated: number }>();
  const ver = new Map<string, { platform: string; version: string; devices: number; outdated: boolean }>();
  let activeWeek = 0;
  for (const r of rows) {
    const min = minVersion[r.platform] ?? null;
    const outdated = Boolean(min && r.appVersion && versionLt(r.appVersion, min));
    const active = new Date(r.lastSeenAt).getTime() >= weekAgo;
    if (active) activeWeek++;
    const p = plat.get(r.platform) ?? { devices: 0, activeWeek: 0, outdated: 0 };
    p.devices++;
    if (active) p.activeWeek++;
    if (outdated) p.outdated++;
    plat.set(r.platform, p);
    const version = r.appVersion ?? 'unknown';
    const k = `${r.platform}|${version}`;
    const v = ver.get(k) ?? { platform: r.platform, version, devices: 0, outdated };
    v.devices++;
    ver.set(k, v);
  }
  return {
    total: rows.length,
    activeWeek,
    byPlatform: [...plat.entries()].map(([platform, v]) => ({ platform, ...v })).sort((a, b) => b.devices - a.devices),
    versions: [...ver.values()].sort((a, b) => a.platform.localeCompare(b.platform) || (versionLt(a.version, b.version) ? 1 : -1)),
  };
}
