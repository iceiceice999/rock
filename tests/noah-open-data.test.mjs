// 公開する表・「こう使えます」の文・公開データの案内（noah-data-commons の W-3・W-10・W-7。lib/noah-open-data.ts）。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NOAH_DATA_USES_EMPTY, NOAH_OPEN_CONSENT_VERSION, NOAH_OPEN_DATA_LIMITS, NOAH_OPEN_DATA_TERMS,
  noahDataUses, noahDataUsesForRoute, noahOpenDatasets, noahOpenKnown, noahOpenPainTable,
} from '../lib/noah-open-data.ts';
import { noahPartCapability } from '../lib/noah-part-cards.ts';
import { evePainCardKey } from '../lib/eve-pain-intake.ts';
import { EVE_SHARED_BUILD_MIN_PEOPLE } from '../lib/eve-need-birth.ts';

const card = (id, name, extra = {}) => ({
  server: `mcp-registry:example/${id}`, name, tool: `find_${id}`, ranAt: '2026-12-01', consumes: [], readOnly: true, description: '', pain: '探すのに時間がかかる', evidence: null, ...extra,
});
const A = card('a', '会社さがし');
const B = card('b', '登記しらべ');
const C = card('c', '時刻表');
const cards = [A, B, C];
const want = (item) => noahPartCapability(item).produces;
const route = evePainCardKey;
const rec = (person, item, accepted, extra = {}) => ({ person, want: want(item), routeKey: route(item), accepted, openConsentVersion: NOAH_OPEN_CONSENT_VERSION, at: 1_000, ...extra });
const table = (records, options = {}) => noahOpenPainTable(records, { cards, ...options });

void test('最低の人数は、みんなの Agent を作る線と同じ数', () => {
  assert.equal(NOAH_OPEN_DATA_LIMITS.minPeople, EVE_SHARED_BUILD_MIN_PEOPLE);
  assert.match(NOAH_OPEN_DATA_TERMS, /開発/);
  assert.match(NOAH_OPEN_DATA_TERMS, /人を特定する使い方はしない/);
});

void test('W-3 (a) 2 人の行は出ない。3 人で出る', () => {
  const two = [rec('p1', A, true), rec('p2', A, false)];
  assert.deepEqual(table(two), []);
  assert.deepEqual(table([...two, rec('p2', A, false, { at: 2_000 })]), [], '同じ人が 2 回押しても 3 人にならない');
  assert.deepEqual(table([...two, rec('p3', A, true)]), [{ want: want(A), people: 3, routes: [{ routeKey: route(A), people: 3, accepted: 2, rejected: 1 }] }]);
});

void test('W-3 3 人に満たない道は、行の中にも人数にも入らない', () => {
  const rows = table([rec('p1', A, true), rec('p2', A, true), rec('p3', A, true), rec('p4', A, true, { routeKey: route(B) }), rec('p5', A, true, { routeKey: route(B) })]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].people, 3);
  assert.deepEqual(rows[0].routes.map((item) => item.routeKey), [route(A)]);
});

void test('W-3 (b) 同意の無い行は、人数にも数えない', () => {
  const three = [rec('p1', A, true), rec('p2', A, true), rec('p3', A, true, { openConsentVersion: null })];
  assert.deepEqual(table(three), []);
  assert.equal(table([...three, rec('p4', A, true)])[0].people, 3);
});

void test('W-3 (c) カードに無い道と型は出ない', () => {
  const people = ['p1', 'p2', 'p3'];
  for (const routeKey of ['someone@example.com', `${route(A)}?me@example.com`, `${route(A)}>${route(B)}x`, ` ${route(A)}`, route(A).toUpperCase(), '__proto__'])
    assert.deepEqual(table(people.map((person) => rec(person, A, true, { routeKey }))), [], routeKey);
  assert.deepEqual(table(people.map((person) => rec(person, A, true, { want: 'out-call-me' }))), []);
  const writer = card('w', '書きこみ', { readOnly: false });
  assert.deepEqual(noahOpenPainTable(people.map((person) => rec(person, A, true, { routeKey: route(writer) })), { cards: [...cards, writer] }), [], '読み取りだけでない道具の鍵');
});

void test('W-3 (d) 応答に、人の印・困りごとの文・メールの形が 0 件', () => {
  const people = ['person-hash-1', 'person-hash-2', 'person-hash-3'];
  const records = [
    ...people.map((person) => ({ ...rec(person, A, true), text: '取引先の会社が本物か知りたい' })),
    ...people.map((person) => rec(person, A, true, { routeKey: 'taro@example.com' })),
  ];
  const rows = table(records);
  assert.equal(rows.length, 1);
  const out = JSON.stringify({ rows, uses: noahDataUses(rows, cards) });
  assert.doesNotMatch(out, /person/);
  assert.doesNotMatch(out, /取引先/);
  assert.doesNotMatch(out, /[^\s"]+@[^\s"]+\.[^\s"]+/);
});

void test('W-3 (e) 同意を取り消した後の集計に、その人が入らない', () => {
  const records = ['p1', 'p2', 'p3', 'p4'].map((person) => rec(person, A, person !== 'p4'));
  assert.deepEqual(table(records)[0].routes[0], { routeKey: route(A), people: 4, accepted: 3, rejected: 1 });
  const revoke = (person, list) => list.map((item) => (item.person === person ? { ...item, openConsentVersion: null } : item));
  const after = revoke('p4', records);
  assert.deepEqual(table(after)[0].routes[0], { routeKey: route(A), people: 3, accepted: 3, rejected: 0 });
  assert.deepEqual(table(revoke('p1', after)), []);
});

void test('W-3 後から同意なしで答え直した人は、前の同意ありの答えも数えない（一番新しい記録で決める。入力の順は関係ない）', () => {
  const three = ['p1', 'p2', 'p3'].map((person) => rec(person, A, true));
  const again = (at) => rec('p4', A, false, { openConsentVersion: null, at });
  for (const at of [2_000, 1_000]) { // 1_000 は同じ時刻。その時も、同意の無い方を採る。
    const records = [...three, rec('p4', A, true), again(at)];
    for (const list of [records, [...records].reverse()]) assert.deepEqual(table(list)[0].routes, [{ routeKey: route(A), people: 3, accepted: 3, rejected: 0 }]);
  }
  assert.deepEqual(table([...three.slice(0, 2), rec('p4', A, true), again(2_000)]), []);
  assert.equal(table([...three, again(1_000), rec('p4', A, true, { at: 2_000 })])[0].people, 4, 'もう一度同意すれば入る');
  assert.equal(table([...three, rec('p4', A, true), { ...again(2_000), routeKey: route(B) }])[0].people, 4, 'ほかの道の答えは関係ない');
});

void test('noahOpenKnown: 型も道も、カードと丸ごと同じ物だけ', () => {
  assert.equal(noahOpenKnown(rec('p1', A, true), cards), true);
  assert.equal(noahOpenKnown(rec('p1', A, true, { routeKey: 'someone@example.com#x' }), cards), false);
  assert.equal(noahOpenKnown(rec('p1', A, true, { want: 'out-call-me' }), cards), false);
});

void test('W-3 同じ人・同じ道は新しい 1 件だけ。入力の順を変えても同じ表', () => {
  const records = [
    rec('p1', A, true, { at: 1 }), rec('p1', A, false, { at: 5 }), rec('p2', A, true), rec('p2', A, false), rec('p3', A, true),
    ...['p1', 'p2', 'p3'].map((person) => rec(person, B, true)), ...['p1', 'p2', 'p3', 'p4'].map((person) => rec(person, C, false)),
  ];
  const rows = table(records);
  assert.deepEqual(rows.map((row) => row.want), [want(C), want(A), want(B)]);
  assert.deepEqual(rows[1].routes[0], { routeKey: route(A), people: 3, accepted: 1, rejected: 2 });
  assert.deepEqual(table([...records].reverse()), rows);
});

// 消えた道が無い型（C）・消えた道がある型（A。道が 2 つ）・消えた道がある型（B。道が 1 つ）
const mixed = () => table([
  ...['p1', 'p2', 'p3', 'p4'].map((person) => rec(person, A, person !== 'p4')),
  ...['p4', 'p5', 'p6'].map((person) => rec(person, A, false, { routeKey: route(B) })),
  ...['p1', 'p2', 'p3'].map((person) => rec(person, B, true)),
  ...['p1', 'p2', 'p3', 'p4', 'p5'].map((person) => rec(person, C, false)),
]);

void test('W-10 (a) 3 種類の文の数と、文の数字が、表と合う', () => {
  const rows = mixed();
  const uses = noahDataUses(rows, cards, Infinity);
  const count = (kind) => uses.filter((use) => use.kind === kind).length;
  assert.equal(count('unsolved'), rows.filter((row) => row.routes.every((item) => item.accepted === 0)).length);
  assert.equal(count('solved'), rows.filter((row) => row.routes.some((item) => item.accepted > 0)).length);
  assert.equal(count('compare'), rows.filter((row) => row.routes.length >= 2).length);
  assert.deepEqual(uses.map((use) => use.text), [
    '「時刻表」の困りごと: 5 人が困っていますが、消えた道がまだありません。作ると使われるかもしれません。',
    '「会社さがし」の困りごと: この困りごとは、6 人のうち 3 人が、この道で消えました。',
    '「登記しらべ」の困りごと: この困りごとは、3 人のうち 3 人が、この道で消えました。',
    '「会社さがし」と「登記しらべ」は、同じ困りごとで試されています。比べられます。',
  ]);
  assert.deepEqual(noahDataUses(rows, cards), uses.slice(0, NOAH_OPEN_DATA_LIMITS.uses), '既定では 3 つまで');
  assert.deepEqual(noahDataUses([...rows].reverse(), cards, Infinity), uses, '同じ表からは同じ文');
});

void test('W-10 消えた人がいる道は、見込みが低くても「消えた道」に数える', () => {
  const people = Array.from({ length: 20 }, (_, i) => `q${i}`);
  const rows = table([
    ...people.map((person, i) => rec(person, A, i === 0)),
    ...people.slice(0, 3).map((person) => rec(person, A, false, { routeKey: route(B) })),
  ]);
  assert.equal(rows[0].routes[0].routeKey, route(A));
  assert.deepEqual(noahDataUses(rows, cards).map((use) => use.kind), ['solved', 'compare']);
});

void test('W-10 (b) 行が 0 の時の文', () => {
  assert.deepEqual(noahDataUses([], cards), []);
  assert.equal(NOAH_DATA_USES_EMPTY, 'まだ計算できるだけの記録がありません');
});

void test('W-10 (c)(d) 英数字の印・金額・約束の言葉が 0 件（名前が引けない時も）', () => {
  const texts = [...noahDataUses(mixed(), cards, Infinity), ...noahDataUses(mixed(), [], Infinity)].map((use) => use.text).concat(NOAH_DATA_USES_EMPTY, NOAH_OPEN_DATA_TERMS);
  assert.ok(texts.some((text) => text.includes('名前の分からない道具')));
  for (const text of texts) {
    assert.doesNotMatch(text, /[A-Za-z#]/, text);
    assert.doesNotMatch(text, /売れ|稼げ|儲か|もうか|必ず|絶対|保証|約束|収入|[¥￥$＄€]|\d\s*(?:円|ドル)/u, text);
  }
});

void test('W-10 本物のカードでも、型の印と道の鍵が文に出ない', () => {
  const real = JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards;
  const records = real.filter((item) => noahPartCapability(item)).flatMap((item, i) => ['p1', 'p2', 'p3'].map((person) => rec(person, item, i % 2 === 0)));
  const rows = noahOpenPainTable(records);
  assert.equal(rows.length, records.length / 3);
  const uses = noahDataUses(rows, undefined, Infinity);
  assert.equal(uses.length, rows.length);
  for (const use of uses) {
    assert.ok(!use.text.includes(use.want) && !use.routeKeys.some((key) => use.text.includes(key)), use.text);
    assert.doesNotMatch(use.text, /\b(?:in|out)-[a-z0-9]|mcp-registry:|名前の分からない道具|[¥￥$＄€]\s*\d|\d\s*円/u);
  }
});

void test('W-11 用: 1 つの道に当たる文だけを選ぶ', () => {
  const uses = noahDataUses(mixed(), cards, Infinity);
  assert.deepEqual(noahDataUsesForRoute(uses, route(B)).map((use) => use.kind), ['solved', 'compare']);
  assert.deepEqual(noahDataUsesForRoute(uses, route(C)).map((use) => use.kind), ['unsolved']);
  assert.deepEqual(noahDataUsesForRoute(uses, 'x#y'), []);
});

void test('W-7 https でない物・条件が空の物・確かめた日が無い物を落とす', () => {
  const good = { name: '見本', url: 'https://example.com/data', holder: '見本の持ち主', license: '見本の条件', checkedAt: '2026-12-25', for: '見本の成果' };
  const bad = [{ url: 'http://example.com/data' }, { url: 'javascript:alert(1)' }, { url: 'x' }, { license: '' }, { license: '  ' }, { license: undefined },
    { checkedAt: undefined }, { checkedAt: '2026-02-31' }, { checkedAt: 'きのう' }, { name: '' }].map((change) => ({ ...good, ...change }));
  assert.deepEqual(noahOpenDatasets({ datasets: [...bad, null, 'x', { ...good, file: 'a.csv' }] }), [good]);
  for (const raw of [null, {}, [], 'x']) assert.deepEqual(noahOpenDatasets(raw), []);
});

void test('W-7 データの全部の件に、元の頁・利用の条件・確かめた日がある', () => {
  const raw = JSON.parse(readFileSync(new URL('../data/eve-open-datasets.json', import.meta.url), 'utf8'));
  assert.equal(raw.schema, 'eve-open-datasets/1');
  assert.ok(Array.isArray(raw.datasets));
  assert.equal(noahOpenDatasets().length, raw.datasets.length, '落ちる件を、データに入れない');
});
