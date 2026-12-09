/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the database */
/**
 * Area P (plan task 1.41): who the DATABASE lets through on every people / safety / support / catalog / feedback
 * function, one real signed-in session per staff role (not the panel: the functions are called directly).
 *
 * Every call uses a made-up id or an empty text, so a role the database lets through stops at "does not exist" or "say
 * why" and changes nothing. A role the database refuses must get the staff-role refusal instead. Staging only.
 */
import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { adminAs, settle } from '../lib/fixtures';
import { anonKey, gatewaySecret, supabaseUrl } from '../lib/env';
import { STAFF, ROLES, mintSession, type StaffRole } from '../lib/supa';

const NOBODY = '00000000-0000-4000-8000-0000000000e1';
const PEOPLE: StaffRole[] = ['admin', 'support', 'sales'];
const ADMIN_ONLY: StaffRole[] = ['admin'];
const ADMIN_SUPPORT: StaffRole[] = ['admin', 'support'];

type Case = { fn: string; args: Record<string, unknown>; allowed: StaffRole[] };

const CASES: Case[] = [
  // people
  { fn: 'admin_warn_user', args: { p_user: NOBODY, p_reason: 'e2e role test' }, allowed: PEOPLE },
  { fn: 'crm_suspend_user', args: { p_user: NOBODY, p_reason: 'e2e role test' }, allowed: PEOPLE },
  { fn: 'crm_unsuspend_user', args: { p_user: NOBODY, p_note: null }, allowed: PEOPLE },
  { fn: 'admin_fix_birth_date', args: { p_birth_date: '1990-01-01', p_reason: '', p_user: NOBODY }, allowed: ADMIN_SUPPORT },
  { fn: 'admin_clear_age_refusal', args: { p_user: NOBODY }, allowed: ADMIN_SUPPORT },
  { fn: 'admin_delete_account', args: { p_user: NOBODY, p_reason: 'e2e role test' }, allowed: ADMIN_ONLY },
  { fn: 'admin_sign_out_everywhere', args: { p_user: NOBODY, p_reason: 'e2e role test' }, allowed: ADMIN_ONLY },
  { fn: 'admin_find_person_by_contact', args: { p_contact: 'nobody-e2e@taskdrop.test' }, allowed: ADMIN_SUPPORT },
  { fn: 'crm_add_note', args: { p_user: NOBODY, p_body: '' }, allowed: PEOPLE },
  { fn: 'crm_delete_note', args: { p_note: NOBODY }, allowed: PEOPLE },
  { fn: 'crm_remove_tag', args: { p_user: NOBODY, p_tag: NOBODY }, allowed: PEOPLE },
  { fn: 'crm_assign_owner', args: { p_users: [NOBODY], p_owner: NOBODY }, allowed: PEOPLE },
  // flagged content and hidden things
  { fn: 'admin_resolve_report', args: { p_report: NOBODY, p_status: 'dismissed', p_note: null }, allowed: PEOPLE },
  { fn: 'admin_reopen_report', args: { p_report: NOBODY }, allowed: PEOPLE },
  { fn: 'admin_hide_message', args: { p_message: NOBODY, p_reason: 'e2e role test' }, allowed: PEOPLE },
  { fn: 'admin_unhide_message', args: { p_message: NOBODY }, allowed: PEOPLE },
  { fn: 'admin_hide_review', args: { p_review: NOBODY, p_reason: 'e2e role test' }, allowed: PEOPLE },
  { fn: 'admin_unhide_review', args: { p_review: NOBODY }, allowed: PEOPLE },
  { fn: 'admin_hide_task', args: { p_task: NOBODY, p_reason: 'e2e role test' }, allowed: PEOPLE },
  { fn: 'admin_unhide_task', args: { p_task: NOBODY }, allowed: PEOPLE },
  // copyright
  { fn: 'admin_copyright_takedown', args: { p_notice: NOBODY, p_what: 'media', p_note: null }, allowed: PEOPLE },
  { fn: 'admin_copyright_reject', args: { p_notice: NOBODY, p_note: 'e2e role test' }, allowed: PEOPLE },
  { fn: 'admin_copyright_counter', args: { p_notice: NOBODY, p_note: null }, allowed: PEOPLE },
  { fn: 'admin_copyright_restore', args: { p_notice: NOBODY }, allowed: PEOPLE },
  // support desk
  { fn: 'assign_support_ticket', args: { p_ticket: NOBODY, p_assignee: null }, allowed: PEOPLE },
  { fn: 'set_support_priority', args: { p_ticket: NOBODY, p_priority: 'normal' }, allowed: PEOPLE },
  { fn: 'add_support_note', args: { p_ticket: NOBODY, p_body: 'e2e role test' }, allowed: PEOPLE },
  { fn: 'admin_reopen_support_ticket', args: { p_ticket: NOBODY }, allowed: PEOPLE },
  { fn: 'admin_delete_support_reply', args: { p_id: NOBODY }, allowed: PEOPLE },
  // reply_support_ticket and resolve_support_ticket are not listed: they check the role in the table triggers on
  // support_messages and support_tickets, which a made-up ticket never reaches. supabase/tests/support_desk_roles_p.test.sql proves them with a real ticket.
  // catalog and feedback board
  { fn: 'admin_catalog_rename', args: { p_id: NOBODY, p_label: 'e2e role test' }, allowed: PEOPLE },
  { fn: 'admin_catalog_set_hidden', args: { p_id: NOBODY, p_hidden: true }, allowed: PEOPLE },
  { fn: 'admin_catalog_remove_phrase', args: { p_phrase_id: NOBODY }, allowed: PEOPLE },
  { fn: 'admin_feedback_set_status', args: { p_post: NOBODY, p_status: 'planned', p_note: null }, allowed: PEOPLE },
  { fn: 'admin_feedback_hide', args: { p_post: NOBODY, p_hide: true, p_reason: null }, allowed: PEOPLE },
  { fn: 'admin_feedback_hide_comment', args: { p_comment: NOBODY, p_hide: true }, allowed: PEOPLE },
  { fn: 'admin_feedback_reply', args: { p_post: NOBODY, p_body: 'e2e role test' }, allowed: PEOPLE },
];

/** What a role the database refuses is told. */
const REFUSED = /can.?t do this|staff role|only admin|admins only|does not include|permission denied/i;

const clients = new Map<StaffRole, ReturnType<typeof createClient>>();
async function as(role: StaffRole) {
  let c = clients.get(role);
  if (!c) {
    const s = await mintSession(STAFF[role].email);
    c = createClient(supabaseUrl(), anonKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
      // The database only answers callers that carry the gateway secret (the admin panel sends it too).
      global: { headers: { Authorization: `Bearer ${s.access_token}`, 'x-taskdrop-gateway': gatewaySecret() } },
    });
    clients.set(role, c);
  }
  return c;
}

test.describe('people & safety: (d) the database refuses the wrong staff role', () => {
  for (const c of CASES) {
    test(`${c.fn}: ${c.allowed.join(', ')} only`, async () => {
      const seen: string[] = [];
      for (const role of ROLES) {
        const db = await as(role);
        const { error } = await (db.rpc as any)(c.fn, c.args);
        const msg = error?.message ?? '';
        const refused = REFUSED.test(msg);
        const mayPass = c.allowed.includes(role);
        seen.push(`${role}: ${refused ? 'refused' : 'through'}${msg ? ` (${msg.slice(0, 60)})` : ''}`);
        if (mayPass) expect(refused, `${role} must get past the role check on ${c.fn}; ${seen.join(' | ')}`).toBe(false);
        else expect(refused, `${role} must be refused by the database on ${c.fn}; ${seen.join(' | ')}`).toBe(true);
      }
    });
  }
});

test.describe('people & safety: (e) the panel and the download follow the same rules', () => {
  test('the people spreadsheet is refused for Viewer and Finance (403), allowed for Admin, Support and Sales', async ({ browser }) => {
    const seen: Record<string, number> = {};
    for (const role of ROLES) {
      const w = await adminAs(browser, role);
      // The suspended filter is the lightest view: the rule is checked before any person is read.
      const res = await w.context.request.get('/api/crm/export?filter=suspended');
      seen[role] = res.status();
      await w.context.close();
    }
    expect(seen, JSON.stringify(seen)).toMatchObject({ viewer: 403, finance: 403, admin: 200, support: 200, sales: 200 });
  });

  test('People page: download button and birth-date fix follow the role', async ({ browser }) => {
    const seen: string[] = [];
    for (const role of ROLES) {
      const w = await adminAs(browser, role);
      await w.page.goto('/users');
      await settle(w.page);
      const download = await w.page.getByRole('link', { name: 'Download spreadsheet' }).count();
      const fix = w.page.getByRole('button', { name: 'Fix a wrong birth date' }).first();
      const fixOpen = (await fix.count()) > 0 && (await fix.isEnabled());
      seen.push(`${role}: download=${download > 0} fix=${fixOpen}`);
      expect(download > 0, `download for ${role}`).toBe(role === 'admin' || role === 'support' || role === 'sales');
      expect(fixOpen, `fix a birth date for ${role}`).toBe(role === 'admin' || role === 'support');
      await w.context.close();
    }
  });
});
