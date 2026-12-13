import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MIDDLEWARE_MATCHER, middlewareRunsFor, sessionFromClaims } from './middleware-scope.ts';

test('the matcher in middleware.ts is the one tested here (B180)', () => {
  const src = readFileSync(new URL('../middleware.ts', import.meta.url), 'utf8');
  const literal = MIDDLEWARE_MATCHER.replace(/\\/g, '\\\\');
  assert.ok(src.includes(`'${literal}'`), 'config.matcher in src/middleware.ts must equal MIDDLEWARE_MATCHER');
});

test('pages, server actions, api routes and sign-in still run the middleware', () => {
  for (const p of ['/', '/login', '/money', '/users/abc', '/v2/jobs', '/api/live', '/api/payouts/approve', '/auth/callback', '/not-authorized']) {
    assert.equal(middlewareRunsFor(p), true, p);
  }
});

test('static files and Next internals never run auth', () => {
  for (const p of [
    '/_next/static/chunks/app.js',
    '/_next/image',
    '/_next/webpack-hmr',
    '/fonts/plus-jakarta-sans-latin.woff2',
    '/favicon.ico',
    '/robots.txt',
    '/.well-known/security.txt',
  ]) {
    assert.equal(middlewareRunsFor(p), false, p);
  }
});

test('a page address ending in a file extension still runs it (2.25 F3)', () => {
  // /tasks/[id], /users/[id] and /support/[id] take any id: skipping by extension let /tasks/x.js
  // run the page and its server actions without the idle and 12-hour limits.
  for (const p of ['/tasks/x.js', '/users/a.png', '/support/b.css', '/tasks/x.txt', '/money/y.map', '/some/deep/picture.webp', '/app.js.map']) {
    assert.equal(middlewareRunsFor(p), true, p);
  }
});

test('a page whose name only contains an asset word still runs it', () => {
  assert.equal(middlewareRunsFor('/fonts-settings'), true);
  assert.equal(middlewareRunsFor('/favicon.icon'), true);
  assert.equal(middlewareRunsFor('/jobs/png'), true);
});

test('session id and sign-in time come from the verified claims', () => {
  const now = 1_800_000_000_000;
  assert.deepEqual(
    sessionFromClaims({ session_id: 's1', amr: [{ method: 'oauth', timestamp: 1_700_000_100 }, { method: 'mfa', timestamp: 1_700_000_000 }] }, now),
    { sessionId: 's1', signedInAt: 1_700_000_000_000 },
  );
  // No amr: the sign-in time is now (counts as fresh), as before.
  assert.deepEqual(sessionFromClaims({ session_id: 's1' }, now), { sessionId: 's1', signedInAt: now });
  // A future amr can never push the sign-in time past now.
  assert.equal(sessionFromClaims({ session_id: 's1', amr: [{ timestamp: 9_999_999_999 }] }, now)?.signedInAt, now);
});

test('no session id means nothing to time out', () => {
  assert.equal(sessionFromClaims(null, 1), null);
  assert.equal(sessionFromClaims({}, 1), null);
  assert.equal(sessionFromClaims({ session_id: '' }, 1), null);
  assert.equal(sessionFromClaims({ session_id: 42 }, 1), null);
});
