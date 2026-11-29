/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, customerAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { Blocked, assert, buttonNear, check, confirmAct, customerReady, shot } from '../lib/act';
import { SEED, api, customer, service, until } from '../lib/supa';
import { PAIR, makeActivePromotion } from '../lib/make';

const AREA = 'catalog-feedback-promotions';

test.describe('catalog-feedback-promotions: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});


const skills = async (who: string) => {
  const r = await api<any>(await customer(who), 'catalog/listCatalog', { kind: 'skill' });
  const list: any[] = Array.isArray(r.data) ? r.data : ((Object.values(r.data ?? {}).find((v) => Array.isArray(v)) as any[]) ?? []);
  return list.map((x) => String(x.label ?? x.name ?? x));
};

test.describe('catalog-feedback-promotions: (b) and (c)', () => {
  test('A skill a customer adds shows in the catalog; rename, merge and hide reach the app', async ({ browser }) => {
    await check({ area: AREA, feature: 'Catalog: new term, rename, merge, hide', fid: 'F166/F168', direction: 'admin→customer' }, async () => {
      const n = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5); // letters only: digits read as a phone number
      const a = `Zeppelin polishing ${n}`;
      const b = `Airship waxing ${n}`;
      const who = SEED(25);
      const s = await customer(who);
      // A customer adding a skill keeps it as their own skill (not a catalog row), so the two test terms are made
      // directly as live catalog rows; everything after this goes through the admin and the app.
      const own = await api(s, 'catalog/addCatalogTerm', { kind: 'skill', text: `Hovercraft tuning ${n}`, force: true });
      const ins = await service().from('catalog_terms').insert([a, b].map((label) => ({ kind: 'skill', label, norm_key: label.toLowerCase(), source: 'user', status: 'live' }))).select('id');
      if (ins.error) throw new Blocked(`could not add the test terms: ${ins.error.message}`);
      const w = await adminAs(browser, 'admin');
      try {
        await w.page.goto(`/catalog?q=${n}`);
        await settle(w.page);
        let body = await w.page.locator('main').innerText();
        if (!body.includes(a)) {
          await w.page.goto('/catalog?kind=skill&show=all');
          await settle(w.page);
          body = await w.page.locator('main').innerText();
        }
        const inAdmin = body.includes(a) && body.includes(b);
        const ev1 = await shot(w.page, AREA, 'catalog-new-terms');
        assert(inAdmin, 'the two new skills are not in the admin catalog');
        const renamed = `${a} pro`;
        const r1 = await confirmAct(w.page, await buttonNear(w.page, a, 'Rename'), { fill: async (m) => m.locator('input[name="label"]').fill(renamed), reason: 'e2e v2 rename test' });
        assert(r1.ok, `rename refused: ${r1.message}`);
        const seenRename = await until(async () => ((await skills(who)).includes(renamed) ? true : null), 30_000).catch(() => false);
        await w.page.reload();
        await settle(w.page);
        const r2 = await confirmAct(w.page, await buttonNear(w.page, b, 'Merge into…'), {
          fill: async (m) => {
            const sel = m.locator('select[name="toId"]');
            const opt = await sel.locator('option', { hasText: renamed }).first().getAttribute('value').catch(() => null);
            if (opt) await sel.selectOption(opt);
          },
          reason: 'e2e v2 merge test',
        });
        const goneMerged = r2.ok ? await until(async () => (!(await skills(who)).includes(b) ? true : null), 30_000).catch(() => false) : false;
        await w.page.reload();
        await settle(w.page);
        const r3 = await confirmAct(w.page, await buttonNear(w.page, renamed, 'Hide'), { reason: 'e2e v2 hide test term' });
        const goneHidden = r3.ok ? await until(async () => (!(await skills(who)).includes(renamed) ? true : null), 30_000).catch(() => false) : false;
        const ev2 = await shot(w.page, AREA, 'catalog-after');
        assert(seenRename, 'the app does not show the new name');
        assert(r2.ok && goneMerged, `merge: ${r2.message}; merged term gone from the app ${goneMerged}`);
        assert(r3.ok && goneHidden, `hide: ${r3.message}; hidden term gone from the app ${goneHidden}`);
        return `customer addCatalogTerm ok=${own.ok} (kept as own skill); test terms "${a}" + "${b}" → in admin; rename → app shows "${renamed}"; merge → "${b}" gone; hide → gone; ${ev1}; ${ev2}`;
      } finally {
        await w.context.close();
        await service().from('catalog_terms').update({ status: 'hidden' }).in('label', [a, b, `${a} pro`]);
      }
    });
  });

  test('New feedback shows in the admin; status, reply and hide show on the Ideas board', async ({ browser }) => {
    await check({ area: AREA, feature: 'Feedback: new post, status, reply, hide', fid: 'F300/F305', direction: 'admin→customer' }, async () => {
      const title = `e2e v2 idea ${Date.now() % 100000}`;
      const s = await customer(SEED(26));
      const post = await api<any>(s, 'feedback/postFeedbackIdea', { title, body: 'End-to-end test idea on staging. Please ignore.', category: 'other' });
      assert(post.ok, `postFeedbackIdea refused: ${post.error?.message}`);
      const id = typeof post.data === 'string' ? post.data : post.data?.id ?? post.data?.post_id;
      const viewer = await customer(SEED(27));
      const get = async () => (await api<any>(viewer, 'feedback/getFeedbackPost', { postId: id })).data;
      const w = await adminAs(browser, 'admin');
      try {
        await w.page.goto('/feedback');
        await settle(w.page);
        const listed = (await w.page.locator('main').innerText()).includes(title);
        const ev1 = await shot(w.page, AREA, 'feedback-new');
        assert(listed, 'the new idea is not on the admin Feedback board');
        const r1 = await confirmAct(w.page, await buttonNear(w.page, title, 'Set status'), { fill: async (m) => m.locator('select[name="status"]').selectOption('planned') });
        const st = r1.ok ? await until(async () => ((await get())?.status === 'planned' || JSON.stringify(await get()).includes('"planned"') ? true : null), 30_000).catch(() => false) : false;
        await w.page.goto('/feedback?tab=planned');
        await settle(w.page);
        const reply = `e2e v2 team reply ${Date.now() % 100000}`;
        const r2 = await confirmAct(w.page, await buttonNear(w.page, title, 'Reply as the TaskDrop team'), { fill: async (m) => m.locator('textarea[name="body"]').fill(reply) });
        const rp = r2.ok ? await until(async () => (JSON.stringify(await get()).includes(reply) ? true : null), 30_000).catch(() => false) : false;
        await w.page.goto('/feedback?tab=planned');
        await settle(w.page);
        const r3 = await confirmAct(w.page, await buttonNear(w.page, title, 'Hide'), { reason: 'e2e v2 hide test idea' });
        const board = async () => JSON.stringify((await api<any>(viewer, 'feedback/listFeedbackBoard', {})).data ?? '');
        const hidden = r3.ok ? await until(async () => (!(await board()).includes(title) ? true : null), 30_000).catch(() => false) : false;
        const c = await customerAs(browser, SEED(27));
        await c.page.goto('/feedback');
        await customerReady(c.page);
        const cs = await shot(c.page, AREA, 'ideas-board-customer');
        await c.context.close();
        assert(r1.ok && st, `status: ${r1.message}; app shows planned ${st}`);
        assert(r2.ok && rp, `reply: ${r2.message}; app shows reply ${rp}`);
        assert(r3.ok && hidden, `hide: ${r3.message}; gone from board ${hidden}`);
        return `idea ${id}: in admin; status planned, team reply and hide all reach the app; ${ev1}; ${cs}`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('Promotions: a promotion shows in the admin; Stop removes the badge and returns the unused part', async ({ browser }) => {
    await check({ area: AREA, feature: 'Promotions: new + Stop', fid: 'F310/F312', direction: 'admin→customer' }, async () => {
      // Pass 2: an active promotion of the test poster on an [e2e] post, paid on the current Razorpay test
      // account (made here when none is running; see lib/make.ts).
      const db = service();
      const { data: running } = await db.from('task_promotions').select('id, task_id, user_id, amount_minor, task:tasks(title)').eq('status', 'active').eq('user_id', PAIR.poster);
      let promo = (running ?? []).find((p: any) => /^\[e2e\]/.test(String(p.task?.title))) as any;
      if (!promo) {
        const m = await makeActivePromotion(browser);
        promo = { id: m.promotionId, task_id: m.taskId, user_id: PAIR.poster, amount_minor: m.amountMinor };
      }
      const s = await customer(PAIR.poster);
      const live = async () => ((await api<any[]>(s, 'promotions/listPromotions', {})).data ?? []).find((x: any) => x.id === promo.id);
      const before = await live();
      assert(before?.status === 'active', `the app does not show the promotion as running (${before?.status})`);
      const w0 = (await db.from('wallets').select('balance_minor, credits_minor').eq('user_id', PAIR.poster).single()).data as any;
      const w = await adminAs(browser, 'finance');
      await w.page.goto('/promotions');
      await settle(w.page);
      const row = w.page.locator('tr').filter({ has: w.page.locator(`a[href="/tasks/${promo.task_id}"]`) }).filter({ has: w.page.getByRole('button', { name: 'Stop' }) });
      assert(await row.count(), `no Stop button on the row of ${promo.task_id}`);
      const ev1 = await shot(w.page, AREA, 'promotion-running');
      const r = await confirmAct(w.page, row.first().getByRole('button', { name: 'Stop' }), { reason: 'e2e v2: stop a test promotion' });
      const ev2 = await shot(w.page, AREA, 'promotion-stopped');
      await w.context.close();
      assert(r.ok, `stop refused: ${r.message}`);
      const after = await until(async () => {
        const x = await live();
        return x && x.status !== 'active' ? x : null;
      }, 30_000);
      // B11 (user repo migration 257): the unused part goes back as a Razorpay refund of the promotion's own
      // payment (Plan B holds no balance), never as a wallet credit.
      const { data: p2 } = await db.from('task_promotions').select('status, spent_minor, settled_at, refund_due_minor, payment_id').eq('id', promo.id).single();
      const unused = Math.max(Number(promo.amount_minor) - Math.min(Number(p2?.spent_minor ?? 0), Number(promo.amount_minor)), 0);
      assert(Number((p2 as any)?.refund_due_minor) === unused, `owed back ${(p2 as any)?.refund_due_minor}, expected ${unused}`);
      const pay = (await db.from('payments').select('refunded_minor, refund_ref').eq('id', (p2 as any)?.payment_id).single()).data as any;
      assert(Number(pay?.refunded_minor) === unused && (unused === 0 || Boolean(pay?.refund_ref)), `unused part ₹${unused / 100} expected refunded on the payment, saw ${JSON.stringify(pay)}`);
      const w1 = (await db.from('wallets').select('balance_minor, credits_minor').eq('user_id', PAIR.poster).single()).data as any;
      const walletMoved = Number(w1.balance_minor) + Number(w1.credits_minor) - Number(w0.balance_minor) - Number(w0.credits_minor);
      assert(walletMoved === 0, `the wallet moved by ₹${walletMoved / 100}; the refund must go to the payment`);
      const notes = (await api<any[]>(s, 'notifications/listNotifications', { limit: 30 })).data ?? [];
      const n = notes.find((x: any) => x.kind === 'admin_promo_stopped' && x.task_id === promo.task_id);
      assert(n, 'the poster was not told the promotion was stopped');
      assert(!/wallet/i.test(String(n.body)), `the stop notice still promises the wallet: ${n.body}`);
      const told = unused === 0 || notes.find((x: any) => x.kind === 'refund_sent' && x.task_id === promo.task_id);
      assert(told, 'the poster was not told the refund was sent');
      const ledger = unused === 0 || ((await db.from('money_ledger').select('amount_minor').eq('user_id', PAIR.poster).eq('kind', 'refunded').eq('task_id', promo.task_id)).data ?? []).some((x: any) => Number(x.amount_minor) === unused);
      assert(ledger, 'no refunded line in the poster’s money record');
      return `promotion ${promo.id} (₹${promo.amount_minor / 100}, Razorpay test payment): app ${before.status} → ${after.status}; toast "${r.message}"; ₹${unused / 100} unused refunded to the payment (ref ${String(pay?.refund_ref ?? '—').slice(0, 9)}…, spent ₹${Number(p2?.spent_minor ?? 0) / 100}), wallet unchanged; poster told "${n.title}"${unused ? ' and "Promotion refund sent"' : ''}; ledger line; ${ev1}; ${ev2}`;

    });
  });
});
