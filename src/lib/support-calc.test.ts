import test from 'node:test';
import assert from 'node:assert/strict';
import { averageRating, firstResponseHours, median, parseSearch, sortTickets, ticketNo, waitingSince, waitTone, waitWords } from './support-calc.ts';

test('wait colour: green under 4 h, amber 4 to 24 h, red over 24 h', () => {
  assert.equal(waitTone(0.5), 'ok');
  assert.equal(waitTone(3.99), 'ok');
  assert.equal(waitTone(4), 'wait');
  assert.equal(waitTone(24), 'wait');
  assert.equal(waitTone(24.01), 'bad');
});

test('waiting since: last user message with no staff reply after it', () => {
  assert.equal(waitingSince([]), null);
  assert.equal(waitingSince([{ fromStaff: false, createdAt: '2026-12-01T10:00:00Z' }]), '2026-12-01T10:00:00Z');
  assert.equal(
    waitingSince([
      { fromStaff: false, createdAt: '2026-12-01T10:00:00Z' },
      { fromStaff: true, createdAt: '2026-12-01T11:00:00Z' },
    ]),
    null,
  );
  assert.equal(
    waitingSince([
      { fromStaff: false, createdAt: '2026-12-01T10:00:00Z' },
      { fromStaff: true, createdAt: '2026-12-01T11:00:00Z' },
      { fromStaff: false, createdAt: '2026-12-01T12:00:00Z' },
    ]),
    '2026-12-01T12:00:00Z',
  );
});

test('sort: urgent first, then longest waiting, then the rest newest first', () => {
  const rows = [
    { id: 'a', priority: 'normal', waitingSince: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z' },
    { id: 'b', priority: 'urgent', waitingSince: '2026-12-01T12:00:00Z', updatedAt: '2026-12-01T12:00:00Z' },
    { id: 'c', priority: 'normal', waitingSince: '2026-12-01T06:00:00Z', updatedAt: '2026-12-01T06:00:00Z' },
    { id: 'd', priority: 'normal', waitingSince: null, updatedAt: '2026-12-01T13:00:00Z' },
    { id: 'e', priority: 'high', waitingSince: '2026-12-01T09:00:00Z', updatedAt: '2026-12-01T09:00:00Z' },
  ];
  assert.deepEqual(sortTickets(rows).map((r) => r.id), ['b', 'e', 'c', 'a', 'd']);
});

test('metrics maths', () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.deepEqual(firstResponseHours([{ createdAt: '2026-12-01T00:00:00Z', firstResponseAt: '2026-12-01T02:00:00Z' }, { createdAt: 'x', firstResponseAt: null }]), [2]);
  assert.equal(averageRating([5, 4, null, undefined]), 4.5);
  assert.equal(averageRating([]), null);
});

test('words and search', () => {
  assert.equal(ticketNo(1042), '#1042');
  assert.equal(ticketNo(null), '');
  assert.equal(waitWords(0.2), '12 min');
  assert.equal(waitWords(5.5), '5 h');
  assert.equal(waitWords(52), '2 d 4 h');
  assert.deepEqual(parseSearch(' #1042 '), { number: 1042, words: '' });
  assert.deepEqual(parseSearch('1042'), { number: 1042, words: '' });
  assert.deepEqual(parseSearch('refund (late)'), { number: null, words: 'refund  late' });
});
