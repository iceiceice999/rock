import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inventory } from '../scripts/amc-owners.mjs';
import {
  claim,
  choose,
  extend,
  finish,
  rotation,
  startState,
} from '../scripts/amc-patrol.mjs';
import {
  interval,
  decisionsFor,
  nextUnit,
  overdue,
  pulse,
} from '../scripts/amc-patrol-watch.mjs';
import { withAutonomyLock } from '../scripts/amc-autonomy-store.mjs';

const base = 'a'.repeat(40),
  sha = 'b'.repeat(40);
const files = [
  'app/noah/profile/page.tsx',
  'app/noah/billing/page.tsx',
  'components/noah-profile.tsx',
  'db/schema.ts',
  'README.md',
  '.codex/agents/amc.toml',
  'archive/old.md',
  'app/princeton/page.tsx',
];
const index = inventory(files);
const queue = rotation(index);
const begin = (state) => claim(state, index, base, 0).task;

await test('全件の一巡で個別担当を一度だけ取り上げ、最初の18回に全担当が入る', () => {
  const all = inventory();
  const units = rotation(all);
  const paths = units.flatMap((entry) => entry.paths);
  const eligible = [...all.paths.values()].filter((r) => r.mode === 'assigned');
  assert.ok(
    units.every((unit) => unit.paths.length > 0 && unit.paths.length <= 16),
  );
  assert.deepEqual(
    paths.sort((a, b) => a.localeCompare(b)),
    eligible.map((r) => r.path).sort((a, b) => a.localeCompare(b)),
  );
  const state = startState(0),
    owners = new Set(eligible.map((row) => row.owner));
  for (let i = 0; i < owners.size; i++) {
    const next = claim(state, all, base, i).task;
    finish(state, next.id, 'checked', '担当照合', [], i);
  }
  assert.deepEqual(new Set(state.recent.map((r) => r.owner)), owners);
});

await test('二重開始、古い任務の報告、長時間停止後の自動再実行を拒否', () => {
  const state = startState(0),
    task = begin(state);
  assert.equal(claim(state, index, base, 1).phase, 'busy');
  const restored = JSON.parse(JSON.stringify(state));
  assert.equal(claim(restored, index, base, overdue).phase, 'inspect');
  assert.throws(() => finish(restored, 'old', 'checked', 'test', [], overdue));
  assert.deepEqual(restored.active, task);
  restored.paused = true;
  assert.throws(() => finish(restored, task.id, 'checked', 'test', [], 1));
  finish(restored, task.id, 'blocked', '中断', [], overdue);
  assert.equal(nextUnit(restored, queue, overdue).phase, 'paused');
  restored.paused = false;
  assert.notEqual(nextUnit(restored, queue, overdue).unit, task.unit);
  assert.throws(() =>
    finish(restored, task.id, 'blocked', '再送', [], overdue),
  );
});

await test('選択待ちを飛ばし、本人が選んだものを優先する。回答の上書きと重複引受を拒否', () => {
  const state = startState(0),
    task = begin(state);
  finish(state, task.id, 'choice', '表示の順', ['日付', '利用頻度'], 1);
  const another = begin(state);
  assert.notEqual(another.unit, task.unit);
  assert.throws(() => extend(state, index, another.id, task.paths));
  finish(state, another.id, 'checked', '試験', [], 2);
  assert.throws(() => choose(state, task.id, 'unknown'));
  choose(state, task.id, 'B');
  assert.throws(() => choose(state, task.id, 'A'));
  const resumed = begin(state);
  assert.equal(resumed.unit, task.unit);
  assert.equal(resumed.decision.answer, 'B');
  finish(state, resumed.id, 'blocked', '依存待ち', [], 3);
  assert.notEqual(nextUnit(state, queue, 4).unit, task.unit);
  assert.equal(nextUnit(state, queue, interval * 6 + 3).unit, task.unit);
});

await test('同じ担当の追加範囲に限定し、自己検収・別版・対象外の差分を拒否', () => {
  const state = startState(0),
    task = begin(state);
  extend(state, index, task.id, ['components/noah-profile.tsx']);
  assert.equal(task.paths.length, 2);
  for (const path of files.slice(3))
    assert.throws(() => extend(state, index, task.id, [path]));
  assert.throws(() =>
    extend(state, index, task.id, ['app/noah/billing/page.tsx']),
  );
  const commit = { sha, parent: base, paths: task.paths };
  const report = (reviewer, c) =>
    finish(state, task.id, 'reviewed', '再現と回帰検査', [reviewer, sha], 1, c);
  assert.throws(() => report(task.owner, commit));
  assert.throws(() => report(task.reviewer, { ...commit, parent: sha }));
  assert.throws(() =>
    report(task.reviewer, { ...commit, paths: [...task.paths, 'README.md'] }),
  );
  assert.equal(report(task.reviewer, commit).sha, sha);
  assert.equal(state.active, null);
});

await test('選択が全件保留でも待機し、見送りで次の一巡に戻る', () => {
  const single = inventory([files[0]]),
    state = startState(0);
  const { task } = claim(state, single, base, 1);
  finish(state, task.id, 'choice', '配置', ['上', '下'], 2);
  assert.equal(claim(state, single, base, 3).phase, 'waiting');
  choose(state, task.id, 'skip');
  assert.equal(claim(state, single, base, 4).phase, 'claimed');
});

await test('監視は停止・期限・次の担当を再計算するだけで、作業を実行も再開もしない', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'amc-patrol-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const state = startState(0);
  const save = () =>
    writeFileSync(join(dir, 'patrol.json'), JSON.stringify(state));
  writeFileSync(
    join(dir, 'units.json'),
    JSON.stringify({ units: queue, head: base }),
  );
  save();
  assert.equal(pulse(dir, interval * 3).missed, true);
  begin(state);
  save();
  assert.equal(pulse(dir, overdue).phase, 'inspect');
  state.paused = true;
  save();
  assert.equal(pulse(dir, overdue).phase, 'paused');
  assert.deepEqual(
    JSON.parse(readFileSync(join(dir, 'patrol.json'), 'utf8')),
    state,
  );
  await withAutonomyLock(dir, async () => {
    await assert.rejects(
      withAutonomyLock(dir, () => {}),
      /locked/,
    );
  });
});

await test('回答後に対象の一部が消えても他担当は進められる', () => {
  const state = startState(0),
    task = begin(state);
  extend(state, index, task.id, ['components/noah-profile.tsx']);
  finish(state, task.id, 'choice', '選択', ['案1', '案2'], 1);
  choose(state, task.id, 'A');
  const changed = inventory([files[0], files[1]]);
  assert.equal(decisionsFor(state, rotation(changed))[0].stale, true);
  assert.equal(claim(state, changed, base, 2).task.paths[0], files[1]);
  choose(state, task.id, 'skip');
  assert.equal(state.decisions.length, 0);
});

await test('保留の期限までは別任務からも拡張できない', () => {
  const scope = inventory([files[0], files[2]]);
  const state = startState(0),
    first = claim(state, scope, base, 0).task;
  finish(state, first.id, 'blocked', '一時中断', [], 1);
  const second = claim(state, scope, base, 2).task;
  assert.throws(
    () => extend(state, scope, second.id, first.paths, 3),
    /待機中/,
  );
  assert.equal(
    extend(state, scope, second.id, first.paths, interval * 6 + 1).paths.length,
    2,
  );
});
