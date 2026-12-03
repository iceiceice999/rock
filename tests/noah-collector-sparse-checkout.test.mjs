import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// クラウドの収集機は、必要なフォルダだけを取り出して動く（.github/workflows/noah-agent-collection.yml の sparse-checkout）。
// 他の試験はリポジトリ全体がそろった所で動くので、取り出していないフォルダを読む変更に気づけない。
// 2026-12-04 に lib/noah-agent-api.ts の読み込み先が変わり、収集機が toolkits/ を読みに行って止まった（ERR_MODULE_NOT_FOUND）。
// この試験は、収集機の入口から辿れる読み込みが、全部取り出すフォルダの中にある事を確かめる。

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const workflowPath = join(root, '.github/workflows/noah-agent-collection.yml');
const entry = 'scripts/noah-cloud-collector.mjs';

// workflow の sparse-checkout の行を読む。今の書き方（ルートのファイル全部、ルートのフォルダを外す行、/フォルダ/、/ファイル）以外が来たら止める。
function sparsePatterns() {
  const lines = readFileSync(workflowPath, 'utf8').split('\n');
  const start = lines.findIndex(line => /^\s+sparse-checkout: \|\s*$/.test(line));
  assert.notEqual(start, -1, 'workflow に sparse-checkout の一覧がありません');
  const indent = /^(\s*)/.exec(lines[start + 1])[1].length;
  const patterns = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.trim()) break;
    if (/^(\s*)/.exec(line)[1].length < indent) break;
    patterns.push(line.trim());
  }
  assert.ok(patterns.length > 0, 'sparse-checkout の一覧が空です');
  return patterns;
}

function allowed(patterns) {
  let rootFiles = false; const folders = []; const files = [];
  for (const pattern of patterns) {
    if (pattern === '/*') rootFiles = true;
    else if (pattern === '!/*/') continue;
    else if (/^\/[^*!]+\/$/.test(pattern)) folders.push(pattern.slice(1));
    else if (/^\/[^*!]+[^/]$/.test(pattern)) files.push(pattern.slice(1));
    else assert.fail(`この試験が知らない sparse-checkout の書き方です: ${pattern}`);
  }
  return path => (rootFiles && !path.includes('/')) || folders.some(folder => path.startsWith(folder)) || files.includes(path);
}

/** 実行時に読む相対パスの読み込みだけを拾う（import type と export type は実行時に読まないので外す）。 */
function runtimeImports(source) {
  const found = [];
  const statement = /(^|[\s;])(import|export)\s+(type\s+)?([^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(statement)) {
    if (match[3]) continue;
    if (match[2] === 'export' && !match[4]) continue;
    found.push(match[5]);
  }
  for (const match of source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) found.push(match[1]);
  return found.filter(specifier => specifier.startsWith('.')).map(specifier => specifier.replace(/[?#].*$/, ''));
}

function resolveFrom(file, specifier) {
  const base = normalize(join(dirname(file), specifier));
  for (const candidate of [base, `${base}.ts`, `${base}.mjs`, `${base}.js`, `${base}.json`, join(base, 'index.ts'), join(base, 'index.mjs')]) {
    const full = join(root, candidate);
    if (existsSync(full) && statSync(full).isFile()) return relative(root, full).split('\\').join('/');
  }
  return relative(root, join(root, base)).split('\\').join('/');
}

void test('the cloud collector only imports files inside its sparse checkout', () => {
  const inside = allowed(sparsePatterns());
  const seen = new Map([[entry, null]]), queue = [entry], outside = [];
  while (queue.length) {
    const file = queue.shift();
    if (!inside(file)) {
      const chain = []; for (let at = file; at; at = seen.get(at)) chain.push(at);
      outside.push(chain.join(' <- '));
      continue;
    }
    const full = join(root, file);
    if (!existsSync(full) || /\.(json|sql)$/.test(file)) continue;
    for (const specifier of runtimeImports(readFileSync(full, 'utf8'))) {
      const next = resolveFrom(file, specifier);
      if (!seen.has(next)) { seen.set(next, file); queue.push(next); }
    }
  }
  assert.ok(seen.size > 10, `収集機の読み込みを辿れていません（${seen.size} 件）`);
  assert.deepEqual(outside, [], `収集機が取り出していないフォルダを読みます。workflow の sparse-checkout に足すか、読み込みを軽くしてください:\n${outside.join('\n')}`);
});

void test('the request body helper stays importable without the Noah agent API', () => {
  const source = readFileSync(join(root, 'lib/noah-collector-checkpoint.ts'), 'utf8');
  assert.doesNotMatch(source, /from '\.\/noah-agent-api\.ts'/, '収集機の保存は lib/noah-bounded-body.ts から読む');
});
