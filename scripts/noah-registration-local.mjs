// The local builder only gives this agent a destination and an artifact digest.
// Profile values never enter this process. A receipt is a reference, not a credential.
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
} from 'node:fs';

const source = fileURLToPath(
  new URL('../toolkits/noah-registration/Registration.swift', import.meta.url),
);
const root = join(
  homedir(),
  'Library',
  'Application Support',
  'Noah',
  'registration',
);
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const targets = ['local', 'agentboard', 'coconala'];
export function destination(value) {
  if (!targets.includes(value))
    throw Error('登録先は local、agentboard、coconala から選んでください。');
  return value;
}

function owned(path, dir = false) {
  const st = lstatSync(path);
  if (
    !(dir ? st.isDirectory() : st.isFile()) ||
    st.uid !== process.getuid() ||
    (st.mode & 0o077) !== 0
  )
    throw Error('登録Agentの保存場所とアクセス権を確認してください。');
}
function prepare(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  owned(dir, true);
}
function binary() {
  return join(
    root,
    'noah-registration-' + hash(readFileSync(source)).slice(0, 24),
  );
}

function install() {
  if (process.platform !== 'darwin')
    throw Error('本人情報の保存にはMacが必要です。');
  prepare(root);
  const path = binary();
  if (!existsSync(path)) {
    const temp = path + '.' + randomUUID();
    const build = spawnSync('/usr/bin/xcrun', ['swiftc', source, '-o', temp], {
      stdio: ['ignore', 'ignore', 'inherit'],
      timeout: 120000,
    });
    if (build.status !== 0)
      throw Error('MacのCommand Line Toolsと空き容量を確認してください。');
    chmodSync(temp, 0o700);
    renameSync(temp, path);
  }
  owned(path);
}

function native(args, interactive = false) {
  if (process.platform !== 'darwin' || !existsSync(binary()))
    return { state: 'needs_setup' };
  const path = binary();
  owned(root, true);
  owned(path);
  const child = spawnSync(path, args, {
    stdio: interactive
      ? ['inherit', 'pipe', 'inherit']
      : ['ignore', 'pipe', 'ignore'],
    encoding: 'utf8',
    timeout: interactive ? undefined : 15000,
    maxBuffer: 1024,
    env: { PATH: '/usr/bin:/bin', HOME: homedir(), LANG: 'en_US.UTF-8' },
  });
  if (child.status !== 0) {
    if (interactive) throw Error('保存情報を変更できませんでした。');
    return { state: 'locked' };
  }
  return JSON.parse(child.stdout);
}

function table(dir, work) {
  prepare(dir);
  const path = join(dir, 'queue.sqlite');
  if (lstatSync(path, { throwIfNoEntry: false })) owned(path);
  const db = new DatabaseSync(path);
  try {
    chmodSync(path, 0o600);
    db.exec(
      'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS registrations(target TEXT, artifact TEXT, state TEXT NOT NULL, revision TEXT, PRIMARY KEY(target,artifact)); BEGIN IMMEDIATE',
    );
    const result = work(db);
    db.exec('COMMIT');
    return result;
  } finally {
    db.close();
  }
}

function resolve(target, call) {
  try {
    const { state, revision } = call(['prepare', destination(target)]);
    if (
      [
        'needs_setup',
        'needs_profile',
        'paused',
        'locked',
        'not_permitted',
      ].includes(state)
    )
      return { state, revision: null };
    if (
      state === (target === 'local' ? 'registered_local' : 'draft_offline') &&
      typeof revision === 'string' &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(revision)
    )
      return { state, revision };
  } catch {
    /* Never forward provider errors. */
  }
  return { state: 'locked', revision: null };
}

// Never send to a URL from a prompt or ZIP. Save pending work without its source path.
// Re-resolve authorization every time, including when an identical build already exists.
// An existing owner binding survives a pause and cannot be silently reassigned.
function binding(previous, next) {
  if (!previous || previous === next.revision) return next;
  return {
    state: next.revision ? 'profile_changed' : next.state,
    revision: previous,
  };
}

export function registerBuild(
  target,
  artifact,
  { dir = root, call = native } = {},
) {
  destination(target);
  if (typeof artifact !== 'string' || !/^[a-f0-9]{64}$/.test(artifact))
    throw Error('成果物のハッシュを確認してください。');
  return table(dir, (db) => {
    const previous = db
      .prepare(
        'SELECT revision FROM registrations WHERE target=? AND artifact=?',
      )
      .get(target, artifact);
    const { state, revision } = binding(
      previous?.revision,
      resolve(target, call),
    );
    db.prepare('INSERT OR REPLACE INTO registrations VALUES(?,?,?,?)').run(
      target,
      artifact,
      state,
      revision,
    );
    return { target, state, submitted: false };
  });
}

export function refreshRegistrations({ dir = root, call = native } = {}) {
  return table(dir, (db) => {
    const update = db.prepare(
      'UPDATE registrations SET state=?,revision=? WHERE target=? AND artifact=?',
    );
    const answers = new Map();
    for (const { target, artifact, revision } of db
      .prepare('SELECT target,artifact,revision FROM registrations')
      .all()) {
      if (!answers.has(target))
        answers.set(target, resolve(destination(target), call));
      const next = binding(revision, answers.get(target));
      update.run(next.state, next.revision, target, artifact);
    }
    return db
      .prepare(
        'SELECT target,state,COUNT(*) AS count FROM registrations GROUP BY target,state ORDER BY target,state',
      )
      .all()
      .map(({ target, state, count }) => ({
        target,
        state,
        count,
        submitted: false,
      }));
  });
}

function rebind(target, path) {
  const artifact = hash(readFileSync(path));
  const authorized = resolve(target, () =>
    native(['rebind', target, artifact], true),
  );
  if (!authorized.revision) throw Error('名義の変更を取り消しました。');
  return table(root, (db) => {
    const current = resolve(target, native);
    if (
      current.revision !== authorized.revision ||
      db
        .prepare(
          'UPDATE registrations SET state=?,revision=? WHERE target=? AND artifact=?',
        )
        .run(current.state, current.revision, target, artifact).changes !== 1
    )
      throw Error('名義または成果物を確認できません。');
    return { target, state: current.state, submitted: false };
  });
}

if (import.meta.main) {
  process.umask(0o077);
  const [action, target, ...extra] = process.argv.slice(2);
  try {
    if (action === 'rebind' && extra.length === 1) {
      destination(target);
      install();
      console.log(JSON.stringify(rebind(target, extra[0])));
    } else if (
      extra.length ||
      (action === 'review'
        ? !targets.includes(target)
        : target !== undefined) ||
      !['init', 'setup', 'pause', 'forget', 'review', 'status'].includes(action)
    )
      throw Error(
        '使い方　init / setup / status / pause / forget / review <登録先> / rebind <登録先> <ZIP>',
      );
    else {
      if (action !== 'status') install();
      if (action === 'init') console.log('登録AgentをこのMacに用意しました。');
      else {
        const { state } = native(
          target ? [action, target] : [action],
          action !== 'status',
        );
        if (
          (action === 'pause' && state !== 'paused') ||
          (action === 'forget' && state !== 'forgotten') ||
          (action === 'setup' && state !== 'ready')
        )
          throw Error('設定を変更できませんでした。');
        if (action === 'forget' && state === 'forgotten')
          table(root, (db) => db.exec('DELETE FROM registrations'));
        const registrations = refreshRegistrations();
        console.log(JSON.stringify({ state, registrations }, null, 2));
        if (state === 'ready')
          console.log(
            'このMacの作者登録が利用できます。外部への送信はありません。',
          );
      }
    }
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
