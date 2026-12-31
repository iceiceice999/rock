// パッケージを動かす（task 126 の 3.3）の試験。lib/noah-package-run.ts（決まった手順）と lib/noah-package-run-api.ts（動かす所）。
// 世界は、台帳・合成の接続先 3 つ・本番と同じ migration の表（tests/fixtures/noah/connect-world.mjs）。棚の作りは tests/noah-shelf-packages-home.test.mjs と同じ。
// 確かめる事: 「始める」1 回で、役割の順に頼み、前の成果を次の入力にする。人が押す所で止まる。途中で失敗しても成果を残す。同じ Agent は 2 回まで、だめなら次の候補。
// 二度押しで、もう 1 つ始めない。工程ごとの成果は、依頼の Work に保存され、本人が開ける。応答に接続先の host は入らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahBrowserRequestAllowed } from '../lib/noah-browser-session.ts';
import { noahToolForm, noahToolSha256 } from '../lib/noah-form.ts';
import { createNoahPackageRunApi } from '../lib/noah-package-run-api.ts';
import {
  noahFirstUrl, noahHandoffKey, noahPackageRun, noahRunAfterAttempt, noahRunAsked, noahRunFailure, noahStepInput, NOAH_PACKAGE_RUN_LIMITS,
} from '../lib/noah-package-run.ts';
import { createNoahShelfApi } from '../lib/noah-shelf-api.ts';
import { NOAH_ASSEMBLY_ALTERNATE_HITS, assembleNoahPackages, noahPackageType } from '../lib/noah-shelf-assembly.ts';
import { parseNoahPackage, parseNoahShelfFlags } from '../lib/noah-shelf.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { readFileSync } from 'node:fs';
import * as askView from '../lib/noah-ask-view.ts';
import * as botNotice from '../lib/noah-bot-notice.ts';
import * as formLib from '../lib/noah-form.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import * as profileContract from '../lib/noah-profile-contract.ts';
import * as readyView from '../lib/noah-ready-view.ts';
import * as shelfView from '../lib/noah-shelf-view.ts';
import * as workPanels from '../lib/noah-work-panels.ts';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf, uuid, OPEN, ORIGIN } from './fixtures/noah/connect-world.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const REVIEWER = 'reviewer-a', USER = 'user-a';
const CHAINS_OPEN = { ...OPEN, NOAH_SHELF_PUBLIC: 'true', NOAH_SHELF_CHAINS: 'true' };
const lookup = tool('lookup', true, { description: 'Searches the web.', inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', maxLength: 200 } } } });
const readPage = tool('read_page', true, { description: 'Reads one page as Markdown.', inputSchema: { type: 'object', required: ['url'], properties: { url: { type: 'string', maxLength: 2000 } } } });
const saveNote = tool('save_note', false, { description: 'Saves a note.', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string', maxLength: 4000 } } } });
const fetchPage = tool('fetch_page', true, { description: 'Fetches a page.', inputSchema: { type: 'object', required: ['url'], properties: { url: { type: 'string' } } } });
const shaOf = (definition) => noahToolSha256({ name: definition.name, description: definition.description ?? '', inputSchema: definition.inputSchema, readOnly: definition.annotations?.readOnlyHint === true });
const TYPE = noahPackageType('pkg:eve-shirabe-gakushu');
const FOUND = 'Title: A\nURL: https://example.org/a\nSnippets: 保育園の申し込み';

/** Eve が組む型（調べ学習）と同じ文と札で、Agent 1 の lookup → 2 つ目の工程（既定は Agent 2 の read_page）をつなぐカード。 */
function card(id = TYPE.id, second = { ref: { kind: 'family', familyId: familyId(2), tool: 'read_page' } }) {
  return {
    schema: 'noah-package/1', id, shelf: TYPE.shelf, topic: TYPE.topic, title: TYPE.title, promise: TYPE.promise, give: TYPE.give, get: TYPE.get,
    have: ['topic'], want: 'cited-text',
    steps: [
      { ref: { kind: 'family', familyId: familyId(1), tool: 'lookup' }, consumes: ['topic'], produces: 'cited-report', ownerMinutes: 1 },
      { consumes: ['cited-report'], produces: 'cited-text', ownerMinutes: 0, ...second },
    ],
    checks: TYPE.checks.map((check) => ({ ...check })), position: TYPE.position, status: 'draft', revision: 1,
  };
}

/**
 * 審査者が Agent 1・2・3 へつなぎ、1 と 2 を 1 回ずつ動かして成果が返った世界。調べ学習のカードを置いて確かめる（つなぐ切り替えが開いているので、棚に載る）。
 * behavior で、相手の道具の返し方を変える（既定は成功）。before・before1 は、相手が要求を受けた時に待たせる。準備の頼みが済んだ後に入れる（after）。
 */
async function setup(t, after = {}) {
  const behavior = {};
  const servers = {
    [hostOf(1)]: mcpServer({ tools: [lookup], before: (body) => behavior.before1?.(body), call: (params) => behavior.one?.(params) ?? { content: [{ type: 'text', text: FOUND }] } }),
    [hostOf(2)]: mcpServer({ tools: [readPage, saveNote], before: (body) => behavior.before?.(body), call: (params) => behavior.two?.(params) ?? { content: [{ type: 'text', text: `# ${params.arguments.url ?? 'note'}\n本文` }] } }),
    [hostOf(3)]: mcpServer({ tools: [fetchPage], call: (params) => behavior.three?.(params) ?? { content: [{ type: 'text', text: `fetched ${params.arguments.url}` }] } }),
  };
  const w = await world(t, servers, { reviewers: [REVIEWER], env: CHAINS_OPEN });
  const waiting = [];
  const reviewer = w.as(REVIEWER, { waitUntil: (work) => { waiting.push(work); } });
  for (const [n, definition, input] of [[1, lookup, { query: '準備' }], [2, readPage, { url: 'https://example.org/setup' }], [3, null, null]]) {
    assert.equal((await reviewer.connect(familyId(n), uuid(n))).body.state, 'connected');
    if (!definition) continue;
    const asked = await reviewer.ask({ id: uuid(100 + n), connectionId: uuid(n), form: { tool: definition.name, toolSha256: await shaOf(definition), input }, screen: 'narrow' });
    assert.equal(asked.status, 202, JSON.stringify(asked.body));
    await Promise.all(waiting.splice(0));
    w.f.advance(61_000);
  }
  const operator = createNoahShelfApi({ ...w.as(REVIEWER).deps, shelfFlags: parseNoahShelfFlags(CHAINS_OPEN) });
  const post = async (body) => (await operator(new Request(`${ORIGIN}/api/noah/shelf`, { method: 'POST', body: JSON.stringify(body),
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(REVIEWER) } }))).json();
  assert.equal((await post({ action: 'put', package: card(), revision: null })).revision, 1);
  assert.equal((await post({ action: 'verify', id: TYPE.id, revision: 1 })).listed, true);
  w.clear();
  Object.assign(behavior, after);
  return { w, post, behavior };
}

/** その人として、パッケージの実行の入口を呼ぶ。waitUntil を渡すと、応答の後の仕事を預かる（渡さなければ、その場で終える）。 */
function runs(w, who, config = {}) {
  const { deps } = w.as(who, config);
  const api = createNoahPackageRunApi({ ...deps, shelfFlags: parseNoahShelfFlags(config.env ?? CHAINS_OPEN), sleep: async (ms) => { w.f.advance(ms); } });
  const send = async (handler, method, path, body, headers = {}) => {
    const base = method === 'GET' ? {} : { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(who) };
    const response = await handler(new Request(ORIGIN + path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }), headers: { ...base, ...headers } }));
    return { status: response.status, body: await response.json() };
  };
  return {
    start: (body, headers) => send(api.collection, 'POST', '/api/noah/package-runs', body, headers),
    memory: id => send(api.collection, 'GET', '/api/noah/package-runs?memory=accepted&package=' + encodeURIComponent(id)),
    latest: (id) => send(api.collection, 'GET', `/api/noah/package-runs?package=${encodeURIComponent(id)}`),
    get: (id) => send((request) => api.item(request, id), 'GET', `/api/noah/package-runs/${id}`),
    act: (id, body, headers) => send((request) => api.item(request, id), 'POST', `/api/noah/package-runs/${id}`, body, headers),
  };
}
/** 画面と同じに続ける: 応答の後に続けてよい時間を過ぎた分は、少し待っては「進める」を送る。 */
async function settle(w, api, id, rounds = 8) {
  let view = (await api.get(id)).body;
  for (let round = 0; round < rounds && view.state === 'running'; round++) {
    w.f.advance(NOAH_PACKAGE_RUN_LIMITS.busyMs);
    view = (await api.act(id, { action: 'advance' })).body;
  }
  return view;
}
const startBody = async (id, connectionId, query = '保育園 申し込み', packageId = TYPE.id) => ({ id, packageId, connectionId, form: { tool: 'lookup', toolSha256: await shaOf(lookup), input: { query } } });
const calls = (w, n) => w.servers[hostOf(n)].log.filter((request) => request.rpc === 'tools/call').map((request) => request.body.params);
const afterAttempt = (run, at, outcome) => noahRunAfterAttempt(run, at, { askId: run.steps[run.current].attempts.at(-1)?.askId, ...outcome });
const askIdOf = (href) => decodeURIComponent(href.split('/').pop());
async function connectUser(w, ...agents) {
  const user = w.as(USER);
  for (const n of agents) assert.equal((await user.connect(familyId(n), uuid(10 + n))).body.state, 'connected');
  return user;
}

void test('始める 1 回で、役割の順に頼み、前の成果の最初の URL を次の入力にする。工程ごとの成果は依頼の Work に残り、本人が開ける', async (t) => {
  const { w } = await setup(t);
  const user = await connectUser(w, 1, 2);
  const started = await runs(w, USER).start(await startBody(uuid(500), uuid(11)));
  assert.equal(started.status, 202, JSON.stringify(started.body));
  const run = started.body;
  assert.deepEqual([run.id, run.state, run.current, run.packageId, run.packageRevision, run.title], [uuid(500), 'succeeded', 2, TYPE.id, 2, TYPE.title]);
  assert.deepEqual(run.steps.map((step) => [step.role, step.agent.name, step.tool, step.state]), [['調べる', 'Agent 1', 'lookup', 'succeeded'], ['読む', 'Agent 2', 'read_page', 'succeeded']]);
  // 送った物: 1 つ目は本人が入れた物、2 つ目は前の工程の成果の最初の URL。相手が受けた入力も、その通り。
  assert.deepEqual(calls(w, 1).map((call) => call.arguments), [{ query: '保育園 申し込み' }]);
  assert.deepEqual(calls(w, 2).map((call) => [call.name, call.arguments]), [['read_page', { url: 'https://example.org/a' }]]);
  assert.deepEqual(run.steps.map((step) => step.attempts.map((item) => item.sent)), [['query: 保育園 申し込み'], ['url: https://example.org/a']]);
  assert.equal(run.steps[1].output.excerpt, '# https://example.org/a\n本文');
  assert.deepEqual(run.usage, { calls: 2, chargeMinor: 0 });
  // 成果の正本は、工程ごとの依頼の Work。本人が開ける（/noah/tasks/<依頼の ID> の画面と同じ入口）。
  for (const [index, text] of [[0, FOUND], [1, '# https://example.org/a\n本文']]) {
    const opened = await user.askGet(askIdOf(run.steps[index].output.href));
    assert.equal(opened.status, 200);
    assert.equal(opened.body.result.text, text);
  }
  // 1 回の実行は Work 1 件（同じ登録版の、始めた時の工程のまま）。
  const work = w.work(uuid(500));
  assert.deepEqual([work.templateId, work.status, work.noahPackageRun.state, work.noahPackageRun.packageRevision], ['noah-package-run', 'review', 'succeeded', 2]);
  // 応答に、接続先の host と、照合の hash は入らない。
  const text = JSON.stringify(run);
  for (const secret of [hostOf(1), hostOf(2), await shaOf(lookup)]) assert.ok(!text.includes(secret), secret);
  // パッケージの中の画面が読む「本人の新しい実行」。
  assert.equal((await runs(w, USER).latest(TYPE.id)).body.run.id, uuid(500));
  assert.equal((await runs(w, 'user-b').latest(TYPE.id)).body.run, null);
});

void test('二度押し: 同じ操作 ID は同じ実行を返し、別の ID でも、終わっていない同じカードの実行を開く（依頼は増えない）', async (t) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { w } = await setup(t, { before1: async (body) => { if (body?.method === 'tools/call') await gate; } });
  await connectUser(w, 1, 2);
  const pending = [];
  const api = runs(w, USER, { waitUntil: (work) => { pending.push(work); } });
  const first = await api.start(await startBody(uuid(500), uuid(11)));
  assert.deepEqual([first.status, first.body.state, first.body.steps[0].state], [202, 'running', 'running']);
  const again = await api.start(await startBody(uuid(500), uuid(11)));
  assert.deepEqual([again.status, again.body.id], [200, uuid(500)]);
  const other = await api.start(await startBody(uuid(501), uuid(11)));
  assert.deepEqual([other.status, other.body.id, other.body.opened], [200, uuid(500), true]);
  // 同じ ID で中身を変えた要求は、断る。
  assert.equal((await api.start({ ...(await startBody(uuid(500), uuid(11))), packageId: 'pkg:other-card' })).status, 409);
  release();
  await Promise.all(pending.splice(0));
  assert.equal((await api.get(uuid(500))).body.state, 'succeeded');
  assert.equal(w.asked('owner_id=?', USER).length, 2, '依頼は工程の数だけ');
  assert.equal(w.f.sql.prepare("SELECT COUNT(*) AS n FROM work_jobs WHERE id=?").get(uuid(501)).n, 0);
});

void test('前提が足りない時: つないでいない Agent と、つなぐ所を返し、実行も依頼も作らない。切り替えが閉じていれば始められない', async (t) => {
  const { w } = await setup(t);
  await connectUser(w, 1);
  const refused = await runs(w, USER).start(await startBody(uuid(500), uuid(11)));
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body.needs, [{ step: 1, agent: { id: familyId(2), name: 'Agent 2' }, tool: 'read_page',
    href: `/noah/ready/agent?id=${encodeURIComponent(familyId(2))}&tool=read_page&from=pkg%3Aeve-shirabe-gakushu` }]);
  assert.equal(w.asked('owner_id=?', USER).length, 0);
  assert.equal(w.work(uuid(500)), null);
  // つなぐ切り替え（NOAH_SHELF_CHAINS）が閉: 工程をつなぐカードは棚に無いので、始められない。依頼の切り替えが閉: 始められない。
  assert.equal((await runs(w, USER, { env: { ...OPEN, NOAH_SHELF_PUBLIC: 'true' } }).start(await startBody(uuid(501), uuid(11)))).status, 404);
  assert.equal((await runs(w, USER, { env: { NOAH_INTAKE_PUBLIC: 'true', NOAH_SHELF_PUBLIC: 'true', NOAH_SHELF_CHAINS: 'true' } }).start(await startBody(uuid(502), uuid(11)))).status, 503);
  // 最初の工程の道具・接続がカードと違う要求は、断る。
  await connectUser(w, 2);
  assert.equal((await runs(w, USER).start({ ...(await startBody(uuid(503), uuid(12))) })).status, 409);
});

void test('読み取りだけでない道具の最初の 1 回は、送る物を見せて止まり、本人が確かめて押すと続く', async (t) => {
  const { w, post } = await setup(t);
  assert.equal((await post({ action: 'put', package: card('pkg:run-note', { ref: { kind: 'family', familyId: familyId(2), tool: 'save_note' } }), revision: null })).revision, 1);
  // 審査者は、確かめる前の下書きも動かせる（動かして確かめるため）。
  const api = runs(w, REVIEWER);
  const started = await api.start(await startBody(uuid(600), uuid(1), '調べる語', 'pkg:run-note'));
  assert.equal(started.status, 202, JSON.stringify(started.body));
  const waiting = started.body;
  assert.deepEqual([waiting.state, waiting.current, waiting.steps[1].state, waiting.steps[1].wait.reason], ['waiting', 1, 'waiting', 'confirm']);
  assert.equal(waiting.steps[1].wait.sent, `text: ${FOUND.replace(/\n/gu, ' ')}`);
  assert.deepEqual(calls(w, 2), [], '押すまで、相手へ送らない');
  // 古い版で押しても、通らない。
  assert.equal((await api.act(uuid(600), { action: 'confirm', revision: waiting.revision - 1 })).status, 409);
  const confirmed = await api.act(uuid(600), { action: 'confirm', revision: waiting.revision });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.equal(confirmed.body.state, 'succeeded');
  assert.deepEqual(calls(w, 2).map((call) => [call.name, call.arguments]), [['save_note', { text: FOUND }]]);
  // 確かめた記録（名前と定義の hash の組）が、接続に残る。次の実行では止まらない。
  assert.ok(JSON.parse(w.rows('id=?', uuid(2))[0].confirmed_tools_json).some((item) => item.name === 'save_note'));
});

void test('同じ Agent を 2 回まで試し、だめなら次の候補に替えて再開する（成果は残す）', async (t) => {
  const { w, post } = await setup(t, { two: () => ({ isError: true, content: [{ type: 'text', text: '読めませんでした。' }] }) });
  const alternate = card('pkg:run-alt', { ref: { kind: 'family', familyId: familyId(2), tool: 'read_page' }, alternates: [{ familyId: familyId(3), tool: 'fetch_page' }] });
  assert.equal((await post({ action: 'put', package: alternate, revision: null })).revision, 1);
  const done = await runs(w, REVIEWER).start(await startBody(uuid(700), uuid(1), '調べる語', 'pkg:run-alt'));
  assert.equal(done.status, 202, JSON.stringify(done.body));
  const step = done.body.steps[1];
  assert.equal(done.body.state, 'succeeded');
  assert.deepEqual(step.candidates.map((item) => item.id), [familyId(2), familyId(3)]);
  assert.deepEqual([step.candidate, step.agent.id, step.tool], [1, familyId(3), 'fetch_page']);
  assert.deepEqual(step.attempts.map((item) => [item.candidate, item.state]), [[0, 'failed'], [0, 'failed'], [1, 'succeeded']]);
  assert.equal(step.attempts[0].error, '読めませんでした。');
  assert.equal(calls(w, 2).length, NOAH_PACKAGE_RUN_LIMITS.attemptsPerAgent, '同じ Agent は 2 回まで');
  assert.deepEqual(calls(w, 3).map((call) => call.arguments), [{ url: 'https://example.org/a' }]);
  assert.equal(done.body.steps[0].output.excerpt, FOUND, '1 つ目の成果は残る');
});

void test('次の候補につないでいない時は、つなぐ所を見せて止まり、つないだら続く。候補が無ければ、成果を残して終える', async (t) => {
  const { w, post } = await setup(t, { two: () => ({ isError: true, content: [{ type: 'text', text: '読めませんでした。' }] }) });
  const alternate = card('pkg:run-alt', { ref: { kind: 'family', familyId: familyId(2), tool: 'read_page' }, alternates: [{ familyId: familyId(3), tool: 'fetch_page' }] });
  assert.equal((await post({ action: 'put', package: alternate, revision: null })).revision, 1);
  // 本人（審査者ではない人）は下書きを始められない。審査者が、Agent 3 を切ってから始める。
  assert.equal((await runs(w, USER).start(await startBody(uuid(701), uuid(11), '語', 'pkg:run-alt'))).status, 404);
  const reviewer = w.as(REVIEWER);
  assert.equal((await reviewer.act(uuid(3), 'disconnect', w.rows('id=?', uuid(3))[0].revision)).status, 200);
  const api = runs(w, REVIEWER);
  const stopped = await api.start(await startBody(uuid(702), uuid(1), '語', 'pkg:run-alt'));
  const wait = stopped.body.steps[1].wait;
  assert.deepEqual([stopped.body.state, wait.reason, wait.href, stopped.body.advance], ['waiting', 'connect',
    `/noah/ready/agent?id=${encodeURIComponent(familyId(3))}&tool=fetch_page&from=pkg%3Arun-alt`, false]);
  assert.match(wait.message, /Agent 3 に、まだつないでいません/u);
  assert.deepEqual(calls(w, 3), []);
  // つなぐと、画面が「進める」を送ってよい印が付き、送ると続く。
  assert.equal((await reviewer.connect(familyId(3), uuid(33))).body.state, 'connected');
  assert.equal((await api.get(uuid(702))).body.advance, true);
  const resumed = await api.act(uuid(702), { action: 'advance' });
  assert.equal(resumed.body.state, 'succeeded', JSON.stringify(resumed.body));
  assert.equal(calls(w, 3).length, 1);
  // 候補が無いカード（調べ学習。棚に載っている物）: 2 回だめなら、1 つ目の成果を残して終える。
  assert.equal((await api.start(await startBody(uuid(703), uuid(1), '語'))).status, 202);
  const failed = await settle(w, api, uuid(703));
  assert.deepEqual([failed.state, failed.steps[0].state, failed.steps[1].state], ['failed', 'succeeded', 'failed']);
  assert.match(failed.error, /^読めませんでした。（ここまでの成果は残してあります。）$/u);
  assert.equal(failed.steps[0].output.excerpt, FOUND);
  assert.equal(calls(w, 2).length, 2 * NOAH_PACKAGE_RUN_LIMITS.attemptsPerAgent, '2 回の実行で、Agent 2 へは 2 回ずつ');
  assert.equal(w.work(uuid(703)).status, 'review');
});

void test('前の成果から送る物を取り出せない時は、本人に入れてもらう（推し量って入れない）', async (t) => {
  const { w } = await setup(t, { one: () => ({ content: [{ type: 'text', text: '見つかりませんでした。' }] }) });
  await connectUser(w, 1, 2);
  const api = runs(w, USER);
  const stopped = await api.start(await startBody(uuid(800), uuid(11)));
  const wait = stopped.body.steps[1].wait;
  assert.deepEqual([stopped.body.state, wait.reason, wait.connectionId, wait.tool], ['waiting', 'input', uuid(12), 'read_page']);
  assert.match(wait.message, /https の URL がありませんでした/u);
  assert.deepEqual(calls(w, 2), []);
  const given = await api.act(uuid(800), { action: 'input', revision: stopped.body.revision, input: { url: 'https://example.org/b' }, toolSha256: await shaOf(readPage) });
  assert.equal(given.body.state, 'succeeded', JSON.stringify(given.body));
  assert.deepEqual(calls(w, 2).map((call) => call.arguments), [{ url: 'https://example.org/b' }]);
});

void test('止める: 進んでいる頼みは止める事を頼み、届いた成果は採らない。次の工程は始めない。1 つ目の成果は残す', async (t) => {
  let reached, release;
  const atCall = new Promise((resolve) => { reached = resolve; }), gate = new Promise((resolve) => { release = resolve; });
  const { w } = await setup(t, { before: async (body) => { if (body?.method === 'tools/call') { reached(); await gate; } } });
  await connectUser(w, 1, 2);
  const pending = [];
  const api = runs(w, USER, { waitUntil: (work) => { pending.push(work); } });
  assert.equal((await api.start(await startBody(uuid(900), uuid(11)))).status, 202);
  await atCall;
  const running = (await api.get(uuid(900))).body;
  assert.deepEqual([running.current, running.steps[1].state], [1, 'running']);
  const asked = await api.act(uuid(900), { action: 'stop', revision: running.revision });
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  assert.equal(asked.body.stopRequested, true);
  release();
  await Promise.all(pending.splice(0));
  const stopped = (await api.get(uuid(900))).body;
  assert.deepEqual([stopped.state, stopped.steps[0].state, stopped.steps[1].state, stopped.steps[1].output], ['stopped', 'succeeded', 'failed', null]);
  assert.equal(stopped.steps[0].output.excerpt, FOUND);
  assert.equal(w.work(uuid(900)).status, 'cancelled');
});

void test('入口: 同じ Noah の画面から・始めた本人だけ。別の本人の実行は見えない。ブラウザの本人で使える道は、この 2 つだけ', async (t) => {
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const api = runs(w, USER);
  const body = await startBody(uuid(950), uuid(11));
  assert.equal((await api.start(body, { Origin: 'https://attacker.test' })).status, 403);
  assert.equal((await api.start(body, { 'X-Rock-Owner-Scope': 'owner-v1:' + '0'.repeat(64) })).status, 409);
  assert.equal((await api.start({ ...body, extra: 1 })).status, 400);
  assert.equal((await api.start(body)).status, 202);
  assert.equal((await runs(w, 'user-b').get(uuid(950))).status, 404);
  assert.equal((await api.act(uuid(950), { action: 'nope', revision: 1 })).status, 400);
  assert.equal((await api.act(uuid(950), { action: 'confirm' })).status, 400, '本人が押す操作は版が要る');
  const request = (path, method) => new Request(`https://avoado.si${path}`, { method });
  for (const method of ['GET', 'POST']) {
    assert.equal(noahBrowserRequestAllowed(request('/api/noah/package-runs', method)), true);
    assert.equal(noahBrowserRequestAllowed(request(`/api/noah/package-runs/${uuid(950)}`, method)), true);
  }
  assert.equal(noahBrowserRequestAllowed(request('/api/noah/package-runs', 'DELETE')), false);
  assert.equal(noahBrowserRequestAllowed(request(`/api/noah/package-runs/${uuid(950)}/x`, 'GET')), false);
  assert.equal(noahBrowserRequestAllowed(request('/api/noah/package-runs/not-an-id', 'GET')), false);
});

void test('受け渡しの取り出し: 最初の https の URL・その host・同じ名前の ID（JSON と「名前: 値」の行）・文', () => {
  assert.equal(noahFirstUrl('Title: A\nURL: https://benesse.jp/kosodate/202010/20201005-5.html\nAcquired: 2026'), 'https://benesse.jp/kosodate/202010/20201005-5.html');
  assert.equal(noahFirstUrl('出典（https://www.mhlw.go.jp/content/001772809.pdf）。'), 'https://www.mhlw.go.jp/content/001772809.pdf');
  assert.equal(noahFirstUrl('[A](https://example.org/a). See http://plain.example.org and https://example.org/b.'), 'https://example.org/a');
  assert.equal(noahFirstUrl('http://insecure.example.org だけ'), null);
  const kikaret = JSON.stringify({ query: 'さくら保育園', result_count: 2, results: [{ facility_id: 'b2962af3-8a62-4907-b4f4-3bd1bbb5883a', name: '葛西駅前さくら保育園' }, { facility_id: 'second' }] }, null, 2);
  assert.equal(noahHandoffKey('facility_id', kikaret), 'b2962af3-8a62-4907-b4f4-3bd1bbb5883a');
  assert.equal(noahHandoffKey('facilityId', kikaret), 'b2962af3-8a62-4907-b4f4-3bd1bbb5883a', '書き方の違う同じ名前');
  assert.equal(noahHandoffKey('id', JSON.stringify({ items: [{ id: 7 }], id: 3 })), 3, 'その階の項目が先');
  const fukushi = '検索クエリ: 就労継続支援（3件）\n\n## [1] 就労移行支援\nURL: https://fukushi.ai/docs/a?utm_source=mcp\nslug: transition-remuneration-2025（全文は get_article で取得できます） / 類似度: 0.7';
  assert.equal(noahHandoffKey('slug', fukushi), 'transition-remuneration-2025');
  assert.equal(noahHandoffKey('id', 'facility_id: x'), null, '別の名前の一部には当てない');
  assert.equal(noahHandoffKey('slug', '見つかりませんでした'), null);
});

void test('工程の入力: 必須が 1 つの道具にだけ、項目の種類で決まった物を入れる。作れない時は本人に入れてもらう文を返す', () => {
  const formOf = (properties, required) => noahToolForm({ name: 't', inputSchema: { type: 'object', required, properties } });
  const previous = { kind: 'previous', text: FOUND };
  assert.deepEqual(noahStepInput(formOf({ url: { type: 'string' } }, ['url']), previous), { ok: true, input: { url: 'https://example.org/a' }, sent: 'url: https://example.org/a' });
  assert.deepEqual(noahStepInput(formOf({ domain: { type: 'string' } }, ['domain']), previous).input, { domain: 'example.org' });
  assert.deepEqual(noahStepInput(formOf({ facility_id: { type: 'integer' } }, ['facility_id']), { kind: 'previous', text: '{"results":[{"facility_id":"42"}]}' }).input, { facility_id: 42 });
  const long = noahStepInput(formOf({ text: { type: 'string', maxLength: 10 } }, ['text']), previous);
  assert.deepEqual(long.input, { text: 'Title: A\nU' });
  assert.match(noahStepInput(formOf({ a: { type: 'string' }, b: { type: 'string' } }, ['a', 'b']), previous).message, /1 つではありません/u);
  assert.match(noahStepInput(formOf({ url: { type: 'string' } }, ['url']), { kind: 'previous', text: 'なし' }).message, /https の URL がありませんでした/u);
  assert.match(noahStepInput(formOf({ principle: { type: 'string' } }, ['principle']), previous).message, /決まっていません/u);
  // 本人の入力を次の候補へ: 同じ種類の項目の値（URL とドメインは互いに直す）。
  assert.deepEqual(noahStepInput(formOf({ url: { type: 'string' } }, ['url']), { kind: 'person', input: { domain: 'example.co.jp' } }).input, { url: 'https://example.co.jp' });
  assert.deepEqual(noahStepInput(formOf({ domain: { type: 'string' } }, ['domain']), { kind: 'person', input: { url: 'https://example.co.jp/about' } }).input, { domain: 'example.co.jp' });
  assert.match(noahStepInput(formOf({ url: { type: 'string' } }, ['url']), { kind: 'person', input: { age: 30 } }).message, /形が違います/u);
});

void test('失敗の後の決まり: 同じ Agent は 2 回まで → 次の候補 → 無ければ終える。分からない結果と、本人の入力の誤りは、本人に聞く', () => {
  const at = 1_000;
  const base = (alternates = 1) => noahPackageRun({ packageId: 'pkg:a', packageRevision: 1, title: 'A', input: { url: 'https://a.example' }, steps: [
    { kind: 'agent', role: null, label: null, pick: null, candidates: [{ familyId: 'f:1', tool: 't', name: 'One' }, ...Array.from({ length: alternates }, (_, i) => ({ familyId: `f:${i + 2}`, tool: 't', name: `Alt ${i + 2}` }))] },
  ] }, at);
  const tryOnce = (run, n, readOnly = true) => noahRunAsked(run, at, { askId: `ask-${n}`, readOnly, sent: '' });
  let run = afterAttempt(tryOnce(base(), 1), at, { state: 'failed', error: '道具がだめでした' });
  assert.deepEqual([run.state, run.steps[0].state, run.steps[0].candidate], ['running', 'pending', 0], '1 回目: もう 1 回');
  run = afterAttempt(tryOnce(run, 2), at, { state: 'failed', error: '道具がだめでした' });
  assert.deepEqual([run.state, run.steps[0].candidate], ['running', 1], '2 回目: 次の候補');
  run = afterAttempt(tryOnce(run, 3), at, { state: 'failed', error: '相手のサーバーが、この依頼を断りました。' });
  assert.deepEqual([run.state, run.error], ['failed', '相手のサーバーが、この依頼を断りました。（ここまでの成果は残してあります。）'], '断られた: 同じ Agent では試さず、候補も無ければ終える');
  // 分からない結果: 読み取りだけなら自動でもう 1 回、そうでなければ本人に聞く。
  assert.equal(afterAttempt(tryOnce(base(), 1, true), at, { state: 'unknown', error: '結果を確かめられませんでした。' }).steps[0].state, 'pending');
  const asked = afterAttempt(tryOnce(base(), 1, false), at, { state: 'unknown', error: '結果を確かめられませんでした。' });
  assert.deepEqual([asked.state, asked.steps[0].wait.reason], ['waiting', 'retry']);
  // 最初の工程で、相手が本人の入力を受け付けなかった: 本人が直す。
  const input = afterAttempt(tryOnce(base(), 1), at, { state: 'failed', error: '相手のサーバーが、この入力を受け付けませんでした。 bad url' });
  assert.deepEqual([input.state, input.steps[0].wait.reason], ['waiting', 'input']);
  assert.deepEqual(['transient', 'agent', 'input', 'person', 'stopped'], [
    noahRunFailure('failed', '相手のサーバーが混んでいます。', true), noahRunFailure('failed', 'この Agent は、呼ぶたびの支払いが要るようになりました。まだ対応していません。', true),
    noahRunFailure('failed', '入力の形が、道具の定義と合いません。', true), noahRunFailure('unknown', null, false), noahRunFailure('stopped', '止めました。', true)]);
});

void test('古い頼みの返事は、再試行中の現在の工程を書き換えない', () => {
  const at = 1_000;
  const base = noahPackageRun({ packageId: 'pkg:a', packageRevision: 1, title: 'A', input: {}, steps: [
    { kind: 'agent', role: null, label: null, pick: null, candidates: [{ familyId: 'f:1', tool: 't', name: 'One' }] },
  ] }, at);
  const first = noahRunAsked(base, at, { askId: 'ask-1', readOnly: true, sent: '' });
  const retry = afterAttempt(first, at + 1, { state: 'failed', error: 'timeout' });
  const second = noahRunAsked(retry, at + 2, { askId: 'ask-2', readOnly: true, sent: '' });
  assert.deepEqual(noahRunAfterAttempt(second, at + 3, { askId: 'ask-1', state: 'succeeded', excerpt: 'old', truncated: false }), second);
});

void test('次の候補: カードの工程に 1〜2 個。別の Agent で、相手のサーバーの道具の工程だけ。Eve は、替えて同じ仕事ができる物だけを書く', () => {
  const ok = card('pkg:alt-ok', { ref: { kind: 'family', familyId: familyId(2), tool: 'read_page' }, alternates: [{ familyId: familyId(3), tool: 'fetch_page' }] });
  assert.deepEqual(parseNoahPackage(ok).steps[1].alternates, [{ familyId: familyId(3), tool: 'fetch_page' }]);
  const bad = (alternates, ref = { kind: 'family', familyId: familyId(2), tool: 'read_page' }) => () => parseNoahPackage(card('pkg:alt-bad', { ref, alternates }));
  assert.throws(bad([{ familyId: familyId(2), tool: 'other' }]), /別の Agent/u);
  assert.throws(bad([{ familyId: familyId(3), tool: 'a' }, { familyId: familyId(3), tool: 'b' }]), /別の Agent/u);
  assert.throws(bad([1, 2, 3].map((n) => ({ familyId: familyId(n + 3), tool: 't' }))), /1〜2 個/u);
  assert.throws(bad([]), /1〜2 個/u);
  assert.throws(() => parseNoahPackage(card('pkg:alt-bad', { ref: { kind: 'owner', label: '本人が読む' }, ownerMinutes: 1, alternates: [{ familyId: familyId(3), tool: 't' }] })), /相手のサーバーの道具の工程だけ/u);
  // Eve の組み方: 別の Agent・入力が 1 つの値の枠・道具の名前と説明に能力の語が NOAH_ASSEMBLY_ALTERNATE_HITS 個以上。
  const audit = noahPackageType('pkg:eve-jisha-ai-shindan');
  const site = (familyId, description, extra = {}) => ({ familyId, tool: 'scan', description, agent: '', listed: true, level: 2, people: 1, oneTap: true, required: [{ field: 'url', type: 'string' }], ...extra });
  const tools = [
    site('mcp-registry:a.main/x', 'AI readiness for AI search, robots.txt and llms.txt'),
    site('mcp-registry:a.main/x', 'AI readiness and AI search', { tool: 'scan_more' }),     // 同じ Agent: 替えにならない
    site('mcp-registry:b.weak/x', 'Readiness', { agent: 'AEO GEO AI search' }),             // 道具の説明に 1 語だけ
    site('mcp-registry:c.good/x', 'AI readiness and AEO check'),
  ];
  const [assembled] = assembleNoahPackages(tools, [audit]).assembled;
  assert.deepEqual(assembled.package.steps[0].alternates, [{ familyId: 'mcp-registry:c.good/x', tool: 'scan' }]);
  assert.ok(assembled.alternates[0].every((item) => item.toolHits >= NOAH_ASSEMBLY_ALTERNATE_HITS));
  const form = noahPackageType('pkg:eve-tedori-keisan');
  const calc = (familyId) => ({ familyId, tool: 'calc_take_home_pay', description: 'take-home pay and net pay payroll', agent: '', listed: true, level: 2, people: 1, oneTap: true, required: [] });
  assert.equal(assembleNoahPackages([calc('mcp-registry:a.pay/x'), calc('mcp-registry:b.pay/x')], [form]).assembled[0].package.steps[0].alternates, undefined, '入力欄そのままの枠は替えない');
  // 組んだ下書きの次の候補は、入力が 1 つの値の枠の 3 枚だけ（AI 検索への備えの診断 2 枚と、メールの送信の設定）。入力欄そのままの枠と、同じ Agent の枠には無い。
  const drafts = JSON.parse(readFileSync(new URL('../data/noah-shelf-eve-packages.json', import.meta.url), 'utf8'));
  assert.deepEqual(drafts.flatMap((pkg) => pkg.steps.flatMap((step, index) => (step.alternates ? [`${pkg.id} ${index + 1}`] : []))),
    ['pkg:eve-dougyou-ai-shindan 2', 'pkg:eve-jisha-ai-shindan 1', 'pkg:eve-mail-settei 1']);
});

void test('運営は、下書きのパッケージの中を開ける（動かして確かめるため）。本人には、棚に載った物だけ', async (t) => {
  const { w, post } = await setup(t);
  assert.equal((await post({ action: 'put', package: card('pkg:run-note', { ref: { kind: 'family', familyId: familyId(2), tool: 'save_note' } }), revision: null })).revision, 1);
  const shelf = (who) => createNoahShelfApi({ ...w.as(who).deps, flags: parseNoahFlags(CHAINS_OPEN), shelfFlags: parseNoahShelfFlags(CHAINS_OPEN) });
  const open = async (who) => { const response = await shelf(who)(new Request(`${ORIGIN}/api/noah/shelf?id=pkg%3Arun-note`)); return { status: response.status, body: await response.json() }; };
  const draft = await open(REVIEWER);
  assert.deepEqual([draft.status, draft.body.draft, draft.body.steps.map((step) => step.tool)], [200, true, ['lookup', 'save_note']]);
  assert.equal((await open(USER)).status, 404);
});

// ---------------------------------------------------------------------------
// 画面（components/noah-package-run.tsx）。画面が送る要求は、本物の入口（接続・道具の一覧・棚・パッケージの実行）へ通す。
// ---------------------------------------------------------------------------

const MODULES = { '@/lib/noah-profile-contract': profileContract, '@/lib/owner-intent': ownerIntent, '@/lib/noah-ready-view': readyView, '@/lib/noah-ask-view': askView,
  '@/lib/noah-bot-notice': botNotice, '@/lib/noah-form': formLib, '@/lib/noah-shelf-view': shelfView, '@/lib/noah-work-panels': workPanels };
/** 画面の fetch: パッケージの実行は、この試験の入口へ。ほかは、世界の入口（tests/fixtures/noah/connect-world.mjs の browser）へ。 */
function browserFor(w, who, config = {}) {
  const base = w.browser({ user: who }, config);
  const api = createNoahPackageRunApi({ ...w.as(who, config).deps, shelfFlags: parseNoahShelfFlags(CHAINS_OPEN), sleep: async (ms) => { w.f.advance(ms); } });
  return async (request) => {
    const url = new URL(request.url, ORIGIN), path = url.pathname;
    const handler = path === '/api/noah/package-runs' ? api.collection : /^\/api\/noah\/package-runs\/[^/]+$/u.test(path) ? (incoming) => api.item(incoming, path.split('/')[4]) : null;
    if (!handler) return base(request);
    const response = await handler(new Request(url, { method: request.method, headers: { ...request.headers, ...(request.method === 'GET' ? {} : { Origin: ORIGIN }) },
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }) }));
    return { status: response.status, body: await response.json() };
  };
}
async function detailOf(w, id = TYPE.id, who = USER) {
  const response = await createNoahShelfApi({ ...w.as(who).deps, shelfFlags: parseNoahShelfFlags(CHAINS_OPEN) })(new Request(`${ORIGIN}/api/noah/shelf?id=${encodeURIComponent(id)}`));
  const body = await response.json();
  return { id: body.id, title: body.title, steps: body.steps, ...(body.draft ? { draft: true } : {}) };
}
const hrefs = (page) => page.find('a').map((node) => [page.text(node), node.props.href]);

void test('画面で始める: つないでいない Agent はつなぐ所を出し、そろえば最初の入力欄。「頼む」で役割の順に進み、工程ごとの成果を開ける', async (t) => {
  const { w } = await setup(t);
  await connectUser(w, 1);
  const detail = await detailOf(w);
  const first = screen({ modules: MODULES, fetch: browserFor(w, USER), now: w.f.time() }).mount('components/noah-package-run.tsx', { detail });
  await first.flush();
  assert.ok(first.text().includes('まず、この Agent につないでください。'), first.text());
  assert.deepEqual(hrefs(first), [['つなぐ', `/noah/ready/agent?id=${encodeURIComponent(familyId(2))}&tool=read_page&from=pkg%3Aeve-shirabe-gakushu`]]);
  await connectUser(w, 2);
  const ui = screen({ modules: MODULES, fetch: browserFor(w, USER), now: w.f.time() });
  const page = ui.mount('components/noah-package-run.tsx', { detail });
  await page.flush();
  assert.ok(page.text().includes('最初の Agent へ送る物を入れて「頼む」を押すと'), page.text());
  await page.change(page.find('textarea')[0], '保育園 申し込み');
  await page.submit(page.find('form')[0]);
  const text = page.text();
  for (const part of ['進み具合', '最後の成果まで返りました', '1 番目調べる', '2 番目読む', '送った物query: 保育園 申し込み', '送った物url: https://example.org/a', '相手の道具を呼んだ回数 2 回・費用 0 円']) assert.ok(text.includes(part), part);
  assert.equal(page.find('span').filter((node) => page.text(node) === '済みました').length, 2);
  // 工程ごとの「成果を開く」と「最後の成果を開く」は、工程の依頼の Work（/noah/tasks/<依頼の ID>）。
  const run = (await runs(w, USER).latest(TYPE.id)).body.run;
  assert.deepEqual(hrefs(page), [['成果を開く', run.steps[0].output.href], ['成果を開く', run.steps[1].output.href], ['最後の成果を開く', run.steps[1].output.href]]);
  assert.match(run.steps[1].output.href, /^\/noah\/tasks\/[0-9a-f-]{36}$/u);
  // 頼みは、パッケージの実行の入口から（頼む画面の /api/noah/ask へは送らない）。
  assert.deepEqual(ui.calls.filter((call) => call.method === 'POST').map((call) => call.url), ['/api/noah/package-runs']);
  assert.equal(calls(w, 2).length, 1);
});

void test('画面: 読み取りだけでない道具の前で止まり、tab の題で知らせ、「確かめて進める」で続く。動いている間は読み直して進める', async (t) => {
  const { w, post } = await setup(t);
  assert.equal((await post({ action: 'put', package: card('pkg:run-note', { ref: { kind: 'family', familyId: familyId(2), tool: 'save_note' } }), revision: null })).revision, 1);
  const detail = await detailOf(w, 'pkg:run-note', REVIEWER);
  assert.equal(detail.draft, true);
  const pending = [], doc = { hidden: false, title: 'Noah' };
  const ui = screen({ modules: MODULES, fetch: browserFor(w, REVIEWER, { waitUntil: (work) => { pending.push(work); } }), now: w.f.time(), document: doc });
  const page = ui.mount('components/noah-package-run.tsx', { detail });
  await page.flush();
  assert.ok(page.text().includes('下書きです（運営だけに見えています）'), page.text());
  await page.change(page.find('textarea')[0], '調べる語');
  await page.submit(page.find('form')[0]);
  assert.ok(page.text().includes('動いています'), page.text());
  // 応答の後の仕事（1 つ目の頼みと、2 つ目の用意）が終わってから、画面の読み直し（2.5 秒ごと）で、止まった所が出る。
  await Promise.all(pending.splice(0));
  await page.tick(2_500);
  const waiting = page.text();
  for (const part of ['あなたの番です', 'この道具は、読み取りだけと宣言していません。', `送る物text: ${FOUND.replace(/\n/gu, ' ')}`]) assert.ok(waiting.includes(part), part);
  assert.equal(doc.title, '（あなたの番） Noah');
  assert.deepEqual(calls(w, 2), []);
  await page.click('確かめて進める');
  await Promise.all(pending.splice(0));
  await page.tick(2_500);
  assert.ok(page.text().includes('最後の成果まで返りました'), page.text());
  assert.equal(doc.title, 'Noah', '終わったら、題を戻す');
  assert.deepEqual(calls(w, 2).map((call) => call.name), ['save_note']);
});

void test('画面: 読み直しが失敗しても止まらず、間を空けて読み直す。続けて読めない時は止めて「読み直す」を出す', async (t) => {
  const { w, post } = await setup(t);
  assert.equal((await post({ action: 'put', package: card('pkg:run-note', { ref: { kind: 'family', familyId: familyId(2), tool: 'save_note' } }), revision: null })).revision, 1);
  const detail = await detailOf(w, 'pkg:run-note', REVIEWER);
  const pending = [], real = browserFor(w, REVIEWER, { waitUntil: (work) => { pending.push(work); } });
  // 実行の読み直し（GET /api/noah/package-runs/<id>）だけを、決めた回数だけ失敗させる（混雑の 503 と、通信の切れ）。
  const fail = { left: 0, how: 'status' }, reads = [];
  const fetch = async (request) => {
    const path = new URL(request.url, ORIGIN).pathname;
    if (request.method === 'GET' && /^\/api\/noah\/package-runs\/[^/]+$/u.test(path)) {
      reads.push(fail.left > 0 ? 'failed' : 'read');
      if (fail.left > 0) {
        fail.left -= 1;
        if (fail.how === 'network') throw new TypeError('Failed to fetch');
        return { status: 503, body: { error: '混んでいます。' } };
      }
    }
    return real(request);
  };
  const page = screen({ modules: MODULES, fetch, now: w.f.time() }).mount('components/noah-package-run.tsx', { detail });
  await page.flush();
  await page.change(page.find('textarea')[0], '調べる語');
  await page.submit(page.find('form')[0]);
  await Promise.all(pending.splice(0));
  // 1 回目の読み直しが失敗しても、止まらない。間を 2 倍（5 秒）空けて読み直し、止まった所（あなたの番）を出す。
  fail.left = 1;
  await page.tick(2_500);
  assert.ok(page.text().includes('動いています'), page.text());
  assert.ok(!page.text().includes('進み具合を読めませんでした。'), '1 回の失敗では知らせない');
  await page.tick(4_999);
  assert.deepEqual(reads, ['failed']);
  await page.tick(1);
  assert.deepEqual(reads, ['failed', 'read']);
  assert.ok(page.text().includes('あなたの番です'), page.text());
  // 「確かめて進める」の後、続けて 5 回読めなければ（2.5・5・10・20・20 秒の間）、読み直すのを止めて「読み直す」を出す。押すと、また読む。
  fail.left = 5;
  fail.how = 'network';
  await page.click('確かめて進める');
  await Promise.all(pending.splice(0));
  await page.tick(2_500 + 5_000 + 10_000 + 20_000 + 20_000);
  assert.equal(reads.filter((item) => item === 'failed').length, 6);
  assert.ok(page.text().includes('進み具合を読めませんでした。少し待ってから、読み直してください。'), page.text());
  await page.tick(60_000);
  assert.equal(reads.length, 7, '止めた後は読まない');
  await page.click('読み直す');
  await page.tick(2_500);
  assert.equal(reads.at(-1), 'read');
  assert.ok(page.text().includes('最後の成果まで返りました'), page.text());
  assert.ok(!page.text().includes('進み具合を読めませんでした。'), page.text());
  assert.deepEqual(calls(w, 2).map((call) => call.name), ['save_note']);
});

void test('失敗の後の決まり: 読み取りだけでない道具は、相手へ送った後の失敗を自動で頼み直さない。送っていないと分かる時と、読み取りだけの道具は、もう 1 回', () => {
  const at = 1_000;
  const run = noahPackageRun({ packageId: 'pkg:a', packageRevision: 1, title: 'A', input: { text: 'x' }, steps: [
    { kind: 'agent', role: null, label: null, pick: null, candidates: [{ familyId: 'f:1', tool: 't', name: 'One' }, { familyId: 'f:2', tool: 't', name: 'Two' }] },
  ] }, at);
  const asked = (readOnly) => noahRunAsked(run, at, { askId: 'ask-1', readOnly, sent: '' });
  const sentFailed = afterAttempt(asked(false), at, { state: 'failed', error: '保存できませんでした。', sent: true });
  assert.deepEqual([sentFailed.state, sentFailed.steps[0].state, sentFailed.steps[0].wait.reason, sentFailed.steps[0].candidate], ['waiting', 'waiting', 'retry', 0]);
  const notSent = afterAttempt(asked(false), at, { state: 'failed', error: '握手できませんでした。', sent: false });
  assert.deepEqual([notSent.state, notSent.steps[0].state], ['running', 'pending'], '送っていない: もう 1 回');
  const readOnly = afterAttempt(asked(true), at, { state: 'failed', error: '読めませんでした。', sent: true });
  assert.deepEqual([readOnly.state, readOnly.steps[0].state], ['running', 'pending'], '読み取りだけ: もう 1 回');
  assert.deepEqual([noahRunFailure('failed', '保存できませんでした。', false), noahRunFailure('failed', '保存できませんでした。', false, false),
    noahRunFailure('failed', '相手のサーバーが、この依頼を断りました。', false, false),
    noahRunFailure('failed', '相手のサーバーが、この依頼を断りました。', false),
    noahRunFailure('failed', '成果が大きすぎて、受け取れませんでした。', false, true)], ['person', 'transient', 'agent', 'person', 'person'], '送ったかが分からなければ、送った物として扱う');
});

void test('読み取りだけでない道具が、相手へ送った後に「できなかった」と返したら、自動で頼み直さず本人に聞く。「もう一度」で 1 回だけ頼む', async (t) => {
  const { w, post } = await setup(t, { two: () => ({ isError: true, content: [{ type: 'text', text: '保存できませんでした。' }] }) });
  assert.equal((await post({ action: 'put', package: card('pkg:run-note', { ref: { kind: 'family', familyId: familyId(2), tool: 'save_note' } }), revision: null })).revision, 1);
  const api = runs(w, REVIEWER);
  const started = await api.start(await startBody(uuid(720), uuid(1), '調べる語', 'pkg:run-note'));
  assert.equal(started.body.steps[1].wait.reason, 'confirm', JSON.stringify(started.body));
  const confirmed = await api.act(uuid(720), { action: 'confirm', revision: started.body.revision });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const step = confirmed.body.steps[1];
  assert.deepEqual([confirmed.body.state, step.state, step.wait.reason, step.wait.next], ['waiting', 'waiting', 'retry', false]);
  assert.equal(step.wait.message, '保存できませんでした。 もう一度頼むか、次の候補に替えるか、止めるかを選んでください。');
  assert.deepEqual(step.attempts.map((item) => item.state), ['failed']);
  assert.equal(calls(w, 2).length, 1, '自動で頼み直さない');
  // 本人が「もう一度」を押すと、同じ Agent へ 1 回だけ頼む（確かめは済んでいる）。また失敗したら、また本人に聞く。
  const again = await api.act(uuid(720), { action: 'retry', revision: confirmed.body.revision });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  const after = await settle(w, api, uuid(720));
  assert.equal(calls(w, 2).length, 2, '「もう一度」で 1 回だけ');
  assert.deepEqual([after.state, after.steps[1].wait.reason, after.steps[1].attempts.length], ['waiting', 'retry', 2]);
  assert.equal(after.steps[0].output.excerpt, FOUND, '1 つ目の成果は残る');
});

void test('画面を閉じた後で別の巡回が再開する。期限内の担当と競合せず、原本の照合まで一度だけ', async t => {
  const { sweepNoahPackages } = await import('../lib/noah-package-worker.ts');
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const id = uuid(861), api = runs(w, USER);
  const deps = { ...w.as(USER).deps, shelfFlags: parseNoahShelfFlags(CHAINS_OPEN) };
  const { createNoahPackageRunService } = await import('../lib/noah-package-run-api.ts');
  const started = await createNoahPackageRunService(deps).start(USER, false, {
    id, packageId: TYPE.id, connectionId: uuid(11), tool: 'lookup', toolSha256: await shaOf(lookup),
    input: { query: '資料' }, criteria: ['本文'], confirm: false, screen: null,
  });
  await started.run();
  assert.equal((await sweepNoahPackages(deps)).claimed, 0);
  w.f.advance(65_000);
  const results = await Promise.all([sweepNoahPackages(deps), sweepNoahPackages(deps)]);
  assert.equal(results.reduce((n, item) => n + item.claimed, 0), 1);
  assert.equal(results.some(item => item.errors), false);
  const { body } = await api.get(id);
  assert.equal(body.state, 'succeeded');
  assert.equal(body.inspection.passed, true);
  assert.equal(calls(w, 1).length, 1);
  assert.equal(calls(w, 2).length, 1);
  assert.equal((await sweepNoahPackages(deps)).claimed, 0);
});

void test('道具の成功と本人の完了条件の不一致を分け、成果を保存して検収を保留する', async t => {
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const id = uuid(862), api = runs(w, USER);
  const body = await startBody(id, uuid(11));
  assert.equal((await api.start({ ...body, criteria: [' '] })).status, 400);
  assert.equal((await api.start({ ...body, criteria: ['見積 || 佐藤'] })).status, 400);
  await api.start({ ...body, criteria: ['必要な引用がありません'] });
  const result = await settle(w, api, id);
  assert.equal(result.state, 'failed');
  assert.deepEqual(result.inspection.reasons, ['criteria_not_met']);
  assert.equal(result.steps[1].state, 'succeeded');
  assert.equal(w.work(id).status, 'review');
});

void test('最初の受付中に停止した親の依頼から、遅れた子が外部操作を開始しない', async t => {
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const { createNoahPackageRunService } = await import('../lib/noah-package-run-api.ts');
  const id = uuid(864), api = runs(w, USER);
  let stopped;
  const service = createNoahPackageRunService({ ...w.as(USER).deps, shelfFlags: parseNoahShelfFlags(CHAINS_OPEN),
    authorizeAction: async () => {
      if (!stopped) stopped = await api.act(id, { action: 'stop', revision: w.work(id).revision });
    },
  });
  const result = await service.start(USER, false, {
    id, packageId: TYPE.id, connectionId: uuid(11), tool: 'lookup', toolSha256: await shaOf(lookup),
    input: { query: '確認' }, confirm: false, screen: null,
  });
  await result.run?.();
  assert.equal(stopped.body.state, 'stopped');
  assert.equal(w.work(id).noahPackageRun.state, 'stopped');
  assert.deepEqual(calls(w, 1), []);
});

void test('仕事の上限を越えて送らず、同じIDの目標変更も汎用の完了操作も拒む', async t => {
  const { applyWorkCommand } = await import('../lib/workflow.ts');
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const api = runs(w, USER), id = uuid(866);
  const start = { ...await startBody(id, uuid(11)), maxCalls: 1 };
  const { body } = await api.start(start);
  assert.equal(body.state, 'failed');
  assert.equal(body.budget.remainingCalls, 0);
  assert.equal(body.steps[0].attempts[0].toolCalls, 1);
  assert.equal(body.trace[0].reason, 'dispatch');
  assert.equal(calls(w, 2).length, 0);
  assert.equal((await api.start({ ...start, criteria: ['必須'] })).status, 409);
  const work = w.work(id);
  for (const action of ['complete', 'cancel']) {
    assert.throws(() => applyWorkCommand(work, { id: uuid(867), action, ...(action === 'complete' ? { note: '確認' } : {}) }, work.revision), /パッケージ/);
  }
});

async function checkpointFixture(t) {
  const { createNoahPackageRunService } = await import('../lib/noah-package-run-api.ts');
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const id = uuid(868), deps = { ...w.as(USER).deps, shelfFlags: parseNoahShelfFlags(CHAINS_OPEN) };
  const service = createNoahPackageRunService(deps);
  const start = await service.start(USER, false, { id, packageId: TYPE.id, connectionId: uuid(11),
    tool: 'lookup', toolSha256: await shaOf(lookup), input: { query: '資料' }, confirm: false, screen: null });
  await start.run();
  await service.advance(USER, false, id, 0);
  w.f.advance(100_000);
  return { w, id, deps, api: runs(w, USER) };
}

void test('工程間で原本が変わったら、変更された値を次のAgentに送らない', async t => {
  const { w, id, api } = await checkpointFixture(t);
  const ask = w.work(id).noahPackageRun.steps[0].output.askId;
  w.f.sql.prepare("UPDATE work_jobs SET payload=json_set(payload,'$.noahRemote.result.text','https://example.org/changed') WHERE id=(SELECT work_id FROM noah_asks WHERE id=?)").run(ask);
  assert.equal((await api.act(id, { action: 'advance' })).body.state, 'failed');
  assert.deepEqual(calls(w, 2), []);
});

void test('期限切れの巡回から画面へ引継ぎ、停止済みの担当から再送しない', async t => {
  const { w, id, api } = await checkpointFixture(t);
  w.f.sql.prepare("UPDATE work_jobs SET payload=json_set(payload,'$.noahPackageRun.queue.lease','old','$.noahPackageRun.queue.expires',1) WHERE id=?").run(id);
  assert.equal((await api.act(id, { action: 'advance' })).body.state, 'succeeded');
  assert.equal(calls(w, 2).length, 1);
});

for (const status of [403, 409]) void test('権限ゲートで巡回を止める ' + status, async t => {
  const { w, id, deps } = await checkpointFixture(t);
  const { NoahAgentError } = await import('../lib/noah-agent-upload.ts');
  const { sweepNoahPackages } = await import('../lib/noah-package-worker.ts');
  deps.authorizeAction = async () => { throw new NoahAgentError('この操作は毎回の確認が必要です。', status); };
  assert.equal((await sweepNoahPackages(deps)).claimed, 1);
  assert.equal(w.work(id).noahPackageRun.steps[1].wait.reason, status === 403 ? 'retry' : 'confirm');
  w.f.advance(100_000);
  assert.equal((await sweepNoahPackages(deps)).claimed, 0);
  assert.deepEqual(calls(w, 2), []);
});

void test('受領時に原本を読み直す。汎用の完了操作は受領にならない', async t => {
  const { applyWorkCommand } = await import('../lib/workflow.ts');
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const id = uuid(873), api = runs(w, USER);
  const first = (await api.start(await startBody(id, uuid(11)))).body;
  assert.equal(first.inspection.passed, true);
  const job = w.work(id);
  assert.throws(() => applyWorkCommand(job, { id: uuid(874), action: 'complete', note: '確認' }, job.revision), /パッケージ/);
  const ask = job.noahPackageRun.steps[0].output.askId;
  w.f.sql.prepare("UPDATE work_jobs SET payload=json_set(payload,'$.noahRemote.result.text','差替') WHERE id=(SELECT work_id FROM noah_asks WHERE id=?)").run(ask);
  assert.equal((await api.act(id, { action: 'accept', revision: first.revision })).status, 409);
  assert.equal(w.work(id).status, 'review');
});

void test('受領済み原本の再利用には本人・版・確認済みの本文がすべて必要。権限は持ち越さない', async t => {
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const id = uuid(870), api = runs(w, USER);
  const first = (await api.start({ ...await startBody(id, uuid(11)), criteria: ['本文'] })).body;
  assert.equal(first.inspection.passed, true);
  assert.equal(first.accepted, false);
  assert.deepEqual((await api.memory(TYPE.id)).body.memory, []);
  const accepted = await api.act(id, { action: 'accept', revision: first.revision });
  assert.equal(accepted.body.accepted, true);
  assert.deepEqual((await runs(w, 'user-b').memory(TYPE.id)).body.memory, []);
  const [entry] = (await api.memory(TYPE.id)).body.memory;
  assert.deepEqual(entry.criteria, ['本文']);
  const memory = { id, digest: entry.digest, field: 'query', revision: entry.revision };
  const next = { ...await startBody(uuid(871), uuid(11), entry.text), memory, criteria: entry.criteria };
  assert.equal((await api.start({ ...next, packageId: 'pkg:other-package' })).status, 409);
  assert.equal((await api.start({ ...next, memory: { ...memory, revision: 1 } })).status, 409);
  assert.equal((await runs(w, 'user-b').start(next)).status, 409);
  assert.equal((await api.start({ ...await startBody(uuid(871), uuid(11)), memory })).status, 409);
  assert.equal(calls(w, 1).length, 1);
  w.f.advance(65_000);
  const second = await api.start(next);
  assert.equal(second.body.reusedFrom, id);
  assert.equal(second.body.accepted, false);
  assert.equal(calls(w, 1).at(-1).arguments.query, entry.text);
  const ask = w.work(id).noahPackageRun.steps[1].output.askId;
  w.f.sql.prepare("UPDATE work_jobs SET payload=json_set(payload,'$.noahRemote.result.text','差替') WHERE id=(SELECT work_id FROM noah_asks WHERE id=?)").run(ask);
  assert.deepEqual((await api.memory(TYPE.id)).body.memory, []);
});

void test('再利用元が実行中に変更されたら、次の工程へ進まず記憶参照を失効する', async t => {
  const { w, behavior } = await setup(t);
  await connectUser(w, 1, 2);
  const id = uuid(880), api = runs(w, USER);
  const first = (await api.start({ ...await startBody(id, uuid(11)), criteria: ['本文'] })).body;
  await api.act(id, { action: 'accept', revision: first.revision });
  const [entry] = (await api.memory(TYPE.id)).body.memory;
  const sourceAsk = w.work(id).noahPackageRun.steps[1].output.askId;
  const previousCalls = calls(w, 2).length;
  behavior.one = () => {
    w.f.sql.prepare("UPDATE work_jobs SET payload=json_set(payload,'$.noahRemote.result.text','編集された原本') WHERE id=(SELECT work_id FROM noah_asks WHERE id=?)").run(sourceAsk);
    return { content: [{ type: 'text', text: FOUND }] };
  };
  w.f.advance(65_000);
  const body = { ...await startBody(uuid(881), uuid(11), entry.text), memory: { id, revision: entry.revision, digest: entry.digest, field: 'query' }, criteria: entry.criteria };
  const result = await api.start(body);
  assert.equal(result.body.state, 'failed');
  assert.match(result.body.error, /再利用元が変更または削除/u);
  assert.equal(calls(w, 2).length, previousCalls);
});

void test('画面で条件と上限を設定し、受領した成果を再入力しても再送は手動', async t => {
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const detail = await detailOf(w);
  const page = screen({ modules: MODULES, fetch: browserFor(w, USER), now: w.f.time() }).mount('components/noah-package-run.tsx', { detail });
  await page.flush();
  await page.change(page.find('input')[0], '本文');
  await page.change(page.find('input')[1], '3');
  await page.change(page.find('textarea')[0], '保育園');
  await page.submit(page.find('form')[0]);
  assert.ok(page.text().includes('必要な文言「本文」'));
  assert.ok(page.text().includes('残りの依頼回数 1'));
  await page.click('成果を受領する');
  assert.ok(page.text().includes('成果を受領しました。'));
  w.f.advance(65_000);
  await page.click('もう一度始める');
  await page.click('受領した成果を選ぶ');
  await page.click('本文');
  assert.equal(page.find('input')[0].props.value, '本文');
  assert.equal(page.find('textarea')[0].props.value, '# https://example.org/a\n本文');
  assert.equal(calls(w, 1).length, 1);
});

// 1 台で同時に動かせる数（NOAH_PLAN_LIMITS。W-mii-hardware-4）に、1 つ目の工程が当たった時: 終えずに待ち、空いたら同じ入力で始まる。
void test('1 つ目の工程が、同時に動かせる数に来た時は、失敗にせず待つ。空くと、本人が入れた物で始まり、最後まで進む', async (t) => {
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  // 数は、まだ決まっていないので、試験が仮の数を渡す。ほかの Agent が、その数だけ動いている（接続の行を写し、依頼の行を「動いている」で置く）。
  const columns = w.f.sql.prepare('PRAGMA table_info(noah_connections)').all().map((column) => column.name);
  const limit = 3;
  for (let n = 1; n <= limit; n++) {
    w.f.sql.prepare(`INSERT INTO noah_connections(${columns.join(',')}) SELECT ${columns.map((name) => (name === 'id' ? '?' : name === 'family_key' ? '?' : name)).join(',')} FROM noah_connections WHERE id=?`).run(uuid(600 + n), `busy-${n}`, uuid(11));
    w.f.sql.prepare(`INSERT INTO noah_asks(id,owner_id,connection_id,work_id,request_sha256,mode,host,tool,tool_sha256,state,lease_until,revision,created_at,updated_at)
      VALUES(?,?,?,?,?,'form','busy.example.com','lookup',?,'running',?,1,1,1)`).run(uuid(650 + n), USER, uuid(600 + n), uuid(670 + n), 'a'.repeat(64), 'a'.repeat(64), w.f.time() + 30_000);
  }
  const api = runs(w, USER, { planLimits: { open: true, source: null, deviceActive: { phone: limit, maicon: null } } });
  const started = await api.start(await startBody(uuid(500), uuid(11)));
  assert.deepEqual([started.status, started.body.state, started.body.steps[0].state, started.body.steps[0].attempts.length], [202, 'running', 'pending', 0], JSON.stringify(started.body));
  assert.ok(JSON.stringify(started.body.steps[0].wait).includes(`この端末で同時に動かせるのは ${limit} 個までです`), JSON.stringify(started.body.steps[0].wait));
  assert.equal(calls(w, 1).length, 0);
  assert.equal(w.asked("owner_id=? AND id NOT LIKE '%-0000000006__'", USER).length, 0);
  // 空いた後、画面の「進める」で始まる。
  w.f.sql.prepare("UPDATE noah_asks SET state='succeeded',finished_at=1 WHERE host='busy.example.com'").run();
  w.f.advance(NOAH_PACKAGE_RUN_LIMITS.crowdedMs);
  const view = await settle(w, api, uuid(500));
  assert.equal(view.state, 'succeeded', JSON.stringify(view));
  assert.deepEqual(calls(w, 1).map((call) => call.arguments), [{ query: '保育園 申し込み' }]);
});

void test('画面: 終わった時だけ、最後の成果の題を看板として渡す。動いている間は渡さない', async (t) => {
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const detail = await detailOf(w), pending = [], seen = [];
  const modules = { ...MODULES, './noah-work-panels': { NoahWorkPanels: (props) => { seen.push(props); return { type: 'work-panels', props: {}, key: null }; } } };
  const page = screen({ modules, fetch: browserFor(w, USER, { waitUntil: (work) => { pending.push(work); } }), now: w.f.time() }).mount('components/noah-package-run.tsx', { detail });
  await page.flush();
  await page.change(page.find('textarea')[0], '保育園');
  await page.submit(page.find('form')[0]);
  assert.ok(seen.length);
  for (let n = 0; n < 8 && seen.at(-1).run.state !== 'succeeded'; n += 1) { await Promise.all(pending.splice(0)); await page.tick(2_500); }
  const running = seen.filter((props) => props.run.state !== 'succeeded'), done = seen.at(-1);
  assert.ok(running.length && running.every((props) => props.sign === null));
  assert.equal(done.run.state, 'succeeded');
  assert.ok(done.sign.title);
  assert.ok(page.nodes().findIndex((node) => node.type === 'work-panels') < page.nodes().findIndex((node) => node.type === 'ol'));
});

void test('画面: 押した直後、返事が来る前に「始めた」のコマが出て、記録のコマに替わる。閉じて開き直しても同じコマ（R-eve-work-panels-04・10）', async (t) => {
  // 2 つ目の工程の前で、本人の確かめを待って止まるカード（どこまで進むかが、試験の速さで変わらない）。
  const { w, post } = await setup(t);
  await post({ action: 'put', package: card('pkg:run-note', { ref: { kind: 'family', familyId: familyId(2), tool: 'save_note' } }), revision: null });
  const detail = await detailOf(w, 'pkg:run-note', REVIEWER), pending = [], base = browserFor(w, REVIEWER, { waitUntil: (work) => { pending.push(work); } });
  let release, refuse = true;
  const gate = () => new Promise((resolve) => { release = resolve; });
  let hold = gate();
  const fetch = async (request) => {
    if (request.method !== 'POST' || request.url !== '/api/noah/package-runs') return base(request);
    await hold;
    return refuse ? { status: 429, body: { error: '混んでいます。' } } : base(request);
  };
  const ui = screen({ modules: MODULES, fetch, now: w.f.time() }), page = ui.mount('components/noah-package-run.tsx', { detail });
  await page.flush();
  await page.change(page.find('textarea')[0], '保育園');
  const drawn = (view) => view.find('figure').map((node) => [node.props['data-scene'], node.props['data-state'], view.text(node)]);
  const refused = page.submit(page.find('form')[0]);
  assert.match(page.text(), /始めた/);
  release(); await refused;
  assert.deepEqual(drawn(page), [], '始められなかった仕事のコマは消す');
  refuse = false; hold = gate();
  const sending = page.submit(page.find('form')[0]);
  assert.deepEqual(drawn(page).map(([scene, state]) => [scene, state]), [['make', 'now']]);
  // 時刻の差は比べない（偽の時計は進まず、差がいつも 0 になるため）。確かめるのは、返事を止めたまま、押す 1 回だけで最初のコマが出る事。
  release(); await sending;
  assert.doesNotMatch(page.text(), /始めた/);
  assert.ok(drawn(page).length);
  await Promise.all(pending.splice(0));
  const again = screen({ modules: MODULES, fetch, now: w.f.time() }).mount('components/noah-package-run.tsx', { detail });
  await again.flush();
  // 閉じている間に進んだ分も、記録から組み直す。開いたままの画面も、次の読み直しで同じコマになる。
  assert.deepEqual(drawn(again).map(([scene, state]) => [scene, state]), [['owner', 'now'], ['make', 'done']]);
  await page.tick(2_500);
  assert.deepEqual(drawn(again), drawn(page));
});

void test('期限ちょうどで失効した担当が次の巡回を遅らせない', async t => {
  const { sweepNoahPackages } = await import('../lib/noah-package-worker.ts');
  const { w } = await setup(t);
  await connectUser(w, 1, 2);
  const id = uuid(862);
  const deps = { ...w.as(USER).deps, shelfFlags: parseNoahShelfFlags(CHAINS_OPEN) };
  const { createNoahPackageRunService } = await import('../lib/noah-package-run-api.ts');
  const started = await createNoahPackageRunService(deps).start(USER, false, {
    id, packageId: TYPE.id, connectionId: uuid(11), tool: 'lookup', toolSha256: await shaOf(lookup),
    input: { query: '資料' }, criteria: ['本文'], confirm: false, screen: null,
  });
  await started.run();
  assert.equal((await sweepNoahPackages(deps)).claimed, 0);
  w.f.advance(65_000);
  const at = deps.now();
  let claimed = false;
  const delayed = { ...deps, now: () => claimed ? at + 90_000 : at };
  // Suspend after the claim is persisted and before drive reads it.
  const { workStore } = await import('../lib/work-store.ts');
  const jobs = workStore(deps.db);
  const original = deps.db.prepare.bind(deps.db);
  t.mock.method(deps.db, 'prepare', sql => {
    const statement = original(sql);
    if (/UPDATE work_jobs/i.test(sql)) claimed = true;
    return statement;
  });
  const result = await sweepNoahPackages(delayed);
  assert.equal(result.claimed, 1);
  assert.equal(result.errors, 0);
  const pending = (await jobs.get(USER, id)).noahPackageRun.queue;
  assert.equal(pending.expires, at + 90_000);
  assert.ok(pending.due <= at);
  w.f.advance(90_000);
  assert.equal((await sweepNoahPackages(deps)).claimed, 1);
  assert.equal(calls(w, 1).length, 1);
});
