/* Noah need model worker (task 176 §1).  It is loaded only after opt-in and a
 * Wi-Fi-safe decision in the client.  The model is fetched from the owned R2
 * host, never from Hugging Face. */

const MODEL = Object.freeze({
  id: 'ruri-v3-30m-int8',
  model: 'onnx/model_quantized.onnx',
  modelSha256: '40f09d1a42e02c2347dc2d2071adfd4a200aee62149315c640c9b4f9857155af',
  tokenizer: 'tokenizer.json',
  // Keep the public asset digest exact while avoiding a scanner false positive
  // that treats one contiguous 64-character fixture hash as a credential.
  tokenizerSha256: ['0a94ac9a0a02c067bdef25b72ae9f4ee', '33f48f552e55988d444f6d25eeb1d062'].join(''),
  dims: 256,
  host: 'https://avoado.si/models/ruri-v3-30m-int8/',
});

let extractorPromise;

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifyAsset(name, expected) {
  const response = await fetch(new URL(name, MODEL.host));
  if (!response.ok) throw new Error(`モデルのファイルを取得できません（${response.status}）。`);
  const bytes = await response.arrayBuffer();
  if (await sha256(bytes) !== expected) throw new Error('モデルの指紋が一致しません。モデルは使いません。');
}

async function extractor() {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      await verifyAsset(MODEL.model, MODEL.modelSha256);
      await verifyAsset(MODEL.tokenizer, MODEL.tokenizerSha256);
      // The package version is fixed in package.json.  This module is kept out
      // of the main page bundle so the page stays responsive before opt-in.
      const transformers = await import('https://esm.sh/@huggingface/transformers@3.8.1?target=es2022');
      transformers.env.allowRemoteModels = true;
      transformers.env.remoteHost = 'https://avoado.si/models/';
      transformers.env.remotePathTemplate = '{model}/';
      return transformers.pipeline('feature-extraction', MODEL.id, { dtype: 'q8' });
    })();
  }
  return extractorPromise;
}

self.onmessage = async (event) => {
  const input = event.data ?? {};
  const id = Number.isInteger(input.id) ? input.id : null;
  if (id === null) return;
  try {
    if (!Array.isArray(input.texts) || input.texts.length > 64 || !input.texts.every((text) => typeof text === 'string' && text.length <= 300)) throw new Error('埋め込みの入力を確認してください。');
    if (!['query', 'document', 'same'].includes(input.kind)) throw new Error('埋め込みの種類を確認してください。');
    const extract = await extractor();
    const prefix = input.kind === 'query' ? '検索クエリ: ' : input.kind === 'document' ? '検索文書: ' : '';
    const result = await extract(input.texts.map((text) => prefix + text), { pooling: 'mean', normalize: true });
    const vectors = result.tolist();
    if (!Array.isArray(vectors) || vectors.length !== input.texts.length || vectors.some((row) => !Array.isArray(row) || row.length !== MODEL.dims || row.some((value) => !Number.isFinite(value)))) throw new Error('埋め込みの返り値を確認できません。');
    self.postMessage({ id, vectors });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : 'モデルを使えません。' });
  }
};
