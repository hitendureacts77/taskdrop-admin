// node --experimental-strip-types --test src/lib/signin-gate.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { holdMs, signInGate, type GateDb } from './signin-gate.ts';

/** Password-auth's own counting (migration 088), kept in memory: 8 wrong a name, 40 wrong an address. */
function world(staff: string[]) {
  const wrong = new Map<string, number>();
  let fromPanel = 0;
  const db: GateDb = {
    isStaff: async (u) => staff.includes(u),
    waitMinutes: async (u) => ((wrong.get(u) ?? 0) >= 8 ? 15 : null),
    recordWrong: async (u) => void wrong.set(u, (wrong.get(u) ?? 0) + 1),
  };
  /** One wrong try at the panel, as route.ts plays it out. */
  const tryWrong = async (u: string) => {
    const a = await signInGate(u, db);
    if (a !== 'forward') return a;
    if ((wrong.get(u) ?? 0) >= 8 || fromPanel >= 40) return 'locked';
    wrong.set(u, (wrong.get(u) ?? 0) + 1);
    fromPanel += 1;
    return 'wrong';
  };
  return { db, tryWrong, panelLocked: () => fromPanel >= 40, fromPanel: () => fromPanel };
}

test('F6: any number of wrong tries on made-up names never locks the panel address', async () => {
  const w = world(['boss']);
  for (let i = 0; i < 500; i++) await w.tryWrong(`nobody${i}`);
  assert.equal(w.fromPanel(), 0);
  assert.equal(w.panelLocked(), false);
  assert.equal(await signInGate('boss', w.db), 'forward');
});

test('a staff name and a made-up name get the same answers, lock included', async () => {
  const w = world(['boss']);
  const a: string[] = [];
  const b: string[] = [];
  for (let i = 0; i < 10; i++) {
    a.push(await w.tryWrong('boss'));
    b.push(await w.tryWrong('nobody'));
  }
  assert.deepEqual(a, b);
  assert.deepEqual(a.slice(7), ['wrong', 'locked', 'locked']);
});

test('a failed staff read forwards (staff are not locked out); a failed lock read refuses', async () => {
  const w = world([]);
  const down = async () => {
    throw new Error('down');
  };
  assert.equal(await signInGate('x', { ...w.db, isStaff: down }), 'forward');
  assert.equal(await signInGate('x', { ...w.db, waitMinutes: down }), 'busy');
  assert.equal(await signInGate('x', { ...w.db, recordWrong: down }), 'busy');
});

test('every refusal is held to the same least time', () => {
  assert.equal(holdMs(1000, 1200, 1500), 1300);
  assert.equal(holdMs(1000, 4000, 1500), 0);
  assert.equal(holdMs(1000, 900, 1500), 1500);
});

test('the route asks the gate before password-auth and never passes its lock sentence on', () => {
  const src = readFileSync(new URL('../app/api/auth/password/route.ts', import.meta.url), 'utf8');
  assert.ok(src.indexOf('await signInGate(') > 0 && src.indexOf('await signInGate(') < src.indexOf('await fetch(FN'));
  assert.ok(!src.includes('out.error'));
});
