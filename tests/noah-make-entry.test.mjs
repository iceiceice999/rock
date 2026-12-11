import test from 'node:test';
import assert from 'node:assert/strict';
import { noahMakeEntryAnswer } from '../lib/noah-make-entry.ts';

void test('後続入口は実際の一言を同じローカル判定へ渡し、候補を捏造しない', () => {
  const first = noahMakeEntryAnswer('この条件に合う道具を作りたい');
  const second = noahMakeEntryAnswer('この条件に合う道具を作りたい');
  assert.equal(first.kind, 'wait');
  assert.deepEqual(second, first);
  assert.equal('candidateIds' in first, false);
  assert.equal('connections' in first, false);
  assert.equal(noahMakeEntryAnswer(''), null);
});

void test('公式の口が無い一言は安全な代替を返す', () => {
  const answer = noahMakeEntryAnswer('Instagram の保存済み投稿を一覧にする');
  assert.equal(answer.kind, 'unavailable');
  assert.match(answer.alternative, /受け取り箱/u);
});
