import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MFA_VERIFY_PER_HOUR, MFA_WRONG_CODES_PER_HOUR, mayCheckCode, wrongCodeEndsSession, type RateHit } from './mfa-limits.ts';

/** A stand-in for withinRate: counts hits per bucket, true while at or under the limit. */
function counter(): RateHit {
  const hits = new Map<string, number>();
  return async (bucket, limit) => {
    const n = (hits.get(bucket) ?? 0) + 1;
    hits.set(bucket, n);
    return n <= limit;
  };
}

test('code checks stop after the hourly allowance (2.25 F1)', async () => {
  const hit = counter();
  for (let i = 0; i < MFA_VERIFY_PER_HOUR; i++) assert.equal(await mayCheckCode(hit), true, `check ${i + 1}`);
  assert.equal(await mayCheckCode(hit), false);
});

test('a run of wrong codes ends the session', async () => {
  const hit = counter();
  for (let i = 0; i < MFA_WRONG_CODES_PER_HOUR; i++) assert.equal(await wrongCodeEndsSession(hit), false, `wrong code ${i + 1}`);
  assert.equal(await wrongCodeEndsSession(hit), true);
});

test('the limits keep a stolen password far from guessing a code', () => {
  // A day of checks at the hourly cap, each matching at most 3 codes (one step of clock skew either way).
  const perDay = MFA_VERIFY_PER_HOUR * 24 * 3;
  assert.ok(perDay / 1_000_000 < 0.001, `${perDay} codes a day`);
  assert.ok(MFA_WRONG_CODES_PER_HOUR <= 5);
});
