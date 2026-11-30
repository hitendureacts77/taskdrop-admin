import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contactQuery, isPrivateQuery } from './contact-query.ts';

test('whole phone numbers, however they are written', () => {
  for (const v of ['9845012345', '98450 12345', '+91 98450-12345', '919845012345', '09845012345']) assert.equal(contactQuery(v)?.kind, 'phone', v);
});

test('whole email addresses, lower case', () => {
  assert.deepEqual(contactQuery(' Asha.K@Gmail.com '), { kind: 'email', value: 'asha.k@gmail.com' });
});

test('names, usernames, amounts, ids and part numbers are not contacts', () => {
  for (const v of ['Asha', '@asha', '1470', '₹1,470', '984501234', '0b9f6a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b', '1234567890123456', 'job 9845012345', '', '@a.com']) assert.equal(contactQuery(v), null, v);
});

test('an address still being typed already stays out of the ordinary search; a username does not', () => {
  assert.equal(isPrivateQuery('asha@gm'), true);
  assert.equal(isPrivateQuery('9845012345'), true);
  assert.equal(isPrivateQuery('@asha'), false);
  assert.equal(isPrivateQuery('Asha'), false);
  assert.equal(isPrivateQuery('1470'), false);
});
