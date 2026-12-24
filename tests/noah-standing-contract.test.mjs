// 続けて任せる Agent の、通信しない決まり（作業票 290・仕様書 9.1）。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_STANDING_LIMITS, parseStandingResult, standingContext, standingIso, standingLocal, standingNextDue,
  standingPushAfter, standingQuiet, standingNextUtcMidnight, standingMemoryPath, standingTimeZone, standingFitReport,
} from '../lib/noah-standing-contract.ts';

const H = 3_600_000, D = 86_400_000;

void test('parseStandingResult: 印が無い時は全部が本文で、say は真', () => {
  const r = parseStandingResult('今日の献立です。\n\n豆腐の味噌汁');
  assert.equal(r.body, '今日の献立です。\n\n豆腐の味噌汁');
  assert.equal(r.say, true);
  assert.equal(r.title, '今日の献立です。');
  assert.equal(r.ask, null);
  assert.deepEqual(r.remember, []);
  assert.equal(r.next, null);
  assert.equal(r.ignored, 0);
});

void test('parseStandingResult: 印が 2 つある時は最後の印を使う', () => {
  const r = parseStandingResult('本文\n@@noah\ntitle: 前の題\n続き\n  @@noah  \ntitle: 後の題');
  assert.equal(r.body, '本文\n@@noah\ntitle: 前の題\n続き');
  assert.equal(r.title, '後の題');
});

void test('parseStandingResult: say: no で say が偽。ほかの値は無視して数える', () => {
  assert.equal(parseStandingResult('新しい事はありません。\n@@noah\nsay: no').say, false);
  assert.equal(parseStandingResult('x\n@@noah\nSAY: No').say, false);
  const r = parseStandingResult('x\n@@noah\nsay: yes');
  assert.equal(r.say, true);
  assert.equal(r.ignored, 1);
});

void test('parseStandingResult: 題名は 60 文字まで。無い時は本文の最初の行の先頭 40 文字。本文も無い時は空', () => {
  const long = 'あ'.repeat(80);
  assert.equal(parseStandingResult(`x\n@@noah\ntitle: ${long}`).title, 'あ'.repeat(60));
  assert.equal(parseStandingResult(`\n\n${'い'.repeat(50)}\n二行目\n@@noah\nsay: no`).title, 'い'.repeat(40));
  assert.equal(parseStandingResult('@@noah\nsay: no').title, '');
  assert.equal(parseStandingResult('x\n@@noah\ntitle:   ').ignored, 1);
});

void test('parseStandingResult: ask の選択肢 0・1・2・5 個', () => {
  assert.deepEqual(parseStandingResult('x\n@@noah\nask: 何時がいい？').ask, { question: '何時がいい？', choices: [] });
  assert.deepEqual(parseStandingResult('x\n@@noah\nask: 何時がいい？ || 9時').ask, { question: '何時がいい？', choices: [] });
  assert.deepEqual(parseStandingResult('x\n@@noah\nask: 何時がいい？ || 9時 || 10時').ask, { question: '何時がいい？', choices: ['9時', '10時'] });
  assert.deepEqual(parseStandingResult('x\n@@noah\nask: どれ？ || a || b || || c || d || e').ask, { question: 'どれ？', choices: ['a', 'b', 'c', 'd'] });
  // 2 つ目の ask は使わない。長すぎる質問は読めない行。
  const r = parseStandingResult(`x\n@@noah\nask: ${'q'.repeat(201)}\nask: 一つ目\nask: 二つ目`);
  assert.equal(r.ask.question, '一つ目');
  assert.equal(r.ignored, 2);
  assert.equal(parseStandingResult(`x\n@@noah\nask: q || ${'c'.repeat(50)} || d`).ask.choices[0], 'c'.repeat(40));
});

void test('parseStandingResult: remember の正しい行・だめな path・6 件・同じ path・日本語の名前', () => {
  const r = parseStandingResult([
    '本文', '@@noah',
    'remember: progress/kondate || 月曜は魚',
    'remember: notes/好きな物 || 甘い物が好き',
    'remember: other/x || だめ',
    'remember: progress/a b || 空白はだめ',
    'remember: progress/kondate || 火曜は肉',
    'remember: progress/c || 3',
    'remember: progress/d || 4',
    'remember: progress/e || 5',
    'remember: progress/f || 6件目',
    `remember: progress/g || ${'長'.repeat(601)}`,
    'remember: progress/h',
  ].join('\n'));
  assert.deepEqual(r.remember, [
    { path: 'progress/kondate', text: '火曜は肉' },
    { path: 'notes/好きな物', text: '甘い物が好き' },
    { path: 'progress/c', text: '3' },
    { path: 'progress/d', text: '4' },
    { path: 'progress/e', text: '5' },
  ]);
  assert.equal(r.ignored, 5);
});

void test('parseStandingResult: next の 59・60・43200・43201・文字', () => {
  const next = (v) => parseStandingResult(`x\n@@noah\nnext: ${v}`).next;
  assert.equal(next('59 || 早い'), null);
  assert.deepEqual(next('60 || 一時間後に確かめる'), { minutes: 60, reason: '一時間後に確かめる' });
  assert.deepEqual(next('43200 || 月末'), { minutes: 43200, reason: '月末' });
  assert.equal(next('43201 || 遅い'), null);
  assert.equal(next('一時間 || 文字'), null);
  assert.deepEqual(next('120'), { minutes: 120, reason: '' });
  const two = parseStandingResult('x\n@@noah\nnext: 60 || a\nnext: 90 || b');
  assert.deepEqual(two.next, { minutes: 60, reason: 'a' });
  assert.equal(two.ignored, 1);
});

void test('parseStandingResult: 読めない行の数と、制御文字を取る', () => {
  const r = parseStandingResult('本\u0007文\tタブ\n@@noah\nこれは読めない\nunknown: 1\nsay: no\n\n');
  assert.equal(r.body, '本文\tタブ');
  assert.equal(r.ignored, 2);
  assert.equal(r.say, false);
  assert.equal(parseStandingResult(null).body, '');
});

void test('standingMemoryPath: 5 種類だけ', () => {
  for (const ok of ['owner-notes', 'reported', 'last-result', 'progress/kondate', 'notes/好き_な-物1']) assert.ok(standingMemoryPath(ok), ok);
  for (const bad of ['progress/', 'notes/a/b', 'progress/a b', 'other', `progress/${'a'.repeat(41)}`, 1]) assert.ok(!standingMemoryPath(bad), String(bad));
});

const base = (over = {}) => ({
  now: Date.UTC(2026, 11, 13, 11, 5), timeZone: 'Asia/Tokyo', request: '今日の献立を考えて',
  wokenBy: [{ source: 'schedule', at: Date.UTC(2026, 11, 13, 11, 0) }],
  answers: [], ownerNotes: '', progress: [], alreadyTold: [], lastResult: '', notes: [], ...over,
});
const render = (context) => `prefix\nStanding context: ${context}`;

void test('standingContext: 全部入る。空の項目は鍵ごと省く。now は差つき', () => {
  const context = JSON.parse(standingContext(base({ ownerNotes: '辛い物は避ける', progress: [{ name: 'kondate', text: '月曜は魚' }], alreadyTold: [{ title: '昨日の献立', at: Date.UTC(2026, 11, 12, 11) }], lastResult: '前の成果', notes: [{ name: 'like', text: '甘い物' }], answers: [{ question: 'Q', answer: 'A' }] }), render, 12000));
  assert.equal(context.now, '2026-12-13T20:05:00+09:00');
  assert.equal(context.timeZone, 'Asia/Tokyo');
  assert.equal(context.request, '今日の献立を考えて');
  assert.deepEqual(context.wokenBy, [{ source: 'schedule', at: '2026-12-13T20:00:00+09:00' }]);
  assert.deepEqual(Object.keys(context), ['now', 'timeZone', 'request', 'wokenBy', 'answers', 'ownerNotes', 'progress', 'alreadyTold', 'lastResult', 'notes']);
  const empty = JSON.parse(standingContext(base(), render, 12000));
  assert.deepEqual(Object.keys(empty), ['now', 'timeZone', 'request', 'wokenBy']);
});

void test('standingContext: 12,000 バイトを越える時、決めた順で削れる。request は残る', () => {
  const big = 'あ'.repeat(600); // 1,800 バイト
  const input = base({
    request: '依頼'.repeat(100),
    wokenBy: [{ source: 'owner_message', at: Date.UTC(2026, 11, 13, 11), text: 'い'.repeat(2000) }],
    answers: [{ question: '古い質問', answer: big }, { question: '新しい質問', answer: 'はい' }],
    ownerNotes: big,
    progress: [{ name: 'old', text: big }, { name: 'new', text: big }],
    alreadyTold: [{ title: '新しい', at: 2 }, { title: '古い', at: 1 }],
    lastResult: big,
    notes: [{ name: 'n1', text: big }, { name: 'n2', text: big }],
  });
  const size = (c) => new TextEncoder().encode(render(c)).length;
  // 余裕を見た上限ごとに、どこまで削れるかを見る。
  const at = (limit) => { const c = standingContext(input, render, limit); return c && { ...JSON.parse(c), bytes: size(c) }; };
  const full = at(100000);
  assert.ok(full.notes && full.lastResult);
  const noNotes = at(size(standingContext(input, render, 100000)) + 200 - 1);
  assert.equal(noNotes.notes?.length, 1, 'notes は後ろから 1 件ずつ削る');
  assert.equal(noNotes.notes[0].name, 'n1');
  const c1 = at(14000);
  assert.ok(c1.bytes <= 14000 - 200);
  assert.equal(c1.notes, undefined);
  assert.equal(c1.lastResult, undefined);
  const c2 = at(9000);
  assert.ok(c2.bytes <= 8800);
  assert.equal(c2.alreadyTold, undefined);
  assert.deepEqual(c2.progress?.map((p) => p.name) ?? [], c2.progress ? ['new'] : []);
  const c3 = at(5000);
  assert.ok(c3.bytes <= 4800);
  assert.equal(c3.progress, undefined);
  assert.ok(!c3.ownerNotes || c3.ownerNotes.length < 600, 'ownerNotes は後ろを切る');
  const c4 = at(2700);
  assert.ok(c4.bytes <= 2500);
  assert.equal(c4.ownerNotes, undefined);
  assert.ok(c4.request === input.request, 'request は削らない');
  assert.equal(c4.wokenBy[0].source, 'owner_message');
  // answers は古い物から消え、その後に wokenBy の文が切られる。
  const c5 = at(1500);
  assert.equal(c5.answers, undefined);
  assert.ok((c5.wokenBy[0].text ?? '').length < 2000);
  assert.equal(c5.request, input.request);
  assert.ok(c5.bytes <= 1300);
});

void test('standingContext: どうしても入らない時は null', () => {
  assert.equal(standingContext(base({ request: 'あ'.repeat(2000) }), render, 3000), null);
});

void test('夜の時刻の計算（東京・ニューヨーク。日をまたぐ）', () => {
  // 東京 23:00 → 翌朝 7:00（東京）
  const tokyo23 = Date.UTC(2026, 11, 13, 14, 0);
  assert.ok(standingQuiet(tokyo23, 'Asia/Tokyo'));
  assert.equal(standingIso(standingPushAfter(tokyo23, 'Asia/Tokyo'), 'Asia/Tokyo'), '2026-12-14T07:00:00+09:00');
  // 東京 3:00 → 同じ日の 7:00
  const tokyo3 = Date.UTC(2026, 11, 13, 18, 0);
  assert.equal(standingIso(standingPushAfter(tokyo3, 'Asia/Tokyo'), 'Asia/Tokyo'), '2026-12-14T07:00:00+09:00');
  // 東京 21:59 は鳴らしてよい。
  const tokyo2159 = Date.UTC(2026, 11, 13, 12, 59);
  assert.equal(standingPushAfter(tokyo2159, 'Asia/Tokyo'), tokyo2159);
  // 東京 7:00 は鳴らしてよい。
  const tokyo7 = Date.UTC(2026, 11, 13, 22, 0);
  assert.equal(standingPushAfter(tokyo7, 'Asia/Tokyo'), tokyo7);
  // ニューヨーク 22:30（冬時間 -05:00）→ 翌朝 7:00
  const ny = Date.UTC(2026, 11, 14, 3, 30);
  assert.equal(standingLocal(ny, 'America/New_York').minute, 22 * 60 + 30);
  assert.equal(standingIso(standingPushAfter(ny, 'America/New_York'), 'America/New_York'), '2026-12-14T07:00:00-05:00');
  // 夏時間（-04:00）
  const nySummer = Date.UTC(2026, 6, 1, 3, 0);
  assert.equal(standingIso(standingPushAfter(nySummer, 'America/New_York'), 'America/New_York'), '2026-07-01T07:00:00-04:00');
  assert.ok(standingTimeZone('Asia/Tokyo'));
  assert.ok(!standingTimeZone('Mars/Base'));
});

void test('次の 1 回の計算（1 時間・1 日・1 週間。10 分止まった後、3 日止まった後）', () => {
  const due = Date.UTC(2026, 11, 13, 0, 0);
  assert.equal(standingNextDue(due, due, H), due + H);
  assert.equal(standingNextDue(due, due, D), due + D);
  assert.equal(standingNextDue(due, due, 7 * D), due + 7 * D);
  // 10 分止まった後: 遅れを取り戻さず、次の 1 回。
  assert.equal(standingNextDue(due, due + 10 * 60_000, H), due + H);
  assert.equal(standingNextDue(due, due + 10 * 60_000, D), due + D);
  // 3 日止まった後
  assert.equal(standingNextDue(due, due + 3 * D, H), due + 3 * D + H);
  assert.equal(standingNextDue(due, due + 3 * D + 5, D), due + 4 * D);
  assert.equal(standingNextDue(due, due + 3 * D, 7 * D), due + 7 * D);
  assert.equal(standingNextUtcMidnight(due + 5), due + D);
});

void test('決まりの数は 1 か所にある', () => {
  assert.equal(NOAH_STANDING_LIMITS.agentsPerOwner, 5);
  assert.equal(NOAH_STANDING_LIMITS.quietFromMinute, 1320);
  assert.ok(Object.isFrozen(NOAH_STANDING_LIMITS));
});

void test('standingFitReport: 知らせの中身は、暗号にした後で content_cipher の上限に入る大きさまで切る', () => {
  assert.equal(standingFitReport('題', '短い本文'), '短い本文');
  for (const body of ['あ'.repeat(50_000), '\n'.repeat(50_000), '"'.repeat(50_000), '😀'.repeat(20_000)]) {
    const fitted = standingFitReport('題'.repeat(60), body);
    assert.ok(body.startsWith(fitted));
    assert.ok(new TextEncoder().encode(JSON.stringify({ title: '題'.repeat(60), body: fitted })).length <= NOAH_STANDING_LIMITS.reportJsonBytes);
    assert.ok(fitted.length > 1000);
  }
});
