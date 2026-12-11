import 'server-only';
import { isUuid } from '../data';
import type { Tag } from './tags';

export type Criteria = {
  role?: 'any' | 'worker' | 'poster';
  joined_within_days?: number;
  inactive_days?: number;
  tag_id?: string;
  never_posted?: boolean;
  available_now?: boolean;
  include_suspended?: boolean;
  platform?: Platform;
  app_version_below?: string;
};

export const PLATFORMS = ['web', 'android', 'ios'] as const;
export type Platform = (typeof PLATFORMS)[number];
const PLATFORM_LABEL: Record<Platform, string> = { web: 'the web app', android: 'Android', ios: 'iOS' };
/** Same shape the database accepts (1, 1.4 or 1.4.0), so a typo is dropped here instead of failing the whole page. */
const VERSION = /^[0-9]{1,6}(\.[0-9]{1,6}){0,2}$/;

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const wholeNumber = (v: string | undefined, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : undefined;
};

/** Filters live in the page address, so a view can be bookmarked, shared or turned into a message. */
export function parseCriteria(sp: SP): Criteria {
  const c: Criteria = {};
  const role = first(sp.role);
  if (role === 'worker' || role === 'poster') c.role = role;
  const joined = wholeNumber(first(sp.joined), 3650);
  if (joined) c.joined_within_days = joined;
  const inactive = wholeNumber(first(sp.inactive), 3650);
  if (inactive) c.inactive_days = inactive;
  const tag = first(sp.tag);
  if (tag && isUuid(tag)) c.tag_id = tag;
  if (first(sp.never_posted) === '1') c.never_posted = true;
  if (first(sp.live) === '1') c.available_now = true;
  if (first(sp.suspended) === '1') c.include_suspended = true;
  const platform = first(sp.platform);
  if (platform && (PLATFORMS as readonly string[]).includes(platform)) c.platform = platform as Platform;
  const below = first(sp.below)?.trim();
  if (below && VERSION.test(below)) c.app_version_below = below;
  return c;
}

export function criteriaToQuery(c: Criteria): string {
  const p = new URLSearchParams();
  if (c.role && c.role !== 'any') p.set('role', c.role);
  if (c.joined_within_days) p.set('joined', String(c.joined_within_days));
  if (c.inactive_days) p.set('inactive', String(c.inactive_days));
  if (c.tag_id) p.set('tag', c.tag_id);
  if (c.never_posted) p.set('never_posted', '1');
  if (c.available_now) p.set('live', '1');
  if (c.include_suspended) p.set('suspended', '1');
  if (c.platform) p.set('platform', c.platform);
  if (c.app_version_below) p.set('below', c.app_version_below);
  return p.toString();
}

export function describeCriteria(c: Criteria, tags: Tag[]): string {
  const parts: string[] = [];
  parts.push(c.role === 'worker' ? 'Workers' : c.role === 'poster' ? 'People who only post' : 'Everyone');
  if (c.joined_within_days) parts.push(`joined in the last ${c.joined_within_days} day${c.joined_within_days === 1 ? '' : 's'}`);
  if (c.inactive_days) parts.push(`not seen for ${c.inactive_days}+ days`);
  if (c.tag_id) parts.push(`tagged “${tags.find((t) => t.id === c.tag_id)?.name ?? 'a deleted tag'}”`);
  if (c.never_posted) parts.push('never posted a task');
  if (c.available_now) parts.push('available now');
  if (c.include_suspended) parts.push('including suspended');
  if (c.platform) parts.push(`on ${PLATFORM_LABEL[c.platform]}`);
  if (c.app_version_below) parts.push(`app older than ${c.app_version_below}`);
  return parts.join(' · ');
}

export const hasFilters = (c: Criteria) => Object.keys(c).length > 0;
