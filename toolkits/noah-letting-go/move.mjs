/**
 * Moves files the person approved into "_手放す候補" inside the folder that
 * was searched, and moves them back on request. Never deletes a file. Never
 * overwrites a file. Never copies across disks (a copy then delete is a
 * delete), so a file on another disk is left where it is.
 *
 * Every move is written to the record on this Mac before it happens
 * (journal.mjs), so a stop half way loses nothing.
 *
 * In Google Drive nothing is done on the disk: Google is asked to change the
 * file's parent folder, and only with the person's permission to write
 * (R-noah-letting-go-10). The candidate folder there is one the person made;
 * the agent makes no folder and writes no list in Google Drive.
 */
import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import {
  ASK_TO_EMPTY_AFTER_DAYS,
  BULK_MOVE_THRESHOLD,
  CANDIDATE_DIR,
  CATEGORIES,
  MANIFEST_SCHEMA,
  bulkConfirmation,
  farewellLines,
} from './record.mjs';
import { keptBy, loadReport, stateDirectory } from './judge.mjs';
import { DRIVE_PERMISSIONS, driveNotice, driveOwners, loadDriveIds, saveDriveIds } from './drive.mjs';
import { PLACES, placeKind } from './places.mjs';
import { MOVE_STATES, onDisk, readMoves, settle, writeMove } from './journal.mjs';
import { withLock } from './lock.mjs';
import { isCloudOnly, sha256File } from './scan.mjs';
import { keptFiles } from './state.mjs';

const README = `このフォルダには、Noah の「手放す物を見分ける」Agent が、あなたの承認の後に移したファイルが入っています。
Agent は何も消していません。消すかどうかは、あなたが決めます。
元に戻す時は、Noah の詳細の「元に戻す」を押すか、各日付のフォルダの moves.json に書かれた元の場所へ戻してください。
`;

function inside(parent, child) {
  const rel = relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !rel.startsWith(sep) && !rel.split(sep).includes('..');
}

/**
 * True when the folder a path is in really lies in `root` now. A folder on the
 * way may have become a link to another place since the look. A folder that is
 * not made yet is judged by the nearest one above it that is there.
 */
async function staysInside(root, path) {
  for (let folder = dirname(path); ; folder = dirname(folder)) {
    try {
      const real = await realpath(folder);
      return real === resolve(root) || inside(resolve(root), real);
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error?.code) || dirname(folder) === folder) return false;
    }
  }
}

/** A free name: "name (2).pdf", "name (3).pdf"... */
async function freePath(path) {
  if (!(await onDisk(path))) return path;
  const dot = path.lastIndexOf('.');
  const slash = path.lastIndexOf('/');
  const [stem, ext] = dot > slash + 1 ? [path.slice(0, dot), path.slice(dot)] : [path, ''];
  for (let n = 2; n < 1000; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!(await onDisk(candidate))) return candidate;
  }
  throw new Error('NO_FREE_NAME');
}

/**
 * Moves by name only. rename() would replace a file that is already there, so
 * the place is looked at once more just before, and so are both folders.
 */
async function renameFree(root, from, to, fs) {
  if (!(await staysInside(root, from)) || !(await staysInside(root, to))) throw Object.assign(new Error('OUTSIDE_ROOT'), { code: 'OUTSIDE_ROOT' });
  if (await onDisk(to)) throw Object.assign(new Error('PLACE_TAKEN'), { code: 'PLACE_TAKEN' });
  await fs.rename(from, to);
}

/**
 * "2026-12-13_14-50-00". The "_" keeps the date and the time apart, so the
 * connector's guard does not read the whole name as one card number.
 */
export const BATCH_PATTERN = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/;
function batchName(now) {
  const stamp = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
  return `${stamp.slice(0, 10)}_${stamp.slice(11).replace(/:/g, '-')}`;
}

/**
 * @param {object} input
 * @param {string} input.reportId  the report the person looked at
 * @param {string[]} input.itemIds  the items the person chose (only 手放す items)
 * @param {string} [input.confirmation]  "move N files" when N is over the bulk threshold
 */
export async function moveToCandidates({ reportId, itemIds, confirmation, dir = stateDirectory(), now = new Date(), fs = { lstat, mkdir, rename, writeFile }, owners = driveOwners({ dir }) } = {}) {
  const report = await loadReport(reportId, { dir });
  const wanted = [...new Set(Array.isArray(itemIds) ? itemIds : [])];
  if (!wanted.length) return { status: 'nothing-chosen', writes: 'none', message: '移す物が選ばれていません。', moved: [], skipped: [] };
  if (wanted.length > BULK_MOVE_THRESHOLD && confirmation !== bulkConfirmation(wanted.length))
    return { status: 'needs-confirmation', writes: 'none', message: `${wanted.length} 件を一度に移すには「${bulkConfirmation(wanted.length)}」と書いてください。`, moved: [], skipped: [] };
  return withLock(() => moveChosen({ report, reportId, wanted, dir, now, fs, owners }), { dir });
}

async function moveChosen({ report, reportId, wanted, dir, now, fs, owners }) {
  await settle({ dir });
  await settleDrive({ dir, owners });
  const batch = batchName(now);
  const inDrive = driveMover({ batch, reportId, dir, now, fs, owners });
  const kept = keptBy(await keptFiles({ dir }));
  const byId = new Map(report.items.map((item) => [item.id, item]));
  const moved = [];
  const skipped = [];
  for (const id of wanted) {
    const item = byId.get(id);
    if (!item) {
      skipped.push({ id, reason: 'not-in-report' });
      continue;
    }
    if (item.category !== CATEGORIES.letGo) {
      skipped.push({ id, rel: item.rel, reason: `category-${item.category}` });
      continue;
    }
    // An older report may still say 手放す of a file the person kept since (W-noah-letting-go-7).
    if (kept.has(id)) {
      skipped.push({ id, rel: item.rel, reason: 'person-kept' });
      continue;
    }
    const source = resolve(item.path);
    const candidateRoot = join(item.root, CANDIDATE_DIR);
    if (!inside(item.root, source) || inside(candidateRoot, source)) {
      skipped.push({ id, rel: item.rel, reason: 'outside-root' });
      continue;
    }
    let stats;
    try {
      stats = await fs.lstat(source);
    } catch {
      skipped.push({ id, rel: item.rel, reason: (await onDisk(item.root)) ? 'missing' : 'place-gone' });
      continue;
    }
    if (!stats.isFile() || stats.size !== item.size || stats.mtimeMs !== item.mtimeMs) {
      skipped.push({ id, rel: item.rel, reason: 'changed-since-report' });
      continue;
    }
    // Before the file is read or a folder is made; renameFree looks once more.
    if (!(await staysInside(item.root, source))) {
      skipped.push({ id, rel: item.rel, reason: 'outside-root' });
      continue;
    }
    // The same file under another name was kept. The person's own word on this one is stronger.
    if (item.basis !== 'person-let-go' && (await kept.hasTwin({ path: source, size: item.size, cloudOnly: item.cloudOnly || isCloudOnly(stats) }))) {
      skipped.push({ id, rel: item.rel, reason: 'person-kept' });
      continue;
    }
    if (item.place === PLACES.googleDrive || (await owners.inDrive(source))) {
      const { entry, reason } = await inDrive.move({ item, source, stats });
      if (entry) moved.push(entry);
      else skipped.push({ id, rel: item.rel, reason });
      continue;
    }
    const batchDir = join(candidateRoot, batch);
    if (!(await staysInside(item.root, join(batchDir, item.rel)))) {
      skipped.push({ id, rel: item.rel, reason: 'outside-root' });
      continue;
    }
    let entry = null;
    try {
      const target = await freePath(join(batchDir, item.rel));
      // Reading a file that is only in the cloud would download it, so it has no fingerprint.
      const sha256 = item.cloudOnly || isCloudOnly(stats) ? null : await sha256File(source);
      await fs.mkdir(dirname(target), { recursive: true });
      entry = { moveId: randomUUID(), id, root: item.root, batch, reportId, from: source, to: target, size: item.size, sha256, reason: item.reason, basis: item.basis };
      await writeMove(entry, MOVE_STATES.planned, { dir, at: now });
      await renameFree(item.root, source, target, fs);
    } catch (error) {
      const gone = !(await onDisk(item.root));
      if (entry && !gone) await writeMove(entry, MOVE_STATES.failed, { dir, at: now });
      skipped.push({ id, rel: item.rel, reason: error?.code === 'EXDEV' ? 'other-disk' : gone ? 'place-gone' : error?.code === 'OUTSIDE_ROOT' ? 'outside-root' : 'move-failed' });
      continue;
    }
    await writeMove(entry, MOVE_STATES.done, { dir, at: now });
    moved.push(entry);
  }
  // The record on this Mac already holds every move; the lists beside the files follow it, also after a stop.
  await syncLists({ dir, roots: new Set(report.items.map((item) => item.root)), fs, owners });
  const drive = await inDrive.notice(skipped);
  return {
    status: moved.length ? 'moved' : (drive?.status ?? 'nothing-moved'),
    writes: moved.length ? 'moved-files' : 'none',
    message: `${moved.length} 件を「${CANDIDATE_DIR}」へ移しました。消してはいません。${skipped.length ? `${skipped.length} 件は移していません。` : ''}${drive?.status ? drive.message : ''}`,
    ...(drive ? { drive } : {}),
    batch,
    farewell: farewellLines(moved),
    moved: moved.map(({ id, from, to, basis }) => ({ id, from, to, basis })),
    skipped,
  };
}

/**
 * A move in Google Drive that is not settled. These are not the states of
 * journal.mjs, which looks at the disk: the folder on this Mac follows Google
 * a little later, so only Google can say what happened.
 */
const DRIVE_STATES = Object.freeze({ planned: 'drive-planned', returning: 'drive-returning', gone: 'drive-gone' });
const IN_CANDIDATES = [MOVE_STATES.done, DRIVE_STATES.planned, DRIVE_STATES.returning];

/** Moves files that are in Google Drive, one at a time. Without the permission to write, Google is asked nothing. */
function driveMover({ batch, reportId, dir, now, fs, owners }) {
  const folders = new Map();
  let used = false;

  /** The candidate folder the person made there: { id } or { reason }. */
  async function candidateFolder(root) {
    // A Google Drive folder inside a plain one: a folder outside Google Drive cannot take its files.
    if (!(await owners.inDrive(root))) return { reason: 'drive-not-confirmed' };
    const path = join(root, CANDIDATE_DIR);
    const isFolder = await fs.lstat(path).then((stats) => stats.isDirectory(), () => false);
    if (!isFolder) return { reason: 'drive-no-folder' };
    const folder = await owners.look(path);
    if (folder.owner === 'unknown' || folder.trashed) return { reason: 'drive-not-confirmed' };
    // Others would see every file that is moved into a shared folder.
    return folder.owner === 'mine' ? { id: folder.id } : { reason: 'drive-folder-shared' };
  }

  async function move({ item, source, stats }) {
    used = true;
    const permission = await owners.permission();
    if (permission !== DRIVE_PERMISSIONS.write) return { reason: permission === DRIVE_PERMISSIONS.read ? 'drive-write-needed' : 'drive-not-confirmed' };
    if (!folders.has(item.root)) folders.set(item.root, await candidateFolder(item.root));
    const folder = folders.get(item.root);
    if (folder.reason) return { reason: folder.reason };
    const file = await owners.look(source);
    if (file.owner === 'unknown') return { reason: 'drive-not-confirmed' };
    // Moving a shared file, or another person's, changes what others see.
    if (file.owner !== 'mine') return { reason: 'drive-shared' };
    if (file.trashed || file.parents.includes(folder.id)) return { reason: 'missing' };
    if (file.parents.length !== 1) return { reason: 'drive-not-confirmed' };
    let entry;
    try {
      const sha256 = item.cloudOnly || isCloudOnly(stats) ? null : await sha256File(source);
      entry = { moveId: randomUUID(), id: item.id, root: item.root, batch, reportId, from: source, to: join(item.root, CANDIDATE_DIR, basename(source)), size: item.size, sha256, reason: item.reason, basis: item.basis };
    } catch {
      return { reason: 'move-failed' };
    }
    const ids = { fileId: file.id, fromParent: file.parents[0], toParent: folder.id };
    await saveDriveIds(entry.moveId, ids, { dir });
    await writeMove(entry, DRIVE_STATES.planned, { dir, at: now });
    const result = await owners.changeParent({ id: ids.fileId, from: ids.fromParent, to: ids.toParent });
    // No answer: the record stays open, and Google is asked again before the next move.
    if (result === 'unknown') return { reason: 'drive-no-answer' };
    await writeMove(entry, result === 'moved' ? MOVE_STATES.done : MOVE_STATES.failed, { dir, at: now });
    return result === 'moved' ? { entry } : { reason: 'drive-refused' };
  }

  /** What the page needs to say about Google Drive, or null when no file there was chosen. */
  async function notice(skipped) {
    if (!used) return null;
    const count = (reason) => skipped.filter((row) => row.reason === reason).length;
    const drive = { ...driveNotice(await owners.permission()), waiting: count('drive-write-needed'), needsFolder: [...folders].filter(([, folder]) => folder.reason === 'drive-no-folder').map(([root]) => root) };
    if (drive.waiting) return { ...drive, status: 'drive-write-needed' };
    if (drive.needsFolder.length) return { ...drive, status: 'drive-folder-needed', message: `Google ドライブの、見たフォルダの中に「${CANDIDATE_DIR}」という名前のフォルダを作ってから、もう一度押してください。Google ドライブの中のフォルダは、Agent は作りません。` };
    return drive;
  }

  return { move, notice };
}

/**
 * True when a searched folder is in Google Drive: by its place or its mark, or
 * because a move there was made by Google's ids. The disk is not changed there.
 */
async function rootInDrive(root, rows, { dir, owners }) {
  if (await owners.inDrive(root)) return true;
  for (const row of rows) if (row.root === root && (await loadDriveIds(row.moveId, { dir }))) return true;
  return false;
}

/** Asks Google how the moves that got no answer ended. Moves no file. Needs the permission to write, like the move itself. */
async function settleDrive({ dir, owners }) {
  const open = (await readMoves({ dir })).filter((row) => row.state === DRIVE_STATES.planned || row.state === DRIVE_STATES.returning);
  if (!open.length || (await owners.permission()) !== DRIVE_PERMISSIONS.write) return;
  for (const row of open) {
    const ids = await loadDriveIds(row.moveId, { dir });
    if (!ids) continue;
    const file = await owners.lookId(ids.fileId);
    if (file.parents.includes(ids.toParent)) await writeMove(row, MOVE_STATES.done, { dir });
    else if (file.parents.includes(ids.fromParent)) await writeMove(row, row.state === DRIVE_STATES.planned ? MOVE_STATES.failed : MOVE_STATES.returned, { dir });
    else if (file.gone || file.parents.length) await writeMove(row, DRIVE_STATES.gone, { dir });
  }
}

/** Moves files in Google Drive back to the folder they came from, by the ids in the record. */
async function restoreInDrive({ root, batch, itemIds, dir, owners }) {
  await settleDrive({ dir, owners });
  const rows = ofBatch(await readMoves({ dir }), root, batch);
  if (!rows.length) throw new Error('BATCH_NOT_FOUND');
  const only = Array.isArray(itemIds) && itemIds.length ? new Set(itemIds) : null;
  const permission = await owners.permission();
  const homes = new Map();
  const restored = [];
  const skipped = [];

  /** Why this one cannot go back now, or null when it is back. */
  async function moveBack(row) {
    if (permission !== DRIVE_PERMISSIONS.write) return permission === DRIVE_PERMISSIONS.read ? 'drive-write-needed' : 'drive-not-confirmed';
    const ids = await loadDriveIds(row.moveId, { dir });
    if (!ids) return 'drive-not-confirmed';
    const file = await owners.lookId(ids.fileId);
    if (file.gone || (file.parents.length && !file.parents.includes(ids.toParent))) {
      await writeMove(row, DRIVE_STATES.gone, { dir });
      return 'not-in-candidates';
    }
    if (file.trashed) return 'not-in-candidates';
    if (file.owner === 'unknown' || !file.parents.length) return 'drive-not-confirmed';
    if (file.owner !== 'mine') return 'drive-shared';
    if (!homes.has(ids.fromParent)) homes.set(ids.fromParent, await owners.lookId(ids.fromParent));
    const home = homes.get(ids.fromParent);
    // Google would empty a folder in the trash, with the file in it.
    if (home.gone || home.trashed) return 'original-folder-gone';
    if (home.owner === 'unknown') return 'drive-not-confirmed';
    if (home.owner !== 'mine') return 'drive-shared';
    // Just after a move the folder on this Mac may still show the file itself in its old place.
    if ((await onDisk(row.from)) && (await owners.idOf(row.from)) !== ids.fileId) return 'original-place-taken';
    await writeMove(row, DRIVE_STATES.returning, { dir });
    const result = await owners.changeParent({ id: ids.fileId, from: ids.toParent, to: ids.fromParent });
    if (result === 'unknown') return 'drive-no-answer';
    await writeMove(row, result === 'moved' ? MOVE_STATES.returned : MOVE_STATES.done, { dir });
    return result === 'moved' ? null : 'drive-refused';
  }

  for (const row of rows.filter((entry) => IN_CANDIDATES.includes(entry.state) && (!only || only.has(entry.id)))) {
    const reason = await moveBack(row);
    if (reason) skipped.push({ id: row.id, rel: relative(root, row.from), reason });
    else restored.push({ id: row.id, to: row.from });
  }
  return restoreResult(restored, skipped, driveNotice(permission));
}

/** The list beside the moved files, or null when there is none that can be read: the record on this Mac is used then. */
async function readManifest(root, batch) {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(join(root, CANDIDATE_DIR, batch, 'moves.json'), 'utf8'));
  } catch {
    return null;
  }
  if (manifest?.schema !== MANIFEST_SCHEMA || !Array.isArray(manifest.entries) || typeof manifest.root !== 'string' || Number.isNaN(Date.parse(manifest.movedAt))) return null;
  return { ...manifest, entries: manifest.entries.filter((entry) => typeof entry?.from === 'string' && typeof entry.to === 'string') };
}

/**
 * The list as it is written beside the files. iCloud Drive is sent to that
 * company, so there the list holds only what a move back needs, not why a file
 * was let go (R-noah-letting-go-03). The record on this Mac holds the reasons.
 */
function besideFiles(root, manifest) {
  if (placeKind(root) !== PLACES.icloud) return manifest;
  const { farewell: _farewell, ...rest } = manifest;
  return { ...rest, entries: manifest.entries.map(({ reason: _reason, basis: _basis, ...entry }) => entry) };
}

function ofBatch(rows, root, batch) {
  return rows.filter((row) => row.root === root && row.batch === batch);
}

/**
 * What is in a batch now: the list, corrected by the record. The agent may
 * have stopped after a file moved and before the list was written.
 */
async function entriesNow(manifest, rows) {
  const recorded = new Map(rows.map((row) => [row.moveId, row]));
  const entries = [];
  for (const entry of manifest?.entries ?? []) {
    const row = recorded.get(entry.moveId);
    if (row?.state === MOVE_STATES.returned) continue;
    if (row?.state === MOVE_STATES.returning && !(await onDisk(row.to))) continue;
    entries.push(entry);
  }
  const listed = new Set(entries.map((entry) => entry.to));
  for (const { state, at: _at, ...entry } of rows) {
    if (state === MOVE_STATES.returned || state === MOVE_STATES.failed || listed.has(entry.to)) continue;
    if (await onDisk(entry.to)) entries.push(entry);
  }
  return entries;
}

function manifestFor({ manifest, root, batch, rows, entries }) {
  const movedAt = manifest?.movedAt ?? rows[0].at;
  return {
    schema: MANIFEST_SCHEMA,
    batch,
    movedAt,
    reportId: manifest?.reportId ?? rows[0].reportId ?? null,
    askToEmptyAfter: new Date(Date.parse(movedAt) + ASK_TO_EMPTY_AFTER_DAYS * 86_400_000).toISOString(),
    root,
    // The words of farewell (philosophy 8.7), fixed forms only.
    farewell: farewellLines(entries),
    entries,
  };
}

/** Writes the lists (moves.json) that differ from the record, and the note for the person. */
async function syncLists({ dir, roots, fs, owners }) {
  const batches = new Map();
  const settled = await settle({ dir });
  // Nothing is written in Google Drive: its list is the record on this Mac.
  const plain = new Set();
  for (const root of roots) if (!(await rootInDrive(root, settled, { dir, owners }))) plain.add(root);
  for (const row of settled) if (plain.has(row.root) && BATCH_PATTERN.test(row.batch ?? '')) batches.set(`${row.root}\0${row.batch}`, row);
  const rows = await readMoves({ dir });
  for (const { root, batch } of batches.values()) {
    const mine = ofBatch(rows, root, batch);
    try {
      const manifest = await readManifest(root, batch);
      const entries = await entriesNow(manifest, mine);
      if (!entries.length && !manifest) continue;
      const next = besideFiles(root, manifestFor({ manifest, root, batch, rows: mine, entries }));
      if (JSON.stringify(next.entries) === JSON.stringify(manifest?.entries)) continue;
      await replaceFile(join(root, CANDIDATE_DIR, batch, 'moves.json'), `${JSON.stringify(next, null, 2)}\n`, fs);
      const readme = join(root, CANDIDATE_DIR, 'はじめに読む.txt');
      if (!(await onDisk(readme))) await fs.writeFile(readme, README);
    } catch {
      // A pulled-out drive gets its list when it is back.
      continue;
    }
  }
}

/** Writes through a temporary name, so a stop half way never leaves half a list. */
async function replaceFile(path, text, fs) {
  const temp = `${path}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, text, { mode: 0o600 });
  await chmod(temp, 0o600).catch(() => {});
  await fs.rename(temp, path);
}

/** The folder as it is really named on the disk (the record holds real paths). */
async function realRoot(root) {
  return realpath(resolve(root)).catch(() => resolve(root));
}

function batchRow({ root, base, manifest, now }) {
  return {
    root: resolve(root),
    batch: manifest.batch,
    movedAt: manifest.movedAt,
    count: manifest.entries.length,
    items: manifest.entries.slice(0, 200).map((entry) => ({ id: entry.id, rel: relative(base, entry.from) })),
    askToEmpty: manifest.askToEmptyAfter <= now.toISOString(),
  };
}

/** The batches in Google Drive, from the record on this Mac. Google is not asked. */
function driveBatches({ root, real, rows, now }) {
  const names = new Set(rows.filter((row) => row.root === real && BATCH_PATTERN.test(row.batch ?? '')).map((row) => row.batch));
  return [...names]
    .map((batch) => ({ batch, entries: ofBatch(rows, real, batch).filter((row) => IN_CANDIDATES.includes(row.state)) }))
    .filter(({ entries }) => entries.length)
    // `drive`: these files lie together in one folder, so there is no folder of the batch to open.
    .map(({ batch, entries }) => ({ ...batchRow({ root, base: real, manifest: manifestFor({ root: real, batch, rows: entries, entries }), now }), drive: true }));
}

/** Lists the batches in each searched folder's candidate folder. Writes nothing. */
export async function listMoves({ roots, now = new Date(), dir = stateDirectory(), owners = driveOwners({ dir }) } = {}) {
  const batches = [];
  const rows = await readMoves({ dir });
  for (const root of roots ?? []) {
    const real = await realRoot(root);
    if (await rootInDrive(real, rows, { dir, owners })) {
      batches.push(...driveBatches({ root, real, rows, now }));
      continue;
    }
    let names = [];
    try {
      names = await readdir(join(real, CANDIDATE_DIR));
    } catch {
      continue;
    }
    for (const batch of names.filter((name) => BATCH_PATTERN.test(name)).sort()) {
      try {
        const mine = ofBatch(rows, real, batch);
        const found = await readManifest(real, batch);
        const entries = await entriesNow(found, mine);
        // A batch that was moved back in full is empty; it is not shown again.
        if (!entries.length) continue;
        const manifest = manifestFor({ manifest: found, root: real, batch, rows: mine, entries });
        batches.push(batchRow({ root, base: found?.root ?? real, manifest, now }));
      } catch {
        continue;
      }
    }
  }
  return { status: 'listed', writes: 'none', message: `移したまとまりは ${batches.length} 件です。`, batches };
}

/** Moves a batch (or some of it) back to where it was. Skips any place that is now taken. */
export async function restoreBatch({ root, batch, itemIds, dir = stateDirectory(), fs = { lstat, mkdir, rename, writeFile }, owners = driveOwners({ dir }) } = {}) {
  if (typeof batch !== 'string' || !BATCH_PATTERN.test(batch)) throw new Error('BATCH_INVALID');
  return withLock(async () => restoreOne({ root: await realRoot(root), batch, itemIds, dir, fs, owners }), { dir });
}

/** 「全部戻す」: every batch in these folders, newest first. One batch that cannot be read does not stop the rest. */
export async function restoreAll({ roots, dir = stateDirectory(), fs = { lstat, mkdir, rename, writeFile }, owners = driveOwners({ dir }) } = {}) {
  return withLock(async () => {
    const { batches } = await listMoves({ roots, dir, owners });
    const restored = [];
    const skipped = [];
    let drive = null;
    for (const { root, batch } of [...batches].reverse()) {
      const result = await restoreOne({ root: await realRoot(root), batch, dir, fs, owners }).catch(() => null);
      restored.push(...(result?.restored ?? []));
      drive = result?.drive ?? drive;
      skipped.push(...(result?.skipped ?? [{ id: batch, reason: 'move-failed' }]));
    }
    return restoreResult(restored, skipped, drive);
  }, { dir });
}

function restoreResult(restored, skipped, notice = null) {
  const waiting = skipped.filter((row) => row.reason === 'drive-write-needed').length;
  return {
    status: restored.length ? 'restored' : waiting ? 'drive-write-needed' : 'nothing-restored',
    writes: restored.length ? 'moved-files' : 'none',
    message: `${restored.length} 件を元の場所へ戻しました。${skipped.length ? `${skipped.length} 件は戻していません。` : ''}${waiting ? notice.message : ''}`,
    ...(notice ? { drive: { ...notice, waiting } } : {}),
    restored,
    skipped,
  };
}

async function restoreOne({ root, batch, itemIds, dir, fs, owners }) {
  if (await rootInDrive(root, await readMoves({ dir }), { dir, owners })) return restoreInDrive({ root, batch, itemIds, dir, owners });
  const candidateRoot = join(root, CANDIDATE_DIR);
  const rows = ofBatch(await settle({ dir }), root, batch);
  const manifest = await readManifest(root, batch);
  if (!manifest && !rows.length) throw new Error('BATCH_NOT_FOUND');
  const recorded = new Map(rows.map((row) => [row.moveId, row]));
  const entries = await entriesNow(manifest, rows);
  const only = Array.isArray(itemIds) && itemIds.length ? new Set(itemIds) : null;
  const restored = [];
  const skipped = [];
  const remaining = [];
  for (const entry of entries) {
    if (only && !only.has(entry.id)) {
      remaining.push(entry);
      continue;
    }
    // The manifest is only trusted for paths inside this folder and its candidate folder.
    if (!inside(root, entry.from) || !inside(candidateRoot, entry.to)) {
      skipped.push({ id: entry.id, reason: 'outside-root' });
      remaining.push(entry);
      continue;
    }
    const rel = relative(root, entry.from);
    if (!(await onDisk(entry.to))) {
      const gone = !(await onDisk(root));
      skipped.push({ id: entry.id, rel, reason: gone ? 'place-gone' : 'not-in-candidates' });
      if (gone) remaining.push(entry);
      continue;
    }
    if (await onDisk(entry.from)) {
      skipped.push({ id: entry.id, rel, reason: 'original-place-taken' });
      remaining.push(entry);
      continue;
    }
    // A list from another Mac has no line in the record here; the move back writes its own.
    const row = recorded.get(entry.moveId) ?? { ...entry, moveId: entry.moveId ?? randomUUID(), root, batch };
    if (!(await staysInside(root, entry.from)) || !(await staysInside(root, entry.to))) {
      skipped.push({ id: entry.id, rel, reason: 'outside-root' });
      remaining.push(entry);
      continue;
    }
    try {
      await fs.mkdir(dirname(entry.from), { recursive: true });
      await writeMove(row, MOVE_STATES.returning, { dir });
      await renameFree(root, entry.to, entry.from, fs);
    } catch (error) {
      const gone = !(await onDisk(root));
      if (!gone) await writeMove(row, MOVE_STATES.done, { dir });
      skipped.push({ id: entry.id, rel, reason: error?.code === 'PLACE_TAKEN' ? 'original-place-taken' : error?.code === 'EXDEV' ? 'other-disk' : gone ? 'place-gone' : error?.code === 'OUTSIDE_ROOT' ? 'outside-root' : 'move-failed' });
      remaining.push(entry);
      continue;
    }
    await writeMove(row, MOVE_STATES.returned, { dir });
    restored.push({ id: entry.id, to: entry.from });
  }
  // The record already holds every move back; a list that cannot be written now is corrected from it later.
  const next = besideFiles(root, { ...(manifest ?? manifestFor({ root, batch, rows, entries })), entries: remaining });
  await replaceFile(join(candidateRoot, batch, 'moves.json'), `${JSON.stringify(next, null, 2)}\n`, fs).catch(() => {});
  return restoreResult(restored, skipped);
}
