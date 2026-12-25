// 手元の llama.cpp（llama-server）をつなぐ役。127.0.0.1 だけを呼ぶ。モデルは取りに行かない。
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, realpathSync } from 'node:fs';
import { noahModel, isNoahUnfilteredModelName } from '../../lib/noah-model-catalog.mjs';
import { BENCH_MODELS, SETTINGS } from './bench.mjs';

export async function fileSha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

/** 無検閲のモデルは、名前とファイルの場所の両方で断る。 */
export function refuseUnfiltered(...names) {
  if (names.some((n) => isNoahUnfilteredModelName(n) || noahModel(n)?.unfiltered)) throw new Error('無検閲のモデルは使いません。');
}

/**
 * 一覧の digest は、Ollama の manifest の SHA-256。重みのハッシュは manifest の中にある。
 * manifest と重みの両方を照合し、1 つでも合わなければ止まる。
 */
export async function verifyModel({ id, manifestPath, ggufPath }) {
  refuseUnfiltered(id, ggufPath);
  if (!BENCH_MODELS.includes(id)) throw new Error('測るモデルは、決めた 2 つだけです。');
  const manifest = readFileSync(manifestPath);
  const digest = createHash('sha256').update(manifest).digest('hex');
  if (digest !== noahModel(id).digest) throw new Error('モデルの manifest のハッシュが、一覧と合いません。');
  const layers = JSON.parse(manifest).layers.filter((l) => l.mediaType === 'application/vnd.ollama.image.model');
  const ggufSha256 = await fileSha256(ggufPath);
  if (layers.length !== 1 || layers[0].digest !== `sha256:${ggufSha256}`) throw new Error('重みのファイルのハッシュが、一覧と合いません。');
  return { id, digest, ggufSha256 };
}

/** 偽の答え（別のモデル・別の量子化）を作る時の重み。渡されたハッシュと照合する。 */
export async function verifyFakeModel({ id, ggufPath, expectedSha256 }) {
  refuseUnfiltered(id, ggufPath);
  const ggufSha256 = await fileSha256(ggufPath);
  if (ggufSha256 !== expectedSha256) throw new Error('重みのファイルのハッシュが、渡された値と合いません。');
  return { id, digest: null, ggufSha256 };
}

export async function llamaServer({ origin = 'http://127.0.0.1:8080', ggufPath, topK = 20, fetcher = fetch }) {
  const base = new URL(origin);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) throw new Error('手元の llama.cpp だけを呼びます。');
  const call = async (path, body) => {
    const res = await fetcher(new URL(path, base), body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'error' }
      : { redirect: 'error' });
    if (!res.ok) throw new Error(`llama.cpp の ${path} が ${res.status} を返しました。`);
    return res.json();
  };
  const props = await call('/props');
  if (!props.model_path || realpathSync(props.model_path) !== realpathSync(ggufPath)) throw new Error('llama.cpp が、照合したファイルと違うモデルを動かしています。');
  if (!props.build_info) throw new Error('llama.cpp の版が読めません。');
  if (props.total_slots !== SETTINGS.parallel) throw new Error('llama-server は、同時に 1 つ（-np 1）で動かしてください。');
  const vocabSize = (await call('/v1/models')).data?.[0]?.meta?.n_vocab;
  if (!Number.isSafeInteger(vocabSize)) throw new Error('モデルの語の数が読めません。');
  const tokenize = async (content) => (await call('/tokenize', { content, add_special: false, parse_special: true })).tokens;
  const endIds = await tokenize(props.eos_token);
  if (endIds.length !== 1) throw new Error('終わりの印が読めません。');

  const prompts = new Map();
  const promptTokens = async (question, noThink) => {
    if (!prompts.has(question.id)) {
      const content = question.prompt + (noThink ? '\n/no_think' : '');
      const { prompt } = await call('/apply-template', { messages: [{ role: 'user', content }] });
      prompts.set(question.id, await tokenize(prompt));
    }
    return prompts.get(question.id);
  };
  const adapter = (noThink) => ({
    vocabSize, endIds,
    async generate(question) {
      const r = await call('/completion', {
        prompt: await promptTokens(question, noThink), n_predict: question.maxTokens, temperature: SETTINGS.temperature,
        seed: SETTINGS.seed, cache_prompt: false, return_tokens: true,
      });
      const tokens = [...(r.tokens ?? [])];
      if (endIds.includes(tokens.at(-1))) tokens.pop();
      return { tokens, stop: r.stop_type, text: r.content };
    },
    async top(question, prefix) {
      const r = await call('/completion', {
        prompt: [...await promptTokens(question, noThink), ...prefix], n_predict: 1, temperature: 0,
        seed: SETTINGS.seed, cache_prompt: true, n_probs: topK,
      });
      return (r.completion_probabilities?.[0]?.top_logprobs ?? []).map(({ id, logprob }) => ({ id, logprob }));
    },
  });
  return { version: props.build_info, forModel: (id) => adapter(id.startsWith('qwen3:')) };
}
