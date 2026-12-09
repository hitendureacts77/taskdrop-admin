import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { V2_NAV } from '../components/v2/nav.ts';
import { helpFor, PAGE_HELP } from './page-help.ts';

const root = new URL('../app/(dashboard)/', import.meta.url);

function routes(dir: URL, prefix = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (!statSync(new URL(name, dir)).isDirectory()) {
      if (name === 'page.tsx') out.push(prefix || '/');
      continue;
    }
    const seg = name.startsWith('(') ? '' : `/${name}`;
    out.push(...routes(new URL(`${name}/`, dir), prefix + seg));
  }
  return out;
}

test('every admin page has a help text, except the dashboard', () => {
  const all = routes(root);
  assert.ok(all.length > 30);
  for (const r of all) {
    if (r === '/') continue;
    assert.ok(PAGE_HELP[r], `${r} has no help text`);
  }
});

test('every menu item and settings tab has a help text', () => {
  for (const g of V2_NAV) for (const i of g.items) if (i.href !== '/') assert.ok(helpFor(i.href), `${i.href} has no help`);
  for (const h of ['/settings/team', '/settings', '/settings/switches', '/settings/rules', '/settings/controls', '/settings/replies', '/settings/integrations', '/settings/health', '/settings/audit', '/security']) {
    assert.ok(helpFor(h), h);
  }
});

test('help for a detail page and the dashboard', () => {
  assert.equal(helpFor('/users/abc-123'), PAGE_HELP['/users/[id]']);
  assert.equal(helpFor('/support/replies'), PAGE_HELP['/support/replies']);
  assert.equal(helpFor('/'), null);
});

test('texts stay short and plain', () => {
  for (const [r, h] of Object.entries(PAGE_HELP)) {
    for (const t of [h.what, h.todo, h.who]) {
      assert.ok(t.length > 10 && t.length < 260, `${r} text length`);
      assert.ok(!/supabase|rpc|migration|wallet|top-up|poster/i.test(t), `${r} has a tech or ended word`);
    }
  }
});

test('How your admin works: Sales sees no money or settings jobs; every job has a who', async () => {
  const { JOBS, hiddenFrom } = await import('./how-admin-works.ts');
  assert.equal(JOBS.length, 15);
  for (const j of JOBS) assert.ok(j.who && j.path.includes('>'), j.job);
  const forSales = JOBS.filter((j) => !hiddenFrom('sales', j.need));
  assert.ok(forSales.length >= 5 && forSales.every((j) => j.need === 'all'));
  assert.equal(JOBS.filter((j) => !hiddenFrom('finance', j.need)).length, 15);
});
