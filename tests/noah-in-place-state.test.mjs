import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NOAH_IN_PLACE_PHASE_LABELS, noahInPlaceCanSharePage, noahInPlaceProgress, noahInPlaceTool, noahInPlaceUpdate,
} from '../lib/noah-in-place-state.ts';

const before = () => noahInPlaceTool({ id: 'search', name: '検索', origin: 'https://example.test' });
const update = (state, done = 0, total = null, reason = null) => ({ state, line: '検索の対象を確認', done, total, reason });

void test('入る前から作業を経て入る。数が未確定の間は確認中', () => {
  const first = before();
  assert.equal(first.state, 'before');
  assert.equal(noahInPlaceProgress(first), '確認中');
  const started = noahInPlaceUpdate(first, update('working', 1));
  assert.equal(noahInPlaceProgress(started), '確認中');
  const measured = noahInPlaceUpdate(started, update('working', 2, 4));
  assert.equal(noahInPlaceProgress(measured), '2 / 4');
  const entered = noahInPlaceUpdate(measured, update('entered', 4, 4));
  assert.equal(NOAH_IN_PLACE_PHASE_LABELS[entered.state], '入りました');
  assert.equal(noahInPlaceProgress(entered), '4 / 4');
  assert.equal(noahInPlaceProgress(first), '確認中');
});

void test('飛び越え、後戻り、件数の減少や超過を断る', () => {
  const first = before();
  assert.throws(() => noahInPlaceUpdate(first, update('entered')));
  const working = noahInPlaceUpdate(first, update('working', 1, 2));
  for (const result of [update('before'), update('working', 0, 2), update('working', 3, 2), update('working', 1.5, 2)]) {
    assert.throws(() => noahInPlaceUpdate(working, result));
  }
  const joined = noahInPlaceUpdate(working, update('entered', 2, 2));
  assert.throws(() => noahInPlaceUpdate(joined, update('working', 2, 2)));
});

void test('入れない時は理由を表示し、終わった試行は再開しない', () => {
  for (const row of [before(), noahInPlaceUpdate(before(), update('working'))]) {
    assert.throws(() => noahInPlaceUpdate(row, update('refused')));
    const stopped = noahInPlaceUpdate(row, update('refused', 0, null, ' タブが変わりました '));
    assert.equal(NOAH_IN_PLACE_PHASE_LABELS[stopped.state], '入れませんでした');
    assert.equal(stopped.reason, 'タブが変わりました');
    assert.throws(() => noahInPlaceUpdate(stopped, update('working')));
  }
});

void test('Noah 自身のホストだけを除外し、似たホスト名は共有候補にできる', () => {
  for (const url of ['https://avoado.si', 'https://x.avoado.si', 'https://AVOADO.SI./', 'chrome://newtab', 'file:///tmp/example', 'not a URL']) {
    assert.equal(noahInPlaceCanSharePage(url), false, url);
  }
  for (const url of ['https://avoado.si.example.test/', 'https://notavoado.si/', 'http://example.test/']) {
    assert.equal(noahInPlaceCanSharePage(url), true, url);
  }
});
