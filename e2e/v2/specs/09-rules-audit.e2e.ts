/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
import { test, adminAs, settle } from '../lib/fixtures';
import { renderTests } from '../lib/render';
import { AREAS } from '../lib/routes';
import { Blocked, assert, auditSince, check, confirmAct, shot } from '../lib/act';
import { service } from '../lib/supa';

const AREA = 'rules-audit';
const RULE = 'Dispute opened: follow up with the person';

test.describe('rules-audit: (a) pages per role', () => {
  renderTests(test, AREA, AREAS[AREA]!);
});

test.describe('rules-audit: (b) and (c)', () => {
  test('A rule creates a follow-up (run directly instead of waiting for the schedule)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Rule creates a follow-up', fid: 'F420', direction: 'customer→admin' }, async () => {
      const db = service();
      const { data: rule } = await db.from('crm_rules').select('id, enabled').eq('name', RULE).single();
      assert(rule, `no rule named "${RULE}"`);
      const since = new Date(Date.now() - 5_000).toISOString();
      const w = await adminAs(browser, 'admin');
      let turnedOn = false;
      try {
        await w.page.goto('/settings/rules');
        await settle(w.page);
        if (!rule.enabled) {
          const r = await confirmAct(w.page, w.page.getByRole('switch', { name: `${RULE}: turn on` }).or(w.page.getByRole('button', { name: `${RULE}: turn on` })).first(), { reason: 'e2e v2 rule test, turned off after' });
          assert(r.ok, `turn on refused: ${r.message}`);
          turnedOn = true;
        }
        const run = await db.rpc('run_crm_rules');
        assert(!run.error, `run_crm_rules: ${run.error?.message}`);
        const { data: made } = await db.from('crm_tasks').select('id, title, user_id, task_id, created_at').eq('rule_id', rule.id).gte('created_at', since);
        await w.page.goto('/crm/tasks?view=all');
        await settle(w.page);
        const shown = (made ?? []).length ? (await w.page.locator('main').innerText()).includes(String(made![0]!.title).slice(0, 20)) : false;
        const ev = await shot(w.page, AREA, 'rule-follow-ups');
        assert((made ?? []).length > 0, `the rule made no follow-up (run returned ${JSON.stringify(run.data)}); a dispute was opened by the disputes spec in this run`);
        // Clean up the follow-ups this test made.
        await db.from('crm_tasks').delete().in('id', made!.map((m: any) => m.id));
        return `${made!.length} follow-up(s) made, e.g. "${made![0]!.title}"; on /crm/tasks: ${shown}; ${ev}`;
      } finally {
        if (turnedOn) {
          await w.page.goto('/settings/rules');
          await settle(w.page);
          const off = await confirmAct(w.page, w.page.getByRole('switch', { name: `${RULE}: turn off` }).or(w.page.getByRole('button', { name: `${RULE}: turn off` })).first(), { reason: 'e2e v2 restore' }).catch(() => ({ ok: false }));
          if (!off.ok) await service().from('crm_rules').update({ enabled: false }).eq('id', rule.id);
        }
        await w.context.close();
      }
    });
  });

  test('Admin changes show before → after on the audit log', async ({ browser }) => {
    await check({ area: AREA, feature: 'Audit log before → after', fid: 'F440', direction: 'admin' }, async () => {
      const rows = await auditSince(new Date(Date.now() - 6 * 3_600_000).toISOString());
      const withDiff = rows.filter((r: any) => r.before && r.after && r.actor);
      const w = await adminAs(browser, 'admin');
      await w.page.goto('/settings/audit');
      await settle(w.page);
      const text = await w.page.locator('main').innerText();
      const arrows = (text.match(/→/g) ?? []).length;
      const ev = await shot(w.page, AREA, 'audit-log');
      await w.context.close();
      assert(withDiff.length > 0, 'no recent audit row by staff with before and after (run the settings spec first)');
      assert(arrows > 0, 'the audit log page shows no before → after');
      return `${withDiff.length} recent staff rows with before/after (e.g. ${withDiff[0]!.action}); page shows ${arrows} "→"; ${ev}`;
    });
  });

  test('Event rows (pause money, launch areas, feedback status) read as before → after (B8)', async ({ browser }) => {
    await check({ area: AREA, feature: 'Audit: event rows read as before → after', fid: 'F440', direction: 'admin' }, async () => {
      // admin_log_event rows carry the change only in their text; since PR 95 the page reads it back (B8).
      const { data: events0 } = await service().from('admin_audit_log').select('action, detail').eq('target_table', 'event').in('action', ['money_paused', 'money_resumed', 'launch_areas_changed', 'feedback.status']).gte('at', new Date(Date.now() - 12 * 3_600_000).toISOString()).order('at', { ascending: false }).limit(10);
      const events = (events0 ?? []) as { action: string; detail: string }[];
      if (!events.length) throw new Blocked('no pause-money, launch-areas or feedback-status event in the last 12 hours (run the money or settings spec first)');
      const w = await adminAs(browser, 'admin');
      await w.page.goto('/settings/audit');
      await settle(w.page);
      const text = await w.page.locator('main').innerText();
      const ev = await shot(w.page, AREA, 'audit-events');
      await w.context.close();
      const lines = text.split('\n').filter((l) => /Pause all money|Launch areas|Status/i.test(l));
      // e.g. "launch areas: on -> off" and "open to planned" are shown as "on → off" and "open → planned".
      const pause = /\b(off|on|open|planned)\s*→\s*(on|off|planned|open|done)\b/i.test(text);
      assert(pause, `no event row shown as before → after (lines: ${lines.slice(0, 3).join(' | ')}); ${ev}`);
      return `${events.length} event row(s) (e.g. ${events[0]!.action}); the page shows them as before → after; ${ev}`;
    });
  });
});
