/**
 * 登録の後をつなぐ（R-noah-registration-agent-09、W-noah-registration-agent-8）。続けて任せるの合図（lib/noah-standing-server.ts）から呼ばれる。
 * 別の運転・別の表は作らない。読むのは、今ある手の記録（noah_hand_calls）と、登録の仕事の記録（work_jobs）だけ。
 * - 本人ごとの売り場の状態は、その 2 つから導く（保存しない）。
 * - 登録が済んだら、頼んだ Agent の出来事の箱に 1 行入れる。箱の一意の鍵（本人・Agent・鍵）と、手の記録の一意の索引（本人・売り場）で、
 *   売り場ごとに 1 回だけになる。
 * - 結果が分からない登録は、送り直さない。結果を尋ねる（送らない）だけで、本人への知らせは 1 回。
 * - 頼み直すのは、相手が「今は受けられない。後で」と答え、登録していないと分かる時（failed で retryAt がある）だけ。
 *   頼み直しも、毎回、今の委任状・設計・ブレーキ・本人の決めで、同じ門（lib/noah-hand-gate.ts）を通す。
 */
import { handGate } from './noah-hand-gate.ts';
import { NOAH_HANDS_LIMITS, NOAH_VENUES, HAND_SIGNUP_WINDOW_MS, designHands, handArgsDigest, handDesignDigest, handWindows, maxLevel, noahVenue, sha256, type HandLevel, type RegistrationStartArgs } from './noah-hands.ts';
import { HAND_REGISTRATION_NONE } from './noah-hands-registration.ts';
import { handBrakeNoticeKey, type NoahHandsRunnerDeps } from './noah-hands-runner.ts';
import type { RegistrationState } from './noah-registration-contract.ts';
import type { NoahStandingEngine, StandingAgents } from './noah-standing-engine.ts';

const HAND = 'registration.start', MIN = 60_000, DAY = 86_400_000;
/** 間をあける長さ（候補）。結果を尋ねる時も、頼み直す時も、同じ数を使う。 */
export const VENUE_BACKOFF_MS: readonly number[] = [MIN, 5 * MIN, 30 * MIN];
/** 続けて失敗したら休む数。今ある害の合図と同じ数を引く。 */
const TRIES = NOAH_HANDS_LIMITS.harmStreak;
/** 1 回の合図で見る登録の数と、外へ尋ねる・頼む数（候補）。 */
const PER_TICK = 90, CALLS_PER_TICK = 3;
/** 知らせた後・休んだ後に、見続ける長さ（候補）。 */
const SETTLED_MS = 3 * DAY;

/** 出来事の鍵。頭が `hand:` の出来事は Agent を起こさないので、別の頭にする。 */
export const venueReadyKey = (destination: string) => `venue-ready:${destination}`;
export const venueCheckKey = (destination: string) => `venue-check:${destination}`;
export const VENUE_CHECK_CODE = 'venue:check';

/** 登録の 1 回分（work_jobs の 1 行）。 */
export type RegistrationAttempt = { id: string; state: RegistrationState; startedAt: number; lastCheckedAt: number; expiresAt: number; retryAt?: number };
export type RegistrationCall = { id: string; ownerId: string; agentId: string; destination: string; argsDigest: string; createdAt: number; noticed: boolean; rested: boolean };
export type VenueState = 'usable' | 'registering' | 'check' | 'resting' | 'failed';

/** n 回目（0 から）の仕事の ID。0 は手の記録の ID。同じ回は、だれが何度作っても同じ ID になる（同時に 2 つ動いても、仕事は 1 つ）。 */
export async function registrationAttemptId(callId: string, n: number): Promise<string> {
  if (n === 0) return callId;
  const h = await sha256(`noah-registration-after\0${callId}\0${n}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** 回の順に並んだ登録から、その売り場の今の状態を決める。 */
export function venueStateOf(attempts: readonly RegistrationAttempt[], now: number, rested = false): VenueState {
  if (attempts.some((a) => a.state === 'completed')) return 'usable';
  const last = attempts.at(-1);
  if (!last || last.state === 'unknown') return 'check';
  if (last.state === 'failed') return last.retryAt === undefined ? 'failed' : rested || attempts.length >= TRIES ? 'resting' : 'registering';
  return now >= last.expiresAt ? 'check' : 'registering';
}

/** 結果を尋ねてよいか。1 分・5 分・30 分とあける。結果不明はそこまで、進行中は 30 分ごとに期限まで。 */
function checkDue(a: RegistrationAttempt, now: number): boolean {
  if (now >= a.expiresAt) return false;
  let at = a.startedAt;
  for (const gap of VENUE_BACKOFF_MS) { at += gap; if (a.lastCheckedAt < at) return now >= at; }
  return a.state !== 'unknown' && now >= a.lastCheckedAt + VENUE_BACKOFF_MS.at(-1)!;
}

export type RegistrationNext = { ready?: true; tell?: true; check?: string; retry?: number; rest?: true };
/** 次にする事。何もしない時は空。 */
export function registrationNext(call: Pick<RegistrationCall, 'noticed' | 'rested'>, attempts: readonly RegistrationAttempt[], now: number): RegistrationNext {
  const state = venueStateOf(attempts, now, call.rested), last = attempts.at(-1);
  if (state === 'usable') return { ready: true };
  if (state === 'check') return { ...(call.noticed ? {} : { tell: true as const }), ...(last && checkDue(last, now) ? { check: last.id } : {}) };
  if (state === 'resting') return call.rested ? {} : { rest: true };
  if (state === 'failed' || !last) return {};
  if (last.state !== 'failed') return checkDue(last, now) ? { check: last.id } : {};
  // 相手が決めた時刻と、こちらの間の、遅い方まで待つ。
  return now >= Math.max(last.retryAt ?? 0, last.lastCheckedAt + VENUE_BACKOFF_MS[attempts.length - 1]) ? { retry: attempts.length } : {};
}

type Row = Record<string, unknown>;
const DESTINATIONS = [...new Set(Object.values(NOAH_VENUES).flatMap((v) => [v.id, v.account]))];
const VENUE_IN = DESTINATIONS.map((d) => `'${d}'`).join(', ');
const JOB = `w.user_id LIKE 'noah-registration:%' AND json_extract(w.payload, '$.templateId') = 'noah-registration'`;
const missing = (error: unknown) => error instanceof Error && /no such table/u.test(error.message);
const rows = async (statement: D1PreparedStatement): Promise<Row[]> => {
  try { return (await statement.all<Row>()).results ?? []; } catch (error) { if (missing(error)) return []; throw error; }
};
const callOf = (r: Row): RegistrationCall => ({
  id: String(r.id), ownerId: String(r.owner_id), agentId: String(r.agent_id), destination: String(r.destination), argsDigest: String(r.args_digest),
  createdAt: Number(r.created_at), noticed: Number(r.noticed) === 1, rested: Number(r.rested) === 1,
});

/** 読むだけの置き場所。 */
export function createRegistrationAfterStore(db: Pick<D1Database, 'prepare'>) {
  const NOTICED = `EXISTS (SELECT 1 FROM noah_standing_messages m WHERE m.owner_id = c.owner_id AND m.agent_id = c.agent_id AND m.dedupe_key = 'venue-check:' || c.destination)`;
  const RESTED = `EXISTS (SELECT 1 FROM noah_hand_brakes b WHERE b.scope = 'pair:' || c.owner_id || ':' || c.destination AND b.set_at >= c.created_at)`;
  const COLUMNS = `c.id, c.owner_id, c.agent_id, c.destination, c.args_digest, c.created_at, ${NOTICED} AS noticed, ${RESTED} AS rested`;
  // 手の記録の一意の索引（本人・手・相手・対象）を使うための 2 つの条件を、そのまま書く。
  const CALL = `c.hand = '${HAND}' AND c.target_key IS NOT NULL AND c.state <> 'skipped' AND c.state <> 'claimed' AND c.destination IN (${VENUE_IN})`;
  // 受け付けられなかった登録（手は failed で、仕事の記録が無い）は、何も始まっていないので見ない。
  const REFUSED = `(c.state = 'failed' AND w.id IS NULL)`;
  return {
    /** まだ終わっていない登録。もう出来事を入れた物・断られた物・知らせ終えて古い物は、出さない。 */
    async open(now: number): Promise<RegistrationCall[]> {
      const state = `json_extract(w.payload, '$.noahRegistration.state')`;
      return (await rows(db.prepare(`SELECT ${COLUMNS} FROM noah_standing_agents g
        CROSS JOIN noah_hand_calls c ON c.owner_id = g.owner_id AND c.agent_id = g.agent_id
        LEFT JOIN work_jobs w ON w.id = c.id AND ${JOB}
        WHERE ${CALL} AND NOT ${REFUSED} AND +c.created_at > ?
          AND NOT EXISTS (SELECT 1 FROM noah_standing_events e WHERE e.owner_id = c.owner_id AND e.agent_id = c.agent_id AND e.event_key = 'venue-ready:' || c.destination)
          AND NOT (coalesce(${state}, '') = 'failed' AND json_extract(w.payload, '$.noahRegistration.retryAt') IS NULL)
          AND NOT (c.created_at <= ? AND coalesce(${state}, '') <> 'completed' AND (${NOTICED} OR ${RESTED}))
        ORDER BY (g.state = 'on') DESC, c.created_at DESC LIMIT ${PER_TICK}`).bind(now - HAND_SIGNUP_WINDOW_MS, now - SETTLED_MS))).map(callOf);
    },
    async owned(ownerId: string): Promise<RegistrationCall[]> {
      return (await rows(db.prepare(`SELECT ${COLUMNS} FROM noah_hand_calls c LEFT JOIN work_jobs w ON w.id = c.id AND ${JOB} WHERE c.owner_id = ? AND ${CALL} AND NOT ${REFUSED} ORDER BY c.created_at`).bind(ownerId))).map(callOf);
    },
    /** 登録ごとの、続いた回（途中で欠けたら、そこまで）。 */
    async attempts(calls: readonly RegistrationCall[]): Promise<Map<string, RegistrationAttempt[]>> {
      const ids = await Promise.all(calls.map((c) => Promise.all(Array.from({ length: TRIES }, (_, n) => registrationAttemptId(c.id, n)))));
      const flat = ids.flat(), found = new Map<string, RegistrationAttempt>();
      for (let i = 0; i < flat.length; i += 90) {
        const part = flat.slice(i, i + 90);
        for (const r of await rows(db.prepare(`SELECT w.id, json_extract(w.payload, '$.noahRegistration') AS job FROM work_jobs w WHERE w.id IN (${part.map(() => '?').join(', ')}) AND ${JOB}`).bind(...part))) {
          const job = JSON.parse(String(r.job)) as RegistrationAttempt;
          found.set(String(r.id), { id: String(r.id), state: job.state, startedAt: job.startedAt, lastCheckedAt: job.lastCheckedAt, expiresAt: job.expiresAt, ...(typeof job.retryAt === 'number' ? { retryAt: job.retryAt } : {}) });
        }
      }
      return new Map(calls.map((c, i) => {
        const list: RegistrationAttempt[] = [];
        for (const id of ids[i]) { const a = found.get(id); if (!a) break; list.push(a); }
        return [c.id, list];
      }));
    },
  };
}

/** その本人の、売り場ごとの状態（売り場の表の ID → 状態）。登録を頼んでいない売り場は、入れない。 */
export async function ownerVenueStates(db: Pick<D1Database, 'prepare'>, ownerId: string, now: number): Promise<Record<string, VenueState>> {
  const store = createRegistrationAfterStore(db), calls = await store.owned(ownerId), attempts = await store.attempts(calls);
  const out: Record<string, VenueState> = {};
  for (const c of calls) {
    const id = noahVenue(c.destination)!.id, state = venueStateOf(attempts.get(c.id) ?? [], now, c.rested);
    if (out[id] !== 'usable') out[id] = state;
  }
  return out;
}

/** 手の部品（lib/noah-hands-server.ts が持つ物）。渡さない間は、尋ねる・頼み直すをしない（知らせと出来事だけ）。 */
export type RegistrationAfterParts = {
  runner: NoahHandsRunnerDeps;
  /** 結果を尋ねる（今ある登録の入口の GET。登録は送らない）。 */
  check: (ownerId: string, jobId: string) => Promise<void>;
};
export type RegistrationAfterDeps = {
  db: Pick<D1Database, 'prepare'>;
  now: () => number;
  uuid?: () => string;
  agents: StandingAgents;
  engine: Pick<NoahStandingEngine, 'enqueue' | 'handNotice'>;
  parts?: RegistrationAfterParts | null;
  log?: (line: Record<string, unknown>) => void;
};

export function createRegistrationAfter(deps: RegistrationAfterDeps) {
  const store = createRegistrationAfterStore(deps.db);
  const log = deps.log ?? ((line: Record<string, unknown>) => console.info(JSON.stringify({ event: 'noah-registration-after', ...line })));

  /** 頼み直してよいか。頼んだ時と同じ引数で、今の物を全部読み直して、同じ門に通す。 */
  async function allowed(call: RegistrationCall, runner: NoahHandsRunnerDeps): Promise<{ args: RegistrationStartArgs; level: HandLevel } | null> {
    // 手の記録には引数の SHA-256 だけがある。段は 3 つなので、合う物を探す。合わなければ、頼み直さない。
    let args: RegistrationStartArgs | null = null;
    for (const level of ['contact', 'payout', 'document'] as const) {
      const candidate = { destination: call.destination, level };
      if (await handArgsDigest(HAND, candidate) === call.argsDigest) args = candidate;
    }
    const plan = (await deps.agents.get(call.ownerId, call.agentId))?.plan;
    if (!args || !plan) return null;
    const now = deps.now(), bounds = handWindows(now), info = runner.destination(HAND, call.destination);
    const level = maxLevel([args.level, info?.level ?? 'none']);
    const counts = await runner.store.counts(call.ownerId, call.agentId, bounds);
    const gate = handGate({
      now, open: runner.open, bound: !!runner.executors[HAND], ownerId: call.ownerId, hand: HAND, args, destination: call.destination,
      target: { destination: call.destination, targetKey: call.destination }, level, known: !!info,
      design: { hands: designHands(plan.hands) ?? [], digest: await handDesignDigest(plan) },
      mandate: await runner.store.mandate(call.ownerId, call.agentId), rule: runner.rule?.(HAND, call.destination, false),
      brakes: (await runner.store.brakes(now)).map((b) => b.scope),
      // 前の行は、この登録そのもの。登録していないと分かった回だけがここへ来る。
      previous: null, today: new Date(now).toISOString().slice(0, 10),
      owner: runner.ownerSetting ? await runner.ownerSetting(call.ownerId, HAND, call.destination).catch(() => 'paused' as const) : 'none',
      registration: await runner.registration(call.ownerId, HAND, call.destination).catch(() => HAND_REGISTRATION_NONE),
      // この登録は、もう 1 件に数えてある。同じ登録を 2 件に数えない。
      counts: { ...counts, signupsThisMonth: counts.signupsThisMonth - (call.createdAt > bounds.signupsSince ? 1 : 0), runsThisRun: 0 },
    });
    return gate.decision === 'run' ? { args, level } : null;
  }

  async function rest(call: RegistrationCall, runner: NoahHandsRunnerDeps) {
    const now = deps.now();
    // その本人の、その売り場だけを止める（今ある組のブレーキ）。外すのは運営。
    await runner.store.setBrake({ id: (deps.uuid ?? (() => crypto.randomUUID()))(), scope: `pair:${call.ownerId}:${call.destination}`, reason: 'harm-streak', setBy: 'auto', now });
    await deps.engine.handNotice(call.ownerId, call.agentId, 'hands:brake', handBrakeNoticeKey(call.destination, now), false);
    log({ stage: 'rest', outcome: 'auto' });
  }

  /** 済み・知らせ・休みを片付ける（外へは出ない）。 */
  async function settle(call: RegistrationCall, attempts: readonly RegistrationAttempt[]): Promise<RegistrationNext> {
    const next = registrationNext(call, attempts, deps.now());
    if (next.ready) {
      const venue = noahVenue(call.destination)!;
      const done = await deps.engine.enqueue({
        ownerId: call.ownerId, agentId: call.agentId, source: 'work_returned', eventKey: venueReadyKey(call.destination),
        payload: { at: deps.now(), text: JSON.stringify({ event: 'venue_ready', venue: venue.id, name: venue.label, summary: 'この売り場への登録が済み、使えるようになりました。合う仕事を 1 回探してください。' }) },
      });
      if (done.accepted && !done.duplicate) log({ stage: 'ready', outcome: 'enqueued' });
    }
    if (next.tell) await deps.engine.handNotice(call.ownerId, call.agentId, VENUE_CHECK_CODE, venueCheckKey(call.destination), false);
    if (next.rest && deps.parts) await rest(call, deps.parts.runner);
    return next;
  }

  async function outside(call: RegistrationCall, next: RegistrationNext, parts: RegistrationAfterParts) {
    if (next.check) await parts.check(call.ownerId, next.check).catch(() => undefined);
    if (next.retry !== undefined) {
      const pass = await allowed(call, parts.runner);
      if (!pass) return;
      // 頼み直しも、外へ出す前に本人の任せ方を読む（手を動かす役と同じ）。「たずねる」で許可が無い・やめた・読めない時は、送らない。
      const trust = parts.runner.trust;
      if (trust && await trust({ ownerId: call.ownerId, agentId: call.agentId, runId: call.id, seq: next.retry, hand: HAND, args: pass.args, destination: call.destination, level: pass.level }) !== 'run') return;
      const now = deps.now(), callId = await registrationAttemptId(call.id, next.retry);
      await parts.runner.executors[HAND]!({ ownerId: call.ownerId, agentId: call.agentId, callId, destination: call.destination, level: pass.level, now, today: new Date(now).toISOString().slice(0, 10) }, pass.args).catch(() => undefined);
      log({ stage: 'retry', outcome: 'asked' });
    }
    const after = (await store.attempts([call])).get(call.id) ?? [];
    // 頼み直しが受け付けられなかった（仕事の記録が無い）: 毎分くり返さないように、その売り場を休む。
    if (next.retry !== undefined && after.length <= next.retry) await rest(call, parts.runner);
    else await settle(call, after);
  }

  /** 毎分の合図から。1 つの売り場の失敗は、ほかの売り場を止めない。 */
  async function sweep(): Promise<number> {
    const calls = await store.open(deps.now());
    if (!calls.length) return 0;
    const attempts = await store.attempts(calls);
    const due: { call: RegistrationCall; next: RegistrationNext }[] = [];
    for (const call of calls) {
      try {
        const next = await settle(call, attempts.get(call.id) ?? []);
        if (next.check || next.retry !== undefined) due.push({ call, next });
      } catch { log({ stage: 'settle', outcome: 'error' }); }
    }
    if (deps.parts && due.length) {
      const parts = deps.parts;
      // 毎分、始める所をずらす（進まない 3 件が、ほかの人の番をふさがない）。
      const from = Math.floor(deps.now() / MIN) * CALLS_PER_TICK % due.length;
      await Promise.all([...due.slice(from), ...due.slice(0, from)].slice(0, CALLS_PER_TICK)
        .map(({ call, next }) => outside(call, next, parts).catch(() => log({ stage: 'outside', outcome: 'error' }))));
    }
    return calls.length;
  }
  return { sweep };
}
