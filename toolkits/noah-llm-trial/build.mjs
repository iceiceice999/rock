// 試しの頁を作る。wllama（llama.cpp をブラウザーで動かす MIT の部品）は、版と中身の hash を固定し、合わない物は使わない。
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export const WLLAMA = Object.freeze({ name: '@wllama/wllama', version: '4.0.0',
  integrity: 'sha512-fIDWRlHPT9J+kLQouL0PPSVYfrnNz3WkKRA2QvJCW+gd8Fk50MNfe1tj/per7EG60CQwd8gFvaK/DoHHzttnJA==' });
const here = file => fileURLToPath(new URL(file, import.meta.url));

export function checkWllama(bytes) {
  if (`sha512-${createHash('sha512').update(bytes).digest('base64')}` !== WLLAMA.integrity) throw new Error('wllama の版が一致しません。');
}

export async function buildLlmTrial(out, tarball) {
  const work = mkdtempSync(join(tmpdir(), 'noah-llm-trial-'));
  try {
    let file = tarball && resolve(tarball);
    if (!file) {
      const [packed] = JSON.parse(execFileSync('npm', ['pack', `${WLLAMA.name}@${WLLAMA.version}`, '--json', '--ignore-scripts'], { cwd: work, encoding: 'utf8' }));
      file = join(work, packed.filename);
    }
    checkWllama(readFileSync(file));
    execFileSync('tar', ['xzf', file, '-C', work]);
    const esm = join(work, 'package/esm');
    mkdirSync(out, { recursive: true });
    await build({ entryPoints: [here('app.mjs')], outfile: join(out, 'app.js'), bundle: true, format: 'esm', target: 'es2022', charset: 'utf8', minify: true,
      alias: { '@wllama/wllama': join(esm, 'index.js') }, logLevel: 'error', banner: { js: '/* wllama 4.0.0 (c) Xuan Son NGUYEN, MIT */' } });
    copyFileSync(join(esm, 'wasm/wllama.wasm'), join(out, 'wllama.wasm'));
    writeFileSync(join(out, 'index.html'), readFileSync(here('trial.html')));
  } finally { rmSync(work, { recursive: true, force: true }); }
}

if (process.argv[1] && resolve(process.argv[1]) === here('build.mjs')) {
  if (!process.argv[2]) throw new Error('出力するフォルダを指定してください。');
  await buildLlmTrial(resolve(process.argv[2]), process.argv[3]);
}
