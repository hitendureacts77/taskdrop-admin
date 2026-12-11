import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient as createSessionClient } from '../supabase/server';

/**
 * Reads for the CRM screens: notes, tags, suspensions, segments and messages.
 *
 * The CRM tables are newer than the generated database types, so they are read
 * through an untyped client. Every table here can only be read by a signed-in
 * admin (row-level security), and every page that calls these checks
 * requireAdmin() first; writes go through the database functions in
 * lib/crm-actions.ts.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, 'public', any>;
export async function db(): Promise<Db> {
  return (await createSessionClient()) as unknown as Db;
}
