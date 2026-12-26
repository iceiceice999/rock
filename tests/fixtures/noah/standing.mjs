// 続けて任せる Agent の試験の土台（作業票 290）。D1 の代わりに node:sqlite（手元の記憶の中だけ）。本物のクラウドへは送らない。
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './sns.mjs';
import { noahSnsCipher } from '../../../lib/noah-sns-accounts.ts';
import { createNoahStandingStore } from '../../../lib/noah-standing-store.ts';
import { createNoahStandingEngine, openStandingMessage } from '../../../lib/noah-standing-engine.ts';
import { NOAH_STANDING_CIPHER_INFO, standingTimerAad, standingAnswerAad } from '../../../lib/noah-standing-contract.ts';

export const SKEY = 'cd'.repeat(32);
export const NOW = Date.UTC(2026, 11, 13, 1, 0, 0); // 東京の 10:00
export const OWNER = 'user-owner-1';
export const OTHER = 'user-owner-2';
export const AGENT = '11111111-1111-4111-8111-111111111111';
export const AGENT2 = '22222222-2222-4222-8222-222222222222';
export const CONN = '33333333-3333-4333-8333-333333333333';
export const DIGEST = 'a'.repeat(64);
export const PLAN = { name: '献立係', goal: '毎日の献立を考える', input: '冷蔵庫の中身', output: '献立', steps: [{ role: '考える', output: '献立' }], acceptance: ['3 品'] };
export const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

export function standingFixture(t, { open = true, closed = [OWNER, OTHER], now = NOW, notify, preflight, spreadMs = 0, onStart = null, checkClosed } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  const ddl = readFileSync(new URL('../../../drizzle/0083_noah_standing.sql', import.meta.url), 'utf8');
  sql.exec(ddl); sql.exec(ddl); // IF NOT EXISTS なので、2 回当てても壊れない。
  sql.exec(readFileSync(new URL('../../../drizzle/0115_noah_standing_turns.sql', import.meta.url), 'utf8')); // 列を足すだけ（1 回だけ当てる）。
  sql.exec(readFileSync(new URL('../../../drizzle/0116_noah_standing_digest.sql', import.meta.url), 'utf8'));
  let clock = now;
  const { db, writes } = d1(sql);
  const store = createNoahStandingStore({ db });
  const cipher = noahSnsCipher(SKEY, NOAH_STANDING_CIPHER_INFO);
  let n = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const agents = new Map([[`${OWNER}:${AGENT}`, { name: '献立係', revision: 1, plan: PLAN }], [`${OWNER}:${AGENT2}`, { name: '日記係', revision: 1, plan: PLAN }], [`${OTHER}:${AGENT}`, { name: '別の人の係', revision: 1, plan: PLAN }]]);
  const closedSet = new Set(closed);
  const rt = {
    starts: [], polls: 0, outcomes: [], jobs: new Map(), inspect: { connectionId: CONN, connected: true, digest: DIGEST },
  };
  const runtime = {
    async inspect() { return { ...rt.inspect }; },
    async start(owner, input) {
      const record = agents.get(`${owner}:${input.agentId}`);
      const prompt = input.prompt(record.plan);
      rt.starts.push({ owner, agentId: input.agentId, runId: input.runId, connectionId: input.connectionId, label: input.label, prompt });
      // onStart が結果を返したら、それを実行器の返事にする（上限のある偽の実行器のため）。
      const outcome = onStart?.({ advance: (ms) => { clock += ms; }, time: clock, owner, runId: input.runId }) ?? rt.outcomes.shift() ?? { kind: 'admitted', state: 'queued' };
      if (outcome.kind === 'admitted') rt.jobs.set(input.runId, { state: outcome.state, ...(outcome.text ? { text: outcome.text } : {}) });
      if (outcome.throws) throw new Error('lost');
      return outcome;
    },
    async poll(_owner, input) { rt.polls += 1; return rt.jobs.get(input.runId) ?? null; },
  };
  const notices = [], logs = [];
  const engine = createNoahStandingEngine({
    store, cipher, now: () => clock, uuid, open, spreadMs, // 予定をずらす幅は 0（ずらす試験だけが、幅を渡す）。
    agents: { async get(owner, id) { return agents.get(`${owner}:${id}`) ?? null; } },
    runtime,
    closedRuns: checkClosed ?? (async (owner) => closedSet.has(owner)),
    notify: notify ?? (async (owner, source) => { notices.push({ owner, source }); }),
    log: (line) => logs.push(line),
    // 始める前の確かめ（W-eve-earn-phrase-3）。渡さない時は、本体に何も渡さない（今までと同じ）。
    ...(preflight ? { preflight } : {}),
  });
  /** 続けて任せる（入口を通さず、保存だけ。入口の試験は tests/noah-standing-api.test.mjs）。 */
  async function entrust({ owner = OWNER, agentId = AGENT, request = '今日の献立を考えて', firstAt = clock + MIN, everyMs = DAY, untilAt = null, dailyRuns = 4, timeZone = 'Asia/Tokyo' } = {}) {
    await store.enableAgent({ ownerId: owner, agentId, connectionId: CONN, profileDigest: DIGEST, agentRevision: agents.get(`${owner}:${agentId}`)?.revision ?? 1, timeZone, dailyRuns, now: clock });
    const timerId = uuid();
    await store.replaceOwnerSchedule({ id: timerId, ownerId: owner, agentId, dueAt: firstAt, everyMs, untilAt, requestCipher: await cipher.seal(owner, standingTimerAad(agentId, timerId), { text: request }), now: clock });
    return timerId;
  }
  const message = (owner = OWNER, agentId = AGENT, text = '冷蔵庫に卵がある', key = `now:${uuid()}`) =>
    engine.enqueue({ ownerId: owner, agentId, source: 'owner_message', eventKey: key, payload: { at: clock, text } });
  /** 最後に始めた実行を、文を返して終わらせる。 */
  const finish = (text, i = rt.starts.length - 1) => { rt.jobs.set(rt.starts[i].runId, { state: 'returned', text }); };
  const fail = (i = rt.starts.length - 1) => { rt.jobs.set(rt.starts[i].runId, { state: 'failed', error: 'x' }); };
  /** n 番目の実行に渡した Standing context。 */
  const context = (i = rt.starts.length - 1) => JSON.parse(rt.starts[i].prompt.split('\n').find((l) => l.startsWith('Standing context: ')).slice('Standing context: '.length));
  async function answer(id, text, owner = OWNER, agentId = AGENT) {
    const row = await store.message(owner, id);
    const ok = await store.answerAsk(owner, id, row.revision, await cipher.seal(owner, standingAnswerAad(agentId, id), { text }), clock);
    if (ok) await engine.enqueue({ ownerId: owner, agentId, source: 'owner_reply', eventKey: `answer:${id}`, payload: { at: clock } });
    return ok;
  }
  return {
    sql, db, writes, store, cipher, engine, rt, agents, closed: closedSet, notices, logs, uuid,
    entrust, message, finish, fail, context, answer,
    advance: (ms) => { clock += ms; }, set: (ms) => { clock = ms; }, time: () => clock,
    rows: (table, where = '1 = 1', ...args) => sql.prepare(`SELECT * FROM ${table} WHERE ${where}`).all(...args),
    count: (table, where = '1 = 1', ...args) => Number(sql.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get(...args).n),
    agentRow: (owner = OWNER, agentId = AGENT) => sql.prepare('SELECT * FROM noah_standing_agents WHERE owner_id = ? AND agent_id = ?').get(owner, agentId),
    opened: async (owner = OWNER) => Promise.all((await store.messages(owner, 100)).map((m) => openStandingMessage(cipher, m))),
  };
}
