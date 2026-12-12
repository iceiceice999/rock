import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import parent from '../data/eve-combinations/affiliate-ai-tools-blog-rentracks-v2.json' with { type: 'json' };

const cli = new URL('../scripts/eve-agent-builder.mjs', import.meta.url);
const child = {
  ...parent,
  id: 'test:agent-builder',
  version: 1,
  parents: [{ id: parent.id, version: parent.version }],
};

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'eve-agent-builder-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return (name, combination) => {
    const path = join(dir, name + '.json');
    writeFileSync(path, JSON.stringify(combination));
    return path;
  };
}

function run(...paths) {
  return spawnSync(process.execPath, [fileURLToPath(cli), ...paths], { encoding: 'utf8' });
}

void test('Eve の子を作り、同一入力から親の版と同じ記録を再現する', (t) => {
  const save = fixture(t);
  const path = save('child', child);
  const first = run(path);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(run(path).stdout, first.stdout);
  const { combination, genome } = JSON.parse(first.stdout);
  assert.ok(combination.parents.some((ref) => ref.id === parent.id && ref.version === parent.version));
  assert.equal(genome.ref, child.id + '@1');
  const inherited = genome.parents.find((entry) => entry.ref === parent.id + '@' + parent.version);
  assert.equal(inherited.relation, 'base');
  assert.match(inherited.hash, /^[a-f0-9]{64}$/u);
  assert.ok(genome.active.length > 0);
});

void test('版の更新で変更前の工程を眠る単位に残す', (t) => {
  const save = fixture(t);
  const previous = run(save('child', child));
  assert.equal(previous.status, 0, previous.stderr);
  const { combination, genome } = JSON.parse(previous.stdout);
  const changed = combination.steps.find((step) => step.agent);
  assert.ok(changed);
  const update = {
    ...combination,
    version: 2,
    steps: combination.steps.map((step) => step.id === changed.id
      ? { ...step, agent: { ...step.agent, version: 'a'.repeat(64) } }
      : step),
  };
  const next = run(save('next', update), save('previous', combination));
  assert.equal(next.status, 0, next.stderr);
  const updated = JSON.parse(next.stdout).genome;
  assert.equal(updated.parents.find((entry) => entry.relation === 'previous').hash, genome.hash);
  const original = genome.active.find((gene) => gene.key === changed.id);
  assert.ok(updated.dormant.some((gene) => gene.key === original.key && gene.origin === original.origin));
});

void test('無い親の版と登録済みの版の重複を拒む', (t) => {
  const save = fixture(t);
  const missing = run(save('missing', { ...child, parents: [{ id: parent.id, version: 99 }] }));
  const duplicate = run(save('duplicate', parent));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /親の版が見つかりません/u);
  assert.equal(duplicate.status, 1);
  assert.match(duplicate.stderr, /同じ組み合わせ・版/u);
});

void test('前の版が欠けたローカルの親を拒む', (t) => {
  const save = fixture(t);
  const incomplete = { ...child, id: 'test:incomplete-parent', version: 2 };
  const dependent = { ...child, parents: [{ id: incomplete.id, version: incomplete.version }] };
  const result = run(save('dependent', dependent), save('incomplete', incomplete));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /前の版が見つかりません: test:incomplete-parent@1/u);
});

void test('収益の出口を持たない部品を、既存の Eve ビルドで本人用 ZIP にする', (t) => {
  const save = fixture(t);
  const example = new URL('../examples/eve-agent-engineering/meeting-actions.json', import.meta.url);
  const path = save('rules', JSON.parse(readFileSync(example, 'utf8')));
  const zipPath = join(path, '..', 'meeting-actions.zip');
  const first = run('--rules', path, zipPath);
  assert.equal(first.status, 0, first.stderr);
  const { manifest, selection, evaluated } = JSON.parse(first.stdout);
  assert.equal(manifest.id, 'meeting-actions');
  assert.equal(manifest.runtime.model, selection.model);
  assert.equal(evaluated, false);
  const original = readFileSync(zipPath);
  assert.equal(original.readUInt32LE(), 0x04034b50);
  const duplicate = run('--rules', path, zipPath);
  assert.equal(duplicate.status, 1);
  assert.deepEqual(readFileSync(zipPath), original);
});
