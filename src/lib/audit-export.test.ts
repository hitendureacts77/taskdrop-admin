import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUDIT_HEAD, auditExportRows } from './audit-export.ts';
import { toCsv } from './csv.ts';

const row = {
  id: 7,
  at: '2026-11-05T10:00:00Z',
  actorName: '=Asha',
  action: 'payouts.export',
  table: 'event',
  targetId: 'payouts:all',
  before: null,
  after: null,
  detail: 'filters: none',
  personName: null,
  taskTitle: null,
};

test('audit lines are written in plain words, one cell per heading, formulas defused', () => {
  const rows = auditExportRows([row], { 'payouts.export': 'Exported the withdrawals' }, 'admin');
  assert.equal(rows[0]!.length, AUDIT_HEAD.length);
  assert.equal(rows[0]![0], '2026-11-05 15:30');
  assert.equal(rows[0]![3], 'Exported the withdrawals');
  assert.ok(toCsv(AUDIT_HEAD, rows).includes(",'=Asha,"));
});

test('contacts and payment accounts inside a line are masked for roles that may not see them', () => {
  const line = { ...row, table: 'payouts', action: 'payouts.INSERT', targetId: '0b9f6a3e-1c2d-4e5f-8a9b-000000000012', detail: 'asha@gmail.com 9845012345 asha@okaxis 123456789012345' };
  const cells = (role: 'admin' | 'support' | 'finance' | 'viewer') => JSON.stringify(auditExportRows([line], {}, role));
  assert.ok(['asha@gmail.com', '9845012345', 'asha@okaxis', '123456789012345'].every((v) => cells('admin').includes(v)));
  assert.ok(['asha@gmail.com', '9845012345', 'asha@okaxis', '123456789012345'].every((v) => !cells('viewer').includes(v)));
  assert.ok(cells('support').includes('9845012345') && !cells('support').includes('asha@okaxis') && !cells('support').includes('123456789012345'));
  assert.ok(cells('finance').includes('asha@okaxis') && !cells('finance').includes('9845012345') && !cells('finance').includes('asha@gmail.com'));
  // Ids keep their digits.
  assert.ok(cells('viewer').includes('0b9f6a3e-1c2d-4e5f-8a9b-000000000012'));
});
