/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, settle } from '../lib/fixtures';
import { assert, check, confirmAct } from '../lib/act';
import { anonKey, CUSTOMER_URL, supabaseUrl } from '../lib/env';
import { ROLES, SEED, customer, dropTask, service } from '../lib/supa';

const AREA = 'settings';

/** Roles that may take the people and leads exports (migration 358). */
const MAY_EXPORT = new Set(['admin', 'support', 'sales']);

test.describe('14 C: people and leads exports by role', () => {
  for (const role of ROLES) {
    test(`exports as ${role}: ${MAY_EXPORT.has(role) ? '200' : '403'}`, async ({ browser }) => {
      await check({ area: AREA, feature: `People and leads export (${role})`, fid: 'C-export', direction: 'role' }, async () => {
        const w = await adminAs(browser, role);
        try {
          const want = MAY_EXPORT.has(role) ? 200 : 403;
          const seen: string[] = [];
          for (const path of ['/api/crm/export', '/api/crm/leads/export']) {
            const res = await w.context.request.get(path);
            seen.push(`${path} ${res.status()}`);
            assert(res.status() === want, `${role}: ${path} answered ${res.status()}, wanted ${want}`);
          }
          return seen.join('; ');
        } finally {
          await w.context.close();
        }
      });
    });
  }
});

/** Raw call to the customer API so the refusal code and details are visible. */
async function createTask(token: string, flag?: string) {
  const res = await fetch(`${supabaseUrl()}/functions/v1/api/tasks/createTask`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: anonKey(),
      'content-type': 'application/json',
      'x-taskdrop-platform': 'web',
      'x-taskdrop-app-version': '1.1.0',
      origin: CUSTOMER_URL,
    },
    body: JSON.stringify({
      op: 'createTask',
      args: { pillar: 'services', title: '[e2e] emergency switch', description: 'End-to-end test of the Emergency switch. Safe to ignore.', benchmarkMinor: 20000, timeLimitMinutes: 60, kind: 'request', assignmentMode: 'bids', ...(flag ? { flag } : {}) },
    }),
  });
  const body = (await res.json().catch(() => null)) as any;
  return { ok: body?.ok === true, id: body?.data?.id as string | undefined, code: body?.error?.code as string | undefined, details: body?.error?.details, message: body?.error?.message as string | undefined };
}

test.describe('14 C: Emergency button switch', () => {
  test('Emergency off on Everywhere refuses emergency tasks only (restored after)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Emergency button switch', fid: 'C-emergency', direction: 'admin→customer' }, async () => {
      const db = service();
      const w = await adminAs(browser, 'admin');
      const made: string[] = [];
      try {
        await w.page.goto('/settings/controls');
        await settle(w.page);
        const off = await confirmAct(w.page, w.page.getByRole('switch', { name: 'Turn off: Emergency button · Everywhere' }), { word: 'OFF', reason: 'e2e v2 Emergency switch test, turned back on after' });
        assert(off.ok, `turn off refused: ${off.message}`);
        // The api keeps the switches for up to 30 s per instance.
        await new Promise((r) => setTimeout(r, 35_000));
        const session = await customer(SEED(24));
        const emergency = await createTask(session.access_token, 'emergency');
        if (emergency.id) made.push(emergency.id);
        const normal = await createTask(session.access_token);
        if (normal.id) made.push(normal.id);
        assert(!emergency.ok && emergency.code === 'FEATURE_OFF', `emergency task was not refused with FEATURE_OFF: ${JSON.stringify(emergency)}`);
        assert(String(JSON.stringify(emergency.details)).includes('emergency'), `details do not name emergency: ${JSON.stringify(emergency.details)}`);
        assert(normal.code !== 'FEATURE_OFF', `a normal task was refused by the switch: ${normal.message}`);
        return `emergency refused (${emergency.code}, details ${JSON.stringify(emergency.details)}); normal task ${normal.ok ? 'accepted' : `not refused by the switch (${normal.code})`}`;
      } finally {
        try {
          await w.page.goto('/settings/controls');
          await settle(w.page);
          const on = w.page.getByRole('switch', { name: 'Turn on: Emergency button · Everywhere' });
          if (await on.count()) await confirmAct(w.page, on, { word: 'ON', reason: 'e2e v2 restore' });
        } catch {
          /* fall through to the direct restore */
        }
        await db.from('app_controls').update({ emergency: true }).eq('platform', 'all');
        for (const id of made) await dropTask(id);
        await w.context.close();
      }
    });
  });
});
