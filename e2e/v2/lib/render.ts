 
/**
 * Part (a) of every area spec: open each page as each staff role, screenshot it at 1280 and 375 px
 * in light and dark, and check no console errors, no sideways scroll and the role rules
 * (Sales has no money or settings pages, Viewer has every action locked).
 *
 * SHOTS=full (default) : Admin in all four looks, Viewer at 1280 light + 375 dark, the other roles at 1280 light.
 * SHOTS=quick          : every role at 1280 light only.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Browser } from '@playwright/test';
import { adminAs, noSidewaysScroll, settle, slug, SHOTS } from './fixtures';
import { ROLES, type StaffRole } from './supa';

export type Route = { path: string; name: string; money?: boolean; settings?: boolean };

type Look = { width: number; theme: 'light' | 'dark' };
const ALL: Look[] = [
  { width: 1280, theme: 'light' },
  { width: 1280, theme: 'dark' },
  { width: 375, theme: 'light' },
  { width: 375, theme: 'dark' },
];

export function looksFor(role: StaffRole): Look[] {
  if (process.env.SHOTS === 'quick') return [ALL[0]!];
  if (role === 'admin') return ALL;
  if (role === 'viewer') return [ALL[0]!, ALL[3]!];
  return [ALL[0]!];
}

export type PageResult = {
  area: string;
  role: StaffRole;
  route: string;
  width: number;
  theme: string;
  finalPath: string;
  shot: string | null;
  consoleErrors: string[];
  sideways: { scroll: number; inner: number; ok: boolean } | null;
  crashed: boolean;
  enabledActions: string[];
  lockedActions: number;
  problems: string[];
};

const OUT = path.resolve(__dirname, '..', 'results');

/** Button texts that are navigation or view controls, not changes. */
const NOT_ACTIONS = /^(search|filter|filters|clear|close|cancel|copy|menu|more|show|hide details|next|previous|prev|back|open|view|apply|reset|go|refresh|retry|load more|export|download|csv|light|dark|theme|expand|collapse|all|today|7 days|30 days|90 days|week|month|year|\d+|«|»|‹|›|×|pause|resume|everything|jobs|money|people|help & safety)$/i;

export async function renderRoutes(browser: Browser, area: string, role: StaffRole, routes: Route[]): Promise<PageResult[]> {
  const results: PageResult[] = [];
  for (const look of looksFor(role)) {
    const w = await adminAs(browser, role, { theme: look.theme, width: look.width });
    try {
      for (const r of routes) {
        w.errors.length = 0;
        const problems: string[] = [];
        let crashed = false;
        try {
          await w.page.goto(r.path, { waitUntil: 'domcontentloaded' });
          await settle(w.page);
        } catch (e) {
          problems.push(`navigation failed: ${String(e).slice(0, 160)}`);
        }
        const blocked = role === 'sales' && (r.money || r.settings);
        if (blocked) {
          // The server refuses at once, but behind the (dashboard) loading boundary the refusal is a streamed
          // redirect: HTTP 200 with the "Loading…" shell and <meta http-equiv="refresh" content="1;url=/">, no page
          // data. The address changes only once the client acts on it (4-10 s under load), which made this check
          // flaky in pass 1. Wait for the bounce to land instead of reading the address after network-idle.
          await w.page.waitForURL((u) => u.pathname === '/', { timeout: 20_000 }).catch(() => {});
        }
        const finalPath = new URL(w.page.url()).pathname;
        if (blocked && finalPath !== '/') problems.push(`Sales was not bounced from ${r.path} (ended on ${finalPath})`);
        if (!blocked && (finalPath === '/login' || finalPath.startsWith('/not-authorized'))) problems.push(`sent to ${finalPath}`);
        const body = (await w.page.locator('body').innerText().catch(() => '')) || '';
        if (/Something went wrong|Application error|Unhandled Runtime Error/i.test(body)) {
          crashed = true;
          problems.push('error page shown');
        }
        if (/\b404\b.*(not found|could not be found)/i.test(body)) problems.push('404 page shown');
        const v2 = await w.page.locator('html[data-v2="on"]').count();
        if (!v2) problems.push('v2 look is off (html[data-v2] missing)');
        const sideways = await noSidewaysScroll(w.page).catch(() => null);
        if (sideways && !sideways.ok) problems.push(`sideways scroll ${sideways.scroll} > ${sideways.inner}`);
        const { enabled, locked } = await w.page
          .evaluate((skip) => {
            const re = new RegExp(skip, 'i');
            const root = document.querySelector('main') ?? document.body;
            const enabled: string[] = [];
            let locked = 0;
            root.querySelectorAll('button').forEach((b) => {
              const form = b.closest('form');
              if (form && (form.getAttribute('method') ?? '').toLowerCase() === 'get') return;
              if (b.closest('nav, header, .v2-modal, [role="tablist"]')) return;
              const t = (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
              if (!t || re.test(t)) return;
              if (b.disabled || b.getAttribute('aria-disabled') === 'true') locked++;
              else enabled.push(t.slice(0, 40));
            });
            return { enabled, locked };
          }, NOT_ACTIONS.source)
          .catch(() => ({ enabled: [] as string[], locked: 0 }));
        if (role === 'viewer' && enabled.length) problems.push(`Viewer has enabled actions: ${[...new Set(enabled)].slice(0, 6).join(' | ')}`);
        const errs = [...w.errors];
        if (errs.length) problems.push(`${errs.length} console error(s)`);
        const file = path.join(SHOTS, area, `${role}-${slug(r.path)}-${look.width}-${look.theme}.png`);
        let shot: string | null = null;
        try {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          await w.page.screenshot({ path: file, fullPage: look.width >= 1000, timeout: 30_000 });
          shot = path.relative(path.resolve(__dirname, '..'), file).replace(/\\/g, '/');
        } catch {
          problems.push('screenshot failed');
        }
        results.push({ area, role, route: r.path, width: look.width, theme: look.theme, finalPath, shot, consoleErrors: errs, sideways, crashed, enabledActions: [...new Set(enabled)], lockedActions: locked, problems });
      }
    } finally {
      await w.context.close();
    }
  }
  fs.mkdirSync(OUT, { recursive: true });
  // One file per area and role, so roles can run in parallel workers.
  fs.writeFileSync(path.join(OUT, `render-${area}-${role}.json`), JSON.stringify(results, null, 1));
  return results;
}

/** Registers one render test per role for an area. Problems are collected, then asserted. */
export function renderTests(test: typeof import('@playwright/test').test, area: string, routes: () => Promise<Route[]> | Route[]) {
  for (const role of ROLES) {
    test(`(a) render ${area} as ${role}`, async ({ browser }) => {
      test.setTimeout(30 * 60_000);
      // RESUME=1 skips an area and role that already has its result file.
      if (process.env.RESUME === '1' && fs.existsSync(path.join(OUT, `render-${area}-${role}.json`))) test.skip(true, 'already rendered');
      const list = await routes();
      const res = await renderRoutes(browser, area, role, list);
      const bad = res.filter((r) => r.problems.length).map((r) => `${r.route} ${r.width}/${r.theme}: ${r.problems.join('; ')}`);
      test.info().annotations.push({ type: 'render', description: `${res.length} page looks, ${bad.length} with problems` });
      if (bad.length) throw new Error(`${bad.length} problem page(s):\n${[...new Set(bad)].slice(0, 30).join('\n')}`);
    });
  }
}
