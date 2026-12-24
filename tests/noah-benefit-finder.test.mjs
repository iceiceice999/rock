import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BENEFIT_EMPTY_ANSWERS, BENEFIT_QUESTIONS, benefitAge, benefitMemo, findBenefits, mergeBenefitCatalogs, parseBenefitCatalog } from '../lib/noah-benefit-finder.ts';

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
