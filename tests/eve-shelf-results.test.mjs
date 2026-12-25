// LLM のタブの、例題での検証（W-eve-model-shelf-6）。決まり R-eve-model-shelf-07・受入 5 と、R-eve-model-shelf-03。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import { eveShelfMeasuredResults, eveShelfResults } from '../lib/eve-shelf-results.ts';
import { readShelfLedger } from '../lib/eve-shelf-ledger.ts';
import { NOAH_ENGINEERING_EVE_MESSAGES } from '../lib/noah-i18n-engineering-eve.ts';

const ON = '2026-12-25', NOW = 'a'.repeat(64), OLD = 'b'.repeat(64);
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const steps = [['extract', '抽出'], ['classify', '分類']].map(([stepRef, nameJa]) => ({ stepRef, nameJa, examSet: stepRef + '-v1', examSetSha256: NOW }));
const exam = (passed, costMilliYen = 100, extra = {}) => ({ examSet: 'set-v1', examSetSha256: NOW, recordSha256: NOW, measuredOn: '2026-12-20', passed, total: 10, medianMs: 1, costMilliYen, ...extra });
const row = (stepRef, modelRef, result, extra = {}) => ({ stepRef, modelRef, place: 'cloud', ownerKind: 'provider', providerRef: modelRef, exam: result, accepted30d: 0, attempts30d: 0, costMilliYen30d: 0, medianMs30d: 0, ...extra });
const sponsor = (providerRef, tier, extra = {}) => ({ providerRef, tier, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'secret-receipt', ...extra });
const ledger = (rows, sponsors = []) => readShelfLedger({ schema: 'eve-shelf-ledger/1', month: '2026-12', steps, rows, sponsors, prices: [] });
const names = (results) => results.map((r) => r.modelRef);

void test('合格の数が多い順、同じなら費用が安い順に並ぶ。費用の分からない物と、測っていない物は後ろ', () => {
  const rows = [
    row('extract', 'unmeasured', null), row('extract', 'unknown-cost', exam(9, null)), row('extract', 'high-cost', exam(9, 500)),
    row('extract', 'low-cost', exam(9, 20)), row('extract', 'zero', exam(0, 1)), row('extract', 'best', exam(10, 9000)),
  ];
  const expected = ['best', 'low-cost', 'high-cost', 'unknown-cost', 'zero', 'unmeasured'];
  assert.deepEqual(names(eveShelfResults(ledger(rows), ON)), expected);
  assert.deepEqual(names(eveShelfResults(ledger([...rows].reverse()), ON)), expected);
});

void test('掲載の段を上げても、並びは変わらない。札だけが付く', () => {
  const rows = [row('extract', 'one', exam(9, 10)), row('extract', 'two', exam(9, 20)), row('extract', 'three', exam(3, 1)), row('extract', 'four', null)];
  const plain = eveShelfResults(ledger(rows), ON);
  assert.ok(plain.every((r) => !r.sponsored));
  for (const paid of ['two', 'three', 'four']) {
    for (const tier of [30, 50, 100]) {
      const results = eveShelfResults(ledger(rows, [sponsor(paid, tier)]), ON);
      assert.deepEqual(results.map((r) => ({ ...r, sponsored: false })), plain);
      assert.deepEqual(names(results.filter((r) => r.sponsored)), [paid]);
    }
  }
  // 期間の外の契約には、札を付けない。
  const ended = ledger(rows, [sponsor('two', 100, { startsOn: '2026-11-01', endsOn: '2026-12-01' })]);
  assert.ok(eveShelfResults(ended, ON).every((r) => !r.sponsored));
});

void test('工程ごとの合格の数と、測った日が出る。測っていない工程は null', () => {
  const [result] = eveShelfResults(ledger([row('classify', 'one', null), row('extract', 'one', exam(8))]), ON);
  assert.deepEqual(result, {
    modelRef: 'one', place: 'cloud', sponsored: false, measured: true, passed: 8, total: 10,
    steps: [
      { stepRef: 'extract', nameJa: '抽出', exam: { passed: 8, total: 10, measuredOn: '2026-12-20' } },
      { stepRef: 'classify', nameJa: '分類', exam: null },
    ],
  });
});

void test('今の例題と違う組で測った古い記録は、測っていない物として扱う', () => {
  const [first, second] = eveShelfResults(ledger([row('extract', 'old', exam(10, 1, { examSetSha256: OLD })), row('extract', 'now', exam(1))]), ON);
  assert.equal(first.modelRef, 'now');
  assert.equal(second.measured, false);
  assert.equal(second.steps[0].exam, null);
});

void test('画面へ渡す結果に、費用・掲載の段・入金の記録の番号が入らない', () => {
  const text = JSON.stringify(eveShelfResults(ledger([row('extract', 'one', exam(9, 98765))], [sponsor('one', 100)]), ON));
  assert.doesNotMatch(text, /secret-receipt|98765|tier|cost|yen/i);
});

void test('測った数字が 1 つも無い間は、画面へ何も渡さない。1 つでも入れば、測っていないモデルも並ぶ', () => {
  assert.equal(eveShelfMeasuredResults(ledger([]), ON), undefined);
  const old = row('extract', 'two', exam(10, 1, { examSetSha256: OLD }));
  for (const sponsors of [[], [sponsor('one', 100)]]) assert.equal(eveShelfMeasuredResults(ledger([row('extract', 'one', null), old], sponsors), ON), undefined);
  const some = ledger([row('extract', 'one', null), row('extract', 'three', exam(0)), old]);
  assert.deepEqual(eveShelfMeasuredResults(some, ON), eveShelfResults(some, ON));
  assert.equal(eveShelfMeasuredResults(some, ON).length, 3);
});

const visit = { token: 'token', owner: 'owner', chat: 'chat-0001', expires: Date.UTC(2100, 0, 1), available: [{ id: 'one', label: 'モデル 1' }] };
async function panel(results, locale) {
  const ui = screen({ locale, storage: { 'noah.eve.timeline-model': JSON.stringify(visit) }, fetch: () => ({ body: { ownerScope: 'owner', connections: [] } }) });
  const page = ui.mount('components/noah-timeline-models.tsx', { token: 'token', results, onClose() {} });
  await page.flush();
  return page;
}

void test('受入 5: LLM のタブの部品に、モデルごとの例題の合格の数が、渡した順で出る', async () => {
  const results = eveShelfResults(ledger([
    row('extract', 'two', null), row('extract', 'one', exam(8)), row('classify', 'one', null),
  ], [sponsor('one', 30)]), ON);
  const page = await panel(results);
  const models = page.nodes().filter((node) => node.props?.['data-shelf-model']);
  assert.deepEqual(models.map((node) => node.props['data-shelf-model']), ['one', 'two']);
  const [one, two] = models.map((node) => page.text(node));
  assert.match(one, /モデル 1/);
  assert.match(one, /掲載枠/);
  assert.match(one, /例題（抽出）: 10 問中 8 問 合格 測った日 2026-12-20/);
  assert.match(one, /例題（分類）: まだ測っていない/);
  assert.match(two, /two.*まだ測っていない/s);
  assert.doesNotMatch(two, /掲載枠|問中/);
  // 一覧に、押す所・切り替えは無い（R-eve-model-shelf-03）。
  assert.ok(models.every((node) => !page.nodes(node).some((n) => ['button', 'input', 'select', 'a'].includes(n.type))));
  assert.equal(page.find('input').length, 0);
  assert.doesNotMatch(page.text(), /円|¥/);
  // 結果が渡らない時は、一覧を出さない（モデルを選ぶ所は今のまま）。
  const without = await panel(undefined);
  assert.doesNotMatch(without.text(), /例題での検証/);
  assert.equal(without.find('button', 'モデル 1').length, 1);
  assert.match((await panel(results, 'en')).text(), /8 of 10 passed Measured 2026-12-20/);
});

void test('受入 5: 頁からタブの部品まで、今の台帳の結果が渡っている', () => {
  assert.match(read('app/noah/page.tsx'), /shelfResults=\{shelf \? eveShelfMeasuredResults\(shelf\.ledger, shelf\.onDate\) : undefined\}/);
  assert.match(read('components/noah-home.tsx'), /<NoahPinHome [^\n]*shelfResults=\{shelfResults\}/);
  assert.match(read('components/noah-pin-home.tsx'), /<NoahTimelineModels [^\n]*results=\{shelfResults\}/);
});

void test('今の台帳の全部のモデルが 1 回ずつ出て、工程の文が全部の言葉にある。掲載枠の札は、広告だと分かる', () => {
  const current = readShelfLedger(JSON.parse(read('data/eve-model-shelf/2026-12.json')));
  const results = eveShelfResults(current, ON);
  assert.deepEqual(names(results).sort(), [...new Set(current.rows.map((r) => r.modelRef))].sort());
  assert.equal(results.reduce((n, r) => n + r.steps.length, 0), current.rows.length);
  const sources = ['例題での検証', 'まだ測っていない', '掲載枠', '{total} 問中 {passed} 問 合格', '測った日 {date}', ...current.steps.map((s) => `例題（${s.nameJa}）`)];
  for (const source of sources) {
    const texts = NOAH_ENGINEERING_EVE_MESSAGES[source];
    assert.equal(texts?.length, 5, source);
    for (const text of texts) {
      assert.ok(text.trim(), source);
      for (const name of source.match(/\{\w+\}/g) ?? []) assert.ok(text.includes(name), text);
    }
  }
  [/\bad\b/i, /广告/, /광고/, /anunci/i, /إعلان/].forEach((word, i) => assert.match(NOAH_ENGINEERING_EVE_MESSAGES['掲載枠'][i], word));
});
