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
  assert.match(readFileSync(new URL('../app/eye/page.tsx', import.meta.url), 'utf8'), /<NoahLayout><NoahHome/);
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
  for (const path of ['/eye/operations','/eye?preview=1']) {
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

/* ── Agent の詳細（R-noah-eye-20・W-noah-eye-12） ── */
/** 頁の部品を選ぶ所だけの、作り物の頁。選び方は、要素の名前・属性（= と *=）・#id・子孫・> を読む。 */
class Node20 extends FakeElement {
  constructor(tag, attrs = {}, children = []) {
    super(tag, null, null);
    for (const [name, value] of Object.entries(attrs)) this.setAttribute(name, value);
    this.parentElement = null; this.offsetWidth = 1;
    for (const child of children) this.append(child);
  }
  append(child) { if (typeof child === 'string') this.childNodes.push(new FakeText(child, this)); else { this.childNodes.push(child); child.parentElement = this; } }
  appendChild(child) { this.append(child); }
  set textContent(text) { this.reactSetText(text); }
  get textContent() { return super.textContent; }
  remove() {}
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get all() { return this.children.flatMap(child => [child, ...child.all]); }
  one(simple) {
    const m = simple.match(/^([a-z][a-z0-9]*|\*)?(#[\w-]+)?((?:\[[^\]]+\]|:not\(\[[^\]]+\]\))*)$/i);
    if (!m) throw new Error('selector: ' + simple);
    return (!m[1] || m[1] === '*' || m[1].toUpperCase() === this.tagName) && (!m[2] || this.getAttribute('id') === m[2].slice(1))
      && [...m[3].matchAll(/(:not\()?\[([\w-]+)(?:(\*?=)"([^"]*)")?\]/g)].every(([, not, name, how, value]) => {
        const has = this.getAttribute(name), ok = has !== null && (!how || (how === '=' ? has === value : has.includes(value)));
        return not ? !ok : ok;
      });
  }
  matches(selector) {
    return selector.split(',').some(one => {
      const steps = one.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
      const fits = (el, i) => {
        if (!el || !el.one(steps[i])) return false;
        if (i === 0) return true;
        if (steps[i - 1] === '>') return fits(el.parentElement, i - 2);
        for (let up = el.parentElement; up; up = up.parentElement) if (fits(up, i - 1)) return true;
        return false;
      };
      return fits(this, steps.length - 1);
    });
  }
  closest(selector) { for (let el = this; el; el = el.parentElement) if (el.matches(selector)) return el; return null; }
  querySelectorAll(selector) { return this.all.filter(el => el.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  getElementsByTagName(tag) { return this.all.filter(el => el.tagName === tag.toUpperCase()); }
  getClientRects() { return [1]; }
}
const h20 = (tag, attrs, ...children) => new Node20(tag, attrs, children);
/** 詳細の頁を 1 つ開く。id が null の時は、番号の印が無い。 */
function openDetail(t, id, ...more) {
  const parts = { title: h20('h1', {}, 'Agent ' + id), summary: h20('p', { class: 'x_templateSummary_1' }, 'About ' + id), heading: h20('h2', {}, '口コミ・評価') };
  const main = h20('main', { 'data-noah-fullscreen-detail': '', ...(id === null ? {} : { 'data-noah-agent-id': id }) }, parts.title, parts.summary, parts.heading);
  const body = h20('body', {}, main, ...more), head = h20('head', {}), root = h20('html', {}, head, body);
  const doc = { body, head, documentElement: root, createElement: tag => h20(tag, {}), getElementById: () => null, querySelectorAll: s => root.querySelectorAll(s), querySelector: s => root.querySelector(s), getElementsByTagName: s => root.getElementsByTagName(s) };
  for (const el of [root, ...root.all]) el.ownerDocument = doc;
  const old = [globalThis.document, globalThis.MutationObserver, globalThis.cancelAnimationFrame];
  globalThis.document = doc; globalThis.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } }; globalThis.cancelAnimationFrame = () => {};
  t.after(() => { [globalThis.document, globalThis.MutationObserver, globalThis.cancelAnimationFrame] = old; });
  return { ...parts, main, body, doc };
}
const READY = '/noah/ready/agent', word = key => key;
let seq20 = 0;
/** 部品の鍵から、公開中の行を 1 つ作る。 */
const live = (key, page, fields = {}) => ({ id: `00000000-0000-4000-9000-${String(++seq20).padStart(12, '0')}`, at: seq20, type: 'rename', key, page, kind: 'heading', name: 'x', src: 's', value: '変えた文字', ...fields });

void test('A の詳細で、どの詳細にもある見出しを変えて公開しても、B の詳細は変わらない。「全部の詳細」だけが、どちらにも効く', async t => {
  const { startEyePublished } = await import('../lib/eye/published.ts');
  const { eyePartOf } = await import('../lib/eye/noah-parts.ts');
  const { EYE_ALL_DETAILS } = await import('../lib/eye/ops.ts');
  const a = openDetail(t, 'mcp-registry:io.example/a');
  const part = eyePartOf(a.heading, READY, word, null);
  assert.equal(part.page, READY + '#mcp-registry:io.example/a');
  assert.equal(part.key, part.page + '|g:heading|h2|0|口コミ・評価');
  const one = { ops: [live(part.key, part.page)] }, every = { ops: [live(EYE_ALL_DETAILS + part.key.slice(part.page.length), EYE_ALL_DETAILS)] };
  let running = startEyePublished(READY, one);
  assert.equal(a.heading.textContent, '変えた文字');
  running.stop();
  assert.equal(a.heading.textContent, '口コミ・評価');
  const b = openDetail(t, 'mcp-registry:io.example/b');
  running = startEyePublished(READY, one);
  assert.equal(b.heading.textContent, '口コミ・評価');
  running.update(READY, every);
  assert.equal(b.heading.textContent, '変えた文字');
  running.stop();
  // ほかの頁には、「全部の詳細」も効かない。
  running = startEyePublished('/noah/help', every);
  assert.equal(b.heading.textContent, '口コミ・評価');
  running.stop();
});

void test('カードで変えた名前と説明が、同じ Agent の詳細の題と説明に出る。ほかの Agent の詳細には出ない。カードを隠しても、詳細は消えない', async t => {
  const { startEyePublished } = await import('../lib/eye/published.ts');
  const ops = [live('card:a', '*', { value: '新しい名前' }), live('card:a', '*', { type: 'describe', value: '新しい説明' }), live('card:a', '*', { type: 'hide', value: undefined }), live('card:a', '*', { type: 'move', value: 'front' })];
  const link = h20('li', { 'data-agent-pin-id': 'a' }, h20('strong', { class: 'x_name_1' }, 'Agent a'));
  const a = openDetail(t, 'a', link);
  let running = startEyePublished(READY, { ops });
  assert.deepEqual([a.title.textContent, a.summary.textContent], ['新しい名前', '新しい説明']);
  assert.equal(link.children[0].textContent, '新しい名前', '同じ頁のカードも同じ名前');
  assert.equal(link.hasAttribute(EYE_HIDDEN_ATTRIBUTE), true);
  assert.equal(a.main.hasAttribute(EYE_HIDDEN_ATTRIBUTE), false);
  assert.equal(a.main.style.getPropertyValue('order'), '');
  running.stop();
  assert.equal(a.title.textContent, 'Agent a');
  const b = openDetail(t, 'b');
  running = startEyePublished(READY, { ops });
  assert.deepEqual([b.title.textContent, b.summary.textContent], ['Agent b', 'About b']);
  running.stop();
});

void test('詳細の題と説明は、カードと同じ鍵で覚える。番号の印が無い・形が合わない・2 つある詳細では、番号を足さない', async t => {
  const { eyePageIn, eyePartOf, eyeFind, eyePageName } = await import('../lib/eye/noah-parts.ts');
  const { eyeAgentUnknown, eyeIsDetail, EYE_ALL_DETAILS } = await import('../lib/eye/ops.ts');
  const a = openDetail(t, 'a'), part = el => eyePartOf(el, READY, word, null);
  assert.deepEqual([part(a.title).agent, part(a.summary).agent, part(a.heading).agent], [{ key: 'card:a', type: 'rename' }, { key: 'card:a', type: 'describe' }, undefined]);
  // 隠すなど、文字でない操作の鍵は、この詳細の頁の物のまま（カードを隠す操作にならない）。
  assert.equal(part(a.title).key, READY + '#a|title|h1|0|Agent a');
  const none = openDetail(t, null);
  assert.equal(eyePageIn(READY, none.doc), READY);
  assert.equal(eyeAgentUnknown(eyePartOf(none.heading, READY, word, null).page), true);
  assert.equal(eyePageIn(READY, openDetail(t, 'a?id=1').doc), READY);
  assert.equal(eyePageIn(READY, openDetail(t, '*').doc), READY);
  assert.equal(eyePageIn(READY, openDetail(t, 'a', h20('main', { 'data-noah-agent-id': 'b' })).doc), READY);
  assert.equal(eyePageIn('/noah/help', openDetail(t, 'a').doc), '/noah/help');
  // 頭の帯などの、どの頁でも同じ部品でない物を `*` の鍵で受けると、全部の詳細に効いてしまうので、当てない。
  assert.deepEqual(eyeFind('*|g:heading|h2|0|口コミ・評価', READY, openDetail(t, 'a').doc), []);
  assert.deepEqual(eyeFind('*|title|h1|0|Agent a', READY, openDetail(t, 'a').doc), []);
  assert.deepEqual([eyeIsDetail(READY), eyeIsDetail(READY + '#a'), eyeIsDetail(EYE_ALL_DETAILS), eyeIsDetail('/noah/agents/x'), eyeIsDetail('/noah/agents/new'), eyeIsDetail('/noah/help')], [true, true, true, true, false, false]);
  assert.equal(eyePageName(EYE_ALL_DETAILS, 'ja'), '全部の Agent の詳細');
});

void test('/noah で開く詳細（?package=・?model=）も、Agent ごとに分かれる。ホームと詳細の変更は、互いに出ない。番号が読めない詳細は公開できない名前になる', async t => {
  const { startEyePublished } = await import('../lib/eye/published.ts');
  const { eyePageIn, eyePartOf, eyePageName } = await import('../lib/eye/noah-parts.ts');
  const { eyeAgentUnknown, eyeIsDetail, EYE_ALL_DETAILS } = await import('../lib/eye/ops.ts');
  const { EYE_OWNER_TYPES, eyePageValid, eyePublishInput } = await import('../lib/eye/publish.ts');
  const HOME = '/noah', A = 'market:package:a', B = 'market:model:b', HEADING = '|g:heading|h2|0|口コミ・評価';
  const a = openDetail(t, A), part = eyePartOf(a.heading, HOME, word, null);
  assert.deepEqual([part.page, part.key], [`/noah#${A}`, `/noah#${A}${HEADING}`]);
  assert.deepEqual(eyePartOf(a.title, HOME, word, null).agent, { key: 'card:' + A, type: 'rename' });
  assert.deepEqual([eyePageValid(part.page), eyeIsDetail(part.page), eyeAgentUnknown(part.page), eyeIsDetail(HOME)], [true, true, false, false]);
  assert.equal(eyePageName(part.page, 'ja'), 'Agent の詳細 · ' + A);
  const send = (page, key = page + HEADING) => eyePublishInput({ clientId: 'c', type: 'rename', key, page, kind: 'heading', name: 'x', src: 's', value: 'y' }, EYE_OWNER_TYPES);
  assert.equal(send(part.page).page, part.page);
  const one = live(part.key, part.page), home = live(HOME + HEADING, HOME, { value: 'ホームの文字' }), named = live('card:' + A, '*', { value: '新しい名前' });
  let running = startEyePublished(HOME, { ops: [one, home, named] });
  assert.deepEqual([a.heading.textContent, a.title.textContent], ['変えた文字', '新しい名前']);
  running.stop();
  const b = openDetail(t, B);
  running = startEyePublished(HOME, { ops: [one, home, named] });
  assert.deepEqual([b.heading.textContent, b.title.textContent], ['口コミ・評価', 'Agent ' + B]);
  running.update(HOME, { ops: [live(EYE_ALL_DETAILS + HEADING, EYE_ALL_DETAILS)] });
  assert.equal(b.heading.textContent, '変えた文字', '「全部の詳細」は、ここにも効く');
  running.stop();
  // 番号の無い外枠: ホームの名前にしない。公開は、ブラウザ（eyeAgentUnknown）でもサーバーでも断る。
  const none = openDetail(t, null);
  assert.equal(eyePageIn(HOME, none.doc), '/noah#');
  assert.equal(eyeAgentUnknown('/noah#'), true);
  assert.equal(typeof send('/noah#'), 'string');
  running = startEyePublished(HOME, { ops: [home] });
  assert.equal(none.heading.textContent, '口コミ・評価');
  running.stop();
  // 本人だけの Agent の詳細（/noah/engineering）は、番号を書かない。文字も、カードの鍵にしない。
  const mine = openDetail(t, 'private-1'), own = eyePartOf(mine.title, '/noah/engineering', word, null);
  assert.deepEqual([own.page, own.agent, typeof send('/noah/engineering#private-1'), typeof send('/noah/engineering#')], ['/noah/engineering#', undefined, 'string', 'string']);
  // 詳細の外枠が無いホームは、今までどおり。
  const plain = { querySelectorAll: () => [] };
  assert.equal(eyePageIn(HOME, plain), HOME);
  const market = readFileSync(new URL('../components/sky-marketplace.tsx', import.meta.url), 'utf8'), directory = readFileSync(new URL('../lib/noah-marketplace-directory.ts', import.meta.url), 'utf8');
  assert.match(market, /agentNumber=\{'market:package:' \+ manifest\.id\}/); assert.match(directory, /`market:package:\$\{manifest\.id\}`/);
  assert.match(market, /agentNumber=\{'market:model:' \+ selectedAi\.id\}/); assert.match(directory, /`market:model:\$\{model\.id\}`/);
});

void test('詳細の部品が、カードと同じ番号の印を出す。Eye は、題と説明をカードの鍵で残し、公開の前に効く所を選ばせる', () => {
  const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const template = read('components/noah-detail-template.tsx');
  assert.equal(template.match(/<main /g).length, template.match(/data-noah-agent-id=\{agentNumber \?\? undefined\}/g).length);
  assert.match(read('components/noah-package-page.tsx'), /<main [^>]*data-noah-agent-id=\{id\}/);
  const kit = read('lib/eye/kit.ts');
  assert.match(kit, /key: p\.agent\.key, page: '\*', type: p\.agent\.type/);
  assert.match(kit, /const publishable = .*!eyeAgentUnknown\(op\.page\)/);
  assert.match(kit, /const isWide = .*role === 'owner' && oneAgent\(op\) && wide\.has\(op\.id\)/);
  assert.match(kit, /if \(eyeAgentUnknown\(row\.page\)\) put\(li, ' ', el\('span', 'state', t\('agentUnknown'\)\)\)/);
  assert.match(EYE_STRINGS.ja.scopeWarn, /全部の Agent の詳細が変わります/);
  assert.match(EYE_STRINGS.ja.agentUnknown, /どの Agent か分からない/);
});
