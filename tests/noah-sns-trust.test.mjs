// SNS の返事と、本人の任せ方のつなぎ（W-noah-trust-notify-2）。偽のつなぎ役・偽の知らせ・手元の記憶の中の D1 だけで確かめる。本物の SNS へは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { snsFixture, comment, fixedSpec, OWNER } from './fixtures/noah/sns.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { NOAH_OUTBOUND_TRUST } from '../lib/noah-hands.ts';
import { noahSnsAdapters } from '../lib/noah-sns-adapters.ts';
import { createSnsTrust, noahSnsOutbound, noahSnsOutboundPath, noahSnsSendDeps } from '../lib/noah-sns-trust.ts';
import { createYouTubeAdapter } from '../lib/noah-sns-youtube.ts';
import { xSnsBudget, xSnsBudgetRelease, youTubeSnsQuota } from '../lib/noah-sns-provider-quota.ts';
import { closedNoahTrust, createNoahTrustService } from '../lib/noah-trust-api.ts';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', MIN = 60_000, HOUR = 60 * MIN;

/** SNS の土台 + 本物の任せ方。level は、本人が「応募・返信・納品を送る」に選んだ段。 */
async function world(t, level, spec = fixedSpec(), over = {}) {
  const box = /** @type {{ trust?: any }} */ ({});
  // 偽のつなぎ役も、本物と同じく、道の名前を言って外へ書く。通った時だけ、送った数に入れる。
  const adapterOver = { send: async ({ action, text }, deps) => {
    try { await noahSnsOutbound(noahSnsOutboundPath(action), deps)('https://sns.test/send', { method: 'POST' }); } catch (error) { if (error.message !== 'no network in tests') throw error; }
    f.fake.calls.send.push({ action, text });
    return { ok: true, externalId: `ext-${f.fake.calls.send.length}` };
  }, ...over.adapterOver };
  const f = snsFixture(t, { ...over, adapterOver, trust: (input) => box.trust(input) });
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
  // 止めた・直した後は、待っていた分を送らない（R-eve-sns-extension-09。受入の条件 9「止めた後の送信が 0 件」）。新しいルールで聞き直しもしない。
  assert.deepEqual(edited.requests().map((r) => r.state), ['approved']);
  assert.notEqual(edited.f.events()[0].status, 'received');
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

void test('答えの出ていない待ちが 300 件あっても、合図は取り直さない。許可した 1 件は、次の合図で送る', async (t) => {
  const w = await world(t, 'ask');
  const owners = [];
  for (let o = 0; o < 6; o += 1) {
    const ownerId = `owner-${o}`, accountId = `many${o}`;
    owners.push(ownerId);
    w.f.sql.prepare("INSERT INTO noah_trust_settings (owner_id, category, level, revision, updated_at) VALUES (?, 'send', 'ask', 1, 1)").run(ownerId);
    await w.f.connect({ ownerId, accountId }); await w.f.rule(fixedSpec({ limits: { daily: 500, perActorHours: 24 } }), { ownerId, accountId });
    for (let i = 0; i < 50; i += 1) await w.f.engine.receive('instagram', [comment({ id: `m${o}-${i}`, accountId, actorId: `u${i}` })]);
  }
  await w.f.engine.receive('instagram', [comment()]);
  assert.equal(w.requests().filter((r) => r.state === 'waiting').length, 301);
  const seen = [], real = w.box.trust;
  w.box.trust = async (input) => { seen.push(input.eventId); return real(input); };
  for (let i = 0; i < 3; i += 1) await w.later(MIN);
  assert.equal(seen.length, 0);
  const row = w.requests().find((r) => r.owner_id === OWNER);
  await w.answer(row);
  await w.later(MIN);
  assert.deepEqual(seen, [row.source_ref]);
  assert.equal(w.sends(), 1);
  assert.ok(owners.every((id) => w.requests().filter((r) => r.owner_id === id).every((r) => r.state === 'waiting')));
});

void test('任せ方を読めずに待つ出来事が合図 1 回の件数より多くても、ほかの出来事は次の合図で処理される', async (t) => {
  const w = await world(t, 'ask');
  w.box.trust = async () => 'wait';
  for (let i = 0; i < 25; i += 1) await w.f.engine.receive('instagram', [comment({ id: `w${i}`, actorId: `u${i}` })]);
  assert.equal(w.f.events().filter((e) => e.status === 'received').length, 25);
  w.f.advance(10 * MIN);
  // 25 件とも取れる時刻。それでも、まだ取っていない新しい 1 件が先に見られる（中身が読めない見本なので、飛ばした記録になる）。
  await w.f.store.insertEvent({ id: '99999999-0000-4000-8000-000000000001', ownerId: OWNER, provider: 'instagram', accountId: 'acct1', eventKey: 'instagram:comment:new', kind: 'comment', actorId: 'new', targetRef: 'new', occurredAt: w.f.time(), pendingCipher: 'x' });
  await w.later(MIN);
  assert.equal(w.f.sql.prepare("SELECT status FROM noah_sns_events WHERE event_key = 'instagram:comment:new'").get().status, 'skipped');
});

void test('待った後にルールを止めて作り直したら、待っていた分は送らずに終わる。その後に来た出来事だけを、新しいルールで聞き、その許可で送る', async (t) => {
  const w = await world(t, 'ask');
  await w.f.engine.receive('instagram', [comment()]);
  w.f.advance(MIN);
  w.f.sql.prepare("UPDATE noah_sns_rules SET state = 'stopped', updated_at = ?").run(w.f.time());
  await w.f.rule(fixedSpec({ writing: { ...fixedSpec().writing, replyTexts: ['別の文です。'] } }));
  await w.later(MIN);
  assert.deepEqual([w.f.events()[0].status, w.requests().length], ['no_rule', 1], '次の合図で、待ったままにせず終える');
  await w.answer(w.requests()[0]); await w.later(MIN);
  assert.equal(w.sends(), 0);
  await w.f.engine.receive('instagram', [comment({ id: 'c2', actorId: 'u2' })]);
  assert.equal(w.requests().length, 2);
  await w.answer(w.requests()[1]);
  await w.later(MIN);
  assert.deepEqual(w.f.fake.calls.send.map((c) => c.text), ['別の文です。']);
});

void test('送る前の確かめで落ちた返事: 任せ方の行 0・合図 0。文の守り・予算・トークン・SNS の枠・送る直前の確かめ', async (t) => {
  const metered = { capabilities: { triggers: ['comment', 'dm'], actions: ['reply', 'dm'], replyMaxChars: 300, dmMaxBytes: 1000, replyAllowsLinks: false, pricing: 'metered', pollEveryMs: null } };
  const cases = [
    ['guard', { adapterOver: { capabilities: { ...metered.capabilities, pricing: 'free', replyMaxChars: 1 } } }],
    ['budget', { adapterOver: metered, budget: { check: async () => ({ ok: false, reason: 'budget' }) } }],
    ['token-unavailable', {}, (w) => w.f.sql.exec("UPDATE noah_sns_accounts SET token_cipher = 'broken'")],
    ['quota', { adapterOver: { send: async () => ({ ok: false, status: 429, code: 'quota' }) } }],
    ['no-token', { adapterOver: { send: async () => ({ ok: false, status: 401, code: 'no-token' }) } }],
    ['authorize', {}, (w) => w.f.sql.exec("UPDATE noah_sns_rules SET snapshot_sha256 = '" + 'a'.repeat(64) + "'")],
  ];
  for (const level of ['ask', 'tell']) for (const [reason, over, spoil] of cases) {
    const w = await world(t, level, fixedSpec(), over);
    spoil?.(w);
    await w.f.engine.receive('instagram', [comment()]);
    const [event] = w.f.events();
    assert.equal(event.skip_reason ?? event.error_code, reason);
    assert.deepEqual([w.requests().length, w.pushes.length, w.sends()], [0, 0, 0], JSON.stringify([level, reason]));
  }
});

void test('待つ間は、取った予算を返す。許可の後の送信が失敗しても、送り直さない', async (t) => {
  let used = 0, calls = 0;
  const capabilities = { triggers: ['comment', 'dm'], actions: ['reply', 'dm'], replyMaxChars: 300, dmMaxBytes: 1000, replyAllowsLinks: false, pricing: 'metered', pollEveryMs: null };
  const w = await world(t, 'ask', fixedSpec(), {
    budget: { check: async () => { used += 1; return { ok: true }; }, release: async () => { used -= 1; } },
    adapterOver: { capabilities, send: async ({ action }, deps) => {
      try { await noahSnsOutbound(noahSnsOutboundPath(action), deps)('https://sns.test/send', { method: 'POST' }); } catch (error) { if (error.message === 'no network in tests') calls += 1; }
      return { ok: false, status: 503, code: 'x-send' };
    } },
  });
  await w.f.engine.receive('instagram', [comment()]);
  assert.deepEqual([used, calls, w.f.events()[0].status], [0, 0, 'received']);
  await w.answer(w.requests()[0]);
  await w.later(MIN); await w.later(); await w.later();
  assert.deepEqual([used, calls, w.f.events()[0].status, w.requests()[0].state], [1, 1, 'failed', 'used']);
});

void test('YouTube と X の枠: 任せ方が止めた時は、取った分だけを返す', async (t) => {
  const f = snsFixture(t);
  f.sql.exec(readFileSync(new URL('../drizzle/0079_noah_sns_provider_controls.sql', import.meta.url), 'utf8'));
  const totals = () => f.sql.prepare('SELECT sum(used) AS n FROM noah_sns_provider_quota').get().n;
  assert.equal(await xSnsBudget(f.db, f.time)(OWNER), true);
  assert.equal(totals(), 2);
  await xSnsBudgetRelease(f.db, f.time)(OWNER); await xSnsBudgetRelease(f.db, f.time)(OWNER);
  assert.equal(totals(), 0);
  const adapter = createYouTubeAdapter(youTubeSnsQuota(f.db, f.time));
  const event = { ...comment(), provider: 'youtube', accountId: '10', targetRef: '30', postRef: '55' }, account = { ownerId: OWNER, provider: 'youtube', accountId: '10', username: 'me', token: { accessToken: 'synthetic-token' } };
  let calls = 0;
  const send = (open) => adapter.send({ action: 'reply', account, event, text: 'ありがとう' }, noahSnsSendDeps(async () => { calls += 1; return Response.json({ id: '1' }); }, ['sns.reply'], async () => open));
  assert.equal((await send(false)).ok, false);
  assert.deepEqual([calls, totals()], [0, 0]);
  assert.equal((await send(true)).ok, true);
  assert.deepEqual([calls, totals()], [1, 51]);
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

/** Noah 自身と、実在しない名前（.invalid・.internal）のほかの、https の相手の名前。 */
const OUTSIDE_HOST = /https:\/\/(?!avoado\.si\b|[\w.-]+\.(?:invalid|internal)\b)[\w-]+(?:\.[\w-]+)+/u;
/** 文や物を人に出さない書き込み（つなぐ時の鍵の交換と、知らせの登録）。 */
const SETUP_ONLY = /oauth|\btokenEndpoint\b|\/activity\/subscriptions|subscribed_apps/u;
/**
 * 外の相手へ書くが、本人の代わりに人へ出す道ではないファイルと、その中の書き込みの数。ここに無い所へ足すと落ちる。数が増えても落ちる。
 * excluded は、一覧（NOAH_OUTBOUND_TRUST）で「対象外」の道。why は、任せ方の種類に当たらない理由。
 */
const ALLOWED = {
  'noah-resale-provider.ts': { writes: 5, excluded: ['resale.purchase', 'resale.publish'] },
  'agent-control-plane.ts': { writes: 1, why: '開発の道具へ仕事を頼む' },
  'esimgo-provider.ts': { writes: 2, why: '運営が回線の会社へ注文する' },
  'llm-providers.ts': { writes: 6, why: 'モデルに文を作らせる' },
  'eve-browser-session.ts': { writes: 3, why: '連携を許可した PC への状態確認・推論、OpenRouter の認証交換と文章生成。人への投稿や配信はしない' },
  'eve-live-online.ts': { writes: 1, why: '本人が同意した音声通話の接続情報をOpenAIと交換する。人への送信や公開投稿はしない' },
  'eve-telegram-bot.ts': { writes: 1, why: '専用Botに届いた本人の個人DMの中で確認・回答する。第三者への送信や公開投稿はしない' },
  'noah-eve.ts': { writes: 1, why: 'モデルに文を作らせる' },
  'noah-registration-native.ts': { writes: 1, why: '登録の実行。手から来る時は registration.start、画面から来る時は本人が押す' },
  'noah-revenue-pack.ts': { writes: 1, why: 'モデルに文を作らせる' },
  'research-ai.ts': { writes: 1, why: 'モデルに文を作らせる' },
  'sky-free-cloud.ts': { writes: 1, why: 'モデルに文を作らせる' },
  'sky-linux-billing.ts': { writes: 5, why: '運営の決済' },
  'sky-stripe.ts': { writes: 7, why: '運営の決済' },
};
/** ソースの中の、書き込み（POST・PUT・PATCH・DELETE）の呼び出しのうち、道の名前を言っていない物。 */
function unnamedWrites(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*\/\/.*$/gmu, '');
  if (!OUTSIDE_HOST.test(code)) return [];
  // 呼び出しの引数の形だけを見る（受けた要求の方法を比べる \`=== 'POST'\` と、方法の一覧の配列は見ない）。
  return [...code.matchAll(/(?:method:\s*(?:[^,'"{}]*\?\s*)?|,\s*)['"](?:POST|PUT|PATCH|DELETE)['"](?!\s*\])/gu)].flatMap(({ index }) => {
    const head = code.slice(0, index), start = Math.max(head.lastIndexOf('await '), head.lastIndexOf('return '));
    const call = code.slice(start, index), path = /noahSnsOutbound\('([^']+)', deps\)/u.exec(call)?.[1];
    if (path) return Array.isArray(NOAH_OUTBOUND_TRUST[path]) ? [] : [call];
    return SETUP_ONLY.test(call) ? [] : [call];
  });
}
const LIB = new URL('../lib/', import.meta.url);
void test('Eve のブラウザー連携から書ける先は手元の窓口、認証交換、文章生成だけ', () => {
  const source = readFileSync(new URL('eve-browser-session.ts', LIB), 'utf8');
  const writes = unnamedWrites(source);
  assert.equal(writes.length, 3);
  assert.match(writes[0], /fetcher\(PC \+ path,/u);
  assert.match(writes[1], /fetcher\(ROUTER \+ '\/auth\/keys',/u);
  assert.match(writes[2], /fetcher\(ROUTER \+ '\/chat\/completions',/u);
  assert.ok(source.includes("const PC = 'http://127.0.0.1:49732'"));
  assert.ok(source.includes("const ROUTER = 'https://openrouter.ai/api/v1'"));
  assert.ok(source.includes("path: '/status'|'/ask'"));
});
void test('Eveのオンライン音声は固定の接続先だけに送信し、転送を拒否する', () => {
  const source = readFileSync(new URL('eve-live-online.ts', LIB), 'utf8');
  assert.deepEqual(unnamedWrites(source).map(call => call.trim()), ['await fetcher(EVE_LIVE_ONLINE_ENDPOINT, {']);
  assert.ok(source.includes("const EVE_LIVE_ONLINE_ENDPOINT = 'https://api.openai.com/v1/live/sessions' as const;"));
  assert.ok(source.includes("redirect: 'error'"));
});
void test('EveのTelegramは専用のBot APIで個人DMへの応答だけを行う', () => {
  const source = readFileSync(new URL('eve-telegram-bot.ts', LIB), 'utf8');
  assert.ok(source.includes("const API_ORIGIN = 'https://api.telegram.org'"));
  assert.ok(unnamedWrites(source)[0].includes('fetcher(`${API_ORIGIN}/bot${token}/${method}`,'));
  assert.deepEqual([...source.matchAll(/await request\(token, fetcher, ([^,]+),/gu)].map((match) => match[1]),
    ["'sendMessage'", "'editMessageText'", "'answerCallbackQuery'"]);
  assert.ok(source.includes("redirect: 'error'"));
});
const sources = () => readdirSync(LIB).filter((name) => name.endsWith('.ts') && !name.includes('.generated.')).map((file) => [file, readFileSync(new URL(file, LIB), 'utf8')]);

void test('外の相手へ書く所は、全部、一覧の道の名前を言っているか、許す物の一覧にある（知らない相手への書き込みを足すと落ちる）', () => {
  let named = 0;
  for (const [file, source] of sources()) {
    const allowed = ALLOWED[file], found = unnamedWrites(source);
    if (allowed) {
      assert.equal(found.length, allowed.writes, `${file}: 書き込みの数が変わった`);
      for (const path of allowed.excluded ?? []) assert.ok(NOAH_OUTBOUND_TRUST[path].excluded, path);
      assert.ok(allowed.excluded || allowed.why, file);
    } else assert.deepEqual(found, [], file);
    named += source.match(/noahSnsOutbound\('/gu)?.length ?? 0;
  }
  assert.ok(named >= 9, '調べる形が、今ある送信を拾えていない');
  // 調べる形そのものの確かめ: 名前の無い投稿・知らない相手・対象外の名前を使った投稿は、拾う。
  const post = (fetcher, host = 'api.x.com/2') => `const api = 'https://${host}'; const r = await providerJson(${fetcher}, \`\${api}/tweets\`, { method: 'POST' });`;
  assert.equal(unnamedWrites(post('fetch')).length, 1);
  assert.equal(unnamedWrites(post('fetch', 'new-sns.example')).length, 1);
  assert.equal(unnamedWrites(post("noahSnsOutbound('resale.publish', deps)")).length, 1);
  assert.equal(unnamedWrites(post("noahSnsOutbound('sns.post', deps)")).length, 0);
});

void test('つないだ道具を呼ぶ所は、知っている所だけ。対象外の理由にある守りが、コードにある', () => {
  const callers = sources().filter(([, source]) => /\bnoahMcpCall\(/u.test(source)).map(([file]) => file);
  assert.deepEqual(new Set(callers), new Set(['noah-mouth-mcp-remote.ts', 'noah-ask.ts', 'noah-provider-mcp.ts', 'sky-purchase-connection.ts']));
  const lib = Object.fromEntries(sources());
  assert.match(lib['noah-provider-runtime.ts'], /if \(!input\.confirm\)\s*return reject\(/u);
  assert.equal(lib['noah-provider-runtime.ts'].match(/deps\.authorizeAction\?\.\(/gu).length, 3);
  assert.equal(lib['noah-ask.ts'].match(/deps\.authorizeAction\?\.\(/gu).length, 2);
  assert.match(lib['sky-purchase-connection.ts'], /tools\.filter\(tool => tool\.readOnly\)/u);
});

void test('対象外の売り場の道は、このパソコンの所有者だけの入口からしか動かない', () => {
  const route = readFileSync(new URL('../app/api/noah/resale/route.ts', import.meta.url), 'utf8');
  assert.match(route, /'localhost', '127\.0\.0\.1', '\[::1\]'/u);
  assert.match(route, /user !== 'local-preview:rockstar-owner'/u);
});

void test('組み立て: NOAH_TRUST が閉じている時は、SNS の本体に任せ方を渡さない。開いている時だけ渡す', () => {
  const build = (service) => {
    let given, posts;
    const stub = new Proxy({}, { get: () => () => undefined });
    const real = new Map([
      ['cloudflare:workers', { env: {}, waitUntil: () => {} }],
      ['./noah-sns-engine', { createNoahSnsEngine: (d) => { given = d; return {}; } }],
      ['./noah-sns-trust.ts', { createSnsTrust }],
      ['./noah-trust-server.ts', { noahTrustService: () => service }],
      ['./noah-sns-posts', { createNoahSnsPosts: (d) => { posts = d; return {}; } }],
      ['./noah-sns-model.ts', { noahSnsWriters: () => ({}) }],
    ]);
    loadRouteFixture(new URL('../lib/noah-sns-server.ts', import.meta.url), { has: () => true, get: (name) => real.get(name) ?? stub }).noahSnsService();
    assert.equal(posts.trust, given.trust, '返事と予約投稿は、同じ 1 つの門を使う');
    return given;
  };
  assert.ok(!('trust' in build(closedNoahTrust())));
  assert.equal(typeof build({ open: true, pass: async () => ({ decision: 'run' }) }).trust, 'function');
});
