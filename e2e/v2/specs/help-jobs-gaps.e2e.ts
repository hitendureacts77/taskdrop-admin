/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
// Plan task 1.41 follow-up: three /help jobs that help-jobs-16 only checked in a narrower form.
//   G1. Take down a copyright photo (H10 used "Close the whole post" because its test post had no photo).
//   G2. Remove a bad review (H9 only did the chat-message half of "Hide a bad review or message").
//   G3. Change the service fee (H13 changed a timing setting, not the fee customers pay).
// Each one follows the help-text path as a role that is allowed, checks the confirm box says what happens BEFORE
// the change, the result in the database, the audit log, and that roles outside the list are locked out.
// STAGING only, fake people (fa4e0001-…) and rows tagged "[e2e]". Seeded rows are removed afterwards; the service fee
// is put back to its exact old value in a finally.
import { createClient } from '@supabase/supabase-js';
import type { Browser, Locator, Page } from '@playwright/test';
import { test, adminAs, settle, type Watched } from '../lib/fixtures';
import { assert, auditSince, buttonNear, confirmAct, shot, record } from '../lib/act';
import { settingValue } from '../lib/make';
import { anonKey, gatewaySecret, supabaseUrl } from '../lib/env';
import { SEED, STAFF, customer, dropTask, must, service, until, type StaffRole } from '../lib/supa';

const AREA = 'help-jobs';
const RAW_ERROR = /(Something went wrong|Application error|Unhandled Runtime|PGRST\d|SQLSTATE|violates (check|foreign|unique)|permission denied|\[object Object\]|TypeError|is not a function|digest:)/i;
const FEE_KEY = 'poster_service_fee_pct';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A Supabase client carrying a staff member's own session, as the panel's server would. */
async function clientAs(role: StaffRole) {
  const s = await customer(STAFF[role].id);
  const g = gatewaySecret();
  return createClient(supabaseUrl(), anonKey(), {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${s.access_token}`, ...(g ? { 'x-taskdrop-gateway': g } : {}) } },
  });
}

/** The admin_* RPC called with a staff member's own session. Returns the error text, or null if it worked. */
async function rpcAs(role: StaffRole, fn: string, args: Record<string, unknown>): Promise<string | null> {
  const { error } = await (await clientAs(role)).rpc(fn, args);
  return error ? error.message : null;
}

/** Follows a help-text path word: clicks the sidebar or tab link with that name (a count badge may follow the name). */
async function via(page: Page, label: string) {
  const link = page.getByRole('link', { name: new RegExp(`^${esc(label)}(\\s+was\\s.*?)?(\\s+\\d+\\+?( waiting)?)?$`, 's') }).first();
  const found = await link.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true, () => false);
  assert(found, `help text says "${label}" but no link with that name is on the page (${page.url()})`);
  await link.click();
  await settle(page);
}

async function clean(w: Watched, where: string) {
  const text = await w.page.locator('body').innerText();
  const m = RAW_ERROR.exec(text);
  assert(!m, `raw error text "${m?.[0]}" on ${where}`);
  const bad = w.errors.filter((e) => /^pageerror/.test(e));
  assert(!bad.length, `script error on ${where}: ${bad[0]}`);
}

/** A role outside the allowed list cannot press this: the button is not there or is greyed (or the page refuses the role). */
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

async function audited(since: string, role: StaffRole, want: RegExp): Promise<string> {
  const rows = (await auditSince(since)).filter((r: any) => r.actor === STAFF[role].id && want.test(r.action));
  assert(rows.length, `no audit row by ${role} since the change matching ${want}`);
  return rows.map((r: any) => r.action).filter((a: string, i: number, all: string[]) => all.indexOf(a) === i).join(', ');
}

/** Opens a Confirm box, captures what it says, runs `whileOpen` (nothing has changed yet), then confirms. */
async function doConfirm(page: Page, trigger: Locator, boxWords: RegExp, opts: { reason?: string; word?: string; fill?: (m: Locator) => Promise<unknown>; whileOpen?: () => Promise<void> } = {}) {
  let said = '';
  const r = await confirmAct(page, trigger, {
    reason: opts.reason,
    word: opts.word,
    fill: async (modal) => {
      said = (await modal.innerText()).replace(/\s+/g, ' ');
      await opts.whileOpen?.();
      await opts.fill?.(modal);
    },
  });
  assert(boxWords.test(said), `the confirm box does not say what happens (${boxWords}): "${said.slice(0, 260)}"`);
  return { r, said };
}

async function gap(id: string, feature: string, fn: () => Promise<string>) {
  try {
    const evidence = await fn();
    record({ area: AREA, feature, fid: id, direction: 'admin', verdict: 'PASS', evidence: evidence.slice(0, 900) });
  } catch (e) {
    record({ area: AREA, feature, fid: id, direction: 'admin', verdict: 'FAIL', evidence: String((e as Error).message ?? e).slice(0, 700) });
    throw e;
  }
}

test.describe('help jobs gaps: three /help jobs checked in full on staging', () => {
  test('G1. Take down a copyright photo', async ({ browser }) => {
    await gap('G1', 'G1. Take down a copyright photo (Copyright notices > Take down the photo)', async () => {
      const db = service();
      const owner = SEED(45);
      const tag = Date.now().toString(36);
      const task = await must<{ id: string }>(await customer(owner), 'tasks/createTask', { pillar: 'services', title: `[e2e] help gap G1 photo ${tag}`, description: 'Admin help test of a copyright photo takedown. Safe to ignore.', benchmarkMinor: 20000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
      const photo = `e2e-help-gap/${tag}.jpg`;
      const up = await db.from('tasks').update({ media_path: photo }).eq('id', task.id);
      assert(!up.error, `could not give the test post a photo: ${up.error?.message}`);
      const who = `[e2e] help gap G1 rights holder ${tag}`;
      const ins = await db.from('copyright_notices').insert({ complainant: who, complainant_email: 'rights@taskdrop.test', work: '[e2e] A fake test photo (staging).', material: '[e2e] The fake test post.', task_id: task.id, uploader_id: owner, status: 'received' }).select('id').single();
      assert(!ins.error && ins.data, `could not seed a copyright notice: ${ins.error?.message}`);
      const noticeId = ins.data.id as string;
      const since = new Date().toISOString();
      try {
        const locks: string[] = [];
        for (const role of ['viewer', 'finance'] as const) {
          locks.push(await lockedFor(browser, role, '/copyright', (p) => p.getByRole('button', { name: /Take down the photo|Close the whole post/ })));
          const refuse = await rpcAs(role, 'admin_copyright_takedown', { p_notice: noticeId, p_what: 'media', p_note: 'e2e wrong role' });
          assert(refuse, `the database let ${role} take the photo down`);
        }
        const { data: still } = await db.from('copyright_notices').select('status').eq('id', noticeId).single();
        const { data: t0 } = await db.from('tasks').select('media_path').eq('id', task.id).single();
        assert(still?.status === 'received' && t0?.media_path === photo, `a refused role changed something (${still?.status}, ${t0?.media_path})`);

        const w = await adminAs(browser, 'support');
        try {
          await w.page.goto('/');
          await settle(w.page);
          await via(w.page, 'Copyright notices');
          await clean(w, 'Copyright notices');
          const block = w.page.locator('li, tr, article, section').filter({ hasText: who });
          await block.first().waitFor({ timeout: 20_000 });
          const trigger = block.getByRole('button', { name: 'Take down the photo' }).last();
          assert(await trigger.count(), 'the notice has no "Take down the photo" button although the post has a photo');
          const { r, said } = await doConfirm(w.page, trigger, /(not deleted|detached)[\s\S]*told|told[\s\S]*(not deleted|detached)/i, {
            reason: 'help gap G1: copyright takedown on a fake test post',
            whileOpen: async () => {
              const { data: a } = await db.from('copyright_notices').select('status').eq('id', noticeId).single();
              const { data: b } = await db.from('tasks').select('media_path').eq('id', task.id).single();
              assert(a?.status === 'received' && b?.media_path === photo, `the photo changed before the box was confirmed (${a?.status}, ${b?.media_path})`);
            },
          });
          assert(r.ok, `takedown refused: ${r.message}`);
          await clean(w, 'Copyright notices after the takedown');
          const ev = await shot(w.page, AREA, 'gap-G1-copyright');
          const { data: n } = await db.from('copyright_notices').select('status, removed_what, removed_value').eq('id', noticeId).single();
          const { data: t1 } = await db.from('tasks').select('media_path').eq('id', task.id).single();
          assert(n?.status === 'removed' && n.removed_what === 'media' && n.removed_value === photo, `notice row ${JSON.stringify(n)}`);
          assert(t1?.media_path === null, `the photo is still on the post (${t1?.media_path})`);
          const note = await until(async () => {
            const { data } = await db.from('notifications').select('id, title').eq('user_id', owner).eq('task_id', task.id).gte('created_at', since).ilike('title', '%copyright notice%');
            return data?.length ? data : null;
          }, 20_000);
          const acts = await audited(since, 'support', /copyright/);
          return `Copyright notices > Take down the photo: support, box "${said.slice(0, 130)}…" shown before the change (photo still on the post while it was open), toast "${r.message.slice(0, 60)}", notice removed (media), photo detached from the post, ${note.length} notification to the owner ("${note[0]!.title}"), audit ${acts}; ${locks.join(', ')}, both refused by the database; ${ev}`;
        } finally {
          await w.context.close();
        }
      } finally {
        await db.from('notifications').delete().eq('user_id', owner).eq('task_id', task.id);
        await db.from('copyright_notices').delete().eq('id', noticeId);
        await dropTask(task.id);
      }
    });
  });

  test('G2. Remove a bad review', async ({ browser }) => {
    await gap('G2', 'G2. Remove a bad review (Flagged content > Remove this review)', async () => {
      const db = service();
      const author = SEED(46);
      const subject = SEED(45);
      const reporter = SEED(47);
      const tag = Date.now().toString(36);
      const task = await must<{ id: string }>(await customer(subject), 'tasks/createTask', { pillar: 'services', title: `[e2e] help gap G2 review ${tag}`, description: 'Admin help test of removing a review. Safe to ignore.', benchmarkMinor: 20000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
      const { data: prof0 } = await db.from('profiles').select('worker_rating_avg, worker_rating_count, poster_rating_avg, poster_rating_count').eq('id', subject).single();
      const comment = `[e2e] help gap G2 bad review ${tag}`;
      const rv = await db.from('reviews').insert({ task_id: task.id, author_id: author, subject_id: subject, about_role: 'poster', rating: 1, comment }).select('id').single();
      assert(!rv.error && rv.data, `could not seed a review: ${rv.error?.message}`);
      const reviewId = rv.data.id as string;
      const reason = `[e2e] help gap G2 flag ${tag}`;
      const rp = await db.from('reports').insert({ reporter_id: reporter, target_type: 'review', target_id: reviewId, reason, status: 'open' }).select('id').single();
      assert(!rp.error && rp.data, `could not seed a flag: ${rp.error?.message}`);
      const reportId = rp.data.id as string;
      const since = new Date().toISOString();
      try {
        const lock = await lockedFor(browser, 'viewer', '/reports-queue', (p) => p.getByRole('button', { name: 'Remove this review' }));
        const refuse = await rpcAs('viewer', 'admin_hide_review', { p_review: reviewId, p_reason: 'e2e wrong role' });
        assert(refuse, 'the database let Viewer remove a review');
        const { data: h0 } = await db.from('content_hidden').select('id').eq('review_id', reviewId);
        assert(!h0?.length, 'a refused role hid the review');

        const w = await adminAs(browser, 'sales');
        try {
          await w.page.goto('/');
          await settle(w.page);
          await via(w.page, 'Flagged content');
          await clean(w, 'Flagged content');
          const { r, said } = await doConfirm(w.page, await buttonNear(w.page, reason, 'Remove this review'), /rating[\s\S]*worked out again[\s\S]*put it back|put it back[\s\S]*rating/i, {
            reason: 'help gap G2: remove a fake test review',
            whileOpen: async () => {
              const { data } = await db.from('content_hidden').select('id').eq('review_id', reviewId);
              assert(!data?.length, 'the review was hidden before the box was confirmed');
            },
          });
          assert(r.ok, `removal refused: ${r.message}`);
          await clean(w, 'Flagged content after the removal');
          const ev = await shot(w.page, AREA, 'gap-G2-review');
          const { data: h1 } = await db.from('content_hidden').select('hidden_by, reason').eq('review_id', reviewId).single();
          assert(h1?.hidden_by === STAFF.sales.id, `hidden_by ${h1?.hidden_by}`);
          // The review no longer shows to a customer (a restrictive read policy hides it from everyone but staff).
          const cust = createClient(supabaseUrl(), anonKey(), { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${(await customer(reporter)).access_token}`, ...(gatewaySecret() ? { 'x-taskdrop-gateway': gatewaySecret() } : {}) } } });
          const { data: seen } = await cust.from('reviews').select('id').eq('id', reviewId);
          assert(!seen?.length, 'a customer can still read the removed review');
          const acts = await audited(since, 'sales', /review/);
          return `Flagged content > Remove this review: sales, box "${said.slice(0, 130)}…" shown before the change, toast "${r.message.slice(0, 60)}", review hidden (content_hidden by sales, customers can no longer read it), audit ${acts}; ${lock}, refused by the database; ${ev}`;
        } finally {
          await w.context.close();
        }
      } finally {
        await db.from('content_hidden').delete().eq('review_id', reviewId);
        await db.from('reports').delete().eq('id', reportId);
        await db.from('reviews').delete().eq('id', reviewId);
        if (prof0) await db.from('profiles').update(prof0).eq('id', subject);
        await dropTask(task.id);
      }
    });
  });

  test('G3. Change the service fee', async ({ browser }) => {
    await gap('G3', 'G3. Change the service fee (Settings > Money & timing > Change)', async () => {
      const db = service();
      const before = await settingValue(FEE_KEY);
      assert(typeof before === 'number', `the service fee is ${JSON.stringify(before)}, not a number`);
      const beforeInput = String(Number((before * 100).toFixed(2))); // what the Change box shows: 0.03 -> "3"
      const wantPct = Number((before * 100 + 0.5).toFixed(2));
      const want = Math.round(wantPct * 100) / 10000;
      const since = new Date().toISOString();
      const feeRow = (p: Page) => p.locator('.wp8a-swrow').filter({ hasText: 'Service fee customers pay' });
      const locks: string[] = [];
      for (const role of ['finance', 'support', 'viewer'] as const) {
        locks.push(await lockedFor(browser, role, '/settings', (p) => feeRow(p).getByRole('button', { name: 'Change' })));
        const { data } = await (await clientAs(role)).from('settings').update({ value: before }).eq('key', FEE_KEY).select('key');
        assert(!data?.length, `the database let ${role} write the service fee`);
      }
      const w = await adminAs(browser, 'admin');
      let evidenceShot = '';
      const changeTo = async (input: string, whileOpen?: () => Promise<void>) => {
        await w.page.goto('/settings');
        await settle(w.page);
        return doConfirm(w.page, feeRow(w.page).getByRole('button', { name: 'Change' }), /changes the app for everyone[\s\S]*(payments made from now on|from now on)/i, {
          word: 'CHANGE',
          reason: 'help gap G3: service fee test, restored at once',
          fill: async (m) => { await m.locator('input[name="value"]').fill(input); },
          whileOpen,
        });
      };
      let result = '';
      let failure: unknown = null;
      try {
        await w.page.goto('/');
        await settle(w.page);
        await via(w.page, 'Settings');
        await via(w.page, 'Money & timing');
        await feeRow(w.page).first().waitFor({ timeout: 20_000 }).catch(() => {});
        await clean(w, 'Money & timing');
        assert((await feeRow(w.page).count()) === 1, `the "Service fee customers pay" row is not on Money & timing (${w.page.url()})`);
        const shown = (await feeRow(w.page).locator('.val').innerText()).trim();
        const c = await changeTo(String(wantPct), async () => {
          assert(JSON.stringify(await settingValue(FEE_KEY)) === JSON.stringify(before), 'the fee changed before the box was confirmed');
        });
        assert(c.r.ok, `change refused: ${c.r.message}`);
        assert(JSON.stringify(await settingValue(FEE_KEY)) === JSON.stringify(want), `fee is ${JSON.stringify(await settingValue(FEE_KEY))}, expected ${want}`);
        const acts = await audited(since, 'admin', /setting/);
        await w.page.goto('/settings');
        await settle(w.page);
        await clean(w, 'Money & timing after the change');
        evidenceShot = await shot(w.page, AREA, 'gap-G3-fee');
        result = `Settings > Money & timing > Change: admin, fee shown "${shown}" (stored ${JSON.stringify(before)}) changed to ${wantPct}% (stored ${JSON.stringify(want)}), box "${c.said.slice(0, 130)}…" shown before the change, toast "${c.r.message.slice(0, 50)}", saved in the database, audit ${acts}; ${locks.join(', ')}, all refused by the database; ${evidenceShot}`;
      } catch (e) {
        failure = e;
      }
      // Always put the exact old value back: through the panel first, then straight in the database if that did not do it.
      try {
        if (JSON.stringify(await settingValue(FEE_KEY)) !== JSON.stringify(before)) {
          const back = await changeTo(beforeInput).catch((e) => ({ r: { ok: false, message: String(e) } }));
          if (!back.r.ok && !failure) failure = new Error(`restore through the panel refused: ${back.r.message}`);
        }
      } finally {
        if (JSON.stringify(await settingValue(FEE_KEY)) !== JSON.stringify(before)) await db.from('settings').update({ value: before }).eq('key', FEE_KEY);
        await w.context.close();
      }
      assert(JSON.stringify(await settingValue(FEE_KEY)) === JSON.stringify(before), `the service fee is NOT back to ${JSON.stringify(before)}`);
      if (failure) throw failure;
      return `${result}; restored to exactly ${JSON.stringify(before)} and verified in the database`;
    });
  });
});
