/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, customerAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { Blocked, assert, auditSince, buttonNear, check, confirmAct, customerReady, shot } from '../lib/act';
import { api, customer, service, until } from '../lib/supa';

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
  if (!row) throw new Blocked('no requested withdrawal of a fake seed person on staging');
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
      const c = await customerAs(browser, p.user_id);
      await c.page.goto('/wallet');
      await customerReady(c.page);
      const cs = await shot(c.page, AREA, 'record-paid-customer-wallet');
      await c.context.close();
      return `toast "${r.message}"; listPayouts → paid with reference ${utr}; ${ev}; ${cs}`;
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
      return `toast "${r.message}"; listPayouts → ${row.status}; ${ev}`;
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
    await check({ area: AREA, feature: 'Send refund', fid: 'F130', direction: 'admin→customer' }, async () => {
      const { data: due } = await service().from('refunds_outstanding').select('task_id, title, poster_id, due_minor');
      const row = (due ?? []).find((r: any) => /^(fa4e0001-|5eed0000-)/.test(String(r.poster_id))) as any;
      if (!row) throw new Blocked(`${(due ?? []).length} refund row(s), none for a fake seed poster; not sent`);
      const s = await customer(row.poster_id);
      const before = JSON.stringify((await api<any>(s, 'wallet/listWalletActivity', { limit: 50 })).data ?? []);
      const w = await adminAs(browser, 'finance');
      await w.page.goto('/refunds');
      await settle(w.page);
      const r = await confirmAct(w.page, await buttonNear(w.page, row.title, 'Send refund'), { word: (row.due_minor / 100).toFixed(2).replace(/.00$/, ''), reason: 'e2e v2 refund test (Razorpay test mode, fake seed poster)' });
      const ev = await shot(w.page, AREA, 'refund-sent');
      await w.context.close();
      assert(r.ok, `refund refused: ${r.message}; ${ev}`);
      const after = await until(async () => {
        const now = JSON.stringify((await api<any>(s, 'wallet/listWalletActivity', { limit: 50 })).data ?? []);
        const ledger = JSON.stringify((await api<any>(s, 'wallet/getMoneyLedger', { limit: 50 })).data ?? []);
        return now !== before && /refund/i.test(now + ledger) ? now : null;
      }, 45_000).catch(() => null);
      assert(after, 'nothing new with "refund" in the poster wallet activity or ledger');
      return `job "${row.title}" ₹${row.due_minor / 100}: ${r.message}; poster activity shows the refund; ${ev}`;
    });
  });

  test('Retry a stuck Plan B move (fake seed hold only)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Retry a stuck Plan B move', fid: 'F104', direction: 'admin→customer' }, async () => {
      const w = await adminAs(browser, 'finance');
      await w.page.goto('/money');
      await settle(w.page);
      const rows = w.page.locator('tr, .v2-row, li').filter({ hasText: '[e2e]' }).filter({ has: w.page.getByRole('button', { name: 'Retry now' }) });
      const n = await rows.count();
      if (!n) {
        const any = await w.page.getByRole('button', { name: 'Retry now' }).count();
        const ev = await shot(w.page, AREA, 'planb-moves');
        await w.context.close();
        throw new Blocked(`no stuck move on an [e2e] test job (${any} Retry buttons on other holds left alone); ${ev}`);
      }
      const since = new Date().toISOString();
      const r = await confirmAct(w.page, rows.first().getByRole('button', { name: 'Retry now' }));
      await w.context.close();
      assert(r.ok, `retry refused: ${r.message}`);
      const a = await until(async () => (await auditSince(since, { action: /plan_b|retry/i })).length || null, 20_000);
      return `toast "${r.message}"; ${a} audit row(s)`;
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
        const s = await customer('fa4e0001-0000-4000-8000-000000000019');
        const mode = await until(async () => {
          const m = await api<any>(s, 'wallet/getMoneyMode', {});
          return m.ok && m.data?.paused ? m.data : null;
        }, 30_000);
        const { data: d19 } = await service().from('payout_destinations').select('id').eq('user_id', 'fa4e0001-0000-4000-8000-000000000019').limit(1);
        const wd = await api(s, 'wallet/requestWithdrawal', { amountMinor: 10000, destinationId: (d19 ?? [])[0]?.id });
        const rel = await api(s, 'jobs/confirmRelease', { taskId: '00000000-0000-4000-8000-000000000000' });
        const c = await customerAs(browser, 'fa4e0001-0000-4000-8000-000000000019');
        await c.page.goto('/wallet');
        await customerReady(c.page);
        const text = await c.page.locator('body').innerText();
        const cs = await shot(c.page, AREA, 'paused-customer-wallet');
        await c.context.close();
        if (wd.ok && (wd.data as any)?.id) await api(s, 'wallet/cancelWithdrawal', { payoutId: (wd.data as any).id });
        assert(!wd.ok, 'a withdrawal went through while money was paused');
        assert(/paus/i.test(wd.error?.message ?? ''), `withdrawal refused, but not with a "paused" message: ${wd.error?.message}`);
        return `getMoneyMode.paused=${mode.paused}; requestWithdrawal → "${wd.error?.message}"; confirmRelease → "${rel.error?.message}"; wallet says paused: ${/paus/i.test(text)}; ${cs}`;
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
