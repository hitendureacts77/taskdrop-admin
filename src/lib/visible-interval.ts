/**
 * A timer that only runs while the browser tab is in front (review finding G2).
 *
 * A hidden admin tab used to keep asking the server every minute, all day.
 * This pauses the timer while `document.visibilityState === 'hidden'` and,
 * when the tab comes back, runs the work once straight away and restarts the
 * timer. Pure (the document and timer functions are passed in) so it can be
 * tested without a browser.
 */

export type VisibilityDoc = {
  readonly visibilityState: string;
  addEventListener(type: 'visibilitychange', fn: () => void): void;
  removeEventListener(type: 'visibilitychange', fn: () => void): void;
};

export type Timers = {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
};

export type VisibleIntervalOptions = {
  /** Run once at start when the tab is visible (default true). */
  runNow?: boolean;
};

/** Starts the timer; returns the stop function. */
export function startVisibleInterval(
  run: () => void,
  ms: number,
  doc: VisibilityDoc,
  timers: Timers,
  opts: VisibleIntervalOptions = {},
): () => void {
  let id: unknown = null;
  let stopped = false;

  const start = () => {
    if (id === null) id = timers.setInterval(run, ms);
  };
  const pause = () => {
    if (id !== null) timers.clearInterval(id);
    id = null;
  };
  const onChange = () => {
    if (stopped) return;
    if (doc.visibilityState === 'hidden') {
      pause();
    } else if (id === null) {
      // Back in front: catch up once, then tick again.
      run();
      start();
    }
  };

  if (doc.visibilityState !== 'hidden') {
    if (opts.runNow !== false) run();
    start();
  }
  doc.addEventListener('visibilitychange', onChange);

  return () => {
    stopped = true;
    pause();
    doc.removeEventListener('visibilitychange', onChange);
  };
}
