import 'server-only';
import { createClient as createSessionClient } from '../supabase/server';
import type { AiUsage } from '../ai-helper-types';
import { parseAiUsage } from '../ai-helper-types';

const NOT_THERE = /does not exist|could not find the (function|table)|schema cache|PGRST20[24]|42883|42P01/i;

export type AiUsageRead = { usage: AiUsage | null; setup: boolean; error: string | null };

/** The AI helper's switch, limits and today's use (admin_ai_usage). `setup` is true when the database function is not there yet. */
export async function getAiUsage(): Promise<AiUsageRead> {
  try {
    const supabase = await createSessionClient();
    const call = supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;
    const { data, error } = await call.call(supabase, 'admin_ai_usage', {});
    if (error) {
      const setup = NOT_THERE.test(`${error.code ?? ''} ${error.message}`);
      return { usage: null, setup, error: setup ? null : error.message };
    }
    const usage = parseAiUsage(data);
    return usage ? { usage, setup: false, error: null } : { usage: null, setup: true, error: null };
  } catch (e) {
    return { usage: null, setup: false, error: e instanceof Error ? e.message : 'Could not read the AI helper.' };
  }
}
