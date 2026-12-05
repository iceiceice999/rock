// 圏外の間のクラウドの依頼（送信待ち・同じ依頼 ID での送り直し・段）の試験。docs/services/noah-screenless.md の「タブを閉じたとき・ネットが切れたとき」。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import {
  createNoahCloudOffline, noahCloudAnswer, noahCloudStage,
  NOAH_CLOUD_OFFLINE_KEY, NOAH_CLOUD_OFFLINE_SCOPE_HEADER, NOAH_CLOUD_STAGE_COUNT,
} from '../components/noah-cloud-offline.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { createNoahCloudApi } from '../lib/noah-cloud-api.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT, NOAH_PERSONAL_TEXT_PURPOSE } from '../lib/noah-cloud-contract.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { NOAH_OFFLINE_MESSAGES } from '../lib/noah-i18n-offline.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const project = 'project-' + 'a'.repeat(64);
const item = (patch = {}) => ({ jobId: id(1), ownerScope: 'scope-a', projectId: project, connectionId: id(2), prompt: '春の展示会の担当を整理して', confirm: false, queuedAt: 1, attempts: 0, nextAt: 0, state: 'waiting', uncertain: false, ...patch });
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, String(value)); } };
}
/** 試験の台: 記録（localStorage の代わり）・時計・回線・サーバーの答え。 */
function device(handler = () => ({ body: {} }), options = {}) {
  let clock = Date.UTC(2026, 11, 4, 3), up = options.online ?? true;
  const calls = [], storage = options.storage ?? memoryStorage();
  const fetch = async (url, init = {}) => {
    const call = { url, method: init.method ?? 'GET', headers: { ...init.headers }, body: init.body ? JSON.parse(init.body) : undefined };
    calls.push(call);
    const reply = await Promise.resolve(handler(call, calls));
    if (reply instanceof Error) throw reply;
    return Response.json(reply.body ?? {}, { status: reply.status ?? 200 });
  };
  const book = createNoahCloudOffline({ storage: () => storage, fetch, now: () => clock, online: () => up, locks: () => options.locks, listen: () => () => {} });
  return { book, calls, storage, posts: () => calls.filter(call => call.method === 'POST'), advance: ms => { clock += ms; }, setOnline: value => { up = value; } };
}
const lost = () => Object.assign(new TypeError('Failed to fetch'), { name: 'TypeError' });

void test('the cloud steps are 1 accepted, 2 running, 3 finished; a request still on the device is 0', () => {
  assert.equal(NOAH_CLOUD_STAGE_COUNT, 3);
  for (const [state, stage] of [['queued', 1], ['running', 2], ['returned', 3], ['failed', 3], ['cancelled', 3], ['unknown', 3], [undefined, 0], [null, 0], ['waiting', 0], ['your_turn', 0]]) assert.equal(noahCloudStage(state), stage, String(state));
  assert.equal(NOAH_CLOUD_OFFLINE_SCOPE_HEADER, OWNER_SCOPE_HEADER, 'the queued send uses the same owner header as the panel');
});

void test('no answer (offline, cut, timeout) is told apart from an HTTP answer, and a caller abort still throws', async () => {
  const reply = response => async () => response;
  const fail = error => async () => { throw error; };
  assert.equal(await noahCloudAnswer(fail(lost()), '/x', {}), null);
  assert.equal(await noahCloudAnswer(fail(Object.assign(new Error('timed out'), { name: 'TimeoutError' })), '/x', {}), null);
  await assert.rejects(() => noahCloudAnswer(fail(Object.assign(new Error('aborted'), { name: 'AbortError' })), '/x', {}), /aborted/);
  assert.deepEqual(await noahCloudAnswer(reply(Response.json({ error: 'busy' }, { status: 503 })), '/x', {}), { status: 503, ok: false, json: true, data: { error: 'busy' } });
  assert.deepEqual(await noahCloudAnswer(reply(new Response('<html>Wi-Fi login</html>', { status: 200 })), '/x', {}), { status: 200, ok: true, json: false, data: {} });
});

void test('a request made offline stays on this device, survives reopening, and is never sent while offline', async () => {
  const d = device(() => assert.fail('nothing is sent while offline'), { online: false });
  d.book.put(item());
  assert.deepEqual(await d.book.flush(), { sent: [], confirm: [], rejected: [], offline: true });
  assert.equal(d.calls.length, 0);
  assert.deepEqual(d.book.queued('scope-a', project).map(entry => entry.jobId), [id(1)]);
  assert.deepEqual(d.book.queued('scope-b', project), [], 'another account never sees it');
  assert.deepEqual(d.book.queued('scope-a', 'project-' + 'b'.repeat(64)), [], 'another Agent never sees it');
  assert.deepEqual(d.book.queued('scope-a', project, 'eve-engineering'), [], 'an Eve consultation is a separate list');
  assert.deepEqual(d.book.summary(), { waiting: 1, continuing: 0 });
  // 開き直した画面（同じ端末の記録）でも残っている。
  const reopened = createNoahCloudOffline({ storage: () => d.storage, fetch: () => assert.fail(), now: () => 0, online: () => false, locks: () => undefined, listen: () => () => {} });
  assert.equal(reopened.queued('scope-a', project)[0].prompt, '春の展示会の担当を整理して');
  assert.ok(d.storage.map.get(NOAH_CLOUD_OFFLINE_KEY).includes(id(1)));
  d.book.remove(id(1));
  assert.deepEqual(d.book.queued('scope-a', project), []);
});

void test('reconnecting sends the same Job ID and content once, then records the accepted step', async () => {
  const d = device(call => call.method === 'GET'
    ? { body: { ownerScope: 'scope-a', jobs: [] } }
    : { status: 202, body: { ownerScope: 'scope-a', job: { id: call.body.jobId, state: 'queued' } } });
  d.book.put(item());
  const report = await d.book.flush();
  assert.deepEqual(report, { sent: [id(1)], confirm: [], rejected: [], offline: false });
  assert.deepEqual(d.calls.map(call => call.method), ['GET', 'POST']);
  assert.equal(d.calls[0].url, `/api/noah/cloud-agents?projectId=${project}`);
  const [post] = d.posts();
  assert.equal(post.headers[OWNER_SCOPE_HEADER], 'scope-a');
  assert.deepEqual(post.body, { action: 'start', projectId: project, jobId: id(1), connectionId: id(2), prompt: '春の展示会の担当を整理して', confirm: false });
  assert.deepEqual(d.book.queued('scope-a', project), []);
  assert.deepEqual(await d.book.flush(), { sent: [], confirm: [], rejected: [], offline: false });
  assert.equal(d.posts().length, 1, 'an accepted request is never sent again');
  assert.deepEqual(d.book.seen('scope-a', [{ id: id(1), state: 'returned' }]), [{ jobId: id(1), from: 1, to: 3 }], 'the accepted step was remembered');
});

void test('an Eve consultation keeps its purpose and language when it is sent later', async () => {
  const d = device(call => call.method === 'GET'
    ? { body: { ownerScope: 'scope-a', jobs: [] } }
    : { status: 202, body: { ownerScope: 'scope-a', job: { id: call.body.jobId, state: 'queued' } } });
  d.book.put(item({ projectId: NOAH_EVE_HERMES_PROJECT, purpose: 'eve-engineering', proposalLanguage: 'ja' }));
  await d.book.flush();
  assert.equal(d.calls[0].url, `/api/noah/cloud-agents?projectId=${NOAH_EVE_HERMES_PROJECT}&purpose=eve-engineering`);
  assert.deepEqual(d.posts()[0].body, { action: 'start', projectId: NOAH_EVE_HERMES_PROJECT, purpose: 'eve-engineering', jobId: id(1), connectionId: id(2), prompt: '春の展示会の担当を整理して', proposalLanguage: 'ja', confirm: false });
});

void test('a lost response keeps the same Job ID; the next attempt finds the accepted job and does not send again', async () => {
  let accepted = false;
  const d = device(call => {
    if (call.method === 'GET') return { body: { ownerScope: 'scope-a', jobs: accepted ? [{ id: id(1), state: 'running' }] : [] } };
    accepted = true; return lost(); // サーバーは受け付けたが、応答が端末に届かなかった。
  });
  d.book.put(item());
  assert.equal((await d.book.flush()).offline, true);
  const [kept] = d.book.queued('scope-a', project);
  assert.equal(kept.jobId, id(1)); assert.equal(kept.uncertain, true); assert.equal(kept.attempts, 1); assert.ok(kept.nextAt > 0);
  await d.book.flush();
  assert.equal(d.calls.length, 2, 'not resent before the retry time');
  d.advance(10_000);
  assert.deepEqual((await d.book.flush()).sent, [id(1)]);
  assert.deepEqual(d.calls.map(call => call.method), ['GET', 'POST', 'GET']);
  assert.deepEqual(d.book.queued('scope-a', project), []);
  assert.deepEqual(d.book.summary(), { waiting: 0, continuing: 1 }, 'the device now knows it continues in the cloud');
});

void test('a resend after a lost response repeats the exact same Job ID and body', async () => {
  let attempt = 0;
  const d = device(call => call.method === 'GET' ? { body: { ownerScope: 'scope-a', jobs: [] } } : (++attempt === 1 ? lost() : { status: 202, body: { ownerScope: 'scope-a', job: { id: call.body.jobId, state: 'queued' } } }));
  d.book.put(item());
  await d.book.flush();
  d.advance(60_000);
  await d.book.flush();
  const [first, second] = d.posts();
  assert.equal(second.body.jobId, id(1));
  assert.deepEqual(second.body, first.body);
  assert.deepEqual(d.book.queued('scope-a', project), []);
});

void test('a queued request of another account is not sent, and stays for that account', async () => {
  const d = device(call => (call.method === 'GET' ? { body: { ownerScope: 'scope-b', jobs: [] } } : assert.fail('must not send for another owner')));
  d.book.put(item());
  await d.book.flush();
  assert.equal(d.posts().length, 0);
  const [kept] = d.book.queued('scope-a', project);
  assert.equal(kept.state, 'waiting'); assert.equal(kept.attempts, 0); assert.ok(kept.nextAt >= 60_000);
});

void test('when the owner must confirm, the request waits; confirming sends the same Job ID with confirm', async () => {
  const d = device(call => {
    if (call.method === 'GET') return { body: { ownerScope: 'scope-a', jobs: [] } };
    return call.body.confirm ? { status: 202, body: { ownerScope: 'scope-a', job: { id: call.body.jobId, state: 'queued' } } } : { status: 409, body: { error: '毎回確認してください', confirmationRequired: true } };
  });
  d.book.put(item());
  assert.deepEqual((await d.book.flush()).confirm, [id(1)]);
  assert.equal(d.book.queued('scope-a', project)[0].state, 'confirm');
  assert.deepEqual(d.book.summary(), { waiting: 1, continuing: 0 }, 'still counted as waiting on the device');
  await d.book.flush();
  assert.equal(d.posts().length, 1, 'never sent again without the owner');
  d.book.confirm(id(1));
  assert.deepEqual((await d.book.flush()).sent, [id(1)]);
  const [, confirmed] = d.posts();
  assert.equal(confirmed.body.jobId, id(1)); assert.equal(confirmed.body.confirm, true);
});

void test('a rejection keeps the text unless the server recorded the failed Work, which the history shows', async () => {
  const kept = device(call => (call.method === 'GET' ? { body: { ownerScope: 'scope-a', jobs: [] } } : { status: 400, body: { error: '依頼と接続を確認してください。' } }));
  kept.book.put(item());
  assert.deepEqual((await kept.book.flush()).rejected, [id(1)]);
  const [rejected] = kept.book.queued('scope-a', project);
  assert.equal(rejected.state, 'rejected'); assert.equal(rejected.error, '依頼と接続を確認してください。'); assert.equal(rejected.prompt, '春の展示会の担当を整理して');
  assert.deepEqual(kept.book.summary(), { waiting: 0, continuing: 0 });
  await kept.book.flush(); assert.equal(kept.posts().length, 1, 'a rejected request is never sent automatically again');

  let posted = false;
  const recorded = device(call => {
    if (call.method === 'POST') { posted = true; return { status: 409, body: { error: 'もう一度接続してください。' } }; }
    return { body: { ownerScope: 'scope-a', jobs: posted ? [{ id: id(1), state: 'failed', error: 'もう一度接続してください。' }] : [] } };
  });
  recorded.book.put(item());
  assert.deepEqual((await recorded.book.flush()).rejected, [id(1)]);
  assert.deepEqual(recorded.book.queued('scope-a', project), []);
});

void test('server errors and unreadable answers are retried later with the same Job ID', async () => {
  let answer = { status: 503, body: { error: 'クラウドに接続できません。' } };
  const d = device(call => (call.method === 'GET' ? { body: { ownerScope: 'scope-a', jobs: [] } } : answer));
  d.book.put(item());
  await d.book.flush();
  let [kept] = d.book.queued('scope-a', project);
  assert.equal(kept.state, 'waiting'); assert.equal(kept.uncertain, true); assert.equal(kept.attempts, 1);
  d.advance(60_000); answer = { status: 202, body: { ownerScope: 'scope-a', job: { id: id(1), state: 'running' } } };
  await d.book.flush();
  [kept] = d.book.queued('scope-a', project);
  assert.equal(kept, undefined);
  assert.deepEqual(d.posts().map(call => call.body.jobId), [id(1), id(1)]);

  // 読んだ後にサインアウトされた（POST が 401）: 断られたのではないので、消さずに後で送る。
  const signedOut = device(call => (call.method === 'GET' ? { body: { ownerScope: 'scope-a', jobs: [] } } : { status: 401, body: { error: 'Noahを読み直して利用を開始してください。' } }));
  signedOut.book.put(item());
  assert.deepEqual(await signedOut.book.flush(), { sent: [], confirm: [], rejected: [], offline: false });
  const [waiting] = signedOut.book.queued('scope-a', project);
  assert.equal(waiting.state, 'waiting'); assert.equal(waiting.attempts, 1); assert.equal(waiting.error, undefined);
});

void test('two flushes at once send once, and a tab without the send lock does not send', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const d = device(async call => { if (call.method === 'POST') await gate; return call.method === 'GET' ? { body: { ownerScope: 'scope-a', jobs: [] } } : { status: 202, body: { ownerScope: 'scope-a', job: { id: id(1), state: 'queued' } } }; });
  d.book.put(item());
  const first = d.book.flush(), second = d.book.flush();
  assert.equal(first, second);
  release(); await first;
  assert.equal(d.posts().length, 1);

  const busy = { request: async (_name, options, run) => { assert.equal(options.ifAvailable, true); await run(null); } };
  const other = device(() => assert.fail('another tab is sending'), { locks: busy });
  other.book.put(item());
  await other.book.flush();
  assert.equal(other.calls.length, 0);
  assert.equal(other.book.queued('scope-a', project).length, 1);
});

void test('seen steps: first sight only records, later steps report how far it moved, and steps never go back', () => {
  const d = device();
  assert.deepEqual(d.book.seen('scope-a', [{ id: id(1), state: 'queued' }, { id: id(2), state: 'running' }]), []);
  assert.deepEqual(d.book.summary(), { waiting: 0, continuing: 2 });
  assert.deepEqual(d.book.seen('scope-a', [{ id: id(1), state: 'returned' }, { id: id(2), state: 'running' }]), [{ jobId: id(1), from: 1, to: 3 }]);
  assert.deepEqual(d.book.seen('scope-a', [{ id: id(1), state: 'running' }]), [], 'an older answer never moves a step back');
  assert.deepEqual(d.book.seen('scope-a', [{ id: id(1), state: 'returned' }]), []);
  assert.deepEqual(d.book.summary(), { waiting: 0, continuing: 1 });
  d.advance(25 * 3600_000);
  assert.deepEqual(d.book.summary(), { waiting: 0, continuing: 0 }, 'an old observation is not shown as continuing');
  // 別の本人で読んだ後は、その本人の数だけを出す。
  d.book.seen('scope-b', [{ id: id(3), state: 'queued' }]);
  assert.deepEqual(d.book.summary(), { waiting: 0, continuing: 1 });
});

void test('broken or foreign records are ignored, invalid requests are refused, and storage failures fall back to this tab', () => {
  for (const text of ['not json', '[]', JSON.stringify({ queue: [{ jobId: id(1) }, item({ state: 'sent' }), item({ prompt: '' })], seen: [{ scope: 'a', jobId: id(1), stage: 9, at: 1 }] })]) {
    const d = device(undefined, { storage: memoryStorage({ [NOAH_CLOUD_OFFLINE_KEY]: text }) });
    assert.deepEqual(d.book.queued('scope-a', project), []);
    assert.deepEqual(d.book.summary(), { waiting: 0, continuing: 0 });
  }
  const d = device();
  assert.throws(() => d.book.put(item({ jobId: '' })), /送信待ちの依頼を確認できません/);
  assert.throws(() => d.book.put(item({ purpose: 'other' })), /送信待ちの依頼を確認できません/);
  const full = { getItem: () => null, setItem: () => { throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); } };
  const tab = device(undefined, { storage: full });
  tab.book.put(item());
  assert.equal(tab.book.queued('scope-a', project).length, 1, 'kept for this tab when the device storage is full');
});

void test('with the real cloud API, a resend after a lost response never starts a second run', async t => {
  const f = fixture(t), origin = 'https://noah.test', owner = 'owner-a', scope = await ownerScopeFor(owner);
  const hermes = NOAH_CLOUD_PROFILES.hermes, records = new Map(), starts = [];
  const entry = { card: { id: NOAH_EVE_HERMES_PROJECT, feedbackId: NOAH_EVE_HERMES_PROJECT, href: hermes.repository, name: 'Hermes', sources: [] }, families: [] };
  const api = createNoahCloudApi({ db: f.db, now: f.time, receiptKey: crypto.randomUUID() + crypto.randomUUID(), authenticate: async () => owner, directory: async () => [entry], authorize: async () => {}, runtime: async input => {
    if (input.action === 'start') { starts.push(input.jobId); if (!records.has(input.jobId)) records.set(input.jobId, { id: input.jobId, profile: 'hermes', version: hermes.version, distribution: hermes.sha256, mode: 'run', state: 'queued', calls: 0 }); return Response.json(records.get(input.jobId)); }
    if (input.action === 'job') return records.has(input.jobId) ? Response.json(records.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
    return Response.json({ connection: { id: id(2), state: 'connected' } });
  } });
  let dropNextAnswer = false, clock = f.time();
  // ブラウザと同じく、同じ Noah からの POST には Origin が付く。
  const fetch = async (url, init = {}) => {
    const response = await api(new Request(origin + url, { ...init, headers: { ...init.headers, ...(init.method === 'POST' ? { Origin: origin } : {}) } }));
    if (dropNextAnswer && init.method === 'POST') { dropNextAnswer = false; throw lost(); }
    return response;
  };
  const shared = memoryStorage();
  const device1 = createNoahCloudOffline({ storage: () => shared, fetch, now: () => clock, online: () => true, locks: () => undefined, listen: () => () => {} });
  // 1. 圏外で 1 時間前に書いた依頼。サーバーは知らない。つながったら、その時に受け付ける。
  device1.put(item({ jobId: id(5), ownerScope: scope, projectId: NOAH_EVE_HERMES_PROJECT, queuedAt: clock - 3600_000 }));
  f.advance(3600_000); clock += 3600_000;
  assert.deepEqual((await device1.flush()).sent, [id(5)]);
  assert.deepEqual(starts, [id(5)]);
  // 2. 送った後に応答だけが失われた依頼。サーバーは受け付けている。
  device1.put(item({ jobId: id(6), ownerScope: scope, projectId: NOAH_EVE_HERMES_PROJECT, prompt: '別の依頼' }));
  dropNextAnswer = true;
  assert.equal((await device1.flush()).offline, true);
  assert.equal(device1.queued(scope, NOAH_EVE_HERMES_PROJECT)[0].uncertain, true);
  assert.deepEqual(starts, [id(5), id(6)]);
  clock += 10_000; f.advance(10_000);
  assert.deepEqual((await device1.flush()).sent, [id(6)], 'the history shows it was accepted');
  assert.deepEqual(starts, [id(5), id(6)], 'no second start was sent');
  // 3. 別のタブが、古い記録から同じ依頼を送ってしまっても、サーバーは同じ依頼として扱う（今の仕組み）。
  const response = await fetch('/api/noah/cloud-agents', { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify({ action: 'start', projectId: NOAH_EVE_HERMES_PROJECT, jobId: id(6), connectionId: id(2), prompt: '別の依頼', confirm: false }) });
  assert.equal(response.status, 202);
  assert.equal(new Set(starts).size, 2, 'each Job ID has one runtime record; a repeat start reuses it');
  assert.equal(records.size, 2);
  const changed = await fetch('/api/noah/cloud-agents', { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify({ action: 'start', projectId: NOAH_EVE_HERMES_PROJECT, jobId: id(6), connectionId: id(2), prompt: '内容を変えた依頼', confirm: false }) });
  assert.equal(changed.status, 409, 'the same Job ID with different content is refused');
  const works = f.sql.prepare("SELECT id FROM work_jobs WHERE user_id=? ORDER BY id").all(owner).map(row => row.id);
  assert.deepEqual(works, [id(5), id(6)]);
});

void test('every offline message has five translations and is used by the offline screens', () => {
  const sources = ['components/noah-cloud-agent.tsx', 'components/noah-tiger-game.tsx', 'components/noah-cloud-offline.ts'].map(file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')).join('\n');
  for (const [source, translations] of Object.entries(NOAH_OFFLINE_MESSAGES)) {
    assert.equal(NOAH_MESSAGES[source], translations, source);
    assert.equal(translations.length, 5, source);
    assert.ok(sources.includes(`'${source}'`), `unused message: ${source}`);
  }
  // 画面の t('…') の文は、全部が辞書にある（新しく足した 3 つの画面）。
  for (const file of ['noah-cloud-agent', 'noah-tiger-game', 'noah-browser-access']) {
    const tree = ts.createSourceFile(file, readFileSync(new URL(`../components/${file}.tsx`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    // t('…') と、t(条件 ? '…' : 条件 ? '…' : '…') の文を全部拾う。
    const literals = node => ts.isStringLiteral(node) ? [node.text] : ts.isConditionalExpression(node) ? [...literals(node.whenTrue), ...literals(node.whenFalse)] : ts.isParenthesizedExpression(node) ? literals(node.expression) : [];
    const visit = node => {
      if (ts.isCallExpression(node) && node.expression.getText(tree) === 't' && node.arguments[0]) {
        for (const text of literals(node.arguments[0])) if (/送信待ち|オフライン|段|端末|送らず|送る|戻す|トラで遊ぶ|Noahの画面|クラウドが受け付け/.test(text)) assert.ok(NOAH_MESSAGES[text], `${file}: ${text}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  for (const text of ['クラウド受付済み', '送信待ち', '送る前の確認', '送れませんでした', '送れませんでした。']) assert.ok(NOAH_MESSAGES[text]);
});

// 2026-12-05: 本人用の Agent（main の #199・#200）。読む時も送る時も personalAgentId を付け、その Agent の送信待ちだけに出す。
void test('a personal Agent request waits under that Agent only and is sent with its personalAgentId on the read and the start', async () => {
  const personal = 'b535ad77-8070-4019-9ed6-ba9ba224cd03', other = 'c535ad77-8070-4019-9ed6-ba9ba224cd03';
  const d = device(call => call.method === 'GET'
    ? { body: { ownerScope: 'scope-a', jobs: [] } }
    : { status: 202, body: { ownerScope: 'scope-a', job: { id: call.body.jobId, state: 'queued' } } });
  d.book.put(item({ projectId: NOAH_EVE_HERMES_PROJECT, personalAgentId: personal }));
  assert.equal(d.book.queued('scope-a', NOAH_EVE_HERMES_PROJECT, undefined, personal).length, 1);
  assert.deepEqual(d.book.queued('scope-a', NOAH_EVE_HERMES_PROJECT), [], 'not on the plain Hermes listing');
  assert.deepEqual(d.book.queued('scope-a', NOAH_EVE_HERMES_PROJECT, undefined, other), [], 'not on another personal Agent');
  assert.deepEqual(d.book.queued('scope-a', NOAH_EVE_HERMES_PROJECT, 'eve-engineering'), [], 'not on the Eve consultation');
  assert.deepEqual(d.book.summary(), { waiting: 1, continuing: 0 });
  assert.deepEqual((await d.book.flush()).sent, [id(1)]);
  assert.equal(d.calls[0].url, `/api/noah/cloud-agents?projectId=${NOAH_EVE_HERMES_PROJECT}&personalAgentId=${personal}`);
  assert.deepEqual(d.posts()[0].body, { action: 'start', projectId: NOAH_EVE_HERMES_PROJECT, personalAgentId: personal, jobId: id(1), connectionId: id(2), prompt: '春の展示会の担当を整理して', confirm: false });
  assert.throws(() => d.book.put(item({ personalAgentId: personal, purpose: 'eve-engineering' })), /送信待ちの依頼を確認できません/, 'a personal Agent request is never an Eve consultation');
});

void test('a request whose Agent is gone (the read answers 404) stops and keeps its text instead of retrying', async () => {
  const personal = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
  const d = device(call => (call.method === 'GET' ? { status: 404, body: { error: '自分のAgentが見つかりません。' } } : assert.fail('nothing is started for a missing Agent')));
  d.book.put(item({ projectId: NOAH_EVE_HERMES_PROJECT, personalAgentId: personal }));
  assert.deepEqual(await d.book.flush(), { sent: [], confirm: [], rejected: [id(1)], offline: false });
  const [kept] = d.book.queued('scope-a', NOAH_EVE_HERMES_PROJECT, undefined, personal);
  assert.equal(kept.state, 'rejected'); assert.equal(kept.error, '自分のAgentが見つかりません。'); assert.equal(kept.prompt, '春の展示会の担当を整理して');
  assert.deepEqual(d.book.summary(), { waiting: 0, continuing: 0 });
  d.advance(120_000);
  await d.book.flush();
  assert.equal(d.calls.length, 1, 'not read again');
});

void test('with the real cloud API, a personal Agent request sent again after a lost answer starts once and stays under that Agent', async t => {
  const f = fixture(t), origin = 'https://noah.test', owner = 'owner-a', scope = await ownerScopeFor(owner);
  const hermes = NOAH_CLOUD_PROFILES.hermes, records = new Map(), starts = [], personalAgentId = id(80);
  const store = personalAgents(f.db);
  const plan = { name: '引き継ぎメモ', summary: '担当と期限を抽出', input: 'メモ', outcome: '作業一覧', acceptance: '原文と一致', steps: [{ role: '抽出', output: '作業一覧' }] };
  await store.create(owner, store.record(personalAgentId, plan, plan.name), 32);
  const entry = { card: { id: NOAH_EVE_HERMES_PROJECT, feedbackId: NOAH_EVE_HERMES_PROJECT, href: hermes.repository, name: 'Hermes', sources: [] }, families: [] };
  const api = createNoahCloudApi({ db: f.db, now: f.time, receiptKey: crypto.randomUUID() + crypto.randomUUID(), freeRuntime: true, authenticate: async () => owner, directory: async () => [entry], authorize: async () => {}, runtime: async input => {
    if (input.action === 'start') { starts.push(input); if (!records.has(input.jobId)) records.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: 'hermes', version: hermes.version, distribution: hermes.sha256, mode: 'run', state: 'queued', calls: 0 }); return Response.json(records.get(input.jobId)); }
    if (input.action === 'job') return records.has(input.jobId) ? Response.json(records.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
    return Response.json({ connection: { id: id(2), state: 'connected' } });
  } });
  let dropNextAnswer = false, clock = f.time();
  const fetch = async (url, init = {}) => {
    const response = await api(new Request(origin + url, { ...init, headers: { ...init.headers, ...(init.method === 'POST' ? { Origin: origin } : {}) } }));
    if (dropNextAnswer && init.method === 'POST') { dropNextAnswer = false; throw lost(); }
    return response;
  };
  const shared = memoryStorage();
  const book = createNoahCloudOffline({ storage: () => shared, fetch, now: () => clock, online: () => true, locks: () => undefined, listen: () => () => {} });
  book.put(item({ jobId: id(85), ownerScope: scope, projectId: NOAH_EVE_HERMES_PROJECT, personalAgentId, prompt: '今日の引き継ぎメモ' }));
  dropNextAnswer = true;
  assert.equal((await book.flush()).offline, true);
  assert.equal(book.queued(scope, NOAH_EVE_HERMES_PROJECT, undefined, personalAgentId)[0].uncertain, true);
  clock += 10_000; f.advance(10_000);
  assert.deepEqual((await book.flush()).sent, [id(85)], 'the Agent history shows it was accepted');
  assert.equal(starts.length, 1, 'no second start was sent');
  assert.equal(starts[0].personalAgentId, personalAgentId);
  assert.equal(starts[0].purpose, NOAH_PERSONAL_TEXT_PURPOSE);
  assert.equal(starts[0].model, NOAH_CLOUD_MODEL);
  const read = async query => (await (await fetch('/api/noah/cloud-agents?' + new URLSearchParams(query))).json()).jobs.map(job => job.id);
  assert.deepEqual(await read({ projectId: NOAH_EVE_HERMES_PROJECT, personalAgentId }), [id(85)]);
  assert.deepEqual(await read({ projectId: NOAH_EVE_HERMES_PROJECT }), [], 'the plain Hermes history does not show a personal Agent request');
});
