// SNS の札の 4 つの段・使えない理由・代わりの道（W-eve-sns-extension-5・6・12、R-07・R-16・R-ops-quality-02）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NOAH_SNS_CARDS, noahSnsAdapters, noahSnsProviderViews } from '../lib/noah-sns-adapters.ts';
import { NOAH_SNS_PROVIDERS } from '../lib/noah-sns-core.ts';
import { NOAH_SNS_MESSAGES } from '../lib/noah-i18n-sns.ts';
import { noahSnsSentSummary, noahSnsStage, noahSnsUsable, NOAH_SNS_ALTERNATIVES, NOAH_SNS_CLOSED_REASON, NOAH_SNS_STAGE_RECORDS, NOAH_SNS_STAGE_STEPS, NOAH_SNS_TARGETS } from '../lib/noah-sns-stages.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const doc = read('../docs/noah/sns-setup.md'), screen = read('../components/noah-sns.tsx');
/** 鍵が全部ある環境。TikTok だけは、つなぎ役が使えない。 */
const open = { NOAH_IG_APP_ID: 'f', NOAH_IG_APP_SECRET: 'f', NOAH_IG_VERIFY_TOKEN: 'f', NOAH_THREADS_APP_ID: 'f', NOAH_THREADS_APP_SECRET: 'f', NOAH_THREADS_VERIFY_TOKEN: 'f', NOAH_THREADS_REVIEWED: '1' };
const day = '2026-12-31';
const recorded = (over) => ({ ...NOAH_SNS_STAGE_RECORDS, ...over });
const allLive = Object.fromEntries(NOAH_SNS_PROVIDERS.map((provider) => [provider, { code: true, live: day, owner: null }]));
/** 理由の種類ごとに、文から種類が分かる事。 */
const KIND_TEXT = { 'official-none': /公式の口がありません/u, forbidden: /決まりで/u, unconfirmed: /(?:審査|承認|資格|確認|確かめ|用意)[^。]*(?:まだ確かめていません|まだ済んでいません)。$/u };

void test('使えない札の全部に、種類の分かる理由の 1 行と、代わりの道が 1 つある。「準備中」だけの札は 0', () => {
  for (const provider of NOAH_SNS_PROVIDERS) {
    const card = NOAH_SNS_CARDS[provider];
    assert.match(card.waiting, KIND_TEXT[card.block], provider);
    assert.doesNotMatch(card.waiting + String(card.can) + String(card.note ?? ''), /準備中|\n/u, provider);
  }
  // 鍵が無い環境・つなぎ役が無い環境・鍵はあるが表が無い環境。
  for (const [views, available] of [[noahSnsProviderViews({}), false], [noahSnsProviderViews({}), true], [noahSnsProviderViews({}, {}), true], [noahSnsProviderViews(open), false]]) {
    assert.equal(views.length, NOAH_SNS_PROVIDERS.length);
    for (const view of views) {
      const card = noahSnsStage(view, available);
      if (view.status === 'ready' && available) { assert.notEqual(card.stage, 'まだ使えない'); continue; }
      assert.equal(card.stage, 'まだ使えない', view.provider);
      assert.match(card.reason, KIND_TEXT[view.block ?? 'unconfirmed'], view.provider);
      assert.equal(card.path?.href, '/noah/inbox', view.provider);
      assert.ok(card.path.label.includes('{name}') && card.path.note, view.provider);
    }
  }
});

void test('画面の札は、段・理由・代わりの道を出し、「準備中」を出さない', () => {
  const start = screen.indexOf('function ConnectSection('), end = screen.indexOf('function ManualConnectPanel(');
  assert.ok(start > 0 && end > start);
  const cards = screen.slice(start, end);
  assert.doesNotMatch(cards, /準備中/u);
  for (const part of ['t(stage)', 't(reason)', 'path.href', 'left.map(', 'noahSnsUsable(']) assert.ok(cards.includes(part), part);
});

void test('段は順に数え、3 つ目まで済んだ物だけが「使える」になる', () => {
  const line = noahSnsProviderViews({}).find((view) => view.provider === 'line');
  assert.equal(line.status, 'ready');
  const at = (record, available = true) => { const { stage, done } = noahSnsStage(line, available, recorded({ line: record })); return [stage, done]; };
  assert.deepEqual(at({ code: true, live: null, owner: null }), ['試行', 2]);
  assert.deepEqual(noahSnsStage(line, true).left, ['本番で一周を通した', '本人が見た']);
  assert.deepEqual(at({ code: true, live: day, owner: null }), ['使える', 3]);
  assert.deepEqual(at({ code: true, live: day, owner: day }), ['使える', 4]);
  // 前の段が抜けていれば、後の段の記録があっても数えない。
  assert.deepEqual(at({ code: true, live: null, owner: day }), ['試行', 2]);
  assert.deepEqual(at({ code: true, live: day, owner: day }, false), ['まだ使えない', 1]);
  assert.deepEqual(at({ code: false, live: day, owner: day }), ['まだ使えない', 0]);
});

void test('6 つのうち「使える」の数を出し、6 になるまで「一部あり」。試行とメール・Slack は数えない', () => {
  assert.deepEqual([...NOAH_SNS_TARGETS].sort(), ['instagram', 'line', 'threads', 'tiktok', 'x', 'youtube']);
  const ready = noahSnsProviderViews({}).map((view) => ({ ...view, status: 'ready' }));
  assert.deepEqual(noahSnsUsable(ready, true), { usable: 0, total: 6, label: '一部あり' });
  assert.deepEqual(noahSnsUsable(ready, true, recorded({ mail: allLive.mail, slack: allLive.slack, line: allLive.line })), { usable: 1, total: 6, label: '一部あり' });
  assert.deepEqual(noahSnsUsable(ready, true, { ...allLive, tiktok: NOAH_SNS_STAGE_RECORDS.tiktok }), { usable: 5, total: 6, label: '一部あり' });
  assert.deepEqual(noahSnsUsable(ready, true, allLive), { usable: 6, total: 6, label: '全部使える' });
  assert.equal(noahSnsUsable(ready, false, allLive).usable, 0);
});

void test('段の記録は、確かめの表と同じ時だけ通る。記録の無い「済み」は書けない', () => {
  const table = doc.match(/<!-- 記録の欄: 始まり -->([\s\S]*?)<!-- 記録の欄: 終わり -->/u)[1].split('\n').filter((line) => line.startsWith('|')).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  const [head, , ...rows] = table;
  const column = (start) => { const index = head.findIndex((cell) => cell.startsWith(start)); assert.ok(index > 0, start); return index; };
  const [photo, code, settings, live, owner] = ['相手の画面の写真', '①', '②', '③', '④'].map(column);
  NOAH_SNS_STAGE_STEPS.forEach((step, index) => assert.ok(head[[code, settings, live, owner][index]].endsWith(step.label), step.label));
  const labels = Object.fromEntries(noahSnsProviderViews({}).map((view) => [view.label, view.provider]));
  const passed = (cell) => /^合格 (\d{4}-\d{2}-\d{2})$/u.exec(cell)?.[1] ?? null;
  const seen = [];
  for (const row of rows) {
    const provider = labels[row[1]], record = NOAH_SNS_STAGE_RECORDS[provider];
    assert.ok(record, row[1]); seen.push(provider);
    assert.equal(row.length, head.length, row[1]);
    for (const index of [photo, settings, live, owner]) assert.match(row[index], /^(?:未実施|(?:合格|不合格) \d{4}-\d{2}-\d{2})$/u, `${row[1]} / ${head[index]}`);
    assert.match(row[code], /^(?:未実施|済み [0-9a-f]{8,40})$/u, row[1]);
    assert.equal(record.code, row[code] !== '未実施', `${row[1]}: ①`);
    assert.equal(record.live, passed(row[live]), `${row[1]}: ③`);
    assert.equal(record.owner, passed(row[owner]), `${row[1]}: ④`);
    if (record.live) for (const cell of [...row.slice(2, 6), row[photo], row[settings]]) assert.ok(passed(cell), `${row[1]}: ③ の前に要る確かめ`);
    if (record.owner) assert.ok(record.live, `${row[1]}: ④ は ③ の後`);
  }
  // 表に無いのは TikTok だけ。受ける・返すコードができるまで、① も済みにしない。
  assert.deepEqual(NOAH_SNS_PROVIDERS.filter((provider) => !seen.includes(provider)), ['tiktok']);
  for (const [provider, adapter] of Object.entries(noahSnsAdapters())) if (NOAH_SNS_STAGE_RECORDS[provider].code) assert.ok(adapter.capabilities.triggers.length && adapter.capabilities.actions.length, provider);
  assert.deepEqual(NOAH_SNS_STAGE_RECORDS.tiktok, { code: false, live: null, owner: null });
});

void test('送った事は、1 通ごとではなく、今日の数を SNS ごとにまとめて出す', () => {
  assert.deepEqual(noahSnsSentSummary([]), { total: 0, byProvider: [] });
  assert.deepEqual(noahSnsSentSummary([{ provider: 'line', sentToday: 3 }, { provider: 'x', sentToday: 0 }, { provider: 'slack', sentToday: 2 }, { provider: 'line', sentToday: 4 }]),
    { total: 9, byProvider: [['line', 7], ['slack', 2]] });
});

void test('札の文が、全部の言葉の辞書にある', () => {
  const texts = [...Object.values(NOAH_SNS_CARDS).flatMap((card) => [card.can, card.waiting, ...(card.note ? [card.note] : [])]), ...NOAH_SNS_STAGE_STEPS.map((step) => step.label),
    ...Object.values(NOAH_SNS_ALTERNATIVES).flatMap((path) => [path.label, path.note]), NOAH_SNS_CLOSED_REASON, '使える', '試行', 'まだ使えない', '一部あり', '全部使える'];
  // 画面の札とまとめの所で t('…') に渡している文。
  const cards = screen.slice(screen.indexOf('function ConnectSection('), screen.indexOf('function ManualConnectPanel(')) + screen.slice(screen.indexOf('function EventsSection('), screen.indexOf('function sentenceParts('));
  for (const [, text] of cards.matchAll(/\bt\('([^']+)'/gu)) texts.push(text);
  const view = noahSnsProviderViews({}).find((item) => item.provider === 'line');
  for (const records of [NOAH_SNS_STAGE_RECORDS, allLive]) texts.push(noahSnsStage(view, true, records).reason);
  const missing = [...new Set(texts)].filter((text) => text !== 'メール' && NOAH_SNS_MESSAGES[text]?.length !== 5);
  assert.deepEqual(missing, []);
});
