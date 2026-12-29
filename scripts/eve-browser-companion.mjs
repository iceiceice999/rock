// In-memory, single-owner bridge for the Eve tab opened by this process.
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { cliDraft, signInState } from './eve-operation.mjs';

const IP = '127.0.0.1', PORT = 49732, HOST = IP + ':' + PORT;
const ORIGIN = 'https://avoado.si', providers = ['codex', 'claude'];
const REQUEST_LIMIT = 24 * 1024, TEXT_LIMIT = 3000;
const schema = { type: 'object', properties: { reply: { type: 'string' } }, required: ['reply'], additionalProperties: false };
const ownerOK = s => typeof s === 'string' && s.length <= 256 && s.trim() !== '' && !/\p{Cc}/u.test(s);
const exact = (o, keys) => !!o && typeof o === 'object' && !Array.isArray(o) &&
  Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));

// Use a native executable in its installation directory. Never invoke a PATH shim
// from the current directory or let a request name a binary, file or argument.
function executables() {
  if (process.platform !== 'win32') return {};
  const targets = {};
  const prefix = join(process.env.ProgramFiles || 'C:\\Program Files', 'WindowsApps') + '\\';
  for (const dir of (process.env.PATH || '').split(';')) {
    if (!dir.toLowerCase().startsWith(prefix.toLowerCase())) continue;
    if (!/^OpenAI\.Codex_[\w.]+__2p2nqsd0c76g0\\app\\resources\\?$/i.test(dir.slice(prefix.length))) continue;
    const file = join(dir, 'codex.exe');
    if (existsSync(file)) { targets.codex = file; break; }
  }
  const claude = join(homedir(), '.local', 'bin', 'claude.exe');
  if (existsSync(claude)) targets.claude = claude;
  return targets;
}

function safeEnv() {
  // Only operating-system paths and locale settings, never API keys or model overrides.
  const vars = ['APPDATA', 'COMSPEC', 'HOMEDRIVE', 'HOMEPATH', 'HOME', 'LOCALAPPDATA',
    'PATH', 'PATHEXT', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'SystemRoot',
    'TEMP', 'TMP', 'USERPROFILE', 'USERNAME', 'WINDIR', 'LANG', 'TZ'];
  return Object.fromEntries(vars.filter(k => process.env[k]).map(k => [k, process.env[k]]));
}

function runCLI(files) {
  return (provider, args, cwd, signal, input) => new Promise((resolve, reject) => {
    if (!providers.includes(provider) || !files[provider]) return reject(Object.assign(Error('missing'), {code:'ENOENT'}));
    const proc = execFile(files[provider], args, {
      cwd, signal, shell: false, windowsHide: true, timeout: input ? 120000 : 6000,
      maxBuffer: 1024 * 1024, env: safeEnv(),
    }, (error, out, err) => {
      if (error) return reject(Error('unavailable'));
      if (input) return resolve(out);
      // The CLIs may also support paid API credentials. Only accept the browser sign-in modes.
      if (provider === 'codex') {
        if (!/Logged in using ChatGPT\b/i.test(err + '\n' + out)) return reject(Error('unavailable'));
        return resolve('in');
      }
      try {
        const status = JSON.parse(out);
        return resolve(JSON.stringify({loggedIn: status.loggedIn === true && status.authMethod === 'claude.ai'}));
      } catch { return reject(Error('unavailable')); }
    });
    proc.stdin.on('error', () => {});
    proc.stdin.end(input);
  });
}

export function localProviders() {
  const files = executables(), invoke = runCLI(files);
  return {
    async signedIn(provider, signal) {
      return await signInState(provider, signal, invoke) === 'in';
    },
    async send(provider, text, signal) {
      const output = await cliDraft(provider, [
        { role:'system', content:'Answer this one request as text, in the user’s language unless asked otherwise. No tools or external actions. Put the answer in reply within 3000 characters.' },
        { role:'user', content:text },
      ], schema, signal, invoke);
      const value = JSON.parse(output);
      if (!exact(value, ['reply'])) throw Error('invalid reply');
      return value.reply;
    },
    codex: files.codex,
  };
}

const available = async (signedIn, signal) => {
  const ready = await Promise.all(providers.map(async p => {
    try { return await signedIn(p, signal) === true; } catch { return false; }
  }));
  return providers.filter((_, i) => ready[i]);
};

function one(req, name) {
  const values = req.headersDistinct[name];
  return values?.length === 1 ? values[0] : undefined;
}

async function requestBody(req) {
  const parts = [];
  let length = 0;
  for await (const part of req.iterator({destroyOnReturn:false})) {
    length += part.length;
    if (length > REQUEST_LIMIT) { req.resume(); return; }
    parts.push(part);
  }
  try { return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(parts))); }
  catch { return; }
}

function plainReply(value) {
  if (typeof value !== 'string' || value.length > TEXT_LIMIT) throw Error('invalid reply');
  const text = stripVTControlCharacters(value).replace(/\p{Cc}/gu, c => /[\t\r\n]/.test(c) ? c : '').trim();
  if (!text) throw Error('empty reply');
  return text;
}

export function createCompanion(ops = localProviders()) {
  const secret = randomBytes(32).toString('base64url');
  const expected = Buffer.from(secret);
  let owner, checking, active, allowed = [];
  const stop = new AbortController();
  const server = createServer({ maxHeaderSize: 8192, headersTimeout: 8000, requestTimeout: 10000 }, async (req, res) => {
    const finish = (code, data) => {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8', 'Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff', 'Content-Security-Policy':"default-src 'none'",
        'Vary':'Origin', 'Connection':'close',
      });
      res.end(data && JSON.stringify(data));
    };
    const fail = (code, error) => finish(code, { error });
    try {
      if (one(req, 'host') !== HOST || one(req, 'origin') !== ORIGIN ||
          !['/status', '/ask'].includes(req.url)) return fail(403, 'forbidden');
      res.setHeader('Access-Control-Allow-Origin', ORIGIN);
      if (req.method === 'OPTIONS') {
        const fields = (one(req, 'access-control-request-headers') || '').toLowerCase().split(',').map(s => s.trim()).sort();
        if (one(req, 'access-control-request-method') !== 'POST' || fields.join(',') !== 'content-type,x-eve-web')
          return fail(403, 'forbidden');
        res.setHeader('Access-Control-Allow-Methods', 'POST');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Eve-Web');
        if (one(req, 'access-control-request-private-network') === 'true')
          res.setHeader('Access-Control-Allow-Private-Network', 'true');
        return finish(204);
      }
      if (req.method !== 'POST') return fail(405, 'method');
      const token = one(req, 'x-eve-web');
      if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token) || !timingSafeEqual(Buffer.from(token), expected))
        return fail(401, 'unpaired');
      if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(one(req, 'content-type') || '') ||
          req.headers['content-encoding']) return fail(415, 'invalid');
      if (Number(req.headers['content-length']) > REQUEST_LIMIT) return fail(413, 'invalid');
      const body = await requestBody(req);
      if (!exact(body, req.url === '/status' ? ['owner'] : ['owner','provider','text']) || !ownerOK(body.owner))
        return fail(400, 'invalid');
      if (owner && owner !== body.owner) return fail(403, 'owner_changed');
      if (res.destroyed || stop.signal.aborted) return;
      if (req.url === '/status') {
        // Claim the owner before any await. A reload by that owner may refresh availability.
        owner ??= body.owner;
        if (!checking) {
          checking = available((p, signal) => ops.signedIn(p, signal), AbortSignal.any([stop.signal, AbortSignal.timeout(8000)]))
            .then(list => allowed = list).finally(() => { checking = undefined; });
        }
        return finish(200, {providers: await checking});
      }
      if (!owner) return fail(401, 'unpaired');
      const { provider, text } = body;
      if (!providers.includes(provider) || typeof text !== 'string' || !text.trim() || text.length > TEXT_LIMIT)
        return fail(400, 'invalid');
      if (!allowed.includes(provider)) return fail(409, 'unavailable');
      if (active) return fail(409, 'busy');
      const task = new AbortController();
      active = task;
      const signal = AbortSignal.any([stop.signal, task.signal, AbortSignal.timeout(130000)]);
      res.once('close', () => task.abort());
      try {
        if (await ops.signedIn(provider, signal) !== true) return fail(409, 'unavailable');
        signal.throwIfAborted();
        const reply = plainReply(await ops.send(provider, text, signal));
        signal.throwIfAborted();
        return finish(200, {reply});
      } finally { active = undefined; }
    } catch { return fail(502, 'failed'); }
  });
  server.maxConnections = 12;
  server.on('clientError', (_error, socket) => socket.destroy());
  return {
    server,
    invite: ORIGIN + '/noah/engineering#eve-pair=' + secret,
    close() { stop.abort(); server.close(); server.closeAllConnections(); },
  };
}

function offerSignIn(exe) {
  if (!exe || !process.stdin.isTTY || !process.stdout.isTTY) return false;
  return (async () => {
    const terminal = createInterface({input:process.stdin, output:process.stdout, historySize:0});
    let answer;
    try { answer = await terminal.question('ブラウザーで ChatGPT にログインして Codex と接続しますか？ [y/N] '); }
    finally { terminal.close(); }
    if (!/^(y|yes|はい)$/i.test(answer.trim())) return false;
    return new Promise(done => {
      const child = spawn(exe, ['login'], {shell:false, windowsHide:true, stdio:'ignore', env:safeEnv(), timeout:180000});
      child.once('error', () => done(false));
      child.once('close', code => done(code === 0));
    });
  })();
}

export async function startCompanion() {
  if (process.platform !== 'win32') throw Error('unsupported');
  const ops = localProviders();
  const list = () => available((p, signal) => ops.signedIn(p, signal), AbortSignal.timeout(8000));
  let ready = await list();
  if (!ready.length && await offerSignIn(ops.codex)) ready = await list();
  if (!ready.length) {
    console.error('使えるログインがありません。Codex または Claude Code にログインしてから開いてください。');
    process.exitCode = 1;
    return;
  }
  const pair = createCompanion(ops);
  try {
    await new Promise((ok, fail) => {
      pair.server.once('error', fail);
      pair.server.listen(PORT, IP, () => { pair.server.removeListener('error', fail); ok(); });
    });
    pair.server.on('error', () => pair.close());
    process.once('SIGINT', () => pair.close());
    process.once('SIGTERM', () => pair.close());
    await new Promise((ok, fail) => {
      const browser = spawn(join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [pair.invite],
        {shell:false, windowsHide:true, stdio:'ignore'});
      browser.once('error', fail);
      browser.once('spawn', () => { browser.unref(); ok(); });
    });
    console.log('エヴァの Web 版を開きました。接続候補は ' + ready.map(p => p === 'codex' ? 'Codex' : 'Claude Code').join('、') + ' です。');
    console.log('この画面を閉じるか Ctrl+C を押すと接続が切れます。');
  } catch (error) {
    pair.close();
    console.error(error.code === 'EADDRINUSE'
      ? 'すでに接続中です。接続し直すには先に開いたウィンドウを閉じてください。'
      : 'Web 版との接続を開始できませんでした。');
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await startCompanion().catch(() => {
    console.error('ログインの状態を確認できませんでした。');
    process.exitCode = 1;
  });
}
