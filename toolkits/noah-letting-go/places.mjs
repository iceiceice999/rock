/**
 * Where the agent may look: the person's own folders inside home, or an
 * external drive. Never home itself, the whole disk, or another person's home.
 * Also the shared parts of every tool (price, the result shape).
 */
import { realpathSync } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { isGoogleDrivePath } from './drive.mjs';

export const price = {
  model: 'free',
  note: '判定はこのコンピューターの中の AI で行います。ファイルの中身は外へ送りません。',
};
export const outputSchema = {
  type: 'object',
  required: ['status', 'writes'],
  properties: { status: { type: 'string' }, writes: { type: 'string' }, message: { type: 'string' } },
};
export const foldersSchema = {
  type: 'array',
  items: { type: 'string' },
  minItems: 1,
  maxItems: 12,
  description: '見るフォルダ（絶対パスか ~/ から）。ホームの中か、外付けドライブ（/Volumes/...）だけ',
};

/** The four places the agent looks in (R-noah-letting-go-04). */
export const PLACES = Object.freeze({ mac: 'mac', googleDrive: 'google-drive', icloud: 'icloud', external: 'external' });

/** Which of the four places a full path is in. */
export function placeKind(path, { home = homedir() } = {}) {
  const full = resolve(path);
  if (isGoogleDrivePath(full, { home })) return PLACES.googleDrive;
  if (/\/Library\/Mobile Documents(\/|$)/i.test(full)) return PLACES.icloud;
  if (!full.startsWith(resolve(home) + sep) && /^\/(Volumes|media|mnt)\/[^/]+/.test(full)) return PLACES.external;
  return PLACES.mac;
}

/**
 * ~/Library holds mail boxes and other programs' data, and cloud drives that
 * are not one of the four places. Only iCloud Drive and Google Drive are open.
 */
function closedLibrary(full, home) {
  const rest = full.slice(resolve(home).length + 1);
  if (!/^Library(\/|$)/i.test(rest)) return false;
  return !/^Library\/(Mobile Documents\/[^/]+|CloudStorage\/GoogleDrive-[^/]+)(\/|$)/i.test(rest);
}

/**
 * The folder names a person passes on the way to a chosen folder: from home,
 * or from the drive. The parts that only name one of the four places (home,
 * the drive, iCloud Drive, Google Drive) are left out.
 */
export function namesOnTheWay(path, { home = homedir() } = {}) {
  const full = resolve(path);
  const base = resolve(home) + sep;
  const rest = full.startsWith(base) ? full.slice(base.length) : full.replace(/^\/(Volumes|media|mnt)\/[^/]+/, '');
  return rest.replace(/(^|\/)Library\/(Mobile Documents\/[^/]+|CloudStorage\/GoogleDrive-[^/]+)(?=\/|$)/i, '$1').split(sep).filter(Boolean);
}

/** Only the person's own folders: inside home, or an external drive. Never home itself or the whole disk. */
export function allowedFolder(path, { home = homedir(), platform = process.platform } = {}) {
  if (typeof path !== 'string' || !path.startsWith('/')) return false;
  const full = resolve(path);
  if (full === resolve(home)) return false;
  if (full.startsWith(resolve(home) + sep)) return !closedLibrary(full, home);
  if (platform === 'darwin') return /^\/Volumes\/[^/]+(\/.*)?$/.test(full) && full.split('/').length >= 3;
  return /^\/(media|mnt)\/[^/]+\/[^/]+/.test(full);
}

/** "~/Documents" -> "<home>/Documents". The page does not know the home folder. */
export function expandHome(path, home = homedir()) {
  if (path === '~') return home;
  return typeof path === 'string' && path.startsWith('~/') ? join(home, path.slice(2)) : path;
}

async function isFolder(path) {
  try {
    return (await lstat(path)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * The usual places a person keeps papers, that exist on this computer:
 * Documents, Desktop, Downloads, Pictures, iCloud Drive, Google Drive's
 * "My Drive" (one per account), and external drives.
 */
export async function usualPlaces({ home = homedir(), platform = process.platform } = {}) {
  const places = [];
  const add = async (label, kind, path) => {
    if (await isFolder(path)) places.push({ label, kind, folder: path.startsWith(home + sep) ? `~/${path.slice(home.length + 1)}` : path });
  };
  await add('書類', 'home', join(home, 'Documents'));
  await add('デスクトップ', 'home', join(home, 'Desktop'));
  await add('ダウンロード', 'home', join(home, 'Downloads'));
  await add('ピクチャ', 'home', join(home, 'Pictures'));
  await add('iCloud Drive', 'cloud', join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs'));
  const storage = join(home, 'Library', 'CloudStorage');
  for (const name of (await readdir(storage).catch(() => [])).sort()) {
    // Other companies' drives are not one of the four places.
    if (!name.startsWith('GoogleDrive-')) continue;
    const base = join(storage, name);
    const label = `Google ドライブ（${name.slice(12)}）`;
    const myDrive = ['My Drive', 'マイドライブ'].map((part) => join(base, part));
    let added = false;
    for (const path of myDrive) {
      if (!added && (await isFolder(path))) {
        await add(label, 'cloud', path);
        added = true;
      }
    }
    if (!added) await add(label, 'cloud', base);
  }
  // The folder Google Drive for Mac makes in home when it keeps a full copy (a link to the above is not a folder).
  for (const name of ['My Drive', 'マイドライブ']) await add('Google ドライブ（この Mac に写した物）', 'cloud', join(home, name));
  if (platform === 'darwin') {
    for (const name of (await readdir('/Volumes').catch(() => [])).sort()) {
      const path = join('/Volumes', name);
      let real = path;
      try {
        real = realpathSync(path);
      } catch {
        continue;
      }
      if (real === '/') continue;
      await add(name, 'external', path);
    }
  }
  return places;
}

function realOrSelf(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

// Checked on the path as written and on where it really points ("/Volumes/Macintosh HD" points at "/").
export function checkFolders(list, options) {
  const bad = (list ?? []).map((path) => expandHome(path, options.home)).filter((path) => !allowedFolder(path, options) || !allowedFolder(realOrSelf(path), options));
  if (bad.length) return { status: 'folder-not-allowed', writes: 'none', message: `見られるのは、ホームの中のフォルダ・iCloud Drive・Google ドライブ・外付けドライブだけです（${bad.length} 件）。` };
  return null;
}

