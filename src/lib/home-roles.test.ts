// node --experimental-strip-types --test src/lib/home-roles.test.ts
//
// Runs the real Home page (src/app/(dashboard)/page.tsx) once per staff role with every read replaced by a counter, so a
// role that may not see company money can never again be sent to the database for it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
import * as roles from './staff-roles.ts';
import * as settleModule from './settle.ts';

const file = new URL('../app/(dashboard)/page.tsx', import.meta.url);
const MONEY_READS = ['getEarningsSeries', 'getAllTimeEarnings', 'getMoneySettings', 'getEscrowTotals', 'getMoneyHeld', 'getLatestMovements', 'getNavCounts'];
const MONEY_PARTS = ['V2Dashboard', 'DashboardView', 'SystemHealthCard', 'DevicesToolsCard'];

type El = { type: unknown; props: Record<string, unknown> };
type Page = (p: { searchParams: Promise<Record<string, string>> }) => Promise<El>;

/** Names of every component in the returned tree, props included (Home hands whole cards over as props). */
function namesIn(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) for (const n of node) namesIn(n, out);
  else if (node && typeof node === 'object' && 'props' in node && 'type' in node) {
    const el = node as El;
    out.push(typeof el.type === 'function' ? el.type.name : String(el.type));
    for (const v of Object.values(el.props)) namesIn(v, out);
  }
  return out;
}

async function openHome(role: roles.StaffRole, v2: boolean, refuseMoney = false) {
  const reads: string[] = [];
  const read = (name: string) => async () => {
    reads.push(name);
    if (refuseMoney && MONEY_READS.includes(name)) throw new Error('Admins only');
    return name === 'getNavCounts' ? { disputes: 0, refunds: 0, support: 0 } : {};
  };
  // Any name a stubbed module is asked for is a component of that name, unless it is listed here.
  const stub = (known: Record<string, unknown> = {}) =>
    new Proxy(known, { get: (t, k: string) => (k in t ? t[k] : k === '__esModule' ? true : { [k]: () => null }[k]) });
  const el = (type: unknown, props: Record<string, unknown>): El => ({ type, props });
  const modules: Record<string, unknown> = {
    react: { Suspense: function Suspense() {} },
    'react/jsx-runtime': { jsx: el, jsxs: el, Fragment: 'Fragment' },
    '@/lib/staff-roles': roles,
    '@/lib/settle': settleModule,
    '@/lib/data': Object.fromEntries([['requireAdmin', async () => ({ id: 'u', email: null, staffRole: role, notify: true })], ...[...MONEY_READS, 'getTodayCounts'].map((n) => [n, read(n)])]),
    '@/lib/earnings': { parseRange: () => 'month', getEarningsSeries: read('getEarningsSeries') },
    '@/lib/v2-gate-server': { getV2: async () => v2, getHideTestData: async () => false },
    '@/components/v2/dashboard/data': { getDevSignInOn: async () => false },
  };
  const js = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports: { default?: Page } = {};
  new Function('require', 'exports', js)((id: string) => modules[id] ?? stub(), exports);
  const tree = await exports.default!({ searchParams: Promise.resolve({}) });
  return { reads, shown: namesIn(tree) };
}

for (const v2 of [true, false]) {
  const look = v2 ? 'v2' : 'classic';
  for (const { value: role, label } of roles.STAFF_ROLES) {
    test(`Home (${look}) for ${label}`, async () => {
      const { reads, shown } = await openHome(role, v2);
      assert.ok(reads.includes('getTodayCounts'));
      if (role === 'sales') {
        assert.deepEqual(reads, ['getTodayCounts'], 'Sales must not ask for any company money');
        assert.deepEqual(shown, [v2 ? 'V2SalesDashboard' : 'SalesDashboardView']);
      } else {
        for (const r of MONEY_READS) assert.ok(reads.includes(r), `${label} reads ${r}`);
        for (const c of [v2 ? 'V2Dashboard' : 'DashboardView', 'SystemHealthCard', 'DevicesToolsCard']) assert.ok(shown.includes(c), c);
      }
      assert.equal(MONEY_PARTS.some((c) => shown.includes(c)), role !== 'sales');
    });
  }
}

test('Home (v2) still opens when the database refuses every money read (9 Dec, "Admins only")', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { shown } = await openHome('admin', true, true);
  assert.ok(shown.includes('V2Dashboard'));
});
