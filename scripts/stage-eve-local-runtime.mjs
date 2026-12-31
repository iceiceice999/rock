/** Stage the pinned browser runtime only; model weights are never downloaded here. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { build } from 'esbuild';
import { WLLAMA, WLLAMA_COMPAT, checkPackage } from '../toolkits/noah-llm-trial/build.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SCHEMA = 'eve-local-runtime/1';
const NAMES = ['engine.js', 'LICENSE.txt', 'wllama-compat.wasm', 'wllama.wasm'].sort();
const MAX_ARCHIVE = 128 * 1024 * 1024;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const archiveUrl = part => `https://registry.npmjs.org/${part.name}/-/${part.name.split('/').at(-1)}-${part.version}.tgz`;
const packageRecord = part => ({name: part.name, version: part.version, integrity: part.integrity, url: archiveUrl(part)});
const PACKAGES = [packageRecord(WLLAMA), packageRecord(WLLAMA_COMPAT)];

/** Read and verify every staged byte without fetching or rewriting anything. */
export function checkRuntimeManifest(outDir = join(ROOT, 'public/eve-local')) {
  const manifest = JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8'));
  if (manifest.schema !== SCHEMA || JSON.stringify(manifest.packages) !== JSON.stringify(PACKAGES) ||
      !Array.isArray(manifest.files) || manifest.files.length !== NAMES.length ||
      manifest.files.map(file => file.path).sort().join('\n') !== NAMES.join('\n')) {
    throw Error('EVA local runtime manifest is missing or does not match the pinned packages.');
  }
  for (const file of manifest.files) {
    if (!Number.isSafeInteger(file.bytes) || file.bytes <= 0 || !/^[a-f0-9]{64}$/.test(file.sha256)) {
      throw Error(`Invalid runtime manifest entry: ${file.path}`);
    }
    const bytes = readFileSync(join(outDir, file.path));
    if (bytes.length !== file.bytes || hash(bytes) !== file.sha256) throw Error(`Runtime integrity mismatch: ${file.path}`);
  }
  return manifest;
}

async function fetchArchive(part) {
  const url = archiveUrl(part);
  const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(180_000)});
  if (!response.ok || !response.body) throw Error(`Cannot retrieve ${part.name}: HTTP ${response.status}`);
  const declared = response.headers.get('content-length');
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_ARCHIVE)) throw Error(`Archive is too large: ${part.name}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_ARCHIVE) throw Error(`Archive exceeds the size limit: ${part.name}`);
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

// Only unpack the exact bytes we checked. Never persist a downloaded archive,
// or reopen a supplied file between checking its digest and extracting it.
async function getArchive(part, cacheDir, supplied) {
  const file = supplied ? resolve(supplied) : join(cacheDir, `${part.name.split('/').at(-1)}-${part.version}.tgz`);
  const bytes = supplied || existsSync(file) ? readFileSync(file) : await fetchArchive(part);
  if (bytes.length > MAX_ARCHIVE) throw Error(`Archive exceeds the size limit: ${part.name}`);
  checkPackage(bytes, part);
  return bytes;
}

function safeMember(name, entry) {
  const normalized = name.replaceAll('\\', '/');
  const parts = normalized.split('/').filter(Boolean);
  if (!normalized.startsWith('package/') || normalized.includes('\0') || parts.some(p => p === '..' || p.includes(':')) ||
      !['File', 'Directory', 'OldFile'].includes(entry.type)) {
    throw Error(`Unsafe package archive entry: ${name}`);
  }
  return true;
}

const PYTHON_EXTRACT = String.raw`
import io, sys, tarfile
if sys.version_info < (3, 12):
    raise RuntimeError('EVE_BUILD_PYTHON must be Python 3.12 or later')
dest = sys.argv[1]
with tarfile.open(fileobj=io.BytesIO(sys.stdin.buffer.read()), mode='r:gz') as package:
    for member in package.getmembers():
        name = member.name.replace(chr(92), '/')
        parts = [part for part in name.split('/') if part]
        if not name.startswith('package/') or chr(0) in name or any(part == '..' or ':' in part for part in parts) or not (member.isfile() or member.isdir()):
            raise RuntimeError('Unsafe package archive entry: ' + member.name)
    package.extractall(path=dest, filter='data')
`;

async function extractArchive(archive, destination) {
  mkdirSync(destination, {recursive: true});
  let tar;
  try {
    const archiveTools = await import('tar');
    tar = archiveTools.x ?? archiveTools.default?.x;
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  }
  if (tar) {
    await pipeline(Readable.from([archive]), tar({cwd: destination, strict: true, preservePaths: false, filter: safeMember}));
  } else {
    const python = process.env.EVE_BUILD_PYTHON;
    if (!python || !isAbsolute(python)) throw Error('Install the repository dependencies or set EVE_BUILD_PYTHON to an absolute Python 3.12+ executable path.');
    execFileSync(python, ['-I', '-c', PYTHON_EXTRACT, destination], {input: archive, stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true});
  }
  return join(destination, 'package');
}

function licenseText(packageDir, projectLicense) {
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'LICENCE.md']) {
    const file = join(packageDir, name);
    if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  }
  // The compat tarball declares the same MIT project but omits a duplicate license file.
  const metadata = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  if (projectLicense && metadata.name === WLLAMA_COMPAT.name && metadata.version === WLLAMA_COMPAT.version &&
      metadata.license === 'MIT' && metadata.repository?.url === 'git+https://github.com/ngxson/wllama.git') return projectLicense;
  throw Error(`The pinned package has no license file: ${packageDir}`);
}

function removeOwnedScratch(cacheDir, scratch) {
  const root = resolve(cacheDir), target = resolve(scratch), inside = relative(root, target);
  if (!target.startsWith(`${root}${sep}`) || !inside || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside) || !basename(target).startsWith('stage-')) {
    throw Error('Refusing to remove a path outside the owned runtime staging directory.');
  }
  rmSync(target, {recursive: true, force: true});
}

export async function stageEveLocalRuntime(options = {}) {
  const outDir = resolve(options.outDir ?? join(ROOT, 'public/eve-local'));
  const cacheDir = resolve(options.cacheDir ?? process.env.EVE_RUNTIME_CACHE_DIR ?? join(ROOT, 'work/eve-runtime'));
  if (!options.force) {
    try { return {manifest: checkRuntimeManifest(outDir), reused: true, outDir}; }
    catch { /* A missing or modified generated asset must be rebuilt from verified packages. */ }
  }
  mkdirSync(cacheDir, {recursive: true});
  const archives = await Promise.all([
    getArchive(WLLAMA, cacheDir, options.tarball),
    getArchive(WLLAMA_COMPAT, cacheDir, options.compatTarball),
  ]);
  const scratch = mkdtempSync(join(cacheDir, 'stage-'));
  try {
    const [normal, compat] = await Promise.all([
      extractArchive(archives[0], join(scratch, 'normal')),
      extractArchive(archives[1], join(scratch, 'compat')),
    ]);
    const generated = join(scratch, 'out');
    mkdirSync(generated);
    await build({
      stdin: {contents: "export { Wllama, LoggerWithoutDebug } from '@wllama/wllama';", resolveDir: ROOT, sourcefile: 'eve-local-runtime-entry.mjs', loader: 'js'},
      outfile: join(generated, 'engine.js'), bundle: true, format: 'esm', platform: 'browser',
      target: 'safari16.4', charset: 'utf8', minify: true, legalComments: 'eof',
      alias: {'@wllama/wllama': join(normal, 'esm/index.js')}, logLevel: 'error',
      banner: {js: '/* Pinned @wllama/wllama 4.0.0; see LICENSE.txt and manifest.json. */'},
    });
    copyFileSync(join(normal, 'esm/wasm/wllama.wasm'), join(generated, 'wllama.wasm'));
    copyFileSync(join(compat, 'wasm/wllama.wasm'), join(generated, 'wllama-compat.wasm'));
    const projectLicense = licenseText(normal);
    writeFileSync(join(generated, 'LICENSE.txt'), `${WLLAMA.name} ${WLLAMA.version}\n${projectLicense}\n\n${WLLAMA_COMPAT.name} ${WLLAMA_COMPAT.version}\n${licenseText(compat, projectLicense)}\n`);
    const files = NAMES.map(name => {
      const bytes = readFileSync(join(generated, name));
      return {path: name, bytes: bytes.length, sha256: hash(bytes)};
    });
    const manifest = {schema: SCHEMA, packages: PACKAGES, files};
    writeFileSync(join(generated, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    checkRuntimeManifest(generated);
    mkdirSync(outDir, {recursive: true});
    for (const name of [...NAMES, 'manifest.json']) copyFileSync(join(generated, name), join(outDir, name));
    checkRuntimeManifest(outDir);
    return {manifest, reused: false, outDir};
  } finally {
    removeOwnedScratch(cacheDir, scratch);
  }
}

function cliOptions(args) {
  const options = {};
  for (const arg of args) {
    if (arg === '--check') options.check = true;
    else if (arg === '--force') options.force = true;
    else if (arg.startsWith('--out=')) options.outDir = arg.slice(6);
    else if (arg.startsWith('--cache=')) options.cacheDir = arg.slice(8);
    else if (arg.startsWith('--wllama-tarball=')) options.tarball = arg.slice(17);
    else if (arg.startsWith('--compat-tarball=')) options.compatTarball = arg.slice(17);
    else throw Error(`Unknown runtime staging option: ${arg}`);
  }
  return options;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = cliOptions(process.argv.slice(2));
    if (options.check) {
      const manifest = checkRuntimeManifest(resolve(options.outDir ?? join(ROOT, 'public/eve-local')));
      console.log(`EVA local runtime verified: ${manifest.files.length} assets; no model weights.`);
    } else {
      const result = await stageEveLocalRuntime(options);
      console.log(`EVA local runtime ${result.reused ? 'verified' : 'staged'}: ${result.manifest.files.length} assets; no model weights.`);
    }
  } catch (error) {
    console.error(`EVA runtime staging failed: ${error.message}`);
    process.exitCode = 1;
  }
}
