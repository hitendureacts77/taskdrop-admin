/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
// Plan task 1.41, area M: "Cancel and refund" on the job page had no e2e check (inventory a1, section 5).
// A pay-per-task job of the Plan B test pair (simulated hold, no real money) is hired and paid, then:
//   - Support and Viewer see the button locked, and the database refuses them too (called with their own session);
//   - Finance cancels it: the box names the exact amount and says it can't be undone; afterwards the hold refunds
//     exactly what was charged (paise), the customer and the worker are told, the audit log has the row;
//   - a second cancel (a second staff member, or the same one again) is refused and moves no more money.
import { createClient } from '@supabase/supabase-js';
import { test, adminAs, settle } from '../lib/fixtures';
import { assert, auditSince, check, confirmAct, shot } from '../lib/act';
import { PAIR, makePlanBJob } from '../lib/make';
import { anonKey, gatewaySecret, supabaseUrl } from '../lib/env';
import { STAFF, api, customer, service, until, type StaffRole } from '../lib/supa';

const AREA = 'jobs';

/** The admin_* RPC called with a staff member's own session, as the panel's server would (database role check). */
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

test.describe('jobs: (b) cancel and refund', () => {
  test('Cancel and refund: amount in the box, paise-exact refund, both told, audited, wrong roles refused, no double refund', async ({ browser }) => {
    await check({ area: AREA, feature: 'Cancel and refund (job page)', fid: 'M-cancel', direction: 'admin→customer' }, async () => {
      const db = service();
      const taskId = await makePlanBJob(`[e2e] admin v2 cancel and refund ${Date.now().toString(36)}`);
      const { data: h0 } = await db.from('task_holds').select('id, status, charged_minor, provider').eq('task_id', taskId).eq('status', 'held').single();
      assert(h0 && ['simulated', 'taskdrop_account'].includes(String(h0.provider)), `expected a held test hold, saw ${JSON.stringify(h0)}`);
      const charged = Number(h0.charged_minor);

      // Wrong roles: locked in the panel, refused in the database.
      for (const role of ['support', 'viewer'] as const) {
        const w = await adminAs(browser, role);
        await w.page.goto(`/tasks/${taskId}`);
        await settle(w.page);
        const btn = w.page.getByRole('button', { name: 'Cancel and refund' });
        if (await btn.count()) assert(await btn.first().isDisabled(), `${role} can press Cancel and refund`);
        await w.context.close();
        const refused = await rpcAs(role, 'admin_cancel_task_with_refund', { p_task_id: taskId, p_reason: 'e2e wrong role' });
        assert(refused && /can.t do this|admins only/i.test(refused), `${role} was not refused by the database: ${refused}`);
      }
      const { data: still } = await db.from('tasks').select('status').eq('id', taskId).single();
      assert(still?.status === 'LOCKED', `a refused role changed the job (${still?.status})`);

      // Finance cancels from the job page.
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'finance');
      await w.page.goto(`/tasks/${taskId}`);
      await settle(w.page);
      await w.page.getByRole('button', { name: 'Cancel and refund' }).first().click();
      const modal = w.page.locator('.v2-modal').last();
      await modal.waitFor({ state: 'visible', timeout: 5_000 });
      const boxText = await modal.innerText();
      const rupees = (charged / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
      assert(boxText.includes(rupees), `the box does not name the amount ₹${rupees}: ${boxText.slice(0, 300)}`);
      assert(/can.t be undone/i.test(boxText), 'the box does not say it cannot be undone');
      assert(/told/i.test(boxText), 'the box does not say who is told');
      await modal.locator('.mf button[type="button"]').first().click(); // the box's own close button; nothing is sent
      const r = await confirmAct(w.page, w.page.getByRole('button', { name: 'Cancel and refund' }).first(), { reason: 'e2e v2: cancel a test job' });
      const ev = await shot(w.page, AREA, 'cancel-and-refund');
      await w.context.close();
      assert(r.ok, `cancel refused: ${r.message}`);
      assert(!/Refunds page/.test(r.message), `the toast still sends staff to the Refunds page: ${r.message}`);

      const { data: t1 } = await db.from('tasks').select('status').eq('id', taskId).single();
      assert(t1?.status === 'CANCELLED', `job not cancelled (${t1?.status})`);
      const h1 = await until(async () => {
        const { data } = await db.from('task_holds').select('status, failed_from, refund_minor, release_minor').eq('id', h0.id).single();
        // 'failed' from refund_asked: the made-up test payment can't be refunded at Razorpay (see makePlanBJob).
        const asked = ['refund_asked', 'refunded'].includes(String(data?.status)) || (data?.status === 'failed' && data?.failed_from === 'refund_asked');
        return data && asked ? data : null;
      }, 30_000);
      assert(Number(h1.refund_minor) === charged && Number(h1.release_minor ?? 0) === 0, `refund ${h1.refund_minor} / release ${h1.release_minor}, expected ${charged} / 0`);

      const notes = (await api<any[]>(await customer(PAIR.poster), 'notifications/listNotifications', { limit: 30 })).data ?? [];
      assert(notes.some((n: any) => n.kind === 'admin_cancelled' && n.task_id === taskId), 'the customer was not told');
      const wnotes = (await api<any[]>(await customer(PAIR.worker), 'notifications/listNotifications', { limit: 30 })).data ?? [];
      assert(wnotes.some((n: any) => n.kind === 'admin_cancelled' && n.task_id === taskId), 'the worker was not told');
      const audit = await auditSince(since, { action: /cancel_task_with_refund/, target: taskId });
      assert(audit.length >= 1, 'no audit row for the cancel');

      // A second press (another staff member at the same time, or a stale tab) is refused and moves nothing more.
      const again = await rpcAs('admin', 'admin_cancel_task_with_refund', { p_task_id: taskId, p_reason: 'e2e second press' });
      assert(again && /already closed/i.test(again), `a second cancel was not refused: ${again}`);
      const { data: h2 } = await db.from('task_holds').select('refund_minor').eq('task_id', taskId);
      const asked = (h2 ?? []).reduce((a: number, x: any) => a + Number(x.refund_minor ?? 0), 0);
      assert(asked === charged, `refunds asked add up to ${asked}, expected ${charged}`);
      return `job ${taskId} (provider ${h0.provider}): support + viewer locked and refused by the database; finance box named ₹${rupees}; toast "${r.message}"; hold refund ${charged} paise, release 0; customer and worker told; audit row; second cancel refused; ${ev}`;
    });
  });
});
