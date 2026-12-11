/**
 * Noah の埋め込みを Web Worker へ渡す橋（task 176 §1）。
 * 文とベクトルはこの端末から出さない。Worker の取得に失敗した時は、
 * 呼び出し側が既存の lexical/hash fallback を使えるよう、ここでは例外を
 * そのまま返す。
 */

import { NOAH_RURI_MODEL, noahTextHash, type NoahNeedEmbedder } from './noah-need-embed.ts';

export const NOAH_NEED_WORKER_PATH = '/noah-need/worker.mjs';
export const NOAH_NEED_VECTOR_DB = 'noah-need-vectors';

type EmbedKind = 'query' | 'document' | 'same';
type WorkerMessage = { data?: { id?: number; vectors?: number[][]; error?: string } };
type WorkerLike = {
  postMessage(value: unknown): void;
  addEventListener(type: 'message', listener: (event: WorkerMessage) => void): void;
  addEventListener(type: 'error', listener: (event: ErrorEvent) => void): void;
  removeEventListener?(type: 'message', listener: (event: WorkerMessage) => void): void;
  removeEventListener?(type: 'error', listener: (event: ErrorEvent) => void): void;
  terminate?(): void;
};

export type NoahNeedVectorCache = {
  get(key: string): Promise<Float32Array | null>;
  set(entries: readonly { key: string; vector: Float32Array }[]): Promise<void>;
};

function openVectorStore(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(NOAH_NEED_VECTOR_DB, 1);
      request.onupgradeneeded = () => { request.result.createObjectStore('vectors'); };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('ベクトルの保存先を開けません。'));
    } catch (error) { reject(error); }
  });
}

export const noahNeedIndexedDbCache: NoahNeedVectorCache = {
  async get(key) {
    try {
      const db = await openVectorStore();
      if (!db) return null;
      const value = await new Promise<unknown>((resolve, reject) => {
        const request = db.transaction('vectors', 'readonly').objectStore('vectors').get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return Array.isArray(value) && value.length === NOAH_RURI_MODEL.dims && value.every((item) => typeof item === 'number' && Number.isFinite(item))
        ? Float32Array.from(value) : null;
    } catch { return null; }
  },
  async set(entries) {
    if (!entries.length) return;
    try {
      const db = await openVectorStore();
      if (!db) return;
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction('vectors', 'readwrite');
        const store = transaction.objectStore('vectors');
        for (const entry of entries) store.put([...entry.vector], entry.key);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error ?? new Error('ベクトルを保存できません。'));
      });
      db.close();
    } catch { /* ベクトルのキャッシュは、計算の必須条件ではない。 */ }
  },
};

export type NoahNeedWorkerOptions = {
  workerFactory?: () => WorkerLike;
  cache?: NoahNeedVectorCache;
  timeoutMs?: number;
};

/** Worker から返った値の形を確認し、NaN・異なる次元を計算へ入れない。 */
export function noahNeedVectors(value: unknown): Float32Array[] {
  if (!Array.isArray(value)) throw new Error('埋め込みの返り値が配列ではありません。');
  return value.map((row) => {
    if (!Array.isArray(row) || row.length !== NOAH_RURI_MODEL.dims || !row.every((item) => typeof item === 'number' && Number.isFinite(item)))
      throw new Error('埋め込みの形が違います。');
    return Float32Array.from(row);
  });
}

const defaultWorkerFactory = (): WorkerLike => {
  if (typeof Worker === 'undefined') throw new Error('このブラウザーは Web Worker に対応していません。');
  return new Worker(NOAH_NEED_WORKER_PATH, { type: 'module' });
};

/** 既存の noahNeedRun に渡せる、遅延起動の Worker embedder。 */
export function noahNeedWorkerEmbedder(options: NoahNeedWorkerOptions = {}): NoahNeedEmbedder {
  const cache = options.cache ?? noahNeedIndexedDbCache;
  const factory = options.workerFactory ?? defaultWorkerFactory;
  const timeoutMs = options.timeoutMs ?? 30_000;
  let worker: WorkerLike | null = null;
  let sequence = 0;
  const pending = new Map<number, { resolve: (vectors: Float32Array[]) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();

  const rejectAll = (reason: unknown) => {
    const error = reason instanceof Error ? reason : new Error('Workerの計算に失敗しました。');
    for (const item of pending.values()) { clearTimeout(item.timer); item.reject(error); }
    pending.clear();
    worker?.terminate?.();
    worker = null;
  };
  const ensureWorker = () => {
    if (worker) return worker;
    const next = factory();
    const onMessage = (event: WorkerMessage) => {
      const id = event.data?.id;
      if (typeof id !== 'number' || !Number.isInteger(id)) return;
      const item = pending.get(id);
      if (!item) return;
      pending.delete(id); clearTimeout(item.timer);
      try {
        if (event.data?.error) throw new Error(event.data.error);
        item.resolve(noahNeedVectors(event.data?.vectors));
      } catch (error) { item.reject(error instanceof Error ? error : new Error('Workerの返り値を確認できません。')); }
    };
    const onError = (event: ErrorEvent) => rejectAll(event.error ?? new Error(event.message || 'Workerの計算に失敗しました。'));
    next.addEventListener('message', onMessage);
    next.addEventListener('error', onError);
    worker = next;
    return next;
  };
  const ask = (texts: readonly string[], kind: EmbedKind): Promise<Float32Array[]> => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('Workerの計算が時間切れになりました。')); rejectAll(new Error('Workerの計算が時間切れになりました。')); }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    try { ensureWorker().postMessage({ id, texts: [...texts], kind }); }
    catch (error) { clearTimeout(timer); pending.delete(id); reject(error instanceof Error ? error : new Error('Workerを起動できません。')); }
  });

  return {
    id: NOAH_RURI_MODEL.id,
    dims: NOAH_RURI_MODEL.dims,
    sameThreshold: NOAH_RURI_MODEL.sameThreshold,
    async embed(texts, kind) {
      if (!texts.length) return [];
      const result: Array<Float32Array | undefined> = Array.from({ length: texts.length });
      const missing: string[] = [];
      const positions: number[] = [];
      for (let index = 0; index < texts.length; index += 1) {
        const key = `${kind}:${noahTextHash(texts[index])}`;
        const vector = await cache.get(key);
        if (vector) result[index] = vector;
        else { missing.push(texts[index]); positions.push(index); }
      }
      if (missing.length) {
        const vectors = await ask(missing, kind);
        await cache.set(vectors.map((vector, index) => ({ key: `${kind}:${noahTextHash(missing[index])}`, vector })));
        vectors.forEach((vector, index) => { result[positions[index]] = vector; });
      }
      return result.map((vector) => {
        if (!vector) throw new Error('埋め込みが不足しています。');
        return vector;
      });
    },
  };
}

/** Worker の試験と、実装の境界で共有する sha256 判定。 */
export async function noahNeedVerifyBytes(bytes: ArrayBuffer, expectedSha256: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/u.test(expectedSha256)) return false;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return actual === expectedSha256;
}
