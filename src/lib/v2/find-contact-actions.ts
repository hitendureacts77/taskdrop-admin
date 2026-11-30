'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import { contactQuery } from '../contact-query';
import { staffSeesContacts } from '../contact-mask';
import { requireAdmin } from '../data';
import { TOO_FAST, withinRate } from '../rate-limit';
import { securityEvent } from '../security-event';
import { createClient } from '../supabase/server';

export type FoundByContact = { id: string; name: string; username: string | null; deleted: boolean };
export type FindContactResult = { ok: boolean; message: string; people: FoundByContact[] } | null;

const no = (message: string): FindContactResult => ({ ok: false, message, people: [] });

/**
 * Find a person by their whole phone number or email address (E1). A server action, so what was typed travels in the
 * request body and never in a web address. Only the staff roles that may see full contacts (Admin, Support); the
 * database function (migration 271) checks the role again, matches exactly on indexed columns, and writes the audit
 * line itself. Nothing here logs or returns the number or address.
 */
export async function findByContact(_prev: FindContactResult, form: FormData): Promise<FindContactResult> {
  const me = await requireAdmin();
  if (!staffSeesContacts(me.staffRole)) {
    securityEvent('staff_gate_refused', { role: me.staffRole, area: 'contact-lookup', staff: me.id });
    return no('Only Admin and Support can find a person by phone or email.');
  }
  const query = contactQuery(String(form.get('contact') ?? ''));
  if (!query) return no('Type the whole phone number (10 digits or more) or the whole email address.');
  if (!(await withinRate(me.id, 'admin-find-contact', 20))) return no(TOO_FAST);

  const db = (await createClient()) as unknown as SupabaseClient;
  const { data, error } = await db.rpc('admin_find_person_by_contact', { p_contact: query.value });
  if (error) {
    if (/could not find the function|schema cache|PGRST202/i.test(`${error.code ?? ''} ${error.message}`)) return no('This needs a database update that has not been applied yet.');
    // The database's own sentence never repeats what was typed.
    return no(error.message.replace(/^(error:\s*)/i, ''));
  }
  const people = ((data ?? []) as { user_id: string; display_name: string | null; username: string | null; deleted: boolean }[]).map((p) => ({
    id: p.user_id,
    name: p.display_name || 'No name',
    username: p.username,
    deleted: Boolean(p.deleted),
  }));
  if (!people.length) return { ok: true, message: `Nobody has that ${query.kind === 'phone' ? 'phone number' : 'email address'}.`, people };
  return { ok: true, message: people.length === 1 ? 'Found them.' : `${people.length} accounts match.`, people };
}
