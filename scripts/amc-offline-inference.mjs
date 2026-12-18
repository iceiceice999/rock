// Use Eve's standard local models only. No discovery, pull, CLI or network fallback.
import http from 'node:http';
import os from 'node:os';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import {
  checkedCompletion,
  completionRequest,
} from './amc-cloud-inference.mjs';

const catalog = engineeringModels.map(({ id, digest, bytes }) =>
  Object.freeze({ id, sha256: digest, bytes }),
);

function ollama(body) {
  // A dedicated agent avoids environment proxies. node:http never follows redirects.
  return new Promise((resolve, reject) => {
    const fail = () =>
      reject(Error('AMC local Ollama unavailable or invalid reply'));
    const request = http.request(
      {
        hostname: '127.0.0.1',
        port: 11434,
        family: 4,
        agent: new http.Agent({ keepAlive: false, proxyEnv: {} }),
        method: body ? 'POST' : 'GET',
        path: body ? '/api/chat' : '/api/tags',
        signal: AbortSignal.timeout(body ? 180_000 : 20_000),
        headers: { 'content-type': 'application/json' },
      },
      (response) => {
        response.on('error', fail);
        if (response.statusCode !== 200) {
          response.destroy();
          return fail();
        }
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > 1_048_576) {
            response.destroy();
            return fail();
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            fail();
          }
        });
      },
    );
    request.on('error', fail);
    request.end(body && JSON.stringify(body));
  });
}

export async function offlineModels() {
  const { models } = await ollama();
  if (!Array.isArray(models)) throw Error('AMC local model list missing');
  const limit = Math.floor(os.totalmem() / 4);
  return catalog.filter(({ id, sha256, bytes }) => {
    if (bytes > limit) return false;
    const tags = models.filter((row) => row?.name === id);
    const tag = tags[0];
    return (
      tags.length === 1 &&
      tag.size === bytes &&
      !tag.remote_host &&
      !tag.remote_model &&
      (tag.digest === sha256 || tag.digest === 'sha256:' + sha256)
    );
  });
}

async function assertReady(id) {
  if (!(await offlineModels()).some((item) => item.id === id))
    throw Error('AMC local model missing, changed or over memory budget');
}

export async function withOfflineModel(
  _directory,
  id,
  run,
  { onUsage, maxTokens = 768 } = {},
) {
  if (!catalog.some((item) => item.id === id))
    throw Error('AMC unsupported local model');
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 768)
    throw Error('AMC invalid maxTokens');
  return run(async (system, user, schema) => {
    const {
      messages,
      response_format: { schema: format },
    } = completionRequest(system, user, schema, maxTokens);
    // A tag may have been replaced since selection, or between two prompts.
    await assertReady(id);
    const reply = await ollama({
      model: id,
      messages,
      format,
      stream: false,
      think: false,
      options: { temperature: 0, num_ctx: 8192, num_predict: maxTokens },
    });
    const done =
      reply?.model === id &&
      reply.done === true &&
      reply.done_reason === 'stop' &&
      reply.message?.role === 'assistant' &&
      !reply.message.refusal &&
      !reply.message.thinking;
    const result = await checkedCompletion(
      {
        usage: {
          prompt_tokens: reply?.prompt_eval_count,
          completion_tokens: reply?.eval_count,
        },
        choices: [
          { finish_reason: done ? 'stop' : 'invalid', message: reply?.message },
        ],
      },
      format,
      { onUsage, maxTokens },
    );
    await assertReady(id);
    return result;
  });
}
