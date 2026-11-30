import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toCsv } from './csv.ts';
import { entryRange } from './entry-range.ts';
import { LEDGER_HEAD, PAYOUT_HEAD, REFUND_HEAD, ledgerRows, payoutRows, refundRows, type ExportPayout } from './money-export.ts';

const payout: ExportPayout = {
  id: 'p1',
  user_id: 'u1',
  amount_minor: 147000,
  status: 'paid',
  destination: 'UPI · asha@okaxis',
  reference: '=1+1',
  failure_note: null,
  created_at: '2026-11-04T22:17:00Z',
  updated_at: '2026-11-05T10:00:00Z',
  via: null,
  fee_minor: null,
  tax_minor: 0,
};

test('a role that cannot pay never gets the full UPI id or bank account', () => {
  const names = new Map([['u1', 'Asha']]);
  const full = payoutRows([payout], names, true)[0]!;
  const masked = payoutRows([payout], names, false)[0]!;
  assert.equal(full[7], 'UPI · asha@okaxis');
  assert.equal(masked[7], 'UPI · a••••@okaxis');
  assert.equal(JSON.stringify(masked).includes('asha@'), false);
  const bank = payoutRows([{ ...payout, destination: 'Bank · Asha · 123456789012' }], names, false)[0]!;
  assert.equal(JSON.stringify(bank).includes('123456789012'), false);
  const note = payoutRows([{ ...payout, failure_note: 'Invalid VPA asha@okaxis' }], names, false)[0]!;
  assert.equal(JSON.stringify(note).includes('asha@'), false);
});

test('rows match their headings, and typed text cannot become a formula', () => {
  const rows = payoutRows([payout], new Map([['u1', '=HYPERLINK("x")']]), false);
  assert.equal(rows[0]!.length, PAYOUT_HEAD.length);
  assert.equal(rows[0]![0], '2026-11-05 03:47');
  assert.equal(rows[0]![4], '1470.00');
  const csv = toCsv(PAYOUT_HEAD, rows);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes(",'=1+1,"));
});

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
