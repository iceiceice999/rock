// 「稼ぎたい」の一言の画面（W-eve-earn-phrase-2・4）。願いの答えの所と、Eve の相談で、同じ部品が出る事を確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as local from '../lib/eve-chat-local.ts';
import { createEveEarnApi, eveEarnFacts } from '../lib/eve-earn-api.ts';
import { eveEarnPlan, eveEarnStop } from '../lib/eve-earn-plan.ts';
import { noahQuotaWindow } from '../lib/noah-browser-quota.ts';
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
  assert.equal(await show({ state: 'running', updatedAt: NOW - 60_000 }), 'Eve が下書きを作っています。');
  for (const run of [null, undefined, {}, { state: 'running' }, { state: 'running', updatedAt: NaN }, { state: 'running', updatedAt: NOW - 31 * 60_000 }, { state: 'stopped', updatedAt: NOW }]) assert.equal(await show(run), '', JSON.stringify(run));
  const { page } = wishScreen('稼ぎたい', { run: { state: 'running', updatedAt: NOW } });
  await page.flush();
  assert.match(page.text(), /Eve が下書きを作っています。/u);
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

// ---------------- 送ると、「稼ぐ」の Agent が動く（W-eve-earn-phrase-3） ----------------
// 読む口は本物（lib/eve-earn-api.ts）。「稼ぐ」の Agent と、続けて任せる口の操作 earn は、状態を持つ偽物（置き場と本体の試験は tests/noah-standing-engine.test.mjs の 50〜59）。
const NONE = { state: 'none', reason: null, target: null, begun: false, stops: [] };
function earnWorld({ person = WRITER, earn = NONE, run = null, reply, locale, mount = 'wish', sendId, buttonSetting } = {}) {
  const facts = eveEarnFacts(person, [], NOW), options = eveEarnPlan(facts).options;
  const world = { earn: { ...earn }, run, posts: [], options, fail: false };
  /** その稼ぎ方を、今の目的にした様子。 */
  world.aim = (id, patch = {}) => ({ state: 'on', reason: null, target: id, begun: true, stops: eveEarnStop(id, []), ...patch });
  const answer = reply ?? ((body) => {
    if (body.op === 'switch') { world.earn = world.aim(body.optionId, { begun: false }); return 'switched'; }
    world.earn = world.aim(world.earn.target ?? options[0].id); world.run = { state: 'running', updatedAt: NOW };
    return body.op === 'resume' ? 'resumed' : 'started';
  });
  const api = createEveEarnApi({ setting: 'on', buttonSetting, authenticate: async () => 'eve-test', operator: async () => Boolean(buttonSetting), profile: async () => person, accounts: async () => [], now: () => NOW,
    agent: { ready: async () => true, view: async (_owner, ownerScope) => ({ run: world.run, earn: { ...world.earn, ownerScope } }) } });
  const saved = new Map();
  const localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value); }, removeItem: (key) => { saved.delete(key); } };
  const ui = screen({ now: NOW, locale, localStorage, window: { localStorage }, fetch: async ({ method, url, body, headers }) => {
    if (url.startsWith('/api/eve/earn') && world.down) return { status: 503, body: { error: 'x' } };
    if (url.startsWith('/api/eve/earn')) { assert.equal(method, 'GET', url); const response = await api(new Request(`https://avoado.si${url}`)); return { status: response.status, body: await response.json() }; }
    if (url.startsWith('/api/noah/discover')) return { body: { items: [], total: 0 } };
    assert.deepEqual([method, url], ['POST', '/api/noah/standing']);
    world.posts.push({ body, headers });
    if (world.fail) return { status: world.fail === true ? 503 : world.fail, body: { error: 'x' } };
    return { body: { open: true, ownerScope: scope, agents: [], messages: [], result: { earn: answer(body) } } };
  } });
  const page = mount === 'wish' ? ui.mount('components/noah-wish-home.tsx#NoahWishView', { wish: '稼ぎたい', helper: null }) : ui.mount('components/eve-earn-plan.tsx#EveEarnInChat', sendId ? { sendId } : {});
  return { ui, page, world, saved };
}
const DOING = /探しています|作っています|作り始めました/u;

await test('受入 1: 「稼ぎたい」とだけ入れて送ると、ほかの入力 0 回で、運転が 1 つ始まる。出るのは、本当の運転の記録だけ', async () => {
  const { ui, page, world, saved } = earnWorld();
  await page.flush();
  assert.equal(world.posts.length, 1, '押さなくても、1 回だけ送る');
  const [{ body, headers }] = world.posts;
  assert.deepEqual(Object.keys(body).sort(), ['action', 'op', 'sendId', 'timeZone']);
  assert.deepEqual([body.action, body.op], ['earn', 'start']);
  assert.match(body.sendId, /^day:\d{4}-\d{2}-\d{2}$/u);
  assert.equal(typeof body.timeZone, 'string');
  assert.equal(headers[intent.OWNER_SCOPE_HEADER], scope, '本人の印を付けて送る');
  assert.match(page.text(), /Eve が下書きを作っています。/u);
  const first = world.options[0];
  assert.equal(page.find('em', 'これを作り始めました').length, 1);
  assert.ok(page.text().indexOf('これを作り始めました') < page.text().indexOf(world.options[1].what), '印は、1 つ目の稼ぎ方に付く');
  assert.match(page.text(), /この試作が止まる所noteの規約と登録の要件を確かめる（あなたが許すまで、進めません。） → 商品を作る（まだ Eve ができません。） → Xに登録する（あなたがする所です。）/u);
  assert.equal(page.find('button', 'これに替える').length, world.options.length - 1, 'ほかの候補は、押せば替えられる');
  assert.equal(first.id, 'digital:ebook:note');
  assert.equal(saved.get('noah.standing.on'), scope, '画面を開いている間の合図が、この端末で動く');
  assert.doesNotMatch(page.text(), MONEY);
  assert.doesNotMatch(page.text(), /hidden@|09000000000|見えない|1234567/u);
  // 描き直しても、時間がたっても、同じ番号を 2 回送らない。
  page.render(); await page.flush(); await page.tick(2_000);
  assert.equal(world.posts.length, 1);
  assert.ok(ui.calls.every((call) => call.method === 'GET' || call.url === '/api/noah/standing'));
});

await test('受入 4: 登録情報が 1 つも無い人にも、試作が 1 つ始まる。4 択に答えなくても止まらない', async () => {
  const { page, world } = earnWorld({ person: emptyNoahProfile() });
  await page.flush();
  assert.deepEqual(world.posts.map((post) => [post.body.op, 'pick' in post.body]), [['start', false]], '4 択を待たずに送る');
  assert.equal(page.find('fieldset').length, 1, '4 択は、横に出したまま');
  assert.match(page.text(), /Eve が下書きを作っています。/u);
  assert.equal(page.find('em', 'これを作り始めました').length, 1);
  assert.match(page.text(), /この試作が止まる所/u);
  assert.doesNotMatch(page.text(), /登録情報はそろっています/u, '足りない登録がある間は、そろっているとは言わない');
  assert.doesNotMatch(page.text(), MONEY);
});

await test('受入 8: 運転の記録が無い時は、「探しています」「作り始めました」を出さない。止まった理由は出す', async () => {
  // 送れなかった時。
  const failed = earnWorld();
  failed.world.fail = true;
  await failed.page.flush();
  assert.equal(failed.world.posts.length, 1);
  assert.doesNotMatch(failed.page.text(), DOING);
  assert.match(failed.page.text(), /今は始められませんでした。少し後で、もう一度送ってください。/u);
  assert.equal(failed.saved.has('noah.standing.on'), false);
  // この人には動かせない時（本人を確かめられない・続けて任せる仕組みが閉じた・その人に開いていない）は、誤りの文も出さない。選び出しは出したまま。
  for (const status of [400, 401, 404]) {
    const shut = earnWorld();
    shut.world.fail = status;
    await shut.page.flush();
    await shut.page.tick(60_000);
    assert.equal(shut.world.posts.length, 1, String(status));
    assert.doesNotMatch(shut.page.text(), DOING);
    assert.doesNotMatch(shut.page.text(), /始められませんでした|受け付けました/u);
    assert.match(shut.page.text(), /電子書籍 × note/u);
  }
  // 受け付けたが、まだ実行が始まっていない時（順番を待っている）。
  const waiting = earnWorld({ reply: () => 'started' });
  await waiting.page.flush();
  assert.doesNotMatch(waiting.page.text(), DOING);
  assert.match(waiting.page.text(), /受け付けました。順番が来たら、作り始めます。/u);
  // 任せ方・数の上限で始められない時は、理由と、直す所への道を出す。
  for (const [result, text] of [['confirm', /任せ方の設定で、続けて任せられません。設定を変えると、始められます。/u], ['denied', /任せ方の設定で、続けて任せられません。/u], ['full', /任せている Agent の数が上限です。1 つやめると、始められます。/u], ['crowded', /今は、続けて任せられる人の数がいっぱいです。/u]]) {
    const blocked = earnWorld({ reply: () => result });
    await blocked.page.flush();
    assert.match(blocked.page.text(), text);
    assert.doesNotMatch(blocked.page.text(), DOING);
    assert.equal(blocked.page.find('a', '登録情報の画面を開く').length, ['full', 'crowded'].includes(result) ? 0 : 1);
  }
  // 実行が終わった後は、「探しています」を出し続けない。止まる所は、出したまま。
  const done = earnWorld();
  await done.page.flush();
  assert.match(done.page.text(), /Eve が下書きを作っています。/u);
  done.world.run = { state: 'stopped', updatedAt: NOW + 60_000 };
  await done.page.tick(15_000);
  assert.doesNotMatch(done.page.text(), /作っています/u);
  assert.match(done.page.text(), /これを作り始めました/u);
  assert.match(done.page.text(), /この試作が止まる所/u);
  assert.equal(done.world.posts.length, 1, '読み直すだけ。送り直さない');
});

await test('動かす場所の用意を待つ間は、同じ番号で送り直す。用意ができたら始まる', async () => {
  let turn = 0;
  const { page, world } = earnWorld({ reply: (body) => { turn += 1; if (turn < 3) return 'connecting'; world.earn = world.aim(world.options[0].id); world.run = { state: 'running', updatedAt: NOW }; return body.op === 'start' ? 'started' : 'x'; } });
  await page.flush();
  assert.equal(world.posts.length, 1);
  assert.match(page.text(), /始める用意をしています。少し待ってください。/u);
  assert.doesNotMatch(page.text(), DOING);
  await page.tick(3_000);
  assert.equal(world.posts.length, 2);
  await page.tick(3_000);
  assert.equal(world.posts.length, 3);
  assert.equal(new Set(world.posts.map((post) => post.body.sendId)).size, 1, '同じ番号');
  assert.match(page.text(), /Eve が下書きを作っています。/u);
  await page.tick(60_000);
  assert.equal(world.posts.length, 3, '始まった後は、送らない');
  // 用意が終わらない時は、決めた回数で送るのをやめる。
  const stuck = earnWorld({ reply: () => 'connecting' });
  await stuck.page.flush();
  await stuck.page.tick(120_000);
  assert.equal(stuck.world.posts.length, 6);
});

await test('本人が止めた物は、一言で開けない。「また始める」を 1 回押すと動く。やめた物も同じ', async () => {
  for (const [reason, text] of [['owner', /あなたが止めています。/u], ['stopped', /あなたがやめました。/u], ['failures', /止まっています。確かめてから、また始められます。/u]]) {
    const { page, world } = earnWorld({ earn: { state: 'paused', reason, target: 'digital:ebook:note', begun: true, stops: eveEarnStop('digital:ebook:note', []) } });
    await page.flush();
    assert.equal(world.posts.length, 0, reason);
    assert.match(page.text(), text);
    assert.doesNotMatch(page.text(), /作っています/u);
    assert.equal(page.find('button', 'これに替える').length, reason === 'stopped' ? 0 : world.options.length - 1);
    await page.click('また始める');
    assert.deepEqual(world.posts.map((post) => post.body.op), ['resume']);
    assert.match(page.text(), /Eve が下書きを作っています。/u);
    assert.equal(page.find('button', 'また始める').length, 0);
  }
  const { page, world } = earnWorld({ earn: { state: 'attention', reason: 'authorize', target: null, begun: false, stops: [] } });
  await page.flush();
  assert.equal(world.posts.length, 0);
  assert.equal(page.find('button', 'また始める').length, 1);
});

await test('別の候補を押すと、その番号で替える。前の試作は残ると言う。今の目的に、替える所は出さない', async () => {
  const { page, world } = earnWorld({ earn: { state: 'on', reason: null, target: 'digital:ebook:note', begun: true, stops: eveEarnStop('digital:ebook:note', []) } });
  await page.flush();
  assert.deepEqual(world.posts.map((post) => post.body.op), ['start'], 'もう動いている時は、作らずに、出来事を 1 つ入れる');
  const second = world.options[1];
  await page.press(page.find('button', 'これに替える')[0]);
  assert.deepEqual(world.posts.at(-1).body.op, 'switch');
  assert.equal(world.posts.at(-1).body.optionId, second.id);
  assert.match(page.text(), /次の回から、替えた物を作ります。前の試作は、そのまま残ります。/u);
  assert.equal(page.find('button', 'これに替える').length, world.options.length - 1);
  assert.equal(page.find('em', 'これを作り始めました').length, 0, '替えた先は、実行が始まるまで「作り始めました」と言わない');
  assert.match(page.text(), /この試作が止まる所/u);
  // 今の目的が、今の選び出しに無い時も、止まる所と理由は出る（受入 13）。
  const away = earnWorld({ earn: { state: 'on', reason: null, target: 'gig:app:coconala', begun: true, stops: [{ text: '出品する', why: 'yours' }, { text: '募集に応募する', why: 'gap' }] }, reply: () => 'woken' });
  await away.page.flush();
  assert.match(away.page.text(), /この試作が止まる所出品する（あなたがする所です。） → 募集に応募する（まだ Eve ができません。）/u);
});

await test('登録情報の利用を止めた人: 無ければ送らない。動いている時だけ送って、止めてもらう。同意の画面への道を出す', async () => {
  const halted = { ...WRITER, consents: [] };
  const none = earnWorld({ person: halted });
  await none.page.flush();
  assert.equal(none.world.posts.length, 0);
  assert.equal(none.page.find('a', '登録情報の画面を開く').length, 1);
  const running = earnWorld({ person: halted, earn: { state: 'on', reason: null, target: 'digital:ebook:note', begun: true, stops: [] }, reply: () => { running.world.earn = { state: 'attention', reason: 'authorize', target: 'digital:ebook:note', begun: true, stops: [] }; return 'consent'; } });
  await running.page.flush();
  assert.deepEqual(running.world.posts.map((post) => post.body.op), ['start']);
  assert.equal(running.page.find('button', 'また始める').length, 0, '同意の前は、また始められない');
  assert.equal(running.page.find('a', '登録情報の画面を開く').length, 1);
  assert.doesNotMatch(running.page.text(), /作っています/u);
});

await test('Eve の相談: 送った一言の番号で、1 回だけ数える。番号が無い時は、その日で 1 つ', async () => {
  const chat = earnWorld({ mount: 'chat', sendId: 'm7' });
  await chat.page.flush();
  assert.deepEqual(chat.world.posts.map((post) => post.body.sendId), ['say:m7']);
  const plain = earnWorld({ mount: 'chat' });
  await plain.page.flush();
  assert.match(plain.world.posts[0].body.sendId, /^day:2026-12-25$/u);
  const odd = earnWorld({ mount: 'chat', sendId: 'a b/c' });
  await odd.page.flush();
  assert.match(odd.world.posts[0].body.sendId, /^day:/u, '形の合わない番号は使わない');
  // 相談の画面は、その一言の番号を渡す（会話を開き直しても、同じ一言は 1 回分）。
  assert.match(readFileSync(new URL('../components/noah-engineering-eve.tsx', import.meta.url), 'utf8'), /\{message\.id === earnPhrase && <EveEarnInChat sendId=\{message\.id\} \/>\}/u);
});

await test('「稼ぐ」の Agent の様子も、ほかの言葉で出る。足した押す所は 44px 以上', async () => {
  for (const earn of [NONE, { state: 'paused', reason: 'owner', target: 'digital:ebook:note', begun: true, stops: eveEarnStop('digital:ebook:note', []) }]) {
    const { page } = earnWorld({ locale: 'en', earn });
    await page.flush();
    assert.doesNotMatch(page.text(cards(page)[0]), /[ぁ-んァ-ヶ一-龠]/u);
  }
  for (const reply of ['connecting', 'confirm', 'full', 'crowded', 'switched']) {
    const { page } = earnWorld({ locale: 'en', reply: () => reply });
    await page.flush();
    assert.doesNotMatch(page.text(cards(page)[0]), /[ぁ-んァ-ヶ一-龠]/u, reply);
  }
  const css = readFileSync(new URL('../components/eve-earn-plan.module.css', import.meta.url), 'utf8');
  assert.ok(Number(/^\.act \{[^}]*min-height: (\d+)px/mu.exec(css)?.[1]) >= 44);
  for (const selector of ['\\.act', '\\.loose dd']) assert.match(css, new RegExp(`^${selector} \\{[^}]*overflow-wrap: anywhere`, 'mu'), selector);
  assert.match(css, /^\.act \{[^}]*max-width: 100%/mu);
});

await test('本人の別の依頼で任せている Agent: 動いている時は、送らずに 1 行で言う。止まっている時は、押すと何に替わるかを言う', async () => {
  const on = earnWorld({ earn: { ...NONE, state: 'on', own: true } });
  await on.page.flush();
  assert.equal(on.world.posts.length, 0);
  assert.match(on.page.text(), /この Agent は、あなたの別の依頼で動いています。/u);
  assert.equal(on.page.find('button', 'これに替える').length + on.page.find('button', 'また始める').length, 0);
  assert.doesNotMatch(on.page.text(), DOING);
  const halted = earnWorld({ earn: { ...NONE, state: 'paused', reason: 'owner', own: true } });
  await halted.page.flush();
  assert.equal(halted.world.posts.length, 0);
  assert.match(halted.page.text(), /この Agent は、あなたの別の依頼で止まっています。また始めると、稼ぐ準備に替わります。/u);
  assert.equal(halted.page.find('button', 'これに替える').length, 0);
  await halted.page.click('また始める');
  assert.deepEqual(halted.world.posts.map((post) => post.body.op), ['resume']);
  // 送った後に分かった時も、同じ 1 行を出す。
  const late = earnWorld({ reply: () => 'other' });
  await late.page.flush();
  assert.match(late.page.text(), /この Agent は、あなたの別の依頼で動いています。/u);
  for (const earn of [{ ...NONE, state: 'on', own: true }, { ...NONE, state: 'paused', reason: 'owner', own: true }]) {
    const { page } = earnWorld({ locale: 'en', earn });
    await page.flush();
    assert.doesNotMatch(page.text(cards(page)[0]), /[ぁ-んァ-ヶ一-龠]/u);
  }
});

await test('やめた後に「また始める」を押して、人の数がいっぱいで入れなかった時は、その理由を言う。「作り始めます」と言わない', async () => {
  for (const own of [{}, { own: true }]) {
    const { page, world } = earnWorld({ earn: { ...NONE, state: 'paused', reason: 'stopped', revision: 4, ...own }, reply: () => 'crowded' });
    await page.flush();
    assert.equal(world.posts.length, 0);
    await page.click('また始める');
    assert.equal(world.posts.length, 1);
    assert.match(page.text(), /今は、続けて任せられる人の数がいっぱいです。/u);
    assert.equal(page.text().split('続けて任せられる人の数がいっぱいです。').length, 2, '同じ理由を、2 回言わない');
    assert.doesNotMatch(page.text(), DOING);
    assert.doesNotMatch(page.text(), /受け付けました/u);
    assert.equal(page.find('button', 'また始める').length, 1, '空いたら、もう一度押せる');
  }
});

await test('「また始める」は、見ていた行の版を付けて送る。用意を待つ間の送り直しも、同じ版。新しい実行が始まらない時は「作り始めます」と言わない', async () => {
  const halted = { state: 'paused', reason: 'owner', target: 'digital:ebook:note', begun: false, stops: [], revision: 9 };
  let turn = 0;
  const { page, world } = earnWorld({ earn: halted, reply: () => { turn += 1; if (turn < 3) { world.earn = { ...halted, revision: 9 + turn }; return 'connecting'; } world.earn = { ...halted, state: 'on', reason: null, revision: 20 }; return 'resumed'; } });
  await page.flush();
  await page.click('また始める');
  await page.tick(3_000); await page.tick(3_000);
  assert.deepEqual(world.posts.map((post) => [post.body.op, post.body.revision]), [['resume', 9], ['resume', 9], ['resume', 9]]);
  assert.match(page.text(), /受け付けました。順番が来たら、作り始めます。/u);
  // 同じ日の 2 回目（重複）。
  const again = earnWorld({ earn: { ...halted, state: 'on', reason: null }, reply: () => 'same' });
  await again.page.flush();
  assert.equal('revision' in again.world.posts[0].body, false);
  assert.match(again.page.text(), /今日の分は、もう受け取りました。/u);
  assert.doesNotMatch(again.page.text(), /作り始めます/u);
  const other = earnWorld({ locale: 'en', earn: { ...halted, state: 'on', reason: null }, reply: () => 'same' });
  await other.page.flush();
  assert.doesNotMatch(other.page.text(cards(other.page)[0]), /[ぁ-んァ-ヶ一-龠]/u);
});

await test('止まっている所で「また始める」を押して、できなかった時は、止まっている 1 行に加えて、理由の文を出す', async () => {
  const halted = { state: 'paused', reason: 'owner', target: 'digital:ebook:note', begun: false, stops: [], revision: 9 };
  const cases = [['confirm', /任せ方の設定で、続けて任せられません。/u, 1], ['denied', /任せ方の設定で、続けて任せられません。/u, 1], ['full', /数が上限です。1 つやめると/u, 0], ['none', /始められる稼ぎ方が見つかりませんでした。/u, 0],
    ['consent', /登録情報の再利用が止まっています。/u, 1], ['connecting', /始める用意をしています。/u, 0], ['paused', /様子が変わっていたので、始めませんでした。/u, 0],
    [401, /サインインすると、始められます。/u, 0], [503, /今は始められませんでした。少し後で/u, 0], [400, /今は、始められません。/u, 0]];
  for (const [kind, text, links] of cases) for (const locale of [undefined, 'en']) {
    const { page, world } = earnWorld({ earn: halted, reply: () => kind, locale });
    if (typeof kind === 'number') world.fail = kind;
    await page.flush();
    assert.equal(page.nodes().filter((node) => node.props['data-eve-earn-failed']).length, 0, '押す前は、出さない');
    await page.click(locale ? 'Start again' : 'また始める');
    const [said] = page.nodes().filter((node) => node.props['data-eve-earn-failed']);
    assert.ok(said, String(kind));
    if (locale) { assert.doesNotMatch(page.text(cards(page)[0]), /[ぁ-んァ-ヶ一-龠]/u, String(kind)); continue; }
    assert.match(page.text(said), text);
    assert.match(page.text(), /あなたが止めています。/u, '止まっている 1 行は、残す');
    assert.equal(page.find('button', 'また始める').length, 1);
    assert.equal(page.find('a', '登録情報の画面を開く').length, links, String(kind));
    assert.doesNotMatch(page.text(), DOING);
    if (kind === 'connecting') { await page.tick(120_000); assert.match(page.text(), /用意に時間がかかっています。/u); assert.doesNotMatch(page.text(), /少し待ってください/u); }
  }
  // 受け付けた後に、本人が止めた。前の「受け付けました」を、止まっている所に出さない。
  const { page, world } = earnWorld({ earn: { ...halted, state: 'on', reason: null }, reply: () => { world.earn = halted; return 'woken'; } });
  await page.flush();
  assert.match(page.text(), /あなたが止めています。/u);
  assert.doesNotMatch(page.text(), /受け付けました/u);
});

await test('「下書きを作っています」は、本当に動いている間だけ。長い実行は間をあけて読み続け、終わったら消す。読めない時・読み直しが終わった後は、出さない', async () => {
  const SAY = /下書きを作っています/u, reads = (world) => world.ui.calls.filter((call) => call.url.startsWith('/api/eve/earn')).length;
  // 3 分で終わる実行。
  const long = earnWorld();
  await long.page.flush(); await long.page.tick(179_000);
  assert.match(long.page.text(), SAY, '動いている間は、2 分を過ぎても出す');
  long.world.run = { state: 'stopped', updatedAt: NOW + 180_000 };
  await long.page.tick(61_000);
  assert.doesNotMatch(long.page.text(), SAY);
  assert.doesNotMatch(long.page.text(), /受け付けました|作り始めます/u, '終わった後に、「順番が来たら」へ戻さない');
  const settled = reads(long);
  await long.page.tick(3 * 3_600_000);
  assert.doesNotMatch(long.page.text(), SAY);
  assert.equal(reads(long), settled, '終わった後は、読まない');
  // 途中で読めなくなった時は、消す。読めたら、また出す。
  const { page, world } = earnWorld();
  await page.flush();
  const { run } = world;
  Object.defineProperty(world, 'run', { configurable: true, get() { throw Error('D1'); } });
  await page.tick(15_000);
  assert.doesNotMatch(page.text(), SAY);
  Object.defineProperty(world, 'run', { configurable: true, writable: true, value: run });
  await page.tick(15_000);
  assert.match(page.text(), SAY);
  // 記録が「実行中」のまま変わらなくても、読む回数には上限があり、最後は消える。
  const stuck = earnWorld();
  await stuck.page.flush();
  const first = reads(stuck);
  await stuck.page.tick(3 * 3_600_000);
  assert.equal(reads(stuck) - first, 23);
  assert.doesNotMatch(stuck.page.text(), SAY);
  assert.equal(stuck.world.posts.length, 1);
});

await test('「また始める」を受け付けた直後に様子を読めなかった時は、「あなたが止めています。」を出し続けず、少し後で読み直す。回数には上限がある', async () => {
  const reads = (world) => world.ui.calls.filter((call) => call.url.startsWith('/api/eve/earn')).length;
  const halted = { state: 'paused', reason: 'owner', target: 'digital:ebook:note', begun: false, stops: [], revision: 9 };
  // how は、読めない形。口が誤りを返す時と、選び出しだけを返す時（運転の様子を読めない）。same は、届いたかが分からない押しの、2 回目の答え。
  const start = async (how, result = 'resumed', more = {}) => {
    const made = earnWorld({ ...more, earn: halted, reply: () => { world.earn = world.aim(halted.target, { revision: 10 }); if (how === '誤り') world.down = true; else cut = true; return result; } }), { world, page } = made;
    let cut = false, now = halted;
    Object.defineProperty(world, 'earn', { configurable: true, get() { if (cut) throw Error('D1'); return now; }, set(value) { now = value; } });
    await page.flush();
    assert.match(page.text(), more.locale ? /Start again/u : /あなたが止めています。/u);
    await page.click(more.locale ? 'Start again' : 'また始める');
    return { ...made, mend: () => { cut = false; world.down = false; } };
  };
  for (const how of ['誤り', '選び出しだけ']) for (const result of ['resumed', 'same']) {
    const { page, world, mend } = await start(how, result), quiet = () => { assert.doesNotMatch(page.text(), /あなたが止めています。/u); assert.equal(page.find('button', 'また始める').length, 0); };
    quiet();
    assert.match(page.text(), result === 'same' ? /もう受け取りました/u : /受け付けました。順番が来たら/u);
    await page.tick(12_000); quiet();
    mend(); world.run = { state: 'running', updatedAt: NOW };
    await page.tick(5_000); quiet();
    assert.match(page.text(), /下書きを作っています/u, '読めたら、本当の様子を出す');
    assert.equal(world.posts.length, 1, '読み直すだけ。送り直さない');
  }
  // ずっと読めない時: 読む回数には上限がある。最後まで、止まっているとは言わない。
  const dead = await start('選び出しだけ'), before = reads(dead);
  await dead.page.tick(3 * 3_600_000);
  assert.equal(reads(dead) - before, 6);
  // 6 回とも読めなかった時は、開き直すと分かる 1 行を足す（まだ読み直している間は、出さない）。
  const blind = (page) => page.nodes().filter((node) => node.props['data-eve-earn-blind'] !== undefined).map((node) => page.text(node));
  assert.deepEqual(blind(dead.page), ['今の様子を読めませんでした。ページを開き直してください。']);
  assert.match(dead.page.text(), /受け付けました。/u);
  const waiting = await start('誤り'); await waiting.page.tick(25_000); assert.deepEqual(blind(waiting.page), []);
  await waiting.page.tick(5_000); assert.equal(blind(waiting.page).length, 1);
  const { NOAH_EARN_MESSAGES } = await import('../lib/noah-i18n-earn.ts');
  const told = NOAH_EARN_MESSAGES['今の様子を読めませんでした。ページを開き直してください。'];
  assert.equal(told.length, 5); for (const text of told) assert.doesNotMatch(text, /[ぁ-んァ-ヶ]/u);
  const english = await start('誤り', 'resumed', { locale: 'en' }); await english.page.tick(60_000); assert.deepEqual(blind(english.page), [told[0]]);
  assert.doesNotMatch(dead.page.text(), /あなたが止めています。/u);
  assert.equal(dead.world.posts.length, 1);
  // 受け付けた後に、本人がほかの画面で止めていた時は、読めた所で、その様子を出す（押す所も、また出る）。
  const again = await start('選び出しだけ');
  again.mend(); again.world.earn = { ...halted, revision: 11 };
  await again.page.tick(5_000);
  assert.match(again.page.text(), /あなたが止めています。/u);
  assert.equal(again.page.find('button', 'また始める').length, 1);
  // 受け付けた後に、1 問に答えて選び出しを読み直した時は、その新しい様子を、次の読み直しを待たずに出す。
  const picked = await start('選び出しだけ', 'resumed', { person: emptyNoahProfile() });
  picked.mend(); picked.world.earn = { ...halted, revision: 11 };
  await picked.page.tick(1_000);
  const [choice] = picked.page.nodes(picked.page.find('fieldset')[0]).filter((node) => node.type === 'button');
  choice.props.onClick(); await picked.page.flush();
  assert.match(picked.page.text(), /あなたが止めています。/u);
});

await test('ブラウザだけの本人の、1 日の上限に当たった時は、戻る時刻（日本時間の 9 時）を言う。「もう一度始める」で送れる', async () => {
  const { page, world } = earnWorld();
  world.fail = 429;
  await page.flush();
  assert.match(page.text(), /上限になりました。日本時間の 9 時を過ぎてから、もう一度送ってください。/u);
  assert.doesNotMatch(page.text(), /少し後で/u);
  assert.equal(new Date((noahQuotaWindow(NOW)) * 60_000).toLocaleTimeString('ja-JP', { timeZone: 'Asia/Tokyo' }), '9:00:00', '数が戻るのは、日本時間の 9 時');
  world.fail = false;
  await page.click('もう一度始める');
  assert.match(page.text(), /Eve が下書きを作っています。/u);
  const other = earnWorld({ locale: 'en' });
  other.world.fail = 429;
  await other.page.flush();
  assert.doesNotMatch(other.page.text(cards(other.page)[0]), /[ぁ-んァ-ヶ一-龠]/u);
});

await test('次の日まで待つ時は、画面に 1 行出す。理由を言い切らない。「作り始めます」とは言わない', async () => {
  const wait = { state: 'on', reason: null, target: 'digital:ebook:note', begun: false, stops: [], revision: 3, tomorrow: true };
  const { page } = earnWorld({ earn: wait, run: { state: 'stopped', updatedAt: NOW }, reply: () => 'woken' });
  await page.flush();
  assert.match(page.text(), /今は始められませんでした。明日、続きます。/u);
  assert.doesNotMatch(page.text(), /受け付けました|作り始めます|枠/u);
  // Noah を開いている間だけ進む人には、開くと続く、と言う。
  const open = earnWorld({ earn: { ...wait, whenOpen: true }, reply: () => 'woken' });
  await open.page.flush();
  assert.match(open.page.text(), /今は始められませんでした。明日、Noah を開くと続きます。/u);
  for (const earn of [wait, { ...wait, whenOpen: true }]) {
    const other = earnWorld({ locale: 'en', earn, reply: () => 'woken' });
    await other.page.flush();
    assert.doesNotMatch(other.page.text(cards(other.page)[0]), /[ぁ-んァ-ヶ一-龠]/u);
  }
});

await test('用意が、決めた回数の送り直しで終わらない時: 「少し待ってください」を出したままにせず、「もう一度始める」を出す。押すと、同じ番号で送り直す', async () => {
  let ready = false;
  const { page, world } = earnWorld({ reply: () => { if (!ready) return 'connecting'; world.earn = world.aim(world.options[0].id); world.run = { state: 'running', updatedAt: NOW }; return 'started'; } });
  await page.flush();
  assert.equal(page.find('button', 'もう一度始める').length, 0, '待っている間は、出さない');
  await page.tick(120_000);
  assert.equal(world.posts.length, 6);
  assert.doesNotMatch(page.text(), /少し待ってください/u);
  assert.match(page.text(), /用意に時間がかかっています。少し後で、もう一度始めてください。/u);
  ready = true;
  await page.click('もう一度始める');
  assert.equal(world.posts.length, 7);
  assert.equal(new Set(world.posts.map((post) => post.body.sendId)).size, 1);
  assert.match(page.text(), /Eve が下書きを作っています。/u);
  assert.equal(page.find('button', 'もう一度始める').length, 0);
});

await test('届かなかった時: 送った番号を覚えたままにしない。もう一度「稼ぎたい」を出しても、「もう一度始める」を押しても、送る', async () => {
  const { ui, page, world } = earnWorld();
  world.fail = true;
  await page.flush(); await page.tick(60_000);
  assert.equal(world.posts.length, 1, '本人が動くまで、勝手に送り続けない');
  assert.equal(page.find('button', 'もう一度始める').length, 1);
  await page.click('もう一度始める');
  assert.equal(world.posts.length, 2);
  assert.match(page.text(), /今は始められませんでした。/u);
  world.fail = false;
  const again = ui.mount('components/noah-wish-home.tsx#NoahWishView', { wish: '稼ぎたい', helper: null });
  await again.flush();
  assert.equal(world.posts.length, 3);
  assert.match(again.text(), /Eve が下書きを作っています。/u);
});

await test('続けて任せる口が本人を確かめられない時（401。eSIM の印だけの人）: 何も言わないのをやめ、「サインインすると、始められます」を出す', async () => {
  for (const locale of [undefined, 'en']) {
    const { page, world } = earnWorld({ locale });
    world.fail = 401;
    await page.flush(); await page.tick(60_000);
    assert.equal(world.posts.length, 1);
    assert.doesNotMatch(page.text(), DOING);
    if (locale) { assert.match(page.text(), /Sign in to start\./u); assert.doesNotMatch(page.text(cards(page)[0]), /[ぁ-んァ-ヶ一-龠]/u); }
    else assert.match(page.text(), /サインインすると、始められます。/u);
  }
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

await test('「稼ぐ」の Agent が動く人にも、任せる事の紙が出る。紙を開いても、Agent への送信は増えず、止めた Agent も開かない', async () => {
  for (const earn of [NONE, { ...NONE, state: 'paused', reason: 'owner', revision: 4 }]) {
    const { ui, page, world } = earnWorld({ earn, buttonSetting: scope });
    await page.flush();
    const posts = world.posts.length;
    assert.equal(posts, earn.state === 'none' ? 1 : 0);
    await page.click('任せる事の紙を読む');
    assert.match(page.text(), /下書きです。ここから仕事の運転は始まりません。/u);
    assert.equal(ui.calls.at(-1).url, '/api/eve/earn?action=sheet');
    assert.equal(world.posts.length, posts);
    assert.equal(page.find('button', 'また始める').length, earn.state === 'paused' ? 1 : 0);
  }
  const { page } = earnWorld();
  await page.flush();
  assert.equal(page.find('button', '任せる事の紙を読む').length, 0, '紙の設定が無い人には出ない');
});
