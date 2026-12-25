// 署名の鍵の置き場（ブラウザの IndexedDB）の代わり。lib/noah-identity-sign.ts が使う操作だけを、記憶の中で行う。
// browser() は、別の端末・消去した後のブラウザ（鍵が 1 つも無い）に替える。
export function browser() {
  const kept = new Map();
  const later = (work) => queueMicrotask(work);
  globalThis.indexedDB = {
    open() {
      const opening = {
        result: {
          createObjectStore() {}, close() {},
          transaction() {
            const transaction = {
              objectStore: () => ({
                get: (id) => ({ result: kept.get(id) }),
                put: (value, id) => { kept.set(id, value); return { result: id }; },
                delete: (id) => { kept.delete(id); return { result: undefined }; },
              }),
            };
            later(() => transaction.oncomplete());
            return transaction;
          },
        },
      };
      later(() => { opening.onupgradeneeded(); opening.onsuccess(); });
      return opening;
    },
  };
  return kept;
}
