// 待つ時間の上限と、離れた時の動き（W-eve-search-to-build-9。設定 EVE_MAKE_ONE_TAP）。
// 記録 docs/precedents/rulings/eve-search-to-build.md の 8 章の 9・10 を、Eve の画面の側で確かめる。
// 「画面を閉じて開き直す」は、新しい画面（新しいタブ）を作って表す。端末の保存先（会話と控え）と、サーバーの側の物は、同じ物を使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as local from '../lib/eve-chat-local.ts';
import * as guidance from '../lib/noah-engineering-eve.ts';
import * as intent from '../lib/owner-intent.ts';
import { EVE_MAKE_KEY, EVE_MAKE_TTL_MS } from '../lib/eve-make-handoff.ts';
import { EVE_MAKE_BACK_NOTE, EVE_MAKE_BEAT_FRESH_MS, EVE_MAKE_BEAT_MS, EVE_MAKE_CLOSED_NOTE, EVE_MAKE_CLOSE_MS, EVE_MAKE_LONG_HERE_LOST_NOTE, EVE_MAKE_LONG_HERE_NOTE, EVE_MAKE_LONG_LATER_LOST_NOTE, EVE_MAKE_LONG_LATER_NOTE, EVE_MAKE_LONG_MS, EVE_MAKE_LONG_TOLD_NOTE, EVE_MAKE_RUN_KEY } from '../lib/eve-make-run.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';

const scope = await intent.ownerScopeFor('eve-one-tap-away');
const TOKEN = '11111111-1111-4111-8111-111111111111', words = '請求書の期限を一覧にしたい', start = Date.UTC(2026, 11, 25);
const plan = { name: '期限一覧', summary: '請求書の期限をまとめる', input: '請求書の文。例：A社 1月10日、B社 1月20日', outcome: '期限の一覧', acceptance: '「期限」を含む。10行以内', steps: [{ agentId: null, role: '整理', output: '一覧' }] };

/** 端末（会話の保存先と、控えの置き場）と、サーバーの側（設計の返事・作った Agent・試した回）。画面を開き直しても、同じ物。 */
function world({ open = true, chat = [], build = [], trial = ['期限: 1月10日'], hold = {}, owner = scope, confirmEvery = false, push, realIds = false, locks } = {}) {
  const store = new Map(), jobs = new Map(), agents = new Set(), device = new Map(), calls = [];
  const localStorage = { getItem: key => device.get(key) ?? null, setItem: (key, value) => { device.set(key, String(value)); }, removeItem: key => { device.delete(key); } };
  const next = list => (list.length > 1 ? list.shift() : list[0]);
  let now = start;
  /** 画面を 1 つ開く。ticket=true は、「この Agent を作る」を押して来た時。slow は、設計の返事を、slowFrom 回目から待たせる約束。 */
  function visit({ ticket = false, search = '?step=create&lang=ja', held, slow, slowFrom = 1, modules = {} } = {}) {
    let asked = 0;
    const ui = screen({ now, ...(realIds ? { randomUUID: () => crypto.randomUUID() } : {}), ...(locks ? { navigator: { locks } } : {}), search: ticket ? search + '&make=1' : search, localStorage,
      storage: ticket ? { [EVE_MAKE_KEY]: JSON.stringify({ token: TOKEN, words, expiresAt: now + EVE_MAKE_TTL_MS }) } : {},
      modules: { ...modules, '@/lib/noah-engineering-eve': guidance, '@/lib/owner-intent': intent, '@/lib/eve-chat': chatProtocol,
        '@/components/eve-one-tap': { useEveOneTap: () => ({ open, extensionId: null }) },
        '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async who => [...store.values()].filter(c => c.owner === who).sort((a, b) => b.revision - a.revision), get: async (_who, id) => store.get(id) ?? null, save: async value => { if (realIds && (store.get(value.id)?.revision ?? 0) !== value.revision) throw Error(local.EVE_LOCAL_CONFLICT); const row = { ...value, revision: value.revision + 1 }; store.set(value.id, structuredClone(row)); return row; } }) },
      },
      async fetch({ method, url, body }) {
        calls.push({ method, url, body });
        if (url.startsWith('/api/noah/eve-chat')) {
          if (method === 'GET') { if (held) await held; return { body: { ownerScope: owner, available: !hold.down } }; }
          if (slow && ++asked >= slowFrom) await slow;
          if (confirmEvery && !body.confirm) return { status: 409, body: { confirmationRequired: true } };
          if (hold.full) return { status: 429, body: { error: '枠が埋まっています。' } };
          if (hold.offline) throw TypeError('Failed to fetch');
          if (hold.chat) return { status: 503, body: { error: '返答を受け取れませんでした。' } };
          return next(chat) ?? { body: { ownerScope: owner, reply: '案です。', plan, candidates: [] } };
        }
        if (body?.trialJobId) return { body: { ownerScope: owner, agent: { id: body.id } } };
        if (url.startsWith('/api/noah/personal-agents')) {
          if (method === 'GET') return agents.has(new URL(url, 'https://noah.test').searchParams.get('id')) ? { body: { ownerScope: owner, agent: { id: new URL(url, 'https://noah.test').searchParams.get('id') } } } : { status: 404, body: {} };
          if (hold.build) return { status: 503, body: { error: 'ビルドの結果を受け取れませんでした。設計を開いたまま再試行できます。' } };
          const reply = next(build);
          if (!reply) agents.add(body.id);
          return reply ?? { body: { ownerScope: owner, agent: { id: body.id } } };
        }
        if (url.startsWith('/api/noah/cloud-agents')) {
          if (body?.action === 'connect') return { body: { ownerScope: owner, connection: { id: 'connection', state: 'connected' } } };
          if (body?.action === 'start') { if (hold.start) await hold.start; jobs.set(body.jobId, next(trial)); return { body: { ownerScope: owner, job: { id: body.jobId, state: 'running' } } }; }
          const id = new URL(url, 'https://noah.test').searchParams.get('jobId');
          if (hold.lost) return { status: 404, body: { error: 'not_found' } };
          if (!jobs.has(id)) return { status: 404, body: { error: '依頼が見つかりません。' } };
          return { body: { ownerScope: owner, job: hold.trial ? { id, state: 'running' } : { id, state: 'returned', result: { text: jobs.get(id) } } } };
        }
        if (url === '/api/noah/push' && method === 'GET') return push ?? { status: 503, body: {} };
        throw Error('想定しない通信 ' + method + ' ' + url);
      } });
    const from = calls.length;
    const page = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
    const since = () => calls.slice(from);
    const posts = path => since().filter(c => c.method === 'POST' && c.url === path);
    return { ui, page, since, posts, visits: ui.visits,
      long: () => { const [node] = page.nodes().filter(n => n.props['data-eve-one-tap-long'] !== undefined); return node && page.text(node); },
      chats: () => posts('/api/noah/eve-chat'), builds: () => posts('/api/noah/personal-agents').filter(c => !c.body.trialJobId), marks: () => posts('/api/noah/personal-agents').filter(c => c.body.trialJobId), starts: () => posts('/api/noah/cloud-agents').filter(c => c.body.action === 'start'),
      state: () => page.nodes().find(n => n.props['data-eve-one-tap'])?.props['data-eve-one-tap'],
      /** 画面を閉じる（この画面の時計は、もう進めない）。次の画面は、少し後の時刻で開く。 */
      leave: (ms = 60_000) => { now = ui.time() + ms; } };
  }
  const run = () => { const raw = device.get(EVE_MAKE_RUN_KEY); return raw ? JSON.parse(raw) : null; };
  return { visit, run, device, store, agents, jobs, calls, hold, all: path => calls.filter(c => c.method === 'POST' && c.url === path) };
}

void test('受入 9: 押して来たら、つながるのを待たずに、最初の工程が出る（1 秒以内）', async () => {
  let release; const held = new Promise(resolve => { release = resolve; });
  const w = world(), v = w.visit({ ticket: true, held });
  // まだ、どの通信の返事も来ていない。
  assert.equal(v.state(), 'running'); assert.match(v.page.text(), /Agent を作る進み具合|このまま待つだけです/u);
  assert.equal(v.chats().length, 0);
  release(); await v.page.flush(); await v.page.tick(1500); await v.page.flush();
  assert.equal(v.visits.length, 1, 'そのまま最後まで進む');
});

void test('先に出した進み具合は、始められない時（クラウドが準備中・ふつうに開いた時）には残さない', async () => {
  const down = world({ hold: { down: true } }), v = down.visit({ ticket: true });
  assert.equal(v.state(), 'running');
  await v.page.flush();
  assert.equal(v.state(), undefined); assert.match(v.page.text(), /Eveのクラウドは準備中です。/u);
  assert.equal(v.page.find('textarea').at(-1).props.value, words, '言葉は欄に残る');
  assert.equal(down.run(), null, '始まっていない番の控えは、書かない');
  const plain = world().visit();
  assert.equal(plain.state(), undefined); await plain.page.flush(); assert.equal(plain.state(), undefined);
});

void test('控えには、番号と段だけを書く（言葉・設計の文は書かない）。試験に通ったら、消す', async () => {
  const w = world({ hold: { trial: true } }), v = w.visit({ ticket: true }); await v.page.flush();
  const run = w.run();
  assert.equal(run.owner, scope); assert.equal(run.done, 3); assert.equal(run.state, 'running');
  assert.equal(run.agentId, v.builds()[0].body.id); assert.equal(run.jobId, v.starts()[0].body.jobId);
  assert.equal(run.designId, [...w.store.values()].at(-1).messages.find(m => m.plan).id);
  assert.doesNotMatch(w.device.get(EVE_MAKE_RUN_KEY), /請求書|期限一覧|A社|まとめる/u);
  w.hold.trial = false; await v.page.tick(1500); await v.page.flush();
  assert.equal(v.visits.length, 1); assert.equal(w.run(), null);
});

void test('受入 10: 試す途中で閉じて開き直すと、同じ番号の結果を読んで、できた Agent が開く。Agent は 1 つ、試すのは 1 回', async () => {
  const w = world({ hold: { trial: true } }), first = w.visit({ ticket: true }); await first.page.flush();
  assert.equal(first.state(), 'running'); assert.deepEqual(first.visits, []);
  const { agentId, jobId } = w.run();
  first.leave(); w.hold.trial = false;
  const second = w.visit(); await second.page.flush(); await second.page.tick(1500); await second.page.flush();
  assert.deepEqual(second.visits, ['/noah/engineering?personal=' + agentId], '開き直すと、できた Agent が開く');
  assert.equal(second.chats().length, 0, '言葉を送り直さない'); assert.equal(second.builds().length, 0, '作り直さない'); assert.equal(second.starts().length, 0, '試し直さない');
  assert.deepEqual(second.marks().map(c => [c.body.id, c.body.trialJobId]), [[agentId, jobId]], '同じ番号の結果で、印を付ける');
  assert.equal(w.agents.size, 1); assert.equal(w.jobs.size, 1); assert.equal(w.run(), null);
  // もう一度開いても、何も起きない。
  const third = w.visit(); await third.page.flush();
  assert.equal(third.state(), undefined); assert.equal(third.since().filter(c => c.method === 'POST').length, 0); assert.deepEqual(third.visits, []);
});

void test('開き直して読んだ結果が落ちていた時は、開いただけでは作り直しを送らない。押す所を 1 つ出す', async () => {
  const w = world({ hold: { trial: true }, trial: ['まとめました'] }), first = w.visit({ ticket: true }); await first.page.flush();
  first.leave(); w.hold.trial = false;
  const second = w.visit(); await second.page.flush(); await second.page.tick(1500); await second.page.flush();
  assert.equal(second.state(), 'stopped'); assert.deepEqual(second.visits, []);
  assert.equal(second.chats().length, 0); assert.equal(second.marks().length, 0);
  assert.match(second.page.text(), /まだ使えません/u); assert.match(second.page.text(), /「期限」が入っていません/u);
  await second.page.click('直して作り直す'); await second.page.flush();
  assert.equal(second.chats().length, 1, '押した時だけ、作り直しを頼む');
  assert.match(second.chats()[0].body.messages.at(-1).content, /合格条件は変えません/u);
});

void test('受入 10: 作る途中で閉じて開き直すと、止まった段が出る。開いただけでは送らず、押すと同じ番号で続きから進む', async () => {
  const w = world({ hold: { build: true } }), first = w.visit({ ticket: true }); await first.page.flush();
  assert.equal(first.state(), 'stopped');
  // 作っている最中に閉じた時と同じ控え（設計はある・Agent はまだ無い・動いている途中）を置く。
  const saved = w.run(); assert.equal(saved.done, 2); assert.ok(saved.designId); assert.equal(saved.agentId, undefined);
  w.device.set(EVE_MAKE_RUN_KEY, JSON.stringify({ ...saved, state: 'running', next: undefined }));
  first.leave(); w.hold.build = false;
  const second = w.visit(); await second.page.flush();
  assert.equal(second.state(), 'stopped'); assert.ok(second.page.text().includes(EVE_MAKE_BACK_NOTE));
  assert.equal(second.since().filter(c => c.method === 'POST').length, 0, '開いただけでは、何も送らない');
  await second.page.click('続きから作る'); await second.page.flush(); await second.page.tick(1500); await second.page.flush();
  assert.equal(second.chats().length, 0, '設計は、やり直さない');
  assert.deepEqual(second.builds().map(c => c.body.id), [saved.designId], '設計の番号から決まる、同じ番号で作る');
  assert.equal(w.agents.size, 1); assert.equal(second.visits.length, 1);
});

void test('設計が届く前に閉じて開き直すと、言葉を送る所から。開いただけでは送らない。毎回の確認を選んだ人には、送る前に確かめる', async () => {
  for (const confirmEvery of [false, true]) {
    const w = world({ hold: { chat: true }, confirmEvery }), first = w.visit({ ticket: true }); await first.page.flush();
    if (!confirmEvery) assert.equal(first.state(), 'stopped');
    const saved = w.run();
    w.device.set(EVE_MAKE_RUN_KEY, JSON.stringify({ ...saved, done: 0, state: 'running', next: undefined }));
    first.leave(); w.hold.chat = false;
    const second = w.visit(); await second.page.flush();
    assert.equal(second.state(), 'stopped'); assert.equal(second.chats().length, 0, '開いただけでは、言葉を送らない');
    await second.page.click('続きから作る'); await second.page.flush();
    if (confirmEvery) {
      assert.equal(second.state(), 'confirm'); assert.equal(second.chats().at(-1).body.confirm, false, '押した 1 回の承諾は、もう使ってある');
      continue;
    }
    await second.page.tick(1500); await second.page.flush();
    assert.equal(second.chats().length, 1); assert.ok(second.chats()[0].body.messages.at(-1).content.startsWith(words));
    assert.equal(w.agents.size, 1); assert.equal(second.visits.length, 1);
  }
});

void test('24 時間（候補）たってもできない番は、「できませんでした」と理由を出して閉じる。何も送らない', async () => {
  const w = world({ hold: { trial: true } }), first = w.visit({ ticket: true }); await first.page.flush();
  first.leave(EVE_MAKE_CLOSE_MS + 1000); w.hold.trial = false;
  const second = w.visit(); await second.page.flush(); await second.page.tick(1500); await second.page.flush();
  assert.equal(second.state(), 'stopped'); assert.ok(second.page.text().includes(EVE_MAKE_CLOSED_NOTE));
  assert.equal(second.since().filter(c => c.method === 'POST').length, 0); assert.deepEqual(second.visits, []);
  assert.equal(second.page.find('button', '続きから作る').length + second.page.find('button', 'もう一度試す').length + second.page.find('button', '直して作り直す').length, 0, '閉じた番に、押す所は無い');
  assert.equal(w.run(), null, '番を閉じる');
  const third = w.visit(); await third.page.flush();
  assert.equal(third.state(), undefined, '閉じた番は、もう出ない');
});

void test('開いたままで 24 時間を過ぎた番は、押した時に閉じる', async () => {
  const w = world({ build: [{ status: 429, body: { error: '今日、自動で作れる数に達しました。日本時間の 9 時を過ぎたら、また作れます。' } }] }), v = w.visit({ ticket: true }); await v.page.flush();
  assert.equal(v.state(), 'full');
  await v.page.tick(EVE_MAKE_CLOSE_MS + 1000);
  const builds = v.builds().length;
  await v.page.click('続きから作る'); await v.page.flush();
  assert.equal(v.builds().length, builds); assert.ok(v.page.text().includes(EVE_MAKE_CLOSED_NOTE)); assert.equal(w.run(), null);
});

void test('ほかの人の控え・ほかの会話の控え・形の違う控えでは、続きを出さない。設定が閉じている時は、控えを読まない・書かない', async () => {
  const seed = world({ hold: { trial: true } }), first = seed.visit({ ticket: true }); await first.page.flush();
  const saved = seed.device.get(EVE_MAKE_RUN_KEY);
  for (const [name, raw] of [['ほかの人', JSON.stringify({ ...JSON.parse(saved), owner: 'someone-else' })], ['ほかの会話', JSON.stringify({ ...JSON.parse(saved), chat: '99999999-9999-4999-8999-999999999999' })], ['形が違う', '{"v":1}']]) {
    const w = world(); for (const [key, value] of seed.store) w.store.set(key, structuredClone(value));
    w.device.set(EVE_MAKE_RUN_KEY, raw);
    const v = w.visit(); await v.page.flush(); await v.page.tick(1500);
    assert.equal(v.state(), undefined, name); assert.equal(v.since().filter(c => c.method === 'POST').length, 0, name);
  }
  // 設定が閉じている時。
  const closed = world({ open: false }); for (const [key, value] of seed.store) closed.store.set(key, structuredClone(value));
  closed.device.set(EVE_MAKE_RUN_KEY, saved);
  let reads = 0; const get = closed.device.get.bind(closed.device); closed.device.get = key => { if (key === EVE_MAKE_RUN_KEY) reads += 1; return get(key); };
  const v = closed.visit(); await v.page.flush(); await v.page.tick(1500);
  assert.equal(v.state(), undefined); assert.equal(v.since().filter(c => c.method === 'POST').length, 0);
  assert.equal(reads, 0, '閉じている時は、控えを読まない'); assert.equal(closed.device.get(EVE_MAKE_RUN_KEY), saved, '控えを書き換えない');
});

void test('本人が別の相談へ移った時（番をやめた時）は、控えを消す', async () => {
  const w = world({ trial: ['まとめました'] }), v = w.visit({ ticket: true }); await v.page.flush();
  for (let n = 0; n < 2; n++) { await v.page.tick(1500); await v.page.flush(); }
  assert.equal(v.state(), 'stopped'); assert.ok(w.run());
  await v.page.click('新しい相談'); await v.page.flush();
  assert.equal(v.state(), undefined); assert.equal(w.run(), null);
});

/** 知らせの設定の口の返事。 */
const pushed = (state, over = {}) => ({ body: { ownerScope: scope, enabled: true, publicKey: 'k', devices: [{ id: 'd1', revision: 1, state }], ...over } });
/** 進み具合の部品だけを開く。 */
const progress = (props, push) => {
  const ui = screen({ now: start, fetch: () => { if (!push) throw Error('通信できない'); return push; } });
  const page = ui.mount('components/eve-one-tap-progress.tsx', { refusal: null, disabled: false, onNext() {}, owner: scope, ...props });
  return { ui, page, long: () => { const [node] = page.nodes().filter(n => n.props['data-eve-one-tap-long'] !== undefined); return node && page.text(node); } };
};

void test('受入 9: 10 分（候補）を超えて作っている時は、文が出る。クラウドが試す回を受け付ける前は、「閉じると止まる」と言う', async () => {
  for (const view of [{ done: 0 }, { done: 1 }, { done: 2 }, { done: 3 }]) {
    const fresh = progress({ view: { state: 'running', remakes: 0, ...view }, since: start }, pushed('enabled'));
    assert.equal(fresh.long(), undefined);
    await fresh.page.tick(EVE_MAKE_LONG_MS - 1000); assert.equal(fresh.long(), undefined);
    await fresh.page.tick(1000); assert.equal(fresh.long(), EVE_MAKE_LONG_HERE_NOTE, String(view.done));
    assert.deepEqual(fresh.ui.calls, [], '知らせの有無は、要る時だけ読む');
  }
  assert.doesNotMatch(EVE_MAKE_LONG_HERE_NOTE, /大丈夫|知らせ/u);
  // 止まっている時・本人の答えを待つ時・通った後・押した時刻が無い時は、出さない。
  for (const props of [{ view: { done: 3, state: 'stopped', remakes: 0, next: 'trial' }, since: start - EVE_MAKE_LONG_MS * 2 }, { view: { done: 1, state: 'ask', remakes: 0 }, since: start - EVE_MAKE_LONG_MS * 2 },
    { view: { done: 4, state: 'running', remakes: 0 }, since: start - EVE_MAKE_LONG_MS * 2 }, { view: { done: 0, state: 'running', remakes: 0 } }]) {
    const other = progress(props); await other.page.tick(EVE_MAKE_LONG_MS * 2);
    assert.equal(other.long(), undefined, JSON.stringify(props.view));
  }
});

void test('受入 9: クラウドが試す回を受け付けた後は「閉じても大丈夫です」。「知らせます」と言うのは、本人の知らせが開いている時だけ', async () => {
  const view = { done: 3, state: 'running', remakes: 0, cloud: true }, since = start - EVE_MAKE_LONG_MS - 1;
  const on = progress({ view, since }, pushed('enabled')); await on.page.tick(0);
  assert.equal(on.long(), EVE_MAKE_LONG_TOLD_NOTE);
  assert.deepEqual(on.ui.calls.map(c => [c.method, c.url]), [['GET', '/api/noah/push']]);
  for (const [name, push] of [['知らせを切った', pushed('disabled')], ['登録が無い', pushed('enabled', { devices: [] })], ['知らせの仕組みが閉じている', pushed('enabled', { enabled: false })],
    ['違う本人', pushed('enabled', { ownerScope: 'someone-else' })], ['口が落ちた', { status: 503, body: {} }], ['形が違う', { body: { ownerScope: scope, enabled: true, devices: 'x' } }], ['通信できない', undefined]]) {
    const off = progress({ view, since }, push); await off.page.tick(0);
    assert.equal(off.long(), EVE_MAKE_LONG_LATER_NOTE, name);
  }
  assert.match(EVE_MAKE_LONG_TOLD_NOTE, /知らせます/u); assert.doesNotMatch(EVE_MAKE_LONG_LATER_NOTE, /知らせ/u);
});

void test('Eve の質問への答えを待った時間は、数えない。答えた後の、続かない段で「閉じても大丈夫です」と言わない', async () => {
  let release; const slow = new Promise(resolve => { release = resolve; });
  const w = world({ chat: [{ body: { ownerScope: scope, reply: 'どの請求書ですか？', plan: null, candidates: [] } }, undefined] });
  const v = w.visit({ ticket: true, slow, slowFrom: 2 }); await v.page.flush();
  assert.equal(v.state(), 'ask');
  await v.page.tick(11 * 60_000); assert.equal(v.long(), undefined);
  v.page.find('textarea').at(-1).props.onChange({ target: { value: '全部です' }, currentTarget: { value: '全部です' } }); v.page.render();
  v.page.find('form')[0].props.onSubmit({ preventDefault() {}, currentTarget: { values: {} } }); await settle(v.page);
  assert.equal(v.state(), 'running'); assert.equal(v.long(), undefined, '答えた直後に、10 分を超えた事にしない');
  assert.equal(w.run().waited, 11 * 60_000); assert.equal(w.run().waitAt, undefined);
  assert.ok(!v.page.text().includes('閉じても大丈夫')); assert.equal(w.jobs.size, 0);
  release(); await v.page.flush(); await v.page.tick(1500); await v.page.flush();
  assert.equal(v.visits.length, 1); assert.equal(w.agents.size, 1);
});

void test('試す回が長くかかる時は、Eve の画面でも、本人の知らせの有無に合った文が出る。閉じて開くと、結果が出る', async () => {
  for (const [push, note] of [[pushed('enabled'), EVE_MAKE_LONG_TOLD_NOTE], [undefined, EVE_MAKE_LONG_LATER_NOTE]]) {
    const w = world({ hold: { trial: true }, push }), first = w.visit({ ticket: true }); await first.page.flush();
    // 試し始めて、画面を閉じる。クラウドは続いている。
    await first.page.tick(1500); first.leave(EVE_MAKE_LONG_MS);
    const second = w.visit(); await second.page.flush(); await second.page.tick(0); await second.page.flush();
    assert.equal(second.state(), 'running'); assert.equal(second.long(), note);
    second.leave(); w.hold.trial = false;
    const third = w.visit(); await third.page.flush(); await third.page.tick(1500); await third.page.flush();
    assert.equal(third.visits.length, 1, '次に開くと、結果が出る'); assert.equal(w.agents.size, 1); assert.equal(w.jobs.size, 1);
  }
});

/** 会話ごとの鍵（Web Locks）の作り物。同じ端末の画面が、同じ物を使う。close は、画面を閉じた時（持っていた鍵が開く）。 */
function deviceLocks() {
  const held = new Map();
  return { held, query: async () => ({ held: [...held.keys()].map(name => ({ name })), pending: [] }),
    request: async (name, _options, work) => { if (held.has(name)) return work(null); held.set(name, true); try { return await work({ name }); } finally { held.delete(name); } } };
}
/** 返事を待つ通信がある間も、画面を進める（flush は、通信が終わるまで待つため）。 */
const settle = async page => { for (let n = 0; n < 40; n++) { await new Promise(resolve => { setTimeout(resolve, 1); }); page.render(); } };

void test('受入 10: 同じ会話を 2 つのタブで開いても、Agent は 1 つ。作っている間は「続きから作る」を出さない（生きている時刻・鍵のどちらでも）', async () => {
  for (const withLocks of [false, true]) {
    let release; const slow = new Promise(resolve => { release = resolve; });
    const w = world({ realIds: true, locks: withLocks ? deviceLocks() : undefined }), a = w.visit({ ticket: true, slow }); await settle(a.page);
    assert.equal(a.state(), 'running');
    const b = w.visit(); await b.page.flush();
    assert.equal(b.state(), 'other', String(withLocks)); assert.match(b.page.text(), /ほかの画面で作っています/u);
    assert.ok(!b.page.text().includes(EVE_MAKE_BACK_NOTE)); assert.equal(b.page.find('button', '続きから作る').length, 0);
    // 2 つ目のタブでは、送れない・別の相談へも移れない（会話を書き換えると、1 つ目が止まる）。
    assert.equal(b.page.find('button', '新しい相談')[0].props.disabled, true);
    release(); await a.page.flush(); await a.page.tick(1500); await a.page.flush();
    assert.equal(a.visits.length, 1); assert.equal(w.agents.size, 1); assert.equal(w.all('/api/noah/eve-chat').length, 1); assert.equal(w.jobs.size, 1);
    await b.page.tick(EVE_MAKE_BEAT_MS); await b.page.flush();
    assert.equal(b.state(), 'ended'); assert.match(b.page.text(), /ほかの画面で、この番は終わりました/u);
    assert.equal(b.ui.calls.filter(c => c.method === 'POST').length, 0, '2 つ目のタブは、何も送らない');
    assert.equal(b.page.find('button', '新しい相談')[0].props.disabled, false);
  }
});

void test('2 つ目のタブの入力欄に触って離れても、1 つ目は止まらない。書いた文は欄に残り、番が終わった後は、その欄から離れると保存される', async () => {
  for (const withLocks of [false, true]) {
    let release; const slow = new Promise(resolve => { release = resolve; });
    const w = world({ realIds: true, locks: withLocks ? deviceLocks() : undefined }), a = w.visit({ ticket: true, slow }); await settle(a.page);
    const b = w.visit(); await b.page.flush(); assert.equal(b.state(), 'other');
    const box = () => b.page.find('textarea').at(-1), id = w.run().chat, revision = w.store.get(id).revision;
    box().props.onBlur(); await settle(b.page);
    box().props.onChange({ target: { value: '後で書く文' } }); b.page.render(); box().props.onBlur(); await settle(b.page);
    assert.equal(w.store.get(id).revision, revision, '作っている会話を、2 つ目のタブが書き換えない');
    release(); await a.page.flush(); await a.page.tick(1500); await a.page.flush();
    assert.equal(a.visits.length, 1, String(withLocks)); assert.equal(w.agents.size, 1); assert.equal(w.jobs.size, 1); assert.equal(w.all('/api/noah/eve-chat').length, 1);
    // 1 つ目が先に進んだ後に欄から離れても、2 つ目は保存の誤りにならず、次の相談へ進める。
    box().props.onBlur(); await settle(b.page); await b.page.tick(EVE_MAKE_BEAT_MS); await b.page.flush();
    assert.equal(b.state(), 'ended'); assert.equal(b.page.find('button', '新しい相談')[0].props.disabled, false);
    assert.equal(box().props.value, '後で書く文'); box().props.onBlur(); await settle(b.page);
    assert.equal(w.store.get(id).draft, '後で書く文'); assert.equal(b.page.find('button', '新しい相談')[0].props.disabled, false);
  }
});

void test('2 つ目のタブの「モデルを繋ぐ」と、端末用の試運転の「別の入力で実行する」は、作っている会話を保存しない。1 つ目は最後まで進む', async () => {
  for (const withLocks of [false, true]) for (const stage of ['設計を待つ間', '試す間']) {
    const name = `${stage} ${String(withLocks)}`, trying = stage === '試す間';
    let release; const slow = new Promise(resolve => { release = resolve; });
    const w = world({ realIds: true, hold: trying ? { trial: true } : {}, locks: withLocks ? deviceLocks() : undefined }), a = w.visit({ ticket: true, ...(trying ? {} : { slow }) });
    if (trying) await a.page.flush(); else await settle(a.page);
    let run; const b = w.visit({ modules: { './eve-participant-run': { default: props => { run = props; return null; } } } }); await b.page.flush();
    assert.equal(b.state(), 'other', name);
    const id = w.run().chat, revision = w.store.get(id).revision;
    const connects = b.page.find('button', 'モデルを繋ぐ').filter(node => b.page.text(node).trim().endsWith('モデルを繋ぐ'));
    assert.ok(connects.length >= 1, name);
    for (const node of connects) { assert.equal(node.props.disabled, true, name); node.props.onClick(); await settle(b.page); }
    if (trying) { assert.equal(run.newRunDisabled, true); run.onNewRun(); await settle(b.page); }
    assert.equal(w.store.get(id).revision, revision, name + ': 作っている会話を、2 つ目のタブが書き換えない');
    assert.deepEqual(b.visits, [], name);
    if (trying) w.hold.trial = false; else release();
    await a.page.flush(); await a.page.tick(1500); await a.page.flush();
    assert.equal(a.visits.length, 1, name); assert.equal(w.agents.size, 1); assert.equal(w.jobs.size, 1); assert.equal(w.all('/api/noah/eve-chat').length, 1);
  }
});

void test('作っていた画面が閉じた時は、もう 1 つの画面に、続きが出る。押すと、Agent は 1 つ', async () => {
  const w = world({ realIds: true }), a = w.visit({ ticket: true, slow: new Promise(() => {}) }); await settle(a.page);
  const b = w.visit(); await b.page.flush();
  assert.equal(b.state(), 'other');
  // 1 つ目は、もう「生きている時刻」を書かない。
  await b.page.tick(EVE_MAKE_BEAT_FRESH_MS - EVE_MAKE_BEAT_MS); assert.equal(b.state(), 'other', '新しい間は、まだ待つ');
  await b.page.tick(EVE_MAKE_BEAT_MS * 2); await b.page.flush();
  assert.equal(b.state(), 'stopped'); assert.ok(b.page.text().includes(EVE_MAKE_BACK_NOTE));
  await b.page.click('続きから作る'); await b.page.flush(); await b.page.tick(1500); await b.page.flush();
  assert.equal(b.visits.length, 1); assert.equal(w.agents.size, 1);
});

void test('作っている画面は、数秒ごとに「生きている時刻」を書く。画面を閉じる時は消すので、すぐ開き直しても続きが出る', async () => {
  const w = world({ hold: { trial: true } }), a = w.visit({ ticket: true }); await a.page.flush();
  const first = w.run().beat; assert.equal(first, start);
  await a.page.tick(EVE_MAKE_BEAT_MS + 1); assert.equal(w.run().beat, start + EVE_MAKE_BEAT_MS);
  a.ui.dispatch(new Event('pagehide')); assert.equal(w.run().beat, undefined);
  a.leave(0); w.hold.trial = false;
  const b = w.visit(); await b.page.flush(); await b.page.tick(1500); await b.page.flush();
  assert.equal(b.visits.length, 1); assert.equal(w.agents.size, 1); assert.equal(w.jobs.size, 1);
});

void test('止まっている番を 2 つのタブで開き、両方で押しても、Agent は 1 つ', async () => {
  const w = world({ realIds: true, hold: { chat: true } }), a = w.visit({ ticket: true }); await a.page.flush();
  assert.equal(a.state(), 'stopped');
  const b = w.visit(); await b.page.flush(); assert.equal(b.state(), 'stopped');
  w.hold.chat = false;
  await b.page.click('続きから作る'); await b.page.flush(); await b.page.tick(1500); await b.page.flush();
  assert.equal(b.visits.length, 1); assert.equal(w.agents.size, 1);
  const asked = w.all('/api/noah/eve-chat').length;
  await a.page.click('続きから作る'); await a.page.flush();
  assert.equal(a.state(), 'other'); await a.page.tick(EVE_MAKE_BEAT_MS); await a.page.flush();
  assert.equal(a.state(), 'ended'); assert.equal(w.all('/api/noah/eve-chat').length, asked, '先に進んだ会話へ、もう一度頼まない'); assert.equal(w.agents.size, 1);
});

void test('別の言葉を 2 つのタブで作っている時、片方が通っても・本人がやめても・24 時間で閉じても、もう片方の控えを消さない', async () => {
  for (const end of ['通る', 'やめる', '閉じる']) {
    const w = world({ realIds: true, hold: { trial: true }, ...(end === '通る' ? {} : { trial: ['まとめました'] }) }), a = w.visit({ ticket: true }); await a.page.flush(); const first = w.run().chat;
    if (end !== '通る') { w.hold.trial = false; for (let n = 0; n < 2; n++) { await a.page.tick(1500); await a.page.flush(); } assert.equal(a.state(), 'stopped'); w.hold.trial = true; }
    const c = w.visit({ ticket: true }); await c.page.flush(); const second = w.run().chat;
    assert.notEqual(first, second); assert.equal(c.state(), 'running');
    if (end === '通る') { w.hold.trial = false; await a.page.tick(1500); await a.page.flush(); assert.equal(a.visits.length, 1); w.hold.trial = true; }
    if (end === 'やめる') { await a.page.click('新しい相談'); await a.page.flush(); assert.equal(a.state(), undefined); }
    if (end === '閉じる') { await a.page.tick(EVE_MAKE_CLOSE_MS + 1000); await a.page.click('直して作り直す'); await a.page.flush(); assert.ok(a.page.text().includes(EVE_MAKE_CLOSED_NOTE)); }
    assert.equal(w.run()?.chat, second, end);
    // 残った控えで、2 つ目は、次に開いた時に続きから進める。
    c.leave(); w.hold.trial = false;
    const back = w.visit({ search: '?step=create&lang=ja&eveChat=' + second }); await back.page.flush(); assert.notEqual(back.state(), undefined, end);
    assert.equal(back.chats().length, 0); assert.equal(back.builds().length, 0);
  }
});

void test('控えが別の会話の番に置き換えられた側には、「次に開くと、続きから進められます」「次にここを開くと、結果が出ます」と言わない', async () => {
  const w = world({ realIds: true, hold: { trial: true } }), first = w.visit({ ticket: true }); await first.page.flush(); first.leave(EVE_MAKE_LONG_MS);
  const a = w.visit(); await a.page.flush(); await a.page.tick(0); await a.page.flush();
  assert.equal(a.state(), 'running'); assert.equal(a.long(), EVE_MAKE_LONG_LATER_NOTE);
  const c = w.visit({ ticket: true }); await c.page.flush(); assert.equal(c.state(), 'running');
  await a.page.tick(EVE_MAKE_BEAT_MS + 1); assert.equal(a.state(), 'running'); assert.equal(a.long(), EVE_MAKE_LONG_LATER_LOST_NOTE);
  // クラウドが受け付ける前の段。
  for (const done of [0, 1, 2, 3]) for (const [kept, note] of [[true, EVE_MAKE_LONG_HERE_NOTE], [false, EVE_MAKE_LONG_HERE_LOST_NOTE]]) {
    const here = progress({ view: { done, state: 'running', remakes: 0 }, since: start - EVE_MAKE_LONG_MS - 1, kept }); await here.page.tick(0);
    assert.equal(here.long(), note);
  }
  assert.doesNotMatch(EVE_MAKE_LONG_HERE_LOST_NOTE + EVE_MAKE_LONG_LATER_LOST_NOTE, /次に|続きから|知らせ/u);
  // 知らせが開いている時は、控えが無くても鳴るので、「知らせます」のまま。
  const told = progress({ view: { done: 3, state: 'running', remakes: 0, cloud: true }, since: start - EVE_MAKE_LONG_MS - 1, kept: false }, pushed('enabled')); await told.page.tick(0);
  assert.equal(told.long(), EVE_MAKE_LONG_TOLD_NOTE);
});

void test('試す所で止まった番を 2 つのタブで開き、本当に同時に押しても、試す回は 1 つ増えるだけ（鍵のある端末・無い端末）', async () => {
  for (const withLocks of [true, false]) {
    const w = world({ realIds: true, locks: withLocks ? deviceLocks() : undefined, hold: { lost: true } }), a = w.visit({ ticket: true }); await a.page.flush(); await a.page.tick(1500); await a.page.flush();
    const b = w.visit(); await b.page.flush(); assert.deepEqual([a.state(), b.state()], ['stopped', 'stopped']);
    const before = w.jobs.size; w.hold.lost = false;
    const press = v => v.page.find('button', 'もう一度試す')[0].props.onClick();
    press(a); press(b);
    for (let n = 0; n < 5; n++) { await settle(a.page); await settle(b.page); await a.page.tick(1500); await b.page.tick(1500); }
    assert.equal(w.jobs.size - before, 1, '枠を 2 回使わない（' + (withLocks ? '鍵あり' : '鍵なし') + '）');
    assert.equal(w.agents.size, 1); assert.equal(a.visits.length + b.visits.length, 1);
  }
});

void test('設計を会話に保存できない時（ほかの画面が会話を先に進めた時）は、その設計から Agent を作らない。試さない', async () => {
  let release; const slow = new Promise(resolve => { release = resolve; });
  const w = world({ realIds: true }), v = w.visit({ ticket: true, slow }); await settle(v.page);
  const saved = w.store.get(w.run().chat); w.store.set(saved.id, { ...saved, revision: saved.revision + 1 });
  release(); await v.page.flush(); await v.page.tick(1500); await v.page.flush();
  assert.equal(w.agents.size, 0); assert.equal(w.jobs.size, 0); assert.deepEqual(v.visits, []);
  assert.equal(v.state(), 'stopped'); assert.match(v.page.text(), /会話をこの端末に保存できなかったので、ここで止めました。/u);
});

void test('Eve の質問に 11 分後に答えた後、時計が進んでも、10 分の文は早く出ない', async () => {
  const w = world({ chat: [{ body: { ownerScope: scope, reply: 'どの請求書ですか？', plan: null, candidates: [] } }, undefined], hold: { trial: true } });
  const v = w.visit({ ticket: true }); await v.page.flush(); assert.equal(v.state(), 'ask'); await v.page.tick(11 * 60_000);
  v.page.find('textarea').at(-1).props.onChange({ target: { value: '全部です' }, currentTarget: { value: '全部です' } }); v.page.render();
  v.page.find('form')[0].props.onSubmit({ preventDefault() {}, currentTarget: { values: {} } }); await v.page.flush();
  await v.page.tick(3000); assert.equal(v.state(), 'running'); assert.equal(v.long(), undefined);
});

void test('試す回を頼んでから、クラウドが受け付けるまでは「閉じると、ここで止まります」。受け付けた後に「閉じても大丈夫です」', async () => {
  let release; const w = world({ hold: { build: true, trial: true, start: new Promise(resolve => { release = resolve; }) } }), a = w.visit({ ticket: true }); await a.page.flush();
  // 作る所で 11 分前から作っている控えを置いて、開き直す。
  w.device.set(EVE_MAKE_RUN_KEY, JSON.stringify({ ...w.run(), state: 'running', next: undefined, waitAt: undefined, startedAt: a.ui.time() - 11 * 60_000, beat: a.ui.time() })); a.leave(EVE_MAKE_BEAT_FRESH_MS + 1000); w.hold.build = false;
  const b = w.visit(); await b.page.flush(); b.page.find('button', '続きから作る')[0].props.onClick(); await settle(b.page);
  assert.equal(b.starts().length, 1); assert.equal(w.jobs.size, 0, '頼んだが、まだ受け付けていない');
  // tick は、返事を待つ通信が終わるまで戻らない。先に時計だけを進めて、文を見る。
  const waiting = b.page.tick(0); await settle(b.page); assert.equal(b.long(), EVE_MAKE_LONG_HERE_NOTE);
  release(); await waiting; await b.page.flush(); assert.equal(w.jobs.size, 1); assert.equal(b.long(), EVE_MAKE_LONG_LATER_NOTE);
});

void test('違う本人が Eve を開いた時は、前の人の控えを消す（合格条件の語が、端末に残らない）', async () => {
  const seed = world({ hold: { trial: true } }), first = seed.visit({ ticket: true }); await first.page.flush();
  const saved = JSON.parse(seed.device.get(EVE_MAKE_RUN_KEY));
  const w = world({ owner: 'owner-v1:' + 'b'.repeat(64) }); w.device.set(EVE_MAKE_RUN_KEY, JSON.stringify(saved));
  const v = w.visit(); await v.page.flush();
  assert.equal(w.run(), null); assert.equal(v.state(), undefined);
  // 同じ本人の、ほかの会話の控えは、消さない。
  const same = world(); same.device.set(EVE_MAKE_RUN_KEY, JSON.stringify(saved));
  const other = same.visit(); await other.page.flush(); assert.deepEqual(same.run(), saved);
});

void test('前の条件と合わせると 300 文字を超える時は、作る前に理由を出して「直して作り直す」へ進める。開き直しても同じ所で止まらない', async () => {
  const before = 'あ'.repeat(240), after = 'い'.repeat(240), short = '「' + before + '」と「い」を含む';
  const reply = acceptance => ({ body: { ownerScope: scope, reply: '案です。', plan: { ...plan, acceptance }, candidates: [] } });
  const w = world({ chat: [reply('「' + before + '」を含む'), reply('「' + after + '」を含む'), reply(short)], trial: ['まとめました', before + 'い'] });
  const v = w.visit({ ticket: true }); await v.page.flush(); await v.page.tick(1500); await v.page.flush();
  assert.equal(v.state(), 'stopped'); assert.match(v.page.text(), /長すぎて、保存できません/u);
  assert.equal(v.builds().length, 1, '断られると分かっている設計は、送らない');
  assert.equal(v.page.find('button', '続きから作る').length, 0);
  v.leave(); const back = w.visit(); await back.page.flush();
  assert.equal(back.state(), 'stopped');
  await back.page.click('直して作り直す'); await back.page.flush(); await back.page.tick(1500); await back.page.flush();
  const asked = back.chats().at(-1).body.messages.at(-1).content;
  assert.ok(asked.includes('「' + before + '」を含む'), '前の条件を、そのまま渡す'); assert.match(asked, /300 文字以内/u);
  assert.equal(back.builds().at(-1).body.plan.acceptance, short); assert.equal(back.visits.length, 1);
});

void test('クラウドの英語の符号（not_found）を、画面に出さない。今の言葉の文に替える', async () => {
  const w = world({ hold: { trial: true } }), first = w.visit({ ticket: true }); await first.page.flush(); first.leave();
  w.hold.lost = true;
  const v = w.visit(); await v.page.flush();
  assert.equal(v.state(), 'stopped'); assert.doesNotMatch(v.page.text(), /not_found/u); assert.match(v.page.text(), /クラウドで試せませんでした/u);
});

void test('通信が切れて止まった時も、英語の文（Failed to fetch）を画面に出さない。押すと、続きから進む', async () => {
  const w = world({ hold: { offline: true } }), v = w.visit({ ticket: true }); await v.page.flush();
  assert.equal(v.state(), 'stopped'); assert.doesNotMatch(v.page.text(), /Failed to fetch/u); assert.match(v.page.text(), /通信できませんでした。もう一度試してください。/u);
  w.hold.offline = false; await v.page.click('続きから作る'); await v.page.flush(); await v.page.tick(1500); await v.page.flush();
  assert.equal(v.visits.length, 1); assert.equal(w.agents.size, 1);
});

void test('開き直した後の作り直しが、枠で止まった時も、本人の言葉が下書きに戻る', async () => {
  const w = world({ hold: { trial: true }, trial: ['まとめました'] }), first = w.visit({ ticket: true }); await first.page.flush(); first.leave(); w.hold.trial = false;
  w.hold.full = true;
  const v = w.visit(); await v.page.flush(); await v.page.tick(1500); await v.page.flush();
  await v.page.click('直して作り直す'); await v.page.flush();
  // 作り直しが 1 回目の番（remakes 0）でも 2 回目の番（remakes 1）でも、戻すのは本人の言葉。
  assert.equal(v.state(), 'full'); assert.equal(v.page.find('textarea').at(-1).props.value, words);
});

void test('足した文は、5 つの言葉に訳がある。通知に載る文は無い（通知は、中身の無い知らせ）', () => {
  for (const text of [EVE_MAKE_LONG_HERE_LOST_NOTE, EVE_MAKE_LONG_LATER_LOST_NOTE, EVE_MAKE_LONG_HERE_NOTE, EVE_MAKE_LONG_TOLD_NOTE, EVE_MAKE_LONG_LATER_NOTE, EVE_MAKE_CLOSED_NOTE, EVE_MAKE_BACK_NOTE, 'ほかの画面で作っています。この画面では、押す物はありません。', 'ほかの画面で、この番は終わりました。自分用 Agent の一覧で確かめられます。', '会話をこの端末に保存できなかったので、ここで止めました。画面を読み直してください。']) assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
});
