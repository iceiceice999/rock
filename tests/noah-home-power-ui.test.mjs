import { compileFunction } from 'node:vm';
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
    compileFunction(code, ['exports', 'require'])(exports, name => modules[name] ?? assert.fail(name));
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

const cards = page => page.nodes().filter(node => node.props['data-home-power-appliance']);
const field = (page, card, type, n = 0) => page.nodes(card).filter(node => node.type === type)[n];

void test('a new appliance has no kind and does not move until the owner says so; each edit rewrites one key', async () => {
  const { ui, stored, writes } = browser(), page = ui.mount(component);
  assert.equal(field(page, cards(page)[0], 'select').props.value, '');
  assert.equal(page.nodes(cards(page)[0]).find(node => node.props.type === 'checkbox').props.checked, false);
  await press(page, '計算する');
  assert.match(page.text(), /家電の種類を選んでください/u);
  await page.change(field(page, cards(page)[0], 'input'), '洗濯機');
  await page.change(field(page, cards(page)[0], 'input', 1), '500');
  assert.deepEqual([JSON.parse(stored.get(KEY)).rows[0].name, JSON.parse(stored.get(KEY)).rows[0].watts], ['洗濯機', '500']);
  assert.deepEqual([...new Set(writes)], [KEY]);
  await page.change(field(page, cards(page)[0], 'input', 1), '1'.repeat(30));
  assert.equal(browser({ saved: stored.get(KEY) }).ui.mount(component).text().includes('洗濯機'), true, 'a long number never makes the saved list unreadable');
});

void test('a protected appliance has no move switch, says why, and is never listed as something to change', async () => {
  for (const kind of ['medical', 'fridge', 'climate']) {
    const page = browser({ saved: draft([row('a1', '機器', '900', '60', '18:00', { kind }), row('a2', '食洗機', '800', '60', '18:00')]) }).ui.mount(component);
    assert.equal(page.nodes(cards(page)[0]).some(node => node.props.type === 'checkbox'), false, kind);
    assert.match(page.text(cards(page)[0]), /動かす案も、止める案も出しません/u, kind);
    assert.equal(page.nodes(cards(page)[1]).some(node => node.props.type === 'checkbox'), true, kind);
    await press(page, '計算する');
    assert.deepEqual(page.nodes().map(node => node.props['data-home-power-move']).filter(Boolean), ['a2'], kind);
  }
});

void test('a failed save is shown, keeps the edits on screen, and goes away after a good save', async () => {
  let full = true;
  const stored = new Map([[KEY, draft([row('a1', '電子レンジ', '600', '5', '08:00')])]]);
  const ui = screen({ now: Date.UTC(2026, 11, 25, 3), modules: { '@/lib/noah-home-power': power }, localStorage: { getItem: key => stored.get(key) ?? null, setItem(key, value) { if (full) throw Error('quota'); stored.set(key, value); }, removeItem: key => stored.delete(key) } });
  const page = ui.mount(component);
  assert.doesNotMatch(page.text(), /保存できませんでした/u);
  await page.change(field(page, cards(page)[0], 'input'), 'オーブン');
  await page.change(field(page, cards(page)[0], 'input', 1), '900');
  assert.match(page.text(), /この端末に保存できませんでした。/u);
  assert.deepEqual([0, 1].map(n => field(page, cards(page)[0], 'input', n).props.value), ['オーブン', '900']);
  full = false;
  await page.change(field(page, cards(page)[0], 'input', 1), '950');
  assert.doesNotMatch(page.text(), /保存できませんでした/u);
  assert.equal(JSON.parse(stored.get(KEY)).rows[0].name, 'オーブン');
});

const measured = (deviceId, watts) => ({ deviceId, watts, startedAt: new Date(2026, 11, 24, 12).toISOString(), endedAt: new Date(2026, 11, 24, 13).toISOString(), basis: 'measured' });
void test('a measurement from another tab survives, with or without the storage event', async () => {
  const rows = [row('a1', '洗濯機', '500', '60', '18:00'), row('a2', '食洗機', '1200', '60', '18:00')];
  for (const told of [true, false]) {
    const { ui, stored } = browser({ saved: draft(rows) }), page = ui.mount(component);
    await press(page, '計算する');
    stored.set(KEY, draft(rows, { records: [measured('a1', 480)] }));
    if (told) {
      ui.dispatch(Object.assign(new Event('storage'), { key: KEY }));
      await page.flush();
      assert.match(page.text(), /実測: 480 W/u);
    }
    await page.change(field(page, cards(page)[1], 'input', 1), '1100');
    const saved = JSON.parse(stored.get(KEY));
    assert.deepEqual(saved.records.map(one => [one.deviceId, one.watts]), [['a1', 480]]);
    assert.equal(saved.rows[1].watts, '1100');
  }
});

void test('removing an appliance drops its half-typed measurement, so a new one with the same id starts empty', async () => {
  const { ui } = browser({ saved: draft([row('a1', '洗濯機', '500', '60', '18:00'), row('a2', '食洗機', '1200', '60', '18:00')]) }), page = ui.mount(component);
  const meter = () => page.nodes().find(node => node.props['data-home-power-meter'] === 'a2');
  await press(page, '計算する');
  await page.change(field(page, meter(), 'input'), '777');
  await page.press(page.nodes(cards(page)[1]).find(node => node.type === 'button'));
  await press(page, '家電を足す');
  assert.equal(cards(page)[1].props['data-home-power-appliance'], 'a2');
  await page.change(field(page, cards(page)[1], 'select'), 'general');
  for (const [n, value] of [[0, '炊飯器'], [1, '700'], [2, '30'], [3, '18:00']]) await page.change(field(page, cards(page)[1], 'input', n), value);
  await press(page, '計算する');
  assert.equal(field(page, meter(), 'input').props.value, '');
});

void test('an impossible saved day starts clean; two measurements for one day keep only the last', async () => {
  const rows = [row('a1', '洗濯機', '500', '60', '18:00')];
  for (const day of ['2026-02-30', '2026-13-01', '2026-00-10']) assert.doesNotMatch(browser({ saved: draft(rows, { day }) }).ui.mount(component).text(), /洗濯機/u, day);
  const page = browser({ saved: draft(rows, { records: [measured('a1', 300), measured('a1', 450)] }) }).ui.mount(component);
  await press(page, '計算する');
  assert.equal(page.text(page.nodes().find(node => 'data-home-power-measured' in node.props)), '450 W');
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
