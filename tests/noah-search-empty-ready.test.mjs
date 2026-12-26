// 検索が 0 件の画面に、確かめた型の候補を渡す（W-eve-search-to-build-3。components/noah-search-empty.tsx）。
// 記録 docs/precedents/rulings/eve-search-to-build.md の 8 章の 3・5・8 を、画面の側で確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import { NOAH_MAKE_TYPES_PATH, NOAH_MAKE_TYPES_REUSE_MS } from '../lib/noah-make-candidates.ts';
import { EVE_MAKE_KEY } from '../lib/eve-make-handoff.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import * as painIntake from '../lib/eve-pain-intake.ts';
import * as partCards from '../lib/noah-part-cards.ts';
import * as painWords from '../lib/noah-pain-words.ts';
import * as localSpeech from '../lib/mini-local-speech.ts';

const now = Date.UTC(2026, 11, 25), query = '請求書の期限を一覧にしたい', FILE = 'components/noah-search-empty.tsx';
const type = (n, change = {}) => ({ id: 'type-' + n, name: '型 ' + n, keys: ['請求書', '期限'], href: '/noah/engineering?type=type-' + n, connections: [], ...change });
const modules = (config) => ({ '@/lib/eve-pain-intake': painIntake, '@/lib/noah-part-cards': partCards, '@/lib/noah-pain-words': painWords, '@/lib/mini-local-speech': localSpeech,
  ...(config ? { '@/components/eve-one-tap': { useEveOneTap: () => ({ extensionId: null, ...config }) } } : {}) });
const offer = page => page.nodes().find(node => node.props['data-noah-make-offer'])?.props['data-noah-make-offer'];

function open(reply, { config = { open: true, ready: true }, file = FILE, words = query, props = {} } = {}) {
  const ui = screen({ now, modules: modules(config), fetch: () => (typeof reply === 'function' ? reply() : reply) });
  return { ui, page: ui.mount(file, { query: words, ...props }), mount: (other = words, more = props) => ui.mount(file, { query: other, ...more }) };
}
const listed = (types, extra = {}) => ({ body: { ownerScope: 'scope', types, connected: null, execution: 'cloud', ...extra } });

void test('受入 3: 合う型がある時は「すぐ使える」が出て、名前と「使う」が 3 つまで並ぶ', async () => {
  const types = [type(1, { keys: ['領収書'] }), type(2), type(3), type(4), type(5)];
  const { ui, page } = open(listed(types));
  assert.equal(offer(page), 'wait', '一覧が届くまでは、今の「待つ」のまま（確かめていない物を、使えると出さない）');
  await page.flush();
  assert.equal(offer(page), 'ready');
  const links = page.find('a').filter(node => node.props['data-noah-make-ready']);
  assert.deepEqual(links.map(node => [node.props['data-noah-make-ready'], node.props.href, page.text(node)]), [2, 3, 4].map(n => ['type-' + n, '/noah/engineering?type=type-' + n, '型 ' + n + '使う']));
  assert.match(page.text(), /すぐ使える/u);
  assert.equal(page.find('a').filter(node => node.props['data-noah-search-eve'] !== undefined).length, 0, '合う物がある時は、「この Agent を作る」ではなく「使う」');
  // 受入 5: 読む通信は 1 回。言葉は、URL にも本文にも入っていない。
  assert.deepEqual(ui.calls, [{ url: NOAH_MAKE_TYPES_PATH, method: 'GET', headers: {}, body: undefined }]);
  assert.doesNotMatch(JSON.stringify(ui.calls), /請求書|期限|一覧/u);
  assert.equal(ui.storage.size, 0);
  for (const node of page.find('a')) assert.ok(!decodeURIComponent(String(node.props.href)).includes('請求書'));
});

void test('つなぐ物が残っている時は、その名前と「つないで作る」が出る', async () => {
  const mail = type(1, { connections: [{ id: 'gmail', name: 'Gmail' }, { id: 'calendar', name: 'カレンダー' }] });
  const { page } = open(listed([mail], { connected: ['gmail'] })); await page.flush();
  assert.equal(offer(page), 'connect');
  assert.match(page.text(), /つなげば使える/u); assert.match(page.text(), /つなぐ物: カレンダー/u); assert.doesNotMatch(page.text(), /Gmail/u);
  const [link] = page.find('a').filter(node => node.props['data-noah-make-connect']);
  assert.deepEqual([link.props.href, page.text(link)], ['/noah/engineering?type=type-1', 'つないで作る']);
  // つないである物が分からない時は、「つなげば使える」とも言わない。
  const unknown = open(listed([mail])); await unknown.page.flush();
  assert.equal(offer(unknown.page), 'wait');
});

void test('受入 8: 型が 0 件・合う型が無い・読めない・形が違う時は、今の「待つ」と「この Agent を作る」のまま', async () => {
  const baseline = open(listed([]), { config: { open: true } }); await baseline.page.flush();
  assert.equal(offer(baseline.page), 'wait'); assert.equal(baseline.ui.calls.length, 0);
  for (const reply of [listed([]), listed([type(1, { keys: ['領収書'] })]), listed([type(1)], { execution: null }), { status: 503, body: { error: '型の一覧を読めませんでした。' } }, { status: 404, body: { error: 'not_found' } }, { body: { types: 'x' } }, { body: { types: [{ ...type(1), href: 'https://evil.example/' }] } }, () => { throw Error('通信できない'); }]) {
    const { page } = open(reply); await page.flush();
    assert.equal(offer(page), 'wait');
    assert.equal(page.text(), baseline.page.text(), '出る文は、候補を読まない時と 1 文字も変わらない');
    assert.equal(page.find('a').filter(node => node.props['data-noah-make-one-tap'] !== undefined).length, 1);
  }
});

void test('設定が閉じている時（EVE_MAKE_READY・EVE_MAKE_ONE_TAP）は、一覧を読まない。今と同じに出る', async () => {
  const plain = open(listed([type(1)]), { config: null }); await plain.page.flush();
  assert.equal(plain.ui.calls.length, 0);
  for (const config of [{ open: false }, { open: false, ready: true }, { open: true }, { open: true, ready: false }]) {
    for (const file of [FILE, 'components/noah-search-near.tsx']) {
      const { ui, page } = open(listed([type(1), type(2)]), { config, file }); await page.flush(); await page.tick(1000);
      assert.equal(ui.calls.length, 0, JSON.stringify(config)); assert.equal(ui.storage.size, 0);
      assert.equal(offer(page), 'wait');
      if (!config.open && file === FILE) assert.equal(page.text(), plain.page.text(), '閉じている時の文は、今と同じ');
    }
  }
});

void test('5 分（候補）は、同じ答えを使い回す。過ぎたら、読み直す', async () => {
  let reads = 0;
  const { ui, page, mount } = open(() => { reads += 1; return listed([type(reads)]); }); await page.flush();
  assert.equal(reads, 1);
  const again = mount('請求書の期限のメモ'); await again.flush();
  assert.equal(reads, 1, '別の言葉で開いても、読み直さない（言葉は、端末の中で合わせる）');
  assert.equal(again.find('a').filter(node => node.props['data-noah-make-ready'])[0].props['data-noah-make-ready'], 'type-1');
  await again.tick(NOAH_MAKE_TYPES_REUSE_MS - 1000);
  const soon = mount(); await soon.flush(); assert.equal(reads, 1);
  await soon.tick(2000);
  const later = mount(); await later.flush();
  assert.equal(reads, 2); assert.equal(later.find('a').filter(node => node.props['data-noah-make-ready'])[0].props['data-noah-make-ready'], 'type-2');
  assert.ok(ui.calls.every(call => call.url === NOAH_MAKE_TYPES_PATH && call.method === 'GET' && call.body === undefined));
  // 読めなかった時も、5 分の間は読み直さない（落ちている口を、叩き続けない）。
  let fails = 0;
  const down = open(() => { fails += 1; return { status: 503, body: {} }; }); await down.page.flush();
  const retry = down.mount(); await retry.flush();
  assert.equal(fails, 1);
});

void test('合う物が出ている時も、合わなければ作る方へ進める。押した時だけ、言葉を札にして渡す', async () => {
  const connect = type(1, { connections: [{ id: 'gmail', name: 'Gmail' }] });
  for (const [reply, kind] of [[listed([type(1)]), 'ready'], [listed([connect], { connected: [] }), 'connect']]) {
    const { ui, page } = open(reply); await page.flush();
    assert.equal(offer(page), kind);
    const [link] = page.find('a').filter(node => node.props['data-noah-make-anyway'] !== undefined);
    assert.equal(page.text(link), '合わない時は、この Agent を作る');
    assert.match(page.text(), /この言葉を Eve のクラウドへ送って作ります。/u);
    assert.match(link.props.href, /make=1/u); assert.ok(!decodeURIComponent(link.props.href).includes('請求書')); assert.equal(ui.storage.size, 0);
    await page.press(link);
    assert.match(JSON.parse(ui.storage.get(EVE_MAKE_KEY)).words, /請求書の期限を一覧にしたい/u);
    assert.equal(ui.calls.length, 1, '押しても、この画面からは送らない');
  }
});

void test('一覧の使い回しは、本人ごと。違う本人の返事は使わない。本人がまだ分からない間は読まない。401 は残さない', async () => {
  let owner = 'scope-a', reads = 0;
  const { ui, page, mount } = open(() => { reads += 1; return owner ? listed([type(reads)], { ownerScope: owner }) : { status: 401, body: {} }; }, { props: { ownerScope: 'scope-a' } }); await page.flush();
  assert.equal(offer(page), 'ready'); assert.equal(reads, 1);
  const same = mount(); await same.flush(); assert.equal(reads, 1);
  // 本人が替わった。前の人の一覧を使わない。
  owner = 'scope-b';
  const other = mount(query, { ownerScope: 'scope-b' }); assert.equal(offer(other), 'wait'); await other.flush();
  assert.equal(reads, 2); assert.equal(offer(other), 'ready');
  // 画面の本人と、返事の本人が違う時は、使わない・残さない。
  const mixed = mount(query, { ownerScope: 'scope-c' }); await mixed.flush(); assert.equal(offer(mixed), 'wait'); assert.equal(reads, 3);
  owner = 'scope-c'; const settled = mount(query, { ownerScope: 'scope-c' }); await settled.flush(); assert.equal(offer(settled), 'ready'); assert.equal(reads, 4);
  // まだ分からない間は、読まない。
  const early = mount(query, { ownerScope: null }); await early.flush(); assert.equal(reads, 4); assert.equal(offer(early), 'wait');
  // 401 の後は、すぐ読み直せる。
  owner = null; const out = mount(query, { ownerScope: 'scope-d' }); await out.flush(); assert.equal(offer(out), 'wait'); assert.equal(reads, 5);
  owner = 'scope-d'; const back = mount(query, { ownerScope: 'scope-d' }); await back.flush(); assert.equal(offer(back), 'ready'); assert.equal(reads, 6);
  assert.ok(ui.calls.every(call => call.url === NOAH_MAKE_TYPES_PATH));
});

void test('できない物（公式の口が無い物）は、型があっても「できない」のまま。近い物の画面でも同じ絵が出る', async () => {
  const insta = open(listed([type(1, { keys: ['instagram', '保存'] })]), { words: 'Instagram の保存済み投稿を一覧にする' }); await insta.page.flush();
  assert.equal(offer(insta.page), 'unavailable');
  const near = open(listed([type(1)]), { file: 'components/noah-search-near.tsx' }); await near.page.flush();
  assert.equal(offer(near.page), 'ready');
});

void test('足した文は、5 つの言葉に訳がある', () => {
  for (const text of ['すぐ使える', '使う', 'つなげば使える', 'つなぐ物', 'つないで作る', '合わない時は、この Agent を作る', '確認済みの型を、いま使える部品で動かせます。', '確認済みの型を使うには、連携が必要です。'])
    assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
});

void test('公開された型を選んだ時だけ、本人の印と型の番号で自分用の Agent を保存する', async () => {
  const id = 'a'.repeat(64), agent = '05a3d020-f804-4899-a1d8-7cea64d12302';
  const candidate = type(1, { id, adopt: true, href: '/noah/engineering?personal=list' });
  for (const changed of [false, true]) {
    const ui = screen({ now, modules: modules({ open: true, ready: true }), fetch: call => {
      if (call.method === 'GET') return listed([candidate]);
      return changed ? { status: 409, body: { error: 'owner_changed' } } : { body: { id: agent, ownerScope: 'scope' } };
    } });
    const page = ui.mount(FILE, { query, ownerScope: 'scope' });
    await page.flush();
    const [button] = page.find('button').filter(node => node.props['data-noah-make-ready'] === id);
    assert.ok(button);
    assert.equal(offer(page), 'type-trial');
    assert.match(page.text(), /試運転できる型/u);
    assert.doesNotMatch(page.text(button), /使う/u);
    assert.equal(ui.calls.length, 1);
    await page.press(button);
    await page.flush();
    assert.deepEqual(ui.calls[1], {
      url: '/api/noah/make-adopt', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': 'scope' }, body: { typeId: id },
    });
    assert.deepEqual(ui.visits, changed ? [] : ['/noah/engineering?personal=' + agent]);
    if (changed) assert.match(page.text(), /アカウントが変わりました。画面を読み直してください。/u);
    assert.equal(ui.storage.size, 0);
  }
});
