/**
 * Who a password try at the panel's door is for, asked before it is passed to the app's password-auth function
 * (2.25 finding F6).
 *
 * password-auth locks a username after 8 wrong tries and an address after 40 (200 in a day). Every try made here reaches
 * it from this server's own address, so wrong tries on made-up names used to fill that one shared address count, and
 * then no staff member could sign in with a password. So a name that is not on the staff is answered here: it keeps the
 * same per-name lock (the same two database functions), but no address is written down, and password-auth never hears
 * of it. A staff name still goes through, and its own lock stops it after 8 wrong tries.
 *
 * The caller must give 'wrong' and 'locked' the same words and the same least time as a staff name gets, so the
 * door does not tell anyone who is on the staff.
 */

export type GateDb = {
  /** Whether this username belongs to someone with the admin role. Throws when the read fails. */
  isStaff(username: string): Promise<boolean>;
  /** password_sign_in_gate with no address: the minutes to wait, or null. Throws when it cannot be read. */
  waitMinutes(username: string): Promise<number | null>;
  /** record_password_attempt with no address: one wrong try on this name. */
  recordWrong(username: string): Promise<void>;
};

/** 'forward': hand it to password-auth. The rest are answered here, as password-auth would have. */
export type GateAnswer = 'forward' | 'wrong' | 'locked' | 'busy';

export async function signInGate(username: string, db: GateDb): Promise<GateAnswer> {
  let staff: boolean;
  try {
    staff = await db.isStaff(username);
  } catch {
    // Not knowing must not lock the staff out: password-auth and checkAdmin() still decide.
    return 'forward';
  }
  if (staff) return 'forward';
  try {
    if ((await db.waitMinutes(username)) !== null) return 'locked';
    await db.recordWrong(username);
    return 'wrong';
  } catch {
    return 'busy';
  }
}

/** How long to hold a refusal so that every refusal takes at least `floorMs` from `startedAt`. */
export function holdMs(startedAt: number, now: number, floorMs: number): number {
  return Math.max(0, Math.min(floorMs, floorMs - (now - startedAt)));
}
