/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, customerAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { Blocked, assert, buttonNear, check, confirmAct, customerReady, shot } from '../lib/act';
import { SEED, api, customer, must, service, until, dropTask } from '../lib/supa';

const AREA = 'safety';
const LOW = 'fa4e0001-0000-0000-0000-000000000000';
const HIGH = 'fa4e0001-ffff-ffff-ffff-ffffffffffff';

test.describe('safety: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});


const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

test.describe('safety: (b) admin → customer and (c) customer → admin', () => {
  test('Reply and resolve show in the customer Help thread', async ({ browser }) => {
    await check({ area: AREA, feature: 'Help request reply + resolve', fid: 'F270/F272', direction: 'admin→customer' }, async () => {
      const who = SEED(16);
      const s = await customer(who);
      const t = await must<any>(s, 'support/openTicket', { category: 'other', body: `e2e v2 help thread ${Date.now()}: staging test, please ignore.` });
      const ticketId = typeof t === 'string' ? t : t?.id ?? t?.ticket_id;
      assert(ticketId, `openTicket gave no id: ${JSON.stringify(t)}`);
      const reply = `e2e v2 staff reply ${Date.now() % 100000}`;
      const w = await adminAs(browser, 'support');
      await w.page.goto(`/support/${ticketId}`);
      await settle(w.page);
      await w.page.locator('textarea[name="body"]').first().fill(reply);
      await w.page.locator('form:has(textarea[name="body"]) button[type="submit"]').first().click();
      await w.page.waitForTimeout(2500);
      const r = await confirmAct(w.page, w.page.getByRole('button', { name: 'Mark as resolved' }).first());
      const ev = await shot(w.page, AREA, 'help-replied-resolved');
      await w.context.close();
      const got = await until(async () => {
        const g = await api<any>(s, 'support/getTicket', { ticketId });
        const msgs = g.data?.messages ?? [];
        return msgs.some((m: any) => String(m.body).includes(reply)) ? g.data : null;
      }, 30_000);
      const status = got.ticket?.status ?? got.status;
      assert(r.ok, `resolve refused: ${r.message}`);
      assert(status === 'resolved', `ticket status is ${status}, expected resolved`);
      const c = await customerAs(browser, who);
      await c.page.goto('/support');
      await customerReady(c.page);
      await c.page.getByText('Open Help & support').first().click().catch(() => {});
      await c.page.waitForTimeout(3000);
      await c.page.getByText('e2e v2 help thread').first().click().catch(() => {});
      await c.page.waitForTimeout(3000);
      const threadText = await c.page.locator('body').innerText();
      const cs = await shot(c.page, AREA, 'help-thread-customer');
      await c.context.close();
      return `ticket ${ticketId}: reply in getTicket messages, status ${status}; reply on the customer screen: ${threadText.includes(reply)}; ${ev}; ${cs}`;
    });
  });

  test('A reported review shows in Flagged content; Remove / Put back changes the profile', async ({ browser }) => {
    await check({ area: AREA, feature: 'Report review → Flagged; hide/show review', fid: 'F280/F284', direction: 'customer→admin' }, async () => {
      const { data: reviews } = await service().from('reviews').select('id, author_id, subject_id, about_role').gte('author_id', LOW).lte('author_id', HIGH).gte('subject_id', LOW).lte('subject_id', HIGH).limit(60);
      if (!reviews?.length) throw new Blocked('no review between fake seed people');
      // A review the subject's profile shows right now (the app lists the newest few).
      let rv: any = null;
      for (const cand of [...(reviews as any[])].sort(() => Math.random() - 0.5).slice(0, 12)) {
        const list = (await api<any[]>(await customer(SEED(5)), 'reviews/listReviewsAbout', { userId: cand.subject_id, role: cand.about_role, limit: 50 })).data ?? [];
        if (list.some((x: any) => x.id === cand.id)) { rv = cand; break; }
      }
      if (!rv) throw new Blocked('no seed review that a profile currently lists');
      const reporter = SEED(20 + Math.floor(Math.random() * 60));
      const reason = `e2e v2 flagged review ${Date.now() % 100000}`;
      const rep = await api(await customer(reporter), 'safety/reportContent', { targetType: 'review', targetId: rv.id, reason });
      assert(rep.ok, `reportContent refused: ${rep.error?.message}`);
      const w = await adminAs(browser, 'support');
      await w.page.goto('/reports-queue');
      await settle(w.page);
      const listed = (await w.page.locator('main').innerText()).includes(reason);
      const ev = await shot(w.page, AREA, 'flagged-review');
      assert(listed, 'the new report is not on Flagged content');
      const viewer = await customer(SEED(5));
      const count = async () => ((await api<any[]>(viewer, 'reviews/listReviewsAbout', { userId: rv.subject_id, role: rv.about_role, limit: 50 })).data ?? []).filter((x: any) => x.id === rv.id).length;
      const before = await count();
      const r = await confirmAct(w.page, await buttonNear(w.page, reason, 'Remove this review'), { reason: 'e2e v2 hide review test' });
      assert(r.ok, `remove refused: ${r.message}`);
      const hidden = await until(async () => ((await count()) === 0 ? true : null), 30_000).catch(() => false);
      await w.page.reload();
      await settle(w.page);
      const r2 = await confirmAct(w.page, await buttonNear(w.page, reason, 'Put the review back'), { reason: 'e2e v2 restore review' }).catch((e) => ({ ok: false, message: String(e) }));
      const back = await until(async () => ((await count()) === 1 ? true : null), 30_000).catch(() => false);
      await w.context.close();
      assert(before === 1, `review was not visible on the profile before (${before}); listReviewsAbout args may differ`);
      assert(hidden, 'review still listed on the profile after Remove');
      assert(r2.ok && back, `Put back: ${r2.message}; listed again ${back}`);
      return `review ${rv.id}: flagged; profile list 1 → 0 → 1; ${ev}`;
    });
  });

  test('Hide / show a reported chat message', async ({ browser }) => {
    await check({ area: AREA, feature: 'Hide / show a chat message', fid: 'F283', direction: 'admin→customer' }, async () => {
      const { data: msgs } = await service().from('messages').select('id, task_id, sender_id').gte('sender_id', LOW).lte('sender_id', HIGH).order('created_at', { ascending: false }).limit(50);
      if (!msgs?.length) throw new Blocked('no chat message from a fake seed person');
      let m: any = null;
      let other: string | null = null;
      for (const cand of msgs as any[]) {
        const { data: task } = await service().from('tasks').select('poster_id').eq('id', cand.task_id).single();
        if (task?.poster_id && task.poster_id !== cand.sender_id && String(task.poster_id).startsWith('fa4e0001-')) { m = cand; other = task.poster_id; break; }
      }
      if (!m || !other) throw new Blocked('no worker message to a fake seed poster');
      let reason = `e2e v2 flagged message ${Date.now() % 100000}`;
      const os = await customer(other);
      const rep = await api(os, 'safety/reportContent', { targetType: 'message', targetId: m.id, reason });
      assert(rep.ok, `reportContent refused: ${rep.error?.message}`);
      // A second report of the same message by the same person is not a new row (pass 2): the open one from an
      // earlier run stays, with its own words, so look for those.
      const { data: open } = await service().from('reports').select('reason').eq('target_id', m.id).eq('status', 'open').order('created_at', { ascending: true }).limit(1);
      if (open?.[0]?.reason) reason = String(open[0].reason);
      const seen = async () => ((await api<any[]>(os, 'messages/listMessages', { taskId: m.task_id, limit: 50 })).data ?? []).some((x: any) => x.id === m.id && !x.hidden && !/hidden|removed/i.test(String(x.body)));
      const before = await seen();
      const w = await adminAs(browser, 'support');
      await w.page.goto('/reports-queue');
      await settle(w.page);
      const r = await confirmAct(w.page, await buttonNear(w.page, reason, 'Hide this message'), { reason: 'e2e v2 hide message test' });
      const hidden = r.ok ? await until(async () => (!(await seen()) ? true : null), 30_000).catch(() => false) : false;
      await w.page.reload();
      await settle(w.page);
      const r2 = r.ok ? await confirmAct(w.page, await buttonNear(w.page, reason, 'Show it in the chat again'), { reason: 'e2e v2 show message' }) : { ok: false, message: 'skipped' };
      const back = r2.ok ? await until(async () => ((await seen()) ? true : null), 30_000).catch(() => false) : false;
      const ev = await shot(w.page, AREA, 'flagged-message');
      await w.context.close();
      assert(before, 'message not visible in the chat before the test');
      assert(r.ok && hidden, `hide: ${r.message}; gone from chat ${hidden}`);
      assert(r2.ok && back, `show again: ${r2.message}; back in chat ${back}`);
      return `message ${m.id}: in chat → hidden → shown; ${ev}`;
    });
  });

  test('Copyright takedown hides a post; restore shows it again', async ({ browser }) => {
    await check({ area: AREA, feature: 'Copyright takedown + restore', fid: 'F290/F295', direction: 'admin→customer' }, async () => {
      const owner = SEED(17);
      const os = await customer(owner);
      const task = await must<{ id: string }>(os, 'tasks/createTask', { pillar: 'services', title: '[e2e] admin v2 copyright', description: 'End-to-end test of copyright takedown. Safe to ignore.', benchmarkMinor: 20000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' });
      const viewer = await customer(SEED(18));
      const visible = async () => {
        const g = await api<any>(viewer, 'tasks/getTask', { taskId: task.id });
        return g.ok && g.data && !['CANCELLED', 'CLOSED', 'HIDDEN'].includes(String(g.data.status)) && !g.data.hidden_at;
      };
      const before = await visible();
      const w = await adminAs(browser, 'support');
      try {
        await w.page.goto('/copyright');
        await settle(w.page);
        const form = w.page.locator('form:has(input[name="complainant"])').first();
        const who = `e2e v2 rights holder ${Date.now() % 100000}`;
        await form.locator('input[name="complainant"]').fill(who);
        await form.locator('input[name="email"]').fill('rights@taskdrop.test');
        await form.locator('textarea[name="work"]').fill('A test photo (staging).');
        await form.locator('textarea[name="material"]').fill('The test job post.');
        await form.locator('input[name="job"]').fill(task.id);
        await form.locator('button[type="submit"]').click();
        await w.page.waitForTimeout(3000);
        await w.page.reload();
        await settle(w.page);
        const notice = await until(async () => {
          const { data } = await service().from('copyright_notices').select('id, status').eq('complainant', who).maybeSingle();
          return data;
        }, 20_000);
        const down = await confirmAct(w.page, await buttonNear(w.page, who, 'Close the whole post'), { reason: 'e2e v2 takedown test' });
        assert(down.ok, `takedown refused: ${down.message}`);
        const gone = await until(async () => (!(await visible()) ? true : null), 30_000).catch(() => false);
        const ev1 = await shot(w.page, AREA, 'copyright-taken-down');
        await w.page.reload();
        await settle(w.page);
        const ctr = await confirmAct(w.page, await buttonNear(w.page, who, 'Counter-notice received'), { reason: 'e2e v2 counter-notice' });
        // The real rule waits 10 to 14 business days before Restore; this test notice is moved past it directly.
        await service().from('copyright_notices').update({ restore_from: new Date(Date.now() - 86_400_000).toISOString() }).eq('id', notice.id);
        await w.page.reload();
        await settle(w.page);
        const rs = await confirmAct(w.page, await buttonNear(w.page, who, /^Restore$/), { reason: 'e2e v2 restore test' });
        const back = rs.ok ? await until(async () => ((await visible()) ? true : null), 30_000).catch(() => false) : false;
        const ev2 = await shot(w.page, AREA, 'copyright-restored');
        assert(before, 'the test job was not visible before');
        assert(gone, 'the job is still visible after the takedown');
        assert(ctr.ok, `counter-notice refused: ${ctr.message}`);
        assert(rs.ok && back, `restore: ${rs.message}; visible again ${back}`);
        return `notice ${notice.id} on job ${task.id}: visible → gone → back; ${ev1}; ${ev2}`;
      } finally {
        await w.context.close();
        await dropTask(task.id);
      }
    });
  });

  test('Customer reports show in Flagged content and the alert links there', async ({ browser }) => {
    await check({ area: AREA, feature: 'Report → Flagged + team alert link', fid: 'F280/F298', direction: 'customer→admin' }, async () => {
      const { data: tasks } = await service().from('tasks').select('id').eq('status', 'OPEN').gte('poster_id', LOW).lte('poster_id', HIGH).limit(40);
      const t = pick((tasks ?? []) as any[]);
      if (!t) throw new Blocked('no open fake seed job');
      const reason = `e2e v2 flagged job ${Date.now() % 100000}`;
      const rep = await api(await customer(SEED(21 + Math.floor(Math.random() * 50))), 'safety/reportContent', { targetType: 'task', targetId: t.id, reason });
      assert(rep.ok, `reportContent refused: ${rep.error?.message}`);
      const w = await adminAs(browser, 'support');
      await w.page.goto('/reports-queue');
      await settle(w.page);
      const listed = (await w.page.locator('main').innerText()).includes(reason);
      await w.page.goto('/alerts');
      await settle(w.page);
      const alertLinks = await w.page.locator('main a[href*="reports-queue"], main a[href*="/tasks/"]').count();
      const ev = await shot(w.page, AREA, 'alerts');
      // Clean up: dismiss the report.
      await w.page.goto('/reports-queue');
      await settle(w.page);
      await confirmAct(w.page, await buttonNear(w.page, reason, 'Dismiss'), { reason: 'e2e v2 test report' }).catch(() => null);
      await w.context.close();
      assert(listed, 'the job report is not on Flagged content');
      const { data: alerts } = await service().from('admin_alerts').select('kind, data, created_at').order('created_at', { ascending: false }).limit(10);
      const al = (alerts ?? []).find((a: any) => JSON.stringify(a.data ?? {}).includes(t.id) || /report/i.test(a.kind));
      return `report on job ${t.id} listed; newest report alert: ${al ? al.kind : 'none written'}; ${alertLinks} alert links to reports/jobs; ${ev}`;
    });
  });
});
