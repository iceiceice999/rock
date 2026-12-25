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
  const perRoot = new Map();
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
    // A shared file, or one Google did not confirm as the person's own, stays: moving it changes what others see.
    if (isGoogleDrivePath(source)) {
      const owner = await owners.ownerOf(source);
      if (owner !== 'mine') {
        skipped.push({ id, rel: item.rel, reason: owner === 'unknown' ? 'drive-not-confirmed' : 'drive-shared' });
        continue;
      }
    }
    const batchDir = join(candidateRoot, batch);
    let entry = null;
    try {
      const target = await freePath(join(batchDir, item.rel));
      // Reading a file that is only in the cloud would download it, so it has no fingerprint.
      const sha256 = item.cloudOnly ? null : await sha256File(source);
      await fs.mkdir(dirname(target), { recursive: true });
      entry = { moveId: randomUUID(), id, root: item.root, batch, from: source, to: target, size: item.size, sha256, reason: item.reason, basis: item.basis };
      await writeMove(entry, MOVE_STATES.planned, { dir, at: now });
      await fs.rename(source, target);
    } catch (error) {
      const gone = !(await onDisk(item.root));
      if (entry && !gone) await writeMove(entry, MOVE_STATES.failed, { dir, at: now });
      skipped.push({ id, rel: item.rel, reason: error?.code === 'EXDEV' ? 'other-disk' : gone ? 'place-gone' : 'move-failed' });
      continue;
    }
    await writeMove(entry, MOVE_STATES.done, { dir, at: now });
    moved.push(entry);
    const list = perRoot.get(item.root) ?? [];
    list.push(entry);
    perRoot.set(item.root, list);
  }
  // The record on this Mac already holds every move; a pulled-out drive gets its list when it is back.
  for (const [root, entries] of perRoot) await writeManifest({ root, batch, entries, now, reportId, fs }).catch(() => {});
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

/** The list beside the moved files (moves.json) and the note for the person. */
async function writeManifest({ root, batch, entries: added, now, reportId, fs }) {
  const candidateRoot = join(root, CANDIDATE_DIR);
  // Two moves in the same second share a folder; the earlier entries stay in the list.
  const before = await readFile(join(candidateRoot, batch, 'moves.json'), 'utf8').then((text) => JSON.parse(text).entries ?? [], () => []);
  const names = new Set(added.map((entry) => entry.to));
  const entries = [...before.filter((entry) => !names.has(entry.to)), ...added];
  const manifest = {
    schema: MANIFEST_SCHEMA,
    batch,
    movedAt: now.toISOString(),
    reportId,
    askToEmptyAfter: new Date(now.getTime() + ASK_TO_EMPTY_AFTER_DAYS * 86_400_000).toISOString(),
    root,
    // The words of farewell (philosophy 8.7), fixed forms only.
    farewell: farewellLines(entries),
    entries,
  };
  await replaceFile(join(candidateRoot, batch, 'moves.json'), `${JSON.stringify(manifest, null, 2)}\n`, fs);
  const readme = join(candidateRoot, 'はじめに読む.txt');
  if (!(await onDisk(readme))) await fs.writeFile(readme, README);
}

/** Writes through a temporary name, so a stop half way never leaves half a list. */
async function replaceFile(path, text, fs) {
  const temp = `${path}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, text, { mode: 0o600 });
  await chmod(temp, 0o600).catch(() => {});
  await fs.rename(temp, path);
}

/**
 * Puts moves the record knows but a list does not (the agent stopped before
 * it wrote the list) back into moves.json.
 */
async function repairLists({ dir, roots, fs = { writeFile, rename } }) {
  const wanted = new Set(roots);
  const batches = new Map();
  for (const row of await settle({ dir })) {
    if (row.state !== MOVE_STATES.done || !wanted.has(row.root) || !BATCH_PATTERN.test(row.batch ?? '')) continue;
    const key = `${row.root}\0${row.batch}`;
    batches.set(key, [...(batches.get(key) ?? []), row]);
  }
  for (const rows of batches.values()) {
    const { root, batch } = rows[0];
    let manifest = null;
    try {
      manifest = JSON.parse(await readFile(join(root, CANDIDATE_DIR, batch, 'moves.json'), 'utf8'));
    } catch {
      manifest = null;
    }
    const known = new Set((manifest?.entries ?? []).map((entry) => entry.to));
    const missing = [];
    for (const row of rows) if (!known.has(row.to) && (await onDisk(row.to))) missing.push(row);
    if (!missing.length) continue;
    const entries = missing.map(({ state: _state, at: _at, ...entry }) => entry);
    await writeManifest({ root, batch, entries, now: new Date(manifest?.movedAt ?? rows[0].at), reportId: manifest?.reportId ?? null, fs }).catch(() => {});
  }
}

/** The folder as it is really named on the disk (the record holds real paths). */
async function realRoot(root) {
  return realpath(resolve(root)).catch(() => resolve(root));
}

/** Lists the batches in each searched folder's candidate folder. */
export async function listMoves({ roots, now = new Date(), dir = stateDirectory() } = {}) {
  const batches = [];
  // While another runner moves files its record is not finished, so the lists are read as they are.
  await withLock(async () => repairLists({ dir, roots: await Promise.all((roots ?? []).map(realRoot)) }), { dir, waitMs: 0 });
  for (const root of roots ?? []) {
    const candidateRoot = join(resolve(root), CANDIDATE_DIR);
    let names = [];
    try {
      names = await readdir(candidateRoot);
    } catch {
      continue;
    }
    for (const name of names.sort()) {
      try {
        const manifest = JSON.parse(await readFile(join(candidateRoot, name, 'moves.json'), 'utf8'));
        // A batch that was moved back in full is empty; it is not shown again.
        if (manifest.schema !== MANIFEST_SCHEMA || !manifest.entries.length) continue;
        batches.push({
          root: resolve(root),
          batch: manifest.batch,
          movedAt: manifest.movedAt,
          count: manifest.entries.length,
          items: manifest.entries.slice(0, 200).map((entry) => ({ id: entry.id, rel: relative(manifest.root ?? resolve(root), entry.from) })),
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
  return withLock(async () => {
    const real = await realRoot(root);
    await repairLists({ dir, roots: [real] });
    return restoreOne({ root: real, batch, itemIds, dir, fs });
  }, { dir });
}

/** 「全部戻す」: every batch in these folders, newest first. One batch that cannot be read does not stop the rest. */
export async function restoreAll({ roots, dir = stateDirectory(), fs = { lstat, mkdir, rename, writeFile } } = {}) {
  const { batches } = await listMoves({ roots, dir });
  return withLock(async () => {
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
  const candidateRoot = join(resolve(root), CANDIDATE_DIR);
  const manifestPath = join(candidateRoot, batch, 'moves.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.schema !== MANIFEST_SCHEMA) throw new Error('MANIFEST_INVALID');
  const recorded = new Map((await readMoves({ dir })).map((row) => [row.moveId, row]));
  const only = Array.isArray(itemIds) && itemIds.length ? new Set(itemIds) : null;
  const restored = [];
  const skipped = [];
  const remaining = [];
  for (const entry of manifest.entries) {
    if (only && !only.has(entry.id)) {
      remaining.push(entry);
      continue;
    }
    // The manifest is only trusted for paths inside this folder and its candidate folder.
    if (!inside(resolve(root), entry.from) || !inside(candidateRoot, entry.to)) {
      skipped.push({ id: entry.id, reason: 'outside-root' });
      remaining.push(entry);
      continue;
    }
    if (!(await onDisk(entry.to))) {
      skipped.push({ id: entry.id, reason: 'not-in-candidates' });
      continue;
    }
    if (await onDisk(entry.from)) {
      skipped.push({ id: entry.id, rel: relative(resolve(root), entry.from), reason: 'original-place-taken' });
      remaining.push(entry);
      continue;
    }
    const row = recorded.get(entry.moveId);
    try {
      await fs.mkdir(dirname(entry.from), { recursive: true });
      if (row) await writeMove(row, MOVE_STATES.returning, { dir });
      await fs.rename(entry.to, entry.from);
    } catch {
      if (row && (await onDisk(entry.to))) await writeMove(row, MOVE_STATES.done, { dir });
      skipped.push({ id: entry.id, reason: 'move-failed' });
      remaining.push(entry);
      continue;
    }
    if (row) await writeMove(row, MOVE_STATES.returned, { dir });
    restored.push({ id: entry.id, to: entry.from });
  }
  await replaceFile(manifestPath, `${JSON.stringify({ ...manifest, entries: remaining }, null, 2)}\n`, fs);
  return restoreResult(restored, skipped);
}
