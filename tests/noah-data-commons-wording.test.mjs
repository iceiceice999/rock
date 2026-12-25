// 作り手のつながりと、集めたデータについての、画面の文の検査。
// 決まり: docs/precedents/rulings/noah-data-commons.md の R-04（画面の言葉は「つながる」。「子会社」「合併」と書かない）と、
// R-06（データの売り場は作らない。値段も入口も置かない）。受入の条件は、同じ記録の 8 章の 6 と 8。
//
// 読むのは、画面に出る文字だけ（文字列・テンプレート・JSX の文・画面の文の辞書）。注釈は読まない。
// 落ちた時は、出たファイルと行の文を直す。例外は足さない。
// 値段の入力欄と買うボタンは、画面に出る言葉で見つける。言葉の無い欄や、別の言い方までは分からない。
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { copyFromSource } from '../scripts/check-noah-wording.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const SOURCE = /\.(?:tsx?|jsx?|mjs)$/u;

/** 「売りません」「買えません」「売らない」のような打ち消しは、当てない。 */
const NOT = '(?!ま?せん|な[いくか])';
const DATA = 'データ(?:セット)?';
const RULES = [
  { id: 'company', pattern: /子会社|合併(?!症)|\bsubsidiar(?:y|ies)\b|\bmergers?\b/giu },
  { id: 'data-shop', pattern: new RegExp(`${DATA}(?:の)?(?:売り場|売場|販売所|マーケット|の?ショップ)|\\bdata (?:marketplace|shop|store for sale)\\b`, 'giu') },
  {
    id: 'data-trade',
    pattern: new RegExp(`${DATA}(?:を|が|も)(?:買(?:う|い(?:ます|たい|取)|え(?:る|ます))|売(?:る|り(?:ます|たい|に出)|れ(?:る|ます))|(?:購入|販売)(?:す(?:る|れば)|します|でき(?:る|ます)|$))${NOT}|\\b(?:buy|sell|purchase) (?:this |the |your )?data(?:set)?s?\\b`, 'giu'),
  },
  { id: 'data-price', pattern: new RegExp(`${DATA}の(?:値段|価格|販売価格|購入|販売)|${DATA}に値段を(?:付|つ)け${NOT}|\\bdata(?:set)? price\\b|\\bprice of (?:the |this |your )?data(?:set)?\\b`, 'giu') },
];

function findWords(text) {
  // 日本語の文は、文字の間の空白を詰めてから見る（「合 併」や、改行で切れた文も見つける）。
  const plain = text.normalize('NFKC').replace(/(?<=[\u3040-\u30ff\u3400-\u9fff])\s+(?=[\u3040-\u30ff\u3400-\u9fff])/gu, '');
  return RULES.flatMap(({ id, pattern }) => [...plain.matchAll(pattern)].map((match) => ({ id, match: match[0] })));
}

function walk(path) {
  return readdirSync(join(root, path), { withFileTypes: true }).flatMap((entry) => {
    const child = `${path}/${entry.name}`;
    if (entry.isDirectory()) return walk(child);
    return entry.isFile() && SOURCE.test(entry.name) ? [child] : [];
  });
}

/** 見る場所は固定: Noah と Eve の画面、Noah と Eve の部品、画面の文の辞書。 */
function screenFiles() {
  const pages = ['app/noah', 'app/eve'].filter((path) => existsSync(join(root, path))).flatMap(walk);
  const components = walk('components').filter((path) => /^components\/(?:noah|eve)-/u.test(path));
  const words = readdirSync(join(root, 'lib')).filter((name) => /^(?:noah|eve)-i18n[^/]*\.ts$/u.test(name)).map((name) => `lib/${name}`);
  return { pages, components, words };
}

const groups = screenFiles();
const files = [...groups.pages, ...groups.components, ...groups.words];

const hits = files.flatMap((file) => {
  const seen = new Set();
  return copyFromSource(file, readFileSync(join(root, file), 'utf8'))
    .flatMap(({ text, line }) => findWords(text).map((hit) => ({ ...hit, file, line })))
    .filter(({ id, match, line }) => {
      const key = `${id}:${match}:${line}`;
      return !seen.has(key) && Boolean(seen.add(key));
    });
});
const report = (ids) => hits.filter(({ id }) => ids.includes(id)).map(({ file, line, match }) => `${file}:${line}: 「${match}」`);

void test('the check reads pages, components and the wording dictionaries', () => {
  for (const [name, list] of Object.entries(groups)) assert.ok(list.length > 0, `${name} のファイルが 0 件です。見る場所を確かめてください。`);
  assert.ok(groups.components.includes('components/noah-ready-detail.tsx'));
  assert.ok(groups.pages.includes('app/noah/engineering/combinations/page.tsx'));
});

void test('forbidden words are found, and denials are not', () => {
  const ids = (text) => [...new Set(findWords(text).map(({ id }) => id))];
  for (const text of ['Noah の子会社になる', '作り手どうしの合併', '合 併', 'Become a subsidiary']) assert.deepEqual(ids(text), ['company'], text);
  for (const text of ['データ売り場', 'データの売り場', 'データセット売り場', 'Data marketplace']) assert.deepEqual(ids(text), ['data-shop'], text);
  for (const text of ['データを買う', 'データを売る', 'このデータを購入', 'データを販売する', 'データが買えます', 'Buy this data']) assert.deepEqual(ids(text), ['data-trade'], text);
  for (const text of ['データの値段', 'データの価格（円）', 'データに値段を付ける', 'Data price']) assert.deepEqual(ids(text), ['data-price'], text);
  for (const text of [
    'みんながつながる', 'データを売りません', 'データは売らない', 'データを販売しません', 'データを購入できません', '成果データを保存する',
    'データを取る', 'Agent を売る', '合併症', 'このデータで次を作る',
  ]) assert.deepEqual(ids(text), [], text);
  // 途中に要素が挟まる文も読む。注釈は、画面の文ではないので読まない。
  const copy = copyFromSource('x.tsx', "// 子会社\nexport const A = () => <p>データを<b>買う</b></p>;");
  assert.deepEqual([...new Set(copy.flatMap(({ text }) => ids(text)))], ['data-trade']);
});

void test('screens never call the connection of makers a subsidiary or a merger (R-noah-data-commons-04)', () => {
  assert.deepEqual(report(['company']), []);
});

void test('screens have no data shop, no data price and no way to buy or sell data (R-noah-data-commons-06)', () => {
  assert.deepEqual(report(['data-shop', 'data-trade', 'data-price']), []);
});
