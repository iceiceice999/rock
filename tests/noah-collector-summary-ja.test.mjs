import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { openCollectorStore } from '../scripts/noah-collector-store.mjs';
import { collectorPinFilter, prepareCollectorPins, writeCollectorPins } from '../scripts/noah-collector-pins.mjs';
import { addCollectorSummariesJa, checkNoahSummaryJa, createNoahSummaryJaWriter, NOAH_SUMMARY_JA_ITEM_LIMITS, NOAH_SUMMARY_JA_LIMITS, NOAH_SUMMARY_JA_MODEL,
  noahSummaryJaInstructions, noahSummaryNeedsJa, writeCollectorSummariesJa } from '../scripts/noah-collector-summary-ja.mjs';
import { collectorAlerts, collectorSummary } from '../scripts/noah-cloud-collector.mjs';
import { noahIntakeExport, noahIntakeImport } from '../lib/noah-intake-import.ts';
import { readNoahDirectory } from '../lib/noah-agent-directory.ts';
import { noahCollectionCards, parseCollectionSnapshot } from '../lib/noah-collection.ts';
import { world, familyId, hostOf } from './fixtures/noah/connect-world.mjs';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';

// 収集機が書く、説明の日本語の 1 行（summary_ja）。spec-85 の「日本語の 1 行説明」、task 128 の 9.9。
const NOW = Date.UTC(2026, 11, 4);
const series = JSON.parse(readFileSync(new URL('../data/noah-summary-ja.json', import.meta.url), 'utf8')).series;

// 手順が読む列だけの、小さな手元の表（本物の収集機の表は、取り込みの表を全部持つ。最後の試験で使う）。
function store(rows) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`CREATE TABLE noah_intake_families (id TEXT PRIMARY KEY, representative_id TEXT, listed INTEGER, one_tap INTEGER, hidden_at INTEGER, withdrawn_at INTEGER);
    CREATE TABLE noah_intake_candidates (id TEXT PRIMARY KEY, name TEXT, summary TEXT, summary_ja TEXT);`);
  for (const row of rows) {
    sql.prepare('INSERT INTO noah_intake_families VALUES (?, ?, ?, 0, NULL, NULL)').run(row.id, row.id, row.listed ?? 1);
    sql.prepare('INSERT INTO noah_intake_candidates VALUES (?, ?, ?, NULL)').run(row.id, 'Agent', row.summary);
  }
  return {
    sql, assertLease() {},
    ja: (id) => sql.prepare('SELECT summary_ja FROM noah_intake_candidates WHERE id=?').get(id).summary_ja,
    summary: (id, text) => sql.prepare('UPDATE noah_intake_candidates SET summary=? WHERE id=?').run(text, id),
  };
}

void test('a line is short Japanese that uses only the numbers of the original', () => {
  const source = { name: 'Weather', summary: 'Get forecasts for three cities over 7 days.' };
  assert.deepEqual(checkNoahSummaryJa('{"ja":"3 つの都市の 7 日間の天気予報を調べます。"}', source), { ja: '3 つの都市の 7 日間の天気予報を調べます。' });
  assert.match(checkNoahSummaryJa('{"ja":"10 の都市の天気予報を調べます。"}', source).error, /10/u);
  assert.match(checkNoahSummaryJa('{"ja":"Weather forecasts for cities."}', source).error, /日本語/u);
  assert.match(checkNoahSummaryJa(JSON.stringify({ ja: '天気'.repeat(46) }), source).error, /90 字/u);
  assert.match(checkNoahSummaryJa('{"ja":"https://example.com で天気を調べます。"}', source).error, /URL/u);
  assert.match(checkNoahSummaryJa(JSON.stringify({ ja: `天気を調べます。${'a1'.repeat(20)}` }), source).error, /鍵/u);
  assert.match(checkNoahSummaryJa('{"ja":"天気を調べます。\\n2 行目"}', source).error, /1 行/u);
  assert.match(checkNoahSummaryJa('天気を調べます。', source).error, /形式/u);
  assert.match(checkNoahSummaryJa('{"ja":"天気を調べます。","note":"x"}', source).error, /形式/u);
  assert.deepEqual(checkNoahSummaryJa('{"skip":"unclear"}', source), { skip: 'unclear' });
  assert.equal(noahSummaryNeedsJa('駅の近くの店を探します。'), false, 'もとから日本語の説明は、そのまま出す');
  assert.equal(noahSummaryNeedsJa(''), false);
  assert.equal(noahSummaryNeedsJa('天气预报'), true, '中国語の説明は訳す');
  const instructions = noahSummaryJaInstructions();
  assert.match(instructions, /90 字以内/u);
  assert.equal(instructions.match(/ → /gu).length, 4, '例は同梱の写しの 4 件');
});

void test('only listed summaries without a bundled line are asked, once, within the daily room', async () => {
  const [bundledId, bundled] = Object.entries(series).find(([, entry]) => !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(entry.summary));
  const local = store([
    { id: 'mcp-registry:a/one', summary: 'Find restaurants near a station.' },
    { id: 'mcp-registry:a/two', summary: 'Track parcels from many carriers.' },
    { id: 'mcp-registry:a/ja', summary: '駅の近くの店を探します。' },
    { id: bundledId, summary: bundled.summary },
    { id: 'mcp-registry:a/hidden', summary: 'Hidden agent.', listed: 0 },
  ]);
  const seen = [];
  const writer = async ({ instructions, source }) => {
    assert.match(instructions, /日本語の 1 行/u);
    seen.push(source);
    return JSON.stringify({ ja: source.summary.startsWith('Find') ? '駅の近くの店を探します。' : 'いろいろな運送会社の荷物を追えます。' });
  };
  const first = await writeCollectorSummariesJa({ local, writer, now: () => NOW, limits: { ...NOAH_SUMMARY_JA_LIMITS, perDay: 1 } });
  assert.equal(first.written, 1);
  assert.equal(first.perDayStopped, 1);
  assert.equal(first.bundled, 1);
  assert.deepEqual(seen, [{ name: 'Agent', summary: 'Find restaurants near a station.' }], '名前と説明だけを送る');
  assert.equal(local.ja('mcp-registry:a/one'), '駅の近くの店を探します。');
  assert.equal(local.ja(bundledId), null, '同梱の写しがある系列は、写しのまま（取り込みの上限を使わない）');
  assert.equal(local.ja('mcp-registry:a/ja'), null);
  assert.equal(local.ja('mcp-registry:a/hidden'), null);
  const next = await writeCollectorSummariesJa({ local, writer, now: () => NOW + 86_400_000 });
  assert.equal(next.written, 1);
  assert.equal(next.attempts, 1, '訳した系列は、もう聞かない');
  assert.equal(local.ja('mcp-registry:a/two'), 'いろいろな運送会社の荷物を追えます。');
});

void test('a changed summary loses its old line at once; failed, over-budget and secret-looking cases write nothing', async () => {
  const id = 'mcp-registry:a/one';
  const local = store([{ id, summary: 'Find restaurants near a station.' }, { id: 'mcp-registry:a/key', summary: `Use ${'a1'.repeat(20)} to sign in.` }]);
  let asked = 0;
  const good = async ({ source }) => { asked++; assert.doesNotMatch(source.summary, /a1a1/u, '鍵のような文は送らない'); return '{"ja":"駅の近くの店を探します。"}'; };
  const first = await writeCollectorSummariesJa({ local, writer: good, now: () => NOW });
  assert.equal(first.written, 1);
  assert.equal(first.skipped, 1);
  assert.equal(asked, 1);
  local.summary(id, 'Find cafes near a station.');
  const off = await writeCollectorSummariesJa({ local, now: () => NOW });
  assert.deepEqual([off.status, off.cleared, off.pending, off.attempts], ['off', 1, 1, 0], '変数が無効でも、古い訳は消す');
  assert.equal(local.ja(id), null);
  let calls = 0;
  const bad = async ({ error }) => { calls++; if (calls === 2) assert.match(error, /5/u); return '{"ja":"駅から 5 分の店を探します。"}'; };
  const invalid = await writeCollectorSummariesJa({ local, writer: bad, now: () => NOW });
  assert.equal(invalid.invalid, 1);
  assert.equal(calls, 2, '誤りを添えて 1 回だけ聞き直す');
  assert.equal(local.ja(id), null);
  assert.equal((await writeCollectorSummariesJa({ local, writer: bad, now: () => NOW })).attempts, 0, '説明が変わるまで聞き直さない');
  local.summary(id, 'Find bakeries near a station.');
  const capped = await writeCollectorSummariesJa({ local, writer: good, now: () => NOW, limits: { ...NOAH_SUMMARY_JA_LIMITS, monthMicroUsd: 1 } });
  assert.deepEqual([capped.monthStopped, capped.attempts], [1, 0]);
  const down = await writeCollectorSummariesJa({ local, writer: async () => { throw Error('network'); }, now: () => NOW });
  assert.deepEqual([down.status, down.waiting], ['unavailable', 1]);
  assert.equal(local.ja(id), null);
  assert.equal((await writeCollectorSummariesJa({ local, writer: good, now: () => NOW })).written, 1);
  assert.equal(local.ja(id), '駅の近くの店を探します。');
});

void test('the translation request has no tools and sends only the name and summary', async () => {
  const fakeKey = 'test-model-key';
  const source = { name: 'Weather', summary: 'Weather forecasts.' };
  const writer = createNoahSummaryJaWriter(fakeKey, async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, `Bearer ${fakeKey}`);
    const body = JSON.parse(options.body);
    assert.equal(body.model, NOAH_SUMMARY_JA_MODEL);
    assert.equal(body.store, false);
    assert.equal(body.tools, undefined);
    assert.deepEqual(JSON.parse(body.input), source);
    return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"ja":"天気予報を調べます。"}' }] }] });
  });
  assert.equal(await writer({ instructions: 'JSON を返してください。', source }), '{"ja":"天気予報を調べます。"}');
});

void test('a missing key is shown to a person, and the run summary counts the lines', () => {
  assert.equal(collectorAlerts({ errors: [{ source: 'summary_ja', code: 'needs_credentials' }] }).alerts.length, 1);
  assert.equal(collectorAlerts({ errors: [{ source: 'summary_ja', code: 'unavailable' }] }).warnings.length, 1, 'モデルが落ちた回は、次の回に任せる');
  const text = collectorSummary({ counts: {}, published: [], summaryJa: { status: 'ready', written: 3, restored: 0, cleared: 1, skipped: 0, invalid: 0, bundled: 335,
    perRunStopped: 0, perDayStopped: 2, monthStopped: 0 } });
  assert.match(text, /説明の日本語の 1 行は ready です。書いた 3 件/u);
  assert.match(text, /1 日の上限で 2 件/u);
});

void test('a written line travels in the export without invalidating the pin, and home cards prefer it', async (t) => {
  const source = await world(t, { [hostOf(1)]: mcpServer({ tools: [tool('weather')] }) });
  const now = source.f.time;
  const directory = mkdtempSync(join(tmpdir(), 'noah-summary-ja-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const local = openCollectorStore(directory, { now });
  t.after(() => local.close());
  const capture = prepareCollectorPins(local);
  const original = await noahIntakeExport(source.f.db, now());
  await noahIntakeImport(local.db, original, now());
  await capture({ candidateId: familyId(1), toolsSha256: original.checks[0].tools_sha256, tools: [{ name: 'weather', description: '都市の天気予報' }] });
  const pin = { title: '天気を調べる', give: '都市名', get: '天気予報', scene: { template: 'concentric', labels: ['都市', '天気予報'], parts: [], variant: null } };
  assert.equal((await writeCollectorPins({ local, snapshots: [], writer: async () => JSON.stringify(pin), now })).written, 1);
  const line = '公開の台帳の試験用の Agent です。';
  assert.equal((await writeCollectorSummariesJa({ local, writer: async () => JSON.stringify({ ja: line }), now })).written, 1);
  assert.equal((await writeCollectorPins({ local, snapshots: [], writer: async () => { throw Error('asked again'); }, now })).attempts, 0,
    '訳を書き足しても、図解は作り直さない');
  const exported = await noahIntakeExport(local.db, now(), { includePinFor: collectorPinFilter(local) });
  const row = exported.candidates.find((candidate) => candidate.id === familyId(1));
  assert.equal(row.summary_ja, line);
  assert.equal(row.pin_json, JSON.stringify(pin), '図解は書き出しに残る');
  const before = await readNoahDirectory({ db: source.f.db, listed: true, now });
  assert.equal(before.find((entry) => entry.families.includes(familyId(1))).card.summaryJa, undefined);
  await noahIntakeImport(source.f.db, await noahIntakeExport(local.db, now(), { includePins: false }), now());
  const after = await readNoahDirectory({ db: source.f.db, listed: true, now });
  assert.equal(after.find((entry) => entry.families.includes(familyId(1))).card.summaryJa, line, 'ホームのカードは、取り込みの 1 行を使う');
});

// 見つかった物（GitHub などの紹介の束）。同梱の写しがある物の例は、本番のホームにある物（説明と URL が写しを書いた時と同じ）。
const BUNDLED_URL = 'https://github.com/liuyewang/hotlens-mcp';
const BUNDLED_SUMMARY = JSON.parse(readFileSync(new URL('../data/noah-project-summary-ja.json', import.meta.url), 'utf8'))
  .projects[`project-${createHash('sha256').update(BUNDLED_URL).digest('hex')}`].summary;
const found = (id, summary, extra = {}) => ({ id, source: 'github', name: id, summary, author: 'maker', url: `https://github.com/maker/${id}`,
  sourceUrl: `https://github.com/maker/${id}`, observedAt: NOW - 1000, expiresAt: NOW + 3_600_000, ...extra });

void test('found projects get a line on the published snapshot: new first, once per summary, never for posts or bundled ones', async () => {
  const local = store([]);
  const snapshots = [
    { schema: 'noah-collection/1', source: 'github', collectedAt: NOW, items: [
      found('old', 'Track parcels from many carriers.', { createdAt: NOW - 86_400_000 }),
      found('new', 'Find restaurants near a station.', { createdAt: NOW - 1000 }),
      found('copy', 'Find restaurants near a station.', { createdAt: NOW - 2000 }),
      found('ja', '駅の近くの店を探します。'),
      found('key', `Use ${'a1'.repeat(20)} to sign in.`, { createdAt: NOW - 3000 }),
      { ...found('bundled', BUNDLED_SUMMARY), url: BUNDLED_URL, sourceUrl: BUNDLED_URL },
    ] },
    { schema: 'noah-collection/1', source: 'x', collectedAt: NOW, items: [{ ...found('post', 'Xで紹介されたAgent'), source: 'x', author: '@maker' }] },
  ];
  const seen = [];
  const writer = async ({ source }) => { seen.push(source.summary); return JSON.stringify({ ja: source.summary.startsWith('Find') ? '駅の近くの店を探します。' : 'いろいろな運送会社の荷物を追えます。' }); };
  const first = await addCollectorSummariesJa({ local, snapshots, writer, now: () => NOW, limits: { ...NOAH_SUMMARY_JA_ITEM_LIMITS, perRun: 1 } });
  assert.deepEqual(seen, ['Find restaurants near a station.'], '新しく出た物から。同じ説明はまとめて 1 回');
  assert.deepEqual([first.written, first.reused, first.bundled, first.skipped, first.perRunStopped], [1, 1, 1, 1, 1], '鍵のような説明は、送らずに見送る');
  const items = Object.fromEntries(snapshots.flatMap((snapshot) => snapshot.items).map((item) => [item.id, item.summaryJa]));
  assert.deepEqual(items, { old: undefined, new: '駅の近くの店を探します。', copy: '駅の近くの店を探します。', ja: undefined, key: undefined, bundled: undefined, post: undefined });
  const second = await addCollectorSummariesJa({ local, snapshots, writer, now: () => NOW });
  assert.deepEqual([second.attached, second.written, second.skipped], [2, 1, 0], '前の訳は付け直し、見送った物は聞き直さない');
  assert.equal(seen.length, 2);
  assert.ok(!seen.some((text) => text.includes('a1a1')));
  const off = await addCollectorSummariesJa({ local, snapshots, now: () => NOW });
  assert.deepEqual([off.status, off.attached, off.attempts], ['off', 3, 0], '変数が無効でも、前の訳は付け直す');
  const capped = await addCollectorSummariesJa({ local, snapshots: [{ ...snapshots[0], items: [found('later', 'Book a table for dinner.')] }], writer, now: () => NOW,
    limits: { ...NOAH_SUMMARY_JA_ITEM_LIMITS, perDay: 2 } });
  assert.deepEqual([capped.perDayStopped, capped.attempts], [1, 0], '見つかった物の 1 日の上限');
});

void test('the snapshot keeps a valid line, refuses a bad one, and the found card shows it', async () => {
  const snapshot = { schema: 'noah-collection/1', source: 'github', collectedAt: NOW, items: [found('one', 'Find restaurants near a station.', { summaryJa: '駅の近くの店を探します。' })] };
  assert.equal(parseCollectionSnapshot(snapshot, NOW).items[0].summaryJa, '駅の近くの店を探します。');
  const bad = (summaryJa, source = 'github') => () => parseCollectionSnapshot({ ...snapshot, source, items: [{ ...snapshot.items[0], source, summaryJa,
    ...(source === 'x' ? { summary: 'Xで紹介されたAgent', author: '@maker', sourceUrl: 'https://x.com/maker/status/1' } : {}) }] }, NOW);
  assert.throws(bad('Find restaurants.'), /collection_invalid/, '日本語の字が無い');
  assert.throws(bad('店'.repeat(201)), /collection_invalid/, '200 字まで');
  assert.throws(bad(`店を探します。${'a1'.repeat(20)}`), /collection_invalid/, '鍵のような文字');
  assert.equal(noahCollectionCards(parseCollectionSnapshot(snapshot, NOW).items)[0].summaryJa, '駅の近くの店を探します。');
  const bucket = { get: async (key) => key.endsWith('/github.json') ? { json: async () => snapshot } : null };
  const entries = await readNoahDirectory({ db: { prepare: () => ({ first: async () => null, all: async () => ({ results: [] }) }) }, bucket, listed: true, now: () => NOW });
  assert.equal(entries[0].card.summaryJa, '駅の近くの店を探します。', '見つかった物のカードも、収集機の 1 行を使う');
});
