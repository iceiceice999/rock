// 「稼ぎたい」の一言の画面（W-eve-earn-phrase-2・4）。願いの答えの所と、Eve の相談で、同じ部品が出る事を確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as local from '../lib/eve-chat-local.ts';
import { createEveEarnApi } from '../lib/eve-earn-api.ts';
import { emptyNoahProfile, PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import * as intent from '../lib/owner-intent.ts';
import { screen } from './fixtures/noah/screen.mjs';

const NOW = Date.UTC(2026, 11, 25, 3);
const scope = await intent.ownerScopeFor('eve-test');
const MONEY = /[0-9０-９][0-9０-９,，]*\s*(?:円|万)|[¥￥$€]|月収|年収|必ず|絶対|稼げます|儲か/u;
const profile = (fields = {}, patch = {}) => ({ ...emptyNoahProfile(), fields, reuseEnabled: true, consents: [{ version: PROFILE_CONSENT_VERSION, at: 1, action: 'save', fields: [], documents: [] }], ...patch });
const WRITER = profile({ skills: '記事作成', email: 'hidden@example.test', phone: '09000000000', address: '見えない住所', bankName: 'a', bankBranch: 'b', bankType: '普通', bankNumber: '1234567', bankHolder: 'c' });
const shelfItem = { id: 'market:tool:a', name: 'a-tool', summary: 'tool', source: 'market', users: 3, url: 'https://example.test/' };

/** 本物の口（lib/eve-earn-api.ts）の答えを、画面に渡す。 */
const earn = async (url, { setting = 'on', person = emptyNoahProfile(), run, fail, guest, buttonSetting } = {}) => {
  if (fail) return { status: 503, body: { error: 'x' } };
  const response = await createEveEarnApi({ setting, buttonSetting, authenticate: async () => { if (guest) throw Error('UNAUTHORIZED'); return 'eve-test'; }, operator: async () => Boolean(buttonSetting), profile: async () => person, accounts: async () => [], run: async () => run ?? null, now: () => NOW })(new Request(`https://avoado.si${url}`));
  return { status: response.status, body: await response.json() };
};
function wishScreen(wish, options = {}) {
  const ui = screen({ now: NOW, locale: options.locale, fetch: fetchTable(options) });
  return { ui, page: ui.mount('components/noah-wish-home.tsx#NoahWishView', { wish, helper: null }) };
}
const fetchTable = (options) => ({ method, url }) => {
  assert.equal(method, 'GET', url);
  if (url.startsWith('/api/eve/earn')) return earn(url, options);
  if (url.startsWith('/api/noah/discover')) return { body: { items: options.shelf ?? [], total: (options.shelf ?? []).length } };
  throw Error(`知らない通信 ${url}`);
};
const cards = (page) => page.nodes().filter((node) => node.props['data-eve-earn']);

await test('受入 1（選び出しまで）・5・6: 「稼ぎたい」とだけ入れると、ほかの入力 0 回で、できる事が出る。外へ送る物は 0', async () => {
  const { ui, page } = wishScreen('稼ぎたい', { person: WRITER });
  await page.flush();
  assert.equal(cards(page).length, 1);
  assert.match(page.text(), /あなたの登録情報でできる事を、選びました。/u);
  assert.match(page.text(), /BASE（無在庫）登録情報はそろっています/u);
  assert.doesNotMatch(page.text(), /今できる/u);
  assert.ok(page.text().indexOf('電子書籍 × note') < page.text().indexOf('BASE（無在庫）'));
  assert.match(page.text(), /あなたがする所ココナラに登録する → ココナラの本人確認で、顔を撮影する → 出品する → 納品の前に確かめる → 入金を確かめる/u);
  assert.match(page.text(), /まだ Eve ができない所仕事に応募する・納品物を作る・問い合わせに答える/u);
  assert.match(page.text(), /スキルの「執筆」に合うので、選びました/u);
  assert.match(page.text(), /足りない登録本人確認書類/u);
  assert.match(page.text(), /本人確認書類を足すと、応募できる売り場が 3 つ、稼ぎ方が 4 つ増えます。/u);
  assert.match(page.text(), /応募の送り方同意すると、あなたの端末が送ります。同意が無ければ、あなたが送ります。/u);
  assert.match(page.text(), /ココナラ — 同意すると、あなたの端末が送ります。同意が無ければ、あなたが送ります。クラウドワークス・ランサーズ — 応募は、あなたが送ります（Eve は文を作ります）。/u);
  assert.doesNotMatch(page.text(), /Eve が(?:応募|送)/u);
  assert.match(page.text(), /応募・公開・登録・支払いは、あなたが許すまで、しません/u);
  assert.equal(page.text().includes('探しています。'), false);
  assert.doesNotMatch(page.text(), MONEY);
  assert.doesNotMatch(page.text(), /hidden@|09000000000|見えない|1234567/u);
  assert.ok(ui.calls.every((call) => call.method === 'GET' && /^\/api\/(?:eve\/earn|noah\/discover)/u.test(call.url)));
  assert.equal(ui.calls.filter((call) => call.url.startsWith('/api/eve/earn')).length, 1);
  assert.ok(page.find('a', '本人確認書類を足すと')[0].props.href.includes('profile-data'));
});

await test('受入 4: 登録情報が無い人に 4 択が出る。押すと、合う物に変わる', async () => {
  const { ui, page } = wishScreen('稼ぎたい');
  await page.flush();
  const asked = () => cards(page)[0] && page.find('fieldset').length;
  assert.equal(asked(), 1);
  assert.match(page.text(), /今、始められる事を選びました。/u);
  assert.doesNotMatch(page.text(), /応募できる売り場が 0/u);
  assert.ok(page.text().indexOf('SUZURI') < page.text().indexOf('得意な事は、どれに近いですか？'), '先に始められる物を出し、4 択は添える');
  assert.match(page.text(), /答えなくても、かまいません/u);
  for (const label of ['文章を書く', '絵やデザインを作る', '動画を作る', 'プログラムを作る']) assert.equal(page.find('button', label).length, 1);
  await page.click('動画を作る');
  assert.equal(asked(), 0);
  assert.match(page.text(), /動画の編集の受注/u);
  assert.match(page.text(), /「動画制作」が得意と聞いて/u);
  assert.equal(ui.calls.at(-1).url, '/api/eve/earn?pick=video');
});

await test('再利用に同意していない人には、同意の画面への道を 1 つ出す', async () => {
  const { page } = wishScreen('稼ぎたい', { person: { ...WRITER, consents: [] } });
  await page.flush();
  assert.equal(page.find('a', '登録情報の画面を開く').length, 1);
  assert.doesNotMatch(page.text(), /足りない登録/u);
  assert.match(page.text(), /今、始められる事を選びました。/u);
});

await test('本人を確かめられない時は、「足りない登録」も「足すと増えます」も出さない', async () => {
  const { page } = wishScreen('稼ぎたい', { guest: true });
  await page.flush();
  assert.equal(cards(page)[0].props['data-eve-earn'], 'unknown');
  assert.match(page.text(), /今、始められる事を選びました。/u);
  assert.doesNotMatch(page.text(), /足りない登録|増えます|あなたの登録情報/u);
});

await test('閉じている時・読めない時・ほかの願いの時は、今までの棚の検索と同じ画面', async () => {
  const shelf = [shelfItem];
  const closed = wishScreen('稼ぎたい', { setting: '', shelf });
  await closed.page.flush();
  assert.equal(cards(closed.page).length, 0);
  assert.match(closed.page.text(), /稼ぐ仕事を手伝う Agent を探します。棚から、1 人が名乗り出ました。/u);
  const failed = wishScreen('稼ぎたい', { fail: true, shelf });
  await failed.page.flush();
  assert.equal(failed.page.text(), closed.page.text());
  // 棚に係がいない時の「作ってほしい物」も、今までと同じ。
  const none = wishScreen('稼ぎたい', { setting: 'operator' });
  await none.page.flush();
  assert.match(none.page.text(), /まだ、この願いの係はいません。「作ってほしい物」に入れました。/u);
  for (const wish of ['出品の説明文を直して', '集客したい', '副業したくない', '転職したい', '求人を探して', '甘いもの食べたい']) {
    const other = wishScreen(wish, { person: WRITER, shelf });
    await other.page.flush();
    assert.equal(cards(other.page).length, 0, wish);
    assert.ok(other.ui.calls.every((call) => !call.url.startsWith('/api/eve/earn')), wish);
  }
});

await test('開いている時、棚の検索は 2 つ目に残る。棚が空でも「作ってほしい物」に入れない', async () => {
  const { page } = wishScreen('お金ほしい', { shelf: [shelfItem] });
  await page.flush();
  assert.ok(page.text().indexOf('Eve') < page.text().indexOf('ほかにも、名乗り出ています'));
  assert.ok(page.find('a').some((node) => String(node.props.href).includes('market')));
  const empty = wishScreen('お金ほしい');
  await empty.page.flush();
  assert.doesNotMatch(empty.page.text(), /作ってほしい物/u);
});

await test('願いの記録は、開いているかの返事を待たない。閉じている人は今までと同じ記録。開いている人は、返事の後に「作ってほしい物」から外れる', async () => {
  const kept = async (options) => {
    let answer;
    const wait = new Promise((resolve) => { answer = resolve; });
    const table = fetchTable(options), saved = new Map();
    const localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value); }, removeItem: (key) => { saved.delete(key); } };
    const ui = screen({ now: NOW, localStorage, window: { localStorage }, fetch: async (request) => { if (request.url.startsWith('/api/eve/earn')) await wait; return table(request); } });
    const page = ui.mount('components/noah-wish-home.tsx#NoahWishView', { wish: '稼ぎたい', helper: null });
    for (let turn = 0; turn < 30; turn++) { await new Promise((resolve) => setImmediate(resolve)); page.render(); }
    const read = () => JSON.parse(saved.get('noah-wish-v1') ?? 'null')?.kept.map(({ text, first, unmet, days }) => ({ text, first, unmet, days: days.length }));
    const early = read();
    answer();
    await page.flush();
    return { early, late: read() };
  };
  const main = [{ text: '稼ぎたい', first: 'shelf', unmet: true, days: 1 }];
  assert.deepEqual(await kept({ setting: '' }), { early: main, late: main });
  assert.deepEqual(await kept({ fail: true }), { early: main, late: main });
  assert.deepEqual(await kept({}), { early: main, late: [{ ...main[0], first: 'earn', unmet: false }] });
});

await test('様子: 動いている運転の記録がある時だけ「探しています」を出す', async () => {
  const show = async (run) => {
    const ui = screen({ now: NOW, fetch: () => ({ body: {} }) });
    const page = ui.mount('components/eve-earn-plan.tsx#EveEarnStatus', { run, at: NOW });
    await page.flush();
    return page.text();
  };
  assert.equal(await show({ state: 'running', updatedAt: NOW - 60_000 }), 'Eve が探しています。');
  for (const run of [null, undefined, {}, { state: 'running' }, { state: 'running', updatedAt: NaN }, { state: 'running', updatedAt: NOW - 31 * 60_000 }, { state: 'stopped', updatedAt: NOW }]) assert.equal(await show(run), '', JSON.stringify(run));
  const { page } = wishScreen('稼ぎたい', { run: { state: 'running', updatedAt: NOW } });
  await page.flush();
  assert.match(page.text(), /Eve が探しています。/u);
});

await test('ほかの言葉でも出る', async () => {
  const { page } = wishScreen('稼ぎたい', { person: WRITER, locale: 'en' });
  await page.flush();
  assert.doesNotMatch(page.text(cards(page)[0]), /[ぁ-んァ-ヶ一-龠]/u);
});

function chatScreen(messages, options = {}) {
  const saved = { ...local.newEveChat(scope), messages: messages.map(([role, content], index) => ({ id: `m${index}`, role, content })) };
  const storage = new Map([[saved.id, saved]]);
  const ui = screen({ now: NOW, modules: { '@/lib/eve-chat': chatProtocol, '@/lib/owner-intent': intent, '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({
    list: async () => [...storage.values()], get: async (_owner, id) => storage.get(id) ?? null, save: async (chat) => { const next = { ...chat, revision: chat.revision + 1 }; storage.set(chat.id, structuredClone(next)); return next; },
  }) } }, fetch: ({ method, url }) => {
    if (url.startsWith('/api/eve/earn')) return earn(url, options);
    if (method === 'GET') return { body: { ownerScope: scope, available: true } };
    assert.equal(url, '/api/noah/eve-chat');
    return { body: { ownerScope: scope, reply: 'わかりました。', plan: null, candidates: [] } };
  } });
  return { ui, page: ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true }) };
}

await test('Eve の相談: 短い一言の下に、同じ部品が 1 つ出る。長い相談・ほかの話・閉じている時は出ない', async () => {
  const open = chatScreen([['user', '稼ぎたい'], ['assistant', 'はい。'], ['user', '副業したい']], { person: WRITER });
  await open.page.flush();
  assert.equal(cards(open.page).length, 1);
  assert.match(open.page.text(), /BASE（無在庫）/u);
  assert.equal(open.ui.calls.filter((call) => call.url.startsWith('/api/eve/earn')).length, 1);
  assert.ok(open.ui.calls.every((call) => call.method === 'GET'));
  for (const messages of [[['user', '転職したい']], [['user', '出品の説明文を直して']], [['user', 'もう稼ぎたいとは思わない']], [['assistant', '稼ぎたい']], [['user', `稼ぎたい。${'注文を毎朝まとめたい。'.repeat(6)}`]]]) {
    const other = chatScreen(messages, { person: WRITER });
    await other.page.flush();
    assert.equal(cards(other.page).length, 0);
    assert.ok(other.ui.calls.every((call) => !call.url.startsWith('/api/eve/earn')));
  }
  const closed = chatScreen([['user', '稼ぎたい']], { setting: '' });
  await closed.page.flush();
  assert.equal(cards(closed.page).length, 0);
});

await test('同じ言葉は、願いの所でも Eve の相談でも、同じ結果になる', async () => {
  for (const [text, shown] of [['稼ぎたい？', 1], ['稼ぎたいんだけど何からやればいい', 1], ['お金ない', 1], ['収入増やしたい', 1], ['お金もっとほしい', 1], ['Eve、稼ぎたい', 1], ['稼ぎたいけど不安', 0], ['集客したい', 0]]) {
    const home = wishScreen(text, { person: WRITER }), chat = chatScreen([['user', text]], { person: WRITER });
    await home.page.flush(); await chat.page.flush();
    assert.deepEqual([cards(home.page).length, cards(chat.page).length], [shown, shown], text);
  }
});

await test('Eve の相談で「稼ぎたい」と送っても、送るのは今までの相談だけ', async () => {
  const { ui, page } = chatScreen([], { person: WRITER });
  await page.flush();
  await page.change(page.find('textarea')[0], '稼ぎたい');
  await page.submit(page.find('form')[0]);
  await page.flush();
  assert.equal(cards(page).length, 1);
  assert.deepEqual(ui.calls.filter((call) => call.method !== 'GET').map((call) => call.url), ['/api/noah/eve-chat']);
});

await test('押す所は 44px 以上。390px と 1280px ではみ出さない並び', () => {
  const css = readFileSync(new URL('../components/eve-earn-plan.module.css', import.meta.url), 'utf8');
  for (const selector of ['\\.ask button', '\\.gains a']) assert.ok(Number(new RegExp(`^${selector} \\{[^}]*min-height: (\\d+)px`, 'mu').exec(css)?.[1]) >= 44, selector);
  assert.match(css, /minmax\(min\(100%, 140px\), 1fr\)/u);
  for (const selector of ['\\.name strong', '\\.options dd', '\\.gains a span', '\\.ask button']) assert.match(css, new RegExp(`^${selector} \\{[^}]*overflow-wrap: anywhere`, 'mu'), selector);
});

await test('380: opening the paper only reads the preview and never displays consent or start controls', async () => {
  const { ui, page } = wishScreen('稼ぎたい', { person: WRITER, buttonSetting: scope });
  await page.flush();
  await page.click('任せる事の紙を読む');
  assert.match(page.text(), /Upwork の仕事/u);
  assert.match(page.text(), /仕事の運転は始まりません/u);
  assert.match(page.text(), /1 日の応募の上限10 件期限30 日/u);
  assert.doesNotMatch(page.text(), /hidden@|09000000000|見えない|1234567/u);
  assert.equal(page.find('button', '始める').length, 0);
  assert.equal(page.find('input').filter(node => node.props.type === 'checkbox').length, 0);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
  assert.equal(ui.calls.at(-1).url, '/api/eve/earn?action=sheet');
  await page.click('紙を閉じる');
  assert.equal(page.nodes().some(node => node.props['data-eve-earn-sheet']), false);
});
