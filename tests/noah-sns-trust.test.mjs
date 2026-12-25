// SNS の返事と、本人の任せ方のつなぎ（W-noah-trust-notify-2）。偽のつなぎ役・偽の知らせ・手元の記憶の中の D1 だけで確かめる。本物の SNS へは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { snsFixture, comment, fixedSpec, OWNER } from './fixtures/noah/sns.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { NOAH_OUTBOUND_TRUST } from '../lib/noah-hands.ts';
import { noahSnsAdapters } from '../lib/noah-sns-adapters.ts';
import { createSnsTrust, noahSnsOutboundPath, noahSnsSendDeps } from '../lib/noah-sns-trust.ts';
import { closedNoahTrust, createNoahTrustService } from '../lib/noah-trust-api.ts';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', MIN = 60_000, HOUR = 60 * MIN;

/** SNS の土台 + 本物の任せ方。level は、本人が「応募・返信・納品を送る」に選んだ段。 */
async function world(t, level, spec = fixedSpec(), over = {}) {
  const box = /** @type {{ trust?: any }} */ ({});
  const f = snsFixture(t, { ...over, trust: (input) => box.trust(input) });
  for (const name of ['0090_noah_trust.sql', '0103_noah_trust_notify.sql']) f.sql.exec(readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8'));
  const pushes = [];
  const service = createNoahTrustService({
    open: true, store: createNoahTrustStore({ db: f.db }), now: f.time, authenticate: async () => OWNER,
    notify: async (_owner, source) => { pushes.push(source); },
  });
  box.trust = createSnsTrust(service);
  const post = async (body) => {
    const r = await service.handle(new Request(`${ORIGIN}/api/noah/trust`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify(body) }));
    assert.equal(r.status, 200);
  };
  await post({ action: 'set', category: 'send', level, revision: 0 });
  pushes.length = 0;
  await f.connect(); await f.rule(spec);
  const requests = () => f.sql.prepare('SELECT * FROM noah_trust_requests ORDER BY rowid').all();
  const answer = (row, value = 'approve') => post({ action: 'decide', requestId: row.id, answer: value, via: 'screen', revision: row.revision });
  /** 取った印（5 分）が切れた後の合図。 */
  const later = async (ms = 6 * MIN) => { f.advance(ms); return f.engine.tick(); };
  return { f, box, pushes, post, requests, answer, later, sends: () => f.fake.calls.send.length };
}

void test('たずねる: 許可の前の送信 0。許可の後の合図で 1 回だけ送る。その後は、何回合図が来ても増えない', async (t) => {
  const w = await world(t, 'ask');
  await w.f.engine.receive('instagram', [comment()]);
  await w.later(); await w.later();
  assert.equal(w.sends(), 0);
  assert.equal(w.f.events()[0].status, 'received');
  assert.deepEqual(w.requests().map((r) => [r.source, r.category, r.state]), [['noah-sns', 'send', 'waiting']]);
  assert.equal(w.pushes.length, 1);
  // 相手の名前・受け取った文・送る文は、任せ方の表に入らない。
  for (const secret of ['hanako', '料金', 'DM を送りました']) assert.ok(!JSON.stringify(w.requests()).includes(secret));
  await w.answer(w.requests()[0]);
  assert.equal((await w.later()).processed, 1);
  assert.equal(w.sends(), 1);
  assert.deepEqual([w.f.events()[0].status, w.requests()[0].state], ['sent', 'used']);
  await w.later();
  assert.equal(w.sends(), 1);
});

void test('たずねる: 「やめる」・24 時間の期限の後・ルールを直した後は、前の許可で送らない', async (t) => {
  const deny = await world(t, 'ask');
  await deny.f.engine.receive('instagram', [comment()]);
  await deny.answer(deny.requests()[0], 'deny');
  await deny.later();
  assert.deepEqual([deny.sends(), deny.f.events()[0].status, deny.f.events()[0].skip_reason], [0, 'skipped', 'trust']);
  const late = await world(t, 'ask');
  await late.f.engine.receive('instagram', [comment()]);
  await late.answer(late.requests()[0]);
  await late.later(25 * HOUR);
  assert.deepEqual([late.sends(), late.f.events()[0].status], [0, 'skipped']);
  const edited = await world(t, 'ask');
  await edited.f.engine.receive('instagram', [comment()]);
  await edited.answer(edited.requests()[0]);
  edited.f.sql.exec("UPDATE noah_sns_rules SET state = 'stopped'");
  await edited.f.rule(fixedSpec({ writing: { ...fixedSpec().writing, replyTexts: ['別の文です。'] } }));
  await edited.later();
  assert.equal(edited.sends(), 0);
  assert.deepEqual(edited.requests().map((r) => r.state), ['approved', 'waiting']);
});

void test('知らせる: 待たずに 1 回送り、行 1・合図 1。任せる: 待たずに送り、行 0・合図 0', async (t) => {
  for (const [level, rows] of [['tell', 1], ['trust', 0]]) {
    const w = await world(t, level);
    await w.f.engine.receive('instagram', [comment()]);
    assert.deepEqual([w.sends(), w.requests().length, w.pushes.length], [1, rows, rows]);
  }
});

void test('待ちの間に「任せる」へ変えたら、次の合図で送る。コメントと DM の両方を返すルールは、1 回だけ聞く', async (t) => {
  const both = fixedSpec({ action: 'reply+dm', writing: { ...fixedSpec().writing, dmTexts: ['受け取りました。'] } });
  const w = await world(t, 'ask', both);
  await w.f.engine.receive('instagram', [comment()]);
  assert.equal(w.requests().length, 1);
  await w.post({ action: 'set', category: 'send', level: 'trust', revision: 1 });
  await w.later();
  assert.deepEqual(w.f.fake.calls.send.map((c) => c.action), ['reply', 'dm']);
});

void test('上限に当たっている返事は、本人に聞かない。任せ方を読めない間は送らず、読めるようになったら送る', async (t) => {
  const w = await world(t, 'trust', fixedSpec({ limits: { daily: 1, perActorHours: 24 } }));
  await w.f.engine.receive('instagram', [comment()]);
  await w.post({ action: 'set', category: 'send', level: 'ask', revision: 1 });
  await w.f.engine.receive('instagram', [comment({ id: 'c2', actorId: 'u2' })]);
  assert.equal(w.requests().length, 0);
  assert.equal(w.f.events()[1].skip_reason, 'daily');
  const down = await world(t, 'trust'), real = down.box.trust;
  down.box.trust = createSnsTrust({ pass: async () => { throw new Error('D1'); } });
  await down.f.engine.receive('instagram', [comment()]);
  assert.equal(down.sends(), 0);
  down.box.trust = real;
  await down.later();
  assert.equal(down.sends(), 1);
});

void test('許可を待つ出来事が合図 1 回の件数より多くても、ほかの出来事は次の合図で処理される', async (t) => {
  const w = await world(t, 'ask', fixedSpec(), { waitUntil: () => {} });
  for (let i = 0; i < 25; i += 1) await w.f.engine.receive('instagram', [comment({ id: `w${i}`, actorId: `u${i}` })]);
  await w.later(); await w.later(MIN);
  assert.equal(w.requests().length, 25);
  const seen = [], real = w.box.trust;
  w.box.trust = async (input) => { seen.push(input.eventId); return real(input); };
  // 25 件とも、また取れる時刻になっている。それでも、新しい 1 件が先に見られる。
  w.f.advance(10 * MIN);
  await w.f.store.insertEvent({ id: '99999999-0000-4000-8000-000000000001', ownerId: OWNER, provider: 'instagram', accountId: 'acct1', eventKey: 'instagram:comment:new', kind: 'comment', actorId: 'new', targetRef: 'new', occurredAt: w.f.time(), pendingCipher: 'x' });
  w.f.advance(MIN);
  await w.f.engine.tick();
  assert.equal(w.f.sql.prepare("SELECT status FROM noah_sns_events WHERE event_key = 'instagram:comment:new'").get().status, 'skipped');
  assert.ok(seen.length > 0);
});

// ---- 足し忘れると落ちる試験 ----
const token = { accessToken: 'synthetic-token', channelAccessToken: 'synthetic-token', channelSecret: 'x'.repeat(32), emailAddress: 'me@example.com', inboundToken: 'x'.repeat(32) };
/** つなぎ役ごとの、送れる見本（する事 → 出来事）。送れるつなぎ役を足したら、ここにも足す。 */
const SAMPLES = {
  instagram: { reply: { kind: 'comment' }, dm: { kind: 'dm' } },
  threads: { reply: { kind: 'reply' } },
  x: { reply: { kind: 'reply' }, dm: { kind: 'dm' } },
  youtube: { reply: { kind: 'comment', postRef: '55' } },
  line: { dm: { kind: 'dm', replyToken: 'r' } },
  slack: { dm: { kind: 'dm', targetRef: 'C1:1700000000.000100' } },
  mail: { reply: { kind: 'mail', actorId: 'you@example.com' } },
};

void test('全部のつなぎ役: 許した道でだけ通信する。別の道・投稿の道だけを許した時と、名前を言わない通信は 0 回', async () => {
  const adapters = noahSnsAdapters(async () => true);
  for (const adapter of Object.values(adapters)) {
    const samples = SAMPLES[adapter.provider] ?? {};
    assert.deepEqual(Object.keys(samples).sort((a, b) => a.localeCompare(b)), [...adapter.capabilities.actions].sort((a, b) => a.localeCompare(b)), `${adapter.provider}: 送る見本が無い`);
    for (const [action, over] of Object.entries(samples)) {
      const event = { provider: adapter.provider, accountId: '10', eventKey: `${adapter.provider}:k`, actorId: '20', actorName: '', text: 'x', targetRef: '30', postRef: '', parentRef: '', shares: [], occurredAt: Date.now() - 1000, isSelf: false, isEcho: false, ...over };
      const send = async (granted) => {
        let calls = 0;
        const fetch = async () => { calls += 1; return Response.json({ id: '1', data: { id: '1', dm_event_id: '1' }, message_id: '1', ok: true, ts: '1' }); };
        const result = await adapter.send({ action, account: { ownerId: OWNER, provider: adapter.provider, accountId: '10', username: 'me', token }, event, text: 'ありがとう' }, noahSnsSendDeps(fetch, granted)).catch(() => ({ ok: false }));
        return [result.ok, calls > 0];
      };
      const path = noahSnsOutboundPath(action), others = Object.keys(NOAH_OUTBOUND_TRUST).filter((p) => p !== path);
      assert.ok(Array.isArray(NOAH_OUTBOUND_TRUST[path]), path);
      assert.deepEqual(await send([path]), [true, true], `${adapter.provider} ${action}`);
      assert.deepEqual(await send(others), [false, false], `${adapter.provider} ${action}: 許していない道で通信した`);
    }
  }
});

void test('本体は、つなぎ役に裸の通信を渡さない。道の名前を言わない送信は、任せ方が閉じていても 0 回', async (t) => {
  let given;
  const f = snsFixture(t, { adapterOver: { send: async (_input, deps) => { given = deps; await deps.fetch('https://example.com', { method: 'POST' }); return { ok: true, externalId: 'x' }; } } });
  await f.connect(); await f.rule();
  await f.engine.receive('instagram', [comment()]);
  assert.equal(f.fetchCalls.length, 0);
  assert.equal(f.events()[0].status, 'failed');
  await assert.rejects(given.outbound('sns.post')('https://example.com'), /outbound-path/);
  assert.equal(f.fetchCalls.length, 0);
});

/** SNS・連絡手段・売り場の、外から書ける API の場所。 */
const WRITE_HOSTS = /graph\.(?:instagram|threads|facebook)\.|api\.(?:x|twitter)\.com|(?:youtube|gmail)\.googleapis\.com|slack\.com\/api|api\.line\.me|tiktokapis\.com|tiktok\.com\/open|ebay\.com|discord\.com\/api|api\.telegram\.org|bsky\.social|api\.linkedin\.com|api\.pinterest\.com|api\.tumblr\.com/u;
/** 文や物を人に出さない書き込み（つなぐ時の鍵の交換と、知らせの登録）。 */
const SETUP_ONLY = /oauth|\btokenEndpoint\b|\/activity\/subscriptions|subscribed_apps/u;
/** 一覧で「対象外」の道だけを持つファイル。 */
const EXCLUDED_FILES = { 'noah-resale-provider.ts': ['resale.purchase', 'resale.publish'] };
/** ソースの中の、書き込み（POST・PUT・PATCH・DELETE）の呼び出しのうち、道の名前を言っていない物。 */
function unnamedWrites(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//gu, '');
  if (!WRITE_HOSTS.test(code)) return [];
  return [...code.matchAll(/['"](?:POST|PUT|PATCH|DELETE)['"]/gu)].flatMap(({ index }) => {
    const head = code.slice(0, index), start = Math.max(head.lastIndexOf('await '), head.lastIndexOf('return '));
    const call = code.slice(start, index), path = /noahSnsOutbound\('([^']+)', deps\)/u.exec(call)?.[1];
    if (path) return Array.isArray(NOAH_OUTBOUND_TRUST[path]) ? [] : [call];
    return SETUP_ONLY.test(call) ? [] : [call];
  });
}

void test('SNS・売り場の API へ書く所は、全部、一覧の道の名前を言っている（言っていない書き込みを足すと落ちる）', () => {
  const dir = new URL('../lib/', import.meta.url);
  let named = 0;
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.ts') && !name.includes('.generated.'))) {
    const source = readFileSync(new URL(file, dir), 'utf8');
    const excluded = EXCLUDED_FILES[file];
    if (excluded) { for (const path of excluded) assert.ok(NOAH_OUTBOUND_TRUST[path].excluded, path); continue; }
    assert.deepEqual(unnamedWrites(source), [], file);
    named += source.match(/noahSnsOutbound\('/gu)?.length ?? 0;
  }
  assert.ok(named >= 9, '調べる形が、今ある送信を拾えていない');
  // 調べる形そのものの確かめ: 名前の無い投稿・対象外の名前を使った投稿は、拾う。
  const post = (fetcher) => `const api = 'https://api.x.com/2'; const r = await providerJson(${fetcher}, \`\${api}/tweets\`, { method: 'POST' });`;
  assert.equal(unnamedWrites(post('fetch')).length, 1);
  assert.equal(unnamedWrites(post("noahSnsOutbound('resale.publish', deps)")).length, 1);
  assert.equal(unnamedWrites(post("noahSnsOutbound('sns.post', deps)")).length, 0);
});

void test('対象外の売り場の道は、このパソコンの所有者だけの入口からしか動かない', () => {
  const route = readFileSync(new URL('../app/api/noah/resale/route.ts', import.meta.url), 'utf8');
  assert.match(route, /'localhost', '127\.0\.0\.1', '\[::1\]'/u);
  assert.match(route, /user !== 'local-preview:rockstar-owner'/u);
});

void test('組み立て: NOAH_TRUST が閉じている時は、SNS の本体に任せ方を渡さない。開いている時だけ渡す', () => {
  const build = (service) => {
    let given;
    const stub = new Proxy({}, { get: () => () => undefined });
    const real = new Map([
      ['cloudflare:workers', { env: {}, waitUntil: () => {} }],
      ['./noah-sns-engine', { createNoahSnsEngine: (d) => { given = d; return {}; } }],
      ['./noah-sns-trust.ts', { createSnsTrust }],
      ['./noah-trust-server.ts', { noahTrustService: () => service }],
    ]);
    loadRouteFixture(new URL('../lib/noah-sns-server.ts', import.meta.url), { has: () => true, get: (name) => real.get(name) ?? stub }).noahSnsService();
    return given;
  };
  assert.ok(!('trust' in build(closedNoahTrust())));
  assert.equal(typeof build({ open: true, pass: async () => ({ decision: 'run' }) }).trust, 'function');
});
