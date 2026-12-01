'use client';

import { useEffect, useRef } from 'react';
import { startVisibleInterval, type VisibleIntervalOptions } from './visible-interval';

/**
 * Calls `run` every `ms` while the tab is in front, pauses while it is hidden,
 * and runs once when it comes back (review finding G2). Use this for any
 * admin timer that asks the server, instead of a bare `setInterval`.
 */
export function useVisibleInterval(run: () => void, ms: number, opts: VisibleIntervalOptions = {}): void {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  }, [run]);

  const runNow = opts.runNow;
  useEffect(
    () =>
      startVisibleInterval(() => latest.current(), ms, document, {
        setInterval: (fn, wait) => window.setInterval(fn, wait),
        clearInterval: (id) => window.clearInterval(id as number),
      }, { runNow }),
    [ms, runNow],
  );
}
