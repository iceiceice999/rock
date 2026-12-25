/**
 * Google Drive (R-noah-letting-go-10, W-noah-letting-go-5): the permission to
 * read and the permission to move are two; without the second one nothing
 * moves; with it, the only change asked of Google is another parent folder.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, truncate, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { DRIVE_TRIES, DRIVE_WHY, driveNotice, driveOwners, permissionOf } from '../toolkits/noah-letting-go/drive.mjs';
import { readMoves } from '../toolkits/noah-letting-go/journal.mjs';
import { lookOver, saveReport } from '../toolkits/noah-letting-go/judge.mjs';
import { listMoves, moveToCandidates, restoreAll, restoreBatch } from '../toolkits/noah-letting-go/move.mjs';
import { CANDIDATE_DIR, CATEGORIES, REPORT_SCHEMA, TOOL_NAMES, hexToLetters } from '../toolkits/noah-letting-go/record.mjs';
import { addFileTools } from '../toolkits/noah-letting-go/tools/files.mjs';
import { addMoveTools } from '../toolkits/noah-letting-go/tools/move.mjs';
import { NOW } from './noah-letting-go-fixtures.mjs';
import { READ_SCOPE, WRITE_SCOPE, fakeGoogle, permit } from './noah-letting-go-google-fake.mjs';

const DRIVE = 'Library/CloudStorage/GoogleDrive-sample/My Drive';
const OLD = new Date('2019-04-05T00:00:00Z');
const REAL_FS = { lstat, mkdir, rename, writeFile };

/** Files in the Google Drive folder (and, when asked, in Documents), already judged 手放す. */
async function drive(t, { names = ['a.txt', 'sub/b.txt'], docs = [], folder = true, at = DRIVE } = {}) {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'noah-letting-go-drive-')));
  t.after(() => rm(home, { recursive: true, force: true }));
  const state = join(home, '.state');
  const root = join(home, at);
  const documents = join(home, 'Documents');
  const items = [];
  for (const [base, rel] of [...names.map((name) => [root, name]), ...docs.map((name) => [documents, name])]) {
    const path = join(base, rel);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `sample ${rel}`);
    await utimes(path, OLD, OLD);
    const { size, mtimeMs } = await stat(path);
    items.push({ id: hexToLetters(createHash('sha256').update(path).digest('hex')).slice(0, 16), root: base, rel, path, name: rel.split('/').pop(), size, mtimeMs, category: CATEGORIES.letGo, basis: 'not-taken', reason: '理由', what: '', read: { readable: true } });
  }
  if (folder) await mkdir(join(root, CANDIDATE_DIR));
  const { reportId } = await saveReport({ schema: REPORT_SCHEMA, items }, { dir: state });
  const move = (google, more = {}) => moveToCandidates({ reportId, itemIds: items.map((item) => item.id), dir: state, now: NOW, owners: google.owners, ...more });
  return { home, state, root, documents, items, reportId, move };
}

/** Every path under a folder. */
async function tree(root) {
  return (await readdir(root, { withFileTypes: true, recursive: true })).map((entry) => relative(root, join(entry.parentPath, entry.name))).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

const reasons = (result) => result.skipped.map((row) => row.reason);

void test('one function says which permission a grant is: none, read, or write too', () => {
  const token = 'fake-permission';
  const cases = [
    [null, 'none'],
    [{ scope: WRITE_SCOPE }, 'none'],
    [{ accessToken: ' ', scope: WRITE_SCOPE }, 'none'],
    [{ accessToken: token }, 'read'],
    [{ accessToken: token, scope: READ_SCOPE }, 'read'],
    [{ accessToken: token, scope: 'https://www.googleapis.com/auth/drive.readonly' }, 'read'],
    [{ accessToken: token, scope: WRITE_SCOPE }, 'write'],
    [{ accessToken: token, scope: WRITE_SCOPE.split(' ') }, 'write'],
    // Only files an app made itself, and another service: neither lets the agent do its work.
    [{ accessToken: token, scope: 'https://www.googleapis.com/auth/drive.file' }, 'none'],
    [{ accessToken: token, scope: 'https://www.googleapis.com/auth/calendar' }, 'none'],
    [{ accessToken: token, scope: '' }, 'none'],
  ];
  for (const [grant, permission] of cases) assert.equal(permissionOf(grant), permission, JSON.stringify(grant));
});

void test('(g) with the permission to read only: the list is made, no move is asked of Google, and no file changes place', async (t) => {
  const { state, root, items } = await drive(t);
  const google = await fakeGoogle(state, { scope: READ_SCOPE });
  const client = { spec: 'fake:flyer', tag: 'flyer', vision: false, ask: async () => JSON.stringify({ what: '新歓のチラシ', evidence: 'sample', q1: 'no', q2: 'not-taken', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard', question: '' }) };
  const before = await tree(root);
  const report = await lookOver({ roots: [root], client, dir: state, now: NOW, platform: 'linux', deps: { driveOwners: google.owners } });
  assert.equal(report.items.filter((item) => item.category === CATEGORIES.letGo).length, items.length, 'the candidates are listed');
  assert.ok(google.requests.length > 0 && google.requests.every((request) => request.method === 'GET'), 'the look only reads');

  const asked = google.requests.length;
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: report.items.map((item) => item.id), dir: state, now: NOW, owners: google.owners });
  assert.equal(google.requests.length, asked, 'the move asks Google nothing at all');
  assert.deepEqual([moved.status, moved.writes, moved.moved.length], ['drive-write-needed', 'none', 0]);
  assert.deepEqual(reasons(moved), ['drive-write-needed', 'drive-write-needed']);
  assert.deepEqual([moved.drive.permission, moved.drive.next, moved.drive.why, moved.drive.waiting], ['read', 'write', '候補フォルダへ移すためだけに使います', 2]);
  assert.match(moved.message, /候補フォルダへ移すためだけに使います/);
  assert.deepEqual(await tree(root), before);
  assert.deepEqual(await readMoves({ dir: state }), []);
  // The one call that writes refuses by itself too.
  assert.equal(await google.owners.changeParent({ id: 'id-0000000001', from: 'id-0000000002', to: 'id-0000000003' }), 'refused');
  assert.equal(google.requests.length, asked);
});

void test('with no permission at all: nothing is asked and nothing moves; the next permission is the one to read', async (t) => {
  const { state, root, move } = await drive(t);
  const google = await fakeGoogle(state);
  await rename(join(state, 'google-drive.json'), join(state, 'put-away.json'));
  const before = await tree(root);
  const moved = await move(google);
  assert.deepEqual(reasons(moved), ['drive-not-confirmed', 'drive-not-confirmed']);
  assert.deepEqual([moved.drive.permission, moved.drive.next, moved.drive.why], ['none', 'read', DRIVE_WHY.read]);
  assert.equal(google.requests.length, 0);
  assert.deepEqual(await tree(root), before);
});

void test('(b) with the permission to write: the files move, and the only change asked of Google is another parent folder', async (t) => {
  const { state, root, items, move } = await drive(t);
  const google = await fakeGoogle(state);
  const before = await tree(root);
  const moved = await move(google);
  assert.equal(moved.status, 'moved');
  assert.deepEqual(moved.moved.map((entry) => entry.to), ['a.txt', 'b.txt'].map((name) => join(root, CANDIDATE_DIR, name)));
  assert.deepEqual(await tree(root), [CANDIDATE_DIR, `${CANDIDATE_DIR}/a.txt`, `${CANDIDATE_DIR}/b.txt`, 'sub'].sort((a, b) => (a < b ? -1 : 1)), 'the agent made no folder and no list there');
  for (const { url, method, body } of google.requests) {
    assert.equal(url.origin, 'https://www.googleapis.com');
    assert.match(url.pathname, /^\/drive\/v3\/files\/[\w-]+$/);
    assert.ok(['GET', 'PATCH'].includes(method), method);
    assert.equal(body, null);
  }
  assert.equal(google.writes().length, 2);
  for (const { url, method } of google.writes()) {
    assert.equal(method, 'PATCH');
    assert.deepEqual([...url.searchParams.keys()], ['addParents', 'removeParents', 'fields']);
  }

  // The record on this Mac lists them, and the same way brings them back.
  const { batches } = await listMoves({ roots: [root], dir: state, now: NOW });
  assert.deepEqual(batches.map((batch) => [batch.count, batch.drive]), [[2, true]]);
  const one = await restoreBatch({ root, batch: moved.batch, itemIds: [items[1].id], dir: state, owners: google.owners });
  assert.deepEqual(one.restored, [{ id: items[1].id, to: items[1].path }]);
  assert.equal((await restoreAll({ roots: [root], dir: state, owners: google.owners })).restored.length, 1);
  assert.deepEqual(await tree(root), before);
  assert.ok(google.writes().every(({ method }) => method === 'PATCH'));
  assert.deepEqual((await listMoves({ roots: [root], dir: state })).batches, []);
});

void test('drive.mjs knows no call but reading a file and changing its parent', async () => {
  const code = (await readFile(new URL('../toolkits/noah-letting-go/drive.mjs', import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.deepEqual([...code.matchAll(/'(GET|POST|PUT|PATCH|DELETE)'/g)].map((match) => match[1]), ['GET', 'PATCH']);
  assert.equal([...code.matchAll(/fetchImpl\(/g)].length, 1);
  assert.doesNotMatch(code, /emptyTrash|\/upload\/|\bbody:/);
});

void test('Mac files move while the ones in Google Drive wait for the permission', async (t) => {
  const { state, root, documents, move } = await drive(t, { docs: ['c.txt'] });
  const google = await fakeGoogle(state, { scope: READ_SCOPE });
  const before = await tree(root);
  const moved = await move(google);
  assert.equal(moved.status, 'moved');
  assert.deepEqual(moved.moved.map((entry) => entry.from), [join(documents, 'c.txt')]);
  assert.deepEqual([moved.drive.status, moved.drive.waiting], ['drive-write-needed', 2]);
  assert.match(moved.message, /書く許可が要ります/);
  assert.deepEqual(await tree(root), before);
});

void test('without the candidate folder, or with a shared one, nothing moves and the agent makes no folder', async (t) => {
  const bare = await drive(t, { folder: false });
  const google = await fakeGoogle(bare.state);
  const before = await tree(bare.root);
  const moved = await bare.move(google);
  assert.equal(moved.status, 'drive-folder-needed');
  assert.deepEqual(moved.drive.needsFolder, [bare.root]);
  assert.match(moved.message, /「_手放す候補」という名前のフォルダを作って/);
  assert.equal(google.requests.length, 0);
  assert.deepEqual(await tree(bare.root), before);

  const shared = await drive(t);
  const others = await fakeGoogle(shared.state, { folderFacts: () => ({ ownedByMe: true, shared: true }) });
  assert.deepEqual(reasons(await shared.move(others)), ['drive-folder-shared', 'drive-folder-shared']);
  assert.equal(others.writes().length, 0);
});

void test('shared files, other people\'s files and ones Google did not confirm stay, also with the permission to write', async (t) => {
  const { state, root, move } = await drive(t, { names: ['mine.txt', 'shared.txt', 'others.txt', 'team.txt', 'strange.txt'] });
  const google = await fakeGoogle(state, { facts: (id) => {
    if (id.includes('mine')) return { ownedByMe: true, shared: false };
    if (id.includes('shared')) return { ownedByMe: true, shared: true };
    if (id.includes('others')) return { ownedByMe: false, shared: true };
    return id.includes('team') ? { driveId: 'drive-1' } : { status: 404 };
  } });
  const moved = await move(google);
  assert.deepEqual(moved.moved.map((entry) => entry.from), [join(root, 'mine.txt')]);
  assert.deepEqual(reasons(moved), ['drive-shared', 'drive-shared', 'drive-shared', 'drive-not-confirmed']);
  assert.equal(google.writes().length, 1);
});

void test('Google refuses, or the answer is lost: where the file is at Google decides, and the record says the same', async (t) => {
  const refused = await drive(t, { names: ['a.txt'] });
  const no = await fakeGoogle(refused.state, { patch: () => ({ status: 403 }) });
  assert.deepEqual(reasons(await refused.move(no)), ['drive-refused']);
  assert.deepEqual((await readMoves({ dir: refused.state })).map((row) => row.state), ['failed']);

  // The change was made and only the answer did not come.
  const lost = await drive(t, { names: ['a.txt'] });
  const quiet = await fakeGoogle(lost.state, { patch: () => ({ applied: true, lost: true }) });
  assert.equal((await lost.move(quiet)).moved.length, 1);

  // Google stops answering after the change: the record stays open until it answers again.
  const open = await drive(t, { names: ['a.txt'] });
  let away = false;
  const crowded = await fakeGoogle(open.state, { patch: () => (crowded.writes().length > DRIVE_TRIES ? {} : ((away = true), { status: 429, applied: crowded.writes().length === 1 })), facts: () => (away ? { status: 429 } : { ownedByMe: true, shared: false }) });
  assert.deepEqual(reasons(await open.move(crowded)), ['drive-no-answer']);
  assert.equal(crowded.writes().length, DRIVE_TRIES);
  assert.equal((await listMoves({ roots: [open.root], dir: open.state })).batches[0].count, 1, 'it can be found');
  away = false;
  crowded.owners.busy = false;
  assert.deepEqual(reasons(await open.move(crowded)), ['missing']);
  assert.deepEqual((await readMoves({ dir: open.state })).map((row) => row.state), ['done']);
  assert.equal((await restoreAll({ roots: [open.root], dir: open.state, owners: crowded.owners })).restored.length, 1);
});

void test('the folder on this Mac follows later: a second move does nothing, and moving back at once works', async (t) => {
  const { state, root, items, move } = await drive(t, { names: ['a.txt'] });
  const google = await fakeGoogle(state, { sync: false });
  assert.equal((await move(google)).moved.length, 1);
  assert.deepEqual(reasons(await move(google)), ['missing']);
  assert.equal(google.writes().length, 1);
  assert.deepEqual((await restoreAll({ roots: [root], dir: state, owners: google.owners })).restored, [{ id: items[0].id, to: items[0].path }]);
});

void test('moving back needs the permission to write too, and never goes over another file or into the trash', async (t) => {
  const { state, root, items, move } = await drive(t, { names: ['a.txt'] });
  let folder = {};
  const google = await fakeGoogle(state, { folderFacts: () => ({ ownedByMe: true, shared: false, ...folder }) });
  await move(google);
  const back = (owners = google.owners) => restoreAll({ roots: [root], dir: state, owners });

  await permit(state, READ_SCOPE);
  let asked = 0;
  const reading = driveOwners({ dir: state, exec: async () => ({ stdout: '' }), fetchImpl: async () => (asked++, new Response('{}')) });
  const waiting = await back(reading);
  assert.deepEqual([waiting.status, waiting.drive.next, waiting.drive.waiting, asked], ['drive-write-needed', 'write', 1, 0]);

  await writeFile(items[0].path, 'a new file');
  assert.deepEqual(reasons(await back()), ['original-place-taken']);
  assert.equal(await readFile(items[0].path, 'utf8'), 'a new file');
  await rename(items[0].path, join(root, 'renamed.txt'));
  folder = { trashed: true };
  assert.deepEqual(reasons(await back()), ['original-folder-gone']);
  folder = { shared: true };
  assert.deepEqual(reasons(await back()), ['drive-shared']);
  folder = {};
  assert.equal((await back()).restored.length, 1);
  assert.equal(google.writes().length, 2);
});

void test('the tools tell the page which permission there is, which one is next and why', async (t) => {
  const { home, state, root, items, reportId } = await drive(t, { names: ['a.txt'] });
  const tools = new Map();
  const sky = { tool: (value) => (tools.set(value.name, value), sky) };
  const folderOptions = { home, platform: 'linux' };
  const started = [];
  addFileTools(sky, { dir: state, folderOptions, options: { client: null }, jobs: { running: null, start: ({ release }) => (started.push(release), { jobId: 'job-x' }) } });
  addMoveTools(sky, { dir: state, folderOptions });
  const places = () => tools.get(TOOL_NAMES.places).handler({});
  assert.deepEqual([(await places()).drive.permission, (await places()).drive.next], ['none', 'read']);
  await permit(state, READ_SCOPE);
  assert.deepEqual([(await places()).drive.permission, (await places()).drive.next, (await places()).drive.why], ['read', 'write', DRIVE_WHY.write]);
  const scan = await tools.get(TOOL_NAMES.scan).handler({ folders: [root] });
  await started[0]();
  assert.equal(scan.drive.permission, 'read');
  const moved = await tools.get(TOOL_NAMES.move).handler({ reportId, itemIds: [items[0].id] });
  assert.equal(moved.status, 'drive-write-needed');
  await permit(state);
  assert.deepEqual([(await places()).drive.permission, (await places()).drive.next, (await places()).drive.why], ['write', null, null]);
});

void test('an external drive pulled out during the move: it stops there, and what moved is in the record', async (t) => {
  const { home, state, documents, move } = await drive(t, { names: [], docs: ['1.txt', '2.txt', '3.txt'], folder: false });
  let count = 0;
  const pulled = async (from, to) => {
    if (!to.endsWith('.json') && ++count === 2) await rename(documents, join(home, 'pulled-out'));
    await rename(from, to);
  };
  const moved = await move({ owners: undefined }, { fs: { ...REAL_FS, rename: pulled } });
  assert.equal(moved.moved.length, 1);
  assert.deepEqual(reasons(moved), ['place-gone', 'place-gone']);
  await rename(join(home, 'pulled-out'), documents);
  assert.equal((await listMoves({ roots: [documents], dir: state })).batches[0].count, 1);
  assert.equal((await restoreAll({ roots: [documents], dir: state })).restored.length, 1);
});

void test('iCloud Drive: a file whose data left this Mac after the look moves without being read', async (t) => {
  const { state, documents, items, reportId } = await drive(t, { names: [], docs: ['far.txt'], folder: false });
  await truncate(items[0].path, 0);
  await truncate(items[0].path, items[0].size);
  await utimes(items[0].path, OLD, OLD);
  assert.equal((await stat(items[0].path)).blocks, 0, 'the sample holds no data');
  const moved = await moveToCandidates({ reportId, itemIds: [items[0].id], dir: state, now: NOW });
  assert.equal(moved.moved.length, 1);
  assert.equal((await readMoves({ dir: state }))[0].sha256, null, 'no fingerprint: it was not opened');
  assert.equal((await readMoves({ dir: state }))[0].root, documents);
});

/** A model that calls every file an old flyer. */
const FLYER_MODEL = { spec: 'fake:flyer', tag: 'flyer', vision: false, ask: async () => JSON.stringify({ what: '新歓のチラシ', evidence: 'sample', q1: 'no', q2: 'not-taken', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard', question: '' }) };

void test('a Google Drive folder with a name of the person\'s own is known by its mark: with the permission to read only, nothing moves and no folder is made', async (t) => {
  const { state, root, items, move } = await drive(t, { at: 'Work/cloud copy', folder: false });
  const google = await fakeGoogle(state, { scope: READ_SCOPE, marked: [root] });
  const before = await tree(root);
  const report = await lookOver({ roots: [root], client: FLYER_MODEL, dir: state, now: NOW, platform: 'linux', deps: { driveOwners: google.owners } });
  assert.deepEqual(report.items.map((item) => [item.place, item.owner]), items.map(() => ['google-drive', 'mine']));
  const asked = google.requests.length;
  assert.ok(asked > 0);
  // Also a report made before the mark was known, which says nothing about the place.
  for (const moved of [await move(google), await moveToCandidates({ reportId: report.reportId, itemIds: report.items.map((item) => item.id), dir: state, now: NOW, owners: google.owners })]) {
    assert.deepEqual([moved.status, moved.writes, moved.moved.length], ['drive-write-needed', 'none', 0]);
    assert.deepEqual(reasons(moved), ['drive-write-needed', 'drive-write-needed']);
  }
  assert.equal(google.requests.length, asked);
  assert.deepEqual(await tree(root), before);
  assert.deepEqual(await readMoves({ dir: state }), []);
});

void test('a file the app has not marked yet is in Google Drive when a folder above it is; a mark that could not be read is not a "no"', async () => {
  const reads = [];
  const owners = driveOwners({ dir: '/nowhere', exec: async (_command, args) => {
    reads.push(args.at(-1));
    if (args.at(-1) === '/Volumes/USB/copy') return { stdout: 'id-0000000001\n' };
    throw Object.assign(new Error('x'), args.at(-1) === '/Volumes/USB/slow.txt' ? { killed: true } : { code: 1 });
  } });
  assert.equal(await owners.inDrive('/Volumes/USB/copy/sub/new.txt'), true);
  assert.equal(await owners.inDrive('/Volumes/USB/plain/a.txt'), false);
  assert.equal(await owners.inDrive('/Volumes/USB/slow.txt'), true);
  const before = reads.length;
  assert.equal(await owners.inDrive('/Volumes/USB/plain/b.txt'), false);
  assert.deepEqual(reads.slice(before), ['/Volumes/USB/plain/b.txt'], 'each folder is asked once');
});

void test('a marked folder with the permission to write: Google moves the files, and the same way brings them back, also when the mark is no longer read', async (t) => {
  const { state, root, move } = await drive(t, { at: 'Work/cloud copy' });
  const google = await fakeGoogle(state, { marked: [root] });
  const before = await tree(root);
  const moved = await move(google);
  assert.equal(moved.moved.length, 2);
  assert.equal(google.writes().length, 2);
  assert.deepEqual((await tree(root)).filter((path) => path.endsWith('.json') || path.includes(moved.batch)), [], 'no list and no folder of the agent there');
  const { batches } = await listMoves({ roots: [root], dir: state, now: NOW, owners: google.owners });
  assert.deepEqual(batches.map((batch) => [batch.count, batch.drive]), [[2, true]]);
  const blind = driveOwners({ dir: state, exec: async () => { throw new Error('no xattr'); }, fetchImpl: async () => new Response('{}', { status: 500 }), sleep: async () => {} });
  assert.deepEqual((await listMoves({ roots: [root], dir: state, now: NOW, owners: blind })).batches.map((batch) => batch.drive), [true]);
  assert.deepEqual(reasons(await restoreAll({ roots: [root], dir: state, owners: blind })), ['drive-not-confirmed', 'drive-not-confirmed'], 'never by a rename on the disk');
  assert.equal((await restoreAll({ roots: [root], dir: state, owners: google.owners })).restored.length, 2);
  assert.deepEqual(await tree(root), before);
});

void test('a Google Drive folder inside a plain folder: its files stay, and the plain ones move', async (t) => {
  const { state, documents, move } = await drive(t, { names: [], docs: ['plain.txt', 'copy/in-drive.txt'], folder: false });
  const google = await fakeGoogle(state, { marked: [join(documents, 'copy')] });
  const moved = await move(google);
  assert.deepEqual(moved.moved.map((entry) => entry.from), [join(documents, 'plain.txt')]);
  assert.deepEqual(reasons(moved), ['drive-not-confirmed']);
  assert.equal(google.writes().length, 0);
});

void test('the look tells the page about the permission for a marked folder too', async (t) => {
  const { home, state, root } = await drive(t, { at: 'Work/cloud copy' });
  const google = await fakeGoogle(state, { scope: READ_SCOPE, marked: [root] });
  const tools = new Map();
  const sky = { tool: (value) => (tools.set(value.name, value), sky) };
  const started = [];
  addFileTools(sky, { dir: state, folderOptions: { home, platform: 'linux' }, options: { client: null, owners: google.owners }, jobs: { running: null, start: ({ release }) => (started.push(release), { jobId: 'job-x' }) } });
  const scan = await tools.get(TOOL_NAMES.scan).handler({ folders: [root] });
  await started[0]();
  assert.equal(scan.drive?.permission, 'read');
});

void test('while there is no way in for a permission, the words of the tool say so', async (t) => {
  const { state } = await drive(t);
  for (const scope of [READ_SCOPE, 'https://www.googleapis.com/auth/calendar']) {
    await permit(state, scope);
    const notice = driveNotice(await driveOwners({ dir: state }).permission());
    assert.equal(notice.canAsk, false);
    assert.match(notice.message, /許可を受け取る入口は、まだありません/);
  }
  assert.doesNotMatch(driveNotice('write').message, /入口/);
});
