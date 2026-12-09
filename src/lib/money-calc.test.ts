import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moveAmountMinor, moveStatus, noteMatches, splitExplained } from './money-calc.ts';

test('noteMatches ties a note to one Money check line', () => {
  const id = '3f2b1c4d-0000-4000-8000-000000000001';
  const line = { code: 'no_commission', refType: 'task', refId: id, at: '2026-11-20T10:00:00Z' };
  assert.equal(noteMatches(line, { code: 'no_commission', refType: 'task', refId: id.toUpperCase(), at: null }), true);
  assert.equal(noteMatches(line, { code: 'never_paid', refType: 'task', refId: id, at: null }), false);
  assert.equal(noteMatches(line, { code: 'no_commission', refType: 'payout', refId: id, at: null }), false);
  const loose = { code: 'never_paid', refType: 'payment', refId: '', at: '2026-11-01T10:00:00.000Z' };
  assert.equal(noteMatches(loose, { code: 'never_paid', refType: 'payment', refId: null, at: '2026-11-01T10:00:00+00:00' }), true);
  assert.equal(noteMatches(loose, { code: 'never_paid', refType: 'payment', refId: null, at: '2026-11-02T10:00:00Z' }), false);
  assert.equal(noteMatches(loose, { code: 'never_paid', refType: 'payment', refId: id, at: null }), false);
});

test('splitExplained moves explained lines out of the open list', () => {
  const a = { code: 'x', refType: 'task', refId: '3f2b1c4d-0000-4000-8000-00000000000a', at: null };
  const b = { code: 'x', refType: 'task', refId: '3f2b1c4d-0000-4000-8000-00000000000b', at: null };
  const r = splitExplained([a, b], [{ code: 'x', refType: 'task', refId: b.refId, at: null, note: 'test' }]);
  assert.deepEqual(r.open, [a]);
  assert.equal(r.explained[0]?.note.note, 'test');
});

test('moveStatus and moveAmountMinor say what a Plan B hold is doing', () => {
  assert.deepEqual(moveStatus({ status: 'failed', failedFrom: 'refund_asked', attempts: 2 }), { label: 'Failed · try 2 of 5', tone: 'bad', move: 'refund' });
  assert.equal(moveStatus({ status: 'release_asked', failedFrom: null, attempts: 0 }).label, 'Sending');
  assert.equal(moveStatus({ status: 'released', failedFrom: null, attempts: 0 }).tone, 'ok');
  assert.equal(moveStatus({ status: 'expired', failedFrom: null, attempts: 0 }).move, 'none');
  assert.equal(moveAmountMinor({ status: 'failed', failedFrom: 'release_asked', releaseMinor: 135000, refundMinor: 0, chargedMinor: 154500 }), 135000);
  assert.equal(moveAmountMinor({ status: 'split', failedFrom: null, releaseMinor: 50000, refundMinor: 40000, chargedMinor: 100000 }), 90000);
});

test('moneyPlace says where the money is for each provider', async () => {
  const { moneyPlace } = await import('./money-calc.ts');
  assert.equal(moneyPlace('taskdrop_account').byHand, true);
  assert.match(moneyPlace('taskdrop_account').release, /Payouts/);
  assert.match(moneyPlace('taskdrop_account').held, /TaskDrop/);
  assert.equal(moneyPlace('razorpay_route').byHand, false);
  assert.match(moneyPlace('razorpay_route').held, /Razorpay/);
  assert.match(moneyPlace('simulated').paidWith, /no real money/);
  assert.equal(moneyPlace(undefined).held, 'by the payment company');
  for (const p of ['taskdrop_account', 'razorpay_route', 'simulated', null]) {
    const w = moneyPlace(p);
    assert.doesNotMatch(`${w.held} ${w.release} ${w.paidWith}`, /wallet|withdraw|top-?up|razorpayx/i);
  }
});
