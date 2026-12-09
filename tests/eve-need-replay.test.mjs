// 過去で試す・負の周期表（task 177。lib/eve-need-replay.ts・lib/eve-need-cells.ts）。ここでは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eveNeedRequest, EveNeedRequestError } from '../lib/eve-need-birth.ts';
import { EVE_CELL_ROLES, eveCellPlan, eveCellTable } from '../lib/eve-need-cells.ts';
import { eveNeedReplayFit, eveReplayOccurrences } from '../lib/eve-need-replay.ts';
import { eveNeedSpec } from '../lib/eve-need-spec.ts';
import { noahHashEmbedder } from '../lib/noah-need-embed.ts';
import { noahNeedRun } from '../lib/noah-need-engine.ts';
import { noahCardProfiles } from '../lib/noah-need-route.ts';
import { NOAH_NEED_EVENT_SOURCES, noahNeedEvents } from '../lib/noah-need-sources.ts';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-08T15:00:00Z'); // 日本時間の 12/9（水）0:00
const TZ = 540;
/** 日本時間で d 日前の h 時。d=3 は 12/6（日）。 */
const jst = (d, h) => NOW - d * DAY + h * HOUR;
const menu = (coarse = {}) => eveNeedSpec({ mode: 'personal', coarse: { kind: 'decide', stage: 'compare', domain: 'food', period: 'weekly', bucket: 'evening', ...coarse }, signature: ['献立'], brief: '献立が決まらない' });
const frameOf = (events, extra = {}) => ({ events: events.map((_, index) => index), sensitive: false, recurrence: { period: 'weekly', everyDays: 7, basis: 'words' }, ...extra });
const sundays = [3, 10, 17, 24].map((d) => ({ source: 'eve-talk', text: `献立が決まらない ${d}`, at: jst(d, 21) }));

void test('毎週の負: 70 通りのきっかけを過去に当て、困る前に届く曜日と時刻を選ぶ', () => {
  const { spec, replay } = eveNeedReplayFit(menu({ bucket: 'morning' }), frameOf(sundays), sundays, { now: NOW, tzOffsetMinutes: TZ });
  assert.equal(replay.basis, 'schedule');
  assert.equal(replay.occurrences, 4);
  assert.equal(replay.tried, 71);
  assert.equal(replay.baseline.cron, '0 7 * * 0', '初めの案は、時間帯だけから決めた日曜 7 時');
  assert.equal(replay.baseline.covered, 4);
  assert.equal(spec.trigger.cron, '0 18 * * 0', '21 時に困るので、3 時間前の 18 時');
  assert.equal(spec.trigger.label, '毎週日曜の 18 時');
  assert.deepEqual([replay.best.covered, replay.best.wasted, replay.best.medianLeadMinutes], [4, 0, 180]);
  assert.match(replay.sentence, /4 回のうち 4 回、困る約 3 時間前に届いていました/u);
  assert.equal(spec.examples.some((example) => example.input === '献立が決まらない 3'), true, '過去の本人の文が、試運転の例になる');
});

void test('初めの案の曜日が外れている時は、過去に合う曜日へ直す', () => {
  const thursdays = [6, 13, 20].map((d) => ({ source: 'noah-search', text: '今週の献立', at: jst(d, 19) }));
  const { spec, replay } = eveNeedReplayFit(menu(), frameOf(thursdays), thursdays, { now: NOW, tzOffsetMinutes: TZ });
  assert.equal(replay.baseline.covered, 0, '日曜 18 時では、木曜の負に 1 回も届かない');
  assert.equal(spec.trigger.cron, '0 17 * * 4');
  assert.equal(replay.best.covered, 3);
});

void test('負が起きた日が 3 日より少ない時・声で呼ぶ設計図は、当てずに初めの案のままにする', () => {
  const two = sundays.slice(0, 2);
  const few = eveNeedReplayFit(menu(), frameOf(two), two, { now: NOW, tzOffsetMinutes: TZ });
  assert.equal(few.replay.basis, 'none');
  assert.equal(few.spec.trigger.cron, '0 18 * * 0');
  const voice = eveNeedReplayFit(menu({ period: null }), frameOf(sundays, { recurrence: { period: null, everyDays: null, basis: null } }), sundays, { now: NOW, tzOffsetMinutes: TZ });
  assert.equal(voice.replay.basis, 'none');
  assert.equal(voice.spec.trigger.type, 'voice');
});

void test('期日の負: 期日を過ぎた物を数えて言う。慎重な流れでは、過去の文を持たない', () => {
  const events = [{ source: 'reminder', text: '住民税の支払い', at: NOW, due: NOW - 2 * DAY, overdue: true }, { source: 'reminder', text: '車検', at: NOW, due: NOW + 9 * DAY }];
  const spec = eveNeedSpec({ mode: 'personal', coarse: { kind: 'forget', stage: 'act', domain: 'money', period: null, bucket: null }, signature: ['住民税'], brief: '住民税の支払い' });
  const { replay } = eveNeedReplayFit(spec, frameOf(events, { recurrence: { period: null, everyDays: null, basis: null } }), events, { now: NOW, tzOffsetMinutes: TZ });
  assert.equal(replay.basis, 'before-due');
  assert.match(replay.sentence, /2 件のうち、期日を過ぎた 1 件は、期日の 3 日前/u);
  const hidden = eveNeedReplayFit(menu(), frameOf(sundays, { sensitive: true }), sundays, { now: NOW, tzOffsetMinutes: TZ });
  assert.deepEqual(hidden.replay.pastInputs, []);
});

void test('負が起きた時は 1 日に 1 回。Noah での結果と週ごとに測った物は数えない', () => {
  const events = [
    { source: 'eve-talk', text: 'a', at: jst(3, 21) }, { source: 'noah-search', text: 'b', at: jst(3, 19) },
    { source: 'noah-outcome', text: 'c', at: jst(2, 10), outcome: { cardKey: 'x#y', result: 'declined' } },
    { source: 'health', text: 'd', at: jst(1, 10) }, { source: 'reminder', text: 'e', at: NOW, due: NOW + DAY },
  ];
  assert.deepEqual(eveReplayOccurrences(frameOf(events), events, TZ).map((item) => item.text), ['b']);
});

void test('負の周期表: 今のカードの埋まり具合と、作る順（道が完成する人の多いマスから）', () => {
  const profiles = noahCardProfiles(JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards);
  const table = eveCellTable(profiles);
  assert.equal(table.length, EVE_CELL_ROLES.length * 19);
  assert.ok(table.find((cell) => cell.key === 'gather:housing').cards >= 1, 'ドバイの不動産の道具がある');
  assert.ok(table.some((cell) => cell.cards === 0), '空のマスがある');
  const ask = (person, missing, domain, at = NOW - DAY) => ({ person, at, missing, frame: { kind: 'decide', stage: 'compare', domain, period: null, bucket: null } });
  const plan = eveCellPlan([
    ask('a', ['compare'], 'food'), ask('b', ['gather', 'compare'], 'food'), ask('c', ['compare'], 'food'), ask('c', ['compare'], 'food'),
    ask('d', ['remind'], null), ask('e', ['remind'], 'food', NOW - 31 * DAY),
  ], NOW);
  assert.deepEqual(plan.map((item) => [item.key, item.people, item.share, item.unlocks]), [['compare:food', 3, 2.5, 2], ['remind:any', 1, 1, 1], ['gather:food', 1, 0.5, 0]]);
  assert.equal(plan[0].brief.title, '食事 × 比べる');
  assert.equal(JSON.stringify(plan).includes('"a"'), false, '人の印を出さない');
});

void test('頼みは足りない役割を受け取り、申し込む役と知らない項目は断る', () => {
  assert.deepEqual(eveNeedRequest({ signature: ['献立'], brief: 'x', sensitive: false, missing: ['compare', 'gather'] }).missing, ['gather', 'compare']);
  assert.throws(() => eveNeedRequest({ signature: ['献立'], brief: 'x', sensitive: false, missing: ['act'] }), EveNeedRequestError);
  assert.throws(() => eveNeedRequest({ signature: ['献立'], brief: 'x', sensitive: false, history: [] }), EveNeedRequestError);
});

void test('1 回の計算: Eve に頼む候補に、過去に当てた結果と足りない役割が付く', async () => {
  const profiles = noahCardProfiles(JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards);
  const consent = Object.fromEntries(NOAH_NEED_EVENT_SOURCES.map((source) => [source, true]));
  const events = noahNeedEvents([3, 10, 17, 24].map((d) => ({ source: 'eve-talk', text: '毎週日曜の夜に献立が決まらない', at: jst(d, 21) })), consent, NOW);
  const result = await noahNeedRun({ events, embedder: noahHashEmbedder(), profiles, cardVectors: null, now: NOW, tzOffsetMinutes: TZ });
  const [gap] = result.gaps;
  assert.deepEqual(gap.missing, ['gather', 'compare']);
  assert.equal(gap.spec.trigger.cron, '0 18 * * 0');
  assert.match(gap.replay.sentence, /4 回のうち 4 回/u);
});
