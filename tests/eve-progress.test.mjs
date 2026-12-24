import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportDesign } from '../scripts/eve-mac-plan.ts';
import { formatExample, progressSources } from '../scripts/eve-progress.mjs';
import { workPass } from '../scripts/eve-next-work.mjs';

void test('an echoed input cannot be displayed as a test expectation', () => {
  assert.throws(() =>
    formatExample('入力を作ってください。/no_think', '未定と表示'),
  );
  assert.throws(() => formatExample('入力 A', ' 入力\nA '));
  assert.match(formatExample('担当が空欄', '未定と表示'), /未定と表示/);
  assert.match(formatExample('入力 A', '条件'.repeat(100)), /上記の合格条件/);
});
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'eve-progress-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const plan = {
    name: '期限を整理',
    summary: '担当者別にまとめる',
    input: '会議メモ',
    role: '担当者別に整列',
    outcome: '一覧',
    acceptance: '空欄は未定と記載',
  };
  const path = (name, id = 'agent') => join(root, 'projects', id, name);
  const put = (name, text, id = 'agent') => {
    mkdirSync(path('', id), { recursive: true });
    writeFileSync(path(name, id), text);
  };
  const register = (id = 'agent') =>
    put('eve-agent.json', JSON.stringify(exportDesign(plan)), id);
  register();
  const calls = [];
  const run = async (
    suggest = async (spec) => {
      calls.push(spec);
      return '未入力 → 未定';
    },
  ) =>
    workPass({
      root,
      batches: progressSources(root, suggest),
      infer: () => {
        throw Error('wrong provider');
      },
    });
  const verify = (revision, result, extra = {}) =>
    put(
      'verification.json',
      JSON.stringify({
        revision,
        result,
        evidence: '検証記録あり',
        acceptance: plan.acceptance,
        ...extra,
      }),
    );
  const view = () => readFileSync(join(root, '次の仕事.txt'), 'utf8');
  return { root, plan, path, put, register, calls, run, verify, view };
}
void test('Eve design → implementation → test → repair → retest → pass yields only the current task', async (t) => {
  const f = fixture(t);
  const expect = async (stage, n, calls) => {
    const s = await f.run();
    assert.deepEqual(
      [s.projects[0].stage, s.created, s.calls],
      [stage, n, calls],
    );
    assert.equal(s.projects.length, 1);
    return s.projects[0];
  };
  await expect('実装', 1, 0);
  await expect('実装', 0, 0);
  f.put('implementation.txt', 'untrusted-private-code');
  const test = await expect('テスト', 1, 1);
  await expect('テスト', 0, 0);
  assert.doesNotMatch(JSON.stringify(f.calls), /untrusted-private-code/);
  assert.equal(f.calls[0].合格条件, f.plan.acceptance);
  assert.equal(f.calls[0].入力の種類, f.plan.input);
  assert.match(f.view(), /未入力 → 未定/);
  assert.doesNotMatch(f.view(), /設計書があり/);
  f.verify(test.revision, 'fail');
  await expect('修正', 1, 0);
  await expect('修正', 0, 0);
  f.put('implementation.txt', 'changed');
  f.put('example.txt', 'メモ → 整理済み一覧');
  const next = await expect('テスト', 1, 0);
  assert.notEqual(next.revision, test.revision);
  f.verify(next.revision, 'pass');
  await expect('合格', 0, 0);
  assert.doesNotMatch(f.view(), /担当　|根拠　/);
  f.put('implementation.txt', 'changed again');
  await expect('テスト', 1, 0);
  f.plan.acceptance = '合格条件が変わった';
  f.register();
  await expect('テスト', 1, 0);
  assert.equal(f.calls.length, 1);
});
void test('pending, conflicting, invalid and symlinked evidence never creates a speculative task', async (t) => {
  const f = fixture(t);
  f.put('implementation.txt', 'x');
  f.put('ACTIVE', '');
  const [p] = (await f.run()).projects;
  assert.equal(p.stage, '進行中');
  rmSync(f.path('ACTIVE'));
  f.verify(p.revision, 'pass', { acceptance: '違う' });
  assert.equal((await f.run()).waiting, 1);
  f.verify(p.revision, 'pass', { evidence: ' ' });
  assert.equal((await f.run()).projects[0].stage, '入力の確認待ち');
  rmSync(f.path('verification.json'));
  symlinkSync(f.path('eve-agent.json'), f.path('example.txt'));
  assert.equal((await f.run()).created, 0);
  assert.equal(f.calls.length, 0);
});
void test('concurrent passes, unavailable model and retries create one manual review, never fake approval', async (t) => {
  const f = fixture(t);
  f.put('implementation.txt', 'x');
  let count = 0;
  const failed = async () => {
    count++;
    throw Error('model offline');
  };
  await Promise.all([f.run(failed), f.run(failed)]);
  const result = await f.run(failed);
  assert.equal(result.attempts, 1);
  assert.equal(count, 1);
  assert.equal(result.projects[0].stage, 'テスト');
  assert.match(f.view(), /本人が確認/);
  f.put('example.txt', '追加した実例');
  assert.equal((await f.run()).created, 0);
  assert.match(f.view(), /追加した実例/);
});
void test('a test that finishes or changes while inference is running supersedes the proposal', async (t) => {
  const f = fixture(t);
  f.put('implementation.txt', 'x');
  const [source] = progressSources(f.root);
  const s = await f.run(async () => {
    f.verify(source.read().progress.revision, 'pass');
    return '使わない';
  });
  assert.equal(s.created, 0);
  assert.equal(s.projects[0].stage, '合格');
  assert.doesNotMatch(f.view(), /使わない/);
});
void test('each registered design has independent claims, shared limit of three and STOP applies', async (t) => {
  const f = fixture(t);
  for (const id of ['b', 'c', 'd']) f.register(id);
  assert.equal((await f.run()).created, 3);
  assert.equal((await f.run()).created, 1);
  assert.equal((await f.run()).created, 0);
  writeFileSync(join(f.root, 'STOP'), '');
  f.put('implementation.txt', 'x');
  assert.equal((await f.run()).stopped, true);
  assert.equal(f.calls.length, 0);
});
