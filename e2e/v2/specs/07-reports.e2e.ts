 
import { test, adminAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { assert, check, shot } from '../lib/act';
import { SEED, customer, must, dropTask } from '../lib/supa';

const AREA = 'reports';

test.describe('reports: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

/** The number on a tile whose label matches. */
async function tileNumber(page: import('@playwright/test').Page, label: RegExp): Promise<{ n: number; text: string }> {
  const t = await page.locator('.v2-tile').filter({ hasText: label }).first().innerText().catch(() => '');
  const m = t.replace(/[₹,]/g, '').match(/\b(\d+(?:\.\d+)?)\b/);
  return { n: m ? Number(m[1]) : NaN, text: t.replace(/\s+/g, ' ').slice(0, 80) };
}

test.describe('reports: (b) and (c)', () => {
  test('A new job changes the jobs tile on Business reports', async ({ browser }) => {
    await check({ area: AREA, feature: 'New jobs change the tiles', fid: 'F170', direction: 'customer→admin' }, async () => {
      const w = await adminAs(browser, 'admin');
      await w.page.goto('/reports?days=7');
      await settle(w.page);
      const labels = await w.page.locator('.v2-tile').allInnerTexts();
      const jobLabel = /jobs posted|new jobs|posted/i;
      const before = await tileNumber(w.page, jobLabel);
      const p = await customer(SEED(19));
      const task = await must<{ id: string }>(p, 'tasks/createTask', { pillar: 'services', title: '[e2e] admin v2 reports', description: 'End-to-end test of the business reports. Safe to ignore.', benchmarkMinor: 20000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
      try {
        await w.page.reload();
        await settle(w.page);
        const after = await tileNumber(w.page, jobLabel);
        const ev = await shot(w.page, AREA, 'reports-after-job');
        assert(!Number.isNaN(before.n), `no jobs tile found; tiles: ${labels.map((l) => l.split('\n')[0]).join(' | ')}`);
        assert(after.n > before.n, `jobs tile did not move: "${before.text}" → "${after.text}"`);
        return `"${before.text}" → "${after.text}"; ${ev}`;
      } finally {
        await w.context.close();
        await dropTask(task.id);
      }
    });
  });

  test('The report CSV downloads', async ({ browser }) => {
    await check({ area: AREA, feature: 'Report CSV download', fid: 'F175', direction: 'admin' }, async () => {
      const w = await adminAs(browser, 'admin');
      await w.page.goto('/reports');
      const res = await w.page.request.get('/api/reports/export?days=30');
      const body = await res.text();
      await w.context.close();
      assert(res.ok(), `export answered ${res.status()}`);
      assert(/text\/csv/.test(res.headers()['content-type'] ?? '') && body.split('\n').length > 2, `not a CSV (${res.headers()['content-type']}, ${body.length} bytes)`);
      return `200 text/csv, ${body.split('\n').length} lines, header "${body.split('\n')[0]!.slice(0, 80)}"`;
    });
  });

  test('Sales is bounced from Business reports and its CSV', async ({ browser }) => {
    await check({ area: AREA, feature: 'Sales cannot see Business reports', fid: 'F170', direction: 'role' }, async () => {
      const w = await adminAs(browser, 'sales');
      await w.page.goto('/reports');
      await settle(w.page);
      const path = new URL(w.page.url()).pathname;
      const res = await w.page.request.get('/api/reports/export?days=30', { maxRedirects: 0 });
      const navHas = await w.page.locator('nav a[href="/reports"]').count();
      await w.context.close();
      assert(path === '/', `Sales stayed on ${path}`);
      assert(!res.ok() || !(res.headers()['content-type'] ?? '').includes('csv'), `Sales got the CSV (${res.status()})`);
      assert(navHas === 0, 'Business reports is in the Sales menu');
      return `/reports → ${path}; export → ${res.status()}; not in the Sales menu`;
    });
  });
});
