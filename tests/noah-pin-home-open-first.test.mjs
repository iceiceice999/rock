// 仕様書 251 の 2.4: ホームの一覧は、保存先を待たずに読む。保存先ができたら ?scope=1 で本人の印だけを入れ、
// 保存先ができる前に押した「表示しない」は、保存先と印を待ってから送る。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';

const item = id => ({ id, name: id, provider: id, summary: '', host: null, topic: 'data', shape: 0, savedIn: [] });
const page = (ids, cursor = null, ownerScope = null) => ({ body: { items: ids.map(item), nextCursor: cursor, total: 40, ownerScope } });

function mount(fetch, props = {}) {
  const state = { ready: false, grid: null, started: null };
  const watchers = new Set();
  let release;
  state.started = new Promise(resolve => { release = resolve; });
  const ui = screen({ fetch, modules: {
    './noah-pin-grid': { default: props => { state.grid = props; return null; } },
    './noah-browser-ready': { useNoahBrowserReady: () => state.ready },
    '@/lib/noah-browser-start': { noahBrowserStarted: () => state.started },
  },
  hostElement: (_type, p) => p['data-noah-feed-end'] !== undefined ? {} : null,
  IntersectionObserver: class { constructor(cb) { this.cb = cb; } observe() { watchers.add(this); } disconnect() { watchers.delete(this); } },
  });
  const home = ui.mount('components/noah-pin-home.tsx', props);
  return { ui, home, state, start: () => { state.ready = true; release(); home.render(); }, enter: () => { for (const w of watchers) w.cb([{ isIntersecting: true }]); } };
}
const scopeCalls = ui => ui.calls.filter(call => call.url.includes('scope=1'));

void test('the list loads before the workspace, then the owner scope is read once and adopted without reloading the cards', async () => {
  const t = mount(async ({ url }) => url.includes('scope=1') ? { body: { ownerScope: 'owner-v1:test' } } : page(['a', 'b'], '20.x'));
  await t.home.flush();
  assert.deepEqual(Array.from(t.state.grid.items, i => i.id), ['a', 'b'], 'cards come before the workspace');
  assert.equal(t.state.grid.signedIn, false); assert.equal(t.state.grid.waitingScope, true);
  assert.equal(scopeCalls(t.ui).length, 0, 'the scope waits for the workspace');
  t.start(); await t.home.flush();
  assert.equal(scopeCalls(t.ui).length, 1);
  assert.equal(t.state.grid.signedIn, true); assert.equal(t.state.grid.ownerScope, 'owner-v1:test'); assert.equal(t.state.grid.waitingScope, false);
  assert.equal(t.ui.calls.filter(call => call.url.includes('cursor=0')).length, 1, 'the cards are not read again');
  t.home.render(); await t.home.flush();
  assert.equal(scopeCalls(t.ui).length, 1, 'once');
});

void test('a continuation read after the workspace keeps the cards when the first page was anonymous', async () => {
  const t = mount(async ({ url }) => url.includes('scope=1') ? { body: { ownerScope: null } } : url.includes('cursor=0') ? page(['a'], '20.x') : page(['b'], null, 'owner-v1:test'));
  await t.home.flush();
  t.enter(); await t.home.flush();
  assert.deepEqual(Array.from(t.state.grid.items, i => i.id), ['a', 'b']);
  assert.equal(t.state.grid.ownerScope, 'owner-v1:test');
  assert.equal(t.ui.calls.filter(call => call.url.includes('cursor=0')).length, 1, 'not restarted');
});

void test('hiding before the workspace waits for it and the owner scope, then sends with that scope', async () => {
  const t = mount(async ({ url, method }) => method === 'POST' ? { body: {} } : url.includes('scope=1') ? { body: { ownerScope: 'owner-v1:test' } } : page(['a', 'b']));
  await t.home.flush();
  const hiding = t.state.grid.onHide('a');
  await t.home.flush();
  assert.equal(t.ui.calls.filter(call => call.method === 'POST').length, 0, 'nothing is sent before the workspace');
  t.start(); await hiding; await t.home.flush();
  const [sent] = t.ui.calls.filter(call => call.method === 'POST');
  assert.equal(sent.url, '/api/noah/boards'); assert.equal(sent.headers['X-Rock-Owner-Scope'], 'owner-v1:test');
  assert.deepEqual(sent.body, { action: 'hide', familyId: 'a' });
  assert.deepEqual(Array.from(t.state.grid.items, i => i.id), ['b']);
  assert.equal(scopeCalls(t.ui).length, 1, 'the press and the workspace share one scope request');
});

void test('a real owner change on a continuation still restarts the list', async () => {
  const t = mount(async ({ url }) => url.includes('cursor=0') ? page(['old'], '20.x', 'owner-a') : page(['b'], null, 'owner-b'));
  t.state.ready = true;
  await t.home.flush();
  t.enter(); await t.home.flush();
  assert.equal(t.ui.calls.filter(call => call.url.includes('cursor=0')).length, 2);
});

void test('saving before the workspace shows a waiting mark, not the sign-in link, then reads the boards once the scope arrives', async () => {
  let release;
  const started = new Promise(resolve => { release = resolve; });
  const ui = screen({ fetch: async () => ({ body: { mine: [{ id: 'board-1', name: '仕事', visibility: 'private', pins: 0, revision: 1 }] } }),
    modules: { '@/lib/noah-browser-start': { noahBrowserStarted: () => started } } });
  const props = { pin: item('a'), signedIn: false, waiting: true, ownerScope: null, onClose() {}, onChange() {} };
  const sheet = ui.mount('components/noah-pin-grid.tsx#NoahSaveSheet', props);
  await sheet.flush();
  assert.match(sheet.text(), /読み込んでいます…/); assert.doesNotMatch(sheet.text(), /eSIM/);
  assert.equal(ui.calls.length, 0);
  release(); Object.assign(props, { signedIn: true, waiting: false, ownerScope: 'owner-v1:test' }); sheet.render(); await sheet.flush();
  assert.match(sheet.text(), /仕事/);
  assert.deepEqual(Array.from(ui.calls, call => call.url), ['/api/noah/boards']);
});

void test('the card loading state draws eight card shapes in the home grid instead of the spinning mark', () => {
  const ui = screen();
  const loading = ui.mount('components/noah-loading.tsx', { variant: 'cards', label: '読み込んでいます…' });
  assert.equal(loading.find('output').length, 1);
  assert.match(loading.text(), /読み込んでいます…/);
  const grid = loading.find('span').filter(node => node.props.className === 'grid');
  assert.equal(grid.length, 1); assert.equal(grid[0].props['aria-hidden'], 'true');
  assert.equal(loading.find('span').filter(node => node.props.className === 'shape').length, 8);
  assert.equal(loading.find('span').filter(node => node.props.className === 'mark').length, 0);
  for (const variant of ['default', 'page', 'connection']) {
    assert.equal(ui.mount('components/noah-loading.tsx', { variant }).find('span').filter(node => node.props.className === 'mark').length, 1, variant);
  }
});

void test('a transient list error retries once, including pagination, but client errors do not retry', async () => {
  const seen = new Map();
  const t = mount(async ({ url }) => {
    if (!url.startsWith('/api/noah/discover?')) return { body:[] };
    const first = url.includes('cursor=0');
    seen.set(url, (seen.get(url) ?? 0)+1);
    if (seen.get(url) === 1) {
      if (first) throw new TypeError('network');
      return { status:503 };
    }
    return first ? page(['a'], '20.x') : page(['b']);
  });
  await t.home.flush();
  t.enter(); await t.home.flush();
  assert.deepEqual(Array.from(t.state.grid.items, item => item.id), ['a','b']);
  assert.deepEqual([...seen.values()], [2, 2]);
  for (const status of [400, 403, 409, 429, 503]) {
    const broken = mount(async () => ({ status, body:{error:'failure'} }));
    await broken.home.flush();
    assert.equal(broken.ui.calls.filter(call => call.url.includes('cursor=0')).length, status === 503 ? 2 : 1);
    assert.ok(broken.home.text().includes('再試行'));
  }
});

void test('a server page replacing an in-flight continuation releases the old cursor and owner', async () => {
  const key = 'q=&source=&order=hot&cursor=0&lang=ja';
  const props = { initialPage:{ key, page:page(['a'], '20.x').body } };
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const t = mount(async ({url}) => {
    if (url.includes('cursor=20.x')) { await held; return page(['stale']); }
    return page(['b'], null, 'owner-new');
  }, props);
  await t.home.flush();
  t.enter(); t.home.render();
  props.initialPage = { key, page:page(['new'], '20.y', 'owner-new').body };
  t.home.render(); release(); await t.home.flush();
  assert.equal(t.state.grid.ownerScope, 'owner-new');
  t.enter(); await t.home.flush();
  assert.deepEqual(Array.from(t.state.grid.items, item => item.id), ['new','b']);
});
