// ニューロンが足りない時の見せ方（docs/precedents/rulings/noah-neuron.md の W-noah-neuron-5、R-noah-neuron-05）。
// 押すと手が出てボタンが跳ね返り、文と戻る時刻が出て、依頼は送られない。動きを減らす設定では動かさない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as local from '../lib/eve-chat-local.ts';
import { EVE_MAKE_KEY, EVE_MAKE_TTL_MS } from '../lib/eve-make-handoff.ts';
import * as intent from '../lib/owner-intent.ts';
import { screen } from './fixtures/noah/screen.mjs';

const component = 'components/noah-cloud-agent.tsx';
const projectId = cloud.NOAH_EVE_HERMES_PROJECT;
const now = Date.UTC(2026, 11, 25, 3), resetsAt = Date.UTC(2026, 11, 26);
const day = (used, patch = {}) => ({ kind: 'cloud-day', used, limit: 2400, canStart: used + 1200 <= 2400, resetsAt, reserve: 1200, ...patch });
const MESSAGE = '今日のあなたの無料のクラウドの枠を使い切りました。日本時間の朝 9 時に戻ります。';

function open({ allowances, start = () => ({ status: 202, body: { job: {} } }), profile = 'hermes', locale = 'ja', surface = true, clock = now, firstEarning, neurons, props = {} } = {}) {
  let reloads = 0;
  const ui = screen({
    locale, now: clock,
    modules: {
      '@/lib/noah-cloud-contract': cloud, './noah-ready-detail': { default: () => null }, './noah-workspace-panel': { default: () => null },
      '@/components/noah-surface-context': { useNoahSurface: () => surface ? { allowances: allowances === undefined ? null : { status: 'ready', allowances, checkedAt: clock, partial: false, ...(neurons ? { neurons } : {}) }, reloadAllowances: () => { reloads++; } } : null },
    },
    fetch: (request) => request.method === 'POST' ? start(request) : { body: { ownerScope: 'owner', connection: { id: 'c-1', state: 'connected' }, jobs: [], ...(firstEarning ? { firstEarning } : {}) } },
  });
  const page = ui.mount(component, { projectId, profile, providerFamilyId: null, ...props });
  const posts = () => ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/cloud-agents');
  const ask = async (text = '予定をまとめて') => {
    await page.change(page.find('textarea')[0], text);
    await page.submit(page.find('form')[0]);
  };
  const button = () => page.find('button').find((node) => /依頼する|Send|受付中/u.test(page.text(node)));
  const hand = () => page.nodes().filter((node) => node.props['data-noah-neuron-hand'] !== undefined);
  const notice = () => page.nodes().filter((node) => node.props['data-noah-neurons-out'] !== undefined);
  const slap = () => page.nodes().find((node) => node.props['data-noah-slap'] !== undefined).props;
  return { ui, page, posts, ask, button, slap, hand, notice, reloads: () => reloads };
}

void test('pressing with less than one request left shows the hand and the text with the return time, and sends nothing', async () => {
  const w = open({ allowances: [day(1300)] });
  await w.page.tick(0);
  assert.equal(w.hand().length + w.notice().length, 0, '押すまでは出さない');
  await w.page.change(w.page.find('textarea')[0], '予定');
  assert.ok(!w.button().props.disabled, '押せる（押すと跳ね返す）');
  await w.ask();
  assert.equal(w.posts().length, 0);
  assert.equal(w.hand().length, 1);
  assert.equal(w.hand()[0].props['aria-hidden'], 'true');
  const [notice] = w.notice();
  assert.equal(notice.props.role, 'alert');
  const text = w.page.text(notice);
  assert.ok(text.includes(MESSAGE), text);
  assert.match(text, /に戻ります（.+後）/u);
  assert.match(text, /戻る数 2,400 ニューロン/u);
  assert.match(text, /eSIM で月の枠が付きます（準備中）/u);
  assert.equal(w.page.find('textarea')[0].props.value, '予定をまとめて', '入力は消えない');
});

void test('each press bounces again without sending; the confirm button cannot slip past either', async () => {
  const w = open({ allowances: [day(2400)] });
  await w.page.tick(0);
  const seen = [];
  for (let i = 0; i < 3; i++) { await w.ask(); seen.push(w.slap()['data-bounce']); }
  assert.deepEqual(seen, [2, 1, 2]);
  assert.equal(w.posts().length, 0);
  assert.equal(w.hand().length, 1);
  assert.ok(w.reloads() >= 3, '残りを読み直す（増えていれば、次は送れる）');
});

void test('enough neurons, an unknown balance and a passed reset time send as usual', async () => {
  for (const options of [{ allowances: [day(1200)] }, { allowances: undefined }, { allowances: [] }, { surface: false }, { allowances: [day(2400)], clock: resetsAt + 1 }]) {
    const w = open(options);
    await w.page.tick(0);
    await w.ask();
    assert.equal(w.posts().length, 1, JSON.stringify(options));
    assert.equal(w.hand().length, 0);
  }
});

void test('a refusal by the cloud for the same reason is shown the same way; other refusals are not', async () => {
  const refused = open({ allowances: [day(0)], start: () => ({ status: 429, body: { error: MESSAGE } }) });
  await refused.page.tick(0);
  await refused.ask();
  assert.equal(refused.posts().length, 1);
  assert.equal(refused.hand().length, 1);
  assert.ok(refused.page.text(refused.notice()[0]).includes(MESSAGE));
  assert.equal(refused.page.text().split(MESSAGE).length - 1, 1, '同じ文を 2 回出さない');
  const busy = open({ allowances: [day(0)], start: () => ({ status: 429, body: { error: 'クラウドの利用枠が埋まっています。時間をおいて再試行してください。' } }) });
  await busy.page.tick(0);
  await busy.ask();
  assert.equal(busy.hand().length, 0);
  assert.match(busy.page.text(), /利用枠が埋まっています/u);
});

void test('work that uses no model is not stopped, and the end of the trial does not lock the button', async () => {
  const thinking = open({ allowances: [day(2400)], profile: 'thinking' });
  await thinking.page.tick(0);
  await thinking.ask('材料をそろえる');
  assert.equal(thinking.posts().length, 1);
  const ended = open({ allowances: [day(0)], firstEarning: { availableMs: 0, usedMs: 9_000_000, waits: true, ended: false } });
  await ended.page.tick(0);
  await ended.ask();
  assert.equal(ended.posts().length, 1, '速い計算を使い切っても、順番を待つ無料の枠で頼める（W-noah-free-paid-2）');
  assert.match(ended.page.text(), /速い計算は使い切りました。順番を待って続けます。/u);
  // 無料でないクラウドは、今までどおり、押せないまま。
  const paid = open({ allowances: [day(0)], firstEarning: { availableMs: 0, usedMs: 9_000_000, waits: false, ended: false } });
  await paid.page.tick(0);
  await paid.page.change(paid.page.find('textarea')[0], '予定');
  assert.equal(paid.button().props.disabled, true);
  assert.doesNotMatch(paid.page.text(), /順番を待って/u);
});

void test('the bounce is about 0.4 s from one named constant and stops for people who reduce motion; English is translated', async () => {
  const source = readFileSync(new URL('../components/noah-neurons-out.tsx', import.meta.url), 'utf8');
  assert.match(source, /export const NOAH_NEURON_BOUNCE_MS = 400;/u);
  assert.match(source, /'--noah-bounce': `\$\{NOAH_NEURON_BOUNCE_MS\}ms`/u);
  const css = readFileSync(new URL('../components/noah-neurons-out.module.css', import.meta.url), 'utf8');
  const start = css.indexOf('@media (prefers-reduced-motion: no-preference) {');
  const allowed = css.slice(start, css.indexOf('\n}', start));
  assert.equal(allowed.match(/animation:/gu).length, 3);
  assert.equal(css.match(/animation:/gu).length, 3, '動きは、減らす設定が無い時の中だけ');
  assert.doesNotMatch(css.replace(allowed, ''), /\.hand\s*\{[^}]*display:\s*none/u);
  const w = open({ allowances: [day(2400)], locale: 'en' });
  await w.page.tick(0);
  await w.ask();
  const text = w.page.text(w.notice()[0]);
  assert.match(text, /You have used your free cloud allowance/u);
  assert.doesNotMatch(text, /[\u3040-\u30ff\u4e00-\u9fff]/u);
});

// Eve の画面（相談・設計の読み込み・組み立て・試運転）も、同じ部品で跳ね返す。
const scope = await intent.ownerScopeFor('eve-neurons');
const plan = { name: '議事録', summary: '担当者のタスクを整理', input: 'メモ', outcome: 'タスク', acceptance: '担当者がある', steps: [{ agentId: null, role: '整理', output: '一覧' }] };
function openEve({ allowances, reply, saved = false, oneTap = false, session, file = 'components/noah-engineering-eve.tsx', props = { emptyDraft: true } } = {}) {
  const storage = new Map();
  const ui = screen({
    now, storage: session, search: oneTap ? '?step=create&lang=ja&make=1' : undefined,
    modules: {
      '@/components/eve-one-tap': { useEveOneTap: () => ({ open: oneTap, extensionId: null }) },
      '@/lib/owner-intent': intent, '@/lib/eve-chat': chatProtocol,
      '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async () => [...storage.values()], get: async (_owner, key) => storage.get(key) ?? null, save: async (chat) => { const next = { ...chat, revision: chat.revision + 1 }; storage.set(chat.id, structuredClone(next)); return next; } }) },
      '@/components/noah-surface-context': { useNoahSurface: () => ({ allowances: { status: 'ready', allowances, checkedAt: now, partial: false }, reloadAllowances: () => {} }) },
    },
    fetch: (request) => request.method === 'GET' && request.url.startsWith('/api/noah/personal-agents?')
      ? saved === true ? { body: { ownerScope: scope, agent: { id: new URL(request.url, 'https://noah.test').searchParams.get('id') } } } : { status: saved || 404, body: { error: 'x' } }
      : request.method === 'GET' ? { body: { ownerScope: scope, available: true } } : reply?.(request) ?? { body: { ownerScope: scope, reply: '案を作りました。', plan, candidates: [] } },
  });
  const page = ui.mount(file, props);
  const shown = (name) => page.nodes().filter((node) => node.props[name] !== undefined);
  const posts = () => ui.calls.filter((call) => call.method === 'POST').map((call) => call.url);
  /** 跳ね返した所: 手 1 つ・文 1 つ・動く包み 1 つ。送った物は無い。 */
  const bounced = (label) => {
    assert.deepEqual([shown('data-noah-neuron-hand').length, shown('data-noah-neurons-out').length, shown('data-noah-slap').filter((node) => node.props['data-bounce']).length], [1, 1, 1], label);
    const text = page.text(shown('data-noah-neurons-out')[0]);
    assert.ok(text.includes(cloud.NOAH_CLOUD_OWNER_OUT_TEXT) && /戻る数 2,400 ニューロン/u.test(text), text);
    assert.equal(page.text().split(cloud.NOAH_CLOUD_OWNER_OUT_TEXT).length - 1, 1, `${label}: 同じ文を 2 回出さない`);
  };
  return { ui, page, posts, shown, bounced };
}
const readDesign = async (page) => {
  const json = JSON.stringify({ messages: [{ role: 'assistant', plan }] });
  page.find('input').find((node) => node.props.accept === '.json,application/json').props.onChange({ currentTarget: { files: [{ size: json.length, text: async () => json }], value: '' } });
  await page.flush();
};
const composer = (page) => page.find('form').find((form) => page.nodes(form).some((node) => node.props?.['data-eve-voice'] !== undefined));

void test('Eve chat shows the same hand, sends nothing and keeps what was written', async () => {
  const chat = openEve({ allowances: [day(1300)] });
  await chat.page.flush();
  const field = () => chat.page.nodes(composer(chat.page)).find((node) => node.type === 'textarea');
  await chat.page.change(field(), '会議の整理を任せたい');
  await chat.page.submit(composer(chat.page));
  chat.bounced('相談');
  assert.equal(field().props.value, '会議の整理を任せたい');
  assert.deepEqual(chat.posts(), []);
});

void test('organizing a pasted design into a plan shows the same hand, sends nothing and keeps the text', async () => {
  const load = openEve({ allowances: [day(1300)] });
  await load.page.flush();
  await load.page.click('設計を読み込む');
  const design = () => load.page.find('textarea').find((node) => node.props.id === 'eve-design-text');
  await load.page.change(design(), 'メモを渡すと一覧にする。');
  await load.page.submit(load.page.find('form').find((node) => node.props.id === 'eve-design-import'));
  load.bounced('読み込み');
  assert.equal(design().props.value, 'メモを渡すと一覧にする。');
  assert.deepEqual(load.posts(), []);
});

void test('building a personal Agent in the cloud shows the same hand and sends nothing', async () => {
  const build = openEve({ allowances: [day(1300)] });
  await build.page.flush();
  await readDesign(build.page);
  await build.page.click('この設計で自分用Agentを作る');
  build.bounced('組み立て');
  assert.deepEqual(build.posts(), []);
});

void test('when the cloud refuses Eve for neurons the same hand appears; another reason stays a plain message', async () => {
  for (const [error, hands] of [[cloud.NOAH_CLOUD_OWNER_OUT_TEXT, 1], ['クラウドの利用枠が埋まっています。時間をおいて再送できます。会話はこの端末に残っています。', 0]]) {
    const w = openEve({ allowances: [day(0)], reply: () => ({ status: 429, body: { error } }) });
    await w.page.flush();
    await w.page.change(w.page.nodes(composer(w.page)).find((node) => node.type === 'textarea'), '相談');
    await w.page.submit(composer(w.page));
    await w.page.flush();
    assert.deepEqual(w.posts(), ['/api/noah/eve-chat']);
    assert.equal(w.shown('data-noah-neuron-hand').length, hands, error);
    assert.ok(w.page.text().includes(error), error);
    if (hands) w.bounced('受付の断り');
  }
});

void test('both trial buttons of Eve bounce on their own place and send nothing', async () => {
  for (const label of ['接続して試す', '20Bと120Bを比較']) {
    const w = openEve({ allowances: [day(2400)], file: 'components/eve-studio.tsx#EveTrial', props: { owner: scope, plan, onSelect() {}, onReview() {} } });
    await w.page.flush();
    await w.page.change(w.page.find('textarea')[0], 'テスト用のメモ');
    await w.page.click(label);
    w.bounced(label);
    const [slap] = w.shown('data-noah-slap').filter((node) => node.props['data-bounce']);
    assert.ok(w.page.text(slap).includes(label));
    assert.deepEqual(w.posts(), []);
  }
});

void test('an Agent that is already built opens with too few neurons; only a real build is stopped, and an unreadable save place is not taken as "not built"', async () => {
  const press = async (options) => {
    const w = openEve({ allowances: [day(1300)], ...options });
    await w.page.flush();
    await readDesign(w.page);
    await w.page.click('この設計で自分用Agentを作る');
    await w.page.flush();
    return w;
  };
  const opened = await press({ saved: true });
  assert.equal(opened.ui.visits.length, 1);
  assert.match(opened.ui.visits[0], /^\/noah\/engineering\?personal=[0-9a-f-]{36}$/u);
  assert.deepEqual([opened.posts(), opened.shown('data-noah-neuron-hand').length], [[], 0]);
  const real = await press({ saved: false });
  assert.deepEqual([real.posts(), real.ui.visits], [[], []]);
  real.bounced('新しい組み立て');
  const broken = await press({ saved: 503 });
  assert.deepEqual([broken.posts(), broken.ui.visits, broken.shown('data-noah-neuron-hand').length], [[], [], 0]);
  assert.match(broken.page.text(), /保存先を確認できません/u);
  // 足りている時は、今までどおり、1 回の要求で済ませる。
  const enough = await press({ allowances: [day(0)], reply: ({ body }) => ({ body: { ownerScope: scope, agent: { id: body.id } } }) });
  assert.deepEqual([enough.posts(), enough.ui.visits.length], [['/api/noah/personal-agents'], 1]);
  assert.ok(!enough.ui.calls.some((call) => call.method === 'GET' && call.url.startsWith('/api/noah/personal-agents?')));
});

void test('the one-tap flow stops before sending with the same hand and reason, keeps the words, and bounces again on the next press', async () => {
  const words = '請求書の期限を一覧にしたい';
  const session = { [EVE_MAKE_KEY]: JSON.stringify({ token: '11111111-1111-4111-8111-111111111111', words, expiresAt: now + EVE_MAKE_TTL_MS }) };
  const w = openEve({ allowances: [day(1300)], oneTap: true, session });
  await w.page.flush();
  assert.deepEqual(w.posts(), []);
  w.bounced('1 回押し');
  assert.equal(w.page.nodes().find((node) => node.props['data-eve-one-tap']).props['data-eve-one-tap'], 'full');
  assert.equal(w.page.find('textarea').at(-1).props.value, words);
  await w.page.click('続きから作る');
  await w.page.flush();
  w.bounced('続きから作る');
  assert.deepEqual(w.posts(), []);
});

void test('作業票 283: 1 日の無料の分が無くても、eSIM の人と、たまっている分が 1 件分ある人は止めない。足りない人は今までどおり止める', async () => {
  const free = (total) => ({ plan: 'free', month: null, stored: { total, earliestExpiresAt: null }, postpay: null });
  const esim = { plan: 'esim', month: { left: 0, included: 100_000 }, stored: { total: 0, earliestExpiresAt: null }, postpay: null };
  for (const [neurons, sent] of [[free(1199), 0], [free(1200), 1], [esim, 1]]) {
    const w = open({ allowances: [day(2400)], neurons });
    await w.page.tick(0);
    // 月の分で動く人には、「今日の残り 0」の行を出さない（使わない枠なので）。
    assert.equal(w.page.nodes().some((node) => node.props['data-noah-neurons-left'] !== undefined), neurons.plan !== 'esim');
    await w.ask();
    assert.deepEqual([w.posts().length, w.hand().length], [sent, 1 - sent], JSON.stringify(neurons));
  }
});
