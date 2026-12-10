#!/usr/bin/env node
// リポジトリの地図。役割 → 話題 → ファイル → 行範囲の順に、小さい一覧をその場で出す。
// 定義は data/repo-areas.json の 1 枚。一覧・行数・説明は毎回 Git の追跡ファイルから作るので、
// 古くならず、並行する作業の枝どうしでぶつからない。設計は docs/structure/09-repo-layout.md。
//
// 使い方:
//   node scripts/map.mjs                       役割の一覧
//   node scripts/map.mjs noah                  役割 1 つ（設計の正本・話題・検証）
//   node scripts/map.mjs noah teikibin         話題 1 つのファイル（行数と 1 行の説明）
//   node scripts/map.mjs noah teikibin store   さらに語で絞る（パスに全部の語を含む物だけ）
//     --docs 設計と作業票だけ  --code コードだけ  --tests 試験だけ  --data データだけ
//     --assets 画像なども出す  --all 件数の上限を外す
//   node scripts/map.mjs outline <file>        見出し・関数の行範囲（その範囲だけ読むため）
//     --grep=語 その語がある行を、短く切って出す   --depth=4 見出しの深さ
//   node scripts/map.mjs where <語|パス>       語やパスが、どの役割・話題にあるか
//   node scripts/map.mjs unmapped              どの役割にも入っていないファイル
//   node scripts/map.mjs check                 定義の検査（npm run repository:check が呼ぶ）
//   node scripts/map.mjs sync                  AGENTS.md・docs/structure/09・.ignore を定義から書き直す

import { execFileSync } from 'node:child_process';
import {
  closeSync,
  fstatSync,
  openSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const definitionPath = 'data/repo-areas.json';

const ROW_LIMIT = 120;
const BIG_DOC_BYTES = 40_000;
const LONG_LINE_CHARS = 20_000;
const AGENTS_LINE_LIMIT = 120;

// ---------- 定義の読み込みと分類 ----------

export function globToRegExp(glob) {
  let source = '';
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index];
    if (char === '*') {
      if (glob[index + 1] === '*') {
        if (glob[index + 2] === '/') {
          source += '(?:.*/)?';
          index += 2;
        } else {
          source += '.*';
          index += 1;
        }
      } else source += '[^/]*';
    } else if (char === '?') source += '[^/]';
    else source += char.replace(/[\\^$+.()|[\]{}]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}

export function compileDefinition(definition) {
  const compilePaths = (paths) =>
    paths.map((glob) => ({ glob, pattern: globToRegExp(glob) }));
  return {
    ...definition,
    skip: definition.skip.map((entry) => ({
      ...entry,
      compiled: compilePaths(entry.paths),
    })),
    areas: definition.areas.map((area) => {
      const wordToTopic = new Map();
      for (const topic of area.topics ?? [])
        for (const word of topic.words)
          if (!wordToTopic.has(word)) wordToTopic.set(word, topic.id);
      return {
        ...area,
        compiled: compilePaths(area.paths),
        strip: new Set([area.id, ...(area.strip ?? [])]),
        wordToTopic,
      };
    }),
  };
}

export function loadDefinition(base = root) {
  return compileDefinition(
    JSON.parse(readFileSync(resolve(base, definitionPath), 'utf8')),
  );
}

// パスの先頭にある「置き場所の名前」。話題を決める語から外す。
const STRUCTURE_WORDS = new Set([
  'app',
  'api',
  'lib',
  'components',
  'tests',
  'test',
  'scripts',
  'docs',
  'services',
  'data',
  'public',
  'toolkits',
  'codex',
  'tasks',
  'design',
  'contracts',
  'validation',
  'fixtures',
  'helpers',
  'src',
  'spec',
  'sites',
  'systems',
  'android',
  'examples',
]);

export function topicOf(path, area) {
  if (!area.wordToTopic.size) return null;
  const tokens = path
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  // 先頭の「置き場所の名前」と番号を飛ばし、続く「役割の名前」を飛ばす。
  // その後ろにある app・data などは、置き場所ではなく話題の語として読む。
  let start = 0;
  while (
    start < tokens.length &&
    (STRUCTURE_WORDS.has(tokens[start]) || /^\d+$/.test(tokens[start]))
  )
    start += 1;
  while (
    start < tokens.length &&
    (area.strip.has(tokens[start]) || /^\d+$/.test(tokens[start]))
  )
    start += 1;
  // 左から順に見て、最初に当たった語の話題にする。2 語の組（device-repair など）を先に試す。
  for (let index = start; index < tokens.length; index += 1) {
    const topic =
      area.wordToTopic.get(`${tokens[index]}-${tokens[index + 1]}`) ??
      area.wordToTopic.get(tokens[index]);
    if (topic) return topic;
  }
  return 'other';
}

export function classify(path, definition) {
  for (const entry of definition.skip)
    if (entry.compiled.some(({ pattern }) => pattern.test(path)))
      return { type: 'skip', id: entry.id };
  for (const area of definition.areas)
    if (area.compiled.some(({ pattern }) => pattern.test(path)))
      return { type: 'area', id: area.id, topic: topicOf(path, area) };
  return { type: 'none' };
}

const ASSET_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'avif',
  'ico',
  'icns',
  'svg',
  'mp4',
  'mov',
  'webm',
  'mp3',
  'wav',
  'pdf',
  'zip',
  'gz',
  'docx',
  'xlsx',
  'pptx',
  'otf',
  'ttf',
  'woff',
  'woff2',
  'apk',
  'bin',
  'wasm',
  'glb',
  'jar',
  'keystore',
  'der',
  'pem',
]);
const extensionOf = (path) =>
  (/\.([A-Za-z0-9]+)$/.exec(path)?.[1] ?? '').toLowerCase();
export const isAsset = (path) => ASSET_EXTENSIONS.has(extensionOf(path));

const LAYERS = [
  ['design', '設計'],
  ['task', '作業票'],
  ['page', '画面'],
  ['api', 'API'],
  ['component', '部品'],
  ['lib', '中身'],
  ['test', '試験'],
  ['script', '道具'],
  ['data', 'データ'],
  ['other', 'その他'],
  ['asset', '素材'],
];
const LAYER_LABEL = new Map(LAYERS);

export function layerOf(path) {
  if (isAsset(path)) return 'asset';
  if (
    /(^|\/)(tests?|__tests__|fixtures)\//.test(path) ||
    /\.test\.[a-z]+$/.test(path) ||
    /(^|\/)test_[^/]+\.py$/.test(path)
  )
    return 'test';
  if (path.startsWith('codex/tasks/')) return 'task';
  if (path.startsWith('docs/') || /\.(md|mdx|txt)$/.test(path)) return 'design';
  if (path.startsWith('app/api/')) return 'api';
  if (path.startsWith('app/')) return 'page';
  if (path.startsWith('components/')) return 'component';
  if (path.startsWith('lib/')) return 'lib';
  if (path.startsWith('scripts/')) return 'script';
  if (
    /^(data|public|contracts|drizzle[^/]*)\//.test(path) ||
    /\.(json|jsonl|sql|csv|toml|ya?ml)$/.test(path)
  )
    return 'data';
  return 'other';
}

export function trackedFiles(base = root) {
  try {
    return execFileSync('git', ['ls-files', '-z'], {
      cwd: base,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
      .split('\0')
      .filter(Boolean);
  } catch {
    // Git の無い所（配布物の展開先など）では、フォルダを歩いて集める。
    const found = [];
    const walk = (dir) => {
      for (const entry of readdirSync(resolve(base, dir), {
        withFileTypes: true,
      })) {
        if (
          dir === '' &&
          ['.git', 'node_modules', 'work', 'dist'].includes(entry.name)
        )
          continue;
        const path = dir ? `${dir}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(path);
        else found.push(path);
      }
    };
    walk('');
    return found.sort((left, right) => left.localeCompare(right));
  }
}

// ---------- ファイル 1 つの説明と行範囲 ----------

const clip = (text, length = 96) =>
  text.length > length ? `${text.slice(0, length - 1)}…` : text;

const formatSize = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)}MB`
    : `${Math.max(1, Math.round(bytes / 1024))}KB`;

// ファイルを 1 回だけ開き、大きさと中身を同じ物から読む。
// 「あるか確かめる → 後で読む」の 2 段にすると、その間に別の物へ替わる隙ができるため。
// 無い時・ファイルでない時は null を返す。
function withOpenFile(absolute, read) {
  let descriptor;
  try {
    descriptor = openSync(absolute, 'r');
  } catch {
    return null;
  }
  try {
    const stats = fstatSync(descriptor);
    return stats.isFile() ? read(descriptor, stats.size) : null;
  } finally {
    closeSync(descriptor);
  }
}

const sizeOf = (absolute) => withOpenFile(absolute, (_, size) => size) ?? 0;

function readText(path, base = root) {
  return withOpenFile(resolve(base, path), (descriptor, size) => {
    if (isAsset(path) || size > 4 * 1024 * 1024) return { size, text: null };
    const buffer = readFileSync(descriptor);
    if (buffer.subarray(0, 8000).includes(0)) return { size, text: null };
    return { size, text: buffer.toString('utf8') };
  });
}

const EXPORT_PATTERN =
  /^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+([A-Za-z0-9_$]+)/;

export function summarize(path, text) {
  const lines = text.split('\n', 240);
  const extension = extensionOf(path);
  if (['md', 'mdx'].includes(extension)) {
    const heading = lines.find((line) => /^#{1,3}\s/.test(line));
    return heading ? clip(heading.replace(/^#+\s*/, '')) : '';
  }
  if (extension === 'json') {
    if (text.length > 400_000) return '';
    try {
      const value = JSON.parse(text);
      if (Array.isArray(value)) return `配列 ${value.length} 件`;
      return clip(`キー: ${Object.keys(value).slice(0, 6).join(', ')}`);
    } catch {
      return '';
    }
  }
  const comment = /^\s*(?:\/\/+|\/\*+|\*|#(?!!)|--)\s?(.*)$/;
  for (const line of lines.slice(0, 12)) {
    if (!line.trim() || line.startsWith('#!')) continue;
    const match = comment.exec(line);
    if (!match) break;
    const body = match[1].replace(/\*\/\s*$/, '').trim();
    if (body && !/^(eslint|oxlint|@ts-|prettier|biome)/.test(body))
      return clip(body);
  }
  const names = [];
  for (const line of lines) {
    const match = EXPORT_PATTERN.exec(line);
    if (match && !names.includes(match[1])) names.push(match[1]);
    if (names.length >= 5) break;
  }
  if (names.length) return clip(`export: ${names.join(', ')}`);
  for (const line of lines) {
    const match = /^(?:void\s+)?(?:test|it|describe)\(\s*['"`](.+?)['"`]/.exec(
      line,
    );
    if (match) return clip(`試験: ${match[1]}`);
  }
  return '';
}

export function describeFile(path, base = root) {
  const read = readText(path, base);
  if (!read) return { path, missing: true };
  if (read.text === null) return { path, size: read.size };
  const lineCount =
    read.text.split('\n').length - (read.text.endsWith('\n') ? 1 : 0);
  return {
    path,
    size: read.size,
    lines: lineCount,
    summary: summarize(path, read.text),
  };
}

const CODE_ENTRY = [
  /^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+([A-Za-z0-9_$]+)/,
  /^(?:async\s+)?function\*?\s+([A-Za-z0-9_$]+)/,
  /^class\s+([A-Za-z0-9_$]+)/,
  /^(?:async\s+)?def\s+([A-Za-z0-9_]+)/,
  /^(?:(?:public|private|internal|open|data|sealed|abstract)\s+)*(?:fun|object|interface|class)\s+([A-Za-z0-9_.<>]+)/,
  /^CREATE\s+(?:TABLE|INDEX|UNIQUE INDEX|VIEW|TRIGGER)\s+(?:IF NOT EXISTS\s+)?[`"]?([A-Za-z0-9_]+)/i,
  /^void\s+test\(\s*['"`](.+?)['"`]/,
  /^test\(\s*['"`](.+?)['"`]/,
];

// 見出し（文書）か、先頭の宣言（コード）を、行の範囲つきで返す。
export function outlineOf(path, text, { depth = 3 } = {}) {
  const lines = text.split('\n');
  const extension = extensionOf(path);
  const entries = [];
  if (['md', 'mdx', 'txt'].includes(extension)) {
    let fenced = false;
    lines.forEach((line, index) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      if (fenced) return;
      const match = /^(#{1,6})\s+(.*)$/.exec(line);
      if (match && match[1].length <= depth)
        entries.push({
          line: index + 1,
          level: match[1].length,
          title: match[2].trim(),
        });
    });
  } else if (extension === 'json') {
    try {
      const value = JSON.parse(text);
      if (Array.isArray(value))
        return { lines: lines.length, entries: [], array: value.length };
      if (value && typeof value === 'object')
        return {
          lines: lines.length,
          entries: [],
          keys: Object.entries(value).map(([key, item]) => ({
            key,
            kind: Array.isArray(item) ? `配列 ${item.length} 件` : typeof item,
            size: JSON.stringify(item ?? null).length,
          })),
        };
    } catch {
      // 壊れた JSON は、行の範囲なしで返す。
    }
  } else {
    lines.forEach((line, index) => {
      for (const pattern of CODE_ENTRY) {
        const match = pattern.exec(line);
        if (match) {
          entries.push({
            line: index + 1,
            level: 1,
            title: clip(line.trim(), 110),
          });
          break;
        }
      }
    });
  }
  // 節の終わり = 同じ深さ以上の次の見出しの前の行。
  const lastLine = lines.length - (text.endsWith('\n') ? 1 : 0);
  const lineBytes = lines.map((line) => Buffer.byteLength(line) + 1);
  entries.forEach((entry, index) => {
    const next = entries
      .slice(index + 1)
      .find((candidate) => candidate.level <= entry.level);
    entry.end = next ? next.line - 1 : lastLine;
    entry.bytes = lineBytes
      .slice(entry.line - 1, entry.end)
      .reduce((sum, value) => sum + value, 0);
  });
  return { lines: lines.length, entries };
}

// ---------- 一覧の組み立て ----------

function collect(definition, files) {
  const byArea = new Map(definition.areas.map((area) => [area.id, []]));
  const bySkip = new Map(definition.skip.map((entry) => [entry.id, []]));
  const none = [];
  for (const path of files) {
    const found = classify(path, definition);
    if (found.type === 'area')
      byArea
        .get(found.id)
        .push({ path, topic: found.topic, layer: layerOf(path) });
    else if (found.type === 'skip') bySkip.get(found.id).push(path);
    else none.push(path);
  }
  return { byArea, bySkip, none };
}

function layerCounts(entries) {
  const counts = new Map();
  for (const { layer } of entries)
    counts.set(layer, (counts.get(layer) ?? 0) + 1);
  return LAYERS.filter(([id]) => counts.has(id))
    .map(([id, label]) => `${label} ${counts.get(id)}`)
    .join('・');
}

// 話題の一覧に出す短い数え方（設計・コード・試験）。
function groupCounts(entries) {
  const count = (layers) =>
    entries.filter(({ layer }) => layers.includes(layer)).length;
  const parts = [
    ['設計', count(['design', 'task'])],
    ['コード', count(['page', 'api', 'component', 'lib', 'script', 'other'])],
    ['試験', count(['test'])],
    ['データ', count(['data'])],
  ].filter(([, value]) => value);
  return parts.map(([label, value]) => `${label} ${value}`).join('・');
}

export function renderIndex(definition, files) {
  const { byArea, bySkip, none } = collect(definition, files);
  const out = ['# 役割の一覧（次は: node scripts/map.mjs <役割>）', ''];
  for (const area of definition.areas)
    out.push(`${area.id}  ${area.name}  ${byArea.get(area.id).length} 件`);
  out.push('', '開かない物（検索にも当たらない物は .ignore に入っている）');
  for (const entry of definition.skip)
    out.push(`${entry.id}  ${entry.name}  ${bySkip.get(entry.id).length} 件`);
  out.push(
    '',
    `どの役割にも入っていない: ${none.length} 件（node scripts/map.mjs unmapped）`,
  );
  return out.join('\n');
}

function filterEntries(entries, options) {
  const wanted = new Set();
  if (options.docs) ['design', 'task'].forEach((id) => wanted.add(id));
  if (options.code)
    ['page', 'api', 'component', 'lib', 'script', 'other'].forEach((id) =>
      wanted.add(id),
    );
  if (options.tests) wanted.add('test');
  if (options.data) wanted.add('data');
  if (options.assets) wanted.add('asset');
  return entries.filter(({ path, layer }) => {
    if (wanted.size ? !wanted.has(layer) : layer === 'asset') return false;
    return options.words.every((word) => path.toLowerCase().includes(word));
  });
}

function renderFiles(entries, options, base) {
  const out = [];
  const limit = options.all ? Infinity : ROW_LIMIT;
  let shown = 0;
  for (const [layer, label] of LAYERS) {
    const rows = entries.filter((entry) => entry.layer === layer);
    if (!rows.length) continue;
    out.push('', `${label}（${rows.length}）`);
    for (const { path } of rows) {
      if (shown >= limit) break;
      shown += 1;
      const info = describeFile(path, base);
      const size =
        info.lines === undefined
          ? formatSize(info.size ?? 0)
          : `${info.lines}行${info.size >= BIG_DOC_BYTES && layer === 'design' ? `・${formatSize(info.size)}・大` : ''}`;
      out.push(`  ${path}  ${size}${info.summary ? `  ${info.summary}` : ''}`);
    }
  }
  if (entries.length > shown)
    out.push(
      '',
      `… 残り ${entries.length - shown} 件。語を足して絞るか（例: 末尾に store）、--all で全部出す。`,
    );
  return out;
}

function testCommand(entries) {
  const tests = entries
    .filter(({ path }) => /^tests\/[^/]+\.test\.mjs$/.test(path))
    .map(({ path }) => path);
  if (!tests.length) return [];
  const shown =
    tests.length <= 6
      ? tests.join(' ')
      : `${tests.slice(0, 6).join(' ')} …（ほか ${tests.length - 6} 本）`;
  return [
    '',
    'この範囲の試験だけ回す（全部の試験を回さない）:',
    `  node --experimental-strip-types --test ${shown}`,
  ];
}

export function renderArea(
  definition,
  files,
  areaId,
  topicId,
  options,
  base = root,
) {
  const area = definition.areas.find((item) => item.id === areaId);
  if (!area) return null;
  const all = collect(definition, files).byArea.get(areaId);
  const topics = area.topics ?? [];
  const out = [];

  if (topicId) {
    const topic = topics.find((item) => item.id === topicId);
    const label =
      topicId === 'other' ? 'その他（話題が決まっていない物）' : topic.name;
    const entries = filterEntries(
      all.filter((entry) => entry.topic === topicId),
      options,
    );
    out.push(`# ${area.id} / ${topicId} — ${label}`);
    out.push(`${entries.length} 件（${layerCounts(entries)}）`);
    if (topic?.design?.length) {
      out.push('', 'この話題の設計の正本');
      for (const path of topic.design) out.push(`  ${path}`);
    }
    if (topic?.notes?.length) {
      out.push('', 'メモ');
      for (const note of topic.notes) out.push(`  - ${note}`);
    }
    out.push(...renderFiles(entries, options, base), ...testCommand(entries));
    out.push(
      '',
      '大きいファイルは全部読まない: node scripts/map.mjs outline <file> で行範囲を見て、その範囲だけ読む。',
    );
    return out.join('\n');
  }

  const narrowed = options.words.length > 0 || options.flagged;
  out.push(`# ${area.id} — ${area.name}`);
  if (!narrowed) {
    out.push(area.summary);
    out.push(`${all.length} 件（${layerCounts(all)}）`);
    out.push('', '設計の正本（大きい物は outline で節を選ぶ）');
    for (const path of area.design) {
      const size = sizeOf(resolve(base, path));
      out.push(
        `  ${path}  ${formatSize(size)}${size >= BIG_DOC_BYTES ? '・大' : ''}`,
      );
    }
    if (area.verify?.length) out.push('', `検証: ${area.verify.join(' / ')}`);
    if (area.notes?.length) {
      out.push('', 'メモ');
      for (const note of area.notes) out.push(`  - ${note}`);
    }
  }

  const useTopics = topics.length && !narrowed;
  if (useTopics) {
    out.push('', `話題（次は: node scripts/map.mjs ${area.id} <話題>）`);
    for (const topic of [
      ...topics,
      { id: 'other', name: 'その他（話題が決まっていない物）' },
    ]) {
      const entries = all.filter((entry) => entry.topic === topic.id);
      if (!entries.length) continue;
      out.push(`  ${topic.id}  ${topic.name}  ${groupCounts(entries)}`);
    }
    return out.join('\n');
  }

  const entries = filterEntries(all, options);
  if (entries.length > ROW_LIMIT && !options.all && !options.words.length) {
    // 多い時は、フォルダごとの件数だけを出す。
    const folders = new Map();
    for (const { path } of entries) {
      const parts = path.split('/');
      const key =
        parts.length > 3
          ? parts.slice(0, 3).join('/')
          : parts.slice(0, -1).join('/') || '(ルート)';
      folders.set(key, (folders.get(key) ?? 0) + 1);
    }
    out.push(
      '',
      `ファイルが ${entries.length} 件あるので、置き場所ごとの件数だけ出す。`,
    );
    out.push(
      `次は語で絞る（例: node scripts/map.mjs ${area.id} <フォルダ名や語>）。`,
    );
    for (const [folder, count] of [...folders]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60))
      out.push(`  ${folder}  ${count} 件`);
    return out.join('\n');
  }
  out.push(...renderFiles(entries, options, base), ...testCommand(entries));
  return out.join('\n');
}

export function renderOutline(path, options, base = root) {
  const read = readText(path, base);
  if (!read) return `見つからない: ${path}`;
  if (read.text === null)
    return `${path} は、大きすぎる（4MB 超）か、文字のファイルではない（${formatSize(read.size)}）。JSON なら jq で要る所だけ取り出す。`;
  const lines = read.text.split('\n');
  const lineCount = lines.length - (read.text.endsWith('\n') ? 1 : 0);
  const out = [`# ${path}  ${lineCount}行・${formatSize(read.size)}`];
  if (options.grep) {
    const needle = options.grep.toLowerCase();
    const hits = [];
    lines.forEach((line, index) => {
      if (line.toLowerCase().includes(needle))
        hits.push(`  L${index + 1}  ${clip(line.trim(), 150)}`);
    });
    out.push(`「${options.grep}」がある行: ${hits.length} 件`);
    out.push(...hits.slice(0, options.all ? Infinity : 60));
    if (hits.length > 60 && !options.all)
      out.push(`  … 残り ${hits.length - 60} 件（--all）`);
    return out.join('\n');
  }
  const outline = outlineOf(path, read.text, { depth: options.depth });
  if (outline.array !== undefined) {
    out.push(
      `一番上は配列（${outline.array} 件）。全部読まず、jq '.[0]' で 1 件の形を見て、jq で要る物だけ取り出す。`,
    );
    return out.join('\n');
  }
  if (outline.keys) {
    out.push('一番上のキー（大きい JSON は jq で要る所だけ取り出す）');
    for (const { key, kind, size } of outline.keys)
      out.push(`  ${key}  ${kind}・${formatSize(size)}`);
    return out.join('\n');
  }
  if (!outline.entries.length) {
    out.push(
      '見出しや宣言が見つからない。--grep=語 で行を探すか、行の範囲を決めて読む。',
    );
    return out.join('\n');
  }
  out.push(
    '読む時は、下の行の範囲だけを読む（例: Read の offset と limit、sed -n "561,757p"）。',
  );
  const limit = options.all ? Infinity : 160;
  for (const entry of outline.entries.slice(0, limit)) {
    const indent = '  '.repeat(entry.level);
    out.push(
      `${indent}L${entry.line}-${entry.end}（${formatSize(entry.bytes)}）  ${clip(entry.title, 110)}`,
    );
  }
  if (outline.entries.length > limit)
    out.push(
      `  … 残り ${outline.entries.length - limit} 件（--all か --depth=2）`,
    );
  return out.join('\n');
}

export function renderWhere(definition, files, query) {
  const out = [];
  const needle = query.toLowerCase();
  const describe = (path) => {
    const found = classify(path, definition);
    if (found.type === 'area')
      return `${found.id}${found.topic ? ` / ${found.topic}` : ''}（${LAYER_LABEL.get(layerOf(path))}）`;
    if (found.type === 'skip') return `開かない物: ${found.id}`;
    return 'どの役割にも入っていない';
  };
  if (files.includes(query)) {
    const found = classify(query, definition);
    out.push(`${query} → ${describe(query)}`);
    if (found.type === 'area')
      out.push(
        `同じ範囲を見る: node scripts/map.mjs ${found.id}${found.topic ? ` ${found.topic}` : ''}`,
      );
    return out.join('\n');
  }
  const named = [];
  for (const area of definition.areas) {
    if (
      [area.id, area.name, area.summary, ...(area.also ?? [])].some((text) =>
        text.toLowerCase().includes(needle),
      )
    )
      named.push(`  ${area.id}  ${area.name}`);
    for (const topic of area.topics ?? [])
      if (
        topic.id === needle ||
        topic.name.toLowerCase().includes(needle) ||
        topic.words.includes(needle) ||
        (topic.also ?? []).some((text) => text.toLowerCase().includes(needle))
      )
        named.push(`  ${area.id} ${topic.id}  ${topic.name}`);
  }
  out.push(`# 「${query}」`);
  if (named.length)
    out.push(
      '名前が合う役割・話題（node scripts/map.mjs <役割> <話題>）',
      ...named,
    );
  const groups = new Map();
  const hits = [];
  for (const path of files) {
    if (!path.toLowerCase().includes(needle)) continue;
    const found = classify(path, definition);
    if (found.type === 'skip') continue;
    const key =
      found.type === 'area'
        ? `${found.id}${found.topic ? ` ${found.topic}` : ''}`
        : '(役割なし)';
    groups.set(key, (groups.get(key) ?? 0) + 1);
    hits.push(path);
  }
  if (hits.length) {
    out.push('', `パスに「${query}」を含むファイル: ${hits.length} 件`);
    for (const [key, count] of [...groups]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12))
      out.push(`  ${key}  ${count} 件`);
    out.push('', ...hits.slice(0, 30).map((path) => `  ${path}`));
    if (hits.length > 30)
      out.push(`  … 残り ${hits.length - 30} 件（上の役割・話題の一覧で見る）`);
  }
  if (!named.length && !hits.length)
    out.push(
      '名前にもパスにも無い。中身を探す時は、役割のパスに絞って rg を使う（例: rg -n "語" lib/noah-*.ts）。',
    );
  return out.join('\n');
}

export function renderUnmapped(definition, files) {
  const { none } = collect(definition, files);
  const folders = new Map();
  for (const path of none) {
    const parts = path.split('/');
    const key =
      parts.length > 2
        ? parts.slice(0, 2).join('/')
        : parts.length > 1
          ? parts[0]
          : '(ルート)';
    if (!folders.has(key)) folders.set(key, []);
    folders.get(key).push(path);
  }
  const out = [`# どの役割にも入っていないファイル: ${none.length} 件`];
  for (const [folder, paths] of [...folders]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 80))
    out.push(
      `  ${folder}  ${paths.length} 件  例: ${paths.slice(0, 3).join(', ')}`,
    );
  return out.join('\n');
}

// ---------- 定義から作る文書（AGENTS.md・09・.ignore） ----------

export function renderAgentsTable(definition) {
  return [
    '| 役割 | 何が入っているか |',
    '| --- | --- |',
    ...definition.areas.map((area) => `| \`${area.id}\` | ${area.name} |`),
  ].join('\n');
}

export function renderLayoutTable(definition) {
  const code = (items) => items.map((item) => `\`${item}\``).join(', ');
  // 場所は主な 4 つだけ出す。全部のパスは定義（data/repo-areas.json）にある。
  const places = (paths) =>
    `${code(paths.slice(0, 4))}${paths.length > 4 ? ` ほか ${paths.length - 4}` : ''}`;
  return [
    '| 役割 | 何 | 設計の正本 | 主な場所 | 話題 | 検証 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...definition.areas.map(
      (area) =>
        `| \`${area.id}\` | ${area.name} | ${area.design.join(', ') || '—'} | ${places(area.paths)} | ${(area.topics ?? []).map((topic) => topic.id).join(' ') || '—'} | ${area.verify?.length ? code(area.verify) : '—'} |`,
    ),
  ].join('\n');
}

export function renderIgnore(definition) {
  const out = [
    '# ripgrep / fd / Codex / Claude の既定の検索から外す（git には残る）。',
    '# このファイルは data/repo-areas.json の skip（search: false）から作る。',
    '# 直す時は定義を直して `npm run map:sync`。読む時はパスを指定するか --no-ignore を付ける。',
  ];
  for (const entry of definition.skip) {
    if (entry.search !== false) continue;
    out.push('', `# ${entry.name}`);
    // .ignore は gitignore と同じ書き方。フォルダは末尾の /** を / にする。
    for (const glob of entry.paths)
      out.push(glob.endsWith('/**') ? glob.slice(0, -2) : glob);
  }
  return `${out.join('\n')}\n`;
}

const GENERATED_BLOCKS = [
  { file: 'AGENTS.md', name: 'map:areas', render: renderAgentsTable },
  {
    file: 'docs/structure/09-repo-layout.md',
    name: 'map:layout',
    render: renderLayoutTable,
  },
];

function replaceBlock(text, name, body) {
  const start = `<!-- ${name}:start -->`;
  const end = `<!-- ${name}:end -->`;
  const from = text.indexOf(start);
  const to = text.indexOf(end);
  if (from < 0 || to < from) return null;
  return `${text.slice(0, from + start.length)}\n${body}\n${text.slice(to)}`;
}

export function syncDocuments(definition, base = root, write = true) {
  const stale = [];
  for (const { file, name, render } of GENERATED_BLOCKS) {
    const absolute = resolve(base, file);
    const current = readFileSync(absolute, 'utf8');
    const next = replaceBlock(current, name, render(definition));
    if (next === null)
      stale.push(
        `${file}: <!-- ${name}:start --> と <!-- ${name}:end --> がありません`,
      );
    else if (next !== current) {
      stale.push(`${file}: 役割の表が定義と違います`);
      if (write) writeFileSync(absolute, next);
    }
  }
  const ignorePath = resolve(base, '.ignore');
  const ignore = renderIgnore(definition);
  let currentIgnore = null;
  try {
    currentIgnore = readFileSync(ignorePath, 'utf8');
  } catch {
    // .ignore が無い時は、新しく作る。
  }
  if (currentIgnore !== ignore) {
    stale.push('.ignore: 検索から外す一覧が定義と違います');
    if (write) writeFileSync(ignorePath, ignore);
  }
  return stale;
}

// ---------- 検査 ----------

const TEXT_EXTENSIONS = new Set([
  'json',
  'jsonl',
  'svg',
  'html',
  'htm',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'css',
  'md',
  'txt',
  'csv',
  'xml',
  'yml',
  'yaml',
  'toml',
  'sql',
  'map',
]);

export function checkDefinition(definition, files, base = root) {
  const problems = [];
  if (definition.schema !== 'rock-repo-areas/1')
    problems.push('schema が rock-repo-areas/1 ではありません');
  const ids = new Set();
  for (const item of [...definition.areas, ...definition.skip]) {
    if (!/^[a-z][a-z0-9-]*$/.test(item.id))
      problems.push(`id が不正です: ${item.id}`);
    if (ids.has(item.id)) problems.push(`id が重複しています: ${item.id}`);
    ids.add(item.id);
    if (!item.name?.trim()) problems.push(`${item.id}: name がありません`);
    for (const { glob, pattern } of item.compiled)
      if (!files.some((path) => pattern.test(path)))
        problems.push(
          `${item.id}: どのファイルにも当たらないパスです（古い定義）: ${glob}`,
        );
  }
  for (const area of definition.areas) {
    if (!area.summary?.trim())
      problems.push(`${area.id}: summary がありません`);
    const documents = [
      ...area.design,
      ...(area.topics ?? []).flatMap((topic) => topic.design ?? []),
    ];
    for (const path of documents)
      if (!files.includes(path))
        problems.push(`${area.id}: 設計の正本がありません: ${path}`);
    const topicIds = new Set();
    const words = new Map();
    for (const topic of area.topics ?? []) {
      if (
        topic.id === 'other' ||
        !/^[a-z][a-z0-9-]*$/.test(topic.id) ||
        topicIds.has(topic.id)
      )
        problems.push(`${area.id}: 話題の id が不正か重複です: ${topic.id}`);
      topicIds.add(topic.id);
      for (const word of topic.words) {
        if (words.has(word))
          problems.push(
            `${area.id}: 語「${word}」が ${words.get(word)} と ${topic.id} の両方にあります`,
          );
        words.set(word, topic.id);
      }
    }
  }
  const { byArea, bySkip, none } = collect(definition, files);
  for (const area of definition.areas) {
    if (!byArea.get(area.id).length)
      problems.push(`${area.id}: ファイルが 1 件もありません`);
    for (const topic of area.topics ?? [])
      if (!byArea.get(area.id).some((entry) => entry.topic === topic.id))
        problems.push(
          `${area.id}: 話題 ${topic.id} にファイルが 1 件もありません`,
        );
  }
  const limit = definition.maxUnmappedPercent ?? 3;
  const percent = (none.length / files.length) * 100;
  if (percent > limit)
    problems.push(
      `どの役割にも入っていないファイルが ${percent.toFixed(1)}% あります（上限 ${limit}%）。node scripts/map.mjs unmapped で見て、定義に足してください`,
    );

  // 1 行が巨大なファイルが検索に当たると、結果が数 MB になる。検索から外れている事を確かめる。
  const searchSkipped = definition.skip.filter(
    (entry) => entry.search === false,
  );
  for (const path of files) {
    if (!TEXT_EXTENSIONS.has(extensionOf(path))) continue;
    if (
      searchSkipped.some((entry) =>
        entry.compiled.some(({ pattern }) => pattern.test(path)),
      )
    )
      continue;
    const longest =
      withOpenFile(resolve(base, path), (descriptor, size) =>
        size < LONG_LINE_CHARS
          ? 0
          : readFileSync(descriptor, 'utf8')
              .split('\n')
              .reduce((max, line) => Math.max(max, line.length), 0),
      ) ?? 0;
    if (longest >= LONG_LINE_CHARS)
      problems.push(
        `${path}: 1 行が ${longest.toLocaleString('en-US')} 文字あります。検索に当たると結果が巨大になるので、${definitionPath} の skip「big-data」の paths に足して npm run map:sync を実行してください`,
      );
  }

  problems.push(
    ...syncDocuments(definition, base, false).map(
      (line) => `${line}（npm run map:sync で直す）`,
    ),
  );
  const agentLines = readFileSync(resolve(base, 'AGENTS.md'), 'utf8').split(
    '\n',
  ).length;
  if (agentLines > AGENTS_LINE_LIMIT)
    problems.push(
      `AGENTS.md が ${agentLines} 行あります（上限 ${AGENTS_LINE_LIMIT} 行。毎回読み込まれるので短く保つ）`,
    );

  const mapped = [...byArea.values()].reduce(
    (sum, entries) => sum + entries.length,
    0,
  );
  const skipped = [...bySkip.values()].reduce(
    (sum, entries) => sum + entries.length,
    0,
  );
  return {
    problems,
    summary: `repo map: 役割 ${definition.areas.length}、役割に入るファイル ${mapped}、開かない物 ${skipped}、役割なし ${none.length}（${percent.toFixed(1)}%）`,
  };
}

// ---------- 入口 ----------

function parseArguments(argv) {
  const options = { words: [], depth: 3 };
  const positional = [];
  for (const argument of argv) {
    if (argument.startsWith('--grep=')) options.grep = argument.slice(7);
    else if (argument.startsWith('--depth='))
      options.depth = Number(argument.slice(8)) || 3;
    else if (argument.startsWith('--')) {
      options[argument.slice(2)] = true;
      if (
        ['docs', 'code', 'tests', 'data', 'assets'].includes(argument.slice(2))
      )
        options.flagged = true;
    } else positional.push(argument);
  }
  return { options, positional };
}

function main(argv) {
  const { options, positional } = parseArguments(argv);
  const [command, ...rest] = positional;
  if (command === 'outline') {
    if (!rest[0])
      return fail(
        '使い方: node scripts/map.mjs outline <file> [--grep=語] [--depth=4]',
      );
    return console.log(renderOutline(rest[0], options));
  }
  const definition = loadDefinition();
  const files = trackedFiles();
  if (!command) return console.log(renderIndex(definition, files));
  if (command === 'check') {
    const { problems, summary } = checkDefinition(definition, files);
    if (problems.length)
      return fail(
        `repo map: ${problems.length} 件の問題\n${problems.map((line) => `- ${line}`).join('\n')}`,
      );
    return console.log(summary);
  }
  if (command === 'sync') {
    const changed = syncDocuments(definition);
    return console.log(
      changed.length
        ? `書き直した:\n${changed.map((line) => `- ${line}`).join('\n')}`
        : '変更なし',
    );
  }
  if (command === 'unmapped')
    return console.log(renderUnmapped(definition, files));
  if (command === 'where') {
    if (!rest[0]) return fail('使い方: node scripts/map.mjs where <語|パス>');
    return console.log(renderWhere(definition, files, rest[0]));
  }
  const [areaId, maybeTopic] = command.split('/');
  const area = definition.areas.find((item) => item.id === areaId);
  if (!area)
    return fail(
      `役割「${areaId}」はありません。node scripts/map.mjs で一覧を見るか、node scripts/map.mjs where <語> で探してください。`,
    );
  const candidates = [maybeTopic, ...rest].filter(Boolean);
  const topicIds = new Set([
    ...(area.topics ?? []).map((topic) => topic.id),
    ...(area.topics?.length ? ['other'] : []),
  ]);
  const topicId = topicIds.has(candidates[0]) ? candidates.shift() : null;
  options.words = candidates.map((word) => word.toLowerCase());
  console.log(renderArea(definition, files, areaId, topicId, options));
}

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main(process.argv.slice(2));
