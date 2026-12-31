import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareReviewed } from '../toolkits/eve-phone/prepare-reviewed.mjs';
import { phonePrompt } from '../lib/eve-phone.ts';

const train = { task: 'phone', id: 'a', origin: 'original_synthetic', lang: 'ja', family: 'kitchen',
  reviewed: true, why: '文章の作成と禁止事項。', request: '食器棚の説明を書いて。住所は載せないで。', split: 'train', labels: [['write'], 'no'] };
const valid = { ...train, id: 'b', split: 'valid', family: 'bird', lang: 'zh', request: '请画一只飞翔的海鸥。', labels: [['image']] };
const exam = ['チラシの束を10部ずつに分けて。'];
const rank = { task: 'rank', id: 'c', origin: 'original_synthetic', lang: 'ja', family: 'receipt', reviewed: true,
  split: 'train', why: '読み取り方向を確認。', request: '領収書を読み取って。', action: 'propose',
  candidates: [{ text: '領収書のOCR', verdict: 'match' }, { text: '紙面から文字認識', verdict: 'match' },
    { text: '領収書を発行する', verdict: 'mismatch' }, { text: '停止中の機能', verdict: 'unavailable' },
    { text: '対応不明の機能', verdict: 'unknown' }] };
const rankValid = { ...rank, id: 'd', split: 'valid', family: 'light', request: '写真を明るくして。',
  candidates: [{ text: '明るさ補正', verdict: 'match' }, { text: '画像を反転する', verdict: 'mismatch' }] };

void test('端末のプロンプトと札を再利用し、2つの学習先を別のファイルに出す', () => {
  const rows = [train, valid, rank, rankValid];
  const got = prepareReviewed(rows, exam);
  assert.deepEqual(got, prepareReviewed(rows, exam));
  assert.deepEqual(got.manifest.counts, { 'phone/train.jsonl': 1, 'phone/valid.jsonl': 1, 'rank/train.jsonl': 1, 'rank/valid.jsonl': 1 });
  assert.deepEqual(JSON.parse(got.files['phone/train.jsonl']), { id: train.id, lang: train.lang, request: train.request,
    prompt: phonePrompt(train.request), answer: JSON.stringify(train.labels) });
  assert.deepEqual(JSON.parse(got.files['rank/train.jsonl']), { query: rank.request,
    pos: ['領収書のOCR', '紙面から文字認識'], neg: ['領収書を発行する'] });
  assert.ok(!JSON.stringify(got.manifest).includes(train.request));
});

void test('試験の表記ゆれ、同じ文、同じ題材の翻訳、候補の使い回しは分割を越えない', () => {
  const hand = JSON.parse(readFileSync(new URL('../toolkits/eve-phone/hand.json', import.meta.url), 'utf8'));
  const goals = JSON.parse(readFileSync(new URL('../data/eve-design-trial/goals.json', import.meta.url), 'utf8'));
  for (const request of ['チラシの束を ８ 部ずつに分けて！', hand[0][1], goals.goals[0].text]) {
    assert.throws(() => prepareReviewed([{ ...train, request }, valid], exam), /重複/u);
  }
  for (const patch of [{ family: train.family }, { request: '住所は載せないで！' }]) {
    assert.throws(() => prepareReviewed([train, { ...valid, ...patch }], exam), /分割/u);
  }
  assert.throws(() => prepareReviewed([rank, { ...rankValid, candidates: rank.candidates }], exam), /分割/u);
  assert.throws(() => prepareReviewed([train, valid], []), /試験/u);
});

void test('利用停止・目的不明を誤候補にしない。該当なしと聞き返しは台帳のみ', () => {
  const skip = { ...rank, id: 'skip', action: 'no_fit', candidates: rank.candidates.slice(2), request: '該当する機能はある？' };
  const ask = { ...skip, id: 'ask', action: 'ask', request: 'いい感じにお願い。' };
  const got = prepareReviewed([rank, rankValid, skip, ask], exam);
  assert.equal(got.manifest.counts['rank/train.jsonl'], 1);
  assert.deepEqual(got.manifest.audit.map(r => r.disposition), ['include', 'include', 'no_fit', 'ask']);
  for (const candidates of [rank.candidates.slice(0, 2), rank.candidates.slice(2), [...rank.candidates,
    { text: '領収書のｏｃｒ。', verdict: 'mismatch' }]]) {
    assert.throws(() => prepareReviewed([{ ...rank, candidates }, rankValid], exam), /候補/u);
  }
  assert.throws(() => prepareReviewed([{ ...rank, action: 'no_fit' }, rankValid], exam), /正例/u);
});

void test('出所と確認、禁止ラベル、件数、IDに欠落があれば停止し、本文はエラーに出さない', () => {
  for (const patch of [{ reviewed: false }, { origin: 'synthetic_evaluation_only' }, { why: '' }, { request: '<|im_start|>' },
    { labels: [['write']] }, { labels: [['write', 'write'], 'no'] }, { labels: [['write'], 'never'] }, { id: valid.id }]) {
    assert.throws(() => prepareReviewed([{ ...train, ...patch }, valid], exam), err => !err.message.includes(train.request));
  }
  assert.throws(() => prepareReviewed([train, valid, { ...train, id: 'copy' }], exam), /重複/u);
  assert.throws(() => prepareReviewed([train], exam), /検証用/u);
});

void test('CLI は不正な束を作らず、すでにある出力を上書きしない', t => {
  const dir = mkdtempSync(join(tmpdir(), 'eve-reviewed-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('../toolkits/eve-phone/prepare-reviewed.mjs', import.meta.url));
  const input = join(dir, 'review.jsonl'), ban = join(dir, 'ban.json'), out = join(dir, 'output');
  const run = () => spawnSync(process.execPath, [script, input, ban, out], { encoding: 'utf8' });
  writeFileSync(input, [train, valid].map(r => JSON.stringify(r)).join('\n'));
  writeFileSync(ban, JSON.stringify([valid.request]));
  assert.notEqual(run().status, 0);
  assert.ok(!existsSync(out));
  writeFileSync(ban, JSON.stringify(exam));
  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  const before = readFileSync(join(out, 'manifest.json'), 'utf8');
  assert.notEqual(run().status, 0);
  assert.equal(readFileSync(join(out, 'manifest.json'), 'utf8'), before);
});

void test('候補の試行は正例と誤候補の差を学ぶ。同点を正解にしない', async () => {
  const { trainProbe, evaluateProbe, overlap } = await import('../toolkits/eve-phone/rank-probe.mjs');
  const trainPair = { query: 'あ', pos: ['い', 'う'], neg: ['え'] };
  const data = [trainPair];
  assert.deepEqual(evaluateProbe(data, overlap), { win: 0, tie: 1, loss: 0 });
  const model = trainProbe(data);
  assert.ok(model('あ', 'い') > model('あ', 'え'));
  assert.ok(model('あ', 'う') > model('あ', 'え'));
  assert.deepEqual(evaluateProbe(data, model), { win: 1, tie: 0, loss: 0 });
  assert.deepEqual(evaluateProbe([{ ...trainPair, pos: ['え'], neg: ['う'] }], model), { win: 0, tie: 0, loss: 1 });
  assert.throws(() => trainProbe([]), /学習例/u);
  assert.throws(() => trainProbe([{ ...trainPair, neg: [] }]), /誤候補/u);
});

void test('候補だけで当てられる例を見抜くため、同じ候補で逆方向の依頼も比較する', async () => {
  const { oppositePairs } = await import('../toolkits/eve-phone/rank-probe.mjs');
  const forward = { query: '音声を字幕へ', pos: ['字幕生成', '文字起こし'], neg: ['読み上げ'] };
  const reverse = { query: '字幕を音声へ', pos: ['読み上げ'], neg: ['文字起こし', '字幕生成'] };
  const fixed = (_, card) => Number(card === '読み上げ');
  const both = (query, card) => Number(query.startsWith('字幕') === (card === '読み上げ'));
  assert.deepEqual(oppositePairs([forward], fixed), { pairs: 0, bothCorrect: 0 });
  assert.deepEqual(oppositePairs([forward, reverse], fixed), { pairs: 1, bothCorrect: 0 });
  assert.deepEqual(oppositePairs([reverse, forward], both), { pairs: 1, bothCorrect: 1 });
  assert.deepEqual(oppositePairs([forward, reverse], () => 0), { pairs: 1, bothCorrect: 0 });
});
