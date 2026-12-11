import { createClient } from '../supabase/server';

/**
 * Every CRM write. Each one re-checks that the caller is an admin, then calls a
 * database function that checks again; nothing writes to a CRM table directly.
 */

function friendly(message: string): string {
  if (/admins only/i.test(message)) return 'Only admins can do this. Sign in again with an admin account.';
  return message.replace(/^(error:\s*)/i, '');
}

export async function call(fn: string, args: Record<string, unknown>): Promise<{ error: string | null; data: unknown }> {
  const supabase = await createClient();
  // The CRM functions are newer than the generated types.
  const { data, error } = await (supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>)(fn, args);
  return { error: error ? friendly(error.message) : null, data };
}

/** Writes one audit line for a change that has no database audit trigger (S7-1). True when it was recorded. */
export async function audit(action: string, target: string, detail: string): Promise<boolean> {
  const r = await call('admin_log_event', { p_action: action, p_target: target, p_detail: detail.slice(0, 480) });
  return !r.error;
}

export const NOT_LOGGED = ' The change is saved, but writing it to the audit log failed.';

export const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
