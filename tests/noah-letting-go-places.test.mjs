/**
 * The four places (R-noah-letting-go-04, W-noah-letting-go-5): this Mac,
 * Google Drive, iCloud Drive and an external drive. Google is a fake here;
 * no test sends anything.
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat, symlink, truncate, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { DRIVE_LOST, DRIVE_TRIES, driveOwners, isGoogleDrivePath } from '../toolkits/noah-letting-go/drive.mjs';
import { lookOver, publicItem } from '../toolkits/noah-letting-go/judge.mjs';
import { fileText } from '../toolkits/noah-letting-go/model.mjs';
import { moveToCandidates } from '../toolkits/noah-letting-go/move.mjs';
import { PLACES, allowedFolder, checkFolders, placeKind, usualPlaces } from '../toolkits/noah-letting-go/places.mjs';
import { CANDIDATE_DIR, CATEGORIES } from '../toolkits/noah-letting-go/record.mjs';
import { DEFAULT_LIMITS, walkRoots } from '../toolkits/noah-letting-go/scan.mjs';
import { NOW, byName } from './noah-letting-go-fixtures.mjs';
import { fakeGoogle } from './noah-letting-go-google-fake.mjs';

const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const OLD = new Date('2019-04-05T00:00:00Z');
const DRIVE = 'Library/CloudStorage/GoogleDrive-sample/My Drive';
const ICLOUD = 'Library/Mobile Documents/com~apple~CloudDocs';
const FLYER = 'テニスサークル 新歓 説明会 2019年4月5日 部員募集';

async function newHome(t) {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'noah-letting-go-places-')));
  t.after(() => rm(home, { recursive: true, force: true }));
  return { home, state: join(home, '.state') };
}

/** A file last changed in 2019, so the 30-day rule leaves it alone. */
async function put(path, text = FLYER) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
  await utimes(path, OLD, OLD);
  return path;
}

/** A file with a size and no data on this disk, like a cloud placeholder. */
async function putCloudOnly(path, size) {
  await put(path, '');
  await truncate(path, size);
  await utimes(path, OLD, OLD);
  assert.equal((await stat(path)).blocks, 0, 'the sample holds no data');
  return path;
}

/** A model that calls every file an old flyer. */
function flyerModel() {
  const client = { spec: 'fake:flyer', tag: 'flyer', vision: false, calls: 0 };
  client.ask = async () => {
    client.calls++;
    return JSON.stringify({ what: 'テニスサークルの新歓のチラシ', evidence: 'テニスサークル 新歓', q1: 'no', q2: 'not-taken', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard', question: '' });
  };
  return client;
}

const look = (roots, state, more = {}) => lookOver({ roots, client: flyerModel(), dir: state, now: NOW, platform: 'linux', ...more });

void test('the four places are told apart by the path', () => {
  const options = { home: '/Users/n' };
  const cases = [
    ['/Users/n/Documents', PLACES.mac],
    ['/Users/n/Library/CloudStorage/GoogleDrive-a/My Drive/大学', PLACES.googleDrive],
    ['/Users/n/My Drive/大学', PLACES.googleDrive],
    ['/Users/n/My Drive (sample)/大学', PLACES.googleDrive],
    ['/Users/n/マイドライブ'.normalize('NFD'), PLACES.googleDrive],
    ['/Volumes/GoogleDrive/My Drive', PLACES.googleDrive],
    ['/Users/n/Library/Mobile Documents/com~apple~CloudDocs/a', PLACES.icloud],
    ['/Volumes/Backup/2019', PLACES.external],
    ['/Users/n/Documents/My Drive', PLACES.mac],
    ['/Users/n/My Driveway', PLACES.mac],
  ];
  for (const [path, place] of cases) assert.equal(placeKind(path, options), place, path);
  assert.equal(isGoogleDrivePath(undefined), false);
});

void test('only the four places can be chosen: no mail box, no other company\'s drive', async (t) => {
  const options = { home: '/Users/n', platform: 'darwin' };
  for (const path of ['Documents', DRIVE, ICLOUD]) assert.equal(allowedFolder(`/Users/n/${path}`, options), true, path);
  for (const path of ['Library', 'Library/Mail', 'library/Mail/V10', 'Library/CloudStorage', 'Library/CloudStorage/Dropbox', 'Library/Mobile Documents', 'Library/Messages']) assert.equal(allowedFolder(`/Users/n/${path}`, options), false, path);
  const { home } = await newHome(t);
  for (const path of ['Documents', DRIVE, ICLOUD, 'Library/CloudStorage/Dropbox', 'My Drive']) await mkdir(join(home, path), { recursive: true });
  const places = await usualPlaces({ home, platform: 'linux' });
  assert.deepEqual(places.map((place) => place.folder), ['~/Documents', `~/${ICLOUD}`, `~/${DRIVE}`, '~/My Drive']);
  // A link inside home that points at a closed place is refused by where it really goes.
  await mkdir(join(home, 'Library', 'Mail'), { recursive: true });
  await symlink(join(home, 'Library', 'Mail'), join(home, 'my-mail'));
  assert.equal(checkFolders(['~/my-mail'], { home, platform: 'linux' }).status, 'folder-not-allowed');
  assert.equal(checkFolders(['~/Documents'], { home, platform: 'linux' }), null);
});

void test('nothing outside the chosen folder is read, and a mail box inside it is not opened', async (t) => {
  const { home, state } = await newHome(t);
  const chosen = join(home, 'Documents', 'chosen');
  await put(join(chosen, 'flyer.txt'));
  await put(join(chosen, '添付.eml'), `Subject: x\n\n${FLYER}`);
  await put(join(chosen, 'Inbox.mbox', 'mbox.txt'));
  for (const name of ['old.mbox', 'Outlook.PST', 'archive.olm', 'copy of old.mbox']) await put(join(chosen, name));
  await put(join(home, 'Documents', 'not-chosen', 'secret.txt'));
  await symlink(join(home, 'Documents', 'not-chosen'), join(chosen, 'link-folder'));
  await symlink(join(home, 'Documents', 'not-chosen', 'secret.txt'), join(chosen, 'link.txt'));
  const opened = [];
  const report = await look([chosen], state, { deps: { readExcerpt: async (path) => (opened.push(path), { kind: 'text', text: FLYER, readable: true, method: 'head' }) } });
  assert.deepEqual(opened.sort(byCode), [join(chosen, 'flyer.txt'), join(chosen, '添付.eml')].sort(byCode));
  // Not listed, so no fingerprint is made and the AI is never asked about it.
  assert.deepEqual(report.items.map((item) => item.path).sort(byCode), [...opened].sort(byCode));
});

void test('iCloud Drive: a file not on this Mac is not opened; its count and size are shown; it is read only when the person chooses', async (t) => {
  const { home, state } = await newHome(t);
  const root = join(home, ICLOUD);
  await put(join(root, 'here.txt'));
  await putCloudOnly(join(root, 'far-1.txt'), 40_000);
  await putCloudOnly(join(root, 'far-2.txt'), 2_000);
  const opened = [];
  const deps = { readExcerpt: async (path) => (opened.push(path.split('/').pop()), { kind: 'text', text: FLYER, readable: true, method: 'head' }) };
  let walked;
  const report = await look([root], state, { deps, onWalk: (walk) => (walked = walk) });
  assert.deepEqual(opened, ['here.txt']);
  assert.deepEqual([walked.cloudOnlyCount, walked.cloudOnlyBytes], [2, 42_000]);
  assert.deepEqual([report.cloudOnlyCount, report.cloudOnlyBytes], [2, 42_000]);
  assert.equal(publicItem(byName(report, 'far-1.txt')).verdict, 'unread');
  assert.equal(byName(report, 'far-1.txt').read.method, 'not-downloaded');

  opened.length = 0;
  const chosen = await look([root], state, { deps, downloadCloud: true });
  assert.deepEqual(opened.sort(byCode), ['far-1.txt', 'far-2.txt', 'here.txt']);
  assert.equal(chosen.cloudOnlyCount, 0);
  assert.equal(byName(chosen, 'far-1.txt').category, CATEGORIES.letGo);
});

void test('Google Drive: shared and other people\'s files are listed, never opened and never moved', async (t) => {
  const { home, state } = await newHome(t);
  const root = join(home, DRIVE);
  for (const name of ['mine.txt', 'shared.txt', 'others.txt', 'team.txt', 'strange.txt']) await put(join(root, name));
  const google = await fakeGoogle(state, { facts: (id) => {
    if (id.includes('mine')) return { ownedByMe: true, shared: false };
    if (id.includes('shared')) return { ownedByMe: true, shared: true };
    if (id.includes('others')) return { ownedByMe: false, shared: true };
    if (id.includes('team')) return { driveId: 'drive-1' };
    return { status: 404, body: {} };
  } });
  await mkdir(join(root, CANDIDATE_DIR));
  const opened = [];
  const deps = { driveOwners: google.owners, readExcerpt: async (path) => (opened.push(path.split('/').pop()), { kind: 'text', text: FLYER, readable: true, method: 'head' }) };
  const report = await look([root], state, { deps });
  assert.equal(report.items.length, 5, 'all of them are in the list');
  assert.deepEqual(opened.sort(byCode), ['mine.txt', 'strange.txt']);
  assert.equal(byName(report, 'mine.txt').category, CATEGORIES.letGo);
  assert.deepEqual(['shared.txt', 'others.txt', 'team.txt'].map((name) => byName(report, name).basis), ['shared-drive', 'other-owner', 'other-owner']);
  // Google did not confirm this one: it is shown, and it stays.
  assert.equal(publicItem(byName(report, 'strange.txt')).fixed, true);
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: report.items.map((item) => item.id), dir: state, now: NOW, owners: google.owners });
  assert.deepEqual(moved.moved.map((entry) => entry.from), [join(root, 'mine.txt')]);
  for (const name of ['shared.txt', 'others.txt', 'team.txt', 'strange.txt']) assert.ok((await stat(join(root, name))).isFile(), name);
  // Google was asked by the id alone: to read the facts, and once to change the parent of the one file that moved.
  for (const { url, method, body } of google.requests) {
    assert.equal(url.origin, 'https://www.googleapis.com');
    assert.match(url.pathname, /^\/drive\/v3\/files\/[\w-]+$/);
    assert.equal(body, null);
    if (method === 'GET') assert.equal(url.search, '?fields=ownedByMe,shared,driveId,parents,trashed&supportsAllDrives=true');
  }
  const changes = google.writes();
  assert.equal(changes.length, 1);
  assert.equal(changes[0].method, 'PATCH');
  assert.match(changes[0].url.pathname, /-mine_txt$/);
  assert.match(changes[0].url.search, /^\?addParents=[\w-]+&removeParents=[\w-]+&fields=id$/);
});

void test('Google Drive without the person\'s permission: Google is not asked, and nothing moves', async (t) => {
  const { home, state } = await newHome(t);
  await put(join(home, DRIVE, 'flyer.txt'));
  let asked = 0;
  const make = () => driveOwners({ dir: state, exec: async () => ({ stdout: 'id-0000000000' }), fetchImpl: async () => (asked++, new Response('{}')) });
  const report = await look([join(home, DRIVE)], state, { deps: { driveOwners: make() } });
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: [report.items[0].id], dir: state, now: NOW, owners: make() });
  assert.deepEqual(moved.skipped.map((entry) => entry.reason), ['drive-not-confirmed']);
  // A permission that other accounts of this Mac can read is not used either.
  await writeFile(join(state, 'google-drive.json'), JSON.stringify({ accessToken: 'fake-permission' }), { mode: 0o644 });
  assert.equal(await make().ownerOf(join(home, DRIVE, 'flyer.txt')), 'unknown');
  assert.equal(asked, 0);
});

void test('Google says "too many requests": five tries, each wait longer; then only that place is 読めなかった', async (t) => {
  const { home, state } = await newHome(t);
  const drive = join(home, DRIVE);
  const docs = join(home, 'Documents');
  for (const name of ['a.txt', 'b.txt', 'c.txt']) await put(join(drive, name));
  await put(join(docs, 'local.txt'));
  const facts = (id) => (!id.includes('a_txt') ? { status: 429, body: {} } : { ownedByMe: true, shared: false });
  const google = await fakeGoogle(state, { facts });
  const report = await look([drive, docs], state, { deps: { driveOwners: google.owners } });
  assert.equal(google.requests.length, 1 + DRIVE_TRIES, 'after five tries Google is not asked again');
  assert.equal(google.waits.length, DRIVE_TRIES - 1);
  assert.ok(google.waits.every((ms, index) => index === 0 || ms > google.waits[index - 1]), google.waits.join(','));
  assert.equal(report.driveBusy, true);
  const verdict = (name) => publicItem(byName(report, name)).verdict;
  assert.deepEqual(['a.txt', 'b.txt', 'c.txt', 'local.txt'].map(verdict), ['candidate', 'unread', 'unread', 'candidate']);
  // A short crowd passes: the answer comes on a later try.
  let tries = 0;
  const short = await fakeGoogle(state, { facts: () => (++tries < DRIVE_TRIES ? { status: 403, body: { error: { errors: [{ reason: 'userRateLimitExceeded' }] } } } : { ownedByMe: true, shared: false }) });
  assert.equal(await short.owners.ownerOf(join(drive, 'a.txt')), 'mine');
  assert.equal(short.owners.busy, false);
});

void test('no network: Google is asked a few times and then left, so a look never hangs on it', async (t) => {
  const { state } = await newHome(t);
  await fakeGoogle(state);
  let asked = 0;
  const owners = driveOwners({ dir: state, exec: async () => ({ stdout: 'id-0000000000' }), fetchImpl: async () => { asked++; throw new TypeError('fetch failed'); } });
  for (let i = 0; i < 20; i++) assert.equal(await owners.ownerOf(`/x/${i}`), 'unknown');
  assert.equal(asked, DRIVE_LOST);
  assert.deepEqual([owners.lost, owners.busy], [true, false]);
});

void test('an external drive pulled out half way: that place stops, what was seen stays, the other place goes on', async (t) => {
  const { home, state } = await newHome(t);
  const disk = join(home, 'disk');
  const docs = join(home, 'Documents');
  for (const name of ['1.txt', '2.txt', '3.txt']) await put(join(disk, name), `${FLYER} ${name}`);
  await put(join(docs, 'z.txt'));
  const { readExcerpt } = await import('../toolkits/noah-letting-go/extract.mjs');
  let reads = 0;
  const deps = {
    spotlightFacts: async () => ({}),
    readExcerpt: async (...args) => {
      // The disk goes away while the second file on it is about to be read.
      if (args[0].startsWith(disk) && ++reads === 2) await rename(disk, join(home, 'pulled-out'));
      return readExcerpt(...args);
    },
  };
  const report = await look([disk, docs], state, { deps });
  assert.equal(reads, 2, 'the third file on the disk is not tried');
  assert.deepEqual(report.placesGone, ['disk']);
  assert.equal(report.items.filter((item) => item.root === disk).length, 1);
  assert.equal(byName(report, 'z.txt').category, CATEGORIES.letGo);
  const saved = JSON.parse(await readFile(join(state, 'reports', `${report.reportId}.json`), 'utf8'));
  assert.equal(saved.items.length, 2, 'the result so far is saved');
  // Back again: the next look sees every file, and does not ask again about the one already answered.
  await rename(join(home, 'pulled-out'), disk);
  const again = await look([disk, docs], state);
  assert.equal(again.items.length, 4);
  assert.equal(again.remembered, 2);
});

void test('one look has an upper limit of 2,000 files, and the next look starts after them', async (t) => {
  assert.equal(DEFAULT_LIMITS.maxFiles, 2000);
  const { home, state } = await newHome(t);
  const root = join(home, 'Documents');
  await mkdir(root, { recursive: true });
  await Promise.all(Array.from({ length: 2005 }, (_, i) => put(join(root, `${String(i).padStart(4, '0')}.txt`), '')));
  const first = await look([root], state, { client: null });
  assert.deepEqual([first.items.length, first.truncated], [2000, true]);
  const second = await look([root], state, { client: null });
  assert.deepEqual([second.items.length, second.truncated], [5, false]);
  const names = new Set([...first.items, ...second.items].map((item) => item.name));
  assert.equal(names.size, 2005, 'no file is looked at twice and none is left out');
  assert.equal((await look([root], state, { client: null })).items.length, 2000, 'a finished round starts from the top');
});

void test('a stopped look goes on: what was answered is not asked again', async (t) => {
  const { home, state } = await newHome(t);
  const root = join(home, 'Documents');
  for (let i = 0; i < 6; i++) await put(join(root, `${i}.txt`), `${FLYER} ${i}`);
  const client = flyerModel();
  const stopped = await look([root], state, { client, shouldStop: () => client.calls >= 2 });
  assert.deepEqual([stopped.status, stopped.items.length, client.calls], ['cancelled', 2, 2]);
  const rest = await look([root], state, { client });
  assert.deepEqual([rest.status, rest.items.length, rest.remembered, client.calls], ['judged', 6, 2, 6]);
});

void test('over the limit, a cloud-only file is still found when the person chooses to download it', async (t) => {
  const { home, state } = await newHome(t);
  const root = join(home, ICLOUD);
  await putCloudOnly(join(root, 'z.txt'), 5_000);
  for (const name of ['b.txt', 'c.txt', 'd.txt']) await put(join(root, name));
  const limits = { ...DEFAULT_LIMITS, maxFiles: 2 };
  const names = (report) => report.items.map((item) => item.name).sort(byCode);
  assert.deepEqual(names(await look([root], state, { limits })), ['d.txt', 'z.txt']);
  const download = await look([root], state, { limits, downloadCloud: true });
  assert.deepEqual(names(download), ['c.txt', 'z.txt']);
  assert.notEqual(byName(download, 'z.txt').read.method, 'not-downloaded');
});

void test('files left unread because Google was busy come first in the next look', async (t) => {
  const { home, state } = await newHome(t);
  const root = join(home, DRIVE);
  for (const name of ['a.txt', 'b.txt', 'c.txt']) await put(join(root, name));
  const limits = { ...DEFAULT_LIMITS, maxFiles: 2 };
  const crowded = await fakeGoogle(state, { facts: () => ({ status: 429, body: {} }) });
  await look([root], state, { limits, deps: { driveOwners: crowded.owners } });
  const quiet = await fakeGoogle(state);
  const next = await look([root], state, { limits, deps: { driveOwners: quiet.owners } });
  assert.deepEqual(next.items.map((item) => [item.name, item.category]).sort(byCode), [['b.txt', CATEGORIES.letGo], ['c.txt', CATEGORIES.letGo]]);
});

void test('acceptance 3: each place gives a candidate, and it moves into that place\'s own candidate folder', async (t) => {
  const { home, state } = await newHome(t);
  // An external drive cannot be mounted here; a plain folder beside home stands in, and its kind is checked by path above.
  const disk = await realpath(await mkdtemp(join(tmpdir(), 'noah-letting-go-disk-')));
  t.after(() => rm(disk, { recursive: true, force: true }));
  const roots = [join(home, 'Documents'), join(home, DRIVE), join(home, ICLOUD), disk];
  for (const [index, root] of roots.entries()) await put(join(root, `flyer-${index}.txt`), `${FLYER} ${index}`);
  const google = await fakeGoogle(state);
  const report = await look(roots, state, { deps: { driveOwners: google.owners } });
  assert.deepEqual(roots.slice(0, 3).map((root) => report.items.find((item) => item.root === root).place), [PLACES.mac, PLACES.googleDrive, PLACES.icloud]);
  const candidates = report.items.filter((item) => item.category === CATEGORIES.letGo);
  // In Google Drive the person makes the candidate folder; the agent makes none there (R-noah-letting-go-10).
  await mkdir(join(home, DRIVE, CANDIDATE_DIR));
  assert.equal(candidates.length, 4);
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: candidates.map((item) => item.id), dir: state, now: NOW, owners: google.owners });
  assert.equal(moved.moved.length, 4);
  for (const root of roots) assert.equal(moved.moved.filter((entry) => entry.to.startsWith(`${root}/_手放す候補/`)).length, 1, root);
});

void test('without Google Drive chosen, Google is never asked', async (t) => {
  const { home, state } = await newHome(t);
  for (const place of ['Documents', ICLOUD]) await put(join(home, place, 'flyer.txt'), `${FLYER} ${place}`);
  const google = await fakeGoogle(state);
  const report = await look([join(home, 'Documents'), join(home, ICLOUD)], state, { deps: { driveOwners: google.owners } });
  await moveToCandidates({ reportId: report.reportId, itemIds: report.items.map((item) => item.id), dir: state, now: NOW, owners: google.owners });
  assert.equal(google.requests.length, 0);
});

void test('the walk names the place of every file', async (t) => {
  const { home } = await newHome(t);
  await put(join(home, DRIVE, 'a.txt'));
  const { files } = await walkRoots([join(home, DRIVE)]);
  assert.equal(files[0].place, PLACES.googleDrive);
});

void test('a folder and a folder inside it both chosen: each file is listed once, in either order', async (t) => {
  const { home, state } = await newHome(t);
  const docs = join(home, 'Documents');
  await put(join(docs, 'a.txt'));
  await put(join(docs, '大学', 'b.txt'), `${FLYER} b`);
  // A name that only starts the same is another folder, not one inside.
  await put(join(home, 'Documents2', 'c.txt'), `${FLYER} c`);
  await symlink(join(docs, '大学'), join(home, 'link'));
  for (const roots of [[docs, join(docs, '大学')], [join(docs, '大学'), docs], [join(home, 'link'), docs, docs]]) {
    const { files } = await walkRoots([...roots, join(home, 'Documents2')]);
    assert.deepEqual(files.map((file) => [file.root, file.rel]), [[docs, 'a.txt'], [docs, '大学/b.txt'], [join(home, 'Documents2'), 'c.txt']]);
  }
  const report = await look([docs, join(docs, '大学')], state);
  assert.equal(new Set(report.items.map((item) => item.id)).size, report.items.length);
});

void test('an app, a photo library, a hidden folder or the candidate folder is not read when it is chosen itself, or a folder inside it', async (t) => {
  const { home } = await newHome(t);
  for (const name of ['X.photoslibrary', 'My.app', '.ssh', '_手放す候補', 'Library/Mail', `${ICLOUD}/Y.app`, `${DRIVE}/_手放す候補`]) {
    const root = join(home, name);
    await put(join(root, 'inside', 'a.txt'));
    for (const chosen of [root, join(root, 'inside')]) {
      const walk = await walkRoots([chosen]);
      assert.deepEqual(walk.files, [], chosen);
      assert.deepEqual(walk.bundles, [{ root: chosen, rel: chosen.split('/').pop(), kind: 'closed' }]);
    }
  }
  // A link with a plain name is refused by where it goes.
  await symlink(join(home, '.ssh'), join(home, 'keys'));
  assert.deepEqual((await walkRoots([join(home, 'keys')])).files, []);
  for (const name of ['Documents', ICLOUD, DRIVE, `${ICLOUD}/大学`]) {
    await put(join(home, name, 'plain.txt'));
    assert.ok((await walkRoots([join(home, name)])).files.some((file) => file.name === 'plain.txt'), name);
  }
});

void test('an external drive is read whatever its own name is, and an app on it is not', async () => {
  // No drive can be mounted here, so the disk is a fake.
  const entry = { name: 'a.txt', isSymbolicLink: () => false, isDirectory: () => false, isFile: () => true };
  const fs = {
    realpath: async (path) => path,
    readdir: async () => [entry],
    lstat: async (path) => {
      if (path.endsWith('.git')) throw new Error('ENOENT');
      return { size: 1, blocks: 8, mtimeMs: 0, birthtimeMs: 0, uid: 0 };
    },
  };
  const walk = await walkRoots(['/Volumes/Backup', '/Volumes/.disk/2019', '/Volumes/USB/My.app', '/Volumes/USB/_手放す候補'], { fs });
  assert.deepEqual(walk.files.map((file) => file.path), ['/Volumes/.disk/2019/a.txt', '/Volumes/Backup/a.txt']);
  assert.ok(walk.files.every((file) => file.place === PLACES.external));
  assert.deepEqual(walk.bundles.map((bundle) => bundle.rel), ['My.app', '_手放す候補']);
});

void test('iCloud Drive, older form: ".name.pdf.icloud" is counted as in the cloud, and is never opened', async (t) => {
  const { home, state } = await newHome(t);
  const root = join(home, ICLOUD);
  await put(join(root, 'here.txt'));
  await put(join(root, '.far.pdf.icloud'), 'bplist00 stand-in');
  await put(join(root, '.far-too.pdf.icloud'), 'bplist00 stand-in');
  await put(join(root, 'mine.icloud'), 'a name of the person');
  await putCloudOnly(join(root, 'far.txt'), 2_000);
  const opened = [];
  const deps = { readExcerpt: async (path) => (opened.push(path.split('/').pop()), { kind: 'text', text: FLYER, readable: true, method: 'head' }) };
  const report = await look([root], state, { deps });
  // The size of the real file is not known, so only the count grows.
  assert.deepEqual([report.cloudOnlyCount, report.cloudOnlyBytes], [3, 2_000]);
  assert.deepEqual(opened.sort(byCode), ['here.txt', 'mine.icloud']);
  assert.equal(byName(report, '.far.pdf.icloud').read.method, 'not-downloaded');
  assert.equal(byName(report, '.far.pdf.icloud').signals.duplicateOf, null, 'no fingerprint either');
  // Reading the small stand-in downloads nothing, so it stays unread and counted also when the person chooses to download.
  opened.length = 0;
  const chosen = await look([root], state, { deps, downloadCloud: true });
  assert.deepEqual(opened.sort(byCode), ['far.txt', 'here.txt', 'mine.icloud']);
  assert.deepEqual([chosen.cloudOnlyCount, chosen.cloudOnlyBytes], [2, 0]);
});

void test('the AI is told the kind of place, and not the folders on the way to it', async (t) => {
  const { home, state } = await newHome(t);
  const seen = [];
  const client = { ...flyerModel(), ask: async (messages) => (seen.push(messages.at(-1).content), '{}') };
  const google = await fakeGoogle(state);
  const roots = { 'この Mac の中': join(home, 'Documents'), 'Google ドライブ': join(home, DRIVE), 'iCloud Drive': join(home, ICLOUD) };
  for (const [words, root] of Object.entries(roots)) {
    await put(join(root, 'flyer.txt'), `${FLYER} ${words}`);
    seen.length = 0;
    await look([root], state, { client, deps: { driveOwners: google.owners } });
    assert.ok(seen.length > 0, words);
    for (const text of seen) {
      assert.ok(text.split('\n').includes(`場所の種類: ${words}`), text);
      assert.ok(!text.includes(home) && !text.includes('CloudStorage') && !text.includes('Mobile Documents'));
    }
  }
  assert.match(fileText({ rel: 'a.txt', size: 1, place: PLACES.external }, '2026-12-13'), /^場所の種類: 外付けドライブ$/m);
  assert.doesNotMatch(fileText({ rel: 'a.txt', size: 1 }, '2026-12-13'), /場所の種類/);
});
