// 作業票 417 の 3.4。注文の書き出しを端末の中だけで読み、届ける物だけを並べる。注文は全部、作り物。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import { noahOrderColumns, noahOrders, noahOrderTable } from '../lib/noah-order-todo.ts';

const read = (...texts) => {
  const files = texts.map((text, i) => ({ name: `${i + 1}.csv`, table: noahOrderTable(text) }));
  return noahOrders(files, noahOrderColumns(files[0].table.header));
};
const states = (got) => Object.fromEntries(got.orders.map((o) => [o.id, o.state]));

void test('支払いと発送の 2 列がある形: 行が分かれた注文を 1 件にまとめ、古い順に並べる', () => {
  const got = read(['Name,Email,Financial Status,Fulfillment Status,Created at,Lineitem quantity,Lineitem name,Shipping Name,Cancelled at',
    '#1003,a@example.test,paid,unfulfilled,2026-12-28 10:00:00 +0900,1,Card,Sample,', '#1001,b@example.test,paid,unfulfilled,2026-12-20 10:00:00 +0900,2,Sticker,Sample,',
    '#1001,b@example.test,,,,1,Card,,', '#1002,c@example.test,pending,unfulfilled,2026-12-21 10:00:00 +0900,1,Card,Sample,', '#1004,d@example.test,paid,fulfilled,2026-12-19,1,Card,Sample,',
    '#1005,e@example.test,paid,unfulfilled,2026-12-18,1,Card,Sample,2026-12-19', '#1006,f@example.test,refunded,unfulfilled,2026-12-18,1,Card,Sample,', '#1007,g@example.test,paid,partial,2026-12-17,3,Card,Sample,'].join('\n'));
  assert.deepEqual(states(got), { '#1001': 'ship', '#1002': 'wait', '#1003': 'ship', '#1004': 'done', '#1005': 'cancelled', '#1006': 'cancelled', '#1007': 'check' });
  assert.deepEqual(got.orders.filter((o) => o.state === 'ship').map((o) => o.id), ['#1001', '#1003']);
  assert.deepEqual(got.orders.find((o) => o.id === '#1001').items, [{ name: 'Sticker', count: 2 }, { name: 'Card', count: 1 }]);
  assert.doesNotMatch(JSON.stringify(got), /example\.test|Sample/u, '名前やメールは持ち出さない');
});

void test('様子の列が 1 つの形。見出しの前の行を飛ばす。知らない言葉・空・番号の無い行を、届ける物にしない', () => {
  const got = read('注文一覧,,,\n注文番号,注文日時,商品名,数量,ステータス\nA1,2026/12/20,型,1,未対応\nA2,2026/12/19,型,1,入金待ち\nA3,2026年12月18日,型,x,対応済\nA4,,型,1,謎の様子\nA5,2026/02/30,型,1,\n,2026/12/20,型,1,未対応\n');
  assert.deepEqual(states(got), { A1: 'ship', A2: 'wait', A3: 'done', A4: 'check', A5: 'check' });
  assert.deepEqual(got.unreadable, [{ file: '1.csv', line: 8 }]);
  assert.equal(got.orders.find((o) => o.id === 'A3').items[0].count, null); assert.equal(got.orders.find((o) => o.id === 'A5').date, null);
});

void test('支払いの列があるのに空なら、払われたと言わない。様子の列が無ければ、全部を確かめてもらう', () => {
  assert.deepEqual(states(read('注文番号,支払い状況,発送状況\n1,,未発送\n2,支払い済み,未発送\n3,支払い済み,')), { 1: 'check', 2: 'ship', 3: 'check' });
  assert.deepEqual(states(read('注文番号,商品名\n1,型')), { 1: 'check' });
});

void test('書き出しが重なっても 1 件。様子が違えば、どちらかを選ばず確かめてもらう', () => {
  const head = '注文番号,ステータス\n';
  const got = read(head + '1,未発送\n2,未発送', head + '1,未発送\n2,発送済み');
  assert.equal(got.orders.length, 2); assert.deepEqual(states(got), { 1: 'ship', 2: 'check' });
  assert.deepEqual(got.orders[1].words, ['未発送', '発送済み']);
});

void test('列を当てられない時は、選んでもらうまで読まない。通信も保存もしない', () => {
  const table = noahOrderTable('A,B,C\n9,型,未発送'), columns = noahOrderColumns(table.header);
  assert.equal(columns.id, null);
  assert.throws(() => noahOrders([{ name: 'a', table }], columns), /注文番号の列/u);
  assert.equal(noahOrders([{ name: 'a', table }], { ...columns, id: 0, item: 1, send: 2 }).orders[0].state, 'ship');
  assert.throws(() => noahOrderTable('ただの文章です'), /表として読めません/u);
  for (const file of ['lib/noah-order-todo.ts', 'components/noah-order-todo.tsx']) assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /\bfetch\(|localStorage|indexedDB|sendBeacon/u);
});

void test('画面: CSV を選ぶと、届ける注文の数と一覧が出る。読めないファイルを選び直すと、古い一覧は残らない', async () => {
  const ui = screen({ fetch: () => assert.fail('通信しない') }), page = ui.mount('components/noah-order-todo.tsx', {});
  const pick = async (...texts) => { await page.find('input')[0].props.onChange({ target: { files: texts.map((text, i) => ({ name: `${i}.csv`, arrayBuffer: async () => new TextEncoder().encode(text).buffer })) } }); await page.flush(); };
  await pick('注文番号,注文日,商品名,数量,お名前,ステータス\n1,2026/12/20,型,2,見本 太郎,未発送\n2,2026/12/20,型,1,見本 花子,変な様子');
  assert.match(page.text(), /届ける注文 1 件/u); assert.match(page.text(), /2026-12-20 · 1 · 型 × 2/u); assert.match(page.text(), /売り場で確かめる注文（1）/u);
  assert.doesNotMatch(page.text(), /太郎|花子/u);
  await pick('ただの文章です');
  assert.doesNotMatch(page.text(), /届ける注文 1 件/u); assert.match(page.text(), /表として読めません/u);
});
