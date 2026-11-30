import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAiUsage } from './ai-helper-types.ts';

test('parseAiUsage reads the contract and rejects other shapes', () => {
  assert.equal(parseAiUsage(null), null);
  assert.equal(parseAiUsage({ nope: 1 }), null);
  const u = parseAiUsage({ on: true, user_cap: 10, total_cap: '500', changed_at: null, today: { calls: 3, people: 2, cap_reached: false, provider_refused: true }, top: [{ user_id: 'a', name: 'Ravi', n: 4, blocked: false }], blocked: [{ user_id: 'b', name: 'Sam' }], days: [{ day: '2026-11-30', calls: 3 }] });
  assert.equal(u?.totalCap, 500);
  assert.equal(u?.today.providerRefused, true);
  assert.equal(u?.top[0]?.name, 'Ravi');
  assert.equal(u?.blocked[0]?.userId, 'b');
});
