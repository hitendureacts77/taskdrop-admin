/** What a bulk action was asked to change, and what to say afterwards (E6). Pure, so it is unit-tested. */

/** At most this many rows in one go. */
export const MAX_BULK = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The comma separated ids a bulk box sent, without repeats; or the sentence saying why they are refused. */
export function bulkIds(raw: unknown, max: number = MAX_BULK): string[] | string {
  const ids = [...new Set(String(raw ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (!ids.length) return 'Select at least one first.';
  if (ids.length > max) return `At most ${max} at a time.`;
  if (!ids.every((id) => UUID.test(id))) return 'One of those ids looks wrong. Refresh the page.';
  return ids;
}

/** "3 dismissed." or "2 of 3 dismissed. The rest: That report is already handled." */
export function bulkMessage(done: number, asked: number, why: string | null, did: string): string {
  if (done === asked) return `${done} ${did}.`;
  const rest = why ? ` The rest: ${why.replace(/\.+$/, '')}.` : '';
  return done ? `${done} of ${asked} ${did}.${rest}` : `None ${did}.${rest}`;
}
