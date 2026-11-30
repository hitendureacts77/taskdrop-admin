/**
 * Is what staff typed a phone number or an email address (E1)? Pure, so it is unit-tested.
 *
 * `complete` is a whole one, which may be looked up (exact match only, in the database, audited). `private` is
 * anything that is or is becoming one: it must never go into a web address or the ordinary search request, where
 * server logs and browser history would keep it.
 */
export type ContactQuery = { kind: 'phone' | 'email'; value: string };

export function contactQuery(raw: string | null | undefined): ContactQuery | null {
  const v = (raw ?? '').trim();
  if (!v || v.length > 254) return null;
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) && !v.startsWith('@')) return { kind: 'email', value: v.toLowerCase() };
  // "98450 12345", "+91 98450-12345", "(080) 2345 6789": 10 to 15 digits and nothing but phone punctuation.
  if (!/^\+?[0-9\s().-]+$/.test(v)) return null;
  const digits = v.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15 ? { kind: 'phone', value: v } : null;
}

/** True for a whole phone number or email, and for an address still being typed ("asha@gm"). "@asha" is a username. */
export function isPrivateQuery(raw: string | null | undefined): boolean {
  const v = (raw ?? '').trim();
  return v.indexOf('@') > 0 || contactQuery(v) !== null;
}
