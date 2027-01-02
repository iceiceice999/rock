import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_PAIN_EVE_KEY,
  NOAH_PAIN_EVE_MARK,
  noahPainEveApply,
  noahPainEveHref,
  noahPainEvePut,
  noahPainEveTake,
  noahPainEveTarget,
} from '../lib/noah-pain-eve-handoff.ts';

function storage() {
  const values = new Map();
  return {
    values,
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
}

void test('pain to Eve handoff keeps words out of the URL and is limited to the direct composer path', () => {
  const href = noahPainEveHref('/noah/engineering?step=create&lang=ja#eve-compose');
  assert.equal(href, '/noah/engineering?step=create&lang=ja#eve-compose');
  assert.equal(href.includes('会議'), false);
  const store = storage();
  assert.equal(noahPainEveTarget(new URL(href, 'https://avoado.si'), store), false);
  assert.equal(noahPainEvePut(store, '会議メモから担当者を出す', 1000), true);
  assert.equal(noahPainEveTarget(new URL(href, 'https://avoado.si'), store), true);
  assert.equal(noahPainEveTarget(new URL('/noah/engineering?step=create&lang=ja#eve-compose', 'https://avoado.si')), false);
  assert.equal(noahPainEveTarget(new URL('/noah/engineering?step=talk&painEve=1#eve-compose', 'https://avoado.si')), false);
  assert.equal(noahPainEveTarget(new URL(`/noah/engineering?step=create&lang=ja&${NOAH_PAIN_EVE_MARK}=1#eve-compose`, 'https://avoado.si')), true);
});

void test('session handoff is consumed once and expired values are removed', () => {
  const store = storage();
  assert.equal(noahPainEvePut(store, '  会議メモから担当者を出す  ', 1000), true);
  assert.equal(noahPainEveTake(store, 1001), '会議メモから担当者を出す');
  assert.equal(noahPainEveTake(store, 1002), null);
  assert.equal(noahPainEvePut(store, '期限切れ', 1000), true);
  assert.equal(noahPainEveTake(store, 1000 + 10 * 60_000), null);
  assert.equal(store.getItem(NOAH_PAIN_EVE_KEY), null);
});

void test('apply preserves an existing nonempty draft and only replaces an empty one', () => {
  assert.deepEqual(noahPainEveApply('', '痛みを記録する'), { value: '痛みを記録する', applied: true });
  assert.deepEqual(noahPainEveApply('既存の相談', '痛みを記録する'), { value: '既存の相談', applied: false });
});
