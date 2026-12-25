// 端末用のモデルを、続きから取り込む（R-eve-local-llm-03、W-eve-local-llm-2 の段 1・2）。
// 途中で切れても、保存できた所の次から取る。台帳（lib/noah-model-catalog.mjs）の大きさと SHA-256 に合わない物は、使わずに消す。
// 同じ Wi-Fi の http の頁でも動くように、crypto.subtle（https だけ）を使わず、SHA-256 をここで計算する。

export class ModelFetchError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const K = new Uint32Array(64);
const H0 = new Uint32Array(8);
for (let n = 2, found = 0; found < 64; n++) {
  let prime = true;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
  if (!prime) continue;
  const bits = root => ((root - Math.floor(root)) * 0x100000000) >>> 0;
  if (found < 8) H0[found] = bits(Math.sqrt(n));
  K[found++] = bits(Math.cbrt(n));
}

/** 少しずつ足せる SHA-256。 */
export function createSha256() {
  const h = H0.slice(), w = new Uint32Array(64), tail = new Uint8Array(64);
  let held = 0, total = 0;
  function block(data, at) {
    for (let i = 0; i < 16; i++, at += 4) w[i] = (data[at] << 24) | (data[at + 1] << 16) | (data[at + 2] << 8) | data[at + 3];
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = w[i - 16] + w[i - 7] + (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10));
    }
    let [a, b, c, d, e, f, g, last] = h;
    for (let i = 0; i < 64; i++) {
      const x = (last + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const y = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      last = g; g = f; f = e; e = (d + x) | 0; d = c; c = b; b = a; a = (x + y) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += last;
  }
  return {
    update(data) {
      let at = 0;
      total += data.length;
      if (held) {
        const take = Math.min(64 - held, data.length);
        tail.set(data.subarray(0, take), held);
        held += take; at = take;
        if (held < 64) return this;
        block(tail, 0); held = 0;
      }
      for (; at + 64 <= data.length; at += 64) block(data, at);
      tail.set(data.subarray(at), 0);
      held = data.length - at;
      return this;
    },
    hex() {
      const size = total, end = new Uint8Array(held < 56 ? 64 : 128);
      end.set(tail.subarray(0, held)); end[held] = 0x80;
      const view = new DataView(end.buffer);
      view.setUint32(end.length - 8, Math.floor(size / 0x20000000));
      view.setUint32(end.length - 4, (size * 8) >>> 0);
      for (let at = 0; at < end.length; at += 64) block(end, at);
      return [...h].map(v => v.toString(16).padStart(8, '0')).join('');
    },
  };
}

/** 1 回に取る大きさ。切れた時に取り直すのは、最大でもこの分だけ。候補。 */
export const MODEL_CHUNK_BYTES = 8 * 1024 * 1024;
/** 端末の空きに残しておく分。候補。 */
export const MODEL_SPARE_BYTES = 200 * 1024 * 1024;

/** 取り込む前の確かめ。network: 'wifi' | 'cellular' | 'unknown'。空きが分からない時（freeBytes が null）は、保存の失敗で知らせる。 */
export function modelFetchProblem({ model, have = 0, freeBytes = null, network = 'unknown', wifiOnly = true, wifiConfirmed = false }) {
  if (wifiOnly && network === 'cellular') return { code: 'cellular', message: 'Wi-Fi につないでから、取り込んでください。' };
  if (wifiOnly && network === 'unknown' && !wifiConfirmed) return { code: 'confirm-wifi', message: 'Wi-Fi につながっている事を、確かめてください。' };
  if (freeBytes !== null && freeBytes < model.bytes - have + MODEL_SPARE_BYTES)
    return { code: 'space', message: `端末の空きが足りません。あと ${Math.ceil((model.bytes - have + MODEL_SPARE_BYTES - freeBytes) / 1e6)} MB 空けてください。` };
  return null;
}

/**
 * 続きから取り込む。store は、そのモデルの版（digest）だけの置き場所:
 *   size() 保存できた大きさ / append(offset, bytes) 末尾に足す / chunks() 先頭から順に読む / verified() / markVerified() / reset()
 * 古い版の置き場所には触らない。消してよいのは、これが成功で返った後だけ。
 */
export async function fetchNoahModel({ model, url, store, fetcher = fetch, signal, onProgress = () => {}, chunkBytes = MODEL_CHUNK_BYTES, wait = ms => new Promise(done => setTimeout(done, ms)) }) {
  if (await store.verified()) { onProgress(model.bytes); return { resumedFrom: model.bytes }; }
  let have = await store.size();
  if (have > model.bytes) { await store.reset(); have = 0; }
  const resumedFrom = have;
  onProgress(have);
  for (let failures = 0; have < model.bytes;) {
    signal?.throwIfAborted();
    const to = Math.min(have + chunkBytes, model.bytes) - 1;
    let bytes;
    try {
      const response = await fetcher(url, { headers: { Range: `bytes=${have}-${to}` }, signal, cache: 'no-store' });
      if (response.status !== 206 || response.headers.get('content-range') !== `bytes ${have}-${to}/${model.bytes}`) {
        await response.body?.cancel?.();
        if (response.status >= 500 || response.status === 429) throw new Error('busy');
        throw new ModelFetchError('source', '配る元のモデルが、台帳の物と合いません。');
      }
      bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length !== to - have + 1) throw new Error('short');
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof ModelFetchError) throw error;
      if (++failures >= 4) throw new ModelFetchError('network', '通信が切れました。もう一度押すと、続きから取り込みます。');
      await wait(1000 * 2 ** failures);
      continue;
    }
    await store.append(have, bytes);
    have += bytes.length;
    failures = 0;
    onProgress(have);
  }
  const sha = createSha256();
  for await (const bytes of store.chunks()) { signal?.throwIfAborted(); sha.update(bytes); }
  if (sha.hex() !== model.digest) {
    await store.reset();
    throw new ModelFetchError('digest', '受け取ったモデルが、台帳の版と合いません。使わずに消しました。');
  }
  await store.markVerified();
  return { resumedFrom };
}
