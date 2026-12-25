// 1 回押しで Agent を作る流れ（W-eve-search-to-build-1・2・4。設定 EVE_MAKE_ONE_TAP）。
// 記録 docs/precedents/rulings/eve-search-to-build.md の 8 章の 1・2・4・5・6 を、Eve の画面の側で確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as local from '../lib/eve-chat-local.ts';
import * as guidance from '../lib/noah-engineering-eve.ts';
import * as intent from '../lib/owner-intent.ts';
import { EVE_MAKE_KEY, EVE_MAKE_TTL_MS } from '../lib/eve-make-handoff.ts';
import { NOAH_WISH_EVE_KEY } from '../lib/noah-wish-store.ts';
import { evePersonalBuildId } from '../lib/eve-personal-build.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { EVE_ONE_TAP_BUSY, EVE_ONE_TAP_FULL } from '../lib/eve-one-tap-quota.ts';
import { EVE_ONE_TAP_STEPS, eveOneTapNeedText, eveOneTapSample } from '../lib/eve-one-tap.ts';

const scope = await intent.ownerScopeFor('eve-one-tap');
const TOKEN = '11111111-1111-4111-8111-111111111111', EXTENSION = 'a'.repeat(32), words = '請求書の期限を一覧にしたい', now = Date.UTC(2026, 11, 25);
const plan = { name: '期限一覧', summary: '請求書の期限をまとめる', input: '請求書の文。例：A社 1月10日、B社 1月20日', outcome: '期限の一覧', acceptance: '「期限」を含む。10行以内', steps: [{ agentId: null, role: '整理', output: '一覧' }] };
const ticket = (over = {}) => JSON.stringify({ token: TOKEN, words, expiresAt: now + EVE_MAKE_TTL_MS, ...over });

function setup({ open = true, extensionId = null, search = '?step=create&lang=ja&make=1', session = { [EVE_MAKE_KEY]: ticket() }, chat = [], build = [], trial = ['期限: 1月10日'], saved = [], locale, available = true } = {}) {
  const store = new Map(saved.map(c => [c.id, c])), jobs = new Map();
  const next = (list) => (list.length > 1 ? list.shift() : list[0]);
  const ui = screen({ now, search, storage: session, locale, modules: { '@/lib/noah-engineering-eve': guidance, '@/lib/owner-intent': intent, '@/lib/eve-chat': chatProtocol,
    '@/components/eve-one-tap': { useEveOneTap: () => ({ open, extensionId: open ? extensionId : null }) },
    '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async owner => [...store.values()].filter(c => c.owner === owner), get: async (_owner, id) => store.get(id) ?? null, save: async value => { const row = { ...value, revision: value.revision + 1 }; store.set(value.id, structuredClone(row)); return row; } }) },
  }, fetch({ method, url, body }) {
    if (url.startsWith('/api/noah/eve-chat')) {
      if (method === 'GET') return { body: { ownerScope: scope, available } };
      return next(chat) ?? { body: { ownerScope: scope, reply: '案です。', plan, candidates: [] } };
    }
    if (url === '/api/noah/personal-agents') return next(build) ?? { body: { ownerScope: scope, agent: { id: body.id } } };
    if (url.startsWith('/api/noah/cloud-agents')) {
      if (body?.action === 'connect') return { body: { ownerScope: scope, connection: { id: 'connection', state: 'connected' } } };
      if (body?.action === 'start') {
        const result = next(trial);
        if (typeof result !== 'string') return result;
        jobs.set(body.jobId, result);
        return { body: { ownerScope: scope, job: { id: body.jobId, state: 'returned', result: { text: result } } } };
      }
    }
    throw Error('想定しない通信 ' + method + ' ' + url);
  } });
  const page = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
  const posts = (path) => ui.calls.filter(c => c.method === 'POST' && c.url === path);
  return { ui, page, store, chats: () => posts('/api/noah/eve-chat'), builds: () => posts('/api/noah/personal-agents'), starts: () => posts('/api/noah/cloud-agents').filter(c => c.body.action === 'start'),
    state: () => page.nodes().find(n => n.props['data-eve-one-tap'])?.props['data-eve-one-tap'],
    done: () => page.find('li').filter(n => n.props['data-done'] === true).length };
}

void test('受入 1: 札がある時は、本人の操作 0 回で、相談 1 回・作る 1 回・試す 1 回が進み、試した後の Agent が開く', async () => {
  const s = setup(); await s.page.flush();
  assert.equal(s.chats().length, 1); assert.equal(s.builds().length, 1); assert.equal(s.starts().length, 1);
  assert.ok(s.chats()[0].body.messages[0].content.startsWith(words + '\n\n'));
  assert.equal(s.chats()[0].body.confirm, true);
  const built = s.builds()[0].body, design = [...s.store.values()].at(-1).messages.find(m => m.plan);
  assert.equal(built.oneTap, true);
  assert.equal(built.id, await evePersonalBuildId(design.id), '設計の番号から、Agent の番号が決まる');
  assert.equal(s.starts()[0].body.personalAgentId, built.id, '作った Agent そのものを試す');
  assert.equal(s.starts()[0].body.prompt, 'A社 1月10日、B社 1月20日', '設計案の入力例で試す');
  assert.deepEqual(s.ui.visits, ['/noah/engineering?personal=' + built.id]);
  // 会話の記録には、本人の言葉だけ。
  assert.equal([...s.store.values()].at(-1).messages[0].content, words);
  assert.equal(s.ui.storage.has(EVE_MAKE_KEY), false);
  assert.ok(s.ui.calls.every(c => !decodeURIComponent(c.url).includes(words)));
});

void test('札は 1 回だけ: 読み直しても、2 回目の相談も作るも送らない', async () => {
  const s = setup(); await s.page.flush();
  const again = s.ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
  await again.flush();
  assert.equal(s.chats().length, 1); assert.equal(s.builds().length, 1);
});

void test('受入 6: URL の印だけ・札だけ・期限切れ・形の違う札では、自動で送らない', async () => {
  for (const [name, options, draft] of [
    ['印だけ', { session: {} }, ''],
    ['札だけ（ふつうに開いた）', { search: '?step=create&lang=ja' }, words],
    ['期限切れ', { session: { [EVE_MAKE_KEY]: ticket({ expiresAt: now }) } }, words],
    ['期限が長すぎる作り物', { session: { [EVE_MAKE_KEY]: ticket({ expiresAt: now + EVE_MAKE_TTL_MS + 1 }) } }, words],
    ['番号の形が違う', { session: { [EVE_MAKE_KEY]: ticket({ token: 'x' }) } }, ''],
    ['JSON でない', { session: { [EVE_MAKE_KEY]: '{' } }, ''],
    ['会話を指した URL', { search: '?make=1&eveChat=22222222-2222-4222-8222-222222222222' }, words],
  ]) {
    const s = setup(options); await s.page.flush();
    assert.equal(s.ui.calls.filter(c => c.method === 'POST').length, 0, name);
    assert.equal(s.page.find('textarea').at(-1).props.value, draft, name);
    assert.equal(s.state(), undefined, name);
    assert.equal(s.ui.storage.has(EVE_MAKE_KEY), false, name);
  }
});

void test('設定が閉じている時は、札があっても読まず、今の下書きの動きのまま', async () => {
  const s = setup({ open: false, search: '?step=create&lang=ja&make=1&makeTicket=' + TOKEN, session: { [EVE_MAKE_KEY]: ticket(), [NOAH_WISH_EVE_KEY]: '願いの言葉' } });
  await s.page.flush();
  assert.equal(s.ui.calls.filter(c => c.method === 'POST').length, 0);
  assert.equal(s.page.find('textarea')[0].props.value, '願いの言葉');
  assert.equal(s.ui.storage.has(NOAH_WISH_EVE_KEY), false);
  assert.equal(s.ui.storage.get(EVE_MAKE_KEY), ticket());
  await s.page.submit(s.page.find('form')[0]);
  assert.deepEqual(s.chats()[0].body.messages, [{ role: 'user', content: '願いの言葉' }]);
  assert.equal(s.chats()[0].body.confirm, false);
  await s.page.click('この設計で自分用Agentを作る');
  assert.equal('oneTap' in s.builds()[0].body, false);
  assert.equal(s.starts().length, 0);
});

void test('Eve が質問を返したら止まり、本人が答えたら、続きから自動で進む', async () => {
  const s = setup({ chat: [{ body: { ownerScope: scope, reply: 'どの請求書ですか？', plan: null, candidates: [] } }, { body: { ownerScope: scope, reply: '案です。', plan, candidates: [] } }] });
  await s.page.flush();
  assert.equal(s.state(), 'ask'); assert.equal(s.done(), 1); assert.equal(s.builds().length, 0);
  assert.match(s.page.text(), /どの請求書ですか/);
  await s.page.submit(s.page.find('form')[0]);
  assert.equal(s.chats().length, 1, '空の答えは送らない');
  await s.page.change(s.page.find('textarea').at(-1), '届いた分の全部');
  await s.page.submit(s.page.find('form')[0]);
  assert.equal(s.chats().length, 2); assert.equal(s.builds().length, 1);
  assert.equal(s.ui.visits.length, 1);
});

void test('受入 4: 試験に通らない時は「まだ使えません」と理由を出し、自動の作り直しは 1 回まで。開かない', async () => {
  const s = setup({ trial: ['まとめました'] }); await s.page.flush();
  assert.equal(s.chats().length, 2, '自動の作り直しは 1 回'); assert.equal(s.builds().length, 2);
  assert.notEqual(s.builds()[0].body.id, s.builds()[1].body.id);
  assert.equal(s.state(), 'stopped'); assert.equal(s.done(), 3, '通っていないので「試した」に印を付けない');
  assert.match(s.page.text(), /まだ使えません/); assert.match(s.page.text(), /「期限」が入っていません/);
  assert.deepEqual(s.ui.visits, []);
  await s.page.click('直して作り直す');
  assert.equal(s.chats().length, 3, '本人が押した時は 1 回だけ。続けて自動では直さない');
  assert.deepEqual(s.ui.visits, []);
});

void test('機械で確かめられない合格条件は、合格にしない', async () => {
  const vague = { ...plan, acceptance: '分かりやすい' };
  const s = setup({ chat: [{ body: { ownerScope: scope, reply: '案です。', plan: vague, candidates: [] } }] }); await s.page.flush();
  assert.deepEqual(s.ui.visits, []); assert.equal(s.state(), 'stopped');
  assert.match(s.page.text(), /合格条件を、機械で確かめられませんでした/);
  // 止まった後の、ふつうの相談は、今までどおり自動では作らない。
  const builds = s.builds().length;
  await s.page.change(s.page.find('textarea').at(-1), '短くして');
  await s.page.submit(s.page.find('form')[0]);
  assert.equal(s.state(), undefined); assert.equal(s.builds().length, builds);
});

void test('枠が埋まっている時（429）は、言葉を下書きに残し、自動で送り直さない。押すと続きから進む', async () => {
  const full = { status: 429, body: { error: 'クラウドの利用枠が埋まっています。' } };
  const s = setup({ chat: [full, undefined] }); await s.page.flush();
  await s.page.tick(10 * 60_000);
  assert.equal(s.chats().length, 1); assert.equal(s.state(), 'full'); assert.equal(s.done(), 0);
  assert.equal(s.page.find('textarea').at(-1).props.value, words);
  assert.equal([...s.store.values()].at(-1).draft, words);
  assert.match(s.page.text(), /枠が空いたら押してください/);
  await s.page.click('続きから作る');
  assert.equal(s.chats().length, 2); assert.equal(s.ui.visits.length, 1);
});

void test('作る所・試す所で止まった時は、同じ番号で、止まった段だけをやり直す', async () => {
  const s = setup({ build: [{ status: 429, body: { error: EVE_ONE_TAP_FULL } }, undefined], trial: [{ status: 429, body: { error: 'クラウドの利用枠が埋まっています。' } }, '期限: 1月10日'] });
  await s.page.flush();
  assert.equal(s.state(), 'full'); assert.equal(s.done(), 2);
  assert.ok(s.page.text().includes(EVE_ONE_TAP_FULL));
  await s.page.click('続きから作る');
  assert.equal(s.builds().length, 2); assert.equal(s.builds()[0].body.id, s.builds()[1].body.id);
  assert.equal(s.state(), 'full'); assert.equal(s.done(), 3);
  await s.page.click('もう一度試す');
  assert.equal(s.chats().length, 1); assert.equal(s.builds().length, 2); assert.equal(s.starts().length, 2);
  assert.equal(s.ui.visits.length, 1);
});

void test('クラウドが準備中の時も、札の言葉は欄に残る', async () => {
  const s = setup({ available: false }); await s.page.flush();
  assert.equal(s.page.find('textarea').at(-1).props.value, words);
  assert.equal(s.chats().length, 0);
});

void test('受入 2: 拡張から開いた時は、設定の拡張にだけ番号で聞き、打つ・貼る 0 回で進む。設定が無い時は聞かない', async () => {
  const search = '?step=create&lang=ja&make=1&makeTicket=' + TOKEN, asked = [];
  // 画面の台の globalThis は、部品の中の物。拡張の口は、そこへ入れられないので、聞く関数の側（tests/noah-in-place-make.test.mjs）と、画面が受けた言葉で進む事を分けて確かめる。
  const make = await import('../lib/noah-in-place-make.ts');
  const run = async (extensionId, answer) => {
    const store = new Map();
    const calls = [];
    const ui = screen({ now, search, modules: { '@/lib/noah-engineering-eve': guidance, '@/lib/owner-intent': intent, '@/lib/eve-chat': chatProtocol,
      '@/components/eve-one-tap': { useEveOneTap: () => ({ open: true, extensionId }) },
      '@/lib/noah-in-place-make': { ...make, noahInPlaceMakeAsk: (_runtime, id, token) => make.noahInPlaceMakeAsk({ sendMessage: (to, message, reply) => { asked.push([to, message]); reply(answer); } }, id, token) },
      '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async () => [], get: async () => null, save: async value => { const row = { ...value, revision: value.revision + 1 }; store.set(value.id, row); return row; } }) },
    }, fetch(request) {
      calls.push(request);
      if (request.method === 'GET') return { body: { ownerScope: scope, available: true } };
      if (request.url === '/api/noah/eve-chat') return { body: { ownerScope: scope, reply: 'どの請求書ですか？', plan: null, candidates: [] } };
      throw Error(request.url);
    } });
    const page = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
    await page.flush();
    return { page, posts: calls.filter(c => c.method === 'POST') };
  };
  const good = await run(EXTENSION, { words });
  assert.deepEqual(JSON.parse(JSON.stringify(asked)), [[EXTENSION, { type: 'noah-make-take', token: TOKEN }]]);
  assert.equal(good.posts.length, 1); assert.ok(good.posts[0].body.messages[0].content.startsWith(words));
  asked.length = 0;
  const none = await run(null, { words });
  assert.equal(asked.length, 0); assert.equal(none.posts.length, 0);
  const used = await run(EXTENSION, null);
  assert.equal(used.posts.length, 0); assert.match(used.page.text(), /拡張から言葉を受け取れませんでした/);
});

void test('足した文は、5 つの言葉に訳がある', () => {
  const needs = [{ kind: 'include', word: 'x' }, ...['maxChars', 'minChars', 'maxLines', 'minLines'].map(kind => ({ kind, count: 1 }))].map(need => eveOneTapNeedText(need)[0]);
  for (const text of [...EVE_ONE_TAP_STEPS, ...needs, EVE_ONE_TAP_BUSY, EVE_ONE_TAP_FULL, 'この Agent を作る', 'この言葉を Eve のクラウドへ送って作ります。', 'まだ使えません', '直して作り直す', '続きから作る', 'もう一度試す']) assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
  assert.equal(eveOneTapSample('メモだけ'), null);
  assert.equal(eveOneTapSample('Notes. Example: Ann owns it'), 'Ann owns it');
});
