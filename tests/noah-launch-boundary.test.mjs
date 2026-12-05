// G6（docs/noah/mvp-launch.md の 8 章「止め方」）の境目。監査（Codex チャット 215）の 8 番: 切り替えと同時の依頼・再送・滞留。
// 切り替えは環境変数で、変えた後に配り直す（spec-97 の 7 章）。だから、ここでは「開いている入口（古い配備）」と「閉じた入口（新しい配備）」を、
// 同じ表の上に 2 つ並べて動かす。閉じた時に何が止まり、何が残るかの基本は tests/noah-launch-ops.test.mjs の「closing the switches」。ここは、その境目だけ。
// 通信はしない。接続先は、この試験の中の合成のサーバー。相手が受けた要求を数えて、閉じた側から何も送らない事・呼び直さない事を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_ASK_MESSAGES } from '../lib/noah-ask.ts';
import { NOAH_ASK_END_MESSAGES, NOAH_ASK_STOP_MESSAGES } from '../lib/noah-ask-store.ts';
import { NOAH_CONNECT_MESSAGES } from '../lib/noah-connect.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { noahToolSha256 } from '../lib/noah-form.ts';
import { createIntakeTick } from '../lib/noah-intake-api.ts';
import { NOAH_WAKE, noahWakeSignature } from '../lib/noah-intake-wake.ts';
import { NOAH_SWEEP_CONNECTING_MESSAGE } from '../lib/noah-sweep.ts';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf, uuid, handshakes, OPEN, ORIGIN } from './fixtures/noah/connect-world.mjs';

const MINUTE = 60_000;
/** 試験だけの、合図の鍵（32 文字以上）。本物の鍵ではない。 */
const KEY = 'synthetic-boundary-wake-test-key'.repeat(2);
/** 一覧は開いたまま、接続と依頼だけを閉じる（spec-97 の 7 章の表の 3 行目）。 */
const ASK_CLOSED = { NOAH_INTAKE_PUBLIC: 'true', NOAH_ASK_FORM: 'false' };
const brief = ({ status, body }) => [status, body.state ?? body.ask?.state ?? null, body.error ?? null];
const lookup = () => tool('lookup', true, { description: 'Looks up a player.', inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } } });
const calls = (server) => server.log.filter((request) => request.rpc === 'tools/call');
const form = async (definition, input) => ({ tool: definition.name, input, toolSha256: await noahToolSha256({ name: definition.name, description: definition.description ?? '', inputSchema: definition.inputSchema, readOnly: definition.annotations?.readOnlyHint === true }) });
/** 相手が、ある要求の所で、返事をしないまま止まる。open() で、返事をする。 */
function gate() {
  let open, reached;
  const opened = new Promise((resolve) => { open = resolve; }), arrived = new Promise((resolve) => { reached = resolve; });
  return { opened, arrived, open, reached };
}
/** 応答の後に続く仕事が、全部終わるのを待つ（途中で増えた分も）。 */
const settle = async (waiting) => { for (let seen = -1; seen !== waiting.length;) { seen = waiting.length; await Promise.all(waiting); } };
/** 署名の付いた巡回の合図を 1 回送る（専用の Worker と同じ形）。 */
async function wake(w, env) {
  const tick = createIntakeTick({ ...w.f.deps, authenticate: async () => { throw Error('UNAUTHORIZED'); }, reviewers: [], flags: parseNoahFlags(env), wakeKey: KEY });
  const timestamp = String(w.f.time());
  const response = await tick(new Request(`${ORIGIN}${NOAH_WAKE.path}`, { method: 'POST', body: '{}', headers: { 'x-noah-time': timestamp, 'x-noah-signature': await noahWakeSignature(KEY, timestamp) } }));
  return { status: response.status, body: await response.json() };
}
/** 合成の相手。hold[rpc] に gate を置くと、その要求で止まる。 */
function holdingServer(definition) {
  const hold = {};
  return { hold, server: mcpServer({ tools: [definition], before: async (body) => { const stop = hold[body?.method]; if (stop) { stop.reached(); await stop.opened; } } }) };
}

void test('G6 flip: an ask accepted just before closing runs once and finishes; the same moment on the closed side creates nothing', async (t) => {
  const definition = lookup();
  const { hold, server } = holdingServer(definition), second = mcpServer();
  const w = await world(t, { [hostOf(1)]: server, [hostOf(2)]: second });
  const waiting = [], waitUntil = (work) => { waiting.push(work); };
  const before = w.as('owner-a', { env: OPEN, waitUntil });
  const after = w.as('owner-a', { env: ASK_CLOSED, waitUntil });
  assert.deepEqual(brief(await before.connect(familyId(1), uuid(1))), [200, 'connected', null]);
  const planOfSecond = (await before.plan(familyId(2))).body.planSha256;

  // 古い配備（開いている）が依頼を受け付けた。実行は、相手との握手の所で止まっている（まだ道具は呼んでいない）。
  hold.initialize = gate();
  assert.equal((await before.ask({ id: uuid(10), connectionId: uuid(1), form: await form(definition, { query: 'q' }) })).status, 202);
  await hold.initialize.arrived;
  assert.deepEqual([w.asked()[0].state, w.asked()[0].tool_calls, calls(server).length], ['running', 0, 0]);

  // 同じ時に、新しい配備（閉じた）へ、同じ本人の別の依頼と、別の Agent への接続と、道具の一覧が届く。どれも 503。行も作らず、相手へも送らない。
  const sent = second.log.length;
  const [refusedAsk, refusedConnect, refusedTools] = await Promise.all([
    after.ask({ id: uuid(11), connectionId: uuid(1), form: await form(definition, { query: 'r' }) }),
    after.connect(familyId(2), uuid(2), planOfSecond),
    after.tools(uuid(1)),
  ]);
  assert.deepEqual([brief(refusedAsk), brief(refusedConnect), brief(refusedTools)], [[503, null, NOAH_ASK_MESSAGES.closed], [503, null, NOAH_CONNECT_MESSAGES.closed], [503, null, NOAH_CONNECT_MESSAGES.toolsClosed]]);
  assert.deepEqual([w.asked().length, w.rows().length, second.log.length], [1, 1, sent]);
  // 受け付けた依頼は、閉じた側からも読める（進んでいる）。
  assert.deepEqual(brief(await after.askGet(uuid(10))), [200, 'running', null]);

  // 相手が答えると、受け付けた依頼は、そのまま最後まで進む。道具を呼んだのは 1 回だけ。成果は Work にある。
  const stop = hold.initialize;
  delete hold.initialize;
  stop.open();
  await settle(waiting);
  const [done] = w.asked('id=?', uuid(10));
  assert.deepEqual([done.state, done.tool_calls, calls(server).length], ['succeeded', 1, 1]);
  assert.equal(w.work(done.work_id).noahRemote.result.text, 'lookup ok');
  const read = await after.askGet(uuid(10));
  assert.deepEqual([read.status, read.body.state, read.body.result.text], [200, 'succeeded', 'lookup ok']);
  // 閉じた後に、新しい依頼の行は増えていない。
  assert.deepEqual(w.asked().map((row) => row.id), [uuid(10)]);
});

void test('G6 resend: the same operation sent again across closing and reopening never makes a second row, handshake or call', async (t) => {
  const definition = lookup();
  const server = mcpServer({ tools: [definition] });
  const w = await world(t, { [hostOf(1)]: server });
  const open = w.as('owner-a', { env: OPEN }), closed = w.as('owner-a', { env: ASK_CLOSED });
  const plan = (await open.plan(familyId(1))).body.planSha256;
  assert.deepEqual(brief(await open.connect(familyId(1), uuid(1), plan)), [200, 'connected', null]);
  const asked = { id: uuid(10), connectionId: uuid(1), form: await form(definition, { query: 'q' }) };
  assert.equal((await open.ask(asked)).status, 202);
  const shaken = handshakes(server);
  assert.deepEqual([w.asked()[0].state, calls(server).length], ['succeeded', 1]);

  // 応答が届かず、画面が、閉じた後に同じ依頼を送り直した: 503 ではなく、その依頼の今（成果まで）を返す。もう 1 回は呼ばない（spec-87 の 11.3 の 5）。
  const again = await closed.ask(asked);
  assert.deepEqual([again.status, again.body.id, again.body.state, again.body.result?.text], [200, uuid(10), 'succeeded', 'lookup ok']);
  // 同じ ID で中身を変えた物は、閉じていても 409（別の依頼として通さない）。
  assert.deepEqual(brief(await closed.ask({ ...asked, form: await form(definition, { query: 'other' }) })), [409, null, NOAH_ASK_MESSAGES.changedRequest]);
  assert.deepEqual([w.asked().length, calls(server).length, handshakes(server)], [1, 1, shaken]);

  // 同じ接続の送り直しは、閉じている間は 503（spec-74 の 11.3 の 1: 切り替えを先に見る）。行は増えず、握手もしない。
  assert.deepEqual(brief(await closed.connect(familyId(1), uuid(1), plan)), [503, null, NOAH_CONNECT_MESSAGES.closed]);
  assert.deepEqual([w.rows().length, handshakes(server)], [1, shaken]);

  // 閉じている間に断られた新しい依頼は、何も残さない。開け直した後に送り直すと、1 回だけ受け付けて、1 回だけ呼ぶ。
  const later = { id: uuid(12), connectionId: uuid(1), form: await form(definition, { query: 'later' }) };
  assert.deepEqual(brief(await closed.ask(later)), [503, null, NOAH_ASK_MESSAGES.closed]);
  assert.equal(w.asked('id=?', uuid(12)).length, 0);
  const reopened = w.as('owner-a', { env: OPEN });
  w.f.advance(MINUTE);
  assert.equal((await reopened.ask(later)).status, 202);
  const twice = await reopened.ask(later);
  assert.deepEqual([twice.status, twice.body.state], [200, 'succeeded']);
  assert.deepEqual([w.asked().length, calls(server).length], [2, 2]);
  // 開け直した後の、接続の送り直しは、同じ行（同じ版）を返す。2 つ目の行も、握手もしない。
  const row = w.rows()[0];
  const resent = await reopened.connect(familyId(1), uuid(1), plan);
  assert.deepEqual([resent.status, resent.body.id, resent.body.state, resent.body.revision], [200, uuid(1), 'connected', row.revision]);
  assert.deepEqual([w.rows().length, handshakes(server) - shaken], [1, 1], '握手は、開け直した後の新しい依頼 1 件の分だけ');
});

void test('G6 stuck: while the patrol is closed nothing is swept, the owner can still stop, and the first wake after reopening sweeps without calling', async (t) => {
  const definition = lookup();
  const { hold, server } = holdingServer(definition);
  const w = await world(t, { [hostOf(1)]: server });
  const waiting = [], a = w.as('owner-a', { env: OPEN, waitUntil: (work) => { waiting.push(work); } });
  assert.deepEqual(brief(await a.connect(familyId(1), uuid(1))), [200, 'connected', null]);

  // 1: 道具を呼んだ所で、実行の場が落ちた依頼（相手へ送った印あり）。相手は答えないまま。
  hold['tools/call'] = gate();
  assert.equal((await a.ask({ id: uuid(10), connectionId: uuid(1), form: await form(definition, { query: 'sent' }) })).status, 202);
  await hold['tools/call'].arrived;
  // 2: 送る前に落ちた依頼。3: 受け付けた後、実行が始まらなかった依頼。4: つなぐ途中で止まった接続。（表を直に置く。実行の場が無い事を作るため）
  const at = w.f.time();
  const ask = (n, state, toolCalls, lease) => w.f.sql.prepare("INSERT INTO noah_asks(id,owner_id,connection_id,work_id,request_sha256,mode,host,tool,tool_sha256,state,tool_calls,lease_until,revision,created_at,updated_at) VALUES(?,?,?,?,?,'form',?,?,?,?,?,?,1,?,?)")
    .run(uuid(n), 'owner-a', uuid(1), uuid(100 + n), 'a'.repeat(64), hostOf(1), 'lookup', 'b'.repeat(64), state, toolCalls, lease, at, at);
  ask(11, 'running', 0, at + 30_000);
  ask(12, 'queued', 0, 0);
  const connection = w.rows()[0];
  w.f.sql.prepare("INSERT INTO noah_connections(id,owner_id,family_key,agent_id,digest,request_sha256,connect_json,connect_sha256,plan_sha256,place,state,consent_json,price_json,cost_taps,cost_typed,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'provider','probing','{}','{}',0,0,2,?,?)")
    .run(uuid(2), 'owner-b', connection.family_key, connection.agent_id, connection.digest, 'c'.repeat(64), connection.connect_json, connection.connect_sha256, connection.plan_sha256, at, at);

  // 全部を閉じた（接続と依頼・一覧・巡回）。実行の場が持つ時間（30 秒）を過ぎても、巡回が閉じている間は、後始末をしない（spec-97 の 4 章）。
  w.f.advance(10 * MINUTE);
  const closedWake = await wake(w, {});
  assert.deepEqual(closedWake, { status: 200, body: { disabled: true } });
  const state = () => Object.fromEntries(w.asked().map((row) => [row.id, row.state]));
  assert.deepEqual(state(), { [uuid(10)]: 'running', [uuid(11)]: 'running', [uuid(12)]: 'queued' });
  assert.equal(w.rows('id=?', uuid(2))[0].state, 'probing');

  // 本人は、閉じている間も「止める」で終えられる（実行の場が無い依頼は、その場で止まる）。相手へは何も送らない。
  const closed = w.as('owner-a', { env: {} });
  const sentBefore = server.log.length;
  const current = (await closed.askGet(uuid(10))).body;
  const stopped = await closed.askStop(uuid(10), current.revision);
  assert.deepEqual([stopped.status, stopped.body.state, stopped.body.error], [200, 'stopped', NOAH_ASK_STOP_MESSAGES.stoppedAfterCall]);
  assert.equal(server.log.length, sentBefore);

  // 巡回を開け直した最初の合図で、残りを片付ける。送る前に落ちた依頼と、始まらなかった依頼は「失敗」（もう一度頼める）。つなぐ途中の接続は切る。
  // 道具を呼び直さない。相手へは、巡回の握手のほかに何も送らない。
  const opened = await wake(w, { NOAH_PATROL_ENABLED: 'true' });
  assert.equal(opened.status, 200);
  assert.deepEqual(opened.body.swept, { asksUnknown: 0, asksFailed: 2, asksStopped: 0, connections: 1 });
  assert.deepEqual(state(), { [uuid(10)]: 'stopped', [uuid(11)]: 'failed', [uuid(12)]: 'failed' });
  const interrupted = await closed.askGet(uuid(11));
  assert.deepEqual([interrupted.body.state, interrupted.body.error], ['failed', NOAH_ASK_END_MESSAGES.interrupted]);
  assert.deepEqual([w.rows('id=?', uuid(2))[0].state, w.rows('id=?', uuid(2))[0].error], ['disconnected', NOAH_SWEEP_CONNECTING_MESSAGE]);
  assert.equal(calls(server).length, 1, '道具を呼んだのは、落ちる前の 1 回だけ');
  // 2 回目の合図では、何も片付けない（同じ物を 2 回終えない）。
  const next = await wake(w, { NOAH_PATROL_ENABLED: 'true' });
  assert.deepEqual([next.status, next.body.swept], [200, undefined]);

  // 落ちた実行の場が、遅れて答えを受け取っても、終えた依頼を書き換えない（止めた依頼の成果は採らない）。
  const late = hold['tools/call'];
  delete hold['tools/call'];
  late.open();
  await settle(waiting);
  assert.equal(state()[uuid(10)], 'stopped');
});
