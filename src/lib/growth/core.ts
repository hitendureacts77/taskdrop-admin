import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '../supabase/server';

/**
 * Reads for the moderation queue, follow-ups, pipeline, team performance,
 * reports and the money check (migrations 093 to 096 in the app repo). Callers
 * must call requireAdmin() first. Every read says plainly when its migration
 * has not been applied yet (`setup: true`) instead of failing the page.
 */

export type Read<T> = { data: T; setup: boolean; error: string | null };

export const NOT_THERE = /does not exist|could not find the (function|table)|schema cache|PGRST20[24]|42883|42P01/i;

export async function db(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient;
}

export async function rpc<T>(fn: string, args: Record<string, unknown>, empty: T, map: (rows: Record<string, unknown>[]) => T): Promise<Read<T>> {
  const supabase = await db();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const setup = NOT_THERE.test(`${error.code ?? ''} ${error.message}`);
    return { data: empty, setup, error: setup ? null : error.message };
  }
  return { data: map(Array.isArray(data) ? (data as Record<string, unknown>[]) : []), setup: false, error: null };
}

export async function select<T>(table: string, build: (q: ReturnType<SupabaseClient['from']>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>, empty: T, map: (rows: Record<string, unknown>[]) => Promise<T> | T): Promise<Read<T>> {
  const supabase = await db();
  const { data, error } = await build(supabase.from(table));
  if (error) {
    const setup = NOT_THERE.test(`${error.code ?? ''} ${error.message}`);
    return { data: empty, setup, error: setup ? null : error.message };
  }
  return { data: await map(Array.isArray(data) ? (data as Record<string, unknown>[]) : []), setup: false, error: null };
}


export const num = (v: unknown) => Number(v ?? 0);
export const str = (v: unknown) => (v == null ? '' : String(v));
