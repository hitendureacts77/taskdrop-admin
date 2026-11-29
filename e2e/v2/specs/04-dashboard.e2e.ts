/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { Blocked, assert, check, confirmAct, shot } from '../lib/act';
import { SEED, api, customer, moneyFn, must, service, until, dropTask } from '../lib/supa';
import { CUSTOMER_URL } from '../lib/env';

const AREA = 'dashboard';
const POSTER = '5eed0000-0000-4000-8000-000000000001';
const WORKER = '5eed0000-0000-4000-8000-000000000002';

test.describe('dashboard: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

const rupees = (s: string) => Number((s.match(/₹\s?([\d,]+(?:\.\d+)?)/)?.[1] ?? '0').replace(/,/g, ''));

test.describe('dashboard: (b) admin → customer and (c) customer → admin', () => {
  test('Needs you lists withdrawals, disputes, help requests and copyright with kind and promise', async ({ browser }) => {
    await check({ area: AREA, feature: 'Needs you: kinds and promise hours', fid: 'F060', direction: 'customer→admin' }, async () => {
      const s = await customer(SEED(14));
      const t = await api<any>(s, 'support/openTicket', { category: 'other', body: `e2e v2 help request ${Date.now()}: please ignore, staging test.` });
      assert(t.ok, `openTicket refused: ${t.error?.message}`);
      const w = await adminAs(browser, 'admin');
      await w.page.goto('/needs-you');
      await settle(w.page);
      const body = await w.page.locator('main').innerText();
      const ev = await shot(w.page, AREA, 'needs-you');
      await w.context.close();
      const kinds = { Withdrawal: /Withdrawal ·/.test(body), Dispute: /Dispute ·/.test(body), 'Help request': /Help request ·/.test(body), Copyright: /Copyright ·/.test(body) };
      const promises = { '24 h': /24 h promise/.test(body), '48 h': /48 h promise/.test(body) };
      assert(kinds.Withdrawal && kinds.Dispute && kinds['Help request'], `missing kinds: ${JSON.stringify(kinds)}`);
      assert(promises['24 h'] && promises['48 h'], `missing promise hours: ${JSON.stringify(promises)}`);
      return `kinds ${JSON.stringify(kinds)} (no copyright notice is open on staging if false); promises ${JSON.stringify(promises)}; new help ticket ${t.data?.id ?? t.data}; ${ev}`;
    });
  });

  test('A new post shows in Right now and the live feed', async ({ browser }) => {
    await check({ area: AREA, feature: 'Post shows in Right now + live feed', fid: 'F045/F050', direction: 'customer→admin' }, async () => {
      const title = `[e2e] admin v2 live ${Date.now() % 100000}`;
      const p = await customer(SEED(15));
      const w = await adminAs(browser, 'admin');
      await w.page.goto('/');
      await settle(w.page);
      const task = await must<{ id: string }>(p, 'tasks/createTask', { pillar: 'services', title, description: 'End-to-end test of the admin live feed. Safe to ignore.', benchmarkMinor: 20000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
      try {
        const seen = await until(async () => ((await w.page.locator('main').innerText()).includes(title.slice(0, 20)) ? true : null), 60_000, 3_000).catch(() => false);
        if (!seen) {
          await w.page.reload();
          await settle(w.page);
        }
        const after = (await w.page.locator('main').innerText()).includes(title.slice(0, 20));
        const ev = await shot(w.page, AREA, 'live-feed-post');
        assert(after, `the new job "${title}" is not on the dashboard (live ${seen ? 'yes' : 'no'}, after reload no)`);
        return `job ${task.id}: ${seen ? 'arrived live without reload' : 'shown only after reload'}; ${ev}`;
      } finally {
        await w.context.close();
        await dropTask(task.id);
      }
    });
  });

  test("A poster's payment shows on the escrow tile", async ({ browser }) => {
    await check({ area: AREA, feature: 'Escrow tile rises after a payment', fid: 'F041', direction: 'customer→admin' }, async () => {
      const p = await customer(POSTER);
      const wk = await customer(WORKER);
      const tile = async () => {
        const w = await adminAs(browser, 'finance');
        await w.page.goto('/');
        await settle(w.page);
        const t = await w.page.locator('.v2-tile, [class*="tile"]').filter({ hasText: 'Held in escrow now' }).first().innerText().catch(() => '');
        const ev = await shot(w.page, AREA, `escrow-tile-${Date.now() % 1000}`);
        await w.context.close();
        return { value: rupees(t), text: t.replace(/\s+/g, ' '), ev };
      };
      const before = await tile();
      const task = await must<{ id: string }>(p, 'tasks/createTask', { pillar: 'services', title: '[e2e] admin v2 escrow', description: 'End-to-end test of the escrow tile. Safe to ignore.', benchmarkMinor: 10000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
      try {
        const bid = await must<{ id: string }>(wk, 'bids/placeBid', { taskId: task.id, priceMinor: 10000, timeLimitMinutes: 60, message: 'I can do this today.' });
        await must(p, 'bids/lockBid', { bidId: bid.id });
        const co = await moneyFn(p, { action: 'checkout', taskId: task.id, returnUrl: `${CUSTOMER_URL}/` });
        if (co.error) throw new Blocked(`simulated checkout refused: ${String(co.error)}`);
        const sy = await moneyFn(p, { action: 'sync', taskId: task.id, simulate: true });
        if (sy.status !== 'held') throw new Blocked(`hold not held: ${JSON.stringify(sy).slice(0, 100)}`);
        const after = await tile();
        assert(after.value > before.value, `escrow tile did not rise: ${before.text} → ${after.text}`);
        return `escrow ${before.text} → ${after.text} after a ₹100 simulated hold; ${after.ev}`;
      } finally {
        await api(p, 'tasks/cancelTask', { taskId: task.id, reason: 'End-to-end test clean-up: cancel before start.' });
      }
    });
  });

  test('Developer sign-in off removes the dashboard blocker (restored after)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Developer sign-in switch and blocker', fid: 'F070/F410', direction: 'admin→customer' }, async () => {
      const db = service();
      const { data: start } = await db.from('settings').select('value').eq('key', 'dev_otp_for_all').single();
      if (start?.value !== true) throw new Blocked(`dev_otp_for_all is ${JSON.stringify(start?.value)}, expected true to start`);
      const w = await adminAs(browser, 'admin');
      let flipped = false;
      try {
        await w.page.goto('/');
        await settle(w.page);
        const blockerBefore = await w.page.getByText('Launch blocker: developer sign-in is ON.').count();
        await w.page.goto('/settings/switches');
        await settle(w.page);
        const r = await confirmAct(w.page, w.page.getByRole('switch', { name: 'Turn off developer sign-in' }), { word: 'OFF', reason: 'e2e v2: reversible test, turned back on at once' });
        assert(r.ok, `turn off refused: ${r.message}`);
        flipped = true;
        const { data: mid } = await db.from('settings').select('value').eq('key', 'dev_otp_for_all').single();
        await w.page.goto('/');
        await settle(w.page);
        const blockerAfter = await w.page.getByText('Launch blocker: developer sign-in is ON.').count();
        const ev = await shot(w.page, AREA, 'dev-signin-off-dashboard');
        assert(blockerBefore > 0, 'the blocker was not shown while developer sign-in was on');
        assert(mid?.value === false, `setting is ${JSON.stringify(mid?.value)} after turning off`);
        assert(blockerAfter === 0, 'the blocker is still shown after turning it off');
        return `blocker before ${blockerBefore}, after 0; dev_otp_for_all false while off; ${ev}`;
      } finally {
        if (flipped) {
          await w.page.goto('/settings/switches');
          await settle(w.page);
          const back = await confirmAct(w.page, w.page.getByRole('switch', { name: 'Turn on developer sign-in' }), { word: 'ON', reason: 'e2e v2: restore after test' });
          if (!back.ok) await db.from('settings').update({ value: true }).eq('key', 'dev_otp_for_all');
        }
        const { data: end } = await db.from('settings').select('value').eq('key', 'dev_otp_for_all').single();
        if (end?.value !== true) await db.from('settings').update({ value: true }).eq('key', 'dev_otp_for_all');
        await w.context.close();
      }
    });
  });
});
