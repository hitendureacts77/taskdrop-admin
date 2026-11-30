import assert from 'node:assert/strict';
import { test } from 'node:test';
import { insertReply } from './insert-reply.ts';

test('an empty box gets the saved reply, cursor at its end', () => {
  assert.deepEqual(insertReply('', 'On its way.', 0, 0, 4000), { text: 'On its way.', caret: 11 });
});

test('typed text is kept: the reply starts on a new line at the cursor', () => {
  assert.deepEqual(insertReply('Hi Asha,', 'On its way.', 8, 8, 4000), { text: 'Hi Asha,\nOn its way.', caret: 20 });
  assert.equal(insertReply('Hi,\n', 'Bye', 4, 4, 4000).text, 'Hi,\nBye');
});

test('a selection is replaced and the rest stays', () => {
  assert.equal(insertReply('AAA XX BBB', 'new', 4, 6, 4000).text, 'AAA \nnew BBB');
});

test('it never grows past the limit', () => {
  const out = insertReply('abc', 'defghij', 3, 3, 6);
  assert.equal(out.text, 'abc\nde');
  assert.equal(out.caret, 6);
  assert.equal(insertReply('abcdef', 'x', 6, 6, 6).text, 'abcdef');
});
