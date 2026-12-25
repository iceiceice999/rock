/**
 * Moving to the candidate folder, moving back, and the record
 * (R-noah-letting-go-05, W-noah-letting-go-6). The reports here are made by
 * hand, so these tests do not depend on how files are judged.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { BULK_MOVE_THRESHOLD, CANDIDATE_DIR, CATEGORIES, REPORT_SCHEMA, hexToLetters } from '../toolkits/noah-letting-go/record.mjs';
import { saveReport } from '../toolkits/noah-letting-go/judge.mjs';
import { listMoves, moveToCandidates, restoreAll, restoreBatch } from '../toolkits/noah-letting-go/move.mjs';
import { readMoves, settle } from '../toolkits/noah-letting-go/journal.mjs';
import { decide } from '../toolkits/noah-letting-go/decide.mjs';
import { keptFiles } from '../toolkits/noah-letting-go/state.mjs';
import { takeLock } from '../toolkits/noah-letting-go/lock.mjs';
import { fakeGoogle } from './noah-letting-go-google-fake.mjs';

const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const REPO = fileURLToPath(new URL('..', import.meta.url));
const MOVE_URL = new URL('../toolkits/noah-letting-go/move.mjs', import.meta.url).href;
const NOW = new Date('2026-12-13T05:50:00Z');
const LATER = new Date('2026-12-13T06:10:00Z');
const REAL_FS = { lstat, mkdir, rename, writeFile };

const sha = (data) => createHash('sha256').update(data).digest('hex');
const there = (path) => lstat(path).then(() => true, () => false);

/** Two places (like Documents and an external drive), each with files that may be moved. */
async function places(t, names = { Documents: ['a.txt', 'sub/a.txt', 'b.txt'], USB: ['c.txt'] }) {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'noah-letting-go-move-')));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dir = join(home, '.state');
  const roots = {};
  const items = [];
  for (const [place, rels] of Object.entries(names)) {
    const root = (roots[place] = join(home, place));
    for (const rel of rels) {
      const path = join(root, rel);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, `${place} ${rel}`);
      const { size, mtimeMs } = await stat(path);
      const id = hexToLetters(sha(path)).slice(0, 16);
      items.push({ id, root, rel, path, name: rel.split('/').pop(), size, mtimeMs, category: CATEGORIES.letGo, basis: 'not-taken', reason: '入らなかったサークルの資料です。', what: '', read: { readable: true } });
    }
  }
  const { reportId } = await saveReport({ schema: REPORT_SCHEMA, items }, { dir });
  return { home, dir, roots, items, reportId, ids: items.map((item) => item.id) };
}

/** Every file of the places (without the agent's own notes): relative path -> SHA-256. */
async function snapshot(roots) {
  const out = {};
  for (const root of Object.values(roots)) {
    for (const entry of await readdir(root, { withFileTypes: true, recursive: true })) {
      if (!entry.isFile() || ['moves.json', 'はじめに読む.txt'].includes(entry.name)) continue;
      const path = join(entry.parentPath, entry.name);
      out[path] = sha(await readFile(path));
    }
  }
  return out;
}

const journalLines = async (dir) => (await readFile(join(dir, 'moves.jsonl'), 'utf8')).split('\n').filter(Boolean).map((line) => JSON.parse(line));

/** The record says where each file is; the disk and its SHA-256 must say the same. */
async function assertRecordIsTrue(dir) {
  for (const row of await readMoves({ dir })) {
    assert.ok(['done', 'failed', 'returned'].includes(row.state), `a finished state, not ${row.state}`);
    const [here, notHere] = row.state === 'done' ? [row.to, row.from] : [row.from, row.to];
    // A failed line may be followed by a later move of the same file.
    if (row.state !== 'failed') assert.equal(sha(await readFile(here)), row.sha256);
    assert.equal(await there(notHere), false);
  }
}

/** Runs one call in another process that is killed at the given rename. */
function stopHalfWay({ action, args, dir, at, nth = 1 }) {
  const script = `
    import { lstat, mkdir, rename, writeFile } from 'node:fs/promises';
    import * as move from ${JSON.stringify(MOVE_URL)};
    const { action, args, at, nth } = JSON.parse(process.env.STOP);
    let seen = 0;
    const stopping = async (from, to) => {
      const file = !to.endsWith('moves.json');
      if (file) seen++;
      if (file && seen === nth && at === 'before') process.kill(process.pid, 'SIGKILL');
      await rename(from, to);
      if (file && seen === nth && at === 'after') process.kill(process.pid, 'SIGKILL');
    };
    await move[action]({ ...args, ...(args.now ? { now: new Date(args.now) } : {}), fs: { lstat, mkdir, writeFile, rename: stopping } });
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, STOP: JSON.stringify({ action, args: { ...args, dir }, at, nth }) }, encoding: 'utf8' });
  assert.equal(result.signal, 'SIGKILL', result.stderr);
}

void test('(a) no product file calls a function that deletes, or copies a file', async () => {
  const folders = [join(REPO, 'toolkits/noah-letting-go'), join(REPO, 'components')];
  const files = [];
  for (const folder of folders) {
    for (const entry of await readdir(folder, { withFileTypes: true, recursive: true })) {
      if (!entry.isFile() || entry.parentPath.includes('node_modules')) continue;
      const path = join(entry.parentPath, entry.name);
      if (folder.endsWith('components') ? relative(folder, path).startsWith('noah-letting-go') && /\.tsx?$/.test(path) : path.endsWith('.mjs')) files.push(path);
    }
  }
  assert.ok(files.length > 20);
  const found = [];
  for (const path of files) {
    const code = (await readFile(path, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const [call] of code.matchAll(/\b(?:unlink|unlinkSync|rm|rmSync|rmdir|rmdirSync|copyFile|copyFileSync|cp|cpSync)\s*\(|\/bin\/(?:rm|rmdir|unlink)\b|moveToTrash|trashItem/g)) found.push(`${relative(REPO, path)}: ${call}`);
  }
  // 仮の決め（R-noah-letting-go-05 の狙いは、本人のファイルを消さない事）: Agent が自分の tmp フォルダの中に
  // 自分で作った作業フォルダを片付ける 2 か所だけは、残す。片付けないと、本人の書類の写しが Mac に残る。
  // この 2 か所のほかに 1 つでも増えたら、この試験は落ちる。
  assert.deepEqual(found.sort(byCode), ['toolkits/noah-letting-go/extract.mjs: rm(', 'toolkits/noah-letting-go/things.mjs: rm(']);
});

void test('one candidate folder per place, and the record holds the old place, the new place, the SHA-256, the time and the state', async (t) => {
  const { dir, roots, items, reportId, ids } = await places(t);
  const moved = await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW });
  assert.equal(moved.moved.length, 4);
  for (const root of Object.values(roots)) {
    assert.deepEqual((await readdir(root)).filter((name) => name === CANDIDATE_DIR), [CANDIDATE_DIR]);
    for (const entry of moved.moved.filter((row) => row.from.startsWith(`${root}/`))) assert.ok(entry.to.startsWith(join(root, CANDIDATE_DIR)));
  }
  const lines = await journalLines(dir);
  for (const item of items) {
    const own = lines.filter((line) => line.id === item.id);
    assert.deepEqual(own.map((line) => line.state), ['planned', 'done']);
    for (const line of own) {
      assert.equal(line.from, item.path);
      assert.equal(line.to, moved.moved.find((entry) => entry.id === item.id).to);
      assert.equal(line.sha256, sha(await readFile(line.to)));
      assert.equal(line.at, NOW.toISOString());
    }
  }
  assert.equal((await stat(join(dir, 'moves.jsonl'))).mode & 0o777, 0o600);
  await assertRecordIsTrue(dir);
});

void test('the record is written before the file moves, and nothing moves when it cannot be written', async (t) => {
  const { dir, items, reportId } = await places(t);
  let before = null;
  await moveToCandidates({ reportId, itemIds: [items[0].id], dir, now: NOW, fs: { ...REAL_FS, rename: async (from, to) => {
    before ??= await journalLines(dir);
    await rename(from, to);
  } } });
  assert.deepEqual(before.map((line) => [line.from, line.state]), [[items[0].path, 'planned']]);

  const other = await places(t);
  await mkdir(join(other.dir, 'moves.jsonl'));
  const files = await snapshot(other.roots);
  await assert.rejects(moveToCandidates({ reportId: other.reportId, itemIds: other.ids, dir: other.dir, now: NOW }));
  assert.deepEqual(await snapshot(other.roots), files);
});

for (const at of ['before', 'after']) {
  void test(`(e) stopped just ${at === 'before' ? 'after the record was written' : 'after the rename'}: started again, each file moves once and the record is true`, async (t) => {
    const { dir, roots, reportId, ids } = await places(t);
    const original = await snapshot(roots);
    stopHalfWay({ action: 'moveToCandidates', args: { reportId, itemIds: ids, now: NOW }, dir, at, nth: 2 });
    assert.equal((await readMoves({ dir })).at(-1).state, 'planned');

    // The list is right even before the next move.
    const listed = await listMoves({ roots: Object.values(roots), dir });
    assert.equal(listed.batches.reduce((sum, batch) => sum + batch.count, 0), at === 'before' ? 1 : 2);

    const again = await moveToCandidates({ reportId, itemIds: ids, dir, now: LATER });
    assert.equal(again.moved.length, at === 'before' ? 3 : 2);
    const done = (await readMoves({ dir })).filter((row) => row.state === 'done');
    assert.deepEqual(done.map((row) => row.id).sort(byCode), [...ids].sort(byCode), 'each file has one finished move');
    await assertRecordIsTrue(dir);
    const files = await snapshot(roots);
    assert.deepEqual(Object.values(files).sort(byCode), Object.values(original).sort(byCode), 'nothing is lost or doubled');
    assert.deepEqual(Object.keys(files).sort(byCode), done.map((row) => row.to).sort(byCode));
    // moves.json beside the files says the same as the record.
    const beside = [];
    for (const { root, batch } of (await listMoves({ roots: Object.values(roots), dir })).batches) beside.push(...JSON.parse(await readFile(join(root, CANDIDATE_DIR, batch, 'moves.json'), 'utf8')).entries);
    assert.deepEqual(beside.map((entry) => entry.to).sort(byCode), done.map((row) => row.to).sort(byCode));

    // A third start moves nothing more.
    assert.equal((await moveToCandidates({ reportId, itemIds: ids, dir, now: LATER })).moved.length, 0);
    await restoreAll({ roots: Object.values(roots), dir });
    assert.deepEqual(await snapshot(roots), original);
  });

  void test(`(e) moving back stopped just ${at === 'before' ? 'after the record was written' : 'after the rename'}: started again, everything is back once`, async (t) => {
    const { dir, roots, reportId, ids } = await places(t);
    const original = await snapshot(roots);
    await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW });
    stopHalfWay({ action: 'restoreAll', args: { roots: Object.values(roots) }, dir, at, nth: 2 });
    assert.equal((await listMoves({ roots: Object.values(roots), dir })).batches.reduce((sum, batch) => sum + batch.count, 0), at === 'before' ? 3 : 2);
    const again = await restoreAll({ roots: Object.values(roots), dir });
    assert.equal(again.restored.length, at === 'before' ? 3 : 2);
    assert.deepEqual(again.skipped, []);
    assert.deepEqual(await snapshot(roots), original);
    assert.ok((await readMoves({ dir })).every((row) => row.state === 'returned'));
    await assertRecordIsTrue(dir);
    assert.equal((await listMoves({ roots: Object.values(roots), dir })).batches.length, 0);
  });
}

void test('a record line cut in the middle does not spoil the next line', async (t) => {
  const { dir, items, reportId, ids } = await places(t);
  await moveToCandidates({ reportId, itemIds: [ids[0]], dir, now: NOW });
  await appendFile(join(dir, 'moves.jsonl'), '{"moveId":"half');
  await moveToCandidates({ reportId, itemIds: [ids[1]], dir, now: LATER });
  const text = await readFile(join(dir, 'moves.jsonl'), 'utf8');
  assert.equal(text.split('\n').filter((line) => line.includes(items[1].path)).length, 2);
  assert.deepEqual((await readMoves({ dir })).map((row) => row.state), ['done', 'done']);
});

void test('a drive that is not connected leaves its record open until it is back', async (t) => {
  const { home, dir, roots, items, reportId } = await places(t);
  const usb = items.find((item) => item.root === roots.USB);
  stopHalfWay({ action: 'moveToCandidates', args: { reportId, itemIds: [usb.id], now: NOW }, dir, at: 'after' });
  await rename(roots.USB, join(home, 'unplugged'));
  await settle({ dir });
  assert.equal((await readMoves({ dir }))[0].state, 'planned');
  await rename(join(home, 'unplugged'), roots.USB);
  await settle({ dir });
  assert.equal((await readMoves({ dir }))[0].state, 'done');
});

void test('(f) 全部戻す: the places and the SHA-256 are as before; 1 件戻す moves only that one', async (t) => {
  const { dir, roots, items, reportId, ids } = await places(t);
  const original = await snapshot(roots);
  // Two batches in one place and one in the other.
  const first = await moveToCandidates({ reportId, itemIds: ids.slice(0, 2), dir, now: NOW });
  await moveToCandidates({ reportId, itemIds: ids.slice(2), dir, now: LATER });
  const one = await restoreBatch({ root: roots.Documents, batch: first.batch, itemIds: [ids[0]], dir });
  assert.deepEqual(one.restored, [{ id: ids[0], to: items[0].path }]);
  assert.equal(await there(items[0].path), true);
  for (const item of items.slice(1)) assert.equal(await there(item.path), false);
  await assertRecordIsTrue(dir);

  const all = await restoreAll({ roots: Object.values(roots), dir });
  assert.equal(all.restored.length, 3);
  assert.deepEqual(await snapshot(roots), original);
  await assertRecordIsTrue(dir);
  assert.equal((await restoreAll({ roots: Object.values(roots), dir })).status, 'nothing-restored');
});

void test('the same name gets a number, and nothing is overwritten', async (t) => {
  const { dir, roots, items, reportId, ids } = await places(t);
  const batchDir = join(roots.Documents, CANDIDATE_DIR, (await moveToCandidates({ reportId, itemIds: [ids[2]], dir, now: NOW })).batch);
  await writeFile(join(batchDir, 'a.txt'), 'already here');
  await writeFile(join(batchDir, 'a (2).txt'), 'also here');
  const moved = await moveToCandidates({ reportId, itemIds: [ids[0]], dir, now: NOW });
  assert.equal(moved.moved[0].to, join(batchDir, 'a (3).txt'));
  assert.equal(await readFile(join(batchDir, 'a.txt'), 'utf8'), 'already here');
  assert.equal(await readFile(join(batchDir, 'a (2).txt'), 'utf8'), 'also here');
  // Back under its own name, not the numbered one.
  await restoreAll({ roots: [roots.Documents], dir });
  assert.equal(await readFile(items[0].path, 'utf8'), 'Documents a.txt');
});

void test('a place that is taken meanwhile is not overwritten, and the person is told which file', async (t) => {
  const { dir, roots, items, reportId, ids } = await places(t);
  const moved = await moveToCandidates({ reportId, itemIds: ids.slice(0, 2), dir, now: NOW });
  await writeFile(items[0].path, 'a new file');
  const all = await restoreAll({ roots: [roots.Documents], dir });
  assert.deepEqual(all.skipped, [{ id: ids[0], rel: 'a.txt', reason: 'original-place-taken' }]);
  assert.equal(all.restored.length, 1);
  assert.match(all.message, /1 件は戻していません/);
  assert.equal(await readFile(items[0].path, 'utf8'), 'a new file');
  assert.equal(await readFile(moved.moved[0].to, 'utf8'), 'Documents a.txt', 'the moved file stays in the candidate folder');
  assert.equal((await listMoves({ roots: [roots.Documents], dir })).batches[0].count, 1);
  // Also when the other file appears in the last moment before the move back.
  await rename(items[0].path, join(roots.Documents, 'renamed.txt'));
  const late = await restoreAll({ roots: [roots.Documents], dir, fs: { ...REAL_FS, mkdir: async (path, options) => {
    await mkdir(path, options);
    if (path === roots.Documents) await writeFile(items[0].path, 'appeared late');
  } } });
  assert.deepEqual(late.skipped.map((row) => row.reason), ['original-place-taken']);
  assert.equal(await readFile(items[0].path, 'utf8'), 'appeared late');
  assert.equal((await readMoves({ dir }))[0].state, 'done');
});

void test('never across disks: EXDEV leaves the file where it is, with no copy', async (t) => {
  const { dir, roots, reportId, ids } = await places(t);
  const original = await snapshot(roots);
  const exdev = { ...REAL_FS, rename: async (from, to) => {
    if (to.endsWith('moves.json')) return rename(from, to);
    throw Object.assign(new Error('cross-device link'), { code: 'EXDEV' });
  } };
  const moved = await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW, fs: exdev });
  assert.equal(moved.status, 'nothing-moved');
  assert.ok(moved.skipped.every((row) => row.reason === 'other-disk'));
  assert.deepEqual(await snapshot(roots), original);
  assert.ok((await readMoves({ dir })).every((row) => row.state === 'failed'));

  await moveToCandidates({ reportId, itemIds: ids, dir, now: LATER });
  const inCandidates = await snapshot(roots);
  const back = await restoreAll({ roots: Object.values(roots), dir, fs: exdev });
  assert.ok(back.skipped.length === 4 && back.skipped.every((row) => row.reason === 'other-disk'));
  assert.deepEqual(await snapshot(roots), inCandidates);
});

void test('two at the same time on one Mac: the second is refused and moves nothing', async (t) => {
  const { dir, roots, reportId, ids } = await places(t);
  const original = await snapshot(roots);
  const release = await takeLock({ dir });
  assert.equal(await takeLock({ dir }), null);
  assert.equal((await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW })).status, 'already-running');
  assert.equal((await restoreAll({ roots: Object.values(roots), dir })).status, 'already-running');
  assert.deepEqual(await snapshot(roots), original);
  await release();
  assert.equal((await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW })).moved.length, 4);

  // Many first starts at the same moment: never two at once, and one mark is left.
  const fresh = join(dir, 'fresh');
  let inside = 0;
  let most = 0;
  await Promise.all(Array.from({ length: 20 }, async () => {
    const done = await takeLock({ dir: fresh });
    if (!done) return;
    most = Math.max(most, ++inside);
    await new Promise((next) => setTimeout(next, 5));
    inside--;
    await done();
  }));
  assert.ok(most <= 1);
  const last = await takeLock({ dir: fresh });
  assert.ok(last);
  await last();
  assert.deepEqual(await readdir(join(fresh, 'lock')), ['free']);
});

void test('a mark left by a stopped runner is taken over; one of a living runner is not', async (t) => {
  const { dir } = await places(t);
  await mkdir(join(dir, 'lock'), { recursive: true });
  const id = '00000000-0000-4000-8000-000000000000';
  const mark = join(dir, 'lock', `busy-999999-${Date.now()}-${id}`);
  await writeFile(mark, '');
  assert.equal(await takeLock({ dir, isAlive: () => true }), null);
  const release = await takeLock({ dir, isAlive: () => false });
  assert.ok(release);
  await release();
  // After the Mac was started again, the same number can belong to another program.
  await rename(join(dir, 'lock', 'free'), join(dir, 'lock', `busy-999999-1000-${id}`));
  assert.ok(await takeLock({ dir, isAlive: () => true }));
});

void test('a list from another Mac (no record here) can still be moved back, and writes its own record', async (t) => {
  const { home, dir, roots, reportId, ids } = await places(t);
  const original = await snapshot(roots);
  await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW });
  const other = join(home, '.other-mac');
  assert.equal((await restoreAll({ roots: Object.values(roots), dir: other })).restored.length, 4);
  assert.deepEqual(await snapshot(roots), original);
  assert.ok((await readMoves({ dir: other })).every((row) => row.state === 'returned' && row.sha256));
});

void test('over the bulk threshold a move needs the phrase, then all of it moves and comes back', async (t) => {
  const { dir, roots, reportId, ids } = await places(t, { Documents: Array.from({ length: BULK_MOVE_THRESHOLD + 1 }, (_, i) => `n${i}.txt`) });
  const original = await snapshot(roots);
  const refused = await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW });
  assert.equal(refused.status, 'needs-confirmation');
  assert.deepEqual(await snapshot(roots), original);
  assert.equal((await moveToCandidates({ reportId, itemIds: ids, confirmation: `move ${ids.length} files`, dir, now: NOW })).moved.length, ids.length);
  assert.equal((await restoreAll({ roots: Object.values(roots), dir })).restored.length, ids.length);
  assert.deepEqual(await snapshot(roots), original);
});

const CLOUDS = { icloud: 'Library/Mobile Documents/com~apple~CloudDocs', google: 'Library/CloudStorage/GoogleDrive-sample/My Drive' };

void test('in iCloud Drive moves.json holds no reason and no farewell; in Google Drive there is no list at all; on this Mac both are kept; all come back', async (t) => {
  const { home, dir, roots, reportId, ids } = await places(t, { Documents: ['a.txt', 'b.txt'], [CLOUDS.icloud]: ['a.txt', 'b.txt'], [CLOUDS.google]: ['a.txt', 'b.txt'] });
  const original = await snapshot(roots);
  await mkdir(join(roots[CLOUDS.google], CANDIDATE_DIR));
  const { owners } = await fakeGoogle(dir);
  const { batch } = await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW, owners });
  const list = async (place) => JSON.parse(await readFile(join(roots[place], CANDIDATE_DIR, batch, 'moves.json'), 'utf8'));
  const assertBare = (manifest, count) => {
    assert.equal(manifest.entries.length, count);
    assert.equal('farewell' in manifest, false);
    for (const entry of manifest.entries) {
      assert.deepEqual(['reason', 'basis'].filter((key) => key in entry), []);
      assert.ok(entry.moveId && entry.id && entry.from && entry.to);
    }
    assert.doesNotMatch(JSON.stringify(manifest), /入らなかった|not-taken|役目/);
  };
  const local = await list('Documents');
  assert.ok(local.farewell.length && local.entries.every((entry) => entry.reason && entry.basis));
  assertBare(await list(CLOUDS.icloud), 2);
  // Writing a list there would be a second kind of change at Google (R-noah-letting-go-10).
  assert.deepEqual((await readdir(join(roots[CLOUDS.google], CANDIDATE_DIR))).sort(byCode), ['a.txt', 'b.txt']);
  assert.ok((await readMoves({ dir })).every((row) => row.reason && row.basis), 'the record on this Mac keeps the reasons');

  // A list an older version wrote with the reasons loses them when it is written again.
  const icloud = join(roots[CLOUDS.icloud], CANDIDATE_DIR, batch, 'moves.json');
  const bare = await list(CLOUDS.icloud);
  await writeFile(icloud, JSON.stringify({ ...bare, farewell: ['役目'], entries: bare.entries.map((entry) => ({ ...entry, reason: '入らなかった', basis: 'not-taken' })) }));
  await restoreBatch({ root: roots[CLOUDS.icloud], batch, itemIds: [ids[2]], dir });
  assertBare(await list(CLOUDS.icloud), 1);

  // One place from another Mac, by its list alone; the rest from here.
  const other = join(home, '.other-mac');
  assert.equal((await restoreAll({ roots: [roots[CLOUDS.icloud]], dir: other })).restored.length, 1);
  assert.equal((await restoreAll({ roots: Object.values(roots), dir, owners })).restored.length, 4);
  assert.deepEqual(await snapshot(roots), original);
});

void test('a folder that became a link to outside after the look: nothing moves there or from there', async (t) => {
  const names = { Documents: ['a.txt', 'sub/a.txt'] };
  // The candidate folder is a link to outside.
  const first = await places(t, names);
  const outside = join(first.home, 'outside');
  await mkdir(outside);
  await symlink(outside, join(first.roots.Documents, CANDIDATE_DIR));
  const original = await snapshot(first.roots);
  const refused = await moveToCandidates({ reportId: first.reportId, itemIds: first.ids, dir: first.dir, now: NOW });
  assert.deepEqual(refused.skipped.map((row) => row.reason), ['outside-root', 'outside-root']);
  assert.deepEqual(await snapshot(first.roots), original);
  assert.deepEqual(await readdir(outside), [], 'not even a folder is made there');

  // A folder on the way to the file is a link to outside, with the very same file in it.
  const second = await places(t, names);
  const away = join(second.home, 'away');
  await rename(join(second.roots.Documents, 'sub'), away);
  await symlink(away, join(second.roots.Documents, 'sub'));
  const result = await moveToCandidates({ reportId: second.reportId, itemIds: second.ids, dir: second.dir, now: NOW });
  assert.deepEqual(result.moved.map((entry) => entry.id), [second.ids[0]]);
  assert.deepEqual(result.skipped, [{ id: second.ids[1], rel: 'sub/a.txt', reason: 'outside-root' }]);
  assert.equal(await there(join(away, 'a.txt')), true);

  // The change comes in the last moment, after the folder was made.
  const third = await places(t, names);
  const late = join(third.home, 'late');
  const swapped = await moveToCandidates({ reportId: third.reportId, itemIds: [third.ids[0]], dir: third.dir, now: NOW, fs: { ...REAL_FS, mkdir: async (path) => {
    await mkdir(join(late, path.split('/').pop()), { recursive: true });
    await symlink(late, join(third.roots.Documents, CANDIDATE_DIR));
  } } });
  assert.deepEqual(swapped.skipped.map((row) => row.reason), ['outside-root']);
  assert.equal(await there(third.items[0].path), true);
  assert.equal((await readMoves({ dir: third.dir }))[0].state, 'failed');
});

void test('moving back does not go through a link to outside either', async (t) => {
  const { home, dir, roots, reportId, ids } = await places(t, { Documents: ['sub/a.txt'] });
  const { moved } = await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW });
  const away = join(home, 'away');
  await rename(join(roots.Documents, 'sub'), away);
  await symlink(away, join(roots.Documents, 'sub'));
  assert.deepEqual((await restoreAll({ roots: [roots.Documents], dir })).skipped.map((row) => row.reason), ['outside-root']);
  assert.deepEqual(await readdir(away), []);
  assert.equal(await there(moved[0].to), true);
  // The folder is back: the file comes back too.
  await rename(join(roots.Documents, 'sub'), join(home, 'old-link'));
  assert.equal((await restoreAll({ roots: [roots.Documents], dir })).restored.length, 1);
});

for (const [name, spoil] of [
  ['{}', () => '{}'],
  ['null', () => 'null'],
  ['half a file', (text) => text.slice(0, 40)],
  ['rows that are not rows', (text) => JSON.stringify({ ...JSON.parse(text), entries: [null, 1, {}] })],
  ['a time that is no time', (text) => JSON.stringify({ ...JSON.parse(text), movedAt: 'x' })],
]) {
  void test(`a broken moves.json (${String(name)}): the batch is still listed and comes back from the record`, async (t) => {
    const { dir, roots, reportId, ids } = await places(t);
    const original = await snapshot(roots);
    const { batch } = await moveToCandidates({ reportId, itemIds: ids, dir, now: NOW });
    const path = join(roots.Documents, CANDIDATE_DIR, batch, 'moves.json');
    await writeFile(path, spoil(await readFile(path, 'utf8')));
    const listed = await listMoves({ roots: Object.values(roots), dir });
    assert.deepEqual(listed.batches.map((entry) => entry.count), [3, 1]);
    assert.equal((await restoreBatch({ root: roots.Documents, batch, itemIds: [ids[0]], dir })).restored.length, 1);
    assert.equal((await restoreAll({ roots: Object.values(roots), dir })).restored.length, 3);
    assert.deepEqual(await snapshot(roots), original);
  });
}

void test('残す after a half-written line in the decisions is still read', async (t) => {
  const { dir, reportId, ids } = await places(t);
  await writeFile(join(dir, 'decisions.jsonl'), '{"at":"2026-12-01T00:00:00.000Z","what":"途中で切れ');
  assert.equal((await decide({ reportId, itemId: ids[0], decision: 'keep', dir, now: NOW })).status, 'decided');
  assert.deepEqual((await keptFiles({ dir })).map((row) => row.id), [ids[0]]);
  assert.equal((await stat(join(dir, 'decisions.jsonl'))).mode & 0o777, 0o600);
});

void test('a file the person kept does not move with the number of an older report, and neither does its copy; the latest word counts', async (t) => {
  const { dir, roots, items, reportId, ids } = await places(t);
  // b.txt becomes a copy of a.txt under another name.
  await writeFile(items[2].path, await readFile(items[0].path));
  const { size, mtimeMs } = await stat(items[2].path);
  Object.assign(items[2], { size, mtimeMs });
  const { reportId: before } = await saveReport({ schema: REPORT_SCHEMA, items }, { dir });
  assert.notEqual(before, reportId);
  const kept = await decide({ reportId: before, itemId: ids[0], decision: 'keep', dir, now: NOW });
  const start = await snapshot(roots);
  const moved = await moveToCandidates({ reportId: before, itemIds: [ids[0], ids[2]], dir, now: NOW });
  assert.deepEqual(moved.skipped.map((row) => [row.id, row.reason]), [[ids[0], 'person-kept'], [ids[2], 'person-kept']]);
  assert.deepEqual([moved.status, moved.writes], ['nothing-moved', 'none']);
  assert.deepEqual(await snapshot(roots), start);
  // The person lets the copy go by name: only that one moves.
  const copy = await decide({ reportId: kept.reportId, itemId: ids[2], decision: 'let-go', dir, now: NOW });
  assert.equal((await moveToCandidates({ reportId: copy.reportId, itemIds: [ids[2]], dir, now: NOW })).moved.length, 1);
  // And changes their mind about the first.
  const again = await decide({ reportId: copy.reportId, itemId: ids[0], decision: 'let-go', dir, now: LATER });
  assert.equal((await moveToCandidates({ reportId: again.reportId, itemIds: [ids[0]], dir, now: LATER })).moved.length, 1);
});
