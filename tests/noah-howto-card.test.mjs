// 使い方のカード（docs/noah/spec-250-first-look.md の 4.4）と、メニューの「使い方」（4.3）。
// 初めての人に 1 回だけ出す決め方・閉じた時に書く物・カードの中身（/noah/learn?guide=help の「はじめての流れ」と同じ 4 行）を確かめる。
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import ts from 'typescript';
import { NOAH_HOWTO_MESSAGES } from '../lib/noah-i18n-howto.ts';
import { NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** 部品のファイルから、描かない式（決め方と閉じ方）だけを取り出す。 */
function howtoModule({ react, globals = {} } = {}) {
  const code = ts.transpileModule(source('components/noah-howto-card.tsx'), { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  const unit = { exports: {} };
  const require = (id) => {
    if (id === 'react') return react ?? { useId: () => 'id', useSyncExternalStore: (_subscribe, _snapshot, server) => server() };
    if (id === 'react/jsx-runtime') return { jsx: () => null, jsxs: () => null };
    if (id.endsWith('.module.css') || id === 'lucide-react' || id === 'next/link' || id === './noah-locale') return {};
    throw Error(id);
  };
  runInContext(`(function (exports, require, module) {${code}\n})`, createContext({ ...globals }))(unit.exports, require, unit);
  return unit.exports;
}

/** cookie を持つ偽物のブラウザ。blocked の時は、書いても読めない（cookie を止めている人）。 */
function store({ cookie = '', blocked = false, saved = new Map(), noSession = false } = {}) {
  const written = [];
  return {
    written, saved,
    get cookie() { return cookie; },
    readCookie: () => cookie,
    writeCookie: (value) => { written.push(value); if (!blocked) cookie = `${cookie ? `${cookie}; ` : ''}noah_howto=${value}`; },
    session: noSession ? null : { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value); } },
  };
}

const howto = howtoModule();

void test('初めての人（noah_howto が無い人）にだけ出し、出した時に seen を書く。2 回目は出さない', () => {
  const browser = store({ cookie: 'other=1' });
  assert.equal(howto.noahHowtoFirstVisit(browser), true);
  assert.deepEqual(browser.written, ['seen']);
  assert.match(browser.cookie, /noah_howto=seen/);
  assert.equal(howto.noahHowtoFirstVisit(browser), false, '次に開いた時は出ない');
  for (const cookie of ['noah_howto=seen', 'a=1; noah_howto=closed']) {
    const seen = store({ cookie });
    assert.equal(howto.noahHowtoFirstVisit(seen), false, cookie);
    assert.deepEqual(seen.written, [], '見た人には何も書かない');
  }
  assert.equal(howto.noahHowtoFirstVisit(store({ cookie: 'my_noah_howto=seen' })), true, '名前の一部が同じだけの cookie は、別物');
});

void test('cookie を止めている人は、開いている間の保存先で 1 回だけ出す。どちらも使えない時は出さない', () => {
  const blocked = store({ blocked: true });
  assert.equal(howto.noahHowtoFirstVisit(blocked), true);
  assert.equal(blocked.saved.get('noah-howto-v1'), 'seen');
  assert.equal(howto.noahHowtoFirstVisit(blocked), false, '同じタブの 2 回目は出ない');
  assert.equal(howto.noahHowtoFirstVisit(store({ blocked: true, noSession: true })), false);
  const throwing = { readCookie: () => { throw Error('blocked'); }, writeCookie: () => { throw Error('blocked'); }, session: { getItem: () => { throw Error('blocked'); }, setItem: () => { throw Error('blocked'); } } };
  assert.equal(howto.noahHowtoFirstVisit(throwing), false);
  assert.doesNotThrow(() => howto.noahHowtoClose(throwing));
});

void test('閉じると closed を書く（cookie と、開いている間の保存先）', () => {
  const browser = store();
  howto.noahHowtoClose(browser);
  assert.deepEqual(browser.written, ['closed']);
  assert.equal(browser.saved.get('noah-howto-v1'), 'closed');
  assert.equal(howto.noahHowtoFirstVisit(browser), false);
});

void test('cookie は Path=/noah・1 年・SameSite=Lax・https の時だけ Secure。HttpOnly にしない（サーバーも読むため）', () => {
  const card = source('components/noah-howto-card.tsx');
  assert.match(card, /`\$\{NOAH_HOWTO_COOKIE\}=\$\{value\}; Path=\/noah; Max-Age=31536000; SameSite=Lax\$\{window\.location\.protocol === 'https:' \? '; Secure' : ''\}`/);
  assert.doesNotMatch(card.match(/document\.cookie = `[^`]+`/)[0], /HttpOnly/i);
  assert.equal(howto.NOAH_HOWTO_COOKIE, 'noah_howto');
  assert.equal(howto.NOAH_HOWTO_SESSION_KEY, 'noah-howto-v1');
});

void test('最初に描く時は出さない（サーバーと、ブラウザの描き始めを合わせる）。ブラウザで決めた後に出し、閉じると消える', () => {
  const stores = [];
  const react = {
    useId: () => 'id',
    useSyncExternalStore: (subscribe, snapshot, server) => { const one = { subscribe, snapshot, server }; stores.push(one); return snapshot(); },
  };
  const page = { cookie: '' };
  const browser = { document: page, window: { location: { protocol: 'https:' }, sessionStorage: { getItem: () => null, setItem: () => {} } } };
  const hook = howtoModule({ react, globals: browser });
  const first = hook.useNoahHowtoCard();
  assert.equal(stores[0].server(), false, 'サーバーと描き始めは出さない');
  assert.equal(first.show, true, 'cookie が無いので、ブラウザでは出す');
  assert.match(page.cookie, /^noah_howto=seen; Path=\/noah; Max-Age=31536000; SameSite=Lax; Secure$/);
  assert.equal(hook.useNoahHowtoCard().show, true, '同じ頁の間は、描き直しても出したまま');
  let changed = 0;
  stores[0].subscribe(() => { changed++; });
  first.dismiss();
  assert.equal(changed, 1, '閉じたら描き直す');
  assert.equal(stores[0].snapshot(), false);
  assert.match(page.cookie, /^noah_howto=closed; /);
});

void test('カードの中身: 見出し・/noah/learn?guide=help と同じ 4 行（同じ鍵）・使い方を見る・閉じるボタン', async () => {
  let closed = 0;
  const view = screen().mount('components/noah-howto-card.tsx', { onClose: () => { closed++; } });
  const text = view.text();
  assert.match(text, /はじめての方へ/);
  assert.equal(howto.NOAH_FIRST_STEPS.length, 4);
  for (const [title, body] of howto.NOAH_FIRST_STEPS) {
    assert.ok(text.includes(title) && text.includes(body), title);
  }
  assert.deepEqual(view.find('li').map((item) => view.text(item).slice(0, 1)), ['1', '2', '3', '4']);
  const [more] = view.find('a');
  assert.equal(more.props.href, '/noah/learn?guide=help');
  assert.equal(view.text(more), '使い方を見る');
  const [close] = view.find('button');
  assert.equal(close.props['aria-label'], '使い方を閉じる');
  await view.press(close);
  assert.equal(closed, 1);
  // 使い方の頁（/noah/learn?guide=help）の「はじめての流れ」も、同じ表から出す。新しい文を書かない。
  const help = source('components/sky-service-help.tsx');
  assert.match(help, /NOAH_FIRST_STEPS\.map/);
  assert.doesNotMatch(help, /ホームのカードから選びます/);
  for (const [title, body] of howto.NOAH_FIRST_STEPS) {
    for (const key of [title, body]) assert.equal(NOAH_MESSAGES[key]?.length, 5, `${key} は今の辞書にある`);
  }
});

void test('新しい言葉は、5 つの言葉に訳がある', () => {
  for (const key of ['はじめての方へ', '使い方を閉じる']) {
    assert.equal(NOAH_HOWTO_MESSAGES[key]?.length, 5, key);
    for (const value of NOAH_HOWTO_MESSAGES[key]) assert.ok(value.trim() && value !== key, key);
  }
  for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) {
    for (const key of ['はじめての方へ', '使い方を見る', '使い方を閉じる', '使い方']) assert.notEqual(noahTranslate(locale, key), key, `${locale}: ${key}`);
  }
});

void test('メニューの「使い方」: 操作の設定のすぐ上。/noah/learn?guide=help。CircleHelp 19。今いる時は aria-current。まとめたメニューでも、そうでなくても出す', () => {
  const shell = source('components/noah-shell.tsx');
  const help = shell.indexOf("href=\"/noah/learn?guide=help\"");
  const settings = shell.indexOf("t('操作の設定')");
  assert.ok(help > 0 && help < settings, '使い方は、操作の設定より前');
  const between = shell.slice(help, settings);
  assert.match(between, /aria-current=\{pathname === '\/noah\/learn' && searchParams\.get\('guide'\) === 'help' \? 'page' : undefined\}/);
  assert.match(between, /<CircleHelp size=\{19\} aria-hidden="true" \/>\{t\('使い方'\)\}/);
  assert.doesNotMatch(between, /groupedMenu/, '条件を付けない');
  assert.equal(between.split('<Link').length, 2, '間に、ほかのリンクを挟まない');
});
