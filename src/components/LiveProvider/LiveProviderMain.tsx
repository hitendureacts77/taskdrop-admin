'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { alertFor, type LiveAlert } from '@/lib/live-alerts';
import type { LiveCounters, LiveEvent, LiveNav, LiveSnapshot } from '@/lib/live-types';
import { needsSummary, rankNeeds, type NeedsItem } from '@/lib/needs-you';
import { liveEventIsMoney, staffCanSee, type StaffRole } from '@/lib/staff-roles';
import { useVisibleInterval } from '@/lib/use-visible-interval';
import { SUPABASE_URL, SUPABASE_ANON_KEY, liveAccessToken, LiveContext, RESYNC_MS, SETTLE_MS, REFRESH_MS, ACTIVE_MS, TICK_MS, ALERTS_KEY, merge, audioCtor, chime } from './shared';
import type { LiveStatus, AlertsState, LiveState } from './shared';

export function LiveProvider({
  initialNav,
  alertRole,
  alertsAllowed,
  children,
}: {
  initialNav: LiveNav;
  alertRole: StaffRole;
  alertsAllowed: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [counters, setCounters] = useState<LiveCounters | null>(null);
  const [nav, setNav] = useState<LiveNav | null>(initialNav);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [held, setHeld] = useState<LiveEvent[]>([]);
  const [paused, setPausedState] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [rawNeeds, setRawNeeds] = useState<NeedsItem[] | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const [alertsOn, setAlertsOn] = useState(false);
  // Set after mount: the server can't know what this browser supports.
  const [supported, setSupported] = useState(false);

  const pausedRef = useRef(false);
  const lastInput = useRef(Date.now());
  const lastRefresh = useRef(0);
  /** An event arrived while the tab was hidden: refresh the page once it is back in front. */
  const refreshOnReturn = useRef(false);
  const settleTimer = useRef<number | null>(null);
  const inFlight = useRef(false);
  const again = useRef(false);
  const audio = useRef<AudioContext | null>(null);
  const alertedIds = useRef<Set<number>>(new Set());
  // The channel callback is created once; it reads the latest values from here.
  const live = useRef({ alertsOn: false, allowed: alertsAllowed, role: alertRole });
  live.current = { alertsOn, allowed: alertsAllowed, role: alertRole };

  const ranked = useMemo(() => (rawNeeds ? rankNeeds(rawNeeds, nowMs) : null), [rawNeeds, nowMs]);
  const summary = useMemo(() => (ranked ? needsSummary(ranked) : { total: 0, late: 0, soon: 0 }), [ranked]);

  const resync = useCallback(async () => {
    if (inFlight.current) {
      again.current = true;
      return;
    }
    inFlight.current = true;
    try {
      const res = await fetch('/api/live', { cache: 'no-store', headers: { 'x-td-background': '1' } });
      if (res.status === 401) {
        // The middleware says why ("signed out after 30 minutes without activity"); the login page shows it.
        const why = (await res.json().catch(() => null)) as { message?: string } | null;
        window.location.assign(why?.message ? `/login?error=${encodeURIComponent(why.message)}` : '/login');
        return;
      }
      if (!res.ok) return;
      const snap = (await res.json()) as LiveSnapshot;
      if (snap.counters) setCounters(snap.counters);
      if (snap.nav) setNav(snap.nav);
      // A failed read leaves the last queue on screen rather than showing "all clear".
      if (snap.needs) setRawNeeds(snap.needs);
      if (snap.events) {
        const list = snap.events;
        if (pausedRef.current) setHeld((h) => merge(h, list));
        else setEvents((cur) => merge(cur, list));
      }
      // No counters and no events: migration 091 isn't applied yet.
      if (!snap.counters && !snap.events) setStatus('unavailable');
      setLoaded(true);
    } catch {
      // Offline: the next tick or reconnect tries again.
    } finally {
      inFlight.current = false;
      if (again.current) {
        again.current = false;
        void resync();
      }
    }
  }, []);

  const maybeRefreshPage = useCallback(() => {
    const now = Date.now();
    if (document.visibilityState !== 'visible') {
      refreshOnReturn.current = true;
      return;
    }
    if (now - lastInput.current > ACTIVE_MS) return;
    if (now - lastRefresh.current < REFRESH_MS) return;
    lastRefresh.current = now;
    router.refresh();
  }, [router]);

  /** Chime, and a desktop notification when the tab isn't in front. */
  const raise = useCallback(
    (a: LiveAlert) => {
      if (audio.current) chime(audio.current, a.urgent);
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return;
      try {
        const n = new Notification(a.title, { body: a.body, tag: a.tag, requireInteraction: a.urgent });
        n.onclick = () => {
          window.focus();
          if (a.href) router.push(a.href);
          n.close();
        };
      } catch {
        // Some browsers refuse constructed notifications; the chime already played.
      }
    },
    [router],
  );

  const onEvent = useCallback(
    (e: LiveEvent) => {
      // Every staff browser hears every broadcast; a role that cannot see money drops those here.
      if (!staffCanSee(live.current.role, 'money') && liveEventIsMoney(e.kind, e.summary)) return;
      if (pausedRef.current) setHeld((h) => merge(h, [e]));
      else setEvents((cur) => merge(cur, [e]));

      const l = live.current;
      if (l.alertsOn && l.allowed && !alertedIds.current.has(e.id)) {
        alertedIds.current.add(e.id);
        if (alertedIds.current.size > 200) alertedIds.current = new Set([...alertedIds.current].slice(-100));
        const a = alertFor(e, l.role);
        if (a) raise(a);
      }

      if (settleTimer.current) window.clearTimeout(settleTimer.current);
      settleTimer.current = window.setTimeout(() => {
        settleTimer.current = null;
        void resync();
        maybeRefreshPage();
      }, SETTLE_MS);
    },
    [resync, maybeRefreshPage, raise],
  );

  const setPaused = useCallback((on: boolean) => {
    pausedRef.current = on;
    setPausedState(on);
    if (!on) {
      setHeld((h) => {
        if (h.length) setEvents((cur) => merge(cur, h));
        return [];
      });
    }
  }, []);

  const ensureAudio = useCallback(() => {
    if (audio.current) {
      if (audio.current.state === 'suspended') void audio.current.resume();
      return;
    }
    const Ctor = audioCtor();
    if (Ctor) audio.current = new Ctor();
  }, []);

  /** The Alerts button. Switching on needs a click: browsers only allow sound and the permission prompt after one. */
  const setEnabled = useCallback(
    async (on: boolean) => {
      if (on) {
        ensureAudio();
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          try {
            setPermission(await Notification.requestPermission());
          } catch {
            // Older browsers use a callback form; leave the permission as it was.
          }
        }
        // A short confirmation chime so the person knows it works.
        if (audio.current) chime(audio.current, false);
      }
      setAlertsOn(on);
      try {
        window.localStorage.setItem(ALERTS_KEY, on ? '1' : '0');
      } catch {
        // Private windows can refuse storage; the choice then lasts until reload.
      }
    },
    [ensureAudio],
  );

  // What this browser can do, and what the person chose last time.
  useEffect(() => {
    setSupported(audioCtor() !== null || typeof Notification !== 'undefined');
    try {
      if (typeof Notification !== 'undefined') setPermission(Notification.permission);
      setAlertsOn(window.localStorage.getItem(ALERTS_KEY) === '1');
    } catch {
      // No storage: alerts start off.
    }
  }, []);

  // One Realtime client for the page, made the first time the channel opens (see below).
  const clientRef = useRef<SupabaseClient | null>(null);

  // The channel.
  useEffect(() => {
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    let wasLive = false;

    let supabase: SupabaseClient | null = null;

    (async () => {
      // Realtime only: no auth client, no storage, no cookies. The token comes from the server.
      // The library is loaded here, after the page is up, so it is not part of every page's first load.
      const { createClient } = await import('@supabase/supabase-js');
      if (cancelled) return;
      const client =
        clientRef.current ??
        (clientRef.current = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          accessToken: liveAccessToken,
        }));
      supabase = client;
      // Private channels authorise with the signed-in token (asked of the server, see liveAccessToken).
      await client.realtime.setAuth();
      if (cancelled) return;
      channel = client
        .channel('admin:live', { config: { private: true } })
        .on('broadcast', { event: 'event' }, ({ payload }) => onEvent(payload as LiveEvent))
        .subscribe((s) => {
          if (s === 'SUBSCRIBED') {
            setStatus((cur) => (cur === 'unavailable' ? cur : 'live'));
            // Catch up on anything missed while disconnected.
            if (wasLive) void resync();
            wasLive = true;
          } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
            setStatus((cur) => (cur === 'unavailable' ? cur : 'reconnecting'));
          }
        });
    })().catch(() => setStatus('reconnecting'));

    // No auth listener: Realtime calls liveAccessToken on every heartbeat, which renews the token.

    return () => {
      cancelled = true;
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [onEvent, resync]);

  // First read, the minute tick, and one read on coming back to the tab. The tick pauses while the tab is hidden (G2).
  useVisibleInterval(() => void resync(), RESYNC_MS);

  useEffect(() => {
    // Window focus while the tab is already visible (another window was in front): read once.
    const onFocus = () => {
      if (document.visibilityState === 'visible') void resync();
    };
    // Server-rendered pages (the money check) skipped their refresh while hidden: do it once now.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !refreshOnReturn.current) return;
      refreshOnReturn.current = false;
      if (Date.now() - lastRefresh.current < REFRESH_MS) return;
      lastRefresh.current = Date.now();
      router.refresh();
    };
    const onInput = () => {
      lastInput.current = Date.now();
      // After a reload, sound can only start once the person has touched the page.
      if (live.current.alertsOn && live.current.allowed) ensureAudio();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    for (const ev of ['pointerdown', 'keydown', 'scroll'] as const) window.addEventListener(ev, onInput, { passive: true });
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      for (const ev of ['pointerdown', 'keydown', 'scroll'] as const) window.removeEventListener(ev, onInput);
      if (settleTimer.current) window.clearTimeout(settleTimer.current);
    };
  }, [resync, ensureAudio, router]);

  // Deadlines tick without a re-read.
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), TICK_MS);
    return () => window.clearInterval(t);
  }, []);

  // The overdue count in the tab title, so a background tab still shows it.
  const late = summary.late;
  useEffect(() => {
    const apply = () => {
      const base = document.title.replace(/^\(\d+\)\s+/, '');
      const next = late > 0 ? `(${late}) ${base}` : base;
      if (document.title !== next) document.title = next;
    };
    apply();
    // Navigating can reset the title after this runs; re-apply shortly after.
    const t = window.setTimeout(apply, 600);
    return () => window.clearTimeout(t);
  }, [late, pathname]);

  const alerts = useMemo<AlertsState>(
    () => ({
      supported,
      permission,
      enabled: alertsOn && alertsAllowed,
      allowed: alertsAllowed,
      setEnabled,
    }),
    [supported, permission, alertsOn, alertsAllowed, setEnabled],
  );

  const value = useMemo<LiveState>(
    () => ({ status, counters, nav, events, needs: ranked, needsSummary: summary, role: alertRole, loaded, paused, setPaused, held: held.length, alerts }),
    [status, counters, nav, events, ranked, summary, alertRole, loaded, paused, setPaused, held.length, alerts],
  );

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
