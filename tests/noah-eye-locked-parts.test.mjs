// 全員の画面へ出せない部品（R-noah-eye-18・W-noah-eye-13）の試験。公開の入口と、当てる側の 2 か所で止まる事を確かめる。
// D1 は手元の記憶の中だけ。頁の部品は、使う分だけの作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { createNoahEyeStore } from '../lib/noah-eye-store.ts';
import { createNoahEyeService } from '../lib/noah-eye-api.ts';
import { EYE_KEY_HEADER } from '../lib/eye/flag.ts';
import { EYE_KEY_TYPES, eyeOpLock, eyePublishInput, eyePublishedFrom } from '../lib/eye/publish.ts';
import { EYE_LOCK_ATTRIBUTE, EYE_LOCK_KINDS, eyeFind, eyeKeyLock, eyeKeyOf, eyePartLock, eyeTargetLock } from '../lib/eye/noah-parts.ts';
import { startEyePublished } from '../lib/eye/published.ts';
import { eyeAskChange } from '../lib/eye/ask.ts';
import { parseEyeOps, serializeEyeOps } from '../lib/eye/ops.ts';
import { EYE_STRINGS } from '../lib/eye/strings.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', API = `${ORIGIN}/api/noah/eye`, OWNER = 'owner-1';
const DDL = readFileSync(new URL('../drizzle/0093_noah_eye.sql', import.meta.url), 'utf8');
// Agent の詳細の頁の名前は、Agent の番号まで入る（R-noah-eye-20）。
const DETAIL = '/noah/ready/agent#pkg:alpha';
/** 種類ごとの、本物の画面にある部品の鍵（種類・要素の名前・元の文字）。 */
const SAMPLES = {
  price: ['g:text|p|0|月 ¥800', 'g:text|p|0|Amount (yen)'],
  destination: ['g:text|p|0|送信先: example.com'],
  consent: ['g:text|label|0|注意を読み、同意します', 'g:button|button|0|利用条件を見る'],
  money: ['g:text|p|0|受け取り残高は次の月へ繰り越します', 'g:heading|h1|0|お金'],
  identity: ['g:heading|h3|0|本人確認の書類（投函口）', 'g:heading|h3|0|身份验证文件'],
  caution: ['g:heading|h2|0|使う前の注意'],
  signin: ['g:link|a|0|サインイン', 'g:text|p|0|接続にはNoahへのログインが必要です。'],
  connect: ['g:button|button|0|つなぐ', 'g:button|button|0|Connect', 'button|a|0|Open'],
  confirm: ['g:button|button|0|確かめる', 'g:button|button|0|送信'],
  what: ['g:text|div|0|届くものの例', 'g:text|p|0|What you receive'],
  where: ['g:text|p|0|受け取る場所', 'g:text|p|0|依頼後、ホームの「成果のタイムライン」に届きます。'],
};
let seq = 0;
const op = (key, type = 'rename', over = {}) => ({ clientId: 'c' + ++seq, type, key, page: key.startsWith('/') ? key.split('|')[0] : '*', kind: 'heading', name: '', src: 's', ...(type === 'hide' ? {} : { value: 'New' }), ...over });
const row = (key, type, over = {}) => ({ ...op(key, type, over), id: `00000000-0000-4000-9000-${String(++seq).padStart(12, '0')}`, at: 1 });

function world(t) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys = ON'); sql.exec(DDL);
  let owner = OWNER, n = 0;
  const service = createNoahEyeService({ open: true, store: createNoahEyeStore({ db: d1(sql).db }), uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, owner: async () => (owner ? { owner, name: null } : null) });
  const post = async (body, key) => {
    const r = await service.handle(new Request(API, { method: 'POST', body: JSON.stringify(body), headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(owner ? { [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) } : {}), ...(key ? { [EYE_KEY_HEADER]: key } : {}) } }));
    return { status: r.status, body: await r.json() };
  };
  return { sql, post, as: value => { owner = value; }, count: () => sql.prepare('SELECT count(*) AS n FROM noah_eye_ops').get().n,
    makeKey: async mode => (await post({ action: 'createKey', label: 'K', audience: 'guest', mode })).body.key };
}

void test('種類を 1 つずつ、隠す・文字を変えるの 2 つで送ると、運営者でも、どちらの鍵の人でも 403。行は 0', async t => {
  assert.deepEqual(Object.keys(SAMPLES).sort(), [...EYE_LOCK_KINDS].sort(), '全部の種類を試す');
  const w = world(t), keys = [await w.makeKey('publish'), await w.makeKey('approval')];
  for (const [owner, key] of [[OWNER, undefined], [null, keys[0]], [null, keys[1]]]) {
    w.as(owner);
    for (const [kind, samples] of Object.entries(SAMPLES)) for (const sample of samples) for (const type of ['hide', 'rename']) {
      // ブラウザが送る種類（kind）を「見出し」と偽っても、出せる物に混ぜても、断る。
      const sent = await w.post({ action: 'publish', ops: [op('card:a'), op(`${DETAIL}|${sample}`, type)] }, key);
      assert.deepEqual(sent, { status: 403, body: { error: 'locked', field: kind } }, `${sample} ${type}`);
    }
  }
  assert.equal(w.count(), 0);
});

void test('表に無い部品と、中が分からないまとまりを隠す事は断る', async t => {
  const w = world(t), long = 'あ'.repeat(60);
  for (const key of ['part', 'k1', 'title:x', `${DETAIL}|secret|p|0|x`, `${DETAIL}|constructor|p|0|x`, `${DETAIL}|g:text|dd|0|example.com`, `${DETAIL}|g:heading|button|0|Hi`, `${DETAIL}|g:button|button|0|`])
    for (const type of ['hide', 'rename']) assert.deepEqual(await w.post({ action: 'publish', ops: [op(key, type, { page: '*' })] }), { status: 403, body: { error: 'locked', field: 'unknown' } }, key);
  for (const key of [`${DETAIL}|section|section|0|${long}`, `${DETAIL}|g:section|section|0|${long}`, `${DETAIL}|g:block|li|0|${long}`, `${DETAIL}|g:text|div|0|${long}`, `${DETAIL}|detail|main|0|x`, '*|header|header|0|Noah'])
    assert.equal((await w.post({ action: 'publish', ops: [op(key, 'hide')] })).status, 403, key);
  assert.deepEqual((await w.post({ action: 'publish', ops: [op(`${DETAIL}|section|section|0|始め方 送信先: a.com`, 'hide')] })).body, { error: 'locked', field: 'destination' });
  // お金と同意の頁は、文字によらず断る。
  for (const page of ['/noah/esim', '/noah/teikibin', '/noah/terms/compute-sharing']) assert.equal((await w.post({ action: 'publish', ops: [op(`${page}|g:heading|h1|0|Hello`)] })).status, 403, page);
  // 鍵に入り切らない長い文は、名前と元の文字でも見る。
  assert.equal((await w.post({ action: 'publish', ops: [op(`${DETAIL}|g:text|p|0|${long}`, 'rename', { before: long + '同意' })] })).status, 403);
  assert.equal(w.count(), 0);
});

void test('出せる部品の公開は、今までどおり通る（見出し・文・ボタン・絵・カード・題名・説明・並び・短い節）', async t => {
  const w = world(t), key = await w.makeKey('publish');
  const ops = () => [op('card:a'), op('card:a', 'hide'), op('card:a', 'move', { value: 'front' }), op('/noah|grid|ul|0|つなぐ ¥800', 'layout', { value: '4' }), op('page', 'appearance', { value: 'light' }),
    op('/noah/help|g:heading|h1|0|使い方'), op('/noah/learn|g:text|p|0|はじめに', 'hide'), op('/noah/devices|g:button|button|0|もっと見る'), op('/noah/help|g:image|img|0|img:cover.png', 'hide'),
    op('/noah/network|g:heading|h1|0|接続'), op(`${DETAIL}|title|h1|0|料金を比べる Agent`), op(`${DETAIL}|summary|p|0|請求書を読みます`, 'describe'), op('/noah|g:section|section|0|おすすめ', 'hide')];
  assert.equal((await w.post({ action: 'publish', ops: ops() })).body.inserted, ops().length);
  w.as(null);
  assert.equal((await w.post({ action: 'publish', ops: ops() }, key)).body.inserted, ops().length);
});

void test('前から待っていた行を承認する時も、同じ表で断る。頼みと、言葉の頼みの読み方は変わらない', async t => {
  const w = world(t), key = await w.makeKey('approval');
  w.as(null);
  await w.post({ action: 'publish', ops: [op('card:a')] }, key);
  w.sql.prepare("UPDATE noah_eye_ops SET part_key = ?").run(`${DETAIL}|g:button|button|0|つなぐ`);
  w.as(OWNER);
  const ids = [w.sql.prepare('SELECT id FROM noah_eye_ops').get().id];
  assert.deepEqual(await w.post({ action: 'approve', ids }), { status: 403, body: { error: 'locked', field: 'connect' } });
  assert.equal(w.sql.prepare('SELECT state FROM noah_eye_ops').get().state, 'pending');
  w.sql.prepare("UPDATE noah_eye_ops SET part_key = 'card:a'").run();
  assert.equal((await w.post({ action: 'approve', ids })).body.changed, 1);
  assert.equal((await w.post({ action: 'publish', ops: [op(`${DETAIL}|g:button|button|0|つなぐ`, 'request')] })).body.inserted, 1);
  assert.deepEqual(eyeAskChange({ type: 'rename', value: 'x' }), { type: 'rename', value: 'x' });
});

// 61 字目より後ろに、値段や送信先の言葉がある長い文。鍵には、前の 60 字しか入らない。
const HEAD = 'この文の前の方には、とくに変わった事は書いてありません。'.repeat(3), LATE = { price: HEAD + '月 ¥800 です。', destination: HEAD + '入力は example.com へ送られます。' };
const TEXT_PARTS = [['g:text', 'p'], ['g:heading', 'h2'], ['g:link', 'a'], ['g:button', 'button']];

void test('60 字より後ろに値段や送信先がある長い文は、名前と元の文字を省いても、偽っても、隠す事も変える事も 403。行は 0', async t => {
  const w = world(t), keys = [await w.makeKey('publish'), await w.makeKey('approval')];
  for (const [owner, key] of [[OWNER, undefined], [null, keys[0]], [null, keys[1]]]) {
    w.as(owner);
    for (const [kind, full] of Object.entries(LATE)) for (const [part, tag] of TEXT_PARTS) {
      const partKey = `/noah/help|${part}|${tag}|0|${full.slice(0, 60)}`;
      assert.equal(eyeKeyLock(partKey, 'rename'), null, 'この鍵の文字だけでは、種類が分からない');
      const send = (type, over) => w.post({ action: 'publish', ops: [op('card:a'), op(partKey, type, over)] }, key);
      assert.deepEqual(await send('rename', { before: full }), { status: 403, body: { error: 'locked', field: kind } });
      for (const [type, over] of [['hide', {}], ['hide', { name: 'x', before: 'x' }], ['rename', {}], ['rename', { name: full.slice(0, 40) }], ['rename', { before: '' }], ['rename', { before: 'ほかの文' }], ['rename', { before: full.slice(0, 59) }], ['rename', { before: full.slice(0, 60) + 'あ'.repeat(1940) }], ['describe', {}]])
        assert.deepEqual(await send(type, over), { status: 403, body: { error: 'locked', field: 'unknown' } }, JSON.stringify([part, type, over]).slice(0, 90));
    }
  }
  assert.equal(w.count(), 0);
});

void test('普通の長い文は、元の全文を付ければ変えられる。公開中の行を読む時は、元の文字が無くても捨てない。承認でも全文を見る', async t => {
  const w = world(t), key = await w.makeKey('approval');
  for (const full of [HEAD, HEAD.slice(0, 60)]) for (const [part, tag] of TEXT_PARTS) {
    const sent = await w.post({ action: 'publish', ops: [op(`/noah/help|${part}|${tag}|0|${full.slice(0, 60)}`, 'rename', { before: full, name: full.slice(0, 40) })] });
    assert.equal(sent.body.inserted, 1, part);
    assert.equal(eyePublishedFrom({ ops: sent.body.rows }).length, 1);
  }
  // 絵の説明は、切らずに鍵へ入るので、長くても全部が分かる。
  assert.equal((await w.post({ action: 'publish', ops: [op(`/noah/help|g:image|img|0|img:${HEAD}`, 'hide')] })).body.inserted, 1);
  w.as(null);
  await w.post({ action: 'publish', ops: [op('card:a')] }, key);
  w.as(OWNER);
  const { id } = w.sql.prepare("SELECT id FROM noah_eye_ops WHERE state = 'pending'").get();
  w.sql.prepare('UPDATE noah_eye_ops SET part_key = ?, before_value = NULL WHERE id = ?').run(`/noah/help|g:text|p|0|${HEAD.slice(0, 60)}`, id);
  assert.deepEqual(await w.post({ action: 'approve', ids: [id] }), { status: 403, body: { error: 'locked', field: 'unknown' } });
  w.sql.prepare('UPDATE noah_eye_ops SET before_value = ? WHERE id = ?').run(HEAD, id);
  assert.equal((await w.post({ action: 'approve', ids: [id] })).body.changed, 1);
});

void test('値だけの文字（数字と通貨・ホスト名・URL・メール）と、送る先を言う文は断る。普通の短い文字は通る', async t => {
  const w = world(t);
  for (const text of ['example.com', 'api.example.com:443', 'https://example.com/a', 'user@example.com', '800', '1,200', '€', '٨٠٠']) for (const type of ['hide', 'rename'])
    assert.deepEqual(await w.post({ action: 'publish', ops: [op(`${DETAIL}|g:text|p|0|${text}`, type)] }), { status: 403, body: { error: 'locked', field: 'unknown' } }, text);
  for (const text of ['入力は a.com へ送られます。', 'a.com に送られます', 'a.com へ送信', 'Your input is sent to a.com.', '你的输入会发送到 a.com。', '입력 내용은 a.com(으)로 전송됩니다.', 'Lo que escribes se envía a a.com.', 'تُرسل مدخلاتك إلى a.com.'])
    assert.equal(eyeKeyLock(`${DETAIL}|g:text|p|0|${text}`, 'hide'), 'destination', text);
  for (const text of ['第 1 回', 'v1.2', 'Hello. World', '使い方']) assert.equal(eyeKeyLock(`${DETAIL}|g:text|p|0|${text}`, 'hide'), null, text);
  assert.equal(w.count(), 0);
});

/* ── 当てる側 ── */
class Style { constructor() { this.map = new Map(); } getPropertyValue(n) { return this.map.get(n) ?? ''; } getPropertyPriority() { return ''; } setProperty(n, v) { this.map.set(n, v); } removeProperty(n) { this.map.delete(n); } }
class El {
  constructor(tag, attrs = {}, children = []) {
    this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = new Map(Object.entries(attrs)); this.style = new Style(); this.isConnected = true; this.parentElement = null;
    this.childNodes = children.map(child => typeof child === 'string' ? { nodeType: 3, data: child, isConnected: true } : child);
    for (const child of this.children) child.parentElement = this;
  }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get textContent() { return this.childNodes.map(node => node.nodeType === 3 ? node.data : node.textContent).join(''); }
  set textContent(text) { this.childNodes = [{ nodeType: 3, data: text, isConnected: true }]; }
  getAttribute(n) { return this.attrs.get(n) ?? null; } hasAttribute(n) { return this.attrs.has(n); } setAttribute(n, v) { this.attrs.set(n, String(v)); } removeAttribute(n) { this.attrs.delete(n); }
  /** 使う選び方だけ: [属性]・[属性="値"]・要素の名前と、その組。 */
  matches(sel) { return sel.split(',').some(one => { const m = one.trim().match(/^([a-z0-9]*)((?:\[[^\]]+\])*)$/); return !!m && (!m[1] || m[1].toUpperCase() === this.tagName) && [...m[2].matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)].every(([, n, v]) => this.attrs.has(n) && (v === undefined || this.attrs.get(n) === v)); }); }
  closest(sel) { for (let el = this; el; el = el.parentElement) if (el.matches(sel)) return el; return null; }
  get all() { return this.children.flatMap(child => [child, ...child.all]); }
  querySelectorAll(sel) { return this.all.filter(el => el.matches(sel)); } querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  getElementsByTagName(tag) { return this.all.filter(el => el.tagName === tag.toUpperCase()); }
  appendChild(el) { this.childNodes.push(el); el.parentElement = this; }
  remove() {}
}
function dom(t, ...children) {
  const body = new El('body', {}, children), head = new El('head'), root = new El('html', {}, [head, body]);
  const doc = { body, head, documentElement: root, createElement: tag => new El(tag), getElementById: () => null, querySelectorAll: s => root.querySelectorAll(s), querySelector: s => root.querySelector(s), getElementsByTagName: s => root.getElementsByTagName(s) };
  for (const el of [root, ...root.all]) el.ownerDocument = doc;
  const old = [globalThis.document, globalThis.MutationObserver, globalThis.cancelAnimationFrame];
  globalThis.document = doc; globalThis.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } }; globalThis.cancelAnimationFrame = () => {};
  t.after(() => { [globalThis.document, globalThis.MutationObserver, globalThis.cancelAnimationFrame] = old; });
}

void test('当てる側: 印の付いた部品・その中・それを含む節には、公開中の行があっても何も当てない。ほかの部品には当たる', t => {
  // 鍵の表では分からない文字（「Go」など）でも、画面の印だけで止まる。
  const parts = EYE_LOCK_KINDS.map((kind, i) => new El('p', { [EYE_LOCK_ATTRIBUTE]: kind }, ['Mark ' + i]));
  const inner = new El('span', {}, ['Inner']), holder = new El('div', { [EYE_LOCK_ATTRIBUTE]: 'consent' }, [inner]);
  const section = new El('section', {}, [new El('h2', {}, ['Block']), new El('p', { [EYE_LOCK_ATTRIBUTE]: 'price' }, ['Go'])]);
  const heading = new El('h1', {}, ['Free text here']), plainText = new El('p', {}, ['Plain']), open = new El('h3', {}, ['Open']);
  dom(t, ...parts, holder, section, heading, plainText, open);
  const page = '/noah/help', key = (el, type) => eyeKeyOf(el, type, page, false);
  const locked = [...parts.map(el => [el, 'g:text']), [inner, 'g:text']];
  const before = [...parts, holder, section].map(el => el.textContent);
  const ops = [...locked.flatMap(([el, type]) => [row(key(el, type), 'rename'), row(key(el, type), 'hide')]), row(key(section, 'g:section'), 'hide'), row(key(plainText, 'g:text'), 'hide'), row(key(open, 'g:heading'), 'rename')];
  assert.equal(eyePublishedFrom({ ops }).length, ops.length, 'この試験の行は、鍵の表では止まらない');
  const running = startEyePublished(page, { ops });
  for (const el of [...parts, inner, holder, section]) assert.equal(el.hasAttribute('data-eye-gone'), false, el.textContent);
  assert.deepEqual([...parts, holder, section].map(el => el.textContent), before);
  assert.equal(plainText.hasAttribute('data-eye-gone'), true); assert.equal(open.textContent, 'New');
  running.stop();
  assert.equal(open.textContent, 'Open');
});

void test('学ぶに移した計算共有の規約は短い本文・外側のまとまりとも変更できず、隣の説明は編集できる', t => {
  const page = '/noah/learn';
  const text = new El('p', {}, ['Intro']);
  const panel = new El('section', { 'data-learn-guide': 'compute-sharing' }, [text]);
  const box = new El('div', {}, [panel]);
  const other = new El('p', {}, ['Basics']);
  dom(t, box, new El('section', { 'data-learn-guide': 'help' }, [other]));
  const ops = [];
  for (const [el, kind] of [[text, 'g:text'], [panel, 'g:section'], [box, 'g:block']]) {
    const key = eyeKeyOf(el, kind, page, false);
    const old = key.replace('/noah/terms/compute-sharing|', page + '|');
    assert.deepEqual(eyeFind(old, page, document), []);
    for (const type of ['rename', 'hide']) {
      assert.equal(eyePublishInput(op(key, type, { page }), EYE_KEY_TYPES), 'locked:consent');
      assert.equal(eyeTargetLock({ root: el, title: [el] }, type, old), 'consent');
      ops.push(row(old, type));
    }
  }
  ops.push(row(eyeKeyOf(other, 'g:text', page, false), 'rename'));
  const running = startEyePublished(page, { ops });
  assert.equal(text.textContent, 'Intro');
  for (const el of [text, panel, box]) assert.equal(el.hasAttribute('data-eye-gone'), false);
  assert.equal(other.textContent, 'New');
  running.stop();
});

void test('当てる側: 印が無くても、本物の全文に値段や送信先の言葉がある部品には、公開中の行を当てない', t => {
  const late = Object.values(LATE).map(text => new El('p', {}, [text])), plainLong = new El('h2', {}, [HEAD]);
  const section = new El('section', {}, [new El('h2', {}, ['Block']), new El('p', {}, [LATE.price])]);
  dom(t, ...late, plainLong, section);
  const page = '/noah/help', key = (el, type) => eyeKeyOf(el, type, page, false);
  const ops = [...late.map(el => row(key(el, 'g:text'), 'rename')), row(key(plainLong, 'g:heading'), 'rename')];
  assert.equal(eyePublishedFrom({ ops }).length, ops.length, 'この試験の行は、鍵の表では止まらない');
  const running = startEyePublished(page, { ops });
  assert.deepEqual(late.map(el => el.textContent), Object.values(LATE));
  assert.equal(plainLong.textContent, 'New');
  // 変えた後も、元の文字で見るので、当て直しで戻らない。
  running.update(page, { ops });
  assert.equal(plainLong.textContent, 'New');
  running.stop();
  assert.equal(plainLong.textContent, HEAD);
  for (const type of ['hide', 'rename']) {
    late.forEach((el, i) => assert.equal(eyeTargetLock({ root: el, title: [el] }, type, key(el, 'g:text')), Object.keys(LATE)[i]));
    assert.equal(eyePartLock({ el: section, key: key(section, 'g:section'), title: [], desc: [] }, type), 'price');
  }
  // カードと題名は、Agent の名前に値段の言葉があっても、今までどおり変えられる。
  assert.equal(eyeTargetLock({ root: late[0], title: [late[0]] }, 'rename', `${DETAIL}|title|h1|0|x`), null);
  assert.equal(eyeOpLock({ type: 'rename', key: 'card:a' }, true), null);
});

void test('当てる側: 前に公開された、鍵の表に合う行は、読む時に捨てる', () => {
  for (const samples of Object.values(SAMPLES)) for (const sample of samples) for (const type of ['hide', 'rename']) assert.deepEqual(eyePublishedFrom({ ops: [row(`${DETAIL}|${sample}`, type)] }), []);
  assert.equal(eyePublishInput(op(`${DETAIL}|${SAMPLES.connect[0]}`), EYE_KEY_TYPES), 'locked:connect');
});

void test('印を見る関数: カードを隠す事は、中に印があっても止めない。文字を変える所に印があれば止める', () => {
  const mark = new El('div', { [EYE_LOCK_ATTRIBUTE]: 'connect' }, ['Go']), title = new El('strong', {}, ['Alpha']), card = new El('li', { 'data-agent-pin-id': 'a' }, [title, mark]);
  assert.equal(eyeTargetLock({ root: card, title: [title] }, 'hide'), null);
  assert.equal(eyeTargetLock({ root: card, title: [title] }, 'rename'), null);
  assert.equal(eyeTargetLock({ root: card, title: [card] }, 'rename'), 'connect');
  assert.equal(eyePartLock({ el: mark, key: '/noah|g:text|div|0|Go', title: [mark], desc: [] }, 'hide'), 'connect');
  assert.equal(eyePartLock({ el: title, key: '/noah|g:text|p|0|送信先', title: [title], desc: [] }, 'rename'), 'destination');
  assert.equal(eyeKeyLock('/noah|g:text|p|0|送信先', 'request'), null);
});

void test('自分のブラウザの中では試せる: 種類を覚えて残し、公開の並びから外し、出せない事を知らせる', () => {
  const kept = parseEyeOps(serializeEyeOps([{ ...row('/noah|g:text|p|0|Go', 'hide'), lock: 'price' }]));
  assert.equal(kept[0].lock, 'price');
  const kit = readFileSync(new URL('../lib/eye/kit.ts', import.meta.url), 'utf8');
  assert.match(kit, /const publishable = .*!lockedOp\(op\)/);
  assert.match(kit, /\(lock \? ' ' \+ t\('lockedPart'\) : ''\)/);
  assert.match(EYE_STRINGS.ja.lockedPart, /全員の画面には出せません/);
  for (const lang of ['ja', 'en']) { assert.ok(EYE_STRINGS[lang].lockedPart && EYE_STRINGS[lang].lockedTag); assert.match(EYE_STRINGS[lang].lockedStay, /\{n\}/); }
});

void test('画面の印: 書いてある種類は、全部が一覧の中にある。主な部品（つなぐ・届く物・確かめる・同意・値段）に付いている', () => {
  const files = { 'noah-connect-button': ['connect', 'confirm', 'destination', 'signin'], 'noah-detail-delivery': ['what', 'where'], 'noah-detail-template': ['connect', 'consent'], 'noah-ask': ['confirm', 'destination', 'price'], 'noah-registration': ['consent', 'destination', 'caution'], 'noah-identity-seal': ['identity'], 'noah-akira-money': ['money'], 'noah-storefront': ['price'] };
  for (const [file, kinds] of Object.entries(files)) {
    const found = [...readFileSync(new URL(`../components/${file}.tsx`, import.meta.url), 'utf8').matchAll(/data-eye-lock="([a-z]+)"/g)].map(match => match[1]);
    for (const kind of kinds) assert.ok(found.includes(kind), `${file} ${kind}`);
    assert.ok(found.every(kind => EYE_LOCK_KINDS.includes(kind)), file);
  }
});

void test('画面の印: 文字だけでは分からなかった本物の行（長い料金の文・送信先のホスト名・宛先）に付いている', () => {
  const lines = [['noah-shared-compute', '端末の提供は無料で、いつでも停止できます', 'price'], ['noah-detail-plain', '入力は {host} へ送られます', 'destination'], ['noah-outbox', '{o.destination.label} → <strong>', 'destination']];
  for (const [file, words, kind] of lines) {
    const found = readFileSync(new URL(`../components/${file}.tsx`, import.meta.url), 'utf8').split('\n').filter(line => line.includes(words));
    assert.equal(found.length, 1, file);
    const opening = found[0].slice(0, found[0].indexOf(words)).match(/<(?:p|li)\b[^<]*$/)?.[0] ?? '';
    assert.ok(opening.includes(`data-eye-lock="${kind}"`), file);
  }
});
