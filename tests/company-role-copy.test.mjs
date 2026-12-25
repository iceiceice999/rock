// 会社の説明の文が 1 つにそろっている事の検査（R-company-role-01・02・03・10）。
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const TEXT = /\.(?:tsx?|jsx?|mjs|cjs|mdx?|json|css|html|txt|svg)$/u;

/** 会社の説明の文（R-company-role-01）。画面は lib/noah-storefront.ts の NOAH_COMPANY_ROLE を読む。 */
const ROLE = 'Eve は Agent をビルドする道具。Noah は Agent の名義と取引を記録する場';
const ROLE_PART = /ビルドする道具|名義と取引を記録する場/gu;

/** 使わない言い方。理由: 事実と違うから。 */
const OLD = [
  /ビルドを?(?:する|している|してる|した)?だけの(?:会社|企業)/gu,
  /ビルド(?:する|している|してる)(?:会社|企業)/gu,
  /管理(?:を|は)?(?:しない|していない|してない)(?:会社|企業)/gu,
  /管理(?:を)?(?:する|している|してる)(?:会社|企業)(?:では|じゃ)(?:ない|なく|ありません)/gu,
  /お金(?:を|は)(?:一切|いっさい)?お?預かり(?:いた)?(?:しません|ません)/gu,
  /お金を(?:一切|いっさい)?預からない/gu,
];

/** 会社の名前の別の綴りと、登記の名前だと言う文（R-company-role-10）。ドメインと製品名は別の物。 */
const OTHER_NAME = [
  /avocado(?![-_ ]?mini)/giu,
  /avoado(?!\.si)/giu,
  /ア(?:ボ|ヴォ)[カガ]ド/gu,
  /登記(?:上|どおり|通り|された|した)?の?(?:会社の?|正式な?)?(?:名前|名称|社名|綴り|つづり)/gu,
  /商号/gu,
  /(?:legal|registered)(?:company|entity|business)?name/giu,
];

/** 空白・改行・かぎかっこ・太字の印・タグを外してから当てる。 */
const withoutTags = (text) => { let before; do { before = text; text = text.replace(/<\/?[a-z][^<>]*>/giu, ''); } while (text !== before); return text; };
const squeeze = (text) => withoutTags(text.normalize('NFKC')).replace(/[\s「」『』*]+/gu, '');
const find = (patterns, text) => { const plain = squeeze(text); return patterns.flatMap((pattern) => [...plain.matchAll(pattern)].map((hit) => hit[0])); };
const findOld = (text) => find(OLD, text);
const findOtherName = (text) => find(OTHER_NAME, text);
/** 会社の説明の文の全体を外した後に残る、文の一部。残れば、決めた文と違う説明がある。 */
const findPartial = (text) => [...squeeze(text).replaceAll(squeeze(ROLE), '').matchAll(ROLE_PART)].map((hit) => hit[0]);

const filesUnder = (dir) => readdirSync(new URL(`${dir}/`, root), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && TEXT.test(entry.name))
  .map((entry) => `${entry.parentPath}/${entry.name}`);
const publicFiles = () => {
  const groups = { app: filesUnder('app'), components: filesUnder('components') };
  for (const [dir, files] of Object.entries(groups)) assert.ok(files.length > 100, `${dir} was read`);
  return [new URL('README.md', root).pathname, ...groups.app, ...groups.components];
};

const MARK = '2026-12-11 の決定で置き換え';
/** 置き換えの印を置いた設計書と、印の数。 */
const DOCS = [['docs/noah/agent-market.md', 3], ['docs/services/noah-deep-bridge.md', 1], ['docs/noah/legal-questions.md', 1]];

void test('wrong company descriptions are found in their usual written forms', () => {
  for (const text of [
    'ビルドするだけの会社', 'ビルドしているだけの会社です', 'ビルドしてるだけの会社', 'ビルドだけの会社', 'ビルドする<strong>だけ</strong>の会社', 'ビルドするだけの\n  会社',
    '「Agent をビルドする会社」として出す', 'Agent をビルドしている会社です',
    '管理しない会社', '管理をしない会社', '管理していない会社', 'エージェントを管理する会社ではなく', '管理している会社ではありません',
    'お金を預かりません', 'お金は預かりません', 'お金を一切預かりません', 'お金をお預かりしません', 'お金を預からない会社',
  ]) assert.ok(findOld(text).length > 0, text);
});

void test('the current description and ordinary sentences are not flagged', () => {
  for (const text of [
    `${ROLE}。`, 'ビルドするだけで使えます', 'Agent を管理する', '管理する会社を選ぶ',
    'お金を預かります', 'Noah は代金を預かりません。', 'マイナンバーは預からない',
  ]) assert.deepEqual(findOld(text), [], text);
});

void test('README, app and components do not use a wrong company description', () => {
  assert.deepEqual(publicFiles().flatMap((file) => findOld(readFileSync(file, 'utf8')).map((hit) => `${file}: ${hit}`)), []);
});

void test('README, app and components describe the company only with the full sentence', () => {
  for (const text of [`${ROLE}。`, 'Eve は **Agent をビルドする道具**。\nNoah は Agent の名義と取引を記録する場。', '{t(NOAH_COMPANY_ROLE)}']) assert.deepEqual(findPartial(text), [], text);
  for (const text of ['Eve は Agent をビルドする道具です', 'Noah は、名義と取引を記録する場です', `${ROLE}。Eve はビルドする道具`]) assert.ok(findPartial(text).length > 0, text);
  assert.deepEqual(publicFiles().flatMap((file) => findPartial(readFileSync(file, 'utf8')).map((hit) => `${file}: ${hit}`)), []);
});

void test('the shared constant holds the same sentence', (t) => {
  const source = read('lib/noah-storefront.ts');
  // 定数の名前が現れたら、必ず下の比べ方が効く。
  if (!source.includes('NOAH_COMPANY_ROLE')) { t.skip('NOAH_COMPANY_ROLE is not in lib/noah-storefront.ts on this branch yet'); return; }
  const value = /export const NOAH_COMPANY_ROLE\s*(?::\s*string\s*)?=\s*(['"`])(.*?)\1/u.exec(source)?.[2];
  assert.equal(value, ROLE);
});

void test('design documents carry the replaced description with its date and no wrong one', () => {
  for (const [file, count] of DOCS) {
    const text = read(file), lines = text.split('\n');
    const marks = lines.flatMap((line, at) => (line.includes(MARK) ? [at] : []));
    assert.ok(marks.length >= count, `${file}: marks`);
    // 文は、印と同じ行か、すぐ上の行に置く。
    for (const at of marks) assert.ok(lines.slice(Math.max(0, at - 1), at + 1).some((line) => line.includes(ROLE)), `${file}:${at + 1}`);
    assert.deepEqual(findOld(text), [], file);
  }
  const market = read('docs/noah/agent-market.md').split('\n').find((line) => line.includes('払う物は、使った分だけにします'));
  assert.match(market ?? '', /Noah の料金は、もともと使った分で取る形だから/u);
  assert.doesNotMatch(market ?? '', /ファンド/u);
  const bridge = read('docs/services/noah-deep-bridge.md').split('\n').find((line) => line.startsWith('| たずねる所 |'));
  assert.match(bridge ?? '', /本人の端末から直接.*会社が言葉を見ないため/u);
});

void test('section 8.3 says the choice is by Claude and can be changed later', () => {
  const text = read('docs/noah/model-shelf-design-20261211.md');
  const start = text.indexOf('\n### 8.3 ');
  assert.ok(start >= 0, 'section 8.3 exists');
  const section = text.slice(start + 1).split(/\n#{2,3} /u)[0];
  assert.match(section, /Claude の決め/u);
  assert.match(section, /本人が後で変えられ/u);
});

void test('new outward text uses no other company spelling and claims no registered name', () => {
  for (const text of ['Avocado LLC', 'avocado が運営', 'アボカド', 'avoado 社', '登記上の名前は', '登記どおりの綴り', '商号は', 'Registered company name']) assert.ok(findOtherName(text).length > 0, text);
  for (const text of ['avokado', 'https://avoado.si', 'avocado-mini', '名義の記録（家でいう登記簿）']) assert.deepEqual(findOtherName(text), [], text);
  const screens = ['lib/noah-i18n-engineering-eve.ts', 'lib/noah-i18n-public-labels.ts', 'lib/eve-agent-records.ts', 'components/noah-company-timeline.tsx', 'components/noah-personal-agents.tsx'];
  for (const file of screens) assert.deepEqual(findOtherName(read(file)), [], file);
  // 設計書は、置き換えの印を置いた行だけを見る。ほかの行は前の記録。
  for (const [file] of DOCS) for (const line of read(file).split('\n').filter((row) => row.includes(MARK))) assert.deepEqual(findOtherName(line), [], file);
  assert.deepEqual(findOtherName(ROLE), []);
});
