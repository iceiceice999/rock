// 予約投稿（R-eve-sns-extension-03）。相手の会社は全部偽物で、外へは 1 件も送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createNoahSnsPosts } from '../lib/noah-sns-posts.ts';
import { noahSnsLocalToUtc, noahSnsPostProblem, noahSnsPostReason, noahSnsPostSha256, noahSnsPostTargets, requireNoahSnsPost, NOAH_SNS_POST_CONFIRMATION, NOAH_SNS_POST_LIMITS, NOAH_SNS_POST_STATES, NOAH_SNS_POST_STATE_LABELS, NOAH_SNS_POST_UNCHECKED, NOAH_SNS_POST_WAITING } from '../lib/noah-sns-post-draft.ts';
import { NOAH_SNS_MESSAGES } from '../lib/noah-i18n-sns.ts';
import { createNoahSnsApi } from '../lib/noah-sns-api.ts';
import { noahSnsProviderViews } from '../lib/noah-sns-adapters.ts';
import { xAdapter } from '../lib/noah-sns-x.ts';
import { threadsAdapter } from '../lib/noah-sns-threads.ts';
import { noahSnsTokenAad } from '../lib/noah-sns-accounts.ts';
import { createSnsTrust } from '../lib/noah-sns-trust.ts';
import { closedNoahTrust, createNoahTrustService } from '../lib/noah-trust-api.ts';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { snsFixture, throughGate, KEY, NOW, OWNER } from './fixtures/noah/sns.mjs';

const MIN = 60_000, HOUR = 60 * MIN;
const ddl = readFileSync(new URL('../drizzle/0126_noah_sns_posts.sql', import.meta.url), 'utf8');
const pid = (n) => `50000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** NOW は 2026-12-11 12:00（日本）。 */
const draft = (over = {}) => ({ provider: 'instagram', accountId: 'acct1', body: '今日の 18 時から開けます。', imageRefs: [], localTime: '2026-12-11T13:00', timeZone: 'Asia/Tokyo', ...over });
async function setup(t, { open = true, pricing = 'free', send, confirm, budget } = {}) {
  const sent = [], told = [], replies = [];
  const post = { checkedOn: '2026-12-11', maxChars: 300, maxImages: 0, scope: 'post', send: send ?? (async ({ text, account }, deps) => { await throughGate('post', deps); sent.push({ text, account: account.accountId, token: account.token.accessToken }); return replies.shift() ?? { ok: true, externalId: `post-${sent.length}` }; }), ...(confirm ? { confirm } : {}) };
  const f = snsFixture(t, { adapterOver: { post, capabilities: { triggers: ['comment', 'dm'], actions: ['reply', 'dm'], replyMaxChars: 300, dmMaxBytes: 1000, replyAllowsLinks: false, pricing, pollEveryMs: null } } });
  f.sql.exec(ddl);
  const make = (over = {}) => createNoahSnsPosts({ open, db: f.db, accounts: f.store, adapters: { instagram: f.fake.adapter }, config: {}, fetch: async () => { throw Error('no network in tests'); }, now: f.time, openAccount: f.engine.openAccount, budget, notify: async (x) => { told.push(x); }, ...over });
  await f.connect({ scopes: ['post'] });
  const posts = make();
  const approve = async (n = 1, over = {}) => { const p = await posts.create(OWNER, pid(n), draft(over)); return posts.schedule(OWNER, p.id, p.revision, p.snapshotSha256, NOAH_SNS_POST_CONFIRMATION); };
  const state = (n = 1) => f.sql.prepare('SELECT state, error_code, external_id FROM noah_sns_posts WHERE id = ?').get(pid(n));
  return { f, posts, make, sent, told, replies, approve, state };
}

void test('migration は 2 回流しても定義が変わらず、2 つの置き場所の中身が同じ', async (t) => {
  const { f } = await setup(t);
  const definitions = () => f.sql.prepare('SELECT sql FROM sqlite_schema ORDER BY name').all();
  const first = definitions(); f.sql.exec(ddl);
  assert.deepEqual(definitions(), first);
  assert.equal(readFileSync(new URL('../drizzle-main/0126_noah_sns_posts.sql', import.meta.url), 'utf8'), ddl);
  assert.doesNotMatch(ddl, /\b(?:DROP|DELETE|UPDATE|ALTER)\b/u);
});

void test('決めた時刻に 1 件。合図が同時に 2 回来ても投稿は 1 件', async (t) => {
  const { f, posts, make, sent, approve, state, told } = await setup(t);
  await approve();
  f.advance(HOUR - MIN); await posts.tick();
  assert.equal(sent.length, 0);
  f.advance(MIN + 1_000);
  await Promise.all([posts.tick(), make().tick()]); await posts.tick();
  assert.deepEqual(sent, [{ text: draft().body, account: 'acct1', token: 'synthetic-token' }]);
  assert.deepEqual({ ...state() }, { state: 'posted', error_code: null, external_id: 'post-1' });
  assert.equal(told.length, 0);
});

void test('下書きのまま・取り消した後・送り始めた後', async (t) => {
  const { f, posts, sent, approve, state } = await setup(t);
  await posts.create(OWNER, pid(1), draft());
  const second = await approve(2);
  await posts.cancel(OWNER, second.id, second.revision);
  assert.equal((await posts.cancel(OWNER, second.id, second.revision)).state, 'cancelled', '取り消しを 2 回押しても同じ');
  f.advance(HOUR + MIN); await posts.tick();
  assert.equal(sent.length, 0);
  assert.equal(state(1).state, 'draft');
  f.sql.exec("UPDATE noah_sns_posts SET state = 'sending', approval_sha256 = snapshot_sha256, approved_at = 1, claimed_at = 1 WHERE id = '" + pid(1) + "'");
  await assert.rejects(posts.cancel(OWNER, pid(1), 1), /取り消せません/u);
});

void test('文・時刻を変えると承認が消える。古い承認では 0 件', async (t) => {
  const { f, posts, sent, approve, told, state } = await setup(t);
  const old = await approve();
  const next = await posts.edit(OWNER, old.id, old.revision, draft({ body: '時間を変えました。' }));
  assert.equal(next.state, 'draft'); assert.equal(next.approvalSha256, null);
  await assert.rejects(posts.schedule(OWNER, old.id, next.revision, old.snapshotSha256, NOAH_SNS_POST_CONFIRMATION), (e) => e.status === 409);
  await assert.rejects(posts.edit(OWNER, old.id, old.revision, draft()), (e) => e.status === 409);
  // DB の文だけが変わった時も、承認の指紋が合わないので出さない。
  await approve(2);
  f.sql.prepare('UPDATE noah_sns_posts SET body = ? WHERE id = ?').run('すり替えた文', pid(2));
  f.advance(HOUR + MIN); await posts.tick();
  assert.equal(sent.length, 0);
  assert.equal(state(2).error_code, 'approval');
  assert.deepEqual(told.map((x) => [x.postId, x.state, x.reason]), [[pid(2), 'failed', 'approval']]);
});

void test('二重の送信: 同じ id の下書きは 1 件、「予約する」を 2 回押しても 1 件', async (t) => {
  const { f, posts, sent } = await setup(t);
  const [a, b] = await Promise.all([posts.create(OWNER, pid(1), draft()), posts.create(OWNER, pid(1), draft())]);
  assert.equal(a.snapshotSha256, b.snapshotSha256);
  const press = () => posts.schedule(OWNER, a.id, a.revision, a.snapshotSha256, NOAH_SNS_POST_CONFIRMATION);
  const pressed = await Promise.all([press(), press()]);
  assert.deepEqual(pressed.map((p) => p.state), ['scheduled', 'scheduled']);
  await assert.rejects(posts.create(OWNER, pid(1), draft({ body: '別の文' })), (e) => e.status === 409);
  await assert.rejects(posts.create('other-owner', pid(1), draft()), (e) => e.status === 409);
  f.advance(HOUR + MIN); await posts.tick();
  assert.equal(sent.length, 1); assert.equal(f.count('noah_sns_posts'), 1);
});

void test('返事が分からない時は unknown のまま送り直さない。はっきり断られた時は failed。どちらも本人に知らせる', async (t) => {
  const { f, posts, sent, told, replies, approve, state } = await setup(t);
  await approve(1); await approve(2);
  replies.push({ ok: false, status: 503, code: 'x-post', delivered: 'unknown' }, { ok: false, status: 422, code: 'x-post', delivered: 'no' });
  f.advance(HOUR + MIN); await posts.tick(); f.advance(MIN); await posts.tick();
  assert.equal(sent.length, 2);
  assert.deepEqual([state(1).state, state(2).state], ['unknown', 'failed']);
  assert.deepEqual(told.map((x) => x.state), ['unknown', 'failed']);
});

void test('途中で切れた物は unknown、1 時間より遅れた物は出さずに知らせる', async (t) => {
  const { f, posts, sent, told, approve, state } = await setup(t);
  await approve(1); await approve(2);
  f.sql.prepare("UPDATE noah_sns_posts SET state = 'sending', claimed_at = ? WHERE id = ?").run(f.time(), pid(1));
  f.advance(HOUR + NOAH_SNS_POST_LIMITS.lateMs + MIN);
  assert.deepEqual(await posts.tick(), { posted: 0, late: 1, unknown: 1 });
  assert.equal(sent.length, 0);
  assert.deepEqual([state(1).state, state(1).error_code, state(2).state, state(2).error_code], ['unknown', 'stuck', 'failed', 'late']);
  assert.equal(told.length, 2);
});

void test('外した・全部止めた・権限が無いアカウントからは 0 件', async (t) => {
  for (const stop of [(f) => f.store.disconnect(OWNER, 'instagram', 'acct1'), (f) => f.store.setSendingAll(OWNER, 'off'), async (f) => { f.sql.exec("UPDATE noah_sns_accounts SET scopes = '[]'"); }]) {
    const { f, posts, sent, approve, state } = await setup(t);
    await approve(); await stop(f);
    f.advance(HOUR + MIN); await posts.tick();
    assert.equal(sent.length, 0); assert.equal(state().error_code, 'account-off');
  }
});

/** 本物の口（/api/noah/sns/accounts）から止める・外す。 */
async function throughApi(s, posts, body) {
  const { f } = s, url = 'https://avoado.si/api/noah/sns/accounts';
  const api = createNoahSnsApi({ authenticate: async () => OWNER, store: f.store, engine: f.engine, adapters: { instagram: f.fake.adapter }, cipher: f.cipher, stateKey: null, config: {}, fetch: async () => { throw Error(); }, now: f.time, ...(posts ? { posts } : {}) });
  const response = await api.accounts(new Request(url, { method: 'POST', headers: { origin: 'https://avoado.si', 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify(body) }));
  assert.equal(response.status, 200, JSON.stringify(body));
}
const STOP = { action: 'stop-all' }, RESUME = { action: 'resume-all' }, REMOVE = { action: 'disconnect', provider: 'instagram', accountId: 'acct1' };

void test('止めた後・外した後は 0 件。つなぎ直しても、もう一度「予約する」を押すまで出ない', async (t) => {
  for (const steps of [[REMOVE, 'connect'], [STOP], [STOP, REMOVE, 'connect'], [STOP, REMOVE, 'connect', RESUME]]) {
    const s = await setup(t), { f, posts, sent, approve, state } = s, name = JSON.stringify(steps);
    await approve();
    for (const step of steps) { f.advance(MIN); if (step === 'connect') await f.connect({ scopes: ['post'] }); else await throughApi(s, posts, step); }
    const removed = steps.includes(REMOVE);
    assert.equal(state().state, removed ? 'draft' : 'scheduled', name);
    const [saved] = await posts.list(OWNER);
    if (removed) {
      assert.deepEqual([saved.approvalSha256, saved.approvedAt], [null, null], name);
      assert.equal((await f.store.account(OWNER, 'instagram', 'acct1')).sending, 'on', name);
    }
    if (steps.length === 2) {
      // もう一度押した時だけ 1 件。
      await posts.schedule(OWNER, saved.id, saved.revision, saved.snapshotSha256, NOAH_SNS_POST_CONFIRMATION);
      f.advance(HOUR); await posts.tick(); await posts.tick();
      assert.equal(sent.length, 1, name); assert.equal(state().state, 'posted');
      continue;
    }
    f.advance(HOUR); await posts.tick();
    assert.equal(sent.length, 0, name);
  }
  // 押し直さない時。
  const s = await setup(t);
  await s.approve(); await throughApi(s, s.posts, REMOVE); s.f.advance(MIN); await s.f.connect({ scopes: ['post'] });
  s.f.advance(HOUR); await s.posts.tick();
  assert.equal(s.sent.length, 0); assert.equal(s.state().state, 'draft');
});

void test('外す時に触るのは、そのアカウントの予約済みの物だけ', async (t) => {
  const s = await setup(t), { f, posts, approve, state } = s;
  await f.connect({ accountId: 'acct2', scopes: ['post'] });
  await approve(1); await approve(2, { accountId: 'acct2' });
  const third = await approve(3); await posts.cancel(OWNER, third.id, third.revision);
  await throughApi(s, posts, REMOVE);
  assert.deepEqual([1, 2, 3].map((n) => state(n).state), ['draft', 'scheduled', 'cancelled']);
});

void test('設定が閉じている間・表が無い時も、外す操作は通る。閉 → 外す → つなぎ直す → 開でも 0 件', async (t) => {
  const s = await setup(t), { f, posts, sent, told, approve, state } = s;
  await approve();
  const before = state();
  await throughApi(s, null, REMOVE);
  assert.deepEqual(state(), before, '閉じている時は、投稿の表に触らない');
  f.advance(MIN); await f.connect({ scopes: ['post'] });
  f.advance(HOUR); await posts.tick();
  assert.equal(sent.length, 0); assert.equal(state().error_code, 'approval');
  assert.deepEqual(told.map((x) => x.reason), ['approval']);
  f.sql.exec('DROP TABLE noah_sns_posts');
  await throughApi(s, posts, REMOVE);
  assert.equal((await f.store.account(OWNER, 'instagram', 'acct1')).status, 'revoked');
});

void test('外さずに同意し直した時（鍵の入れ替え）は、予約も承認も残る', async (t) => {
  const { f, posts, sent, approve } = await setup(t);
  await approve(); f.advance(MIN); await f.connect({ scopes: ['post'] });
  f.advance(HOUR); await posts.tick();
  assert.equal(sent.length, 1);
});

void test('従量の SNS は、予算の枠が取れた時だけ出す', async (t) => {
  const { f, posts, sent, approve, state } = await setup(t, { pricing: 'metered', budget: async () => ({ ok: false, reason: 'budget' }) });
  await approve(); f.advance(HOUR + MIN); await posts.tick();
  assert.equal(sent.length, 0); assert.equal(state().error_code, 'budget');
});

void test('上限: 1 つのアカウントは前後 24 時間で 10 件まで（同時に押しても超えない）', async (t) => {
  const { posts } = await setup(t);
  const made = [];
  for (let n = 1; n <= 12; n += 1) made.push(await posts.create(OWNER, pid(n), draft()));
  const results = await Promise.allSettled(made.map((p) => posts.schedule(OWNER, p.id, p.revision, p.snapshotSha256, NOAH_SNS_POST_CONFIRMATION)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 10);
});

void test('上限: 11 件目は断り、理由の数は定数と同じ。24 時間より後の日は予約できる', async (t) => {
  const { posts, approve } = await setup(t), max = NOAH_SNS_POST_LIMITS.perAccountDay;
  assert.equal(max, 10);
  for (let n = 1; n <= max; n += 1) await approve(n, { body: `${n} 件目` });
  await assert.rejects(approve(11), (e) => e.status === 409 && e.message.includes(`${max} 件まで`) && NOAH_SNS_MESSAGES[e.message]?.length === 5);
  assert.equal((await approve(12, { localTime: '2026-12-12T13:00' })).state, 'scheduled');
  // 取り消した分は空く。
  const first = (await posts.list(OWNER)).find((post) => post.id === pid(1));
  await posts.cancel(OWNER, first.id, first.revision);
  assert.equal((await approve(13)).state, 'scheduled');
});

void test('上限: 送る時も数える。遅れて出た分で埋まっていれば待ち、空いたら出す。合図が重なっても超えない', async (t) => {
  const { f, posts, make, sent, approve, state } = await setup(t), max = NOAH_SNS_POST_LIMITS.perAccountDay;
  await approve(1); await approve(2, { body: '2 件目' });
  f.advance(HOUR + MIN);
  // 前の日の分が 9 件、30 分遅れて出ていた（時刻は 24 時間より前、出たのは 24 時間の内）。
  const put = f.sql.prepare(`INSERT INTO noah_sns_posts (id, owner_id, provider, account_id, body, publish_at, local_time, time_zone, state, snapshot_sha256, approval_sha256, approved_at, claimed_at, external_id, created_at, updated_at)
    VALUES (?, ?, 'instagram', 'acct1', '前の日', ?, '2026-12-10T13:00', 'Asia/Tokyo', ?, ?, ?, 1, ?, 'old', 1, 1)`);
  const sha = 'a'.repeat(64);
  for (let n = 1; n < max; n += 1) put.run(pid(100 + n), OWNER, f.time() - 24 * HOUR - MIN, n % 2 ? 'posted' : 'unknown', sha, sha, f.time() - 24 * HOUR + 30 * MIN);
  await Promise.all([posts.tick(), make().tick()]);
  assert.equal(sent.length, 1);
  assert.deepEqual([state(1).state, state(2).state].sort((a, b) => a.localeCompare(b)), ['posted', 'scheduled']);
  f.advance(29 * MIN); await posts.tick();
  assert.equal(sent.length, 1, 'まだ空いていない');
  f.advance(MIN + 1_000); await posts.tick(); await posts.tick();
  assert.equal(sent.length, 2, '空いたら 1 回だけ出す');
});

void test('相手が止まっている時: 確かめる口があれば、確かめてから、出ていない物だけを知らせる。送り直さない', async (t) => {
  const answers = {}, asked = [];
  const confirm = async ({ account, text, since }) => { asked.push([account.accountId, text, since]); const next = answers[text]; if (next instanceof Error) throw next; return next ?? null; };
  const { f, posts, make, sent, told, replies, approve, state } = await setup(t, { confirm });
  await approve(1, { body: 'a' }); await approve(2, { body: 'b' }); await approve(3, { body: 'c' });
  for (let n = 0; n < 3; n += 1) replies.push({ ok: false, status: 503, code: 'x-post', delivered: 'unknown' });
  f.advance(HOUR + MIN); await posts.tick();
  assert.deepEqual([1, 2, 3].map((n) => [state(n).state, state(n).error_code]), [1, 2, 3].map(() => ['unknown', 'checking']));
  assert.deepEqual([asked.length, told.length], [0, 0], '送った直後には聞かない。まだ知らせない');
  Object.assign(answers, { a: { posted: true, externalId: 'found-1' }, b: { posted: false }, c: Error('still down') });
  f.advance(MIN); await Promise.all([posts.tick(), make().tick()]);
  assert.deepEqual([1, 2, 3].map((n) => state(n).state), ['posted', 'failed', 'unknown']);
  assert.deepEqual([state(1).external_id, state(2).error_code], ['found-1', 'not-posted']);
  assert.deepEqual(asked[0], ['acct1', 'a', NOW + HOUR + MIN]);
  assert.deepEqual(told.map((x) => [x.postId, x.state, x.reason]), [[pid(2), 'failed', 'not-posted']]);
  f.advance(NOAH_SNS_POST_LIMITS.confirmMs); await posts.tick(); await posts.tick();
  assert.deepEqual({ ...state(3) }, { state: 'unknown', error_code: 'unconfirmed', external_id: null });
  assert.deepEqual(told.slice(1).map((x) => [x.postId, x.state]), [[pid(3), 'unknown']], '分からないままなら、1 回だけ、確かめてもらう');
  assert.equal(sent.length, 3, '送り直さない');
  // 途中で切れた物も、同じように確かめる。
  await approve(4, { localTime: '2026-12-11T18:00' });
  f.sql.prepare("UPDATE noah_sns_posts SET state = 'sending', claimed_at = ? WHERE id = ?").run(f.time(), pid(4));
  f.advance(NOAH_SNS_POST_LIMITS.stuckMs + MIN); await posts.tick();
  assert.equal(state(4).error_code, 'checking'); assert.equal(told.length, 2);
});

/** 本物の任せ方（lib/noah-trust-api.ts と表）で、publish の段を決める。 */
async function trusting(s, level) {
  for (const name of ['0090_noah_trust.sql', '0103_noah_trust_notify.sql']) s.f.sql.exec(readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8'));
  const store = createNoahTrustStore({ db: s.f.db }), pushed = [];
  const trust = createNoahTrustService({ open: true, authenticate: async () => OWNER, store, now: s.f.time, notify: async (_owner, source) => { pushed.push(source); } });
  if (level) assert.equal(await store.putSetting({ ownerId: OWNER, category: 'publish', level, quiet: false, capMinor: null, revision: 0, now: s.f.time() }), true);
  const waiting = () => store.waiting(OWNER, s.f.time());
  const answer = async (value) => { const [row] = await waiting(); assert.equal(await store.decide({ ownerId: OWNER, id: row.id, revision: row.revision, answer: value, via: 'screen', now: s.f.time() }), true); };
  return { trust, store, pushed, waiting, answer, posts: s.make({ trust: createSnsTrust(trust) }) };
}

void test('任せ方の publish: 「任せる」と「知らせる」（既定）は出す。「知らせる」は行が 1 つ残る', async (t) => {
  for (const level of [null, 'tell', 'trust']) {
    const s = await setup(t), w = await trusting(s, level);
    await s.approve(); s.f.advance(HOUR + MIN); await w.posts.tick(); await w.posts.tick();
    assert.equal(s.sent.length, 1, String(level));
    assert.deepEqual((await w.store.recent(OWNER, 5)).map((row) => [row.category, row.state, row.target]), level === 'trust' ? [] : [['publish', 'told', 'Instagram']]);
  }
});

void test('任せ方の publish が「たずねる」: 許可の前は 0 件で、待っている事が一覧に出る。許可した後は 1 件だけ', async (t) => {
  const s = await setup(t), w = await trusting(s, 'ask'), before = await s.approve();
  s.f.advance(HOUR + MIN); await w.posts.tick(); s.f.advance(MIN); await Promise.all([w.posts.tick(), w.posts.tick()]);
  assert.equal(s.sent.length, 0);
  const [held] = await w.posts.list(OWNER);
  assert.deepEqual([held.state, held.errorCode, held.revision], ['scheduled', 'trust-wait', before.revision], '版が変わらないので、開いている画面から取り消せる');
  assert.match(noahSnsPostReason(held.state, held.errorCode), /許可を待っています/u);
  assert.deepEqual([(await w.waiting()).length, w.pushed.length], [1, 1], '聞くのは 1 回');
  await w.answer('approve');
  await Promise.all([w.posts.tick(), w.posts.tick()]); await w.posts.tick();
  assert.equal(s.sent.length, 1); assert.equal(s.state().state, 'posted');
});

void test('任せ方で「やめる」・答えが無いまま 1 時間・許可を待つ間の取り消し・読めない時は、0 件', async (t) => {
  const start = async () => { const s = await setup(t), w = await trusting(s, 'ask'); await s.approve(); s.f.advance(HOUR + MIN); await w.posts.tick(); return { s, w }; };
  const denied = await start();
  await denied.w.answer('deny'); await denied.w.posts.tick();
  assert.deepEqual([denied.s.sent.length, denied.s.state().state, denied.s.state().error_code], [0, 'failed', 'trust']);
  const silent = await start();
  silent.s.f.advance(HOUR); await silent.w.posts.tick();
  assert.deepEqual([silent.s.sent.length, silent.s.state().state, silent.s.state().error_code], [0, 'failed', 'trust']);
  assert.deepEqual(silent.s.told.map((x) => x.reason), ['trust']);
  const dropped = await start(), [post] = await dropped.w.posts.list(OWNER);
  await dropped.w.posts.cancel(OWNER, post.id, post.revision); await dropped.w.answer('approve'); await dropped.w.posts.tick();
  assert.deepEqual([dropped.s.sent.length, dropped.s.state().state], [0, 'cancelled']);
  const broken = await setup(t), posts = broken.make({ trust: createSnsTrust({ pass: async () => { throw Error('d1'); } }) });
  await broken.approve(); broken.f.advance(HOUR + MIN); await posts.tick();
  assert.deepEqual([broken.sent.length, broken.state().state], [0, 'scheduled']);
  broken.f.advance(HOUR); await posts.tick();
  assert.deepEqual([broken.sent.length, broken.state().error_code], [0, 'late']);
});

void test('設定が閉じている間に外した・つなぎ直した予約は、読んだ時に下書きへ戻る。ほかの予約は変わらない', async (t) => {
  for (const reconnect of [false, true]) {
    const s = await setup(t), { f, posts, sent, approve } = s;
    await f.connect({ accountId: 'acct2', scopes: ['post'] });
    await approve(1); await approve(2, { accountId: 'acct2' });
    f.advance(MIN); await throughApi(s, null, REMOVE);
    if (reconnect) await f.connect({ scopes: ['post'] });
    const listed = new Map((await posts.list(OWNER)).map((post) => [post.id, post]));
    assert.deepEqual([listed.get(pid(1)).state, listed.get(pid(1)).approvalSha256, listed.get(pid(2)).state], ['draft', null, 'scheduled'], String(reconnect));
    f.advance(HOUR); await posts.tick();
    assert.equal(sent.length, 1, 'もう 1 つのアカウントの分だけ');
  }
});

void test('設定が閉じている時は D1 に触らず、書く口は 503', async () => {
  const boom = new Proxy({}, { get() { throw Error('touched'); } });
  const posts = createNoahSnsPosts({ open: false, db: boom, accounts: boom, adapters: {}, config: {}, fetch: boom, now: Date.now, openAccount: boom });
  assert.deepEqual(await posts.tick(), { disabled: true });
  await assert.rejects(posts.list(OWNER), (e) => e.status === 503);
});

void test('夏時間のある地域でも、本人の決めた時計の時刻', () => {
  const iso = (local, zone) => { const at = noahSnsLocalToUtc(local, zone); return at === null ? null : new Date(at).toISOString(); };
  assert.equal(iso('2026-12-11T13:00', 'Asia/Tokyo'), '2026-12-11T04:00:00.000Z');
  // ニューヨークの 2027 年の切り替えは 3 月 14 日と 11 月 7 日。前の日と次の日で、同じ 9 時の UTC がずれる。
  assert.equal(iso('2027-03-13T09:00', 'America/New_York'), '2027-03-13T14:00:00.000Z');
  assert.equal(iso('2027-03-14T09:00', 'America/New_York'), '2027-03-14T13:00:00.000Z');
  assert.equal(iso('2027-03-14T01:30', 'America/New_York'), '2027-03-14T06:30:00.000Z');
  assert.equal(iso('2027-03-14T02:30', 'America/New_York'), null, '飛ぶ時刻');
  assert.equal(iso('2027-11-07T01:30', 'America/New_York'), '2027-11-07T05:30:00.000Z', '2 回ある時刻は先の方');
  assert.equal(iso('2026-07-01T09:00', 'Europe/Paris'), '2026-07-01T07:00:00.000Z');
  assert.equal(iso('2026-02-30T09:00', 'Asia/Tokyo'), null);
  assert.equal(iso('2026-12-11T13:00', 'Mars/Base'), null);
});

void test('文と日時の守り', async (t) => {
  const { posts } = await setup(t);
  const cases = [{ body: ' ' }, { body: 'あ'.repeat(301) }, { body: '必ず儲かる方法' }, { body: '鍵 ghp_1234567890abcdef' }, { body: 'a\u202eb' }, { imageRefs: ['a'] }, { localTime: '2026-12-11T11:00' }, { localTime: '2027-06-11T11:00' }];
  for (const over of cases) await assert.rejects(posts.create(OWNER, pid(9), draft(over)), (e) => e.status === 400, JSON.stringify(over));
  assert.equal(noahSnsPostProblem('家族 👨‍👩‍👧 で行きます https://example.com', { maxChars: 280, weight: 'x', maxImages: 0 }), null);
});

void test('X と Threads の送る口: 1 回だけ呼び、断られた時と分からない時を分ける', async () => {
  const run = async (adapter, answers) => {
    const calls = [];
    const result = await adapter.post.send({ account: { accountId: '77', token: { accessToken: 'fixture' } }, text: '本文' }, { fetch: async (url, init) => { calls.push([url, init]); const next = answers.shift(); if (!next) throw Error('offline'); return next; } });
    return { result, calls };
  };
  const x = await run(xAdapter, [Response.json({ data: { id: '900' } }, { status: 201 })]);
  assert.deepEqual(x.result, { ok: true, externalId: '900' });
  assert.deepEqual([x.calls[0][0], JSON.parse(x.calls[0][1].body)], ['https://api.x.com/2/tweets', { text: '本文' }]);
  assert.equal((await run(xAdapter, [Response.json({}, { status: 403 })])).result.delivered, 'no');
  assert.deepEqual((await run(xAdapter, [Response.json({}, { status: 429 })])).result, { ok: false, status: 429, code: 'rate-limited', delivered: 'no' });
  assert.equal((await run(xAdapter, [Response.json({}, { status: 500 })])).result.delivered, 'unknown');
  assert.equal((await run(xAdapter, [Response.json({}, { status: 201 })])).result.delivered, 'unknown');
  assert.equal((await run(xAdapter, [])).result.delivered, 'unknown');
  const threads = await run(threadsAdapter, [Response.json({ id: '1' }), Response.json({ id: '2' })]);
  assert.deepEqual(threads.result, { ok: true, externalId: '2' });
  assert.deepEqual(threads.calls.map(([url]) => url), ['https://graph.threads.net/v1.0/77/threads', 'https://graph.threads.net/v1.0/77/threads_publish']);
  assert.equal((await run(threadsAdapter, [Response.json({}, { status: 500 })])).result.delivered, 'no', '公開の前');
  assert.equal((await run(threadsAdapter, [Response.json({ id: '1' })])).result.delivered, 'unknown', '公開の途中');
});

void test('口: 閉じている時は使えない、別の本人と別の origin は断る、1 回の承認で予約になる', async (t) => {
  const { f, posts } = await setup(t);
  const base = { authenticate: async (r) => r.headers.get('x-test-user') ?? (() => { throw Error('UNAUTHORIZED'); })(), store: f.store, engine: f.engine, adapters: { instagram: f.fake.adapter }, cipher: f.cipher, stateKey: null, config: {}, fetch: async () => { throw Error(); }, now: f.time };
  const api = createNoahSnsApi({ ...base, posts }), closed = createNoahSnsApi(base), url = 'https://avoado.si/api/noah/sns/posts';
  const write = async (body, { user = OWNER, origin = 'https://avoado.si', scope } = {}) => new Request(url, { method: 'POST', headers: { origin, 'x-test-user': user, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: scope ?? await ownerScopeFor(user) }, body: JSON.stringify(body) });
  const get = (user) => new Request(url, { headers: user ? { 'x-test-user': user } : {} });
  assert.deepEqual((({ open, posts: list }) => ({ open, list }))(await (await closed.posts(get(OWNER))).json()), { open: false, list: [] });
  const create = { action: 'create', id: pid(1), post: draft() };
  assert.equal((await closed.posts(await write(create))).status, 503);
  assert.equal((await api.posts(get())).status, 401);
  assert.equal((await api.posts(await write(create, { origin: 'https://evil.example' }))).status, 403);
  assert.equal((await api.posts(await write(create, { scope: 'other' }))).status, 409);
  const made = (await (await api.posts(await write(create))).json()).post;
  assert.equal(made.ownerId, undefined); assert.equal(made.state, 'draft');
  const other = await api.posts(await write({ action: 'schedule', id: made.id, revision: 1, snapshotSha256: made.snapshotSha256, confirmation: NOAH_SNS_POST_CONFIRMATION }, { user: 'user-2' }));
  assert.equal(other.status, 404);
  const ok = await api.posts(await write({ action: 'schedule', id: made.id, revision: 1, snapshotSha256: made.snapshotSha256, confirmation: NOAH_SNS_POST_CONFIRMATION }));
  assert.equal((await ok.json()).post.state, 'scheduled');
  assert.equal((await (await api.posts(get('user-2'))).json()).posts.length, 0);
});

void test('確かめていない SNS は、下書きも予約済みの投稿も 0 件', async (t) => {
  const { f, posts, make, sent, approve, state } = await setup(t);
  await approve();
  const unchecked = make({ adapters: { instagram: { ...f.fake.adapter, post: { ...f.fake.adapter.post, checkedOn: null } } } });
  await assert.rejects(unchecked.create(OWNER, pid(2), draft()), (e) => e.status === 503 && e.message === NOAH_SNS_POST_UNCHECKED);
  f.advance(HOUR + MIN); await unchecked.tick(); await posts.tick();
  assert.equal(sent.length, 0); assert.equal(state().error_code, 'setup-required');
});

void test('知らせが例外でも、時刻どおりの投稿は出て、理由は一覧に残る', async (t) => {
  const { f, make, sent, approve, state } = await setup(t);
  const posts = make({ notify: () => { throw Error('push'); } });
  await approve(1); await approve(2, { localTime: '2026-12-11T14:30' });
  f.advance(2.5 * HOUR + MIN);
  assert.deepEqual(await posts.tick(), { posted: 1, late: 1, unknown: 0 });
  assert.equal(sent.length, 1); assert.deepEqual([state(1).state, state(2).state], ['failed', 'posted']);
  assert.match(noahSnsPostReason('failed', 'late'), /1 時間より遅れた/u);
  assert.match(noahSnsPostReason('unknown', 'x-post'), /送り直していません/u);
  assert.equal(noahSnsPostReason('posted', null), null);
});

void test('相手が遅い時は、残りを次の合図に回す（二重には出さない）', async (t) => {
  const sent = [];
  const s = await setup(t, { send: async ({ text }) => { sent.push(text); s.f.advance(NOAH_SNS_POST_LIMITS.tickMs); return { ok: true, externalId: `slow-${sent.length}` }; } });
  await s.approve(1, { body: '1 件目' }); await s.approve(2, { body: '2 件目' });
  s.f.advance(HOUR + MIN); await s.posts.tick();
  assert.deepEqual(sent, ['1 件目']); assert.equal(s.state(2).state, 'scheduled');
  await s.posts.tick();
  assert.deepEqual(sent, ['1 件目', '2 件目']);
});

/** 本物の組み立て（lib/noah-sns-server.ts）を、偽の環境・D1・相手で動かす。 */
async function server(t, flag, { checked = true, table = true, trust = closedNoahTrust() } = {}) {
  const { f } = await setup(t);
  f.sql.exec(readFileSync(new URL('../drizzle/0079_noah_sns_provider_controls.sql', import.meta.url), 'utf8'));
  const now = Date.now(), touched = [], calls = [], told = [];
  const db = { ...f.db, prepare(query) { if (query.includes('noah_sns_posts')) touched.push(query); return f.db.prepare(query); } };
  const content = { provider: 'threads', accountId: '77', body: '開店しました', imageRefs: [], localTime: '2026-12-11T13:00', timeZone: 'Asia/Tokyo', publishAt: now - MIN };
  const sha = await noahSnsPostSha256(content);
  await f.store.connectAccount({ ownerId: OWNER, provider: 'threads', accountId: '77', username: 'shop', tokenCipher: await f.cipher.seal(OWNER, noahSnsTokenAad('threads', '77'), { accessToken: 'fixture' }), tokenExpiresAt: now + 30 * 24 * HOUR, scopes: ['threads_content_publish'], consentVersion: 'test' });
  const put = f.sql.prepare(`INSERT INTO noah_sns_posts (id, owner_id, provider, account_id, body, publish_at, local_time, time_zone, state, snapshot_sha256, approval_sha256, approved_at, created_at, updated_at)
    VALUES (?, ?, 'threads', '77', ?, ?, ?, ?, 'scheduled', ?, ?, ?, 1, 1)`);
  // 承認は、つないだ後。
  put.run(pid(1), OWNER, content.body, content.publishAt, content.localTime, content.timeZone, sha, sha, f.time());
  put.run(pid(2), OWNER, content.body, now - 2 * HOUR, content.localTime, content.timeZone, sha, sha, f.time());
  const env = { NOAH_SNS_TOKEN_KEY: KEY, NOAH_THREADS_APP_ID: 'a', NOAH_THREADS_APP_SECRET: 'b', NOAH_THREADS_VERIFY_TOKEN: 'c', NOAH_THREADS_REVIEWED: '1', ...(flag === undefined ? {} : { NOAH_SNS_POSTS: flag }) };
  const deps = new Map([['cloudflare:workers', { env, waitUntil() {} }], ['./fund-store', { database: () => db, requestUser: async () => OWNER }],
    ['./noah-push-server', { noahPushService: () => ({ notifyOwner: async (...args) => { told.push(args); return true; } }) }], ['./noah-trust-server.ts', { noahTrustService: () => trust }], ['./noah-inbox-server.ts', { noahInboxReceiver: () => undefined }]]);
  // 偽物にしていない物は、組み立てが読む本物をそのまま渡す。
  const serverSource = readFileSync(new URL('../lib/noah-sns-server.ts', import.meta.url), 'utf8');
  for (const [, name] of serverSource.matchAll(/^import (?!type )[^;]*? from '(\.\/[^']+)';/gmu)) if (!deps.has(name)) deps.set(name, await import(`../lib/${name.slice(2).replace(/\.ts$/u, '')}.ts`));
  // Threads の投稿の口は、まだ確かめていない。組み立てを見る試験では、確かめた後の形を渡す。
  const real = deps.get('./noah-sns-adapters');
  if (checked) deps.set('./noah-sns-adapters', { ...real, noahSnsAdapters: (...args) => { const all = real.noahSnsAdapters(...args); return { ...all, threads: { ...all.threads, post: { ...all.threads.post, checkedOn: '2026-12-25' } } }; } });
  const code = ts.transpileModule(serverSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  runInNewContext(code, { exports, console, require: (name) => { assert.ok(deps.has(name), name); return deps.get(name); },
    fetch: async (url) => { calls.push(String(url)); return Response.json({ id: String(calls.length) }); } });
  if (!table) f.sql.exec('DROP TABLE noah_sns_posts');
  const service = exports.noahSnsService();
  return { service, touched, calls, told, state: (n) => f.sql.prepare('SELECT state FROM noah_sns_posts WHERE id = ?').get(pid(n)).state };
}
void test('毎分の合図からの組み立て: NOAH_SNS_POSTS が on の時だけ動く', async (t) => {
  for (const flag of [undefined, '', '1', 'true']) {
    const s = await server(t, flag);
    assert.equal((await s.service.tick()).posts, undefined);
    assert.equal((await (await s.service.posts(new Request('https://avoado.si/api/noah/sns/posts'))).json()).open, false);
    assert.deepEqual([s.touched.length, s.calls.length, s.told.length, s.state(1)], [0, 0, 0, 'scheduled'], String(flag));
  }
  const s = await server(t, 'on');
  assert.deepEqual((await s.service.tick()).posts, { posted: 1, late: 1, unknown: 0 });
  assert.deepEqual(s.calls, ['https://graph.threads.net/v1.0/77/threads', 'https://graph.threads.net/v1.0/77/threads_publish']);
  assert.deepEqual([s.state(1), s.state(2)], ['posted', 'failed']);
  assert.deepEqual(s.told, [[OWNER, `sns-post:${pid(2)}:failed`]]);
  const listed = await (await s.service.posts(new Request('https://avoado.si/api/noah/sns/posts'))).json();
  assert.match(listed.posts.find((p) => p.id === pid(2)).reason, /遅れた/u);
  // 設定を開けても、表がまだ本番に無い間は、画面は「まだ使えない」のまま。返事の合図は落ちない。
  const bare = await server(t, 'on', { table: false });
  assert.equal((await (await bare.service.posts(new Request('https://avoado.si/api/noah/sns/posts'))).json()).open, false);
  const ticked = await bare.service.tick();
  assert.deepEqual([ticked.posts, ticked.processed, bare.calls.length], [undefined, 0, 0]);
  // 本物の表のままなら、設定を開けても、Threads からは 0 件。
  const waiting = await server(t, 'on', { checked: false });
  assert.equal((await waiting.service.tick()).posts.posted, 0);
  assert.deepEqual([waiting.calls, waiting.state(1)], [[], 'failed']);
});

void test('確かめた SNS だけが投稿の決まりを持つ。返信のきっかけに「時刻」は無い', async () => {
  const ready = noahSnsProviderViews({}).filter((view) => view.posting).map((view) => view.provider);
  assert.deepEqual(ready, []);
  assert.equal(threadsAdapter.post.checkedOn, null, 'Threads の投稿に要る権限の名前を、公式の文書で確かめるまで使えない');
  assert.equal(xAdapter.post.checkedOn, null, 'X の新しい投稿の口は、公式の文書で確かめるまで使えない');
  const { NOAH_SNS_EVENT_KINDS } = await import('../lib/noah-sns-core.ts');
  assert.deepEqual([...NOAH_SNS_EVENT_KINDS], ['comment', 'reply', 'mention', 'dm', 'mail', 'message']);
  assert.ok(NOW > 0 && noahSnsTokenAad('x', '1'));
});

void test('画面: 選べる出る先は、投稿できる SNS の、動いていて権限のあるアカウントだけ。ほかは理由を出す', () => {
  const posting = { maxChars: 500, weight: 'threads', maxImages: 0, scope: 'post' };
  const providers = [{ provider: 'threads', label: 'Threads', status: 'ready', posting }, { provider: 'x', label: 'X', status: 'ready', posting: null }, { provider: 'instagram', label: 'Instagram', status: 'setup', posting }];
  const account = (accountId, over = {}) => ({ provider: 'threads', accountId, username: accountId, status: 'active', sending: 'on', scopes: ['post'], ...over });
  const { ready, blocked } = noahSnsPostTargets(providers, [account('ok'), account('noname', { username: '' }), account('error', { status: 'error' }), account('off', { sending: 'off' }), account('scope', { scopes: ['read'] }),
    account('gone', { status: 'revoked' }), account('x', { provider: 'x' }), account('ig', { provider: 'instagram' }), account('line', { provider: 'line' })]);
  assert.deepEqual(ready.map((item) => [item.accountId, item.name, item.posting.maxChars]), [['ok', '@ok', 500], ['noname', 'noname', 500]]);
  assert.deepEqual(blocked.map((item) => item.accountId), ['error', 'off', 'scope', 'x', 'ig']);
  assert.equal(blocked.find((item) => item.accountId === 'x').reason, NOAH_SNS_POST_UNCHECKED);
  assert.equal(blocked.find((item) => item.accountId === 'ig').reason, NOAH_SNS_POST_WAITING);
  for (const { reason } of blocked) assert.doesNotMatch(reason, /準備中/u);
  assert.equal(new Set(blocked.map((item) => item.reason)).size, 5);
  for (const { reason } of blocked) assert.equal(NOAH_SNS_MESSAGES[reason]?.length, 5, reason);
});

void test('画面: 使えない間は押す所を出さず、理由の 1 行だけを出す', () => {
  const source = readFileSync(new URL('../components/noah-sns.tsx', import.meta.url), 'utf8');
  const file = ts.createSourceFile('noah-sns.tsx', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const waiting = [], open = [], reasons = [];
  (function walk(node) {
    if (ts.isJsxElement(node)) {
      const text = node.openingElement.getText(file);
      if (text.includes('data-noah-sns-post-card="waiting"')) waiting.push(node);
      if (text.includes('data-noah-sns-post-card="open"')) open.push(node);
    }
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'postWaiting') (function texts(part) { if (ts.isStringLiteral(part) && part.text.length > 9) reasons.push(part.text); ts.forEachChild(part, texts); })(node.initializer);
    ts.forEachChild(node, walk);
  })(file);
  assert.deepEqual([waiting.length, open.length], [1, 1]);
  assert.equal(waiting[0].openingElement.tagName.getText(file), 'div');
  assert.doesNotMatch(waiting[0].getText(file), /<button|<a |onClick|準備中/u);
  assert.match(waiting[0].getText(file), /\{t\(postWaiting\)\}/u);
  assert.equal(open[0].openingElement.tagName.getText(file), 'button');
  assert.equal(reasons.length, 4);
  for (const reason of reasons) { assert.equal(NOAH_SNS_MESSAGES[reason]?.length, 5, reason); assert.doesNotMatch(reason, /準備中/u); }
});

void test('画面: 状態・出せなかった理由・入力の誤りの文が、全部の言葉の辞書にある。「分からない」を「出した」と読ませない', () => {
  assert.deepEqual(Object.keys(NOAH_SNS_POST_STATE_LABELS), [...NOAH_SNS_POST_STATES]);
  assert.notEqual(NOAH_SNS_POST_STATE_LABELS.unknown.tone, 'ok');
  const texts = [...Object.values(NOAH_SNS_POST_STATE_LABELS).map(({ label }) => label),
    noahSnsPostReason('scheduled', 'trust-wait'), NOAH_SNS_POST_UNCHECKED, NOAH_SNS_POST_WAITING,
    ...[null, 'late', 'stuck', 'trust', 'not-posted', 'checking', 'unconfirmed', 'approval', 'account-off', 'setup-required', 'token-unavailable', 'guard', 'budget', 'rate-limited'].flatMap((code) => [noahSnsPostReason('failed', code), noahSnsPostReason('unknown', code)])];
  const now = Date.parse('2026-12-11T03:00:00Z'), rules = { maxChars: 5, maxImages: 0 };
  for (const over of [{ provider: 'none' }, { accountId: '' }, { body: '' }, { body: 'a\u202eb' }, { body: '長すぎる文です' }, { body: '完治' }, { imageRefs: 'a' }, { imageRefs: ['a'] }, { localTime: null }, { localTime: '' }, { localTime: '2026-12-11T11:00' }, { localTime: '2027-06-11T11:00' }]) {
    assert.throws(() => requireNoahSnsPost(draft({ body: '開店', ...over }), rules, now), (error) => { assert.ok(error.field); texts.push(error.message); return true; }, JSON.stringify(over));
  }
  for (const text of texts) assert.equal(NOAH_SNS_MESSAGES[text]?.length, 5, text);
});
