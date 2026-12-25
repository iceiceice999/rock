/**
 * Where the agent may look: the person's own folders inside home, or an
 * external drive. Never home itself, the whole disk, or another person's home.
 * Also the shared parts of every tool (price, the result shape).
 */
import { realpathSync } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';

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

/** Only the person's own folders: inside home, or an external drive. Never home itself or the whole disk. */
export function allowedFolder(path, { home = homedir(), platform = process.platform } = {}) {
  if (typeof path !== 'string' || !path.startsWith('/')) return false;
  const full = resolve(path);
  if (full === resolve(home)) return false;
  if (full.startsWith(resolve(home) + sep)) return true;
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
 * Documents, Desktop, Downloads, Pictures, iCloud Drive, each cloud drive
 * under ~/Library/CloudStorage (Google Drive's "My Drive"), and external drives.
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
    const base = join(storage, name);
    const label = name.startsWith('GoogleDrive-') ? `Google ドライブ（${name.slice(12)}）` : name.split('-')[0];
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
  if (bad.length) return { status: 'folder-not-allowed', writes: 'none', message: `見られるのは、ホームの中のフォルダか外付けドライブだけです（${bad.length} 件）。` };
  return null;
}

