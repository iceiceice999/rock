/**
 * Moves files the person approved into "_手放す候補" inside the folder that
 * was searched, and moves them back on request. Never deletes a file. Never
 * overwrites a file. Never copies across disks (a copy then delete is a
 * delete), so a file on another disk is left where it is.
 *
 * Every move is written to the record on this Mac before it happens
 * (journal.mjs), so a stop half way loses nothing.
 */
import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  ASK_TO_EMPTY_AFTER_DAYS,
  BULK_MOVE_THRESHOLD,
  CANDIDATE_DIR,
  CATEGORIES,
  MANIFEST_SCHEMA,
  bulkConfirmation,
  farewellLines,
} from './record.mjs';
import { loadReport, stateDirectory } from './judge.mjs';
import { driveOwners, isGoogleDrivePath } from './drive.mjs';
import { PLACES, placeKind } from './places.mjs';
import { MOVE_STATES, onDisk, readMoves, settle, writeMove } from './journal.mjs';
import { withLock } from './lock.mjs';
import { sha256File } from './scan.mjs';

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
  const byId = new Map(report.items.map((item) => [item.id, item]));
  const batch = batchName(now);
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
    const batchDir = join(candidateRoot, batch);
    // Before the file is read or a folder is made; renameFree looks once more.
    if (!(await staysInside(item.root, source)) || !(await staysInside(item.root, join(batchDir, item.rel)))) {
      skipped.push({ id, rel: item.rel, reason: 'outside-root' });
      continue;
    }
    // A shared file, or one Google did not confirm as the person's own, stays: moving it changes what others see.
    if (isGoogleDrivePath(source)) {
      const owner = await owners.ownerOf(source);
      if (owner !== 'mine') {
        skipped.push({ id, rel: item.rel, reason: owner === 'unknown' ? 'drive-not-confirmed' : 'drive-shared' });
        continue;
      }
    }
    let entry = null;
    try {
      const target = await freePath(join(batchDir, item.rel));
      // Reading a file that is only in the cloud would download it, so it has no fingerprint.
      const sha256 = item.cloudOnly ? null : await sha256File(source);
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
  await syncLists({ dir, roots: new Set(report.items.map((item) => item.root)), fs });
  return {
    status: moved.length ? 'moved' : 'nothing-moved',
    writes: moved.length ? 'moved-files' : 'none',
    message: `${moved.length} 件を「${CANDIDATE_DIR}」へ移しました。消してはいません。${skipped.length ? `${skipped.length} 件は移していません。` : ''}`,
    batch,
    farewell: farewellLines(moved),
    moved: moved.map(({ id, from, to, basis }) => ({ id, from, to, basis })),
    skipped,
  };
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
 * The list as it is written beside the files. A cloud folder is sent to that
 * company, so there the list holds only what a move back needs, not why a file
 * was let go (R-noah-letting-go-03). The record on this Mac holds the reasons.
 */
function besideFiles(root, manifest) {
  if (![PLACES.googleDrive, PLACES.icloud].includes(placeKind(root))) return manifest;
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
async function syncLists({ dir, roots, fs }) {
  const batches = new Map();
  for (const row of await settle({ dir })) if (roots.has(row.root) && BATCH_PATTERN.test(row.batch ?? '')) batches.set(`${row.root}\0${row.batch}`, row);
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

/** Lists the batches in each searched folder's candidate folder. Writes nothing. */
export async function listMoves({ roots, now = new Date(), dir = stateDirectory() } = {}) {
  const batches = [];
  const rows = await readMoves({ dir });
  for (const root of roots ?? []) {
    const real = await realRoot(root);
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
        batches.push({
          root: resolve(root),
          batch,
          movedAt: manifest.movedAt,
          count: entries.length,
          items: entries.slice(0, 200).map((entry) => ({ id: entry.id, rel: relative(found?.root ?? real, entry.from) })),
          askToEmpty: manifest.askToEmptyAfter <= now.toISOString(),
        });
      } catch {
        continue;
      }
    }
  }
  return { status: 'listed', writes: 'none', message: `移したまとまりは ${batches.length} 件です。`, batches };
}

/** Moves a batch (or some of it) back to where it was. Skips any place that is now taken. */
export async function restoreBatch({ root, batch, itemIds, dir = stateDirectory(), fs = { lstat, mkdir, rename, writeFile } } = {}) {
  if (typeof batch !== 'string' || !BATCH_PATTERN.test(batch)) throw new Error('BATCH_INVALID');
  return withLock(async () => restoreOne({ root: await realRoot(root), batch, itemIds, dir, fs }), { dir });
}

/** 「全部戻す」: every batch in these folders, newest first. One batch that cannot be read does not stop the rest. */
export async function restoreAll({ roots, dir = stateDirectory(), fs = { lstat, mkdir, rename, writeFile } } = {}) {
  return withLock(async () => {
    const { batches } = await listMoves({ roots, dir });
    const restored = [];
    const skipped = [];
    for (const { root, batch } of [...batches].reverse()) {
      const result = await restoreOne({ root: await realRoot(root), batch, dir, fs }).catch(() => null);
      restored.push(...(result?.restored ?? []));
      skipped.push(...(result?.skipped ?? [{ id: batch, reason: 'move-failed' }]));
    }
    return restoreResult(restored, skipped);
  }, { dir });
}

function restoreResult(restored, skipped) {
  return {
    status: restored.length ? 'restored' : 'nothing-restored',
    writes: restored.length ? 'moved-files' : 'none',
    message: `${restored.length} 件を元の場所へ戻しました。${skipped.length ? `${skipped.length} 件は戻していません。` : ''}`,
    restored,
    skipped,
  };
}

async function restoreOne({ root, batch, itemIds, dir, fs }) {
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
