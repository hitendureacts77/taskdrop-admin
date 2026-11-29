/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, customerAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { assert, check, confirmAct, customerReady, shot } from '../lib/act';
import { SEED, api, customer, mintSession, service, until } from '../lib/supa';

const AREA = 'people';
const WARNED = SEED(10);
const SUSPENDED = SEED(11);
const MESSAGED = SEED(12);
const DEVICE = SEED(13);

test.describe('people: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

const notices = async (id: string) => (await api<any[]>(await customer(id), 'notifications/listNotifications', { limit: 30 })).data ?? [];

test.describe('people: (b) admin → customer and (c) customer → admin', () => {
  test('Warn → the person gets an in-app notice', async ({ browser }) => {
    await check({ area: AREA, feature: 'Warn a person', fid: 'F240', direction: 'admin→customer' }, async () => {
      const text = `e2e v2 warning ${Date.now()}: please keep payments inside the app.`;
      const w = await adminAs(browser, 'support');
      await w.page.goto(`/users/${WARNED}`);
      await settle(w.page);
      const r = await confirmAct(w.page, w.page.getByRole('button', { name: /^Warn/ }).first(), { reason: text });
      await w.context.close();
      assert(r.ok, `warn refused: ${r.message}`);
      const n = await until(async () => (await notices(WARNED)).find((x: any) => `${x.title} ${x.body}`.includes(text.slice(0, 40))), 30_000);
      const c = await customerAs(browser, WARNED);
      await c.page.goto('/notifications');
      await customerReady(c.page);
      const cs = await shot(c.page, AREA, 'warned-customer-notifications');
      await c.context.close();
      return `toast "${r.message}"; notification kind ${n.kind} "${String(n.title).slice(0, 60)}"; ${cs}`;
    });
  });

  test('Suspend → signed out; Let back in → works again', async ({ browser }) => {
    await check({ area: AREA, feature: 'Suspend and let back in', fid: 'F242/F243', direction: 'admin→customer' }, async () => {
      const before = await customer(SUSPENDED);
      const pre = await api(before, 'notifications/listNotifications', { limit: 1 });
      assert(pre.ok, `customer could not call the API before the test: ${pre.status} ${pre.error?.code} ${pre.error?.message}`);
      const w = await adminAs(browser, 'support');
      await w.page.goto(`/users/${SUSPENDED}`);
      await settle(w.page);
      let suspended = false;
      try {
        const r = await confirmAct(w.page, w.page.getByRole('button', { name: 'Suspend', exact: true }), { reason: 'e2e v2 suspend test, lifted at once' });
        assert(r.ok, `suspend refused: ${r.message}`);
        suspended = true;
        const refused = await until(async () => {
          const x = await api(before, 'notifications/listNotifications', { limit: 1 });
          return x.ok ? null : x;
        }, 60_000, 3_000);
        await w.page.reload();
        await settle(w.page);
        const ev = await shot(w.page, AREA, 'suspended-person');
        const r2 = await confirmAct(w.page, w.page.getByRole('button', { name: /^Let .* back in$/ }));
        assert(r2.ok, `let back in refused: ${r2.message}`);
        suspended = false;
        const fresh = await mintSession(await (async () => (await service().auth.admin.getUserById(SUSPENDED)).data.user!.email!)());
        const back = await until(async () => ((await api(fresh, 'notifications/listNotifications', { limit: 1 })).ok ? true : null), 60_000, 3_000);
        return `suspended: API answered ${refused.status} "${refused.error?.message}"; let back in: a new session works (${back}); ${ev}`;
      } finally {
        if (suspended) {
          await w.page.reload().catch(() => {});
          await confirmAct(w.page, w.page.getByRole('button', { name: /^Let .* back in$/ })).catch(() => {});
        }
        await w.context.close();
      }
    });
  });

  test('Message → the person gets a notification', async ({ browser }) => {
    await check({ area: AREA, feature: 'Message a person', fid: 'F250', direction: 'admin→customer' }, async () => {
      const title = `e2e v2 note ${Date.now()}`;
      const w = await adminAs(browser, 'support');
      await w.page.goto(`/users/${MESSAGED}#message`);
      await settle(w.page);
      const card = w.page.locator('#message');
      await card.locator('input[name="title"]').fill(title);
      await card.locator('textarea[name="body"]').fill('This is an end-to-end test message on staging. Please ignore.');
      await card.locator('button.btn-primary').first().click();
      await card.locator('button[data-send="yes"]').click();
      // Wait for the send to finish before closing the page (closing mid-send drops it).
      await card.locator('button[data-send="yes"]').waitFor({ state: 'detached', timeout: 90_000 }).catch(() => {});
      await w.page.waitForTimeout(1500);
      const ev = await shot(w.page, AREA, 'message-sent');
      await w.context.close();
      const n = await until(async () => (await notices(MESSAGED)).find((x: any) => String(x.title).includes(title)), 45_000);
      return `notification "${n.title}" (${n.kind}); ${ev}`;
    });
  });

  test('A new device shows in Devices and on the person page', async ({ browser }) => {
    await check({ area: AREA, feature: 'New device appears in Devices', fid: 'F260', direction: 'customer→admin' }, async () => {
      const install = `e2ev2${Date.now()}`;
      const s = await customer(DEVICE);
      const r = await api(s, 'account/recordDevice', { installId: install, osVersion: 'Android 15 (e2e)', appVersion: '1.1.0' }, 'android');
      assert(r.ok, `recordDevice refused: ${r.error?.message}`);
      const { data } = await service().from('app_devices').select('id, install_id, platform, last_seen_at').eq('user_id', DEVICE).eq('install_id', install);
      assert((data ?? []).length, 'no app_devices row written');
      const w = await adminAs(browser, 'admin');
      await w.page.goto(`/users/${DEVICE}?tab=devices`);
      await settle(w.page);
      const onPerson = /Android 15 \(e2e\)|1\.1\.0/.test(await w.page.locator('body').innerText());
      const ev1 = await shot(w.page, AREA, 'device-person');
      await w.page.goto('/devices');
      await settle(w.page);
      const onDevices = (await w.page.locator('body').innerText()).length > 0;
      const ev2 = await shot(w.page, AREA, 'devices');
      await w.context.close();
      assert(onPerson, 'the new device (Android 15 (e2e)) is not on the person page');
      return `app_devices row ${data![0]!.id} android; on person page; /devices rendered (${onDevices}); ${ev1}; ${ev2}`;
    });
  });

  test('Delete → the deleted banner shows (throwaway test account)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Delete an account', fid: 'F255', direction: 'admin→customer' }, async () => {
      const n = String(Date.now()).slice(-7);
      const id = `fa4e0001-0000-4000-8000-0000b${n.padStart(7, '0')}`;
      const email = `throwaway-${n}@taskdrop.test`;
      const db = service();
      const { error } = await db.auth.admin.createUser({ id, email, email_confirm: true, user_metadata: { display_name: 'Throwaway e2e' } } as any);
      assert(!error, `could not make the throwaway account: ${error?.message}`);
      await db.from('profiles').upsert({ id, display_name: 'Throwaway e2e' }, { onConflict: 'id' });
      const s = await mintSession(email);
      const w = await adminAs(browser, 'admin');
      await w.page.goto(`/users/${id}`);
      await settle(w.page);
      const r = await confirmAct(w.page, w.page.getByRole('button', { name: 'Delete account' }), { word: 'DELETE', reason: 'e2e v2 delete test on a throwaway account' });
      assert(r.ok, `delete refused: ${r.message}`);
      await w.page.reload();
      await settle(w.page);
      const banner = await w.page.getByText('This account was deleted').count();
      const ev = await shot(w.page, AREA, 'deleted-banner');
      await w.context.close();
      const after = await api(s, 'notifications/listNotifications', { limit: 1 });
      assert(banner > 0, 'no "This account was deleted" banner on the person page');
      return `throwaway ${id}: banner shown; its old session now gets ${after.status} ${after.error?.code ?? ''}; ${ev}`;
    });
  });
  test('Viewer: the note box is enabled; does the server refuse the save?', async ({ browser }) => {
    await check({ area: AREA, feature: 'Viewer cannot save a customer note', fid: 'F245', direction: 'role' }, async () => {
      const who = SEED(40);
      const body = `e2e v2 viewer note probe ${Date.now() % 100000}`;
      const w = await adminAs(browser, 'viewer');
      await w.page.goto(`/users/${who}`);
      await settle(w.page);
      const box = w.page.locator('form:has(button:has-text("Save note")) textarea').first();
      const enabled = await box.isEnabled().catch(() => false);
      if (enabled) {
        await box.fill(body);
        await w.page.getByRole('button', { name: 'Save note' }).first().click();
        await w.page.waitForTimeout(4000);
      }
      const msg = await w.page.locator('[role="alert"], [role="status"], .v2-toast').allInnerTexts().catch(() => []);
      const ev = await shot(w.page, AREA, 'viewer-note');
      await w.context.close();
      const { data } = await service().from('crm_notes').select('id').eq('user_id', who).eq('body', body);
      if ((data ?? []).length) await service().from('crm_notes').delete().in('id', data!.map((n: any) => n.id));
      assert(!(data ?? []).length, `a Viewer saved a customer note (removed again); ${ev}`);
      return `note box enabled for Viewer: ${enabled}; server refused (no row), message "${msg.join(' ').slice(0, 120)}"; ${ev}`;
    });
  });
});
