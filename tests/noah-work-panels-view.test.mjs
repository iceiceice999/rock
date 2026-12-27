// 漫画のコマの部品（components/noah-work-panels.tsx）の試験。決まりは docs/precedents/rulings/eve-work-panels.md の R-02・R-03・R-05 と 8 章。
// 押した時の動きは画面の試験の台（tests/fixtures/noah/screen.mjs）で、出る HTML（文字を逃がす事）は本物の React（react-dom/server）で確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { renderToStaticMarkup } from 'react-dom/server';
import * as workPanels from '../lib/noah-work-panels.ts';
import { screen } from './fixtures/noah/screen.mjs';

const FILE = 'components/noah-work-panels.tsx';
const SOURCE = readFileSync(new URL(`../${FILE}`, import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../components/noah-work-panels.module.css', import.meta.url), 'utf8');
const LOCALES = ['ja', 'en', 'zh-CN', 'ko', 'es', 'ar'];
const AGENT = { id: 'mcp-registry:a.example/x', name: 'しらべる係' };
const ROLES = ['gather', 'compare', 'explain', 'make', 'remind', 'act'];
const step = (index, state = 'succeeded', extra = {}) => ({ index, kind: 'agent', role: ROLES[index % ROLES.length], state, agent: AGENT, ...extra });
const DONE = { state: 'succeeded', current: 1, steps: [step(0), step(1)] };
const STOPPED = { state: 'failed', current: 1, steps: [step(0), step(1, 'failed')] };
const RUNNING = { state: 'running', current: 1, steps: [step(0), step(1, 'running')] };
const SIGN = { title: '保育園の一覧', count: 7 };
/** 成果の題の決まった言葉の訳（試験用の 1 つ）。 */
const RESULT_WORDS = { '届いた一覧': 'List received' };

/** 本物の React で、サーバーの HTML にする。 */
function html(props, locale = 'ja') {
  const nodeRequire = createRequire(import.meta.url), unit = { exports: {} };
  const code = ts.transpileModule(SOURCE, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  const load = (id) => id === '@/lib/noah-work-panels' ? workPanels
    : id === './noah-locale' ? { useNoahLocale: () => ({ locale, t: (text) => (locale === 'ja' ? text : RESULT_WORDS[text] ?? text) }) }
    : id.endsWith('.module.css') ? { default: new Proxy({}, { get: (_, name) => String(name) }) } : nodeRequire(id);
  // oxlint-disable-next-line no-implied-eval, no-new-func -- 試験の中だけで、この部品のファイルを動かす。
  new Function('exports', 'require', 'module', code)(unit.exports, load, unit);
  return renderToStaticMarkup(nodeRequire('react').createElement(unit.exports.NoahWorkPanels, props));
}
const words = (markup) => markup.replace(/<[^>]*>/gu, '\n');
const count = (markup, pattern) => (markup.match(pattern) ?? []).length;
const PANEL = /<figure /gu, STILL = '場面を見る', MOVING = '閉じる';
const stage = (options = {}) => screen({ modules: { '@/lib/noah-work-panels': workPanels }, ...options });
const reel = (page) => page.nodes().find((node) => node.props['data-noah-panel-reel']);

void test('9 つの場面に、形の違う小道具が 1 つずつある（R-02）', () => {
  const all = { state: 'succeeded', current: 6, steps: [...ROLES.map((_, index) => step(index)), step(6, 'succeeded', { kind: 'person' })] };
  const art = new Map();
  for (const markup of [html({ run: all }), html({ run: STOPPED })]) {
    for (const [, scene, body] of markup.matchAll(/<symbol id="[^"]*-scene-([a-z]+)"[^>]*>(.*?)<\/symbol>/gu)) {
      art.set(scene, [...body.matchAll(/ d="([^"]+)"/gu)].map((match) => match[1]).join('|'));
    }
  }
  assert.deepEqual([...art.keys()].toSorted((a, b) => a.localeCompare(b)), Object.keys(workPanels.NOAH_PANEL_SCENES).toSorted((a, b) => a.localeCompare(b)));
  assert.equal(art.size, 9);
  assert.ok([...art.values()].every(Boolean));
  assert.equal(new Set(art.values()).size, 9);
});

void test('頭・目・持ち物が絵に出て、参照する symbol が必ずある。同じ Agent は同じ姿（R-03）', () => {
  const seen = { head: new Set(), eyes: new Set(), item: new Set() };
  // 分野ごとに持ち物が違うので、名前の分野を散らす。
  const names = ['invoice payment 請求', 'marketing sales 営業', 'code developer 開発', 'web research 調査', '学習 study', '料理 レシピ recipe', 'data chart 分析', 'video image 動画', 'translate writing 翻訳', 'assistant 秘書', '係'];
  for (let n = 0; n < 660; n++) {
    const agent = { id: `agent-${n}`, name: names[n % names.length] }, look = workPanels.noahPanelLook(agent);
    if (seen.head.has(look.head) && seen.eyes.has(look.eyes) && (!look.item || seen.item.has(look.item))) continue;
    const markup = html({ run: { state: 'running', current: 0, steps: [step(0, 'running', { agent })] } });
    assert.ok(markup.includes(`data-head="${look.head}"`));
    assert.ok(markup.includes(`-eyes-${look.eyes}"`));
    if (look.item) assert.ok(markup.includes(`-item-${look.item}"`));
    const ids = new Set([...markup.matchAll(/<symbol id="([^"]+)"/gu)].map((match) => match[1]));
    for (const [, id] of markup.matchAll(/<use href="#([^"]+)"/gu)) assert.ok(ids.has(id), id);
    assert.equal(markup, html({ run: { state: 'running', current: 0, steps: [step(0, 'running', { agent })] } }));
    seen.head.add(look.head); seen.eyes.add(look.eyes); if (look.item) seen.item.add(look.item);
  }
  assert.deepEqual([seen.head.size, seen.eyes.size, seen.item.size], [3, 6, workPanels.NOAH_PANEL_ITEMS.length]);
});

void test('決まった絵がある Agent は、その絵を使う。外の住所は使わない', () => {
  const drawn = (picture) => html({ run: { state: 'running', current: 0, steps: [step(0, 'running', { agent: { ...AGENT, picture } })] } });
  assert.match(drawn('/characters/a.webp'), /<image href="\/characters\/a\.webp"/u);
  assert.equal(count(drawn('/characters/a.webp'), /<use href="#[^"]*-base-/gu), 0);
  for (const outside of ['https://example.org/a.png', '//example.org/a.png']) assert.equal(count(drawn(outside), /example\.org/gu), 0);
});

void test('看板: 終わりのコマに題と件数が出る。渡さない時と、止まった時には出ない（R-05）', () => {
  const signed = html({ run: DONE, sign: SIGN });
  assert.match(signed.slice(signed.indexOf('data-final')), /data-noah-panel-sign.*保育園の一覧.*7 件/u);
  assert.equal(count(signed, /data-noah-panel-sign/gu), 1);
  for (const markup of [html({ run: DONE }), html({ run: DONE, sign: null }), html({ run: STOPPED, sign: SIGN }), html({ run: RUNNING, sign: SIGN })]) {
    assert.ok(!markup.includes('data-noah-panel-sign'));
    assert.ok(!markup.includes('保育園'));
  }
  assert.ok(html({ run: DONE }).includes('できた！'));
  for (const locale of LOCALES) assert.match(words(html({ run: DONE, sign: SIGN }, locale)), /7/u);
  assert.match(words(html({ run: DONE, sign: { title: '届いた画像', count: 3, images: true } }, 'en')), /Images received\n+3 images/u);
});

void test('看板の題は、文字としてだけ出る。40 字で切れる', () => {
  for (const [title, escaped] of [['<script>alert(1)</script>', '&lt;script&gt;alert(1)&lt;/script&gt;'], ['<a href="//x.test">開く</a>', '&lt;a href=&quot;//x.test&quot;&gt;開く&lt;/a&gt;']]) {
    const markup = html({ run: DONE, sign: { title } });
    assert.ok(markup.includes(escaped));
    assert.ok(!/<script|<a[ >]/iu.test(markup));
  }
  assert.ok(!/<a[ >]/u.test(html({ run: DONE, sign: { title: 'https://example.org/a' } })));
  const long = html({ run: DONE, sign: { title: 'あ'.repeat(60) } });
  assert.ok(long.includes('あ'.repeat(39) + '…'));
  assert.ok(!long.includes('あ'.repeat(40)));
  assert.ok(!SOURCE.includes('dangerouslySetInnerHTML'));
});

void test('終わっていない仕事に「できた」と動きのボタンが出ない。まだの工程は、しゃべらない', () => {
  const waiting = { state: 'waiting', current: -1, steps: [step(3, 'pending')].map((one) => ({ ...one, index: 0 })) };
  for (const run of [RUNNING, waiting]) {
    const markup = html({ run, sign: SIGN });
    assert.ok(!markup.includes('できた'));
    assert.ok(!markup.includes('<button'));
  }
  assert.ok(!html({ run: waiting }).includes('いま 作ってる'));
  assert.equal(count(html({ run: waiting }), PANEL), 1);
});

void test('「始めた」のコマは 1 枚だけで、全部のコマの数も「できた」も「いま 作ってる」も出さない（R-10）', () => {
  for (const locale of LOCALES) {
    const markup = html({ run: workPanels.noahPanelRunStarted(AGENT) }, locale), shown = words(markup);
    assert.equal(count(markup, PANEL), 1);
    assert.ok(markup.includes('data-state="now"') && !markup.includes('<button') && !markup.includes('class="progress"'));
    assert.ok(shown.includes(workPanels.NOAH_PANEL_STARTED[locale][1]));
    for (const scene of ['make', 'done']) assert.ok(!shown.includes(workPanels.NOAH_PANEL_SCENES[scene][locale][1]));
  }
});

void test('「第 n 話」は、episode がある時だけ。前の話の終わりの 1 枚を先頭に置き、看板は入れない', () => {
  assert.ok(!html({ run: DONE }).includes('話'));
  assert.ok(!html({ run: DONE, episode: null }).includes('話'));
  const plain = html({ run: DONE, episode: { number: 3 } }), linked = html({ run: DONE, sign: SIGN, episode: { number: 3, previous: DONE } });
  assert.ok(plain.includes('第 3 話'));
  assert.equal(count(linked, PANEL), count(plain, PANEL) + 1);
  assert.ok(linked.indexOf('第 2 話') < linked.indexOf('第 3 話'));
  assert.equal(count(linked, /data-noah-panel-sign/gu), 1);
  assert.ok(linked.indexOf('data-noah-panel-sign') > linked.indexOf('第 3 話'));
  assert.equal(count(html({ run: DONE, episode: { number: 3, previous: RUNNING } }), PANEL), count(plain, PANEL), '終わっていない前の話は描かない');
  assert.equal(new Set(LOCALES.map((locale) => words(html({ run: DONE, episode: { number: 3 } }, locale)))).size, 6);
});

void test('compact は 1 枚だけ。ボタン・帯・話の番号が無い', () => {
  for (const run of [DONE, STOPPED, RUNNING]) {
    const markup = html({ run, sign: SIGN, episode: { number: 3, previous: DONE }, compact: true });
    assert.equal(count(markup, PANEL), 1);
    for (const none of ['<button', 'class="progress"', '第 3 話']) assert.ok(!markup.includes(none), none);
  }
  assert.ok(html({ run: DONE, compact: true }).includes('できた！'));
  assert.ok(html({ run: RUNNING, compact: true }).includes('data-state="now"'));
});

void test('工程が 50 を超える仕事は、最後の 12 コマに絞り「ほか n コマ」と出す', () => {
  const many = (state) => ({ state, current: 59, steps: Array.from({ length: 60 }, (_, index) => step(index, state === 'running' && index === 59 ? 'running' : 'succeeded')) });
  const ended = html({ run: many('succeeded') }), going = html({ run: many('running') });
  assert.equal(count(ended, PANEL), 13);
  assert.ok(ended.includes('ほか 48 コマ'));
  assert.equal(count(going, PANEL), 13);
  assert.ok(going.includes('ほか 47 コマ'));
  assert.ok(going.includes('60 / 全 61 コマ'));
  assert.ok(!html({ run: DONE }).includes('ほか '));
});

void test('続けて任せる仕事は、記録にある数だけを出し、「できた」と全部のコマの数を出さない', () => {
  const now = new Date(2026, 11, 25, 9, 0).getTime(), at = new Date(2026, 11, 25, 18, 5).getTime();
  const text = (today, extra = {}, locale = 'ja') => stage({ now, locale }).mount(`${FILE}#NoahWorkPanels`, { run: { ...RUNNING, steps: [step(0, 'running')], current: 0, today, ...extra } }).text();
  assert.ok(text({ runs: 3, nextAt: at, running: true }).includes('今日 3 回目・次は 18:05'));
  assert.ok(!text({ runs: 3, nextAt: at, running: true }).includes('全 '));
  assert.ok(!text({ runs: 3, nextAt: null, running: true }).includes('次は'));
  const first = text({ runs: 0, nextAt: at, running: false });
  assert.ok(first.includes('次は 18:05') && !first.includes('回目'));
  assert.match(text({ runs: 1, nextAt: at + 86_400_000, running: false }), /次は 12月26日 18:05/u);
  assert.ok(!text({ runs: 3, nextAt: null, running: false }, { state: 'succeeded' }).includes('できた'));
  const paused = html({ run: { state: 'stopped', current: 0, steps: [], agent: AGENT, today: { runs: 2, nextAt: null, running: false } } });
  assert.ok(paused.includes('今日 2 回目') && paused.includes('止まった') && !paused.includes('<button'));
  for (const locale of LOCALES) assert.match(text({ runs: 3, nextAt: at, running: true }, {}, locale), /3.*18:05/u);
});

void test('記録の形が古い・欠けている時は、落ちずに何も描かない', () => {
  for (const run of [null, undefined, {}, { ...DONE, steps: undefined }, { ...DONE, steps: {} }, { ...DONE, steps: [null] }, { ...DONE, steps: [{}] }, { ...DONE, state: 'odd' }, { ...DONE, current: undefined }]) {
    assert.equal(html({ run }), '');
    assert.equal(html({ run, compact: true }), '');
  }
  assert.ok(html({ run: DONE, sign: { title: 5, count: 'x' }, episode: { number: 'x', previous: { steps: 1 } } }).includes('できた！'));
});

void test('お金の表示が無い', () => {
  for (const locale of LOCALES) for (const run of [DONE, STOPPED, RUNNING]) {
    assert.doesNotMatch(words(html({ run, sign: SIGN, episode: { number: 2, previous: DONE } }, locale)), /[円¥￥$₩€]/u);
  }
});

void test('終わりの 1 枚を押すと、決まった順で場面が出て、5 秒で止まる。通信しない', async () => {
  const world = stage(), page = world.mount(`${FILE}#NoahWorkPanels`, { run: DONE, sign: SIGN });
  assert.equal(reel(page), undefined);
  await page.click(STILL);
  assert.equal(reel(page).props['data-moving'], true);
  assert.deepEqual(page.nodes(reel(page)).filter((node) => node.type === 'figure').map((node) => node.props['data-scene']), ['gather', 'compare', 'done']);
  await page.tick(workPanels.NOAH_PANEL_REEL_MS - 1);
  assert.ok(reel(page));
  await page.tick(1);
  assert.equal(reel(page), undefined);
  await page.tick(60_000);
  assert.equal(reel(page), undefined, 'くり返さない');
  await page.click(STILL);
  await page.click(MOVING);
  assert.equal(reel(page), undefined);
  assert.equal(world.calls.length, 0);
});

void test('同時に動く絵は 1 つまで。画面の外に出たら止まる', async () => {
  const watchers = [];
  class IntersectionObserver { constructor(seen) { this.seen = seen; watchers.push(this); } observe() {} disconnect() { this.off = true; } }
  const world = stage({ IntersectionObserver, hostElement: () => ({}) }), props = { run: DONE };
  const a = world.mount(`${FILE}#NoahWorkPanels`, props), b = world.mount(`${FILE}#NoahWorkPanels`, props);
  await a.click(STILL);
  assert.ok(reel(a));
  await b.click(STILL);
  a.render();
  assert.equal(reel(a), undefined);
  assert.ok(reel(b));
  assert.equal(watchers[0].off, true);
  watchers[1].seen([{ isIntersecting: true }]);
  b.render();
  assert.ok(reel(b));
  watchers[1].seen([{ isIntersecting: false }]);
  b.render();
  assert.equal(reel(b), undefined);
});

void test('動きを減らす設定の人には、動かさず、場面を並べたままにする', async () => {
  const page = stage({ matchMedia: (query) => ({ matches: query.includes('reduce') }) }).mount(`${FILE}#NoahWorkPanels`, { run: DONE });
  await page.click(STILL);
  assert.deepEqual([reel(page).props['data-noah-panel-reel'], reel(page).props['data-moving']], ['row', undefined]);
  await page.tick(60_000);
  assert.ok(reel(page), '読んでいる途中で消えない');
  await page.click(MOVING);
  assert.equal(reel(page), undefined);
});

void test('CSS: 動きは 1 回・5 秒。動きを減らす設定の分岐がある。押す所は 44px 以上', () => {
  assert.equal(workPanels.NOAH_PANEL_REEL_MS, 5_000);
  assert.match(CSS, /@media \(prefers-reduced-motion: reduce\) \{[^@]*animation: none/u);
  const moving = CSS.match(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/u)[0];
  const declared = [...CSS.matchAll(/animation: ([^;]+);/gu)].map((match) => match[1]).filter((value) => value !== 'none');
  assert.ok(declared.length >= 3);
  for (const value of declared) {
    assert.match(value, / 1 both$/u);
    assert.ok(moving.includes(value), '動きは、減らす設定でない時の分岐の中だけ');
  }
  assert.ok(declared.includes('reel 5s linear 1 both'));
  assert.doesNotMatch(CSS, /infinite/u);
  assert.match(CSS, /\.play \{[^}]*min-width: 44px;[^}]*min-height: 44px;/u);
});

void test('看板の決まった題は見る人の言葉で出し、成果から取った名前は訳さない（R-05）', () => {
  const english = words(html({ run: DONE, sign: { title: '届いた一覧', count: 2 } }, 'en'));
  assert.match(english, /List received/u);
  assert.ok(!english.includes('届いた一覧'));
  assert.match(words(html({ run: DONE, sign: SIGN }, 'en')), /保育園の一覧/u);
});

/** 保存の試験。書き出しの約束を、試験の側で終わらせる。計画は本物で作る。 */
const { noahPanelExportPlan } = await import('../lib/noah-panel-export.ts');
function saving(props, options = {}) {
  const plans = [], ends = [];
  const lib = { noahPanelExportPlan, saveNoahPanelReel: (key, plan) => { plans.push({ key, plan }); return new Promise((resolve, reject) => { ends.push({ resolve, reject }); }); } };
  const world = screen({ modules: { '@/lib/noah-work-panels': workPanels, '@/lib/noah-panel-export': lib }, ...options });
  const page = world.mount(`${FILE}#NoahWorkPanels`, props);
  const area = () => page.nodes().find((node) => node.props['data-noah-panel-save']);
  return { world, page, plans, ends, area, box: () => page.nodes(area()).find((node) => node.type === 'input'), button: () => page.nodes(area()).find((node) => node.type === 'button') };
}

void test('保存: 終わりの 1 枚にだけボタンがある。途中・一覧の小さい 1 枚・続けて任せる仕事には無い（R-09）', () => {
  assert.equal(count(html({ run: DONE, sign: SIGN }), /data-noah-panel-save/gu), 1);
  assert.equal(count(html({ run: STOPPED }), /data-noah-panel-save/gu), 1);
  for (const props of [{ run: RUNNING }, { run: DONE, compact: true }, { run: { ...DONE, today: { runs: 1, nextAt: null, running: false } } }]) assert.ok(!html(props).includes('data-noah-panel-save'));
  assert.match(html({ run: DONE, sign: SIGN }), /<input type="checkbox"\/>/u, '「文字も入れる」は、初めは外れている');
  for (const props of [{ run: DONE }, { run: STOPPED, sign: SIGN }]) assert.ok(!html(props).includes('type="checkbox"'));
});

void test('保存: 初めは成果の文字を渡さず、選んだ時だけ渡す。最中は押せず、何で保存したかを出す（R-05・R-09）', async () => {
  const { world, page, plans, ends, area, box, button } = saving({ run: DONE, sign: SIGN });
  await page.click('保存する');
  assert.equal(button().props.disabled, true);
  assert.equal(box().props.disabled, true);
  assert.ok(!JSON.stringify(plans[0].plan).includes('保育園'));
  assert.ok(!JSON.stringify(plans[0].plan).includes(AGENT.name));
  assert.ok(plans[0].plan.scenes.every((scene) => scene.art.length > 10 && scene.art.every((shape) => shape.d && !/NaN|undefined/u.test(JSON.stringify(shape)) && shape.fill !== 'var(--c)')));
  for (const [format, message] of [['video', '動画で保存した'], ['gif', 'GIF で保存した'], ['image', '絵で保存した']]) {
    ends.at(-1).resolve(format);
    await page.flush();
    assert.ok(page.text(area()).includes(message));
    assert.equal(button().props.disabled, false);
    await page.click('保存する');
  }
  ends.at(-1).resolve('gif');
  await page.flush();
  box().props.onChange({ target: { checked: true } });
  page.render();
  await page.click('保存する');
  assert.deepEqual(plans.at(-1).plan.sign, { title: '保育園の一覧', count: '7 件' });
  assert.equal(new Set(plans.map((one) => one.key)).size, 1);
  assert.equal(world.calls.length, 0);
});

void test('保存: 失敗しても、画面の成果とコマは消えない', async () => {
  const { page, ends, area, button } = saving({ run: DONE, sign: SIGN });
  const figures = () => page.nodes().filter((node) => node.type === 'figure').map((node) => page.text(node)), before = figures();
  for (const fail of [(end) => end.resolve(null), (end) => end.reject(Error('x'))]) {
    await page.click('保存する');
    fail(ends.at(-1));
    await page.flush();
    assert.ok(page.text(area()).includes('保存できなかった'));
    assert.deepEqual(figures(), before);
    assert.ok(page.text().includes('保育園の一覧'));
    assert.equal(button().props.disabled, false);
  }
  // 本物の書き出しで、絵を描けない端末でも、画面は落ちない。
  const real = stage().mount(`${FILE}#NoahWorkPanels`, { run: DONE, sign: SIGN });
  await real.click('保存する');
  assert.ok(real.text().includes('保存できなかった') && real.text().includes('保育園の一覧'));
});

void test('保存の文は、6 つの言葉で別々にあり、お金の表示が無い。押す所は 44px 以上（R-06）', () => {
  const texts = LOCALES.map((locale) => { const markup = html({ run: DONE, sign: SIGN }, locale); return words(markup.slice(markup.indexOf('data-noah-panel-save'))); });
  assert.equal(new Set(texts).size, 6);
  for (const text of texts) assert.doesNotMatch(text, /[円¥￥$₩€]/u);
  assert.match(CSS, /\.save button \{[^}]*min-width: 44px;[^}]*min-height: 44px;/u);
  assert.match(CSS, /\.save label \{[^}]*min-height: 44px;/u);
});

void test('CSS: コマの中の字は、置いた画面の字の色に負けない。白い紙の上は、いつも墨の色', () => {
  // 成果のタイムライン（.feed p { color: var(--muted) }）の中で、暗い表示の時に「できた！」が白い紙の上で消えていた（2026-12-27）。
  // クラス 2 つ分の強さで書いて、外の「クラス＋要素」の決まりより先に効かせる。
  assert.match(CSS, /\.book :is\(\.bubble, \.sign, \.sfx, \.progress\) \{ color: var\(--comic-ink\); \}/u);
  assert.match(CSS, /\.book :is\([^)]*\.more[^)]*\) \{ color: var\(--noah-theme-text, var\(--comic-ink\)\); \}/u);
});
