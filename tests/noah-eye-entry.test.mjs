// 運営の画面の入口を Eye の 1 つにする（W-noah-eye-3）、その名前を運営者にだけ渡す（W-noah-eye-14・R-noah-eye-19）と、まだ反映されない時の知らせ（W-noah-eye-11）の試験。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { EYE_OPERATOR_PAGES, eyeEntryMenu, eyeOperatorEntries } from '../lib/eye/operator-pages.ts';
import { EYE_AUDIENCE_TEXT, EYE_OPERATOR_STRIP_LINK } from '../lib/eye/audiences.ts';
import { EYE_PAGES } from '../lib/eye/noah-parts.ts';
import { eyeDecision } from '../lib/eye/flag.ts';
import { noahIsOperator } from '../lib/noah-operator.ts';
import { createNoahEyeService } from '../lib/noah-eye-api.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { EYE_ASK_TABLE, EYE_TABLES, eyeReadiness, eyeReadinessNote } from '../lib/eye/readiness.ts';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const reviewPages = () => readdirSync(new URL('../app/noah/review', import.meta.url), { recursive: true })
  .map(file => String(file).replaceAll('\\', '/')).filter(file => file === 'page.tsx' || file.endsWith('/page.tsx'))
  .map(file => ('/noah/review/' + file.replace(/\/?page\.tsx$/, '')).replace(/\/$/, ''));

/** TypeScript のファイルを、渡した部品だけで動かす。渡していない import があれば落ちる。 */
function load(path, modules) {
  const source = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  runInNewContext(source, { exports, Request, Response, require: name => { assert.ok(name in modules, name); return modules[name]; } });
  return exports;
}
/** 本物の lib/noah-eye-server.ts を、作り物の本人と設定で動かす。account は、本人を返すか、例外を出す。 */
function server(account, config = { NOAH_REVIEWER_USER_IDS: 'operator-1' }) {
  return load('lib/noah-eye-server.ts', {
    'cloudflare:workers': { env: config },
    './eve-revenue-identity': { revenueAccount: account },
    './noah-profile-server': {}, './noah-eye-api': {}, './noah-eye-store': {}, './noah-eye-ask': {}, './noah-bunshin-model': {},
    './noah-operator': { noahIsOperator },
    './eye/readiness': { eyeReadiness }, './noah-eye-need': {}, './noah-data-inventory': {},
  });
}
/** /eye の頁を、作り物の運営者の答えで描く。asked に、状態を聞いた回数、checked に、運営者かを聞いた回数を数える。 */
async function menu(audience, readiness, operator = async () => true) {
  let asked = 0, checked = 0;
  const modules = {
    'react/jsx-runtime': jsx,
    'next/link': { __esModule: true, default: ({ prefetch: _prefetch, ...props }) => jsx.jsx('a', props) },
    'next/headers': { headers: async () => new Headers() },
    '../noah/layout': { __esModule: true, default: ({ children }) => children },
    '../noah/page': { __esModule: true, default: () => 'preview' },
    './eye.module.css': { __esModule: true, default: {} },
    '@/lib/eye/operator-pages': { eyeEntryMenu },
    '@/lib/eye/readiness': { eyeReadinessNote },
    '@/lib/noah-eye-server': { noahEyeOperator: async request => { checked++; return operator(request); }, noahEyeReadiness: async () => { asked++; return readiness; } },
    '@/services/sky-web/main-page-policy.mjs': { mainPageStatus },
  };
  const page = load('app/eye/page.tsx', modules);
  const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve(audience ? { for: audience } : {}) }));
  return { html, asked, checked };
}

void test('every page under app/noah/review is in the operator list, once, with a name in both languages', () => {
  const byName = (a, b) => a.localeCompare(b);
  const pages = reviewPages();
  assert.ok(pages.length >= 9, '頁を数えられている');
  assert.deepEqual(EYE_OPERATOR_PAGES.map(page => page.href).sort(byName), pages.sort(byName), 'app/noah/review に頁を足したら lib/eye/operator-pages.ts にも足す');
  for (const page of EYE_OPERATOR_PAGES) for (const key of ['ja', 'en', 'note']) assert.ok(page[key].trim(), `${page.href} ${key}`);
  assert.equal(new Set(EYE_OPERATOR_PAGES.map(page => page.ja)).size, EYE_OPERATOR_PAGES.length);
});

void test('the avokado menu links every operator page directly for a confirmed operator; the salon menu and the guest door show none', async () => {
  const { html } = await menu('avokado', null);
  for (const page of EYE_OPERATOR_PAGES) {
    const row = html.split('<a ').find(part => part.startsWith(`href="${page.href}"`));
    assert.ok(row?.includes(page.ja), page.href);
    // 本番の入口（公開の道の一覧）が 404 にする頁は、開けるように見せない。
    assert.equal(row.includes('本番ではまだ開けません'), mainPageStatus(page.href) !== 200, page.href);
  }
  assert.match(html, /href="\/eye\/operations"><strong>運転<\/strong><span>自動の動きの様子、自分たち用のAgent、開始・停止<\/span>/);
  assert.match(html, /Noah のどの頁でも編集。公開すると全員に反映/);
  assert.doesNotMatch(html, /このブラウザだけで編集/);
  for (const audience of ['salon', undefined]) {
    const other = await menu(audience, { setting: false, tables: 'missing' });
    assert.doesNotMatch(other.html, /\/noah\/review/);
    assert.doesNotMatch(other.html, /反映されません/);
    assert.equal(other.asked + other.checked, 0, '運営のメニューでなければ、状態も運営者かも聞かない');
  }
});

/** 運営の画面の名前・説明・住所が、文字の中に 1 つも無い。 */
function noOperatorNames(text, where) {
  for (const page of EYE_OPERATOR_PAGES) for (const word of [page.ja, page.en, page.note]) assert.equal(text.includes(word), false, `${where}: ${word}`);
}

void test('W-14: /eye?for=avokado の返事に運営の画面の名前が出るのは、運営者だけ。鍵の人・何も持たない人・確かめの失敗には 0', async () => {
  const people = {
    'operator-1': [async () => 'operator-1', true],
    'アカウントはあるが運営者でない人（鍵の人も、鍵はここで見ないので同じ）': [async () => 'someone-else', false],
    '何も持たない人': [async () => null, false],
    'ブラウザだけの仮の本人': [async () => 'noah-browser:operator-1', false],
    '確かめの読み込みに失敗': [async () => { throw Error('auth down'); }, false],
  };
  for (const [who, [account, expected]] of Object.entries(people)) {
    const { noahEyeOperator } = server(account);
    assert.equal(await noahEyeOperator(new Request('https://avoado.si/eye')), expected, who);
    const { html, asked, checked } = await menu('avokado', { setting: false, tables: 'missing' }, noahEyeOperator);
    assert.equal(checked, 1, who);
    assert.match(html, /href="\/eye\?preview=1&amp;for=avokado"/, who);
    if (expected) { for (const page of EYE_OPERATOR_PAGES) assert.ok(html.includes(page.ja), page.ja); continue; }
    noOperatorNames(html, who);
    assert.doesNotMatch(html, /\/noah\/review|\/eye\/operations|運転|運営|管理者|反映されません/, who);
    assert.equal(asked, 0, '運営者でなければ、状態を読まない');
  }
  const broken = server(async () => 'operator-1', new Proxy({}, { get() { throw Error('no env'); } }));
  assert.equal(await broken.noahEyeOperator(new Request('https://avoado.si/eye')), false, '設定が読めない時も、運営者でない人と同じ');
  assert.deepEqual(eyeEntryMenu({ operator: false }).pages, []);
  assert.equal(eyeEntryMenu({ operator: false }).operations, null);
  assert.equal(eyeEntryMenu({ operator: 'yes' }).operations, null, '真だけを運営者として扱う');
});

void test('W-14: /eye/operations は、描く前に確かめ、運営者でない人と確かめの失敗は 404', async () => {
  const open = account => load('app/eye/operations/page.tsx', {
    'react/jsx-runtime': jsx,
    'next/link': { __esModule: true, default: ({ prefetch: _prefetch, ...props }) => jsx.jsx('a', props) },
    'next/headers': { headers: async () => new Headers() },
    'next/navigation': { notFound: () => { throw Error('NOT_FOUND'); } },
    '@/lib/noah-eye-server': { noahEyeOperator: server(account).noahEyeOperator },
    './panel': { __esModule: true, default: () => 'operator-shelf' }, './link-pages': { __esModule: true, default: () => null }, './amc-ledger': { __esModule: true, default: () => null }, './x-draft': { __esModule: true, default: () => null }, './referral-stop': { __esModule: true, default: () => null },
    '../eye.module.css': { __esModule: true, default: {} },
  }).default();
  assert.match(renderToStaticMarkup(await open(async () => 'operator-1')), /operator-shelf/);
  for (const account of [async () => 'someone-else', async () => null, async () => { throw Error('auth down'); }]) await assert.rejects(open(account), /NOT_FOUND/);
});

void test('W-3: 「運営」の組は、立場の答えが運営者にだけ返す一覧から描く。鍵の人と何も持たない人の答えには無い', async () => {
  const key = { id: 'k', label: 'x', mode: 'publish', audience: 'guest', expiresAt: 10, revokedAt: null };
  const who = async (owner, headers = {}) => {
    const service = createNoahEyeService({ open: true, now: () => 1, owner: async () => owner,
      store: { keyByHash: async () => key, rows: async () => [], listKeys: async () => [], liveCount: async () => ({ total: 0, fullest: 0, limit: 400 }) } });
    return (await service.handle(new Request('https://avoado.si/api/noah/eye?who=1', { headers }))).json();
  };
  const operator = await who({ owner: 'operator-1', name: null });
  assert.equal(operator.ownerScope, await ownerScopeFor('operator-1'));
  assert.deepEqual(operator.pages, eyeOperatorEntries());
  assert.deepEqual(operator.pages.map(page => [page.href, page.open]), EYE_OPERATOR_PAGES.map(page => [page.href, mainPageStatus(page.href) === 200]));
  for (const [role, headers] of [['key-publish', { 'X-Noah-Eye-Key': 'ek1.' + 'a'.repeat(43) }], ['none', {}]]) {
    const answer = await who(null, headers);
    assert.equal(answer.role, role);
    assert.equal('pages' in answer, false, role);
    noOperatorNames(JSON.stringify(answer), role);
  }
  const kit = read('lib/eye/kit.ts');
  assert.match(kit, /operatorPages = role === 'owner' \? who\.pages \?\? \[\] : \[\];/);
  assert.match(kit, /const operator = operatorPages\.map\(/);
});

void test('W-3: ブラウザへ届くファイル（門と Eye の本体、その import の先）に、運営の画面の名前が 1 つも無い', () => {
  const seen = new Set(), queue = ['components/eye-gate.tsx', 'lib/eye/start.ts', 'lib/eye/kit.ts', 'lib/eye/noah-parts.ts', 'lib/eye/published.ts'];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const text = read(file);
    noOperatorNames(text, file);
    for (const [, name] of text.matchAll(/(?:^(?:import|export)\s(?!type\b)[^;]*?from\s*|^import\s*|\bimport\()['"]([^'"]+)['"]/gm)) {
      if (!/^(?:\.|@\/)/.test(name)) continue;
      const base = name.startsWith('@/') ? name.slice(2) : new URL(name, 'file:///' + file).pathname.slice(1);
      const hit = ['', '.ts', '.tsx', '.mjs', '/index.ts'].map(end => base + end).find(path => /\.\w+$/.test(path) && existsSync(new URL('../' + path, import.meta.url)));
      assert.ok(hit, `${file} → ${name}`);
      if (/\.(?:ts|tsx|mjs|js)$/.test(hit)) queue.push(hit);
    }
  }
  assert.ok(seen.has('lib/eye/remote.ts') && seen.has('lib/eye/audiences.ts'), 'import の先まで読めている');
  assert.equal(seen.has('lib/eye/operator-pages.ts'), false);
  assert.equal(EYE_PAGES.some(page => page.href.startsWith('/noah/review')), false);
});

void test('W-3: 英語の案内に、運営者のメニューへの入口が 1 つだけある。画面の名前や数は書かない', () => {
  const guide = JSON.stringify(EYE_AUDIENCE_TEXT.guest);
  assert.equal(guide.split('/eye?for=avokado').length, 2);
  assert.match(EYE_AUDIENCE_TEXT.guest.welcome.html, /<p class="fine"><a href="\/eye\?for=avokado" target="_top"[^>]*>For operators<\/a><\/p>$/);
  noOperatorNames(guide, 'guest');
  assert.equal(eyeDecision('/eye', new URLSearchParams(''), null).audience, 'guest', '/eye は、この案内から始まる');
  assert.equal(eyeDecision('/eye', new URLSearchParams('for=avokado'), null).kind, 'none', '行き先はメニュー');
});

void test('W-3: 英語の入口の帯にも、運営者のメニューへの入口がいつも 1 つある（案内を開かなくても 1 回で届く）。ほかの見る人と、鍵で入った人には出さない', () => {
  assert.match(EYE_OPERATOR_STRIP_LINK, /^<a id="opLink" href="\/eye\?for=avokado" target="_top" style="[^"]*min-width:44px;min-height:44px[^"]*">For operators<\/a><style>[^<]*<\/style>$/);
  noOperatorNames(EYE_OPERATOR_STRIP_LINK, 'strip');
  const kit = read('lib/eye/kit.ts');
  // 帯の HTML を、見る人ごとに組み立てる（本体の式のまま）。
  const start = kit.indexOf(`'<div class="strip" id="strip">'`), end = kit.indexOf(`'<div class="box hov"`);
  assert.ok(start > 0 && end > start);
  const strip = (audience, dev) => runInNewContext(kit.slice(start, end).replace(/\+\s*$/, ''), { I: { lines: '' }, dev, pool: {}, options: { audience }, EYE_OPERATOR_STRIP_LINK });
  const guest = strip('guest', false);
  assert.equal(guest.split('/eye?for=avokado').length, 2, '帯に 1 つ');
  assert.ok(guest.includes(EYE_OPERATOR_STRIP_LINK));
  for (const [audience, dev] of [['avokado', true], ['salon', false]]) assert.doesNotMatch(strip(audience, dev), /for=avokado|opLink/, audience);
  // 鍵で入った人には隠す。鍵を持っていても、サーバーが運営者と確かめた人には出す。
  assert.match(kit, /forOperators\.hidden = !!options\.key && role !== 'owner';/);
});

void test('W-4: 言葉の頼みの表が無い事は、その設定が開いている時だけ、運営者にだけ知らせる', async () => {
  const asked = [];
  const ask = (setting, wanted, have, operator = async () => true) => eyeReadiness({ operator, setting, ask: wanted, tables: async names => { asked.push([...names]); return have; } });
  for (const closed of [undefined, '', 'off', 'ON']) {
    const state = await ask('on', closed, EYE_TABLES);
    assert.deepEqual(state, { setting: true, tables: 'ready' }, String(closed));
    assert.equal(eyeReadinessNote(state), null);
  }
  assert.equal(asked.flat().includes(EYE_ASK_TABLE), false, '閉じている時は、その表を調べない');
  assert.equal(eyeReadinessNote(await ask('on', 'on', [...EYE_TABLES, EYE_ASK_TABLE])), null, 'そろっていれば何も出さない');
  const only = eyeReadinessNote(await ask('on', 'on', EYE_TABLES));
  assert.equal(only.left.length, 1);
  assert.match(only.title + only.left[0], /言葉の頼み/);
  assert.doesNotMatch(only.title, /全員には反映されません/, '公開は動いているので、そう言わない');
  const both = eyeReadinessNote(await ask(undefined, 'on', []));
  assert.equal(both.title, 'まだ全員には反映されません');
  assert.equal(both.left.length, 3);
  for (const note of [only, both]) assert.doesNotMatch(JSON.stringify(note), /NOAH_EYE_ASK|noah_eye_/, '設定の値・表の名前は出さない');
  asked.length = 0;
  assert.equal(await ask('on', 'on', [], async () => false), null);
  assert.equal(asked.length, 0);
  assert.match((await menu('avokado', { setting: true, tables: 'ready', asks: 'missing' })).html, /言葉の頼みを数える表/);
  // 本物の組み立て（lib/noah-eye-server.ts）が、設定と表をつないでいる。
  const bound = [];
  const DB = { prepare: () => ({ bind: (...names) => { bound.push(names); return { all: async () => ({ results: EYE_TABLES.map(name => ({ name })) }) }; } }) };
  const config = { NOAH_REVIEWER_USER_IDS: 'operator-1', NOAH_EYE_PUBLISH: 'on', DB }, request = new Request('https://avoado.si/eye');
  assert.equal((await server(async () => 'operator-1', { ...config, NOAH_EYE_ASK: 'on' }).noahEyeReadiness(request)).asks, 'missing');
  assert.equal('asks' in await server(async () => 'operator-1', config).noahEyeReadiness(request), false);
  assert.deepEqual(bound.map(names => names.length), [4, 3]);
});

void test('what is still missing is told to operators only, and never read for others', async () => {
  let reads = 0;
  const ask = (operator, setting, tables) => eyeReadiness({ operator, setting, tables: async () => { reads++; return tables(); } });
  assert.equal(await ask(async () => false, 'off', () => []), null);
  assert.equal(await ask(async () => { throw Error('auth down'); }, 'on', () => EYE_TABLES), null);
  assert.equal(reads, 0, '運営者でなければ D1 を読まない');
  const yes = async () => true;
  assert.equal(eyeReadinessNote(null), null);
  assert.equal(eyeReadinessNote(await ask(yes, 'on', () => EYE_TABLES)), null, 'そろっていれば何も出さない');
  assert.equal(EYE_TABLES.length, 3);
  for (const lost of EYE_TABLES) {
    const note = eyeReadinessNote(await ask(yes, 'on', () => EYE_TABLES.filter(name => name !== lost)));
    assert.equal(note.left.length, 1, lost);
    assert.match(note.left[0], /^表: .*まだデータベースにありません/, lost);
    assert.equal(/アイコン/.test(note.title + note.left[0]), lost === 'noah_eye_icons', lost);
    assert.doesNotMatch(note.title + note.left[0], /noah_eye_/, '表の名前は出さない');
  }
  const both = eyeReadinessNote(await ask(yes, undefined, () => []));
  assert.equal(both.title, 'まだ全員には反映されません');
  assert.match(both.left.join('\n'), /設定[\s\S]*表/);
  assert.deepEqual(eyeReadinessNote(await ask(yes, 'check-0093', () => EYE_TABLES)).left.length, 1, '照合だけの設定は、開いた事にしない');
  assert.match(eyeReadinessNote(await ask(yes, 'on', () => ['noah_eye_keys'])).left.join(''), /表/);
  const unknown = eyeReadinessNote(await ask(yes, 'on', () => { throw Error('d1 down'); }));
  assert.match(unknown.title, /確かめられませんでした/, '読めない時に、反映されないと決め付けない');

  const shown = await menu('avokado', { setting: false, tables: 'missing' });
  assert.match(shown.html, /まだ全員には反映されません/);
  assert.match(shown.html, /NOAH_EYE_PUBLISH/);
  assert.doesNotMatch((await menu('avokado', null)).html, /反映されません|NOAH_EYE_PUBLISH/);
});
