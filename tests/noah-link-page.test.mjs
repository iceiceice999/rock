// リンクのページ（/u/<名前>。task 233・docs/services/noah-link-page.md）の試験。
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import * as linkPage from '../lib/noah-link-page.ts';
import {
  NOAH_LINK_HANDLE_RESERVED, NOAH_LINK_HANDLE_HOLD_MS, isLikelyBot, noahLinkPageItems, noahLinkPageSettings,
  noahLinkService, noahLinkVia, noahLinkViaValue, parseNoahLinkHandle,
} from '../lib/noah-link-page.ts';
import { noahLinkPageCountable, noahLinkPageMetadata, noahLinkPageView, noahLinkStatsSummary } from '../lib/noah-link-page-view.ts';
import { createNoahLinkPageHitApi, NOAH_LINK_HITS_PER_MINUTE, readNoahLinkStatsRows, withinMinuteLimit } from '../lib/noah-link-page-stats.ts';
import { createNoahProfileSharing } from '../lib/noah-profile-sharing.ts';
import { createNoahProfileSharingApi } from '../lib/noah-profile-sharing-api.ts';
import { sha256Hex } from '../lib/noah-connect-requirements.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { NOAH_LINK_PAGE_MESSAGES } from '../lib/noah-i18n-link-page.ts';
import { noahManagementHref, noahOwnerManagementView } from '../lib/noah-management-routes.ts';
import { createNoahLinkMarketApi, NOAH_LINK_MARKET_WEEKS, noahLinkWeekStart, readNoahLinkMarket, recordNoahLinkPageMade } from '../lib/noah-link-market.ts';
import { noahLinkAgents, NOAH_LINK_CANDIDATE_LIMIT, readNoahLinkOffers } from '../lib/noah-link-agents.ts';
import { noahLinkPasteMerge, readNoahLinkPaste } from '../lib/noah-link-paste.ts';
import { screen } from './fixtures/noah/screen.mjs';

const DAY = 24 * 60 * 60 * 1000;
/** 管理の「公開プロフィール」。リンクのページの編集は、ここにある（components/noah-profile.tsx の id）。 */
const MAKE_PAGE_HREF = '/noah/manage/cloud?view=profile#profile-sharing-title';

/** 偽の R2（今の共有の試験 tests/noah-profile-sharing.test.mjs と同じ型。条件つきの保存を、その場で 1 つずつ決める）。 */
function bucketFixture() {
  const records = new Map();
  return {
    records,
    get: async key => records.get(key) ?? null,
    put: async (key, value, { onlyIf } = {}) => {
      const previous = records.get(key);
      if ((onlyIf?.etagDoesNotMatch && previous) || (onlyIf?.etagMatches && previous?.etag !== onlyIf.etagMatches)) return null;
      const object = { etag: crypto.randomUUID(), text: async () => value, json: async () => JSON.parse(value) };
      records.set(key, object);
      return object;
    },
    delete: async key => records.delete(key),
  };
}

/** 手元の SQLite を、D1 と同じ呼び方（prepare → bind → first・run・all）で使う。 */
function d1(sqlite) {
  return {
    prepare(sql) {
      const make = (args = []) => ({
        bind: (...values) => make(values),
        first: async () => sqlite.prepare(sql).get(...args) ?? null,
        run: async () => sqlite.prepare(sql).run(...args),
        all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
      });
      return make();
    },
  };
}

function statsDatabase({ table = true } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`CREATE TABLE sky_remote_ai_rate_limits (user_id text NOT NULL, route text NOT NULL, window_started_at integer NOT NULL, request_count integer NOT NULL);
    CREATE UNIQUE INDEX idx_remote_ai_rate_limits_user_route ON sky_remote_ai_rate_limits (user_id, route);`);
  if (table) for (const statement of readFileSync(new URL('../drizzle/0075_noah_link_page_stats.sql', import.meta.url), 'utf8').split('--> statement-breakpoint'))
    if (statement.trim()) sqlite.exec(statement);
  return sqlite;
}

const agentPackage = (id, extra = {}) => ({
  packageKey: `${id}@1`, manifestSha256: 'a'.repeat(64), installable: true, publishedAt: 10,
  manifest: { id, name: `Agent ${id}`, summary: `説明 ${id}`, fund: { tags: ['Agent'] } }, ...extra,
});

// ---- 名前 ----

void test('名前は小文字にそろえ、短い・長い・数字で始まる・使えない字・使えない名前を、それぞれの理由で断る', () => {
  assert.equal(parseNoahLinkHandle('  NoElle_99 '), 'noelle_99');
  assert.deepEqual(parseNoahLinkHandle('ab'), { error: 'short' });
  assert.deepEqual(parseNoahLinkHandle('a'.repeat(31)), { error: 'long' });
  assert.equal(parseNoahLinkHandle('a'.repeat(30)), 'a'.repeat(30));
  assert.deepEqual(parseNoahLinkHandle('9noelle'), { error: 'first' });
  assert.deepEqual(parseNoahLinkHandle('_noelle'), { error: 'first' });
  assert.deepEqual(parseNoahLinkHandle('noe-lle'), { error: 'chars' });
  assert.deepEqual(parseNoahLinkHandle('noëlle'), { error: 'chars' });
  assert.deepEqual(parseNoahLinkHandle('Admin'), { error: 'reserved' });
  assert.deepEqual(parseNoahLinkHandle(42), { error: 'chars' });
  for (const name of ['noah', 'eve', 'avoado', 'avokado', 'admin', 'official', 'support', 'help', 'api', 'www', 'login', 'settings', 'terms', 'privacy'])
    assert.deepEqual(parseNoahLinkHandle(name), { error: 'reserved' }, name);
});

void test('app/ の直下のフォルダーの名前は、名前の形に合う物が全部「使えない名前」に入っている', () => {
  const folders = readdirSync(new URL('../app/', import.meta.url), { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
  const shaped = folders.map(name => name.replaceAll('-', '_')).filter(name => /^[a-z][a-z0-9_]{2,29}$/.test(name));
  assert.ok(shaped.length >= 20, `${shaped.length} 個`);
  for (const name of shaped) assert.ok(NOAH_LINK_HANDLE_RESERVED.has(name), name);
});

// ---- 名前を取る（偽の R2） ----

void test('2 人が同じ名前を同時に取ろうとすると、1 人だけが取れる。同じ名前の持ち主が 2 人になる数は 0', async () => {
  const bucket = bucketFixture();
  const sharing = createNoahProfileSharing(bucket);
  const owners = Array.from({ length: 6 }, (_, index) => `owner-${index}`);
  for (const owner of owners) await sharing.update(owner, 0, { displayName: owner });
  const attempts = await Promise.allSettled(owners.map(owner => sharing.claimHandle(owner, 1, 'noelle')));
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
  assert.ok(attempts.filter(result => result.status === 'rejected').every(result => result.reason.status === 409));
  const holders = [];
  for (const owner of owners) if ((await sharing.status(owner)).handle === 'noelle') holders.push(owner);
  assert.equal(holders.length, 1);
  assert.equal((await sharing.readPublicByHandle('NOELLE')).owner, holders[0]);
  // 使えない名前は、口を通さずに呼んでも取れない。
  await assert.rejects(sharing.claimHandle(owners[1], 1, 'admin'), { status: 400 });
});

void test('名前を変えた後、前の名前は 30 日の間だれも取れず（元の持ち主も）、住所は null。31 日目に取れる', async () => {
  let now = Date.UTC(2026, 11, 11);
  const sharing = createNoahProfileSharing(bucketFixture(), () => now);
  await sharing.update('owner-a', 0, { displayName: 'A' });
  await sharing.update('owner-b', 0, { displayName: 'B' });
  await sharing.claimHandle('owner-a', 1, 'noelle');
  assert.equal((await sharing.readPublicByHandle('noelle')).owner, 'owner-a');
  await sharing.claimHandle('owner-a', 2, 'noelle_new');
  assert.equal(await sharing.readPublicByHandle('noelle'), null);
  assert.equal((await sharing.readPublicByHandle('noelle_new')).owner, 'owner-a');
  now += 29 * DAY;
  assert.equal(await sharing.handleTaken('owner-b', 'noelle'), 'taken');
  await assert.rejects(sharing.claimHandle('owner-b', 1, 'noelle'), { status: 409 });
  await assert.rejects(sharing.claimHandle('owner-a', 3, 'noelle'), { status: 409 });
  now += 2 * DAY;
  assert.equal(await sharing.handleTaken('owner-b', 'noelle'), null);
  await sharing.claimHandle('owner-b', 1, 'noelle');
  assert.equal((await sharing.readPublicByHandle('noelle')).owner, 'owner-b');
  assert.equal(NOAH_LINK_HANDLE_HOLD_MS, 30 * DAY);
});

void test('名前を変える途中で落ち、前の名前の記録が releasedAt: null のまま残っても、前の住所は開かない', async () => {
  const bucket = bucketFixture();
  const sharing = createNoahProfileSharing(bucket);
  await sharing.update('owner-a', 0, { displayName: 'A' });
  await sharing.claimHandle('owner-a', 1, 'noelle');
  const oldKey = 'noah-private/profile-handle/v1/noelle';
  const leftover = await bucket.records.get(oldKey).text();
  await sharing.claimHandle('owner-a', 2, 'noelle_new');
  // 最後の書き込み（前の名前へ releasedAt を入れる）が無かった時と同じ状態に戻す。
  await bucket.put(oldKey, leftover);
  assert.equal(JSON.parse(leftover).releasedAt, null);
  assert.equal(await sharing.readPublicByHandle('noelle'), null);
  assert.equal((await sharing.readPublicByHandle('noelle_new')).owner, 'owner-a');
});

void test('共有を止めると名前の住所は null（ページを消した後に開けた数 0）。もう一度始めると同じ名前で開ける', async () => {
  const sharing = createNoahProfileSharing(bucketFixture());
  await sharing.update('owner-a', 0, { displayName: 'A' });
  await sharing.claimHandle('owner-a', 1, 'noelle');
  await sharing.updatePage('owner-a', 2, { bio: 'ひとこと', order: 'links-first', pinned: [], indexable: true });
  await sharing.update('owner-a', 3, null);
  assert.equal(await sharing.readPublicByHandle('noelle'), null);
  // 止めている間も、名前は持ち主の物（ほかの人は取れない）。
  await sharing.update('owner-b', 0, { displayName: 'B' });
  await assert.rejects(sharing.claimHandle('owner-b', 1, 'noelle'), { status: 409 });
  await sharing.update('owner-a', 4, { displayName: 'A' });
  const reopened = await sharing.readPublicByHandle('noelle');
  assert.equal(reopened.owner, 'owner-a');
  assert.deepEqual(reopened.page, { bio: 'ひとこと', order: 'links-first', pinned: [], indexable: true });
  // 今の UUID の住所も、そのまま開ける。
  const { href } = await sharing.status('owner-a');
  assert.equal((await sharing.readPublic(href.split('/').at(-1))).owner, 'owner-a');
});

void test('共有を始めていない人は、名前もページの設定も保存できない', async () => {
  const sharing = createNoahProfileSharing(bucketFixture());
  await assert.rejects(sharing.claimHandle('owner-a', 0, 'noelle'), { status: 409 });
  await assert.rejects(sharing.updatePage('owner-a', 0, { bio: '', order: 'agents-first', pinned: [], indexable: false }), { status: 409 });
  assert.deepEqual(await sharing.status('owner-a'), { revision: 0, href: null });
});

// ---- 設定 ----

void test('設定: ひとことは 80 字まで・制御文字なし。足した Agent は 12 個まで・重複なし。形が違えば null', () => {
  const base = { bio: '', order: 'agents-first', pinned: [], indexable: false };
  assert.deepEqual(noahLinkPageSettings({ ...base, bio: ' あ'.repeat(40) }), { ...base, bio: 'あ' + ' あ'.repeat(39) });
  assert.equal(noahLinkPageSettings({ ...base, bio: 'あ'.repeat(81) }), null);
  assert.ok(noahLinkPageSettings({ ...base, bio: '😀'.repeat(80) }));
  assert.equal(noahLinkPageSettings({ ...base, bio: '一行目\n二行目' }), null);
  assert.equal(noahLinkPageSettings({ ...base, bio: 'a\u0000b' }), null);
  assert.equal(noahLinkPageSettings({ ...base, bio: '‮abc' }), null);
  assert.ok(noahLinkPageSettings({ ...base, pinned: Array.from({ length: 12 }, (_, n) => `p${n}@1`) }));
  assert.equal(noahLinkPageSettings({ ...base, pinned: Array.from({ length: 13 }, (_, n) => `p${n}@1`) }), null);
  assert.equal(noahLinkPageSettings({ ...base, pinned: ['p@1', 'p@1'] }), null);
  assert.equal(noahLinkPageSettings({ ...base, order: 'random' }), null);
  assert.equal(noahLinkPageSettings({ ...base, indexable: 'yes' }), null);
  assert.equal(noahLinkPageSettings({ ...base, email: 'x@example.test' }), null);
  assert.equal(noahLinkPageSettings(null), null);
});

// ---- 一覧 ----

void test('一覧: 自分の物が先、足した物が後。同じ id は 1 回。掲載が止まった物は出ない。Agent は 12 個で切る', () => {
  const own = [agentPackage('own-1'), agentPackage('own-2'), agentPackage('own-stopped', { publishedAt: null }), agentPackage('own-private', { installable: false })];
  const pinnedPackages = [agentPackage('other-1'), agentPackage('own-1', { packageKey: 'own-1@2' }), agentPackage('other-stopped', { publishedAt: null })];
  const view = noahLinkPageView({
    card: { displayName: 'のえる' }, handle: 'noelle',
    page: { bio: '', order: 'agents-first', pinned: ['other-stopped@1', 'own-1@2', 'other-1@1'], indexable: false },
    ownPackages: own, pinnedPackages, links: [],
  });
  assert.deepEqual(view.agents.map(agent => agent.id), ['own-1', 'own-2', 'other-1']);
  assert.ok(view.agents.every(agent => !('published' in agent)));

  const many = Array.from({ length: 10 }, (_, n) => agentPackage(`own-${n}`));
  const others = Array.from({ length: 5 }, (_, n) => agentPackage(`other-${n}`));
  const full = noahLinkPageView({ card: { displayName: 'A' }, handle: 'noelle', page: { bio: '', order: 'agents-first', pinned: others.map(item => item.packageKey), indexable: false }, ownPackages: many, pinnedPackages: others, links: [] });
  assert.equal(full.agents.length, 12);
  assert.deepEqual(full.agents.slice(-2).map(agent => agent.id), ['other-0', 'other-1']);

  const links = [{ label: 'A', url: 'https://a.example/' }, { label: 'B', url: 'https://b.example/' }];
  const items = noahLinkPageItems({ own: full.agents.slice(0, 2), pinned: [], links, order: 'links-first' });
  assert.deepEqual(items.map(item => item.key), ['link:0', 'link:1', 'agent:own-0', 'agent:own-1']);
});

void test('リンクは今の決まり（http・https だけ、12 個まで）を通った物だけが出る。http・https 以外が出た数 0', () => {
  const card = { displayName: 'A' };
  const bad = noahLinkPageView({ card, handle: 'noelle', page: null, ownPackages: [], pinnedPackages: [], links: [{ label: 'x', url: 'javascript:alert(1)' }] });
  assert.deepEqual(bad.links, []);
  const good = noahLinkPageView({ card, handle: 'noelle', page: null, ownPackages: [], pinnedPackages: [], links: [{ label: 'Shop', url: 'https://shop.example/' }] });
  assert.deepEqual(good.links, [{ label: 'Shop', url: 'https://shop.example/' }]);
  const tooMany = Array.from({ length: 13 }, (_, n) => ({ label: `L${n}`, url: `https://example.com/${n}` }));
  assert.deepEqual(noahLinkPageView({ card, handle: 'noelle', page: null, ownPackages: [], pinnedPackages: [], links: tooMany }).links, []);
  assert.equal(good.order, 'agents-first');
  assert.equal(good.indexable, false);
});

// ---- リンクの行き先の会社 ----

void test('noahLinkService: 8 つの会社と other。www.・m. を取って比べ、似た名前の別のホストは other', () => {
  const cases = {
    'https://instagram.com/a': 'instagram', 'https://www.instagram.com/a': 'instagram', 'https://m.instagram.com/a': 'instagram',
    'https://x.com/a': 'x', 'https://twitter.com/a': 'x', 'https://mobile.twitter.com/a': 'x',
    'https://www.youtube.com/@a': 'youtube', 'https://youtu.be/abc': 'youtube', 'https://m.youtube.com/watch?v=1': 'youtube',
    'https://www.tiktok.com/@a': 'tiktok', 'https://vt.tiktok.com/x': 'tiktok',
    'https://www.threads.net/@a': 'threads', 'https://threads.com/@a': 'threads',
    'https://line.me/R/ti/p/x': 'line', 'https://lin.ee/abc': 'line',
    'https://note.com/a': 'note',
    'https://a.base.shop/': 'shop', 'https://a.thebase.in/': 'shop', 'https://a.stores.jp/': 'shop', 'https://a.booth.pm/': 'shop', 'https://a.myshopify.com/': 'shop',
    'https://instagram.com.example.org/': 'other', 'https://notinstagram.com/': 'other', 'https://x.company.example/': 'other',
    'https://example.com/': 'other', 'not a url': 'other', 'ftp://instagram.com/': 'other',
  };
  for (const [url, expected] of Object.entries(cases)) assert.equal(noahLinkService(url), expected, url);
});

// ---- via ----

void test('noahLinkVia: Noah の中の住所だけに付き、もうある via は置き換わる。外の住所・//evil.example は変わらない', () => {
  assert.equal(noahLinkVia('/noah?package=agent%402', 'noelle'), '/noah?package=agent%402&via=u_noelle');
  assert.equal(noahLinkVia('/noah?package=a&via=trial-1#detail', 'noelle'), '/noah?package=a&via=u_noelle#detail');
  assert.equal(noahLinkVia('/noah/tools/x', 'noelle'), '/noah/tools/x?via=u_noelle');
  for (const href of ['https://example.com/a', '//evil.example/a', '/\\evil.example', 'javascript:alert(1)', 'mailto:a@example.com'])
    assert.equal(noahLinkVia(href, 'noelle'), href);
  // /noah の ?via= は試行の札（components/noah-trial-entry.tsx の形）にも使われている。名前から作る値は、札の形に決して合わない。
  const trialShape = /^[a-z0-9][a-z0-9-]{0,39}$/u;
  for (const handle of ['noelle', 'abc', 'trial1', 'a'.repeat(30)]) assert.doesNotMatch(noahLinkViaValue(handle), trialShape);
});

void test('isLikelyBot: 機械の印を含む・空なら true（大文字と小文字を区別しない）', () => {
  for (const agent of ['', '   ', null, undefined, 'Googlebot/2.1', 'facebookexternalhit/1.1', 'Slackbot-LinkExpanding', 'Twitterbot/1.0', 'Mozilla/5.0 (compatible; bingbot/2.0)', 'line-poker/1.0', 'SomeCrawler', 'Spider-Man', 'WhatsApp link PREVIEW'])
    assert.equal(isLikelyBot(agent), true, String(agent));
  assert.equal(isLikelyBot('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Instagram 300.0'), false);
});

// ---- 数える口 ----

function hitFixture({ table = true } = {}) {
  const sqlite = statsDatabase({ table });
  const db = d1(sqlite);
  const countable = new Set(['view', 'agent:own-1', 'link:0']);
  let now = Date.UTC(2026, 11, 11, 3);
  const api = createNoahLinkPageHitApi({ db: () => db, readPage: async handle => handle === 'noelle' ? { ownerHash: 'f'.repeat(64), countable } : null, now: () => now });
  const hit = (body, headers = {}) => api(new Request('https://avoado.si/api/noah/link-page/hit', {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'User-Agent': 'Mozilla/5.0 (iPhone) Instagram', 'Content-Type': 'text/plain', 'X-Forwarded-For': '203.0.113.9', Cookie: 'session=secret', Referer: 'https://instagram.com/', ...headers },
  }));
  const rows = () => sqlite.prepare('SELECT * FROM noah_link_page_stats ORDER BY item').all().map(row => ({ ...row }));
  return { sqlite, db, hit, rows, setNow: value => { now = value; } };
}

void test('数える口: 機械の User-Agent・頁に無い物・ほかのサイトからは増えない。返すのはいつも 204 だけ', async () => {
  const { hit, rows } = hitFixture();
  for (const response of await Promise.all([
    hit({ handle: 'noelle', item: 'view' }),
    hit({ handle: 'Noelle', item: 'view' }),
    hit({ handle: 'noelle', item: 'agent:own-1' }),
    hit({ handle: 'noelle', item: 'view' }, { 'User-Agent': 'facebookexternalhit/1.1' }),
    hit({ handle: 'noelle', item: 'view' }, { 'User-Agent': '' }),
    hit({ handle: 'noelle', item: 'agent:not-on-page' }),
    hit({ handle: 'noelle', item: 'link:11' }),
    hit({ handle: 'noelle', item: 'drop table' }),
    hit({ handle: 'someone', item: 'view' }),
    hit({ handle: 'noelle', item: 'view' }, { 'Sec-Fetch-Site': 'cross-site' }),
    hit('not json'),
    hit({ handle: 'noelle', item: 'view', extra: 'x'.repeat(600) }),
  ])) {
    assert.equal(response.status, 204);
    assert.equal(await response.text(), '');
  }
  assert.deepEqual(rows().map(({ item, count }) => [item, count]), [['agent:own-1', 1], ['view', 2]]);
});

void test('数える口: 保存した行には owner_hash・day・item・count 以外の欄が無い（IP・Cookie・User-Agent・Referer を残さない）。日は日本時間', async () => {
  const { hit, rows, sqlite, setNow } = hitFixture();
  setNow(Date.UTC(2026, 11, 10, 15, 30));
  await hit({ handle: 'noelle', item: 'link:0' });
  const [row] = rows();
  assert.deepEqual(Object.keys(row).sort(), ['count', 'day', 'item', 'owner_hash']);
  assert.equal(row.day, '2026-12-11');
  const everything = JSON.stringify(sqlite.prepare('SELECT * FROM noah_link_page_stats').all()) + JSON.stringify(sqlite.prepare('SELECT * FROM sky_remote_ai_rate_limits').all());
  for (const secret of ['203.0.113.9', 'session=secret', 'Instagram', 'instagram.com', 'Mozilla']) assert.ok(!everything.includes(secret), secret);
  const columns = sqlite.prepare('PRAGMA table_info(noah_link_page_stats)').all().map(column => String(column.name)).sort((a, b) => a.localeCompare(b));
  assert.deepEqual(columns, ['count', 'day', 'item', 'owner_hash']);
});

void test('数える口: 表がまだ無い時は 204 で、例外を外に出さない。数を読む所は null（画面は「準備中」）', async () => {
  const { hit, db } = hitFixture({ table: false });
  const response = await hit({ handle: 'noelle', item: 'view' });
  assert.equal(response.status, 204);
  assert.equal(await readNoahLinkStatsRows(db, 'f'.repeat(64)), null);
  // 読み込みで表以外の誤りが起きても、口は 204 のまま。
  const broken = createNoahLinkPageHitApi({ db: () => { throw new Error('D1 unavailable'); }, readPage: async () => ({ ownerHash: 'f'.repeat(64), countable: new Set(['view']) }) });
  assert.equal((await broken(new Request('https://avoado.si/x', { method: 'POST', body: '{"handle":"noelle","item":"view"}', headers: { 'User-Agent': 'Mozilla/5.0' } }))).status, 204);
});

void test('数える口: 1 つの住所につき、1 分に 600 回を超えた分は数えない。次の 1 分はまた数える', async () => {
  const { hit, rows, setNow } = hitFixture();
  const start = Date.UTC(2026, 11, 11, 3, 0, 0);
  setNow(start);
  for (let n = 0; n < NOAH_LINK_HITS_PER_MINUTE + 25; n++) await hit({ handle: 'noelle', item: 'view' });
  assert.equal(rows()[0].count, NOAH_LINK_HITS_PER_MINUTE);
  setNow(start + 60_000);
  await hit({ handle: 'noelle', item: 'view' });
  assert.equal(rows()[0].count, NOAH_LINK_HITS_PER_MINUTE + 1);
});

void test('回数の制限の表が無い・読めない時は、制限で止めない（頁と名前の確かめを止めない）', async () => {
  assert.equal(await withinMinuteLimit(d1(new DatabaseSync(':memory:')), 'owner', 'noah-link:handle', 1), true);
});

void test('数のまとめ: 今日・7 日・30 日（日本時間）。今の頁に無い物は出さない', () => {
  const view = { agents: [{ id: 'own-1', name: 'Agent 1', summary: '', href: '/noah' }], links: [{ label: 'Shop', url: 'https://shop.example/' }], order: 'agents-first' };
  const now = Date.UTC(2026, 11, 11, 3);
  const rows = [
    { day: '2026-12-11', item: 'view', count: 3 }, { day: '2026-12-11', item: 'agent:own-1', count: 2 },
    { day: '2026-12-05', item: 'view', count: 5 }, { day: '2026-12-04', item: 'view', count: 7 },
    { day: '2026-11-12', item: 'link:0', count: 4 }, { day: '2026-11-11', item: 'link:0', count: 100 },
    { day: '2026-12-11', item: 'agent:gone', count: 9 },
  ];
  const stats = noahLinkStatsSummary(rows, view, now);
  assert.deepEqual([stats.today.views, stats.week.views, stats.month.views], [3, 8, 15]);
  assert.deepEqual(stats.month.items, [{ key: 'agent:own-1', label: 'Agent 1', count: 2 }, { key: 'link:0', label: 'Shop', count: 4 }]);
  assert.deepEqual([...noahLinkPageCountable(view)].sort(), ['agent:own-1', 'link:0', 'view']);
});

// ---- 口（名前の空き・名前・設定・載せる） ----

async function apiFixture({ published = ['other-1@1'], allow = () => true, pageMade } = {}) {
  const sharing = createNoahProfileSharing(bucketFixture());
  const origin = 'https://avoado.si';
  const owner = 'owner-a';
  const ownerScope = await ownerScopeFor(owner);
  let checks = 0;
  const api = createNoahProfileSharingApi({
    authenticate: async () => owner, sharing, pageMade,
    loadProfile: async () => ({ revision: 1, fields: { displayName: 'のえる', email: 'private@example.test', name: '本名の見本' }, avatar: 'data:image/jpeg;base64,AAAA' }),
    allowHandleCheck: async () => { checks++; return allow(checks); },
    findPublishedAgent: async key => published.includes(key) ? { packageKey: key, name: `名前 ${key}` } : null,
  });
  const get = query => api(new Request(`${origin}/api/noah/profile/share${query}`));
  const post = async body => api(new Request(`${origin}/api/noah/profile/share`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope }, body: JSON.stringify(body),
  }));
  return { sharing, get, post, owner };
}

void test('口: 名前の空きは 1 人 1 分に 30 回まで（数えられない時は 429）。理由を返す', async () => {
  const { get, post } = await apiFixture({ allow: count => count <= 30 });
  assert.deepEqual(await (await get('?handle=ab')).json().then(({ available, reason }) => ({ available, reason })), { available: false, reason: 'short' });
  assert.equal((await (await get('?handle=admin')).json()).reason, 'reserved');
  assert.equal((await (await get('?handle=Noelle')).json()).available, true);
  await post({ action: 'publish', revision: 0, profileRevision: 1 });
  await post({ action: 'handle', revision: 1, handle: 'noelle' });
  assert.equal((await (await get('?handle=noelle')).json()).available, true, '自分の今の名前は「使える」');
  for (let n = 0; n < 26; n++) await get('?handle=someone');
  assert.equal((await get('?handle=someone')).status, 429);
});

void test('口: 名前・設定・載せる。載せられるのは掲載中の Agent だけで 12 個まで。設定の保存は足した Agent を残す', async () => {
  const published = Array.from({ length: 13 }, (_, n) => `other-${n}@1`);
  const { post, get } = await apiFixture({ published });
  assert.equal((await post({ action: 'handle', revision: 0, handle: 'noelle' })).status, 409, '共有の前は名前を取れない');
  let status = await (await post({ action: 'publish', revision: 0, profileRevision: 1 })).json();
  status = await (await post({ action: 'handle', revision: status.revision, handle: 'Noelle' })).json();
  assert.equal(status.handle, 'noelle');
  assert.equal((await post({ action: 'handle', revision: status.revision, handle: 'admin' })).status, 400);
  assert.equal((await post({ action: 'pin', revision: status.revision, packageKey: 'stopped@1', included: true })).status, 409);
  for (const key of published.slice(0, 12)) status = await (await post({ action: 'pin', revision: status.revision, packageKey: key, included: true })).json();
  assert.equal(status.page.pinned.length, 12);
  assert.equal(status.pinnedAgents.length, 12);
  const over = await post({ action: 'pin', revision: status.revision, packageKey: published[12], included: true });
  assert.equal(over.status, 409);
  assert.equal((await over.json()).error, '載せられるAgentは12個までです。');
  status = await (await post({ action: 'page', revision: status.revision, page: { bio: 'こんにちは', order: 'links-first', indexable: true } })).json();
  assert.deepEqual({ ...status.page, pinned: status.page.pinned.length }, { bio: 'こんにちは', order: 'links-first', pinned: 12, indexable: true });
  assert.equal((await post({ action: 'page', revision: status.revision, page: { bio: 'あ'.repeat(81) } })).status, 400);
  assert.equal((await post({ action: 'page', revision: status.revision, page: { pinned: [] } })).status, 400, '画面の設定の保存では、足した Agent を変えられない');
  assert.equal((await post({ action: 'page', revision: status.revision - 1, page: { bio: '' } })).status, 409, '古い revision は 409');
  status = await (await post({ action: 'pin', revision: status.revision, packageKey: published[0], included: false })).json();
  assert.equal(status.page.pinned.length, 11);
  const read = await (await get('')).json();
  assert.equal(read.pinnedAgents.length, 11);
  assert.equal(read.handle, 'noelle');
});

// ---- 頁 ----

void test('頁: 非公開の Agent・下書き・メールアドレスが、頁に出た数 0', async () => {
  const { post, sharing } = await apiFixture();
  let status = await (await post({ action: 'publish', revision: 0, profileRevision: 1 })).json();
  status = await (await post({ action: 'handle', revision: status.revision, handle: 'noelle' })).json();
  await post({ action: 'page', revision: status.revision, page: { bio: '見せるひとこと', order: 'agents-first', indexable: false } });
  const shared = await sharing.readPublicByHandle('noelle');
  const ownPackages = [
    agentPackage('public-agent'),
    agentPackage('secret-private', { installable: false, manifest: { id: 'secret-private', name: 'SECRET_PRIVATE_AGENT', summary: 'SECRET_PRIVATE_SUMMARY', fund: { tags: ['Agent'] } } }),
    agentPackage('secret-draft', { publishedAt: null, manifest: { id: 'secret-draft', name: 'SECRET_DRAFT_AGENT', summary: 'SECRET_DRAFT_SUMMARY', fund: { tags: ['Agent'] } } }),
  ];
  const view = noahLinkPageView({ card: shared.card, handle: shared.handle, page: shared.page, ownPackages, pinnedPackages: [], links: [{ label: 'Shop', url: 'https://shop.example/' }] });
  const ui = screen({ modules: { '@/lib/noah-link-page': linkPage, '@/components/noah-art-motion': { NoahPinMotion: () => null } }, fetch: async () => ({ status: 204 }) });
  const page = ui.mount('components/noah-link-page.tsx#NoahLinkPage', view);
  await page.flush();
  const html = JSON.stringify(page.nodes()) + page.text();
  for (const secret of ['SECRET_PRIVATE', 'SECRET_DRAFT', 'private@example.test', '本名の見本']) assert.ok(!html.includes(secret), secret);
  assert.match(page.text(), /のえる/);
  assert.match(page.text(), /見せるひとこと/);
  assert.match(page.text(), /Agent public-agent/);
  const anchors = page.find('a');
  // Agent の行は、今の詳細の頁へ。住所に via（どのページから来たか）が付く。
  assert.deepEqual(anchors.filter(node => node.props['data-link-page-item']?.startsWith('agent:')).map(node => node.props.href), ['/noah?package=public-agent%401&via=u_noelle']);
  const external = anchors.find(node => node.props.href === 'https://shop.example/');
  assert.equal(external.props.rel, 'ugc nofollow noreferrer');
  // 開いた時に 1 回だけ数える（送るのは handle と item だけ）。
  const hits = ui.calls.filter(call => String(call.url).includes('/api/noah/link-page/hit'));
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].body, { handle: 'noelle', item: 'view' });
  assert.equal(hits[0].method, 'POST');
});

void test('頁: indexable が false の時は noindex。題は「<名前> — Noah」、説明はひとこと', () => {
  const closed = noahLinkPageMetadata({ displayName: 'のえる', handle: 'noelle', bio: 'ひとこと', indexable: false });
  assert.deepEqual(closed.robots, { index: false, follow: false });
  assert.equal(closed.title, 'のえる — Noah');
  assert.equal(closed.description, 'ひとこと');
  assert.equal(closed.alternates.canonical, '/u/noelle');
  assert.equal(noahLinkPageMetadata({ displayName: ' ', handle: 'noelle', bio: '', indexable: true }).title, 'noelle — Noah');
  assert.equal(noahLinkPageMetadata({ displayName: 'A', handle: 'noelle', bio: '', indexable: true }).robots.index, true);
  const source = readFileSync(new URL('../app/u/[handle]/page.tsx', import.meta.url), 'utf8');
  assert.match(source, /noahLinkPageMetadata\(page\)/);
  assert.match(source, /notFound\(\)/);
});

void test('頁: Agent が 0 個でリンクも 0 個の時は「まだ何も載っていません」。下の帯は、自分のページを作る所へ', async () => {
  const ui = screen({ modules: { '@/lib/noah-link-page': linkPage, '@/components/noah-art-motion': { NoahPinMotion: () => null } } });
  const page = ui.mount('components/noah-link-page.tsx#NoahLinkPage', { displayName: '', handle: 'empty_page', bio: '', order: 'agents-first', indexable: false, agents: [], links: [] });
  await page.flush();
  assert.match(page.text(), /まだ何も載っていません。/);
  assert.match(page.text(), /empty_page/);
  assert.ok(page.find('a').some(node => node.props.href === MAKE_PAGE_HREF && /Noahで自分のページを作る/.test(page.text(node))));
});

// ---- 詳細の頁の「自分のページに載せる」 ----

void test('詳細の「自分のページに載せる」: 開いただけでは通信しない。サインイン前・共有の前・載せた後の文を出す', async () => {
  const run = async responses => {
    const ui = screen({
      modules: { '@/lib/noah-link-page': linkPage },
      fetch: async () => responses.shift(),
    });
    const view = ui.mount('components/noah-link-page-editor.tsx#NoahLinkPagePin', { packageKey: 'other-1@1', settingsHref: '/noah/manage/cloud?view=profile#profile-sharing-title' });
    await view.flush();
    assert.equal(ui.calls.length, 0, '開いただけでは通信しない');
    await view.click('自分のページに載せる');
    return { text: view.text(), view, ui };
  };
  assert.match((await run([{ status: 401, body: { error: 'x' } }])).text, /サインインしてください/);
  const setup = await run([{ status: 200, body: { revision: 0, href: null, ownerScope: 'owner-v1:x' } }]);
  assert.match(setup.text, /先にプロフィールを共有してください。/);
  assert.ok(setup.view.find('a').some(node => node.props.href.includes('profile-sharing-title')));
  const added = await run([
    { status: 200, body: { revision: 3, href: '/noah/u/x', handle: 'noelle', ownerScope: 'owner-v1:x', page: { bio: '', order: 'agents-first', pinned: [], indexable: false } } },
    { status: 200, body: { revision: 4, href: '/noah/u/x', handle: 'noelle', ownerScope: 'owner-v1:x', page: { bio: '', order: 'agents-first', pinned: ['other-1@1'], indexable: false } } },
  ]);
  assert.match(added.text, /自分のページに載せました。/);
  assert.ok(added.view.find('a').some(node => node.props.href === '/u/noelle'));
  const sent = added.ui.calls.find(call => call.method === 'POST');
  assert.deepEqual(sent.body, { action: 'pin', revision: 3, packageKey: 'other-1@1', included: true });
});

// ---- 6 言語 ----

void test('頁・編集・詳細のボタンの固定の文は、6 言語の辞書にある', () => {
  const literals = new Set();
  for (const file of ['components/noah-link-page.tsx', 'components/noah-link-page-editor.tsx', 'components/noah-link-paste.tsx']) {
    const source = ts.createSourceFile(file, readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    (function visit(node) {
      if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && node.arguments[0]) {
        const argument = node.arguments[0];
        const parts = ts.isConditionalExpression(argument) ? [argument.whenTrue, argument.whenFalse] : [argument];
        for (const part of parts) if (ts.isStringLiteral(part)) literals.add(part.text);
      }
      // 表の値（名前の確かめの結果・期間・順番・保存の後の文）。
      if (ts.isVariableDeclaration(node) && ['CHECK_TEXT', 'PERIODS'].includes(node.name.getText(source)))
        (function collect(inner) { if (ts.isStringLiteral(inner) && /[ぁ-んァ-ン一-龥]/.test(inner.text)) literals.add(inner.text); ts.forEachChild(inner, collect); })(node);
      ts.forEachChild(node, visit);
    })(source);
  }
  for (const text of ['Agentが先', 'リンクが先', '名前を決めました', '保存しました', '外しました', '足しました', 'お店', 'ページに出しました', '保存できませんでした。', 'リンクは12個までです。下書きから外してください。']) literals.add(text);
  assert.ok(literals.size >= 50, `${literals.size} 個`);
  for (const text of literals) {
    assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
    // この作業で足した文は、どの言語でも日本語のまま残らない（「Agent」など前からある語は、言語によって同じ綴り）。
    if (Object.hasOwn(NOAH_LINK_PAGE_MESSAGES, text))
      for (const locale of NOAH_LOCALES.filter(code => code !== 'ja')) assert.notEqual(noahTranslate(locale, text), text, `${locale}: ${text}`);
  }
});

void test('口が返す誤りの文も、6 言語の辞書にある', () => {
  for (const text of ['この名前は使われています。', '使えない名前です。', 'ページの設定を確認してください。', '掲載中のAgentだけを載せられます。', '載せられるAgentは12個までです。', '確かめる回数が多すぎます。少し待ってください。', '先にプロフィールを共有してください。', '共有設定が変わりました。読み直してください。'])
    assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
});

void test('持ち主のハッシュは、共有の記録と数える表で同じ形（SHA-256 の 64 字）', async () => {
  assert.match(await sha256Hex('owner-a'), /^[a-f0-9]{64}$/);
});

// ---- 編集の数「開いた → 押した → 使われた」（W-eve-link-page-3・R-eve-link-page-02） ----

const STATS_VIEW = {
  agents: [{ id: 'own-1', name: 'Agent 1', summary: '', href: '/noah' }, { id: 'own-2', name: 'Agent 2', summary: '', href: '/noah' }],
  links: [{ label: 'Shop', url: 'https://shop.example/' }], order: 'agents-first',
};
const STATS_NOW = Date.UTC(2026, 11, 11, 3);
const STATS_ROWS = [
  { day: '2026-12-11', item: 'view', count: 9 }, { day: '2026-12-11', item: 'agent:own-1', count: 4 }, { day: '2026-12-11', item: 'link:0', count: 3 },
  { day: '2026-12-11', item: 'used:own-1', count: 2 }, { day: '2026-12-05', item: 'used:own-1', count: 5 }, { day: '2026-11-12', item: 'used:own-2', count: 6 },
  { day: '2026-11-11', item: 'used:own-1', count: 100 }, { day: '2026-12-11', item: 'used:gone', count: 70 }, { day: '2026-12-11', item: 'used:link:0', count: 80 },
  { day: '2026-12-11', item: 'used:own-1', count: -1 }, { day: '2026-12-11', item: 'used:own-1', count: 1.5 },
];

void test('数のまとめ: 使われた数は Agent ごとに、今日・7 日・30 日で出る。押した数とは混ざらない。今のページに無い Agent と、外のリンクには無い', () => {
  const stats = noahLinkStatsSummary(STATS_ROWS, STATS_VIEW, STATS_NOW, true);
  assert.deepEqual(stats.today.uses, { 'agent:own-1': 2, 'agent:own-2': 0 });
  assert.deepEqual(stats.week.uses, { 'agent:own-1': 7, 'agent:own-2': 0 });
  assert.deepEqual(stats.month.uses, { 'agent:own-1': 7, 'agent:own-2': 6 });
  assert.equal(stats.today.views, 9);
  assert.deepEqual(stats.today.items.map(({ key, count }) => [key, count]), [['agent:own-1', 4], ['agent:own-2', 0], ['link:0', 3]]);
  assert.doesNotMatch(JSON.stringify(stats), /gone|used:/);
  // ページが読めない時は、Agent ごとの数も空。
  assert.deepEqual(noahLinkStatsSummary(STATS_ROWS, null, STATS_NOW, true).today, { views: 9, items: [], uses: {} });
});

void test('数のまとめ: 表が無い・切り替えが閉じている時、使われた数は null（0 と見せない）。開いた・押したは、そのまま出る', () => {
  for (const stats of [noahLinkStatsSummary(STATS_ROWS, STATS_VIEW, STATS_NOW), noahLinkStatsSummary(STATS_ROWS, STATS_VIEW, STATS_NOW, false)]) {
    assert.deepEqual([stats.today.uses, stats.week.uses, stats.month.uses], [null, null, null]);
    assert.equal(stats.today.views, 9);
    assert.equal(stats.today.items[0].count, 4);
  }
  // 数える設定と表の両方がそろった時だけ、開く。
  const server = readFileSync(new URL('../lib/noah-profile-sharing-server.ts', import.meta.url), 'utf8');
  assert.match(server, /async function linkUsesReady\(\) \{\s*return noahLinkUseOpen\([^;]*NOAH_LINK_USE_STATS\) && await noahLinkUsesReady\(/);
  assert.match(server, /noahLinkStatsSummary\(rows, page, Date\.now\(\), await linkUsesReady\(\)\)/);
  assert.match(server, /readNoahLinkMarket\(database\(\), Date\.now\(\), await linkUsesReady\(\)\)/);
});

void test('数のまとめ: 返す形に、日ごと・時刻・来た人の欄が無い（行に余分な欄があっても出ない）', () => {
  const rows = STATS_ROWS.map(row => ({ ...row, user: 'visitor-secret', at: 1234567890123, owner_hash: 'f'.repeat(64) }));
  const stats = noahLinkStatsSummary(rows, STATS_VIEW, STATS_NOW, true);
  assert.deepEqual(Object.keys(stats).sort(), ['month', 'today', 'week']);
  for (const period of Object.values(stats)) {
    assert.deepEqual(Object.keys(period).sort(), ['items', 'uses', 'views']);
    for (const item of period.items) assert.deepEqual(Object.keys(item).sort(), ['count', 'key', 'label']);
    assert.ok(Object.values(period.uses).every(Number.isSafeInteger));
  }
  assert.doesNotMatch(JSON.stringify(stats), /visitor-secret|1234567890123|f{64}|\d{4}-\d{2}-\d{2}/);
});

const NO_AGENTS = { own: [], drafts: [], others: [] };

async function editorScreen({ usesReady = true, locale, agents = NO_AGENTS, props = {}, post, storage } = {}) {
  const ownerScope = 'owner-v1:x';
  const ui = screen({
    locale, storage, modules: { '@/lib/noah-link-page': linkPage },
    fetch: async request => request.method === 'POST' ? post(request) : request.url.includes('agents=1') ? { status: 200, body: { ownerScope, agents } } : ({ status: 200, body: { ownerScope, stats: noahLinkStatsSummary(STATS_ROWS, STATS_VIEW, STATS_NOW, usesReady) } }),
  });
  const view = ui.mount('components/noah-link-page-editor.tsx', {
    ownerScope, onChange: () => undefined,
    status: { revision: 3, href: '/noah/u/x', handle: 'noelle', page: { bio: '', order: 'agents-first', pinned: [], indexable: false }, pinnedAgents: [] }, ...props,
  });
  await view.flush();
  // 画面の台の配列は別の実行環境の物なので、こちらの配列に写す。
  const rows = () => Array.from(view.find('dl')[0].props.children.flat(), row => view.text(row).replace(/\s+/g, ' ').trim());
  return { view, rows, ui };
}

void test('編集の画面: Agent ごとに「開いた → 押した → 使われた」の順で 3 つの数が出る。外のリンクは押した数だけ。期間を変えると数も変わる', async () => {
  const { view, rows } = await editorScreen();
  assert.deepEqual(rows(), ['開いた数9', 'Agent 1開いた数 9→押した 4→使われた 2', 'Agent 2開いた数 9→押した 0→使われた 0', 'Shop押した 3']);
  await view.click('30日');
  assert.deepEqual(rows().slice(1), ['Agent 1開いた数 9→押した 4→使われた 7', 'Agent 2開いた数 9→押した 0→使われた 6', 'Shop押した 3']);
  // 日付・時刻・お金の見込みは、数の所に出ない。
  assert.doesNotMatch(rows().join(' '), /\d{4}-\d{2}|\d{1,2}:\d{2}|[¥￥$円%％]|見込み/);
});

void test('編集の画面: 使われた数がまだ無い時は、Agent の所だけ「準備中」。開いた・押したは出る', async () => {
  const { rows } = await editorScreen({ usesReady: false });
  assert.deepEqual(rows(), ['開いた数9', 'Agent 1開いた数 9→押した 4→使われた 準備中', 'Agent 2開いた数 9→押した 0→使われた 準備中', 'Shop押した 3']);
});

// ---- 紹介の分け前を約束しない（W-eve-link-page-4・R-eve-link-page-03） ----

void test('紹介の分け前を約束する文が 0 件。使われた数を記録する所は、お金の部品を読み込まない', () => {
  const promise = /紹介(?:で|した人|すると|の)?.{0,8}(?:もらえ|受け取れ|稼|報酬|収入)|紹介(?:料|報酬)|分け前|報酬(?:が|を)?(?:もらえ|受け取)|稼げ|\breferral|\bcommissions?\b|\baffiliate|\bearn(?:s|ed|ings?)?\b|\bget paid\b|revenue share|佣金|返利|推荐奖励|추천 (?:수수료|보상)|comisi[oó]n|gana(?:r|s)? dinero|عمولة/iu;
  // 検査の式そのものが、約束の文を見つけられる事。
  for (const text of ['紹介でもらえる', '紹介料', '分け前', '報酬がもらえる', 'Referral fee', '10% commission', 'Earn money']) assert.match(text, promise, text);
  for (const file of ['components/noah-link-page.tsx', 'components/noah-link-page-editor.tsx', 'components/noah-link-paste.tsx', 'lib/noah-i18n-link-page.ts', 'lib/noah-link-use.ts', 'lib/noah-link-agents.ts'])
    assert.equal(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').match(promise)?.[0], undefined, file);
  const source = readFileSync(new URL('../lib/noah-link-use.ts', import.meta.url), 'utf8');
  const imports = ts.preProcessFile(source, true, true).importedFiles.map(entry => entry.fileName);
  assert.ok(imports.length >= 1);
  for (const id of imports) assert.doesNotMatch(id, /wallet|ledger|payout|stripe|billing|payment|money|akira|revenue|fees?\b|settlement|marketplace/i, id);
});

// ---- 「お金が入る」と見せてよい所（W-eve-link-page-4・R-eve-link-page-09） ----

const FREE = 'このAgentは無料です。使われても、お金は入りません。', EARNS = '自分のAgentが使われた時の受け取りは、今の作者の決まりのままです。';

void test('編集の画面: 受け取りの説明は、値段か応援がある自分の Agent の所だけ。無料の Agent には「お金は入りません」。確かめられない時はどちらも出さない', async () => {
  const href = noahManagementHref('cloud', 'money');
  assert.equal(noahOwnerManagementView(new URL(href, 'https://noah.test').searchParams.get('view')), 'money');
  assert.match(readFileSync(new URL('../app/noah/manage/[group]/page.tsx', import.meta.url), 'utf8'), /case 'money': return <NoahAkiraMoney \/>;/);
  const count = (text, part) => text.split(part).length - 1;
  for (const locale of NOAH_LOCALES) {
    const { view } = await editorScreen({ locale, agents: { ...NO_AGENTS, own: [{ id: 'p', name: 'PRICED', money: 'paid' }, { id: 'f', name: 'FREE_ONE', money: 'free' }, { id: 'u', name: 'UNKNOWN', money: 'unknown' }] } });
    const rows = view.find('ul').find(node => 'data-link-own-agents' in node.props);
    const texts = Array.from(rows.props.children, row => view.text(row));
    const [earns, free] = [noahTranslate(locale, EARNS), noahTranslate(locale, FREE)];
    assert.deepEqual(texts.map(text => [count(text, earns), count(text, free)]), [[1, 0], [0, 1], [0, 0]], locale);
    const links = view.find('a').filter(node => node.props.href === href);
    assert.equal(links.length, 1, locale);
    assert.equal(view.text(links[0]), noahTranslate(locale, '受け取りの説明を見る'));
    for (const text of ['受け取りの説明を見る', EARNS, FREE]) assert.doesNotMatch(noahTranslate(locale, text), /[\d¥￥$€%％٠-٩]|万|円/u, locale);
  }
  // 自分の Agent が無い人と、無料の Agent だけの人には、受け取りの話が 0 件。
  for (const own of [[], [{ id: 'f', name: 'FREE_ONE', money: 'free' }]]) {
    const { view } = await editorScreen({ agents: { ...NO_AGENTS, own } });
    assert.ok(!view.text().includes('受け取り'));
    assert.equal(view.find('a').filter(node => node.props.href === href).length, 0);
  }
});

void test('お金が入る形か: 有効な本物の値段か、本物の応援がある時だけ。試しの値段・読めない時は「無料」とも言わない', async () => {
  const mine = [agentPackage('sold'), agentPackage('trial'), agentPackage('free')];
  const read = extra => Object.fromEntries(noahLinkAgents({ owned: mine, listed: mine, registry: [], pinnedAvailable: 0, support: null, offers: [{ packageKey: 'sold@1', mode: 'live' }, { packageKey: 'trial@1', mode: 'test' }], ...extra }).own.map(agent => [agent.id, agent.money]));
  assert.deepEqual(read({}), { sold: 'paid', trial: 'unknown', free: 'free' });
  assert.deepEqual(read({ offers: null }), { sold: 'unknown', trial: 'unknown', free: 'unknown' });
  assert.deepEqual(read({ support: 'live' }), { sold: 'paid', trial: 'paid', free: 'paid' });
  assert.deepEqual(read({ support: 'test' }), { sold: 'paid', trial: 'unknown', free: 'unknown' });
  const sqlite = new DatabaseSync(':memory:');
  assert.equal(await readNoahLinkOffers(d1(sqlite), 'me'), null, '表が無い時は null');
  for (const statement of readFileSync(new URL('../drizzle/0021_sites_schema_convergence.sql', import.meta.url), 'utf8').split('--> statement-breakpoint'))
    if (/CREATE TABLE IF NOT EXISTS `sky_commerce_offers`/.test(statement)) sqlite.exec(statement);
  const add = sqlite.prepare("INSERT INTO sky_commerce_offers VALUES (?, ?, 'live', 'x', ?, 'jpy', 1, ?, '', '', 1)");
  add.run('on@1', 'me', 500, 1); add.run('off@1', 'me', 500, 0); add.run('zero@1', 'me', 0, 1); add.run('other@1', 'someone', 500, 1);
  assert.deepEqual((await readNoahLinkOffers(d1(sqlite), 'me')).map(row => ({ ...row })), [{ packageKey: 'on@1', mode: 'live' }]);
});

// ---- Agent が 0 のページの候補（W-eve-link-page-7） ----

void test('候補: ページに Agent が 0 の時だけ。本人が作った物が先で、ほかの人の物は掲載が新しい順のまま 6 つまで', async () => {
  const draft = agentPackage('my-draft', { publishedAt: null, installable: false }), listed = agentPackage('my-listed');
  const tool = agentPackage('my-tool', { publishedAt: null, manifest: { id: 'my-tool', name: 'Tool', summary: '', fund: { tags: ['Tool'] } } });
  const registry = [agentPackage('my-draft', { packageKey: 'my-draft@0' }), ...Array.from({ length: 9 }, (_, n) => agentPackage(`other-${n}`)), agentPackage('stopped', { publishedAt: null })];
  const base = { owned: [draft, tool], listed: [], registry, pinnedAvailable: 0, offers: [], support: null };
  const found = noahLinkAgents(base);
  assert.deepEqual(found.drafts.map(agent => agent.id), ['my-draft']);
  assert.equal(NOAH_LINK_CANDIDATE_LIMIT, 6);
  assert.deepEqual(found.others.map(agent => agent.packageKey), Array.from({ length: 6 }, (_, n) => `other-${n}@1`));
  for (const extra of [{ pinnedAvailable: 1 }, { listed: [listed] }]) {
    const full = noahLinkAgents({ ...base, ...extra });
    assert.deepEqual([full.drafts, full.others], [[], []]);
  }
  const posts = [];
  const { view } = await editorScreen({ agents: found, post: request => {
    posts.push(JSON.parse(JSON.stringify(request.body)));
    return { status: 200, body: { revision: 4, href: '/noah/u/x', handle: 'noelle', ownerScope: 'owner-v1:x', page: { bio: '', order: 'agents-first', pinned: ['other-0@1'], indexable: false } } };
  } });
  const rows = Array.from(view.find('ul').find(node => 'data-link-candidates' in node.props).props.children.flat(), row => view.text(row));
  assert.match(rows[0], /Agent my-draft.*ストアに載せる/s);
  assert.match(rows[1], /Agent other-0/);
  await view.press(view.find('button').find(node => node.props['aria-label'] === '足す: Agent other-0'));
  assert.deepEqual(posts, [{ action: 'pin', packageKey: 'other-0@1', included: true, revision: 3 }]);
});

// ---- 今のリンクをまとめて貼る（W-eve-link-page-7・R-eve-link-page-07） ----

const TEN = Array.from({ length: 10 }, (_, n) => ({ label: `Link ${n}`, url: `https://example.com/${9 - n}` }));

void test('貼る: 題と住所の並び 10 個が、同じ順の下書きになる。打ち直しは 0。2 回貼っても 10 個のまま', () => {
  for (const text of [
    TEN.map(link => `${link.label}\n${link.url}`).join('\n'),
    TEN.map(link => `${link.label}\r\n\r\n${link.url}`).join('\r\n\r\n'),
    TEN.map(link => `${link.label} ${link.url}`).join('\n'),
    TEN.map(link => `- ${link.label}: ${link.url}`).join('\n'),
    TEN.map(link => `[${link.label}](${link.url})`).join('\n'),
    TEN.map(link => `"${link.label}","${link.url}"`).join('\n'),
    TEN.map(link => `${link.label}（${link.url}）`).join('\n').replaceAll('）', ' ）'),
    TEN.map(link => `${link.label}\t${link.url}`).join('\n'),
  ]) {
    const first = readNoahLinkPaste(text, []);
    assert.deepEqual(first.added, TEN, text.slice(0, 60));
    assert.deepEqual([first.unread, first.over, first.repeated], [[], [], 0]);
    const second = readNoahLinkPaste(text, first.added);
    assert.deepEqual([second.added, second.repeated], [[], 10]);
    assert.deepEqual(readNoahLinkPaste(`${text}\n${text}`, []).added, TEN);
    assert.deepEqual(noahLinkPasteMerge(TEN, first.added), TEN);
  }
});

void test('貼る: http・https 以外の住所は 0。題だけの行・壊れた住所は「読めなかった」に残り、次の住所の題にならない', () => {
  const text = ['@noelle', 'Shop (new)', 'https://shop.example/a', 'Bad', 'javascript:alert(1)', 'https://plain.example/', 'Mail', 'mailto:a@example.com', 'ftp://files.example/x', 'data:text/html,x',
    'Login', 'https://user:pass@evil.example/', 'x javascript:alert(1) https://mixed.example/', 'https://later.example/ Later', 'おわり'].join('\n');
  const { added, unread } = readNoahLinkPaste(text, []);
  assert.deepEqual(added, [{ label: 'Shop (new)', url: 'https://shop.example/a' }, { label: 'plain.example', url: 'https://plain.example/' }, { label: 'Later', url: 'https://later.example/' }]);
  for (const line of ['@noelle', 'Bad', 'javascript:alert(1)', 'mailto:a@example.com', 'ftp://files.example/x', 'data:text/html,x', 'https://user:pass@evil.example/', 'おわり']) assert.ok(unread.includes(line), line);
  assert.ok(added.every(link => /^https?:\/\//.test(link.url)));
  // 長い題・見えない字・住所の後ろの文の印。
  const odd = readNoahLinkPaste(`${'あ'.repeat(80)}\nhttps://a.example/\n夜の\u202E店\nhttps://b.example/x。\nWiki https://c.example/Foo_(bar)`, []);
  assert.deepEqual(odd.added.map(link => link.url), ['https://a.example/', 'https://b.example/x', 'https://c.example/Foo_(bar)']);
  assert.equal(odd.added[0].label.length, 60);
  assert.doesNotMatch(odd.added[1].label, /\p{Cf}/u);
  assert.deepEqual(readNoahLinkPaste('', []), { added: [], repeated: 0, unread: [], over: [] });
});

void test('貼る: 上限は今のリンクと合わせて 12 個。入らなかった分を黙って捨てない。今のリンクは消えない', () => {
  const current = [{ label: 'Now', url: 'https://now.example/' }, TEN[0], { label: 'Z', url: 'https://z.example/' }];
  const { added, over, repeated } = readNoahLinkPaste([...TEN, { label: 'Eleven', url: 'https://eleven.example/' }].map(link => `${link.label}\n${link.url}`).join('\n'), current);
  assert.deepEqual([added.length, over.map(link => link.label), repeated], [9, ['Eleven'], 1]);
  assert.deepEqual(noahLinkPasteMerge(current, added).slice(0, 3), current);
  assert.equal(noahLinkPasteMerge(current, [...added, ...over]), null);
});

void test('貼る画面: 「公開する」を押すまで何も送らず、保存もしない。押すと、今のリンクの後ろに同じ順で足す。失敗したら下書きが残る', async () => {
  const saved = [], now = [{ label: 'Now', url: 'https://now.example/' }];
  let ok = false;
  const props = { links: now, saveLinks: async links => { saved.push(links); return ok; } };
  const { view, ui } = await editorScreen({ props });
  const area = () => view.find('textarea')[0];
  const drafts = () => { const [list] = view.find('ol').filter(node => 'data-link-draft' in node.props); return list ? list.props.children.length : 0; };
  assert.equal(view.find('button').filter(node => view.text(node) === '公開する').length, 0);
  const before = ui.calls.length, text = TEN.map(link => `${link.label}\n${link.url}`).join('\n');
  await view.change(area(), text);
  await view.click('下書きを作る');
  assert.equal(drafts(), 10);
  await view.click('下書きを作る');
  assert.equal(drafts(), 10, '2 回読んでも増えない');
  assert.match(view.text(), /同じ住所は1つにまとめました。/);
  assert.equal(ui.calls.length, before, '貼った文を、どこにも送らない');
  assert.equal(saved.length, 0);
  await view.click('公開する');
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), [[...now, ...TEN]]);
  assert.equal(drafts(), 10, '失敗したら残る');
  assert.match(view.text(), /保存できませんでした。/);
  ok = true;
  await view.click('公開する');
  assert.equal(drafts(), 0);
  assert.match(view.text(), /ページに出しました/);
  assert.equal(JSON.stringify([...ui.storage.keys()]).includes('noah-link-paste-draft'), false);
  // 別のタブから戻って画面が作り直されても、下書きは残る。
  const kept = await editorScreen({ props, storage: { 'noah-link-paste-draft:owner-v1:x': JSON.stringify(TEN.slice(0, 2)) } });
  assert.equal(kept.view.find('ol').filter(node => 'data-link-draft' in node.props)[0].props.children.length, 2);
});

// ---- 今の形を守る（W-eve-link-page-6・R-eve-link-page-01・04） ----

void test('頁: 設定をまだ保存していない人のページは、Agent がリンクより先に並ぶ', async () => {
  const view = noahLinkPageView({ card: { displayName: 'A' }, handle: 'first_page', page: null, ownPackages: [agentPackage('own-1')], pinnedPackages: [], links: [{ label: 'Shop', url: 'https://shop.example/' }] });
  const ui = screen({ modules: { '@/lib/noah-link-page': linkPage, '@/components/noah-art-motion': { NoahPinMotion: () => null } }, fetch: async () => ({ status: 204 }) });
  const page = ui.mount('components/noah-link-page.tsx#NoahLinkPage', view);
  await page.flush();
  assert.deepEqual(page.find('a').map(node => node.props['data-link-page-item']).filter(Boolean), ['agent:own-1', 'link:0']);
});

void test('頁: 下の 1 行「Noahで自分のページを作る」は、どのページにも 1 つだけ。最後のリンクで、自分のページを作る所へ行く', async () => {
  const agents = [{ id: 'own-1', name: 'Agent 1', summary: '', href: '/noah?package=own-1%401' }];
  const links = [{ label: 'Shop', url: 'https://shop.example/' }];
  for (const [index, body] of [{ agents, links }, { agents, links: [] }, { agents: [], links }, { agents: [], links: [] }, { agents, links, order: 'links-first' }].entries()) {
    const ui = screen({ modules: { '@/lib/noah-link-page': linkPage, '@/components/noah-art-motion': { NoahPinMotion: () => null } }, fetch: async () => ({ status: 204 }) });
    const page = ui.mount('components/noah-link-page.tsx#NoahLinkPage', { displayName: 'A', handle: `footer_${index}`, bio: '', order: 'agents-first', indexable: false, ...body });
    await page.flush();
    assert.equal(page.text().split('Noahで自分のページを作る').length - 1, 1, `ページ ${index}`);
    const last = page.find('a').at(-1);
    assert.match(page.text(last), /Noahで自分のページを作る/);
    assert.equal(last.props.href, MAKE_PAGE_HREF);
  }
});

// ---- 市場の 3 つの数（W-eve-link-page-8・R-eve-link-page-06） ----

const put = (sqlite, owner, day, item, count = 1) => sqlite.prepare('INSERT INTO noah_link_page_stats VALUES (?, ?, ?, ?)').run(owner.repeat(64), day, item, count);

void test('市場の数: 作られた・外から開かれた・Agent が使われたページを、週ごと（月曜始まり）に、ページの数で出す', async () => {
  // 2026-12-25 は金曜。その週は 12/21（月）〜12/27（日）。
  const now = Date.UTC(2026, 11, 25, 3);
  assert.equal(noahLinkWeekStart(now), '2026-12-21');
  assert.equal(noahLinkWeekStart(Date.UTC(2026, 11, 27, 14, 59)), '2026-12-21', '日曜の終わり（日本時間）');
  assert.equal(noahLinkWeekStart(Date.UTC(2026, 11, 27, 15)), '2026-12-28', '月曜の始まり（日本時間）');
  const sqlite = statsDatabase();
  put(sqlite, 'a', '2026-12-21', 'made'); put(sqlite, 'b', '2026-12-20', 'made');
  put(sqlite, 'a', '2026-12-21', 'open', 9); put(sqlite, 'a', '2026-12-27', 'open', 4); put(sqlite, 'b', '2026-12-25', 'open');
  put(sqlite, 'a', '2026-12-25', 'used:x', 5); put(sqlite, 'a', '2026-12-25', 'used:y', 5);
  // 持ち主が自分で開いた分（view だけ）と、押された数は、入らない。
  put(sqlite, 'c', '2026-12-25', 'view', 50); put(sqlite, 'c', '2026-12-25', 'agent:used:x', 50); put(sqlite, 'd', '2026-01-01', 'open');
  const weeks = await readNoahLinkMarket(d1(sqlite), now, true);
  assert.equal(weeks.length, NOAH_LINK_MARKET_WEEKS);
  assert.deepEqual(weeks.slice(0, 3), [{ week: '2026-12-21', made: 1, opened: 2, used: 1 }, { week: '2026-12-14', made: 1, opened: 0, used: 0 }, { week: '2026-12-07', made: 0, opened: 0, used: 0 }]);
  assert.ok((await readNoahLinkMarket(d1(sqlite), now, false)).every(week => week.used === null), '使われた数が準備中の間は、0 と見せない');
  assert.equal(await readNoahLinkMarket(d1(statsDatabase({ table: false })), now, true), null);
  assert.doesNotMatch(JSON.stringify(weeks), /a{64}|b{64}|used:/);
});

void test('市場の数: 作られたページは 1 つにつき 1 回。同時に来ても、名前を変えても増えない。残せなくても名前は決まる', async () => {
  const sqlite = statsDatabase(), db = d1(sqlite);
  await Promise.all([1, 2, 3].map(() => recordNoahLinkPageMade(db, 'a'.repeat(64), Date.UTC(2026, 11, 25))));
  await recordNoahLinkPageMade(db, 'a'.repeat(64), Date.UTC(2027, 0, 25));
  assert.deepEqual(sqlite.prepare('SELECT day, item, count FROM noah_link_page_stats').all().map(row => ({ ...row })), [{ day: '2026-12-25', item: 'made', count: 1 }]);
  await recordNoahLinkPageMade(d1(statsDatabase({ table: false })), 'a'.repeat(64));
  const made = [];
  const { post } = await apiFixture({ pageMade: async owner => { made.push(owner); throw new Error('D1 unavailable'); } });
  await post({ action: 'publish', revision: 0, profileRevision: 1 });
  assert.equal((await post({ action: 'handle', revision: 1, handle: 'admin' })).status, 400);
  assert.deepEqual(made, [], '名前が決まらない時は数えない');
  assert.equal((await (await post({ action: 'handle', revision: 1, handle: 'noelle' })).json()).handle, 'noelle');
  assert.equal((await post({ action: 'handle', revision: 2, handle: 'noelle_new' })).status, 200);
  assert.deepEqual(made, ['owner-a']);
});

void test('市場の数: 外から開かれた数は、持ち主でない人が開いた時だけ増える。だれでも送れる口に open・made を送っても増えない', async () => {
  const sqlite = statsDatabase(), db = d1(sqlite), countable = new Set(['view', 'agent:own-1']);
  const send = (viewer, item = 'view') => createNoahLinkPageHitApi({ db: () => db, readPage: async () => ({ owner: 'me', ownerHash: 'f'.repeat(64), countable }), viewer: async () => viewer })(
    new Request('https://avoado.si/x', { method: 'POST', body: JSON.stringify({ handle: 'noelle', item }), headers: { 'User-Agent': 'Mozilla/5.0' } }));
  const rows = () => Object.fromEntries(sqlite.prepare('SELECT item, count FROM noah_link_page_stats').all().map(row => [row.item, row.count]));
  await send('me');
  assert.deepEqual(rows(), { view: 1 });
  await send(null); await send('visitor-secret'); await send(null, 'agent:own-1');
  for (const item of ['open', 'made', 'used:own-1']) await send(null, item);
  assert.deepEqual(rows(), { view: 3, open: 2, 'agent:own-1': 1 });
  assert.doesNotMatch(JSON.stringify(sqlite.prepare('SELECT * FROM noah_link_page_stats').all()), /visitor-secret/);
});

void test('市場の数の口: 運営の人だけ。ほかの人には DB を読む前に断る。返すのは週と 3 つの数だけ', async () => {
  let reads = 0;
  const make = operator => createNoahLinkMarketApi({ operator, read: async () => { reads++; return [{ week: '2026-12-21', made: 1, opened: 2, used: null }]; } });
  const get = new Request('https://avoado.si/api/noah/link-page/market');
  assert.equal((await make(async () => false)(get)).status, 403);
  assert.equal((await make(async () => { throw new Error('x'); })(get)).status, 503);
  assert.equal((await make(async () => true)(new Request(get.url, { method: 'POST' }))).status, 405);
  assert.equal(reads, 0);
  const open = await make(async () => true)(get);
  assert.equal(open.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await open.json(), { weeks: [{ week: '2026-12-21', made: 1, opened: 2, used: null }] });
  const server = readFileSync(new URL('../lib/noah-profile-sharing-server.ts', import.meta.url), 'utf8');
  assert.match(server, /noahLinkMarketRequest = createNoahLinkMarketApi\(\{\s*operator: async request => \{\s*const owner = await revenueAccount\(request\);\s*return Boolean\(owner\) && noahIsOperator\(/);
});

void test('運営の画面: 3 つの数が週ごとに並ぶ。運営の人でない時は何も出さない。使われた数が無い時は「準備中」', async () => {
  const styles = new Proxy({}, { get: (_, key) => String(key) });
  const mount = async reply => {
    const ui = screen({ modules: { '../eye.module.css': { default: styles, __esModule: true } }, fetch: async () => reply });
    const view = ui.mount('app/eye/operations/link-pages.tsx');
    await view.flush();
    return view;
  };
  assert.equal((await mount({ status: 403, body: {} })).text().trim(), '');
  const view = await mount({ status: 200, body: { weeks: [{ week: '2026-12-21', made: 1, opened: 2, used: null }, { week: '2026-12-14', made: 3, opened: 4, used: 5 }] } });
  assert.deepEqual(Array.from(view.find('tr'), row => Array.from(row.props.children, cell => view.text(cell))), [['週の始まり', '作られた', '外から開かれた', 'Agentが使われた'], ['12/21', '1', '2', '準備中'], ['12/14', '3', '4', '5']]);
  assert.match((await mount({ status: 200, body: { weeks: null } })).text(), /数は準備中です。/);
  assert.match(readFileSync(new URL('../app/eye/operations/page.tsx', import.meta.url), 'utf8'), /<EyeLinkPages \/>/);
});
