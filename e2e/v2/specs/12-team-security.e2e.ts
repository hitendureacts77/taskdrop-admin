/**
 * Plan 1.41 area T (staging only): team alerts are per person, Sales sees no money alerts, own-only team numbers,
 * payouts in Needs you, the honest authenticator wording on My security, no dead "available now" tile, and the
 * page matrix for the pages area T touched (5 roles, 1280 and 375 px).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect, adminAs, noSidewaysScroll, settle, SHOTS } from '../lib/fixtures';
import { assert } from '../lib/act';
import { ROLES, SEED, service, type StaffRole } from '../lib/supa';

const AREA = 'team-security';
const STAMP = String(Date.now() % 1_000_000);

const rowOf = (page: Page, title: string) => page.locator('main li.wp5-item', { hasText: title });

async function openAlerts(page: Page, view: 'unread' | 'all' = 'unread') {
  await page.goto(view === 'all' ? '/alerts?view=all' : '/alerts', { waitUntil: 'domcontentloaded' });
  await settle(page);
}

async function insertAlert(kind: string, title: string): Promise<string> {
  const { data, error } = await service().from('admin_alerts').insert({ kind, title, body: 'e2e area T test alert, safe to ignore.' }).select('id').single();
  if (error || !data) throw new Error(`insert alert: ${error?.message ?? 'no row'}`);
  return (data as { id: string }).id;
}

const dropAlert = async (id: string | null) => {
  if (id) await service().from('admin_alerts').delete().eq('id', id);
};

async function shotOf(page: Page, name: string) {
  const file = path.join(SHOTS, AREA, `${name}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, fullPage: true, timeout: 30_000 }).catch(() => {});
  return file;
}

test.describe('team-security: (a) alerts are per person', () => {
  test('Support marks an alert read; Finance still has it unread; Viewer can mark its own', async ({ browser }) => {
    const title = `[e2e] area T alert ${STAMP}`;
    let id: string | null = null;
    try {
      id = await insertAlert('support', title);

      const sup = await adminAs(browser, 'support');
      try {
        await openAlerts(sup.page);
        const row = rowOf(sup.page, title);
        await expect(row, 'support sees the new alert under Unread').toHaveCount(1);
        const btn = row.getByRole('button', { name: /^Mark( \d+)? read$/ });
        await expect(btn).toBeEnabled();
        await btn.click();
        await expect(rowOf(sup.page, title), 'the alert leaves Support Unread').toHaveCount(0, { timeout: 30_000 });
        await openAlerts(sup.page, 'all');
        await expect(rowOf(sup.page, title), 'it stays under All for Support, marked read').toHaveCount(1);
      } finally {
        await sup.context.close();
      }

      const fin = await adminAs(browser, 'finance');
      try {
        await openAlerts(fin.page);
        await expect(rowOf(fin.page, title), 'Finance still has it unread after Support read it').toHaveCount(1);
        await shotOf(fin.page, 'alerts-finance-unread');
      } finally {
        await fin.context.close();
      }

      const vw = await adminAs(browser, 'viewer');
      try {
        await openAlerts(vw.page);
        const row = rowOf(vw.page, title);
        await expect(row, 'Viewer still has it unread').toHaveCount(1);
        const btn = row.getByRole('button', { name: /^Mark( \d+)? read$/ });
        await expect(btn, 'Viewer Mark read is not locked').toBeEnabled();
        await btn.click();
        await expect(rowOf(vw.page, title), 'Viewer marks its own read').toHaveCount(0, { timeout: 30_000 });
      } finally {
        await vw.context.close();
      }

      // Finance is untouched by the Viewer's mark.
      const fin2 = await adminAs(browser, 'finance');
      try {
        await openAlerts(fin2.page);
        await expect(rowOf(fin2.page, title), "Viewer's read mark did not clear Finance").toHaveCount(1);
      } finally {
        await fin2.context.close();
      }
    } finally {
      await dropAlert(id);
    }
  });

  test('Sales sees the support alert but never a money_mismatch alert; Admin sees both', async ({ browser }) => {
    const sTitle = `[e2e] area T alert sales ${STAMP}`;
    const mTitle = `[e2e] area T money mismatch ${STAMP}`;
    let sId: string | null = null;
    let mId: string | null = null;
    try {
      sId = await insertAlert('support', sTitle);
      mId = await insertAlert('money_mismatch', mTitle);

      const sales = await adminAs(browser, 'sales');
      try {
        for (const view of ['unread', 'all'] as const) {
          await openAlerts(sales.page, view);
          await expect(rowOf(sales.page, sTitle), `Sales sees the support alert (${view})`).toHaveCount(1);
          await expect(rowOf(sales.page, mTitle), `Sales never sees the money alert (${view})`).toHaveCount(0);
          const text = await sales.page.locator('main').innerText();
          assert(!text.includes(mTitle), 'money alert title leaked into the Sales page text');
        }
      } finally {
        await sales.context.close();
      }

      const admin = await adminAs(browser, 'admin');
      try {
        await openAlerts(admin.page);
        await expect(rowOf(admin.page, mTitle), 'Admin sees the money alert').toHaveCount(1);
        await expect(rowOf(admin.page, sTitle), 'Admin sees the support alert').toHaveCount(1);
      } finally {
        await admin.context.close();
      }
    } finally {
      await dropAlert(sId);
      await dropAlert(mId);
    }
  });
});

test.describe('team-security: team performance shows only your own row (non-admin)', () => {
  for (const role of ROLES) {
    test(`/team/performance as ${role}`, async ({ browser }) => {
      const w = await adminAs(browser, role);
      try {
        await w.page.goto('/team/performance', { waitUntil: 'domcontentloaded' });
        await settle(w.page);
        const rows = await w.page.locator('main tbody tr').count();
        const text = await w.page.locator('main').innerText();
        await shotOf(w.page, `performance-${role}`);
        if (role === 'admin') {
          expect(rows, 'Admin sees more than one staff row').toBeGreaterThan(1);
          expect(text).not.toContain('Only your own numbers');
        } else {
          expect(rows, `${role} sees exactly one row`).toBe(1);
          expect(text).toContain('Only your own numbers');
        }
      } finally {
        await w.context.close();
      }
    });
  }
});

test.describe('team-security: Needs you payouts, menu, My security, dashboard', () => {
  for (const role of ROLES) {
    test(`/needs-you and the menu as ${role}`, async ({ browser }) => {
      const money = role !== 'sales';
      const w = await adminAs(browser, role);
      try {
        await w.page.goto('/needs-you', { waitUntil: 'domcontentloaded' });
        await settle(w.page);
        const chip = w.page.locator('main a', { hasText: 'Worker payouts' });
        if (money) await expect(chip.first(), 'Worker payouts chip').toBeVisible();
        else await expect(chip, 'Sales has no payout chip').toHaveCount(0);
        const nav = w.page.locator('nav a[href="/payouts"]');
        if (money) expect(await nav.count(), 'Payouts menu item').toBeGreaterThan(0);
        else expect(await nav.count(), 'Sales has no Payouts menu item').toBe(0);

        // The Payouts page itself opens (an old next.config redirect sent /payouts to /money).
        if (money) {
          await w.page.goto('/payouts', { waitUntil: 'domcontentloaded' });
          await settle(w.page);
          expect(new URL(w.page.url()).pathname, 'Payouts is not redirected to Money').toBe('/payouts');
        }

        // The kind filter page loads without an error page for everyone (Sales: just no payout rows).
        w.errors.length = 0;
        await w.page.goto('/needs-you?kind=payout', { waitUntil: 'domcontentloaded' });
        await settle(w.page);
        const body = await w.page.locator('body').innerText();
        expect(body).not.toMatch(/Something went wrong|Application error|Unhandled Runtime Error/i);
        expect(w.errors, 'console errors on ?kind=payout').toEqual([]);
        await shotOf(w.page, `needs-you-payout-${role}`);
      } finally {
        await w.context.close();
      }
    });

    test(`/security as ${role}: test-copy wording, no "(later)" button`, async ({ browser }) => {
      const w = await adminAs(browser, role);
      try {
        await w.page.goto('/security', { waitUntil: 'domcontentloaded' });
        await settle(w.page);
        const text = await w.page.locator('main').innerText();
        expect(text).toMatch(/test copy/i);
        expect(text).not.toContain('Set up authenticator app (later)');
        await expect(w.page.getByRole('button', { name: /Set up authenticator app \(later\)/ })).toHaveCount(0);
        await shotOf(w.page, `security-${role}`);
      } finally {
        await w.context.close();
      }
    });
  }

  test('Dashboard has no "Workers available now" tile for Admin', async ({ browser }) => {
    const w = await adminAs(browser, 'admin');
    try {
      await w.page.goto('/', { waitUntil: 'domcontentloaded' });
      await settle(w.page);
      const text = await w.page.locator('main').innerText();
      expect(text).not.toContain('Workers available now');
      await shotOf(w.page, 'dashboard-admin');
    } finally {
      await w.context.close();
    }
  });
});

/** The pages area T touched. `blocked` = Sales is bounced to the dashboard. */
const PAGES: { path: string; blocked?: boolean }[] = [
  { path: '/' },
  { path: '/needs-you' },
  { path: '/alerts' },
  { path: '/team/performance' },
  { path: '/settings/team', blocked: true },
  { path: '/settings/audit', blocked: true },
  { path: '/settings/health', blocked: true },
  { path: '/settings/integrations', blocked: true },
  { path: '/security' },
];

test.describe('team-security: page matrix (5 roles, 1280 and 375 px)', () => {
  for (const role of ROLES as StaffRole[]) {
    test(`render ${role}`, async ({ browser }) => {
      test.setTimeout(20 * 60_000);
      const bad: string[] = [];
      for (const width of [1280, 375]) {
        const w = await adminAs(browser, role, { width });
        try {
          for (const p of PAGES) {
            w.errors.length = 0;
            await w.page.goto(p.path, { waitUntil: 'domcontentloaded' }).catch((e) => bad.push(`${p.path} ${width}: navigation ${String(e).slice(0, 100)}`));
            await settle(w.page);
            const blocked = role === 'sales' && p.blocked;
            if (blocked) await w.page.waitForURL((u) => u.pathname === '/', { timeout: 20_000 }).catch(() => {});
            const finalPath = new URL(w.page.url()).pathname;
            const tag = `${role} ${p.path} ${width}px`;
            if (blocked && finalPath !== '/') bad.push(`${tag}: Sales not redirected (ended on ${finalPath})`);
            if (!blocked && (finalPath === '/login' || finalPath.startsWith('/not-authorized'))) bad.push(`${tag}: sent to ${finalPath}`);
            const body = await w.page.locator('body').innerText().catch(() => '');
            if (/Something went wrong|Application error|Unhandled Runtime Error/i.test(body)) bad.push(`${tag}: error page`);
            const sw = await noSidewaysScroll(w.page).catch(() => null);
            if (sw && !sw.ok) bad.push(`${tag}: sideways scroll ${sw.scroll} > ${sw.inner}`);
            if (w.errors.length) bad.push(`${tag}: console ${w.errors.length}: ${w.errors[0]}`);
            if (width === 375 || p.path === '/alerts') await shotOf(w.page, `matrix-${role}-${p.path.replace(/[^a-z0-9]+/gi, '-')}-${width}`);
          }
        } finally {
          await w.context.close();
        }
      }
      expect(bad, bad.join('\n')).toEqual([]);
    });
  }
});

test.describe('team-security: flagged content and copyright restores reach Needs you (P8, P9)', () => {
  test('an open report and a countered notice due today show for Support', async ({ browser }) => {
    const reason = `[e2e] area T flagged ${STAMP}`;
    const work = `[e2e] area T restore ${STAMP}`;
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    let reportId: string | null = null;
    let noticeId: string | null = null;
    try {
      const r = await service()
        .from('reports')
        .insert({ reporter_id: SEED(1), target_type: 'task', target_id: crypto.randomUUID(), reason })
        .select('id')
        .single();
      if (r.error || !r.data) throw new Error(`insert report: ${r.error?.message ?? 'no row'}`);
      reportId = (r.data as { id: string }).id;
      const n = await service()
        .from('copyright_notices')
        .insert({ complainant: '[e2e] rights holder', complainant_email: 'e2e@taskdrop.test', work, material: 'e2e test, safe to ignore', status: 'countered', counter_at: new Date().toISOString(), restore_from: today })
        .select('id')
        .single();
      if (n.error || !n.data) throw new Error(`insert notice: ${n.error?.message ?? 'no row'}`);
      noticeId = (n.data as { id: string }).id;

      const w = await adminAs(browser, 'support');
      try {
        await w.page.goto('/needs-you?kind=flag', { waitUntil: 'domcontentloaded' });
        await settle(w.page);
        await expect(w.page.locator('main li', { hasText: reason }), 'open report listed under Flagged content').toHaveCount(1);
        await w.page.goto('/needs-you?kind=copyright', { waitUntil: 'domcontentloaded' });
        await settle(w.page);
        const row = w.page.locator('main li', { hasText: work });
        await expect(row, 'restore listed under Copyright').toHaveCount(1);
        await expect(row).toContainText('Restore material after a counter-notice');
        await shotOf(w.page, 'needs-you-restore-support');
      } finally {
        await w.context.close();
      }
    } finally {
      if (reportId) await service().from('reports').delete().eq('id', reportId);
      if (noticeId) await service().from('copyright_notices').delete().eq('id', noticeId);
    }
  });
});
