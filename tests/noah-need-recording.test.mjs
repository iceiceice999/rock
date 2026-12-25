// 本人が自分で始めて自分で終えた録音から、困りごとの所だけを読む（W-eve-need-resolution-5）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NOAH_NEED_RECORDING_MAX_PIECES, NOAH_NEED_RECORDING_PIECE_CHARS, noahNeedApplyRecording, noahNeedFromRecording } from '../lib/noah-need-recording.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as noahNeedRecording from '../lib/noah-need-recording.ts';
import * as noahNeedStore from '../lib/noah-need-store.ts';
import { noahNeedInitialStore, noahNeedSetConsent, noahNeedStoreParse } from '../lib/noah-need-store.ts';

const NOW = Date.parse('2026-12-25T12:00:00Z');
const OPEN = { 'eve-talk': true };
const LONG = '今日は友達と映画を見た。帰りに駅前の店でコーヒーを飲んだ。毎週日曜の夜に献立が決まらない。外はとても寒かった。来週は公園へ行くつもりだ。会議の資料を作るのが本当に面倒だ。空がきれいだった。';
const recording = (extra = {}) => ({ text: LONG, startedByOwner: true, endedByOwner: true, readPressed: true, endedAt: NOW - 1000, ...extra });
const opened = () => noahNeedSetConsent(noahNeedInitialStore(), 'eve-talk', true, NOW);
const texts = (events) => events.map((event) => event.text);

void test('入口が閉じている時は、読まれた出来事が 0 件（受入 1）', () => {
  assert.deepEqual(noahNeedFromRecording(recording(), {}, NOW), []);
  assert.deepEqual(noahNeedFromRecording(recording(), { 'pain-entrance': true, wish: true }, NOW), [], '別の入口が開いていても読まない');
  const result = noahNeedApplyRecording(noahNeedInitialStore(), recording(), NOW);
  assert.deepEqual([result.accepted, result.stored, result.state.events], [[], [], []]);
});

void test('押した印・本人が始めた印・本人が終えた印のどれが欠けても 0 件', () => {
  for (const key of ['readPressed', 'startedByOwner', 'endedByOwner'])
    for (const value of [false, undefined, 'true', 1])
      assert.deepEqual(noahNeedFromRecording(recording({ [key]: value }), OPEN, NOW), [], `${key}=${value}`);
});

void test('困りごとの所だけを、「Eve への話」の出来事の形で残す', () => {
  const { state, stored } = noahNeedApplyRecording(opened(), recording(), NOW);
  assert.deepEqual(texts(stored).sort((a, b) => (a < b ? -1 : 1)), ['会議の資料を作るのが本当に面倒だ', '毎週日曜の夜に献立が決まらない']);
  for (const event of state.events) {
    assert.deepEqual(Object.keys(event).sort(), ['at', 'source', 'text']);
    assert.equal(event.source, 'eve-talk');
    assert.equal(event.at, NOW - 1000);
  }
  assert.deepEqual(noahNeedStoreParse(structuredClone(state), NOW).events, state.events, '読み直しても同じ形');
  assert.equal(noahNeedApplyRecording(state, recording(), NOW).state.events.length, 2, '2 回読んでも増えない');
});

void test('全文は、置き場にも返す値にも残らない（長い文・句点の無い文・困りごとだけの文・短い文）', () => {
  const samples = [
    LONG, LONG.repeat(20), LONG.replaceAll('。', ''), '献立が決まらなくて困っているし返信も忘れて'.repeat(60),
    '献立が決まらない。返信を忘れて困る。', '毎週日曜の夜に献立が決まらない', '買い忘れ', '面倒', 'I forgot',
  ];
  for (const text of samples) {
    const result = noahNeedApplyRecording(opened(), recording({ text }), NOW);
    assert.ok(!JSON.stringify(result).includes(text), `全文が残った: ${text.slice(0, 20)}`);
    assert.ok(result.state.events.length <= NOAH_NEED_RECORDING_MAX_PIECES);
    assert.ok(result.state.events.every((event) => event.text.length <= NOAH_NEED_RECORDING_PIECE_CHARS && event.text.length <= 300));
    assert.ok(texts(result.state.events).join('').replaceAll(' ', '').length < text.length);
  }
});

void test('短い録音は、文ではなく言葉だけを残し、困りごととして読める', () => {
  const [event] = noahNeedFromRecording(recording({ text: '毎週日曜の夜に献立が決まらない' }), OPEN, NOW);
  assert.match(event.text, /献立/u);
  assert.match(event.text, /決まら/u);
});

void test('命に関わる言葉のある録音・困りごとの無い録音・先の時刻・窓の外は 0 件', () => {
  for (const text of [`${LONG}もう死にたい。`, `${LONG}もう 死に たい。`, '今日は友達と映画を見た。空がきれいだった。', '', '   '])
    assert.deepEqual(noahNeedFromRecording(recording({ text }), OPEN, NOW), []);
  for (const endedAt of [NOW + 1, NOW - 91 * 86_400_000, NaN]) assert.deepEqual(noahNeedFromRecording(recording({ endedAt }), OPEN, NOW), []);
});

void test('慎重な困りごとは、本人が残すと決めていなければ置き場に入れない', () => {
  const text = `${LONG}借金の返済が苦しい。`;
  const result = noahNeedApplyRecording(opened(), recording({ text }), NOW);
  assert.equal(result.accepted.length, 3);
  assert.ok(!JSON.stringify(result.state).includes('借金'));
});

void test('音を受け取る口が無い（音を渡しても 0 件で、渡した物を残さない）', async () => {
  for (const audio of [new Blob(['面倒だ']), new ArrayBuffer(8), new Uint8Array(8)]) assert.deepEqual(noahNeedFromRecording(recording({ text: audio }), OPEN, NOW), []);
  const result = noahNeedApplyRecording(opened(), recording({ audio: new Uint8Array(8), blob: new Blob(['a']) }), NOW);
  assert.ok(result.state.events.length > 0);
  assert.ok(result.state.events.every((event) => !('audio' in event) && !('blob' in event)));
  for (const path of ['../lib/noah-need-recording.ts', '../components/noah-need-recording-offer.tsx'])
    assert.doesNotMatch(await readFile(new URL(path, import.meta.url), 'utf8'), /\b(?:Blob|ArrayBuffer|MediaRecorder|getUserMedia|AudioBuffer)\b/u);
});

void test('通信しない', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('通信した'); });
  noahNeedApplyRecording(opened(), recording(), NOW);
  assert.equal(fetchMock.mock.callCount(), 0);
  for (const path of ['../lib/noah-need-recording.ts', '../components/noah-need-recording-offer.tsx'])
    assert.doesNotMatch(await readFile(new URL(path, import.meta.url), 'utf8'), /\bfetch\b|sendBeacon|XMLHttpRequest|WebSocket|localStorage/u);
});

void test('部品: 断りの 1 文がボタンのすぐ上にあり、入口が開いている時だけ押せる', async () => {
  const source = await readFile(new URL('../components/noah-need-recording-offer.tsx', import.meta.url), 'utf8');
  const note = source.indexOf('ほかの人の声が入っている時は');
  const button = source.indexOf('<button');
  assert.ok(note > 0 && note < button);
  assert.equal(source.slice(note, button).match(/<p/gu), null, '間に別の文を挟まない');
  assert.match(source, /disabled=\{open !== true \|\|/u);
  assert.match(source, /この中の困りごとを Noah に読ませる/u);
});

void test('画面: 本人が始めて終えた録音で、本人が押した時だけ困りごとが入る。それ以外の声から読んだ数は 0（受入）', async () => {
  let held = opened();
  let updates = 0;
  const view = screen({ modules: {
    '@/lib/noah-need-recording': noahNeedRecording,
    '@/lib/noah-need-store': {
      ...noahNeedStore, noahNeedClock: () => NOW, noahNeedStoreLoad: async () => held,
      noahNeedStoreUpdate: async (operation) => { updates += 1; held = operation(held); return { state: held, saved: true }; },
    },
  } });
  const open = async (extra) => {
    const page = view.mount('components/noah-need-recording-offer.tsx', { text: LONG, startedByOwner: true, endedByOwner: true, endedAt: NOW - 1000, ...extra });
    await page.flush();
    return page;
  };
  // 呼びかけていない声（裏で始まった・途中で切れた）には、押す所も出ない。
  for (const extra of [{ startedByOwner: false }, { endedByOwner: false }]) assert.equal((await open(extra)).text(), '');
  const page = await open();
  assert.deepEqual([updates, held.events.length], [0, 0], '開いただけでは読まない');
  await page.click('この中の困りごとを Noah に読ませる');
  assert.deepEqual([updates, texts(held.events).sort((a, b) => (a < b ? -1 : 1))], [1, ['会議の資料を作るのが本当に面倒だ', '毎週日曜の夜に献立が決まらない']]);
  assert.match(page.text(), /困りごとを 2 つ読みました/u);
  assert.equal(view.calls.length, 0, '外へ送らない');
});
