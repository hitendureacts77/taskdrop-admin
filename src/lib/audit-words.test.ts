import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inr } from './format.ts';
import { EXTRA_EVENT_WORDS, SETTING_LABELS, V2_AUDIT_AREAS, auditChanges, auditEventText, auditReason, auditSentence, cleanSearch, diffMaps, parseDetailChanges, readableValue, searchKeys, settingLabel } from './audit-words.ts';

const EVENTS = { 'user.warn': 'Warned a person' };
const row = (o: Partial<Parameters<typeof auditSentence>[0]>) => ({ action: 'UPDATE x', table: null, targetId: null, before: null, after: null, detail: null, ...o });

test('settings rows read as a plain change', () => {
  const r = row({ action: 'UPDATE settings', table: 'settings', targetId: 'admin_session_idle_minutes', before: { key: 'admin_session_idle_minutes', value: 90 }, after: { key: 'admin_session_idle_minutes', value: 30 } });
  assert.equal(auditSentence(r, EVENTS), 'Changed "Idle sign-out (minutes)"');
  assert.deepEqual(auditChanges(r), [{ label: 'Idle sign-out (minutes)', before: '90', after: '30' }]);
});

test('unknown setting keys lose their underscores', () => {
  assert.equal(settingLabel('ad_click_viewer_promo_day'), 'Ad click viewer promo day');
  assert.equal(settingLabel(null), 'a setting');
});

test('booleans, money and basis points are readable', () => {
  assert.equal(readableValue(true), 'On');
  assert.equal(readableValue(null), '');
  assert.equal(readableValue(147000, 'minor'), inr(147000));
  assert.ok(inr(147000).includes('1,470'));
  assert.equal(readableValue(250, 'bps'), '2.5%');
});

test('noise keys are left out and ids never show', () => {
  const r = row({ action: 'INSERT dispute_decisions', table: 'dispute_decisions', after: { id: 'x', task_id: 't', outcome: 'worker', worker_paid_minor: 9000, created_at: '2026-11-21T15:04:30Z', note: 'ok' } });
  const labels = auditChanges(r).map((c) => c.label);
  assert.deepEqual(labels, ['Decision', 'Worker gets', 'Note']);
  assert.equal(auditSentence(r, EVENTS), 'Decided a dispute: pay the worker');
  assert.equal(auditReason(r), 'ok');
});

test('app switch lines parse the reason and each change', () => {
  const d = 'reason: phase 1 live check: restore; banner_text: Phase 1 check banner -> null; banner_level: warning -> info';
  const p = parseDetailChanges(d);
  assert.equal(p.reason, 'phase 1 live check: restore');
  assert.deepEqual(p.changes, [
    { label: 'Banner text', before: 'Phase 1 check banner', after: '' },
    { label: 'Banner level', before: 'warning', after: 'info' },
  ]);
  const r = row({ action: 'app_control_changed', table: 'event', targetId: 'app_controls:android', detail: d });
  assert.equal(auditSentence(r, EVENTS), 'Changed app switches (Android)');
  assert.equal(auditReason(r), 'phase 1 live check: restore');
});

test('staff actions use the event words', () => {
  assert.equal(auditSentence(row({ action: 'user.warn', table: 'event' }), EVENTS), 'Warned a person');
  assert.equal(auditSentence(row({ action: 'crm.export', table: 'event' }), EVENTS), 'Exported a customer list');
  assert.equal(auditSentence(row({ action: 'some.new_thing', table: 'event' }), EVENTS), 'Some new thing');
});

test('roles read as given or taken away', () => {
  assert.equal(auditSentence(row({ action: 'DELETE user_roles', table: 'user_roles', before: { role: 'poster' } }), EVENTS), 'Took away the poster role');
  assert.equal(auditSentence(row({ action: 'INSERT user_roles', table: 'user_roles', after: { role: 'admin' } }), EVENTS), 'Gave the admin role');
});

test('diffMaps keys the change list by label', () => {
  assert.deepEqual(diffMaps([{ label: 'Status', before: 'requested', after: 'paid' }]), { before: { Status: 'requested' }, after: { Status: 'paid' } });
});

test('search words map to keys and actions', () => {
  assert.deepEqual(searchKeys('idle sign-out', EVENTS).settingKeys, ['admin_session_idle_minutes']);
  assert.ok(searchKeys('warned', EVENTS).actions.includes('user.warn'));
  assert.deepEqual(searchKeys('  ', EVENTS), { settingKeys: [], actions: [] });
});

test('cleanSearch strips filter syntax', () => {
  assert.equal(cleanSearch('a,b(c)*"d"\\e'), 'a b c d e');
  assert.equal(cleanSearch(42), '');
  assert.equal(cleanSearch('x'.repeat(80)).length, 60);
});

test('event rows read their before -> after from the logged text (B8)', () => {
  const ev = (action: string, detail: string | null) => row({ action, table: 'event', detail });
  assert.deepEqual(auditChanges(ev('launch_areas_changed', 'reason: restore; launch areas: on -> off')), [{ label: 'Launch areas', before: 'on', after: 'off' }]);
  assert.deepEqual(auditChanges(ev('feedback.status', 'open to planned')), [{ label: 'Status', before: 'open', after: 'planned' }]);
  assert.deepEqual(auditChanges(ev('catalog.rename', 'Tap fix -> Tap repair')), [{ label: 'Name', before: 'Tap fix', after: 'Tap repair' }]);
  const link = ev('walkthrough_link_changed', 'reason: restore; https://www.youtube.com/watch?v=x -> none');
  assert.deepEqual(auditChanges(link), [{ label: 'Walkthrough link', before: 'https://www.youtube.com/watch?v=x', after: 'none' }]);
  assert.equal(auditReason(link), 'restore');
  assert.deepEqual(auditChanges(ev('money_paused', 'reason: test')), [{ label: 'Pause all money', before: 'off', after: 'on' }]);
});

test('event text with no before -> after is still shown as text (B8)', () => {
  const warn = row({ action: 'user.warn', table: 'event', detail: 'please keep payments inside the app.' });
  assert.deepEqual(auditChanges(warn), []);
  assert.equal(auditEventText(warn), 'please keep payments inside the app.');
  const area = row({ action: 'launch_area_saved', table: 'event', detail: 'reason: test; added: Hyderabad (40.0 km, on)' });
  assert.equal(auditEventText(area), 'added: Hyderabad (40.0 km, on)');
  assert.equal(auditEventText(row({ action: 'UPDATE settings', table: 'settings', detail: 'x' })), null);
});

test('old wallet and withdrawal rows still read, and say the feature ended', () => {
  assert.match(auditSentence(row({ action: 'INSERT payouts', table: 'payouts' }), EVENTS), /Old withdrawal request.*ended/);
  assert.match(auditSentence(row({ action: 'UPDATE payouts', table: 'payouts', before: { status: 'requested' }, after: { status: 'paid' } }), EVENTS), /withdrawal.*ended/i);
  assert.match(auditSentence(row({ action: 'INSERT wallet_adjustments', table: 'wallet_adjustments' }), EVENTS), /wallet ended/);
  assert.match(V2_AUDIT_AREAS.wallet_adjustments!, /ended/);
  assert.match(SETTING_LABELS.clearing_days!, /Old setting.*no longer used/);
  assert.equal(EXTRA_EVENT_WORDS['payouts.export'], 'Exported the old withdrawals list');
});

test('no label names RazorpayX', () => {
  const all = [...Object.values(V2_AUDIT_AREAS), ...Object.values(SETTING_LABELS), ...Object.values(EXTRA_EVENT_WORDS)];
  for (const l of all) assert.doesNotMatch(l, /razorpayx/i);
});

test('worker payout actions have plain labels', () => {
  const p = (action: string) => auditSentence(row({ action, table: 'worker_payouts' }), EVENTS);
  assert.equal(p('money.payout_sent'), 'Marked a worker payout as sent');
  assert.equal(p('money.payout_failed'), 'Marked a worker payout as failed');
  assert.equal(p('money.payout_queue_view'), 'Opened the payouts list');
  assert.equal(auditSentence(row({ action: 'people.view_contact', table: 'event' }), EVENTS), 'Opened a person page with phone and email showing');
});
