/* eslint-disable @typescript-eslint/no-explicit-any -- test harness reading loose JSON from the API and database */
/**
 * Supabase helpers for the v2 harness (STAGING only, see env.ts).
 *
 * Sign-in never types a password: a session is minted on the server
 * (auth.admin.generateLink magiclink -> verifyOtp with the token hash) and then
 *   - for the admin: written as @supabase/ssr auth cookies into the Playwright context;
 *   - for a customer: written to localStorage (the web app keeps it there) and used as a
 *     Bearer token for the user app's API Edge Function.
 * generateLink does not send any email.
 */
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { anonKey, serviceKey, supabaseUrl, STAGING_REF, CUSTOMER_URL } from './env';

let svc: SupabaseClient | null = null;
/** Service-role client: setup, checks and clean-up only. */
export function service(): SupabaseClient {
  svc ??= createClient(supabaseUrl(), serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  return svc;
}

export type StaffRole = 'admin' | 'finance' | 'support' | 'sales' | 'viewer';

/** The five test staff sign-ins (staging only). Ids sit in the fake-seed range so "Hide test data" drops them. */
export const STAFF: Record<StaffRole, { id: string; email: string; name: string }> = {
  admin: { id: 'fa4e0001-0000-4000-8000-00000000a001', email: 'test-admin@taskdrop.test', name: 'Test Admin (e2e)' },
  finance: { id: 'fa4e0001-0000-4000-8000-00000000a002', email: 'test-finance@taskdrop.test', name: 'Test Finance (e2e)' },
  support: { id: 'fa4e0001-0000-4000-8000-00000000a003', email: 'test-support@taskdrop.test', name: 'Test Support (e2e)' },
  sales: { id: 'fa4e0001-0000-4000-8000-00000000a004', email: 'test-sales@taskdrop.test', name: 'Test Sales (e2e)' },
  viewer: { id: 'fa4e0001-0000-4000-8000-00000000a005', email: 'test-viewer@taskdrop.test', name: 'Test Viewer (e2e)' },
};
export const ROLES = Object.keys(STAFF) as StaffRole[];

/** Fake seed customers used by the specs (fake city seed, phones 98880...). */
export const SEED = (n: number) => `fa4e0001-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** Creates the five staff sign-ins if missing, with the admin role and the right admin_staff row. Idempotent. */
export async function ensureStaff(): Promise<void> {
  const db = service();
  for (const role of ROLES) {
    const s = STAFF[role];
    const { data: got } = await db.auth.admin.getUserById(s.id);
    if (!got?.user) {
      const { error } = await db.auth.admin.createUser({
        id: s.id,
        email: s.email,
        email_confirm: true,
        user_metadata: { display_name: s.name, e2e: true },
      } as Parameters<typeof db.auth.admin.createUser>[0] & { id: string });
      if (error && !/already/i.test(error.message)) throw new Error(`create ${role}: ${error.message}`);
    }
    await db.from('profiles').upsert({ id: s.id, display_name: s.name }, { onConflict: 'id' });
    const r1 = await db.from('user_roles').upsert({ user_id: s.id, role: 'admin' }, { onConflict: 'user_id,role', ignoreDuplicates: true });
    if (r1.error) throw new Error(`user_roles ${role}: ${r1.error.message}`);
    const r2 = await db.from('admin_staff').upsert({ user_id: s.id, staff_role: role, notify: false }, { onConflict: 'user_id' });
    if (r2.error) throw new Error(`admin_staff ${role}: ${r2.error.message}`);
  }
}

/** A fresh session for an existing user, minted server-side. */
export async function mintSession(email: string): Promise<Session> {
  const db = service();
  const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email });
  if (error || !data?.properties?.hashed_token) throw new Error(`generateLink: ${error?.message ?? 'no token'}`);
  const anon = createClient(supabaseUrl(), anonKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  const v = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: data.properties.hashed_token });
  if (v.error || !v.data.session) throw new Error(`verifyOtp: ${v.error?.message ?? 'no session'}`);
  return v.data.session;
}

export async function emailOf(userId: string): Promise<string> {
  const { data, error } = await service().auth.admin.getUserById(userId);
  if (error || !data.user?.email) throw new Error(`no email for ${userId}`);
  return data.user.email;
}

/** The @supabase/ssr auth cookies for a session, in Playwright's cookie shape. */
export async function ssrCookies(session: Session, host = 'localhost') {
  const jar: { name: string; value: string }[] = [];
  const client = createServerClient(supabaseUrl(), anonKey(), {
    cookies: {
      getAll: () => jar,
      setAll: (list) => {
        for (const c of list) {
          const i = jar.findIndex((j) => j.name === c.name);
          if (i >= 0) jar.splice(i, 1);
          if (c.value) jar.push({ name: c.name, value: c.value });
        }
      },
    },
  });
  const { error } = await client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  if (error) throw new Error(`setSession: ${error.message}`);
  return jar.map((c) => ({ name: c.name, value: c.value, domain: host, path: '/', httpOnly: true, secure: false, sameSite: 'Lax' as const }));
}

/** localStorage entry the customer web app reads its session from. */
export const CUSTOMER_STORAGE_KEY = `sb-${STAGING_REF}-auth-token`;

export type ApiResult<T = unknown> = { status: number; ok: boolean; data: T; error?: { message?: string; code?: string } };

/**
 * Calls the user app's API Edge Function as a customer: POST /functions/v1/api/<group>/<op> {args}.
 * The function answers { ok, data } or { ok: false, error }. A gateway blip (502/503) is retried.
 */
export async function api<T = any>(session: Session | string, groupOp: string, args: Record<string, unknown> = {}, platform = 'web', version = '1.1.0'): Promise<ApiResult<T>> {
  const token = typeof session === 'string' ? session : session.access_token;
  let last: ApiResult<T> = { status: 0, ok: false, data: undefined as T, error: { message: 'no reply' } };
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, attempt * 2000));
    const res = await fetch(`${supabaseUrl()}/functions/v1/api/${groupOp}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: anonKey(),
        'content-type': 'application/json',
        'x-taskdrop-platform': platform,
        'x-taskdrop-app-version': version,
        origin: CUSTOMER_URL,
      },
      body: JSON.stringify({ op: groupOp.split('/')[1], args }),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; data?: T; error?: { message?: string; code?: string } } | null;
    last = { status: res.status, ok: body?.ok === true, data: body?.data as T, error: body?.error ?? (body ? undefined : { message: `HTTP ${res.status}` }) };
    if (body && 'ok' in body) return last;
    if (res.status !== 502 && res.status !== 503) break;
  }
  return last;
}

/** Same as api() but throws with the server's message when it refuses. */
export async function must<T = any>(session: Session | string, groupOp: string, args: Record<string, unknown> = {}): Promise<T> {
  const r = await api<T>(session, groupOp, args);
  if (!r.ok) throw new Error(`${groupOp}: ${r.error?.code ?? r.status} ${r.error?.message ?? ''}`);
  return r.data;
}

/** The `money` Edge Function (Plan B checkout / sync / settle), simulated provider only. */
export async function moneyFn(session: Session, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch(`${supabaseUrl()}/functions/v1/money`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, apikey: anonKey(), 'content-type': 'application/json', 'x-taskdrop-platform': 'web', 'x-taskdrop-app-version': '1.1.0' },
    body: JSON.stringify(body),
  });
  return ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
}

/** Any other Edge Function (e.g. `razorpay`) as a signed-in person: the HTTP status and the JSON body. */
export async function supabaseFn(session: Session, name: string, body: Record<string, unknown>): Promise<{ status: number; body: any }> {
  const res = await fetch(`${supabaseUrl()}/functions/v1/${name}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, apikey: anonKey(), 'content-type': 'application/json', 'x-taskdrop-platform': 'web', 'x-taskdrop-app-version': '1.1.0', origin: CUSTOMER_URL },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

/** Customer sessions are cached per user for the run (each is good for an hour). */
const customerSessions = new Map<string, Session>();
export async function customer(userId: string): Promise<Session> {
  const hit = customerSessions.get(userId);
  if (hit && (hit.expires_at ?? 0) * 1000 > Date.now() + 120_000) return hit;
  const s = await mintSession(await emailOf(userId));
  customerSessions.set(userId, s);
  return s;
}

/** Poll until fn returns a truthy value (default 60 s). */
export async function until<T>(fn: () => Promise<T | null | undefined | false>, ms = 60_000, step = 2_000): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, step));
  }
  throw new Error(`timed out${last ? `: ${String(last)}` : ''}`);
}

/** Clean-up: closes an [e2e] test job this harness posted (only titles starting "[e2e]"). */
export async function dropTask(taskId: string): Promise<void> {
  await service().from('tasks').update({ status: 'CANCELLED' }).eq('id', taskId).ilike('title', '[e2e]%').in('status', ['OPEN']);
}
