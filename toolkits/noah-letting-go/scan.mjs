/**
 * Walks the folders the person chose and collects facts about each file.
 * Reads only. Never follows symbolic links. Never opens a file that lives
 * only in the cloud (iCloud Drive / Google Drive placeholders), because
 * reading it would download it.
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir, realpath } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { basename, dirname, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { namesOnTheWay, placeKind } from './places.mjs';
import { CANDIDATE_DIR } from './record.mjs';

const run = promisify(execFile);

export const DEFAULT_LIMITS = Object.freeze({ maxFiles: 2000, maxDepth: 12, hashMaxBytes: 2 * 1024 ** 3 });

// Folders that hold apps, libraries or other programs' data, not the person's papers.
const SKIP_DIRS = new Set([
  'node_modules', '.git', '.svn', '.hg', '__pycache__', '.venv', 'venv', '.Trash', '.Trashes', '.Spotlight-V100',
  '.fseventsd', '.DocumentRevisions-V100', '.TemporaryItems', 'Library', 'Applications', 'System',
  '$RECYCLE.BIN', 'System Volume Information', CANDIDATE_DIR,
]);
// Packages that look like folders on macOS. They are one thing; never look inside.
const PACKAGE_SUFFIXES = ['.app', '.photoslibrary', '.musiclibrary', '.tvlibrary', '.fcpbundle', '.logicx', '.band', '.imovielibrary', '.bundle', '.framework', '.plugin', '.xcodeproj', '.xcworkspace', '.pages', '.numbers', '.key'];
// A mail box, kept as a folder or as one file, is never opened (R-noah-letting-go-11); only saved attachments and .eml files are.
const MAIL_BOX_SUFFIXES = ['.mbox', '.pst', '.olm'];
const isMailBox = (name) => MAIL_BOX_SUFFIXES.some((suffix) => name.toLowerCase().endsWith(suffix));
const SKIP_FILES = new Set(['.DS_Store', 'Icon\r', 'desktop.ini', 'Thumbs.db', '.localized']);

/**
 * A folder that directly holds one of these is a "bundle": a project or a
 * vault that is one thing (277 D-1). The agent never looks inside, because
 * moving one file out of it would break it.
 */
const BUNDLE_MARKS = [
  ['.git', 'git'], ['.svn', 'svn'], ['.hg', 'hg'], ['.obsidian', 'obsidian'],
  ['package.json', 'node'], ['pyproject.toml', 'python'], ['Cargo.toml', 'rust'], ['go.mod', 'go'],
  ['Gemfile', 'ruby'], ['Podfile', 'cocoapods'],
];
const BUNDLE_SUFFIXES = [['.xcodeproj', 'xcode'], ['.xcworkspace', 'xcode']];

/** The kind of bundle a folder is, from the names directly inside it, or null. */
export function bundleKind(names) {
  for (const [mark, kind] of BUNDLE_MARKS) if (names.includes(mark)) return kind;
  for (const [suffix, kind] of BUNDLE_SUFFIXES) if (names.some((name) => name.toLowerCase().endsWith(suffix))) return kind;
  return null;
}

export function skipDirectory(name) {
  if (name.startsWith('.')) return true;
  if (SKIP_DIRS.has(name) || isMailBox(name)) return true;
  return PACKAGE_SUFFIXES.some((suffix) => name.toLowerCase().endsWith(suffix));
}

/**
 * True when the file has a size but no data on this disk: an iCloud Drive or
 * Google Drive (File Provider) placeholder. Reading it would download it.
 */
export function isCloudOnly(stats) {
  return stats.size > 0 && typeof stats.blocks === 'number' && stats.blocks === 0;
}

/**
 * The older form of a file that is only in iCloud Drive: a small stand-in named
 * ".name.pdf.icloud". Its own size says nothing about the real file, and
 * reading it downloads nothing.
 */
export function isCloudStandIn(name) {
  return /^\..+\.icloud$/i.test(name);
}

/**
 * Lists the files under each root. Returns { files, truncated, skipped, bundles }.
 * Each file: { path, root, place, rel, name, size, modifiedAt, createdAt, cloudOnly, standIn }.
 * Each bundle: { root, rel, kind } (a project or vault that was not opened).
 * The chosen folder itself is walked even when it is a bundle, except a folder
 * in a project with .git, and one that is or lies in an app, a library, a
 * hidden folder or the candidate folder (kind 'closed') (R-noah-letting-go-07).
 * A chosen folder inside another chosen one is walked once, as part of it.
 * `isSeen(file)` leaves out files an earlier part of the same round looked at.
 */
export async function walkRoots(roots, { limits = DEFAULT_LIMITS, isSeen = () => false, fs = { lstat, readdir, realpath } } = {}) {
  const files = [];
  const skipped = [];
  const bundles = [];
  let truncated = false;
  const realRoots = new Set();
  for (const given of roots) {
    try {
      realRoots.add(await fs.realpath(given));
    } catch {
      skipped.push({ path: given, reason: 'missing' });
    }
  }
  for (const root of realRoots) {
    if ([...realRoots].some((other) => root.startsWith(other + sep))) continue;
    if (namesOnTheWay(root).some(skipDirectory)) {
      bundles.push({ root, rel: basename(root), kind: 'closed' });
      continue;
    }
    if (await inGitProject(root, fs)) {
      bundles.push({ root, rel: basename(root), kind: 'git' });
      continue;
    }
    const place = placeKind(root);
    const stack = [{ dir: root, depth: 0 }];
    while (stack.length) {
      const { dir, depth } = stack.pop();
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        skipped.push({ path: dir, reason: 'unreadable-folder' });
        continue;
      }
      const kind = depth > 0 ? bundleKind(entries.map((entry) => entry.name)) : null;
      if (kind) {
        bundles.push({ root, rel: relative(root, dir).split(sep).join('/'), kind });
        continue;
      }
      entries.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
      for (const entry of entries) {
        const path = join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          if (skipDirectory(entry.name)) continue;
          if (depth + 1 > limits.maxDepth) {
            skipped.push({ path, reason: 'too-deep' });
            continue;
          }
          stack.push({ dir: path, depth: depth + 1 });
          continue;
        }
        if (!entry.isFile() || SKIP_FILES.has(entry.name) || entry.name.startsWith('._') || isMailBox(entry.name)) continue;
        let stats;
        try {
          stats = await fs.lstat(path);
        } catch {
          continue;
        }
        const standIn = isCloudStandIn(entry.name);
        const file = {
          path,
          root,
          place,
          rel: relative(root, path).split(sep).join('/'),
          name: entry.name,
          size: stats.size,
          modifiedAt: new Date(stats.mtimeMs).toISOString(),
          createdAt: Number.isFinite(stats.birthtimeMs) && stats.birthtimeMs > 0 ? new Date(stats.birthtimeMs).toISOString() : null,
          mtimeMs: stats.mtimeMs,
          uid: stats.uid,
          cloudOnly: standIn || isCloudOnly(stats),
          standIn,
        };
        if (isSeen(file)) continue;
        if (files.length >= limits.maxFiles) {
          truncated = true;
          break;
        }
        files.push(file);
      }
      if (truncated) break;
    }
    if (truncated) break;
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  bundles.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  return { files, truncated, skipped, bundles };
}

/** True when the folder, or a folder above it, is a project with .git. */
async function inGitProject(root, fs) {
  for (let dir = root; ; dir = dirname(dir)) {
    try {
      await fs.lstat(join(dir, '.git'));
      return true;
    } catch {
      if (dirname(dir) === dir) return false;
    }
  }
}

export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Finds exact copies. Only files of the same size are hashed, and files that
 * live only in the cloud are never hashed. For each group the copy to keep is
 * the one in the most organised place: not in Downloads/Desktop, deepest
 * folder, then the oldest. Returns Map(path -> path of the kept copy).
 */
export async function findDuplicates(files, { hash = sha256File, limits = DEFAULT_LIMITS } = {}) {
  const bySize = new Map();
  for (const file of files) {
    if (file.cloudOnly || file.size === 0 || file.size > limits.hashMaxBytes) continue;
    const group = bySize.get(file.size) ?? [];
    group.push(file);
    bySize.set(file.size, group);
  }
  const duplicateOf = new Map();
  for (const group of bySize.values()) {
    if (group.length < 2) continue;
    const byHash = new Map();
    for (const file of group) {
      try {
        file.sha256 = await hash(file.path);
      } catch {
        continue;
      }
      const same = byHash.get(file.sha256) ?? [];
      same.push(file);
      byHash.set(file.sha256, same);
    }
    for (const same of byHash.values()) {
      if (same.length < 2) continue;
      const kept = [...same].sort(keepOrder)[0];
      for (const file of same) if (file !== kept) duplicateOf.set(file.path, kept.path);
    }
  }
  return duplicateOf;
}

const LOOSE_PLACES = /(^|\/)(Downloads|Desktop|ダウンロード|デスクトップ)(\/|$)/i;
function keepOrder(a, b) {
  const looseA = LOOSE_PLACES.test(a.path) ? 1 : 0;
  const looseB = LOOSE_PLACES.test(b.path) ? 1 : 0;
  if (looseA !== looseB) return looseA - looseB;
  const depthA = a.rel.split('/').length;
  const depthB = b.rel.split('/').length;
  if (depthA !== depthB) return depthB - depthA;
  if (a.mtimeMs !== b.mtimeMs) return a.mtimeMs - b.mtimeMs;
  return a.path < b.path ? -1 : 1;
}

/**
 * macOS Spotlight facts: where a file was downloaded from, when it was last
 * opened, how often it was used. Other systems return an empty object.
 * Only the host of the download address is kept, never the full address.
 */
export async function spotlightFacts(path, { platform = process.platform, exec = run } = {}) {
  if (platform !== 'darwin') return {};
  try {
    const { stdout } = await exec(
      '/usr/bin/mdls',
      ['-plist', '-', '-name', 'kMDItemWhereFroms', '-name', 'kMDItemLastUsedDate', '-name', 'kMDItemUseCount', '-name', 'kMDItemAuthors', '--', path],
      { timeout: 5000, maxBuffer: 256 * 1024 },
    );
    return factsFromPlist(stdout);
  } catch {
    return {};
  }
}

/** Reads the small plist that `mdls -plist -` prints. */
export function factsFromPlist(xml) {
  const facts = {};
  const text = typeof xml === 'string' ? xml : '';
  const body = /<dict>([\s\S]*)<\/dict>/.exec(text)?.[1] ?? '';
  const pattern = /<key>([^<]+)<\/key>\s*(<array>[\s\S]*?<\/array>|<array\/>|<(string|date|integer|real)>([^<]*)<\/\3>)/g;
  for (const match of body.matchAll(pattern)) {
    const key = match[1];
    const values = match[2].startsWith('<array')
      ? [...match[2].matchAll(/<(?:string|date|integer)>([^<]*)<\/(?:string|date|integer)>/g)].map((item) => decodeXml(item[1]))
      : [decodeXml(match[4])];
    if (key === 'kMDItemWhereFroms') {
      const hosts = values.map(hostOf).filter(Boolean);
      if (hosts.length) facts.downloadedFrom = [...new Set(hosts)].slice(0, 3);
    } else if (key === 'kMDItemLastUsedDate' && values[0]) {
      const date = new Date(values[0]);
      if (!Number.isNaN(date.getTime())) facts.lastOpenedAt = date.toISOString();
    } else if (key === 'kMDItemUseCount' && values[0]) {
      const count = Number(values[0]);
      if (Number.isSafeInteger(count) && count >= 0) facts.useCount = count;
    } else if (key === 'kMDItemAuthors') {
      const authors = values.map((value) => value.slice(0, 60)).filter(Boolean);
      if (authors.length) facts.authors = authors.slice(0, 3);
    }
  }
  return facts;
}

function decodeXml(value) {
  return String(value)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function hostOf(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.hostname : null;
  } catch {
    return null;
  }
}

export function displayName(path) {
  return basename(path);
}
