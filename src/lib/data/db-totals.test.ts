import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESCROW_KEYS, escrowTotalsOf, figure, figures, isMissingFunction } from './db-totals.ts';

test('only a missing function falls back to adding up the rows', () => {
  assert.ok(isMissingFunction({ code: 'PGRST202' }));
  assert.ok(isMissingFunction({ code: '42883' }));
  assert.ok(!isMissingFunction({ code: '42501' }));
  assert.ok(!isMissingFunction({}));
  assert.ok(!isMissingFunction(null));
});

test('a total is read as a number, and a missing one is an error rather than zero', () => {
  assert.equal(figure({ n: 12 }, 'n'), 12);
  assert.equal(figure({ n: '167078500' }, 'n'), 167078500);
  assert.equal(figure({ n: 0 }, 'n'), 0);
  assert.equal(figure({ n: -200 }, 'n'), -200);
  for (const bad of [null, undefined, {}, { n: null }, { n: '' }, { n: 'x' }]) assert.throws(() => figure(bad, 'n'), /missing n/);
  assert.deepEqual(figures({ fundedCount: 1, fundedMinor: 2, unfundedCount: 3, unfundedMinor: 4, other: 9 }, ESCROW_KEYS), {
    fundedCount: 1,
    fundedMinor: 2,
    unfundedCount: 3,
    unfundedMinor: 4,
  });
});

const job = (over: Partial<{ funded: boolean; escrowMinor: number; posterId: string | null; workerId: string; title: string }>) => ({
  funded: true,
  escrowMinor: 100,
  posterId: '11111111-0000-0000-0000-000000000000',
  workerId: '22222222-0000-0000-0000-000000000000',
  title: 'Fix a tap',
  ...over,
});

test('held money from the job list: paid and not paid, with test data left out only when asked', () => {
  const jobs = [
    job({}),
    job({ escrowMinor: 50, funded: false }),
    job({ escrowMinor: 7, title: '[e2e] dispute' }),
    job({ escrowMinor: 11, workerId: 'fa4e0001-0000-4000-8000-000000000001' }),
    job({ escrowMinor: 13, funded: false, posterId: 'fa4e0001-0000-4000-8000-000000000002' }),
    job({ escrowMinor: 17, posterId: null }),
  ];
  assert.deepEqual(escrowTotalsOf(jobs, false), { fundedCount: 4, fundedMinor: 135, unfundedCount: 2, unfundedMinor: 63 });
  assert.deepEqual(escrowTotalsOf(jobs, true), { fundedCount: 2, fundedMinor: 117, unfundedCount: 1, unfundedMinor: 50 });
  assert.deepEqual(escrowTotalsOf([], false), { fundedCount: 0, fundedMinor: 0, unfundedCount: 0, unfundedMinor: 0 });
});
