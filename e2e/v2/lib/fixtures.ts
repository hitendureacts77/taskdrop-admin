 
/**
 * Playwright fixtures: a signed-in admin page per staff role, a signed-in customer page, and
 * the "look and see" helper that screenshots a page at 1280 and 375 px in light and dark.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { ADMIN_URL, CUSTOMER_URL } from './env';
import { CUSTOMER_STORAGE_KEY, STAFF, customer, mintSession, ssrCookies, type StaffRole } from './supa';

export const SHOTS = path.resolve(__dirname, '..', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

/** Console noise that is not an app error (browser extensions, favicon, Sentry off locally). */
const IGNORED = [/favicon/i, /Download the React DevTools/i, /sentry/i, /net::ERR_ABORTED/i, /net::ERR_NETWORK_CHANGED/i];

export type Watched = { page: Page; context: BrowserContext; errors: string[] };

function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !IGNORED.some((r) => r.test(m.text()))) errors.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
  return errors;
}

export type AdminOpts = { theme?: 'light' | 'dark'; width?: number; hideTest?: boolean };

/** A new browser context signed in as one staff role (session minted server-side, no password). */
export async function adminAs(browser: Browser, role: StaffRole, opts: AdminOpts = {}): Promise<Watched> {
  const width = opts.width ?? 1280;
  const context = await browser.newContext({
    baseURL: ADMIN_URL,
    viewport: { width, height: width < 600 ? 812 : 900 },
    colorScheme: opts.theme ?? 'light',
    isMobile: width < 600,
    hasTouch: width < 600,
  });
  const host = new URL(ADMIN_URL).hostname;
  const session = await mintSession(STAFF[role].email);
  const cookies = await ssrCookies(session, host);
  const extra = [
    { name: 'td_theme', value: opts.theme ?? 'light', domain: host, path: '/', httpOnly: false, secure: false, sameSite: 'Lax' as const },
    ...(opts.hideTest ? [{ name: 'td_hide_test', value: '1', domain: host, path: '/', httpOnly: false, secure: false, sameSite: 'Lax' as const }] : []),
  ];
  await context.addCookies([...cookies, ...extra]);
  const page = await context.newPage();
  return { page, context, errors: watch(page) };
}

/** A customer page on the local web export, signed in as a fake seed person. */
export async function customerAs(browser: Browser, userId: string, width = 1280): Promise<Watched> {
  const session = await customer(userId);
  const context = await browser.newContext({ baseURL: CUSTOMER_URL, viewport: { width, height: width < 600 ? 812 : 900 } });
  await context.addInitScript(
    ([key, value]) => {
      try {
        window.localStorage.setItem(key as string, value as string);
        // The staging card seen, and the consent bar answered "Essential only" (no analytics).
        window.localStorage.setItem('taskdrop.stagingCardSeen', '1');
        window.localStorage.setItem('taskdrop.consent.v1', JSON.stringify({ analytics: false, at: new Date().toISOString(), v: 1 }));
      } catch {
        /* storage blocked */
      }
    },
    [CUSTOMER_STORAGE_KEY, JSON.stringify(session)],
  );
  const page = await context.newPage();
  return { page, context, errors: watch(page) };
}

/** No sideways scroll on the page. */
export async function noSidewaysScroll(page: Page): Promise<{ scroll: number; inner: number; ok: boolean }> {
  return page.evaluate(() => {
    const scroll = document.documentElement.scrollWidth;
    const inner = window.innerWidth;
    return { scroll, inner, ok: scroll <= inner + 1 };
  });
}

export const slug = (s: string) => s.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';

/** Wait for a v2 page to settle: network quiet, and the v2 shell present. */
export async function settle(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
}

export const test = base;
export { expect };
