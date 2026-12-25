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
import { EVE_ONE_TAP_BUSY, EVE_ONE_TAP_CROWDED, EVE_ONE_TAP_FULL, EVE_ONE_TAP_SAME } from '../lib/eve-one-tap-quota.ts';
import { PERSONAL_AGENT_FULL } from '../lib/noah-personal-agents.ts';
import { EVE_ONE_TAP_STEPS, eveOneTapNeedText, eveOneTapSample } from '../lib/eve-one-tap.ts';

const scope = await intent.ownerScopeFor('eve-one-tap');
const TOKEN = '11111111-1111-4111-8111-111111111111', EXTENSION = 'a'.repeat(32), words = '請求書の期限を一覧にしたい', now = Date.UTC(2026, 11, 25);
const plan = { name: '期限一覧', summary: '請求書の期限をまとめる', input: '請求書の文。例：A社 1月10日、B社 1月20日', outcome: '期限の一覧', acceptance: '「期限」を含む。10行以内', steps: [{ agentId: null, role: '整理', output: '一覧' }] };
const ticket = (over = {}) => JSON.stringify({ token: TOKEN, words, expiresAt: now + EVE_MAKE_TTL_MS, ...over });

function setup({ open = true, extensionId = null, search = '?step=create&lang=ja&make=1', session = { [EVE_MAKE_KEY]: ticket() }, chat = [], build = [], trial = ['期限: 1月10日'], saved = [], locale, available = true, down = {}, hold = {}, confirmEvery = false, device } = {}) {
  const store = new Map(saved.map(c => [c.id, c])), jobs = new Map();
  const next = (list) => (list.length > 1 ? list.shift() : list[0]);
  const ui = screen({ now, search, storage: session, locale, hostname: device ? 'localhost' : undefined, modules: { '@/lib/noah-engineering-eve': guidance, '@/lib/owner-intent': intent, '@/lib/eve-chat': chatProtocol,
    '@/components/eve-one-tap': { useEveOneTap: () => ({ open, extensionId: open ? extensionId : null }) },
    '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async owner => [...store.values()].filter(c => c.owner === owner), get: async (_owner, id) => store.get(id) ?? null, save: async value => { const row = { ...value, revision: value.revision + 1 }; store.set(value.id, structuredClone(row)); return row; } }) },
  }, fetch({ method, url, body }) {
    const local = device?.({ method, url, body });
    if (local) return local;
    if (url.startsWith('/api/noah/eve-chat')) {
      if (method === 'GET') return down.on ? { status: 503, body: {} } : { body: { ownerScope: scope, available } };
      if (confirmEvery && !body.confirm) return { status: 409, body: { confirmationRequired: true } };
      return next(chat) ?? { body: { ownerScope: scope, reply: '案です。', plan, candidates: [] } };
    }
    if (body?.trialJobId) return { body: { ownerScope: scope, agent: { id: body.id } } };
    if (url === '/api/noah/personal-agents') return next(build) ?? { body: { ownerScope: scope, agent: { id: body.id } } };
    if (url.startsWith('/api/noah/cloud-agents')) {
      if (body?.action === 'connect') return { body: { ownerScope: scope, connection: { id: 'connection', state: 'connected' } } };
      if (body?.action === 'start') {
        const result = next(trial);
        if (typeof result !== 'string') return result;
        jobs.set(body.jobId, result);
        if (hold.on) return { body: { ownerScope: scope, job: { id: body.jobId, state: 'running' } } };
        return { body: { ownerScope: scope, job: { id: body.jobId, state: 'returned', result: { text: result } } } };
      }
    }
    if (method === 'GET' && url.startsWith('/api/noah/cloud-agents')) {
      const id = [...jobs.keys()].at(-1);
      return { body: { ownerScope: scope, job: hold.on ? { id, state: 'running' } : { id, state: 'returned', result: { text: jobs.get(id) } } } };
    }
    throw Error('想定しない通信 ' + method + ' ' + url);
  } });
  const page = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
  const posts = (path) => ui.calls.filter(c => c.method === 'POST' && c.url === path);
  return { ui, page, store, chats: () => posts('/api/noah/eve-chat'), builds: () => posts('/api/noah/personal-agents').filter(c => !c.body.trialJobId), marks: () => posts('/api/noah/personal-agents').filter(c => c.body.trialJobId), starts: () => posts('/api/noah/cloud-agents').filter(c => c.body.action === 'start'),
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
  assert.deepEqual(s.marks().map(c => [c.body.id, c.body.trialJobId]), [[built.id, s.starts()[0].body.jobId]], '通った結果の番号で、印を付ける');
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
  // W-eve-search-to-build-10: Eve が聞く事が残っている間は、「聞く」に印を付けない（前の数え方では「言葉を送った」の 1）。
  assert.equal(s.state(), 'ask'); assert.equal(s.done(), 0); assert.equal(s.builds().length, 0);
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
  // W-eve-search-to-build-10: 設計が届いたので「聞く・確かめ方・部品」の 3 つに印が付く（前の数え方では「言葉を送った・設計した」の 2）。
  assert.equal(s.state(), 'full'); assert.equal(s.done(), 3);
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
  const needs = [{ kind: 'refused' }, { kind: 'include', word: 'x' }, ...['maxChars', 'minChars', 'maxLines', 'minLines'].map(kind => ({ kind, count: 1 }))].map(need => eveOneTapNeedText(need)[0]);
  for (const text of [...EVE_ONE_TAP_STEPS, ...needs, EVE_ONE_TAP_BUSY, EVE_ONE_TAP_SAME, EVE_ONE_TAP_FULL, EVE_ONE_TAP_CROWDED, PERSONAL_AGENT_FULL, '出力を直してください。合格条件は変えません。', '合格条件の中身は変えずに、機械で確かめられる形で書いてください。', '言葉を受け取れませんでした。ここに書いてください。', '毎回の確認を選んでいるので、送る前に止めました。下で確かめてください。', '試した結果を確かめられませんでした。もう一度試してください。', 'まだ使えません（試験に通っていません）', '試しに使う', '短い断りの文は、今は機械で見分けられないので、通りません。', 'この Agent を作る', 'この言葉を Eve のクラウドへ送って作ります。', 'まだ使えません', '直して作り直す', '続きから作る', 'もう一度試す']) assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
  assert.equal(eveOneTapSample('メモだけ'), null);
  assert.equal(eveOneTapSample('Notes. Example: Ann owns it'), 'Ann owns it');
});

const jsonFile = (value) => { const json = JSON.stringify(value); return { size: json.length, text: async () => json }; };
void test('試している間に別の設計を読み込む事はできず、読み込めても、別の会話の中身は送られない（見直しの A）', async () => {
  const hold = { on: true }, s = setup({ trial: ['まとめました'], hold }); await s.page.flush();
  assert.equal(s.state(), 'running'); assert.equal(s.done(), 3);
  const open = s.page.find('button').find(n => n.props['aria-controls'] === 'eve-design-import');
  const file = s.page.find('input').find(n => n.props.accept === '.json,application/json');
  assert.equal(open.props.disabled, true); assert.equal(file.props.disabled, true);
  // 押せない所を、無理に動かしても、会話は替わらない。
  const other = { ...plan, name: '別の秘密の設計', acceptance: '「x」を含む' };
  file.props.onChange({ currentTarget: { files: [jsonFile({ messages: [{ role: 'assistant', plan: other }] })], value: '' } });
  await s.page.flush();
  hold.on = false; await s.page.tick(2000);
  assert.equal(s.store.size, 1);
  assert.doesNotMatch(JSON.stringify(s.ui.calls), /別の秘密の設計/u);
});
void test('試している間に会話が替わったら、送らず・作らず・飛ばない', async () => {
  for (const result of ['まとめました', '期限: 1月10日']) {
    const hold = { on: true }, other = { ...local.newEveChat(scope), id: '33333333-3333-4333-8333-333333333333', updatedAt: 1, title: '別の秘密', messages: [{ id: 'm', role: 'user', content: '別の秘密の中身' }] };
    const s = setup({ trial: [result], hold, saved: [other] }); await s.page.flush();
    const [select] = s.page.find('select').filter(n => s.page.nodes(n.props.children).some(o => o.props.value === other.id));
    assert.equal(select.props.disabled, true);
    select.props.onChange({ target: { value: other.id } }); await s.page.flush();
    hold.on = false; await s.page.tick(3000);
    assert.equal(s.state(), undefined); assert.equal(s.chats().length, 1); assert.equal(s.builds().length, 1); assert.equal(s.marks().length, 0);
    assert.deepEqual(s.ui.visits, []);
    assert.doesNotMatch(JSON.stringify(s.ui.calls), /別の秘密/u);
  }
});
void test('待つ間に本人が書いた下書きは、作り直しでも、枠が埋まった時でも消えない（見直しの B）', async () => {
  const design = { body: { ownerScope: scope, reply: '案です。', plan, candidates: [] } };
  for (const chat of [[design], [design, { status: 429, body: { error: '枠' } }]]) {
    const hold = { on: true }, s = setup({ trial: ['まとめました'], hold, chat: [...chat] }); await s.page.flush();
    const mine = '待っている間に書いた大事な文';
    await s.page.change(s.page.find('textarea').at(-1), mine);
    hold.on = false; await s.page.tick(2000);
    assert.equal(s.chats().length, 2);
    assert.equal(s.page.find('textarea').at(-1).props.value, mine);
  }
});
void test('作り直しで Eve が合格条件をゆるめても、前の条件が残る（見直しの C）', async () => {
  for (const acceptance of ['10行以内', '「まとめ」を含む', '1文字以上', '何でもよい', '「ません」を含む。20行以内']) {
    for (const refusal of ['申し訳ありませんが、作れません。', 'まとめません']) {
      const s = setup({ trial: [refusal], chat: [{ body: { ownerScope: scope, reply: '案', plan, candidates: [] } }, { body: { ownerScope: scope, reply: '案', plan: { ...plan, acceptance }, candidates: [] } }] });
      await s.page.flush();
      assert.deepEqual(s.ui.visits, [], acceptance); assert.equal(s.state(), 'stopped'); assert.equal(s.marks().length, 0);
      assert.match(s.chats()[1].body.messages.at(-1).content, /合格条件は変えません/u);
    }
  }
});
void test('押して来たのに札が無い時は、理由を出す。ふつうに開いた時は出さない（見直しの D）', async () => {
  const s = setup({ session: {} }); await s.page.flush();
  assert.match(s.page.text(), /言葉を受け取れませんでした/u);
  const plain = setup({ session: {}, search: '?step=create' }); await plain.page.flush();
  assert.doesNotMatch(plain.page.text(), /言葉を受け取れませんでした/u);
});
void test('開いた時に通信が落ちても、読み直した後に言葉が残る。自動では送らない（見直しの E）', async () => {
  const down = { on: true }, long = 'あ'.repeat(900), s = setup({ down, session: { [EVE_MAKE_KEY]: ticket({ words: long }) } }); await s.page.flush();
  assert.equal(s.page.find('textarea').at(-1).props.value, long);
  assert.equal(s.ui.storage.has(EVE_MAKE_KEY), false);
  down.on = false;
  const again = s.ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true }); await again.flush();
  assert.equal(again.find('textarea').at(-1).props.value, long);
  assert.equal(s.chats().length, 0); assert.equal(s.ui.storage.size, 0);
});
void test('毎回の確認を選んだ人: 承諾は押した 1 回だけ。作り直しは、送る前に確かめる', async () => {
  const s = setup({ confirmEvery: true, trial: ['まとめました', '期限: 1月10日'] }); await s.page.flush();
  assert.deepEqual(s.chats().map(c => c.body.confirm), [true, false]);
  assert.equal(s.state(), 'confirm'); assert.equal(s.builds().length, 1);
  await s.page.click('確認して送信');
  assert.deepEqual(s.chats().map(c => c.body.confirm), [true, false, true]);
  assert.equal(s.builds().length, 2); assert.equal(s.ui.visits.length, 1);
  const no = setup({ confirmEvery: true, trial: ['まとめました'] }); await no.page.flush();
  await no.page.click('編集に戻る');
  assert.equal(no.chats().length, 2); assert.equal(no.state(), undefined);
  assert.doesNotMatch(no.page.find('textarea').at(-1).props.value, /設計案の書き方/u);
});

void test('質問に答える間に、この Mac のモデルを選んでも、合格の印まで進む', async () => {
  const { noahModel } = await import('../lib/noah-model-catalog.mjs');
  const model = noahModel('qwen3:4b'), local = [];
  const s = setup({ chat: [{ body: { ownerScope: scope, reply: 'どの請求書ですか？', plan: null, candidates: [] } }, { body: { ownerScope: scope, reply: '案です。', plan, candidates: [] } }],
    device({ method, url, body }) {
      if (url.startsWith('/__noah/models/build-agent')) { local.push(body); return { body: { ownerScope: scope, build: { source: 'device', model: model.id, digest: model.digest, instructions: '期限を並べる。' } } }; }
      if (url.startsWith('/__noah/models')) return { body: { ownerScope: scope, models: [{ id: model.id, digest: model.digest, bytes: 10, license: 'x', sourceAvailable: true, prepared: true, state: 'ready' }] } };
      if (method === 'GET' && url.startsWith('/api/noah/personal-agents?')) return { status: 404, body: {} };
    } });
  await s.page.flush();
  assert.equal(s.state(), 'ask');
  await s.page.click('Qwen 3 4B');
  await s.page.change(s.page.find('textarea').at(-1), '全部');
  await s.page.submit(s.page.find('form')[0]);
  assert.equal(local.length, 1, '端末で作るのは 1 回');
  assert.equal(s.builds()[0].body.buildModel, model.id);
  assert.equal(s.marks()[0].body.id, s.builds()[0].body.id); assert.equal('buildModel' in s.marks()[0].body, false);
  assert.equal(s.ui.visits.length, 1);
});
void test('止まった後に実行モデルを替えても、試した Agent に印が付く', async () => {
  const s = setup({ trial: [{ status: 429, body: { error: '枠' } }, '期限: 1月10日'] }); await s.page.flush();
  assert.equal(s.done(), 3);
  await s.page.click('試してみる');
  const select = s.page.find('select').find(node => s.page.text(node).includes('標準（試運転は20B）'));
  await s.page.change(select, '@cf/openai/gpt-oss-120b');
  await s.page.click('もう一度試す');
  assert.equal(s.marks()[0].body.id, s.builds()[0].body.id);
  assert.deepEqual(s.ui.visits, ['/noah/engineering?personal=' + s.builds()[0].body.id]);
});
