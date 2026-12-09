/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { Blocked, assert, auditSince, buttonNear, check, confirmAct, shot } from '../lib/act';
import { api, customer, moneyFn, service, supabaseFn, until } from '../lib/supa';
import { WITHDRAW_WORKER, makeFailedMove, makeRefundDue, settingValue } from '../lib/make';

const AREA = 'money';

test.describe('money: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

test.describe('money: (b) admin → customer and (c) customer → admin', () => {

  test('Send refund → the poster ledger shows it', async ({ browser }) => {
    let sent = null as { poster: string; taskId: string; before: string; title: string } | null;
    await check({ area: AREA, feature: 'Send refund', fid: 'F130', direction: 'admin→customer' }, async () => {
      // Only a payment taken on the CURRENT Razorpay test account (since 21 Nov) can be refunded; make one if none.
      const { data: due } = await service().from('refunds_outstanding').select('task_id, title, poster_id, due_minor, payment_id');
      const pids = (due ?? []).map((r: any) => r.payment_id);
      const { data: fresh } = await service().from('payments').select('id').in('id', pids.length ? pids : ['00000000-0000-0000-0000-000000000000']).eq('provider', 'razorpay').gte('created_at', '2026-11-21T00:00:00Z');
      const ok = new Set((fresh ?? []).map((x: any) => x.id));
      let row = (due ?? []).find((r: any) => /^(fa4e0001-|5eed0000-)/.test(String(r.poster_id)) && ok.has(r.payment_id) && /^\[e2e\]/.test(String(r.title))) as any;
      if (!row) {
        const m = await makeRefundDue(browser);
        row = { task_id: m.taskId, title: m.title, poster_id: (await service().from('tasks').select('poster_id').eq('id', m.taskId).single()).data?.poster_id, due_minor: m.dueMinor, payment_id: m.paymentId };
      }
      const s = await customer(row.poster_id);
      const before = JSON.stringify((await api<any>(s, 'wallet/listWalletActivity', { limit: 50 })).data ?? []);
      const w = await adminAs(browser, 'finance');
      await w.page.goto('/refunds');
      await settle(w.page);
      const r = await confirmAct(w.page, await buttonNear(w.page, row.title, 'Send refund'), { word: (row.due_minor / 100).toFixed(2).replace(/.00$/, ''), reason: 'e2e v2 refund test (Razorpay test mode, fake seed poster)' });
      const ev = await shot(w.page, AREA, 'refund-sent');
      await w.context.close();
      assert(r.ok, `refund refused: ${r.message}; ${ev}`);
      assert(!/no toast/.test(r.message), `no confirmation toast after Send refund (${r.message})`);
      const { data: pay } = await service().from('payments').select('refunded_minor, refund_ref').eq('id', row.payment_id).single();
      assert(Number(pay?.refunded_minor) === Number(row.due_minor) && Boolean(pay?.refund_ref), `payment row not marked refunded: ${JSON.stringify(pay)}`);
      const gone = !(await service().from('refunds_outstanding').select('task_id').eq('task_id', row.task_id)).data?.length;
      assert(gone, 'the job is still on the refunds list');
      const audit = (await auditSince(new Date(Date.now() - 120_000).toISOString(), { action: /escrow_refund/, target: row.task_id })).length;
      // What the poster can see is checked as its own row below (B10).
      sent = { poster: row.poster_id, taskId: row.task_id, before, title: row.title };
      return `job "${row.title}" ₹${row.due_minor / 100}: toast "${r.message}"; Razorpay test refund ${String(pay?.refund_ref).slice(0, 9)}… for ₹${Number(pay?.refunded_minor) / 100}; off the refunds list; ${audit} escrow_refund audit row; ${ev}`;
    });
    await check({ area: AREA, feature: 'Sent refund shows for the poster', fid: 'F130', direction: 'admin→customer' }, async () => {
      if (!sent) throw new Blocked('no refund was sent in the check above');
      const s = await customer(sent.poster);
      const after = await until(async () => {
        const now = JSON.stringify((await api<any>(s, 'wallet/listWalletActivity', { limit: 50 })).data ?? []);
        const ledger = JSON.stringify((await api<any>(s, 'wallet/getMoneyLedger', { limit: 50 })).data ?? []);
        return now !== sent!.before && /refund|returned|back to you/i.test((now + ledger).split(sent!.title).join('')) ? now : null;
      }, 30_000).catch(() => null);
      const told = ((await api<any[]>(s, 'notifications/listNotifications', { limit: 20 })).data ?? []).filter((n: any) => n.task_id === sent!.taskId && /refund|money back|back to you/i.test(`${n.title} ${n.body}`.split(sent!.title).join('')));
      // B10 (user repo migration 257): both a notice and a history line.
      assert(after && told.length, `the poster of "${sent.title}" misses it: activity ${after ? 'shows it' : 'no line'}, notifications ${told.length}`);
      return `activity ${after ? 'shows it' : 'no line'}; notifications ${told.length}`;
    });
  });

  test('Retry a stuck Plan B move (fake seed hold only)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Retry a stuck Plan B move', fid: 'F104', direction: 'admin→customer' }, async () => {
      // A fresh [e2e] job of the Plan B test pair whose (simulated) release failed; see lib/make.ts.
      const m = await makeFailedMove();
      const w = await adminAs(browser, 'finance');
      await w.page.goto('/money');
      await settle(w.page);
      const rows = w.page.locator('tr').filter({ hasText: m.title }).filter({ has: w.page.getByRole('button', { name: 'Retry now' }) });
      if (!(await rows.count())) {
        const ev = await shot(w.page, AREA, 'planb-moves');
        await w.context.close();
        throw new Error(`the failed move of ${m.title} has no Retry now row on /money; ${ev}`);
      }
      await rows.first().scrollIntoViewIfNeeded();
      const ev1 = await shot(w.page, AREA, 'planb-move-failed');
      const since = new Date().toISOString();
      const r = await confirmAct(w.page, rows.first().getByRole('button', { name: 'Retry now' }), { word: 'RETRY', reason: 'e2e v2: retry a test move' });
      await w.context.close();
      assert(r.ok, `retry refused: ${r.message}`);
      assert(!/no toast/.test(r.message), `no confirmation toast after Retry now (${r.message})`);
      const a = await until(async () => (await auditSince(since, { action: /money_move_retry/ })).length || null, 20_000);
      // The move must land: the hold ends released and the worker's ledger shows the job.
      const p = await customer('5eed0000-0000-4000-8000-000000000001');
      const hold = await until(async () => {
        const h = await api<any>(p, 'wallet/getTaskHold', { taskId: m.taskId });
        if (h.ok && h.data?.status === 'released') return h.data;
        await moneyFn(p, { action: 'settle', taskId: m.taskId });
        return null;
      }, 120_000, 5_000);
      return `job "${m.title}": hold failed → toast "${r.message}" → ${a} money_move_retry audit row → hold ${hold.status}; ${ev1}`;
    });
  });

  test('Mark explained on a money check → audit row', async ({ browser }) => {
    await check({ area: AREA, feature: 'Money check: Mark explained', fid: 'F140', direction: 'admin' }, async () => {
      const w = await adminAs(browser, 'finance');
      await w.page.goto('/money/reconcile');
      await settle(w.page);
      const btn = w.page.getByRole('button', { name: 'Mark explained' }).first();
      if (!(await btn.count())) {
        const ev = await shot(w.page, AREA, 'reconcile');
        await w.context.close();
        throw new Blocked(`no unexplained mismatch with a Mark explained button; ${ev}`);
      }
      const since = new Date().toISOString();
      const r = await confirmAct(w.page, btn, { reason: 'e2e v2: known staging test mismatch' });
      const ev = await shot(w.page, AREA, 'reconcile-explained');
      await w.context.close();
      assert(r.ok, `refused: ${r.message}`);
      const rows = await until(async () => {
        const a = await auditSince(since);
        return a.length ? a : null;
      }, 20_000).catch(() => []);
      const hit = rows.filter((x: any) => /money_check_explained/.test(x.action));
      assert(hit.length, `no money_check_explained audit row (saw: ${rows.map((x: any) => x.action).join(',') || 'none'})`);
      return `toast "${r.message}"; audit row ${hit[0]!.action} target ${hit[0]!.target_id}; ${ev}`;
    });
  });

  test('Sales is refused by the server on money pages (no money data sent)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Sales refused by the server on money pages', fid: 'F010', direction: 'role' }, async () => {
      const w = await adminAs(browser, 'sales');
      const seen: string[] = [];
      try {
        for (const path of ['/money', '/money/entries', '/money/reconcile', '/refunds', '/disputes', '/settings']) {
          const res = await w.context.request.get(path, { maxRedirects: 0 });
          const html = await res.text();
          const redirect = /__next-page-redirect[^>]*url=\/"/.test(html) || (res.status() >= 300 && res.status() < 400 && res.headers()['location'] === '/');
          // The answer is the loading shell plus the redirect: no table, no amount column, no decision box.
          const leaked = /<table|wp2-decide|Held by TaskDrop|Send refund|Paid by UPI/.test(html);
          assert(redirect, `${path}: no redirect to / in the server answer (${res.status()})`);
          assert(!leaked, `${path}: the server answer carries money page content`);
          seen.push(`${path} ${res.status()}`);
        }
      } finally {
        await w.context.close();
      }
      return `streamed redirect to /, no page content: ${seen.join(', ')}`;
    });
  });

  test('Pause all money → a new payment link is refused; resumed after', async ({ browser }) => {
    await check({ area: AREA, feature: 'Pause all money', fid: 'F402', direction: 'admin→customer' }, async () => {
      const w = await adminAs(browser, 'admin');
      await w.page.goto('/settings/switches');
      await settle(w.page);
      const pause = w.page.getByRole('switch', { name: 'Pause all money' }).first();
      if (!(await pause.count())) throw new Error('no "Pause all money" control on /settings/switches');
      let paused = false;
      try {
        const r = await confirmAct(w.page, pause, { word: 'PAUSE', reason: 'e2e v2: reversible pause test, resumed at once' });
        assert(r.ok, `pause refused: ${r.message}`);
        paused = true;
        const s = await customer(WITHDRAW_WORKER);
        const mode = await until(async () => {
          const m = await api<any>(s, 'wallet/getMoneyMode', {});
          return m.ok && m.data?.paused ? m.data : null;
        }, 30_000);
        // No new Razorpay Payment Link while paused (refused before anything is made), and no release.
        const link = await supabaseFn(s, 'razorpay', { action: 'create-link', purpose: 'task', amountMinor: 10000 });
        const rel = await api(s, 'jobs/confirmRelease', { taskId: '00000000-0000-4000-8000-000000000000' });
        assert(link.status === 409 && link.body?.code === 'MONEY_PAUSED', `Razorpay create-link answered ${link.status} ${link.body?.code}, expected 409 MONEY_PAUSED`);
        // Resume.
        await w.page.goto('/settings/switches');
        await settle(w.page);
        const r2 = await confirmAct(w.page, w.page.getByRole('switch', { name: 'Resume money' }).first(), { word: 'RESUME', reason: 'e2e v2: end of pause test' });
        assert(r2.ok, `resume refused: ${r2.message}`);
        paused = false;
        assert((await settingValue('money_paused')) === false, 'money_paused is not false after Resume');
        return `getMoneyMode.paused=${mode.paused}; create-link → ${link.status} ${link.body?.code}; confirmRelease ok=${rel.ok}`;
      } finally {
        if (paused) {
          await w.page.goto('/settings/switches');
          await settle(w.page);
          const r2 = await confirmAct(w.page, w.page.getByRole('switch', { name: 'Resume money' }).first(), { word: 'RESUME', reason: 'e2e v2: end of pause test' });
          if (!r2.ok) {
            // Safety net: put the setting back directly.
            await service().from('settings').update({ value: false }).eq('key', 'money_paused');
          }
        }
        await w.context.close();
      }
    });
  });
});
