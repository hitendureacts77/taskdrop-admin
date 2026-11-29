/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, customerAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { Blocked, assert, auditSince, check, confirmAct, customerReady, shot } from '../lib/act';
import { api, customer, moneyFn, must, service, until } from '../lib/supa';
import { CUSTOMER_URL } from '../lib/env';

const AREA = 'disputes';
const POSTER = '5eed0000-0000-4000-8000-000000000001'; // e2e seed poster (Plan B test pair)
const WORKER = '5eed0000-0000-4000-8000-000000000002'; // e2e seed worker

test.describe('disputes: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

/** Open [e2e] Plan B disputes with a held simulated hold, newest first. */
async function e2eDisputes(): Promise<string[]> {
  const { data } = await service().from('tasks').select('id, title, status, poster_id').eq('status', 'DISPUTED').ilike('title', '[e2e]%').eq('poster_id', POSTER).order('updated_at', { ascending: false }).limit(20);
  const ids = (data ?? []).map((t: any) => t.id as string);
  const { data: holds } = await service().from('task_holds').select('task_id, status, provider').in('task_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  const ok = new Set((holds ?? []).filter((h: any) => h.status === 'held' && h.provider === 'simulated').map((h: any) => h.task_id));
  return ids.filter((id) => ok.has(id));
}

async function decide(browser: any, taskId: string, outcome: 'worker' | 'poster' | 'split') {
  const w = await adminAs(browser, 'finance');
  await w.page.goto(`/tasks/${taskId}`);
  await settle(w.page);
  const box = w.page.locator('.wp2-decide');
  if (!(await box.count())) {
    const ev = await shot(w.page, AREA, `no-decide-${outcome}`);
    await w.context.close();
    throw new Error(`no decision box on the job page; ${ev}`);
  }
  const label = outcome === 'worker' ? /The work stands/ : outcome === 'poster' ? /^Refund / : /^Split/;
  await box.locator('label.wp2-opt').filter({ hasText: label }).click();
  const r = await confirmAct(w.page, box.getByRole('button', { name: 'Confirm decision' }), { word: 'DECIDE', reason: `e2e v2 ${outcome} decision on a test job` });
  const ev = await shot(w.page, AREA, `decided-${outcome}`);
  await w.context.close();
  assert(r.ok, `decision refused: ${r.message}`);
  assert(!/no toast/.test(r.message), `no confirmation toast after the decision (${r.message})`);
  return { message: r.message, shot: ev };
}

async function afterDecision(taskId: string, want: string[], since = Date.now() - 180_000) {
  const p = await customer(POSTER);
  const wk = await customer(WORKER);
  const hold = await until(async () => {
    const h = await api<any>(p, 'wallet/getTaskHold', { taskId });
    if (h.ok && h.data && want.includes(h.data.status)) return h.data;
    await moneyFn(p, { action: 'settle', taskId });
    return null;
  }, 90_000, 4_000);
  const task = (await api<any>(p, 'tasks/getTaskDetail', { taskId })).data?.task;
  const pn = ((await api<any[]>(p, 'notifications/listNotifications', { limit: 40 })).data ?? []).filter((n: any) => n.task_id === taskId && Date.parse(n.created_at) >= since - 2_000);
  const wn = ((await api<any[]>(wk, 'notifications/listNotifications', { limit: 40 })).data ?? []).filter((n: any) => n.task_id === taskId && Date.parse(n.created_at) >= since - 2_000);
  return { hold, task, pn, wn };
}

/**
 * B2 (pass 2): after "pay the worker" or "refund", both people have a "The problem was decided" notice that
 * carries the admin's reason, and nobody got the plain "approved your work" notice. Returns the evidence.
 */
/** B6 (pass 2): the job page says the admin's decision, not "The worker was paid and TaskDrop took its share". */
async function jobWording(browser: any, taskId: string, want: RegExp, name: string): Promise<string> {
  const w = await adminAs(browser, 'admin');
  await w.page.goto(`/tasks/${taskId}`);
  await settle(w.page);
  const text = await w.page.locator('main').innerText();
  const ev = await shot(w.page, AREA, `job-after-${name}`);
  await w.context.close();
  assert(!/The worker was paid and TaskDrop took its share/.test(text), `job page still says "The worker was paid and TaskDrop took its share"; ${ev}`);
  const hit = text.split('\n').find((l) => want.test(l));
  assert(hit, `job page does not say ${want}; ${ev}`);
  return `job page: "${hit.trim().slice(0, 110)}"; ${ev}`;
}

function decidedNotices(a: { pn: any[]; wn: any[] }, outcome: 'worker' | 'poster'): string {
  const decided = (l: any[]) => l.filter((n: any) => /^The problem was decided/.test(String(n.title)));
  const why = `e2e v2 ${outcome} decision on a test job`;
  const pd = decided(a.pn);
  const wd = decided(a.wn);
  assert(pd.length > 0, `poster has no "The problem was decided" notice (titles: ${a.pn.map((n: any) => n.title).join(' | ')})`);
  assert(wd.length > 0, `worker has no "The problem was decided" notice (titles: ${a.wn.map((n: any) => n.title).join(' | ')})`);
  assert(pd.some((n: any) => String(n.body).includes(why)), `poster notice has no reason: "${pd[0]?.body}"`);
  assert(wd.some((n: any) => String(n.body).includes(why)), `worker notice has no reason: "${wd[0]?.body}"`);
  const approved = [...a.pn, ...a.wn].filter((n: any) => /approved your work/i.test(String(n.title)));
  assert(!approved.length, `someone was told "${approved[0]?.title}" after an admin decision`);
  return `poster "${pd[0].title}", worker "${wd[0].title}", both with the reason; no "approved your work"`;
}

/** A fresh [e2e] Plan B dispute by the test pair (simulated hold), for when the pool runs out. */
async function makeDispute(): Promise<string> {
  const p = await customer(POSTER);
  const wk = await customer(WORKER);
  const task = await must<{ id: string }>(p, 'tasks/createTask', { pillar: 'services', title: '[e2e] planb dispute', description: 'End-to-end test of the admin v2 dispute decision. Safe to ignore.', benchmarkMinor: 10000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
  const bid = await must<{ id: string }>(wk, 'bids/placeBid', { taskId: task.id, priceMinor: 10000, timeLimitMinutes: 60, message: 'I can do this today.' });
  await must(p, 'bids/lockBid', { bidId: bid.id });
  const co = await moneyFn(p, { action: 'checkout', taskId: task.id, returnUrl: `${CUSTOMER_URL}/` });
  if (co.error) throw new Blocked(`simulated checkout refused: ${String(co.error)}`);
  const sy = await moneyFn(p, { action: 'sync', taskId: task.id, simulate: true });
  if (sy.status !== 'held') throw new Blocked(`simulated hold not held: ${JSON.stringify(sy).slice(0, 120)}`);
  await must(wk, 'jobs/startTask', { taskId: task.id });
  await must(wk, 'jobs/submitProof', { taskId: task.id, summary: 'Done as agreed.', files: [] });
  await must(wk, 'jobs/markWorkDone', { taskId: task.id });
  await must(p, 'disputes/openDispute', { taskId: task.id, reason: 'End-to-end test: admin v2 dispute decision.' });
  return task.id;
}

test.describe('disputes: (b) admin → customer and (c) customer → admin', () => {
  let pool: string[] = [];
  test.beforeAll(async () => {
    pool = await e2eDisputes();
  });

  test('Split → refund line to the poster, release line to the worker, both told, job finished', async ({ browser }) => {
    await check({ area: AREA, feature: 'Decide dispute: split', fid: 'F157', direction: 'admin→customer' }, async () => {
      const id = pool.shift() ?? (await makeDispute());
      const t0 = Date.now();
      const d = await decide(browser, id, 'split');
      const a = await afterDecision(id, ['split'], t0);
      assert(Number(a.hold.release_minor) > 0 && Number(a.hold.refund_minor) > 0, `split hold amounts wrong: ${JSON.stringify(a.hold)}`);
      assert(a.pn.length > 0, 'poster got no notification for the job');
      assert(a.wn.length > 0, 'worker got no notification for the job');
      assert(a.task && a.task.status !== 'DISPUTED', `job still ${a.task?.status}`);
      const b6 = await jobWording(browser, id, /An admin split the money/, 'split');
      const c = await customerAs(browser, POSTER);
      await c.page.goto('/wallet');
      await customerReady(c.page);
      const cs = await shot(c.page, AREA, 'split-poster-wallet');
      await c.context.close();
      return `task ${id}: toast "${d.message}"; hold split release ${a.hold.release_minor} / refund ${a.hold.refund_minor}; job ${a.task.status}; notices poster ${a.pn.length}, worker ${a.wn.length}; ${b6}; ${d.shot}; ${cs}`;
    });
  });

  test('Pay the worker → release, worker told, job completed', async ({ browser }) => {
    await check({ area: AREA, feature: 'Decide dispute: pay the worker', fid: 'F156', direction: 'admin→customer' }, async () => {
      const id = pool.shift() ?? (await makeDispute());
      const t0 = Date.now();
      const d = await decide(browser, id, 'worker');
      const a = await afterDecision(id, ['released', 'release_asked'], t0);
      assert(a.wn.length > 0, 'worker got no notification');
      assert(a.pn.length > 0, 'the poster got no notification about the decision (the box says both people are told)');
      // B2 (pass 2): both get "The problem was decided…" with the reason; the worker is not told the poster approved.
      const b2 = decidedNotices(a, 'worker');
      const b6 = await jobWording(browser, id, /An admin decided the work stands/, 'pay-worker');
      return `task ${id}: toast "${d.message}"; hold ${a.hold.status}; job ${a.task?.status}; ${b2}; ${b6}; ${d.shot}`;
    });
  });

  test('Refund the poster → refund, poster told, job cancelled', async ({ browser }) => {
    await check({ area: AREA, feature: 'Decide dispute: refund the poster', fid: 'F156', direction: 'admin→customer' }, async () => {
      const id = pool.shift() ?? (await makeDispute());
      const t0 = Date.now();
      const d = await decide(browser, id, 'poster');
      const a = await afterDecision(id, ['refunded'], t0);
      assert(a.pn.length > 0, 'poster got no notification');
      assert(a.task?.status === 'CANCELLED', `job is ${a.task?.status}, expected CANCELLED`);
      const raw: any = (await api<any>(await customer(POSTER), 'wallet/getMoneyLedger', { limit: 50 })).data;
      const ledger: any[] = Array.isArray(raw) ? raw : ((Object.values(raw ?? {}).find((v) => Array.isArray(v)) as any[]) ?? []);
      const line = ledger.find((l: any) => (l.task_id ?? l.taskId) === id && /refund/i.test(JSON.stringify(l)));
      assert(line, `no refund line for the job in the poster money ledger (${ledger.length} lines, keys ${Object.keys(raw ?? {}).join(',')})`);
      const b2 = decidedNotices(a, 'poster');
      const b6 = await jobWording(browser, id, /An admin refunded/, 'refund');
      return `task ${id}: toast "${d.message}"; hold refunded ${a.hold.refund_minor}; job CANCELLED; ${b2}; ${b6}; ledger line ${JSON.stringify(line).slice(0, 120)}`;
    });
  });

  test('A dispute opened in the app shows on Disputes and on the job page', async ({ browser }) => {
    await check({ area: AREA, feature: 'Customer opens a dispute', fid: 'F155', direction: 'customer→admin' }, async () => {
      const p = await customer(POSTER);
      const wk = await customer(WORKER);
      const mode = (await api<any>(p, 'wallet/getMoneyMode', {})).data;
      if (mode?.flow !== 'plan_b') throw new Blocked(`money flow is ${mode?.flow}, the test pair needs plan_b`);
      const task = await must<{ id: string }>(p, 'tasks/createTask', {
        pillar: 'services',
        title: '[e2e] admin v2 dispute',
        description: 'End-to-end test of the admin v2 dispute pages. Safe to ignore.',
        benchmarkMinor: 10000,
        timeLimitMinutes: 60,
        kind: 'request',
        assignmentMode: 'bids',
      });
      const bid = await must<{ id: string }>(wk, 'bids/placeBid', { taskId: task.id, priceMinor: 10000, timeLimitMinutes: 60, message: 'I can do this today.' });
      await must(p, 'bids/lockBid', { bidId: bid.id });
      const co = await moneyFn(p, { action: 'checkout', taskId: task.id, returnUrl: `${CUSTOMER_URL}/` });
      if (co.error) throw new Blocked(`simulated checkout refused: ${String(co.error)}`);
      const sy = await moneyFn(p, { action: 'sync', taskId: task.id, simulate: true });
      if (sy.status !== 'held') throw new Blocked(`simulated hold not held: ${JSON.stringify(sy).slice(0, 120)}`);
      await must(wk, 'jobs/startTask', { taskId: task.id });
      await must(wk, 'jobs/submitProof', { taskId: task.id, summary: 'Done as agreed.', files: [] });
      await must(wk, 'jobs/markWorkDone', { taskId: task.id });
      await must(p, 'disputes/openDispute', { taskId: task.id, reason: 'End-to-end test: admin v2 dispute pages.' });
      const w = await adminAs(browser, 'admin');
      await w.page.goto('/disputes');
      await settle(w.page);
      const listed = await w.page.locator(`a[href*="${task.id}"]`).count();
      const ev1 = await shot(w.page, AREA, 'dispute-in-list');
      await w.page.goto(`/tasks/${task.id}`);
      await settle(w.page);
      const decideBox = await w.page.locator('.wp2-decide').count();
      const ev2 = await shot(w.page, AREA, 'dispute-job-page');
      await w.page.goto('/needs-you');
      await settle(w.page);
      const needs = await w.page.locator(`a[href*="${task.id}"]`).count();
      await w.context.close();
      assert(listed > 0, `new dispute ${task.id} not on /disputes`);
      assert(decideBox > 0, 'job page has no decision box');
      return `task ${task.id}: on /disputes, decision box on the job page, Needs you ${needs ? 'yes' : 'NO'}; ${ev1}; ${ev2}`;
    });
  });
  test('Viewer: is "Hide this job" refused?', async ({ browser }) => {
    await check({ area: AREA, feature: 'Viewer cannot hide a job', fid: 'F210', direction: 'role' }, async () => {
      const { data } = await service().from('tasks').select('id').ilike('title', '[e2e] admin v2%').eq('status', 'CANCELLED').limit(1);
      const id = (data ?? [])[0]?.id as string | undefined;
      if (!id) throw new Blocked('no closed [e2e] test job to try it on');
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'viewer');
      await w.page.goto(`/tasks/${id}`);
      await settle(w.page);
      const btn = w.page.getByRole('button', { name: 'Hide this job' }).first();
      const enabled = (await btn.count()) ? await btn.isEnabled() : false;
      let result = { ok: false, message: 'button not enabled' };
      if (enabled) result = await confirmAct(w.page, btn, { reason: 'e2e v2 viewer probe' });
      const ev = await shot(w.page, AREA, 'viewer-hide-job');
      await w.context.close();
      const rows = (await auditSince(since)).filter((r: any) => String(r.target_id ?? '').includes(id) && String(r.actor ?? '').endsWith('a005'));
      assert(!rows.length, `a Viewer hid a job: ${rows.map((r: any) => r.action).join(',')}; ${ev}`);
      return `button enabled for Viewer: ${enabled}; result "${result.message}"; nothing written; ${ev}`;
    });
  });
});
