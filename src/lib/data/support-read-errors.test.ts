import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = readFileSync(new URL('./support.ts', import.meta.url), 'utf8');
const getTicket = src.slice(src.indexOf('export async function getTicket('), src.indexOf('export type PersonSummary'));

test('getTicket throws on a failed ticket or message read instead of showing 404 or an empty thread', () => {
  assert.match(getTicket, /if \(read\.error\) throw new Error/);
  assert.match(getTicket, /if \(m\.error\) throw new Error/);
});
