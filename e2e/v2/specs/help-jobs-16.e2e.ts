/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
// Plan task 1.41, the owner's "15-job five-minute test" (the list on /help has 16 jobs: JOBS in src/lib/how-admin-works.ts).
// One test per job. Each one follows the job's help-text path in the v2 admin as a role listed in `who`, really does the
// job, and then checks: (a) the confirm box says what happens before the change, (b) a role NOT in `who` is locked out
// (button hidden or greyed, or the server refuses), (c) no raw error text on the page and the help-text words are real
// buttons or links, and the result in the database and in the audit log.
// STAGING only, fake people (fa4e0001-… / 5eed0000-…) and [e2e] tasks only. Every app-wide setting is put back at once.
import { createClient } from '@supabase/supabase-js';
import type { Browser, Locator, Page } from '@playwright/test';
import { test, adminAs, settle, type Watched } from '../lib/fixtures';
import { assert, auditSince, buttonNear, confirmAct, shot, record } from '../lib/act';
import { PAIR, makeDispute, makePlanBJob, settingValue } from '../lib/make';
import { anonKey, gatewaySecret, supabaseUrl } from '../lib/env';
import { SEED, STAFF, api, customer, dropTask, emailOf, must, service, until, type StaffRole } from '../lib/supa';
import { JOBS } from '../../../src/lib/how-admin-works';

const AREA = 'help-jobs';
const LOW = 'fa4e0001-0000-0000-0000-000000000000';
const HIGH = 'fa4e0001-ffff-ffff-ffff-ffffffffffff';
const RAW_ERROR = /(Something went wrong|Application error|Unhandled Runtime|PGRST\d|SQLSTATE|violates (check|foreign|unique)|permission denied|\[object Object\]|TypeError|is not a function|digest:)/i;

/** The admin_* RPC called with a staff member's own session, as the panel's server would. Returns the error text, or null if it worked. */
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

const jobOf = (n: number) => JOBS[n - 1]!;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Follows a help-text path word: clicks the sidebar or tab link with that name (a count badge may follow the name). */
async function via(page: Page, label: string) {
  const link = page.getByRole('link', { name: new RegExp(`^${esc(label)}(\\s+was\\s.*?)?(\\s+\\d+\\+?( waiting)?)?$`, 's') }).first();
  const found = await link.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true, () => false);
  assert(found, `help text says "${label}" but no link with that name is on the page (${page.url()})`);
  await link.click();
  await settle(page);
}

/** The page shows no raw error text and no uncaught script error. */
async function clean(w: Watched, where: string) {
  const text = await w.page.locator('body').innerText();
  const m = RAW_ERROR.exec(text);
  assert(!m, `raw error text "${m?.[0]}" on ${where}`);
  const bad = w.errors.filter((e) => /^pageerror/.test(e));
  assert(!bad.length, `script error on ${where}: ${bad[0]}`);
}

/** A role outside `who` cannot press this: the button is not there or is greyed (or the whole page refuses the role). */
async function lockedFor(browser: Browser, role: StaffRole, path: string, find: (p: Page) => Locator): Promise<string> {
  const w = await adminAs(browser, role);
  try {
    await w.page.goto(path);
    await settle(w.page);
    const loc = find(w.page);
    const n = await loc.count();
    if (!n) return `${role}: not shown`;
    for (let i = 0; i < n; i++) {
      const el = loc.nth(i);
      const off = (await el.isDisabled().catch(() => false)) || (await el.getAttribute('aria-disabled')) === 'true';
      assert(off, `${role} can press it (${path})`);
    }
    return `${role}: greyed`;
  } finally {
    await w.context.close();
  }
}

/** Runs one job, records PASS/FAIL (with evidence) for the report, and fails the test on a problem. */
async function job(n: number, fn: (j: (typeof JOBS)[number]) => Promise<string>) {
  const j = jobOf(n);
  try {
    const evidence = await fn(j);
    record({ area: AREA, feature: `${n}. ${j.job}`, fid: `H${n}`, direction: 'admin', verdict: 'PASS', evidence: evidence.slice(0, 700) });
  } catch (e) {
    record({ area: AREA, feature: `${n}. ${j.job}`, fid: `H${n}`, direction: 'admin', verdict: 'FAIL', evidence: String((e as Error).message ?? e).slice(0, 700) });
    throw e;
  }
}

/** Audit rows by this staff member since a moment (the actions are the evidence). */
async function audited(since: string, role: StaffRole, want?: RegExp): Promise<string> {
  const rows = (await auditSince(since)).filter((r: any) => r.actor === STAFF[role].id && (!want || want.test(r.action)));
  assert(rows.length, `no audit row by ${role} since the change${want ? ` matching ${want}` : ''}`);
  return rows.map((r: any) => r.action).filter((a: string, i: number, all: string[]) => all.indexOf(a) === i).join(', ');
}

/** Opens a Confirm box, captures what it says, and runs it through confirmAct. */
async function doConfirm(page: Page, trigger: Locator, boxWords: RegExp, opts: Parameters<typeof confirmAct>[2] = {}) {
  let said = '';
  const r = await confirmAct(page, trigger, {
    ...opts,
    fill: async (modal) => {
      said = (await modal.innerText()).replace(/\s+/g, ' ');
      await opts.fill?.(modal);
    },
  });
  assert(boxWords.test(said), `the confirm box does not say what happens (${boxWords}): "${said.slice(0, 260)}"`);
  return { r, said };
}


test.describe('help jobs: the 16 jobs of /help, done end to end on staging', () => {
  test('1. Refund a customer', async ({ browser }) => {
    await job(1, async (j) => {
      const db = service();
      const taskId = await makePlanBJob(`[e2e] help job 1 refund ${Date.now().toString(36)}`);
      const { data: h0 } = await db.from('task_holds').select('id, charged_minor').eq('task_id', taskId).eq('status', 'held').single();
      assert(h0, 'no held hold for the test job');
      const charged = Number(h0.charged_minor);
      const lock = await lockedFor(browser, 'support', `/tasks/${taskId}`, (p) => p.getByRole('button', { name: 'Cancel and refund' }));
      const dbRefuse = await rpcAs('support', 'admin_cancel_task_with_refund', { p_task_id: taskId, p_reason: 'help job 1 wrong role' });
      assert(dbRefuse && /can.t do this|admins only/i.test(dbRefuse), `the database did not refuse Support: ${dbRefuse}`);
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'finance');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Tasks');
        await w.page.goto(`/tasks/${taskId}`);
        await settle(w.page);
        await clean(w, 'the job page');
        const { r, said } = await doConfirm(w.page, w.page.getByRole('button', { name: 'Cancel and refund' }).first(), /can.t be undone[\s\S]*told|told[\s\S]*can.t be undone/i, { reason: 'help job 1: cancel a test job' });
        assert(r.ok, `refused: ${r.message}`);
        await clean(w, 'the job page after the refund');
        const ev = await shot(w.page, AREA, 'job-01-refund');
        const { data: t } = await db.from('tasks').select('status').eq('id', taskId).single();
        assert(t?.status === 'CANCELLED', `task is ${t?.status}`);
        const h1 = await until(async () => {
          const { data } = await db.from('task_holds').select('refund_minor, release_minor, status').eq('id', h0.id).single();
          return data && Number(data.refund_minor) === charged ? data : null;
        }, 30_000);
        const acts = await audited(since, 'finance', /cancel_task_with_refund/);
        return `${j.path}: finance, box "${said.slice(0, 120)}…", toast "${r.message.slice(0, 80)}", hold refund ${h1.refund_minor}/${charged} paise (${h1.status}), audit ${acts}; ${lock}; support refused by the database; ${ev}`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('2. Send a worker their payout', async ({ browser }) => {
    await job(2, async (j) => {
      const db = service();
      const title = `[e2e] help job 2 payout ${Date.now().toString(36)}`;
      const taskId = await makePlanBJob(title);
      const { data: hold } = await db.from('task_holds').select('id').eq('task_id', taskId).single();
      const ins = await db.from('worker_payouts').insert({ hold_id: hold!.id, task_id: taskId, worker_id: PAIR.worker, amount_minor: 9700, kind: 'release', rail: 'manual_bank', status: 'due', payout_key: `e2e:help2:${taskId}` }).select('id').single();
      assert(!ins.error && ins.data, `could not seed a due payout: ${ins.error?.message}`);
      const pid = ins.data.id as string;
      // Support and Viewer read the list with no bank details and no button.
      const locks: string[] = [];
      for (const role of ['support', 'viewer'] as const) {
        locks.push(await lockedFor(browser, role, '/payouts', (p) => p.getByRole('button', { name: 'Mark as sent' })));
      }
      const dbRefuse = await rpcAs('support', 'admin_mark_payout_sent', { p_payout_id: pid, p_utr: 'HELPJOB2WRONG', p_note: null });
      assert(dbRefuse, 'the database let Support mark a payout as sent');
      const { data: still } = await db.from('worker_payouts').select('status').eq('id', pid).single();
      assert(still?.status === 'due', `payout changed to ${still?.status} after a refused role`);
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'finance');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Payouts');
        await clean(w, 'Payouts');
        const row = w.page.locator('tr').filter({ hasText: title });
        assert(await row.count(), 'the seeded payout is not on the Payouts page');
        const utr = `HELPJOB2${Date.now().toString(36).toUpperCase()}`.slice(0, 20);
        const { r, said } = await doConfirm(w.page, row.first().getByRole('button', { name: 'Mark as sent' }), /(only do this after|bank reference|worker is told)/i, {
          fill: async (m) => { await m.locator('input[name="utr"]').fill(utr); },
          reason: 'help job 2: test payout',
        });
        assert(r.ok, `refused: ${r.message}`);
        const { data: p } = await db.from('worker_payouts').select('status, utr, sent_by').eq('id', pid).single();
        assert(p?.status === 'sent' && p.utr === utr && p.sent_by === STAFF.finance.id, `payout row ${JSON.stringify(p)}`);
        const acts = await audited(since, 'finance', /payout/);
        await w.page.goto('/payouts?tab=sent');
        await settle(w.page);
        assert((await w.page.locator('main').innerText()).includes(utr), 'the UTR is not on the Sent tab');
        await clean(w, 'the Sent tab');
        return `${j.path}: finance, box "${said.slice(0, 100)}…", toast "${r.message.slice(0, 70)}", row sent with UTR by finance, audit ${acts}; ${locks.join(', ')}; Support refused by the database`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('3. Decide a dispute', async ({ browser }) => {
    await job(3, async (j) => {
      const db = service();
      const taskId = await makeDispute(`[e2e] help job 3 dispute ${Date.now().toString(36)}`);
      const lock = await lockedFor(browser, 'support', `/tasks/${taskId}`, (p) => p.getByRole('button', { name: 'Confirm decision' }));
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'finance');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Disputes');
        await clean(w, 'Disputes');
        await w.page.goto(`/tasks/${taskId}`);
        await settle(w.page);
        const box = w.page.locator('.wp2-decide');
        assert(await box.count(), 'no "Your decision" block on the job page');
        assert((await box.innerText()).includes('Your decision'), 'the block is not named "Your decision"');
        await box.locator('label.wp2-opt').filter({ hasText: /The work stands/ }).click();
        const { r, said } = await doConfirm(w.page, box.getByRole('button', { name: 'Confirm decision' }), /(worker|money|paid|released|told)/i, { word: 'DECIDE', reason: 'help job 3: pay the worker on a test dispute' });
        assert(r.ok, `refused: ${r.message}`);
        await clean(w, 'the job page after the decision');
        const { data: t } = await db.from('tasks').select('status').eq('id', taskId).single();
        assert(t?.status !== 'DISPUTED', `still ${t?.status}`);
        const acts = await audited(since, 'finance', /dispute|resolve/);
        return `${j.path}: finance, box "${said.slice(0, 120)}…", toast "${r.message.slice(0, 80)}", task now ${t?.status}, audit ${acts}; ${lock}`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('4. Stop a promotion', async ({ browser }) => {
    await job(4, async (j) => {
      const db = service();
      const poster = SEED(40);
      const task = await must<{ id: string }>(await customer(poster), 'tasks/createTask', { pillar: 'services', title: `[e2e] help job 4 promotion ${Date.now().toString(36)}`, description: 'Admin help test. Safe to ignore.', benchmarkMinor: 10000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
      const now = Date.now();
      const ins = await db.from('task_promotions').insert({ task_id: task.id, user_id: poster, amount_minor: 2000, days: 1, status: 'active', starts_at: new Date(now).toISOString(), ends_at: new Date(now + 86_400_000).toISOString() }).select('id').single();
      assert(!ins.error && ins.data, `could not seed a promotion: ${ins.error?.message}`);
      const lock = await lockedFor(browser, 'support', '/promotions', (p) => p.locator('tr').filter({ has: p.locator(`a[href="/tasks/${task.id}"]`) }).getByRole('button', { name: 'Stop' }));
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'finance');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Promotions');
        await clean(w, 'Promotions');
        const row = w.page.locator('tr').filter({ has: w.page.locator(`a[href="/tasks/${task.id}"]`) });
        const { r, said } = await doConfirm(w.page, row.first().getByRole('button', { name: 'Stop' }), /(not refunded|ends|stop)/i, { reason: 'help job 4: stop a test promotion' });
        assert(r.ok, `refused: ${r.message}`);
        const { data: p } = await db.from('task_promotions').select('status, refund_due_minor').eq('id', ins.data.id).single();
        assert(p?.status !== 'active', `promotion is still ${p?.status}`);
        assert(Number(p?.refund_due_minor ?? 0) === 0, `money owed back: ${p?.refund_due_minor}`);
        const acts = await audited(since, 'finance', /promo/);
        await dropTask(task.id);
        return `${j.path}: finance, box "${said.slice(0, 120)}…", toast "${r.message.slice(0, 80)}", promotion now ${p?.status}, nothing owed back, audit ${acts}; ${lock}`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('5. Find a person by phone', async ({ browser }) => {
    await job(5, async (j) => {
      const target = SEED(41);
      const email = await emailOf(target);
      const locks: string[] = [];
      for (const role of ['finance', 'viewer'] as const) {
        locks.push(await lockedFor(browser, role, '/users', (p) => p.getByRole('button', { name: 'Find', exact: true })));
      }
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'support');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'People');
        await clean(w, 'People');
        await w.page.getByText('Find by phone or email').first().waitFor({ timeout: 20_000 }).catch(() => { throw new Error('no "Find by phone or email" label on People'); });
        await w.page.locator('input[name="contact"]').first().fill(email);
        await w.page.getByRole('button', { name: 'Find', exact: true }).click();
        const hit = w.page.locator(`a[href="/users/${target}"]`);
        await hit.first().waitFor({ timeout: 20_000 });
        await clean(w, 'People after the search');
        const acts = await audited(since, 'support', /find|contact|search/);
        return `${j.path}: support found the person by whole email, a link to the person appeared, audit ${acts}; ${locks.join(', ')}`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('6. Suspend a person, or let them back in', async ({ browser }) => {
    await job(6, async (j) => {
      const target = SEED(42);
      const db = service();
      const locks: string[] = [];
      for (const role of ['finance', 'viewer'] as const) {
        locks.push(await lockedFor(browser, role, `/users/${target}`, (p) => p.getByRole('button', { name: 'Suspend', exact: true })));
      }
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'sales');
      let suspended = false;
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'People');
        await w.page.goto(`/users/${target}`);
        await settle(w.page);
        await clean(w, 'the person page');
        const s = await doConfirm(w.page, w.page.getByRole('button', { name: 'Suspend', exact: true }), /(tasks|offers|signed out|sign in)/i, { reason: 'help job 6: suspend a fake person, lifted at once' });
        assert(s.r.ok, `suspend refused: ${s.r.message}`);
        suspended = true;
        const { data: row } = await db.from('user_suspensions').select('id').eq('user_id', target).is('lifted_at', null);
        assert(row?.length, 'no open suspension row');
        await w.page.reload();
        await settle(w.page);
        await clean(w, 'the suspended person page');
        const b = await doConfirm(w.page, w.page.getByRole('button', { name: /^Let .* back in$/ }), /(back|sign in|again|tasks)/i);
        assert(b.r.ok, `let back in refused: ${b.r.message}`);
        suspended = false;
        const { data: open } = await db.from('user_suspensions').select('id').eq('user_id', target).is('lifted_at', null);
        assert(!open?.length, 'still suspended in the database');
        const acts = await audited(since, 'sales');
        return `${j.path}: sales, suspend box "${s.said.slice(0, 120)}…", let-back-in box "${b.said.slice(0, 80)}…", suspension opened then lifted, audit ${acts}; ${locks.join(', ')}`;
      } finally {
        if (suspended) {
          await w.page.reload().catch(() => {});
          await confirmAct(w.page, w.page.getByRole('button', { name: /^Let .* back in$/ })).catch(() => {});
          await db.from('user_suspensions').update({ lifted_at: new Date().toISOString() }).eq('user_id', target).is('lifted_at', null);
        }
        await w.context.close();
      }
    });
  });

  test('7. Fix a wrong birth date', async ({ browser }) => {
    await job(7, async (j) => {
      const target = SEED(43);
      const db = service();
      const wrong = '2015-01-01';
      const up = await db.from('age_checks').upsert({ user_id: target, birth_date: wrong, passed: false, min_age: 18 }, { onConflict: 'user_id' });
      assert(!up.error, `could not seed the wrong birth date: ${up.error?.message}`);
      await db.from('user_suspensions').update({ lifted_at: new Date().toISOString() }).eq('user_id', target).is('lifted_at', null);
      const sus = await db.from('user_suspensions').insert({ user_id: target, reason: 'Under the minimum age of 18 (birth date entered at sign-up)' });
      assert(!sus.error, `could not seed the age lock: ${sus.error?.message}`);
      const locks: string[] = [];
      for (const role of ['sales', 'viewer'] as const) {
        locks.push(await lockedFor(browser, role, '/users', (p) => p.getByRole('button', { name: 'Fix a wrong birth date' })));
      }
      const dbRefuse = await rpcAs('sales', 'admin_fix_birth_date', { p_birth_date: '1990-01-01', p_reason: 'help job 7 wrong role', p_user: target });
      assert(dbRefuse, 'the database let Sales fix a birth date');
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'support');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'People');
        await clean(w, 'People');
        await w.page.goto('/users/' + target);
        await settle(w.page);
        const real = '1990-05-05';
        const { r, said } = await doConfirm(w.page, w.page.getByRole('button', { name: 'Fix a wrong birth date' }).first(), /(sign in again|18|ID)/i, {
          fill: async (m) => {
            await m.locator('input[name="birthDate"]').fill(real);
          },
          reason: 'help job 7: saw their ID (test)',
        });
        assert(r.ok, `refused: ${r.message}`);
        const { data: a } = await db.from('age_checks').select('birth_date, passed').eq('user_id', target).single();
        assert(a?.birth_date === real && a.passed === true, `age_checks ${JSON.stringify(a)}`);
        const { data: open } = await db.from('user_suspensions').select('id').eq('user_id', target).is('lifted_at', null);
        assert(!open?.length, 'the age lock is still open after the fix');
        const acts = await audited(since, 'support', /birth|age/);
        return `${j.path}: support (on the person page), box "${said.slice(0, 110)}…", birth date ${wrong} → ${real}, passed, audit ${acts}; ${locks.join(', ')}; Sales refused by the database`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('8. Answer a help request', async ({ browser }) => {
    await job(8, async (j) => {
      const who = SEED(44);
      const s = await customer(who);
      const t = await must<any>(s, 'support/openTicket', { category: 'other', body: `help job 8 ${Date.now()}: staging test, please ignore.` });
      const ticketId = typeof t === 'string' ? t : t?.id ?? t?.ticket_id;
      assert(ticketId, 'openTicket gave no id');
      const since = new Date().toISOString();
      const reply = `help job 8 staff reply ${Date.now() % 100000}`;
      const w = await adminAs(browser, 'support');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Help requests');
        await clean(w, 'Help requests');
        await w.page.goto(`/support/${ticketId}`);
        await settle(w.page);
        await clean(w, 'the help thread');
        assert(await w.page.getByText(/^Reply to /).count(), 'no "Reply" box on the help thread');
        await w.page.locator('textarea[name="body"]').first().fill(reply);
        await w.page.locator('form:has(textarea[name="body"]) button[type="submit"]').first().click();
        await until(async () => {
          const g = await api<any>(s, 'support/getTicket', { ticketId });
          return (g.data?.messages ?? []).some((m: any) => String(m.body).includes(reply)) ? true : null;
        }, 30_000);
        const note = `help job 8 private note ${Date.now() % 100000}`;
        await w.page.locator(`#note-${ticketId}`).fill(note);
        await w.page.getByRole('button', { name: 'Add internal note' }).click();
        await w.page.waitForTimeout(2500);
        const { r, said } = await doConfirm(w.page, w.page.getByRole('button', { name: 'Mark as resolved' }).first(), /(moves to Resolved|asked how we did|writes again)/i);
        assert(r.ok, `resolve refused: ${r.message}`);
        const g = await api<any>(s, 'support/getTicket', { ticketId });
        const msgs = g.data?.messages ?? [];
        assert(!msgs.some((m: any) => String(m.body).includes(note)), 'the private note is visible to the customer');
        const status = g.data?.ticket?.status ?? g.data?.status;
        assert(status === 'resolved', `ticket is ${status}`);
        const acts = await audited(since, 'support');
        // Viewer: the reply is refused (box greyed, or the save is refused and no message is added).
        const wv = await adminAs(browser, 'viewer');
        let viewer = '';
        try {
          await wv.page.goto(`/support/${ticketId}`);
          await settle(wv.page);
          const ta = wv.page.locator('textarea[name="body"]').first();
          if (!(await ta.count()) || (await ta.isDisabled())) viewer = 'viewer: reply box not shown or greyed';
          else {
            await ta.fill('help job 8 viewer reply');
            await wv.page.locator('form:has(textarea[name="body"]) button[type="submit"]').first().click();
            await wv.page.waitForTimeout(3000);
            const after = ((await api<any>(s, 'support/getTicket', { ticketId })).data?.messages ?? []) as any[];
            assert(!after.some((m) => String(m.body).includes('help job 8 viewer reply')), 'a viewer reply went through');
            viewer = 'viewer: reply refused by the server';
          }
        } finally {
          await wv.context.close();
        }
        return `${j.path}: support, reply reached the customer, private note hidden from the customer, resolve box "${said.slice(0, 90)}…", status ${status}, audit ${acts}; ${viewer}. Help text names "Resolve"; the page button is "Mark as resolved"`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('9. Hide a bad review or message', async ({ browser }) => {
    await job(9, async (j) => {
      const db = service();
      const { data: msgs } = await db.from('messages').select('id, task_id, sender_id').gte('sender_id', LOW).lte('sender_id', HIGH).order('created_at', { ascending: false }).limit(60);
      let m: any = null;
      let other = '';
      const { data: seenRep } = await db.from('reports').select('target_id').eq('target_type', 'message');
      const reported = new Set((seenRep ?? []).map((x: any) => String(x.target_id)));
      for (const c of (msgs ?? []) as any[]) {
        if (reported.has(String(c.id))) continue;
        const { data: task } = await db.from('tasks').select('poster_id').eq('id', c.task_id).single();
        if (task?.poster_id && task.poster_id !== c.sender_id && String(task.poster_id).startsWith('fa4e0001-')) { m = c; other = task.poster_id; break; }
      }
      assert(m, 'no visible chat message from a fake person to a fake poster');
      const reason = `help job 9 flagged message ${Date.now() % 100000}`;
      const rep = await api(await customer(other), 'safety/reportContent', { targetType: 'message', targetId: m.id, reason });
      assert(rep.ok, `reportContent refused: ${rep.error?.message}`);
      const { data: open } = await db.from('reports').select('reason').eq('target_id', m.id).eq('status', 'open').order('created_at', { ascending: true }).limit(1);
      const why = String(open?.[0]?.reason ?? reason);
      const lock = await lockedFor(browser, 'finance', '/reports-queue', (p) => p.getByRole('button', { name: 'Hide this message' }));
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'sales');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Flagged content');
        await clean(w, 'Flagged content');
        const { r, said } = await doConfirm(w.page, await buttonNear(w.page, why, 'Hide this message'), /(hide|chat|sender|told|everyone)/i, { reason: 'help job 9: hide a flagged test message' });
        assert(r.ok, `refused: ${r.message}`);
        const seen = async () => ((await api<any[]>(await customer(other), 'messages/listMessages', { taskId: m.task_id, limit: 50 })).data ?? []).some((x: any) => x.id === m.id && !x.hidden && !/hidden|removed/i.test(String(x.body)));
        const gone = await until(async () => ((await seen()) ? null : true), 30_000).catch(() => false);
        assert(gone, 'the message is still in the chat after Hide');
        await clean(w, 'Flagged content after hiding');
        const acts = await audited(since, 'sales');
        return `${j.path}: sales hid message ${String(m.id).slice(0, 8)}…, box "${said.slice(0, 110)}…", toast "${r.message.slice(0, 60)}", stays hidden (fake data), audit ${acts}; ${lock}`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('10. Take down a copyright photo', async ({ browser }) => {
    await job(10, async (j) => {
      const db = service();
      const os = await customer(SEED(45));
      const task = await must<{ id: string }>(os, 'tasks/createTask', { pillar: 'services', title: `[e2e] help job 10 copyright ${Date.now().toString(36)}`, description: 'Admin help test of a copyright takedown. Safe to ignore.', benchmarkMinor: 20000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
      const lock = await lockedFor(browser, 'viewer', '/copyright', (p) => p.getByRole('button', { name: /Take down the photo|Close the whole post/ }));
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'support');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Copyright notices');
        await clean(w, 'Copyright notices');
        const form = w.page.locator('form:has(input[name="complainant"])').first();
        const who = `help job 10 rights holder ${Date.now() % 100000}`;
        await form.locator('input[name="complainant"]').fill(who);
        await form.locator('input[name="email"]').fill('rights@taskdrop.test');
        await form.locator('textarea[name="work"]').fill('A test photo (staging).');
        await form.locator('textarea[name="material"]').fill('The test job post.');
        await form.locator('input[name="job"]').fill(task.id);
        await form.locator('button[type="submit"]').click();
        await w.page.waitForTimeout(3000);
        await w.page.reload();
        await settle(w.page);
        const notice = await until(async () => (await db.from('copyright_notices').select('id, status').eq('complainant', who).maybeSingle()).data, 20_000);
        const block = w.page.locator('li, tr, article, section').filter({ hasText: who });
        const photoBtn = block.getByRole('button', { name: 'Take down the photo' });
        const hasPhotoBtn = (await photoBtn.count()) > 0;
        const trigger = hasPhotoBtn ? photoBtn.last() : block.getByRole('button', { name: 'Close the whole post' }).last();
        const { r, said } = await doConfirm(w.page, trigger, /(hidden|taken down|told|tell|owner|person)/i, { reason: 'help job 10: copyright takedown on a test post' });
        assert(r.ok, `takedown refused: ${r.message}`);
        await clean(w, 'Copyright notices after the takedown');
        const { data: n } = await db.from('copyright_notices').select('status').eq('id', notice.id).single();
        const { data: t } = await db.from('tasks').select('status').eq('id', task.id).single();
        const acts = await audited(since, 'support');
        await dropTask(task.id);
        return `${j.path}: support, ${hasPhotoBtn ? '"Take down the photo"' : 'NOTE the test post has no photo so "Take down the photo" was not offered, used "Close the whole post"'}, box "${said.slice(0, 120)}…", notice ${n?.status}, task ${t?.status}, audit ${acts}; ${lock}`;
      } finally {
        await w.context.close();
      }
    });
  });

  test('11. Pause all money', async ({ browser }) => {
    await job(11, async (j) => {
      const before = await settingValue('money_paused');
      const lock = await lockedFor(browser, 'finance', '/settings/switches', (p) => p.getByRole('switch', { name: /Pause all money|Resume money/ }));
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'admin');
      let flipped = false;
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Settings');
        await via(w.page, 'App switches');
        await clean(w, 'App switches');
        assert(before === false, `money is already paused (${JSON.stringify(before)}), not testing`);
        const p = await doConfirm(w.page, w.page.getByRole('switch', { name: 'Pause all money' }).first(), /(stop|payment|money)/i, { word: 'PAUSE', reason: 'help job 11: reversible pause, resumed at once' });
        assert(p.r.ok, `pause refused: ${p.r.message}`);
        flipped = true;
        assert((await settingValue('money_paused')) === true, 'money_paused did not become true');
        const acts = await audited(since, 'admin', /pause|money/);
        await w.page.reload();
        await settle(w.page);
        const back = await doConfirm(w.page, w.page.getByRole('switch', { name: 'Resume money' }).first(), /(resume|payment|money)/i, { word: 'RESUME', reason: 'help job 11: end of the pause test' });
        assert(back.r.ok, `resume refused: ${back.r.message}`);
        flipped = false;
        assert((await settingValue('money_paused')) === before, 'money_paused is not back to the old value');
        return `${j.path}: admin, box "${p.said.slice(0, 120)}…", paused then resumed, money_paused back to ${JSON.stringify(before)}, audit ${acts}; ${lock}`;
      } finally {
        if (flipped) await service().from('settings').update({ value: before }).eq('key', 'money_paused');
        await w.context.close();
      }
    });
  });

  test('12. Turn a feature on or off', async ({ browser }) => {
    await job(12, async (j) => {
      const db = service();
      const { data: row0 } = await db.from('app_controls').select('hunt').eq('platform', 'ios').single();
      const { data: all0 } = await db.from('app_controls').select('hunt').eq('platform', 'all').single();
      assert(all0?.hunt !== false, 'City Hunt is off Everywhere, an iOS-only switch cannot be tested');
      const old = row0?.hunt;
      const lock = await lockedFor(browser, 'finance', '/settings/controls', (p) => p.getByRole('switch', { name: /^Turn (off|on): City Hunt · iPhone/ }));
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'admin');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Settings');
        await via(w.page, 'Web, Android & iOS');
        await clean(w, 'Web, Android & iOS');
        assert(old === true, `City Hunt on iOS is ${old} already, not testing`);
        const off = await doConfirm(w.page, w.page.getByRole('switch', { name: /^Turn off: City Hunt · iPhone/ }).first(), /What happens/, { reason: 'help job 12: City Hunt off on iPhone, back on at once' });
        assert(off.r.ok, `turn off refused: ${off.r.message}`);
        const { data: mid } = await db.from('app_controls').select('hunt').eq('platform', 'ios').single();
        assert(mid?.hunt === false, `hunt on iOS is ${mid?.hunt}`);
        const acts = await audited(since, 'admin');
        await w.page.reload();
        await settle(w.page);
        const on = await doConfirm(w.page, w.page.getByRole('switch', { name: /^Turn on: City Hunt · iPhone/ }).first(), /What happens/, { reason: 'help job 12: back on' });
        assert(on.r.ok, `turn on refused: ${on.r.message}`);
        const { data: end } = await db.from('app_controls').select('hunt').eq('platform', 'ios').single();
        assert(end?.hunt === old, `hunt on iOS is ${end?.hunt}, expected ${old}`);
        return `${j.path}: admin, place iPhone, box "${off.said.slice(0, 140)}…", off then on, iOS hunt back to ${old}, audit ${acts}; ${lock}`;
      } finally {
        await db.from('app_controls').update({ hunt: old }).eq('platform', 'ios');
        await w.context.close();
      }
    });
  });

  test('13. Change the service fee or timing', async ({ browser }) => {
    await job(13, async (j) => {
      const key = 'review_window_days';
      const before = await settingValue(key);
      const want = Number(before) + 1;
      const lock = await lockedFor(browser, 'finance', '/settings', (p) => p.locator('.wp8a-swrow').getByRole('button', { name: 'Change' }));
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'admin');
      const changeTo = async (v: number) => {
        await w.page.goto('/settings');
        await settle(w.page);
        const row = w.page.locator('.wp8a-swrow').filter({ hasText: 'Days a customer has to approve' });
        return doConfirm(w.page, row.getByRole('button', { name: 'Change' }), /(old|new|from|to|change|customers|now)/i, { word: 'CHANGE', fill: async (m) => { await m.locator('input[name="value"]').fill(String(v)); }, reason: 'help job 13: timing test, restored at once' });
      };
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Settings');
        await via(w.page, 'Money & timing');
        await clean(w, 'Money & timing');
        await w.page.getByText('Service fee customers pay').first().waitFor({ timeout: 20_000 }).catch(() => {});
        const text = await w.page.locator('main').innerText();
        for (const word of ['service fee', 'cancel', 'Days a customer has to approve']) assert(new RegExp(word, 'i').test(text), `the Money & timing page has no "${word}" row (help text names it)`);
        const c = await changeTo(want);
        assert(c.r.ok, `change refused: ${c.r.message}`);
        assert(Number(await settingValue(key)) === want, `${key} is ${await settingValue(key)}, expected ${want}`);
        const acts = await audited(since, 'admin');
        const back = await changeTo(Number(before));
        assert(back.r.ok, `restore refused: ${back.r.message}`);
        assert(JSON.stringify(await settingValue(key)) === JSON.stringify(before), 'the old value is not back');
        return `${j.path}: admin, box "${c.said.slice(0, 120)}…", ${key} ${before} → ${want} → ${before}, audit ${acts}; ${lock}`;
      } finally {
        await service().from('settings').update({ value: before }).eq('key', key);
        await w.context.close();
      }
    });
  });

  test('14. Add a staff member or change their role', async ({ browser }) => {
    await job(14, async (j) => {
      const db = service();
      const target = SEED(46);
      const { data: prof } = await db.from('profiles').select('username').eq('id', target).single();
      let username = prof?.username as string | null;
      if (!username) {
        username = `e2e_hj_${Date.now().toString(36)}`.slice(0, 20);
        const u = await db.from('profiles').update({ username }).eq('id', target);
        assert(!u.error, `could not give the fake person a username: ${u.error?.message}`);
      }
      const shown = String((await db.from('profiles').select('display_name').eq('id', target).single()).data?.display_name ?? '');
      assert(shown, 'the fake person has no display name');
      const lock = await lockedFor(browser, 'support', '/settings/team', (p) => p.getByRole('button', { name: 'Add admin' }));
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'admin');
      let added = false;
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Settings');
        // "Settings" opens on Team & access itself, so that tab is the page you are already on.
        await w.page.waitForURL('**/settings/team');
        assert(await w.page.getByText('Team & access').count(), 'no "Team & access" tab on Settings');
        await clean(w, 'Team & access');
        const add = await doConfirm(w.page, w.page.getByRole('button', { name: 'Add admin' }), /(already have|TaskDrop account|allowlist)/i, {
          fill: async (m) => { await m.locator('input[name="who"]').fill(`@${username}`); await m.locator('select[name="role"]').selectOption('viewer'); },
          reason: 'help job 14: add a fake person as Viewer',
        });
        assert(add.r.ok, `add refused: ${add.r.message}`);
        added = true;
        const { data: s1 } = await db.from('admin_staff').select('staff_role').eq('user_id', target).single();
        assert(s1?.staff_role === 'viewer', `staff role is ${s1?.staff_role}`);
        await w.page.reload();
        await settle(w.page);
        const personRow = w.page.locator('tr').filter({ has: w.page.getByRole('button', { name: 'Remove' }) }).filter({ hasText: shown });
        assert(await personRow.count(), 'the new staff member is not in the Team list');
        const ch = await doConfirm(w.page, personRow.first().getByRole('button', { name: 'Viewer', exact: true }), /(switches straight away|At least one Admin)/i, { fill: async (m) => { await m.locator('select[name="role"]').selectOption('support'); }, reason: 'help job 14: change the role' });
        assert(ch.r.ok, `role change refused: ${ch.r.message}`);
        const { data: s2 } = await db.from('admin_staff').select('staff_role').eq('user_id', target).single();
        assert(s2?.staff_role === 'support', `role is ${s2?.staff_role}`);
        const acts = await audited(since, 'admin');
        await w.page.reload();
        await settle(w.page);
        const row2 = w.page.locator('tr').filter({ has: w.page.getByRole('button', { name: 'Remove' }) }).filter({ hasText: shown });
        const rm = await doConfirm(w.page, row2.first().getByRole('button', { name: 'Remove' }), /(can no longer open the panel|account stays)/i, { word: 'REMOVE', reason: 'help job 14: remove the test staff member' });
        assert(rm.r.ok, `remove refused: ${rm.r.message}`);
        added = false;
        const { data: s3 } = await db.from('admin_staff').select('user_id').eq('user_id', target);
        const { data: r3 } = await db.from('user_roles').select('role').eq('user_id', target).eq('role', 'admin');
        assert(!s3?.length && !r3?.length, `staff row ${s3?.length}, admin role ${r3?.length} still there after Remove`);
        await clean(w, 'Team & access after Remove');
        return `${j.path}: admin, add box "${add.said.slice(0, 100)}…", added as Viewer, role changed to Support, removed (admin_staff and admin role gone), audit ${acts}; ${lock}`;
      } finally {
        if (added) {
          await db.from('admin_staff').delete().eq('user_id', target);
          await db.from('user_roles').delete().eq('user_id', target).eq('role', 'admin');
        }
        await w.context.close();
      }
    });
  });

  test('15. See who changed what', async ({ browser }) => {
    await job(15, async (j) => {
      const seen: string[] = [];
      for (const role of ['admin', 'finance', 'support', 'viewer'] as const) {
        const w = await adminAs(browser, role);
        try {
          await w.page.goto('/');
          await settle(w.page);
          if (role === 'admin') {
            await via(w.page, 'Settings');
            await via(w.page, 'Audit log');
            await w.page.waitForURL('**/settings/audit');
          } else {
            await w.page.goto('/settings/audit');
            await settle(w.page);
          }
          await clean(w, `the Audit log as ${role}`);
          const text = await w.page.locator('main').innerText();
          assert(/audit log/i.test(text), `${role}: the Audit log page did not open (${w.page.url()})`);
          const rows = await w.page.locator('main tbody tr').count();
          assert(rows > 0, `${role}: the Audit log shows no rows`);
          const edit = await w.page.locator('main').getByRole('button', { name: /^(Edit|Delete|Remove)/ }).allInnerTexts();
          assert(edit.length === 0, `${role}: the Audit log has an edit or delete button: ${JSON.stringify(edit)}`);
          seen.push(`${role} ${rows} rows`);
        } finally {
          await w.context.close();
        }
      }
      const lock = await lockedFor(browser, 'sales', '/settings/audit', (p) => p.locator('main tbody tr'));
      const sw = await adminAs(browser, 'sales');
      try {
        await sw.page.goto('/settings/audit');
        await settle(sw.page);
        assert(!/audit log/i.test(await sw.page.locator('main').innerText().catch(() => '')) || !(await sw.page.locator('main tbody tr').count()), 'Sales can read the Audit log');
      } finally {
        await sw.context.close();
      }
      // A record that cannot be edited: the database refuses an update and a delete of an audit row.
      const db = service();
      const { data: one } = await db.from('admin_audit_log').select('id, action').order('at', { ascending: false }).limit(1).single();
      const upd = await db.from('admin_audit_log').update({ detail: 'edited by help job 15' }).eq('id', one!.id);
      const del = await db.from('admin_audit_log').delete().eq('id', one!.id);
      assert(upd.error && del.error, `the audit log can be changed: update error=${upd.error?.message}, delete error=${del.error?.message}`);
      return `${j.path}: ${seen.join(', ')}; Sales sees none (${lock}); update refused "${upd.error?.message.slice(0, 50)}", delete refused "${del.error?.message.slice(0, 50)}"`;
    });
  });

  test('16. Check the money adds up', async ({ browser }) => {
    await job(16, async (j) => {
      const db = service();
      const payer = SEED(47);
      const ins = await db.from('payments').insert({ user_id: payer, purpose: 'topup', amount_minor: 4321, status: 'created', provider: 'razorpay', created_at: new Date(Date.now() - 3 * 86_400_000).toISOString() }).select('id').single();
      assert(!ins.error && ins.data, `could not seed a money-check line: ${ins.error?.message}`);
      const id = ins.data.id as string;
      const lock = await lockedFor(browser, 'support', '/money/reconcile', (p) => p.getByRole('button', { name: 'Mark explained' }));
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'finance');
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Money check');
        await clean(w, 'Money check');
        await w.page.goto('/money/reconcile?kind=payment_stuck_created');
        await settle(w.page);
        const line = w.page.locator('tr, li, article').filter({ hasText: '43.21' }).filter({ has: w.page.getByRole('button', { name: 'Mark explained' }) }).last();
        assert(await line.count(), 'the seeded ₹43.21 line is not on the Money check with a Mark explained button');
        const { r, said } = await doConfirm(w.page, line.getByRole('button', { name: 'Mark explained' }), /(note|audit|moves no money|explained)/i, { reason: 'help job 16: a made-up test payment link' });
        assert(r.ok, `refused: ${r.message}`);
        await clean(w, 'Money check after marking');
        const acts = await audited(since, 'finance', /money_check_explained/);
        await w.page.reload();
        await settle(w.page);
        assert(!(await w.page.locator('tr, li, article').filter({ hasText: '43.21' }).filter({ has: w.page.getByRole('button', { name: 'Mark explained' }) }).count()), 'the line is still open after Mark explained');
        return `${j.path}: finance, box "${said.slice(0, 120)}…", toast "${r.message.slice(0, 60)}", line left the list, audit ${acts}; ${lock}`;
      } finally {
        await w.context.close();
        // The made-up payment stays "created" (fake data); mark it failed so it is not an open problem again.
        await db.from('payments').update({ status: 'failed' }).eq('id', id).eq('status', 'created');
      }
    });
  });
});
