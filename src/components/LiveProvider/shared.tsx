'use client';

import { createContext, useContext } from 'react';
import { parseLiveToken, tokenIsFresh, type LiveToken } from '@/lib/live-token';
import type { LiveCounters, LiveEvent, LiveNav } from '@/lib/live-types';
import { type RankedNeed } from '@/lib/needs-you';
import { type StaffRole } from '@/lib/staff-roles';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** The Realtime token, held in this tab's memory only (H37). */
let heldToken: LiveToken | null = null;
let tokenRequest: Promise<string | null> | null = null;

/**
 * The access token for the private channel, from /api/live/token. The login cookies are HttpOnly,
 * so this page cannot read the session; the server hands over the short-lived access token (never
 * the refresh token). Realtime asks on every heartbeat; a held token is reused until a minute
 * before it ends. Marked background so it does not count as activity for the idle sign-out.
 */
export function liveAccessToken(): Promise<string | null> {
  // The server render of this component builds the client too; only a browser asks.
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (tokenIsFresh(heldToken, Date.now())) return Promise.resolve(heldToken.token);
  tokenRequest ??= (async () => {
    try {
      const res = await fetch('/api/live/token', { cache: 'no-store', headers: { 'x-td-background': '1' } });
      // A 401 is handled by the minute re-read (it sends the person to the login page).
      const t = res.ok ? parseLiveToken(await res.json().catch(() => null)) : null;
      if (t) heldToken = t;
      return t?.token ?? null;
    } catch {
      return null;
    } finally {
      tokenRequest = null;
    }
  })();
  return tokenRequest;
}

/**
 * The panel's one live connection (migration 091 in the TaskDrop app repo).
 *
 * - Listens on the private Realtime channel 'admin:live'. Only staff may join
 *   it; the database checks.
 * - A broadcast only says "something happened". Numbers are re-read from the
 *   server (/api/live) a moment later, so they are always the server's, never
 *   guessed in the browser. Money screens re-read their own amounts.
 * - Re-reads every minute, when the tab comes back, and after reconnecting, so
 *   a missed broadcast can't leave a wrong number for long.
 * - Server-rendered pages (money tiles, lists) refresh only while someone is
 *   actually using the panel. Background re-reads carry x-td-background so
 *   the idle sign-out still happens when nobody is there.
 *
 * It also holds "Needs you now" (ranked against this browser's clock, so the
 * deadlines tick without a re-read) and the alerts: a chime and a desktop
 * notification when something arrives that this person can act on. Alerts are
 * the person's own choice (the Alerts button), kept in this browser only, and
 * switched off for good by their `notify` setting on the team page.
 */

export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'unavailable';

export type AlertsState = {
  /** This browser can show notifications / play sound. */
  supported: boolean;
  /** Notification permission: 'unsupported' when the browser has none. */
  permission: NotificationPermission | 'unsupported';
  /** The person has switched alerts on in this browser. */
  enabled: boolean;
  /** False when their team setting turns alerts off for them. */
  allowed: boolean;
  setEnabled: (on: boolean) => Promise<void>;
};

export type LiveState = {
  status: LiveStatus;
  counters: LiveCounters | null;
  nav: LiveNav | null;
  events: LiveEvent[];
  /** Waiting on a person, most urgent first. Null until the first read. */
  needs: RankedNeed[] | null;
  needsSummary: { total: number; late: number; soon: number };
  /** The signed-in person's staff role, for hiding what that role may not see. */
  role: StaffRole;
  /** False until the first snapshot arrives. */
  loaded: boolean;
  paused: boolean;
  setPaused: (on: boolean) => void;
  /** Feed events that arrived while paused. */
  held: number;
  alerts: AlertsState;
};

export const LiveContext = createContext<LiveState | null>(null);

export function useLive(): LiveState | null {
  return useContext(LiveContext);
}

export const RESYNC_MS = 60_000;
/** Wait this long after an event before re-reading, so a burst costs one read. */
export const SETTLE_MS = 1_200;
/** Refresh server-rendered pages at most this often. */
export const REFRESH_MS = 8_000;
/** Someone who touched the panel this recently is "using it". */
export const ACTIVE_MS = 2 * 60_000;
/** Re-rank the queue against the clock this often. */
export const TICK_MS = 30_000;
const KEEP = 100;
export const ALERTS_KEY = 'td_admin_alerts';

export function merge(current: LiveEvent[], incoming: LiveEvent[]): LiveEvent[] {
  if (!incoming.length) return current;
  const byId = new Map(current.map((e) => [e.id, e]));
  for (const e of incoming) byId.set(e.id, e);
  return [...byId.values()].sort((a, b) => b.id - a.id).slice(0, KEEP);
}

type AudioCtor = typeof AudioContext;
export const audioCtor = (): AudioCtor | null => {
  if (typeof window === 'undefined') return null;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext ?? null;
};

/** A short two-tone chime (three tones when it's urgent). No sound file needed. */
export function chime(ctx: AudioContext, urgent: boolean) {
  if (ctx.state === 'suspended') void ctx.resume();
  const t0 = ctx.currentTime;
  (urgent ? [880, 660, 880] : [740, 990]).forEach((hz, i) => {
    const start = t0 + i * 0.18;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.17);
  });
}
