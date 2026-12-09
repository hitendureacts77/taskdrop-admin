/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
/**
 * Test data makers (pass 2): the rows the "blocked" checks of pass 1 were missing, made on STAGING with
 * fake seed people only. Each one goes through the real product path wherever the product still has one,
 * and says plainly where a test helper stands in for a step the product cannot reach any more.
 *
 * - payRazorpayTestLink: pays a Razorpay Payment Link made on the CURRENT test account, in test mode, with
 *   the provider's own demo bank ("Netbanking → PNB → Success"; no card, no real money). The phone it asks
 *   for is a fake seed number (98880…).
 * - makePlanBJob: an [e2e] job of the Plan B test pair with a simulated hold that is "held".
 * - makeFailedMove: such a job whose release the provider "refused". The release is asked for normally
 *   (poster approves); then the same database call the money mover makes when the provider says no
 *   (plan_b_record_move with ok = false) is made at once, before the mover can send it. Simulated hold only.
 * - makeActivePromotion: an [e2e] post of the test poster, promoted for one day (₹20) and paid on Razorpay.
 * - makeRefundDue: an [e2e] job paid through a Razorpay escrow link and then cancelled by the poster, so the
 *   admin has a refund to send. Since Plan B (migration 195) no app flow leaves a hired job unpaid for a
 *   Payment Link (pay-per-task opens a hold; the old wallet flow pays from the wallet), so the hire step is
 *   written the way lock_bid writes it (assignment + LOCKED), by the service key, on a fake poster with an
 *   empty wallet. Everything after it is real: link, test payment, sync, cancel, refund, ledger.
 */
import type { Browser } from '@playwright/test';
import { Blocked } from './act';
import { SEED, api, customer, moneyFn, must, service, supabaseFn, until } from './supa';
import { CUSTOMER_URL } from './env';

export const PAIR = { poster: '5eed0000-0000-4000-8000-000000000001', worker: '5eed0000-0000-4000-8000-000000000002' };
/** A fake seed poster with an empty wallet (so nothing is ever paid from a wallet for the refund job). */
export const REFUND_POSTER = SEED(0x0a);
/** A fake seed worker with a UPI payout account. */
export const WITHDRAW_WORKER = SEED(0x19);

/** Pays a Razorpay test-mode Payment Link with the demo bank. Throws when Razorpay does not show test mode. */
export async function payRazorpayTestLink(browser: Browser, url: string, phone = '9888000001'): Promise<void> {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForLoadState('domcontentloaded');
    await page.getByText('Test Mode').first().waitFor({ timeout: 30_000 });
    const frame = async () => {
      for (let i = 0; i < 20; i++) {
        const f = page.frames().find((x) => /checkout|api\.razorpay/.test(x.url()));
        if (f && (await f.locator('input[type="tel"], input[name="contact"]').count())) return f;
        await page.waitForTimeout(1000);
      }
      throw new Error('Razorpay checkout did not open');
    };
    const fr = await frame();
    await fr.locator('input[type="tel"], input[name="contact"]').first().fill(phone);
    await fr.getByRole('button', { name: 'Continue' }).click();
    await fr.getByText('Netbanking', { exact: true }).first().click({ timeout: 30_000 });
    const pop = ctx.waitForEvent('page', { timeout: 30_000 });
    await fr.getByText('PNB', { exact: true }).first().click();
    const bank = await pop;
    await bank.waitForLoadState('domcontentloaded');
    await bank.getByText('This is just a demo bank page').waitFor({ timeout: 30_000 });
    await bank.getByRole('button', { name: /^success$/i }).first().click();
    await page.waitForTimeout(8000);
  } finally {
    await ctx.close();
  }
}

/** Calls the razorpay function's sync until the payment row is paid. */
async function syncPaid(userId: string, paymentId: string) {
  const s = await customer(userId);
  return until(async () => {
    const r = await supabaseFn(s, 'razorpay', { action: 'sync', paymentId });
    return r.body?.status === 'paid' ? r.body : null;
  }, 60_000, 4_000);
}

export async function makePlanBJob(title: string): Promise<string> {
  const p = await customer(PAIR.poster);
  const wk = await customer(PAIR.worker);
  const mode = (await api<any>(p, 'wallet/getMoneyMode', {})).data;
  if (mode?.flow !== 'plan_b') throw new Blocked(`money flow is ${mode?.flow}, the test pair needs plan_b`);
  const task = await must<{ id: string }>(p, 'tasks/createTask', { pillar: 'services', title, description: 'End-to-end test of the admin v2. Safe to ignore.', benchmarkMinor: 10000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
  const bid = await must<{ id: string }>(wk, 'bids/placeBid', { taskId: task.id, priceMinor: 10000, timeLimitMinutes: 60, message: 'I can do this today.' });
  await must(p, 'bids/lockBid', { bidId: bid.id });
  const co = await moneyFn(p, { action: 'checkout', taskId: task.id, returnUrl: `${CUSTOMER_URL}/` });
  if (co.error) throw new Blocked(`simulated checkout refused: ${String(co.error)}`);
  const sy = await moneyFn(p, { action: 'sync', taskId: task.id, simulate: true });
  if (sy.status === 'held') return task.id;
  // Current Plan B (provider 'taskdrop_account', user repo migration 341): the payment is a Razorpay checkout into
  // TaskDrop's account. A test can't pay it, so it records the payment exactly as the webhook does: the service
  // key calls plan_b_mark_paid with the hold's own order and amount (fake seed people, no real money). Only the
  // later refund to that made-up payment cannot reach Razorpay; the money mover then marks that move failed.
  const { data: h } = await service().from('task_holds').select('id, status, provider, provider_order_id, charged_minor')
    .eq('task_id', task.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!h || h.status !== 'awaiting_payment' || !h.provider_order_id || h.provider === 'simulated') {
    throw new Blocked(`hold not held and not payable by the test: ${JSON.stringify(h ?? sy).slice(0, 160)}`);
  }
  const { data: res, error } = await service().rpc('plan_b_mark_paid', {
    p_order_id: h.provider_order_id, p_payment_id: `pay_e2e${String(h.id).replace(/-/g, '').slice(0, 14)}`,
    p_transfer_id: null, p_amount_minor: Number(h.charged_minor),
  });
  if (error || res !== 'held') throw new Blocked(`recording the test payment failed: ${error?.message ?? res}`);
  return task.id;
}

export async function makeDispute(title = '[e2e] planb dispute'): Promise<string> {
  const id = await makePlanBJob(title);
  const p = await customer(PAIR.poster);
  const wk = await customer(PAIR.worker);
  await must(wk, 'jobs/startTask', { taskId: id });
  await must(wk, 'jobs/submitProof', { taskId: id, summary: 'Done as agreed.', files: [] });
  await must(wk, 'jobs/markWorkDone', { taskId: id });
  await must(p, 'disputes/openDispute', { taskId: id, reason: 'End-to-end test: admin v2 dispute decision.' });
  return id;
}

/** An [e2e] Plan B job whose release is "failed" (see the file note). Tries up to 3 jobs if the mover wins the race. */
export async function makeFailedMove(): Promise<{ taskId: string; holdId: string; title: string }> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const title = `[e2e] admin v2 stuck move ${Date.now().toString(36)}`;
    const id = await makePlanBJob(title);
    const p = await customer(PAIR.poster);
    const wk = await customer(PAIR.worker);
    await must(wk, 'jobs/startTask', { taskId: id });
    await must(wk, 'jobs/submitProof', { taskId: id, summary: 'Done as agreed.', files: [] });
    await must(wk, 'jobs/markWorkDone', { taskId: id });
    const { data: hold } = await service().from('task_holds').select('id, provider').eq('task_id', id).single();
    if (hold?.provider !== 'simulated') throw new Blocked(`hold provider is ${hold?.provider}, only a simulated hold may be failed on purpose`);
    await must(p, 'jobs/confirmRelease', { taskId: id });
    const r = await service().rpc('plan_b_record_move', { p_hold_id: hold.id, p_part: 'release', p_ok: false, p_ref: null, p_note: 'e2e test helper: the (simulated) payment company refused this move' });
    if (r.error) throw new Error(`plan_b_record_move: ${r.error.message}`);
    if (r.data === 'failed') return { taskId: id, holdId: hold.id, title };
  }
  throw new Blocked('the money mover sent the release before the test could mark it failed, 3 times');
}

export async function makeActivePromotion(browser: Browser): Promise<{ promotionId: string; taskId: string; amountMinor: number }> {
  const p = await customer(PAIR.poster);
  const task = await must<{ id: string }>(p, 'tasks/createTask', { pillar: 'services', title: '[e2e] admin v2 promotion', description: 'End-to-end test of stopping a promotion from the admin. Safe to ignore.', benchmarkMinor: 10000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
  const promo = await must<any>(p, 'promotions/startPromotion', { taskId: task.id, days: 1, amountMinor: 2000 });
  const link = await supabaseFn(p, 'razorpay', { action: 'create-link', purpose: 'promotion', promotionId: promo.id });
  if (link.status !== 200 || !link.body?.url) throw new Blocked(`Razorpay link refused: ${link.status} ${link.body?.error ?? ''}`);
  await payRazorpayTestLink(browser, String(link.body.url));
  await syncPaid(PAIR.poster, link.body.paymentId);
  const { data } = await service().from('task_promotions').select('status').eq('id', promo.id).single();
  if (data?.status !== 'active') throw new Error(`promotion is ${data?.status} after the test payment`);
  return { promotionId: promo.id, taskId: task.id, amountMinor: 2000 };
}

export async function makeRefundDue(browser: Browser): Promise<{ taskId: string; title: string; dueMinor: number; paymentId: string }> {
  const db = service();
  const p = await customer(REFUND_POSTER);
  const wk = await customer(PAIR.worker);
  const title = `[e2e] admin v2 refund ${Date.now().toString(36)}`;
  const task = await must<{ id: string }>(p, 'tasks/createTask', { pillar: 'services', title, description: 'End-to-end test of sending a refund from the admin (Razorpay test mode). Safe to ignore.', benchmarkMinor: 10000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
  const bid = await must<{ id: string }>(wk, 'bids/placeBid', { taskId: task.id, priceMinor: 10000, timeLimitMinutes: 60, message: 'I can do this today.' });
  // Test helper: the hire as lock_bid writes it, without paying from a wallet or opening a Plan B hold.
  const escrow = Math.round(10000 * 1.03);
  const a = await db.from('assignments').insert({ task_id: task.id, bid_id: bid.id, worker_id: PAIR.worker, escrow_minor: escrow, payout_mode: 'one_time' });
  if (a.error) throw new Error(`assignment: ${a.error.message}`);
  await db.from('bids').update({ is_locked: true }).eq('id', bid.id);
  const t = await db.from('tasks').update({ status: 'LOCKED', locked_bid_id: bid.id, locked_minor: 10000, payout_mode: 'one_time' }).eq('id', task.id).ilike('title', '[e2e]%');
  if (t.error) throw new Error(`lock: ${t.error.message}`);
  const link = await supabaseFn(p, 'razorpay', { action: 'create-link', purpose: 'escrow', taskId: task.id });
  if (link.status !== 200 || !link.body?.url) throw new Blocked(`Razorpay escrow link refused: ${link.status} ${link.body?.error ?? ''}`);
  await payRazorpayTestLink(browser, String(link.body.url), '9888000010');
  const sy = await syncPaid(REFUND_POSTER, link.body.paymentId);
  const { data: funded } = await db.from('tasks').select('funded_at, funding_payment_id').eq('id', task.id).single();
  if (!funded?.funded_at) throw new Error(`paid (${JSON.stringify(sy).slice(0, 80)}) but the job is not funded`);
  await must(p, 'tasks/cancelTask', { taskId: task.id, reason: 'End-to-end test: cancel so the admin can send the refund.' });
  const due = await until(async () => {
    const { data } = await db.from('refunds_outstanding').select('due_minor').eq('task_id', task.id).maybeSingle();
    return data && Number(data.due_minor) > 0 ? Number(data.due_minor) : null;
  }, 20_000);
  return { taskId: task.id, title, dueMinor: due, paymentId: link.body.paymentId };
}

/** Reads a settings value straight from the database (for the "put back" checks). */
export async function settingValue(key: string): Promise<unknown> {
  const { data } = await service().from('settings').select('value').eq('key', key).maybeSingle();
  return data?.value;
}
