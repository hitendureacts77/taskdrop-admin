/**
 * H101: the export downloads are GET links and the login cookie is sameSite lax, so a link on
 * another website could make a signed-in admin's browser run one (writing an audit line and
 * using up the export rate limit). Browsers say where a request came from in Sec-Fetch-Site:
 * 'same-origin' (our own pages) and 'none' (typed address, bookmark) are fine; anything else
 * ('cross-site', 'same-site') is refused. A client that sends no header (curl, old browsers)
 * is let through; it still needs the login cookie.
 */
export function crossSiteRefusal(req: { headers: { get(name: string): string | null } }): Response | null {
  const site = req.headers.get('sec-fetch-site');
  if (site === null || site === 'same-origin' || site === 'none') return null;
  return Response.json({ error: 'Open this download from the panel itself' }, { status: 403 });
}
