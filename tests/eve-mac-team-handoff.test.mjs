import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import { earnDesign } from '../lib/eve-earn-brief.ts';
import { EVE_RULES_DEFAULT } from '../lib/eve-rules.ts';
import { macTeam } from '../scripts/eve-mac-team.mjs';

const goal = '稼ぎたい。目標は1000円。';
const installed = engineeringModels.map((m) => ({ name:m.id, digest:m.digest, size:m.bytes }));
const list = async () => ({ installed, maxModelBytes:Infinity, codex:false, claude:false });
let answerNo = 0;
const answer = (messages) => {
  const text = messages.at(-1).content;
  const no = ++answerNo;
  return ['値段', '応募しない', '［', '見本', 'AI', '14日']
    .filter((word) => text.includes('「' + word + '」'))
    .join(' ') + ' の成果' + no + '。' +
    Array.from({ length:24 }, (_, i) => '項目' + no + '-' + i + 'の中身').join('、');
};

function service(t, extra = {}) {
  const root = join(mkdtempSync(join(tmpdir(), 'eve-mac-team-handoff-')), 'jobs');
  t.after(() => rmSync(join(root, '..'), { recursive:true, force:true }));
  const team = macTeam({
    root, list, load:() => ({ found:false, rules:EVE_RULES_DEFAULT }),
    ready:async () => null, confirm:async () => { throw Error('unexpected dialog'); },
    chat:() => async (messages) => answer(messages), ...extra,
  });
  return { root, team };
}

void test('停止要求はstatusに残し、未実行の担当を完了扱いにしない', async (t) => {
  const { team } = service(t);
  const plan = await team.plan({ goal, design:earnDesign(goal), model:'auto', work:'mac' }, new AbortController().signal);
  const draft = team.status(plan);
  assert.equal(draft.phase, 'draft');
  assert.match(draft.reason, /確認してから開始/);

  assert.deepEqual(await team.stop(plan), { phase:'stopped' });
  const stopped = team.status(plan);
  assert.equal(stopped.phase, 'paused');
  assert.equal(stopped.stopRequested, true);
  assert.ok(stopped.agents.every((agent) => agent.status === 'pending'));
  assert.ok(stopped.agents.every((agent) => /停止しました/u.test(agent.reason)));
});

void test('停止要求が後から来ても、完了した成果と本人確認待ちを保持する', async (t) => {
  const { team } = service(t);
  const plan = await team.plan({ goal, design:earnDesign(goal), model:'auto', work:'mac' }, new AbortController().signal);
  await team.approve(plan, new AbortController().signal);
  await team.idle();
  const done = team.status(plan);
  assert.equal(done.phase, 'awaiting_owner_acceptance');
  assert.ok(done.agents.every((agent) => agent.status === 'done' && agent.text));

  await team.stop(plan);
  const after = team.status(plan);
  assert.equal(after.phase, 'awaiting_owner_acceptance');
  assert.equal(after.stopRequested, true);
  assert.equal(after.reason, done.reason);
  assert.ok(after.agents.every((agent) => agent.status === 'done' && agent.text));
});

void test('stale handoff keeps the recorded running row and exposes its recovery reason', async (t) => {
  let workerEntered;
  const workerStarted = new Promise((resolve) => { workerEntered = resolve; });
  const { team } = service(t, {
    chat:(_engine, { signal }) => async () => {
      workerEntered();
      await new Promise((resolve, reject) => {
        if (signal.aborted) return reject(Error('aborted'));
        signal.addEventListener('abort', () => reject(Error('aborted')), { once:true });
      });
      return 'unreachable';
    },
  });
  const plan = await team.plan({ goal, design:earnDesign(goal), model:'auto', work:'mac' }, new AbortController().signal);
  await team.approve(plan, new AbortController().signal);
  await workerStarted;
  await team.stop(plan);
  await team.idle();
  const handoff = team.status(plan);
  assert.equal(handoff.phase, 'handoff');
  assert.equal(typeof handoff.reason, 'string');
  assert.ok(handoff.reason.length > 0);

  const after = team.status(plan);
  assert.equal(after.phase, 'handoff');
  assert.equal(after.stopRequested, true);
  assert.equal(after.agents[0].status, 'running');
  assert.equal(after.reason, handoff.reason);
});
