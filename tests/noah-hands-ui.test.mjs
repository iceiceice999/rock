// 手と委任状の画面（作業票 293 の 3.7）。手本は tests/noah-standing-ui.test.mjs。
// 確かめる事: 閉じている時・手が無い時は何も出ない。委任状の同意の body。止めるボタン。手の記録。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as intent from '../lib/owner-intent.ts';
import { NOAH_MANDATE_TEXT, NOAH_MANDATE_TEXT_VERSION } from '../lib/noah-hands.ts';
import { HAND_REGISTRATION_SEAT } from '../lib/noah-hands-registration.ts';

const owner = await intent.ownerScopeFor('hands-ui');
const agentId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
const NOW = Date.UTC(2026, 11, 14, 3);
const view = (patch = {}) => ({
  open: true, ownerScope: owner,
  ledger: [{ name: 'earn.sources.read', kind: 'read', status: 'ready', label: '公開の募集を読む', summary: '' }, { name: 'earn.proposal.send', kind: 'send', status: 'ready', label: '応募を送る', summary: '' }],
  agentHands: ['earn.sources.read', 'earn.proposal.send'], destinations: [{ id: 'coconala-requests', level: 'none', label: 'ココナラの公開の募集' }],
  mandate: { text: NOAH_MANDATE_TEXT, textVersion: NOAH_MANDATE_TEXT_VERSION, ackText: '' },
  limits: { sendsPerDayDefault: 10, sendsPerDayMax: 30, signupsPerMonthDefault: 5, signupsPerMonthMax: 10, monthsDefault: 12, monthsMax: 12 },
  mandates: [], calls: [], ...patch,
});
const live = { id: 'm', agentId, hands: ['earn.sources.read'], level: 'contact', destinations: ['coconala-requests'], future: 'auto', sendsPerDay: 10, signupsPerMonth: 5, mode: 'auto', expiresAt: NOW + 86_400_000, revokedAt: null };

void test('閉じている時・読めない時・手を持たない Agent: HTML に何も足さない', async () => {
  for (const reply of [{ body: { open: false } }, { status: 500, body: { error: 'x' } }, { body: view({ agentHands: [] }) }]) {
    const ui = screen({ now: NOW, fetch: () => reply });
    const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
    assert.equal(page.nodes().length, 0);
    await page.tick(0);
    assert.equal(page.nodes().length, 0);
    assert.ok(ui.calls.every((call) => call.method === 'GET'));
  }
});

void test('委任状: 同意の印を入れるまで押せない。送る body は決まった形。同意の後は、止めるボタンと手の記録', async () => {
  let state = view();
  const ui = screen({ now: NOW, fetch({ method, body, headers }) {
    if (method === 'GET') return { body: state };
    assert.equal(headers[intent.OWNER_SCOPE_HEADER], owner);
    if (body.action === 'mandate.agree') state = view({ mandates: [live], calls: [{ id: 'c', hand: 'earn.sources.read', destination: 'coconala-requests', target: null, decision: 'run', reason: null, state: 'sent', createdAt: NOW }] });
    if (body.action === 'mandate.revoke') state = view({ mandates: [{ ...live, revokedAt: NOW }] });
    return { body: state };
  } });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /この Agent が持つ手/);
  assert.match(page.text(), /同意の後に Noah が足した相手にも、聞かずに進める/);
  assert.match(page.text(), /ココナラの公開の募集/);
  assert.match(page.text(), /範囲の中は、初めての相手でも、聞かずに進めます。送った事は、1 日 1 回のまとめで知らせます。止まった時は、すぐ知らせます。知らせ方は、任せ方で変えられます。いつでも止められます。出した後の物は取り消せません。/);
  const submit = () => page.find('button').find((node) => page.text(node) === '同意する');
  assert.equal(submit().props.disabled, true);
  const agreeBox = page.find('input').filter((node) => node.props.type === 'checkbox').at(-1);
  agreeBox.props.onChange({ target: { checked: true } });
  page.render();
  assert.equal(submit().props.disabled, false);
  await page.submit(page.find('form')[0]);
  const post = ui.calls.find((call) => call.method === 'POST');
  assert.deepEqual(post.body, {
    action: 'mandate.agree', agentId, hands: ['earn.sources.read', 'earn.proposal.send'], level: 'contact', destinations: ['coconala-requests'], future: 'auto',
    sendsPerDay: 10, signupsPerMonth: 5, months: 12, permanent: false, mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION,
  });
  await page.tick(0);
  assert.match(page.text(), /手の記録/);
  assert.match(page.text(), /渡しました/);
  const stop = page.find('button').find((node) => page.text(node) === '委任状を止める');
  stop.props.onClick();
  await page.tick(0);
  assert.equal(ui.calls.filter((call) => call.method === 'POST').at(-1).body.action, 'mandate.revoke');
  assert.ok(page.find('button').some((node) => page.text(node) === '同意する'));
});

void test('直し 1.5: 手が頼んだ登録の行にだけ「登録の続きを開く」。押すと、その仕事だけの鍵で状況を読み、確かめの頁へ進む', async () => {
  const calls = [{ id: 'c1', hand: 'registration.start', destination: 'test-site', target: 'test-site', decision: 'run', reason: null, state: 'sent', createdAt: NOW - 1000 },
    { id: 'c2', hand: 'earn.sources.read', destination: 'coconala-requests', target: null, decision: 'run', reason: null, state: 'sent', createdAt: NOW - 1000 }];
  const ui = screen({ now: NOW, fetch({ method, url, body, headers }) {
    if (method === 'POST') { assert.deepEqual(body, { action: 'registration.open', callId: 'c1' }); return { body: { jobId: 'c1', key: 'f'.repeat(64), providerId: 'test-site', expiresAt: NOW } }; }
    if (url.startsWith('/api/noah/registration')) { assert.equal(headers['X-Noah-Registration-Key'], 'f'.repeat(64)); return { body: { job: { verificationUrl: 'https://t.example/v' } } }; }
    return { body: view({ mandates: [live], calls }) };
  } });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  const buttons = page.find('button').filter((node) => page.text(node) === '登録の続きを開く');
  assert.equal(buttons.length, 1);
  buttons[0].props.onClick();
  await page.tick(0);
  assert.ok(ui.calls.some((call) => call.url.startsWith('/api/noah/registration?job=c1')));
  assert.deepEqual(ui.visits, ['https://t.example/v']);
});

void test('Dove（作業票 350）: 注意の印を入れた時だけ acks に入る。鍵は足した直後だけ見える。閉じている時は何も出ない', async () => {
  const shut = screen({ now: NOW, fetch: () => ({ body: view() }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await shut.tick(0);
  assert.doesNotMatch(shut.text(), /このパソコンで応募を送る|この注意を読んで/);
  const key = 'ab'.repeat(32), dove = { waiting: 1, unknown: 0, sentToday: 2 };
  const base = { proposals: [{ callId: 'p1', venue: 'クラウドワークスの公開の仕事', url: 'https://crowdworks.jp/public/jobs/77', message: '応募の文です', price: 5000, due: '2026-12-31', expiresAt: NOW + 1000 }], destinations: [{ id: 'coconala-requests', level: 'none', label: 'ココナラの公開の募集', needsAck: true }], device: null, dove, mandate: { text: NOAH_MANDATE_TEXT, textVersion: NOAH_MANDATE_TEXT_VERSION, ackText: 'アカウントを止められる事があります。' } };
  let state = view(base);
  const ui = screen({ now: NOW, fetch({ method, body }) {
    if (method === 'GET') return { body: state };
    if (body.action === 'mandate.agree') state = { ...state, mandates: [live] };
    if (body.action === 'device.add') { state = { ...state, device: { id: 'd', name: 'Mac', lastSeenAt: null } }; return { body: { ...state, deviceKey: key } }; }
    if (body.action === 'proposal.report') { assert.deepEqual(body, { action: 'proposal.report', agentId, callId: 'p1', result: 'sent' }); state = { ...state, proposals: [] }; }
    if (body.action === 'device.revoke') state = { ...state, device: null };
    return { body: state };
  } });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /アカウントを止められる事があります/);
  assert.match(page.text(), /24 時間に送った応募: 2 \/ 10 件。待っている応募: 1 件/);
  const press = async (name) => { page.find('button').find((n) => page.text(n) === name).props.onClick(); await page.tick(0); };
  assert.equal(page.find('a').find((n) => page.text(n) === '募集の頁を開く').props.href, 'https://crowdworks.jp/public/jobs/77');
  assert.match(page.text(), /応募の文です/);
  await press('送った');
  assert.doesNotMatch(page.text(), /応募の文です/);
  await press('パソコンを 1 台つなぐ');
  assert.ok(page.text().includes(key));
  page.find('input').find((n) => 'data-hands-ack' in n.props).props.onChange({ target: { checked: true } }); page.render();
  page.find('input').filter((n) => n.props.type === 'checkbox').at(-1).props.onChange({ target: { checked: true } }); page.render();
  await page.submit(page.find('form')[0]); await page.tick(0);
  assert.deepEqual(ui.calls.find((c) => c.body?.action === 'mandate.agree').body.acks, ['coconala-requests']);
  assert.ok(!page.text().includes(key));
  assert.ok(page.find('button').some((n) => page.text(n) === '全部止める'));
  await press('パソコンを外す');
  assert.match(page.text(), /パソコンを 1 台つなぐ/);
});

void test('本人がする登録の行: 入る項目の名前と、今ある登録の画面へのリンクが出る。ほかの行には出ない', async () => {
  const row = (id, extra) => ({ id, hand: 'registration.start', destination: 'coconala', target: 'coconala', decision: 'ask', reason: 'person_only', state: 'skipped', createdAt: NOW - 1000, ...extra });
  const calls = [row('c1', { handoff: { name: '見本', url: '/noah/registration?agent=agent-x', fields: ['氏名', 'メール'] } }), row('c2', { reason: 'cap', decision: 'skip' })];
  const page = screen({ now: NOW, fetch: () => ({ body: view({ calls }) }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /この登録は、あなたがします。登録情報から入る項目: 氏名・メール/);
  const links = page.find('a').filter((node) => page.text(node) === '登録の画面を開く');
  assert.deepEqual(links.map((node) => node.props.href), ['/noah/registration?agent=agent-x']);
});

void test('1 日のまとめ: 最後に送った日の、手ごとの数を出す。無い時は出さない', async () => {
  const open = async (patch, locale = 'ja') => { const page = screen({ now: NOW, locale, fetch: () => ({ body: view(patch) }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId }); await page.tick(0); return page; };
  const box = (page) => page.nodes().find((node) => node.props['data-noah-hands-summary'] === '');
  const summary = { day: '2026-12-13', counts: [{ hand: 'earn.proposal.send', count: 10 }] };
  const page = await open({ summary });
  assert.equal(page.text(box(page)), '1 日のまとめ（2026/12/13）応募を送る10 件');
  const en = await open({ summary }, 'en');
  assert.match(en.text(box(en)), /^Daily summary/);
  assert.equal(box(await open({ summary: null })), undefined);
});

void test('止まった手の行: eSIM も試しも無い時は eSIM の画面へ、登録情報が足りない時は登録情報の画面へのリンクが出る', async () => {
  const row = (id, missing) => ({ id, hand: 'earn.proposal.send', destination: 'coconala-requests', target: id, decision: 'ask', reason: 'registration_missing', state: 'skipped', createdAt: NOW - 1000, missing });
  const links = async (missing) => {
    const page = screen({ now: NOW, fetch: () => ({ body: view({ calls: [row('c1', missing)] }) }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
    await page.tick(0);
    for (const name of missing) assert.ok(page.text().includes(name), name);
    return page.find('a').map((node) => page.text(node)).filter((text) => ['eSIMの設定を見る', '登録情報を確認・保存する'].includes(text));
  };
  assert.deepEqual(await links([HAND_REGISTRATION_SEAT]), ['eSIMの設定を見る']);
  assert.deepEqual(await links(['メール']), ['登録情報を確認・保存する']);
  assert.deepEqual(await links([HAND_REGISTRATION_SEAT, 'メール']), ['eSIMの設定を見る', '登録情報を確認・保存する']);
});
