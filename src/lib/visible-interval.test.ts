import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startVisibleInterval, type Timers, type VisibilityDoc } from './visible-interval.ts';

function fakeDoc(state: string) {
  let fn: (() => void) | null = null;
  const doc: VisibilityDoc & { set(s: string): void } = {
    visibilityState: state,
    addEventListener: (_t, f) => {
      fn = f;
    },
    removeEventListener: (_t, f) => {
      if (fn === f) fn = null;
    },
    set(s: string) {
      (this as { visibilityState: string }).visibilityState = s;
      fn?.();
    },
  };
  return { doc, listening: () => fn !== null };
}

function fakeTimers() {
  const live = new Map<number, () => void>();
  let next = 1;
  const timers: Timers = {
    setInterval: (f) => {
      live.set(next, f);
      return next++;
    },
    clearInterval: (id) => {
      live.delete(id as number);
    },
  };
  return { timers, tick: () => [...live.values()].forEach((f) => f()), count: () => live.size };
}

test('a visible tab runs once at start and on every tick', () => {
  const { doc } = fakeDoc('visible');
  const t = fakeTimers();
  let runs = 0;
  startVisibleInterval(() => runs++, 60_000, doc, t.timers);
  assert.equal(runs, 1);
  t.tick();
  t.tick();
  assert.equal(runs, 3);
});

test('a hidden tab never asks the server (G2)', () => {
  const { doc } = fakeDoc('hidden');
  const t = fakeTimers();
  let runs = 0;
  startVisibleInterval(() => runs++, 60_000, doc, t.timers);
  assert.equal(runs, 0);
  assert.equal(t.count(), 0);
});

test('hiding pauses the timer; showing again runs once and restarts it', () => {
  const { doc } = fakeDoc('visible');
  const t = fakeTimers();
  let runs = 0;
  startVisibleInterval(() => runs++, 60_000, doc, t.timers);
  doc.set('hidden');
  assert.equal(t.count(), 0);
  t.tick();
  assert.equal(runs, 1);
  doc.set('visible');
  assert.equal(runs, 2);
  assert.equal(t.count(), 1);
  // A second "visible" event (focus noise) does not double the timer or the read.
  doc.set('visible');
  assert.equal(runs, 2);
  assert.equal(t.count(), 1);
});

test('runNow false skips the first read only', () => {
  const { doc } = fakeDoc('visible');
  const t = fakeTimers();
  let runs = 0;
  startVisibleInterval(() => runs++, 1000, doc, t.timers, { runNow: false });
  assert.equal(runs, 0);
  t.tick();
  assert.equal(runs, 1);
});

test('stop clears the timer and the listener', () => {
  const { doc, listening } = fakeDoc('visible');
  const t = fakeTimers();
  let runs = 0;
  const stop = startVisibleInterval(() => runs++, 1000, doc, t.timers);
  stop();
  assert.equal(t.count(), 0);
  assert.equal(listening(), false);
  doc.set('hidden');
  doc.set('visible');
  assert.equal(runs, 1);
});
