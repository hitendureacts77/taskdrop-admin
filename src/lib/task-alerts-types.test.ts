import assert from 'node:assert/strict';
import test from 'node:test';
import { minutesText, parseTaskAlerts } from './task-alerts-types.ts';

test('parseTaskAlerts reads the contract and rejects other shapes', () => {
  assert.equal(parseTaskAlerts(null), null);
  assert.equal(parseTaskAlerts({ nope: 1 }), null);
  const a = parseTaskAlerts({ on: true, changed_at: null, holdback_pct: '10', per_task: 3, radius_km: 10, today: { alerts_sent: 5, tasks_alerted: 2, tasks_held_back: 1, tasks_waiting: 0 }, last14: { tasks_alerted: 20, tasks_held_back: 2, median_min_alerted: 4.5, median_min_held: null }, workers_on: 7 });
  assert.equal(a?.holdbackPct, 10);
  assert.equal(a?.today.alertsSent, 5);
  assert.equal(a?.last14.medianMinAlerted, 4.5);
  assert.equal(a?.last14.medianMinHeld, null);
  assert.equal(a?.workersOn, 7);
});

test('minutesText says not enough data for null', () => {
  assert.equal(minutesText(null), 'not enough data');
  assert.equal(minutesText(12), '12 min');
});
