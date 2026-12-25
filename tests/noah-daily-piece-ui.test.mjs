// ホームを開いた時の、今日のピースの自動の 1 回（R-noah-character-03。W-noah-character-4）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import * as view from '../components/noah-character-view.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { createNoahDailyPiece, noahDailyPieceReady, noahPageLooking } = view;

function piece(extra = {}) {
  const state = { now: Date.UTC(2026, 11, 25, 23, 59), looking: true, view: { canDrawToday: true }, reads: 0, draws: 0, answer: { status: 200, result: { piece: 1 } }, ...extra };
  const run = createNoahDailyPiece({
    now: () => state.now, looking: () => state.looking,
    readView: async () => { state.reads++; return state.view; },
    draw: async () => { state.draws++; if (state.answer instanceof Error) throw state.answer; return state.answer; },
  });
  return { state, run };
}

void test('looking means visible and not prerendering', () => {
  assert.equal(noahPageLooking({ visibilityState: 'visible' }), true);
  for (const page of [undefined, {}, { visibilityState: 'hidden' }, { visibilityState: 'prerender' }, { visibilityState: 'visible', prerendering: true }]) assert.equal(noahPageLooking(page), false);
  assert.equal(noahDailyPieceReady(false, { canDrawToday: true }), false);
});

void test('a closed setting, or a piece already drawn, never draws', async () => {
  for (const closed of [null, { canDrawToday: false }]) {
    const { state, run } = piece({ view: closed });
    assert.equal(await run(), null);
    assert.equal(state.draws, 0);
  }
});

void test('a page nobody is looking at asks for nothing, and draws once it is seen', async () => {
  const { state, run } = piece({ looking: false });
  assert.equal(await run(), null);
  assert.deepEqual([state.reads, state.draws], [0, 0]);
  state.looking = true;
  assert.deepEqual(await run(), { piece: 1 });
  assert.equal(state.draws, 1);
});

void test('a page hidden while the answer was on its way does not draw, and tries again when seen', async () => {
  const { state, run } = piece();
  const first = run();
  state.looking = false;
  assert.equal(await first, null);
  assert.equal(state.draws, 0);
  state.looking = true;
  assert.deepEqual(await run(), { piece: 1 });
});

void test('one draw a day however often Home opens; the next day starts at 0:00 UTC', async () => {
  const { state, run } = piece();
  assert.deepEqual(await Promise.all([run(), run()]), [{ piece: 1 }, { piece: 1 }]);
  assert.equal(await run(), null);
  assert.equal(state.draws, 1);
  state.now = Date.UTC(2026, 11, 26);
  await run();
  assert.equal(state.draws, 2);
});

void test('409, other refusals and a lost connection end quietly, without another try that day', async () => {
  for (const answer of [{ status: 409, result: { error: 'already_drawn_today' } }, { status: 503, result: null }, new Error('network')]) {
    const { state, run } = piece({ answer });
    assert.equal(await run(), null);
    assert.equal(await run(), null);
    assert.equal(state.draws, 1);
  }
});

function home({ worn = { canDrawToday: true }, visibilityState = 'visible', reply }) {
  const ui = screen({
    document: { hidden: visibilityState !== 'visible', visibilityState },
    modules: { './use-noah-worn': { loadNoahWorn: async () => worn }, './noah-character-view': view },
    fetch: async () => reply,
  });
  return { ui, page: ui.mount('components/noah-daily-piece.tsx', {}) };
}

void test('the component shows a small notice that can be closed', async () => {
  const { ui, page } = home({ reply: { body: { piece: 4, duplicate: false, completed: false } } });
  await page.flush();
  assert.deepEqual(ui.calls.map((call) => [call.method, call.body]), [['POST', { action: 'puzzle.draw' }]]);
  assert.match(page.text(), /ピース5が出ました。/);
  await page.press(page.find('button')[0]);
  assert.doesNotMatch(page.text(), /ピース5/);
});

void test('the component says when no neurons were added', async () => {
  const { page } = home({ reply: { body: { piece: 4, duplicate: true, granted: 0, capped: true } } });
  await page.flush();
  assert.match(page.text(), /ニューロンは増えませんでした。/);
});

void test('the component stays empty when closed, unseen or refused', async () => {
  for (const [options, sent] of [[{ worn: null }, 0], [{ visibilityState: 'hidden' }, 0], [{ reply: { status: 409, body: { error: 'already_drawn_today' } } }, 1]]) {
    const { ui, page } = home(options);
    await page.flush();
    assert.equal(ui.calls.length, sent);
    assert.equal(page.text().trim(), '');
  }
});

void test('a first read that failed does not use up the day: the next look reads again and draws once', async () => {
  const { state, run } = piece({ view: null });
  assert.equal(await run(), null);
  assert.deepEqual([state.reads, state.draws], [1, 0]);
  state.view = { canDrawToday: true };
  assert.deepEqual(await run(), { piece: 1 });
  assert.equal(await run(), null);
  assert.deepEqual([state.reads, state.draws], [2, 1]);
});

/** 本物の読み置き（use-noah-worn）を使う 1 つの tab。 */
function tab(now, worn) {
  const state = { worn };
  const ui = screen({
    now, document: { hidden: false, visibilityState: 'visible' },
    fetch: async ({ method }) => method === 'POST' ? { body: { piece: 4, duplicate: false, completed: false } } : state.worn,
  });
  const sent = (method) => ui.calls.filter((call) => call.method === method).length;
  return { ui, state, sent, open: async () => { const page = ui.mount('components/noah-daily-piece.tsx', {}); await page.flush(); return page; } };
}

void test('a kept answer from yesterday is not used after 0:00 UTC: the new day is read again and drawn once', async () => {
  const { state, sent, open } = tab(Date.UTC(2026, 11, 25, 23, 59, 40), { body: { open: true, worn: {}, canDrawToday: false } });
  const page = await open();
  assert.deepEqual([sent('GET'), sent('POST')], [1, 0]);
  state.worn = { body: { open: true, worn: {}, canDrawToday: true } };
  await page.tick(30_000); // 60 秒の読み置きの中で、日が変わる。
  await open();
  assert.equal(sent('POST'), 1);
  await open();
  assert.equal(sent('POST'), 1);
});

void test('a closed setting is not asked again within the minute, however often Home opens', async () => {
  const { sent, open } = tab(Date.UTC(2026, 11, 25, 3), { body: { open: false } });
  for (let i = 0; i < 3; i++) await open();
  assert.deepEqual([sent('GET'), sent('POST')], [1, 0]);
});

void test('nothing is asked before the browser has its own session', async () => {
  const ui = screen({
    document: { visibilityState: 'visible' },
    modules: { './use-noah-worn': { loadNoahWorn: async () => { throw new Error('too early'); } }, './noah-browser-ready': { useNoahBrowserReady: () => false }, './noah-character-view': { ...view, createNoahDailyPiece: () => () => { throw new Error('too early'); } } },
    fetch: async () => ({ body: {} }),
  });
  await ui.mount('components/noah-daily-piece.tsx', {}).flush();
  assert.equal(ui.calls.length, 0);
});

void test('it sits on Home once, its words are translated, its targets are 44px, and it never pushes people to come back', () => {
  assert.equal([...source('components/noah-pin-home.tsx').matchAll(/<NoahDailyPiece \/>/g)].length, 1);
  const component = source('components/noah-daily-piece.tsx');
  for (const [, text] of component.matchAll(/\bt\('([^']+)'\)/g)) assert.equal(NOAH_MESSAGES[text]?.filter(Boolean).length, 5, text);
  assert.doesNotMatch(component.replace(/\/\*[\s\S]*?\*\//g, ''), /連続|streak|setInterval/);
  const css = source('components/noah-daily-piece.module.css');
  assert.match(css, /\.note a \{[^}]*min-height: 44px/);
  assert.match(css, /\.note button \{[^}]*min-width: 44px; min-height: 44px/);
});
