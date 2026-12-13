import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StaffRole } from './staff-roles.ts';
import {
  canSeeBankDetails,
  canSeePaymentIds,
  maskPayoutDestination,
  withoutDiffPaymentIds,
  withoutHoldPaymentId,
  withoutPaymentIds,
  withoutRefundIds,
  withoutTaskPaymentId,
} from './role-hiding.ts';

const ROLES: StaffRole[] = ['admin', 'finance', 'support', 'sales', 'viewer'];

test('only Viewer loses Razorpay payment ids', () => {
  for (const r of ROLES) assert.equal(canSeePaymentIds(r), r !== 'viewer');
  const rows = [{ providerPaymentId: 'pay_ABC123xyz789', n: 1 }];
  assert.equal(withoutPaymentIds('support', rows)[0]?.providerPaymentId, 'pay_ABC123xyz789');
  assert.equal(withoutPaymentIds('viewer', rows)[0]?.providerPaymentId, null);
  assert.equal(rows[0]?.providerPaymentId, 'pay_ABC123xyz789', 'input is not changed');
  assert.equal(withoutHoldPaymentId('viewer', { paymentId: 'pay_X', a: 1 })?.paymentId, null);
  assert.equal(withoutHoldPaymentId('support', { paymentId: 'pay_X' })?.paymentId, 'pay_X');
  assert.equal(withoutHoldPaymentId('viewer', null), null);
  assert.equal(withoutTaskPaymentId('viewer', { providerPaymentId: 'pay_X', s: 'ok' })?.providerPaymentId, null);
});

test('money check differences lose the payment id for Viewer only', () => {
  const d = [{ kind: 'razorpay', payment: 'pay_ABC123xyz789', ref: 'plink_1' }, { kind: 'internal' }];
  // The Razorpay reference is blanked too, not only the payment column (2.25 F7).
  assert.deepEqual(withoutDiffPaymentIds('viewer', d), [{ kind: 'razorpay', payment: '', ref: '' }, { kind: 'internal' }]);
  assert.deepEqual(withoutDiffPaymentIds('admin', d), d);
});

test('bank details only for Admin and Finance', () => {
  for (const r of ROLES) assert.equal(canSeeBankDetails(r), r === 'admin' || r === 'finance');
  const row = { upi: 'ravi@okbank', accountNumber: '123456789012', ifsc: 'HDFC0001234', holderName: 'Ravi K' };
  assert.deepEqual(maskPayoutDestination('finance', row), row);
  for (const r of ['support', 'viewer'] as StaffRole[]) {
    const m = maskPayoutDestination(r, row);
    assert.equal(m.upi, '••••@okbank');
    assert.equal(m.accountNumber, '••9012');
    assert.equal(m.ifsc, null);
    assert.equal(m.holderName, null);
    assert.ok(!JSON.stringify(m).includes('123456789012') && !JSON.stringify(m).includes('ravi@'));
  }
  assert.equal(maskPayoutDestination('viewer', { ...row, upi: '••••@okbank', accountNumber: '••9012' }).accountNumber, '••9012');
  assert.deepEqual(maskPayoutDestination('viewer', { upi: null, accountNumber: null, ifsc: null, holderName: null }).upi, null);
});

test('pay per task refunds lose both the refund id and the payment id for Viewer only', () => {
  const rows = [{ refundRef: 'rfnd_ABC123xyz789', providerPaymentId: 'pay_ABC123xyz789', n: 1 }];
  assert.deepEqual(withoutRefundIds('viewer', rows), [{ refundRef: null, providerPaymentId: null, n: 1 }]);
  for (const r of ['admin', 'finance', 'support', 'sales'] as const) assert.equal(withoutRefundIds(r, rows)[0]?.refundRef, 'rfnd_ABC123xyz789');
  assert.equal(rows[0]?.refundRef, 'rfnd_ABC123xyz789', 'input is not changed');
});
