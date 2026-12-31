// 友だちの紹介のお礼（W-noah-launch-6。R-noah-launch-04〜06）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import { POOL_DEFAULTS, jstMonthStart, readPoolConfig } from '../lib/noah-compute-pool-config.ts';
import { createPointsLedger } from '../lib/noah-compute-points.ts';
import { NOAH_REFERRAL_MESSAGES } from '../lib/noah-i18n-referral.ts';
import { NOAH_REFERRAL_TERMS, createNoahReferralApi, createNoahReferralStore, readNoahReferralCode } from '../lib/noah-referral.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import * as referral from '../lib/noah-referral.ts';
import * as referralLink from '../lib/noah-referral-link.ts';
import { screen } from './fixtures/noah/screen.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sqlOf = (name) => read(`drizzle/${name}`).replaceAll('--> statement-breakpoint', '');
const NOW = Date.UTC(2026, 11, 10, 3);
const { points, monthlyPeople } = NOAH_REFERRAL_TERMS;

function world(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  // 今ある表は、定義のまま使う。外の表への参照（接続など）は、この試験では作らない。
  sql.exec('PRAGMA foreign_keys=OFF');
  sql.exec(sqlOf('0048_noah_asks.sql').split(/(?=CREATE (?:TABLE|INDEX|UNIQUE))/).filter((part) => /noah_asks\b/.test(part.slice(0, 120)) && part.startsWith('CREATE TABLE')).join('\n'));
  sql.exec(sqlOf('0067_noah_compute_pool.sql'));
  sql.exec(read('docs/contracts/noah-akira-v1.sql').replaceAll('--> statement-breakpoint', ''));
  sql.exec(/CREATE TABLE IF NOT EXISTS .esim_device_entitlements[\s\S]*?;/.exec(sqlOf('0021_sites_schema_convergence.sql'))[0]);
  sql.exec(sqlOf('0104_noah_referrals.sql'));
  const hooks = {};
  const wrap = (query, args = []) => ({
    query,
    bind: (...values) => wrap(query, values),
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async all() {
      const results = sql.prepare(query).all(...args);
      await hooks.afterRead?.();
      return { results };
    },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  });
  const db = {
    prepare: (query) => wrap(query),
    // D1 と同じで、batch は 1 つずつ順に動く。
    batch(statements) {
      const run = tail.then(() => apply(statements));
      tail = run.catch(() => {});
      return run;
    },
  };
  let tail = Promise.resolve();
  async function apply(statements) {
    sql.exec('BEGIN');
    try {
      const out = [];
      for (const [index, statement] of statements.entries()) {
        if (hooks.failAt === index) throw Error('cut');
        out.push(await statement.run());
      }
      sql.exec('COMMIT');
      return out;
    } catch (error) { sql.exec('ROLLBACK'); throw error; }
  }
  const ledger = createPointsLedger(db, { ...POOL_DEFAULTS, cohort: 'main', owners: null });
  const store = createNoahReferralStore(db, ledger);
  let serial = 0;
  const id = () => `00000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`;
  return {
    sql, hooks, ledger, store, db,
    /** 2 つの巡回が、どちらも「渡す人」を読み終えてから書く。 */
    async race(first, second) {
      let arrived = 0, open;
      const both = new Promise((resolve) => { open = resolve; });
      hooks.afterRead = () => { if (++arrived === 2) open(); return both; };
      try { return await Promise.all([first(), second()]); } finally { delete hooks.afterRead; }
    },
    pay(owner, { realm = 'live', state = 'paid', key = 'esim', kind = 'plan' } = {}) {
      const statement = id();
      sql.prepare(`INSERT INTO noah_akira_statements(id,realm,owner_id,cause,month,line_count,total_minor,offset_minor,collect_minor,state,due_at,digest,created_at,paid_at)
        VALUES(?,?,?,'instant',NULL,1,800,0,800,'paid',?,?,?,?)`).run(statement, realm, owner, NOW, 'd'.repeat(64), NOW, NOW);
      sql.prepare(`INSERT INTO noah_akira_lines(id,realm,owner_id,kind,amount_minor,reference,label,month,take_bps,psp_bearer,statement_id,state,created_at)
        VALUES(?,?,?,?,800,?,'eSIM','2026-12',10000,'company',?,?,?)`).run(id(), realm, owner, kind, `${kind}:${key}:${owner}:${serial}`, statement, state, NOW);
    },
    work: (owner, at = NOW + 50, state = 'succeeded') => {
      sql.prepare(`INSERT INTO noah_asks(id,owner_id,connection_id,work_id,request_sha256,mode,state,revision,created_at,updated_at,finished_at)
        VALUES(?,?,?,?,?,'agent',?,1,?,?,?)`).run(id(), owner, 'c', 'w', 'a'.repeat(64), state, at, at, at);
    },
    line(owner, digest) {
      sql.prepare(`INSERT INTO esim_device_entitlements(challenge_id,sky_order_id,owner_user_id,profile_digest,device_ref,install_receipt_sha256,authority_id,key_id,
        starter_pack_id,starter_pack_version,starter_pack_manifest_sha256,receipt_sha256,observed_at,activated_at) VALUES(?,?,?,?,'d',?,'a','k','s','1',?,?,1,1)`)
        .run(id(), id(), owner, digest.padEnd(64, '0'), 'b'.repeat(64), 'b'.repeat(64), 'b'.repeat(64));
    },
    /** 条件を全部満たす。 */
    ready(owner, digest) { this.pay(owner); this.work(owner); this.line(owner, digest); },
    rewards: () => sql.prepare('SELECT referred_id AS referred,side,owner_id AS owner,points FROM noah_referral_rewards ORDER BY rowid').all().map((row) => ({ ...row })),
    async balance(owner, at = NOW) { return (await ledger.balance(await ownerScopeFor(owner), at)).total; },
  };
}

void test('1 人に 1 つの番号。紹介は最初の 1 回だけで、後から変えられない。自分・相手どうしの紹介はできない', async (t) => {
  const { store, sql, work } = world(t);
  const code = await store.issue('alice', NOW);
  assert.equal(await store.issue('alice', NOW + 1), code);
  const other = await store.issue('carol', NOW);
  await assert.rejects(store.claim('alice', code, NOW), { status: 409 });
  await assert.rejects(store.claim('bob', 'ZZZZZZZZZZ', NOW), { status: 404 });
  await assert.rejects(store.claim('bob', '1', NOW), { status: 400 });
  // 小文字とハイフンでも同じ番号。2 回送っても 1 行。
  await store.claim('bob', `${code.slice(0, 5)}-${code.slice(5)}`.toLowerCase(), NOW);
  await store.claim('bob', code, NOW + 5);
  await assert.rejects(store.claim('bob', other, NOW + 6), { status: 409 });
  assert.throws(() => sql.exec("UPDATE noah_referral_links SET referrer_id='carol'"), /fixed/);
  const back = await store.issue('bob', NOW);
  await assert.rejects(store.claim('alice', back, NOW), { status: 409 });
  // もう仕事を終えた人は、紹介された人になれない。
  work('dave', NOW - 1);
  await assert.rejects(store.claim('dave', code, NOW), { status: 409 });
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM noah_referral_links').get().n, 1);
  assert.equal(readNoahReferralCode(null), null);
});

void test('条件がそろう前には出ない。そろったら 2 人に 1 回ずつ。何回巡回しても増えない', async (t) => {
  const w = world(t);
  await w.store.claim('bob', await w.store.issue('alice', NOW), NOW);
  assert.equal(await w.store.settle(NOW), 0);
  w.work('bob', NOW + 10);
  w.line('bob', 'c1');
  assert.equal(await w.store.settle(NOW + 20), 0, '支払いが無い');
  // 試しのお金・返金した月額・eSIM でない月額・使った分は、支払いに数えない。
  w.pay('bob', { realm: 'test' });
  w.pay('bob', { state: 'refunded' });
  w.pay('bob', { key: 'esimple' });
  w.pay('bob', { kind: 'cloud_usage', key: 'esim' });
  assert.equal(await w.store.settle(NOW + 20), 0);
  assert.deepEqual(w.rewards(), []);
  w.pay('bob');
  // 同時に 2 つ届いても、渡すのはどちらか 1 つだけ。
  const both = await w.race(() => w.store.settle(NOW + 30), () => w.store.settle(NOW + 30));
  assert.deepEqual(both.toSorted((a, b) => a - b), [0, 1]);
  await w.store.settle(NOW + 40);
  w.pay('bob', { key: 'esim-plus' });
  w.work('bob', NOW + 50);
  w.line('bob', 'c2');
  assert.equal(await w.store.settle(NOW + 60), 0);
  assert.deepEqual(w.rewards(), [
    { referred: 'bob', side: 'referred', owner: 'bob', points }, { referred: 'bob', side: 'referrer', owner: 'alice', points }]);
  assert.equal(await w.balance('bob'), points);
  assert.equal(await w.balance('alice'), points);
  assert.equal((await w.ledger.audit()).balanced, true);
  // お礼の計算枠は、ほかの人へ送れない。
  assert.equal((await w.ledger.balance(await ownerScopeFor('bob'), NOW)).giftable, 0);
  assert.deepEqual(await w.store.view('alice'), { code: await w.store.issue('alice', NOW), linked: false, waiting: 0, rewarded: 1 });
});

void test('仕事か回線が足りない時・仕事が失敗だけの時は出ない', async (t) => {
  const w = world(t);
  const code = await w.store.issue('alice', NOW);
  for (const who of ['nowork', 'failed', 'noline']) await w.store.claim(who, code, NOW);
  w.pay('nowork'); w.line('nowork', 'a1');
  w.pay('failed'); w.line('failed', 'a2'); w.work('failed', NOW + 10, 'failed');
  w.pay('noline'); w.work('noline');
  assert.equal(await w.store.settle(NOW + 20), 0);
  assert.deepEqual(w.rewards(), []);
});

void test('直接紹介した人だけ。その前の人の行は無い', async (t) => {
  const w = world(t);
  await w.store.claim('bob', await w.store.issue('alice', NOW), NOW);
  await w.store.claim('carol', await w.store.issue('bob', NOW), NOW);
  w.ready('carol', 'c1');
  assert.equal(await w.store.settle(NOW + 60), 1);
  assert.deepEqual(w.rewards().map((row) => [row.owner, row.side]), [['carol', 'referred'], ['bob', 'referrer']]);
  assert.equal(await w.balance('alice'), 0);
});

void test('同じ回線では 2 回出ない。紹介した人の回線を使った人にも出ない。待っている人が、後の人を止めない', async (t) => {
  const w = world(t);
  const code = await w.store.issue('alice', NOW);
  w.line('alice', 'aa');
  for (const [index, who] of ['bob', 'twin', 'self', 'late'].entries()) await w.store.claim(who, code, NOW + index);
  w.ready('bob', 'c1'); w.ready('twin', 'c1'); w.ready('self', 'aa'); w.ready('late', 'c4');
  await w.store.settle(NOW + 20);
  assert.equal(await w.store.settle(NOW + 21, 1), 0);
  assert.deepEqual(w.rewards().filter((row) => row.side === 'referred').map((row) => row.owner), ['bob', 'late']);
});

void test('紹介した人の分は、月の上限まで。超えた分は 0 の行で、紹介された人には出る。次の月はまた出る', async (t) => {
  const w = world(t);
  const code = await w.store.issue('alice', NOW);
  for (let n = 0; n <= monthlyPeople; n++) { await w.store.claim(`p${n}`, code, NOW + n); w.ready(`p${n}`, `d${n}e`); }
  assert.equal(await w.store.settle(NOW + 100), 20);
  assert.equal(await w.store.settle(NOW + 101), monthlyPeople + 1 - 20);
  assert.equal(await w.balance('alice'), monthlyPeople * points);
  assert.equal(await w.balance(`p${monthlyPeople}`), points);
  const next = jstMonthStart(NOW, 1);
  await w.store.claim('next', code, next); w.work('next', next + 1); w.pay('next'); w.line('next', 'ff');
  assert.equal(await w.store.settle(next + 10), 1);
  assert.equal(w.rewards().at(-1).points, points);
});

void test('途中で切れたら全部戻り、次の回で 1 回だけ渡す', async (t) => {
  const w = world(t);
  await w.store.claim('bob', await w.store.issue('alice', NOW), NOW);
  w.ready('bob', 'c1');
  for (const step of [1, 3, 4, 6]) {
    w.hooks.failAt = step;
    assert.equal(await w.store.settle(NOW + 20), 0);
    assert.deepEqual(w.rewards(), []);
    assert.equal(await w.balance('bob'), 0);
    // 台帳に書けていない間は、「受け取った」と数えない。待っているままに見せる。
    const { waiting, rewarded } = await w.store.view('alice');
    assert.deepEqual({ waiting, rewarded }, { waiting: 1, rewarded: 0 });
  }
  delete w.hooks.failAt;
  assert.equal(await w.store.settle(NOW + 30), 1);
  assert.equal(await w.balance('alice'), points);
});

void test('上限の境目に、別の 2 人の分が同時に届いても、紹介した人の分は上限まで', async (t) => {
  const w = world(t);
  const store = createNoahReferralStore(w.db, w.ledger, { ...NOAH_REFERRAL_TERMS, monthlyPeople: 1 });
  const code = await store.issue('alice', NOW);
  for (const [index, who] of ['bob', 'carol'].entries()) { await store.claim(who, code, NOW + index); w.ready(who, `c${index}`); }
  const both = await w.race(() => store.settle(NOW + 30), () => store.settle(NOW + 30));
  assert.equal(both[0] + both[1], 2);
  const given = w.rewards().filter((row) => row.side === 'referrer' && row.points > 0);
  assert.equal(given.length, 1, '上限を超えて渡した行が無い');
  assert.equal(await w.balance('alice'), points);
  assert.equal((await w.ledger.audit()).balanced, true);
});

void test('書いた後に返事だけ切れても、次の回で 2 回目は渡さない', async (t) => {
  const w = world(t);
  await w.store.claim('bob', await w.store.issue('alice', NOW), NOW);
  w.ready('bob', 'c1');
  const cut = createNoahReferralStore({ prepare: w.db.prepare, async batch(list) { await w.db.batch(list); throw Error('lost'); } }, w.ledger);
  assert.equal(await cut.settle(NOW + 20), 0);
  assert.equal(await w.store.settle(NOW + 30), 0);
  assert.equal(await w.balance('alice'), points);
  assert.equal(await w.balance('bob'), points);
  assert.equal(w.rewards().length, 2);
});

void test('入口: 閉じている時は何も読まない。書くのは同じ画面・同じ本人・JSON だけ。人の番号は返さない', async (t) => {
  const w = world(t);
  const authenticate = async (request) => { const user = request.headers.get('x-user'); if (!user) throw Error('UNAUTHORIZED'); return user; };
  const closed = createNoahReferralApi({ store: null, authenticate: () => { throw Error('must not run'); } });
  const url = 'https://noah.test/api/noah/referral';
  assert.deepEqual(await (await closed(new Request(url))).json(), { open: false });
  assert.equal((await closed(new Request(url, { method: 'POST', body: '{}' }))).status, 404);
  const api = createNoahReferralApi({ store: w.store, authenticate, clock: () => NOW });
  const post = async (user, body, headers = {}) => api(new Request(url, { method: 'POST', body: JSON.stringify(body),
    headers: { 'x-user': user, origin: 'https://noah.test', 'content-type': 'application/json', 'x-rock-owner-scope': await ownerScopeFor(user), ...headers } }));
  assert.equal((await api(new Request(url))).status, 401);
  assert.equal((await post('alice', { action: 'issue' }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await post('alice', { action: 'issue' }, { 'x-rock-owner-scope': await ownerScopeFor('bob') })).status, 409);
  assert.equal((await post('alice', { action: 'issue' }, { 'content-type': 'text/plain' })).status, 415);
  for (const bad of [null, [], { action: 'grant' }, { action: 'claim' }, { action: 'claim', code: 1 }]) assert.equal((await post('alice', bad)).status, 400);
  const mine = await (await post('alice', { action: 'issue' })).json();
  assert.equal(mine.code.length, 10);
  const claimed = await post('bob', { action: 'claim', code: mine.code });
  assert.equal(claimed.status, 200);
  const body = await claimed.json();
  assert.equal(body.linked, true);
  assert.equal(body.ownerScope, await ownerScopeFor('bob'));
  assert.deepEqual(body.terms, { ...NOAH_REFERRAL_TERMS });
  assert.ok(!JSON.stringify(body).includes('alice'));
  assert.deepEqual({ waiting: 1, rewarded: 0 }, (({ waiting, rewarded }) => ({ waiting, rewarded }))(await (await api(new Request(url, { headers: { 'x-user': 'alice' } }))).json()));
});

void test('既定で閉じている。画面の文に、現金・金額・稼げる額が無い。6 つの言葉がそろう', () => {
  const server = read('lib/noah-referral-server.ts');
  assert.match(server, /NOAH_REFERRAL !== 'on'\) return null/);
  assert.match(read('.env.example'), /^NOAH_REFERRAL=$/m);
  const component = read('components/noah-invites.tsx');
  const box = component.slice(component.indexOf('export function NoahReferralBox'), component.indexOf('export function NoahInviteManager'));
  const words = JSON.stringify(NOAH_REFERRAL_MESSAGES) + box;
  assert.doesNotMatch(words, /現金|万円|[0-9]円|ドル|稼|収入|儲|[¥€]|\$[0-9]|\b(cash|earn|income|money|USD|dollars?)\b|现金|현금|efectivo|نقد/iu);
  for (const [source, values] of Object.entries(NOAH_REFERRAL_MESSAGES)) assert.ok(values.length === 5 && values.every(Boolean), source);
  for (const [, source] of box.matchAll(/t\('([^']+)'/g)) assert.ok(NOAH_REFERRAL_MESSAGES[source], source);
  for (const source of ['番号をコピー', '番号をコピーしました']) assert.ok(NOAH_REFERRAL_MESSAGES[source]);
});

void test('migration は 2 回流しても、定義が変わらない。2 つの置き場所が同じ', () => {
  assert.equal(read('drizzle/0104_noah_referrals.sql'), read('drizzle-main/0104_noah_referrals.sql'));
  const sql = new DatabaseSync(':memory:');
  const schema = () => JSON.stringify(sql.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY name').all());
  sql.exec(sqlOf('0104_noah_referrals.sql'));
  const first = schema();
  sql.exec(sqlOf('0104_noah_referrals.sql'));
  assert.equal(schema(), first);
  sql.close();
});

void test('紹介の後の仕事だけを数える。紹介の前に終わった仕事では出ない', async (t) => {
  const w = world(t);
  await w.store.claim('bob', await w.store.issue('alice', NOW), NOW);
  w.work('bob', NOW - 1);
  w.pay('bob');
  w.line('bob', 'c1');
  assert.equal(await w.store.settle(NOW + 20), 0);
  assert.deepEqual(w.rewards(), []);
  w.work('bob', NOW);
  assert.equal(await w.store.settle(NOW + 20), 1);
});

void test('表に直接書いても、2 回目・同じ回線・自分の紹介・直接でない人の行は DB が断る', async (t) => {
  const w = world(t);
  const code = await w.store.issue('alice', NOW);
  await w.store.claim('bob', code, NOW);
  await w.store.claim('dave', code, NOW);
  await w.store.claim('carol', await w.store.issue('bob', NOW), NOW);
  let serial = 0;
  const put = (referred, side, owner, digest = null, verb = 'INSERT') => w.sql.prepare(`${verb} INTO noah_referral_rewards(id,referred_id,side,owner_id,line_digest,month,points,created_at)
    VALUES(?,?,?,?,?,'2026-12',1,?)`).run(`10000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`, referred, side, owner, digest?.padEnd(64, '0') ?? null, NOW);
  // 正しい行は入る。
  put('bob', 'referred', 'bob', 'c1');
  put('bob', 'referrer', 'alice');
  const before = w.rewards();
  // 同じ人・同じ側の 2 行目。
  assert.throws(() => put('bob', 'referred', 'bob', 'c2'), /UNIQUE.*referred_id.*side/);
  assert.throws(() => put('bob', 'referrer', 'alice'), /UNIQUE.*referred_id.*side/);
  // 同じ回線の 2 行目。
  assert.throws(() => put('dave', 'referred', 'dave', 'c1'), /UNIQUE.*line_digest/);
  // 自分で自分。
  assert.throws(() => w.sql.prepare('INSERT INTO noah_referral_links(referred_id,referrer_id,linked_at) VALUES(?,?,?)').run('alice', 'alice', NOW), /CHECK/);
  // carol を直接紹介したのは bob。その前の alice・関係の無い人・carol 本人は断る。
  for (const owner of ['alice', 'dave', 'carol']) {
    assert.throws(() => put('carol', 'referrer', owner), /referrer must be direct/);
    assert.throws(() => put('carol', 'referrer', owner, null, 'INSERT OR IGNORE'), /referrer must be direct/);
  }
  assert.deepEqual(w.rewards(), before);
  put('carol', 'referrer', 'bob');
});

/** lib/noah-referral-server.ts を、渡した設定で動かす。DB と本人確認に触ったら落ちる。 */
function serverWith(env) {
  const untouched = () => { throw Error('must not run'); };
  const modules = {
    'cloudflare:workers': { env }, './fund-store': { database: untouched, requestUser: untouched },
    './noah-compute-pool-config': { readPoolConfig }, './noah-compute-points': { createPointsLedger }, './noah-referral': referral, './noah-referral-link': referralLink,
  };
  const code = ts.transpileModule(read('lib/noah-referral-server.ts'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  compileFunction(code, ['exports', 'require'])(exports, (id) => modules[id] ?? assert.fail(id));
  return exports;
}

void test('設定が空・off・on だが計算枠が閉の時は、開いていない。DB も本人確認も動かない', async () => {
  for (const env of [{}, { NOAH_REFERRAL: '' }, { NOAH_COMPUTE_POOL: 'on' }, { NOAH_REFERRAL: 'off', NOAH_COMPUTE_POOL: 'on' },
    { NOAH_REFERRAL: 'on' }, { NOAH_REFERRAL: 'on', NOAH_COMPUTE_POOL: 'off' }]) {
    const server = serverWith(env), label = JSON.stringify(env);
    assert.equal(server.noahReferralPool(env), null, label);
    const url = 'https://noah.test/api/noah/referral';
    assert.deepEqual(await (await server.noahReferralApi()(new Request(url))).json(), { open: false }, label);
    assert.equal((await server.noahReferralApi()(new Request(url, { method: 'POST', body: '{}' }))).status, 404, label);
    assert.deepEqual(await server.noahReferralService().tick(), { disabled: true }, label);
  }
  const open = { NOAH_REFERRAL: 'on', NOAH_COMPUTE_POOL: 'on' };
  assert.ok(serverWith(open).noahReferralPool(open));
});

const SCOPE = `owner-v1:${'a'.repeat(64)}`;
/** 招待を受け取る画面を開く。invites と referral は、それぞれの入口の答え。 */
async function sharedPage({ invites, view }) {
  const ui = screen({
    document: { visibilityState: 'visible' },
    modules: { '@/lib/noah-visible-polling': { startNoahVisiblePolling: (run) => { const c = new AbortController(); void run(c.signal); return () => c.abort(); } },
      './noah-managed-installation': { default: () => null }, './workspace-shell': { default: ({ children }) => children } },
    fetch: (request) => request.url.startsWith('/api/noah/referral') ? { body: view }
      : request.url === '/api/noah/invites?received=1' ? invites : { status: 404, body: { error: '有効な招待を確認できません。' } },
  });
  const page = ui.mount('components/noah-invites.tsx#NoahSharedDetail', { id: 'x' });
  await page.flush();
  return { ui, page };
}
const openView = { open: true, ownerScope: SCOPE, terms: NOAH_REFERRAL_TERMS, code: null, linked: false, waiting: 0, rewarded: 0 };

void test('画面: eSIM のサインインで招待を読めない人にも出る。操作には、紹介の入口が返した本人の印を使う', async () => {
  const denied = { status: 401, body: { error: 'サインインしてください。' } };
  const { ui, page } = await sharedPage({ invites: denied, view: openView });
  assert.match(page.text(), /友だちを紹介する/);
  assert.match(page.text(), /eSIM の回線を端末で確かめた後です。/);
  assert.match(page.text(), /使えるのは 60 日です。/);
  await page.click('紹介の番号を出す');
  await page.flush();
  const sent = ui.calls.filter((call) => call.method === 'POST');
  assert.deepEqual(sent.map((call) => [call.url, call.headers[OWNER_SCOPE_HEADER], call.body]), [['/api/noah/referral', SCOPE, { action: 'issue' }]]);
  // 閉じている時・サインインしていない時は、何も出さない。
  for (const view of [{ open: false }, { error: 'サインインしてください。' }])
    assert.doesNotMatch((await sharedPage({ invites: denied, view })).page.text(), /紹介する/);
  // 招待を読める人は、同じ本人の答えの時だけ出る。
  const signedIn = { body: { ownerScope: SCOPE, invites: [], shared: [] } };
  assert.match((await sharedPage({ invites: signedIn, view: openView })).page.text(), /友だちを紹介する/);
  assert.doesNotMatch((await sharedPage({ invites: signedIn, view: { ...openView, ownerScope: `owner-v1:${'b'.repeat(64)}` } })).page.text(), /紹介する/);
});
