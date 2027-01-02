#!/usr/bin/env node
// Short-lived loopback bridge for Eve story frames.  It never stores prompts,
// pairing codes, or generated images and never accepts an upstream URL.
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { timingSafeEqual } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { pathToFileURL } from 'node:url';
import { isDraw } from '../lib/eve-team.ts';
import { isStoryBriefAllowed } from '../lib/eve-story-painter.ts';
import { paintPicture, pngSize } from './eve-crew.mjs';

export const STORY_PAINTER_HOST = '127.0.0.1';
export const STORY_PAINTER_PORT = 8130;
export const SD_SERVER_PORT = 8129;
export const STORY_PAINTER_ORIGIN = 'https://avoado.si';
export const STORY_PAINTER_DEV_ORIGIN = 'http://localhost:4318';
export const STORY_PAINTER_PATH = '/story/frame';
export const STORY_PAINTER_DEFAULT_MODEL = 'flux2-klein-4b';
export const STORY_PAINTER_DEFAULT_SIZE = '1024x1024';
// Four 280-second frames can run sequentially.  Twenty minutes is still a
// short pairing window, while avoiding expiry halfway through a four-panel
// story.
export const STORY_PAINTER_TTL_MS = 20 * 60 * 1000;
export const STORY_PAINTER_TIMEOUT_MS = 280 * 1000;
export const STORY_PAINTER_MAX_FRAMES = 24;
const REQUEST_LIMIT = 16 * 1024;
const PAIRING_CODE = /^[A-Za-z0-9_-]{12,128}$/u;
const MAX_TTL_MS = 30 * 60 * 1000;
const MIN_TTL_MS = 30 * 1000;
const MAX_TIMEOUT_MS = 280 * 1000;
const MIN_TIMEOUT_MS = 1000;
const PNG_REPLY = '絵のモデルの返事を確かめられません。';

const one = (request, name) => {
  const values = request.headersDistinct?.[name];
  return values?.length === 1 ? values[0] : undefined;
};

const exact = (value, keys) => !!value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

const loopback = address => address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';

function sameSecret(value, expected) {
  if (typeof value !== 'string') return false;
  const actual = Buffer.from(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function readJson(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > REQUEST_LIMIT) {
      request.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

function writeJson(response, status, body, origin) {
  if (response.destroyed || response.writableEnded) return;
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Pragma': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'",
    'Connection': 'close',
    'Vary': 'Origin',
    ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
  };
  response.writeHead(status, headers);
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

// The local 4B model took longer than a single compatibility request on a busy Mac.
// Keep the model's job ID on this machine and never follow a returned URL.
const NATIVE = 'http://127.0.0.1:8129/sdcpp/v1';
export async function compactPicture(prompt, signal, transport = fetch) {
  const response = await transport(NATIVE+'/img_gen', {
    method:'POST', redirect:'error', signal, headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ prompt, width:256, height:256, batch_count:1,
      sample_params:{sample_method:'euler',sample_steps:4,guidance:{txt_cfg:1,distilled_guidance:3.5}},
      output_format:'png', preview:'none' }),
  });
  if (response.status !== 202) throw Error(PNG_REPLY);
  const {id} = await response.json();
  if (typeof id !== 'string' || !/^job_[a-zA-Z0-9_-]{1,100}$/u.test(id)) throw Error(PNG_REPLY);
  const path=NATIVE+'/jobs/'+id;
  let done=false;
  try {
    for (;;) {
      signal.throwIfAborted();
      const status=await transport(path, {signal,redirect:'error'});
      if (!status.ok) throw Error(PNG_REPLY);
      const job=await status.json();
      if (job.id !== id || job.kind !== 'img_gen') throw Error(PNG_REPLY);
      if (job.status === 'completed') {
        done=true;
        const images=job.result?.images;
        const value=Array.isArray(images) && images.length===1 && images[0]?.b64_json;
        if (typeof value!=='string' || value.length>4_000_000) throw Error(PNG_REPLY);
        const bytes=Buffer.from(value,'base64');
        if (bytes.toString('base64')!==value || pngSize(bytes)!=='256x256') throw Error(PNG_REPLY);
        return bytes;
      }
      if (!['running','queued','processing','generating'].includes(job.status)) throw Error(PNG_REPLY);
      await sleep(2000,undefined,{signal});
    }
  } finally {
    if (!done) {
      try { await transport(path+'/cancel',{method:'POST',redirect:'error',signal:AbortSignal.timeout(3000)}); }
      catch { /* Cancellation is best effort. Do not retry a generation. */ }
    }
  }
}

function validateOptions({ code, port, model, size, ttlMs, timeoutMs, maxFrames, allowDevOrigin, allowedOrigins }) {
  if (typeof code !== 'string' || !PAIRING_CODE.test(code)) throw Error('一時コードの形を確認してください。');
  // Port 0 is only for an owning test harness; the command-line bridge uses
  // the fixed 8130 default.  Both paths still bind to 127.0.0.1.
  if (!Number.isInteger(port) || (port !== 0 && (port < 1024 || port > 65535)) || port === 8129) throw Error('ブリッジの番号を確認してください。');
  const draw = { port: SD_SERVER_PORT, model, size };
  const compact = size==='256x256' && model===STORY_PAINTER_DEFAULT_MODEL;
  if (!compact && !isDraw(draw)) throw Error('絵のモデル設定を確認してください。');
  if (!Number.isInteger(ttlMs) || ttlMs < MIN_TTL_MS || ttlMs > (compact ? 65*60_000 : MAX_TTL_MS)) throw Error('ペアリングの期限を確認してください。');
  if (!Number.isInteger(timeoutMs) || timeoutMs < MIN_TIMEOUT_MS || timeoutMs > (compact ? 900_000 : MAX_TIMEOUT_MS)) throw Error('絵の待ち時間を確認してください。');
  if (!Number.isInteger(maxFrames) || maxFrames < 1 || maxFrames > STORY_PAINTER_MAX_FRAMES) throw Error('絵の枚数を確認してください。');
  if (typeof allowDevOrigin !== 'boolean') throw Error('開発用の接続設定を確認してください。');
  const origins = new Set(allowedOrigins ?? [STORY_PAINTER_ORIGIN]);
  if (allowDevOrigin) origins.add(STORY_PAINTER_DEV_ORIGIN);
  else origins.delete(STORY_PAINTER_DEV_ORIGIN);
  if (!origins.size || [...origins].some(origin => typeof origin !== 'string' || !/^https:\/\/avoado\.si$|^http:\/\/localhost:4318$/u.test(origin))) throw Error('接続元を確認してください。');
  return { draw, origins };
}

/**
 * Create, but do not start, the local bridge.  `code` must be supplied by the
 * person who is pairing Eve; this function never generates or persists it.
 */
export function createStoryPainterBridge({
  code,
  port = STORY_PAINTER_PORT,
  model = STORY_PAINTER_DEFAULT_MODEL,
  size = STORY_PAINTER_DEFAULT_SIZE,
  ttlMs = STORY_PAINTER_TTL_MS,
  timeoutMs = STORY_PAINTER_TIMEOUT_MS,
  maxFrames = STORY_PAINTER_MAX_FRAMES,
  allowDevOrigin = false,
  allowedOrigins = [STORY_PAINTER_ORIGIN],
  clock = Date.now,
} = {}) {
  const secret = Buffer.from(code);
  const { draw, origins } = validateOptions({ code, port, model, size, ttlMs, timeoutMs, maxFrames, allowDevOrigin, allowedOrigins });
  const startedAt = clock();
  const expiresAt = startedAt + ttlMs;
  let frames = 0;
  let active = false;
  let closed = false;
  let timer;
  const stop = new AbortController();
  const server = createServer({ maxHeaderSize: 8192, headersTimeout: 8000, requestTimeout: timeoutMs + 1000 }, async (request, response) => {
    const origin = one(request, 'origin');
    const expectedHost = `${STORY_PAINTER_HOST}:${server.address()?.port ?? port}`;
    const forbidden = () => writeJson(response, 403, { error: 'forbidden' }, origins.has(origin) ? origin : undefined);
    try {
      if (!loopback(request.socket.remoteAddress) || one(request, 'host') !== expectedHost || request.url !== STORY_PAINTER_PATH || !origins.has(origin)) return forbidden();
      response.setHeader('Access-Control-Allow-Origin', origin);
      if (request.method === 'OPTIONS') {
        const fields = (one(request, 'access-control-request-headers') ?? '').toLowerCase().split(',').map(value => value.trim()).filter(Boolean).sort();
        const requestedFields = fields.join(',');
        // Accept is CORS-safelisted and browsers differ on whether they echo
        // it in the preflight.  The client sends no explicit Accept header,
        // but accepting that harmless extra keeps the bridge interoperable.
        if (one(request, 'access-control-request-method') !== 'POST' ||
            !['content-type,x-eve-pairing-code', 'accept,content-type,x-eve-pairing-code'].includes(requestedFields)) return forbidden();
        response.setHeader('Access-Control-Allow-Methods', 'POST');
        response.setHeader('Access-Control-Allow-Headers', 'Accept, Content-Type, X-Eve-Pairing-Code');
        response.setHeader('Access-Control-Max-Age', '60');
        if (one(request, 'access-control-request-private-network') === 'true') response.setHeader('Access-Control-Allow-Private-Network', 'true');
        response.writeHead(204, { 'Cache-Control': 'no-store', 'Vary': 'Origin', 'Connection': 'close' });
        response.end();
        return;
      }
      if (request.method !== 'POST') return writeJson(response, 405, { error: 'method' }, origin);
      if (clock() > expiresAt) return writeJson(response, 408, { error: 'expired' }, origin);
      if (!sameSecret(one(request, 'x-eve-pairing-code'), secret)) return writeJson(response, 401, { error: 'unpaired' }, origin);
      if (active) return writeJson(response, 409, { error: 'busy' }, origin);
      if (!/^application\/json(?:;\s*charset=utf-8)?$/iu.test(one(request, 'content-type') ?? '') || one(request, 'content-encoding') !== undefined)
        return writeJson(response, 415, { error: 'invalid' }, origin);
      const contentLength = one(request, 'content-length');
      if (contentLength !== undefined && (!/^\d+$/u.test(contentLength) || Number(contentLength) > REQUEST_LIMIT)) return writeJson(response, 413, { error: 'invalid' }, origin);
      const body = await readJson(request);
      if (!exact(body, ['brief']) || !isStoryBriefAllowed(body.brief)) return writeJson(response, 400, { error: 'invalid' }, origin);
      if (frames >= maxFrames) return writeJson(response, 429, { error: 'limit' }, origin);
      // Reading a request body yields control to the event loop.  Recheck the
      // lock immediately before invoking sd-server so two frames cannot run in
      // parallel even when their bodies arrive together.
      if (active) return writeJson(response, 409, { error: 'busy' }, origin);
      const task = new AbortController();
      const signal = AbortSignal.any([stop.signal, task.signal, AbortSignal.timeout(timeoutMs)]);
      active = true;
      response.once('close', () => task.abort());
      try {
        // The distilled 4B model uses four steps. Never accept server settings
        // from the supplied brief or from the cloud model.
        const prompt = model === STORY_PAINTER_DEFAULT_MODEL
          ? body.brief + ' <sd_cpp_extra_args>{"sample_params":{"sample_steps":4}}</sd_cpp_extra_args>'
          : body.brief;
        const bytes = size === '256x256'
          ? await compactPicture(body.brief, signal)
          : await paintPicture(draw, prompt, signal, fetch, timeoutMs);
        signal.throwIfAborted();
        if (!Buffer.isBuffer(bytes) || bytes.length > 20_000_000 || pngSize(bytes) !== size) return writeJson(response, 502, { error: PNG_REPLY }, origin);
        frames++;
        return writeJson(response, 200, { created: Math.floor(clock() / 1000), output_format: 'png', size, data: [{ b64_json: bytes.toString('base64') }] }, origin);
      } catch {
        if (signal.aborted && stop.signal.aborted) return;
        if (signal.aborted && task.signal.aborted) return;
        return writeJson(response, signal.aborted ? 504 : 502, { error: signal.aborted ? 'timeout' : 'failed' }, origin);
      } finally {
        active = false;
      }
    } catch {
      return writeJson(response, 502, { error: 'failed' }, origins.has(origin) ? origin : undefined);
    }
  });
  server.maxConnections = 4;
  server.keepAliveTimeout = 1000;
  server.on('clientError', (_error, socket) => socket.destroy());
  const close = async () => {
    if (closed) return;
    closed = true;
    stop.abort();
    if (timer) clearTimeout(timer);
    server.closeAllConnections?.();
    if (!server.listening) return;
    await new Promise(resolve => server.close(() => resolve()));
  };
  const listen = async () => {
    if (server.listening) return server.address();
    await new Promise((resolve, reject) => {
      const fail = error => { server.removeListener('listening', resolve); reject(error); };
      server.once('error', fail);
      server.once('listening', () => { server.removeListener('error', fail); resolve(); });
      server.listen(port, STORY_PAINTER_HOST);
    });
    timer = setTimeout(() => { void close(); }, Math.max(0, expiresAt - clock()));
    timer.unref?.();
    return server.address();
  };
  return { server, draw, expiresAt, get frames() { return frames; }, listen, close };
}

async function readPairingCode() {
  if (!input.isTTY || !output.isTTY) throw Error('一時コードは端末から入力してください。');
  const line = createInterface({ input, output, historySize: 0 });
  try { return (await line.question('一時コード（英数字/_/-、12〜128字）: ')).trim(); }
  finally { line.close(); }
}

export async function startStoryPainterBridge(options = {}) {
  const code = options.code ?? await readPairingCode();
  const bridge = createStoryPainterBridge({ ...options, code });
  await bridge.listen();
  return bridge;
}

function cli() {
  const args = process.argv.slice(2);
  const option = name => {
    const index = args.indexOf(name);
    return index < 0 ? undefined : args[index + 1];
  };
  const number = (name, fallback) => option(name) === undefined ? fallback : Number(option(name));
  const compact = args.includes('--compact');
  const bridge = startStoryPainterBridge({
    model: option('--model') ?? STORY_PAINTER_DEFAULT_MODEL,
    size: compact ? '256x256' : option('--size') ?? STORY_PAINTER_DEFAULT_SIZE,
    ttlMs: number('--ttl-ms', compact ? 65*60_000 : STORY_PAINTER_TTL_MS),
    timeoutMs: number('--timeout-ms', compact ? 900_000 : STORY_PAINTER_TIMEOUT_MS),
    maxFrames: number('--max-frames', compact ? 4 : STORY_PAINTER_MAX_FRAMES),
    allowDevOrigin: args.includes('--dev'),
  });
  return bridge;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const bridge = await cli();
    console.log(`Eveの一時ローカル絵ブリッジ: http://${STORY_PAINTER_HOST}:${bridge.server.address().port}（${Math.round((bridge.expiresAt - Date.now()) / 1000)}秒で終了）`);
    const stop = () => { void bridge.close().finally(() => process.exit(0)); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch {
    console.error('Eveの一時ローカル絵ブリッジを開始できませんでした。');
    process.exitCode = 1;
  }
}
