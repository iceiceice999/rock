#!/usr/bin/env node
// Eve PC · Node 22.13+. 本人が端末から起動する、文章専用の接続。外部ライブラリ不要。
import { createServer } from 'node:http';
import { randomBytes, subtle } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, delimiter, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

const origin = 'https://avoado.si';
const port = 48327;
const idPattern = /^[\w][\w./:+-]{0,159}$/;
const keyFor = bytes => subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
const validName = name => typeof name === 'string' && idPattern.test(name) && !name.includes('..');

// Only fixed programs from the user's installation. Never start a shell or accept an executable from the web.
function executable(name) {
  const dirs = (process.env.PATH || '').split(delimiter).filter(isAbsolute);
  if (name === 'codex' && process.platform === 'darwin')
    dirs.unshift('/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS',
      '/Applications/Codex.app/Contents/Resources');
  if (name === 'claude') dirs.push(join(homedir(), '.local', 'bin'));
  for (const dir of dirs) {
    const file = join(dir, name + (process.platform === 'win32' ? '.exe' : ''));
    if (existsSync(file)) return [file];
    if (process.platform === 'win32') {
      const file = join(dir, 'node_modules', name === 'codex' ? '@openai/codex/bin/codex.js' : '@anthropic-ai/claude-code/cli.js');
      if (existsSync(file)) return [process.execPath, file];
    }
  }
  throw Error('missing');
}

export function runCli(name, args, cwd, signal, input) {
  const [program, ...prefix] = executable(name);
  const env = { ...process.env };
  for (const key of Object.keys(env))
    if (/^(?:OPENAI_|CODEX_API_KEY|ANTHROPIC_|CLAUDE_CODE_|CLAUDE_CONFIG_DIR$|NODE_OPTIONS$)/i.test(key)) delete env[key];
  return new Promise((resolve, reject) => {
    const child = execFile(program, [...prefix, ...args], {
      env, cwd, signal, windowsHide: true, timeout: input ? 120000 : 8000, maxBuffer: 1024 * 1024,
    }, (error, out, err) => {
      if (error) return reject(Error('cli'));
      resolve(input ? out : out + '\n' + err);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

async function local(url, signal, body) {
  const response = await fetch(url, {
    redirect: 'error', signal, ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw Error('unavailable');
  let size = 0;
  const parts = [];
  for await (const chunk of response.body) {
    if ((size += chunk.length) > 2 ** 20) throw Error('large');
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts).toString());
}

const ollama = 'http://127.0.0.1:11434/api/';
const studio = 'http://127.0.0.1:1234/';
export function pcModels(cli = runCli, request = local) {
  async function available(provider, dir, signal) {
    if (provider === 'codex') {
      const auth = await cli('codex', ['login', 'status'], dir, signal);
      return /^Logged in using ChatGPT\s*$/im.test(auth) ? ['codex'] : [];
    }
    if (provider === 'claude') {
      const auth = JSON.parse(await cli('claude', ['auth', 'status', '--json', '--setting-sources', ''], dir, signal));
      return auth.loggedIn === true && auth.authMethod === 'claude.ai' ? ['claude'] : [];
    }
    if (provider === 'ollama') {
      const data = await request(ollama + 'tags', signal);
      return data.models.filter(m => validName(m.name) && !m.remote_model && !m.remote_host && !/[-:]cloud/i.test(m.name))
        .map(m => 'ollama/' + m.name);
    }
    if (provider === 'studio') {
      const data = await request(studio + 'api/v1/models', signal);
      return data.models.filter(m => m.type === 'llm').flatMap(m => m.loaded_instances || [])
        .filter(m => validName(m.id)).map(m => 'studio/' + m.id);
    }
    return [];
  }
  return async (job, signal) => {
    const dir = mkdtempSync(join(tmpdir(), 'eve-pc-'));
    try {
      if (job.action === 'list') {
        const short = AbortSignal.any([signal, AbortSignal.timeout(8500)]);
        const all = await Promise.all(['codex', 'claude', 'ollama', 'studio'].map(p => available(p, dir, short).catch(() => [])));
        return { models: [...new Set(all.flat())].slice(0, 100) };
      }
      const { model, messages } = job;
      if (job.action !== 'ask' || typeof model !== 'string' || !Array.isArray(messages) ||
          messages.length < 2 || messages.length > 11 || messages.at(-1)?.role !== 'user' ||
          !messages.every((m, i) => (i ? ['user', 'assistant'].includes(m?.role) : m?.role === 'system') &&
            typeof m.content === 'string' && m.content.trim() && m.content.length <= 7000 &&
            Object.keys(m).length === 2)) throw Error('invalid');
      const provider = model.split('/')[0];
      const options = await available(provider, dir, AbortSignal.any([signal, AbortSignal.timeout(8500)]));
      if (!options.includes(model)) return { error: 'missing' };
      const prompt = 'Reply with text only. No tools, commands, file access or actions. Follow the system message in this JSON conversation.\n' + JSON.stringify(messages);
      let reply;
      if (model === 'codex') {
        const file = join(dir, 'answer.txt');
        await cli('codex', ['exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check',
          '--sandbox', 'read-only', '--disable', 'shell_tool', '--disable', 'unified_exec', '--disable', 'apps',
          '--disable', 'plugins', '--disable', 'multi_agent', '-c', 'web_search="disabled"', '-o', file, '-'], dir, signal, prompt);
        reply = readFileSync(file, 'utf8');
      } else if (model === 'claude') {
        const result = JSON.parse(await cli('claude', ['-p', '--tools', '', '--strict-mcp-config', '--setting-sources', '',
          '--disable-slash-commands', '--no-session-persistence', '--output-format', 'json'], dir, signal, prompt));
        if (result.subtype === 'success' && !result.is_error && !result.refusal && result.stop_reason !== 'refusal') reply = result.result;
      } else if (provider === 'ollama') {
        const data = await request(ollama + 'chat', signal, { model: model.slice(7), messages, stream: false, options: { num_predict: 4096 } });
        if (data.done && !data.error) reply = data.message?.content;
      } else if (provider === 'studio') {
        const data = await request(studio + 'v1/chat/completions', signal, { model: model.slice(7), messages, stream: false, max_tokens: 4096 });
        reply = data.choices?.[0]?.message?.content;
      }
      if (typeof reply !== 'string' || !reply.trim() || reply.length > 24000) throw Error('empty');
      return { reply };
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
}

// One opt-in registration per OS user. Never store pairing codes, messages or provider credentials.
export function pcRegistration(directory) {
  const file = join(directory, 'pairing-v2');
  return {
    read() {
      try {
        const key = readFileSync(file);
        if (key.length === 32) return key;
      } catch { /* First launch or a deleted registration. */ }
    },
    save(key) {
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      const temp = file + '.' + randomBytes(12).toString('hex');
      writeFileSync(temp, key, { mode: 0o600, flag: 'wx' });
      try { renameSync(temp, file); } finally { rmSync(temp, { force: true }); }
    },
    forget() { rmSync(file, { force: true }); },
  };
}

// The public challenge is unique to this session. The registration key never encrypts chat.
async function resumeKey(secret, salt) {
  const key = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: Buffer.from('Eve PC resume v2') },
    key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// The fresh pairing key is available only before the first tab binds and during the short pairing window.
// No cookies, credentials or prompts are included in URLs.
// Separate request/reply nonces. Bind each reply to the exact request, including its random nonce.
export function pcServer(show, handle = pcModels(), registration) {
  let key, pairingKey, expires, client, busy = false, generation = 0;
  let salt, remembered = false;
  const used = new Set();
  function reset() {
    const bytes = randomBytes(32);
    pairingKey = bytes;
    key = keyFor(bytes);
    salt = randomBytes(32);
    remembered = false;
    generation++;
    used.clear();
    client = null;
    expires = Date.now() + 10 * 60000;
    show(bytes.toString('base64url'));
  }
  const server = createServer({ requestTimeout: 10000, headersTimeout: 5000, maxHeaderSize: 4096 }, async (req, res) => {
    const deny = (status = 403) => { res.writeHead(status); res.end(); };
    const pair = req.url === '/eve/pair';
    const resume = req.url === '/eve/v1/resume' && !!registration;
    if (req.headers.host !== '127.0.0.1:' + server.address()?.port || req.headers.origin !== origin ||
        (!pair && !resume && req.url !== '/eve/v1') || req.headers.cookie || req.headers.authorization) return deny();
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', pair || resume ? 'GET, POST' : 'POST');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      return deny(204);
    }
    if (pair) {
      if (req.method !== 'GET' || client || busy || Date.now() >= expires || used.size >= 512) return deny(410);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
      return res.end(pairingKey);
    }
    if (resume && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      return res.end(salt);
    }
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/octet-stream') return deny();
    if (!resume && (Date.now() >= expires || used.size >= 512)) return deny(410);
    const current = generation;
    try {
      const secret = resume && registration.read();
      if (resume && !secret) return deny();
      const active = await (resume ? resumeKey(secret, salt) : key);
      let size = 0;
      const parts = [];
      for await (const part of req) {
        if ((size += part.length) > 32768) return deny(413);
        parts.push(part);
      }
      const packet = Buffer.concat(parts), iv = packet.subarray(0, 12);
      if (packet.length < 30 || iv[0] !== 0) return deny();
      const job = JSON.parse(Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv }, active, packet.subarray(12))).toString());
      const nonce = iv.toString('hex');
      if (generation !== current || !/^[a-f0-9-]{36}$/.test(job.client)) return deny();
      if (resume) {
        if (job.action !== 'list') return deny();
      } else {
        if (used.has(nonce) || Date.now() >= expires || (client ? client !== job.client : job.action !== 'list')) return deny();
        used.add(nonce);
      }
      if (busy) return deny(409);
      if (resume) {
        // Only an authenticated list request may replace an idle tab. Invalidate the previous session.
        generation++;
        key = Promise.resolve(active);
        salt = randomBytes(32);
        used.clear();
        used.add(nonce);
        remembered = true;
      }
      client = job.client;
      expires = Date.now() + 60 * 60000;
      busy = true;
      try {
        const controller = new AbortController();
        res.once('close', () => controller.abort());
        const stop = job.action === 'disconnect' || job.action === 'forget';
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(130000)]);
        let result;
        if (job.action === 'remember' && registration && !remembered) {
          const fresh = randomBytes(32);
          try {
            registration.save(fresh);
            remembered = true;
            salt = randomBytes(32);
            generation++;
            result = { registration: fresh.toString('base64url') };
          } catch { result = { error: 'storage' }; }
        } else if (stop) {
          if (job.action === 'forget' && remembered) registration.forget();
          result = { closed: true };
        } else if (job.action === 'ask' || job.action === 'list') {
          result = await handle(job, signal).catch(() => ({ error: 'failed' }));
          if (job.action === 'list' && registration) result = { ...result, canRemember: true };
        } else result = { error: 'unsupported' };
        const out = randomBytes(12);
        out[0] = 1;
        const body = await subtle.encrypt({ name: 'AES-GCM', iv: out, additionalData: iv }, active, Buffer.from(JSON.stringify(result)));
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.end(Buffer.concat([out, Buffer.from(body)]));
        if (stop) reset();
      } finally { busy = false; }
    } catch { if (!res.headersSent) deny(); }
  });
  server.maxConnections = 12;
  server.once('listening', () => {
    reset();
    const timer = setInterval(() => { if (!busy && (Date.now() >= expires || used.size >= 512)) reset(); }, 5000);
    timer.unref();
    server.once('close', () => clearInterval(timer));
  });
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const state = process.platform === 'win32' ? process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
    : process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support')
      : process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state');
  const registration = pcRegistration(join(state, 'Eve-PC'));
  const server = pcServer(code => {
    console.log('\nEve · このPCで相談\nhttps://avoado.si/noah/engineering の「＋」から「このPCで相談」を選択してください。');
    console.log('Eveで「このPCで相談」を開くと自動接続します。ブラウザのローカルネットワーク許可が表示されたら許可してください。');
    console.log('手動接続コード（10分以内に一度だけ使用）\n\n' + code + '\n');
    console.log('終了は Ctrl+C。');
  }, pcModels(), registration);
  server.on('error', () => { console.error('起動できません。前の Eve PC を閉じてください。'); process.exitCode = 1; });
  server.listen(port, '127.0.0.1');
}
