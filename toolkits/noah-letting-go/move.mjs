/**
 * Moves files the person approved into "_手放す候補" inside the folder that
 * was searched, and moves them back on request. Never deletes a file. Never
 * overwrites a file. Never copies across disks (a copy then delete is a
 * delete), so a file on another disk is left where it is.
 */
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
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

const README = `このフォルダには、Noah の「手放す物を見分ける」Agent が、あなたの承認の後に移したファイルが入っています。
Agent は何も消していません。消すかどうかは、あなたが決めます。
元に戻す時は、Noah の詳細の「元に戻す」を押すか、各日付のフォルダの moves.json に書かれた元の場所へ戻してください。
`;

function inside(parent, child) {
  const rel = relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !rel.startsWith(sep) && !rel.split(sep).includes('..');
}

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/** A free name: "name (2).pdf", "name (3).pdf"... */
async function freePath(path) {
  if (!(await exists(path))) return path;
  const dot = path.lastIndexOf('.');
  const slash = path.lastIndexOf('/');
  const [stem, ext] = dot > slash + 1 ? [path.slice(0, dot), path.slice(dot)] : [path, ''];
  for (let n = 2; n < 1000; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!(await exists(candidate))) return candidate;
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
export async function moveToCandidates({ reportId, itemIds, confirmation, dir = stateDirectory(), now = new Date(), fs = { lstat, mkdir, rename, writeFile } } = {}) {
  const report = await loadReport(reportId, { dir });
  const wanted = [...new Set(Array.isArray(itemIds) ? itemIds : [])];
  if (!wanted.length) return { status: 'nothing-chosen', writes: 'none', message: '移す物が選ばれていません。', moved: [], skipped: [] };
  if (wanted.length > BULK_MOVE_THRESHOLD && confirmation !== bulkConfirmation(wanted.length))
    return { status: 'needs-confirmation', writes: 'none', message: `${wanted.length} 件を一度に移すには「${bulkConfirmation(wanted.length)}」と書いてください。`, moved: [], skipped: [] };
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
      skipped.push({ id, rel: item.rel, reason: 'missing' });
      continue;
    }
    if (!stats.isFile() || stats.size !== item.size || stats.mtimeMs !== item.mtimeMs) {
      skipped.push({ id, rel: item.rel, reason: 'changed-since-report' });
      continue;
    }
    const batchDir = join(candidateRoot, batch);
    const target = await freePath(join(batchDir, item.rel));
    await fs.mkdir(dirname(target), { recursive: true });
    try {
      await fs.rename(source, target);
    } catch (error) {
      skipped.push({ id, rel: item.rel, reason: error?.code === 'EXDEV' ? 'other-disk' : 'move-failed' });
      continue;
    }
    const entry = { id, from: source, to: target, size: item.size, reason: item.reason, basis: item.basis };
    moved.push(entry);
    const list = perRoot.get(item.root) ?? [];
    list.push(entry);
    perRoot.set(item.root, list);
  }
  for (const [root, entries] of perRoot) {
    const candidateRoot = join(root, CANDIDATE_DIR);
    const manifestPath = join(candidateRoot, batch, 'moves.json');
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
    await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
    const readme = join(candidateRoot, 'はじめに読む.txt');
    if (!(await exists(readme))) await fs.writeFile(readme, README);
  }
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

/** Lists the batches in each searched folder's candidate folder. */
export async function listMoves({ roots, now = new Date() } = {}) {
  const batches = [];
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
export async function restoreBatch({ root, batch, itemIds, fs = { lstat, mkdir, rename, writeFile } } = {}) {
  if (typeof batch !== 'string' || !BATCH_PATTERN.test(batch)) throw new Error('BATCH_INVALID');
  const candidateRoot = join(resolve(root), CANDIDATE_DIR);
  const manifestPath = join(candidateRoot, batch, 'moves.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.schema !== MANIFEST_SCHEMA) throw new Error('MANIFEST_INVALID');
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
    if (!(await exists(entry.to))) {
      skipped.push({ id: entry.id, reason: 'not-in-candidates' });
      continue;
    }
    if (await exists(entry.from)) {
      skipped.push({ id: entry.id, reason: 'original-place-taken' });
      remaining.push(entry);
      continue;
    }
    await fs.mkdir(dirname(entry.from), { recursive: true });
    await fs.rename(entry.to, entry.from);
    restored.push({ id: entry.id, to: entry.from });
  }
  const temp = `${manifestPath}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify({ ...manifest, entries: remaining }, null, 2)}\n`, { mode: 0o600 });
  await fs.rename(temp, manifestPath);
  return {
    status: restored.length ? 'restored' : 'nothing-restored',
    writes: restored.length ? 'moved-files' : 'none',
    message: `${restored.length} 件を元の場所へ戻しました。${skipped.length ? `${skipped.length} 件は戻していません。` : ''}`,
    restored,
    skipped,
  };
}
