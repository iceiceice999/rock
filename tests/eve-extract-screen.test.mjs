// 端末の中のエヴァの「文章から抜き出す」。欄の名前・表・コピー・CSV の式と、画面。通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import { extractCsv, extractTable, extractTsv, parseExtractFields } from '../lib/eve-extract-table.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';

const PANEL = 'components/eve-in-browser.tsx#EveInBrowserSwitch';
const TITLE = '文章から抜き出す（お試し）';
function panel({ state = 'on', extract = async () => ({ rows: [], missing: 0, full: false }), copied = [] } = {}) {
  const calls = [];
  const inside = { state, progress: 0, error: '', toggle() {}, retry() {}, allowsCloud: () => false,
    eve: () => ({ extract: (...args) => { calls.push(args); return extract(...args); } }) };
  const ui = screen({ navigator: { clipboard: { writeText: async text => { copied.push(text); } } }, fetch: async () => ({ status: 500 }) });
  const page = ui.mount(PANEL, { inside, disabled: false });
  page.render();
  return { page, calls, copied, sent: () => ui.calls ?? [] };
}
async function ask(page, { text = 'レシート\nりんご 298円\n牛乳 210円', find = '買った物', fields = '品物、値段' } = {}) {
  await page.change(page.find('textarea')[0], text);
  await page.change(page.find('input')[0], find);
  await page.change(page.find('input')[1], fields);
  await page.submit(page.find('form')[0]);
}

void test('欄の名前は 1〜6 個。多い時は、捨てずに断る', () => {
  assert.deepEqual(parseExtractFields('品物、個数、値段'), ['品物', '個数', '値段']);
  assert.deepEqual(parseExtractFields(' item , quantity，price '), ['item', 'quantity', 'price']);
  assert.deepEqual(parseExtractFields('品物、、値段、'), ['品物', '値段']);
  assert.throws(() => parseExtractFields('  '), /1〜6個/u);
  assert.throws(() => parseExtractFields('a,b,c,d,e,f,g'), /1〜6個/u);
});

void test('CSV は BOM と CRLF と引用符。表計算ソフトの式になる始まりは ' + "'" + ' を付ける', () => {
  const table = extractTable(['品物', '値段'], [{ values: ['=SUM(A1)', '-5'], line: '=SUM(A1) は "-5"' }, { values: ['@x', '+1'], line: '\t,2' }, { values: ['', '牛乳'], line: '' }], '元の行');
  assert.equal(extractCsv(table), '\uFEFF"品物","値段","元の行"\r\n"\'=SUM(A1)","\'-5","\'=SUM(A1) は ""-5"""\r\n"\'@x","\'+1","\'\t,2"\r\n"","牛乳",""\r\n');
  assert.equal(extractTsv(table), '品物\t値段\t元の行\n\'=SUM(A1)\t\'-5\t\'=SUM(A1) は "-5"\n\'@x\t\'+1\t\' ,2\n\t牛乳\t');
  assert.equal(extractTsv([['"a"\tb']]), '"""a"" b"');
});

void test('スイッチが入っている時だけ、抜き出しの欄が出る', () => {
  for (const state of ['checking', 'off', 'getting', 'missing']) assert.doesNotMatch(panel({ state }).page.text(), new RegExp(TITLE, 'u'), state);
  const { page } = panel();
  assert.match(page.text(), new RegExp(TITLE, 'u'));
  assert.match(page.text(), /お試しです。間違えることがあります。元の行と見比べてください。/u);
});

void test('入れた文と欄を、そのまま端末の中のエヴァへ渡し、表と元の行を出して、コピーできる', async () => {
  const rows = [{ values: ['りんご', '298円'], line: 'りんご 298円' }, { values: ['牛乳', ''], line: '牛乳 210円' }];
  const { page, calls, copied } = panel({ extract: async () => ({ rows, missing: 2, full: false }) });
  await ask(page);
  assert.equal(JSON.stringify(calls[0].slice(0, 3)), JSON.stringify(['レシート\nりんご 298円\n牛乳 210円', '買った物', ['品物', '値段']]));
  assert.deepEqual(page.find('th').map(node => page.text(node)), ['品物', '値段', '元の行']);
  assert.deepEqual(page.find('td').map(node => page.text(node)), ['りんご', '298円', 'りんご 298円', '牛乳', '—', '牛乳 210円']);
  assert.match(page.text(), /2件見つかりました。/u);
  assert.match(page.text(), /文章に無い言葉を2個、外しました。/u);
  assert.match(page.text(), /CSVを保存/u);
  await page.click('コピー');
  assert.equal(copied[0], '品物\t値段\t元の行\nりんご\t298円\tりんご 298円\n牛乳\t\t牛乳 210円');
  assert.match(page.text(), /コピーしました。/u);
});

void test('何も無い時・断った時は、そのわけを出し、表は出さない', async () => {
  const empty = panel();
  await ask(empty.page);
  assert.match(empty.page.text(), /見つかりませんでした。/u);
  assert.equal(empty.page.find('table').length, 0);
  const refused = panel({ extract: async () => { throw Error('文章が長すぎます。短く分けてください。'); } });
  await ask(refused.page);
  assert.match(refused.page.text(), /文章が長すぎます。短く分けてください。/u);
  assert.equal(refused.page.find('table').length, 0);
  const bad = panel();
  await ask(bad.page, { fields: '' });
  assert.match(bad.page.text(), /1〜6個/u);
  assert.equal(bad.calls.length, 0);
});

void test('抜き出しで画面に出る日本語の文は、ほかの 5 つの言語にもある', () => {
  const JA = /[ぁ-んァ-ヶ一-龠]/u;
  const literals = path => [...readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*\/\/.*$/gmu, '').matchAll(/'([^'\n]*)'/gu)].map(match => match[1]).filter(text => JA.test(text));
  const texts = [...literals('components/eve-extract.tsx'), ...literals('lib/eve-extract-table.ts'),
    ...literals('lib/eve-in-browser.ts').filter(text => /抜き出|何を探|文章が長/u.test(text) && text.endsWith('。'))];
  assert.ok(texts.length > 20, String(texts.length));
  assert.deepEqual([...new Set(texts)].filter(text => !NOAH_MESSAGES[text] || [0, 1, 2, 3, 4].some(i => !NOAH_MESSAGES[text][i]?.trim()) || text.includes('{count}') && NOAH_MESSAGES[text].some(value => !value.includes('{count}'))), []);
});
