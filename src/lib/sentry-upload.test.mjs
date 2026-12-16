import assert from 'node:assert/strict';
import test from 'node:test';
import { sentryUpload } from './sentry-upload.mjs';

const EU = 'https://abc@o1.ingest.de.sentry.io/2';
const US = 'https://abc@o1.ingest.us.sentry.io/2';

test('source maps follow the report address, each organisation with its own token', () => {
  const tokens = { SENTRY_AUTH_TOKEN: 'us', SENTRY_AUTH_TOKEN_TASKDROP_EU: 'eu' };
  assert.deepEqual(sentryUpload({ ...tokens, NEXT_PUBLIC_SENTRY_DSN: EU }), { org: 'taskdrop-eu', authToken: 'eu' });
  for (const dsn of [US, '', undefined, 'https://abc@o1.ingest.de.sentry.io.evil.test/2']) {
    assert.deepEqual(sentryUpload({ ...tokens, NEXT_PUBLIC_SENTRY_DSN: dsn }), { org: 'hitendu', authToken: 'us' });
  }
});

test('with no EU token nothing changes, so the map files are still uploaded and deleted (H106)', () => {
  assert.deepEqual(sentryUpload({ SENTRY_AUTH_TOKEN: 'us', NEXT_PUBLIC_SENTRY_DSN: EU }), { org: 'hitendu', authToken: 'us' });
  assert.deepEqual(sentryUpload({}), { org: 'hitendu', authToken: undefined });
});
