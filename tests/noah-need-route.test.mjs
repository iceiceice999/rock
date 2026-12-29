// agent の選び方・Eve の設計図・カードの数のファイル・1 回の計算（task 176）。ここでは通信しない。
// 本番のモデルでの当たり方は scripts/noah-need-eval.mjs で測る（47 問。PR 本文に結果）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evePainCardKey, evePainCards } from '../lib/eve-pain-intake.ts';
import { eveNeedBuildPlan, eveNeedPlanSpecs, eveNeedRequest, EveNeedRequestError } from '../lib/eve-need-birth.ts';
import { eveNeedCoarseFrom, eveNeedSpec } from '../lib/eve-need-spec.ts';
import { NOAH_RURI_MODEL, noahCosine, noahHashEmbedder, noahPackVectors, noahTextHash, noahUnpackVectors } from '../lib/noah-need-embed.ts';
import { noahNeedRun } from '../lib/noah-need-engine.ts';
import { noahNeedFrames } from '../lib/noah-need-frame.ts';
import {
  NOAH_FIT, noahBestFits, noahCardEmbedText, noahCardProfiles, noahEmbeddingFits, noahLexicalFits, noahNeedRoute, noahRoleChain, NOAH_NEED_DEEP_HREF, noahNeedDeepExit,
} from '../lib/noah-need-route.ts';
import { NOAH_NEED_EVENT_SOURCES, noahNeedEvents } from '../lib/noah-need-sources.ts';

const cards = JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards;
const vectorFile = JSON.parse(readFileSync(new URL('../data/noah-part-card-vectors.json', import.meta.url), 'utf8'));
const profiles = noahCardProfiles(cards);
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-08T15:00:00Z');
const ALL = Object.fromEntries(NOAH_NEED_EVENT_SOURCES.map((source) => [source, true]));
const embedder = noahHashEmbedder();
const jst = (d, h) => NOW - d * DAY - 24 * 3_600_000 + h * 3_600_000;
async function frameOf(raw) {
  const events = noahNeedEvents(raw, ALL, NOW);
  const vectors = await embedder.embed(events.map((event) => event.text), 'same');
  return { events, frames: noahNeedFrames({ events, vectors, sameThreshold: embedder.sameThreshold, now: NOW, tzOffsetMinutes: 540 }) };
}

void test('役割の道筋: 負の種類と段階と繰り返しから、要る役割を表の順に並べる', () => {
  assert.deepEqual(noahRoleChain('decide', 'compare', false), ['gather', 'compare']);
  assert.deepEqual(noahRoleChain('forget', 'act', false), ['remind', 'act']);
  assert.deepEqual(noahRoleChain('time', null, true), ['gather', 'make', 'remind']);
  assert.deepEqual(noahRoleChain(null, null, false), ['gather']);
});

void test('道: 1 位のカードが受け持たない役割を埋め、申し込みは本人、埋まらない役割は Eve が作る', async () => {
  const { events, frames } = await frameOf([
    { source: 'noah-search', text: 'ドバイの不動産の相場を知りたい', at: jst(5, 22) },
    { source: 'pain-entrance', text: 'ドバイの不動産の相場を比べて決めたい', at: jst(1, 22) },
  ]);
  const frame = frames[0];
  const fits = noahBestFits(frame.events.map((index) => noahLexicalFits(events[index].text, profiles)));
  const route = noahNeedRoute(frame, fits, profiles, events);
  assert.equal(route.tier, 'sure');
  assert.equal(route.steps[0].role, 'gather');
  assert.match(route.steps[0].name, /Dubai/u);
  assert.ok(route.steps.every((step) => step.key || step.owner || step.build));
  assert.match(route.reason, /「ドバイ」|「不動産」|「相場」/u);
  assert.equal(route.regionExcluded >= 0, true);
});

void test('地域: 本人の地域と流れの文に出てこない国の人向けの道具は外す', async () => {
  const { events, frames } = await frameOf([{ source: 'pain-entrance', text: '買い物の一覧を、どの店で買うと一番安いか比べたい', at: jst(1, 20) }]);
  // 地域の働きだけを見るため、合い方はここで決める（UAE とドイツの買い物の道具が「確か」で並ぶ）。
  const keyOf = (pattern) => profiles.find((profile) => pattern.test(profile.key)).key;
  const fits = [keyOf(/ae\.brainy/u), keyOf(/offerhopper/u)].map((key, index) => ({ key, cos: 0.9 - index / 100, fit: 0.9 - index / 100, tier: 'sure' }));
  const keys = (route) => route.steps.map((step) => step.key).filter(Boolean);
  const japan = noahNeedRoute(frames[0], fits, profiles, events, { homeRegions: ['jp'] });
  assert.ok(japan.regionExcluded >= 1);
  assert.equal(keys(japan).some((key) => /ae\.brainy|offerhopper/u.test(key)), false, 'UAE とドイツの買い物の道具は出さない');
  const uae = noahNeedRoute(frames[0], fits, profiles, events, { homeRegions: ['ae'] });
  assert.ok(keys(uae).some((key) => /ae\.brainy/u.test(key)), 'UAE にいる人には出す');
});

void test('除外: この流れで試して消えなかった物と、断った物は出さない', async () => {
  const { events, frames } = await frameOf([{ source: 'pain-entrance', text: 'ドバイの不動産の相場を知りたい', at: jst(1, 20) }]);
  const fits = noahLexicalFits(events[0].text, profiles);
  const first = noahNeedRoute(frames[0], fits, profiles, events).steps.find((step) => step.key).key;
  const declined = noahNeedRoute(frames[0], fits, profiles, events, { declined: new Set([first]) });
  assert.equal(declined.steps.some((step) => step.key === first), false);
});

void test('意味の近さでの合い方: 1 位の抜け具合を足した点で、確か・近い・無いの 3 段に分ける', () => {
  const unit = (values) => { const v = Float32Array.from(values); const n = Math.hypot(...v); return v.map((x) => x / n); };
  const query = unit([1, 0, 0]);
  const cardsMap = new Map([['a', unit([0.95, 0.31, 0])], ['b', unit([0.8, 0.6, 0])], ...Array.from({ length: 10 }, (_, i) => [`z${i}`, unit([0.7, 0, 0.714])])]);
  const fits = noahEmbeddingFits(query, cardsMap);
  assert.equal(fits[0].key, 'a');
  assert.equal(fits[0].tier, fits[0].fit >= NOAH_FIT.sure ? 'sure' : fits[0].fit >= NOAH_FIT.maybe ? 'maybe' : 'none');
  assert.ok(fits[0].fit > fits[0].cos, '抜けている時は点が上がる');
  assert.deepEqual(noahBestFits([[{ key: 'a', cos: 0.8, fit: 0.8, tier: 'none' }], [{ key: 'a', cos: 0.9, fit: 0.9, tier: 'sure' }]]).map((f) => f.fit), [0.9]);
});

void test('カードの数のファイル: 今のカードと文の指紋が一致し、本番のモデルで作られ、戻すと元の向きに近い', async () => {
  const painCards = evePainCards(cards);
  assert.equal(vectorFile.embedder, NOAH_RURI_MODEL.id);
  assert.equal(vectorFile.dims, NOAH_RURI_MODEL.dims);
  assert.deepEqual(vectorFile.keys, painCards.map(evePainCardKey), 'カードが変わったら scripts/noah-need-card-vectors.mjs で作り直す');
  assert.deepEqual(vectorFile.textHash, painCards.map((card) => noahTextHash(noahCardEmbedText(card))));
  const map = noahUnpackVectors(vectorFile, { id: NOAH_RURI_MODEL.id, dims: NOAH_RURI_MODEL.dims });
  assert.equal(map.size, painCards.length);
  assert.throws(() => noahUnpackVectors(vectorFile, embedder), /比べられません/u, '違う埋め込みとは混ぜない');
  const texts = ['献立が決まらない', 'ドバイの不動産'];
  const vectors = await embedder.embed(texts, 'same');
  const back = noahUnpackVectors(noahPackVectors(embedder, ['x', 'y'], texts, vectors), embedder);
  assert.ok(noahCosine(back.get('x'), vectors[0]) > 0.999);
});

void test('Eve の設計図: 7 つの欄・試運転の例・合格条件。みんなの分には本人の言葉と文脈を入れない', () => {
  const coarse = { kind: 'decide', stage: 'compare', domain: 'food', period: 'weekly', bucket: 'evening' };
  const personal = eveNeedSpec({ mode: 'personal', coarse, signature: ['献立', '日曜'], brief: '毎週日曜の夜に献立が決まらない' });
  assert.equal(personal.title, '食事の迷いを減らす係');
  assert.equal(personal.trigger.type, 'schedule');
  assert.equal(personal.trigger.cron, '0 18 * * 0');
  // 毎週の献立は、きっかけ（毎週 18 時）で動くので、「見張って知らせる」役は要らない。
  assert.deepEqual(personal.scheme.steps.map((step) => step.role), ['gather', 'compare']);
  assert.ok(personal.parts.every((part) => part.build), '道が無い時は、全部の段を Eve が作る');
  assert.equal(personal.examples[0].input, '毎週日曜の夜に献立が決まらない');
  assert.ok(personal.acceptance.includes('試運転の間に、外への送信・登録・課金が 0 回'));
  assert.equal(personal.reach.spendLimitYen, 0);
  const shared = eveNeedSpec({ mode: 'shared', coarse, signature: ['献立', '日曜'], brief: null });
  assert.equal(shared.context, null);
  assert.equal(JSON.stringify(shared).includes('決まらない'), false);
  const forget = eveNeedSpec({ mode: 'personal', coarse: { kind: 'forget', stage: 'act', domain: 'money', period: null, bucket: null }, signature: ['住民税'], brief: '住民税の支払い' });
  assert.equal(forget.trigger.type, 'before-due');
  assert.ok(forget.parts.some((part) => part.role === 'act' && !part.build && !part.use), '申し込みは本人');
  const weekly = eveNeedSpec({ mode: 'personal', coarse: { kind: 'forget', stage: null, domain: null, period: 'weekly', bucket: null }, signature: ['牛乳'], brief: '牛乳を買い忘れる' });
  assert.equal(weekly.trigger.type, 'schedule', '繰り返す「忘れる」負は、期日ではなく決まった時刻で動く');
});

void test('Eve の作る列: 粗い欄を受け取り、慎重な負は分野と時間帯を落とし、作る物ごとに設計図を付ける', () => {
  const frame = { kind: 'money', stage: 'act', domain: 'money', period: 'monthly', bucket: 'night' };
  assert.deepEqual(eveNeedCoarseFrom(frame), frame);
  assert.equal(eveNeedCoarseFrom({ ...frame, extra: 1 }), null);
  assert.equal(eveNeedCoarseFrom({ ...frame, kind: 'love' }), null);
  assert.throws(() => eveNeedRequest({ signature: ['a'], brief: 'x', sensitive: false, frame: { kind: 'x' } }), EveNeedRequestError);
  const request = eveNeedRequest({ signature: ['サブスク'], brief: 'サブスクを減らしたい', sensitive: true, frame });
  assert.deepEqual(request.frame, { ...frame, domain: null, bucket: null });
  const asks = ['a', 'b', 'c'].map((person) => ({ ...eveNeedRequest({ signature: ['献立', '日曜'], brief: '献立が決まらない', sensitive: false, frame: { kind: 'decide', stage: 'compare', domain: 'food', period: 'weekly', bucket: 'evening' } }), person, at: NOW - DAY }));
  const specs = eveNeedPlanSpecs(eveNeedBuildPlan({ requests: asks, now: NOW }));
  assert.equal(specs.length, 1);
  assert.equal(specs[0].spec.mode, 'shared');
  assert.equal(specs[0].spec.title, '食事の迷いを減らす係');
  assert.equal(JSON.stringify(specs[0].spec).includes('決まらない'), false, 'みんなの分の設計図に、本人の 1 文を入れない');
});

void test('1 回の計算: 流れ・道・ホームの 3 つ・Eve に頼む候補と設計図までを出し、同じ入力なら同じ結果', async () => {
  const raw = [
    { source: 'pain-entrance', text: 'ドバイの不動産の相場を知りたい', at: jst(1, 22) },
    { source: 'noah-search', text: 'ドバイ 不動産 相場', at: jst(3, 22) },
    { source: 'eve-talk', text: '毎週日曜の夜に献立が決まらない', at: jst(1, 21) },
    { source: 'reminder', text: '住民税の支払い', at: NOW, due: NOW - 2 * DAY, overdue: true },
  ];
  const events = noahNeedEvents(raw, ALL, NOW);
  const run = () => noahNeedRun({ events, embedder, profiles, cardVectors: null, now: NOW, tzOffsetMinutes: 540, options: { homeRegions: ['jp'] } });
  const result = await run();
  assert.ok(result.feed.length >= 1 && result.feed.length <= 3);
  assert.ok(result.feed.every((route) => route.tier !== 'none'));
  const menu = result.gaps.find((gap) => gap.signature.includes('献立'));
  assert.ok(menu, '献立の負は合う道具が無いので Eve に頼む候補になる');
  assert.equal(menu.example, '毎週日曜の夜に献立が決まらない');
  assert.equal(menu.spec.scheme.id, 'decide:compare');
  assert.ok(result.gaps.some((gap) => gap.signature.includes('住民税')), '期日を過ぎた負も候補になる');
  const again = await run();
  assert.deepEqual(JSON.stringify(again), JSON.stringify(result));
  const quiet = await noahNeedRun({ events, embedder, profiles, now: NOW, tzOffsetMinutes: 540, gapDeclined: [{ signature: menu.signature, at: NOW - DAY }] });
  assert.equal(quiet.gaps.some((gap) => gap.signature.includes('献立')), false, '断った候補は 30 日出さない');
});

void test('奥の入口: 「調べれば済む」型の時だけ、調べる出口として出す。段・カード・頼む役割は変えない（作業票 261 の 4）', async () => {
  const { events, frames } = await frameOf([{ source: 'pain-entrance', text: '年金の仕組みがわからないので調べたい', at: jst(1, 20) }]);
  const route = noahNeedRoute(frames[0], [], profiles, events);
  assert.equal(route.deep, true);
  assert.ok(route.steps.every((step) => step.key === null && step.name === null), '奥の入口は、道具のカードとして入らない');
  const base = { recurrence: { period: null } };
  const frame = (top, current) => ({ ...base, kind: { top }, stage: { current } });
  assert.equal(noahNeedDeepExit(frame('unknown', null)), true);
  assert.equal(noahNeedDeepExit(frame('find', 'notice')), true);
  assert.equal(noahNeedDeepExit(frame('money', 'research')), true);
  for (const [kind, stage] of [['forget', 'keep'], ['people', 'act'], ['worry', null], ['body', 'notice'], [null, null]]) assert.equal(noahNeedDeepExit(frame(kind, stage)), false, `${kind} ${stage}`);
  assert.equal(NOAH_NEED_DEEP_HREF, '/noah/pain#deep', '行き先の URL に、言葉を載せない');
  assert.ok(cards.every((card) => !JSON.stringify(card).includes('/noah/pain#deep')), '部品のカードに入れない');
});

void test('奥の入口: 店・場所・なくした物を探す時と、物の使い方の時は出さない。公の資料を調べる時は出す', async () => {
  const exit = async (text) => {
    const { events, frames } = await frameOf([{ source: 'pain-entrance', text, at: jst(1, 20) }]);
    return noahNeedRoute(frames[0], [], profiles, events).deep;
  };
  for (const text of ['近くの歯医者を探したい', 'なくした鍵が見つからない', '近くの店で売っている牛乳パンを探したい', '洗濯機の使い方がわからない', '近くの年金事務所を探したい', '近くの法律事務所を探したい']) assert.equal(await exit(text), false, text);
  for (const text of ['年金の仕組みがわからないので調べたい', 'この法律の根拠を知りたい', '統計の元の資料が見つからない', '税金の使い方を調べたい', '近くの保育園の統計を調べたい', '差別をなくしたいので調べたい']) assert.equal(await exit(text), true, text);
});
