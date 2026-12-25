/**
 * One look over the chosen folders (codex/tasks/277 C・D):
 * walk -> copies -> the fixed-rule files first -> the rest, most likely to
 * be let go first, one by one (facts -> content or picture -> fixed rules ->
 * model -> split) -> a second look at the 迷う ones. Reads only.
 *
 * Each decided item is handed to `onItem` at once, so the page can show the
 * first results within a minute. `shouldStop` ends the look early; the
 * report then holds only what was looked at. The report is saved on this
 * machine (owner-only) so a later move can be checked against exactly what
 * the person saw.
 */
import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import {
  AGENT_VERSION,
  CATEGORIES,
  JUDGE_VERSION,
  PROFILE_SCHEMA,
  REPORT_ID_PATTERN,
  REPORT_SCHEMA,
  allDatesPast,
  checkedEvidence,
  classify,
  datesIn,
  earlyScore,
  extensionOf,
  guardFor,
  hasOrderWords,
  hexToLetters,
  isReobtainableType,
  normaliseProfile,
  notTakenWordsIn,
  protectWordsIn,
  questionFor,
  reasonFor,
  summarise,
  verdictOf,
} from './record.mjs';
import { DEFAULT_LIMITS, findDuplicates, sha256File, spotlightFacts, walkRoots } from './scan.mjs';
import { driveOwners } from './drive.mjs';
import { PLACES } from './places.mjs';
import { MAIL_UNREAD, clearOldWork, contentKind, pageImage, readExcerpt } from './extract.mjs';
import { EXCERPT_FIRST, EXCERPT_REVIEW, askQuestions } from './model.mjs';
import {
  ensureState,
  keptFiles,
  loadProfile,
  loadRound,
  localDate,
  profileFingerprint,
  recentDecisions,
  roundKey,
  saveRound,
  saveProfile,
  stateDirectory,
  tmpDirectory,
  writePrivate,
} from './state.mjs';

export { loadProfile, localDate, saveProfile, stateDirectory };

/** A picture goes with the question when the model can see and the words are few (369 C). */
export const FEW_WORDS = 200;
const SECOND_LOOK_BASES = new Set(['undecided', 'duplicate', 'unread', 'conflict-keep-vs-discard', 'conflict-discard-vs-keep']);
const DISPLAY_ORDER = [CATEGORIES.letGo, CATEGORIES.unsure, CATEGORIES.keep, CATEGORIES.protect, CATEGORIES.unjudged];
/**
 * True when the content was not read and a picture shown to the model does not
 * change that: a photo, a screenshot, a PDF (R-noah-letting-go-09), and a mail
 * with an attached file that was not read (R-noah-letting-go-02).
 */
const staysUnread = (excerpt) => !excerpt.readable && (['image', 'pdf'].includes(excerpt.kind) || excerpt.method === MAIL_UNREAD);
/** One reply of the connector is cut at 1,000,000 bytes; a page of items stays well below. */
export const PAGE_ITEMS = 100;
export const PAGE_BYTES = 400_000;

function itemId(file) {
  return hexToLetters(createHash('sha256').update(file.path).digest('hex').slice(0, 16));
}

/** Tells whether a file is one the person kept (keptFiles): by its place, or as the same file under another name or in another folder. */
export function keptBy(kept) {
  const ids = new Set(kept.map((row) => row.id));
  return {
    has: (id) => ids.has(id),
    async hasTwin(file) {
      const twins = kept.filter((row) => row.sha256 && row.size === file.size);
      if (!twins.length || file.cloudOnly) return false;
      const sha256 = file.sha256 ?? (await sha256File(file.path).catch(() => null));
      return twins.some((row) => row.sha256 === sha256);
    },
  };
}

/** Fingerprint of what the person saw; a move is refused if a file changed since. */
export function reportFingerprint(items) {
  const hash = createHash('sha256');
  for (const item of items) hash.update(`${item.id}\0${item.path}\0${item.size}\0${item.mtimeMs}\0${item.category}\n`);
  return hexToLetters(hash.digest('hex').slice(0, 24));
}

/** The fixed-rule signals of one file (no model). */
export function signalsFor(file, excerpt, today, duplicateOf = null) {
  const searchable = `${file.rel}\n${excerpt.text}`;
  const dates = datesIn(excerpt.text);
  return {
    // The reader looked through the whole text; `excerpt.text` is only its first part.
    protectWords: [...new Set([...protectWordsIn(searchable), ...(excerpt.protectWords ?? [])])],
    notTakenWords: notTakenWordsIn(searchable),
    dates,
    datesAllPast: allDatesPast(dates, today),
    duplicateOf,
    reobtainableType: isReobtainableType(file.name),
    orders: hasOrderWords(searchable),
  };
}

/** One report item from a file and the model's answer (or none). The fixed table decides. */
export function makeItem(subject, { answer = null, needsModel = false, client = null, malformed = false } = {}) {
  const { excerpt, signals, facts = {} } = subject;
  const answers = answer?.answers ?? null;
  const withImage = Boolean(answer?.withImage);
  // A picture the model looked at counts as reading the content.
  const readable = excerpt.readable || withImage;
  // An order can also be written inside a picture; then only the model's quote shows it.
  const orders = signals.orders || hasOrderWords(answers?.evidence);
  const split = subject.kept
    ? { category: CATEGORIES.keep, basis: 'person-keep' }
    : classify({ protectWords: signals.protectWords, guard: subject.guard, duplicateOf: signals.duplicateOf, answers, readable, reobtainableType: signals.reobtainableType, orders, malformed: malformed || answers?.incomplete === true, noWords: !excerpt.text.trim(), openedUnknown: subject.openedUnknown === true });
  const basis = needsModel && client && !answers && split.category === CATEGORIES.unjudged ? 'model-failed' : split.basis;
  const item = {
    id: itemId(subject),
    path: subject.path,
    root: subject.root,
    ...(subject.place ? { place: subject.place } : {}),
    rel: subject.rel,
    name: subject.name,
    size: subject.size,
    mtimeMs: subject.mtimeMs,
    modifiedAt: subject.modifiedAt,
    lastOpenedAt: facts.lastOpenedAt ?? null,
    downloadedFrom: facts.downloadedFrom ?? [],
    cloudOnly: subject.cloudOnly,
    ...(subject.owner ? { owner: subject.owner } : {}),
    read: { kind: excerpt.kind, method: excerpt.method, readable },
    signals,
    answers,
    what: answers?.what ?? '',
    // A quote that is not really in the file is never shown (369 C).
    evidence: answers ? checkedEvidence(answers.evidence, subject.rel, excerpt.text) : '',
    withImage,
    model: answer?.model ?? null,
    category: split.category,
    basis,
  };
  item.reason = reasonFor(item);
  item.question = item.category === CATEGORIES.unsure ? questionFor(item) : '';
  return item;
}

/** Remembered answers (277 D-4): one owner-only file per key, under ~/.noah-letting-go/cache. */
export function cacheKey(file, { tag, profile }) {
  return createHash('sha256')
    .update([file.path, file.size, file.mtimeMs, JUDGE_VERSION, tag, profileFingerprint(profile)].join('|'))
    .digest('hex');
}

async function readCache(dir, key) {
  try {
    const value = JSON.parse(await readFile(join(dir, 'cache', `${key}.json`), 'utf8'));
    return value?.answer?.answers ? value : null;
  } catch {
    return null;
  }
}

async function writeCache(dir, key, value) {
  await ensureState(dir, 'cache');
  await writePrivate(join(dir, 'cache', `${key}.json`), value);
}

/**
 * @param {object} input
 * @param {string[]} input.roots  folders the person chose
 * @param {object|null} [input.client]  model client from model.mjs, or null for rules only
 * @param {object} [input.profile]  the 「今のわたし」 card; read from the state folder when absent
 * @param {object[]} [input.decisions]  the person's earlier decisions; read from the state folder when absent
 * @param {(item: object) => void} [input.onItem]  called when an item is decided, and again when the second look changes it
 * @param {boolean} [input.downloadCloud]  the person chose to read files that are only in the cloud (reading downloads them)
 * @param {() => boolean} [input.shouldStop]  true ends the look; the report holds what was looked at
 */
export async function lookOver({
  roots,
  client = null,
  profile,
  dir = stateDirectory(),
  decisions,
  limits = DEFAULT_LIMITS,
  now = new Date(),
  platform = process.platform,
  deps = {},
  onProgress,
  onItem,
  shouldStop = () => false,
  onWalk,
  remember = true,
  downloadCloud = false,
} = {}) {
  if (!Array.isArray(roots) || !roots.length) throw new Error('ROOTS_MISSING');
  const card = normaliseProfile(profile ?? (await loadProfile({ dir })));
  const examples = decisions ?? (await recentDecisions({ dir }));
  const today = localDate(now);
  const tmpDir = tmpDirectory(dir);
  await clearOldWork(tmpDir);
  if (client?.vision) await ensureState(dir, 'tmp');
  // A cloud-only file that was not opened is marked apart, so it is looked at when the person chooses to download.
  const unopenedKey = (file) => `${roundKey(file)}:cloud`;
  // The older stand-in of iCloud Drive (scan.mjs) holds nothing to read, so it stays unread also then.
  const staysInCloud = (file) => file.cloudOnly && (!downloadCloud || file.standIn === true);
  const seenKey = (file) => (staysInCloud(file) ? unopenedKey(file) : roundKey(file));
  // A look over the limit is a round of several looks; this one starts after the files already looked at.
  const seen = await loadRound(roots, { dir });
  const walk = await (deps.walkRoots ?? walkRoots)(roots, { limits, isSeen: (file) => seen.has(roundKey(file)) || (staysInCloud(file) && seen.has(unopenedKey(file))) });
  const cloudFiles = walk.files.filter(staysInCloud);
  // The real size behind a stand-in is not known; it is only counted.
  const cloud = { cloudOnlyCount: cloudFiles.length, cloudOnlyBytes: cloudFiles.reduce((sum, file) => sum + (file.standIn ? 0 : file.size), 0) };
  onWalk?.({ total: walk.files.length, bundles: (walk.bundles ?? []).slice(0, 50), bundleCount: (walk.bundles ?? []).length, ...cloud });
  const kept = keptBy(await keptFiles({ dir }));
  const owners = deps.driveOwners ?? driveOwners({ dir });
  const uid = deps.uid !== undefined ? deps.uid : process.getuid?.() ?? null;
  // An external drive that was pulled out: the files left on it are not looked at.
  const gone = new Set();
  // Files left unread because Google was busy: they wait for the next look.
  const busyPaths = new Set();
  const rootGone = async (root) => {
    if (deps.walkRoots) return false;
    const there = await lstat(root).then(() => true, () => false);
    if (!there) gone.add(root);
    return !there;
  };
  const duplicates = await (deps.findDuplicates ?? findDuplicates)(walk.files, { limits });
  // How a kept copy is named to the person: the searched folder's name and the place inside it, never the full path.
  const shownPath = new Map(walk.files.map((file) => [file.path, `${basename(file.root)}/${file.rel}`]));
  const namesByFolder = new Map();
  for (const file of walk.files) namesByFolder.set(dirname(file.path), [...(namesByFolder.get(dirname(file.path)) ?? []), file.name]);
  const duplicateOf = (file) => (duplicates.has(file.path) ? shownPath.get(duplicates.get(file.path)) ?? basename(duplicates.get(file.path)) : null);
  const picture = (file) => (deps.pageImage ?? pageImage)(file.path, file.name, { platform, tmpDir });
  const tag = client?.tag ?? client?.spec ?? null;

  // 375 D-2: copies, files with protect words in the name and installers come out first.
  // The rest is looked at in the order most likely to be let go, then oldest first.
  const fixedFirst = (file) => Boolean(duplicateOf(file)) || protectWordsIn(file.rel).length > 0 || isReobtainableType(file.name);
  const scored = new Map(walk.files.map((file) => [file.path, earlyScore(file, today)]));
  const order = [
    ...walk.files.filter(fixedFirst),
    ...walk.files.filter((file) => !fixedFirst(file)).sort((a, b) => scored.get(b.path) - scored.get(a.path) || a.mtimeMs - b.mtimeMs || (a.path < b.path ? -1 : 1)),
  ];

  const items = [];
  const subjects = new Map();
  let modelCalls = 0;
  let modelFailures = 0;
  let remembered = 0;
  let stopped = false;
  let failuresInARow = 0;
  const modelDown = () => failuresInARow >= 3;
  const ask = async (subject, options) => {
    modelCalls++;
    const answer = await askQuestions(client, subject, card, today, { decisions: examples, ...options });
    // No answer at all is a stopped AI; an answer in another shape is not.
    if (answer?.error) {
      modelFailures++;
      failuresInARow++;
      return null;
    }
    failuresInARow = 0;
    if (!answer) modelFailures++;
    return answer ?? { malformed: true };
  };

  for (const [index, file] of order.entries()) {
    if (shouldStop()) {
      stopped = true;
      break;
    }
    // The AI on this Mac stopped: the look stops here, and never goes to a cloud AI (W-noah-letting-go-4).
    if (modelDown()) break;
    onProgress?.({ done: index, total: order.length });
    if (gone.has(file.root) || (await rootGone(file.root))) continue;
    const facts = await (deps.spotlightFacts ?? spotlightFacts)(file.path, { platform });
    const copyOf = duplicateOf(file);
    const wasKept = kept.has(itemId(file)) || (await kept.hasTwin(file));
    const inDrive = await owners.inDrive(file.path);
    const owner = inDrive ? await owners.ownerOf(file.path) : null;
    const guard = guardFor({ ...file, owner }, { lastOpenedAt: facts.lastOpenedAt, now, uid });
    const settled = wasKept || Boolean(guard);
    // Google said "too many requests" five times: the rest of that place is 「読めなかった」.
    const driveBusy = owner === 'unknown' && owners.busy === true;
    if (driveBusy) busyPaths.add(file.path);
    const cloudOnly = staysInCloud(file);
    const askable = Boolean(client) && !settled && !cloudOnly && !driveBusy && !protectWordsIn(file.rel).length && !isReobtainableType(file.name);
    // A model that can see reads an image file from its picture. The words in the picture are read first all the
    // same, so that a photo of a contract or an identity card is stopped before the model (R-noah-letting-go-07).
    let image = null;
    let excerpt;
    const read = () => (deps.readExcerpt ?? readExcerpt)(file.path, file.name, { platform, tmpDir });
    if (settled) excerpt = { kind: contentKind(file.name), text: '', readable: false, method: 'not-needed' };
    else if (driveBusy) excerpt = { kind: contentKind(file.name), text: '', readable: false, method: 'drive-busy' };
    else if (cloudOnly) excerpt = { kind: 'cloud-only', text: '', readable: false, method: 'not-downloaded' };
    else if (isReobtainableType(file.name)) excerpt = { kind: 'other', text: '', readable: false, method: 'installer' };
    else {
      excerpt = await read();
      if (askable && client.vision && excerpt.readable && contentKind(file.name) === 'image' && (image = await picture(file))) excerpt = { ...excerpt, method: 'picture' };
    }
    if (!excerpt.readable && !settled && !cloudOnly && (await rootGone(file.root))) continue;
    const signals = signalsFor(file, excerpt, today, copyOf);
    const subject = { ...file, ...(inDrive ? { place: PLACES.googleDrive } : {}), cloudOnly, owner, guard, kept: wasKept, facts, openedUnknown: platform === 'darwin' && !facts.lastOpenedAt, excerpt, signals, siblings: (namesByFolder.get(dirname(file.path)) ?? []).filter((name) => name !== file.name) };
    // The model is asked only when its answer can change the split.
    const needsModel = askable && !signals.protectWords.length && !staysUnread(excerpt);
    let answer = null;
    let reviewed = false;
    let malformed = false;
    if (needsModel) {
      const key = cacheKey(file, { tag, profile: card });
      const cached = remember ? await readCache(dir, key) : null;
      if (cached) {
        answer = cached.answer;
        reviewed = cached.reviewed === true;
        remembered++;
      } else if (!modelDown()) {
        if (!image && client.vision && excerpt.text.length < FEW_WORDS) image = await picture(file);
        // What could not be read is not asked: a name alone decides nothing (R-noah-letting-go-02).
        if (excerpt.readable || image) answer = await ask(subject, { images: image ? [image.jpegBase64] : [], excerptChars: EXCERPT_FIRST });
        if (answer?.malformed) {
          malformed = true;
          answer = null;
        }
        if (answer && remember && !answer.answers.incomplete) await writeCache(dir, key, { answer, reviewed: false });
      }
    }
    const item = { ...makeItem(subject, { answer, needsModel: needsModel && (excerpt.readable || Boolean(image)), client, malformed }), ...(reviewed ? { reviewed: true } : {}) };
    subjects.set(item.id, subject);
    items.push(item);
    onItem?.(item);
  }

  // Second look (369 C): a 迷う item asked without a picture is asked once more,
  // with the picture (when there is one) and more words. Only once.
  for (const [index, item] of items.entries()) {
    if (stopped || !client || modelDown()) break;
    if (shouldStop()) {
      stopped = true;
      break;
    }
    if (item.withImage || item.reviewed || !SECOND_LOOK_BASES.has(item.basis)) continue;
    const subject = subjects.get(item.id);
    if (subject.cloudOnly) continue;
    const image = client.vision ? await picture(subject) : null;
    const answer = await ask(subject, { images: image ? [image.jpegBase64] : [], excerptChars: EXCERPT_REVIEW });
    if (!answer || answer.malformed || answer.answers.incomplete) continue;
    if (remember) await writeCache(dir, cacheKey(subject, { tag, profile: card }), { answer, reviewed: true });
    const second = { ...makeItem(subject, { answer, needsModel: true, client }), reviewed: true };
    items[index] = second;
    if (second.category !== item.category || second.basis !== item.basis) onItem?.(second);
  }
  onProgress?.({ done: items.length, total: order.length });

  // The round goes on while files over the limit wait; a finished round starts from the top next time.
  const modelStopped = modelDown();
  if (!stopped && !modelStopped && !gone.size) {
    if (walk.truncated) await saveRound(roots, new Set([...seen, ...walk.files.filter((file) => !busyPaths.has(file.path)).map(seenKey)]), { dir });
    else if (seen.size) await saveRound(roots, [], { dir });
  }

  const report = {
    schema: REPORT_SCHEMA,
    agentVersion: AGENT_VERSION,
    judgeVersion: JUDGE_VERSION,
    createdAt: now.toISOString(),
    today,
    status: stopped ? 'cancelled' : 'judged',
    roots: [...new Set(walk.files.map((file) => file.root))],
    model: client ? { spec: client.spec, local: true, vision: Boolean(client.vision) } : null,
    profileSchema: PROFILE_SCHEMA,
    profileUpdatedAt: card.updatedAt,
    truncated: walk.truncated,
    skipped: walk.skipped.slice(0, 50),
    bundles: (walk.bundles ?? []).slice(0, 50),
    bundleCount: (walk.bundles ?? []).length,
    ...cloud,
    placesGone: [...gone].map((root) => basename(root)),
    driveBusy: owners.busy === true,
    total: order.length,
    modelCalls,
    modelFailures,
    remembered,
    modelStopped,
    summary: summarise(items),
    items,
  };
  return saveReport(report, { dir });
}

/** Saves a report under its fingerprint and returns it (with `reportId`). */
export async function saveReport(report, { dir = stateDirectory() } = {}) {
  const saved = { ...report, summary: summarise(report.items), reportId: reportFingerprint(report.items) };
  await ensureState(dir, 'reports');
  await writePrivate(join(dir, 'reports', `${saved.reportId}.json`), saved);
  return saved;
}

export async function loadReport(reportId, { dir = stateDirectory() } = {}) {
  if (typeof reportId !== 'string' || !REPORT_ID_PATTERN.test(reportId)) throw new Error('REPORT_ID_INVALID');
  const report = JSON.parse(await readFile(join(dir, 'reports', `${reportId}.json`), 'utf8'));
  if (report.schema !== REPORT_SCHEMA || reportFingerprint(report.items) !== reportId) throw new Error('REPORT_CHANGED');
  return report;
}

/** What the page sees of one item: no absolute path, no excerpt. */
export function publicItem(item) {
  return {
    id: item.id,
    rel: item.rel,
    rootName: item.root.split('/').filter(Boolean).pop() ?? item.root,
    name: item.name,
    ext: extensionOf(item.name),
    size: item.size,
    modifiedAt: item.modifiedAt,
    lastOpenedAt: item.lastOpenedAt,
    category: item.category,
    basis: item.basis,
    what: item.what ?? '',
    evidence: item.evidence ?? '',
    reason: item.reason,
    verdict: verdictOf(item).verdict,
    // Google に確かめられない物は、候補に出しても移さない（W-noah-letting-go-5）。
    fixed: item.owner === 'unknown',
    inDrive: Boolean(item.owner),
    question: item.question,
    later: item.later === true,
    cloudOnly: item.cloudOnly,
    readable: item.read.readable,
  };
}

/** Takes items from the front while the JSON stays under `maxBytes` and `limit` items. */
export function fitItems(items, { limit = PAGE_ITEMS, maxBytes = PAGE_BYTES } = {}) {
  const out = [];
  let bytes = 2;
  for (const item of items) {
    if (out.length >= limit) break;
    const size = Buffer.byteLength(JSON.stringify(item)) + 1;
    if (out.length && bytes + size > maxBytes) break;
    bytes += size;
    out.push(item);
  }
  return out;
}

/** The facts of a report without its items, for the page. */
export function reportHead(report) {
  return {
    reportId: report.reportId,
    createdAt: report.createdAt,
    status: report.status ?? 'judged',
    model: report.model,
    truncated: report.truncated,
    bundles: report.bundles ?? [],
    bundleCount: report.bundleCount ?? 0,
    cloudOnlyCount: report.cloudOnlyCount ?? 0,
    cloudOnlyBytes: report.cloudOnlyBytes ?? 0,
    modelCalls: report.modelCalls,
    modelFailures: report.modelFailures,
    summary: report.summary,
    total: report.items.length,
  };
}

/**
 * Only the counts of a report, for someone helping who must not see the person's files (277 K-3).
 * It never holds a file name, a reason, evidence or a question.
 */
export function countsText(report, seconds) {
  const head = reportHead(report);
  const lines = [`判定の番号: ${head.reportId}（${head.total} 件。モデル: ${head.model?.spec ?? 'なし'}）`];
  for (const row of head.summary ?? []) lines.push(`  ${row.label}: ${row.count}`);
  lines.push(`まとまり（中を見ない物）: ${head.bundleCount}`, `雲の上だけにある物: ${head.cloudOnlyCount}`);
  if (Number.isFinite(seconds)) lines.push(`かかった時間: ${seconds.toFixed(1)} 秒`);
  return lines.join('\n');
}

/** One page of a saved report, in display order (277 D-3: up to 100 items, under 400,000 bytes). */
export function reportPage(report, { offset = 0, limit = PAGE_ITEMS } = {}) {
  const start = Math.max(0, Math.trunc(Number(offset) || 0));
  const size = Math.min(PAGE_ITEMS, Math.max(1, Math.trunc(Number(limit) || PAGE_ITEMS)));
  const sorted = [...report.items].sort((a, b) => DISPLAY_ORDER.indexOf(a.category) - DISPLAY_ORDER.indexOf(b.category) || (a.rel < b.rel ? -1 : 1));
  const items = fitItems(sorted.slice(start).map(publicItem), { limit: size });
  const next = start + items.length < sorted.length ? start + items.length : null;
  return { ...reportHead(report), offset: start, items, next };
}
