// 試しの頁を作る。iPhone（Safari）は普通の版が動かないので、互換版（wllama-compat）も入れる。
// 使い方: node toolkits/noah-llm-trial/build.mjs <出力のフォルダ> [wllama の tgz] [wllama-compat の tgz]
// wllama（llama.cpp をブラウザーで動かす MIT の部品）は、版と中身の hash を固定し、合わない物は使わない。
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export const WLLAMA = Object.freeze({ name: '@wllama/wllama', version: '4.0.0',
  integrity: 'sha512-fIDWRlHPT9J+kLQouL0PPSVYfrnNz3WkKRA2QvJCW+gd8Fk50MNfe1tj/per7EG60CQwd8gFvaK/DoHHzttnJA==' });
export const WLLAMA_COMPAT = Object.freeze({ name: '@wllama/wllama-compat', version: '4.0.0',
  integrity: 'sha512-bE6VOBRrDhpU11gfMfQ2Xsf7DJSWtiqJeRPt1mZq0EAov4LoJ0Z3ZnYP9eRFMAIcDo6BJW6ek0vAMtUE6QjVIQ==' });
const here = file => fileURLToPath(new URL(file, import.meta.url));

export function checkPackage(bytes, part) {
  if (`sha512-${createHash('sha512').update(bytes).digest('base64')}` !== part.integrity) throw new Error(`${part.name} の版が一致しません。`);
}

/** 版を固定した部品を、確かめてから広げる。広げた場所を返す。 */
function unpack(work, part, tarball) {
  const place = mkdtempSync(join(work, 'part-'));
  let file = tarball && resolve(tarball);
  if (!file) {
    const [packed] = JSON.parse(execFileSync('npm', ['pack', `${part.name}@${part.version}`, '--json', '--ignore-scripts'], { cwd: place, encoding: 'utf8' }));
    file = join(place, packed.filename);
  }
  checkPackage(readFileSync(file), part);
  execFileSync('tar', ['xzf', file, '-C', place]);
  return join(place, 'package');
}

export async function buildLlmTrial(out, tarball, compatTarball) {
  const work = mkdtempSync(join(tmpdir(), 'noah-llm-trial-'));
  try {
    const esm = join(unpack(work, WLLAMA, tarball), 'esm'), compat = unpack(work, WLLAMA_COMPAT, compatTarball);
    mkdirSync(out, { recursive: true });
    await build({ entryPoints: [here('app.mjs')], outfile: join(out, 'app.js'), bundle: true, format: 'esm', target: 'es2022', charset: 'utf8', minify: true,
      alias: { '@wllama/wllama': join(esm, 'index.js') }, logLevel: 'error', banner: { js: '/* wllama 4.0.0 (c) Xuan Son NGUYEN, MIT */' } });
    copyFileSync(join(esm, 'wasm/wllama.wasm'), join(out, 'wllama.wasm'));
    copyFileSync(join(compat, 'wasm/wllama.wasm'), join(out, 'wllama-compat.wasm'));
    writeFileSync(join(out, 'index.html'), readFileSync(here('trial.html')));
  } finally { rmSync(work, { recursive: true, force: true }); }
}

if (process.argv[1] && resolve(process.argv[1]) === here('build.mjs')) {
  if (!process.argv[2]) throw new Error('出力するフォルダを指定してください。');
  await buildLlmTrial(resolve(process.argv[2]), process.argv[3], process.argv[4]);
}
