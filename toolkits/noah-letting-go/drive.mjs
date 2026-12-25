/**
 * Google ドライブの 2 つの許可と、持ち主・共有・移す口
 * （R-noah-letting-go-04・R-noah-letting-go-10、W-noah-letting-go-5）。
 *
 * The files are read through the Google Drive folder on this Mac
 * (~/Library/CloudStorage/GoogleDrive-…). Google itself is asked only by a
 * file's id: no content, no name and no judgement is sent. Two things are
 * asked: who owns it, whether it is shared and which folder it is in (GET),
 * and, with the second permission, to change its parent folder (PATCH
 * addParents/removeParents). There is no other call here: none that makes a
 * folder, sends a file, or puts one in the trash.
 *
 * The permission is what the person was given by Google, kept in
 * ~/.noah-letting-go/google-drive.json, owner-only:
 * { "accessToken": "…", "scope": "<the scopes Google granted>" }.
 * The way in that gets it from Google is not made yet. A token without a
 * scope counts as reading only. Without a token every answer is 'unknown',
 * and an 'unknown' file is never moved.
 */
import { execFile } from 'node:child_process';
import { open, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { ensureState, stateDirectory, writePrivate } from './state.mjs';

const run = promisify(execFile);
const API = 'https://www.googleapis.com/drive/v3/files/';
export const DRIVE_TRIES = 5;
/** Calls in a row that get no answer at all before the client stops asking (候補の数字). */
export const DRIVE_LOST = 3;

/** What the person has allowed: nothing, reading only, or moving too. The two are asked for apart (R-noah-letting-go-10). */
export const DRIVE_PERMISSIONS = Object.freeze({ none: 'none', read: 'read', write: 'write' });
/** The reason shown before each permission is asked for. */
export const DRIVE_WHY = Object.freeze({
  read: 'ファイルの持ち主と、ほかの人と共有しているかを確かめるためだけに使います',
  write: '候補フォルダへ移すためだけに使います',
});
const SCOPE = 'https://www.googleapis.com/auth/drive';
const READ_SCOPES = [`${SCOPE}.readonly`, `${SCOPE}.metadata.readonly`];
const ID = /^[A-Za-z0-9_-]{10,}$/;

/** The one place that says which permission a grant is. */
export function permissionOf(grant) {
  if (typeof grant?.accessToken !== 'string' || !grant.accessToken.trim()) return DRIVE_PERMISSIONS.none;
  // Older files hold the token alone: the smaller permission.
  if (grant.scope === undefined) return DRIVE_PERMISSIONS.read;
  const scopes = Array.isArray(grant.scope) ? grant.scope : String(grant.scope).split(/\s+/);
  if (scopes.some((scope) => scope === SCOPE)) return DRIVE_PERMISSIONS.write;
  return scopes.some((scope) => READ_SCOPES.includes(scope)) ? DRIVE_PERMISSIONS.read : DRIVE_PERMISSIONS.none;
}

/** What a tool returns about the permission: the state, the next one to ask for, and why. */
export function driveNotice(permission) {
  const next = permission === DRIVE_PERMISSIONS.write ? null : permission === DRIVE_PERMISSIONS.read ? 'write' : 'read';
  // Said until the way in that gets a permission from Google is made (then `canAsk` turns true).
  const noWayIn = '許可を受け取る入口は、まだありません。';
  const message = {
    none: `Google ドライブを読む許可がまだありません。Google ドライブの物は一覧に出すだけで、移しません。${noWayIn}`,
    read: `Google ドライブは、読む許可だけがあります。一覧に出すだけで、移しません。移すには、書く許可が要ります。書く許可は、${DRIVE_WHY.write}。${noWayIn}`,
    write: 'Google ドライブは、読む許可と、移すための書く許可があります。',
  }[permission];
  return { permission, next, why: next ? DRIVE_WHY[next] : null, canAsk: false, message };
}

/**
 * True inside a folder that Google Drive for Mac keeps: the usual one
 * (CloudStorage), the older disk (/Volumes/GoogleDrive), and the folder it
 * makes in home when it keeps a full copy ("My Drive"). The person can keep the
 * copy anywhere under any name, so before a file is judged or moved the client's
 * `inDrive(path)` is asked, which also looks for the mark of Google Drive.
 */
export function isGoogleDrivePath(path, { home = homedir() } = {}) {
  if (typeof path !== 'string') return false;
  if (/\/Library\/CloudStorage\/GoogleDrive-[^/]+(\/|$)/.test(path) || /^\/Volumes\/GoogleDrive(-[^/]+)?(\/|$)/.test(path)) return true;
  const base = resolve(home) + sep;
  return path.startsWith(base) && /^(My Drive|マイドライブ|Google Drive|Google ドライブ)( ?\([^/)]*\))?(\/|$)/.test(path.slice(base.length).normalize('NFC'));
}

async function readGrant(dir) {
  const path = join(dir, 'google-drive.json');
  let file;
  try {
    // The mode and the text are read from the same open file.
    file = await open(path, 'r');
    // A token other accounts of this Mac can read is not used.
    if ((await file.stat()).mode & 0o077) return null;
    const grant = JSON.parse(await file.readFile('utf8'));
    return permissionOf(grant) === DRIVE_PERMISSIONS.none ? null : grant;
  } catch {
    return null;
  } finally {
    await file?.close();
  }
}

/**
 * The ids of a move in Google Drive ({ fileId, fromParent, toParent }), on this
 * Mac. Written before the move; the way back is by these ids, not by the path.
 */
const idsPath = (dir, moveId) => join(dir, 'drive-moves', `${moveId}.json`);
export async function saveDriveIds(moveId, ids, { dir = stateDirectory() } = {}) {
  await ensureState(dir, 'drive-moves');
  await writePrivate(idsPath(dir, moveId), ids);
}
export async function loadDriveIds(moveId, { dir = stateDirectory() } = {}) {
  try {
    if (!/^[\w-]+$/.test(moveId)) return null;
    const ids = JSON.parse(await readFile(idsPath(dir, moveId), 'utf8'));
    return [ids.fileId, ids.fromParent, ids.toParent].every((id) => ID.test(id)) ? ids : null;
  } catch {
    return null;
  }
}

/**
 * The mark Google Drive for Mac keeps on a file or folder (its id), or null.
 * A read that took too long is not "no mark": it gives '?', which is no id, so
 * the file counts as in Google Drive and as not confirmed, and stays.
 * 実機で未確認: 写し（ミラー）の形のフォルダと中のファイルにも、この印が付くか。
 */
async function driveMark(path, exec) {
  try {
    const { stdout } = await exec('/usr/bin/xattr', ['-p', 'com.google.drivefs.item-id#S', path], { timeout: 5_000 });
    return String(stdout).trim() || null;
  } catch (error) {
    return error?.killed ? '?' : null;
  }
}

/** The file's id at Google, or null. */
async function driveId(path, exec) {
  const mark = await driveMark(path, exec);
  return ID.test(mark ?? '') ? mark : null;
}

function tooMany(status, body) {
  return status === 429 || status >= 500 || (status === 403 && /rateLimitExceeded|userRateLimitExceeded/.test(body));
}

const UNKNOWN = Object.freeze({ owner: 'unknown', id: null, parents: [], trashed: false, gone: false });

/** Google's answer about one file, as { owner: 'mine' | 'shared' | 'others' | 'unknown', id, parents, trashed, gone }. */
function readFacts(id, body) {
  let facts;
  try {
    facts = JSON.parse(body);
  } catch {
    return { ...UNKNOWN, id };
  }
  let owner = 'unknown';
  // A file in a shared drive belongs to the group, and Google gives no `ownedByMe` for it.
  if (facts?.driveId || facts?.ownedByMe === false) owner = 'others';
  else if (facts?.ownedByMe === true) owner = facts.shared === true ? 'shared' : facts.shared === false ? 'mine' : 'unknown';
  return { owner, id, parents: Array.isArray(facts?.parents) ? facts.parents : [], trashed: facts?.trashed === true, gone: false };
}

/**
 * The client for one look or one move.
 * - `permission()` -> 'none' | 'read' | 'write'
 * - `inDrive(path)` -> true when the place, the file or a folder above it is Google Drive's; Google is not asked
 * - `ownerOf(path)` -> 'mine' | 'shared' | 'others' | 'unknown'
 * - `look(path)`, `lookId(id)` -> the owner, the parent folders, and whether it is in the trash or gone
 * - `changeParent({ id, from, to })` -> 'moved' | 'refused' | 'unknown'; asks Google nothing without the 'write' permission
 * "Too many requests" waits longer each time, five tries at most. After that
 * the client stops asking (`busy` is true) and the rest of this place is
 * 「読めなかった」. When Google cannot be reached (no network), it stops asking
 * too (`lost` is true): the files stay 'unknown' and are not moved.
 */
export function driveOwners({ dir = stateDirectory(), exec = run, fetchImpl = fetch, sleep = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
  const client = { busy: false, lost: false, permission, inDrive, ownerOf, look, lookId, idOf: (path) => driveId(path, exec), changeParent };
  let grant;
  let silent = 0;
  const marked = new Map();

  /** The mark on a folder or on one above it. Each folder is read once. */
  function folderMarked(folder) {
    if (!marked.has(folder)) marked.set(folder, driveMark(folder, exec).then((mark) => mark !== null || (dirname(folder) !== folder && folderMarked(dirname(folder)))));
    return marked.get(folder);
  }

  async function inDrive(path) {
    return isGoogleDrivePath(path) || (await folderMarked(dirname(path))) || (await driveMark(path, exec)) !== null;
  }

  function granted() {
    grant ??= readGrant(dir);
    return grant;
  }

  async function permission() {
    return permissionOf(await granted());
  }

  /** One question to Google: { ok, status, body }, or null when no answer came. */
  async function ask(address, method = 'GET') {
    const token = (await granted())?.accessToken.trim();
    if (!token || client.busy || client.lost) return null;
    for (let attempt = 0; attempt < DRIVE_TRIES; attempt++) {
      if (attempt) await sleep(1_000 * 2 ** (attempt - 1));
      let response;
      let body = '';
      try {
        response = await fetchImpl(`${API}${address}`, { method, redirect: 'error', headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
        body = await response.text();
      } catch {
        silent++;
        client.lost = silent >= DRIVE_LOST;
        return null;
      }
      silent = 0;
      if (response.ok || !tooMany(response.status, body)) return { ok: response.ok, status: response.status, body };
    }
    client.busy = true;
    return null;
  }

  async function lookId(id) {
    if (!ID.test(id ?? '')) return UNKNOWN;
    const answer = await ask(`${id}?fields=ownedByMe,shared,driveId,parents,trashed&supportsAllDrives=true`);
    if (!answer?.ok) return { ...UNKNOWN, id, gone: answer?.status === 404 };
    return readFacts(id, answer.body);
  }

  async function look(path) {
    if (client.busy || client.lost || !(await granted())) return UNKNOWN;
    return lookId(await driveId(path, exec));
  }

  async function ownerOf(path) {
    return (await look(path)).owner;
  }

  /** The only call that changes anything at Google: out of one folder, into another. */
  async function changeParent({ id, from, to }) {
    if ((await permission()) !== DRIVE_PERMISSIONS.write) return 'refused';
    if (![id, from, to].every((value) => ID.test(value ?? '')) || from === to) return 'refused';
    const answer = await ask(`${id}?addParents=${to}&removeParents=${from}&fields=id`, 'PATCH');
    if (answer?.ok) return 'moved';
    // No answer, or an error after the change was made: where the file is now decides.
    const now = await lookId(id);
    if (now.parents.includes(to)) return 'moved';
    return now.parents.includes(from) ? 'refused' : 'unknown';
  }

  return client;
}
