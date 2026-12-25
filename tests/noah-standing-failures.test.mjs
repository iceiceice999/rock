// 失敗の数え方（W-noah-standing-10）。外の売り場の失敗は、手の記録とブレーキの側で数え、Agent の失敗（fail_streak）に足さない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { OWNER, AGENT, HOUR, handsFixture, handLine, reply } from './fixtures/noah/hands.mjs';
import { standingFixture } from './fixtures/noah/standing.mjs';

const BAD = 'coconala-requests', GOOD = 'crowdworks-jobs';
const row = (f) => f.rows('noah_standing_agents')[0];

for (const [name, broken] of [
  ['読めない（failed）', async () => ({ state: 'failed', summary: '' })],
  ['結果が分からない（unknown）', async () => ({ state: 'unknown', summary: '' })],
  ['例外', async () => { throw new Error('venue down'); }],
]) {
  void test(`1 つの売り場が 10 回続けて失敗しても（${String(name)}）、Agent は on のまま。その売り場だけ休み、ほかの売り場の仕事が進む`, async (t) => {
    const calls = { [BAD]: 0, [GOOD]: 0 };
    const f = handsFixture(t, {
      destination: (_hand, id) => ([BAD, GOOD].includes(id) ? { level: 'none' } : null),
      executors: { 'earn.sources.read': async (ctx) => { calls[ctx.destination] += 1; return ctx.destination === BAD ? broken() : { state: 'sent', summary: 'ok' }; } },
    });
    await f.entrust(); await f.agree({ destinations: [BAD, GOOD] });
    for (let i = 0; i < 10; i += 1) {
      await f.round(reply(handLine('earn.sources.read', { source: BAD }), handLine('earn.sources.read', { source: GOOD })));
      assert.deepEqual([row(f).state, row(f).fail_streak], ['on', 0]);
      f.advance(3 * HOUR);
    }
    assert.equal(calls[GOOD], 10);
    assert.equal(calls[BAD], 3, '3 回続けて失敗した後は、その売り場だけ休む');
    assert.deepEqual(f.rows('noah_hand_brakes', 'cleared_at IS NULL').map((b) => b.scope), [`pair:${OWNER}:${BAD}`]);
    assert.equal(f.count('noah_standing_messages', "code LIKE 'paused:%'"), 0);
    assert.equal(f.rt.starts.length, 10);
  });
}

void test('Agent 自身の実行が 3 回続けて失敗したら止まる（今のまま）。間に成功があれば、数え直す', async (t) => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: f.time() + 900 * 24 * HOUR, dailyRuns: 12 });
  const run = async (ok) => { await f.message(); await f.engine.tick(); if (ok) f.finish('できた'); else f.fail(); await f.engine.tick(); };
  for (const ok of [false, false, true, false, false]) await run(ok);
  assert.deepEqual([f.agentRow().state, f.agentRow().fail_streak], ['on', 2]);
  await run(false);
  assert.deepEqual([f.agentRow().state, f.agentRow().reason], ['paused', 'failures']);
  assert.equal(f.agentRow(OWNER, AGENT).fail_streak, 3);
});
