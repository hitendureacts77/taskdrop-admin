/**
 * The places the panel moves money. They go through the database's
 * own admin functions (which check private.is_admin() again and lock the row),
 * never through direct table writes, so a refund or a dispute decision goes through
 * the same code path the scripts use.
 */

export function friendly(message: string): string {
  if (/authenticator code/i.test(message)) return 'Enter your authenticator code on the Security page first, then try again.';
  if (/already (paid|failed|cancelled)/i.test(message)) return 'Someone already settled this one. Refresh to see where it stands.';
  if (/no longer exists/i.test(message)) return 'That no longer exists. Refresh the page.';
  if (/admins only/i.test(message)) return 'Only admins can do this. Sign in again with an admin account.';
  if (/not disputed|already closed|already finished/i.test(message)) return 'Someone already handled this one. Refresh to see where it stands.';
  // Messages the database writes for people are plain sentences; anything technical is replaced (1.41 M).
  if (/function|relation|column|violates|constraint|syntax|enum|null value|permission denied|PGRST|JWT/i.test(message)) {
    return 'That didn’t work and nothing was changed. Try again in a minute; if it keeps happening, tell the developer.';
  }
  return message;
}
