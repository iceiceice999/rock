// モデルの置き場所（IndexedDB）。同じ Wi-Fi の http の頁では OPFS が使えないので、こちらを使う。鍵は [版, 先頭からの位置]。
const wait = request => new Promise((done, fail) => { request.onsuccess = () => done(request.result); request.onerror = () => fail(request.error); });
const commit = tx => new Promise((done, fail) => { tx.oncomplete = done; tx.onerror = tx.onabort = () => fail(tx.error); });
async function open() {
  const request = indexedDB.open('noah-phone-models', 1);
  request.onupgradeneeded = () => { request.result.createObjectStore('chunks'); request.result.createObjectStore('verified'); };
  return wait(request);
}
const range = digest => IDBKeyRange.bound([digest, 0], [digest, Infinity]);

export async function browserModelStore(digest) {
  const db = await open();
  const read = name => db.transaction(name).objectStore(name);
  const keys = () => wait(read('chunks').getAllKeys(range(digest)));
  const store = {
    async size() {
      const last = (await keys()).at(-1);
      return last ? last[1] + (await wait(read('chunks').get(last))).size : 0;
    },
    async append(offset, bytes) {
      const tx = db.transaction('chunks', 'readwrite'), saved = commit(tx), chunks = tx.objectStore('chunks');
      saved.catch(() => {});
      // 末尾の確かめと書き込みを 1 つの transaction でする。2 つの画面が同時に始めても、混ざらない。
      const last = await wait(chunks.openCursor(range(digest), 'prev'));
      if ((last ? last.key[1] + last.value.size : 0) !== offset) { tx.abort(); throw new Error('保存の位置が合いません。'); }
      chunks.add(new Blob([bytes]), [digest, offset]);
      await saved;
    },
    async *chunks() { for (const key of await keys()) yield new Uint8Array(await (await wait(read('chunks').get(key))).arrayBuffer()); },
    async blob() { return new Blob(await wait(read('chunks').getAll(range(digest)))); },
    async verified() { return (await wait(read('verified').get(digest))) === true; },
    async markVerified() { const tx = db.transaction('verified', 'readwrite'), saved = commit(tx); tx.objectStore('verified').put(true, digest); await saved; },
    async reset() {
      const tx = db.transaction(['chunks', 'verified'], 'readwrite'), saved = commit(tx);
      tx.objectStore('chunks').delete(range(digest)); tx.objectStore('verified').delete(digest);
      await saved;
    },
  };
  return store;
}

/** keep のほかの版を消す。keep の確かめが済んだ後だけ呼ぶ。 */
export async function dropOtherModels(keep) {
  const db = await open();
  const digests = new Set((await wait(db.transaction('chunks').objectStore('chunks').getAllKeys())).map(key => key[0]));
  digests.delete(keep);
  for (const digest of digests) await (await browserModelStore(digest)).reset();
}
