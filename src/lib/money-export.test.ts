import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toCsv } from './csv.ts';
import { entryRange } from './entry-range.ts';
import { LEDGER_HEAD, REFUND_HEAD, ledgerRows, refundRows } from './money-export.ts';

test('refund and ledger rows', () => {
  const r = refundRows([{ taskId: 't', title: '@job', posterId: null, poster: 'P', paidMinor: 1000, penaltyMinor: 50, refundedMinor: 0, dueMinor: 950, cancelledAt: null, providerPaymentId: 'pay_1' }]);
  assert.equal(r[0]!.length, REFUND_HEAD.length);
  assert.equal(r[0]![8], '9.50');
  assert.ok(toCsv(REFUND_HEAD, r).includes("'@job"));
  const l = ledgerRows([{ id: 'l', kind: 'adjustment', amount: -1200, note: '+cmd', taskId: null, title: null, at: '2026-11-05T10:00:00Z' }], () => 'Correction');
  assert.equal(l[0]!.length, LEDGER_HEAD.length);
  // A negative amount stays a number so sums include it; the note is defused.
  assert.ok(toCsv(LEDGER_HEAD, l).includes(",'+cmd,-12.00,"));
});

test('the entries tabs cover the same Indian days in the page and the file', () => {
  const now = new Date('2026-11-30T20:00:00Z'); // 1 December, 01:30 in India
  assert.equal(entryRange('today', now).since?.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(entryRange('month', now).since?.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.deepEqual([entryRange('lastmonth', now).since?.toISOString(), entryRange('lastmonth', now).until?.toISOString()], ['2026-10-31T18:30:00.000Z', '2026-11-30T18:30:00.000Z']);
  assert.equal(entryRange('7d', now).since?.toISOString(), '2026-11-24T18:30:00.000Z');
  assert.deepEqual(entryRange('all', now), {});
});
