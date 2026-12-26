import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  EVE_NEED_REPLAY_UNKNOWN, eveNeedBuildAnswer, eveNeedBuildLine, eveNeedBuildReplay, eveNeedBuildText, eveNeedReplayText, eveNeedRequestBody, eveNeedSentText, eveNeedWhy,
} from '../lib/eve-need-offer.ts';
import { eveNeedRequest } from '../lib/eve-need-birth.ts';
import { noahHashEmbedder } from '../lib/noah-need-embed.ts';
import { noahNeedRun } from '../lib/noah-need-engine.ts';
import { noahCardProfiles } from '../lib/noah-need-route.ts';
import * as needStore from '../lib/noah-need-store.ts';
import { screen } from './fixtures/noah/screen.mjs';

const DAY = 86_400_000, NOW = Date.parse('2026-12-08T15:00:00Z'), TZ = 540;
const ID = '0f0e0d0c-1111-4222-a333-444455556666';
const DIGIT = /[0-9０-９]/u;
const EMPTY = { kind: null, stage: null, domain: null, period: null, bucket: null };
const FOOD = { kind: 'decide', stage: 'compare', domain: 'food', period: 'weekly', bucket: 'evening' };
/** 日曜の 21 時に、同じ負が起きた記録。 */
const sundays = (count) => [3, 10, 17, 24].slice(0, count).map((days) => ({ source: 'eve-talk', text: '毎週、献立が決まらなくて困っている', at: NOW - days * DAY + 21 * 3_600_000 }));
async function pastOf(events) {
  const result = await noahNeedRun({ events, embedder: noahHashEmbedder(), profiles: noahCardProfiles([]), cardVectors: null, now: NOW, tzOffsetMinutes: TZ });
  return { result, past: { frames: result.frames, events, now: NOW, tzOffsetMinutes: TZ } };
}

void test('切替前の下書き・送信結果・遅れて届いた応答は次の本人のフォームに残らない', async () => {
  const props = { ownerScope: 'owner-a' };
  const state = needStore.noahNeedInitialStore();
  state.consent['eve-talk'] = true;
  state.events = sundays(4);
  const priorDraft = 'Aだけの未送信文', priorSent = 'Aだけが送った文', lateText = 'Aだけの遅い応答';
  let started, release;
  const lateStarted = new Promise(resolve => { started = resolve; });
  const lateReply = new Promise(resolve => { release = resolve; });
  const view = screen({
    navigator: { onLine: false },
    modules: {
      '@/lib/noah-need-store': { ...needStore, noahNeedStoreLoad: async () => state, noahNeedClock: () => NOW, noahNeedTimezoneOffset: () => TZ },
      '@/lib/noah-need-engine': { noahNeedRun: input => noahNeedRun({ ...input, profiles: [], cardVectors: null }) },
    },
    fetch: async ({ method, headers, body }) => {
      const ownerScope = headers['X-Rock-Owner-Scope'];
      if (method === 'POST' && body.brief === lateText) {
        started();
        await lateReply;
        return { body: { ownerScope, builder: true, builds: [{ id: ID, text: lateText, state: 'queued' }] } };
      }
      return { body: { ownerScope, builder: false } };
    },
  });
  const page = view.mount('components/noah-need-panel.tsx', props);
  const brief = () => page.find('textarea')[0];
  const sentLink = () => page.find('a', 'Eve の画面で続ける');
  const switchTo = (ownerScope) => { props.ownerScope = ownerScope; page.render(); };
  await page.flush();
  const generatedBrief = brief().props.value;
  assert.ok(generatedBrief.trim());
  await page.change(brief(), priorSent);
  await page.click('Eveに作ってもらう');
  assert.equal(sentLink().length, 1);
  await page.change(brief(), priorDraft);
  switchTo(null);
  await page.flush();
  assert.equal(brief().props.value, generatedBrief);
  assert.equal(sentLink().length, 0);
  assert.equal(page.find('button', 'Eveに作ってもらう')[0].props.disabled, true);
  switchTo('owner-b');
  await page.flush();
  assert.equal(brief().props.value, generatedBrief);
  assert.equal(sentLink().length, 0);
  await page.click('Eveに作ってもらう');
  const bPost = view.calls.find(call => call.method === 'POST' && call.headers['X-Rock-Owner-Scope'] === 'owner-b');
  assert.equal(bPost.body.brief, generatedBrief);

  switchTo('owner-a');
  await page.flush();
  await page.change(brief(), lateText);
  const pending = page.click('Eveに作ってもらう');
  await lateStarted;
  switchTo(null);
  switchTo('owner-b');
  release();
  await pending;
  assert.equal(brief().props.value, generatedBrief);
  assert.equal(sentLink().length, 0);
  assert.ok(!page.text().includes(lateText));
  assert.equal(state.consent['eve-talk'], true);
  assert.deepEqual(state.events, sundays(4));
});

void test('作る処理が閉じている間は、作ると言わず、Eve の画面へ案内する（R-eve-need-resolution-02）', async () => {
  assert.match(eveNeedSentText('manual'), /まだ自動では作れません/u);
  assert.doesNotMatch(eveNeedSentText('manual'), /試運転まで作り/u);
  assert.match(eveNeedSentText('building'), /使い始める前に確認/u);
  assert.equal(eveNeedSentText('tomorrow'), '今日はもう頼めません。明日また頼めます。');
  const panel = await readFile(new URL('../components/noah-need-panel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /data\.tomorrow === true \? 'tomorrow' : data\.builder/u);
  assert.match(panel, /URLSearchParams\(\{ builds: '1'/u);
  assert.match(panel, /fetch\(`\/api\/eve\/need-requests\?\$\{params\}`, \{ headers: \{ \[OWNER_SCOPE_HEADER\]: scope \}/u);
  // サーバーが「作る処理が開いている」と返した時だけ、作ると言う。
  assert.match(panel, /data\.builder === true \? 'building' : 'manual'/u);
  assert.match(panel, /sent\?\.mode === 'manual' && <Link[^>]+noahSearchEveHref\(locale\)/u);
});

void test('本当の記録から数えた時だけ、数の入った文を出す（W-eve-need-resolution-9）', async () => {
  const build = { signature: ['献立'], coarse: FOOD, sensitive: false };
  const text = (past, item = build) => eveNeedReplayText(eveNeedBuildReplay(item, past), item.sensitive);
  const { past } = await pastOf(sundays(4));
  assert.match(text(past), /^合う時刻に動かしていれば: .+4 回のうち 4 回、困る.+前に届いていました/u);

  // 記録が 0 件・足りない・違う負だけ・頼みの欄が無い・慎重な負。
  for (const [name, value] of [
    ['読む前', text(null)], ['0 件', text((await pastOf([])).past)], ['2 件', text((await pastOf(sundays(2))).past)],
    ['違う負', text(past, { ...build, signature: ['住民税', '納付'] })], ['印が無い', text(past, { ...build, signature: [] })],
    ['欄が無い', text(past, { ...build, coarse: null })], ['慎重', text(past, { ...build, sensitive: true })],
  ]) {
    assert.equal(value, EVE_NEED_REPLAY_UNKNOWN, name);
    assert.doesNotMatch(value, DIGIT, name);
  }
  // 結果の形だけがある時も、数えていない物の文は出さない。
  const sentence = '過去 4 回のうち 4 回、届いていました。';
  assert.equal(eveNeedReplayText({ basis: 'none', occurrences: 4, sentence }, false), EVE_NEED_REPLAY_UNKNOWN);
  assert.equal(eveNeedReplayText({ basis: 'schedule', occurrences: 0, sentence }, false), EVE_NEED_REPLAY_UNKNOWN);
  assert.equal(eveNeedReplayText({ basis: 'schedule', occurrences: 4, sentence }, true), EVE_NEED_REPLAY_UNKNOWN);
  assert.equal(eveNeedReplayText({ basis: 'schedule', occurrences: 4, sentence }, false), `合う時刻に動かしていれば: ${sentence}`);
  assert.equal(eveNeedReplayText({ basis: 'before-due', occurrences: 4, sentence, best: null }, false), `期日の前に動かしていれば: ${sentence}`);
  // 合う時刻が見つからなかった文には、付けない。
  assert.equal(eveNeedReplayText({ basis: 'schedule', occurrences: 4, sentence, best: { covered: 0 } }, false), sentence);
});

void test('慎重な流れの記録には、当てない', async () => {
  const { past } = await pastOf(sundays(4));
  const hidden = { ...past, frames: past.frames.map((frame) => ({ ...frame, sensitive: true })) };
  assert.equal(eveNeedBuildReplay({ signature: ['献立'], coarse: FOOD, sensitive: false }, hidden), null);
});

void test('「なぜこれか」は、決め手の欄を 1 つ以上 2 つまで出す。慎重な負は、欄の中身を出さない（受入 8）', () => {
  const count = (text) => text.match(/「[^」]+」/gu)?.length ?? 0;
  assert.equal(eveNeedWhy(FOOD, false), '困り方は「決められない」、分野は「食事」と読みました。');
  for (const key of Object.keys(FOOD)) {
    assert.equal(count(eveNeedWhy({ ...EMPTY, [key]: FOOD[key] }, false)), 1, key);
    assert.equal(count(eveNeedWhy({ ...FOOD, [key]: null }, false)), 2, key);
  }
  for (const value of [EMPTY, null]) assert.ok(eveNeedWhy(value, false).length > 5);
  // 粗い欄が読めなかった時は、手がかりの言葉を 2 つまで出す（届いた物の全部に、決め手が 1 つ以上。R-eve-need-resolution-09）。
  assert.equal(eveNeedWhy(EMPTY, false, ['献立', '日曜', '買い物']), '手がかりの言葉は「献立」「日曜」と読みました。');
  assert.equal(eveNeedWhy(null, false, ['献立']), '手がかりの言葉は「献立」と読みました。');
  // 慎重な負は、手がかりの言葉も出さない。
  assert.equal(eveNeedWhy(null, true, ['献立']), eveNeedWhy(null, true));
  assert.ok(!eveNeedWhy(EMPTY, true, ['献立']).includes('献立'));
  const secret = eveNeedWhy({ ...FOOD, kind: 'body', domain: 'health' }, true);
  assert.equal(secret, eveNeedWhy(null, true));
  assert.equal(count(secret), 0);
});

void test('7 つの状態の全部に文がある。金額を約束しない', () => {
  const row = { state: 'queued', people: 1, reason: null, tomorrow: false, solved: false };
  const all = ['queued', 'building', 'trial', 'offered', 'accepted', 'declined', 'failed'].map((state) => eveNeedBuildText({ ...row, state }, '献立の係'));
  assert.equal(new Set(all).size, 7);
  assert.equal(eveNeedBuildText({ ...row, tomorrow: true }, ''), '次の受付枠を待っています。');
  assert.equal(eveNeedBuildText({ ...row, state: 'trial', tomorrow: true }, ''), '次の試行枠を待っています。');
  assert.match(all[3], /献立の係/u);
  assert.match(all[4], /困りごとは消えましたか？/u);
  assert.match(eveNeedBuildText({ ...row, state: 'offered', people: 3 }, '献立の係'), /3人/u);
  const solved = eveNeedBuildText({ ...row, state: 'accepted', solved: true }, '献立の係');
  assert.doesNotMatch(solved, /？/u);
  const reasons = ['missing', 'stopped', 'build', 'trial', 'full', 'authorize'].map((reason) => eveNeedBuildText({ ...row, state: 'failed', reason }, ''));
  assert.equal(new Set(reasons).size, 6);
  // 同じ日には頼み直せないので、頼み直せると言う文は、いつも「明日」と言う。
  for (const text of reasons) assert.doesNotMatch(text, /(?<!明日)もう一度頼め/u);
  // 知らない理由・もとからある名前（constructor など）でも、文になる。
  for (const reason of [null, '', 'later', 'constructor', 'toString']) assert.equal(eveNeedBuildText({ ...row, state: 'failed', reason }, ''), reasons[2], String(reason));
  for (const text of [...all, ...reasons, solved]) {
    assert.ok(typeof text === 'string' && text.trim());
    assert.doesNotMatch(text, /円|¥|\$|稼げ|儲|もうか|必ず|保証/u);
  }
});

void test('慎重な負の 1 文には、Agent の名前を出さない', () => {
  const name = '体の負担を減らす係';
  for (const state of ['queued', 'building', 'trial', 'offered', 'accepted', 'declined', 'failed']) for (const solved of [false, true]) {
    const text = eveNeedBuildText({ state, people: 1, reason: null, tomorrow: false, solved }, name);
    const line = eveNeedBuildLine({ state, text, solved, sensitive: true });
    assert.ok(line && !line.includes(name), state);
    assert.equal(eveNeedBuildLine({ state, text, solved, sensitive: false }), text);
  }
});

void test('答えの形でない本文は、答えとして読まない', () => {
  for (const action of ['accept', 'decline', 'solved']) assert.deepEqual(eveNeedBuildAnswer({ id: ID, action }), { id: ID, action });
  for (const value of [
    null, [], 'accept', {}, { id: ID }, { action: 'accept' }, { id: ID, action: 'offered' }, { id: ID, action: 'accept', brief: '献立' },
    { id: 1, action: 'accept' }, { id: ID.slice(1), action: 'accept' }, { id: `${ID}\n`, action: 'accept' }, { id: '-'.repeat(36), action: 'accept' }, { id: ID.toUpperCase(), action: 'accept' },
  ]) assert.equal(eveNeedBuildAnswer(value), null, JSON.stringify(value));
});

void test('頼む時に送る本文に、過去の記録・設計図・出来事を入れない（W-eve-need-resolution-9）', async () => {
  const { result } = await pastOf(sundays(4));
  const gap = result.gaps[0];
  assert.ok(gap.replay.sentence && gap.replay.pastInputs.length, '端末の中には、過去の記録がある');
  const body = eveNeedRequestBody({ ...gap, events: sundays(4), coarse: { ...gap.coarse, words: ['献立'] } }, '  夕飯を考えてほしい  ');
  assert.ok(Object.keys(body).every((key) => ['signature', 'brief', 'sensitive', 'frame', 'missing'].includes(key)));
  assert.deepEqual(Object.keys(body.frame).sort(), ['bucket', 'domain', 'kind', 'period', 'stage']);
  const sent = JSON.stringify(body);
  for (const secret of [gap.replay.sentence, gap.example, 'replay', 'pastInputs', 'occurrences', 'events', String(sundays(1)[0].at)]) assert.equal(sent.includes(secret), false, secret);
  // サーバーが受け取る形のまま。
  assert.equal(eveNeedRequest(body).brief, '夕飯を考えてほしい');
  assert.equal(eveNeedRequestBody(gap, 'あ'.repeat(300)).brief.length, 200);
  assert.equal(Object.hasOwn(eveNeedRequestBody({ ...gap, missing: [] }, '頼む'), 'missing'), false);

  // 画面が送る本文は、この関数と、答え（id と action）の 2 つだけ。
  const panel = await readFile(new URL('../components/noah-need-panel.tsx', import.meta.url), 'utf8');
  assert.deepEqual([...panel.matchAll(/await postNeed\(ownerScope, (.+?), '/gu)].map((match) => match[1]).sort((a, b) => (a < b ? -1 : 1)), ['eveNeedRequestBody(gap, brief)', '{ id, action }']);
  assert.equal(panel.match(/method: 'POST'/gu).length, 1);
});
