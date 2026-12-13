/**
 * One look over the chosen folders: walk -> facts -> excerpt -> questions ->
 * split. Reads only. The report is saved on this machine (owner-only) so a
 * later move can be checked against exactly what the person saw.
 */
import { createHash, randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import {
  AGENT_VERSION,
  CATEGORIES,
  JUDGE_VERSION,
  PROFILE_SCHEMA,
  REPORT_SCHEMA,
  allDatesPast,
  classify,
  datesIn,
  isReobtainableType,
  normaliseProfile,
  notTakenWordsIn,
  protectWordsIn,
  questionFor,
  reasonFor,
  summarise,
} from './record.mjs';
import { DEFAULT_LIMITS, findDuplicates, spotlightFacts, walkRoots } from './scan.mjs';
import { readExcerpt } from './extract.mjs';
import { askQuestions } from './model.mjs';

export function stateDirectory(env = process.env) {
  return env.NOAH_LETTING_GO_HOME || join(homedir(), '.noah-letting-go');
}

async function ensureState(dir) {
  await mkdir(join(dir, 'reports'), { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700).catch(() => {});
}

async function writePrivate(path, value) {
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temp, path);
}

export async function loadProfile({ dir = stateDirectory() } = {}) {
  try {
    return normaliseProfile(JSON.parse(await readFile(join(dir, 'profile.json'), 'utf8')));
  } catch {
    return normaliseProfile({});
  }
}

export async function saveProfile(raw, { dir = stateDirectory(), now = new Date() } = {}) {
  await ensureState(dir);
  const profile = normaliseProfile({ ...raw, updatedAt: now.toISOString() });
  await writePrivate(join(dir, 'profile.json'), profile);
  return profile;
}

export function localDate(now = new Date()) {
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function itemId(file) {
  return createHash('sha256').update(file.path).digest('hex').slice(0, 16);
}

/** Fingerprint of what the person saw; a move is refused if a file changed since. */
export function reportFingerprint(items) {
  const hash = createHash('sha256');
  for (const item of items) hash.update(`${item.id}\0${item.path}\0${item.size}\0${item.mtimeMs}\0${item.category}\n`);
  return hash.digest('hex').slice(0, 24);
}

/**
 * @param {object} input
 * @param {string[]} input.roots  folders the person chose
 * @param {object|null} [input.client]  model client from model.mjs, or null for rules only
 * @param {object} [input.profile]  the 「今のわたし」 card; read from the state folder when absent
 */
export async function lookOver({
  roots,
  client = null,
  profile,
  dir = stateDirectory(),
  limits = DEFAULT_LIMITS,
  now = new Date(),
  platform = process.platform,
  deps = {},
  onProgress,
} = {}) {
  if (!Array.isArray(roots) || !roots.length) throw new Error('ROOTS_MISSING');
  const card = normaliseProfile(profile ?? (await loadProfile({ dir })));
  const today = localDate(now);
  const walk = await (deps.walkRoots ?? walkRoots)(roots, { limits });
  const duplicates = await (deps.findDuplicates ?? findDuplicates)(walk.files, { limits });
  // How a kept copy is named to the person: the searched folder's name and the place inside it, never the full path.
  const shownPath = new Map(walk.files.map((file) => [file.path, `${basename(file.root)}/${file.rel}`]));
  const items = [];
  let modelCalls = 0;
  let modelFailures = 0;
  for (const [index, file] of walk.files.entries()) {
    onProgress?.({ done: index, total: walk.files.length });
    const facts = await (deps.spotlightFacts ?? spotlightFacts)(file.path, { platform });
    const excerpt = file.cloudOnly
      ? { kind: 'cloud-only', text: '', readable: false, method: 'not-downloaded' }
      : await (deps.readExcerpt ?? readExcerpt)(file.path, file.name, { platform });
    const searchable = `${file.rel}\n${excerpt.text}`;
    const dates = datesIn(excerpt.text);
    const signals = {
      protectWords: protectWordsIn(searchable),
      notTakenWords: notTakenWordsIn(searchable),
      dates,
      datesAllPast: allDatesPast(dates, today),
      duplicateOf: duplicates.has(file.path) ? shownPath.get(duplicates.get(file.path)) ?? basename(duplicates.get(file.path)) : null,
      reobtainableType: isReobtainableType(file.name),
    };
    const subject = { ...file, facts, excerpt, signals };
    // The model is asked only when its answer can change the split.
    let model = null;
    // Stop asking when the first answers all failed (the model is not running).
    const modelDown = modelFailures >= 3 && modelFailures === modelCalls;
    const needsModel = Boolean(client) && !signals.protectWords.length && !signals.duplicateOf;
    if (needsModel && !modelDown) {
      modelCalls++;
      model = await askQuestions(client, subject, card, today);
      if (!model || model.error) modelFailures++;
    }
    const answers = model && !model.error ? model.answers : null;
    const split = classify({
      protectWords: signals.protectWords,
      duplicateOf: signals.duplicateOf,
      answers,
      readable: excerpt.readable,
      reobtainableType: signals.reobtainableType,
    });
    const category = split.category;
    const basis = needsModel && !answers && category === CATEGORIES.unjudged ? 'model-failed' : split.basis;
    const item = {
      id: itemId(file),
      path: file.path,
      root: file.root,
      rel: file.rel,
      name: file.name,
      size: file.size,
      mtimeMs: file.mtimeMs,
      modifiedAt: file.modifiedAt,
      lastOpenedAt: facts.lastOpenedAt ?? null,
      downloadedFrom: facts.downloadedFrom ?? [],
      cloudOnly: file.cloudOnly,
      read: { kind: excerpt.kind, method: excerpt.method, readable: excerpt.readable },
      signals,
      answers,
      modelReason: model?.reason ?? '',
      modelQuestion: model?.question ?? '',
      category,
      basis,
    };
    item.reason = reasonFor(item);
    item.question = category === CATEGORIES.unsure ? questionFor(item) : '';
    items.push(item);
  }
  onProgress?.({ done: walk.files.length, total: walk.files.length });
  const report = {
    schema: REPORT_SCHEMA,
    agentVersion: AGENT_VERSION,
    judgeVersion: JUDGE_VERSION,
    createdAt: now.toISOString(),
    today,
    roots: [...new Set(walk.files.map((file) => file.root))],
    model: client ? { spec: client.spec, local: client.local } : null,
    profileSchema: PROFILE_SCHEMA,
    profileUpdatedAt: card.updatedAt,
    truncated: walk.truncated,
    skipped: walk.skipped.slice(0, 50),
    modelCalls,
    modelFailures,
    modelStopped: modelFailures >= 3 && modelFailures === modelCalls,
    summary: summarise(items),
    items,
  };
  report.reportId = reportFingerprint(items);
  await ensureState(dir);
  await writePrivate(join(dir, 'reports', `${report.reportId}.json`), report);
  return report;
}

export async function loadReport(reportId, { dir = stateDirectory() } = {}) {
  if (typeof reportId !== 'string' || !/^[a-f0-9]{24}$/.test(reportId)) throw new Error('REPORT_ID_INVALID');
  const report = JSON.parse(await readFile(join(dir, 'reports', `${reportId}.json`), 'utf8'));
  if (report.schema !== REPORT_SCHEMA || reportFingerprint(report.items) !== reportId) throw new Error('REPORT_CHANGED');
  return report;
}

/** What the person sees: everything except the full excerpt and the absolute paths' home part. */
export function publicReport(report, { limit = 400 } = {}) {
  const order = [CATEGORIES.letGo, CATEGORIES.unsure, CATEGORIES.keep, CATEGORIES.protect, CATEGORIES.unjudged];
  const items = [...report.items]
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || (a.rel < b.rel ? -1 : 1))
    .slice(0, limit)
    .map((item) => ({
      id: item.id,
      rel: item.rel,
      rootName: item.root.split('/').filter(Boolean).pop() ?? item.root,
      name: item.name,
      size: item.size,
      modifiedAt: item.modifiedAt,
      lastOpenedAt: item.lastOpenedAt,
      category: item.category,
      basis: item.basis,
      reason: item.reason,
      question: item.question,
      cloudOnly: item.cloudOnly,
      readable: item.read.readable,
    }));
  return {
    reportId: report.reportId,
    createdAt: report.createdAt,
    model: report.model,
    truncated: report.truncated,
    modelCalls: report.modelCalls,
    modelFailures: report.modelFailures,
    summary: report.summary,
    shown: items.length,
    total: report.items.length,
    items,
  };
}
