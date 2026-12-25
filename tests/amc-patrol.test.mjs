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
import {
  applyRepair,
  brokenLink,
  findRepair,
  repairKindNames,
  repairKinds,
  unusedImport,
} from '../scripts/amc-repair.mjs';
import {
  dailyPullRequests,
  openPullRequest,
  pullRequestsLeft,
  reservePullRequest,
  settlePullRequests,
} from '../scripts/amc-repair-pr.mjs';
import { investigate, newCloudState } from '../scripts/amc-eve-patrol.mjs';
import {
  AMC_STALLED_AFTER_MS,
  amcLastMove,
  amcStalled,
} from '../lib/eye/amc-ledger.ts';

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

const whole = { first: 0, end: 10_000 };
const task = (path, extra = {}) => ({
  paths: [path],
  owner: 'rock-a',
  reviewer: 'rock-b',
  reviewerRoleId: 'DEV11',
  ...extra,
});

await test('自動で直す切り替えは既定で閉じ、知らない名前が混ざれば全部閉じる', () => {
  for (const value of [undefined, '', ' ', 'on', 'true', 'doc-link,all'])
    assert.deepEqual(repairKinds(value), []);
  assert.deepEqual(repairKinds('doc-link, unused-import'), [
    'doc-link',
    'unused-import',
  ]);
});

await test('切れたリンクは、同じ名前のファイルが 1 つだけの時に限り直す', () => {
  const tracked = new Set([
    'docs/a/note.md',
    'docs/b/moved.md',
    'docs/b/live.md',
    'docs/c/twice.md',
    'docs/d/twice.md',
    'docs/e/README.md',
    'archive/old-only.md',
  ]);
  const at = (text) => brokenLink('docs/a/note.md', text, whole, tracked);
  const text = '前 [生](../b/live.md) と [切](moved.md "題") 後';
  const edit = at(text);
  assert.equal(
    applyRepair(text, edit),
    '前 [生](../b/live.md) と [切](../b/moved.md "題") 後',
  );
  assert.equal(at(applyRepair(text, edit)), null);
  for (const kept of [
    '[生](../b/live.md)',
    '[フォルダ](../b)',
    '[二つ](twice.md)',
    '[無い](nowhere.md)',
    '[よくある名前](README.md)',
    '[歴史](old-only.md)',
    '[根から](docs/b/moved.md)',
    '[見出し](moved.md#x)',
    '[外](https://example.com/moved.md)',
    '[頁](/moved.md)',
    '`[例](moved.md)`',
    '```md\n[例](moved.md)\n```',
    '<!-- [例](moved.md) -->',
    '<!--\n[例](moved.md)\n-->',
    '    [例](moved.md)',
  ])
    assert.equal(at(kept), null, kept);
  assert.equal(
    brokenLink('docs/a/note.md', text, { first: 1, end: 9 }, tracked),
    null,
  );
});

await test('使っていない import だけを外し、使う物・副作用・迷う物は残す', async () => {
  const path = 'lib/compute.ts';
  const fix = async (text) => {
    const edit = await unusedImport(path, text, whole);
    return edit && applyRepair(text, edit);
  };
  const tail = 'export const n = used(1);\n';
  assert.equal(
    await fix("import { used, gone } from './m';\n" + tail),
    "import { used } from './m';\n" + tail,
  );
  assert.equal(
    await fix("import { used } from './m';\nimport gone from './g';\n" + tail),
    "import { used } from './m';\n" + tail,
  );
  assert.equal(
    await fix("import {\n  used,\n  type Gone,\n} from './m';\n" + tail),
    "import {\n  used,\n} from './m';\n" + tail,
  );
  assert.equal(
    await fix("import { used, x as gone } from './m';\n" + tail),
    "import { used } from './m';\n" + tail,
  );
  for (const kept of [
    "import { used } from './m';\n" + tail,
    "import './side-effect';\nimport { used } from './m';\n" + tail,
    "import {} from './side-effect';\nimport { used } from './m';\n" + tail,
    "import type { T } from './m';\nexport const n: T = 1;\n",
    "import { used, noted } from './m';\n// noted は後で使う\n" + tail,
    "import { used, again } from './m';\nexport { again };\n" + tail,
    "import styles from './a.module.css';\n" + tail,
    "// eslint-disable-next-line\nimport gone from './g';\n" + tail,
    "import gone from './g';\nconst local = 1;\n",
    "import { gone } from './m';\ndeclare module './m' {}\n" + tail,
  ])
    assert.equal(await fix(kept), null, kept);
  const tsx =
    "import { Used, Gone } from './m';\nexport const V = () => <Used />;\n";
  const edit = await unusedImport('components/v.tsx', tsx, whole);
  assert.equal(edit.after, "import { Used } from './m';");
  assert.throws(() => applyRepair('different', edit));
  assert.throws(() => applyRepair(tsx, { ...edit, after: 'a\nb' }));
  assert.throws(() =>
    applyRepair(tsx, { ...edit, kind: 'doc-link', after: '' }),
  );
});

await test('同じ担当の検収・別の検収者が要るファイル・閉じた種類は直さない', async () => {
  const path = 'lib/compute.ts';
  const text = "import { used, gone } from './m';\nexport const n = used;\n";
  const find = (extra, kinds) =>
    findRepair(task(path, extra), path, text, whole, new Set([path]), kinds);
  assert.equal((await find({}, repairKindNames)).kind, 'unused-import');
  assert.equal(await find({}, []), null);
  assert.equal(await find({}, ['doc-link']), null);
  assert.equal(await find({ reviewer: 'rock-a' }, repairKindNames), null);
  assert.equal(await find({ reviewerRoleId: 'DEV10' }, repairKindNames), null);
  assert.equal(await find({ paths: [] }, repairKindNames), null);
});

const info = {
  path: 'lib/compute.ts',
  owner: 'rock-a',
  reviewer: 'rock-b',
};
const reserve = (state, id, now, extra = {}) =>
  reservePullRequest(
    state,
    { ...info, ...extra },
    { id, sha, blob: 'c'.repeat(40), kind: 'unused-import' },
    now,
  );

await test('PR は 24 時間に 5 つまで。別の担当の検収が無い物・柵の中は入れない', () => {
  const state = {};
  assert.throws(() => reserve(state, 'x', 0, { reviewer: 'rock-a' }));
  assert.throws(() => reserve(state, 'x', 0, { reviewer: '' }));
  assert.throws(() => reserve(state, 'x', 0, { path: 'lib/wallet.ts' }));
  assert.equal(state.prs, undefined);
  assert.equal(dailyPullRequests, 5);
  for (let i = 0; i < 5; i++) reserve(state, 'job-' + i, i);
  assert.equal(pullRequestsLeft(state, 10), 0);
  assert.throws(() => reserve(state, 'job-5', 10), /上限/);
  assert.equal(state.prs.length, 5);
  assert.ok(
    state.prs.every((p) => p.owner && p.reviewer && p.owner !== p.reviewer),
  );
  const tomorrow = 24 * 60 * 60_000;
  assert.equal(pullRequestsLeft(state, tomorrow - 1), 0);
  assert.equal(pullRequestsLeft(state, tomorrow), 1);
});

// GitHub の代わり。外へは何も送らない。
function github(over = {}) {
  const calls = [];
  const replies = {
    pull: {
      state: 'open',
      merged: false,
      draft: false,
      mergeable: true,
      head: { sha },
      base: { ref: 'main' },
    },
    checks: {
      total_count: 2,
      check_runs: [
        { name: 'verify', status: 'completed', conclusion: 'success' },
        { name: 'other', status: 'completed', conclusion: 'skipped' },
      ],
    },
    blob: 'c'.repeat(40),
    found: [],
    ...over,
  };
  const api = async (path, body, method = 'POST') => {
    calls.push([body ? method : 'GET', path, body]);
    if (path === 'pulls') return { number: 7 };
    if (path.startsWith('pulls?')) return replies.found;
    if (path === 'pulls/7') return replies.pull;
    if (path.includes('/check-runs')) return replies.checks;
    if (path.endsWith('/status')) return { total_count: 0, state: 'pending' };
    if (path.startsWith('contents/')) return { sha: replies.blob };
    return {};
  };
  return { api, calls, replies };
}

await test('直した物は PR になり、main へは書かない。全部の検査が通った後だけ入れる', async () => {
  const state = {};
  const item = reserve(state, 'job', 0);
  const first = github();
  await openPullRequest(first.api, item);
  assert.deepEqual(
    first.calls.map(([method, path]) => method + ' ' + path),
    [
      'POST git/refs',
      'POST pulls',
      'POST actions/workflows/ci.yml/dispatches',
    ],
  );
  assert.equal(first.calls[0][2].ref, 'refs/heads/codex/amc-auto-job');
  assert.match(first.calls[1][2].body, /作った担当: `rock-a`/);
  assert.match(first.calls[1][2].body, /検収した担当: `rock-b`/);

  const run = (conclusion, status = 'completed', name = 'verify') => ({
    total_count: 1,
    check_runs: [{ name, status, conclusion }],
  });
  const { pull } = first.replies;
  for (const over of [
    { checks: { total_count: 0, check_runs: [] } },
    { checks: run('failure') },
    { checks: run(null, 'in_progress') },
    { checks: run('success', 'completed', 'other') },
    { checks: { ...run('success'), total_count: 2 } },
    { pull: { ...pull, head: { sha: base } } },
    { pull: { ...pull, mergeable: null } },
    { blob: 'd'.repeat(40) },
  ]) {
    const mock = github(over);
    assert.equal(await settlePullRequests(mock.api, state), 0);
    assert.ok(mock.calls.every(([method]) => method === 'GET'));
    assert.equal(item.state, 'open');
  }
  const same = structuredClone(state);
  same.prs[0].reviewer = same.prs[0].owner;
  assert.equal(await settlePullRequests(github().api, same), 0);

  const good = github();
  assert.equal(await settlePullRequests(good.api, state), 1);
  assert.deepEqual(good.calls.at(-1), [
    'PUT',
    'pulls/7/merge',
    { sha, merge_method: 'merge' },
  ]);
  const again = github();
  assert.equal(await settlePullRequests(again.api, state), 0);
  assert.equal(again.calls.length, 0);
});

await test('PR を開く途中で切れても、次の回が枝から見つけ、二重に開かない', async () => {
  const state = {};
  reserve(state, 'job', 0);
  const mock = github({ found: [{ number: 7 }] });
  assert.equal(await settlePullRequests(mock.api, state), 1);
  assert.equal(mock.calls.filter(([, path]) => path === 'pulls').length, 0);
  const lost = {};
  reserve(lost, 'gone', 0);
  await settlePullRequests(github().api, lost);
  assert.equal(lost.prs[0].state, 'failed');
  assert.equal(pullRequestsLeft(lost, 1), 4);
});

await test('切り替えが閉じている巡回は、自動の直しを返さない', async () => {
  const runtime = (repairs) => ({
    environment: 'cloud',
    ...(repairs && { repairs }),
    models: [
      { id: 'a', sha256: 'a' },
      { id: 'b', sha256: 'b' },
    ],
    withModel: (dir, id, go, { onUsage }) => {
      let count = 0;
      return go(async (system, user, schema) => {
        onUsage({ input: 1, output: 1 });
        if (schema.properties.answer) return { answer: 'ACBA'[count++] };
        if (schema.properties.line) return { line: 0 };
        return { verdict: 'agree', reason: 'OK' };
      });
    },
  });
  for (const repairs of [undefined, []]) {
    const state = newCloudState(startState(0));
    for (let i = 0; i < 5; i++)
      assert.notEqual(
        (await investigate(state, runtime(repairs), 't')).kind,
        'auto',
      );
  }
});

await test('台帳の最後から 3 時間を超えた時だけ「止まっている」', () => {
  const last = amcLastMove({
    patrol: { lastContact: 1000, recent: [{ ended: 2000 }] },
  });
  assert.equal(last, 2000);
  assert.equal(AMC_STALLED_AFTER_MS, 3 * 60 * 60_000);
  assert.equal(amcStalled(last, last + AMC_STALLED_AFTER_MS), false);
  assert.equal(amcStalled(last, last + AMC_STALLED_AFTER_MS + 1), true);
  for (const broken of [
    null,
    {},
    { patrol: {} },
    { patrol: { lastContact: 'x' } },
  ])
    assert.equal(amcLastMove(broken), null);
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.match(read('../app/eye/operations/page.tsx'), /<AmcLedger \/>/);
  const view = read('../app/eye/operations/amc-ledger.tsx');
  assert.match(
    view,
    /amcStalled\(last, Date\.now\(\)\)\s*\? `[^`]*止まっている/,
  );
  assert.doesNotMatch(view, /24 ?時間/);
});
