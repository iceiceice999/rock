// 手（作業票 293）の試験の土台。続けて任せる本体（tests/fixtures/noah/standing.mjs と同じ形）に、手を動かす役をつなぐ。
// D1 の代わりに node:sqlite（手元の記憶の中だけ）。実在の売り場・登録先へは送らない（実行する役は、全部この中の偽物）。
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './sns.mjs';
import { noahSnsCipher } from '../../../lib/noah-sns-accounts.ts';
import { createNoahStandingStore } from '../../../lib/noah-standing-store.ts';
import { createNoahStandingEngine } from '../../../lib/noah-standing-engine.ts';
import { NOAH_STANDING_CIPHER_INFO, standingTimerAad } from '../../../lib/noah-standing-contract.ts';
import { createNoahHandsStore } from '../../../lib/noah-hands-store.ts';
import { createNoahHandsRunner } from '../../../lib/noah-hands-runner.ts';
import { handDesignDigest, handMonthsLater, NOAH_MANDATE_TEXT_VERSION } from '../../../lib/noah-hands.ts';
import { mandateScopeInput, mandateScopeStatement } from '../../../lib/noah-hand-terms.ts';
import { SKEY, NOW, OWNER, OTHER, AGENT, AGENT2, CONN, DIGEST, PLAN, MIN, HOUR, DAY } from './standing.mjs';

export { NOW, OWNER, OTHER, AGENT, AGENT2, CONN, DIGEST, PLAN, MIN, HOUR, DAY };
export const HANDS = ['earn.sources.read', 'registration.start', 'earn.proposal.send'];
export const PLAN_H = { ...PLAN, hands: HANDS };
/** 本人情報の値（どこにも出てはいけない）。 */
export const SECRETS = ['山田太郎', '東京都千代田区1-1', '1234567', 'PASSPORT-X99'];
export const PROPOSAL_TEXT = ('はじめまして。CSVの整形と検査をお受けします。制作にはAIを使い、納品前に当社の担当者が内容を確認します。' +
  '重複の削除、文字コードの統一、列の並べ替えを行い、変更内容の一覧と検査結果を添えて納品します。').repeat(2);
export const proposal = (posting = 'coconala_100', extra = {}) => ({ source: 'coconala-requests', posting, offer: 'csv-cleanup', priceYen: 5000, dueOn: '2026-12-20', text: PROPOSAL_TEXT, ...extra });
export const handLine = (hand, args) => `use: ${hand} || ${JSON.stringify(args)}`;
export const reply = (...lines) => ['今日の分です。', '@@noah', ...lines].join('\n');

export function handsFixture(t, { open = true, rule = () => 'allowed', executors, destination, plan = PLAN_H, hands = true, notify, ownerSetting, registration = async () => ({ attached: true, missing: [] }), trust, ownerSends, held } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  for (const name of ['0083_noah_standing.sql', '0094_noah_hands.sql']) {
    const ddl = readFileSync(new URL(`../../../drizzle/${name}`, import.meta.url), 'utf8');
    sql.exec(ddl); sql.exec(ddl);
  }
  sql.exec(readFileSync(new URL('../../../drizzle/0115_noah_standing_turns.sql', import.meta.url), 'utf8')); // 列を足すだけ（1 回だけ当てる）。
  sql.exec(readFileSync(new URL('../../../drizzle/0116_noah_standing_digest.sql', import.meta.url), 'utf8'));
  let clock = NOW;
  const { db } = d1(sql);
  const store = createNoahStandingStore({ db });
  const handsStore = createNoahHandsStore({ db });
  const cipher = noahSnsCipher(SKEY, NOAH_STANDING_CIPHER_INFO);
  let n = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const agents = new Map([[`${OWNER}:${AGENT}`, { name: '鳩', revision: 1, plan }], [`${OWNER}:${AGENT2}`, { name: '鳩2', revision: 1, plan }], [`${OTHER}:${AGENT}`, { name: '別の人の鳩', revision: 1, plan }]]);
  const rt = { starts: [], jobs: new Map() };
  const runtime = {
    async inspect() { return { connectionId: CONN, connected: true, digest: DIGEST }; },
    async start(owner, input) {
      const record = agents.get(`${owner}:${input.agentId}`);
      const prompt = input.prompt(record.plan);
      rt.starts.push({ owner, agentId: input.agentId, runId: input.runId, prompt, promptVersion: input.promptVersion });
      rt.jobs.set(input.runId, { state: 'queued' });
      return { kind: 'admitted', state: 'queued' };
    },
    async poll(_owner, input) { return rt.jobs.get(input.runId) ?? null; },
  };
  /** 実行する役の呼ばれた記録。 */
  const calls = [];
  const fakeExecutor = (hand, result = { state: 'sent', summary: 'ok' }) => async (ctx, args) => {
    calls.push({ hand, ctx, args });
    const r = typeof result === 'function' ? await result(ctx, args) : result;
    return r;
  };
  const ex = executors ?? {
    'earn.sources.read': fakeExecutor('earn.sources.read', { state: 'sent', summary: '{"id":"coconala_100","title":"CSVの整形","propose":true}' }),
    'registration.start': fakeExecutor('registration.start', { state: 'sent', summary: 'テスト登録先: 登録を頼みました（running）。' }),
    'earn.proposal.send': fakeExecutor('earn.proposal.send', { state: 'sent', summary: '送りました。' }),
  };
  const notices = [], logs = [];
  const runner = createNoahHandsRunner({
    open, store: handsStore, now: () => clock, uuid, executors: ex, rule,
    destination: destination ?? ((hand, id) => (id === 'coconala-requests' ? { level: 'none' } : id === 'test-site' ? { level: 'contact' } : id === 'kyc-site' ? { level: 'document' } : null)),
    registration,
    knownDestinations: () => ['test-site', 'kyc-site'],
    ...(ownerSetting ? { ownerSetting } : {}),
    ...(trust ? { trust } : {}),
    ...(ownerSends ? { ownerSends } : {}),
    ...(held ? { held } : {}),
    log: (line) => logs.push(line),
  });
  const engine = createNoahStandingEngine({
    store, cipher, now: () => clock, uuid, agents: { async get(owner, id) { return agents.get(`${owner}:${id}`) ?? null; } }, runtime,
    closedRuns: async () => true, notify: notify ?? (async (owner, source) => { notices.push({ owner, source }); }), log: (line) => logs.push(line),
    ...(hands ? { hands: runner } : {}),
  });
  async function entrust({ owner = OWNER, agentId = AGENT } = {}) {
    await store.enableAgent({ ownerId: owner, agentId, connectionId: CONN, profileDigest: DIGEST, agentRevision: 1, timeZone: 'Asia/Tokyo', dailyRuns: 12, now: clock });
    const timerId = uuid();
    await store.replaceOwnerSchedule({ id: timerId, ownerId: owner, agentId, dueAt: clock + 30 * DAY - MIN, everyMs: 0, untilAt: null, requestCipher: await cipher.seal(owner, standingTimerAad(agentId, timerId), { text: '仕事を取ってきて' }), now: clock });
  }
  async function agree({ owner = OWNER, agentId = AGENT, hands: list = HANDS, level = 'contact', destinations = ['coconala-requests', 'kyc-site', 'test-site'], future = 'auto', sendsPerDay = 10, signupsPerMonth = 5, mode = 'auto', acks = [], months = 12, revoked = false } = {}) {
    const record = agents.get(`${owner}:${agentId}`);
    const id = uuid();
    // 範囲の表（drizzle/0140）がある時は、入口と同じく、範囲の行を同じまとまりで置く（全部の種類と、金額の上限の初めの値）。
    const scoped = sql.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'noah_hand_mandate_scopes'").get();
    const also = scoped ? [mandateScopeStatement(db, { mandateId: id, scope: mandateScopeInput(undefined, undefined), months, now: clock })] : [];
    await handsStore.agree({ id, ownerId: owner, agentId, designDigest: await handDesignDigest(record.plan), hands: list, level, destinations, future, sendsPerDay, signupsPerMonth, mode, acks, textVersion: NOAH_MANDATE_TEXT_VERSION, agreedAt: clock, expiresAt: handMonthsLater(clock, months) }, also);
    if (revoked) await handsStore.revoke(owner, agentId, clock);
    return id;
  }
  /** 1 回起こして、返事 text を返させ、受け終える。 */
  async function round(text, { owner = OWNER, agentId = AGENT } = {}) {
    await engine.enqueue({ ownerId: owner, agentId, source: 'owner_message', eventKey: `now:${uuid()}`, payload: { at: clock, text: '進めて' } });
    await engine.tick();
    const start = rt.starts.at(-1);
    rt.jobs.set(start.runId, { state: 'returned', text });
    await engine.tick();
    return start;
  }
  /** 読んだ募集を置く（応募の手は、ここに「出してよい」で在る募集にだけ出る）。 */
  const read = (ids, { owner = OWNER, agentId = AGENT, propose = true, floorYen = 3000, at = clock } = {}) =>
    handsStore.putPostings({ ownerId: owner, agentId, source: 'coconala-requests', now: at, postings: ids.map((posting) => ({ posting, propose, floorYen })) });
  const context = (i = rt.starts.length - 1) => JSON.parse(rt.starts[i].prompt.split('\n').find((l) => l.startsWith('Standing context: ')).slice('Standing context: '.length));
  return {
    sql, db, store, handsStore, cipher, engine, runner, rt, agents, calls, notices, logs, uuid, fakeExecutor,
    entrust, agree, round, context, read, set: (ms) => { clock = ms; },
    advance: (ms) => { clock += ms; }, time: () => clock,
    rows: (table, where = '1 = 1', ...args) => sql.prepare(`SELECT * FROM ${table} WHERE ${where}`).all(...args),
    count: (table, where = '1 = 1', ...args) => Number(sql.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get(...args).n),
  };
}
