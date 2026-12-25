import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import * as power from '../lib/noah-home-power.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { NOAH_HOME_POWER_MESSAGES } from '../lib/noah-i18n-home-power.ts';
import { screen } from './fixtures/noah/screen.mjs';

const pageFile = 'app/noah/agents/[id]/page.tsx', component = 'components/noah-home-power.tsx', detail = 'components/noah-home-power-detail.tsx';
const KEY = power.HOME_POWER_STORAGE;
const row = (id, name, watts, minutes, start, more = {}) => ({ id, name, kind: 'general', watts, minutes, start, from: '00:00', to: '00:00', movable: true, ...more });
const draft = (rows, more = {}) => JSON.stringify({ rows, limit: '', prices: Array(24).fill(''), day: '2026-12-24', records: [], ...more });

function browser({ saved, locale, setItem } = {}) {
  const stored = new Map(saved ? [[KEY, saved]] : []), writes = [];
  const ui = screen({ locale, now: Date.UTC(2026, 11, 25, 3), modules: {
    '@/lib/noah-home-power': power,
  }, localStorage: { getItem: key => stored.get(key) ?? null, setItem: setItem ?? ((key, value) => { writes.push(key); stored.set(key, value); }), removeItem: key => stored.delete(key) } });
  return { ui, stored, writes };
}
const press = (page, label) => page.press(page.find('button', label).find(node => page.text(node) === label));

void test('the existing Agent detail opens it only with the exact flag; other Agents are unchanged', async () => {
  // 頁は async の server の部品なので、画面の台ではなく、ここで動かして、どの部品を返すかを見る。
  const code = ts.transpileModule(readFileSync(new URL('../' + pageFile, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  const load = async (flag, id) => {
    const modules = {
      'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) }, 'cloudflare:workers': { env: { NOAH_HOME_POWER: flag } }, '@/lib/noah-home-power': power,
      '@/components/noah-home-power-detail': { default: () => 'home power open' }, '@/components/noah-public-detail': { default: props => `public ${props.id}` },
      '@/components/noah-agent-detail': { default: () => 'private agent' }, '@/lib/noah-featured-cards': {}, '@/lib/noah-social-preview': {}, '@/lib/noah-social-preview-server': {},
    }, exports = {};
    new Function('exports', 'require', code)(exports, name => modules[name] ?? assert.fail(name));
    const node = await exports.default({ params: Promise.resolve({ id }) });
    return node.type(node.props);
  };
  for (const flag of [undefined, '', 'off', 'ON', 'true']) assert.equal(await load(flag, 'home-power'), 'public home-power');
  assert.equal(await load('on', 'home-power'), 'home power open');
  assert.equal(await load('on', 'anicca'), 'public anicca');
  assert.equal(await load('on', '00000000-0000-4000-8000-000000000001'), 'private agent');
});

void test('a saved list gives a plan with separate estimate and measured columns, one stored record and no request', async () => {
  const { ui, stored, writes } = browser({ saved: draft([row('a1', '洗濯機', '500', '60', '18:00'), row('a2', '食洗機', '1200', '60', '18:00')]) });
  const page = ui.mount(component);
  await press(page, '計算する');
  assert.match(page.text(), /1,700 W/u);
  assert.match(page.text(), /1,200 W/u);
  assert.match(page.text(), /見込み（今）.*見込み（案）.*実測/u);
  assert.match(page.text(), /まだ測っていません/u);
  assert.match(page.text(), /1 日に使う合計は変わりません/u);
  const once = stored.get(KEY);
  await press(page, '計算する');
  await press(page, '計算する');
  assert.equal(stored.get(KEY), once);
  assert.deepEqual([...new Set(writes)], [KEY]);
  assert.equal(stored.size, 1);

  const meters = () => page.nodes().filter(node => node.props['data-home-power-meter']);
  const fill = async (n, watts, start, end) => {
    const inputs = () => page.nodes(meters()[n]).filter(node => node.type === 'input');
    await page.change(inputs()[0], watts); await page.change(inputs()[1], start); await page.change(inputs()[2], end);
    await page.press(page.nodes(meters()[n]).find(node => node.type === 'button'));
  };
  await fill(0, '480', '19:00', '20:00');
  assert.equal(page.text(page.nodes().find(node => 'data-home-power-measured' in node.props)), 'まだ測っていません');
  await fill(1, '1100', '18:00', '19:00');
  assert.equal(page.text(page.nodes().find(node => 'data-home-power-measured' in node.props)), '1,100 W');
  await fill(1, '1150', '18:00', '19:00');
  assert.equal(JSON.parse(stored.get(KEY)).records.length, 2, 'measuring again rewrites the same record');

  assert.equal(ui.calls.length, 0);
  await press(page, '入れた内容を消す');
  assert.equal(stored.size, 0);
});

void test('missing watts names the appliance; a blocked store still calculates; damaged data starts clean', async () => {
  const missing = browser({ saved: draft([row('a1', '電子レンジ', '', '5', '08:00')]) }).ui.mount(component);
  await press(missing, '計算する');
  assert.match(missing.text(), /電子レンジ: .*機器の表示か取扱説明書/u);
  const blocked = browser({ saved: draft([row('a1', '電子レンジ', '600', '5', '08:00')]), setItem() { throw Error('quota'); } }).ui.mount(component);
  await press(blocked, '計算する');
  assert.match(blocked.text(), /家電 1 台だけで/u);
  for (const saved of ['{', '[]', '{"rows":[]}', '{"rows":[null]}', draft([row('a1', 'x', 5, '5', '08:00')]), draft([row('a1', 'x', '5', '5', '08:00'), row('a1', 'y', '5', '5', '08:00')])]) {
    const page = browser({ saved }).ui.mount(component);
    assert.equal(page.nodes().filter(node => node.props['data-home-power-appliance']).length, 1, saved);
  }
});

void test('every sentence has five translations; no promise of money, sale or remote control', async () => {
  const source = [component, detail].map(file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')).join('\n');
  assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|<form\b/u);
  const all = source + JSON.stringify(NOAH_HOME_POWER_MESSAGES);
  assert.doesNotMatch(all, /得した|お得|もうか|必ず|電気を売|募集|you save|savings/iu);
  // 画面のファイルにある日本語の文は、注釈を除いて、全部が 5 つの言葉で引ける。
  const literals = [...source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, '').matchAll(/'([^'\n]*[\u3040-\u30ff\u4e00-\u9fff][^'\n]*)'/gu)].map(match => match[1]);
  assert.ok(literals.length > 60);
  for (const text of literals) assert.equal(NOAH_MESSAGES[text]?.filter(Boolean).length, 5, text);
  for (const [text, values] of Object.entries(NOAH_HOME_POWER_MESSAGES)) {
    assert.equal(values.length, 5, text);
    const slots = [...text.matchAll(/\{\w+\}/gu)].map(match => match[0]).sort();
    for (const value of values) { assert.ok(value.trim()); assert.deepEqual([...value.matchAll(/\{\w+\}/gu)].map(match => match[0]).sort(), slots, value); }
  }
  for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) {
    const { ui } = browser({ locale, saved: draft([row('a1', 'Washer', '500', '60', '18:00'), row('a2', 'Dryer', '1200', '60', '18:00')]) });
    const page = ui.mount(component);
    await press(page, NOAH_HOME_POWER_MESSAGES['計算する'][['en', 'zh-CN', 'ko', 'es', 'ar'].indexOf(locale)]);
    if (locale !== 'zh-CN') assert.doesNotMatch(page.text(), /[\u3040-\u30ff\u4e00-\u9fff]/u, locale);
    else assert.doesNotMatch(page.text(), /[\u3040-\u30ff]/u, locale);
  }
});
