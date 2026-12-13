// node --experimental-strip-types --test src/lib/same-site-request.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crossSiteRefusal } from './sameSiteRequest.ts';

const req = (site?: string) => ({ headers: new Headers(site === undefined ? {} : { 'sec-fetch-site': site }) });

test('cross-site and same-site requests are refused with 403', () => {
  assert.equal(crossSiteRefusal(req('cross-site'))?.status, 403);
  assert.equal(crossSiteRefusal(req('same-site'))?.status, 403);
});

test('same-origin, none and a missing header are allowed', () => {
  assert.equal(crossSiteRefusal(req('same-origin')), null);
  assert.equal(crossSiteRefusal(req('none')), null);
  assert.equal(crossSiteRefusal(req()), null);
});
