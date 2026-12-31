import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { extractAnswer, readExtract } from '../lib/eve-extract.ts';
import { scoreExtract } from '../toolkits/eve-phone/extract-score.mjs';

const samples = JSON.parse(readFileSync(new URL('../toolkits/eve-phone/extract-hand.json', import.meta.url), 'utf8'));
const ask = { find: '購入品', fields: ['品名', '価格'] };

void test('手書き24問39行の正解をすべて原文から読み直せる', () => {
  assert.equal(samples.length, 24);
  let count = 0;
  for (const [, find, fields, text, want] of samples) {
    const read = readExtract({ find, fields }, text, extractAnswer(want));
    assert.deepEqual(read.rows.map(row => row.values), want, text);
    assert.equal(read.missing, 0);
    assert.deepEqual(scoreExtract(want, read), { itemsOk: want.length, extra: 0, all: true });
    count += want.length;
  }
  assert.equal(count, 39);
});

void test('元の24問の数量、搭乗口、金額を1件ずつ変えると、3件のみ不合格', () => {
  const changes = new Map([['12 months','2 months'], ['12号','2号'], ['298円','98円']]);
  let all = 0, missing = 0;
  for (const [, find, fields, text, want] of samples) {
    const answer = want.map(row => row.map(cell => changes.get(cell) ?? cell));
    const read = readExtract({ find, fields }, text, extractAnswer(answer));
    if (scoreExtract(want, read).all) all++;
    missing += read.missing;
  }
  assert.equal(all, 21);
  assert.equal(missing, 3);
});

void test('別行の価格は空欄にして品名の行を示す。行順を変えても同じ', () => {
  for (const text of ['りんご 298円\n牛乳 210円','牛乳 210円\nりんご 298円']) {
    const read = readExtract(ask, text, extractAnswer([['りんご','210円'],['牛乳','298円']]));
    assert.deepEqual(read, { missing: 2, rows: [
      { values: ['りんご',''], line: 'りんご 298円' },
      { values: ['牛乳',''], line: '牛乳 210円' },
    ] });
    assert.equal(scoreExtract([['りんご',''], ['牛乳','']], read).all, false);
  }
  assert.deepEqual(readExtract(ask, 'pears 4\napples 1', '[["pears","1"]]'),
    { missing: 1, rows: [{ values: ['pears',''], line: 'pears 4' }] });
});

void test('小数、桁区切り、全角、漢数字を途中で切らず、後続の独立した値も調べる', () => {
  for (const [text,part] of [['1.20','20'], ['1,200円','200円'], ['１５０円','１５'], ['十五块','五块']]) {
    const read = readExtract(ask, 'a ' + text, extractAnswer([['a',part]]));
    assert.equal(read.missing, 1);
    assert.deepEqual(read.rows[0].values, ['a','']);
  }
  const read = readExtract(ask, 'a 1300円 → 300円', '[["a","300円"]]');
  assert.equal(read.missing, 0);
  assert.equal(read.rows[0].values[1], '300円');
});

void test('正解と数や単位が違えば原文に両方あっても近似採点しない', () => {
  const matches = (got, expected) => scoreExtract([[expected]], { missing: 0, rows: [{ values: [got] }] }).all;
  for (const [got,expected] of [['4','14'], ['300円','1300円'], ['12','1.2'], ['12 months','12 days'], ['十五块','五块'], ['1 2','12']])
    assert.equal(matches(got, expected), false);
  assert.equal(matches('the 11th', '11th'), true);
  assert.equal(matches('２９８円','298円'), true);
  assert.equal(matches('the battery','battery'), true);
  assert.equal(scoreExtract([], readExtract(ask, 'none', '[["ghost","99"]]')).all, false);
});

const schedule = { find: '予約', fields: ['会場', '開始時刻'] };
const at = (text, time = '11時') => readExtract(schedule, text, extractAnswer([['南館', time]]));

void test('同じ行の別の会場と時刻を結ばない。正しい組は行内の順序に関係なく残る', () => {
  for (const text of ['南館は10時。北館は11時。', '南館 10時 北館 11時', '北館は11時、南館は10時。', '南館は10時。北館は11時。備考は後日。']) {
    assert.equal(at(text).missing, 1);
    assert.deepEqual(at(text).rows[0].values, ['南館', '']);
    const both = readExtract(schedule, text, extractAnswer([['南館','10時'],['北館','11時']]));
    assert.equal(both.missing, 0);
    assert.deepEqual(both.rows.map(r => r.values), [['南館','10時'],['北館','11時']]);
  }
});

void test('訂正は原文と対応づけ、訂正前の時刻を残さない', () => {
  for (const divider of ['\n', '']) {
    const text = '南館は10時。' + divider + '訂正です。開始は11時。';
    assert.deepEqual(at(text), {missing: 0, rows: [{values: ['南館','11時'], line: text}]});
    assert.equal(at(text,'10時').missing, 1);
  }
  assert.equal(at('南館は10時。\n訂正、開始は11時。').missing, 0);
  assert.equal(at('南館は10時。\n訂正です。開始は11時30分。','11時30分').missing, 0);
  assert.equal(at('南館は10時。\n訂正です。開始は11時30分。').missing, 1);
});

void test('対象の違う訂正・複数会場・空行・連続する訂正を勝手につなげない', () => {
  for (const text of ['南館は10時。\n訂正です。北館は11時。','南館は10時。訂正です。北館は11時。',
    '南館は10時。北館は12時。\n訂正です。開始は11時。','南館は10時。\n\n訂正です。開始は11時。',
    '南館は10時。\n北館は11時。','南館は10時。\n開始は11時。','南館は10時。\n訂正です。開始は11時。\n訂正です。開始は12時。']) {
    assert.equal(at(text).missing, 1, text);
  }
});

void test('独立した売価は同じ行でも別の根拠にする。桁区切りのカンマは保つ', () => {
  const text = '小箱は1,250円。大箱は2,500円。';
  assert.deepEqual(readExtract(ask,text,'[["大箱","1,250円"]]').rows[0].values, ['大箱','']);
  assert.deepEqual(readExtract(ask,text,'[["小箱","1,250円"]]').rows[0].values, ['小箱','1,250円']);
  assert.equal(at('北館は12時。\n南館は10時。\n訂正です。開始は11時。').missing, 1);
});

void test('経過時間から時刻を作らない。空白で区切った売価は混ぜない', () => {
  assert.equal(at('南館は10時間。', '10時').missing, 1);
  assert.equal(at('南館は１０時間。', '１０時').missing, 1);
  assert.equal(readExtract(ask, '小箱 298円 大箱 500円', '[["小箱","500円"]]').missing, 1);
});

void test('中国語・日本語の同じ種類の数量や日付を、句読点がなくても別の根拠にする', () => {
  const dates = { find: '行程', fields: ['場所', '日期'] };
  const quantities = { find: '買い物', fields: ['品物', '個数'] };
  const dateText = '北京九月十号 上海十月一号';
  const japaneseDateText = '東京3月4日 大阪5月6日';
  const quantityText = 'りんご2個 みかん3個';
  const chineseQuantityText = '苹果两个 香蕉三个';
  assert.equal(readExtract(dates, dateText, '[["北京","十月一号"],["上海","九月十号"]]').missing, 2);
  assert.equal(readExtract(dates, japaneseDateText, '[["東京","5月6日"],["大阪","3月4日"]]').missing, 2);
  assert.equal(readExtract(quantities, quantityText, '[["りんご","3個"],["みかん","2個"]]').missing, 2);
  assert.equal(readExtract(quantities, chineseQuantityText, '[["苹果","三个"],["香蕉","两个"]]').missing, 2);
  assert.equal(readExtract(dates, '北京九月十号 上午十点', '[["北京","九月十号"],["北京","上午十点"]]').missing, 0);
});

void test('日付・時刻の裸の構成部分は一つの記録に残す', () => {
  const ask = { find: '予定', fields: ['対象', '値'] };
  assert.equal(readExtract(ask, '会議 2026年 5月 3日', '[["会議","2026年 5月 3日"]]').missing, 0);
  assert.equal(readExtract(ask, '会議 10時 15分', '[["会議","10時 15分"]]').missing, 0);
  assert.equal(readExtract(ask, '入場は10時 受付は9時', '[["入場","10時"],["受付","9時"]]').missing, 0);
});

void test('数量と売価を同じ記録に残し、小数・千克と商品番号を混ぜない', () => {
  const ask = { find: '在庫', fields: ['商品', '量', '値段'] };
  const text = 'A-123 1.5kg 100円 B-456 2千克 200元';
  assert.equal(readExtract(ask, text, '[["A-123","2千克","200元"],["B-456","1.5kg","100円"]]').missing, 4);
  assert.equal(readExtract(ask, text, '[["A-123","1.5kg","100円"],["B-456","2千克","200元"]]').missing, 0);
});

void test('複数対象の後ろの訂正を、先頭の対象の更新値として使わない', () => {
  const text = '南館は10時。北館は12時。訂正です。開始は11時。';
  assert.equal(at(text, '11時').missing, 1);
  assert.equal(readExtract(schedule, text, '[["南館","10時"],["北館","12時"]]').missing, 0);
});

void test('項目の値だけを読点で並べた日付と時刻を分断しない', () => {
  const ask = { find: '会議', fields: ['対象', '年', '月', '日'] };
  assert.equal(readExtract(ask, '会議は2026年、5月、3日。', '[["会議","2026年","5月","3日"]]').missing, 0);
  assert.equal(readExtract({ find: '会議', fields: ['対象', '時', '分'] },
    '会議は10時、15分。', '[["会議","10時","15分"]]').missing, 0);
});
