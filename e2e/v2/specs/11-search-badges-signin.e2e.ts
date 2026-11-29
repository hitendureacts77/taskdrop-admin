/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { ADMIN_URL } from '../lib/env';
import { Blocked, assert, check, shot } from '../lib/act';
import { SEED, api, customer, service } from '../lib/supa';

const AREA = 'search-badges-signin';

test.describe('search-badges-signin: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

const badgeOf = async (page: import('@playwright/test').Page, href: string) => {
  const t = await page.locator(`nav a[href="${href}"]`).first().innerText().catch(() => '');
  return Number(t.match(/(\d+)\s*$/m)?.[1] ?? t.match(/\b(\d+)\b/)?.[1] ?? 0);
};

test.describe('search-badges-signin: (b) and (c)', () => {
  test('The Help requests badge goes up after a customer asks for help', async ({ browser }) => {
    await check({ area: AREA, feature: 'Sidebar badge rises after a customer action', fid: 'F030', direction: 'customer→admin' }, async () => {
      const w = await adminAs(browser, 'support');
      await w.page.goto('/');
      await settle(w.page);
      const before = await badgeOf(w.page, '/support');
      const t = await api(await customer(SEED(29)), 'support/openTicket', { category: 'other', body: `e2e v2 badge test ${Date.now()}: staging, please ignore.` });
      assert(t.ok, `openTicket refused: ${t.error?.message}`);
      await w.page.reload();
      await settle(w.page);
      const after = await badgeOf(w.page, '/support');
      const ev = await shot(w.page, AREA, 'badge-after');
      await w.context.close();
      assert(after > before, `Help requests badge ${before} → ${after}`);
      return `Help requests badge ${before} → ${after}; ${ev}`;
    });
  });

  test('A withdrawal can be found by name and by amount', async ({ browser }) => {
    await check({ area: AREA, feature: 'Search finds withdrawals by name / amount', fid: 'F193', direction: 'admin' }, async () => {
      const { data } = await service().from('payouts').select('id, user_id, amount_minor').eq('status', 'requested').order('created_at', { ascending: false }).limit(1);
      const p = (data ?? [])[0] as any;
      if (!p) throw new Blocked('no requested withdrawal on staging');
      const { data: prof } = await service().from('profiles').select('display_name').eq('id', p.user_id).single();
      const name = String(prof?.display_name ?? '').split(' ')[0]!;
      const amount = String(p.amount_minor / 100);
      const w = await adminAs(browser, 'finance');
      const found: Record<string, boolean> = {};
      for (const q of [name, amount]) {
        await w.page.goto(`/search?q=${encodeURIComponent(q)}`);
        await settle(w.page);
        found[q] = (await w.page.locator(`a[href="/payouts/${p.id}"]`).count()) > 0;
      }
      const ev = await shot(w.page, AREA, 'search-amount');
      await w.context.close();
      assert(found[name] || found[amount], `withdrawal ${p.id} not found by "${name}" nor "${amount}"`);
      assert(found[name] && found[amount], `found by name ${found[name]}, by amount ${found[amount]}`);
      return `withdrawal ${p.id}: by name "${name}" ${found[name]}, by amount "${amount}" ${found[amount]}; ${ev}`;
    });
  });

  test('Typeahead: Admin sees payouts, Sales does not', async ({ browser }) => {
    await check({ area: AREA, feature: 'Typeahead by role', fid: 'F194', direction: 'role' }, async () => {
      const { data } = await service().from('payouts').select('user_id').eq('status', 'requested').limit(1);
      const uid = (data ?? [])[0]?.user_id;
      const { data: prof } = await service().from('profiles').select('display_name').eq('id', uid).single();
      const q = String(prof?.display_name ?? 'kiran').split(' ')[0]!;
      const titles: Record<string, string[]> = {};
      for (const role of ['admin', 'sales'] as const) {
        const w = await adminAs(browser, role);
        await w.page.goto('/');
        const res = await w.page.request.get(`/api/search?q=${encodeURIComponent(q)}`);
        const j = (await res.json().catch(() => ({}))) as any;
        titles[role] = (j.groups ?? []).map((g: any) => `${g.title}(${g.items.length})`);
        if (role === 'admin') {
          await w.page.keyboard.press('/');
          await w.page.keyboard.type(q, { delay: 60 });
          await w.page.waitForTimeout(1500);
          await shot(w.page, AREA, 'typeahead-admin');
        }
        await w.context.close();
      }
      const salesMoney = titles.sales!.some((t) => /payout|withdraw|refund|money/i.test(t));
      assert(!salesMoney, `Sales typeahead shows money groups: ${titles.sales!.join(', ')}`);
      assert(titles.admin!.some((t) => /payout|withdraw/i.test(t)), `Admin typeahead has no payouts group for "${q}": ${titles.admin!.join(', ')}`);
      return `"${q}": admin ${titles.admin!.join(', ')}; sales ${titles.sales!.join(', ')}`;
    });
  });

  test('Hide test data drops fake people from search', async ({ browser }) => {
    await check({ area: AREA, feature: 'Hide test data in search', fid: 'F020', direction: 'admin' }, async () => {
      const counts: number[] = [];
      for (const hideTest of [false, true]) {
        const w = await adminAs(browser, 'admin', { hideTest });
        await w.page.goto('/search?q=kiran');
        await settle(w.page);
        counts.push(await w.page.locator('a[href^="/users/fa4e0001-"]').count());
        if (hideTest) await shot(w.page, AREA, 'search-hide-test');
        await w.context.close();
      }
      assert(counts[0]! > 0, 'no fake person found for "kiran" with test data shown');
      assert(counts[1] === 0, `${counts[1]} fake people still listed with Hide test data on`);
      return `fake people for "kiran": shown ${counts[0]}, hidden ${counts[1]}`;
    });
  });

  test('/login carries the v2 gate attribute (signed out)', async ({ browser }) => {
    await check({ area: AREA, feature: '/login gate attribute', fid: 'F001', direction: 'admin' }, async () => {
      const ctx = await browser.newContext({ baseURL: ADMIN_URL });
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await page.goto('/login');
      await settle(page);
      const v2 = await page.locator('html').getAttribute('data-v2');
      const ev = await shot(page, AREA, 'login');
      await page.goto('/payouts');
      const bounced = new URL(page.url()).pathname;
      await ctx.close();
      assert(v2 === 'on', `html[data-v2] is ${v2}`);
      assert(bounced === '/login', `signed-out /payouts went to ${bounced}`);
      return `data-v2="on"; signed-out /payouts → /login; console errors ${errors.length}; ${ev}`;
    });
  });
});
