// SNS の拡張の試験の土台（task 231）。D1 の代わりに node:sqlite（手元の記憶の中だけ）。本物の SNS へは 1 件も送らない。
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createNoahSnsStore } from '../../../lib/noah-sns-store.ts';
import { createNoahSnsEngine } from '../../../lib/noah-sns-engine.ts';
import { noahSnsCipher, noahSnsTokenAad } from '../../../lib/noah-sns-accounts.ts';
import { ruleSnapshotSha256, NOAH_SNS_CONFIRMATION } from '../../../lib/noah-sns-core.ts';
import { ownerScopeFor } from '../../../lib/owner-intent.ts';
import { noahSnsOutbound, noahSnsOutboundPath } from '../../../lib/noah-sns-trust.ts';

export const KEY = 'ab'.repeat(32);
export const NOW = Date.UTC(2026, 11, 11, 3, 0, 0); // 日本の 12 時
export const OWNER = 'user-owner-1';
export const LINK = 'https://example.com/menu';

export function d1(sql) {
  const writes = [];
  const db = {
    prepare(query) {
      const statement = {
        query, args: [],
        bind(...args) { return { ...statement, args }; },
        async first() { return sql.prepare(query).get(...this.args) ?? null; },
        async all() { return { results: sql.prepare(query).all(...this.args) }; },
        runSync() {
          if (!/^\s*select/iu.test(query)) writes.push(query);
          const prepared = sql.prepare(query);
          if (/\breturning\b/iu.test(query)) {
            const results = prepared.all(...this.args);
            return { results, meta: { changes: results.length } };
          }
          return { results: [], meta: { changes: Number(prepared.run(...this.args).changes) } };
        },
        async run() { return this.runSync(); },
      };
      return statement;
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try { const results = statements.map((s) => s.runSync()); sql.exec('COMMIT'); return results; } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  return { db, writes };
}

const GATE_URL = 'https://sns.test/send';
/** 偽のつなぎ役も、本物と同じく、道の名前を言って外へ書く。門が閉じていれば例外になる（偽の通信の「no network」は、通った印）。 */
export async function throughGate(action, deps) {
  try { await noahSnsOutbound(noahSnsOutboundPath(action), deps)(GATE_URL, { method: 'POST' }); } catch (error) { if (error.message !== 'no network in tests') throw error; }
}

/** 偽のつなぎ役（インスタと同じ能力の表）。send と poll の呼び出しを数える。 */
export function fakeAdapter(over = {}) {
  const calls = { send: [], poll: 0 };
  const results = [];
  const adapter = {
    provider: 'instagram', label: 'Instagram',
    capabilities: { triggers: ['comment', 'dm'], actions: ['reply', 'dm'], replyMaxChars: 300, dmMaxBytes: 1000, replyAllowsLinks: false, pricing: 'free', pollEveryMs: 300000 },
    ready: () => ({ ok: true }),
    verifySignature: async () => true,
    parseWebhook: () => [],
    canSend(action, event, now) {
      const age = now - event.occurredAt;
      if (action === 'reply') return event.kind === 'comment' ? { ok: true } : { ok: false, reason: 'no-reply' };
      if (event.kind === 'comment') return age <= 7 * 86400000 ? { ok: true } : { ok: false, reason: 'window' };
      return age <= 24 * 3600000 ? { ok: true } : { ok: false, reason: 'window' };
    },
    async send(input, deps) { await throughGate(input.action, deps); calls.send.push({ action: input.action, text: input.text, target: input.event.targetRef, token: input.account.token }); return results.shift() ?? { ok: true, externalId: `ext-${calls.send.length}` }; },
    pollEvents: [],
    async poll() { calls.poll += 1; return adapter.pollEvents; },
    ...over,
  };
  return { adapter, calls, results };
}

export const comment = (over = {}) => ({ provider: 'instagram', accountId: 'acct1', kind: 'comment', eventKey: `instagram:comment:${over.id ?? 'c1'}`, actorId: 'u1', actorName: 'hanako', text: '料金を教えて', targetRef: over.id ?? 'c1', postRef: 'm1', parentRef: '', shares: [], occurredAt: NOW, isSelf: false, isEcho: false, ...over, id: undefined });
export const dm = (over = {}) => ({ provider: 'instagram', accountId: 'acct1', kind: 'dm', eventKey: `instagram:dm:${over.mid ?? 'mid1'}`, actorId: 'u1', actorName: '', text: 'こんにちは', targetRef: 'u1', postRef: '', parentRef: '', shares: [], occurredAt: NOW, isSelf: false, isEcho: false, ...over, mid: undefined });

export const fixedSpec = (over = {}) => ({
  name: '料金の質問',
  trigger: { kinds: ['comment'], posts: 'all' },
  condition: { keywords: ['料金'], match: 'any', from: 'anyone', hours: null },
  action: 'reply',
  writing: { mode: 'fixed', replyTexts: ['{name}さん、DM を送りました。', 'ありがとうございます。', '{name}さん、ありがとう！'], dmTexts: [], ai: null, links: [LINK], disclose: true },
  limits: { daily: 50, perActorHours: 24 },
  expiresInDays: 180,
  ...over,
});
export const aiSpec = (over = {}) => fixedSpec({
  action: 'dm', trigger: { kinds: ['comment', 'dm'], posts: 'all' }, condition: { keywords: [], match: 'any', from: 'anyone', hours: null },
  writing: { mode: 'ai', replyTexts: [], dmTexts: [], ai: { purpose: '料金を案内する', tone: 'ていねい', mustInclude: '', avoid: ['値引き'], fallbackReply: '', fallbackDm: `料金はこちらです ${LINK}` }, links: [LINK], disclose: true },
  ...over,
});

export function snsFixture(t, { migrate = true, generate, adapterOver = {}, inbox, notify, now, waitUntil, provider = 'instagram', budget, xOptOut, trust, engineDeps = {} } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  if (migrate) {
    const ddl = readFileSync(new URL('../../../drizzle/0076_noah_sns.sql', import.meta.url), 'utf8');
    sql.exec(ddl); sql.exec(ddl); // IF NOT EXISTS なので、2 回当てても壊れない。
  }
  let clock = now ?? NOW;
  const { db, writes } = d1(sql);
  const store = createNoahSnsStore({ db, now: () => clock });
  const cipher = noahSnsCipher(KEY);
  const fake = fakeAdapter({ provider, ...adapterOver });
  const fetchCalls = [];
  // 偽のつなぎ役が門を通る時の通信（throughGate）は、本物の相手への通信として数えない。
  const fetch = async (url) => { if (String(url) !== GATE_URL) fetchCalls.push(String(url)); throw new Error('no network in tests'); };
  let n = 0;
  const notices = [];
  const engine = createNoahSnsEngine({ store, adapters: { [provider]: fake.adapter }, budget, xOptOut, ...(trust ? { trust } : {}), cipher, fetch, now: () => clock, generate, inbox, waitUntil, notify: notify ?? (async (x) => { notices.push(x); }), uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, log: () => {}, ...engineDeps });
  async function connect(over = {}) {
    const owner = over.ownerId ?? OWNER;
    const tokenCipher = await cipher.seal(owner, noahSnsTokenAad(provider, over.accountId ?? 'acct1'), { accessToken: 'synthetic-token' });
    return store.connectAccount({ ownerId: owner, provider, accountId: 'acct1', username: 'shop', tokenCipher, tokenExpiresAt: null, scopes: ['instagram_business_basic'], consentVersion: 'v1', ...over });
  }
  let r = 0;
  async function rule(spec = fixedSpec(), { approve = true, ownerId = OWNER, accountId = 'acct1', expiresAt } = {}) {
    const id = `10000000-0000-4000-8000-${String(++r).padStart(12, '0')}`;
    const base = { provider, accountId, spec };
    const sha = await ruleSnapshotSha256(base);
    let created = await store.createRule({ id, ownerId, provider, accountId, spec, snapshotSha256: sha });
    clock += 1; // 作った順を分ける。
    if (approve) created = await store.setRuleState(ownerId, id, created.revision, { state: 'approved', approval: { ownerScope: await ownerScopeFor(ownerId), snapshotSha256: sha, expiresAt: expiresAt ?? clock + 180 * 86400000, confirmation: NOAH_SNS_CONFIRMATION, approvedAt: clock } });
    return created;
  }
  return {
    sql, db, writes, store, cipher, engine, fake, fetchCalls, notices, connect, rule,
    advance: (ms) => { clock += ms; }, time: () => clock,
    events: () => sql.prepare('SELECT * FROM noah_sns_events ORDER BY received_at, id').all(),
    count: (table) => Number(sql.prepare(`SELECT count(*) AS n FROM ${table}`).get().n),
  };
}
