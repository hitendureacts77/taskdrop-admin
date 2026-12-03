import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportSource, sourceLabel, splitAiVerdict } from './report-source.ts';

test('reportSource', () => {
  assert.equal(reportSource('rules', null), 'rules');
  assert.equal(reportSource('ai', null), 'ai');
  assert.equal(reportSource('person', 'u1'), 'person');
  assert.equal(reportSource(undefined, 'u1'), 'person');
  assert.equal(reportSource(undefined, null), 'rules');
});

test('sourceLabel', () => {
  assert.equal(sourceLabel('person'), null);
  assert.match(sourceLabel('rules') ?? '', /chat check/);
  assert.match(sourceLabel('ai') ?? '', /AI check/);
});

test('splitAiVerdict', () => {
  const a = splitAiVerdict('Rules: asks to pay outside TaskDrop ("pay cash") · AI agrees (high): clear ask');
  assert.equal(a.main, 'Rules: asks to pay outside TaskDrop ("pay cash")');
  assert.equal(a.verdict, 'AI agrees (high): clear ask');
  assert.equal(a.kind, 'agrees');
  assert.equal(splitAiVerdict('x · AI doubts: joking').kind, 'doubts');
  const n = splitAiVerdict('plain reason');
  assert.equal(n.main, 'plain reason');
  assert.equal(n.verdict, null);
});
