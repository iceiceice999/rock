// 指示書 160 の 4.16 の 1 番（2026-12-04）: 自動の投稿の収集が 1 週間 0 件だった事への直し。
// 2026-11-27〜12-04、X・Reddit・Bluesky の投稿の列は毎回「受理 0・却下 0」だった（Codex のチャット 4）。クラウドの収集機は 3 つとも読んでおらず
// （正本の実行 #144〜#179 は全部 x=needs_credentials で、x・reddit・bluesky の掲載が無い）、読んでいた Mac の Codex の予定は、この口へ 1 件も渡せていなかった。
// 1) Bluesky の公開の検索 API を、クラウドの収集機が --bluesky の時だけ読む（鍵もログインも要らない。X と Reddit は自動では読まない＝問い 9 の既定案 b）。
// 2) 投稿の出所ごとの毎日の記録（回数・読んだ投稿・新しく載った数・載っている数・落とした理由・状態）を残し、0 件の日が続いたら知らせる。
// 3) 投稿の時刻が書かれていない X・Bluesky の紹介は、投稿の番号から時刻を出す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NOAH_COLLECTION_SOCIAL_SUMMARY, parseCollectionSnapshot } from '../lib/noah-collection.ts';
import { createCollectorCheckpointApi } from '../lib/noah-collector-checkpoint.ts';
import { createCollectionApi } from '../lib/noah-collection-api.ts';
import { openCollectorStore, writeCollectorJson } from '../scripts/noah-collector-store.mjs';
import { BLUESKY_SEARCH, collectFeeds, feedLeads, judgeBlueskyPost } from '../scripts/noah-collector-feeds.mjs';
import { collectionSnapshots } from '../scripts/noah-collector-publish.mjs';
import { collectorDailyNotices, collectorDays, dailySummary, jstDay, recordCollectorDay } from '../scripts/noah-collector-daily.mjs';
import { postTimeFromId, runSocial, socialLead } from '../scripts/noah-collector-social.mjs';
import { collectorSummary, runCloudCollector } from '../scripts/noah-cloud-collector.mjs';
import { collectAgents } from '../scripts/noah-agent-collector.mjs';
import { page } from './fixtures/noah/intake.mjs';
import { mcpServer } from './fixtures/noah/mcp-server.mjs';

const NOW = Date.UTC(2026, 11, 3, 6), MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const TID_CHARS = '234567abcdefghijklmnopqrstuvwxyz';
/** Bluesky の投稿の番号（TID）。上の 53 bit が 1970 からのマイクロ秒、下の 10 bit が時計の番号。 */
function tid(ms, clock = 0) {
  let value = ((BigInt(ms) * 1000n) << 10n) | BigInt(clock % 1024), out = '';
  for (let i = 0; i < 13; i++) { out = TID_CHARS[Number(value & 31n)] + out; value >>= 5n; }
  return out;
}
/** X の投稿の番号（snowflake）。 */
const snowflake = ms => String((BigInt(ms) - 1_288_834_974_657n) << 22n);

let serial = 0;
/** 公開の検索 API が返す投稿（app.bsky.feed.defs#postView）の形。 */
function post({ at = NOW - HOUR, did, handle, text = 'A new MCP server for coding agents', links = ['https://github.com/Maker/Tool'], embed, labels = [], authorLabels = [], likes = 4, reposts = 1, indexedAt } = {}) {
  const n = ++serial, rkey = tid(at, n);
  did ??= `did:plc:author${String(n).padStart(4, '0')}`;
  handle ??= `maker${n}.bsky.social`;
  return {
    uri: `at://${did}/app.bsky.feed.post/${rkey}`, cid: `bafy${n}`,
    author: { did, handle, displayName: `Maker ${n}`, labels: authorLabels.map(val => (typeof val === 'string' ? { val } : val)) },
    record: { $type: 'app.bsky.feed.post', text, createdAt: new Date(at).toISOString(), langs: ['en'],
      facets: links.map(uri => ({ index: { byteStart: 0, byteEnd: 1 }, features: [{ $type: 'app.bsky.richtext.facet#link', uri }] })), ...(embed ? { embed } : {}) },
    likeCount: likes, repostCount: reposts, replyCount: 2, quoteCount: 0,
    indexedAt: new Date(indexedAt ?? at + 1000).toISOString(), labels: labels.map(val => (typeof val === 'string' ? { val } : val)),
  };
}
/** 合成の Bluesky。answer(url) が、その検索語の投稿（か Response）を返す。他の出所は 404。 */
function bluesky(answer) {
  const calls = [];
  const fetcher = async (raw, init = {}) => {
    const url = new URL(raw); calls.push({ url, init });
    assert.equal(init.redirect, 'manual');
    if (url.hostname === 'api.bsky.app' && url.pathname === '/xrpc/app.bsky.feed.searchPosts') {
      const result = answer(url);
      return result instanceof Response ? result : Response.json({ posts: result, cursor: 'more', hitsTotal: result.length });
    }
    return new Response(null, { status: 404 });
  };
  return { fetcher, calls, searches: () => calls.filter(call => call.url.hostname === 'api.bsky.app') };
}
const onlyFirstQuery = posts => url => (url.searchParams.get('q') === 'MCP' && url.searchParams.get('domain') === 'github.com' ? posts : []);
function store(t, clock) {
  const directory = mkdtempSync(join(tmpdir(), 'noah-posts-'));
  const local = openCollectorStore(directory, { now: () => clock.at });
  t.after(() => { local.close(); rmSync(directory, { recursive: true, force: true }); });
  return { local, directory, extend: () => local.sql.prepare('UPDATE _noah_collector_lock SET expires_at=?').run(clock.at + 180_000) };
}

void test('Bluesky is read only when the collector is told to: no request otherwise, and its lane is published only then', async (t) => {
  const clock = { at: NOW }, { local } = store(t, clock), net = bluesky(onlyFirstQuery([post()]));
  const off = await collectFeeds({ local, fetcher: net.fetcher, now: () => clock.at });
  assert.equal(off.bluesky.status, 'disabled');
  assert.equal(net.searches().length, 0, 'no request to Bluesky while switched off');
  const base = { exported: { families: [], candidates: [], checks: [] }, discoveries: [], x: { status: 'needs_credentials', items: [] }, now: NOW };
  assert.equal(collectionSnapshots(base).some(snapshot => snapshot.source === 'bluesky'), false, 'an unread lane is never blanked');
  assert.deepEqual(collectionSnapshots({ ...base, blueskyConfigured: true }).find(snapshot => snapshot.source === 'bluesky').items, []);
  const workflow = readFileSync(new URL('../.github/workflows/noah-agent-collection.yml', import.meta.url), 'utf8');
  assert.match(workflow, /scripts\/noah-cloud-collector\.mjs [^\n]*--import --bluesky\n/, 'the cloud workflow switches Bluesky on');
});

void test('Bluesky: posts that link a GitHub repo or HF Space become link-only cards; labeled, old, linkless, off-topic, blocked, duplicate and over-cap posts are dropped with a reason', async (t) => {
  const clock = { at: NOW }, { local } = store(t, clock);
  const bot = { did: 'did:plc:releasebot', handle: 'releases.bsky.social' };
  const first = post({ at: NOW - 5 * HOUR, text: 'Shipped an MCP server for invoices', links: ['https://github.com/Acme/Invoice-MCP?ref=bsky'], likes: 12, reposts: 3 });
  const posts = [
    first,
    post({ text: 'agent tool', authorLabels: ['!no-unauthenticated'], links: ['https://github.com/a/hidden'] }),
    post({ text: 'agent tool', labels: ['spam'], links: ['https://github.com/a/spam'] }),
    post({ at: NOW - 4 * DAY, links: ['https://github.com/a/old'] }),
    post({ text: 'MCP thoughts', links: ['https://example.com/blog/mcp'] }),
    post({ text: 'my cat photos', links: ['https://github.com/cat/photos'] }),
    post({ text: 'AI undress app', links: ['https://github.com/x/nudify'] }),
    post({ at: NOW - 4 * HOUR, text: 'Try this MCP server', links: ['https://github.com/acme/invoice-mcp'] }),
    ...[1, 2, 3, 4].map(i => post({ ...bot, at: NOW - (10 - i) * HOUR, text: `agent-kit ${i}.0 released`, links: [`https://github.com/bot/kit-${i}`] })),
    post({ text: 'MCP space', links: [], embed: { $type: 'app.bsky.embed.external', external: { uri: 'https://huggingface.co/spaces/Maker/Demo', title: 'Demo', description: '' } } }),
    post({ at: NOW + DAY, indexedAt: NOW - 2 * HOUR, text: 'agent', links: ['https://github.com/future/dated'] }),
    { uri: 'at://not-a-did/app.bsky.feed.post/xyz', author: { handle: 'x' } },
    post({ handle: 'handle.invalid', links: ['https://github.com/a/unverified'] }),
  ];
  const net = bluesky(onlyFirstQuery(posts));
  const result = await collectFeeds({ local, fetcher: net.fetcher, now: () => clock.at, keys: { bluesky: true } });
  assert.equal(result.bluesky.status, 'updated');
  assert.deepEqual(result.bluesky.tally, { read: 16, kept: 6, dropped: { post: 2, labeled: 2, too_old: 1, project: 1, off_topic: 1, blocked: 1, duplicate: 1, author_cap: 1 } });
  // 送った検索: 決まった検索語ごとに 1 回、新しい順、直近 3 日、100 件まで。鍵は送らない。
  const searches = net.searches();
  assert.equal(searches.length, BLUESKY_SEARCH.queries.length);
  for (const [index, { url, init }] of searches.entries()) {
    assert.equal(url.origin + url.pathname, BLUESKY_SEARCH.url);
    assert.deepEqual(Object.fromEntries(url.searchParams), { q: BLUESKY_SEARCH.queries[index].q, sort: 'latest', since: new Date(NOW - 3 * DAY).toISOString(), domain: BLUESKY_SEARCH.queries[index].domain, limit: '100' });
    assert.match(init.headers['User-Agent'], /^NoahBot\//u); assert.equal(init.headers.Authorization, undefined);
  }
  const cards = feedLeads(local, NOW).filter(item => item.source === 'bluesky');
  assert.deepEqual(cards.map(item => item.url).sort(), ['https://github.com/acme/invoice-mcp', 'https://github.com/bot/kit-1', 'https://github.com/bot/kit-2', 'https://github.com/bot/kit-3',
    'https://github.com/future/dated', 'https://huggingface.co/spaces/Maker/Demo']);
  const rkey = first.uri.split('/').pop();
  assert.deepEqual(cards.find(item => item.url === 'https://github.com/acme/invoice-mcp'), {
    id: `bluesky:${rkey}:https://github.com/acme/invoice-mcp`, source: 'bluesky', name: 'acme/invoice-mcp', summary: NOAH_COLLECTION_SOCIAL_SUMMARY.bluesky,
    author: `@${first.author.handle}`, url: 'https://github.com/acme/invoice-mcp', sourceUrl: `https://bsky.app/profile/${first.author.handle}/post/${rkey}`,
    observedAt: NOW, expiresAt: NOW - 5 * HOUR + 3 * DAY, createdAt: NOW - 5 * HOUR, metrics: { likes: 12, reposts: 3 },
  });
  assert.equal(cards.find(item => item.url === 'https://github.com/future/dated').createdAt, NOW - 2 * HOUR, 'a future date in the post does not jump the queue');
  // 投稿の本文・表示名は、紹介にも出所の状態にも残らない。数えた結果は状態に残さない。
  const saved = local.sql.prepare("SELECT state_json FROM _noah_collector_feeds WHERE id='bluesky'").get().state_json;
  for (const text of [JSON.stringify(cards), saved]) assert.doesNotMatch(text, /Shipped an MCP|cat photos|undress|Maker 1|agent-kit/u);
  assert.equal('tally' in JSON.parse(saved), false);
  // 掲載の形（本番の受け口と同じ決まり）を満たし、出所ごとのスナップショットに入る。
  const lane = collectionSnapshots({ exported: { families: [], candidates: [], checks: [] }, discoveries: [], x: { status: 'needs_credentials', items: [] }, now: NOW, leads: cards, blueskyConfigured: true })
    .find(snapshot => snapshot.source === 'bluesky');
  assert.equal(lane.items.length, 6);
  assert.ok(parseCollectionSnapshot(lane, NOW));
  // 印を外す（neg）付け直しは、印として扱わない。
  const negated = post({ text: 'agent', labels: [{ val: 'spam', neg: true }], links: ['https://github.com/a/fine'] });
  assert.ok(judgeBlueskyPost(negated, { now: NOW, accepted: new Set(), authors: new Map() }).projects);
});

void test('Bluesky: a post is counted once; later runs refresh the counts of kept posts; 403 waits as needs_credentials and 429 honours ratelimit-reset', async (t) => {
  const clock = { at: NOW }, { local, extend } = store(t, clock);
  const kept = post({ at: NOW - HOUR, links: ['https://github.com/acme/kept'], likes: 2 });
  const old = post({ at: NOW - 5 * DAY, links: ['https://github.com/acme/old'] });
  let posts = [kept, old], reply = null;
  const net = bluesky(url => reply ?? onlyFirstQuery(posts)(url));
  const first = await collectFeeds({ local, fetcher: net.fetcher, now: () => clock.at, keys: { bluesky: true } });
  assert.deepEqual(first.bluesky.tally, { read: 2, kept: 1, dropped: { too_old: 1 } });
  // 2 時間後: 前に残した投稿はいいねが増え、新しい投稿が 1 件。前の 2 件は数えない。
  clock.at += 2 * HOUR + 1; extend();
  const fresh = post({ at: clock.at - MINUTE, text: 'Codex plugin', links: ['https://github.com/acme/fresh'] });
  posts = [{ ...kept, likeCount: 9 }, old, fresh];
  const second = await collectFeeds({ local, fetcher: net.fetcher, now: () => clock.at, keys: { bluesky: true } });
  assert.deepEqual(second.bluesky.tally, { read: 1, kept: 1, dropped: {} });
  const cards = feedLeads(local, clock.at).filter(item => item.source === 'bluesky');
  assert.deepEqual(cards.map(item => [item.url, item.metrics.likes, item.observedAt]).sort(), [['https://github.com/acme/fresh', 4, clock.at], ['https://github.com/acme/kept', 9, clock.at]]);
  assert.equal(Object.keys(JSON.parse(local.sql.prepare("SELECT state_json FROM _noah_collector_feeds WHERE id='bluesky'").get().state_json).seen).length, 3);
  // 鍵を求められたら（403）、その出所だけ待つ。相手の待ち時間（ratelimit-reset）は守る。
  clock.at += 2 * HOUR + 1; extend(); reply = new Response('{"error":"Forbidden"}', { status: 403 });
  const refused = await collectFeeds({ local, fetcher: net.fetcher, now: () => clock.at, keys: { bluesky: true } });
  assert.deepEqual(refused.bluesky, { status: 'needs_credentials', nextAt: clock.at + 2 * MINUTE });
  clock.at += 3 * MINUTE; extend();
  const reset = Math.floor((clock.at + HOUR) / 1000);
  reply = new Response('{"error":"RateLimitExceeded"}', { status: 429, headers: { 'ratelimit-reset': String(reset) } });
  const limited = await collectFeeds({ local, fetcher: net.fetcher, now: () => clock.at, keys: { bluesky: true } });
  assert.deepEqual(limited.bluesky, { status: 'rate_limited', nextAt: reset * 1000 });
  assert.equal(feedLeads(local, clock.at).filter(item => item.source === 'bluesky').length, 2, 'a failed read keeps the cards that are still in date');
});

void test('daily record: per Japan day and lane, posts are counted once, a listing is new only the first time, the first record of a lane is not news, and unread lanes say why', (t) => {
  const clock = { at: Date.UTC(2026, 11, 3, 14) }, { local } = store(t, clock);
  const snap = (source, ids) => ({ schema: 'noah-collection/1', source, collectedAt: clock.at, items: ids.map(id => ({ id })) });
  const lanes = bluesky => ({ bluesky, x: { status: 'needs_credentials' }, reddit: { status: 'not_read' }, hackernews: { status: 'updated' }, 'noah-read': { status: 'read' } });
  recordCollectorDay({ sql: local.sql, now: clock.at, snapshots: [snap('bluesky', ['a', 'b']), snap('hackernews', ['h1'])],
    lanes: lanes({ status: 'updated', read: 5, kept: 2, dropped: { too_old: 2, project: 1 } }) });
  clock.at += 30 * MINUTE;
  recordCollectorDay({ sql: local.sql, now: clock.at, snapshots: [snap('bluesky', ['a', 'b', 'c']), snap('hackernews', ['h1', 'h2'])],
    lanes: lanes({ status: 'updated', read: 1, kept: 1, dropped: { labeled: 1 } }) });
  clock.at += 31 * MINUTE; // 日本時間の 0 時を過ぎる
  const rows = recordCollectorDay({ sql: local.sql, now: clock.at, snapshots: [snap('bluesky', ['b', 'c', 'd'])], lanes: lanes({ status: 'not_due' }) });
  assert.equal(jstDay(clock.at), '2026-12-04');
  const pick = (day, lane) => rows.find(row => row.day === day && row.lane === lane);
  assert.deepEqual(pick('2026-12-03', 'bluesky'), { day: '2026-12-03', lane: 'bluesky', runs: 2, read: 6, kept: 3, new: 1, listed: 3, status: 'updated', dropped: { too_old: 2, project: 1, labeled: 1 } });
  assert.deepEqual(pick('2026-12-04', 'bluesky'), { day: '2026-12-04', lane: 'bluesky', runs: 1, read: 0, kept: 0, new: 1, listed: 3, status: 'not_due', dropped: {} });
  assert.deepEqual(pick('2026-12-03', 'hackernews'), { day: '2026-12-03', lane: 'hackernews', runs: 2, read: 0, kept: 0, new: 1, listed: 2, status: 'updated', dropped: {} });
  assert.deepEqual(pick('2026-12-03', 'x'), { day: '2026-12-03', lane: 'x', runs: 2, read: 0, kept: 0, new: 0, listed: null, status: 'needs_credentials', dropped: {} });
  assert.equal(pick('2026-12-04', 'hackernews').listed, null, 'a lane this run did not send has no count');
  assert.deepEqual(rows.map(row => `${row.day} ${row.lane}`).slice(0, 5), ['bluesky', 'x', 'reddit', 'hackernews', 'noah-read'].map(lane => `2026-12-04 ${lane}`));
  assert.deepEqual(collectorDays(local.sql, clock.at), rows);
  // 8 日より長く載らなかった物（a）が、また載ったら、新しく載った物として数える。載り続けた物（d）は数えない。
  clock.at += 5 * DAY;
  recordCollectorDay({ sql: local.sql, now: clock.at, snapshots: [snap('bluesky', ['d'])], lanes: lanes({ status: 'updated' }) });
  clock.at += 4 * DAY;
  recordCollectorDay({ sql: local.sql, now: clock.at, snapshots: [snap('bluesky', ['a', 'd'])], lanes: lanes({ status: 'updated' }) });
  assert.equal(collectorDays(local.sql, clock.at).find(row => row.lane === 'bluesky').new, 1);
  // 要約の表: 新しい日が先。理由と状態は日本語の説明つき。X と Reddit を読まない理由も出す。
  const text = dailySummary(rows).join('\n');
  assert.match(text, /### 毎日の記録（投稿の出所・日本時間）/u);
  assert.match(text, /\| 2026-12-04 \| Bluesky \| 1 \| — \| 1 \| 3 \| — \| not_due（次の回を待つ） \|/u);
  assert.match(text, /\| 2026-12-03 \| Bluesky \| 2 \| 6（3） \| 1 \| 3 \| 期限より前の投稿 2・投稿者や投稿の印（ログインしない人に見せない・spam など） 1・配布元へのリンクが無い 1 \| updated（読んだ） \|/u);
  assert.match(text, /\| 2026-12-03 \| X \| 2 \| — \| 0 \| — \| — \| needs_credentials（鍵が要る） \|/u);
  assert.match(text, /\| 2026-12-03 \| Reddit \| 2 \| — \| 0 \| — \| — \| not_read（自動では読まない） \|/u);
  assert.match(text, /X は読まない.*既定案 b.*Reddit は自動では読まない/u);
  assert.ok(text.indexOf('2026-12-04') < text.indexOf('2026-12-03'));
});

void test('quiet days: one full day with nothing new is a warning, two in a row need a person; days with few runs, today and unread lanes are not judged', () => {
  const now = Date.UTC(2026, 11, 10, 3); // 日本時間 12-10 の昼
  const row = (day, fields = {}) => ({ day, lane: 'bluesky', runs: 12, read: 40, kept: 0, new: 0, listed: 10, status: 'updated', dropped: {}, ...fields });
  assert.deepEqual(collectorDailyNotices([row('2026-12-10'), row('2026-12-09'), row('2026-12-08'), row('2026-12-07', { new: 3 })], now, ['bluesky']),
    { alerts: [{ source: 'bluesky', code: 'no_new_listings', days: 2 }], warnings: [] });
  assert.deepEqual(collectorDailyNotices([row('2026-12-09'), row('2026-12-08', { kept: 1 })], now, ['bluesky']),
    { alerts: [], warnings: [{ source: 'bluesky', code: 'no_new_listings', days: 1 }] });
  assert.deepEqual(collectorDailyNotices([row('2026-12-09', { runs: 2 }), row('2026-12-08')], now, ['bluesky']), { alerts: [], warnings: [] });
  assert.deepEqual(collectorDailyNotices([row('2026-12-10')], now, ['bluesky']), { alerts: [], warnings: [] });
  assert.deepEqual(collectorDailyNotices([row('2026-12-09', { lane: 'x' }), row('2026-12-08', { lane: 'x' })], now, ['bluesky', 'hackernews']), { alerts: [], warnings: [] });
});

void test('post time: X and Bluesky links without a written time take it from the post number; Reddit still needs a written time; a written time still wins', () => {
  const project = 'https://github.com/maker/tool';
  const x = socialLead({ source: 'x', post: `https://x.com/maker/status/${snowflake(NOW - HOUR)}`, project }, NOW);
  assert.equal(x.item.createdAt, NOW - HOUR); assert.equal(x.item.expiresAt, NOW - HOUR + DAY);
  const sky = socialLead({ source: 'bluesky', post: `https://bsky.app/profile/maker.bsky.social/post/${tid(NOW - 2 * HOUR)}`, project }, NOW);
  assert.equal(sky.item.createdAt, NOW - 2 * HOUR); assert.equal(sky.item.expiresAt, NOW - 2 * HOUR + 3 * DAY);
  assert.equal(socialLead({ source: 'x', post: `https://x.com/maker/status/${snowflake(NOW - 2 * DAY)}`, project }, NOW).error, 'too_old', 'X keeps one day');
  assert.equal(socialLead({ source: 'reddit', post: 'https://www.reddit.com/r/mcp/comments/abc123/new/', project }, NOW).error, 'posted_at');
  assert.equal(socialLead({ source: 'x', post: `https://x.com/maker/status/${snowflake(NOW - 2 * DAY)}`, project, postedAt: new Date(NOW - HOUR).toISOString() }, NOW).item.createdAt, NOW - HOUR);
  assert.equal(postTimeFromId('x', '1'), null, 'numbers from before snowflakes carry no time');
  assert.equal(postTimeFromId('bluesky', 'zzzzzzzzzzzzz'), null);
  assert.equal(postTimeFromId('reddit', 'abc123'), null);
});

void test('evidence: "0 accepted, 0 rejected" can only mean that no lead reached the social lane, because accepted = leads handed over - rejected', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'noah-zero-')); t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'leads.json');
  writeFileSync(file, JSON.stringify({ leads: [] }));
  assert.deepEqual(await runSocial({ file, directory, dryRun: true, now: () => NOW }), { accepted: 0, rejected: {}, counts: {}, published: [] });
  writeFileSync(file, JSON.stringify({ leads: [{ source: 'reddit', post: 'https://www.reddit.com/r/mcp/comments/abc123/', project: 'https://github.com/a/b' }] }));
  assert.deepEqual((await runSocial({ file, directory, dryRun: true, now: () => NOW })).rejected, { posted_at: 1 }, 'a lead that is handed over is counted either way');
});

void test('a collector pass with --bluesky sends the Bluesky lane and records every post lane of the day, read or not', async (t) => {
  const clock = { at: NOW }, { local, directory } = store(t, clock), server = mcpServer();
  const lead = post({ at: NOW - HOUR, links: ['https://github.com/acme/agent'] });
  const fetcher = async (raw, init) => {
    const url = new URL(raw);
    if (url.hostname === 'registry.modelcontextprotocol.io') return page([]);
    if (url.hostname === 'api.bsky.app') return Response.json({ posts: onlyFirstQuery([lead])(url) });
    if (url.hostname === 'api.github.com') return Response.json(url.pathname.includes('/search/') ? { items: [] } : {}, { status: url.pathname.includes('/search/') ? 200 : 404 });
    if (url.hostname === 'huggingface.co') return Response.json([]);
    return server.fetch(raw, init);
  };
  const state = await collectAgents({ local, directory, fetcher, now: () => clock.at, budget: { pages: 1, probes: 8, concurrent: 4, seconds: 25 },
    blueskySearch: true, scoutPath: join(directory, 'no-scout-file.json') });
  assert.equal(state.steps.feeds.bluesky.status, 'updated');
  const lane = JSON.parse(readFileSync(join(directory, 'collection.json'), 'utf8')).snapshots.find(snapshot => snapshot.source === 'bluesky');
  assert.deepEqual(lane.items.map(item => item.url), ['https://github.com/acme/agent']);
  const today = state.steps.daily.filter(row => row.day === jstDay(NOW));
  assert.deepEqual(today.map(row => [row.lane, row.status]), [['bluesky', 'updated'], ['x', 'needs_credentials'], ['reddit', 'not_read'], ['hackernews', today[3].status], ['noah-read', 'read']]);
  assert.deepEqual([today[0].read, today[0].kept, today[0].listed], [1, 1, 1]);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, 'status.json'), 'utf8')).steps.daily, state.steps.daily);
});

void test('the cloud run passes --bluesky on, reports the scout file and the daily record, and two quiet days need a person', async (t) => {
  const key = randomBytes(32).toString('hex'), directory = mkdtempSync(join(tmpdir(), 'noah-cloud-posts-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const rows = new Map(); let generation = 0;
  const bucket = {
    async head(path) { const row = rows.get(path); return row && { etag: row.etag }; },
    async get(path) { const row = rows.get(path); return row && { etag: row.etag, async json() { return JSON.parse(row.body); } }; },
    async put(path, body, options) {
      const old = rows.get(path);
      if (options.onlyIf.etagMatches && options.onlyIf.etagMatches !== old?.etag || options.onlyIf.etagDoesNotMatch === '*' && old) return null;
      const etag = `etag-${++generation}`; rows.set(path, { body, etag }); return { etag };
    },
  };
  const stateApi = createCollectorCheckpointApi({ bucket, key, now: () => NOW }), publicApi = createCollectionApi({ bucket, key, now: () => NOW });
  const fetcher = (url, init) => { const request = new Request(url, init); return request.url.endsWith('/checkpoint') ? stateApi(request) : publicApi(request); };
  const seed = join(directory, 'seed'); openCollectorStore(seed, { now: () => NOW }).close();
  const options = { origin: 'https://avoado.si', key, fetcher, now: () => NOW };
  await runCloudCollector({ ...options, runId: 'bootstrap', bootstrap: seed });
  const quiet = ['2026-12-03', '2026-12-02', '2026-12-01'].map(day => ({ day, lane: 'bluesky', runs: 12, read: 30, kept: 0, new: 0, listed: 4, status: 'updated', dropped: { project: 30 } }));
  let received;
  const collect = async (input) => {
    received = input;
    return { counts: {}, errors: [], steps: { x: { status: 'needs_credentials' }, scout: { collected: 22, rejected: { too_old: 1 } }, daily: quiet } };
  };
  let run = 0;
  const cloud = async blueskySearch => {
    const target = join(directory, `run-${++run}`);
    return runCloudCollector({ ...options, directory: target, runId: String(100 + run), blueskySearch,
      collect: async input => { writeCollectorJson(join(input.directory, 'collection.json'), { snapshots: [] }); return collect(input); } });
  };
  const result = await cloud(true);
  assert.equal(received.blueskySearch, true);
  assert.deepEqual(result.scout, { collected: 22, rejected: { too_old: 1 } });
  assert.deepEqual(result.daily, quiet);
  assert.deepEqual(result.alerts.filter(alert => alert.source === 'bluesky'), [{ source: 'bluesky', code: 'no_new_listings', days: 2 }]);
  const text = collectorSummary(result);
  assert.match(text, /読んだ紹介のファイル（data\/noah-scout\/leads\.json）: 載せる 22 件・落とした 期限より前の投稿 1/u);
  assert.match(text, /### 毎日の記録（投稿の出所・日本時間）/u);
  assert.match(text, /- bluesky: no_new_listings（2 日続けて、新しく載った物が 0 件）/u);
  const without = await cloud(false);
  assert.equal(received.blueskySearch, false);
  assert.deepEqual(without.alerts.filter(alert => alert.source === 'bluesky'), [], 'a lane that is not read is not judged');
});
