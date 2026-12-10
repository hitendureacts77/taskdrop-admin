/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
/**
 * Plan task 1.41 follow-up: a refund that really reaches Razorpay (TEST mode only), and what each staff role sees of it.
 *
 * Needs ONE job that was paid for with a real Razorpay TEST checkout (a `pay_…` id on its hold), hired and held, work
 * not started: set REFUND_TASK_ID=<that job's id>. Without it this file skips (nothing here pays: a robot paying at
 * Razorpay's checkout is a separate, hand-run step; see the PR). Run:
 *   REFUND_TASK_ID=<id> npx playwright test -c e2e/v2 refund-razorpay
 *
 * R1  Finance cancels the job: the box says what happens first, the hold gets a real `rfnd_…` refund id and is not
 *     failed, Razorpay (asked server-side with the TEST key, never printed) has the refund as processed/pending,
 *     one audit row; Support and Viewer are locked out and the database refuses them too.
 * R2  Support sees the Razorpay ids where staff look at money (the job page), Viewer sees none, and the Refunds
 *     page loads for both with nothing hidden wrongly.
 *
 * Safety: refuses to start unless the Razorpay key in the env file starts with `rzp_test_`.
 */
import { createClient } from '@supabase/supabase-js';
import { test, adminAs, settle } from '../lib/fixtures';
import { assert, auditSince, check, confirmAct, shot } from '../lib/act';
import { anonKey, gatewaySecret, need, supabaseUrl } from '../lib/env';
import { STAFF, customer, service, until, type StaffRole } from '../lib/supa';

const TASK = process.env.REFUND_TASK_ID ?? '';
const RZP = /\b(?:pay|order|rfnd)_[A-Za-z0-9]{8,}/;

async function rpcAs(role: StaffRole, fn: string, args: Record<string, unknown>): Promise<string | null> {
  const s = await customer(STAFF[role].id);
  const g = gatewaySecret();
  const db = createClient(supabaseUrl(), anonKey(), {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${s.access_token}`, ...(g ? { 'x-taskdrop-gateway': g } : {}) } },
  });
  const { error } = await db.rpc(fn, args);
  return error ? error.message : null;
}

/** Asks Razorpay (server-side, TEST key from the env file, never printed) about one refund. */
async function razorpayRefund(id: string): Promise<{ id: string; status: string; amount: number; payment_id: string }> {
  const keyId = need('RAZORPAY_KEY_ID');
  if (!keyId.startsWith('rzp_test_')) throw new Error('refusing: the Razorpay key in the env file is not a TEST key');
  const res = await fetch(`https://api.razorpay.com/v1/refunds/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${need('RAZORPAY_KEY_SECRET')}`).toString('base64')}` },
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Razorpay answered ${res.status} for the refund`);
  return body;
}

test.describe('refund at Razorpay (TEST mode)', () => {
  test.skip(!TASK, 'set REFUND_TASK_ID to a held job paid with a real Razorpay TEST payment');
  test.describe.configure({ mode: 'serial' });

  test('R1: Cancel and refund reaches Razorpay; Support and Viewer cannot', async ({ browser }) => {
    await check({ area: 'money', feature: 'Cancel and refund reaches Razorpay (test mode)', fid: 'R1', direction: 'admin→customer' }, async () => {
      const db = service();
      const { data: h0 } = await db.from('task_holds').select('id, status, charged_minor, provider, provider_payment_id').eq('task_id', TASK).eq('status', 'held').single();
      assert(h0, 'the job has no held hold (already refunded, or not paid?)');
      assert(String(h0.provider_payment_id ?? '').startsWith('pay_') && !/^pay_e2e/.test(String(h0.provider_payment_id)), 'the hold has no real Razorpay payment id');
      assert(h0.provider === 'taskdrop_account', `unexpected provider ${h0.provider}`);
      const charged = Number(h0.charged_minor);

      for (const role of ['support', 'viewer'] as const) {
        const w = await adminAs(browser, role);
        await w.page.goto(`/tasks/${TASK}`);
        await settle(w.page);
        const btn = w.page.getByRole('button', { name: 'Cancel and refund' });
        if (await btn.count()) assert(await btn.first().isDisabled(), `${role} can press Cancel and refund`);
        await w.context.close();
        const refused = await rpcAs(role, 'admin_cancel_task_with_refund', { p_task_id: TASK, p_reason: 'e2e wrong role' });
        assert(refused && /can.t do this|admins only/i.test(refused), `${role} was not refused by the database: ${refused}`);
      }
      const { data: still } = await db.from('task_holds').select('status').eq('id', h0.id).single();
      assert(still?.status === 'held', `a refused role changed the hold (${still?.status})`);

      const since = new Date().toISOString();
      const w = await adminAs(browser, 'finance');
      await w.page.goto(`/tasks/${TASK}`);
      await settle(w.page);
      await w.page.getByRole('button', { name: 'Cancel and refund' }).first().click();
      const modal = w.page.locator('.v2-modal').last();
      await modal.waitFor({ state: 'visible', timeout: 5_000 });
      const boxText = await modal.innerText();
      const rupees = (charged / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
      assert(boxText.includes(rupees), `the box does not name the amount ₹${rupees}: ${boxText.slice(0, 300)}`);
      assert(/can.t be undone/i.test(boxText), 'the box does not say it cannot be undone');
      assert(/told/i.test(boxText), 'the box does not say who is told');
      await modal.locator('.mf button[type="button"]').first().click(); // close; nothing is sent
      const r = await confirmAct(w.page, w.page.getByRole('button', { name: 'Cancel and refund' }).first(), { reason: 'e2e v2: refund a Razorpay test payment' });
      const ev = await shot(w.page, 'money', 'refund-razorpay');
      await w.context.close();
      assert(r.ok, `cancel refused: ${r.message}`);

      const h1 = await until(async () => {
        const { data } = await db.from('task_holds').select('status, failed_from, refund_minor, release_minor, refund_ref').eq('id', h0.id).single();
        return data && (data.refund_ref || data.status === 'failed') ? data : null;
      }, 90_000, 3_000);
      assert(h1.status !== 'failed', `the refund failed at Razorpay (status ${h1.status}, from ${h1.failed_from})`);
      const ref = String(h1.refund_ref ?? '');
      assert(/^rfnd_[A-Za-z0-9]{8,}$/.test(ref), `the hold carries no Razorpay refund id (saw "${ref.slice(0, 12)}")`);
      assert(Number(h1.refund_minor) === charged && Number(h1.release_minor ?? 0) === 0, `refund ${h1.refund_minor} / release ${h1.release_minor}, expected ${charged} / 0`);

      const rz = await razorpayRefund(ref);
      assert(rz.payment_id === h0.provider_payment_id, 'Razorpay says the refund belongs to another payment');
      assert(rz.amount === charged, `Razorpay refund amount ${rz.amount}, expected ${charged}`);
      assert(['processed', 'pending'].includes(rz.status), `Razorpay refund status is ${rz.status}`);

      const audit = await auditSince(since, { action: /cancel_task_with_refund/, target: TASK });
      assert(audit.length >= 1, 'no audit row for the cancel');
      return `job ${TASK}: payment ${h0.provider_payment_id}, charged ${charged} paise; box named ₹${rupees} and "can't be undone" before anything was sent; hold refund_ref ${ref}, status ${h1.status}; Razorpay (test key) says ${rz.status}, ${rz.amount} paise on that payment; ${audit.length} audit row(s); Support + Viewer locked in the panel and refused by the database; ${ev}`;
    });
  });

  test('R2: Support sees Razorpay ids, Viewer none; Refunds page loads for both', async ({ browser }) => {
    await check({ area: 'money', feature: 'Support sees Razorpay ids, Viewer none (job page + Refunds)', fid: 'R2', direction: 'role' }, async () => {
      const db = service();
      const { data: h } = await db.from('task_holds').select('provider_payment_id, refund_ref').eq('task_id', TASK).order('created_at', { ascending: false }).limit(1).single();
      const pay = String(h?.provider_payment_id ?? '');
      const rfnd = String(h?.refund_ref ?? '');
      assert(pay.startsWith('pay_') && rfnd.startsWith('rfnd_'), 'run R1 first: the hold needs a payment id and a refund id');
      const seen: Record<string, string> = {};
      for (const role of ['support', 'viewer'] as const) {
        const w = await adminAs(browser, role);
        const html: string[] = [];
        for (const url of [`/tasks/${TASK}`, '/refunds']) {
          const res = await w.page.goto(url);
          await settle(w.page);
          const raw = res ? await res.text().catch(() => '') : '';
          const dom = await w.page.content();
          assert(new URL(w.page.url()).pathname === url, `${role} was sent away from ${url}`);
          html.push(`${raw}\n${dom}`);
          if (url === '/refunds') assert(!/couldn[’']t load|Application error/i.test(await w.page.locator('body').innerText()), `${role}: the Refunds page did not load`);
        }
        const [task, refunds] = html as [string, string];
        if (role === 'support') {
          assert(task.includes(pay), 'Support does not see the payment id on the job page');
          seen.support = `job page shows ${pay}${task.includes(rfnd) ? ` and ${rfnd}` : ' (refund id not shown there)'}`;
        } else {
          assert(!RZP.test(task) && !RZP.test(refunds), 'Viewer sees a Razorpay id');
          assert(!task.includes(pay) && !task.includes(rfnd), 'Viewer sees this job\'s Razorpay ids');
          seen.viewer = 'no pay_/order_/rfnd_ id on the job page or Refunds';
        }
        await w.context.close();
      }
      return `Support: ${seen.support}; Viewer: ${seen.viewer}; Refunds page opens for both`;
    });
  });

  test('R3: Refunds page lists the pay per task refund; Viewer sees no id', async ({ browser }) => {
    await check({ area: 'money', feature: 'Pay per task refunds list on Refunds (Finance sees the id, Viewer does not)', fid: 'R3', direction: 'role' }, async () => {
      for (const role of ['finance', 'viewer'] as const) {
        const w = await adminAs(browser, role);
        await w.page.goto('/refunds');
        await settle(w.page);
        const row = w.page.locator('tr', { has: w.page.locator(`a[href="/tasks/${TASK}"]`) }).first();
        assert((await row.count()) > 0, `${role}: no pay per task refund row links to the task`);
        const text = await row.innerText();
        if (role === 'finance') assert(/rfnd_/.test(text), 'Finance does not see the refund id in the row');
        else {
          assert(/Hidden for your role/.test(text), 'Viewer row does not say the id is hidden');
          assert(!/rfnd_/.test(text) && !/pay_/.test(text), 'Viewer sees a Razorpay id in the row');
        }
        await w.context.close();
      }
      return 'Finance sees rfnd_ in the task row; Viewer sees "Hidden for your role" and no id';
    });
  });
});
