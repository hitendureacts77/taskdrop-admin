import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  copyrightNeed,
  copyrightRestoreNeed,
  describeSla,
  disputeNeed,
  flagNeed,
  helpNeed,
  istToday,
  lateHeadline,
  needsFilterHref,
  needsSummary,
  parseNeedsFilter,
  payoutNeed,
  rankNeeds,
  refundNeed,
  slaOf,
  visibleNeeds,
  waitingFor,
  type NeedsItem,
} from './needs-you.ts';

const NOW = Date.parse('2026-10-13T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const item = (kind: NeedsItem['kind'], hours: number, id = kind + hours): NeedsItem => ({
  id,
  kind,
  title: id,
  sub: '',
  since: hoursAgo(hours),
  href: '/x',
  area: 'money',
});

test('a refund has 24 hours; a dispute has 48', () => {
  assert.equal(slaOf(item('refund', 1), NOW).state, 'ok');
  assert.equal(slaOf(item('dispute', 30), NOW).state, 'ok');
  assert.equal(slaOf(item('refund', 25), NOW).state, 'late');
  assert.equal(slaOf(item('dispute', 49), NOW).state, 'late');
});

test('the last quarter of the window is "soon"', () => {
  assert.equal(slaOf(item('refund', 17), NOW).state, 'ok'); // 7 h left of 24
  assert.equal(slaOf(item('refund', 18), NOW).state, 'soon'); // exactly 6 h left
  assert.equal(slaOf(item('refund', 23.9), NOW).state, 'soon');
  assert.equal(slaOf(item('dispute', 36), NOW).state, 'soon'); // 12 h left of 48
  assert.equal(slaOf(item('dispute', 35), NOW).state, 'ok');
});

test('exactly at the deadline is not yet late; a second after is', () => {
  const atDue = { kind: 'help' as const, since: hoursAgo(24) };
  assert.equal(slaOf(atDue, NOW).state, 'soon');
  assert.equal(slaOf(atDue, NOW + 1000).state, 'late');
});

test('a missing or unreadable date counts as just now, never as overdue', () => {
  assert.equal(slaOf({ kind: 'refund', since: '' }, NOW).state, 'ok');
  assert.equal(slaOf({ kind: 'refund', since: 'not a date' }, NOW).state, 'ok');
});

test('ranking: most overdue first, then about to be, then the oldest of the rest', () => {
  const ranked = rankNeeds(
    [item('help', 2, 'fresh help'), item('refund', 30, 'very late refund'), item('dispute', 40, 'dispute 8h left'), item('help', 25, 'late help'), item('refund', 20, 'refund soon')],
    NOW,
  );
  assert.deepEqual(
    ranked.map((r) => r.id),
    ['very late refund', 'late help', 'refund soon', 'dispute 8h left', 'fresh help'],
  );
});

test('a late dispute does not jump a later refund just because its window is longer', () => {
  // dispute: 50 h old, 2 h late. refund: 30 h old, 6 h late. The refund is more overdue.
  const ranked = rankNeeds([item('dispute', 50, 'dispute'), item('refund', 30, 'refund')], NOW);
  assert.deepEqual(ranked.map((r) => r.id), ['refund', 'dispute']);
});

test('ties are broken by age, then id, so the order never flickers', () => {
  const a = item('help', 5, 'b');
  const b = item('help', 5, 'a');
  assert.deepEqual(rankNeeds([a, b], NOW).map((r) => r.id), ['a', 'b']);
  assert.deepEqual(rankNeeds([b, a], NOW).map((r) => r.id), ['a', 'b']);
});

test('the summary counts late and soon', () => {
  const s = needsSummary(rankNeeds([item('refund', 30), item('refund', 20), item('refund', 1), item('help', 26)], NOW));
  assert.deepEqual(s, { total: 4, late: 2, soon: 1 });
});

test('deadlines read in plain words', () => {
  assert.equal(describeSla(slaOf(item('refund', 19), NOW)), '5 h left');
  assert.equal(describeSla(slaOf(item('refund', 26), NOW)), '2 h late');
  assert.equal(describeSla(slaOf(item('refund', 23.5), NOW)), '30 min left');
  assert.equal(describeSla(slaOf(item('refund', 100), NOW)), '3 days late');
  assert.equal(describeSla(slaOf(item('refund', 24.001), NOW)), 'just overdue');
});

test('waiting time reads in plain words', () => {
  assert.equal(waitingFor(hoursAgo(0), NOW), 'just now');
  assert.equal(waitingFor(hoursAgo(0.5), NOW), '30 min');
  assert.equal(waitingFor(hoursAgo(5), NOW), '5 h');
  assert.equal(waitingFor(hoursAgo(96), NOW), '4 days');
  // A clock a little ahead of the server never shows a negative wait.
  assert.equal(waitingFor(new Date(NOW + 60_000).toISOString(), NOW), 'just now');
});

test('the sentences name the person and the rupees, and link to where to act', () => {
  const r = refundNeed({ taskId: 't1', poster: 'Ravi', dueMinor: 45000, title: 'Fix tap', since: null }, new Date(NOW).toISOString());
  assert.equal(r.title, 'Send ₹450.00 back to Ravi');
  assert.equal(r.since, new Date(NOW).toISOString());

  const d = disputeNeed({ taskId: 't2', title: 'Paint', poster: 'Asha', worker: 'Dev', frozenMinor: 80000, since: hoursAgo(3) });
  assert.equal(d.sub, 'Asha and Dev · ₹800.00 frozen');
  assert.equal(d.href, '/tasks/t2');
  assert.match(disputeNeed({ taskId: 't3', title: 'x', poster: 'A', worker: null, frozenMinor: 0, since: hoursAgo(1) }).sub, /nothing frozen/);

  const h = helpNeed({ id: 'h1', user: 'Kiran', subject: 'Payment missing', since: hoursAgo(1) });
  assert.equal(h.title, 'Reply to Kiran');
  assert.equal(h.area, 'people');

  const c = copyrightNeed({ id: 'c1', complainant: 'Acme Photos', work: 'Sunset', since: hoursAgo(1) });
  assert.equal(c.sub, 'Acme Photos · about “Sunset”');
});

test('missing names never read as "undefined" or "null"', () => {
  const all = [
    refundNeed({ taskId: '2', poster: null, dueMinor: 100, title: '', since: null }, new Date(NOW).toISOString()),
    disputeNeed({ taskId: '3', title: '', poster: null, worker: null, frozenMinor: 0, since: hoursAgo(1) }),
    helpNeed({ id: '4', user: null, subject: '', since: hoursAgo(1) }),
    copyrightNeed({ id: '5', complainant: null, work: null, since: hoursAgo(1) }),
  ];
  for (const n of all) assert.doesNotMatch(`${n.title} ${n.sub}`, /undefined|null|NaN/, n.kind);
});

// ---------------------------------------------------------- admin v2 list --


test('parseNeedsFilter: design names, code names, junk', () => {
  // The old withdrawal address no longer has a list of its own: it shows everything.
  assert.equal(parseNeedsFilter('withdrawal'), 'all');
  assert.equal(parseNeedsFilter('refund'), 'refund');
  assert.equal(parseNeedsFilter('Dispute'), 'dispute');
  assert.equal(parseNeedsFilter(['help', 'refund']), 'help');
  assert.equal(parseNeedsFilter(undefined), 'all');
  assert.equal(parseNeedsFilter('constructor'), 'all');
  assert.equal(parseNeedsFilter('nope'), 'all');
});

test('needsFilterHref round-trips through parseNeedsFilter', () => {
  for (const f of ['all', 'refund', 'dispute', 'help', 'copyright'] as const) {
    const q = new URL(needsFilterHref(f), 'http://x').searchParams.get('kind') ?? undefined;
    assert.equal(parseNeedsFilter(q), f);
  }
  assert.equal(needsFilterHref('refund'), '/needs-you?kind=refund');
});

test('visibleNeeds hides test rows before counting and filtering', () => {
  const items: NeedsItem[] = [
    { ...item('refund', 30, 'p1'), test: true },
    item('refund', 2, 'p2'),
    item('dispute', 50, 'd1'),
    { ...item('help', 1, 'h1'), test: true },
  ];
  const shown = visibleNeeds(items, { hideTest: true, filter: 'all' });
  assert.equal(shown.rows.length, 2);
  assert.equal(shown.hidden, 2);
  assert.equal(shown.counts.refund, 1);
  assert.equal(shown.counts.help, 0);
  const pay = visibleNeeds(items, { hideTest: false, filter: 'refund' });
  assert.deepEqual(pay.rows.map((r) => r.id), ['p1', 'p2']);
  assert.equal(pay.hidden, 0);
  assert.equal(pay.all.length, 4);
});

test('the dashboard headline counts late items, else says when the next promise is due', () => {
  assert.deepEqual(lateHeadline([]), { late: 0, line: 'Nothing late. Nothing is waiting.' });
  // A help request has 24 hours: 21 waited, 3 left. The dispute has more time.
  assert.deepEqual(lateHeadline(rankNeeds([item('dispute', 1), item('help', 21)], NOW)), { late: 0, line: 'Nothing late. Next promise due in 3 h.' });
  assert.deepEqual(lateHeadline(rankNeeds([item('help', 30)], NOW)), { late: 1, line: 'item is past the promised time.' });
  assert.deepEqual(lateHeadline(rankNeeds([item('help', 30), item('refund', 26), item('dispute', 1)], NOW)), { late: 2, line: 'items are past the promised time, 1 more waiting.' });
  assert.equal(lateHeadline(rankNeeds([item('help', 24)], NOW)).line, 'Nothing late. The next promise is due now.');
});

test('worker payouts: due and failed read plainly, link to the right tab, count as money (plan 1.41)', () => {
  const due = payoutNeed({ id: 'p1', worker: 'Ravi', amountMinor: 147000, title: 'Fix the tap', status: 'due', since: '2026-12-09T00:00:00Z' });
  assert.equal(due.kind, 'payout');
  assert.equal(due.area, 'money');
  assert.equal(due.href, '/payouts');
  assert.match(due.title, /^Send ₹1,470(.00)? to Ravi$/);
  const failed = payoutNeed({ id: 'p2', worker: null, amountMinor: 50000, title: null, status: 'failed', since: '2026-12-09T00:00:00Z' });
  assert.equal(failed.href, '/payouts?tab=failed');
  assert.match(failed.title, /again$/);
  assert.match(failed.sub, /failed/);
  assert.equal(parseNeedsFilter('payout'), 'payout');
  assert.equal(parseNeedsFilter('payouts'), 'payout');
  assert.equal(needsFilterHref('payout'), '/needs-you?kind=payout');
});

test('flagged content: an open report reads plainly, links to the queue, is a people item (plan 1.41 P9)', () => {
  const f = flagNeed({ id: 'r1', targetType: 'message', reason: '  Rude words  ', since: '2026-12-09T05:00:00Z' });
  assert.equal(f.kind, 'flag');
  assert.equal(f.title, 'Look at a report of a chat message');
  assert.equal(f.sub, 'Reason: Rude words');
  assert.equal(f.href, '/reports-queue');
  assert.equal(f.area, 'people');
  assert.equal(flagNeed({ id: 'r2', targetType: 'odd', reason: null, since: '2026-12-09T05:00:00Z' }).title, 'Look at a report of something');
  assert.equal(flagNeed({ id: 'r2', targetType: 'task', reason: ' ', since: '2026-12-09T05:00:00Z' }).sub, 'Reason: no reason given');
  assert.equal(parseNeedsFilter('flags'), 'flag');
  assert.equal(parseNeedsFilter('flag'), 'flag');
});

test('copyright restore: due from the start of restore_from in India, never clashes with the notice id (plan 1.41 P8)', () => {
  const r = copyrightRestoreNeed({ id: 'n1', work: 'My photo', restoreFrom: '2026-12-09' });
  assert.equal(r.kind, 'copyright');
  assert.equal(r.id, 'restore:n1');
  assert.notEqual(r.id, copyrightNeed({ id: 'n1', complainant: null, work: null, since: '2026-12-01T00:00:00Z' }).id);
  assert.equal(Date.parse(r.since), Date.parse('2026-12-08T18:30:00Z'));
  assert.match(r.sub, /“My photo”/);
  assert.equal(r.href, '/copyright');
  // 18:30 UTC is midnight in India.
  assert.equal(istToday(Date.parse('2026-12-08T18:29:59Z')), '2026-12-08');
  assert.equal(istToday(Date.parse('2026-12-08T18:30:00Z')), '2026-12-09');
});
