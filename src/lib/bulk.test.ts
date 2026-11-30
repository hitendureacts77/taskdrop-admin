import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bulkIds, bulkMessage } from './bulk.ts';

const a = '0b9f6a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const b = '1b9f6a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

test('ids are read once each, in order', () => {
  assert.deepEqual(bulkIds(`${a}, ${b.toUpperCase()},${a},`), [a, b]);
});

test('nothing, too many, or a bad id is refused in words', () => {
  assert.equal(bulkIds(''), 'Select at least one first.');
  assert.equal(bulkIds(null), 'Select at least one first.');
  assert.equal(bulkIds(`${a},${b}`, 1), 'At most 1 at a time.');
  assert.equal(typeof bulkIds(`${a},all`), 'string');
});

test('the message says how many changed and why the rest did not', () => {
  assert.equal(bulkMessage(2, 2, null, 'dismissed'), '2 dismissed.');
  assert.equal(bulkMessage(1, 2, 'That report is already handled.', 'dismissed'), '1 of 2 dismissed. The rest: That report is already handled.');
  assert.equal(bulkMessage(0, 2, null, 'dismissed'), 'None dismissed.');
});
