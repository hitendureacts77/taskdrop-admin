import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toCsv } from './csv.ts';
import { entryRange } from './entry-range.ts';
import { LEDGER_HEAD, PAYOUT_HEAD, REFUND_HEAD, ledgerRows, payoutFileRows, payoutName, refundRows } from './money-export.ts';
import type { PayoutRow } from './data/money.ts';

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

const payout = (o: Partial<PayoutRow>): PayoutRow => ({
  id: 'p1', taskId: 't1', title: 'Job', workerId: 'w1', worker: 'Test Worker', amountMinor: 25050, kind: 'release', rail: 'manual_bank',
  status: 'due', method: 'upi', upi: 'test@upi', accountNumber: null, ifsc: null, holderName: null, utr: null, note: null,
  createdAt: '2026-12-01T00:00:00Z', sentAt: null, suspended: false, ...o,
});

test('payout file headers are exact', () => {
  assert.deepEqual(PAYOUT_HEAD, ['Payout reference', 'Worker reference', 'Beneficiary name', 'Method', 'UPI ID', 'Account number', 'IFSC', 'Amount (INR)', 'Mode', 'Narration', 'Task']);
});

test('payout rows: values and filtering for both methods', () => {
  const bank = (o: Partial<PayoutRow>) => payout({ method: 'bank', upi: null, accountNumber: '123456789012', ifsc: 'test0000001', holderName: 'Test Holder', ...o });
  const res = payoutFileRows([
    payout({}),
    bank({ id: 'b1' }),
    payout({ id: 'p2', suspended: true }),
    payout({ id: 'p3', upi: '  ' }),
    payout({ id: 'p4', amountMinor: 0 }),
    payout({ id: 'p6', suspended: null, holderName: "Ravi's  Test-Name" }),
    bank({ id: 'b2', ifsc: 'TEST1000001' }),
    bank({ id: 'b3', ifsc: null }),
    bank({ id: 'b4', accountNumber: '' }),
    bank({ id: 'b5', suspended: true }),
    payout({ id: 'x', method: 'other' }),
  ]);
  assert.equal(res.rows.length, 3);
  assert.equal(res.left, 7);
  for (const r of res.rows) assert.equal(r.length, PAYOUT_HEAD.length);
  assert.deepEqual(res.rows[0], ['p1', 'w1', 'Test Worker', 'UPI', 'test@upi', '', '', '250.50', 'UPI', 'TaskDrop payout', 't1']);
  assert.deepEqual(res.rows[1], ['b1', 'w1', 'Test Holder', 'BANK', '', '123456789012', 'TEST0000001', '250.50', 'IMPS', 'TaskDrop payout', 't1']);
  assert.equal(res.rows[2]![2], 'Ravi s Test Name');
});

test('payout names are cleaned and capped', () => {
  assert.equal(payoutName(null, 'A.B  C'), 'A B C');
  assert.equal(payoutName('!!!', 'x'), 'TaskDrop worker');
  assert.equal(payoutName('a'.repeat(80), 'x').length, 50);
});
