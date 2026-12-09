import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settle } from './settle.ts';

test('settle returns the value, or null when the read throws', async () => {
  assert.equal(await settle('ok', Promise.resolve(5)), 5);
  const orig = console.error;
  console.error = () => {};
  try {
    assert.equal(await settle('bad', Promise.reject(new Error('Admins only'))), null);
  } finally {
    console.error = orig;
  }
});
