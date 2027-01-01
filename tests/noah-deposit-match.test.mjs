// 作業票 417 の 3.7。売り場と銀行の書き出しを端末の中だけで照らす。同じ入金を 2 回数えない。読めない行を 0 円にしない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import { noahDepositColumns, noahDepositMatch, noahDepositRows, noahDepositTable, noahDepositText } from '../lib/noah-deposit-match.ts';

const read = (kind, ...texts) => {
  const files = texts.map((text, i) => ({ name: `${kind}-${i + 1}.csv`, table: noahDepositTable(text, kind) }));
  return noahDepositRows(files, noahDepositColumns(files[0].table.header, kind));
};
const bank = (...rows) => 'お知らせ,,,\n口座,普通,***,\n日付,内容,出金金額(円),入金金額(円)\n' + rows.join('\n');
const sales = (...rows) => '振込日,サービス名,振込額,振込番号\n' + rows.join('\n');

void test('見出しの前の行を飛ばし、列を名前から当てる。別の名前の銀行も読む', () => {
  const table = noahDepositTable(bank('2026/12/28,フリコミ,,"5,000"'), 'bank');
  assert.deepEqual(table.header, ['日付', '内容', '出金金額(円)', '入金金額(円)']);
  assert.equal(table.rows[0].line, 4);
  for (const [text, amountYen, date] of [
    ['取引日,入出金(円),取引後残高(円),入出金内容\n20261228,5000,9000,フリコミ\n20261229,-300,8700,カイモノ', 5000, '2026-12-28'],
    ['年月日,お引出し,お預入れ,お取り扱い内容,残高\n2026/12/8,,"5,000",フリコミ,1', 5000, '2026-12-08'],
    ['日付,摘要,摘要内容,支払い金額,預かり金額,差引残高\n2026年12月28日,振込,ア,,¥5,1', 5, '2026-12-28'],
  ]) {
    const got = read('bank', text);
    assert.deepEqual(got.rows.map((r) => [r.date, r.amountYen]), [[date, amountYen]]);
    assert.equal(got.unreadable.length, 0);
  }
});

void test('列を当てられない時は、選んでもらうまで読まない', () => {
  const table = noahDepositTable('A,B,C\n2026/12/28,x,5000', 'bank');
  const columns = noahDepositColumns(table.header, 'bank');
  assert.deepEqual([columns.date, columns.amount], [null, null]);
  assert.throws(() => noahDepositRows([{ name: 'a', table }], columns), /列を選んで/u);
  assert.equal(noahDepositRows([{ name: 'a', table }], { date: 0, amount: 2, text: 1, id: null }).rows[0].amountYen, 5000);
  assert.throws(() => noahDepositTable('ただの文章です', 'bank'), /表として読めません/u);
});

void test('Shift_JIS と UTF-8 を読む。どちらでも無い物は、文字化けのまま進めない', () => {
  // 「日付」の Shift_JIS。
  assert.equal(noahDepositText(Uint8Array.from([0x93, 0xfa, 0x95, 0x74])), '日付');
  assert.equal(noahDepositText(new TextEncoder().encode('\ufeff日付')), '日付');
  assert.throws(() => noahDepositText(Uint8Array.from([0xff, 0xfe, 0xff])), /文字を読めません/u);
  assert.throws(() => noahDepositText(new Uint8Array(2_000_001)), /大きすぎます/u);
});

void test('読めない行を 0 円にせず、行の番号で出す。出金と合計の行は、入金ではない', () => {
  const got = read('bank', bank('2026/12/28,A,,約五千', '13月,B,,5000', '2026/02/30,C,,5000', '2026/12/28,D,300,', '2026/12/28,E,,0', ',合計,,', '2026/12/28,F,,5000.00', '2026/12/28,G,,5000.5'));
  assert.deepEqual(got.unreadable.map(({ line, reason }) => [line, reason]), [[4, 'amount'], [5, 'date'], [6, 'date'], [11, 'amount']]);
  assert.deepEqual(got.rows.map((r) => r.text), ['F']);
  assert.equal(got.skipped, 3);
});

void test('月の重なる書き出しを足しても、同じ入金を 2 回数えない。本当に 2 回あった入金は 2 つ', () => {
  const twice = bank('2026/12/28,A,,500', '2026/12/28,A,,500', '2026/12/27,B,,700');
  const got = read('bank', twice, bank('2026/12/28,A,,500', '2026/12/29,C,,900'));
  assert.deepEqual(got.rows.map((r) => r.amountYen).sort((a, b) => a - b), [500, 500, 700, 900]);
  assert.equal(got.repeated, 1);
  assert.equal(read('bank', twice, twice).rows.length, 3);
});

void test('同じ番号は 1 つ。同じ番号で中身が違う時は、どちらも数えない', () => {
  const got = read('sales', sales('2026/12/28,X,500,N1', '2026/12/28,X,500,N1', '2026/12/28,X,500,N2', '2026/12/28,X,900,N2'));
  assert.deepEqual(got.rows.map((r) => r.id), ['N1']);
  assert.equal(got.repeated, 1);
  assert.deepEqual(got.unreadable.map((r) => [r.line, r.reason]), [[5, 'id'], [4, 'id']]);
});

const match = (s, b) => { const out = noahDepositMatch(read('sales', sales(...s)).rows, read('bank', bank(...b)).rows); return { ...out, pairs: out.matched.map((m) => [m.sale.id, m.deposit.text]) }; };
void test('額が同じで、日が近く、相手が 1 つに決まる時だけ合ったと言う', () => {
  const got = match(['2026/12/20,X,5000,N1', '2026/12/20,Y,800,N2'], ['2026/12/21,D1,,5000', '2026/12/28,D2,,800', '2026/12/21,給与,,200000']);
  assert.deepEqual(got.pairs, [['N1', 'D1']]);
  assert.equal(got.matchedYen, 5000);
  assert.deepEqual(got.missing.map((r) => r.id), ['N2'], '8 日後は、合った事にしない');
  assert.deepEqual(got.others.map((r) => r.text), ['D2', '給与']);
  assert.deepEqual(match(['2026/12/20,X,5000,N1'], ['2026/12/19,D1,,5000']).pairs, [], '振込の日より前の入金は、別の物');
});

void test('同じ額が続く時は、決まる物だけを決める', () => {
  assert.deepEqual(match(['2026/12/01,X,5000,N1', '2026/12/05,X,5000,N2'], ['2026/12/02,D1,,5000', '2026/12/06,D2,,5000']).pairs, [['N1', 'D1'], ['N2', 'D2']], '1 つに決まる方から');
  for (const [s, b] of [
    [['2026/12/01,X,5000,N1', '2026/12/01,Y,5000,N2'], ['2026/12/02,D1,,5000']],
    [['2026/12/01,X,5000,N1'], ['2026/12/02,D1,,5000', '2026/12/03,D2,,5000']],
    [['2026/12/01,X,5000,N1', '2026/12/01,Y,5000,N2'], ['2026/12/02,D1,,5000', '2026/12/03,D2,,5000']],
  ]) {
    const got = match(s, b);
    assert.deepEqual([got.pairs, got.matchedYen, got.unclear.length, got.others.length], [[], 0, s.length, 0]);
  }
});

void test('額が少し違う物は、合った事にせず、差を出す', () => {
  const got = match(['2026/12/20,X,5000,N1'], ['2026/12/21,D1,,4780']);
  assert.deepEqual([got.pairs.length, got.matchedYen, got.different[0].differenceYen, got.others.length], [0, 0, 220, 0]);
  assert.equal(match(['2026/12/20,X,5000,N1'], ['2026/12/21,D1,,4780', '2026/12/21,D2,,4900']).missing.length, 1, '近い入金が 2 つなら、決めない');
  assert.equal(match(['2026/12/20,X,300,N1'], ['2026/12/21,D1,,100']).missing.length, 1, '額の半分より大きい差は、近いと言わない');
});

void test('どの売上も、どの入金も、ちょうど 1 か所にだけ出る', () => {
  let seed = 7;
  const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let round = 0; round < 200; round++) {
    const row = (prefix, i) => ({ key: prefix + i, file: 'f', line: i, date: `2026-12-${String(1 + next(20)).padStart(2, '0')}`, amountYen: 100 * (1 + next(6)), text: '', id: '' });
    const s = Array.from({ length: next(9) }, (_, i) => row('s', i)), d = Array.from({ length: next(9) }, (_, i) => row('d', i));
    const got = noahDepositMatch(s, d);
    const sold = [...got.matched.map((m) => m.sale), ...got.unclear, ...got.different.map((m) => m.sale), ...got.missing].map((r) => r.key);
    assert.equal(sold.length, s.length);
    assert.deepEqual(new Set(sold), new Set(s.map((r) => r.key)));
    const paid = [...got.matched.map((m) => m.deposit), ...got.different.map((m) => m.deposit), ...got.others].map((r) => r.key);
    assert.equal(new Set(paid).size, paid.length);
    assert.ok(got.unclear.length || paid.length === d.length);
  }
});

void test('通信も保存もしない', () => {
  for (const file of ['lib/noah-deposit-match.ts', 'components/noah-deposit-match.tsx']) {
    assert.doesNotMatch(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), /\bfetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB/u);
  }
});

const file = (name, text) => ({ name, arrayBuffer: async () => new TextEncoder().encode(text).buffer });
void test('画面: 2 つの CSV を選ぶと、入金候補の合計・決まらない物・読めない行が出る。通信はしない', async () => {
  const ui = screen({ fetch: () => assert.fail('通信しない') });
  const page = ui.mount('components/noah-deposit-match.tsx', {});
  const pick = async (at, ...files) => {
    await page.find('input')[at].props.onChange({ target: { files } });
    await page.flush();
  };
  await pick(0, file('uriba.csv', sales('2026/12/20,X,5000,N1', '2026/12/20,Y,800,N2', 'あす,Z,900,N3')));
  assert.doesNotMatch(page.text(), /入金候補の合計/u, '片方だけでは、照らさない');
  await pick(1, file('ginko.csv', bank('2026/12/21,D1,,5000')));
  const text = page.text();
  assert.match(text, /入金候補の合計 [¥￥]5,000/u);
  assert.match(text, /入金の候補（1）/u);
  assert.doesNotMatch(text, /口座に入ったと確かめられた額/u);
  assert.match(text, /まだ入金が見つからない物（1）/u);
  assert.match(text, /uriba\.csv · 4 行目 · 日付が読めません/u);
  // 金額の列を外すと、照合の結果を消す（古い数字を残さない）。
  const amount = page.find('select')[1];
  await page.change(amount, '');
  assert.doesNotMatch(page.text(), /入金候補の合計/u);
  assert.match(page.text(), /列を選んでください/u);
  await pick(1, file('a.csv', bank('2026/12/21,D1,,5000')), file('b.csv', '取引日,入金額\n2026/12/21,1'));
  assert.match(page.text(page.find('p').find((node) => node.props.role === 'alert')), /見出しの違うファイル/u);
});
