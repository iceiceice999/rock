import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BENEFIT_EMPTY_ANSWERS, BENEFIT_QUESTIONS, benefitAge, benefitMemo, countBenefitReceipts, findBenefits, mergeBenefitCatalogs, parseBenefitCatalog, parseBenefitReceipts, recordBenefitReceipt } from '../lib/noah-benefit-finder.ts';

const source = JSON.parse(readFileSync(new URL('../data/noah-benefits/jp-national.json', import.meta.url), 'utf8'));
const today = '2026-12-24';

void test('325: national catalog uses official sources and all unknown answers yield no likely matches', () => {
  const catalog = parseBenefitCatalog(source);
  assert.ok(catalog.items.length > 0);
  for (const row of catalog.items) {
    const host = new URL(row.sourceUrl).hostname;
    assert.match(host, /\.(go\.jp|lg\.jp)$|(?:^|\.)kyoukaikenpo\.or\.jp$/u);
    assert.match(row.sourceCheckedOn, /^\d{4}-\d{2}-\d{2}$/u);
    assert.ok(row.conditions.every(condition => Array.from(condition.sourceText).length <= 40));
  }
  assert.ok(findBenefits(BENEFIT_EMPTY_ANSWERS, catalog, today).every(match => match.status === 'ask'));
});

void test('325: invalid rows name the offending item and field', () => {
  for (const [field, invalid] of [
    ['sourceUrl', 'http://nenkin.go.jp/'], ['sourceUrl', 'https://go.jp.example.net/'],
    ['sourceUrl', 'https://a@nenkin.go.jp/'], ['sourceCheckedOn', '2026-02-30'],
    ['conditions', [{ field: 'madeUp', op: '>=', value: 65, sourceText: '例' }]],
  ]) {
    assert.equal(typeof field, 'string');
    if (typeof field !== 'string') throw new TypeError('invalid fixture field');
    const item = { ...source.items[0], [field]: invalid };
    assert.throws(() => parseBenefitCatalog({ ...source, items: [item] }), error => error instanceof Error && error.message.startsWith('noah-benefits: ' + item.id + '.' + field));
  }
  assert.throws(() => parseBenefitCatalog({ ...source, items: [source.items[0], source.items[0]] }), /\.id/u);
});

void test('325: age is conservative until the month after birth month', () => {
  const born = { year: 1961, month: 5 };
  for (const month of ['04', '05']) assert.equal(benefitAge(born, `2026-${month}-24`), 64);
  assert.equal(benefitAge(born, '2026-06-01'), 65);
  assert.equal(benefitAge(null, today), null);
  assert.equal(benefitAge({ year: 2027, month: 1 }, today), null);
  assert.equal(benefitAge({ year: 1876, month: 11 }, today), null);
});

void test('325: matched, open and incompatible conditions are ordered and never random', () => {
  const create = (id, field, value, days) => ({ ...source.items[0], id, name: id, needsOfficeCheck: false,
    conditions: [{ field, op: '==', value, sourceText: '例' }],
    sourceCheckedOn: new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10),
  });
  const catalog = parseBenefitCatalog({ ...source, items: [
    create('out', 'careCertified', true, 0), create('ask', 'housing', 'rent', 181), create('match', 'taxExempt', true, 180),
  ] });
  const answers = { ...BENEFIT_EMPTY_ANSWERS, taxExempt: true, careCertified: false };
  const results = findBenefits(answers, catalog, today);
  assert.deepEqual(results.map(({ id, status, stale }) => [id, status, stale]), [
    ['match', 'likely', false], ['ask', 'ask', true], ['out', 'no', false],
  ]);
  assert.deepEqual(findBenefits(answers, catalog, today), results);
  const memo = benefitMemo(answers, results, catalog, today);
  assert.ok(memo.some(line => line.startsWith('match')));
  assert.ok(memo.some(line => line.startsWith('ask')));
  assert.ok(memo.every(line => !line.startsWith('out')));
});


void test('326: the empty pilot catalog loads and local items append without duplicate IDs', () => {
  const local = parseBenefitCatalog(JSON.parse(readFileSync(new URL('../data/noah-benefits/jp-local-pilot.json', import.meta.url), 'utf8')));
  const national = parseBenefitCatalog(source);
  assert.deepEqual(local.items, []);
  assert.deepEqual(mergeBenefitCatalogs(national, local), national);
  const fixture = {
    ...national.items[0], id: 'test-city-program', sourceUrl: 'https://sample.lg.jp/',
    conditions: [{ field: 'city', op: '==', value: '試験市', sourceText: '試験市にお住まいの方' }],
  };
  assert.deepEqual(mergeBenefitCatalogs(national, { ...local, items: [fixture] }).items, [...national.items, fixture]);
  assert.throws(() => mergeBenefitCatalogs(national, { ...local, items: [national.items[0]] }), /\.id/u);
  assert.throws(() => mergeBenefitCatalogs(national, { ...local, items: [{ ...fixture, conditions: national.items[0].conditions }] }), /\.city/u);
  const catalog = mergeBenefitCatalogs(national, { ...local, items: [fixture] });
  assert.equal(findBenefits({ ...BENEFIT_EMPTY_ANSWERS, city: '別の市' }, catalog, today).find(item => item.id === fixture.id).status, 'no');
});

void test('326: the paper interview uses the same nine prompts in order', () => {
  const sheet = readFileSync(new URL('../docs/noah/pilot-seniors/interview-sheet.md', import.meta.url), 'utf8');
  assert.deepEqual([...sheet.matchAll(/^### \d+\. (.+)$/gmu)].map(match => match[1]), BENEFIT_QUESTIONS.map(q => q.text));
  assert.equal([...sheet.matchAll(/わからない/gu)].length, 9);
});

void test('W-noah-senior-1 (R-11): the receipt count holds only confirmed receipts, one per benefit', () => {
  const catalog = parseBenefitCatalog(source);
  const [first, second] = catalog.items.map(item => item.id);
  const date = '2026-12-25';
  let records = [];
  assert.deepEqual(countBenefitReceipts(records), { confirmed: 0, unconfirmed: 0 });
  // 確かめていない物は数に入らず、金額も持たない。
  records = recordBenefitReceipt(records, { id: first, date, confirmed: false, amount: 50000 });
  assert.deepEqual(records, [{ id: first, date, confirmed: false, amount: null }]);
  assert.deepEqual(countBenefitReceipts(records), { confirmed: 0, unconfirmed: 1 });
  // 同じ給付を何回押しても 1 件。
  for (let press = 0; press < 3; press++) records = recordBenefitReceipt(records, { id: first, date, confirmed: true, amount: null });
  assert.equal(records.length, 1);
  assert.deepEqual(countBenefitReceipts(records), { confirmed: 1, unconfirmed: 0 });
  records = recordBenefitReceipt(records, { id: second, date, confirmed: false, amount: null });
  assert.deepEqual(countBenefitReceipts(records), { confirmed: 1, unconfirmed: 1 });
  // 確かめた記録は、後から「まだ」と入れても、金額を空で入れ直しても、消えない。
  records = recordBenefitReceipt(records, { id: first, date, confirmed: true, amount: 12000 });
  records = recordBenefitReceipt(records, { id: first, date: '2026-12-26', confirmed: false, amount: null });
  records = recordBenefitReceipt(records, { id: first, date: '2026-12-27', confirmed: true, amount: null });
  assert.deepEqual(records.find(record => record.id === first), { id: first, date: '2026-12-27', confirmed: true, amount: 12000 });
  // 0 円や読めない金額は、金額として残さない。
  assert.equal(recordBenefitReceipt([], { id: first, date, confirmed: true, amount: 0 })[0].amount, null);
  assert.equal(recordBenefitReceipt([], { id: first, date, confirmed: true, amount: Number.NaN })[0].amount, null);
  // 記録が重なって渡されても、数は増えない。
  assert.deepEqual(countBenefitReceipts([...records, ...records]), { confirmed: 1, unconfirmed: 1 });
});

void test('W-noah-senior-1 (R-11): stored receipts without a confirmation are never counted', () => {
  const catalog = parseBenefitCatalog(source);
  const [first, second] = catalog.items.map(item => item.id);
  // 点検の前の版が残した形（confirmed が無い・同じ給付が日付ごとに 2 行）。
  const legacy = [
    { id: first, date: '2026-12-24', amount: 30000 }, { id: first, date: '2026-12-25', amount: null },
    { id: second, date: '2026-12-25', amount: 1000, confirmed: 'yes' },
    { id: 'made-up', date: '2026-12-25', amount: 1, confirmed: true }, { id: second, date: '2026-02-30', confirmed: true, amount: 1 },
    { id: second, date: '2026-12-25', confirmed: true, amount: -1 }, { id: second, date: '2026-12-25', confirmed: true, amount: 0 }, null, 'text',
  ];
  const records = parseBenefitReceipts(legacy, catalog);
  assert.deepEqual(records.map(record => record.id).sort(), [first, second].sort());
  assert.ok(records.every(record => record.confirmed === false && record.amount === null));
  assert.deepEqual(countBenefitReceipts(records), { confirmed: 0, unconfirmed: 2 });
  assert.deepEqual(parseBenefitReceipts('broken', catalog), []);
  const kept = parseBenefitReceipts([{ id: first, date: '2026-12-25', confirmed: true, amount: 12000 }], catalog);
  assert.deepEqual(kept, [{ id: first, date: '2026-12-25', confirmed: true, amount: 12000 }]);
});
