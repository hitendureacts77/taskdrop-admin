import 'server-only';
import { createClient as createSessionClient } from '../supabase/server';
import type { TaskAlerts } from '../task-alerts-types';
import { parseTaskAlerts } from '../task-alerts-types';

const NOT_THERE = /does not exist|could not find the (function|table)|schema cache|PGRST20[24]|42883|42P01/i;

export type TaskAlertsRead = { alerts: TaskAlerts | null; setup: boolean; error: string | null };

/** The task alerts switch and numbers (admin_task_alerts). `setup` is true when the database function is not there yet. */
export async function getTaskAlerts(): Promise<TaskAlertsRead> {
  try {
    const supabase = await createSessionClient();
    const call = supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;
    const { data, error } = await call.call(supabase, 'admin_task_alerts', {});
    if (error) {
      const setup = NOT_THERE.test(`${error.code ?? ''} ${error.message}`);
      return { alerts: null, setup, error: setup ? null : error.message };
    }
    const alerts = parseTaskAlerts(data);
    return alerts ? { alerts, setup: false, error: null } : { alerts: null, setup: true, error: null };
  } catch (e) {
    return { alerts: null, setup: false, error: e instanceof Error ? e.message : 'Could not read task alerts.' };
  }
}
