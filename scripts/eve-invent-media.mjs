#!/usr/bin/env node

/**
 * 許諾済みの端末ファイルだけを Eve の mediaIdeas に渡す、通信なしの取り込み器。
 *
 * 入力は inbox 直下の *.media.json と、必要なら checks.json/results.json だけ。
 * 音声はローカル ffprobe/ffmpeg と、既存の EVE_WHISPER_MODEL を使う whisper-cli に限る。
 * stdout は件数だけを出し、発言本文・顧客データ・子プロセスの出力は出さない。
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, mkdtemp, mkdir, readdir, readFile, rename, rm, stat, lstat, realpath, writeFile } from 'node:fs/promises';
import { isAbsolute, basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mediaIdeas, mediaPermitted } from '../lib/eve-invent-media.ts';
import { EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';

export const LIMITS = Object.freeze({
  descriptorBytes: 256_000,
  textChars: 500_000,
  audioBytes: 64 * 1024 * 1024,
  audioSeconds: 2 * 60 * 60,
  pcmBytes: 128 * 1024 * 1024,
  maxSources: 32,
  maxChecks: 256,
  maxResults: 256,
  commandCalls: 16,
  maxRetries: 2,
  commandTimeoutMs: 120_000,
  watchMs: 5 * 60_000,
  pollMs: 1_000,
});

const AUDIO_FORMATS = Object.freeze({
  '.wav': 'wav',
  '.mp3': 'mp3',
  '.m4a': 'mov',
  '.aac': 'aac',
  '.flac': 'flac',
  '.ogg': 'ogg',
  '.webm': 'webm',
});
const STATE_FILE = '.eve-invent-media-state.json';
const CACHE_DIR = '.eve-invent-media-cache';
const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const integerEnv = (name, fallback, min, max) => {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
};

const runLimits = Object.freeze({
  commandTimeoutMs: integerEnv('EVE_MEDIA_COMMAND_TIMEOUT_MS', LIMITS.commandTimeoutMs, 100, 600_000),
  watchMs: integerEnv('EVE_MEDIA_WATCH_MS', LIMITS.watchMs, 1, 86_400_000),
  pollMs: integerEnv('EVE_MEDIA_POLL_MS', LIMITS.pollMs, 50, 60_000),
});

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const safeJson = value => JSON.stringify(value, (_key, item) => item === undefined ? null : item);
const isIso = value => typeof value === 'string' && Number.isFinite(Date.parse(value));

function errorCode(error, fallback = 'source-failed') {
  const code = typeof error?.code === 'string' ? error.code : '';
  return /^[a-z0-9_-]{1,40}$/iu.test(code) ? code.toLowerCase() : fallback;
}

function fail(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

async function ownedDirectory(input, create = false, privateOnly = false) {
  const candidate = resolve(input);
  if (create) await mkdir(candidate, { recursive: true, mode: 0o700 });
  const info = await lstat(candidate).catch(() => null);
  if (!info?.isDirectory() || info.isSymbolicLink()) throw fail('directory');
  if (privateOnly && (info.mode & 0o077) !== 0) throw fail('output-permission');
  const real = await realpath(candidate);
  return real;
}

async function privateChildDirectory(parent, name) {
  const path = join(parent, name);
  const before = await lstat(path).catch(() => null);
  if (!before) {
    await mkdir(path, { recursive: false, mode: 0o700 });
    const created = await lstat(path).catch(() => null);
    if (!created?.isDirectory() || created.isSymbolicLink()) throw fail('cache-directory');
  } else if (!before.isDirectory() || before.isSymbolicLink() || (before.mode & 0o077) !== 0) {
    throw fail('cache-directory');
  }
  return path;
}

async function directFile(root, name, maxBytes) {
  if (typeof name !== 'string' || !name || isAbsolute(name) || name.includes('/') || name.includes('\\') || name === '.' || name === '..') {
    throw fail('path');
  }
  const target = resolve(root, name);
  if (dirname(target) !== root || basename(target) !== name || relative(root, target).startsWith('..')) throw fail('path');
  const info = await lstat(target).catch(() => null);
  if (!info?.isFile() || info.isSymbolicLink() || info.size > maxBytes) throw fail(info?.isSymbolicLink() ? 'symlink' : 'size');
  const real = await realpath(target);
  if (dirname(real) !== root) throw fail('path');
  return { path: real, info };
}

async function jsonFile(root, name, maxBytes, optional = true) {
  const target = join(root, name);
  const exists = await lstat(target).catch(() => null);
  if (!exists) return optional ? [] : fail('missing');
  const file = await directFile(root, name, maxBytes);
  let value;
  try { value = JSON.parse((await readFile(file.path, 'utf8'))); } catch { throw fail(`invalid-${name.replace('.json', '')}`); }
  if (!Array.isArray(value)) throw fail(`invalid-${name.replace('.json', '')}`);
  return value;
}

function sourceBase(raw) {
  if (!isObject(raw)) throw fail('descriptor-shape');
  const base = {
    url: raw.url,
    speaker: raw.speaker,
    grant: raw.grant,
    format: raw.format,
    capturedAt: raw.capturedAt,
  };
  if (!isIso(base.capturedAt)) throw fail('captured-at');
  // 先に許諾を検査し、file/text は許諾に通った後で取得する。
  if (!mediaPermitted(base, Date.now())) throw fail('not-permitted');
  return base;
}

function descriptorInput(raw) {
  const hasFile = typeof raw?.file === 'string';
  const hasText = typeof raw?.text === 'string';
  if (hasFile === hasText) throw fail('source-input');
  if (raw.format === 'audio' && !hasFile) throw fail('audio-file');
  if (hasText && raw.text.length > LIMITS.textChars) throw fail('size');
  if (hasFile && (!raw.file || raw.file.startsWith('.') && raw.file !== '.audio')) throw fail('path');
  return { hasFile, hasText };
}

async function command(executable, args, { timeout = runLimits.commandTimeoutMs, signal, maxOutput = 64_000 } = {}) {
  if (typeof executable !== 'string' || !executable || args.some(arg => typeof arg !== 'string')) throw fail('command');
  const child = spawn(executable, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], cwd: ROOT });
  let stdout = Buffer.alloc(0), stderr = Buffer.alloc(0), timer;
  const append = (old, chunk) => old.length >= maxOutput ? old : Buffer.concat([old, chunk.subarray(0, maxOutput - old.length)]);
  child.stdout.on('data', chunk => { stdout = append(stdout, chunk); });
  child.stderr.on('data', chunk => { stderr = append(stderr, chunk); });
  const result = await new Promise((resolve, reject) => {
    let finished = false;
    const onAbort = () => stop(fail('stopped'));
    const stop = (error) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      child.kill('SIGKILL');
      reject(error);
    };
    if (signal) {
      if (signal.aborted) return stop(fail('stopped'));
      signal.addEventListener('abort', onAbort, { once: true });
    }
    timer = setTimeout(() => stop(fail('timeout')), timeout);
    child.once('error', error => stop(error));
    child.once('close', (code, signalName) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (code !== 0) return reject(fail(signalName ? 'command-killed' : 'command-failed'));
      resolve({ stdout, stderr });
    });
  });
  return result;
}

async function modelFile() {
  const model = process.env.EVE_WHISPER_MODEL;
  if (typeof model !== 'string' || !model) throw fail('whisper-model');
  const info = await lstat(resolve(model)).catch(() => null);
  if (!info?.isFile() || info.isSymbolicLink()) throw fail('whisper-model');
  return resolve(model);
}

async function transcribeAudio(input, hash, cacheDir, signal, budget, model) {
  if (budget.calls >= LIMITS.commandCalls) throw fail('command-limit');
  const format = AUDIO_FORMATS[extname(input.path).toLowerCase()];
  if (!format) throw fail('audio-format');
  const ffprobe = process.env.EVE_MEDIA_FFPROBE || 'ffprobe';
  budget.calls++;
  const probe = await command(ffprobe, ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-f', format, '-show_entries', 'format=duration', '-of', 'json', input.path], { signal });
  let duration;
  try { duration = Number(JSON.parse(probe.stdout.toString('utf8'))?.format?.duration); } catch { throw fail('audio-probe'); }
  if (!Number.isFinite(duration) || duration <= 0 || duration > LIMITS.audioSeconds) throw fail('audio-duration');

  const tempDir = await mkdtemp(join(cacheDir, '.tmp-'));
  const wav = join(tempDir, 'audio.wav');
  try {
    const ffmpeg = process.env.EVE_MEDIA_FFMPEG || 'ffmpeg';
    if (budget.calls >= LIMITS.commandCalls) throw fail('command-limit');
    budget.calls++;
    await command(ffmpeg, [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe',
      '-f', format, '-i', input.path, '-map_metadata', '-1', '-vn', '-ar', '16000', '-ac', '1',
      '-c:a', 'pcm_s16le', '-t', String(LIMITS.audioSeconds), '-f', 'wav', '-y', wav,
    ], { signal });
    const wavInfo = await stat(wav).catch(() => null);
    if (!wavInfo?.isFile() || wavInfo.size > LIMITS.pcmBytes) throw fail('audio-size');
    const cli = process.env.EVE_WHISPER_CLI || 'whisper-cli';
    const prefix = join(tempDir, 'transcript');
    if (budget.calls >= LIMITS.commandCalls) throw fail('command-limit');
    budget.calls++;
    await command(cli, ['-m', model, '-f', wav, '-l', 'auto', '-ovtt', '-of', prefix, '-np'], { signal });
    const vtt = `${prefix}.vtt`;
    const info = await stat(vtt).catch(() => null);
    if (!info?.isFile() || info.size > LIMITS.textChars * 4) throw fail('transcript-size');
    const text = await readFile(vtt, 'utf8');
    if (!/^\s*WEBVTT\b/u.test(text) || text.length > LIMITS.textChars) throw fail('transcript-format');
    const cache = join(cacheDir, `${hash}.vtt`);
    const staged = join(tempDir, 'cache.vtt');
    await writeFile(staged, text, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    await rename(staged, cache);
    return { text, cache };
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function descriptorFiles(inbox) {
  const entries = await readdir(inbox, { withFileTypes: true });
  return entries.filter(entry => entry.isFile() && !entry.isSymbolicLink() && entry.name.endsWith('.media.json'))
    .map(entry => entry.name).sort();
}

async function readState(out) {
  const path = join(out, STATE_FILE);
  const info = await lstat(path).catch(() => null);
  if (!info) return [];
  if (!info.isFile() || info.isSymbolicLink() || info.size > LIMITS.descriptorBytes) return [];
  try {
    const value = JSON.parse(await readFile(path, 'utf8'));
    return Array.isArray(value) ? value.filter(row => isObject(row) && typeof row.hash === 'string' && typeof row.cache === 'string') : [];
  } catch { return []; }
}

async function writeAtomic(path, value) {
  const prior = await lstat(path).catch(() => null);
  if (prior && (!prior.isFile() || prior.isSymbolicLink())) throw fail('output-file');
  const temp = `${path}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
  await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  await chmod(temp, 0o600).catch(() => {});
  await rename(temp, path);
  await chmod(path, 0o600).catch(() => {});
}

async function cleanCache(cacheDir, active) {
  const entries = await readdir(cacheDir, { withFileTypes: true }).catch(() => []);
  if (entries.some(entry => entry.isSymbolicLink())) throw fail('cache-symlink');
  for (const entry of entries) {
    if (entry.isFile() && /^[a-f0-9]{64}\.vtt$/u.test(entry.name) && !active.has(entry.name))
      await rm(join(cacheDir, entry.name), { force: true });
  }
}

async function loadSource(inbox, descriptorName, cacheDir, previous, revoked, signal, budget) {
  const descriptorFile = await directFile(inbox, descriptorName, LIMITS.descriptorBytes);
  let raw;
  try { raw = JSON.parse(await readFile(descriptorFile.path, 'utf8')); } catch { throw fail('descriptor-json'); }
  const base = sourceBase(raw);
  if (revoked.has(base.grant.reference)) throw fail('revoked');
  const input = descriptorInput(raw);
  const model = base.format === 'audio' ? await modelFile() : undefined;
  let bytes = Buffer.from(safeJson(raw));
  let text = '';
  let sourceFile;
  if (input.hasFile) {
    sourceFile = await directFile(inbox, raw.file, raw.format === 'audio' ? LIMITS.audioBytes : LIMITS.textChars * 4);
    bytes = Buffer.concat([bytes, await readFile(sourceFile.path)]);
  } else {
    text = raw.text;
  }
  const hash = sha256(bytes);
  let cache = '';
  if (base.format === 'audio') {
    const old = previous.find(row => row.hash === hash && typeof row.cache === 'string');
    const cachedPath = old ? join(cacheDir, basename(old.cache)) : '';
    const cached = cachedPath ? await lstat(cachedPath).catch(() => null) : null;
    if (cached?.isFile() && !cached.isSymbolicLink() && cached.size <= LIMITS.textChars * 4 && old.cache === `${hash}.vtt`) {
      text = await readFile(cachedPath, 'utf8');
      cache = basename(cachedPath);
      budget.cacheHits++;
    } else {
      const attempts = budget.attempts.get(hash) ?? 0;
      if (attempts >= LIMITS.maxRetries) throw fail('retry-limit');
      budget.attempts.set(hash, attempts + 1);
      if (attempts > 0) budget.retries++;
      const result = await transcribeAudio(sourceFile, hash, cacheDir, signal, budget, model);
      text = result.text;
      cache = basename(result.cache);
      budget.transcribed++;
    }
  } else if (input.hasFile) {
    if (sourceFile.info.size > LIMITS.textChars * 4) throw fail('size');
    text = await readFile(sourceFile.path, 'utf8');
  }
  if (typeof text !== 'string' || !text.trim() || text.length > LIMITS.textChars) throw fail('text-size');
  const source = { ...base, text };
  if (input.hasFile) source.file = raw.file;
  return { source, hash, cache };
}

async function scan(inbox, out, signal, watch = false, budget = { calls: 0, transcribed: 0, cacheHits: 0, retries: 0, attempts: new Map() }) {
  const cacheDir = await privateChildDirectory(out, CACHE_DIR);
  if ((await readdir(cacheDir, { withFileTypes: true })).some(entry => entry.isSymbolicLink())) throw fail('cache-symlink');
  const previous = await readState(out);
  const failed = [];
  const sources = [];
  const states = [];
  const activeCache = new Set();
  const names = await descriptorFiles(inbox);
  if (names.length > LIMITS.maxSources) throw fail('too-many-sources');

  // 全 descriptor の撤回を先に集める。同じ grant.reference の音源は一括で止める。
  const revoked = new Set();
  const descriptors = [];
  for (const name of names) {
    try {
      const file = await directFile(inbox, name, LIMITS.descriptorBytes);
      const raw = JSON.parse(await readFile(file.path, 'utf8'));
      descriptors.push({ name, raw });
      if (raw?.grant?.revoked === true && typeof raw?.grant?.reference === 'string') revoked.add(raw.grant.reference);
    } catch (error) {
      failed.push(errorCode(error, 'descriptor-failed'));
    }
  }
  for (const { name, raw } of descriptors) {
    try {
      if (revoked.has(raw?.grant?.reference)) throw fail('revoked');
      const loaded = await loadSource(inbox, name, cacheDir, previous, revoked, signal, budget);
      sources.push(loaded.source);
      if (loaded.cache) { activeCache.add(loaded.cache); states.push({ hash: loaded.hash, cache: loaded.cache }); }
    } catch (error) {
      if (error?.code === 'stopped') throw error;
      failed.push(errorCode(error));
    }
  }
  const checks = await jsonFile(inbox, 'checks.json', LIMITS.descriptorBytes);
  const results = await jsonFile(inbox, 'results.json', LIMITS.descriptorBytes);
  if (checks.length > LIMITS.maxChecks || results.length > LIMITS.maxResults) throw fail('too-many-records');
  // 失効・期限切れ・変更前の発言に結びつくチェックは packet に残さない。
  const activeChecks = checks.filter(check => isObject(check) && sources.some(source =>
    check.source === source.url && check.reference === source.grant.reference && check.capturedAt === source.capturedAt
      && check.speaker === source.speaker && typeof check.quote === 'string' && source.text.includes(check.quote)));
  const packet = { sources, checks: activeChecks, results };
  const ideas = mediaIdeas(packet, EVE_VERIFIED, Date.now(), true);
  await cleanCache(cacheDir, activeCache);
  await writeAtomic(join(out, STATE_FILE), states);
  await writeAtomic(join(out, 'packet.json'), packet);
  await writeAtomic(join(out, 'ideas.json'), ideas);
  const attempts = [...budget.attempts.values()].reduce((sum, count) => sum + count, 0);
  return { sources: sources.length, groups: ideas.groups.length, failed: failed.length, transcribed: budget.transcribed, cacheHits: budget.cacheHits, calls: budget.calls, attempts, retries: budget.retries, watch };
}

function sleep(ms, signal) {
  return new Promise((resolveSleep, reject) => {
    if (signal.aborted) return reject(fail('stopped'));
    const onAbort = () => { clearTimeout(timer); signal.removeEventListener('abort', onAbort); reject(fail('stopped')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolveSleep(); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function options(args) {
  if (args.length < 2 || args.length > 3 || args.slice(2).some(arg => arg !== '--watch')) throw fail('usage');
  return { inbox: args[0], out: args[1], watch: args[2] === '--watch' };
}

export async function runCli(args = process.argv.slice(2), { signal = new AbortController().signal } = {}) {
  const input = options(args);
  const inbox = await ownedDirectory(input.inbox);
  const out = await ownedDirectory(input.out, true, true);
  const budget = { calls: 0, transcribed: 0, cacheHits: 0, retries: 0, attempts: new Map() };
  let last = await scan(inbox, out, signal, input.watch, budget);
  let stoppedBy = 'once';
  let scans = 1;
  const started = Date.now();
  if (input.watch) {
    const controller = new AbortController();
    const stop = () => controller.abort();
    const onParentStop = () => controller.abort();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    signal.addEventListener('abort', onParentStop, { once: true });
    try {
      while (!controller.signal.aborted && Date.now() - started < runLimits.watchMs) {
        await sleep(Math.min(runLimits.pollMs, runLimits.watchMs - (Date.now() - started)), controller.signal);
        if (controller.signal.aborted) break;
        last = await scan(inbox, out, controller.signal, true, budget);
        scans++;
      }
      stoppedBy = controller.signal.aborted ? 'signal' : 'limit';
    } catch (error) {
      if (error?.code !== 'stopped') throw error;
      stoppedBy = 'signal';
    } finally {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      signal.removeEventListener('abort', onParentStop);
    }
  }
  return { ...last, scans, stoppedBy, watchMs: input.watch ? runLimits.watchMs : 0, retryLimit: LIMITS.maxRetries, commandLimit: LIMITS.commandCalls };
}

const main = async () => {
  try {
    const summary = await runCli();
    console.log(JSON.stringify({ ok: true, ...summary }));
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: errorCode(error, 'usage') }));
    process.exitCode = 1;
  }
};

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) void main();
