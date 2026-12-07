import assert from 'node:assert/strict';
import { test } from 'node:test';
import { disputeSince } from './event-time.ts';

test('waiting since uses when the dispute was opened, not the last task update', () => {
  assert.equal(disputeSince('2026-10-20T05:00:00Z', '2026-11-13T05:00:00Z'), '2026-10-20T05:00:00Z');
  assert.equal(disputeSince(null, '2026-11-13T05:00:00Z'), '2026-11-13T05:00:00Z');
  assert.equal(disputeSince(undefined, '2026-11-13T05:00:00Z'), '2026-11-13T05:00:00Z');
});
