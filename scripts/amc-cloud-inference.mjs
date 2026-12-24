// Pinned, keyless CPU inference for a fresh GitHub-hosted Ubuntu runner.
// Only public weights and the verified runtime are downloaded. A model never
// gets a shell, repo checkout, credentials, or a remote inference endpoint.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, mkdtemp, open, realpath, rename, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const execute = promisify(execFile);
// SHA-256 and bytes from each revision's HF LFS pointer (Apache-2.0, Q4_K_M).
export const cloudModels = Object.freeze([
  Object.freeze({
    id: 'qwen2.5-coder-1.5b-instruct',
    url: 'https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/f86cb2c1fa58255f8052cc32aeede1b7482d4361/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf',
    sha256: 'cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046',
    bytes: 1117320768,
  }),
  Object.freeze({
    id: 'qwen2.5-1.5b-instruct',
    url: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf',
    sha256: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',
    bytes: 1117320736,
  }),
]);

// ggml-org/llama.cpp v1.2.0 nightly-tag.txt points to this release.
const runtime = {
  url: 'https://github.com/ggml-org/llama.cpp/releases/download/b13368/llama-b13368-bin-ubuntu-x64.tar.gz',
  sha256: '20bc773e5520fd593df1cd7f51d9845f4b7e565296fbda940db739727358ba83',
  bytes: 24501903,
};

export async function verifyAsset(file, { bytes, sha256 }) {
  const fd = await open(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await fd.stat();
    if (!stat.isFile() || stat.size !== bytes)
      throw new Error('AMC asset size mismatch');
    const hash = createHash('sha256');
    for await (const chunk of fd.createReadStream({ autoClose: false }))
      hash.update(chunk);
    if (hash.digest('hex') !== sha256)
      throw new Error('AMC asset SHA-256 mismatch');
  } finally {
    await fd.close();
  }
}

async function asset(cache, scratch, info) {
  const target = join(
    cache,
    info.sha256 + (info === runtime ? '.tar.gz' : '.gguf'),
  );
  try {
    await verifyAsset(target, info);
    return target;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const part = join(scratch, info.sha256);
  await execute(
    '/usr/bin/curl',
    [
      '-q',
      '--fail',
      '--silent',
      '--show-error',
      '--location',
      '--proto',
      '=https',
      '--max-filesize',
      String(info.bytes),
      '--connect-timeout',
      '15',
      '--retry',
      '2',
      '--retry-max-time',
      '150',
      '--max-time',
      '240',
      '--output',
      part,
      info.url,
    ],
    { env: {}, cwd: scratch, timeout: 400_000 },
  );
  await verifyAsset(part, info);
  await rename(part, target);
  return target;
}

// No TCP listener or proxy lookup. The socket is under a new 0700 directory.
function localJson(socketPath, path, payload, timeout) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath,
        path,
        method: payload ? 'POST' : 'GET',
        agent: false,
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(timeout),
      },
      (res) => {
        const parts = [];
        let size = 0;
        res.on('error', reject);
        res.on('data', (part) => {
          size += part.length;
          if (size > 128 * 1024)
            res.destroy(new Error('AMC inference response too large'));
          else parts.push(part);
        });
        res.on('end', () => {
          try {
            resolve({
              status: res.statusCode,
              body: JSON.parse(Buffer.concat(parts).toString('utf8')),
            });
          } catch {
            reject(new Error('AMC invalid inference response'));
          }
        });
      },
    );
    req.on('error', reject);
    req.end(payload && JSON.stringify(payload));
  });
}

function tokenLimit(maxTokens = 768) {
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 768) {
    throw new Error('AMC maxTokens must be an integer between 1 and 768');
  }
  return maxTokens;
}

// Use the narrow field vocabulary of the AMC owner and reviewer. Do not forward
// references, templates, executable tools or sampling parameters from input.
export function completionRequest(system, user, schema, maxTokens) {
  if (
    typeof system !== 'string' ||
    typeof user !== 'string' ||
    schema?.type !== 'object'
  ) {
    throw new Error('AMC invalid prompt or schema');
  }
  const entries = Object.entries(schema.properties ?? {});
  if (!entries.length) throw new Error('AMC empty schema');
  const properties = Object.fromEntries(
    entries.map(([name, field]) => {
      if (
        !['string', 'integer', 'boolean'].includes(field.type) ||
        (field.enum &&
          !(
            Array.isArray(field.enum) &&
            field.enum.length &&
            field.enum.every((v) => typeof v === 'string')
          ))
      ) {
        throw new Error('AMC unsupported field');
      }
      return [
        name,
        { type: field.type, ...(field.enum && { enum: field.enum }) },
      ];
    }),
  );
  return {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0,
    seed: 1,
    stream: false,
    cache_prompt: false,
    max_tokens: tokenLimit(maxTokens),
    response_format: {
      type: 'json_object',
      schema: {
        type: 'object',
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
      },
    },
  };
}

export async function checkedCompletion(
  reply,
  schema,
  options = {},
  status = 200,
) {
  // Charge the measured work before validating the generated content. Truncated,
  // refused and malformed replies with usage still count against this run.
  const { prompt_tokens: input, completion_tokens: output } =
    reply?.usage ?? {};
  if (
    !Number.isSafeInteger(input) ||
    input < 1 ||
    !Number.isSafeInteger(output) ||
    output < 0
  ) {
    throw new Error('AMC missing or invalid inference usage');
  }
  await options.onUsage?.({ input, output });
  if (status !== 200) throw new Error('AMC llama-server HTTP ' + status);
  if (output > tokenLimit(options.maxTokens))
    throw new Error('AMC output token limit exceeded');
  const choice = reply.choices?.[0];
  if (choice?.finish_reason !== 'stop' || choice.message?.tool_calls?.length) {
    throw new Error('AMC incomplete inference');
  }
  let result;
  try {
    result = JSON.parse(choice.message.content);
  } catch {
    throw new Error('AMC malformed completion');
  }
  if (
    !result ||
    typeof result !== 'object' ||
    Array.isArray(result) ||
    Object.keys(result).length !== Object.keys(schema.properties).length
  ) {
    throw new Error('AMC unexpected completion shape');
  }
  for (const [key, field] of Object.entries(schema.properties)) {
    if (
      !Object.hasOwn(result, key) ||
      (field.type === 'integer'
        ? !Number.isSafeInteger(result[key])
        : typeof result[key] !== field.type) ||
      (field.enum && !field.enum.includes(result[key]))
    ) {
      throw new Error('AMC invalid completion field');
    }
  }
  return result;
}

async function serve(scratch, model, run, options) {
  const socket = join(scratch, 'amc.sock');
  if (Buffer.byteLength(socket) > 107)
    throw new Error('AMC socket path too long');
  const child = spawn(
    join(scratch, 'llama-server'),
    [
      '--host',
      socket,
      '--model',
      model,
      '--offline',
      '--no-webui',
      '--no-chat-input-special',
      '--ctx-size',
      '8192',
      '--parallel',
      '1',
      '--threads',
      '4',
      '--no-context-shift',
    ],
    {
      cwd: scratch,
      stdio: 'ignore',
      env: { HOME: scratch, LD_LIBRARY_PATH: scratch, LANG: 'C.UTF-8' },
    },
  );
  const closed = new Promise((resolve) => {
    child.once('close', resolve);
    child.once('error', resolve);
  });
  const kill = () => child.kill('SIGKILL');
  process.once('exit', kill);
  try {
    const deadline = Date.now() + 90_000;
    for (;;) {
      if (!child.pid || child.exitCode !== null || child.signalCode) {
        throw new Error(
          'AMC llama-server startup failed: ' +
            (child.exitCode ?? child.signalCode ?? 'spawn'),
        );
      }
      if (Date.now() > deadline)
        throw new Error('AMC llama-server startup timeout');
      const health = await localJson(socket, '/health', undefined, 2000).catch(
        () => null,
      );
      if (health?.status === 200 && health.body?.status === 'ok') break;
      await delay(400);
    }
    return await run(async (system, user, schema) => {
      const body = completionRequest(system, user, schema, options.maxTokens);
      const reply = await localJson(
        socket,
        '/v1/chat/completions',
        body,
        210_000,
      );
      return checkedCompletion(
        reply.body,
        body.response_format.schema,
        options,
        reply.status,
      );
    });
  } finally {
    child.kill('SIGTERM');
    const timer = setTimeout(kill, 3000);
    await closed;
    clearTimeout(timer);
    process.off('exit', kill);
  }
}

export async function withModel(directory, modelId, run, options = {}) {
  const maxTokens = tokenLimit(options.maxTokens);
  const { onUsage } = options;
  if (onUsage !== undefined && typeof onUsage !== 'function')
    throw new Error('AMC invalid usage callback');
  const selection = cloudModels.find((item) => item.id === modelId);
  if (!selection) throw new Error('AMC unknown model');
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('AMC cloud inference requires Linux x64');
  }
  const cache = resolve(directory);
  await mkdir(cache, { recursive: true, mode: 0o700 });
  if ((await realpath(cache)) !== cache)
    throw new Error('AMC cache path must be real');
  const scratch = await mkdtemp(join(cache, '.run-'));
  try {
    const archive = await asset(cache, scratch, runtime);
    const model = await asset(cache, scratch, selection);
    // Never run an unpacked executable carried over from a cache.
    await execute(
      '/usr/bin/tar',
      ['-xzf', archive, '--strip-components=1', '--no-same-owner'],
      { cwd: scratch, env: { PATH: '/usr/bin:/bin' }, timeout: 45_000 },
    );
    return await serve(scratch, model, run, { maxTokens, onUsage });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
