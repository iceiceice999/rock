// 運営の画面の入口を Eye の 1 つにする（W-noah-eye-3・受入の条件 6）と、まだ反映されない時の知らせ（W-noah-eye-11）の試験。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { EYE_OPERATOR_PAGES, eyeOperatorPages } from '../lib/eye/operator-pages.ts';
import { EYE_TABLES, eyeReadiness, eyeReadinessNote } from '../lib/eye/readiness.ts';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const reviewPages = () => readdirSync(new URL('../app/noah/review', import.meta.url), { recursive: true })
  .map(file => String(file).replaceAll('\\', '/')).filter(file => file === 'page.tsx' || file.endsWith('/page.tsx'))
  .map(file => ('/noah/review/' + file.replace(/\/?page\.tsx$/, '')).replace(/\/$/, ''));

/** /eye の頁を、作り物の運営者の答えで描く。asked に、状態を聞いた回数を数える。 */
async function menu(audience, readiness) {
  const source = ts.transpileModule(read('app/eye/page.tsx'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  let asked = 0;
  const modules = {
    'react/jsx-runtime': jsx,
    'next/link': { __esModule: true, default: ({ prefetch: _prefetch, ...props }) => jsx.jsx('a', props) },
    'next/headers': { headers: async () => new Headers() },
    './preview/page': { __esModule: true, default: () => 'preview' },
    './eye.module.css': { __esModule: true, default: {} },
    '@/lib/eye/operator-pages': { EYE_OPERATOR_PAGES },
    '@/lib/eye/readiness': { eyeReadinessNote },
    '@/lib/noah-eye-server': { noahEyeReadiness: async () => { asked++; return readiness; } },
    '@/services/sky-web/main-page-policy.mjs': { mainPageStatus },
  };
  const exports = {};
  runInNewContext(source, { exports, Request, require: name => { assert.ok(name in modules, name); return modules[name]; } });
  const html = renderToStaticMarkup(await exports.default({ searchParams: Promise.resolve(audience ? { for: audience } : {}) }));
  return { html, asked };
}

void test('every page under app/noah/review is in the operator list, once, with a name in both languages', () => {
  const byName = (a, b) => a.localeCompare(b);
  const pages = reviewPages();
  assert.ok(pages.length >= 9, '頁を数えられている');
  assert.deepEqual(EYE_OPERATOR_PAGES.map(page => page.href).sort(byName), pages.sort(byName), 'app/noah/review に頁を足したら lib/eye/operator-pages.ts にも足す');
  for (const page of EYE_OPERATOR_PAGES) for (const key of ['ja', 'en', 'note']) assert.ok(page[key].trim(), `${page.href} ${key}`);
  assert.equal(new Set(EYE_OPERATOR_PAGES.map(page => page.ja)).size, EYE_OPERATOR_PAGES.length);
});

void test('the avokado menu links every operator page directly; the salon menu and the guest door show none', async () => {
  const { html } = await menu('avokado', null);
  for (const page of EYE_OPERATOR_PAGES) {
    const row = html.split('<a ').find(part => part.startsWith(`href="${page.href}"`));
    assert.ok(row?.includes(page.ja), page.href);
    // 本番の入口（公開の道の一覧）が 404 にする頁は、開けるように見せない。
    assert.equal(row.includes('本番ではまだ開けません'), mainPageStatus(page.href) !== 200, page.href);
  }
  assert.match(html, /href="\/eye\/operations"><strong>運転<\/strong><span>自動の動きの様子、管理者用のAgent、開始・停止<\/span>/);
  assert.match(html, /Noah のどの頁でも編集。公開すると全員に反映/);
  assert.doesNotMatch(html, /このブラウザだけで編集/);
  for (const audience of ['salon', undefined]) {
    const other = await menu(audience, { setting: false, tables: 'missing' });
    assert.doesNotMatch(other.html, /\/noah\/review/);
    assert.doesNotMatch(other.html, /反映されません/);
    assert.equal(other.asked, 0, '運営のメニューでなければ、状態を聞かない');
  }
});

void test('the page picker adds the operator group only for a confirmed operator, and normal pages never load the list', () => {
  assert.deepEqual(eyeOperatorPages(false), []);
  assert.equal(eyeOperatorPages(true), EYE_OPERATOR_PAGES);
  assert.match(read('lib/eye/kit.ts'), /eyeOperatorPages\(role === 'owner'\)/);
  for (const file of ['lib/eye/noah-parts.ts', 'lib/eye/published.ts', 'lib/eye/flag.ts', 'components/eye-gate.tsx']) assert.doesNotMatch(read(file), /operator-pages/, file);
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
