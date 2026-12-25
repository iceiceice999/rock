// 「ほかの Agent と合わせる」の画面（W-noah-gene-3。components/noah-gene-merge.tsx）。押すまで読まない・理由を出す・押し直しても同じ番号。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import { eveCatalogLineageView } from '../lib/eve-agent-lineage-catalog.ts';
import { NOAH_GENE_MESSAGES } from '../lib/noah-i18n-gene.ts';
import * as stores from '../lib/noah-gene-store.ts';
import * as gene from '../lib/noah-gene.ts';

const FILE = 'components/noah-gene-merge.tsx', SCOPE = `owner-v1:${'a'.repeat(64)}`;
const choice = (key, change = {}) => ({ key, name: `名前 ${key}`, summary: '', scope: 'open', own: false, reason: null, ...change });
const parent = (key, change = {}) => ({ key, name: `名前 ${key}`, scope: 'open', units: [{ role: `${key} の工程`, output: `${key} の出力` }], resting: [], ...change });
function open(props, { posts = [], locale } = {}) {
  const ui = screen({ locale, fetch: async ({ method, url }) => {
    if (method === 'POST') return posts.shift() ?? { status: 201, body: { ownerScope: SCOPE, birth: { id: 'x', draftId: 'x', name: 'A × B', bornAt: 1, parents: [], href: '/noah/engineering?step=create&draft=x#engineering-work' } } };
    if (url.includes('a=')) return { body: { ownerScope: SCOPE, preview: { name: 'A × B', parents: [parent('a', { resting: [{ role: '眠る工程', output: 'z' }] }), parent('b', { scope: 'part' })] } } };
    return { body: { ownerScope: SCOPE, choices: [choice('a'), choice('b'), choice('no', { reason: gene.NOAH_GENE_BLOCKED })] } };
  } });
  return { ui, page: ui.mount(FILE, props) };
}

void test('open, choose one, see what is inherited, give birth; a retry sends the same number', async () => {
  const { ui, page } = open({ base: { key: 'a', name: '名前 a' } }, { posts: [{ status: 503, body: { error: '今は合わせられません。少し待ってから、もう一度押してください。' } }] });
  await page.flush();
  assert.equal(ui.calls.length, 0, 'nothing is read before the first press');
  await page.click('ほかの Agent と合わせる');
  assert.equal(new URL(ui.calls[0].url, 'https://x').searchParams.get('with'), 'a');
  const [blocked] = page.find('button', '名前 no');
  assert.equal(blocked.props.disabled, true);
  assert.ok(page.text(blocked).includes(gene.NOAH_GENE_BLOCKED));
  await page.click('名前 b');
  for (const words of ['a の工程', 'b の工程', '今回は使わない物: 1', '名前だけを使います', '親の Agent は変わりません']) assert.ok(page.text().includes(words), words);
  assert.ok(ui.calls.every((call) => call.method === 'GET'), 'looking saves nothing');
  await page.click('生む');
  assert.ok(page.text().includes('今は合わせられません'));
  await page.click('生む');
  const posts = ui.calls.filter((call) => call.method === 'POST');
  assert.equal(posts.length, 2);
  assert.deepEqual(posts[0].body, posts[1].body);
  assert.deepEqual([posts[0].body.parents, posts[0].body.confirm, posts[0].headers['X-Rock-Owner-Scope']], [['a', 'b'], true, SCOPE]);
  assert.equal(page.find('a', '設計を開く')[0].props.href, '/noah/engineering?step=create&draft=x#engineering-work');
  assert.ok(page.text().includes('まだ公開していません'));
});

void test('on the page of an Agent that is not allowed, the reason is shown instead of a list', async () => {
  const ui = screen({ fetch: async () => ({ body: { ownerScope: SCOPE, choices: [], baseReason: gene.NOAH_GENE_BLOCKED } }) });
  const page = ui.mount(FILE, { base: { key: 'a', name: '名前 a' } });
  await page.click('ほかの Agent と合わせる');
  assert.ok(page.text().includes(gene.NOAH_GENE_BLOCKED));
  assert.deepEqual([page.find('form').length, page.text().includes('相手を 1 つ選んでください'), page.find('button', '閉じる').length], [0, false, 1]);
});

void test('a private parent is announced before the birth, and only then', async () => {
  const notice = '自分だけの Agent の名前と中身が、新しい設計に入ります。公開する前に、名前と説明を確かめてください。';
  for (const hidden of [true, false]) {
    const ui = screen({ fetch: async ({ url }) => ({ body: url.includes('a=')
      ? { ownerScope: SCOPE, preview: { name: 'A × B', parents: [parent('a', { private: false }), parent('b', { private: hidden })] } }
      : { ownerScope: SCOPE, choices: [choice('b')] } }) });
    const page = ui.mount(FILE, { base: { key: 'a', name: '名前 a' } });
    await page.click('ほかの Agent と合わせる');
    assert.equal(page.text().includes(notice), false);
    await page.click('名前 b');
    assert.equal(page.find('button', '生む').length, 1, 'the notice is on the screen before the birth');
    assert.equal(page.text().includes(notice), hidden);
  }
});

void test('on the Eve screen both Agents are chosen there, and choosing again starts over', async () => {
  const { ui, page } = open({});
  await page.click('ほかの Agent と合わせる');
  assert.ok(page.text().includes('2 つ、1 つずつ'));
  await page.click('名前 a');
  await page.click('名前 b');
  assert.equal(page.find('button', '生む').length, 1);
  await page.click('相手を選び直す');
  assert.equal(page.find('button', '生む').length, 0);
  await page.type('翻訳');
  await page.submit(page.find('form')[0]);
  assert.equal(new URL(ui.calls.at(-1).url, 'https://x').searchParams.get('q'), '翻訳');
});

void test('the family tree shows the entrance only when it is given one', async () => {
  const view = eveCatalogLineageView({ part: 'mcp-registry:test/x' });
  const ui = screen({ fetch: async () => ({ body: {} }) });
  assert.equal(ui.mount('components/noah-agent-lineage.tsx', { view }).text().includes('合わせる'), false);
  const detail = readFileSync(new URL('../components/noah-ready-detail.tsx', import.meta.url), 'utf8');
  assert.match(detail, /merge=\{detail\.geneMerge \? <NoahGeneMerge /u);
  const market = readFileSync(new URL('../components/sky-marketplace.tsx', import.meta.url), 'utf8');
  assert.match(market, /const merge = mergeKey === packageKey \? <NoahGeneMerge /u);
  assert.match(market, /merge=\{merge\} \/> : merge\}/u);
  const eve = readFileSync(new URL('../components/noah-engineering-eve.tsx', import.meta.url), 'utf8');
  assert.match(eve, /\{geneOpen && <NoahGeneMerge \/>\}/u);
});

void test('every sentence and every reason is in all six languages, and every control is 44px', () => {
  const source = readFileSync(new URL(`../${FILE}`, import.meta.url), 'utf8');
  const elsewhere = new Set(['探す', '読み込み中…', '閉じる', '読み直す']);
  const said = [...source.matchAll(/\bt\('([^']+)'/gu)].map((match) => match[1]).concat([...source.matchAll(/\? '([^']+)' : '([^']+)'\)\}/gu)].flatMap((match) => [match[1], match[2]]));
  const reasons = [...Object.entries(stores), ...Object.entries(gene)].filter(([name, value]) => name.startsWith('NOAH_GENE_') && typeof value === 'string').map(([, value]) => value);
  assert.ok(said.length > 12 && reasons.length >= 9);
  for (const words of [...said, ...reasons]) if (!elsewhere.has(words)) assert.equal(NOAH_GENE_MESSAGES[words]?.length, 5, words);
  for (const [words, translated] of Object.entries(NOAH_GENE_MESSAGES)) for (const value of translated)
    assert.deepEqual(value.match(/\{\w+\}/gu) ?? [], words.match(/\{\w+\}/gu) ?? [], words);
  const css = readFileSync(new URL('../components/noah-gene-merge.module.css', import.meta.url), 'utf8');
  for (const rule of ['.primary, .secondary, .close {', '.choices button {', '.field input {', '.parent summary {']) assert.match(css.slice(css.indexOf(rule), css.indexOf('}', css.indexOf(rule))), /min-height: 44px/u, rule);
});
