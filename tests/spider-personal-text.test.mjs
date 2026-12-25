// Spider の、氏名・連絡先・住所・鍵を消す検査（W-eve-own-llm-data-2）。文の中の人・番号・住所は、全部作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectPersonalText, PERSONAL_TEXT_LIMIT } from '../toolkits/spider-guard/personal-text.mjs';

/** [文, 結果の文に残ってはいけない文字列…]。 */
const CASES = {
  電話: [
    ['電話は090-0000-0000です。', '0000'],
    ['電話は０９０－００００－００００です。', '0000', '００００'],
    ['携帯 090ー0000ー0000', '0000'],
    ['携帯 090 0000 0000', '0000'],
    ['携帯 090・0000・0000', '0000'],
    ['Tel.090.0000.0000', '0000'],
    ['電話09000000000まで', '0000'],
    ['代表（03）0000-0000 内線 1234', '0000', '1234'],
    ['0120-000-000 へ', '000'],
    ['+81 90-0000-0000', '0000', '81'],
    ['+81 (0)90-0000-0000', '0000', '81'],
    ['+819000000000', '0000'],
    ['Call 1-555-010-0000.', '0000', '555'],
    ['Call (555) 010-0000 now.', '0000', '555'],
    ['+44 20 0000 0000', '0000', '44'],
    // 日付のすぐ後ろの番号。
    ['2026-12-25 090-0000-0000', '0000'],
    ['5 090-0000-0000', '0000'],
    ['1.090-0000-0000', '0000'],
  ],
  メールとID: [
    ['メールは taro.sample+x@example.com です。', 'taro', 'sample', 'example.com'],
    ['連絡先ｔａｒｏ＠ｅｘａｍｐｌｅ．ｊｐまで', 'taro', 'example', 'ｔａｒｏ'],
    ['taro [at] example [dot] com', 'taro', 'example'],
    ['taro @ example.co.jp', 'taro', 'example'],
    ['ta\u200bro@example.com', 'ro@', 'example'],
    ['LINE ID: taro_test99', 'taro', 'test99'],
    ['LINEのIDはtaro-testです', 'taro', 'test'],
    ['インスタ taro_test99 を見て', 'taro', 'test99'],
    ['@taro_test に返信', 'taro_test'],
    ['https://x.com/taro_test99', 'taro', 'test99'],
  ],
  住所: [
    ['〒000-0000 東京都架空区見本町1-2-3 サンプルビル405号室', '000-0000', '見本町', '1-2-3', 'サンプル', '405'],
    ['郵便番号 0000000', '0000000'],
    ['東京都 架空区 見本町 1丁目2番地3号', '架空区', '見本町', '1丁目', '3号'],
    ['東京都架空区見本町一丁目二番三号', '架空区', '見本町', '一丁目', '三号'],
    ['架空市見本町12番地に届ける', '架空市', '見本町', '町12'],
    ['見本1-2-3に届ける', '見本', '1-2-3'],
    ['架空町三丁目4-5に住む', '架空町', '三丁目', '4-5'],
    ['住所: 架空の里 サンプル荘 12', '架空の里', 'サンプル', '荘 12'],
    ['Ship to 12 Sample Street, Apt 4, Mocktown, ZZ 00000.', 'Sample', 'Apt 4', 'Mocktown', '00000'],
    ['P.O. Box 123', '123'],
  ],
  氏名: [
    ['氏名：架空　花子', '架空', '花子'],
    ['名前: かくう はなこ', 'かくう', 'はなこ'],
    ['お名前は架空花子です。', '架空', '花子'],
    ['担当者：架空太郎（営業）', '架空', '太郎'],
    ['氏名 架空花子\n部署 営業', '架空', '花子'],
    // 見出しの後ろに、区切りの無い長い文が続く。
    [`氏名: 架空花子 ${'これは区切りの無い長い文'.repeat(6)}`, '架空', '花子'],
    ['架空花子さんに送る。', '架空', '花子'],
    ['架空 花子 様', '架空', '花子'],
    ['はなこさんとカクウくんです。', 'はなこ', 'カクウ'],
    ['代表取締役架空花子様', '架空', '花子'],
    ['架空花子（かくう はなこ）', '架空', 'はなこ', '花子'],
    ['佐藤が資料を作り、鈴木と田中太郎が確かめた。', '佐藤', '鈴木', '田中', '太郎'],
    ['私は架空花子と申します。', '架空', '花子'],
    ['My name is Jane Q. Sample.', 'Jane', 'Sample'],
    ['Dear Jane,\nthe draft is ready.\nBest regards,\nJohn Sample', 'Jane', 'John', 'Sample'],
    ['Mr. John Q. Sample and MS. SAMPLE', 'John', 'Sample', 'SAMPLE'],
    ['Name: Jane Sample', 'Jane', 'Sample'],
  ],
  鍵: [
    ['password: dummy,value99', 'dummy', 'value99'],
    ['パスワードはdummy1234です', 'dummy', '1234'],
    ['api_key="dummy-key-0001"', 'dummy-key'],
    [`token is ${'aB3'.repeat(14)}`, 'aB3aB3'],
    [`${'sk'}-${'x'.repeat(24)}`, 'xxxx'],
  ],
};

function check(text, values) {
  const result = inspectPersonalText(text);
  const shown = JSON.stringify(text);
  assert.equal(result.findings, 0, shown);
  assert.equal(result.complete, true, shown);
  for (const value of values) assert.ok(!result.text.includes(value), `${shown} に ${value} が残った: ${result.text}`);
  // 2 回かけても変わらない。
  assert.deepEqual(inspectPersonalText(result.text), result, shown);
}

for (const [kind, cases] of Object.entries(CASES)) {
  test(`${kind}: 消した後の文に残らず、残りは 0 件`, () => {
    for (const [text, ...values] of cases) check(text, values);
  });
}

test('何種類も混ざった文でも残らない', () => {
  const all = Object.values(CASES).flat();
  for (let i = 0; i < all.length; i++) {
    const picked = [0, 13, 29].map(step => all[(i + step) % all.length]);
    check(picked.map(([text]) => text).join('\n'), picked.flatMap(([, ...values]) => values));
  }
  const text = '佐藤健太郎さん（090-0000-0000、kentaro@example.jp）の住所は東京都架空区見本町1-2-3です。Contact: Jane Sample, jane@example.com, +1 555-010-0000。';
  check(text, ['佐藤', '健太郎', 'kentaro', '架空区', '見本町', 'Jane', 'Sample', 'jane', '0000', '555']);
});

test('氏名も連絡先も無い仕事の文は、1 文字も変えない', () => {
  for (const text of [
    '本日は2026年12月25日です。2026-12-25 10:30 に会議、2026/12/26 と 2026.12.27 は休み。',
    '期間は 2026-04-01 2026-05-01、または 12-25-2026 まで。',
    '金額は12,800円、合計 1,234,567 円、$8.88。',
    '商品番号 1234-5678-90 を10個、型番 123-4567 と SKU 000-1234 を3個。',
    '皆さん、お客様、皆様、取引先様、ご担当者様にお知らせします。',
    'お疲れ様です。お世話様です。たくさんのご意見をいただきました。',
    '基本仕様は前回と同様で、模様は多様です。商品サンプルを見る。',
    '市場調査を3件行い、区分1-2の結果を表にする。手順1-2-3を実施する。',
    '請求書を作り、合計を出した。担当は未定です。',
    'The report covers 3 items and costs $12.50. Version 1.2.3.4 is ready. The rate is 0.0123456789.',
    '@media print と @param と @types/node を直す。class name: button',
  ]) assert.deepEqual(inspectPersonalText(text), { complete: true, findings: 0, text });
});

test('消した所のほかは残る', () => {
  const { text } = inspectPersonalText('2026-12-25に架空花子様へ12,800円の請求書を送り、090-0000-0000に電話した。');
  for (const kept of ['2026-12-25', '12,800円の請求書を送り', '電話した']) assert.ok(text.includes(kept), text);
});

test('検査できない入力は、complete=false・text=null', () => {
  const stopped = { complete: false, findings: 0, text: null };
  const thrower = { toString() { throw new Error('読めない'); } };
  for (const value of [null, undefined, 1, true, {}, [], ['文'], new String('文'), thrower]) {
    assert.deepEqual(inspectPersonalText(value), stopped);
  }
  assert.equal(inspectPersonalText('。'.repeat(PERSONAL_TEXT_LIMIT)).complete, true);
  assert.deepEqual(inspectPersonalText('。'.repeat(PERSONAL_TEXT_LIMIT + 1)), stopped);
  // そろえると長くなる文字。元の長さは上限の中。
  assert.deepEqual(inspectPersonalText('㌔'.repeat(PERSONAL_TEXT_LIMIT / 2 + 1)), stopped);
  // detector.mjs が、候補が多すぎて途中で例外を出す入力。値は例外にも返り値にも出ない。
  assert.deepEqual(inspectPersonalText('a@example.com '.repeat(3_000)), stopped);
});

test('消した後に検知が残る時は、complete=false で件数を返す', () => {
  // 電話番号らしい数字が、くっついて 2 つ並ぶ。1 つ目を消すと、2 つ目が番号の形になる。
  const result = inspectPersonalText('This is Jane Sample0 9 0 0 0 0 0 0 0 0 0');
  assert.equal(result.complete, false);
  assert.ok(result.findings > 0);
});

test('上限の長さの、意地の悪い文でも、長く止まらない', () => {
  const units = [
    'a', 'A', 'あ', '山', 'ア', '1', '0', '一', '-', ' ', '\n', '(', '（', '「', '@', '市', '町', 'a市一', '東京都', '区号室', '町町氏名',
    'Aa ', '1 ', '1-', '0-', '0(', '1 Aa ', 'a@', 'a.', '山さん', '佐藤 ', '名前は', '氏名: ', 'name: ', 'Mr Aa ', '一丁目',
    'a="', 'a="\\', 'password=', '〔', '-----BEGIN PRIVATE KEY-----', 'aB3-',
  ];
  for (const unit of units) for (const tail of ['', ' x']) {
    const text = unit.repeat(PERSONAL_TEXT_LIMIT).slice(0, PERSONAL_TEXT_LIMIT - tail.length) + tail;
    const started = performance.now();
    inspectPersonalText(text);
    const ms = performance.now() - started;
    // 手元では、いちばん遅い形で 0.7 秒。混んだ機械の分だけ、余裕を持たせる。
    assert.ok(ms < 3_000, `${JSON.stringify(unit)}: ${Math.round(ms)} ms`);
  }
});
