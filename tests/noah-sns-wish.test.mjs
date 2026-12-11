import test from 'node:test';
import assert from 'node:assert/strict';
import { noahSnsTemplateForWish } from '../lib/noah-sns-wish.ts';

void test('SNS の一言は既存テンプレートへだけローカルに寄せる', () => {
  assert.equal(noahSnsTemplateForWish('詳しくとコメントされたらリンクを送りたい'), 'link-dm');
  assert.equal(noahSnsTemplateForWish('営業時間の質問に返事したい'), 'faq');
  assert.equal(noahSnsTemplateForWish('DM を受け取ったら返事したい'), 'dm-ack');
  assert.equal(noahSnsTemplateForWish('@ で呼ばれたら知らせて'), 'mention');
  assert.equal(noahSnsTemplateForWish('共有した投稿を受け取り箱へ'), 'inbox');
  assert.equal(noahSnsTemplateForWish('夜のDMには朝に返したい'), 'after-hours');
});

void test('一致しない一言は作成済み型を装わず null にする', () => {
  assert.equal(noahSnsTemplateForWish('自分だけの複雑な相談を自動で処理したい'), null);
  assert.equal(noahSnsTemplateForWish('   '), null);
});
