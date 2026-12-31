// Agent の通し番号と、名義が売り買いで替わった後のロック（作業票 417 の E4。3.11）。設定は閉。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createSkyToolPackageDraft } from '../lib/sky-tool-package.ts';
import { skyToolPackageStore } from '../lib/sky-tool-package-store.ts';
import { parseSkyToolReview, skyToolReviewStore } from '../lib/sky-tool-review.ts';
import { createNoahPublisherApi } from '../lib/noah-publisher.ts';
import { parseNoahMarketRules } from '../lib/noah-market-config.ts';
import { noahAgentSerial, noahLockDay, noahLockedPriceSame, noahTitleLock, noahTitleLockFrom } from '../lib/noah-title-lock.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import * as ownerIntent from '../lib/owner-intent.ts';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const DDL = read('../drizzle/0150_noah_agent_serials.sql');
const DAY = 86_400_000;
const TITLES = `CREATE TABLE noah_akira_titles (id TEXT PRIMARY KEY, realm TEXT, agent_ref TEXT, owner_id TEXT, cause TEXT, trade_id TEXT, effective_at INTEGER, recorded_by TEXT, created_at INTEGER)`;

function database(t, { serials = true } = {}) {
  const sqlite = new DatabaseSync(':memory:'); t.after(() => sqlite.close());
  sqlite.exec(read('../drizzle/0021_sites_schema_convergence.sql'));
  if (serials) sqlite.exec(DDL);
  const statement = (sql, args = []) => ({
    sql, args, bind: (...values) => statement(sql, values),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
  });
  const db = {
    prepare: (sql) => statement(sql),
    batch: async (statements) => {
      sqlite.exec('BEGIN');
      try {
        const out = statements.map(({ sql, args }) => {
          if (/^\s*(?:SELECT|WITH)\b|\bRETURNING\b/iu.test(sql)) { const results = sqlite.prepare(sql).all(...args); return { results, meta: { changes: results.length } }; }
          return { results: [], meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } };
        });
        sqlite.exec('COMMIT');
        return out;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  return { sqlite, db, store: skyToolPackageStore(db), reviews: skyToolReviewStore(db) };
}
async function saved(f, name, owner = 'seller', version = '1.0.0') {
  const draft = createSkyToolPackageDraft({ sourceKind: 'github', sourceUrl: `https://github.com/example/${name}`, developerName: 'Fixture', developerId: 'fixture', license: 'MIT' });
  draft.version = version;
  const p = await f.store.create(owner, draft);
  return f.store.publishDeclared(owner, p.packageKey, p.manifestSha256);
}
const verify = (f, p, decision = 'verified') => f.reviews.review('reviewer', parseSkyToolReview({
  packageKey: p.packageKey, manifestSha256: p.manifestSha256, decision,
  ...(decision === 'verified' ? { sourceRevision: 'a'.repeat(40), sourceSha256: 'b'.repeat(64), checks: { sourcePinned: true, rights: true, license: true, permissions: true, privacy: true, pricing: true, sandbox: true, outputQuality: true } } : {}),
  evidenceUrls: ['https://example.com/reviews/1'], notes: '試験の審査の記録です。固定した物を確かめました。', expiresAt: null,
}));
const numbers = (f) => f.sqlite.prepare('SELECT serial, tool_id AS tool FROM noah_agent_serials ORDER BY serial').all().map((row) => [row.serial, row.tool]);

void test('通し番号: 最初の公開で 1 つ取る。新しい版でも同じ番号。消えても使い回さない', async (t) => {
  const f = database(t);
  const a = await saved(f, 'first-tool'), b = await saved(f, 'second-tool');
  assert.deepEqual(numbers(f), [], '審査に通る前は、番号を取らない');
  await verify(f, a, 'rejected');
  assert.deepEqual(numbers(f), [], '載せない時も、番号を取らない');
  await verify(f, b);
  const next = await saved(f, 'first-tool', 'seller', '1.1.0');
  await verify(f, next);
  assert.deepEqual(numbers(f), [[1, b.manifest.id], [2, a.manifest.id]], '公開した順');
  await verify(f, await saved(f, 'second-tool', 'seller', '2.0.0'));
  assert.equal(numbers(f).length, 2, '新しい版は、同じ番号のまま');
  // 公開をやめても、包みの行が消えても、番号は残る。次の Agent は、次の番号。
  f.sqlite.prepare("UPDATE sky_tool_packages SET status='revoked' WHERE tool_id=?").run(a.manifest.id);
  assert.throws(() => f.sqlite.prepare('DELETE FROM noah_agent_serials WHERE serial=2').run(), /append-only/u);
  assert.throws(() => f.sqlite.prepare('UPDATE noah_agent_serials SET serial=9 WHERE serial=2').run(), /append-only/u);
  const third = await saved(f, 'third-tool');
  await verify(f, third);
  assert.equal(await noahAgentSerial(f.db, third.manifest.id), 3);
  assert.equal(await noahAgentSerial(f.db, 'no.such-tool'), null);
});

void test('migration: 今までに公開した物へ、審査に通った順で番号を付ける。2 回流しても増えない。2 つの置き場所で同じ', async (t) => {
  assert.equal(read('../drizzle-main/0150_noah_agent_serials.sql'), DDL);
  assert.doesNotMatch(DDL.replace(/--.*$/gmu, ''), /\b(?:DROP|ALTER|DELETE FROM)\b/iu);
  const f = database(t, { serials: false });
  const a = await saved(f, 'zeta-tool'), b = await saved(f, 'alpha-tool');
  await verify(f, a); await verify(f, b);
  // 台帳がまだ無い DB でも、公開は通り、番号は「無い」と読む。
  assert.equal(await noahAgentSerial(f.db, a.manifest.id), null);
  f.sqlite.prepare("UPDATE sky_tool_packages SET status='revoked' WHERE tool_id=?").run(b.manifest.id);
  f.sqlite.exec(DDL);
  const once = numbers(f), schema = () => f.sqlite.prepare('SELECT name, sql FROM sqlite_master ORDER BY name').all().map((row) => ({ ...row })), before = schema();
  assert.deepEqual(once.map((row) => row[0]), [1, 2]);
  assert.deepEqual(once.map((row) => row[1]).toSorted((x, y) => x.localeCompare(y)), [a.manifest.id, b.manifest.id].toSorted((x, y) => x.localeCompare(y)), 'やめた物も番号を持つ');
  f.sqlite.exec(DDL);
  assert.deepEqual(numbers(f), once);
  assert.deepEqual(schema(), before);
});

const OPEN = parseNoahMarketRules('{"lockOpen":true}');
const title = (f, tool, cause, at, id = `${cause}-${at}`) => f.sqlite.prepare("INSERT INTO noah_akira_titles VALUES (?, 'test', ?, 'buyer', ?, NULL, ?, 'akira', ?)").run(id, tool, cause, at, at);

void test('設定: 既定は閉、日数は候補の 90。日数は 1〜365 の整数だけで、違う形は全部を閉じる', () => {
  assert.deepEqual([parseNoahMarketRules(undefined).lockOpen, parseNoahMarketRules(undefined).lockDays], [false, 90]);
  assert.equal(parseNoahMarketRules('{"lockOpen":true,"lockDays":30}').lockDays, 30);
  for (const value of ['0', '366', '1.5', '"30"', 'true', 'null']) assert.equal(parseNoahMarketRules(`{"lockOpen":true,"lockDays":${value}}`).invalid, true, value);
  assert.equal(parseNoahMarketRules('{"lockOpen":30}').invalid, true);
});

void test('ロック: 売り買いで替わった時だけ、決めた日数。最初の名義・運営の直し・期限の後・閉の時は、かからない', async (t) => {
  const f = database(t);
  let clock = 1000 * DAY;
  const lock = (market = OPEN, titleOpen = true) => noahTitleLock(f.db, { realm: 'test', titleOpen, market, now: () => clock });
  assert.equal(await lock()('a.tool'), null, '名義の表が無い時は、かからない');
  f.sqlite.exec(TITLES);
  title(f, 'a.tool', 'first', clock - 5 * DAY);
  assert.equal(await lock()('a.tool'), null);
  title(f, 'a.tool', 'trade', clock);
  assert.equal(await lock()('a.tool'), clock + 90 * DAY);
  assert.equal(await lock()('a.toolbox'), null);
  assert.equal(await lock(parseNoahMarketRules(undefined))('a.tool'), null);
  assert.equal(await lock(OPEN, false)('a.tool'), null);
  clock += 90 * DAY - 1;
  assert.ok(await lock()('a.tool'));
  clock += 1;
  assert.equal(await lock()('a.tool'), null, '期限の時刻からは、変えられる');
  clock -= 10 * DAY;
  title(f, 'a.tool', 'operator', clock);
  assert.equal(await lock()('a.tool'), null, '運営が名義を直した後は、かからない');
  // 読めない時は「かかっていない」と答えない。
  const broken = { prepare: () => ({ bind: () => ({ first: async () => { throw new Error('D1_ERROR: network'); } }) }) };
  await assert.rejects(noahTitleLock(broken, { realm: 'test', titleOpen: true, market: OPEN, now: () => clock })('a.tool'), /network/u);
  // 環境の値から作る口。どれか 1 つでも閉じていれば、かからない。
  title(f, 'b.tool', 'trade', clock);
  const from = (config) => noahTitleLockFrom(f.db, config, () => clock)('b.tool');
  assert.equal(await from({}), null);
  assert.equal(await from({ NOAH_AKIRA_RULES: '{"titleOpen":true}' }), null);
  assert.equal(await from({ NOAH_AKIRA_RULES: '{"titleOpen":true}', NOAH_MARKET_RULES: '{"lockOpen":true,"lockDays":7}' }), clock + 7 * DAY);
  assert.equal(noahLockDay(Date.UTC(2026, 11, 31, 15)), '2027-01-01');
});

void test('値段: ロックの間は、替わる前の一番新しい値段と同じ時だけ', async (t) => {
  const f = database(t);
  const offer = (key, amount, at, seller = 'seller', mode = 'test') => f.sqlite.prepare(`INSERT INTO sky_commerce_offers (package_key,seller_user_id,mode,manifest_sha256,amount_minor,currency,revision,active,terms_url,refund_policy,updated_at)
    VALUES (?,?,?,?,?,'jpy',1,0,'https://a.example','返金の決まり',?)`).run(key, seller, mode, 'a'.repeat(64), amount, at);
  const same = (amountMinor, toolId = 'a.tool', mode = 'test', ownerId = 'buyer') => noahLockedPriceSame(f.db, { toolId, ownerId, mode, amountMinor, currency: 'jpy' });
  assert.equal(await same(500), false, '無料だった物に、値段は付けられない');
  offer('a.tool@1.0.0', 300, 1); offer('a.tool@1.1.0', 500, 2); offer('a.toolbox@1.0.0', 900, 9);
  assert.deepEqual([await same(500), await same(501), await same(300), await same(900), await same(500, 'a.tool', 'live')], [true, false, false, false, false]);
  // 買った人が、止めた行に別の値段を書いておいても、その値段では売り始められない。
  offer('a.tool@1.2.0', 800, 5, 'buyer');
  assert.deepEqual([await same(800), await same(500)], [false, true]);
});

void test('公開: ロックの間は、公開をやめられない。直しの新しい版は出せる。期限の後は、やめられる', async (t) => {
  const f = database(t);
  const p = await saved(f, 'locked-tool');
  let until = Date.UTC(2027, 2, 1);
  const api = createNoahPublisherApi({ db: f.db, authenticate: async () => 'seller', titleLock: async (id) => (id === p.manifest.id ? until : null) });
  const scope = await ownerScopeFor('seller');
  const send = async (row, action) => {
    const response = await api.transition(new Request('https://noah.example/api/noah/publisher', { method: 'PATCH', headers: { origin: 'https://noah.example', 'content-type': 'application/json', 'x-rock-owner-scope': scope },
      body: JSON.stringify({ action, packageKey: row.packageKey, manifestSha256: row.manifestSha256, status: row.status }) }));
    return { status: response.status, body: await response.json() };
  };
  const refused = await send(p, 'withdraw');
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /2027-03-01 まで公開をやめられません/u);
  assert.equal((await f.store.getOwner('seller', p.packageKey)).status, 'published_declared');
  // 直しの版: 保存と提出はできる。まだ公開していない版は、取り下げられる。
  const draft = structuredClone(p.manifest); draft.version = '1.0.1';
  const fix = await f.store.create('seller', draft);
  assert.equal((await send(fix, 'submit')).body.package.status, 'published_declared');
  draft.version = '1.0.2';
  assert.equal((await send(await f.store.create('seller', draft), 'withdraw')).body.package.status, 'revoked');
  until = null;
  assert.equal((await send(p, 'withdraw')).body.package.status, 'revoked');
});

void test('箱: 通し番号とロックの終わりの日を、だれが見ても返す。設定が閉の時は、日を返さない', async (t) => {
  const facts = { name: '見本', topic: 'work', inside: true, onShelf: true, genomeVerified: true, maker: 'm', companyRun: false, genome: null };
  const world = (market) => {
    const f = akiraFixture(t, { rules: '{"titleOpen":true}', market, agentFacts: { agent: async () => facts } });
    f.sql.exec('CREATE TABLE sky_tool_packages (package_key TEXT, tool_id TEXT, status TEXT, updated_at INTEGER); CREATE TABLE sky_tool_package_reviews (package_key TEXT, decision TEXT, reviewed_at INTEGER);');
    f.sql.exec(DDL);
    f.sql.exec("INSERT INTO noah_agent_serials VALUES (12, 'noah.sold', 1)");
    f.sql.prepare("INSERT INTO noah_akira_titles (id, realm, agent_ref, owner_id, cause, trade_id, effective_at, recorded_by, created_at) VALUES ('t', 'test', 'noah.sold', 'buyer', 'trade', 'trade-1', ?, 'akira', 1)").run(f.deps.now());
    return { f, ask: async (who) => (await f.call(who, 'GET', '?marketBox=noah.sold')).body };
  };
  const on = world('{"marketOpen":true,"lockOpen":true}');
  const day = noahLockDay(on.f.deps.now() + 90 * DAY);
  for (const who of [null, 'buyer', 'visitor']) {
    const body = await on.ask(who);
    assert.deepEqual([body.serial, body.lockedUntil], [12, day], String(who));
  }
  const off = await world('{"marketOpen":true}').ask(null);
  assert.deepEqual([off.serial, 'lockedUntil' in off], [12, false]);
});

void test('画面: 番号と、ロックの終わりの日が出る。どちらも無い時は、今までどおり何も出ない', async () => {
  const modules = { '@/lib/owner-intent': ownerIntent, 'next/link': { default: (props) => props.children }, './noah-akira-title': { default: () => null } };
  const show = async (body) => {
    const page = screen({ modules, fetch: async () => ({ body }) }).mount('components/noah-title-market.tsx#NoahTitleBox', { agentRef: 'noah.sold', lazy: false });
    await page.flush();
    return page.text();
  };
  const text = await show({ agentRef: 'noah.sold', state: 'none', serial: 12, lockedUntil: '2027-03-29' });
  assert.match(text, /No\. ?12/u);
  assert.match(text, /2027-03-29 まで、値段の変更と公開の取りやめはできません/u);
  assert.equal(await show({ agentRef: 'noah.sold', state: 'none' }), '');
});
