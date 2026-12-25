// 終わりの 1 枚と知らせ（R-eve-work-panels-08）の試験。送り先は全部、偽物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';
import { createNoahExternalAccountStore } from '../lib/noah-external-account-store.ts';
import { createNoahPush } from '../lib/noah-push.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { screen } from './fixtures/noah/screen.mjs';

const SECRET = '成果の目印の文字列', PROMPT = '本人の入力の目印';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

async function pushWorld(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  const db = { prepare: (query) => ({
    args: [],
    bind(...args) { return { ...this, args }; },
    async first() { return sql.prepare(query).get(...this.args) ?? null; },
    async all() { return { results: sql.prepare(query).all(...this.args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...this.args).changes) } }; },
  }) };
  let time = Date.UTC(2026, 11, 25), tag = 0;
  const now = () => time, objects = new Map(), sent = [];
  const bucket = {
    async get(key) { const found = objects.get(key); return found ? { size: found.text.length, etag: found.etag, text: async () => found.text } : null; },
    async put(key, text) { const saved = { etag: String(++tag), text }; objects.set(key, saved); return saved; },
  };
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const config = { subject: 'mailto:test@example.com', privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
    publicKey: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url') };
  const service = createNoahPush({ db, now, config, enabled: true,
    secrets: createNoahExternalAccountStore(bucket, { active: 'v1', keys: { v1: randomBytes(32).toString('hex') } }, now),
    authenticate: async (request) => request.headers.get('test-owner'),
    fetcher: async (url, init) => { sent.push({ url, init }); return new Response(null, { status: 201 }); } });
  const endpoint = (owner) => `https://web.push.apple.com/${owner}`;
  const act = async (owner, action, revision) => {
    const response = await service.handle(new Request('https://noah.test/api/noah/push', { method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: 'https://noah.test', 'test-owner': owner, [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) },
      body: JSON.stringify({ action, endpoint: endpoint(owner), revision }) }));
    assert.equal(response.status, 200);
  };
  const finish = (owner, id = randomUUID(), state = 'returned') => {
    time += 2000;
    sql.prepare('INSERT INTO work_jobs VALUES(?,?,?,1,?) ON CONFLICT(id) DO UPDATE SET revision=revision+1,updated_at=excluded.updated_at')
      .run(id, owner, JSON.stringify({ noahRemote: { state, prompt: PROMPT, result: { text: SECRET } } }), new Date(time).toISOString());
    return id;
  };
  return { service, sent, act, finish, endpoint };
}

void test('同じ仕事の「終わった」が 2 回来ても、知らせは 1 回。別の仕事には、別に 1 回', async (t) => {
  const { service, sent, act, finish } = await pushWorld(t);
  await act('alice', 'subscribe', 0);
  const id = finish('alice');
  await service.tick();
  finish('alice', id);
  await Promise.all([service.tick(), service.tick()]);
  await service.tick();
  assert.equal(sent.length, 1);
  finish('alice', randomUUID(), 'failed');
  await service.tick();
  assert.equal(sent.length, 2);
});

void test('通知を開いた事が無い人と、閉じた人には 0 回', async (t) => {
  const { service, sent, act, finish, endpoint } = await pushWorld(t);
  await act('alice', 'subscribe', 0);
  await act('bob', 'subscribe', 0);
  await act('bob', 'unsubscribe', 1);
  finish('carol');
  finish('bob');
  finish('alice');
  await service.tick();
  assert.deepEqual(sent.map((call) => call.url), [endpoint('alice')]);
});

void test('外へ送る合図は空で、成果の文字・本人の入力・仕事の番号が入らない', async (t) => {
  const { service, sent, act, finish } = await pushWorld(t);
  await act('alice', 'subscribe', 0);
  const id = finish('alice');
  await service.tick();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].init.body, undefined);
  assert.deepEqual(Object.keys(sent[0].init.headers).sort((a, b) => a.localeCompare(b)), ['Authorization', 'TTL', 'Urgency']);
  const all = JSON.stringify(sent);
  for (const text of [SECRET, PROMPT, id]) assert.ok(!all.includes(text));
});

for (const file of ['public/sw.js', 'scripts/noah-offline-worker.js']) void test(`端末が出す通知（${file}）は、中身を読まず、決まった文だけ。絵の欄に、よそや成果の物が無い`, async () => {
  const handlers = {}, shown = [], waiting = [];
  runInNewContext(read(file), { URL, Promise, caches: {}, fetch() { throw Error('通知のために通信しない'); },
    self: { location: { origin: 'https://noah.test' }, addEventListener: (name, run) => { handlers[name] = run; },
      registration: { showNotification: async (title, detail) => { shown.push({ title, ...detail }); } } } });
  handlers.push({ waitUntil: (work) => waiting.push(work), get data() { throw Error('中身を読まない'); } });
  await Promise.all(waiting);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, 'Noah');
  assert.equal(shown[0].body, '確認できる更新があります。Noahを開いて確認してください。');
  for (const key of ['icon', 'image', 'badge', 'actions']) assert.equal(shown[0][key], undefined, key);
});

const ownerScope = 'owner-v1:' + 'a'.repeat(64);
const job = { id: 'job-1', finishedAt: 1000, tool: 'lookup', mode: 'cloud', host: 'example.test', state: 'succeeded', stopRequested: false };
/** ホームと設定を、同じ端末の画面として開く。saved は、端末の中の保存。 */
function device({ broken = false } = {}) {
  // broken: 前の値（付ける）は読めるが、書けない（保存がいっぱいの時）。
  const saved = new Map(broken ? [['noah-panel-notice', 'on']] : []), localStorage = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => { if (broken) throw Error('保存できない'); saved.set(key, String(value)); },
    removeItem: (key) => { saved.delete(key); },
  };
  const ui = screen({ localStorage, modules: { './noah-work-panels': { NoahWorkPanels: (props) => ({ type: 'work-panels', props, key: null }) } },
    fetch: async ({ url }) => url === '/api/noah/push' ? { body: { ownerScope, enabled: false, publicKey: null } }
      : url === '/api/noah/ask' ? { body: { asks: [job, job], ownerScope } } : { body: { ...job, ownerScope, result: { text: SECRET } } } });
  const home = async () => { const page = ui.mount('components/noah-result-timeline.tsx', { ownerScope }); await page.flush(); return page; };
  const settings = async () => { const page = ui.mount('components/noah-push-settings.tsx'); await page.tick(0); return page; };
  return { ui, saved, home, settings };
}
const box = (page) => page.nodes().find((node) => node.type === 'input' && node.props.type === 'checkbox');

for (const broken of [false, true]) void test(`ホームの知らせ: 仕事 1 つに終わりの 1 枚が 1 つ。止めた端末では絵だけが消え、戻せる（端末の保存${broken ? 'に書けない時' : 'あり'}）`, async () => {
  const { ui, saved, home, settings } = device({ broken });
  const before = await home();
  assert.equal(before.find('work-panels').length, 1);
  assert.equal(before.find('work-panels')[0].props.compact, true);
  assert.doesNotMatch(before.text(), /円|¥|ポイント/);

  const page = await settings();
  assert.equal(box(page).props.checked, true);
  const calls = ui.calls.length;
  box(page).props.onChange({ target: { checked: false } });
  await page.flush();
  assert.equal(ui.calls.length, calls, '設定のために通信しない');
  assert.deepEqual([...saved].filter(([key]) => key === 'noah-panel-notice'), [['noah-panel-notice', broken ? 'on' : 'off']]);

  const after = await home();
  assert.equal(after.find('work-panels').length, 0);
  assert.ok(after.text().includes(SECRET), '成果の文は、今までどおり');
  box(page).props.onChange({ target: { checked: true } });
  assert.equal((await home()).find('work-panels').length, 1);
});
