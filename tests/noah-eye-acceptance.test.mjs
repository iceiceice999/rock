// 受入の条件のうち、ほかの試験が見ていない物（R-noah-eye-03・R-noah-eye-10）。頁の部品は、使う分だけの作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EYE_KEY_TYPES, eyePublishInput } from '../lib/eye/publish.ts';
import { EYE_PAGES, eyeAllParts, eyeFind, eyePageOf, eyePartLock, eyePartOf } from '../lib/eye/noah-parts.ts';
import { EyeApplier, EyeOpsStore, EYE_HIDDEN_ATTRIBUTE } from '../lib/eye/ops.ts';

/** 選び方は、要素の名前・属性（= と *=）・#id・:not([…])・子孫・> だけを読む。知らない書き方は落とす。 */
class El {
  constructor(tag, attrs, children) {
    this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = new Map(Object.entries(attrs)); this.isConnected = true; this.parentElement = null; this.offsetWidth = 1;
    this.childNodes = children.map(child => typeof child === 'string' ? { nodeType: 3, data: child, isConnected: true } : child);
    for (const child of this.children) child.parentElement = this;
  }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get all() { return this.children.flatMap(child => [child, ...child.all]); }
  get textContent() { return this.childNodes.map(node => node.nodeType === 3 ? node.data : node.textContent).join(''); }
  get alt() { return this.getAttribute('alt') ?? ''; }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  hasAttribute(name) { return this.attrs.has(name); }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.attrs.delete(name); }
  one(simple) {
    const m = simple.match(/^([a-z][a-z0-9]*|\*)?(#[\w-]+)?((?:\[[^\]]+\]|:not\(\[[^\]]+\]\))*)$/i);
    assert.ok(m, 'selector: ' + simple);
    return (!m[1] || m[1] === '*' || m[1].toUpperCase() === this.tagName) && (!m[2] || this.getAttribute('id') === m[2].slice(1))
      && [...m[3].matchAll(/(:not\()?\[([\w-]+)(?:(\*?=)"([^"]*)")?\]/g)].every(([, not, name, how, value]) => {
        const has = this.getAttribute(name), fits = has !== null && (!how || (how === '=' ? has === value : has.includes(value)));
        return not ? !fits : fits;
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
const h = (tag, attrs = {}, ...children) => new El(tag, attrs, children);
const word = key => key;

/** 見出し・文・ボタン・絵が 1 つずつある頁。Agent の詳細だけ、外枠に詳細の印と番号が付く。 */
function openPage(detail) {
  const parts = { heading: h('h2', {}, 'Section words'), text: h('p', {}, 'Plain words'), button: h('button', {}, 'Open menu'), image: h('img', { alt: 'Picture' }) };
  const main = h('main', detail ? { 'data-noah-fullscreen-detail': '', 'data-noah-agent-id': 'pkg:alpha' } : {}, ...Object.values(parts));
  const body = h('body', {}, main), root = h('html', {}, h('head'), body);
  const doc = { body, documentElement: root, querySelectorAll: s => root.querySelectorAll(s), querySelector: s => root.querySelector(s), getElementsByTagName: s => root.getElementsByTagName(s) };
  for (const el of [root, ...root.all]) el.ownerDocument = doc;
  return { parts, doc };
}
const PLACES = [...EYE_PAGES.map(entry => [eyePageOf(entry.href), false]), ['/noah/ready/agent', true], ['/noah/discover/agent', true], ['/noah/agents/alpha', true]];

void test('R-03: 帯の「ページ」の 9 頁と Agent の詳細で、見出し・文・ボタン・絵を 1 つずつ選べて、変えられて、公開の形にもなる。取り消すと戻る', () => {
  assert.equal(EYE_PAGES.length, 9);
  assert.equal(EYE_PAGES.find(entry => entry.en === 'Help')?.href, '/noah/learn?guide=help');
  for (const [page, detail] of PLACES) for (const [type, action] of [['heading', 'rename'], ['text', 'rename'], ['button', 'rename'], ['image', 'hide']]) {
    const { parts, doc } = openPage(detail), el = parts[type], where = `${page} ${type}`, before = el.textContent;
    const part = eyePartOf(el, page, word, null);
    assert.equal(part?.type, type, where); assert.equal(part.el, el, where); assert.ok(part.src.trim(), where);
    assert.equal(part.page, detail ? page + '#pkg:alpha' : page, where);
    assert.equal(eyePartLock(part, action), null, `${where}: 出せない部品ではない`);
    const store = new EyeOpsStore(null);
    const op = store.add({ type: action, key: part.key, page: part.page, kind: part.type, name: part.name, src: part.src, ...(action === 'rename' ? { value: 'Changed', before } : {}) });
    const applier = new EyeApplier(store, { page: () => part.page, find: key => eyeFind(key, page, doc) });
    applier.apply();
    if (action === 'rename') assert.equal(el.textContent, 'Changed', where); else assert.ok(el.hasAttribute(EYE_HIDDEN_ATTRIBUTE), where);
    const { id, at: _at, ...rest } = op;
    assert.equal(typeof eyePublishInput({ ...rest, clientId: id }, EYE_KEY_TYPES), 'object', where);
    store.undoLast(); applier.apply();
    assert.equal(el.textContent, before, where); assert.equal(el.hasAttribute(EYE_HIDDEN_ATTRIBUTE), false, where);
  }
});

void test('R-10: 「構造」には、立場によらず、部品の一覧と、元のコードのファイルの名前が出る', () => {
  for (const [page, detail] of PLACES) {
    const { parts, doc } = openPage(detail), listed = eyeAllParts(page, word, doc, () => true);
    assert.equal(listed[0].type, 'page', page);
    assert.ok(listed.some(part => part.el === parts.heading), page);
    for (const part of listed) assert.match(part.src, /(?:app|components)\/\S+\.tsx$/, `${page} ${part.type}`);
  }
  // 描く所: 部品とファイルの名前を出し、立場を見ない。欄のボタンも、立場では隠さない（隠すのは、訪問者の見え方の時だけ）。
  const kit = readFileSync(new URL('../lib/eye/kit.ts', import.meta.url), 'utf8');
  const draw = kit.slice(kit.indexOf('  function drawTree() {'), kit.indexOf('  function spider() {'));
  assert.match(draw, /for \(const p of eyeAllParts\(page, t, doc, shown\)\)/);
  assert.match(draw, /el\('span', 'f', p\.src\)/);
  assert.doesNotMatch(draw, /\brole\b|options\.key/);
  assert.match(kit, /\$\('#bChg'\)\.hidden = \$\('#bStr'\)\.hidden = !onAdmin;/);
});
