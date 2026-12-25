// SNS へ外に出る物（返事・DM・予約投稿）の、ただ 1 つの門と、二重に送らない事。偽のつなぎ役・手元の記憶の中の D1 だけで確かめる。本物の SNS へは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { snsFixture, comment, fixedSpec, throughGate, OWNER } from './fixtures/noah/sns.mjs';
import { createSnsTrust, noahSnsGate, noahSnsReadOnly } from '../lib/noah-sns-trust.ts';
import { createNoahSnsPosts } from '../lib/noah-sns-posts.ts';
import { NOAH_SNS_POST_CONFIRMATION } from '../lib/noah-sns-post-draft.ts';
import { createNoahTrustService } from '../lib/noah-trust-api.ts';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';

const MIN = 60_000, HOUR = 60 * MIN;
const BUSY = { ok: false, status: 429, code: 'http-429' };
const POST_ID = '50000000-0000-4000-8000-000000000001';
const ddl = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const both = () => fixedSpec({ action: 'reply+dm', writing: { ...fixedSpec().writing, dmTexts: ['受け取りました。'] } });

/** 返事のルールと予約投稿を、同じアカウント・同じ任せ方（本物の表と関数）で動かす。level が null の時は、任せ方が閉じている形。 */
async function world(t, level = 'ask', { spec = fixedSpec() } = {}) {
  /** 外へ出た物（reply・dm・post）と、次に返す答え（する事ごと）。 */
  const out = [], next = { reply: [], dm: [], post: [] };
  const go = async (action, deps) => {
    await throughGate(action, deps);
    const answer = next[action].shift() ?? { ok: true, externalId: `${action}-${out.length + 1}` };
    if (answer.ok) out.push(action);
    if (answer.crash) { out.push(action); throw Object.assign(Error('crash'), { crash: true }); }
    return answer;
  };
  const f = snsFixture(t, { trust: level ? (input) => trust(input) : undefined, adapterOver: {
    send: ({ action }, deps) => go(action, deps),
    post: { checkedOn: '2026-12-25', maxChars: 300, maxImages: 0, scope: 'post', send: (_input, deps) => go('post', deps) },
  } });
  f.fake.adapter.capabilities.pollEveryMs = null;
  for (const name of ['0090_noah_trust.sql', '0103_noah_trust_notify.sql', '0126_noah_sns_posts.sql']) f.sql.exec(ddl(name));
  const store = createNoahTrustStore({ db: f.db }), pushes = [];
  const service = createNoahTrustService({ open: true, store, now: f.time, authenticate: async () => OWNER, notify: async (_owner, source) => { pushes.push(source); } });
  const trust = createSnsTrust(service);
  if (level) for (const category of ['send', 'publish']) await store.putSetting({ ownerId: OWNER, category, level, quiet: false, capMinor: null, revision: 0, now: f.time() });
  await f.connect({ scopes: ['post'] }); await f.rule(spec);
  const posts = createNoahSnsPosts({ open: true, db: f.db, accounts: f.store, adapters: { instagram: f.fake.adapter }, config: {}, fetch: async () => { throw Error('no network in tests'); }, now: f.time, openAccount: f.engine.openAccount, ...(level ? { trust } : {}) });
  const requests = () => f.sql.prepare('SELECT * FROM noah_trust_requests ORDER BY rowid').all();
  return {
    f, posts, out, next, pushes, requests,
    event: () => f.events()[0],
    post: () => f.sql.prepare('SELECT * FROM noah_sns_posts').get(),
    async book() {
      const draft = await posts.create(OWNER, POST_ID, { provider: 'instagram', accountId: 'acct1', body: '今日の 18 時から開けます。', imageRefs: [], localTime: '2026-12-11T13:00', timeZone: 'Asia/Tokyo' });
      return posts.schedule(OWNER, draft.id, draft.revision, draft.snapshotSha256, NOAH_SNS_POST_CONFIRMATION);
    },
    answer: async (row, value = 'approve') => assert.equal(await store.decide({ ownerId: OWNER, id: row.id, revision: row.revision, answer: value, via: 'screen', now: f.time() }), true),
    /** 毎分の合図（返事と予約投稿は、本番と同じく同時に動く）。 */
    tick: async (ms = MIN) => { f.advance(ms); await Promise.all([f.engine.tick(), posts.tick()]); },
  };
}

void test('許可を待つ間は、何回合図が来ても、同時に来ても、送信 0・聞くのは 1 回。許可の後は、同時の合図 2 つと後の合図で、合わせて 1 回', async (t) => {
  const w = await world(t);
  await w.f.engine.receive('instagram', [comment()]);
  await w.book();
  await w.tick(HOUR);
  for (let i = 0; i < 5; i += 1) await Promise.all([w.tick(), w.f.engine.process(w.event().id), w.posts.tick()]);
  assert.deepEqual([w.out, w.requests().map((r) => [r.category, r.state]).sort((a, b) => a[0].localeCompare(b[0])), w.pushes.length], [[], [['publish', 'waiting'], ['send', 'waiting']], 2]);
  for (const row of w.requests()) await w.answer(row);
  await Promise.all([w.tick(), w.f.engine.tick(), w.posts.tick(), w.f.engine.process(w.event().id)]);
  for (let i = 0; i < 12; i += 1) await w.tick();
  assert.deepEqual([...w.out].sort((a, b) => a.localeCompare(b)), ['post', 'reply']);
  assert.deepEqual([w.event().status, w.post().state, w.requests().map((r) => r.state)], ['sent', 'posted', ['used', 'used']]);
});

void test('送った後、印を書く前に落ちた時は、結果が分からない。何回合図が来ても送り直さない（任せ方が開いていても、閉じていても）', async (t) => {
  for (const level of [null, 'trust', 'ask']) {
    const w = await world(t, level), finish = w.f.store.finishEvent.bind(w.f.store), prepare = w.f.db.prepare.bind(w.f.db);
    // 送った後の書き込みが、1 回ずつ落ちる。
    let down = 1;
    w.f.store.finishEvent = async (...args) => { if (args[1].status === 'sent') throw Error('D1'); return finish(...args); };
    w.f.db.prepare = (query) => { if (query.includes('SET state = ?, external_id = ?') && down > 0) { down -= 1; throw Error('D1'); } return prepare(query); };
    await w.f.engine.receive('instagram', [comment()]);
    if (level !== 'ask') assert.deepEqual([w.out, w.event().status], [['reply'], 'sending'], String(level));
    await w.book(); await w.tick(HOUR);
    if (level === 'ask') { for (const row of w.requests()) await w.answer(row); await w.tick(); }
    assert.deepEqual([[...w.out].sort((a, b) => a.localeCompare(b)), w.event().status, w.post().state], [['post', 'reply'], level === 'ask' ? 'sending' : 'failed', 'sending'], String(level));
    for (let i = 0; i < 30; i += 1) await w.tick();
    assert.equal(w.out.length, 2, String(level));
    assert.deepEqual([w.event().status, w.event().error_code, w.post().state, w.post().error_code], ['failed', 'stuck', 'unknown', 'stuck']);
  }
});

void test('相手の返事が分からない時（送っている途中で切れた）も、送り直さない', async (t) => {
  const w = await world(t);
  w.next.reply.push({ crash: true }); w.next.post.push({ crash: true });
  await w.f.engine.receive('instagram', [comment()]);
  await w.book(); await w.tick(HOUR);
  for (const row of w.requests()) await w.answer(row);
  for (let i = 0; i < 30; i += 1) await w.tick();
  assert.equal(w.out.length, 2);
  assert.deepEqual([w.event().status, w.event().error_code, w.post().state], ['failed', 'network', 'unknown']);
});

void test('許可の後に上限（429）で待った続き: もう一度聞かず、使った許可のまま、1 回だけ送る。許可は 1 回しか使わない', async (t) => {
  const w = await world(t);
  w.next.reply.push(BUSY, BUSY);
  await w.f.engine.receive('instagram', [comment()]);
  await w.answer(w.requests()[0]);
  await w.tick();
  assert.deepEqual([w.out, w.event().status, w.event().skip_reason, w.requests()[0].state], [[], 'received', 'quota', 'used']);
  for (let i = 0; i < 60; i += 1) await w.tick();
  assert.deepEqual([w.out, w.event().status, w.requests().length, w.pushes.length], [['reply'], 'sent', 1, 1]);
});

void test('コメントは送れて、DM だけが上限で待った時: 残りの DM だけを 1 回送る。聞くのも、「知らせる」の行も 1 回', async (t) => {
  for (const level of [null, 'ask', 'tell', 'trust']) {
    const w = await world(t, level, { spec: both() });
    w.next.dm.push(BUSY);
    await w.f.engine.receive('instagram', [comment()]);
    if (level === 'ask') { await w.answer(w.requests()[0]); await w.tick(); }
    assert.deepEqual([w.out, w.event().status], [['reply'], 'received'], String(level));
    for (let i = 0; i < 40; i += 1) await w.tick();
    assert.deepEqual([w.out, w.event().status, w.requests().length], [['reply', 'dm'], 'sent', level === 'ask' || level === 'tell' ? 1 : 0], String(level));
  }
});

void test('続きを送っている途中で落ちた時は、続きも送り直さない', async (t) => {
  const w = await world(t);
  w.next.reply.push(BUSY, { crash: true });
  await w.f.engine.receive('instagram', [comment()]);
  await w.answer(w.requests()[0]);
  for (let i = 0; i < 60; i += 1) await w.tick();
  assert.deepEqual([w.out, w.event().status], [['reply'], 'failed']);
});

void test('続き（resumed）が効くのは、使った許可の、同じ動きだけ。「やめる」・期限の後・別の中身・使っていない許可は通さない', async (t) => {
  const w = await world(t, 'ask');
  const store = createNoahTrustStore({ db: w.f.db }), service = createNoahTrustService({ open: true, store, now: w.f.time, authenticate: async () => OWNER, notify: async () => {} });
  const trust = createSnsTrust(service), ask = (eventId, over = {}) => trust({ ownerId: OWNER, eventId, version: 'v1', actions: ['reply'], label: 'Instagram', resumed: true, ...over });
  const row = () => w.requests().at(-1);
  assert.equal(await ask('a'), 'wait', '使った許可が無ければ、聞く');
  await w.answer(row(), 'deny');
  assert.equal(await ask('a'), 'stop');
  assert.equal(await ask('b'), 'wait'); await w.answer(row());
  assert.equal(await ask('b'), 'run'); assert.equal(await ask('b'), 'run', '同じ動きの続き');
  assert.equal(await ask('b', { resumed: false }), 'stop', '続きだと言わなければ、使った許可では進まない');
  assert.equal(await ask('b', { version: 'v2' }), 'wait', '中身が変われば、聞き直す');
  assert.equal(await ask('c'), 'wait'); await w.answer(row());
  w.f.advance(25 * HOUR);
  assert.equal(await ask('c'), 'stop', '使わないまま期限が過ぎた許可');
});

void test('止めた後・外してつなぎ直した後は、待っていた返事と投稿を、許可が出ても送らない', async (t) => {
  const stops = {
    'ルールを止める': async (w) => { const [rule] = await w.f.store.listRules(OWNER); await w.f.store.setRuleState(OWNER, rule.id, rule.revision, { state: 'stopped', approval: null }); const post = (await w.posts.list(OWNER))[0]; await w.posts.cancel(OWNER, post.id, post.revision); },
    '全部を止めて、また動かす': async (w) => { await w.f.store.setSendingAll(OWNER, 'off'); await w.tick(); await w.f.store.setSendingAll(OWNER, 'on'); },
    'つなぎ直す': async (w) => { await w.f.store.disconnect(OWNER, 'instagram', 'acct1'); w.f.advance(MIN); await w.f.connect({ scopes: ['post'] }); await w.f.rule(); },
  };
  for (const [name, stop] of Object.entries(stops)) {
    const w = await world(t);
    await w.f.engine.receive('instagram', [comment()]);
    await w.book(); await w.tick(HOUR);
    const waiting = w.requests();
    assert.equal(waiting.length, 2, name);
    await stop(w);
    for (const row of waiting) await w.answer(row);
    for (let i = 0; i < 20; i += 1) await w.tick();
    assert.deepEqual(w.out, [], name);
    assert.notEqual(w.event().status, 'received', name);
    assert.ok(['failed', 'cancelled', 'draft'].includes(w.post().state), name);
  }
});

void test('同じ出来事が 2 回届いた時（同時・待つ間・送った後）: 聞くのも送るのも 1 回', async (t) => {
  const w = await world(t);
  await Promise.all([w.f.engine.receive('instagram', [comment()]), w.f.engine.receive('instagram', [comment()])]);
  await w.f.engine.receive('instagram', [comment(), comment()]);
  assert.deepEqual([w.f.count('noah_sns_events'), w.requests().length], [1, 1]);
  await w.answer(w.requests()[0]); await w.tick();
  assert.equal((await w.f.engine.receive('instagram', [comment()])).duplicates, 1);
  await w.tick();
  assert.deepEqual(w.out, ['reply']);
});

void test('ルールと予約投稿が同じアカウントで動く時: 投稿の許可で返事は出ない。返事の許可で投稿は出ない。自分の投稿の写しには返さない', async (t) => {
  const w = await world(t);
  await w.f.engine.receive('instagram', [comment()]);
  await w.book(); await w.tick(HOUR);
  const of = (category) => w.requests().find((r) => r.category === category);
  await w.answer(of('publish'));
  for (let i = 0; i < 3; i += 1) await w.tick();
  assert.deepEqual([w.out, of('send').state, w.event().status], [['post'], 'waiting', 'received']);
  await w.f.engine.receive('instagram', [comment({ id: 'own', isSelf: true, actorId: 'acct1' }), comment({ id: 'echo', isEcho: true })]);
  await w.answer(of('send'));
  for (let i = 0; i < 3; i += 1) await w.tick();
  assert.deepEqual([w.out, w.f.count('noah_sns_events')], [['post', 'reply'], 1]);
});

void test('予約投稿で「やめる」を押すと出ない。予約し直した物は、前の許可も前の「やめる」も使わず、もう一度聞く', async (t) => {
  const w = await world(t);
  const first = await w.book();
  await w.tick(HOUR);
  await w.answer(w.requests()[0]);
  // 許可が出た後、出る前に直した。中身は同じでも、承認した時刻が違う。
  const again = await w.posts.edit(OWNER, first.id, first.revision, { provider: 'instagram', accountId: 'acct1', body: first.body, imageRefs: [], localTime: '2026-12-11T14:00', timeZone: 'Asia/Tokyo' });
  await w.posts.schedule(OWNER, again.id, again.revision, again.snapshotSha256, NOAH_SNS_POST_CONFIRMATION);
  await w.tick(HOUR);
  assert.deepEqual([w.out, w.requests().map((r) => r.state)], [[], ['approved', 'waiting']]);
  await w.answer(w.requests()[1], 'deny'); await w.tick();
  assert.deepEqual([w.out, w.post().state, w.post().error_code], [[], 'failed', 'trust']);
});

void test('遅れた処理は、ほかの処理が送っている出来事を「待っている」に戻せない', async (t) => {
  const f = snsFixture(t); await f.connect(); const rule = await f.rule();
  const id = '99999999-0000-4000-8000-000000000001';
  await f.store.insertEvent({ id, ownerId: OWNER, provider: 'instagram', accountId: 'acct1', eventKey: 'instagram:comment:slow', kind: 'comment', actorId: 'u', targetRef: 'c', occurredAt: f.time(), pendingCipher: 'x' });
  const slow = await f.store.claimEvent(id);
  f.advance(6 * MIN);
  const fast = await f.store.claimEvent(id), marked = await f.store.markSending(id, rule.id);
  const account = await f.store.account(OWNER, 'instagram', 'acct1');
  const hold = (from) => f.store.holdEvent(id, { reason: 'quota', ruleId: rule.id, ruleRevision: rule.revision, accountRevision: account.revision, retryAt: f.time(), pendingCipher: 'x', ...from });
  assert.equal(await hold({ claimedAt: slow.claimedAt, mark: null }), false);
  assert.equal(await hold({ claimedAt: fast.claimedAt, mark: null }), false);
  assert.equal(f.events()[0].status, 'sending');
  assert.equal(await hold({ claimedAt: fast.claimedAt, mark: marked.mark }), true);
});

void test('任せ方が閉じている時の門: 聞かない・行を書かない・知らせない。道の名前だけを見る', async (t) => {
  const w = await world(t, null);
  await w.f.engine.receive('instagram', [comment()]);
  await w.book(); await w.tick(HOUR); await w.tick();
  assert.deepEqual([[...w.out].sort((a, b) => a.localeCompare(b)), w.requests().length, w.pushes.length], [['post', 'reply'], 0, 0]);
  let calls = 0;
  const gate = noahSnsGate(async () => { calls += 1; return Response.json({}); }, undefined, { ownerId: OWNER, eventId: 'e', version: 'v', actions: ['post'], label: 'x' });
  await assert.rejects(gate.deps.fetch('https://example.com'), /outbound-path/);
  await assert.rejects(gate.deps.outbound('sns.reply')('https://example.com'), /outbound-path/);
  await gate.deps.outbound('sns.post')('https://example.com');
  assert.deepEqual([calls, gate.passed(), gate.stopped()], [1, true, null]);
  await assert.rejects(noahSnsReadOnly(async () => { calls += 1; })('https://example.com', { method: 'POST' }), /outbound-path/);
  assert.equal(calls, 1);
});

void test('「仕事を作る」のインスタの口も、同じ門を通る: 許可の前・読めない時・「やめる」は、外へ書く通信が 0 回', async () => {
  const { noahCreateInstagramPorts, NOAH_CREATE_IG_PUBLISH_SCOPE } = await import('../lib/noah-create-instagram.ts');
  const draft = { postId: 'p1', caption: '本', assets: ['https://media.example/a.png'], media: [{ kind: 'image', aiGenerated: true }] };
  for (const verdict of ['wait', 'unread', 'stop', 'run']) {
    const asked = [], writes = [];
    const ports = noahCreateInstagramPorts({
      config: { NOAH_CREATE: 'on', NOAH_IG_APP_ID: 'a', NOAH_IG_APP_SECRET: 'b', NOAH_IG_VERIFY_TOKEN: 'c' }, wait: async () => {},
      account: async (ownerId) => ({ ownerId, provider: 'instagram', accountId: '178', username: 'me', status: 'active', sending: 'on', revision: 1, tokenExpiresAt: null, token: { accessToken: 'synthetic-token' },
        scopes: [NOAH_CREATE_IG_PUBLISH_SCOPE, 'instagram_business_manage_comments'] }),
      trust: async (input) => { asked.push(input.actions[0]); return verdict; },
      fetch: async (url, init) => { if (init.method === 'POST') writes.push(new URL(url).pathname.split('/').at(-1)); return Response.json({ id: 'x1', status_code: 'FINISHED' }); },
    });
    const kinds = { wait: 'retry', unread: 'retry', stop: 'rejected' };
    const posted = await ports.publish({ ownerId: OWNER, draft, stillAllowed: async () => true });
    const replied = await ports.reply({ ownerId: OWNER, event: { ...comment({ id: '55' }), accountId: '178', occurredAt: Date.now() }, action: 'reply', text: 'ありがとう', stillAllowed: async () => true });
    if (verdict === 'run') assert.deepEqual([posted.ok, replied.ok, writes], [true, true, ['media', 'media_publish', 'replies']]);
    else assert.deepEqual([posted.kind, replied.kind, writes], [kinds[verdict], kinds[verdict], []], verdict);
    assert.deepEqual(asked, ['post', 'reply'], '投稿 1 つ・返事 1 つに、聞くのは 1 回ずつ');
  }
});

// ---- 門を通らない送りを足すと落ちる試験 ----
const ROOT = new URL('../', import.meta.url);
function files(dir) {
  return readdirSync(new URL(dir, ROOT), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(`${dir}${entry.name}/`) : /\.tsx?$/u.test(entry.name) ? [`${dir}${entry.name}`] : []));
}
void test('送る関数を呼ぶ場所は、返事（本体）・予約投稿・「仕事を作る」の返事の 3 つだけ。どれも、同じ門が作った通信だけを渡す', () => {
  const sources = [...files('lib/'), ...files('app/'), ...files('components/')].map((file) => [file, readFileSync(new URL(file, ROOT), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*\/\/.*$/gmu, '')]);
  const where = (pattern, only = () => true) => sources.flatMap(([file, code]) => (only(file, code) ? [...code.matchAll(pattern)].map((m) => [file, m[0]]) : []));
  // つなぎ役を読むファイル（ここに無い所が読むと落ちる）。noah-create-* は「仕事を作る」。外へ書くのは noah-create-instagram だけ。
  const adapters = /from '[^']*noah-sns-(?:adapters|instagram|threads|x|youtube|slack|line|mail|tiktok)(?:\.ts)?'/u;
  assert.deepEqual(sources.filter(([, code]) => adapters.test(code)).map(([file]) => file).sort((a, b) => a.localeCompare(b)), [
    'lib/noah-create-influencer.ts', 'lib/noah-create-instagram.ts', 'lib/noah-create-server.ts', 'lib/noah-sns-adapters.ts', 'lib/noah-sns-api.ts',
    'lib/noah-sns-engine.ts', 'lib/noah-sns-provider-quota.ts', 'lib/noah-sns-server.ts',
  ]);
  const touches = (file, code) => file.startsWith('lib/noah-sns') || adapters.test(code);
  // 送る関数の呼び出し（adapter.send・adapter.post.send・取り出して呼ぶ形）。
  assert.deepEqual(where(/[\w\])?.]*\.send\([^\n]*/gu, touches), [
    ['lib/noah-create-instagram.ts', 'instagramAdapter.send({ action, account, event, text }, gate.deps);'],
    ['lib/noah-sns-engine.ts', "adapter.send({ action: which, account: opened, event, text }, gate.deps); } catch { result = { ok: false, status: 0, code: 'network' }; }"],
    ['lib/noah-sns-posts.ts', "adapter.post.send({ account: opened, text: post.body }, gate.deps); } catch { result = { ok: false, status: 0, code: 'network', delivered: 'unknown' }; }"],
  ]);
  assert.deepEqual(where(/\bsend\s*[,}][^\n]*=\s*(?:deps\.)?adapter/gu, touches), [], '送る関数を取り出して呼ばない');
  // 門を作る所と、任せ方を渡す所。
  assert.deepEqual(where(/(?<!function )\bnoahSnsGate\(/gu).map(([file]) => file), ['lib/noah-create-instagram.ts', 'lib/noah-create-instagram.ts', 'lib/noah-sns-engine.ts', 'lib/noah-sns-posts.ts']);
  assert.deepEqual(where(/(?<!function )\bnoahSnsSendDeps\(/gu).map(([file]) => file), ['lib/noah-sns-trust.ts']);
  assert.deepEqual(where(/(?<!function )\bcreateSnsTrust\(/gu).map(([file]) => file), ['lib/noah-sns-server.ts']);
  assert.deepEqual(where(/\bnoahSnsOwnerTrust\(\)/gu).map(([file]) => file), ['lib/noah-create-server.ts', 'lib/noah-sns-server.ts', 'lib/noah-sns-server.ts']);
  // 「仕事を作る」の裸の通信は、門と、読むだけの通信にだけ渡る。
  assert.deepEqual(where(/[^\n]*\bdeps\.fetch\b/gu, (file) => file === 'lib/noah-create-instagram.ts').map(([, line]) => /noahSnsReadOnly\(deps\.fetch$|noahSnsGate\(deps\.fetch$/u.test(line)), [true, true, true]);
  // SNS の側は、任せ方の request・consume を直に呼ばない（門は pass だけ）。
  assert.deepEqual(where(/\btrust!?\??\.(?:request|consume)\b/gu, (file) => file.startsWith('lib/noah-sns')), []);
});

void test('返事は出て DM だけが上限で待つ間も、送った 1 回として数える。待ちが明けた直後に次の知らせが来ても、1 日の上限と「同じ人には 1 回」を超えない', async (t) => {
  for (const limits of [{ daily: 1, perActorHours: 24 }, { daily: 1, perActorHours: 1 }, { daily: 10, perActorHours: 24 }]) {
    const w = await world(t, null, { spec: fixedSpec({ action: 'reply+dm', writing: { ...fixedSpec().writing, dmTexts: ['受け取りました。'] }, limits }) });
    w.next.dm.push(BUSY);
    await w.f.engine.receive('instagram', [comment({ id: 'c1' })]);
    assert.deepEqual(w.out, ['reply']);
    // 上限の待ちが明けて、次の合図がまだ来ていない時。
    w.f.advance(15 * MIN + 1_000);
    await w.f.engine.receive('instagram', [comment({ id: 'c2', occurredAt: w.f.time() })]);
    assert.deepEqual(w.out, ['reply'], JSON.stringify(limits));
    await w.tick(); await w.tick();
    assert.deepEqual(w.out, ['reply', 'dm'], '残っていた DM だけが 1 回出る');
  }
});

void test('上限で待つ間に「知らせる」から「たずねる」へ変えたら、続きは聞いてから出る。許可の後に 1 通だけ', async (t) => {
  const w = await world(t, 'tell'); w.next.reply.push(BUSY);
  await w.f.engine.receive('instagram', [comment()]);
  assert.deepEqual([w.out, w.requests().map((row) => row.state)], [[], ['told']]);
  const revision = w.f.sql.prepare("SELECT revision FROM noah_trust_settings WHERE category='send'").get().revision;
  await createNoahTrustStore({ db: w.f.db }).putSetting({ ownerId: OWNER, category: 'send', level: 'ask', quiet: false, capMinor: null, revision, now: w.f.time() });
  await w.tick(16 * MIN); await w.tick(HOUR);
  assert.deepEqual(w.out, [], '聞く前には出ない');
  const waiting = w.requests().filter((row) => row.state === 'waiting');
  assert.equal(waiting.length, 1);
  await w.answer(waiting[0]);
  await w.tick(HOUR); await w.tick(HOUR);
  assert.deepEqual(w.out, ['reply']);
});
