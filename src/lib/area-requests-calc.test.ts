import assert from 'node:assert/strict';
import { test } from 'node:test';
import { areaKey, groupAreaRequests } from './area-requests-calc.ts';

const row = (area: string, interest: string, createdAt: string) => ({ area, interest, createdAt });

test('areaKey ignores case and extra spaces', () => {
  assert.equal(areaKey('  Koregaon   PARK '), 'koregaon park');
});

test('groups by area ignoring case and spaces, counting hire, earn and both', () => {
  const g = groupAreaRequests([
    row('Pune', 'hire', '2026-12-01T10:00:00Z'),
    row(' pune ', 'earn', '2026-12-03T10:00:00Z'),
    row('PUNE', 'both', '2026-12-02T10:00:00Z'),
  ]);
  assert.equal(g.length, 1);
  assert.deepEqual({ total: g[0]!.total, hire: g[0]!.hire, earn: g[0]!.earn, latest: g[0]!.latest }, { total: 3, hire: 2, earn: 2, latest: '2026-12-03T10:00:00Z' });
});

test('most asked first, then newest', () => {
  const g = groupAreaRequests([
    row('Goa', 'hire', '2026-12-01T00:00:00Z'),
    row('Agra', 'hire', '2026-12-05T00:00:00Z'),
    row('Pune', 'earn', '2026-12-02T00:00:00Z'),
    row('Pune', 'earn', '2026-12-02T00:00:00Z'),
  ]);
  assert.deepEqual(g.map((x) => x.area), ['Pune', 'Agra', 'Goa']);
});

test('keeps text as typed (no HTML handling) and drops blank areas', () => {
  const g = groupAreaRequests([row('<b>x</b>', 'hire', '2026-12-01T00:00:00Z'), row('   ', 'hire', '2026-12-01T00:00:00Z')]);
  assert.equal(g.length, 1);
  assert.equal(g[0]!.area, '<b>x</b>');
});

test('empty list gives no groups', () => {
  assert.deepEqual(groupAreaRequests([]), []);
});
