// 並列・記憶に触る変更の前に回す、継続と検収の試験のうち、今までの試験に無かった通しの分（docs/services/agent-engineering-rules.md の 18 章）。
// 仕組みは lib/noah-package-worker.ts・lib/noah-package-run-api.ts・lib/noah-ask.ts をそのまま呼ぶ。接続先は合成の相手で、外へは何も送らない。
// 確かめる事: 書き込みの工程で、本人の返事を待つ間・送った後に実行の場が消えた時・返事が分からないまま再開した時に、相手が受けた回数と、試行の数が増えない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { noahToolSha256 } from '../lib/noah-form.ts';
import { createNoahPackageRunService } from '../lib/noah-package-run-api.ts';
import { NOAH_PACKAGE_RUN_LIMITS } from '../lib/noah-package-run.ts';
import { sweepNoahPackages } from '../lib/noah-package-worker.ts';
import { NOAH_ASK_END_MESSAGES } from '../lib/noah-ask-store.ts';
import { createNoahShelfApi } from '../lib/noah-shelf-api.ts';
import { noahPackageType } from '../lib/noah-shelf-assembly.ts';
import { parseNoahShelfFlags } from '../lib/noah-shelf.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf, uuid, OPEN, ORIGIN } from './fixtures/noah/connect-world.mjs';

const OWNER = 'reviewer-a', PACKAGE = 'pkg:order-note', RUN = uuid(900);
const FLAGS = { ...OPEN, NOAH_SHELF_PUBLIC: 'true', NOAH_SHELF_CHAINS: 'true' };
const field = (name) => ({ inputSchema: { type: 'object', required: [name], properties: { [name]: { type: 'string', maxLength: 4000 } } } });
const lookup = tool('lookup', true, field('query')), saveNote = tool('save_note', false, field('text'));
const TYPE = noahPackageType('pkg:eve-shirabe-gakushu');
const answer = (text) => ({ content: [{ type: 'text', text }] });

/** 調べる（読み取り）→ 保存する（書き込み）の 2 工程を始め、保存の前で本人の確かめを待っている所まで進める。 */
async function waitingForOwner(t) {
  // hold がある間、保存の道具は、受け取った後に返事をしない（実行の場が、送った後に消えた時と同じ）。
  const behavior = { hold: null };
  const servers = {
    [hostOf(1)]: mcpServer({ tools: [lookup], call: () => answer('調べた文') }),
    [hostOf(2)]: mcpServer({ tools: [saveNote], before: async (body) => { if (body?.method === 'tools/call') await Promise.resolve(behavior.hold); }, call: () => answer('保存しました') }),
  };
  const w = await world(t, servers, { reviewers: [OWNER], env: FLAGS });
  const person = w.as(OWNER), deps = { ...person.deps, shelfFlags: parseNoahShelfFlags(FLAGS), sleep: async (ms) => { w.f.advance(ms); } };
  for (const n of [1, 2]) assert.equal((await person.connect(familyId(n), uuid(n))).body.state, 'connected');
  const put = await createNoahShelfApi(deps)(new Request(`${ORIGIN}/api/noah/shelf`, {
    method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(OWNER) },
    body: JSON.stringify({ action: 'put', revision: null, package: {
      schema: 'noah-package/1', id: PACKAGE, shelf: TYPE.shelf, topic: TYPE.topic, title: TYPE.title, promise: TYPE.promise, give: TYPE.give, get: TYPE.get,
      have: ['topic'], want: 'cited-text', checks: TYPE.checks, position: TYPE.position, status: 'draft', revision: 1,
      steps: [
        { ref: { kind: 'family', familyId: familyId(1), tool: 'lookup' }, consumes: ['topic'], produces: 'cited-report', ownerMinutes: 1 },
        { ref: { kind: 'family', familyId: familyId(2), tool: 'save_note' }, consumes: ['cited-report'], produces: 'cited-text', ownerMinutes: 0 },
      ],
    } }),
  }));
  assert.equal(put.status, 200, await put.clone().text());
  w.f.advance(61_000);

  const service = createNoahPackageRunService(deps);
  const started = await service.start(OWNER, true, {
    id: RUN, packageId: PACKAGE, connectionId: uuid(1), tool: 'lookup', input: { query: '資料' }, confirm: false, screen: null,
    toolSha256: await noahToolSha256({ name: lookup.name, description: lookup.description, inputSchema: lookup.inputSchema, readOnly: true }),
  });
  assert.equal(started.status, 202, JSON.stringify(started.body));
  await service.drive(OWNER, true, RUN, w.f.time() + NOAH_PACKAGE_RUN_LIMITS.chainMs, started.run);
  const run = () => w.work(RUN).noahPackageRun;
  assert.deepEqual([run().state, run().current, run().steps[1].wait?.reason], ['waiting', 1, 'confirm'], JSON.stringify(run()));

  const received = (n) => servers[hostOf(n)].log.filter((request) => request.rpc === 'tools/call').length;
  return {
    w, service, run, behavior,
    /** 相手が受けた回数・実行に残る試行の数・依頼の行の数を、工程ごとに。3 つは、いつも同じでなければならない。 */
    counts: () => [0, 1].map((step) => {
      const ids = run().steps[step].attempts.map((item) => item.askId);
      return [received(step + 1), ids.length, w.asked('owner_id=?', OWNER).filter((row) => ids.includes(row.id)).length];
    }),
    asks: () => w.asked('owner_id=?', OWNER).length,
    act: (action) => service.act(OWNER, true, RUN, { action, revision: w.work(RUN).revision }),
    /** 時間を空けて、2 つの巡回を同時に回す。 */
    sweepTwice: async (ms = 100_000) => {
      w.f.advance(ms);
      const done = await Promise.all([sweepNoahPackages(deps), sweepNoahPackages(deps)]);
      assert.deepEqual(done.map((item) => item.errors), [0, 0]);
      return done.reduce((sum, item) => sum + item.claimed, 0);
    },
  };
}

void test('本人の返事を待つ間は、巡回が何度来ても送らない。同時に 2 回「確かめて進める」を押しても、送るのは 1 回', async (t) => {
  const { w, service, run, counts, asks, sweepTwice } = await waitingForOwner(t);
  for (let round = 0; round < 3; round++) assert.equal(await sweepTwice(), 0);
  assert.deepEqual([counts(), asks()], [[[1, 1, 1], [0, 0, 0]], 1]);

  const revision = w.work(RUN).revision;
  const pressed = await Promise.all([1, 2].map(() => service.act(OWNER, true, RUN, { action: 'confirm', revision })));
  assert.deepEqual(pressed.map((item) => item.status).sort((a, b) => a - b), [200, 409]);
  await Promise.all(pressed.map(async (item) => { await item.run?.(); }));
  await service.advance(OWNER, true, RUN);
  assert.equal(run().state, 'succeeded');
  assert.equal(run().inspection.passed, true);
  assert.deepEqual([counts(), asks()], [[[1, 1, 1], [1, 1, 1]], 2]);
});

void test('書き込みを送った後に実行の場が消え、返事が分からない: 2 つの巡回が再開しても送り直さず、本人が押した時だけ 1 回送る', async (t) => {
  const { w, run, behavior, counts, asks, act, sweepTwice } = await waitingForOwner(t);
  let release;
  behavior.hold = new Promise((resolve) => { release = resolve; });
  const confirmed = await act('confirm');
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const lost = confirmed.run();
  for (let i = 0; i < 200 && counts()[1][0] === 0; i++) await pause(5);
  assert.deepEqual(counts()[1], [1, 1, 1], '相手は 1 回受けた');

  // 送った事だけが残っている仕事を、2 つの巡回が同時に取りに来る。取れるのは 1 つで、結果は「分からない」。
  assert.equal(await sweepTwice(), 1);
  const unknown = run();
  assert.deepEqual([unknown.state, unknown.steps[1].wait.reason, unknown.steps[1].attempts[0].state, unknown.steps[1].attempts[0].error],
    ['waiting', 'retry', 'unknown', NOAH_ASK_END_MESSAGES.unknown]);
  for (let round = 0; round < 3; round++) assert.equal(await sweepTwice(), 0);
  assert.deepEqual([counts(), asks()], [[[1, 1, 1], [1, 1, 1]], 2]);

  // 遅れて返事が届いても、分からないと書いた後の記録を変えない。
  behavior.hold = null;
  release();
  await lost;
  assert.deepEqual([run(), counts(), asks()], [unknown, [[1, 1, 1], [1, 1, 1]], 2]);

  // 本人が「もう一度」を押した時だけ、1 回増える。済んだ 1 つ目の工程は、やり直さない。
  const again = await act('retry');
  assert.equal(again.status, 200, JSON.stringify(again.body));
  await again.run?.();
  if (run().state === 'running') await sweepTwice();
  assert.deepEqual([run().state, run().steps[1].attempts.map((item) => item.state)], ['succeeded', ['unknown', 'succeeded']]);
  assert.deepEqual([counts(), asks()], [[[1, 1, 1], [2, 2, 2]], 3]);
  assert.equal(w.work(RUN).status, 'review', '本人の受領は、別に残る');
});

void test('書き込みを「頼んだ」と保存した後、依頼の行が入る前に実行の場が消えた: 2 つの巡回が再開しても自動で頼み直さず、本人が押した時だけ 1 回送る', async (t) => {
  const { w, run, counts, asks, act, sweepTwice } = await waitingForOwner(t);
  // この道具は、本人が前に確かめてある（確かめ待ちで偶然に止まらない。自動で頼み直す作りなら、相手まで届く）。
  const confirmed = JSON.stringify([{ name: 'save_note', sha256: run().steps[1].wait.toolSha256 }]);
  assert.equal(w.f.sql.prepare('UPDATE noah_connections SET confirmed_tools_json=? WHERE id=?').run(confirmed, uuid(2)).changes, 1);

  // 依頼の行を入れる書き込みの直前で、実行の場が消える（その書き込みは行われず、続きも二度と動かない）。
  const { db } = w.f, batch = db.batch.bind(db);
  const gone = new Promise((resolve) => {
    db.batch = (statements) => {
      if (!statements.some((item) => item.query.includes('INTO noah_asks'))) return batch(statements);
      db.batch = batch;
      resolve('gone');
      return new Promise(() => {});
    };
  });
  assert.equal(await Promise.race([gone, act('confirm')]), 'gone');
  assert.deepEqual([run().state, run().steps[1].attempts.map((item) => item.state)], ['running', ['running']], '仕事の側は「頼んだ」と保存済み');
  assert.deepEqual([counts(), asks()], [[[1, 1, 1], [0, 1, 0]], 1], '依頼の行は無く、相手は受けていない');

  // 2 つの巡回が同時に取りに来る。取れるのは 1 つで、結果は「分からない」。その後も、送らず、試行も増えない。
  assert.equal(await sweepTwice(), 1);
  const unknown = run();
  assert.deepEqual([counts(), asks()], [[[1, 1, 1], [0, 1, 0]], 1]);
  assert.deepEqual([unknown.state, unknown.steps[1].wait?.reason, unknown.steps[1].attempts.map((item) => item.state)], ['waiting', 'retry', ['unknown']]);
  for (let round = 0; round < 3; round++) assert.equal(await sweepTwice(), 0);
  assert.deepEqual([run(), counts(), asks()], [unknown, [[1, 1, 1], [0, 1, 0]], 1]);

  // 本人が「もう一度」を押した時だけ、相手は 1 回受ける。
  const again = await act('retry');
  assert.equal(again.status, 200, JSON.stringify(again.body));
  await again.run?.();
  if (run().state === 'running') await sweepTwice();
  assert.deepEqual([run().state, run().steps[1].attempts.map((item) => item.state)], ['succeeded', ['unknown', 'succeeded']]);
  assert.deepEqual([counts(), asks()], [[[1, 1, 1], [1, 2, 1]], 2]);
});
