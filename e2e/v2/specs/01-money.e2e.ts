/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, customerAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { Blocked, assert, auditSince, buttonNear, check, confirmAct, customerReady, shot } from '../lib/act';
import { api, customer, moneyFn, service, supabaseFn, until } from '../lib/supa';
import { WITHDRAW_WORKER, makeFailedMove, makeRefundDue, makeWithdrawal, settingValue } from '../lib/make';

const AREA = 'money';

test.describe('money: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

/** A requested withdrawal of a fake seed person (manual payout, staging). */
async function seedWithdrawal(skip: string[] = []) {
  const { data } = await service()
    .from('payouts')
    .select('id, user_id, amount_minor, status')
    .eq('status', 'requested')
    .gte('user_id', 'fa4e0001-0000-0000-0000-000000000000').lte('user_id', 'fa4e0001-ffff-ffff-ffff-ffffffffffff')
    .order('created_at', { ascending: false })
    .limit(10);
  const row = (data ?? []).find((r: any) => String(r.user_id).startsWith('fa4e0001-') && !skip.includes(r.id));
  if (!row) {
    // None waiting (pass 2): make a fresh ₹100 one for the fake seed worker through the api.
    const made = await makeWithdrawal();
    if (!made.ok) throw new Blocked(`no requested withdrawal of a fake seed person, and a new one was refused: ${made.error?.message}`);
    return { id: made.data.id, user_id: WITHDRAW_WORKER, amount_minor: 10000 };
  }
  return row as { id: string; user_id: string; amount_minor: number };
}

test.describe('money: (b) admin → customer and (c) customer → admin', () => {
  const used: string[] = [];

  test('Record paid with UTR → the worker sees Paid with the reference', async ({ browser }) => {
    await check({ area: AREA, feature: 'Record payout paid (UTR)', fid: 'F120', direction: 'admin→customer' }, async () => {
      const p = await seedWithdrawal();
      used.push(p.id);
      const utr = `6${Date.now().toString().slice(-11)}`;
      const w = await adminAs(browser, 'finance');
      await w.page.goto(`/payouts/${p.id}`);
      await settle(w.page);
      const r = await confirmAct(w.page, w.page.getByRole('button', { name: 'Paid by UPI' }), {
        word: (p.amount_minor / 100).toFixed(2).replace(/\.00$/, ''),
        fill: async (m) => m.locator('input[name="note"]').fill(utr),
      });
      const ev = await shot(w.page, AREA, 'record-paid-admin');
      await w.context.close();
      assert(r.ok, `admin action refused: ${r.message}`);
      const s = await customer(p.user_id);
      const row = await until(async () => {
        const l = await api<any[]>(s, 'wallet/listPayouts', {});
        const hit = (l.data ?? []).find((x: any) => x.id === p.id);
        return hit && hit.status === 'paid' ? hit : null;
      }, 30_000);
      assert(JSON.stringify(row).includes(utr), `customer payout is paid but the UTR ${utr} is not in it`);
      // B5 (pass 2): the toast must survive the row leaving the page.
      assert(!/no toast/.test(r.message), `no confirmation toast after Record paid (${r.message})`);
      const c = await customerAs(browser, p.user_id);
      await c.page.goto('/wallet');
      await customerReady(c.page);
      // B9 (pass 2): the worker's Money screen lists withdrawals with Paid and the UTR.
      const section = c.page.locator('#walletWithdrawals');
      const seen = await section.waitFor({ timeout: 20_000 }).then(() => true, () => false);
      const text = seen ? await section.innerText() : '';
      if (seen) await section.scrollIntoViewIfNeeded().catch(() => {});
      const cs = await shot(c.page, AREA, 'record-paid-customer-wallet');
      await c.context.close();
      assert(seen, `the worker's Money screen has no Withdrawals section; ${cs}`);
      assert(/Paid/.test(text) && text.includes(utr), `Withdrawals section does not show Paid with UTR ${utr}: "${text.slice(0, 160)}"; ${cs}`);
      return `toast "${r.message}"; listPayouts → paid with reference ${utr}; Money screen Withdrawals shows Paid + ${utr}; ${ev}; ${cs}`;
    });
  });

  test('Give back → the worker sees Returned and the money back in earnings', async ({ browser }) => {
    await check({ area: AREA, feature: 'Give back a withdrawal', fid: 'F121', direction: 'admin→customer' }, async () => {
      const p = await seedWithdrawal(used);
      used.push(p.id);
      const w = await adminAs(browser, 'finance');
      await w.page.goto(`/payouts/${p.id}`);
      await settle(w.page);
      const btn = w.page.getByRole('button', { name: /^(Don’t send: put|Give ₹)/ }).first();
      const r = await confirmAct(w.page, btn, { word: (p.amount_minor / 100).toFixed(2).replace(/\.00$/, '') });
      const ev = await shot(w.page, AREA, 'give-back-admin');
      await w.context.close();
      assert(r.ok, `admin action refused: ${r.message}`);
      const s = await customer(p.user_id);
      const row = await until(async () => {
        const l = await api<any[]>(s, 'wallet/listPayouts', {});
        const hit = (l.data ?? []).find((x: any) => x.id === p.id);
        return hit && /cancel|return|fail|revers/i.test(String(hit.status)) ? hit : null;
      }, 30_000);
      assert(!/no toast/.test(r.message), `no confirmation toast after Give back (${r.message})`);
      const c = await customerAs(browser, p.user_id);
      await c.page.goto('/wallet');
      await customerReady(c.page);
      const section = c.page.locator('#walletWithdrawals');
      const text = await section.waitFor({ timeout: 20_000 }).then(() => section.innerText(), () => '');
      if (text) await section.scrollIntoViewIfNeeded().catch(() => {});
      const cs = await shot(c.page, AREA, 'give-back-customer-wallet');
      await c.context.close();
      assert(/Returned|Given back/.test(text), `the worker's Money screen does not show the withdrawal as Returned: "${text.slice(0, 160)}"; ${cs}`);
      return `toast "${r.message}"; listPayouts → ${row.status}; Money screen shows Returned/Given back; ${ev}; ${cs}`;
    });
  });

  test('Customer requests a withdrawal → Payouts, Needs you, badge', async ({ browser }) => {
    await check({ area: AREA, feature: 'Withdrawal request shows in Payouts + Needs you + badge', fid: 'F090/F040', direction: 'customer→admin' }, async () => {
      // A fake seed worker with money ready: read wallets with the service key.
      const { data: dests } = await service().from('payout_destinations').select('id, user_id').gte('user_id', 'fa4e0001-0000-0000-0000-000000000000').lte('user_id', 'fa4e0001-ffff-ffff-ffff-ffffffffffff').limit(200);
      const ids = [...new Set((dests ?? []).map((d: any) => d.user_id))];
      const { data: wallets } = await service().from('wallets').select('user_id, balance_minor').in('user_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).gte('balance_minor', 10000).limit(5);
      const who = (wallets ?? [])[0] as { user_id: string } | undefined;
      if (!who) throw new Blocked('no fake seed person with ₹100 ready to withdraw');
      const s = await customer(who.user_id);
      const dest = (dests ?? []).find((d: any) => d.user_id === who.user_id) as any;
      const req = await api<{ id: string }>(s, 'wallet/requestWithdrawal', { amountMinor: 10000, destinationId: dest?.id });
      if (!req.ok) throw new Blocked(`requestWithdrawal refused: ${req.error?.message}`);
      const id = req.data.id;
      try {
        const w = await adminAs(browser, 'admin');
        await w.page.goto('/payouts');
        await settle(w.page);
        const inList = await w.page.locator(`a[href="/payouts/${id}"]`).count();
        await w.page.goto('/needs-you');
        await settle(w.page);
        const needs = await w.page.locator(`a[href*="${id}"]`).count();
        const badge = await w.page.locator('nav a[href="/payouts"]').innerText().catch(() => '');
        const ev = await shot(w.page, AREA, 'withdrawal-in-needs-you');
        await w.context.close();
        assert(inList > 0, 'the new withdrawal is not linked on /payouts');
        assert(needs > 0, 'the new withdrawal is not on Needs you');
        return `payout ${id}: on /payouts, on /needs-you; sidebar Payouts "${badge.replace(/\s+/g, ' ')}"; ${ev}`;
      } finally {
        await api(s, 'wallet/cancelWithdrawal', { payoutId: id });
      }
    });
  });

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
        for (const path of ['/money', '/money/entries', '/money/reconcile', '/payouts', '/refunds', '/disputes', '/settings']) {
          const res = await w.context.request.get(path, { maxRedirects: 0 });
          const html = await res.text();
          const redirect = /__next-page-redirect[^>]*url=\/"/.test(html) || (res.status() >= 300 && res.status() < 400 && res.headers()['location'] === '/');
          // The answer is the loading shell plus the redirect: no table, no amount column, no decision box.
          const leaked = /<table|wp2-decide|Held in escrow|Send refund|Paid by UPI/.test(html);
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

  test('Pause all money → pay, release and withdraw say paused; resumed after', async ({ browser }) => {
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
        // B1 (pass 2): the withdrawal is refused with 400 / MONEY_PAUSED, writes no payout and leaves the wallet alone.
        const db = service();
        const before = await db.from('wallets').select('balance_minor').eq('user_id', WITHDRAW_WORKER).single();
        const payoutsBefore = (await db.from('payouts').select('id', { count: 'exact', head: true }).eq('user_id', WITHDRAW_WORKER)).count;
        const wd = await makeWithdrawal();
        const after = await db.from('wallets').select('balance_minor').eq('user_id', WITHDRAW_WORKER).single();
        const payoutsAfter = (await db.from('payouts').select('id', { count: 'exact', head: true }).eq('user_id', WITHDRAW_WORKER)).count;
        if (wd.ok && (wd.data as any)?.id) await api(s, 'wallet/cancelWithdrawal', { payoutId: (wd.data as any).id });
        // No new Razorpay Payment Link while paused (top-up asked; refused before anything is made).
        const link = await supabaseFn(s, 'razorpay', { action: 'create-link', purpose: 'topup', amountMinor: 10000 });
        const rel = await api(s, 'jobs/confirmRelease', { taskId: '00000000-0000-4000-8000-000000000000' });
        const c = await customerAs(browser, WITHDRAW_WORKER);
        await c.page.goto('/wallet');
        await customerReady(c.page);
        const text = await c.page.locator('body').innerText();
        const cs = await shot(c.page, AREA, 'paused-customer-wallet');
        await c.context.close();
        assert(!wd.ok, 'a withdrawal went through while money was paused');
        // The api answers every refused op as { ok: false, error: { code } } (HTTP 200; only sign-in problems use 401).
        assert(wd.error?.code === 'MONEY_PAUSED', `withdrawal refused with ${wd.status} ${wd.error?.code}, expected code MONEY_PAUSED`);
        assert(payoutsAfter === payoutsBefore, `a payout row was written while paused (${payoutsBefore} → ${payoutsAfter})`);
        assert(before.data?.balance_minor === after.data?.balance_minor, 'the wallet changed while paused');
        assert(link.status === 409 && link.body?.code === 'MONEY_PAUSED', `Razorpay create-link answered ${link.status} ${link.body?.code}, expected 409 MONEY_PAUSED`);
        // Resume, then the same withdrawal must work again (it is kept for Record paid below).
        await w.page.goto('/settings/switches');
        await settle(w.page);
        const r2 = await confirmAct(w.page, w.page.getByRole('switch', { name: 'Resume money' }).first(), { word: 'RESUME', reason: 'e2e v2: end of pause test' });
        assert(r2.ok, `resume refused: ${r2.message}`);
        paused = false;
        assert((await settingValue('money_paused')) === false, 'money_paused is not false after Resume');
        const again = await until(async () => {
          const r = await makeWithdrawal();
          return r.ok ? r : null;
        }, 45_000, 5_000);
        return `getMoneyMode.paused=${mode.paused}; requestWithdrawal → ${wd.status} ${wd.error?.code} "${wd.error?.message}"; payouts ${payoutsBefore}→${payoutsAfter}; wallet ${before.data?.balance_minor}→${after.data?.balance_minor}; create-link → ${link.status} ${link.body?.code}; confirmRelease → "${rel.error?.message}"; wallet page says paused: ${/paus/i.test(text)}; after Resume the same withdrawal works (payout ${again.data.id}, kept for Record paid); ${cs}`;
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
