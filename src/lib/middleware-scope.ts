/**
 * Which requests the middleware runs on, and what it reads from a verified token (B180).
 *
 * MIDDLEWARE_MATCHER must stay identical to the literal in src/middleware.ts's
 * `config.matcher` (Next reads that one statically, so it cannot be imported);
 * middleware-scope.test.ts checks the two match. Everything it skips is a file
 * that never needs a session: Next's build output, image optimizer, fonts,
 * favicon, robots.txt and public/.well-known. Pages, server actions and /api
 * routes all still run it -- also when the address ends in a file extension:
 * /tasks/[id] takes any id, so skipping by extension let /tasks/x.js run a
 * page and its server actions past the idle and 12-hour limits (2.25 F3).
 */
export const MIDDLEWARE_MATCHER =
  '/((?!_next/static|_next/image|_next/webpack-hmr|fonts/|\\.well-known/|favicon\\.ico$|robots\\.txt$).*)';

/** Whether the middleware runs for this path (the matcher read as a regular expression). */
export function middlewareRunsFor(pathname: string): boolean {
  return new RegExp(`^${MIDDLEWARE_MATCHER}$`).test(pathname);
}

type Amr = { method?: unknown; timestamp?: unknown };

/**
 * The session id and sign-in time from claims that getClaims() has already
 * verified (signature and expiry). Null when the token carries no session id,
 * which the middleware treats as "nothing to time out", as before.
 * The sign-in time is the earliest amr timestamp, never later than now.
 */
export function sessionFromClaims(
  claims: Record<string, unknown> | null | undefined,
  now: number,
): { sessionId: string; signedInAt: number } | null {
  const sessionId = claims?.session_id;
  if (typeof sessionId !== 'string' || !sessionId) return null;
  const amr = Array.isArray(claims?.amr) ? (claims.amr as Amr[]) : [];
  const times = amr.map((m) => Number(m?.timestamp) * 1000).filter(Number.isFinite);
  return { sessionId, signedInAt: Math.min(...times, now) };
}
