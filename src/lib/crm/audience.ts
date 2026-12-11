import 'server-only';
import { createClient as createServiceClient } from '../supabase/service';
import { csvDay, toCsv } from '../csv';
import { exportContactCells, signInContacts } from '../contact-mask';
import type { StaffRole } from '../staff-roles';
import { mapLimit } from '../concurrency';
import { isTestPerson } from '../test-data';
import { describeCriteria, hasFilters } from './criteria';
import type { Criteria } from './criteria';
import { getTags } from './tags';
import { matchingIds, countMatching, memberRows } from './members';
import type { MemberRow } from './members';
import { getSegments } from './segments';

export type Audience = { key: string; label: string; group: string; count: number };

/** The audiences a message can go to, each with how many people it would reach today. */
export async function getAudiences(extra?: Criteria): Promise<Audience[]> {
  const tags = await getTags();
  const segments = await getSegments(tags);
  const [everyone, workers, posters] = await Promise.all([countMatching({}), countMatching({ role: 'worker' }), countMatching({ role: 'poster' })]);
  const out: Audience[] = [];
  if (extra && hasFilters(extra)) out.push({ key: 'filters', label: `Your filters: ${describeCriteria(extra, tags)}`, group: 'From the Segments page', count: await countMatching(extra) });
  out.push({ key: 'all', label: 'Everyone', group: 'Everyone', count: everyone }, { key: 'workers', label: 'All workers', group: 'Everyone', count: workers }, { key: 'posters', label: 'People who only post', group: 'Everyone', count: posters });
  for (const s of segments) out.push({ key: `segment:${s.id}`, label: s.name, group: 'Saved segments', count: s.people });
  for (const t of tags) out.push({ key: `tag:${t.id}`, label: t.name, group: 'Tags', count: t.people });
  return out;
}


/**
 * A spreadsheet of the people in a view. Phone and email are included only when the server holds the service key, and
 * in full only for the roles that may see them (contact-mask.ts); the other roles get masked values. `role` is
 * required so no caller can forget it.
 */
/**
 * `hideTest` (admin v2 "Hide test data"): people the lists hide, and people whose sign-in phone is a fake seed number,
 * are left out. `count` is the number of people in the file, for the export record.
 */
export async function exportCsv(ids: string[], opts: { role: StaffRole; hideMoney?: boolean; hideTest?: boolean }): Promise<{ csv: string; count: number }> {
  const rows: MemberRow[] = [];
  for (let i = 0; i < ids.length; i += 150) rows.push(...(await memberRows(ids.slice(i, i + 150))));
  let service: ReturnType<typeof createServiceClient> | null = null;
  try {
    service = createServiceClient();
  } catch {
    service = null;
  }
  const head = ['Name', 'Does', 'Place', 'Joined (India)', 'Last seen (India)', 'Tags', 'Suspended', 'Owner', ...(service ? ['Email', 'Phone'] : []), 'Person id'];
  // Contacts come from Supabase Auth one person per call, so they are read 10 at a time instead of in turn (B125). An
  // Auth read error stops the export rather than leaving blank cells; only "no such sign-in" (404) is an empty contact.
  const auth = service;
  const contacts = auth
    ? await mapLimit(rows, 10, async (r) => {
        const { data, error } = await auth.auth.admin.getUserById(r.id);
        if (error && error.status !== 404) throw new Error(`Could not read sign-in details for the export: ${error.message}`);
        // Phone sign-ups carry their number in a placeholder sign-in address: export it as the phone, never as the email.
        return signInContacts(data?.user?.email, data?.user?.phone);
      })
    : [];
  const lines: unknown[][] = [];
  for (const [i, r] of rows.entries()) {
    const email = contacts[i]?.email ?? '';
    const phone = contacts[i]?.phone ?? '';
    if (opts.hideTest && isTestPerson({ id: r.id, name: r.name, phone })) continue;
    lines.push([r.name, r.isWorker ? 'Worker' : 'Customer', r.place ?? '', csvDay(r.joinedAt), csvDay(r.lastSeenAt), r.tags.map((t) => t.name).join('; '), r.suspended ? 'Yes' : 'No', r.owner?.name ?? '', ...(service ? exportContactCells(opts.role, email, phone) : []), r.id]);
  }
  return { csv: toCsv(head, lines), count: lines.length };
}

export async function idsForCriteria(c: Criteria): Promise<string[]> {
  return matchingIds(c);
}
