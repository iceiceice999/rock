/**
 * A fake Google Drive for the tests of the letting-go agent. It keeps an id
 * for every path of a folder on this disk, answers who owns a file, and moves
 * the file on the disk when its parent folder is changed, as the Google Drive
 * app does. Nothing is sent anywhere.
 */
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { driveOwners, isGoogleDrivePath } from '../toolkits/noah-letting-go/drive.mjs';

export const READ_SCOPE = 'https://www.googleapis.com/auth/drive.metadata.readonly';
export const WRITE_SCOPE = `${READ_SCOPE} https://www.googleapis.com/auth/drive`;
const MINE = { ownedByMe: true, shared: false };

/** Puts the permission where the agent reads it. `scope: null` leaves a token alone, as older files did. */
export async function permit(state, scope = WRITE_SCOPE) {
  await mkdir(state, { recursive: true });
  await writeFile(join(state, 'google-drive.json'), JSON.stringify({ accessToken: 'fake-permission', ...(scope ? { scope } : {}) }), { mode: 0o600 });
}

/**
 * `facts(id)` is Google's answer about a file; the id holds the file's name.
 * `folderFacts(id)` is the answer about a folder. `patch(id)` may answer a
 * move instead ({ status, applied } or throw). `sync: false` leaves the disk
 * as it was, like the app before it has caught up. `marked` are folders kept by
 * the app under a name of the person's own: like the real app, only what is in
 * Google Drive carries its mark.
 */
export async function fakeGoogle(state, { facts = () => MINE, folderFacts = () => MINE, scope = WRITE_SCOPE, patch = () => ({}), sync = true, marked = [] } = {}) {
  await permit(state, scope);
  const ids = new Map();
  const paths = new Map();
  const folders = new Set();
  const requests = [];
  const waits = [];
  const idOf = (path) => {
    if (!ids.has(path)) {
      const id = `id-${String(ids.size).padStart(10, '0')}-${basename(path).replace(/\W/g, '_')}`;
      ids.set(path, id);
      paths.set(id, path);
    }
    return ids.get(path);
  };
  const parentOf = (id) => {
    const folder = idOf(dirname(paths.get(id)));
    folders.add(folder);
    return folder;
  };
  const place = async (id, folder) => {
    const from = paths.get(id);
    const to = join(paths.get(folder), basename(from));
    if (sync) await rename(from, to);
    // Before the app has caught up, the old path still shows the same file.
    else if (ids.get(from) !== id) ids.set(from, id);
    if (sync) ids.delete(from);
    ids.set(to, id);
    paths.set(id, to);
  };
  const owners = driveOwners({
    dir: state,
    exec: async (_command, args) => {
      const path = args.at(-1);
      if (!isGoogleDrivePath(path) && !marked.some((folder) => path === folder || path.startsWith(`${folder}/`))) throw Object.assign(new Error('No such xattr'), { code: 1 });
      const id = idOf(path);
      if (basename(path) === '_手放す候補') folders.add(id);
      return { stdout: `${id}\n` };
    },
    fetchImpl: async (address, init) => {
      const url = new URL(typeof address === 'string' ? address : address.href);
      const method = init?.method ?? 'GET';
      requests.push({ url, method, body: init?.body ?? null });
      const id = url.pathname.split('/').pop();
      if (method === 'PATCH') {
        const { status = 200, applied = status === 200, lost = false } = patch(id);
        if (applied) await place(id, url.searchParams.get('addParents'));
        if (lost) throw new TypeError('fetch failed');
        return new Response(JSON.stringify(status === 200 ? { id } : {}), { status });
      }
      const answer = folders.has(id) ? folderFacts(id) : facts(id);
      const known = answer.status ? (answer.body ?? {}) : { parents: [parentOf(id)], ...answer };
      return new Response(JSON.stringify(known), { status: answer.status ?? 200 });
    },
    sleep: async (ms) => void waits.push(ms),
  });
  return { owners, requests, waits, writes: () => requests.filter((request) => request.method !== 'GET') };
}
