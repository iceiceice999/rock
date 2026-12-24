import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  existsSync,
  symlinkSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import {
  registerBuild,
  refreshRegistrations,
} from '../scripts/noah-registration-local.mjs';

const artifact = 'a'.repeat(64);
function home(t) {
  const dir = mkdtempSync(join(tmpdir(), 'noah-private-registration-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

void test('登録Agentが受け取るのは用途だけ。未登録中は保留し、設定後は同じ成果物を一度だけ登録', (t) => {
  const dir = home(t);
  let state = 'needs_profile';
  const revision = randomUUID();
  const options = {
    dir,
    call: (args) => {
      assert.deepEqual(args, ['prepare', 'local']);
      return { state, revision, email: 'private@example.invalid' };
    },
  };
  assert.equal(
    registerBuild('local', artifact, options).state,
    'needs_profile',
  );
  state = 'registered_local';
  const expected = { target: 'local', state, submitted: false };
  assert.deepEqual(refreshRegistrations(options), [{ ...expected, count: 1 }]);
  assert.deepEqual(registerBuild('local', artifact, options), expected);
  assert.deepEqual(refreshRegistrations(options), [{ ...expected, count: 1 }]);
  const file = join(dir, 'queue.sqlite');
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(readFileSync(file).includes('private@example.invalid'), false);
  state = 'paused';
  assert.equal(refreshRegistrations(options)[0].state, 'paused');
});

void test('異なる外部用途、偽の完了、未許可の項目、入力エラーは申込済みにならない', (t) => {
  const dir = home(t);
  const result = (target, raw) =>
    registerBuild(target, artifact, {
      dir,
      call: () => ({ revision: randomUUID(), ...raw }),
    });
  for (const target of ['coconala', 'agentboard']) {
    assert.deepEqual(result(target, { state: 'draft_offline' }), {
      target,
      state: 'draft_offline',
      submitted: false,
    });
    assert.equal(
      result(target, { state: 'not_permitted' }).state,
      'not_permitted',
    );
    for (const state of ['completed', 'registered_local', 'paid', 'approved'])
      assert.equal(result(target, { state }).state, 'locked');
    assert.equal(
      result(target, { state: 'draft_offline', revision: 'secret' }).state,
      'locked',
    );
  }
  for (const target of [
    'https://example.org',
    '../',
    '__proto__',
    'bank',
    'identityDocument',
  ])
    assert.throws(() => result(target, {}));
  assert.throws(() => registerBuild('local', 'input', { dir }));
  const result2 = registerBuild('local', artifact, {
    dir,
    call: () => {
      throw Error('private@example.invalid');
    },
  });
  assert.equal(result2.state, 'locked');
  assert.equal(
    readFileSync(join(dir, 'queue.sqlite')).includes('private@example.invalid'),
    false,
  );
});

void test('他のファイルを台帳として開かない', (t) => {
  const dir = home(t);
  symlinkSync(join(dir, 'other'), join(dir, 'queue.sqlite'));
  assert.throws(() =>
    registerBuild('local', artifact, {
      dir,
      call: () => ({ state: 'locked' }),
    }),
  );
  assert.equal(existsSync(join(dir, 'other')), false);
});

void test('設計票から通信不要でZIPを作り、任意の登録先を固定。実ユーザーのキーチェーンには接続しない', (t) => {
  const dir = home(t);
  const output = join(dir, 'agent.zip');
  const build = (path, ...args) =>
    spawnSync(
      process.execPath,
      [
        'scripts/eve-agent-builder.mjs',
        '--rules',
        'examples/eve-agent-engineering/meeting-actions.json',
        path,
        ...args,
      ],
      {
        encoding: 'utf8',
        env: { HOME: dir, PATH: process.env.PATH },
      },
    );
  const plain = join(dir, 'plain.zip');
  const before = build(plain);
  assert.equal(before.status, 0, before.stderr);
  assert.equal(existsSync(join(dir, 'Library')), false);
  const run = build(output, '--register', 'agentboard');
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.deepEqual(report.registration, {
    state: 'needs_setup',
    target: 'agentboard',
    submitted: false,
  });
  assert.deepEqual(report.manifest, JSON.parse(before.stdout).manifest);
  const db = new DatabaseSync(
    join(
      dir,
      'Library',
      'Application Support',
      'Noah',
      'registration',
      'queue.sqlite',
    ),
    { readOnly: true },
  );
  try {
    assert.equal(
      db.prepare('SELECT artifact FROM registrations').get().artifact,
      createHash('sha256').update(readFileSync(output)).digest('hex'),
    );
  } finally {
    db.close();
  }
  const bad = join(dir, 'bad.zip');
  assert.notEqual(build(bad, '--register', 'https://example.org').status, 0);
  assert.equal(existsSync(bad), false);
});
void test('利用停止と再設定を挟んだ場合、同一成果物を別名義へ自動で付け替えない', (t) => {
  const dir = home(t);
  const first = randomUUID(),
    second = randomUUID();
  const withProfile = (revision) => ({
    dir,
    call: () =>
      revision ? { state: 'registered_local', revision } : { state: 'paused' },
  });
  registerBuild('local', artifact, withProfile(first));
  refreshRegistrations(withProfile(null));
  assert.equal(
    refreshRegistrations(withProfile(second))[0].state,
    'profile_changed',
  );
  assert.equal(
    registerBuild('local', artifact, withProfile(second)).state,
    'profile_changed',
  );
  assert.equal(
    registerBuild('local', 'b'.repeat(64), withProfile(second)).state,
    'registered_local',
  );
  assert.equal(refreshRegistrations(withProfile(second)).length, 2);
  const db = new DatabaseSync(join(dir, 'queue.sqlite'), { readOnly: true });
  try {
    assert.equal(
      db
        .prepare('SELECT revision FROM registrations WHERE artifact=?')
        .get(artifact).revision,
      first,
    );
  } finally {
    db.close();
  }
});
