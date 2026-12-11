import test from 'node:test';
import assert from 'node:assert/strict';
import { noahMakeEntryAnswer } from '../lib/noah-make-entry.ts';

void test('後続入口は候補を捏造せず、同じ wait の答えを返す', () => {
  const first = noahMakeEntryAnswer();
  const second = noahMakeEntryAnswer();
  assert.equal(first.kind, 'wait');
  assert.deepEqual(second, first);
  assert.equal('candidateIds' in first, false);
  assert.equal('connections' in first, false);
});
