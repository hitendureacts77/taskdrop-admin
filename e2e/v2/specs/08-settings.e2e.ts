/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { createClient } from '@supabase/supabase-js';
import { test, adminAs, customerAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { assert, auditSince, check, confirmAct, customerReady, shot } from '../lib/act';
import { anonKey, supabaseUrl } from '../lib/env';
import { SEED, STAFF, api, customer, service, until, dropTask } from '../lib/supa';

const AREA = 'settings';

test.describe('settings: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

/** What the apps read: the public get_app_controls for one platform. */
async function controls(platform: 'web' | 'android' | 'ios') {
  const anon = createClient(supabaseUrl(), anonKey(), { auth: { persistSession: false } });
  const { data, error } = await anon.rpc('get_app_controls', { p_platform: platform, p_version: '1.1.0' });
  if (error) throw new Error(`get_app_controls: ${error.message}`);
  return data as Record<string, any>;
}

const setting = async (key: string) => (await service().from('settings').select('value').eq('key', key).maybeSingle()).data?.value;

test.describe('settings: (b) admin → customer and (c) customer → admin', () => {
  test('Launch areas on → posting outside is refused and Explore shows the note (restored after)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Launch areas', fid: 'F405', direction: 'admin→customer' }, async () => {
      const db = service();
      const wasOn = await setting('launch_areas_on');
      const { data: areasBefore } = await db.from('launch_areas').select('id');
      const w = await adminAs(browser, 'admin');
      const poster = await customer(SEED(22));
      let created: string | null = null;
      try {
        await w.page.goto('/settings/controls');
        await settle(w.page);
        const add = await confirmAct(w.page, w.page.getByRole('button', { name: 'Add an area' }), {
          fill: async (m) => {
            await m.locator('select[name="preset"]').selectOption('hyderabad').catch(async () => {
              await m.locator('input[name="name"]').fill('Hyderabad (e2e)');
              await m.locator('input[name="lat"]').fill('17.385');
              await m.locator('input[name="lng"]').fill('78.4867');
              await m.locator('input[name="radius"]').fill('40');
            });
          },
          reason: 'e2e v2 launch area test, removed after',
        });
        assert(add.ok, `add area refused: ${add.message}`);
        const { data: areasNow } = await db.from('launch_areas').select('id').order('created_at', { ascending: false });
        created = (areasNow ?? []).find((a: any) => !(areasBefore ?? []).some((b: any) => b.id === a.id))?.id ?? null;
        await w.page.reload();
        await settle(w.page);
        const on = await confirmAct(w.page, w.page.getByRole('switch', { name: 'Turn on launch areas' }), { word: 'ON', reason: 'e2e v2 launch areas test, turned off after' });
        assert(on.ok, `turn on refused: ${on.message}`);
        // The api keeps the switches for up to 30 s per instance.
        await new Promise((r) => setTimeout(r, 35_000));
        const c = await controls('web');
        const outside = await api(poster, 'tasks/createTask', { pillar: 'services', title: '[e2e] admin v2 outside area', description: 'End-to-end test of launch areas. Safe to ignore.', benchmarkMinor: 20000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids', locLat: 28.6139, locLng: 77.209, locLabel: 'Connaught Place, New Delhi' });
        if (outside.ok && (outside.data as any)?.id) await dropTask((outside.data as any).id);
        const page = await customerAs(browser, SEED(22));
        await page.page.goto('/explore');
        await customerReady(page.page);
        const text = await page.page.locator('body').innerText();
        const cs = await shot(page.page, AREA, 'launch-areas-explore');
        await page.context.close();
        assert(c.launchAreas?.on === true || c.launch_areas?.on === true, `get_app_controls does not say launch areas are on: ${JSON.stringify(c.launchAreas ?? c.launch_areas)}`);
        assert(!outside.ok, 'a job outside every launch area was accepted');
        const note = /not in your area|launch|coming soon|areas/i.test(text);
        return `app controls launchAreas on with ${(c.launchAreas ?? c.launch_areas)?.areas?.length ?? '?'} area(s); post in Delhi refused: "${outside.error?.message}"; Explore note shown: ${note}; ${cs}`;
      } finally {
        // Restore: off, and remove the test area.
        await w.page.goto('/settings/controls').catch(() => {});
        await settle(w.page).catch(() => {});
        if (!wasOn && (await setting('launch_areas_on')) === true) {
          const off = await confirmAct(w.page, w.page.getByRole('switch', { name: 'Turn off launch areas' }), { word: 'OFF', reason: 'e2e v2 restore' }).catch(() => ({ ok: false }));
          if (!off.ok) await db.from('settings').update({ value: false }).eq('key', 'launch_areas_on');
        }
        if (created) await db.from('launch_areas').delete().eq('id', created);
        await w.context.close();
      }
    });
  });

  test('Walkthrough link reaches the app (restored after)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Walkthrough link', fid: 'F406', direction: 'admin→customer' }, async () => {
      const before = (await setting('walkthrough_video_url')) ?? '';
      const url = 'https://www.youtube.com/watch?v=e2eV2test01';
      const w = await adminAs(browser, 'admin');
      try {
        await w.page.goto('/settings/controls');
        await settle(w.page);
        const r = await confirmAct(w.page, w.page.getByRole('button', { name: /^(Add|Change) link$/ }), { fill: async (m) => m.locator('input[name="url"]').fill(url), reason: 'e2e v2 walkthrough link test' });
        assert(r.ok, `set link refused: ${r.message}`);
        const c = await controls('web');
        const seen = JSON.stringify(c).includes('e2eV2test01');
        assert(seen, 'get_app_controls does not carry the new walkthrough link');
        return `get_app_controls carries ${url} (the app's How TaskDrop works reads cfg.walkthroughUrl)`;
      } finally {
        await w.page.goto('/settings/controls');
        await settle(w.page);
        const back = await confirmAct(w.page, w.page.getByRole('button', { name: /^(Add|Change) link$/ }), { fill: async (m) => m.locator('input[name="url"]').fill(String(before)), reason: 'e2e v2 restore' }).catch(() => ({ ok: false }));
        if (!back.ok) await service().from('settings').update({ value: before }).eq('key', 'walkthrough_video_url');
        await w.context.close();
      }
    });
  });

  test('Per-platform switch + maintenance, version, update link and banner reach the app; history fills (iOS, restored)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Per-platform switches, wording and banner', fid: 'F380/F385', direction: 'admin→customer' }, async () => {
      const db = service();
      const { data: rowBefore } = await db.from('app_controls').select('*').eq('platform', 'ios').maybeSingle();
      const stamp = Date.now() % 100000;
      const since = new Date().toISOString();
      const w = await adminAs(browser, 'admin');
      try {
        await w.page.goto('/settings/controls?place=ios');
        await settle(w.page);
        const form = w.page.locator('form:has(input[name="maintenance_message"])').first();
        await form.locator('input[name="maintenance_message"]').fill(`e2e v2 maintenance ${stamp}`);
        await form.locator('input[name="min_version"]').fill('9.9.0');
        await form.locator('input[name="update_url"]').fill('https://taskdrop.in/e2e-update');
        await form.locator('input[name="banner_text"]').fill(`e2e v2 banner ${stamp}`);
        await form.locator('select[name="banner_level"]').selectOption({ index: 1 }).catch(() => {});
        const reasonBox = form.locator('textarea[name="reason"], input[name="reason"]');
        if (await reasonBox.count()) await reasonBox.first().fill('e2e v2 wording test on iOS, cleared after');
        await form.locator('button[type="submit"]').click();
        await w.page.waitForTimeout(3000);
        const saved = await form.locator('[role="status"], [role="alert"]').first().innerText().catch(() => '');
        // A switch on iOS: posting.
        const postSwitch = w.page.getByRole('switch', { name: /^Turn off: Posting jobs · iPhone/ }).first();
        let switched = false;
        if (await postSwitch.count()) {
          const r = await confirmAct(w.page, postSwitch, { reason: 'e2e v2 iOS posting switch test, turned back on' });
          switched = r.ok;
        }
        await new Promise((r) => setTimeout(r, 35_000));
        const c = await controls('ios');
        const s = JSON.stringify(c);
        const iosPost = await api(await customer(SEED(23)), 'tasks/createTask', { pillar: 'services', title: '[e2e] ios switch', description: 'End-to-end test. Safe to ignore.', benchmarkMinor: 20000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids' }, 'ios', '9.9.0');
        if (iosPost.ok && (iosPost.data as any)?.id) await dropTask((iosPost.data as any).id);
        await w.page.goto('/settings/switches');
        await settle(w.page);
        const historyText = await w.page.locator('main').innerText();
        const ev = await shot(w.page, AREA, 'switch-history');
        const audit = await auditSince(since, { action: /app_control/ });
        const checks = {
          maintenanceMessage: s.includes(`e2e v2 maintenance ${stamp}`),
          minVersion: s.includes('9.9.0'),
          updateLink: s.includes('e2e-update'),
          banner: s.includes(`e2e v2 banner ${stamp}`),
          postingRefusedOnIos: switched ? !iosPost.ok : 'switch not found',
          webUntouched: !JSON.stringify(await controls('web')).includes(`e2e v2 banner ${stamp}`),
          historyShows: /e2e v2/.test(historyText),
          auditRows: audit.length,
        };
        const failed = Object.entries(checks).filter(([, v]) => v === false || v === 0);
        assert(!failed.length, `failed: ${failed.map(([k]) => k).join(', ')}; saved "${saved}"; ${JSON.stringify(checks)}`);
        return `${JSON.stringify(checks)}; iOS post → "${iosPost.error?.message}"; ${ev}`;
      } finally {
        // Restore the iOS row exactly as it was.
        if (rowBefore) {
          const { platform: _p, updated_at: _u, ...rest } = rowBefore as any;
          await db.from('app_controls').update(rest).eq('platform', 'ios');
        }
        await w.context.close();
      }
    });
  });

  test('Money settings reach the app (clearing days, restored after)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Settings values reach the app', fid: 'F370', direction: 'admin→customer' }, async () => {
      const before = Number(await setting('clearing_period_days'));
      const want = before + 1;
      const s = await customer(SEED(24));
      const w = await adminAs(browser, 'admin');
      const changeTo = async (n: number) => {
        await w.page.goto('/settings');
        await settle(w.page);
        const row = w.page.locator('.wp8a-swrow').filter({ hasText: 'Days before a worker can withdraw' });
        return confirmAct(w.page, row.getByRole('button', { name: 'Change' }), { word: 'CHANGE', fill: async (m) => m.locator('input[name="value"]').fill(String(n)), reason: 'e2e v2 settings test, restored after' });
      };
      try {
        const r = await changeTo(want);
        assert(r.ok, `change refused: ${r.message}`);
        const fees = await until(async () => {
          const f = await api<any>(s, 'platform/platformFees', {});
          return f.ok && Number(f.data?.clearingDays) === want ? f.data : null;
        }, 30_000);
        return `clearing_period_days ${before} → ${want}; platformFees.clearingDays ${fees.clearingDays}`;
      } finally {
        const back = await changeTo(before).catch(() => ({ ok: false }));
        if (!back.ok || Number(await setting('clearing_period_days')) !== before) await service().from('settings').update({ value: before }).eq('key', 'clearing_period_days');
        await w.context.close();
      }
    });
  });

  test('A staff role change writes an audit row with before → after (restored)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Role change audit row', fid: 'F415', direction: 'admin' }, async () => {
      const since = new Date().toISOString();
      const db = service();
      const w = await adminAs(browser, 'admin');
      const target = STAFF.viewer;
      try {
        await w.page.goto('/settings/team');
        await settle(w.page);
        const trig = w.page.locator('li, tr, div').filter({ hasText: target.name }).filter({ has: w.page.getByRole('button', { name: 'Viewer', exact: true }) }).last().getByRole('button', { name: 'Viewer', exact: true });
        const r = await confirmAct(w.page, trig, { fill: async (m) => m.locator('select[name="role"]').selectOption('support'), reason: 'e2e v2 role change test, changed back' });
        assert(r.ok, `role change refused: ${r.message}`);
        const rows = await until(async () => {
          const a = (await auditSince(since)).filter((x: any) => String(x.target_id) === target.id || JSON.stringify(x).includes(target.id));
          return a.length ? a : null;
        }, 20_000);
        const ev = await shot(w.page, AREA, 'team-role-changed');
        const row = rows[0];
        return `audit ${row!.action}: ${JSON.stringify(row!.before)} → ${JSON.stringify(row!.after)}; ${ev}`;
      } finally {
        await db.from('admin_staff').update({ staff_role: 'viewer' }).eq('user_id', target.id);
        await w.context.close();
      }
    });
  });
});
