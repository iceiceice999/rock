// Reviewed local model versions. Mutable provider tags are never readiness proof.
export const NOAH_MODELS = Object.freeze([
  Object.freeze({
    id: 'qwen2.5:1.5b',
    name: 'Qwen 2.5 · 1.5B',
    digest: '65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b',
    bytes: 986061892,
    license: 'Apache-2.0',
    source: 'https://ollama.com/library/qwen2.5:1.5b',
    derivedFrom: null,
  }),
  Object.freeze({
    id: 'qwen3:4b',
    name: 'Qwen 3 · 4B',
    digest: '359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7',
    bytes: 2497293931,
    license: 'Apache-2.0',
    source: 'https://ollama.com/library/qwen3:4b',
    derivedFrom: null,
  }),
  Object.freeze({
    id: 'qwen2.5-tools:1.5b-v1',
    name: 'Qwen 2.5 · 1.5B（Tool接続版）',
    digest: '51ba27975e0ff834e9d0208a8201a35ad174662ed5d624db46d6ba78e3808e84',
    bytes: 986061525,
    license: 'Apache-2.0',
    source: 'https://ollama.com/library/qwen2.5:1.5b',
    derivedFrom: Object.freeze({
      id: 'qwen2.5:1.5b',
      transform: 'tool-functions-json/1',
      templateSha256: 'eb4402837c7829a690fa845de4d7f3fd842c2adee476d5341da8a46ea9255175',
      resultTemplateSha256: '9e526123f197acde65c7710224e35f9b2aacb1120f6c524e2e862a21d831bd7b',
    }),
  }),
  Object.freeze({
    // Owner-only, never chosen automatically (task 147). Pulled from `createdFrom.id`: the Ollama
    // manifest Hugging Face serves, whose model layer is the GGUF verified on 2026-12-04
    // (revision c9e90669…, sha256 b1324e2f…, 2,497,281,312 bytes). That manifest carries Qwen3's
    // thinking template, which breaks this non-thinking model, so Noah recreates it with Ollama's
    // own qwen3:4b-instruct-2507 template. `digest`/`bytes` are the result (reproduced by Ollama).
    id: 'huihui-qwen3-4b-2507-abliterated:q4km-instruct-v1',
    name: 'Qwen 3 · 4B 2507（制限の少ないモデル・無検閲）',
    digest: '1b4f3e8efbe447135853b9dd8127b5771a38dbd582eebda7fb08bbff919de11a',
    bytes: 2497282907,
    license: 'Apache-2.0',
    source: 'https://huggingface.co/mradermacher/Huihui-Qwen3-4B-Instruct-2507-abliterated-GGUF/blob/c9e90669eeb205d5af35c28a3e9983fc9293c2ec/Huihui-Qwen3-4B-Instruct-2507-abliterated.Q4_K_M.gguf',
    derivedFrom: null,
    unfiltered: true,
    createdFrom: Object.freeze({
      id: 'hf.co/mradermacher/Huihui-Qwen3-4B-Instruct-2507-abliterated-GGUF:Q4_K_M',
      digest: '95a74b8868f87070315f5d1a8bc3349ee9aa5e5c94e049980181c467b2e91666',
      bytes: 2497283468,
      transform: 'qwen3-instruct-no-think/1',
      templateSha256: '2d54db2b9bb29ce7db54fea63a891f5859603813c555b1f88b5e0994652897f9',
      resultTemplateSha256: 'eade0a07cac7712787bbce23d12f9306adb4781d873d1df6e16f7840fa37afec',
    }),
  }),
]);
export const noahModel = (id) => NOAH_MODELS.find((m) => m.id === id);
export const noahModelDigest = (id) => noahModel(id)?.digest;
// Ollama names allow one host/namespace prefix, so the Noah alias flattens `/` as well as `:`.
export const noahAliasTail = (m) => `${m.id.replace(/[:/]/g, '-')}:${m.digest.slice(0, 16)}`;

// Shown before the first use of an unfiltered model. Change the version when the text changes,
// so the owner is asked again.
export const NOAH_UNFILTERED_CONSENT = 'noah-unfiltered-consent/1';
export const NOAH_UNFILTERED_NOTICE = Object.freeze([
  'このモデルは、答えを断る仕組みを弱めてあります。',
  '不適切な内容や、間違った内容が出る事があります。',
  '未成年の人と、人前で見せる場面には向きません。',
  '出た内容をどう使うかの責任は、使う人にあります。法律を守ってください。',
  'このモデルが、道具を動かしたり、お金を使ったりする事はありません。今までどおり、確認が出ます。',
]);
const UNFILTERED_WORDS = /abliterat|uncensor|unfilter|heretic|decensor/i;
// Automatic selection skips these: catalog models marked unfiltered, their Noah aliases, and any
// installed model whose name says its refusals were removed (for example one pulled by hand).
export const isNoahUnfilteredModelName = (name) =>
  typeof name === 'string' &&
  (UNFILTERED_WORDS.test(name) ||
    NOAH_MODELS.some((m) => m.unfiltered && (name === m.id || name === m.createdFrom?.id || name.endsWith('/' + noahAliasTail(m)))));

// Models for reading the person's own files on the person's own computer (手放す物を見分ける).
// Ollama runs them on 127.0.0.1; none is a cloud model. The order matters only until the models are
// compared on the person's Mac (toolkits/noah-letting-go/bench.mjs): the first one that fits is used.
// `paramsB` is the size in billions of parameters: under 7 is never the default (R-noah-letting-go-03).
// `minGB` is the computer's memory and `sizeGB` the download. All numbers are candidates (候補).
// `ownerChoice: true` is a large model: used only when the owner chooses it, never automatically.
// `unfiltered: true` is never a candidate for this work.
// 実装の日に Ollama で配られている名前か、大きさが合うかは未確認: qwen3:14b・qwen3.5:9b・qwen2.5:7b。
export const NOAH_FILE_JUDGE_MODELS = Object.freeze([
  Object.freeze({ id: 'gemma4:26b', paramsB: 26, minGB: 30, sizeGB: 18, ownerChoice: true, unfiltered: false }),
  Object.freeze({ id: 'gemma4:12b', paramsB: 12, minGB: 15, sizeGB: 8, ownerChoice: false, unfiltered: false }),
  Object.freeze({ id: 'qwen3:14b', paramsB: 14, minGB: 24, sizeGB: 9.3, ownerChoice: false, unfiltered: false }),
  Object.freeze({ id: 'qwen3.5:9b', paramsB: 9, minGB: 15, sizeGB: 6.6, ownerChoice: false, unfiltered: false }),
  Object.freeze({ id: 'qwen2.5:7b', paramsB: 7, minGB: 12, sizeGB: 4.7, ownerChoice: false, unfiltered: false }),
  Object.freeze({ id: 'gemma4:e4b', paramsB: 4, minGB: 7, sizeGB: 6.6, ownerChoice: false, unfiltered: false }),
  Object.freeze({ id: 'gemma4:e2b', paramsB: 2, minGB: 0, sizeGB: 4.6, ownerChoice: false, unfiltered: false }),
]);

// Phone model (R-eve-local-llm-01・02, W-eve-local-llm-1). One GGUF file for the browser, kept apart from
// NOAH_MODELS because those rows are Ollama manifests. `digest` is the SHA-256 of the file itself: it is the
// content address of the model layer in Ollama's qwen2.5:0.5b manifest (downloaded and re-hashed 2026-12-25).
export const NOAH_PHONE_MODELS = Object.freeze([
  Object.freeze({
    id: 'qwen2.5:0.5b-phone',
    name: 'Qwen 2.5 · 0.5B（携帯用）',
    digest: 'c5396e06af294bd101b30dce59131a76d2b773e76950acc870eda801d3ab0515',
    bytes: 397807936,
    license: 'Apache-2.0',
    source: 'https://ollama.com/library/qwen2.5:0.5b',
  }),
]);
