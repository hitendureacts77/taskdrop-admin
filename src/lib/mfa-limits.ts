/**
 * Limits on the authenticator code check (/api/auth/mfa, task 2.25 finding F1).
 *
 * Ten tries a minute on their own let someone holding a stolen password guess about 14,400 codes a
 * day, so a 6-digit code fell within weeks. On top of that minute limit:
 *   - at most MFA_VERIFY_PER_HOUR code checks an hour per staff member;
 *   - after MFA_WRONG_CODES_PER_HOUR wrong codes in an hour the next wrong code signs the account out
 *     everywhere, so the password is needed again (password-auth throttles that per username).
 *
 * `hit` is withinRate (one hit counted, true while under the limit); it comes in as a parameter so
 * this can be tested without the database. The counter keeps rows for an hour, so no window here is
 * longer than an hour.
 */
export const MFA_VERIFY_PER_HOUR = 12;
export const MFA_WRONG_CODES_PER_HOUR = 5;

export type RateHit = (bucket: string, limit: number, windowSeconds: number) => Promise<boolean>;

/** May this staff member check another code now? Counts one check. */
export function mayCheckCode(hit: RateHit): Promise<boolean> {
  return hit('admin-mfa-verify-hour', MFA_VERIFY_PER_HOUR, 3600);
}

/** After a wrong code: true when this one is past the hourly allowance and the session must end. */
export async function wrongCodeEndsSession(hit: RateHit): Promise<boolean> {
  return !(await hit('admin-mfa-wrong-hour', MFA_WRONG_CODES_PER_HOUR, 3600));
}
