import assert from 'node:assert/strict';
import test from 'node:test';
import { activitySignals, EVE_SUPPORT_CHANGED, readEveSupport } from '../lib/eve-support-activity.ts';
import { eveLocalStore, newEveChat } from '../lib/eve-chat-local.ts';

function fakeIndexedDb(initial = []) {
  const rows = new Map(initial.map(row => [JSON.stringify([row.owner, row.id]), structuredClone(row)]));
  const key = value => JSON.stringify(value);
  const open = () => {
    const request = { result: null, onsuccess: null, onupgradeneeded: null };
    const db = {
      close() {},
      transaction(_name, mode) {
        const writes = new Map();
        let aborted = false;
        const tx = {
          error: null,
          abort() { aborted = true; },
          objectStore() {
            return {
              index() {
                return {
                  openCursor(owner) {
                    const values = [...rows.values()].filter(row => row.owner === owner);
                    const cursorRequest = { result: null, onsuccess: null };
                    let index = 0;
                    const step = () => {
                      const value = values[index++];
                      cursorRequest.result = value ? { value: structuredClone(value), continue: () => queueMicrotask(step) } : null;
                      cursorRequest.onsuccess?.();
                      if (!value) queueMicrotask(() => tx.oncomplete?.());
                    };
                    queueMicrotask(step);
                    return cursorRequest;
                  },
                };
              },
              get(id) {
                const request = { result: undefined, onsuccess: null };
                queueMicrotask(() => {
                  request.result = structuredClone(rows.get(key(id)));
                  request.onsuccess?.();
                  if (mode === 'readwrite') tx._complete?.();
                });
                return request;
              },
              put(value) { writes.set(key([value.owner, value.id]), structuredClone(value)); },
            };
          },
        };
        if (mode === 'readwrite') {
          // Real IndexedDB completes after its requests; save() needs its get
          // callback to run before the transaction completion callback.
          tx._complete = () => queueMicrotask(() => {
            if (aborted) tx.onabort?.();
            else {
              for (const [id, value] of writes) rows.set(id, value);
              tx.oncomplete?.();
            }
          });
        }
        return tx;
      },
    };
    request.result = db;
    queueMicrotask(() => request.onsuccess?.());
    return request;
  };
  return { open, rows };
}

void test('activitySignals returns bounded, deduplicated cues for past, current and planned work', () => {
  const signals = activitySignals([
    { id: 'past', source: 'eve', title: '完成した短編映画', text: '映画祭で上映済み。東京。' },
    { id: 'plan', source: 'eve', title: '次の企画', text: 'Californiaでドキュメンタリーを撮影予定。完成後に上映予定。カメラレンタルと創業を検討。' },
    { id: 'study', source: 'device', title: '学び', text: '大学院の奨学金を調べる。' },
    { id: 'past', source: 'eve', title: '同じ会話', text: '受注した制作案件の請求書。' },
    { id: 'empty', source: 'eve', title: '一般', text: '散歩の予定。' },
  ]);
  assert.deepEqual(signals.map(signal => signal.id), ['past', 'plan', 'study']);
  assert.equal(signals.find(signal => signal.id === 'past').moment, 'past');
  assert.equal(signals.find(signal => signal.id === 'plan').moment, 'plan');
  assert.deepEqual(signals.find(signal => signal.id === 'plan').cues, ['film', 'public', 'ongoing', 'equipment', 'us', 'startup', 'doc']);
  assert.ok(signals.find(signal => signal.id === 'past').cues.includes('commission'));
  assert.ok(signals.find(signal => signal.id === 'study').cues.includes('study'));
  assert.ok(signals.every(signal => signal.label.length <= 80));
  assert.deepEqual(activitySignals([
    { id: 'novel', source: 'eve', title: '短編小説', text: '短編小説を書く。' },
    { id: 'pronoun', source: 'eve', title: '日常', text: 'us and 米を話題にする。' },
  ]), [], 'generic short fiction, lowercase us, and 米 alone do not create signals');
});

void test('readEveSupport reads only this owner, user turns and persisted plan names, never draft or assistant prose', async () => {
  const owner = 'owner-a';
  const other = 'owner-b';
  const first = { ...newEveChat(owner), id: 'film-chat', title: '一般の会話', draft: '米国の映画制作をしたい（未送信の下書き）', messages: [
    { id: 'u', role: 'user', content: '短編映画を東京で撮影する予定です。' },
    { id: 'a', role: 'assistant', content: '米国の創業支援をおすすめします。', plan: { name: '完成短編の上映計画' } },
  ] };
  const second = { ...newEveChat(other), id: 'other-chat', messages: [{ id: 'u', role: 'user', content: '映画制作' }] };
  const previousIndexedDb = globalThis.indexedDB;
  globalThis.indexedDB = fakeIndexedDb([first, second]);
  try {
    const signals = await readEveSupport(owner);
    assert.equal(signals.length, 1);
    assert.equal(signals[0].id, 'film-chat');
    assert.equal(signals[0].moment, 'plan');
    assert.ok(signals[0].cues.includes('film'));
    assert.ok(signals[0].cues.includes('tokyo'));
    assert.ok(signals[0].cues.includes('public'));
    assert.equal(signals[0].cues.includes('us'), false, 'assistant prose and draft are excluded');
  } finally {
    globalThis.indexedDB = previousIndexedDb;
  }
});

void test('successful save emits an owner-only refresh event without user text', async () => {
  const owner = 'owner-event';
  const db = fakeIndexedDb();
  const previousIndexedDb = globalThis.indexedDB;
  const previousWindow = globalThis.window;
  const events = [];
  globalThis.indexedDB = db;
  globalThis.window = { dispatchEvent(event) { events.push(event); return true; } };
  try {
    const store = eveLocalStore();
    const draftOnly = await store.save({ ...newEveChat(owner), id: 'draft-chat', draft: '米国の映画制作（未送信）' });
    assert.equal(events.length, 0, 'draft-only saves do not refresh support discovery');
    await store.save({ ...draftOnly, messages: [{ id: 'u', role: 'user', content: '短編映画を作る' }], draft: '' });
    assert.equal(events.length, 1);
    assert.equal(events[0].type, EVE_SUPPORT_CHANGED);
    assert.equal('detail' in events[0], false);
  } finally {
    globalThis.indexedDB = previousIndexedDb;
    globalThis.window = previousWindow;
  }
});
