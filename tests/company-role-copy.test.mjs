// 会社の説明に、古い言い方（ビルドするだけの会社・管理しない会社・お金を預かりません）が戻らない事の検査。
// 決まり: docs/precedents/rulings/company-role.md の R-company-role-02 と、8 章の 2。
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const TEXT = /\.(?:tsx?|jsx?|mjs|cjs|mdx?|json|css|html|txt|svg)$/u;

/**
 * 見張るのは、会社の立場を言う文だけ。
 * 「代金を預かりません」（名義の売り買いの払い方の説明）は、別の決まり（R-noah-payments-01）で直すので、ここでは当てない。
 */
const OLD = [
  /ビルドを?(?:する|している|してる|した)?だけの(?:会社|企業)/gu,
  /管理(?:を|は)?(?:しない|していない|してない)(?:会社|企業)/gu,
  /管理(?:を)?(?:する|している|してる)(?:会社|企業)(?:では|じゃ)(?:ない|なく|ありません)/gu,
  /お金(?:を|は)(?:一切|いっさい)?お?預かり(?:いた)?(?:しません|ません)/gu,
  /お金を(?:一切|いっさい)?預からない/gu,
];
/** 空白・改行・かぎかっこ・太字の印・タグを外してから当てる。 */
const squeeze = (text) => text.normalize('NFKC').replace(/<\/?[a-z][^<>]*>/giu, '').replace(/[\s「」『』*]+/gu, '');
const findOld = (text) => { const plain = squeeze(text); return OLD.flatMap((pattern) => [...plain.matchAll(pattern)].map((hit) => hit[0])); };

const filesUnder = (dir) => readdirSync(new URL(`${dir}/`, root), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && TEXT.test(entry.name))
  .map((entry) => `${entry.parentPath}/${entry.name}`);

void test('the old company descriptions are found in their usual written forms', () => {
  for (const text of [
    'ビルドするだけの会社', 'ビルドしているだけの会社です', 'ビルドしてるだけの会社', 'ビルドだけの会社', 'ビルドする<strong>だけ</strong>の会社', 'ビルドするだけの\n  会社',
    '管理しない会社', '管理をしない会社', '管理していない会社', 'エージェントを管理する会社ではなく', '管理している会社ではありません',
    'お金を預かりません', 'お金は預かりません', 'お金を一切預かりません', 'お金をお預かりしません', 'お金を預からない会社',
  ]) assert.ok(findOld(text).length > 0, text);
});

void test('the current description and ordinary sentences are not flagged', () => {
  for (const text of [
    'Eve は Agent をビルドする道具。Noah は Agent の名義と取引を記録する場。', 'ビルドするだけで使えます', 'Agent を管理する', '管理する会社を選ぶ',
    'お金を預かります', 'Noah は代金を預かりません。', 'マイナンバーは預からない',
  ]) assert.deepEqual(findOld(text), [], text);
});

void test('README, app and components do not use the old company descriptions', () => {
  const groups = { app: filesUnder('app'), components: filesUnder('components') };
  for (const [dir, files] of Object.entries(groups)) assert.ok(files.length > 100, `${dir} was read`);
  const hits = [new URL('README.md', root).pathname, ...groups.app, ...groups.components]
    .flatMap((file) => findOld(readFileSync(file, 'utf8')).map((hit) => `${file}: ${hit}`));
  assert.deepEqual(hits, []);
});

void test('design documents that keep the old wording mark it as replaced nearby', () => {
  const kept = /ビルドするだけの会社|会社は「Agent をビルドする会社」として出す/u;
  const mark = '2026-12-11 の決定で置き換え';
  for (const [file, least] of [['docs/noah/agent-market.md', 3], ['docs/services/noah-deep-bridge.md', 1], ['docs/noah/legal-questions.md', 1]]) {
    const lines = read(file).split('\n');
    const old = lines.flatMap((line, at) => (kept.test(line) ? [at] : []));
    assert.ok(old.length >= least, `${file}: the earlier text is kept`);
    // 印は、同じ行か、すぐ下の 2 行までに置く。印のある行そのものは、置き換えの説明なので通る。
    for (const at of old) assert.ok(lines.slice(at, at + 3).some((line) => line.includes(mark)), `${file}:${at + 1}`);
  }
});
