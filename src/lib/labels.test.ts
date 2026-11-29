import assert from 'node:assert/strict';
import { test } from 'node:test';
import { disputeOutcome, taskStatus } from './labels.ts';

const base = { releaseMinor: null, refundMinor: null, workerShareMinor: 90000, chargedMinor: 100000 };
const names = { worker: 'Ravi', poster: 'Lakshmi' };

test('no admin decision keeps the plain status hint', () => {
  assert.equal(disputeOutcome(null, names), null);
  assert.equal(disputeOutcome({ ...base, status: 'released', releaseKey: 'approve:abc' }, names), null);
  assert.match(taskStatus('COMPLETED').hint, /worker was paid/);
});

test('a split says who got what (B6)', () => {
  const o = disputeOutcome({ ...base, status: 'split', releaseKey: 'dispute:1', releaseMinor: 50000, refundMinor: 50000 }, names);
  assert.equal(o?.pill, 'Split by an admin');
  assert.match(o!.hint, /Ravi got ₹500/);
  assert.match(o!.hint, /Lakshmi got ₹500(\.00)? back/);
  assert.doesNotMatch(o!.hint, /worker was paid/);
});

test('an admin "pay the worker" and a refund say so', () => {
  const pay = disputeOutcome({ ...base, status: 'released', releaseKey: 'dispute:1', releaseMinor: 90000 }, names);
  assert.equal(pay?.pill, 'Decided by an admin');
  assert.match(pay!.hint, /Ravi was paid ₹900/);
  const back = disputeOutcome({ ...base, status: 'refunded', releaseKey: 'dispute:1', refundMinor: 100000 }, names);
  assert.match(back!.hint, /Lakshmi: ₹1,000/);
});

test('"pay the worker" and "refund" reuse normal keys, so the opened dispute tells them apart (B6)', () => {
  const pay = disputeOutcome({ ...base, status: 'release_asked', releaseKey: 'release:1', releaseMinor: 9000 }, names, { status: 'COMPLETED', disputed: true });
  assert.equal(pay?.pill, 'Decided by an admin');
  assert.match(pay!.hint, /Ravi is being paid ₹90/);
  const back = disputeOutcome({ ...base, status: 'refunded', releaseKey: null, refundMinor: 10000 }, names, { status: 'CANCELLED', disputed: true });
  assert.equal(back?.pill, 'Refunded by an admin');
  assert.equal(disputeOutcome({ ...base, status: 'released', releaseKey: 'release:1' }, names, { status: 'COMPLETED', disputed: false }), null);
  assert.equal(disputeOutcome(null, names, { status: 'DISPUTED', disputed: true }), null);
});
