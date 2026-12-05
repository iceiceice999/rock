#!/usr/bin/env node
/**
 * Agent のキャラクターの動画モデルを、本人の Mac に入れる道具（task 150）。
 * 本人の指示（2026-12-04）「動画をいつでも作れる状態にしといてほしい」「もっと軽いやつ…蒸留された…すごい軽いモデル」。
 *
 * 入れる物（全部 work/runtime-state/noah-character-video/ の下。.gitignore 済み）:
 * - FastVideo（https://github.com/hao-ai-lab/FastVideo、Apache-2.0）を、読んで確かめたコミットに固定して取る。
 * - Python 3.12 の venv に、公式の手順（uv pip install -e ".[mlx]"）で入れる。**配布元の Python のプログラムを、この Mac で動かす事になる。**
 * - FastMetal-1.3B-QAD の 17 ファイル（約 13.4GB）と、RIFE 4.25 の 2 ファイルを、版を固定して取り、全部の sha256 とバイトを確かめる。
 * - 最後に ready.json を書く。scripts/noah-character-video.mjs は、ready.json がある時だけ動く。
 *
 * 使い方（本人の Mac のリポジトリで）: node --experimental-strip-types scripts/noah-character-video-setup.mjs [--check] [--weights-only]
 *   --check: 入っている物の sha256 とバイトを確かめるだけ（取らない・入れない）。
 *   --weights-only: 重みだけ取る（FastVideo と venv は入れない）。
 * 要る物: Apple Silicon・macOS 14 以上・メモリ 16GB 以上・空き 20GB 以上・git・uv（brew install uv）・ffmpeg（brew install ffmpeg）。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import { totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { NOAH_CHARACTER_RIFE, NOAH_CHARACTER_VIDEO_MODELS, noahCharacterVideoBytes, noahCharacterVideoProblems } from '../lib/noah-character-video.ts';
import { NOAH_CHARACTER_HOME } from './noah-character-video.mjs';

const GiB = 1024 ** 3;
const fail = (code, message) => Object.assign(new Error(message), { code });

/** この Mac に入れてよいかを見る。入れられない理由（日本語）を返す。空なら入れてよい。 */
export function noahCharacterSetupProblems({ platform, arch, macos, memoryBytes, freeBytes, model = NOAH_CHARACTER_VIDEO_MODELS[0], needFreeGiB = 20 }) {
  const problems = noahCharacterVideoProblems(model, { platform, arch, macos, memoryGiB: memoryBytes / GiB + 0.01 });
  if (!(freeBytes >= needFreeGiB * GiB)) problems.push(`空き容量が ${needFreeGiB}GB 以上要ります（モデル ${(noahCharacterVideoBytes(model) / GiB).toFixed(1)}GB と Python の部品）。`);
  return problems;
}

/** 取る物の一覧（URL・置く所・バイト・sha256）。版を固定した URL だけ。 */
export function noahCharacterDownloads(home = NOAH_CHARACTER_HOME, model = NOAH_CHARACTER_VIDEO_MODELS[0]) {
  return [
    ...model.files.map((item) => ({ url: `https://huggingface.co/${model.repo}/resolve/${model.revision}/${item.path}`, path: join(home, 'models', model.id, item.path), bytes: item.bytes, sha256: item.sha256 })),
    ...NOAH_CHARACTER_RIFE.files.map((item) => ({ url: `https://huggingface.co/${NOAH_CHARACTER_RIFE.repo}/resolve/${NOAH_CHARACTER_RIFE.revision}/${item.path}`, path: join(home, 'models', 'rife-4.25', item.path), bytes: item.bytes, sha256: item.sha256 })),
  ];
}

/** ファイルの大きさと sha256 が合うか。 */
export async function verifyNoahCharacterFile(path, { bytes, sha256 }) {
  if (!existsSync(path) || statSync(path).size !== bytes) return false;
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex') === sha256;
}

/** 1 つ取る。途中で止まった時は .part の続きから取る。取り終えたら確かめ、合わなければ消して止める。 */
export async function downloadNoahCharacterFile(item, { fetcher = fetch, log = () => {} } = {}) {
  if (await verifyNoahCharacterFile(item.path, item)) return 'kept';
  mkdirSync(dirname(item.path), { recursive: true });
  const part = `${item.path}.part`;
  let have = existsSync(part) ? statSync(part).size : 0;
  if (have > item.bytes) have = 0;
  const response = await fetcher(item.url, { headers: have ? { Range: `bytes=${have}-` } : {}, redirect: 'follow' });
  if (!response.ok || !response.body) throw fail('download_failed', `取れませんでした（${response.status}）: ${item.url}`);
  const resumed = have > 0 && response.status === 206;
  log(`${resumed ? '続きから' : '最初から'}: ${item.path}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(part, { flags: resumed ? 'a' : 'w' }));
  renameSync(part, item.path);
  if (!(await verifyNoahCharacterFile(item.path, item))) {
    renameSync(item.path, `${item.path}.bad`);
    throw fail('hash_mismatch', `大きさか sha256 が合いません。${item.path}.bad に退けました。`);
  }
  return 'downloaded';
}

function run(command, args, options = {}) {
  const out = execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 16 * 1024 * 1024, ...options });
  return typeof out === 'string' ? out.trim() : '';
}

/** FastVideo を固定したコミットで取り、venv に入れる。 */
function installRuntime(home, model, log) {
  const checkout = join(home, 'FastVideo');
  if (!existsSync(join(checkout, '.git'))) {
    mkdirSync(checkout, { recursive: true });
    run('git', ['init', '-q'], { cwd: checkout });
    run('git', ['remote', 'add', 'origin', model.runtime.repo], { cwd: checkout });
  }
  run('git', ['-c', 'advice.detachedHead=false', 'fetch', '-q', '--depth', '1', 'origin', model.runtime.commit], { cwd: checkout, env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' } });
  run('git', ['-c', 'advice.detachedHead=false', 'checkout', '-q', '--force', 'FETCH_HEAD'], { cwd: checkout, env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' } });
  if (run('git', ['rev-parse', 'HEAD'], { cwd: checkout }) !== model.runtime.commit) throw fail('commit_mismatch', 'FastVideo のコミットが合いません。');
  log(`FastVideo ${model.runtime.commit.slice(0, 12)} を取りました。`);
  const venv = join(home, 'venv');
  if (!existsSync(join(venv, 'bin', 'python'))) run('uv', ['venv', '--python', model.runtime.python, '--seed', venv]);
  run('uv', ['pip', 'install', '--python', join(venv, 'bin', 'python'), '-e', `${checkout}[${model.runtime.extra}]`], { stdio: ['ignore', 'inherit', 'inherit'] });
  log('Python の部品を入れました。');
}

export async function setupNoahCharacterVideo({ home = NOAH_CHARACTER_HOME, check = false, weightsOnly = false, log = console.error, fetcher = fetch, machine } = {}) {
  const model = NOAH_CHARACTER_VIDEO_MODELS[0];
  if (!check) {
    const facts = machine ?? (() => {
      const macos = process.platform === 'darwin' ? Number.parseInt(run('sw_vers', ['-productVersion']).split('.')[0], 10) : null;
      mkdirSync(home, { recursive: true });
      const disk = statfsSync(home);
      return { platform: process.platform, arch: process.arch, macos, memoryBytes: totalmem(), freeBytes: disk.bavail * disk.bsize };
    })();
    const problems = noahCharacterSetupProblems({ ...facts, model });
    if (problems.length) throw fail('machine', problems.join(' '));
    for (const tool of weightsOnly ? [] : ['git', 'uv', 'ffmpeg']) {
      try { run(tool, [tool === 'ffmpeg' ? '-version' : '--version']); } catch { throw fail('missing_tool', `${tool} が要ります（brew install ${tool}）。`); }
    }
    if (!weightsOnly) installRuntime(home, model, log);
  }
  const downloads = noahCharacterDownloads(home, model);
  for (const item of downloads) {
    if (check) {
      if (!(await verifyNoahCharacterFile(item.path, item))) throw fail('hash_mismatch', `${item.path} の大きさか sha256 が合いません。`);
    } else log(`${await downloadNoahCharacterFile(item, { fetcher, log })}: ${item.path}`);
  }
  const ready = { schema: 'noah-character-video-ready/1', model: model.id, revision: model.revision, fastvideoCommit: model.runtime.commit,
    rifeRevision: NOAH_CHARACTER_RIFE.revision, files: downloads.length, bytes: downloads.reduce((sum, item) => sum + item.bytes, 0), verifiedAt: new Date().toISOString() };
  if (!weightsOnly || existsSync(join(home, 'venv', 'bin', 'python'))) writeFileSync(join(home, 'ready.json'), JSON.stringify(ready, null, 1) + '\n');
  return ready;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values } = parseArgs({ options: { check: { type: 'boolean', default: false }, 'weights-only': { type: 'boolean', default: false }, home: { type: 'string', default: NOAH_CHARACTER_HOME } } });
  setupNoahCharacterVideo({ home: resolve(values.home), check: values.check, weightsOnly: values['weights-only'] })
    .then((ready) => console.log(JSON.stringify(ready)))
    .catch((error) => { console.error(`${error.code ?? 'error'}: ${error.message}`); process.exit(1); });
}
