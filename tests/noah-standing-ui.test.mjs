// 続けて任せる Agent の画面（作業票 290・仕様書 8 章・9.3）。手本は tests/noah-personal-agent-ui.test.mjs。
// 確かめる事: 開いていない時は何も出ない。始める前の確かめの印。enable の body の形。ask に答える。記憶を消す・「覚えてよい」。
// pump は、印（localStorage の noah.standing.on）がある時だけ動き、on の Agent が無くなると止まる。
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { screen as baseScreen } from './fixtures/noah/screen.mjs';
import * as workPanels from '../lib/noah-work-panels.ts';
import * as intent from '../lib/owner-intent.ts';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as engineering from '../lib/noah-engineering.ts';

/** 画面の試験の台に、コマの lib の本物を足す（通信も保存もしない式だけ）。 */
const screen = options => baseScreen({ ...options, modules: { '@/lib/noah-work-panels': workPanels, ...options.modules } });

const owner = await intent.ownerScopeFor('standing-ui');
const agentId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
const connectionId = 'c1f0a4b2-1111-4222-8333-444455556666';
const FLAG = 'noah.standing.on';
const NOW = Date.UTC(2026, 10, 21, 3);
const limits = { dailyRunsDefault: 4, dailyRunsMax: 12, agentsPerOwner: 5, requestChars: 2000, ownerNotesChars: 2000, answerChars: 500 };
const view = (patch = {}) => ({ open: true, ownerScope: owner, closedRuns: false, limits, agents: [], messages: [], ...patch });
const agent = (patch = {}) => ({
  agentId, name: '朝のまとめ係', state: 'on', reason: null, revision: 3, running: false, runsToday: 1, dailyRuns: 4, timeZone: 'Asia/Tokyo',
  schedule: { id: 'f1f0a4b2-1111-4222-8333-444455556666', dueAt: NOW + 3_600_000, everyMs: 86_400_000, untilAt: null, request: '毎朝まとめて', state: 'active' },
  followUps: [], unread: 0, ...patch,
});
const ask = (patch = {}) => ({
  id: 'a1f0a4b2-1111-4222-8333-444455556666', agentId, kind: 'ask', code: null, title: '', body: '', question: '明日の会議も入れますか？', choices: ['はい', 'いいえ'],
  answer: null, state: 'new', revision: 1, createdAt: NOW - 60_000, askExpiresAt: NOW + 72 * 3_600_000, ...patch,
});
function memoryStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, String(value)); }, removeItem: key => { map.delete(key); } };
}
const posts = calls => calls.filter(call => call.method === 'POST');
const buttonExact = (page, label) => page.find('button').find(node => page.text(node) === label);
const checkbox = page => page.find('input').find(node => node.props.type === 'checkbox');

void test('closed (open: false), still loading, or unreadable: the three parts add nothing to the HTML, and the pump sends nothing without the flag', async () => {
  for (const reply of [{ body: { open: false } }, { body: view({ agents: undefined }) }, { body: view({ messages: undefined }) },
    { status: 500, body: { error: 'x' } }, { status: 401, body: { error: 'x' } }]) {
    const localStorage = memoryStore();
    const ui = screen({ now: NOW, localStorage, document: { visibilityState: 'visible' }, fetch: () => reply });
    const standing = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId, prompt: '毎朝まとめて' });
    assert.equal(standing.nodes().length, 0, '読み込み中も、何も出さない');
    await standing.tick(0);
    assert.equal(standing.text(), '');
    assert.equal(standing.nodes().length, 0);
    const inbox = ui.mount('components/noah-standing-inbox.tsx');
    await inbox.tick(0);
    assert.equal(inbox.nodes().length, 0);
    const before = ui.calls.length;
    const pump = ui.mount('components/noah-standing-pump.tsx');
    await pump.tick(5 * 60_000);
    assert.equal(pump.nodes().length, 0);
    assert.equal(ui.calls.length, before, '印が無い時、pump は通信しない');
    assert.ok(ui.calls.every(call => call.method === 'GET' && call.url.startsWith('/api/noah/standing')));
    assert.equal(localStorage.map.size, 0);
  }
});

void test('with the setting closed, the personal Agent screen and the running screen are the same as without the new parts', async () => {
  const cloudModules = { '@/lib/noah-cloud-contract': cloud, '@/lib/noah-engineering': engineering, './noah-ready-detail': { default: () => null } };
  const props = { projectId: cloud.NOAH_EVE_HERMES_PROJECT, profile: 'hermes', providerFamilyId: null, personal: { id: agentId, ownerScope: owner, input: '引き継ぎメモ' } };
  const fetch = ({ url }) => url.startsWith('/api/noah/standing') ? { body: { open: false } }
    : { body: { ownerScope: owner, connection: { id: connectionId, state: 'connected' }, jobs: [] } };
  const withPart = screen({ now: NOAH_TIME(), modules: cloudModules, fetch }).mount('components/noah-cloud-agent.tsx', props);
  const without = screen({ now: NOAH_TIME(), modules: { ...cloudModules, './noah-standing': { default: () => null } }, fetch }).mount('components/noah-cloud-agent.tsx', props);
  await withPart.tick(0); await without.tick(0);
  assert.match(withPart.text(), /接続済み/);
  assert.equal(withPart.text(), without.text());
  assert.equal(withPart.nodes().length, without.nodes().length);

  const workModules = { './noah-workspace-inbox': { default: () => null }, './noah-work-list': { default: () => null }, './noah-schedules': { default: () => null } };
  const work = screen({ now: NOAH_TIME(), modules: workModules, fetch: () => ({ body: { open: false } }) }).mount('components/noah-work-page.tsx', {});
  const plain = screen({ now: NOAH_TIME(), modules: { ...workModules, './noah-standing-inbox': { default: () => null } }, fetch: () => ({ body: { open: false } }) }).mount('components/noah-work-page.tsx', {});
  await work.tick(0); await plain.tick(0);
  assert.equal(work.text(), plain.text());
  assert.equal(work.nodes().length, plain.nodes().length);
});
function NOAH_TIME() { return NOW; }

void test('start: the button stays disabled until the check is ticked, any change clears the check, and enable sends the exact body', async () => {
  const localStorage = memoryStore();
  let state = view();
  const ui = screen({ now: NOW, localStorage, fetch({ method, body, headers }) {
    if (method === 'GET') return { body: state };
    assert.equal(headers[intent.OWNER_SCOPE_HEADER], owner);
    assert.equal(headers['Content-Type'], 'application/json');
    if (body.action === 'enable') state = view({ agents: [agent()] });
    return { status: body.action === 'enable' ? 201 : 200, body: state };
  } });
  const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId, prompt: '毎朝ニュースを3行にまとめて' });
  await page.tick(0);
  assert.match(page.text(), /続けて任せる/);
  assert.match(page.text(), /Noah を開いている間だけ進みます。閉じている間の分は、次に開いた時に 1 回にまとめます。/);
  assert.doesNotMatch(page.text(), /閉じても続きます。/);
  assert.equal(page.find('textarea')[0].props.value, '毎朝ニュースを3行にまとめて', '上の入力欄の文を、初めの値にする');
  assert.equal(buttonExact(page, '始める').props.disabled, true);
  const first = page.find('input').find(node => node.props.type === 'datetime-local');
  await page.change(first, '2026-11-22T09:00');
  assert.equal(buttonExact(page, '始める').props.disabled, true, '確かめの印を入れるまで押せない');
  checkbox(page).props.onChange({ target: { checked: true } });
  page.render();
  assert.equal(buttonExact(page, '始める').props.disabled, false);
  await page.change(page.find('select')[0], '3600000');
  assert.equal(checkbox(page).props.checked, false, '項目を変えたら、確かめ直す');
  assert.equal(buttonExact(page, '始める').props.disabled, true);
  await page.change(page.find('select')[0], '86400000');
  checkbox(page).props.onChange({ target: { checked: true } });
  page.render();
  assert.equal(posts(ui.calls).length, 0, '押すまで送らない');
  await page.submit(page.find('form')[0]);
  const [enable] = posts(ui.calls);
  assert.deepEqual(Object.keys(enable.body).sort(), ['action', 'agentId', 'confirm', 'connectionId', 'dailyRuns', 'everyMs', 'firstAt', 'request', 'timeZone', 'untilAt']);
  assert.deepEqual(enable.body, {
    action: 'enable', agentId, confirm: 'noah-standing/1', connectionId, request: '毎朝ニュースを3行にまとめて',
    firstAt: new Date('2026-11-22T09:00').getTime(), everyMs: 86_400_000, untilAt: null, dailyRuns: 4, timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  assert.match(page.text(), /続けています。次は .+。今日 1／4 回/);
  assert.ok(buttonExact(page, '今すぐ動かす'));
  assert.ok(buttonExact(page, '止める'));
  assert.equal(localStorage.getItem(FLAG), owner, 'on の Agent がある時、印を書く');
  assert.deepEqual(posts(ui.calls).map(call => call.body.action), ['enable']);
  const reopened = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId });
  await reopened.tick(60_000);
  assert.deepEqual(posts(ui.calls).map(call => call.body), [enable.body, { action: 'read', agentId }], '任せている Agent の画面を開いた時に、read を 1 回だけ送る');
});

void test('満員で未受付と分かった同じ依頼だけ、読み直しを省く', async () => {
  const other = await intent.ownerScopeFor('standing-ui-other');
  const capacity = { error: '今は、続けて任せられる人の数がいっぱいです。', code: 'standing_capacity', accepted: false, retryAt: null, ownerScope: owner };
  const cases = [
    { name: 'same request', status: 409, body: capacity, reads: 1 },
    { name: 'different request', status: 409, body: capacity, newPrompt: '来週の予定をまとめて', reads: 2 },
    { name: 'different response owner', status: 409, body: { ...capacity, ownerScope: other }, nextOwner: other, reads: 2 },
    { name: 'owner mismatch', status: 409, body: { error: 'アカウントが変わりました。' }, nextOwner: other, reads: 2 },
    { name: 'other conflict', status: 409, body: { error: '他の所で変わりました。読み直してください。' }, reads: 2 },
    { name: 'incomplete outcome', status: 409, body: { ...capacity, accepted: undefined }, reads: 2 },
    { name: 'outage', status: 503, body: capacity, reads: 2 },
    { name: 'network failure', fail: true, reads: 2 },
  ];
  for (const example of cases) {
    let finish;
    const result = new Promise((resolve, reject) => { finish = () => example.fail ? reject(new Error('network')) : resolve(example); });
    let sent = false;
    const ui = screen({ now: NOW, localStorage: memoryStore(), fetch({ method, url }) {
      if (!url.startsWith('/api/noah/standing')) return { body: { open: false } };
      if (method === 'GET') return { body: view({ ownerScope: sent && example.nextOwner ? example.nextOwner : owner }) };
      sent = true;
      return result;
    } });
    const props = { personalAgentId: agentId, connectionId, prompt: '毎朝まとめて' };
    const page = ui.mount('components/noah-standing.tsx', props);
    await page.tick(0);
    await page.change(page.find('input').find(node => node.props.type === 'datetime-local'), '2026-11-22T09:00');
    checkbox(page).props.onChange({ target: { checked: true } });
    page.render();
    assert.equal(buttonExact(page, '始める').props.disabled, false, example.name);
    const submitting = page.submit(page.find('form')[0]);
    if (example.newPrompt) {
      props.prompt = example.newPrompt;
      page.render();
    }
    finish();
    await submitting;
    assert.deepEqual(ui.calls.filter(call => call.url.startsWith('/api/noah/standing')).map(call => call.method), ['GET', 'POST', ...(example.reads === 2 ? ['GET'] : [])], example.name);
    assert.equal(posts(ui.calls)[0].body.request, '毎朝まとめて');
    assert.equal(page.find('textarea')[0].props.value, example.newPrompt ?? '毎朝まとめて');
  }
});

void test('本人が一致しても不完全な 2xx 応答は適用せず、現在の状態を読み直す', async () => {
  for (const field of ['agents', 'messages']) {
    const localStorage = memoryStore();
    let posted = false;
    const ui = screen({ now: NOW, localStorage, fetch({ method, url }) {
      if (!url.startsWith('/api/noah/standing')) return { body: { open: false } };
      if (method === 'GET') return { body: view({ closedRuns: posted }) };
      posted = true;
      const incomplete = view({ agents: [agent()] });
      delete incomplete[field];
      return { status: 201, body: incomplete };
    } });
    const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId, expectedOwnerScope: owner, prompt: '毎朝まとめて' });
    await page.tick(0);
    await page.change(page.find('input').find(node => node.props.type === 'datetime-local'), '2026-11-22T09:00');
    checkbox(page).props.onChange({ target: { checked: true } });
    page.render();
    await page.submit(page.find('form')[0]);
    const calls = ui.calls.filter(call => call.url.startsWith('/api/noah/standing'));
    assert.deepEqual(calls.map(call => call.method), ['GET', 'POST', 'GET'], field);
    assert.match(page.text(), /閉じても続きます。/u, field);
    assert.match(page.text(), /操作の結果を確認できませんでした。/u, field);
    assert.doesNotMatch(page.text(), /続けています/u, field);
    assert.equal(localStorage.getItem(FLAG), null, field);
  }
});

void test('本人・Agent の切り替えに古い POST の成功や失敗を適用しない', async () => {
  const nextOwner = await intent.ownerScopeFor('standing-ui-next-owner');
  const nextAgent = '9205e2dd-4221-49b2-bf81-7c0d44e97e4c';
  for (const changeAgent of [false, true]) {
    for (const reply of [{ status: 201, body: view({ agents: [agent()] }) }, { status: 409, body: { error: '古い依頼の返事' } }]) {
      let finish, switched = false;
      const delayed = new Promise(resolve => { finish = () => resolve(reply); });
      const localStorage = memoryStore();
      const ui = screen({ now: NOW, localStorage, fetch({ method, url }) {
        if (!url.startsWith('/api/noah/standing')) return { body: { open: false } };
        if (method === 'POST') return delayed;
        return { body: view({ ownerScope: switched && !changeAgent ? nextOwner : owner }) };
      } });
      const props = { personalAgentId: agentId, connectionId, expectedOwnerScope: owner, prompt: '依頼' };
      const page = ui.mount('components/noah-standing.tsx', props);
      await page.tick(0);
      await page.change(page.find('input').find(node => node.props.type === 'datetime-local'), '2026-11-22T09:00');
      checkbox(page).props.onChange({ target: { checked: true } });
      page.render();
      const submitting = page.submit(page.find('form')[0]);
      switched = true;
      if (changeAgent) props.personalAgentId = nextAgent;
      else props.expectedOwnerScope = nextOwner;
      page.render();
      finish();
      await submitting;
      assert.doesNotMatch(page.text(), /続けています|古い依頼の返事/u);
      assert.equal(localStorage.getItem(FLAG), null);
      const calls = ui.calls.filter(call => call.url.startsWith('/api/noah/standing'));
      assert.deepEqual(calls.map(call => call.method), ['GET', 'POST', 'GET']);
      assert.equal(calls[1].headers[intent.OWNER_SCOPE_HEADER], owner);
      assert.equal(calls[2].url, '/api/noah/standing?personalAgentId=' + (changeAgent ? nextAgent : agentId));
    }
  }
});

void test('「稼ぐ」の Agent の知らせ: 次の日へ回した時の文は、閉じても続く人と、開いている間だけの人で分かれる。取り消した時の文も、6 つの言葉で出る', async () => {
  const note = (code) => ({ id: `n-${code}`, agentId, kind: 'notice', code, title: '', body: '', question: null, choices: [], answer: null, state: 'new', revision: 1, createdAt: NOW - 60_000, askExpiresAt: null });
  const show = async (closedRuns, locale, codes = ['earn:full', 'earn:expired']) => {
    const ui = screen({ now: NOW, locale, localStorage: memoryStore(), fetch: () => ({ body: view({ closedRuns, agents: [agent()], messages: codes.map(note) }) }) });
    const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId, prompt: '毎朝まとめて' });
    await page.tick(0);
    return page.nodes().filter(node => node.props['data-standing-kind'] === 'notice').map(node => page.text(node)).join('\n');
  };
  const open = await show(false), closed = await show(true);
  assert.match(open, /今は始められませんでした。明日、Noah を開くと続きます。/u);
  assert.match(closed, /今は始められませんでした。明日、続きます。/u);
  for (const text of [open, closed]) assert.match(text, /1 日たっても始められなかったので、この回は取り消しました。/u);
  for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) assert.doesNotMatch(await show(false, locale), /始められ|取り消し/u, locale);
  // 失敗で終わった時の文。設定が閉じている時の文（-closed）は、「もう一度送ると」と誘わない。
  assert.match(await show(true, undefined, ['earn:failed']), /うまくいかなかったので、この回は終わりにしました。もう一度「稼ぎたい」と送ると/u);
  const shut = await show(true, undefined, ['earn:expired-closed', 'earn:failed-closed']);
  assert.match(shut, /この回は取り消しました。/u); assert.match(shut, /この回は終わりにしました。/u); assert.doesNotMatch(shut, /もう一度/u);
  for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) assert.doesNotMatch(await show(true, locale, ['earn:expired-closed', 'earn:failed', 'earn:failed-closed']), /[ぁ-ん]/u, locale);
});

void test('closedRuns true shows the other line; paused and attention show the reason from the one code table', async () => {
  const cases = [
    [view({ closedRuns: true, agents: [agent({ state: 'paused', reason: 'failures' })] }), /閉じても続きます。/, /止めています3 回続けて失敗したので、止めました。/, ['再開する', 'この Agent をやめる']],
    [view({ agents: [agent({ state: 'attention', reason: 'connection' })] }), /Noah を開いている間だけ進みます。/, /確かめが要ります接続が切れています。接続し直して、再開してください。/, ['再開する']],
  ];
  for (const [state, line, reason, buttons] of cases) {
    const ui = screen({ now: NOW, localStorage: memoryStore(), fetch: ({ method }) => ({ body: method === 'GET' ? state : state }) });
    const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId });
    await page.tick(0);
    assert.match(page.text(), line);
    assert.match(page.text(), reason);
    for (const label of buttons) assert.ok(buttonExact(page, label), label);
    assert.equal(buttonExact(page, '今すぐ動かす'), undefined);
  }
});

void test('ask: choose one choice and answer; the answer is shown after; a free-text ask in the running screen comes first as your turn', async () => {
  let state = view({ agents: [agent({ unread: 1 })], messages: [ask(), { ...ask({ id: 'r1f0a4b2-1111-4222-8333-444455556666', kind: 'report', question: null, choices: [], title: '今朝のまとめ', body: '3件ありました。' }) }] });
  const ui = screen({ now: NOW, localStorage: memoryStore(), fetch({ method, body }) {
    if (method === 'POST' && body.action === 'answer') state = { ...state, messages: state.messages.map(m => m.id === body.messageId ? { ...m, state: 'answered', answer: body.answer, revision: 2 } : m) };
    return { body: state };
  } });
  const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId });
  await page.tick(0);
  assert.match(page.text(), /明日の会議も入れますか？/);
  assert.match(page.text(), /今朝のまとめ3件ありました。/);
  assert.equal(buttonExact(page, '答える').props.disabled, true);
  await page.click('いいえ');
  assert.equal(buttonExact(page, 'いいえ').props['aria-pressed'], true);
  assert.equal(buttonExact(page, '答える').props.disabled, false);
  await page.submit(page.find('form').find(form => page.text(form).includes('答える')));
  const answer = posts(ui.calls).find(call => call.body.action === 'answer');
  assert.deepEqual(answer.body, { action: 'answer', messageId: ask().id, revision: 1, answer: 'いいえ' });
  assert.match(page.text(), /答え: いいえ/);
  assert.equal(buttonExact(page, '答える'), undefined);

  let inboxState = view({ agents: [agent({ unread: 2 })], messages: [ask({ choices: [], question: '予算はいくらまで？' })] });
  const inboxUi = screen({ now: NOW, localStorage: memoryStore(), fetch({ method, url, body }) {
    if (method === 'GET') assert.equal(url, '/api/noah/standing');
    if (method === 'POST') inboxState = { ...inboxState, messages: inboxState.messages.map(m => ({ ...m, state: 'answered', answer: body.answer })) };
    return { body: inboxState };
  } });
  const inbox = inboxUi.mount('components/noah-standing-inbox.tsx');
  await inbox.tick(0);
  assert.match(inbox.text(), /^続けて任せている Agentあなたの番です/);
  assert.equal(inbox.find('a')[0].props.href, '/noah/engineering?personal=' + agentId);
  assert.match(inbox.text(inbox.find('a')[0]), /朝のまとめ係続けています次は .+未読 2 件/);
  await inbox.change(inbox.find('input')[0], '3万円まで');
  await inbox.submit(inbox.find('form')[0]);
  assert.deepEqual(posts(inboxUi.calls)[0].body, { action: 'answer', messageId: ask().id, revision: 1, answer: '3万円まで' });
  assert.doesNotMatch(inbox.text(), /あなたの番です/);
});

void test('memory: opening reads ?memory=1, "OK to remember" confirms only that note, delete one, delete all', async () => {
  let memory = [
    { path: 'owner-notes', text: '敬語で', writtenBy: 'owner', confirmed: true, updatedAt: NOW },
    { path: 'progress/kondate', text: '月曜まで決めた', writtenBy: 'agent', confirmed: true, updatedAt: NOW },
    { path: 'notes/allergy', text: 'えびが苦手', writtenBy: 'agent', confirmed: false, updatedAt: NOW },
    { path: 'last-result', text: '前の回の要約', writtenBy: 'system', confirmed: true, updatedAt: NOW },
    { path: 'reported', items: [{ title: '火曜の献立', at: NOW }], writtenBy: 'system', confirmed: true, updatedAt: NOW },
  ];
  const ui = screen({ now: NOW, localStorage: memoryStore(), fetch({ method, url, body }) {
    if (method === 'GET') {
      const params = new URL(url, 'https://noah.test').searchParams;
      assert.equal(params.get('personalAgentId'), agentId);
      return { body: view({ agents: [agent()], ...(params.get('memory') === '1' ? { memory } : {}) }) };
    }
    if (body.action === 'confirmNote') memory = memory.map(m => m.path === body.path ? { ...m, confirmed: true } : m);
    if (body.action === 'forget') memory = body.path ? memory.filter(m => m.path !== body.path) : [];
    return { body: view({ agents: [agent()] }) };
  } });
  const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId });
  await page.tick(0);
  assert.equal(ui.calls.filter(call => call.url.includes('memory=1')).length, 0, '開くまで、記憶を読まない');
  const details = page.find('details')[0];
  details.props.onToggle({ currentTarget: { open: true } });
  await page.flush();
  assert.match(page.text(), /えびが苦手/);
  assert.match(page.text(), /月曜まで決めた/);
  assert.match(page.text(), /火曜の献立/);
  assert.equal(page.find('textarea').at(-1).props.value, '敬語で');
  await page.click('覚えてよい');
  assert.deepEqual(posts(ui.calls).at(-1).body, { action: 'confirmNote', agentId, path: 'notes/allergy' });
  assert.equal(buttonExact(page, '覚えてよい'), undefined);
  const forgetProgress = page.find('button').filter(node => page.text(node) === '消す')[0];
  await page.press(forgetProgress);
  assert.deepEqual(posts(ui.calls).at(-1).body, { action: 'forget', agentId, path: 'progress/kondate' });
  assert.doesNotMatch(page.text(), /月曜まで決めた/);
  await page.click('全部消す');
  assert.deepEqual(posts(ui.calls).at(-1).body, { action: 'forget', agentId });
  assert.match(page.text(), /まだ何も覚えていません。/);
});

void test('pump: runs only while the flag is set and the page is visible, every 60 seconds, and stops when no Agent is on (or 404)', async () => {
  const document = { visibilityState: 'visible' };
  const localStorage = memoryStore({ [FLAG]: owner });
  let on = 2;
  const ui = screen({ now: NOW, localStorage, document, fetch({ method, url, body, headers }) {
    assert.equal(method, 'POST');
    assert.equal(url, '/api/noah/standing');
    assert.deepEqual(body, { action: 'pump' });
    assert.equal(headers[intent.OWNER_SCOPE_HEADER], owner);
    on -= 1;
    return { body: view({ agents: [agent({ state: on > 0 ? 'on' : 'paused', reason: on > 0 ? null : 'owner' })] }) };
  } });
  const page = ui.mount('components/noah-standing-pump.tsx');
  await page.tick(0);
  assert.equal(ui.calls.length, 1, '開いた時に 1 回');
  document.visibilityState = 'hidden';
  await page.tick(60_000);
  assert.equal(ui.calls.length, 1, '見えていない間は送らない');
  document.visibilityState = 'visible';
  await page.tick(60_000);
  assert.equal(ui.calls.length, 2);
  assert.equal(localStorage.getItem(FLAG), null, 'on の Agent が無くなったら、印を消す');
  await page.tick(5 * 60_000);
  assert.equal(ui.calls.length, 2, '印が消えた後は、通信しない');

  const closed = memoryStore({ [FLAG]: owner });
  const closedUi = screen({ now: NOW, localStorage: closed, document: { visibilityState: 'visible' }, fetch: () => ({ status: 404, body: { error: 'not_found' } }) });
  await closedUi.mount('components/noah-standing-pump.tsx').tick(3 * 60_000);
  assert.equal(closedUi.calls.length, 1, '404 で止まる');
  assert.equal(closed.getItem(FLAG), null);
});

void test('the inbox removes the flag when no Agent is on, and the personal screen never removes it (it sees only one Agent)', async () => {
  const localStorage = memoryStore({ [FLAG]: owner });
  const one = screen({ now: NOW, localStorage, fetch: () => ({ body: view({ agents: [agent({ state: 'paused', reason: 'owner' })] }) }) });
  await one.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId }).tick(0);
  assert.equal(localStorage.getItem(FLAG), owner);
  const all = screen({ now: NOW, localStorage, fetch: () => ({ body: view({ agents: [agent({ state: 'paused', reason: 'owner' })] }) }) });
  await all.mount('components/noah-standing-inbox.tsx').tick(0);
  assert.equal(localStorage.getItem(FLAG), null);
});

// 殻（components/noah-shell.tsx）は scripts/web-security-evidence.mjs の測定の入力なので、触らない。部品は殻の外のすぐ隣に置く。
void test('the pump sits next to the Noah shell in the Noah layout and the avoado.si home, never inside the shell', () => {
  const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const layout = source('app/noah/layout.tsx');
  assert.match(layout, /import NoahStandingPump from '@\/components\/noah-standing-pump';/);
  assert.ok(layout.includes('<NoahShell mode="public">{children}</NoahShell><NoahStandingPump />'), 'Noah の頁では、殻のすぐ後ろに置く');
  const home = source('components/os-home-entry.tsx');
  assert.match(home, /import NoahStandingPump from '\.\/noah-standing-pump';/);
  assert.ok(home.includes('<NoahShell mode="public"><NoahHome mode="public" /></NoahShell><NoahStandingPump />'), 'avoado.si のホームでも、殻のすぐ後ろに置く');
  assert.equal(source('components/noah-shell.tsx').includes('NoahStandingPump'), false, '殻には置かない');
  assert.equal(source('app/connect/device/page.tsx').includes('NoahStandingPump'), false, '短い間だけ開く頁には置かない');
});

// 漫画のコマの部品へ渡した値を見るための、差し替え。
const panelProps = () => { const seen = []; return { seen, './noah-work-panels': { NoahWorkPanels: props => { seen.push(props); return { type: 'work-panels', props: {}, key: null }; } } }; };
void test('続けて任せる画面: コマを状態の文より前に出し、今日の回数を渡す。看板と話の番号は渡さない', async () => {
  const { seen, ...stub } = panelProps();
  const ui = screen({ now: NOW, localStorage: memoryStore(), modules: stub, fetch: () => ({ body: view({ agents: [agent({ runsToday: 3 })], messages: [ask()] }) }) });
  const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId });
  await page.tick(0);
  const status = page.nodes(page.nodes().find(node => node.props['data-standing-state']));
  assert.equal(status.findIndex(node => node.type === 'work-panels') < status.findIndex(node => node.type === 'p'), true);
  const { run, ...others } = seen.at(-1);
  assert.deepEqual(others, {});
  assert.equal(run.today.runs, 3);
  assert.equal(run.steps[0].wait.reason, 'input', '答えを待つ質問がある時は、あなたの番');
  assert.notEqual(run.state, 'succeeded');
});

void test('「今すぐ動かす」「始める」を押した直後、返事が来る前に「始めた」のコマが出る。失敗したら消える（R-eve-work-panels-10）', async () => {
  for (const action of ['enable', 'runNow']) for (const ok of [true, false]) {
    let release, state = view({ agents: action === 'runNow' ? [agent()] : [] });
    const gate = new Promise(resolve => { release = resolve; });
    const ui = screen({ now: NOW, localStorage: memoryStore(), async fetch({ method, body }) {
      if (method === 'GET' || body.action === 'read') return { body: state };
      await gate;
      if (!ok) return { status: 409, body: { error: 'x' } };
      state = view({ agents: [agent({ running: true, runsToday: 2 })] });
      return { body: state };
    } });
    const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId, agentName: '朝のまとめ係', prompt: '毎朝まとめて' });
    await page.tick(0);
    let sending;
    if (action === 'enable') {
      await page.change(page.find('input').find(node => node.props.type === 'datetime-local'), '2026-11-22T09:00');
      checkbox(page).props.onChange({ target: { checked: true } });
      page.render();
      sending = page.submit(page.find('form')[0]);
    } else sending = page.press(buttonExact(page, '今すぐ動かす'));
    assert.deepEqual(page.find('figure').map(node => node.props['data-state']), ['now'], action);
    assert.match(page.text(), /始めた/);
    release(); await sending;
    assert.doesNotMatch(page.text(), /始めた|できた/);
    assert.equal(page.find('figure').length, action === 'enable' && !ok ? 0 : 1);
    if (ok) assert.match(page.text(), /今日 2 回目/);
    assert.equal(posts(ui.calls).filter(call => call.body.action === action).length, 1);
  }
});

void test('an ended earning Agent: changing the request says, before and after starting, that it leaves the earning goal', async () => {
  const ended = agent({ state: 'paused', reason: 'stopped', schedule: null, earnRequest: '稼ぐ準備を進める' });
  let state = view({ agents: [ended] });
  const ui = screen({ now: NOW, localStorage: memoryStore(), fetch({ method, body }) {
    if (method === 'GET') return { body: state };
    if (body.action === 'enable') state = view({ agents: [agent()] });
    return { body: body.action === 'enable' ? { ...state, result: { earnReleased: true } } : state };
  } });
  const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId, prompt: '稼ぐ準備を進める' });
  await page.tick(0);
  assert.doesNotMatch(page.text(), /稼ぐ目的から外れ/u, '同じ依頼なら、言わない');
  await page.change(page.find('textarea')[0], '毎日の献立を考えて');
  assert.match(page.text(), /この依頼で始めると、稼ぐ目的から外れます。/u);
  await page.change(page.find('input').find(node => node.props.type === 'datetime-local'), '2026-11-22T09:00');
  checkbox(page).props.onChange({ target: { checked: true } });
  page.render();
  await page.submit(page.find('form')[0]);
  assert.match(page.text(), /依頼が変わったので、稼ぐ目的から外れました。/u);
});
