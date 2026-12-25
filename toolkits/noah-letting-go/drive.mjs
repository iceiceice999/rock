/**
 * Google ドライブの持ち主と共有を確かめる（R-noah-letting-go-04、W-noah-letting-go-5）。
 *
 * The files themselves are read and moved through the Google Drive folder on
 * this Mac (~/Library/CloudStorage/GoogleDrive-…). A move there changes only
 * the parent folder. Who owns a file and whether it is shared is not written
 * in that folder, so it is asked from Google, by the file's id only: no
 * content, no name and no judgement is sent.
 *
 * The person's permission is an access token in
 * ~/.noah-letting-go/google-drive.json ({ "accessToken": "…" }, owner-only).
 * Without it every answer is 'unknown', and an 'unknown' file is never moved.
 */
import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { stateDirectory } from './state.mjs';

const run = promisify(execFile);
const API = 'https://www.googleapis.com/drive/v3/files/';
export const DRIVE_TRIES = 5;
/** Calls in a row that get no answer at all before the client stops asking (候補の数字). */
export const DRIVE_LOST = 3;

/**
 * True inside a folder that Google Drive for Mac keeps: the usual one
 * (CloudStorage), the older disk (/Volumes/GoogleDrive), and the folder it
 * makes in home when it keeps a full copy ("My Drive").
 */
export function isGoogleDrivePath(path, { home = homedir() } = {}) {
  if (typeof path !== 'string') return false;
  if (/\/Library\/CloudStorage\/GoogleDrive-[^/]+(\/|$)/.test(path) || /^\/Volumes\/GoogleDrive(-[^/]+)?(\/|$)/.test(path)) return true;
  const base = resolve(home) + sep;
  return path.startsWith(base) && /^(My Drive|マイドライブ|Google Drive|Google ドライブ)( ?\([^/)]*\))?(\/|$)/.test(path.slice(base.length).normalize('NFC'));
}

async function readToken(dir) {
  const path = join(dir, 'google-drive.json');
  try {
    // A token other accounts of this Mac can read is not used.
    if ((await stat(path)).mode & 0o077) return null;
    const token = JSON.parse(await readFile(path, 'utf8'))?.accessToken;
    return typeof token === 'string' && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

/** The file's id, which Google Drive for Mac keeps beside the file. */
async function driveId(path, exec) {
  try {
    const { stdout } = await exec('/usr/bin/xattr', ['-p', 'com.google.drivefs.item-id#S', path], { timeout: 5_000 });
    const id = String(stdout).trim();
    return /^[A-Za-z0-9_-]{10,}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function tooMany(status, body) {
  return status === 429 || status >= 500 || (status === 403 && /rateLimitExceeded|userRateLimitExceeded/.test(body));
}

/**
 * Makes `ownerOf(path)` -> 'mine' | 'shared' | 'others' | 'unknown'.
 * "Too many requests" waits longer each time, five tries at most. After that
 * the client stops asking (`busy` is true) and the rest of this place is
 * 「読めなかった」. When Google cannot be reached (no network), it stops asking
 * too (`lost` is true): the files stay 'unknown' and are not moved.
 */
export function driveOwners({ dir = stateDirectory(), exec = run, fetchImpl = fetch, sleep = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
  const client = { busy: false, lost: false, ownerOf };
  let token;
  let silent = 0;
  async function ownerOf(path) {
    if (client.busy || client.lost) return 'unknown';
    token ??= readToken(dir);
    const bearer = await token;
    if (!bearer) return 'unknown';
    const id = await driveId(path, exec);
    if (!id) return 'unknown';
    for (let attempt = 0; attempt < DRIVE_TRIES; attempt++) {
      if (attempt) await sleep(1_000 * 2 ** (attempt - 1));
      let response;
      let body = '';
      try {
        response = await fetchImpl(`${API}${id}?fields=ownedByMe,shared,driveId&supportsAllDrives=true`, { redirect: 'error', headers: { authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(10_000) });
        body = await response.text();
      } catch {
        silent++;
        client.lost = silent >= DRIVE_LOST;
        return 'unknown';
      }
      silent = 0;
      if (response.ok) {
        try {
          const facts = JSON.parse(body);
          // A file in a shared drive belongs to the group, and Google gives no `ownedByMe` for it.
          if (facts.driveId || facts.ownedByMe === false) return 'others';
          if (facts.ownedByMe === true) return facts.shared === true ? 'shared' : facts.shared === false ? 'mine' : 'unknown';
        } catch {
          return 'unknown';
        }
        return 'unknown';
      }
      if (!tooMany(response.status, body)) return 'unknown';
    }
    client.busy = true;
    return 'unknown';
  }
  return client;
}
