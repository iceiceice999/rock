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
    // Owner-only, never chosen automatically (task 147). The digest is the Ollama manifest that
    // Hugging Face serves for this tag; its model layer is the GGUF verified on 2026-12-04
    // (revision c9e90669…, sha256 b1324e2f…, 2,497,281,312 bytes). Any other file fails `verified`.
    id: 'hf.co/mradermacher/Huihui-Qwen3-4B-Instruct-2507-abliterated-GGUF:Q4_K_M',
    name: 'Qwen 3 · 4B 2507（制限の少ないモデル・無検閲）',
    digest: '95a74b8868f87070315f5d1a8bc3349ee9aa5e5c94e049980181c467b2e91666',
    bytes: 2497283468,
    license: 'Apache-2.0',
    source: 'https://huggingface.co/mradermacher/Huihui-Qwen3-4B-Instruct-2507-abliterated-GGUF/blob/c9e90669eeb205d5af35c28a3e9983fc9293c2ec/Huihui-Qwen3-4B-Instruct-2507-abliterated.Q4_K_M.gguf',
    derivedFrom: null,
    unfiltered: true,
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
    NOAH_MODELS.some((m) => m.unfiltered && (name === m.id || name.endsWith('/' + noahAliasTail(m)))));
