/**
 * The agent's own folder on this machine (~/.noah-letting-go, owner-only):
 * the 「今のわたし」 card, the person's decisions, saved reports, remembered
 * answers and a work folder for pictures. Nothing here is sent anywhere.
 */
import { createHash, randomUUID } from 'node:crypto';
import { appendFile, chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { normaliseProfile, shortText } from './record.mjs';

export function stateDirectory(env = process.env) {
  return env.NOAH_LETTING_GO_HOME || join(homedir(), '.noah-letting-go');
}

export async function ensureState(dir, ...parts) {
  await mkdir(join(dir, ...parts), { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700).catch(() => {});
  return join(dir, ...parts);
}

/** Writes JSON readable by the owner only, through a temporary name so a reader never sees half a file. */
export async function writePrivate(path, value) {
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temp, path);
}

export function localDate(now = new Date()) {
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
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

/** A fingerprint of what the card says (not when it was saved), for remembered answers. */
export function profileFingerprint(profile) {
  const { updatedAt: _saved, ...card } = normaliseProfile(profile);
  return createHash('sha256').update(JSON.stringify(card)).digest('hex').slice(0, 16);
}

/** Reads a JSON-lines file of this agent; a broken line is skipped. */
export async function readLines(path) {
  let text = '';
  try {
    text = await readFile(path, 'utf8');
  } catch {
    return [];
  }
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      rows.push(JSON.parse(line));
    } catch {
      continue;
    }
  }
  return rows;
}

export async function appendPrivateLine(path, value) {
  await appendFile(path, `${JSON.stringify(value)}\n`, { mode: 0o600 });
  await chmod(path, 0o600).catch(() => {});
}

/** The person's decisions (decisions.jsonl), newest first. */
export async function recentDecisions({ dir = stateDirectory(), limit = 12 } = {}) {
  const rows = await readLines(join(dir, 'decisions.jsonl'));
  return rows
    .filter((row) => row && (row.decision === 'keep' || row.decision === 'let-go'))
    .reverse()
    .slice(0, limit)
    .map((row) => ({ at: String(row.at ?? ''), what: shortText(String(row.what ?? ''), 40), name: shortText(String(row.name ?? ''), 80), decision: row.decision, note: shortText(String(row.note ?? ''), 80) }));
}

export async function appendDecision(entry, { dir = stateDirectory() } = {}) {
  await ensureState(dir);
  await appendPrivateLine(join(dir, 'decisions.jsonl'), entry);
}

/**
 * The person's latest word on each file: Map(item id -> decision row). A file
 * the person kept is not shown as a candidate again (W-noah-letting-go-7).
 */
export async function keptFiles({ dir = stateDirectory() } = {}) {
  const latest = new Map();
  for (const row of await readLines(join(dir, 'decisions.jsonl'))) if (typeof row?.id === 'string') latest.set(row.id, row);
  return [...latest.values()].filter((row) => row.decision === 'keep');
}

/**
 * The files an unfinished round already looked at, for the same folders.
 * One look has an upper limit; the files over it wait for the next look.
 */
function roundPath(dir, roots) {
  return join(dir, 'rounds', `${createHash('sha256').update([...roots].sort().join('\n')).digest('hex').slice(0, 24)}.json`);
}
export function roundKey(file) {
  return createHash('sha256').update(`${file.path}|${file.size}|${file.mtimeMs}`).digest('hex').slice(0, 24);
}
export async function loadRound(roots, { dir = stateDirectory() } = {}) {
  try {
    const value = JSON.parse(await readFile(roundPath(dir, roots), 'utf8'));
    return new Set(Array.isArray(value?.seen) ? value.seen : []);
  } catch {
    return new Set();
  }
}
export async function saveRound(roots, seen, { dir = stateDirectory() } = {}) {
  await ensureState(dir, 'rounds');
  await writePrivate(roundPath(dir, roots), { seen: [...seen] });
}

/** The work folder for pictures (extract.mjs pageImage). */
export function tmpDirectory(dir = stateDirectory()) {
  return join(dir, 'tmp');
}
