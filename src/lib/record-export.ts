import 'server-only';
import { createClient } from './supabase/server';

/**
 * Writes "who downloaded which list" to the audit log. An export route calls this before it reads any row and stops
 * when it is false: an unrecorded download is worse than a failed one. Filter values never go in `detail`.
 */
export async function recordExport(action: string, target: string, detail: string): Promise<boolean> {
  const supabase = await createClient();
  // `as never`: the generated types predate migration 076.
  const { error } = await supabase.rpc('admin_log_event' as never, { p_action: action, p_target: target, p_detail: detail.slice(0, 480) } as never);
  return !error;
}

export const NOT_RECORDED = 'Could not record this export, so it was not produced';
