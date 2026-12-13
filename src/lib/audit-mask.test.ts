import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditRowsFor } from './audit-mask.ts';

const row = {
  id: 1,
  action: 'payouts.INSERT',
  targetId: '0b9f6a3e-1c2d-4e5f-8a9b-000000000012',
  before: null,
  after: { destination: { upi: 'asha@okaxis', account_number: '123456789012345' }, complainant_email: 'asha@gmail.com', notes: ['call 9845012345'], amount_minor: 50000 },
  detail: 'Asked by asha@gmail.com on 9845012345',
};

const text = (role: 'admin' | 'support' | 'finance' | 'viewer') => JSON.stringify(auditRowsFor(role, [row]));

test('the audit page masks contacts and payment accounts like the export does (2.25 F2)', () => {
  const all = ['asha@gmail.com', '9845012345', 'asha@okaxis', '123456789012345'];
  assert.ok(all.every((v) => text('admin').includes(v)));
  assert.ok(all.every((v) => !text('viewer').includes(v)));
  // Support sees contacts, not payment accounts.
  assert.ok(text('support').includes('asha@gmail.com') && text('support').includes('9845012345'));
  assert.ok(!text('support').includes('asha@okaxis') && !text('support').includes('123456789012345'));
  // Finance sees payment accounts, not contacts.
  assert.ok(text('finance').includes('asha@okaxis') && text('finance').includes('123456789012345'));
  assert.ok(!text('finance').includes('asha@gmail.com') && !text('finance').includes('9845012345'));
});

test('bank fields by name and Razorpay ids follow the role rules', () => {
  const pay = { ...row, after: { ifsc: 'HDFC0001234', holder_name: 'Asha R', provider_ref: 'pay_ABC123xyz789' }, detail: 'refund rfnd_Q1w2E3r4T5' };
  const t = (role: 'admin' | 'finance' | 'support' | 'viewer') => JSON.stringify(auditRowsFor(role, [pay]));
  assert.ok(t('finance').includes('HDFC0001234') && t('finance').includes('Asha R'));
  for (const r of ['support', 'viewer'] as const) assert.ok(!t(r).includes('HDFC0001234') && !t(r).includes('Asha R'), r);
  // Only Viewer loses Razorpay ids.
  assert.ok(t('support').includes('pay_ABC123xyz789') && t('support').includes('rfnd_Q1w2E3r4T5'));
  assert.ok(!t('viewer').includes('pay_ABC123xyz789') && !t('viewer').includes('rfnd_Q1w2E3r4T5'));
});

test('ids, numbers and the row shape stay as they were', () => {
  const [v] = auditRowsFor('viewer', [row]);
  assert.equal(v!.targetId, row.targetId);
  assert.equal((v!.after as { amount_minor: number }).amount_minor, 50000);
  assert.equal(v!.before, null);
  assert.equal(auditRowsFor('admin', [row])[0], row);
});
