// Eye の本体（lib/eye/kit.ts）を、ブラウザなしで丸ごと動かす台。
// kit が使う所だけの小さな DOM（HTML の読み取り・選び方の式・shadow root・押す事）を持つ。見た目（CSS・大きさ・動き）は確かめない。
// 知らない選び方の式が来たら、黙って空を返さずに失敗する。時計（window.setTimeout）と描く順番待ち（requestAnimationFrame）は進めない。
const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' };
const decode = text => text.replace(/&([a-z]+|#39);/giu, (all, name) => ENTITIES[name] ?? all);
const attributeOf = key => 'data-' + key.replace(/[A-Z]/gu, c => '-' + c.toLowerCase());

/** 1 つの物の条件（タグ・#id・.class・[属性]・[属性="値"]・^=・*=）を、関数にする。 */
function simple(text) {
  const tests = []; let rest = text;
  while (rest) {
    const m = /^(?:(\*)|([a-z][a-z0-9-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([\^*]?=)(?:"([^"]*)"|'([^']*)'|([\w-]+)))?\])/iu.exec(rest);
    if (!m) throw new Error(`eye-dom: 知らない選び方の式: ${text}`);
    const [all, any, tag, id, cls, name, how, a, b, c] = m, value = a ?? b ?? c;
    if (tag) tests.push(e => e.localName === tag.toLowerCase());
    else if (id) tests.push(e => e.getAttribute('id') === id);
    else if (cls) tests.push(e => e.classList.contains(cls));
    else if (name) tests.push(e => { const v = e.getAttribute(name); return v !== null && (!how || (how === '=' ? v === value : how === '^=' ? v.startsWith(value) : v.includes(value))); });
    else if (!any) throw new Error(`eye-dom: ${text}`);
    rest = rest.slice(all.length);
  }
  return e => tests.every(test => test(e));
}
const compiled = new Map();
function selector(text) {
  if (!compiled.has(text)) compiled.set(text, text.split(/,(?![^[]*\])/u).map(one => {
    const parts = (one.trim().match(/>|(?:\[[^\]]*\]|[^\s>[])+/gu) ?? []).map(part => part === '>' ? '>' : simple(part));
    if (!parts.length) throw new Error(`eye-dom: 空の選び方の式: ${text}`);
    const at = (e, i) => {
      if (!parts[i](e)) return false;
      if (i === 0) return true;
      if (parts[i - 1] === '>') return !!e.parentElement && at(e.parentElement, i - 2);
      for (let p = e.parentElement; p; p = p.parentElement) if (at(p, i - 1)) return true;
      return false;
    };
    return e => at(e, parts.length - 1);
  }));
  return e => compiled.get(text).some(test => test(e));
}

class Target {
  #listeners = [];
  addEventListener(type, fn) { this.#listeners.push([type, fn]); }
  removeEventListener(type, fn) { this.#listeners = this.#listeners.filter(([a, b]) => a !== type || b !== fn); }
  fire(type, event) { this['on' + type]?.(event); for (const [name, fn] of Array.from(this.#listeners)) if (name === type) fn.call(this, event); }
}
class Node extends Target {
  constructor(doc, nodeType) { super(); this.ownerDocument = doc; this.nodeType = nodeType; this.childNodes = []; this.parentNode = null; }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get nextSibling() { const list = this.parentNode?.childNodes ?? []; return list[list.indexOf(this) + 1] ?? null; }
  get isConnected() { let n = this; while (n.parentNode ?? n.host) n = n.parentNode ?? n.host; return n === this.ownerDocument; }
  get textContent() { return this.childNodes.map(node => node.textContent).join(''); }
  set textContent(value) { for (const kid of this.childNodes) kid.parentNode = null; this.childNodes = []; if (value !== null && value !== '') this.appendChild(this.ownerDocument.createTextNode(value)); }
  insertBefore(node, before) {
    node.remove();
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    if (at < 0) throw new Error('eye-dom: insertBefore の相手が、子にいない');
    this.childNodes.splice(at, 0, node); node.parentNode = this; return node;
  }
  appendChild(node) { return this.insertBefore(node, null); }
  append(...kids) { for (const kid of kids) this.appendChild(this.#node(kid)); }
  prepend(...kids) { const first = this.firstChild; for (const kid of kids) this.insertBefore(this.#node(kid), first); }
  before(...kids) { for (const kid of kids) this.parentNode.insertBefore(this.#node(kid), this); }
  after(...kids) { const next = this.nextSibling; for (const kid of kids) this.parentNode.insertBefore(this.#node(kid), next); }
  #node(kid) { return typeof kid === 'string' ? this.ownerDocument.createTextNode(kid) : kid; }
  replaceWith(...kids) { this.before(...kids); this.remove(); }
  remove() { const p = this.parentNode; if (p) { p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; } }
  removeChild(node) { node.remove(); return node; }
  contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
  *walk() { for (const kid of this.children) { yield kid; yield* kid.walk(); } }
  querySelectorAll(text) { const test = selector(text); return [...this.walk()].filter(test); }
  querySelector(text) { return this.querySelectorAll(text)[0] ?? null; }
  /** HTML を読む。kit が書く、閉じ忘れの無い HTML だけ。閉じ方が合わない時は失敗する。 */
  set innerHTML(html) {
    this.textContent = '';
    const stack = [this]; let at = 0;
    const token = /<\/([a-z0-9]+)>|<([a-z0-9]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>/giu;
    const text = to => { if (to > at) stack.at(-1).appendChild(this.ownerDocument.createTextNode(decode(html.slice(at, to)))); };
    for (let m; (m = token.exec(html));) {
      text(m.index); at = token.lastIndex;
      if (m[1]) { const open = stack.pop(); if (open.localName !== m[1].toLowerCase()) throw new Error(`eye-dom: <${open.localName}> を </${m[1]}> で閉じた`); continue; }
      const e = this.ownerDocument.createElement(m[2]);
      for (const [, name, value] of m[3].matchAll(/([\w:-]+)(?:="([^"]*)")?/gu)) e.setAttribute(name, decode(value ?? ''));
      stack.at(-1).appendChild(e);
      if (m[4] || VOID.has(e.localName)) continue;
      stack.push(e);
      if (e.localName === 'style') { const end = html.indexOf('</style>', at); text(end); at = token.lastIndex = end; }
    }
    text(html.length);
    if (stack.length !== 1) throw new Error(`eye-dom: <${stack.at(-1).localName}> が閉じていない`);
  }
}
class Text extends Node {
  constructor(doc, data) { super(doc, 3); this.data = String(data); }
  get textContent() { return this.data; }
  set textContent(value) { this.data = String(value ?? ''); }
}
class Element extends Node {
  #attributes = new Map();
  constructor(doc, tag) {
    super(doc, 1); this.localName = tag.toLowerCase(); this.tagName = tag.toUpperCase(); this.offsetWidth = 0; this.offsetHeight = 0; this.value = '';
    const styles = new Map();
    this.style = { setProperty: (k, v) => { styles.set(k, String(v)); }, getPropertyValue: k => styles.get(k) ?? '', getPropertyPriority: () => '', removeProperty: k => { styles.delete(k); } };
    this.dataset = new Proxy({}, {
      get: (_, key) => typeof key === 'string' ? this.getAttribute(attributeOf(key)) ?? undefined : undefined,
      set: (_, key, value) => { this.setAttribute(attributeOf(key), value); return true; },
      has: (_, key) => this.hasAttribute(attributeOf(key)),
      deleteProperty: (_, key) => { this.removeAttribute(attributeOf(key)); return true; },
    });
    const names = () => this.className.split(/\s+/u).filter(Boolean);
    this.classList = {
      contains: name => names().includes(name),
      add: name => { this.className = [...new Set([...names(), name])].join(' '); },
      remove: name => { this.className = names().filter(one => one !== name).join(' '); },
      toggle: (name, on = !names().includes(name)) => { this.classList[on ? 'add' : 'remove'](name); return on; },
    };
  }
  getAttribute(name) { return this.#attributes.get(name) ?? null; }
  setAttribute(name, value) { this.#attributes.set(name, String(value)); }
  hasAttribute(name) { return this.#attributes.has(name); }
  removeAttribute(name) { this.#attributes.delete(name); }
  toggleAttribute(name, on = !this.hasAttribute(name)) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); return on; }
  matches(text) { return selector(text)(this); }
  closest(text) { for (let e = this; e; e = e.parentElement) if (e.matches(text)) return e; return null; }
  attachShadow() { const root = new Node(this.ownerDocument, 11); root.host = this; this.shadowRoot = root; return root; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  focus() {} blur() {} select() {} scrollIntoView() {}
  click() { if (!this.disabled) this.fire('click', { type: 'click', target: this, button: 0, preventDefault() {}, stopPropagation() {}, composedPath: () => [this] }); }
}
for (const [property, name] of Object.entries({ id: 'id', className: 'class', type: 'type', title: 'title', href: 'href' }))
  Object.defineProperty(Element.prototype, property, { get() { return this.getAttribute(name) ?? ''; }, set(value) { this.setAttribute(name, value); } });
for (const name of ['hidden', 'disabled'])
  Object.defineProperty(Element.prototype, name, { get() { return this.hasAttribute(name); }, set(value) { this.toggleAttribute(name, !!value); } });
class HTMLElement extends Element {}
class HTMLAnchorElement extends HTMLElement {}

class Storage {
  #map = new Map();
  getItem(key) { return this.#map.get(key) ?? null; }
  setItem(key, value) { this.#map.set(key, String(value)); }
  removeItem(key) { this.#map.delete(key); }
}

/** 画面に出ているか（自分と、囲む物のどれも hidden でない）。 */
export const eyeShown = node => { for (let n = node; n; n = n.parentNode ?? n.host) if (n.nodeType === 1 && n.hidden) return false; return node.isConnected; };

/** 空の頁を 1 つ作り、kit が使うブラウザの名前を globalThis に置く。restore で、全部元に戻す。 */
export function installEyeDom({ url, fetch }) {
  const document = new Node(null, 9); document.ownerDocument = document;
  Object.assign(document, {
    createElement: tag => new (tag.toLowerCase() === 'a' ? HTMLAnchorElement : HTMLElement)(document, tag),
    createTextNode: data => new Text(document, data),
  });
  const html = document.appendChild(document.createElement('html'));
  Object.assign(document, { documentElement: html, head: html.appendChild(document.createElement('head')), body: html.appendChild(document.createElement('body')) });
  const location = new URL(url), localStorage = new Storage(), sessionStorage = new Storage();
  let timer = 0;
  const window = Object.assign(new Target(), { document, location, localStorage, sessionStorage, setTimeout: () => ++timer });
  class MutationObserver { observe() {} disconnect() {} takeRecords() { return []; } }
  const globals = {
    window, document, location, localStorage, sessionStorage, fetch, Element, HTMLElement, HTMLAnchorElement, MutationObserver, innerWidth: 1280, innerHeight: 800,
    matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), getComputedStyle: () => ({ position: 'static', overflowY: 'visible', top: 'auto' }),
    requestAnimationFrame: () => ++timer, cancelAnimationFrame() {}, scrollBy() {},
  };
  const before = Object.keys(globals).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  return {
    document,
    restore() { for (const [name, old] of before) if (old) Object.defineProperty(globalThis, name, old); else delete globalThis[name]; },
  };
}
