// Eye（共通の管理者画面。作業票 291・docs/services/noah-eye.md）の試験。
// 操作の並びと当てる仕組み（当てる・描き直し後に当て直す・取り消す・保存の往復・鍵の安定）、
// 「AI に任せる」の読み取り（英語と日本語）、入口の決め方、Eye でない時に何も起きない事を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { EyeApplier, EyeOpsStore, EYE_HIDDEN_ATTRIBUTE, EYE_OPS_LIMIT, EYE_OPS_STORAGE_KEY, eyeCleanText, parseEyeOps, planEyeOps, serializeEyeOps } from '../lib/eye/ops.ts';
import { parseEyeRequest } from '../lib/eye/ask.ts';
import { EYE_STORAGE_KEY, eyeAudience, eyeDecision, parseEyeState, readEyeState, writeEyeState, clearEyeState } from '../lib/eye/flag.ts';
import { eyeKeyOf, eyePageOf, eyePageSource } from '../lib/eye/noah-parts.ts';
import { EYE_AUDIENCE_TEXT } from '../lib/eye/audiences.ts';
import { EYE_STRINGS } from '../lib/eye/strings.ts';
import { NOAH_SHORT_PAGES, noahShortPageDestination } from '../services/sky-web/noah-page-routes.mjs';
import { withMiniSite } from '../services/sky-web/domain-router.mjs';

/* ── 作り物の DOM（当てる仕組みが使う所だけ） ── */
class FakeStyle {
  constructor() { this.map = new Map(); }
  getPropertyValue(name) { return this.map.get(name)?.value ?? ''; }
  getPropertyPriority(name) { return this.map.get(name)?.priority ?? ''; }
  setProperty(name, value, priority = '') { this.map.set(name, { value, priority }); }
  removeProperty(name) { this.map.delete(name); }
}
class FakeText {
  constructor(data, parent) { this.nodeType = 3; this.data = data; this.parent = parent; }
  get isConnected() { return !!this.parent && this.parent.childNodes.includes(this) && this.parent.isConnected; }
}
class FakeElement {
  constructor(tag, text, doc) { this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = new Map(); this.childNodes = []; this.style = new FakeStyle(); this.connected = true; this.ownerDocument = doc; if (text != null) this.childNodes.push(new FakeText(text, this)); }
  get isConnected() { return this.connected; }
  get textContent() { return this.childNodes.map(node => node.nodeType === 3 ? node.data : node.textContent).join(''); }
  /** React が文字を描き直す時と同じ: 子を 1 つの新しい Text に置き換える。 */
  reactSetText(text) { this.childNodes = [new FakeText(text, this)]; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  hasAttribute(name) { return this.attrs.has(name); }
  removeAttribute(name) { this.attrs.delete(name); }
}
class FakeStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}
const card = (id, name) => { const root = new FakeElement('li'); root.setAttribute('data-agent-pin-id', id); const title = new FakeElement('strong', name); const desc = new FakeElement('span', 'summary of ' + name); return { root, title, desc }; };
const op = (fields) => ({ key: 'card:a', page: '*', kind: 'card', name: 'Alpha', src: 'components/noah-agent-pin.tsx', ...fields });
function setup(page = '/noah') {
  const storage = new FakeStorage();
  const store = new EyeOpsStore(storage, () => 1000);
  const cards = new Map([['card:a', card('a', 'Alpha')], ['card:b', card('b', 'Beta')]]);
  const repaints = [];
  const applier = new EyeApplier(store, {
    page: () => page,
    find: key => { const c = cards.get(key); return c && c.root.isConnected ? [{ root: c.root, title: [c.title], desc: [c.desc] }] : []; },
    repaint: (target, name) => repaints.push([target.root.getAttribute('data-agent-pin-id'), name]),
  });
  return { storage, store, cards, applier, repaints };
}

void test('rename is applied to the text node, re-applied after React re-renders, and undo restores the original', () => {
  const { store, cards, applier, repaints } = setup();
  store.add(op({ type: 'rename', value: 'Renamed', before: 'Alpha' }));
  applier.apply();
  const a = cards.get('card:a');
  assert.equal(a.title.textContent, 'Renamed');
  assert.equal(a.title.getAttribute('data-eye-o'), 'Alpha');
  assert.deepEqual(repaints.at(-1), ['a', 'Renamed']);
  // 2 回目は何も書かない（自分の書き込みで呼ばれ続けない）。
  assert.equal(applier.apply().wrote, 0);
  // React が同じ部品の文字を描き直した（元の文字に戻った）。当て直すと、また変えた名前になる。
  a.title.reactSetText('Alpha');
  assert.ok(applier.apply().wrote > 0);
  assert.equal(a.title.textContent, 'Renamed');
  // 取り消すと、元の文字に戻る。
  store.undoLast();
  applier.apply();
  assert.equal(a.title.textContent, 'Alpha');
  assert.equal(a.title.getAttribute('data-eye-o'), null);
  assert.deepEqual(repaints.at(-1), ['a', null]);
});

void test('a card replaced by a new element (next page of cards, navigation) gets the change again; the old element is let go', () => {
  const { store, cards, applier } = setup();
  store.add(op({ type: 'rename', value: 'Renamed', before: 'Alpha' }));
  store.add(op({ type: 'hide' }));
  applier.apply();
  const old = cards.get('card:a');
  assert.equal(old.root.getAttribute(EYE_HIDDEN_ATTRIBUTE), '');
  old.root.connected = false;
  const fresh = card('a', 'Alpha');
  cards.set('card:a', fresh);
  applier.apply();
  assert.equal(fresh.title.textContent, 'Renamed');
  assert.equal(fresh.root.getAttribute(EYE_HIDDEN_ATTRIBUTE), '');
  store.clear();
  applier.apply();
  assert.equal(fresh.title.textContent, 'Alpha');
  assert.equal(fresh.root.hasAttribute(EYE_HIDDEN_ATTRIBUTE), false);
});

void test('when React changes the original text while renamed, undo keeps React\'s newer text', () => {
  const { store, cards, applier } = setup();
  store.add(op({ type: 'rename', value: 'Renamed', before: 'Alpha' }));
  applier.apply();
  const a = cards.get('card:a');
  a.title.reactSetText('Alpha v2');
  applier.apply();
  assert.equal(a.title.textContent, 'Renamed');
  store.undoLast();
  applier.apply();
  assert.equal(a.title.textContent, 'Alpha v2');
});

void test('describe, hide, move and columns are applied and each is undone back to the original', () => {
  const { store, cards, applier } = setup();
  const a = cards.get('card:a'), b = cards.get('card:b');
  b.root.style.setProperty('order', '2');
  store.add(op({ type: 'describe', value: 'New words', before: 'summary of Alpha' }));
  store.add(op({ key: 'card:b', name: 'Beta', type: 'move', value: 'front' }));
  store.add(op({ type: 'move', value: 'end' }));
  store.add(op({ key: 'card:b', name: 'Beta', type: 'layout', value: '4' }));
  applier.apply();
  assert.equal(a.desc.textContent, 'New words');
  assert.equal(b.root.style.getPropertyValue('order'), '-1001');
  assert.equal(b.root.style.getPropertyPriority('order'), 'important');
  assert.equal(a.root.style.getPropertyValue('order'), '100001');
  assert.equal(b.root.style.getPropertyValue('grid-template-columns'), 'repeat(4,minmax(0,1fr))');
  while (store.ops.length) { store.undoLast(); applier.apply(); }
  assert.equal(a.desc.textContent, 'summary of Alpha');
  assert.equal(b.root.style.getPropertyValue('order'), '2');
  assert.equal(b.root.style.getPropertyPriority('order'), '');
  assert.equal(a.root.style.getPropertyValue('order'), '');
  assert.equal(b.root.style.getPropertyValue('grid-template-columns'), '');
});

void test('dispose (leaving eye mode) restores every part but keeps the list', () => {
  const { store, cards, applier } = setup();
  store.add(op({ type: 'rename', value: 'Renamed', before: 'Alpha' }));
  store.add(op({ key: 'card:b', name: 'Beta', type: 'hide' }));
  applier.apply();
  applier.dispose();
  assert.equal(cards.get('card:a').title.textContent, 'Alpha');
  assert.equal(cards.get('card:b').root.hasAttribute(EYE_HIDDEN_ATTRIBUTE), false);
  assert.equal(store.ops.length, 2);
});

void test('the live preview while typing is applied and removed without entering the list', () => {
  const { store, cards, applier } = setup();
  applier.setPreview(op({ type: 'rename', value: 'Typing', before: 'Alpha' }));
  applier.apply();
  assert.equal(cards.get('card:a').title.textContent, 'Typing');
  applier.setPreview(null);
  applier.apply();
  assert.equal(cards.get('card:a').title.textContent, 'Alpha');
  assert.equal(store.ops.length, 0);
});

void test('the list survives a storage round trip; broken rows are dropped; text is cleaned and limited', () => {
  const { storage, store } = setup();
  store.add(op({ type: 'rename', value: '  two\n lines <b>x</b>  ', before: 'Alpha' }));
  store.add({ key: '/noah|g:heading|h2|0|Hello', page: '/noah', kind: 'heading', name: 'Hello', src: 'app/noah/page.tsx', type: 'request', value: 'make it sparkle' });
  const again = new EyeOpsStore(storage);
  assert.deepEqual(again.ops, store.ops);
  assert.equal(again.ops[0].value, 'two lines <b>x</b>', 'text stays text; it is never parsed as HTML');
  assert.equal(eyeCleanText('a'.repeat(500)).length, 200);
  const raw = JSON.parse(storage.getItem(EYE_OPS_STORAGE_KEY));
  raw.ops.push({ type: 'rename', key: 'x' }, { ...raw.ops[0], type: 'move', value: 'sideways' }, { ...raw.ops[0], type: 'layout', value: '9' });
  assert.equal(parseEyeOps(JSON.stringify(raw)).length, 2);
  assert.deepEqual(parseEyeOps('not json'), []);
  assert.deepEqual(parseEyeOps(JSON.stringify({ v: 99, ops: raw.ops })), []);
  const many = Array.from({ length: EYE_OPS_LIMIT + 5 }, (_, i) => ({ ...raw.ops[0], id: 'id' + i }));
  assert.equal(parseEyeOps(serializeEyeOps(many)).length, EYE_OPS_LIMIT);
});

void test('the plan: later changes win, pages are kept apart, columns 0 means automatic, appearance is page-wide', () => {
  const ops = [
    { ...op({ type: 'rename', value: 'One' }), id: '1', at: 1 },
    { ...op({ type: 'rename', value: 'Two' }), id: '2', at: 2 },
    { ...op({ key: '/noah/learn|g:heading|h1|0|Learn', page: '/noah/learn', type: 'hide' }), id: '3', at: 3 },
    { ...op({ key: 'grid', page: '/noah', type: 'layout', value: '4' }), id: '4', at: 4 },
    { ...op({ key: 'grid', page: '/noah', type: 'layout', value: '0' }), id: '5', at: 5 },
    { ...op({ key: 'page', page: '*', type: 'appearance', value: 'light' }), id: '6', at: 6 },
  ];
  const home = planEyeOps(ops, '/noah');
  assert.equal(home.parts.get('card:a').text, 'Two');
  assert.equal(home.parts.has('/noah/learn|g:heading|h1|0|Learn'), false);
  assert.equal(home.parts.has('grid'), false);
  assert.equal(home.appearance, 'light');
  assert.equal(planEyeOps(ops, '/noah/learn').parts.get('/noah/learn|g:heading|h1|0|Learn').hidden, true);
});

void test('part keys are stable: cards by data-agent-pin-id on every page, other parts by page, kind and original text', () => {
  const doc = { elements: [], getElementsByTagName(tag) { return this.elements.filter(e => e.tagName === tag.toUpperCase()); } };
  const make = (tag, text) => { const e = new FakeElement(tag, text, doc); e.parentElement = null; doc.elements.push(e); return e; };
  const first = make('h2', 'Popular'), second = make('h2', 'Popular'), other = make('h2', 'New');
  const li = make('li', 'Alpha'); li.setAttribute('data-agent-pin-id', 'pkg:alpha');
  assert.equal(eyeKeyOf(li, 'card', '/noah', true), 'card:pkg:alpha');
  assert.equal(eyeKeyOf(li, 'card', '/noah/saved', true), 'card:pkg:alpha');
  assert.equal(eyeKeyOf(first, 'g:heading', '/noah', false), '/noah|g:heading|h2|0|Popular');
  assert.equal(eyeKeyOf(second, 'g:heading', '/noah', false), '/noah|g:heading|h2|1|Popular');
  assert.equal(eyeKeyOf(other, 'g:heading', '/noah', false), '/noah|g:heading|h2|0|New');
  // 名前を変えた後も、元の文字（data-eye-o）で同じ鍵になる。
  first.reactSetText('Renamed'); first.setAttribute('data-eye-o', 'Popular');
  assert.equal(eyeKeyOf(first, 'g:heading', '/noah', false), '/noah|g:heading|h2|0|Popular');
  assert.equal(eyeKeyOf(first, 'link', '/noah/learn', true).startsWith('*|link|'), true);
  assert.equal(eyePageOf('/eye'), '/noah');
  assert.equal(eyePageOf('/eye/'), '/noah');
  assert.equal(eyePageOf('/gemini'), '/noah');
  assert.equal(eyePageOf('/noah/agents/abc'), '/noah/agents/abc');
  assert.equal(eyePageSource('/noah'), 'app/noah/page.tsx');
  assert.equal(eyePageSource('/noah/agents/x'), 'app/noah/agents/[id]/page.tsx');
  assert.equal(eyePageSource('/noah/learn'), '≈ app/noah/learn/page.tsx');
});

void test('typed requests are understood in English always and in Japanese for a Japanese audience', () => {
  assert.deepEqual(parseEyeRequest('rename it to Typed Name', 'en'), { type: 'rename', to: 'Typed Name' });
  assert.deepEqual(parseEyeRequest('call it “Quiet”', 'ja'), { type: 'rename', to: 'Quiet' });
  assert.deepEqual(parseEyeRequest('please hide this', 'en'), { type: 'hide' });
  assert.deepEqual(parseEyeRequest('move it to the front', 'en'), { type: 'front' });
  assert.deepEqual(parseEyeRequest('put it last', 'en'), { type: 'end' });
  assert.deepEqual(parseEyeRequest('four columns please', 'en'), { type: 'columns', n: 4 });
  assert.deepEqual(parseEyeRequest('make it light', 'en'), { type: 'appearance', value: 'light' });
  assert.deepEqual(parseEyeRequest('go dark', 'en'), { type: 'appearance', value: 'dark' });
  assert.deepEqual(parseEyeRequest('make it sparkle', 'en'), { type: 'request' });
  assert.deepEqual(parseEyeRequest('「和名テスト」に名前を変えて', 'ja'), { type: 'rename', to: '和名テスト' });
  assert.deepEqual(parseEyeRequest('名前を二つ目の名前にして', 'ja'), { type: 'rename', to: '二つ目の名前' });
  assert.deepEqual(parseEyeRequest('これは隠して', 'ja'), { type: 'hide' });
  assert.deepEqual(parseEyeRequest('先頭へ', 'ja'), { type: 'front' });
  assert.deepEqual(parseEyeRequest('最後へ', 'ja'), { type: 'end' });
  assert.deepEqual(parseEyeRequest('３列にして', 'ja'), { type: 'columns', n: 3 });
  assert.deepEqual(parseEyeRequest('三列にして', 'ja'), { type: 'columns', n: 3 });
  assert.deepEqual(parseEyeRequest('明るくして', 'ja'), { type: 'appearance', value: 'light' });
  assert.deepEqual(parseEyeRequest('もっと目立たせて', 'ja'), { type: 'request' });
  // 日本語は、英語の見る人では読まない。
  assert.deepEqual(parseEyeRequest('これは隠して', 'en'), { type: 'request' });
});

void test('the entrance: /eye turns eye mode on with an audience, ?off=1 turns it off, other pages ignore the stored mark', () => {
  const none = new URLSearchParams();
  assert.deepEqual(eyeDecision('/noah', none, null), { kind: 'none' });
  for (const path of ['/eye', '/eye/']) {
    assert.deepEqual(eyeDecision(path, none, { audience: 'avokado', since: 1 }), { kind: 'enter', audience: 'guest' });
    assert.deepEqual(eyeDecision(path, new URLSearchParams('for=salon'), null), { kind: 'none' });
  }
  assert.deepEqual(eyeDecision('/eye/preview', none, null), { kind: 'enter', audience: 'guest' });
  for (const audience of ['avokado', 'salon']) {
    assert.deepEqual(eyeDecision('/eye/preview/', none, { audience, since: 1 }), { kind: 'enter', audience: 'guest' });
    assert.deepEqual(eyeDecision('/eye/preview', new URLSearchParams({ for: audience }), { audience: 'guest', since: 1 }), { kind: 'enter', audience });
  }
  assert.deepEqual(eyeDecision('/eye/preview/', new URLSearchParams('for=salon'), null), { kind: 'enter', audience: 'salon' });
  assert.deepEqual(eyeDecision('/eye/preview', new URLSearchParams('for=guest'), null), { kind: 'enter', audience: 'guest' });
  assert.deepEqual(eyeDecision('/eye/preview', new URLSearchParams('for=unknown'), null), { kind: 'enter', audience: 'guest' });
  assert.deepEqual(eyeDecision('/eye/preview', none, { audience: 'guest', since: 1 }), { kind: 'enter', audience: 'guest' });
  assert.deepEqual(eyeDecision('/eye/preview', new URLSearchParams('off=1'), { audience: 'guest', since: 1 }), { kind: 'off' });
  assert.deepEqual(eyeDecision('/noah/agents/x', none, { audience: 'salon', since: 1 }), { kind: 'none' });
  // 2026-12-14 15:05（作業票 304）: /eye/<普通の住所> は、その頁の編集。?for= が無ければ、このタブで選んだ見る人。
  assert.deepEqual(eyeDecision('/eye/noah/agents/x', none, { audience: 'salon', since: 1 }), { kind: 'enter', audience: 'salon' });
  assert.equal(eyeAudience(null), 'guest');
  assert.equal(parseEyeState('{"audience":"root"}'), null);
  assert.equal(parseEyeState('{'), null);
  const storage = new FakeStorage();
  assert.equal(readEyeState(storage), null);
  writeEyeState('salon', storage, 5);
  assert.deepEqual(readEyeState(storage), { audience: 'salon', since: 5 });
  assert.equal(JSON.parse(storage.getItem(EYE_STORAGE_KEY)).audience, 'salon');
  clearEyeState(storage);
  assert.equal(readEyeState(storage), null);
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  assert.equal(readEyeState(broken), null);
  writeEyeState('guest', broken);
  clearEyeState(broken);
});

void test('eye mode off costs nothing: the gate renders nothing, imports only the small flag module, and loads the kit only by import()', () => {
  const gate = readFileSync(new URL('../components/eye-gate.tsx', import.meta.url), 'utf8');
  const imports = [...gate.matchAll(/^import\s[^;]*?from\s+'([^']+)'/gm)].map(match => match[1]);
  assert.deepEqual(imports.sort((a, b) => a.localeCompare(b)), ['@/lib/eye/flag', 'next/navigation', 'react']);
  assert.match(gate, /import\('@\/lib\/eye\/start'\)/);
  assert.match(gate, /return null;\s*}\s*$/);
  assert.match(gate, /if \(decision\.kind === 'none'\) \{ stopAll\(\); return; \}/);
  const flag = readFileSync(new URL('../lib/eye/flag.ts', import.meta.url), 'utf8');
  assert.equal(/^import\s/m.test(flag), false, 'the flag module imports nothing');
  const layout = readFileSync(new URL('../app/noah/layout.tsx', import.meta.url), 'utf8');
  // 2026-12-14 15:05（作業票 304）で変えた: /eye/<普通の住所> の編集と、公開した変更を当てるために、門は Noah の殻の隣に戻した。
  // 門は住所だけで決めるので、普通の住所では何もしない（下の none の確かめ）。Eye の本体（eye-host）は殻に入れない。
  assert.match(layout, /<NoahStandingPump \/><EyeGate \/>/);
  assert.doesNotMatch(layout, /eye-host/);
  assert.match(readFileSync(new URL('../app/eye/preview/page.tsx', import.meta.url), 'utf8'), /<EyeGate/);
  for (const path of ['/noah','/noah/activity','/eye','/eye/operations','/gemini']) {
    assert.deepEqual(eyeDecision(path,new URLSearchParams('for=avokado'),{audience:'avokado',since:1}), {kind:'none'});
  }
  assert.doesNotMatch(layout, /Suspense/, 'no boundary markers are added to the HTML');
});

void test('Eye is separate from Noah and public short pages', async () => {
  assert.equal(noahShortPageDestination('/eye'), null);
  assert.equal(noahShortPageDestination('/eye/'), null);
  assert.equal(NOAH_SHORT_PAGES.some(([short]) => short === '/eye'), false);
  const seen = [];
  const app = withMiniSite({ fetch: request => { seen.push(new URL(request.url).pathname + new URL(request.url).search); return new Response('ok'); } }, () => assert.fail('unexpected Mini proxy'));
  const response = await app.fetch(new Request('https://avoado.si/eye?for=guest'), {}, {});
  assert.equal(response.status, 200);
  assert.deepEqual(seen, ['/eye?for=guest']);
  const config = readFileSync(new URL('../next.config.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(config, /NOAH_EYE_PAGE/);
  for (const path of ['/eye/operations','/eye/preview']) {
    assert.equal((await app.fetch(new Request('https://avoado.si'+path), {}, {})).status, 200);
    assert.equal(seen.at(-1),path);
  }
});

void test('the words: every audience has its language, the guest audience is English, and nothing added names Princeton', () => {
  assert.equal(EYE_AUDIENCE_TEXT.avokado.lang, 'ja');
  assert.equal(EYE_AUDIENCE_TEXT.avokado.dev, true);
  assert.equal(EYE_AUDIENCE_TEXT.salon.lang, 'ja');
  assert.equal(EYE_AUDIENCE_TEXT.guest.lang, 'en');
  assert.equal(EYE_AUDIENCE_TEXT.guest.dev, false);
  for (const audience of Object.values(EYE_AUDIENCE_TEXT)) assert.match(audience.note, /このブラウザ|this browser/);
  assert.deepEqual(Object.keys(EYE_STRINGS.ja).sort(), Object.keys(EYE_STRINGS.en).sort());
  const files = [...readdirSync(new URL('../lib/eye/', import.meta.url)).map(name => '../lib/eye/' + name), '../components/eye-gate.tsx'];
  for (const file of files) assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), 'utf8'), /princeton/i, file);
});

void test('Eye の帯: 狭いスマホでは、変更の数がアイコンに重なり（ボタンの幅は件数で変わらない）、場所の印も縮む。どれも max-width の中だけ（1280px は変えない）', async () => {
  const { EYE_KIT_CSS } = await import('../lib/eye/kit-css.ts');
  const narrow = [...EYE_KIT_CSS.matchAll(/@media\(max-width:(\d+)px\)\{([^\n]*)\}/g)].map(([, width, body]) => [Number(width), body]);
  const at = width => narrow.filter(([w]) => width <= w).map(([, body]) => body).join('\n');
  assert.match(at(390), /\.strip #bChg i\{position:absolute/);
  assert.match(at(390), /\.strip \.loc\{flex:0 1 70px;min-width:44px\}/);
  assert.match(at(320), /\.strip\{gap:4px/);
  assert.doesNotMatch(at(1280), /#bChg i|\.loc\{flex:0 1/);
  const outside = EYE_KIT_CSS.split('\n').filter(line => !line.startsWith('@media')).join('\n');
  assert.doesNotMatch(outside, /#bChg i\{position:absolute/);
});
