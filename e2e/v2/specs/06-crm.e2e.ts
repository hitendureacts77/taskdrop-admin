/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { assert, check, confirmAct, shot } from '../lib/act';
import { SEED, api, customer, service, until } from '../lib/supa';

const AREA = 'crm';
const SEGMENT_PEOPLE = [SEED(30), SEED(31), SEED(32)];

test.describe('crm: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

const countTest = (csv: string) => (csv.match(/fa4e0001-/g) ?? []).length + (csv.match(/98880\d{5}/g) ?? []).length;

test.describe('crm: (b) admin → customer and (c) customer → admin', () => {
  test('A broadcast to a fake segment reaches their notifications', async ({ browser }) => {
    await check({ area: AREA, feature: 'Broadcast to a segment', fid: 'F330', direction: 'admin→customer' }, async () => {
      const db = service();
      const name = `e2e v2 fake segment ${Date.now() % 100000}`;
      const { data: tag, error: te } = await db.from('crm_tags').insert({ name, color: 'gold' }).select('id').single();
      assert(!te && tag, `tag: ${te?.message}`);
      await db.from('crm_user_tags').insert(SEGMENT_PEOPLE.map((user_id) => ({ user_id, tag_id: tag!.id })));
      const { data: seg, error: se } = await db.from('crm_segments').insert({ name, criteria: { tag_id: tag!.id } }).select('id').single();
      assert(!se && seg, `segment: ${se?.message}`);
      const title = `e2e v2 broadcast ${Date.now() % 100000}`;
      try {
        const w = await adminAs(browser, 'sales');
        await w.page.goto('/crm/messages');
        await settle(w.page);
        const form = w.page.locator('.wp6-form').filter({ has: w.page.locator('select') }).first();
        const select = form.locator('select').first();
        const value = `segment:${seg!.id}`;
        assert(await select.locator(`option[value="${value}"]`).count(), 'the fake segment is not offered as an audience');
        await select.selectOption(value);
        const optionText = await select.locator(`option[value="${value}"]`).innerText();
        // Safety: never send to more than the three fake people.
        assert(/\(3\)\s*$/.test(optionText), `refusing to send: the audience says "${optionText}", expected 3 people`);
        await form.getByLabel('Title').fill(title);
        await form.getByLabel('Message').fill('End-to-end test message to a fake segment on staging. Please ignore.');
        let sendText = '';
        const r = await confirmAct(w.page, form.getByRole('button', { name: 'Review and send' }), {
          fill: async (m) => {
            sendText = await m.locator('.mf button[type="submit"]').innerText();
            if (!/^Send to 3 people$/.test(sendText.trim())) throw new Error(`refusing to send: the box says "${sendText}"`);
          },
        });
        assert(r.ok, `send refused: ${r.message}`);
        const label = optionText;
        await w.page.waitForTimeout(2000);
        const ev = await shot(w.page, AREA, 'broadcast-sent');
        await w.context.close();
        const got: string[] = [];
        for (const id of SEGMENT_PEOPLE) {
          const n = await until(async () => ((await api<any[]>(await customer(id), 'notifications/listNotifications', { limit: 20 })).data ?? []).find((x: any) => String(x.title).includes(title)), 45_000).catch(() => null);
          if (n) got.push(id.slice(-2));
        }
        assert(got.length === 3, `only ${got.length}/3 fake people got it`);
        return `segment of 3 fake people ("${label}" → "${sendText}"); all 3 have the notification; ${ev}`;
      } finally {
        await db.from('crm_segments').delete().eq('id', seg!.id);
        await db.from('crm_user_tags').delete().eq('tag_id', tag!.id);
        await db.from('crm_tags').delete().eq('id', tag!.id);
      }
    });
  });

  test('A sign-up shows in the Customer hub', async ({ browser }) => {
    await check({ area: AREA, feature: 'Sign-up shows in hub + pipeline', fid: 'F320', direction: 'customer→admin' }, async () => {
      const n = String(Date.now()).slice(-7);
      const id = `fa4e0001-0000-4000-8000-0000c${n.padStart(7, '0')}`;
      const nm = `Signup E2e ${n}`;
      const { error } = await service().auth.admin.createUser({ id, email: `signup-${n}@taskdrop.test`, email_confirm: true, user_metadata: { display_name: nm } } as any);
      assert(!error, `create: ${error?.message}`);
      await service().from('profiles').upsert({ id, display_name: nm }, { onConflict: 'id' });
      const w = await adminAs(browser, 'sales');
      await w.page.goto('/crm');
      await settle(w.page);
      const hub = (await w.page.locator('main').innerText()).includes(nm);
      const ev = await shot(w.page, AREA, 'hub-signup');
      await w.page.goto('/users?filter=new');
      await settle(w.page);
      const people = (await w.page.locator('main').innerText()).includes(nm);
      await w.context.close();
      assert(hub || people, `new sign-up "${nm}" not on the Customer hub or People`);
      return `new person ${nm}: hub ${hub ? 'yes' : 'NO'}, People ${people ? 'yes' : 'NO'}; ${ev}`;
    });
  });

  test('The people CSVs respect Hide test data', async ({ browser }) => {
    await check({ area: AREA, feature: 'CSV export respects Hide test data', fid: 'F340', direction: 'admin' }, async () => {
      const out: string[] = [];
      const bad: string[] = [];
      for (const url of ['/api/crm/export?filter=all', '/api/crm/export?segment=1&role=any', '/api/crm/leads/export']) {
        const counts: number[] = [];
        for (const hideTest of [false, true]) {
          const w = await adminAs(browser, 'admin', { hideTest });
          await w.page.goto('/crm');
          const res = await w.page.request.get(url);
          const csv = await res.text();
          counts.push(res.ok() ? countTest(csv) : -res.status());
          await w.context.close();
        }
        out.push(`${url}: test rows shown ${counts[0]} / hidden ${counts[1]}`);
        if (counts[1] !== 0) bad.push(`${url} still has ${counts[1]} test markers with Hide test data on`);
      }
      assert(!bad.length, bad.join('; '));
      return out.join('; ');
    });
  });
});
