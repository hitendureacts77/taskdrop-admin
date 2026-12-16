import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/auth';
import { clientAddress } from '@/lib/rate-key';
import { TOO_FAST, withinRate } from '@/lib/rate-limit';
import { securityEvent } from '@/lib/security-event';
import { createClient } from '@/lib/supabase/server';
import { createClient as createServiceClient } from '@/lib/supabase/service';
import { endPanelSession } from '@/lib/sign-out';
import { holdMs, signInGate, type GateDb } from '@/lib/signin-gate';

export const dynamic = 'force-dynamic';

/**
 * Username + password sign-in for the admin.
 *
 * The app's password-auth function owns the check: it resolves the @username
 * to the account server-side, signs in exactly as the app would, and throttles
 * failures per username and per IP. This route adds three rules of its own:
 *   - A name that is not on the staff is answered here and never reaches that
 *     function, where it would count against this server's address, the one
 *     every staff sign-in comes from (2.25 F6, lib/signin-gate.ts).
 *   - The session tokens never reach the page's scripts. setSession() below
 *     turns them into the panel's login cookies, which the server client
 *     writes HttpOnly, Secure in production, SameSite=Lax and for at most
 *     12 hours (lib/supabase/cookie-options.ts, H37). Before H37 these were
 *     the library defaults (readable by scripts, 400 days).
 *   - After sign-in the account must be an allowed admin (role + allowlist);
 *     otherwise the session is thrown away straight away, with the same message
 *     as a wrong password so the panel does not reveal who is an admin.
 *
 * A password is a single factor; money actions additionally require a verified
 * authenticator code (see /security).
 */

const FN = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''}/functions/v1/password-auth`;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
const WRONG = 'That username and password do not match';

// One sentence each, whether the name is on the staff or not: the wording must not tell them apart.
const LOCKED = 'Too many attempts. Try again later, or sign in with Google.';
const BUSY = 'Sign-in is busy. Try again in a minute.';
/** Every refused name and password takes at least this long, so a quick no does not give a non-staff name away. */
const REFUSAL_FLOOR_MS = 1500;

const gateDb: GateDb = {
  async isStaff(username) {
    const db = createServiceClient();
    const person = await db.from('profiles').select('id').eq('username', username).maybeSingle();
    if (person.error) throw new Error('profile read failed');
    if (!person.data) return false;
    const role = await db.from('user_roles').select('role').eq('user_id', person.data.id).eq('role', 'admin').maybeSingle();
    if (role.error) throw new Error('role read failed');
    return role.data !== null;
  },
  async waitMinutes(username) {
    const { data, error } = await createServiceClient().rpc('password_sign_in_gate', { p_username: username, p_ip: null as unknown as string });
    if (error) throw new Error('sign-in gate read failed');
    return typeof data === 'number' && data > 0 ? data : null;
  },
  async recordWrong(username) {
    const { error } = await createServiceClient().rpc('record_password_attempt', { p_username: username, p_ip: null as unknown as string, p_ok: false });
    if (error) throw new Error('attempt not recorded');
  },
};

const fail = (message: string, status: number) => NextResponse.json({ ok: false, message }, { status });

/** A refused sign-in, reported to Sentry by reason code only: never the username or password (B127). */
const refused = (reason: string, message: string, status: number) => {
  securityEvent('admin_password_signin_failed', { reason, status });
  return fail(message, status);
};

export async function POST(req: Request) {
  // Ten tries a minute from one network address. The app's password-auth function limits per username
  // too, but from there every admin sign-in comes from this server's address (task 2.13 part A).
  if (!(await withinRate(clientAddress(req.headers), 'admin-signin', 10))) return refused('rate_limited', TOO_FAST, 429);

  let body: { username?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return fail('Expected a JSON body', 400);
  }

  const username = String(body.username ?? '').trim().replace(/^@/, '').toLowerCase();
  const password = String(body.password ?? '');
  if (!/^[a-z0-9_]{3,20}$/.test(username) || password.length < 1 || password.length > 200) {
    return refused('bad_input', WRONG, 400);
  }

  const startedAt = Date.now();
  const refusedSlowly = async (reason: string, message: string, status: number) => {
    await new Promise((done) => setTimeout(done, holdMs(startedAt, Date.now(), REFUSAL_FLOOR_MS)));
    return refused(reason, message, status);
  };
  const gate = await signInGate(username, gateDb);
  if (gate === 'locked') return refusedSlowly('locked', LOCKED, 429);
  if (gate === 'busy') return refusedSlowly('gate_unavailable', BUSY, 503);
  if (gate === 'wrong') return refusedSlowly('not_staff', WRONG, 401);

  const res = await fetch(FN, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
    cache: 'no-store',
  });
  const out = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
  };

  if (res.status === 429) return refusedSlowly('locked', LOCKED, 429);
  if (res.status === 503) return refusedSlowly('gate_unavailable', BUSY, 503);
  if (!res.ok || !out.access_token || !out.refresh_token) return refusedSlowly('wrong_password', WRONG, 401);

  const supabase = await createClient();
  const { error } = await supabase.auth.setSession({
    access_token: out.access_token,
    refresh_token: out.refresh_token,
  });
  if (error) return refused(/banned/i.test(error.message) ? 'suspended' : 'session_error', /banned/i.test(error.message) ? 'This account is suspended.' : WRONG, 401);

  const check = await checkAdmin();
  if (check.status !== 'ok') {
    await endPanelSession('local');
    return refused(check.status === 'forbidden' ? 'not_admin' : 'no_session', WRONG, 401);
  }
  return NextResponse.json({ ok: true });
}
