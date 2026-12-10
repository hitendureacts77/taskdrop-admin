import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyWho, likeExact } from './find-person.ts';

test('usernames, with or without @', () => {
  assert.deepEqual(classifyWho('@asha'), { kind: 'username', value: 'asha' });
  assert.deepEqual(classifyWho(' asha_k '), { kind: 'username', value: 'asha_k' });
});

test('email addresses are lowercased', () => {
  assert.deepEqual(classifyWho('Asha.K@Gmail.com'), { kind: 'email', value: 'asha.k@gmail.com' });
});

test('person ids', () => {
  const id = '0b9f6a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
  assert.deepEqual(classifyWho(id), { kind: 'uuid', value: id });
});

test('blank or bare @ is nothing', () => {
  assert.equal(classifyWho('  '), null);
  assert.equal(classifyWho('@'), null);
});

test('a username with an underscore is matched exactly, not stripped or used as a wildcard', () => {
  assert.equal(likeExact('naveen_46'), 'naveen\\_46');
  assert.equal(likeExact('a%b\\c'), 'a\\%b\\\\c');
  assert.equal(likeExact('asha'), 'asha');
});
