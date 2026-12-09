/** Plan 1.41 W: the help page, the "?" box and the dashboard at 375 px, light and dark. STAGING only. */
import path from 'node:path';
import { test, expect, adminAs, noSidewaysScroll, settle, SHOTS } from '../lib/fixtures';
import { JOBS, hiddenFrom } from '../../../src/lib/how-admin-works';
import type { StaffRole } from '../lib/supa';

const THEMES = ['light', 'dark'] as const;
const shot = (n: string) => path.join(SHOTS, 'w-help-375', `${n}.png`);
const BOX_PAGES = ['/disputes', '/payouts', '/settings/switches', '/users'];

for (const role of ['admin', 'viewer', 'sales'] as StaffRole[]) {
  for (const theme of THEMES) {
    test(`w-help-375 ${role} ${theme}`, async ({ browser }) => {
      const w = await adminAs(browser, role, { theme, width: 375 });
      const { page } = w;
      try {
        // 1. /help
        await page.goto('/help', { waitUntil: 'domcontentloaded' });
        await settle(page);
        await expect(page.getByRole('heading', { name: 'How your admin works' }).first()).toBeVisible();
        const sw = await noSidewaysScroll(page);
        expect(sw.ok, `/help sideways ${sw.scroll} > ${sw.inner}`).toBe(true);
        if (role === 'sales') {
          const body = await page.locator('main').innerText();
          for (const j of JOBS.filter((j) => hiddenFrom('sales', j.need))) expect(body, `Sales sees "${j.job}"`).not.toContain(j.job);
        }
        await page.screenshot({ path: shot(`${role}-help-${theme}`), fullPage: true });
        expect(w.errors, 'console errors on /help').toEqual([]);
        if (role === 'sales') return;

        // 2. the "?" box
        for (const p of BOX_PAGES) {
          await page.goto(p, { waitUntil: 'domcontentloaded' });
          await settle(page);
          const btn = page.getByRole('button', { name: 'Help for this page' });
          await expect(btn, `${p} ? button`).toBeVisible();
          const bb = (await btn.boundingBox())!;
          expect(bb.x >= 0 && bb.x + bb.width <= 375 && bb.width >= 32 && bb.height >= 32, `${p} ? size/pos ${JSON.stringify(bb)}`).toBe(true);
          await btn.tap();
          const box = page.getByRole('dialog', { name: 'Help for this page' });
          await expect(box, `${p} box opens`).toBeVisible();
          const r = (await box.boundingBox())!;
          expect(r.x >= 0 && r.x + r.width <= 375 && r.y >= 0, `${p} box cut off ${JSON.stringify(r)}`).toBe(true);
          expect((await noSidewaysScroll(page)).ok, `${p} sideways with box open`).toBe(true);
          await page.screenshot({ path: shot(`${role}-box${p.replace(/\//g, '-')}-${theme}`) });
          await page.keyboard.press('Escape');
          await expect(box, `${p} Escape closes`).toBeHidden();
          await btn.tap();
          await expect(box).toBeVisible();
          await page.mouse.click(10, 500);
          await expect(box, `${p} outside tap closes`).toBeHidden();
        }

        // 3. dashboard
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await settle(page);
        expect(await page.locator('body').innerText()).not.toMatch(/couldn.t load/i);
        const d = await noSidewaysScroll(page);
        expect(d.ok, `dashboard sideways ${d.scroll} > ${d.inner}`).toBe(true);
        await page.screenshot({ path: shot(`${role}-dashboard-${theme}`), fullPage: true });
        expect(w.errors, 'console errors').toEqual([]);
      } finally {
        await w.context.close();
      }
    });
  }
}
