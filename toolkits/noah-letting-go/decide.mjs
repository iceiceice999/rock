/**
 * The person decides (codex/tasks/277 E). The person's decision is stronger
 * than the model's, except that the agent never moves a 守る item.
 *
 * - decide: keep / let go / later, one item at a time. The report is saved
 *   again under a new number, and keep / let go are remembered as examples
 *   for the next look (decisions.jsonl, newest 12).
 * - preview: a small picture of the first page (360 px, at most 60,000 bytes).
 * - reveal: shows the file (or a moved batch) in Finder. Only paths that
 *   are in a saved report or a moves.json are accepted.
 */
import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { CANDIDATE_DIR, CATEGORIES, cutText, reasonFor } from './record.mjs';
import { loadReport, publicItem, saveReport } from './judge.mjs';
import { pageImage } from './extract.mjs';
import { BATCH_PATTERN } from './move.mjs';
import { sha256File } from './scan.mjs';
import { appendDecision, ensureState, stateDirectory, tmpDirectory } from './state.mjs';

const run = promisify(execFile);
export const DECISIONS = Object.freeze(['keep', 'let-go', 'later']);
/** A kept file up to this size is known again under another name, by its fingerprint. */
const KEEP_HASH_BYTES = 512 * 1024 ** 2;
export const PREVIEW_MAX_BYTES = 60_000;
export const PROTECTED_MESSAGE = '法律・身分・健康などの物は、Agent は移しません。動かす時は、Finder でご自分で動かしてください。';

/** @returns the tool result: { status: 'decided', reportId, item, summary } or a refusal. */
export async function decide({ reportId, itemId, decision, note, dir = stateDirectory(), now = new Date() } = {}) {
  if (!DECISIONS.includes(decision)) return { status: 'decision-invalid', writes: 'none', message: '答えは「残す」「手放す」「まだ決めない」のどれかです。' };
  const report = await loadReport(reportId, { dir });
  const index = report.items.findIndex((item) => item.id === itemId);
  if (index < 0) return { status: 'not-in-report', writes: 'none', message: 'その物は、この判定に入っていません。' };
  const item = report.items[index];
  if (item.category === CATEGORIES.protect) {
    if (decision === 'let-go') return { status: 'protected', writes: 'none', message: PROTECTED_MESSAGE };
    return { status: 'unchanged', writes: 'none', message: '守る物は、そのまま守ります。', reportId };
  }
  const written = cutText(typeof note === 'string' ? note : '', 80);
  const next =
    decision === 'keep'
      ? { ...item, category: CATEGORIES.keep, basis: 'person-keep', question: '', later: false }
      : decision === 'let-go'
        ? { ...item, category: CATEGORIES.letGo, basis: 'person-let-go', question: '', later: false }
        : { ...item, category: CATEGORIES.unsure, later: true };
  if (written) next.note = written;
  next.reason = reasonFor(next);
  const items = report.items.map((entry, position) => (position === index ? next : entry));
  const saved = await saveReport({ ...report, items, decidedAt: now.toISOString() }, { dir });
  if (decision !== 'later') await appendDecision({ at: now.toISOString(), what: item.what || '', name: item.name, decision, note: written, id: item.id, size: item.size, sha256: decision === 'keep' && !item.cloudOnly && item.size <= KEEP_HASH_BYTES ? await sha256File(item.path).catch(() => null) : null }, { dir });
  const words = { keep: '残す', 'let-go': '手放す', later: 'まだ決めない' }[decision];
  return { status: 'decided', writes: 'report', message: `「${item.what || item.name}」を「${words}」にしました。`, reportId: saved.reportId, item: publicItem(next), summary: saved.summary };
}

/** A small picture for the list (277 E-3). Larger than 60,000 bytes -> no picture. */
export async function preview({ reportId, itemId, dir = stateDirectory(), platform = process.platform, exec, maxBytes = PREVIEW_MAX_BYTES } = {}) {
  const report = await loadReport(reportId, { dir });
  const item = report.items.find((entry) => entry.id === itemId);
  if (!item || item.cloudOnly) return { status: 'no-preview', writes: 'none' };
  await ensureState(dir, 'tmp');
  const picture = await pageImage(item.path, item.name, { platform, tmpDir: tmpDirectory(dir), size: 360, quality: 60, maxDirectBytes: maxBytes, ...(exec ? { exec } : {}) });
  if (!picture || picture.bytes > maxBytes) return { status: 'no-preview', writes: 'none' };
  return { status: 'ok', writes: 'none', mime: picture.mime, dataBase64: picture.jpegBase64 };
}

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Shows a file of a saved report in Finder (selected), or a moved batch's
 * folder. macOS: `open -R <file>` / `open <folder>`. Elsewhere: `xdg-open <folder>`.
 */
export async function reveal({ reportId, itemId, folder, batch, dir = stateDirectory(), platform = process.platform, exec = run } = {}) {
  let target;
  let select = false;
  if (reportId) {
    const report = await loadReport(reportId, { dir });
    const item = report.items.find((entry) => entry.id === itemId);
    if (!item) return { status: 'not-in-report', writes: 'none', message: 'その物は、この判定に入っていません。' };
    if (!(await exists(item.path))) return { status: 'missing', writes: 'none', message: '元の場所にありません。移した物は「移した物」から開いてください。' };
    target = item.path;
    select = true;
  } else if (typeof folder === 'string' && typeof batch === 'string' && BATCH_PATTERN.test(batch)) {
    const candidate = join(resolve(folder), CANDIDATE_DIR, batch);
    if (!(await exists(join(candidate, 'moves.json')))) return { status: 'not-a-batch', writes: 'none', message: 'その移したまとまりは見つかりません。' };
    target = candidate;
  } else {
    return { status: 'target-missing', writes: 'none', message: '開く物が選ばれていません。' };
  }
  try {
    if (platform === 'darwin') await exec('/usr/bin/open', select ? ['-R', target] : [target], { timeout: 10_000 });
    else await exec('xdg-open', [select ? dirname(target) : target], { timeout: 10_000 });
  } catch {
    return { status: 'failed', writes: 'none', message: 'この PC でファイルの画面を開けませんでした。' };
  }
  return { status: 'opened', writes: 'none', message: platform === 'darwin' ? 'Finder で開きました。' : 'ファイルの画面で開きました。' };
}
