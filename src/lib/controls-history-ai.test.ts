import assert from 'node:assert/strict';
import test from 'node:test';
import { HISTORY_EVENTS, toHistoryRow } from './controls-history.ts';

test('switch history: AI helper events', () => {
  const raw = { at: 'x', actorName: 'Owner', targetTable: 'event', targetId: 'settings:ai_helper_on', before: null, after: null };
  const off = toHistoryRow({ ...raw, action: 'ai_helper_off', detail: 'reason: key misused' });
  assert.deepEqual(off.changes, [{ what: 'AI helper', from: 'On', to: 'Off' }]);
  assert.equal(off.why, 'key misused');
  assert.deepEqual(toHistoryRow({ ...raw, action: 'ai_helper_on', detail: 'reason: ok' }).changes, [{ what: 'AI helper', from: 'Off', to: 'On' }]);
  assert.equal(toHistoryRow({ ...raw, action: 'ai_limits_changed', detail: 'reason: more' }).changes[0]!.what, 'AI limits changed');
  assert.equal(toHistoryRow({ ...raw, action: 'ai_user_blocked', detail: 'reason: spam' }).changes[0]!.what, 'AI stopped for a person');
  assert.equal(toHistoryRow({ ...raw, action: 'ai_user_allowed', detail: 'reason: fine' }).changes[0]!.what, 'AI allowed again for a person');
  for (const a of ['ai_helper_on', 'ai_helper_off', 'ai_limits_changed', 'ai_user_blocked', 'ai_user_allowed']) assert.ok((HISTORY_EVENTS as readonly string[]).includes(a));
});
