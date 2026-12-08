/**
 * 意味の近さ（task 176。設計は docs/noah/spec-176-need-resolution.md の 4 章）。
 *
 * 言い方が違っても同じ負だとわかるように、文を数の並び（ベクトル）にして、向きの近さ（cos）で比べる。
 * 本番のモデルは ruri-v3-30m（名古屋大学 cl-nagoya の日本語の埋め込みモデル、Apache-2.0）を ONNX にして int8 にした物（37MB）。
 * 本人の文は本人の端末の中で数にし、外へ送らない。部品のカードの数は、公開の文なので、前もって計算して data/ に置く。
 *
 * 2026-12-09 に 15 組の言い換え（似た負 9 組・違う負 6 組）で比べた結果（scratch で計測。PR 本文に記録）:
 *   ruri-v3-30m int8   似た組の最低 0.838 > 違う組の最高 0.816 → 全部の組を分けられた
 *   multilingual-e5-small  似た組の最低 0.847 < 違う組の最高 0.865 → 重なった
 *   paraphrase-multilingual-MiniLM  似た組の最低 0.123 < 違う組の最高 0.394 → 重なった
 *
 * 試験と、モデルの無い所のために、言葉の切れ端（1〜3 文字）を数える代わりの埋め込み（noahHashEmbedder）も置く。
 * こちらは言い換えに弱いので、本番では使わない。どちらの埋め込みで作った数かを、ファイルと計算の両方に書き、混ぜたら止める。
 * 学習はしない（数え方の決まった計算だけ）。
 */

export type NoahNeedEmbedder = {
  /** 何で作った数か。ファイルの数と混ぜないために比べる。 */
  id: string;
  dims: number;
  /** この値以上なら「同じ負」とみなす（文どうし）。 */
  sameThreshold: number;
  /** 文を数にする。kind で、比べ方に合った前置きを付ける（query＝本人の文、document＝部品のカード、same＝文どうし）。 */
  embed(texts: readonly string[], kind: 'query' | 'document' | 'same'): Promise<Float32Array[]>;
};

/** 本番のモデル。ファイルの指紋で取り違えを防ぐ。端末へは自社の置き場から配る（task 176 の 4 章）。 */
export const NOAH_RURI_MODEL = Object.freeze({
  id: 'ruri-v3-30m-int8',
  base: 'cl-nagoya/ruri-v3-30m',
  license: 'Apache-2.0',
  source: 'Xinexin/nearword-ruri-v3-30m-onnx',
  model: { file: 'onnx/model_quantized.onnx', bytes: 37_063_753, sha256: '40f09d1a42e02c2347dc2d2071adfd4a200aee62149315c640c9b4f9857155af' },
  tokenizer: { file: 'tokenizer.json', bytes: 6_724_873, sha256: '0a94ac9a0a02c067bdef25b72ae9f4ee33f48f552e55988d444f6d25eeb1d062' },
  dims: 256,
  /** ruri-v3 の決まった前置き。検索は「検索クエリ: 」と「検索文書: 」、文どうしの近さは前置き無し。 */
  prefix: { query: '検索クエリ: ', document: '検索文書: ', same: '' },
  sameThreshold: 0.83,
});

/** transformers.js の feature-extraction（mean pooling・正規化）を、Noah の埋め込みの形にする。 */
export function noahRuriEmbedder(extract: (texts: string[], options: { pooling: 'mean'; normalize: true }) => Promise<{ tolist(): number[][] }>): NoahNeedEmbedder {
  return {
    id: NOAH_RURI_MODEL.id,
    dims: NOAH_RURI_MODEL.dims,
    sameThreshold: NOAH_RURI_MODEL.sameThreshold,
    async embed(texts, kind) {
      if (!texts.length) return [];
      const out: Float32Array[] = [];
      // 一度に大きく渡すと、スマホで固まる。32 件ずつ。
      for (let i = 0; i < texts.length; i += 32) {
        const rows = (await extract(texts.slice(i, i + 32).map((text) => NOAH_RURI_MODEL.prefix[kind] + text), { pooling: 'mean', normalize: true })).tolist();
        for (const row of rows) {
          if (row.length !== NOAH_RURI_MODEL.dims) throw new Error(`埋め込みの次元が ${row.length} です（${NOAH_RURI_MODEL.dims} のはず）。`);
          out.push(Float32Array.from(row));
        }
      }
      return out;
    },
  };
}

const fnv = (text: string) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  return hash >>> 0;
};

/**
 * 代わりの埋め込み（試験とモデルの無い所のため）。文の 1〜3 文字の切れ端を数え、決まった場所へ足して、長さを 1 にする。
 * 同じ文字を多く持つ文ほど近い。言い換え（「眠れない」と「不眠」）はわからない。
 */
export function noahHashEmbedder(dims = 256): NoahNeedEmbedder {
  const one = (raw: string) => {
    const text = String(raw ?? '').normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
    const vector = new Float32Array(dims);
    const chars = Array.from(text);
    for (let n = 1; n <= 3; n += 1)
      for (let i = 0; i + n <= chars.length; i += 1) {
        const gram = chars.slice(i, i + n).join('');
        if (gram.trim().length < n) continue;
        const hash = fnv(`${n}:${gram}`);
        vector[hash % dims] += (hash & 0x80000000 ? -1 : 1) * n;
      }
    return noahNormalize(vector);
  };
  return { id: `hash-ngram-${dims}`, dims, sameThreshold: 0.45, embed: async (texts) => texts.map(one) };
}

export function noahNormalize(vector: Float32Array): Float32Array {
  let sum = 0;
  for (const value of vector) sum += value * value;
  const length = Math.sqrt(sum);
  if (length > 0) for (let i = 0; i < vector.length; i += 1) vector[i] /= length;
  return vector;
}

/** 向きの近さ（どちらも長さ 1 の前提）。 */
export function noahCosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) throw new Error('次元が違う数は比べられません。');
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
}

/** いくつかの数の平均の向き（長さ 1 にする）。重みを付けられる。 */
export function noahCentroid(vectors: readonly Float32Array[], weights?: readonly number[]): Float32Array {
  if (!vectors.length) throw new Error('数がありません。');
  const out = new Float32Array(vectors[0].length);
  vectors.forEach((vector, index) => { const w = weights?.[index] ?? 1; for (let i = 0; i < out.length; i += 1) out[i] += vector[i] * w; });
  return noahNormalize(out);
}

// ---------------------------------------------------------------------------
// ファイルに置く形（部品のカードの前計算）。1 つの数を int8 にして、base64 で並べる。
// ---------------------------------------------------------------------------

export type NoahVectorFile = {
  schema: 'noah-need-vectors/1';
  embedder: string;
  dims: number;
  /** 何の文を数にしたか（カードの鍵の並び）。 */
  keys: string[];
  /** 元の文の指紋（変わったら作り直す）。カードの鍵ごと。 */
  textHash: string[];
  /** int8 の並び（keys の順、dims ずつ）を base64 にした物。 */
  data: string;
  /** 1 つの数ごとの倍率（int8 → 元の値）。 */
  scale: number[];
};

const toBase64 = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]);
  return btoa(text);
};
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

/** 文の指紋（FNV を 2 回。並びの変化を見つけるためで、守りのための物ではない）。 */
export const noahTextHash = (text: string) => `${fnv(text).toString(16).padStart(8, '0')}${fnv(`~${text}`).toString(16).padStart(8, '0')}`;

export function noahPackVectors(embedder: Pick<NoahNeedEmbedder, 'id' | 'dims'>, keys: readonly string[], texts: readonly string[], vectors: readonly Float32Array[]): NoahVectorFile {
  if (keys.length !== vectors.length || texts.length !== vectors.length) throw new Error('鍵と文と数の数が合いません。');
  const bytes = new Uint8Array(keys.length * embedder.dims);
  const scale: number[] = [];
  vectors.forEach((vector, row) => {
    if (vector.length !== embedder.dims) throw new Error('次元が合いません。');
    let max = 0;
    for (const value of vector) max = Math.max(max, Math.abs(value));
    const s = max / 127 || 1;
    scale.push(Number(s.toPrecision(7)));
    for (let i = 0; i < vector.length; i += 1) bytes[row * embedder.dims + i] = (Math.round(vector[i] / s) + 256) % 256;
  });
  return { schema: 'noah-need-vectors/1', embedder: embedder.id, dims: embedder.dims, keys: [...keys], textHash: texts.map(noahTextHash), data: toBase64(bytes), scale };
}

export function noahUnpackVectors(file: NoahVectorFile, embedder?: Pick<NoahNeedEmbedder, 'id' | 'dims'>): Map<string, Float32Array> {
  if (file.schema !== 'noah-need-vectors/1') throw new Error('ファイルの形が違います。');
  if (embedder && (embedder.id !== file.embedder || embedder.dims !== file.dims)) throw new Error(`ファイルの数は ${file.embedder} で作った物で、今の埋め込み ${embedder.id} とは比べられません。`);
  const bytes = fromBase64(file.data);
  if (bytes.length !== file.keys.length * file.dims || file.scale.length !== file.keys.length) throw new Error('ファイルの数の長さが合いません。');
  const out = new Map<string, Float32Array>();
  file.keys.forEach((key, row) => {
    const vector = new Float32Array(file.dims);
    for (let i = 0; i < file.dims; i += 1) { const b = bytes[row * file.dims + i]; vector[i] = (b > 127 ? b - 256 : b) * file.scale[row]; }
    out.set(key, noahNormalize(vector));
  });
  return out;
}
