/**
 * 続けて任せる Agent の本体（作業票 290・仕様書 5 章）。起こす（予定）・始める・受ける・届ける・片付ける。
 * deps は全部入れ替えられる（試験では偽物。手本は lib/noah-sns-engine.ts）。
 * 決まり:
 * - 結果が分からない実行を、自動で送り直さない（unknown にして知らせるだけ）。
 * - 同じ本人の、同時に動く実行は 1 つ（store.claimRunning の 1 つの文）。
 * - 本人の文（依頼・出来事・記憶・知らせ）は暗号の中にだけ置く。ログと通知には、数と符号だけを出す。
 * - 実行を始める前に、判断の門（lib/eve-next-work.ts の wakeWork）を通す。新しい仕事が無ければ、モデルを呼ばない。
 * - モデルの返事はデータとして読む（parseStandingResult）。承認や権限にはならない。
 */
import { NOAH_CLOUD_LIMITS } from './noah-cloud-contract.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import { personalStandingPrompt, type SavedPersonalPlan } from './noah-personal-agents.ts';
import {
  NOAH_STANDING_LABEL, NOAH_STANDING_LIMITS as L, NOAH_STANDING_SOURCES, parseStandingResult, standingAnswerAad, standingContext,
  standingEventAad, standingFitReport, standingHead, standingLocalDayStart, standingMemoryAad, standingMessageAad, standingNextDue, standingNextUtcMidnight,
  standingPushAfter, standingTimerAad, standingUtcDay, type NoahStandingSource,
} from './noah-standing-contract.ts';
import type { NoahStandingStore, StandingAgentRow, StandingMessageRow, StandingNewMessage, StandingTimerRow } from './noah-standing-store.ts';
import { wakeWork } from './eve-next-work.ts';
import { NOAH_HAND_EVENT_PREFIX, NOAH_HAND_RESULT_SOURCE } from './noah-hands.ts';
import type { StandingHands } from './noah-hands-runner.ts';

export type StandingStartOutcome =
  | { kind: 'admitted'; state: string; text?: string; error?: string }
  | { kind: 'not-started'; why: 'quota' | 'busy' | 'other' }
  | { kind: 'attention'; why: 'authorize' | 'connection' | 'version' | 'agent-missing' | 'trial' }
  | { kind: 'uncertain' };
export type StandingRuntime = {
  inspect(owner: string, agentId: string): Promise<{ connectionId: string | null; connected: boolean; digest: string }>;
  start(owner: string, input: { agentId: string; runId: string; connectionId: string; label: string; prompt(plan: SavedPersonalPlan): string; promptVersion?: string }): Promise<StandingStartOutcome>;
  poll(owner: string, input: { agentId: string; runId: string }): Promise<{ state: string; text?: string; error?: string } | null>;
};
export type StandingAgents = { get(owner: string, agentId: string): Promise<{ name: string; revision: number; plan: SavedPersonalPlan } | null> };
export type NoahStandingEngineDeps = {
  store: NoahStandingStore;
  cipher: NoahSnsCipher;
  now: () => number;
  uuid?: () => string;
  agents: StandingAgents;
  runtime: StandingRuntime;
  closedRuns(owner: string): Promise<boolean>;
  notify?: (owner: string, source: string) => Promise<void>;
  log?: (line: Record<string, unknown>) => void;
  /** 開いているか（仕様書 3 章）。偽なら tick と pump は D1 に触らない。省くと真。 */
  open?: boolean;
  /** 手（作業票 293。lib/noah-hands-runner.ts）。設定 NOAH_HANDS が閉じている間は渡さない（渡さない時の動きは、今と 1 バイトも変わらない）。 */
  hands?: StandingHands;
  /**
   * 始める前の、Agent ごとの確かめ（W-eve-earn-phrase-3。lib/eve-earn-agent.ts の eveEarnPreflight）。
   * - 'authorize': その理由で「確かめが要ります」にして、始めない。
   * - 'later': 確かめが読めない。'closed': 設定が閉じている。どちらも、今回は始めない。失敗にも、確かめの要る物にも数えない。
   *   出来事は startRetryMs だけ待たせる（待ちの列の先頭に居続けて、ほかの Agent の番を使わないように）。待たせている間も、期限（pendingTtlMs）は進む。
   * null・例外の時と、渡さない時の動きは、今と 1 バイトも変わらない。
   */
  preflight?: (agent: StandingAgentRow) => Promise<'authorize' | 'later' | 'closed' | null>;
};
type Scope = { ownerId?: string };
/** trigger が 'new' の schedule は「新しい事があった時だけ」の合図。無い時は、時刻が来たら動く（今までの予定）。 */
type EventPayload = { text?: string; at: number; request?: string; trigger?: 'new' };
const terminal = (state: string) => ['returned', 'failed', 'cancelled', 'unknown'].includes(state);
async function sha256(text: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');
}
/** 言葉を探す時に、空白と改行の違いを見ない。 */
const squash = (text: string) => text.replace(/\s+/gu, '');
const utf8 = (text: string) => new TextEncoder().encode(text).length;

export function createNoahStandingEngine(deps: NoahStandingEngineDeps) {
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  // ログには、段・結果・数だけを出す（本人の id・Agent の名前・文は出さない）。
  const log = deps.log ?? ((line: Record<string, unknown>) => console.info(JSON.stringify({ event: 'noah-standing', ...line })));
  const { store, cipher } = deps;
  const open = deps.open !== false;

  async function openJson<T>(owner: string, aad: string, text: string | null): Promise<T | null> {
    if (!text) return null;
    try { return await cipher.open<T>(owner, aad, text); } catch { return null; }
  }
  // ---------------- 「稼ぐ」の Agent（W-eve-earn-phrase-3）。ほかの Agent の動きは変えない ----------------
  /** 予定の依頼が持つ「稼ぐ」の目的（lib/eve-earn-agent.ts の goalOf が置く）。goalId は、その目的を初めに置いた予定の番号。stops は、試作が止まる工程の名前。 */
  async function goalIn(schedule: StandingTimerRow | null): Promise<{ goalId: string; stops: string[] } | null> {
    if (!schedule) return null;
    const sealed = await openJson<{ earn?: unknown; goalId?: unknown; stops?: unknown }>(schedule.ownerId, standingTimerAad(schedule.agentId, schedule.id), schedule.requestCipher);
    if (typeof sealed?.earn !== 'string') return null;
    return { goalId: typeof sealed.goalId === 'string' ? sealed.goalId : schedule.id, stops: Array.isArray(sealed.stops) ? sealed.stops.filter((stop): stop is string => typeof stop === 'string' && squash(stop) !== '') : [] };
  }
  /** 「稼ぐ」の印の Agent か。 */
  const isEarn = async (agent: StandingAgentRow) => (await store.earnAgent(agent.ownerId).catch(() => null))?.agentId === agent.agentId;

  /** Noah からの知らせ（文は置かず、符号だけ）。 */
  async function notice(agent: Pick<StandingAgentRow, 'ownerId' | 'agentId' | 'timeZone'>, code: string, dedupeKey: string, immediate = false, silent = false) {
    const now = deps.now();
    await store.insertMessage({
      id: uuid(), ownerId: agent.ownerId, agentId: agent.agentId, runId: null, dedupeKey: standingHead(dedupeKey, 120), kind: 'notice', code,
      contentCipher: null, bodySha256: null, askExpiresAt: null, state: 'new', push: silent ? 'none' : 'pending', pushAfter: immediate ? now : standingPushAfter(now, agent.timeZone), createdAt: now,
    }).catch(() => false);
  }
  /** 後から届いた手の結果の知らせ（作業票 350。lib/noah-hands-device-server.ts から）。その Agent が無ければ何もしない。 */
  async function handNotice(ownerId: string, agentId: string, code: string, dedupeKey: string) {
    const agent = await store.agent(ownerId, agentId);
    if (agent) await notice(agent, code, dedupeKey, true);
  }
  const dayNotice = (agent: StandingAgentRow, code: string) => notice(agent, code, `${code}:${standingUtcDay(deps.now())}`);

  // ---------------- 5.1 出来事を足す ----------------
  async function enqueue(input: { ownerId: string; agentId: string; source: NoahStandingSource; eventKey: string; payload: EventPayload }): Promise<{ accepted: boolean; duplicate?: boolean; merged?: boolean }> {
    if (!NOAH_STANDING_SOURCES.includes(input.source) || typeof input.eventKey !== 'string' || input.eventKey.length < 3 || input.eventKey.length > 300) return { accepted: false };
    const payload: EventPayload = { at: Number.isSafeInteger(input.payload?.at) ? input.payload.at : deps.now() };
    if (typeof input.payload?.text === 'string' && input.payload.text) payload.text = standingHead(input.payload.text, L.eventPayloadChars);
    if (typeof input.payload?.request === 'string' && input.payload.request) payload.request = standingHead(input.payload.request, L.requestChars);
    if (input.payload?.trigger === 'new') payload.trigger = 'new';
    const sealed = await cipher.seal(input.ownerId, standingEventAad(input.agentId, input.eventKey), payload);
    const outcome = await store.enqueueEvent({ id: uuid(), ownerId: input.ownerId, agentId: input.agentId, source: input.source, eventKey: input.eventKey, payloadCipher: sealed, now: deps.now() });
    if (outcome === 'inserted') return { accepted: true };
    if (outcome === 'duplicate') return { accepted: true, duplicate: true };
    if (outcome === 'merged') return { accepted: true, merged: true };
    return { accepted: false };
  }

  // ---------------- 5.2 予定を見る ----------------
  async function fireTimers(scope: Scope): Promise<number> {
    const now = deps.now();
    let fired = 0;
    for (const timer of await store.dueTimers(now, L.timersPerTick, scope.ownerId)) {
      try {
        const agent = await store.agent(timer.ownerId, timer.agentId);
        if (agent?.state === 'on') {
          const payload: EventPayload = { at: timer.dueAt };
          if (timer.kind === 'follow_up' && timer.note) payload.text = timer.note;
          if (timer.kind === 'schedule') {
            const request = await openJson<{ text?: string; trigger?: string }>(timer.ownerId, standingTimerAad(timer.agentId, timer.id), timer.requestCipher);
            if (request?.text) payload.request = request.text;
            if (request?.trigger === 'new') payload.trigger = 'new';
          }
          await enqueue({ ownerId: timer.ownerId, agentId: timer.agentId, source: timer.kind, eventKey: `timer:${timer.id}:${timer.dueAt}`, payload });
        }
        // 止まっている間の分は、ためない。予定は進める（次の 1 回だけ。遅れを取り戻さない）。
        let next = timer.dueAt, state: 'active' | 'done' = 'done';
        if (timer.kind === 'schedule' && timer.everyMs > 0) {
          next = standingNextDue(timer.dueAt, now, timer.everyMs);
          state = timer.untilAt !== null && next > timer.untilAt ? 'done' : 'active';
        }
        if (await store.advanceTimer(timer.id, timer.revision, { dueAt: next, state }, now)) fired += 1;
      } catch { log({ stage: 'timer', outcome: 'error' }); }
    }
    return fired;
  }

  // ---------------- 4.2 入力を組む ----------------
  async function buildContext(agent: StandingAgentRow, plan: SavedPersonalPlan, events: Awaited<ReturnType<NoahStandingStore['claimEvents']>>, schedule: StandingTimerRow | null, render: (plan: SavedPersonalPlan, context: string) => string = personalStandingPrompt) {
    const owner = agent.ownerId, id = agent.agentId;
    const opened = await Promise.all(events.map(async (e) => ({ event: e, payload: await openJson<EventPayload>(owner, standingEventAad(id, e.eventKey), e.payloadCipher) })));
    // 手の結果（作業票 293）は、表の CHECK を変えないため work_returned と鍵の頭 hand: で入れ、モデルへは hand_result と見せる。
    const sourceOf = (event: (typeof events)[number]) => (event.eventKey.startsWith(NOAH_HAND_EVENT_PREFIX) ? NOAH_HAND_RESULT_SOURCE : event.source);
    const wokenBy = opened.map(({ event, payload }) => ({ source: sourceOf(event), at: payload?.at ?? event.createdAt, ...(payload?.text ? { text: payload.text } : {}) }));
    let request = '';
    for (const { event, payload } of [...opened].reverse()) if (event.source === 'schedule' && payload?.request) { request = payload.request; break; }
    if (!request) {
      if (schedule) request = (await openJson<{ text?: string }>(owner, standingTimerAad(id, schedule.id), schedule.requestCipher))?.text ?? '';
    }
    const answers: { question: string; answer: string }[] = [];
    for (const ask of await store.openAnswers(owner, id)) {
      const content = await openJson<{ question?: string }>(owner, standingMessageAad(id, ask.id), ask.contentCipher);
      const answer = await openJson<{ text?: string }>(owner, standingAnswerAad(id, ask.id), ask.answerCipher);
      if (content?.question && answer?.text) answers.push({ question: content.question, answer: answer.text });
    }
    const memory = await store.memory(owner, id); // 古い順
    const text = async (path: string, cipherText: string) => (await openJson<{ text?: string }>(owner, standingMemoryAad(id, path), cipherText))?.text ?? '';
    let ownerNotes = '', lastResult = '';
    let alreadyTold: { title: string; at: number }[] = [];
    const progress: { name: string; text: string }[] = [], notes: { name: string; text: string }[] = [];
    for (const row of memory) {
      if (row.path === 'owner-notes') ownerNotes = await text(row.path, row.bodyCipher);
      else if (row.path === 'last-result') lastResult = await text(row.path, row.bodyCipher);
      else if (row.path === 'reported') {
        const items = (await openJson<{ items?: { title?: string; at?: number }[] }>(owner, standingMemoryAad(id, row.path), row.bodyCipher))?.items ?? [];
        alreadyTold = items.filter((i) => typeof i?.title === 'string' && Number.isSafeInteger(i.at)).slice(0, L.reportedInInput).map((i) => ({ title: i.title!, at: i.at! }));
      } else if (row.path.startsWith('progress/')) {
        const t = await text(row.path, row.bodyCipher);
        if (t) progress.push({ name: row.path.slice('progress/'.length), text: t });
      } else if (row.path.startsWith('notes/') && row.confirmed) {
        // 本人が「覚えてよい」を押した物だけ。
        const t = await text(row.path, row.bodyCipher);
        if (t) notes.push({ name: row.path.slice('notes/'.length), text: t });
      }
    }
    return standingContext({
      now: deps.now(), timeZone: agent.timeZone, request, wokenBy, answers, ownerNotes,
      progress: progress.slice(-L.progressInInput), alreadyTold, lastResult, notes: notes.slice(-L.notesInInput),
    }, (context) => render(plan, context), NOAH_CLOUD_LIMITS.promptBytes);
  }

  // ---------------- 5.3 実行を始める ----------------
  async function attention(agent: StandingAgentRow, why: string) {
    if (await store.systemState(agent.ownerId, agent.agentId, 'attention', why, deps.now())) await dayNotice(agent, `attention:${why}`);
  }
  /** 判断の門。取った出来事の中に、新しい仕事があるか。開けない予定は、今までと同じ予定として扱う。 */
  async function newWork(agent: StandingAgentRow, events: Awaited<ReturnType<NoahStandingStore['claimEvents']>>, runId: string): Promise<boolean> {
    const wakes = await Promise.all(events.map(async (event) => {
      const payload = event.source === 'schedule' ? await openJson<EventPayload>(agent.ownerId, standingEventAad(agent.agentId, event.eventKey), event.payloadCipher) : null;
      return { id: event.id, source: event.source, ...(payload?.trigger === 'new' ? { trigger: 'new' as const } : {}) };
    }));
    if (wakeWork(wakes) !== 'review') return false;
    // 「稼ぐ」の Agent が、自分で置いた予定だけで起きた時は、続けて earnFollowUps 回まで（新しい事が無いのに、モデルを呼び続けない）。
    if (!wakes.some((wake) => wake.source === 'follow_up') || wakes.some((wake) => wake.source !== 'follow_up' && wake.trigger !== 'new')) return true;
    return !await isEarn(agent) || await store.followUpRuns(agent.ownerId, agent.agentId, runId) < L.earnFollowUps;
  }
  async function startOne(agent: StandingAgentRow): Promise<string> {
    const now = deps.now(), day = standingUtcDay(now);
    const runsToday = agent.runDay === day ? agent.runCount : 0;
    if (runsToday >= agent.dailyRuns) {
      await store.capPending(agent.ownerId, agent.agentId, standingNextUtcMidnight(now), now);
      await dayNotice(agent, 'quota');
      return 'daily-cap';
    }
    const record = await deps.agents.get(agent.ownerId, agent.agentId);
    if (!record) { await attention(agent, 'agent-missing'); return 'attention'; }
    if (record.revision !== agent.agentRevision) { await attention(agent, 'version'); return 'attention'; }
    const inspected = await deps.runtime.inspect(agent.ownerId, agent.agentId);
    if (!inspected.connected || inspected.connectionId !== agent.connectionId) { await attention(agent, 'connection'); return 'attention'; }
    if (inspected.digest !== agent.profileDigest) { await attention(agent, 'version'); return 'attention'; }
    if (deps.preflight) {
      const stop = await deps.preflight(agent).catch(() => null);
      if (stop === 'later' || stop === 'closed') { await store.deferPending(agent.ownerId, agent.agentId, now + L.startRetryMs); return stop; }
      if (stop) { await attention(agent, stop); return 'attention'; }
    }
    const runId = uuid();
    if (!await store.claimRunning(agent.ownerId, agent.agentId, runId, now)) return 'busy-owner';
    const events = await store.claimEvents(agent.ownerId, agent.agentId, runId, now, L.eventsPerRun);
    if (!events.length) { await store.releaseRunning(agent.ownerId, agent.agentId, runId, now); return 'empty'; }
    if (!await newWork(agent, events, runId)) {
      await store.finishEvents(runId, 'skipped', 'no-new-work', now);
      await store.releaseRunning(agent.ownerId, agent.agentId, runId, now);
      return 'no-new-work';
    }
    // 始める時の目的の番号を、この実行の出来事に残す（受付が分かるまでは ~ 付き）。
    const schedule = await store.ownerSchedule(agent.ownerId, agent.agentId), goal = await goalIn(schedule);
    if (goal) await store.markRunGoal(runId, `~${goal.goalId}`);
    // 手を持つ回（設定が開いていて、設計に手があり、生きている委任状がある回）だけ v2 の文。それ以外は今の v1 のまま。
    const v2 = deps.hands ? await deps.hands.prepare({ ownerId: agent.ownerId, agentId: agent.agentId, runId, plan: record.plan }).catch(() => null) : null;
    const render = v2?.render ?? personalStandingPrompt;
    const context = await buildContext(agent, record.plan, events, schedule, render);
    if (context === null) {
      await store.finishEvents(runId, 'skipped', 'too-large', now);
      await store.releaseRunning(agent.ownerId, agent.agentId, runId, now);
      await dayNotice(agent, 'too-large');
      return 'too-large';
    }
    let outcome: StandingStartOutcome;
    try {
      outcome = await deps.runtime.start(agent.ownerId, {
        agentId: agent.agentId, runId, connectionId: agent.connectionId, label: NOAH_STANDING_LABEL,
        prompt: (plan) => render(plan, context),
        ...(v2 ? { promptVersion: v2.version } : {}),
      });
    } catch { outcome = { kind: 'uncertain' }; }
    const after = deps.now();
    if (outcome.kind === 'admitted') {
      await store.markStarted(agent.ownerId, agent.agentId, runId, day, after);
      if (goal) await store.markRunGoal(runId, goal.goalId);
      if (terminal(outcome.state)) {
        const running = await store.agent(agent.ownerId, agent.agentId);
        if (running?.runningRunId === runId) await settleOne(running, { state: outcome.state, text: outcome.text, error: outcome.error });
      }
      return 'admitted';
    }
    if (outcome.kind === 'not-started') {
      if (outcome.why === 'quota') {
        await store.returnEvents(runId, standingNextUtcMidnight(after), after, { bump: false, maxAttempts: L.startRetries, reset: await isEarn(agent) });
        await store.releaseRunning(agent.ownerId, agent.agentId, runId, after);
        await dayNotice(agent, 'quota');
        return 'quota';
      }
      // 「稼ぐ」の Agent: 一時の混雑と、その日の枠が無い時が、同じ返事（busy）になる。一時の混雑で次の日へ回らないよう、およそ 1 時間やり直し、
      // それでも空かなければ、失敗にせず、quota と同じに次の日へ回す。
      const crowded = outcome.why === 'busy' && await isEarn(agent), retries = crowded ? L.earnStartRetries : L.startRetries;
      if (crowded && events.some((event) => event.attempts >= retries)) {
        await store.returnEvents(runId, standingNextUtcMidnight(after), after, { bump: false, maxAttempts: L.startRetries, reset: true });
        await store.releaseRunning(agent.ownerId, agent.agentId, runId, after);
        await dayNotice(agent, 'earn:full');
        return 'quota';
      }
      const failed = await store.returnEvents(runId, after + L.startRetryMs, after, { bump: true, maxAttempts: retries });
      await store.releaseRunning(agent.ownerId, agent.agentId, runId, after, { failStreakDelta: failed > 0 ? 1 : 0 });
      if (failed > 0) await maybePause(agent);
      return failed > 0 ? 'not-started-failed' : 'not-started';
    }
    if (outcome.kind === 'attention') {
      await store.returnEvents(runId, after, after, { bump: false, maxAttempts: L.startRetries });
      if (await store.releaseRunning(agent.ownerId, agent.agentId, runId, after, { attention: outcome.why })) await dayNotice(agent, `attention:${outcome.why}`);
      return 'attention';
    }
    // 受付の返事が分からない: 出来事も印もそのまま。受ける段（5.4）が確かめる。送り直さない。
    return 'uncertain';
  }
  async function maybePause(agent: StandingAgentRow) {
    if (await store.pauseOnFailures(agent.ownerId, agent.agentId, L.failuresToPause, deps.now())) await dayNotice(agent, 'paused:failures');
  }
  async function startRuns(scope: Scope): Promise<number> {
    const now = deps.now();
    let started = 0;
    const closed = new Map<string, boolean>();
    for (const agent of await store.candidates(now, scope.ownerId ? L.startsPerTick : L.candidatesPerTick, scope.ownerId)) {
      if (started >= L.startsPerTick) break;
      if (!scope.ownerId) {
        // 全員の合図では、閉じても続く人の物だけ。closedRuns は、1 回の合図の中で本人ごとに 1 回だけ読む。
        if (!closed.has(agent.ownerId)) closed.set(agent.ownerId, await deps.closedRuns(agent.ownerId).then((v) => v === true, () => false));
        if (!closed.get(agent.ownerId)) continue;
      }
      try {
        const result = await startOne(agent);
        // 仕事が無かった Agent は、始めた数に入れない（待っている人の番を使わない）。
        if (!['busy-owner', 'empty', 'no-new-work', 'later', 'closed'].includes(result)) started += 1;
        log({ stage: 'start', outcome: result });
      } catch { log({ stage: 'start', outcome: 'error' }); }
    }
    return started;
  }

  // ---------------- 5.4 受ける ----------------
  async function failRun(agent: StandingAgentRow, runId: string, status: 'failed' | 'unknown') {
    if (!await store.failRun(agent.ownerId, agent.agentId, runId, status, deps.now())) return;
    if (status === 'unknown') await dayNotice(agent, 'unknown-run');
    await maybePause(agent);
  }
  async function settleOne(agent: StandingAgentRow, known?: { state: string; text?: string; error?: string } | null): Promise<string> {
    const runId = agent.runningRunId!, now = deps.now();
    const stuck = now - (agent.runningSince ?? now) >= L.leaseStuckMs;
    let result = known;
    if (result === undefined) {
      try { result = await deps.runtime.poll(agent.ownerId, { agentId: agent.agentId, runId }); }
      catch {
        // 読めなかった（通信）。期限までは待つ。期限を過ぎたら、分からない。
        if (!stuck) return 'waiting';
        await failRun(agent, runId, 'unknown'); return 'unknown';
      }
    }
    if (!result) {
      // 始めた直後は、仕事の記録がまだ無い（受付の途中）。5 分までは待つ。
      if (now - (agent.runningSince ?? now) < L.missingGraceMs) return 'waiting';
      await failRun(agent, runId, 'unknown'); return 'unknown';
    }
    if (['queued', 'running'].includes(result.state)) {
      if (!stuck) return 'waiting';
      await failRun(agent, runId, 'unknown'); return 'unknown';
    }
    if (result.state === 'returned' && typeof result.text === 'string' && result.text.trim()) { await writeResult(agent, runId, result.text); return 'returned'; }
    if (['returned', 'failed', 'cancelled'].includes(result.state)) { await failRun(agent, runId, 'failed'); return 'failed'; }
    await failRun(agent, runId, 'unknown');
    return 'unknown';
  }
  async function writeResult(agent: StandingAgentRow, runId: string, text: string) {
    const owner = agent.ownerId, id = agent.agentId, now = deps.now();
    const v2 = deps.hands ? await deps.hands.isV2(owner, id, runId).catch(() => false) : false;
    const parsed = parseStandingResult(text, v2 ? 'v2' : 'v1');
    const record = await deps.agents.get(owner, id).catch(() => null);
    if (v2 && deps.hands) {
      // 手（作業票 293）: 受け終える前に、use: を 1 つずつ門に通す。2 回受けても、同じ実行の同じ番は 1 回だけ動く。
      try {
        const acted = await deps.hands.act({ ownerId: owner, agentId: id, runId, plan: record?.plan ?? null, uses: parsed.uses });
        for (const event of acted.events) await enqueue({ ownerId: owner, agentId: id, source: 'work_returned', eventKey: event.eventKey, payload: { at: now, text: event.text } });
        for (const n of acted.notices) await notice(agent, n.code, n.key, n.immediate);
      } catch { log({ stage: 'hands', outcome: 'error' }); }
    }
    const title = parsed.title || standingHead(record?.name ?? '', L.titleChars);
    const memory: Parameters<NoahStandingStore['settleReturned']>[0]['memory'] = [];
    for (const item of parsed.remember) {
      memory.push({ path: item.path, cipher: await cipher.seal(owner, standingMemoryAad(id, item.path), { text: item.text }), bytes: utf8(item.text), writtenBy: 'agent', confirmed: item.path.startsWith('progress/') });
    }
    const lastResult = standingHead(parsed.body, L.lastResultChars);
    memory.push({ path: 'last-result', cipher: await cipher.seal(owner, standingMemoryAad(id, 'last-result'), { text: lastResult, at: now }), bytes: utf8(lastResult), writtenBy: 'system', confirmed: true });
    // 「稼ぐ」の Agent: 前と同じ結果・止まる工程に着いた・自分の予定だけで続けて動いた回が上限の時は、次の予定を置かずに、本人の一言を待つ。
    const mark = await store.runGoal(runId), goalId = mark?.replace('~', '') ?? null;
    if (goalId && mark !== goalId) await store.markRunGoal(runId, goalId); // 結果が返ったので、受け付けられていた
    let next = parsed.next, waits = false;
    if (goalId || (parsed.next && await isEarn(agent))) {
      const before = await store.memoryOne(owner, id, 'last-result');
      const same = !!before && (await openJson<{ text?: string }>(owner, standingMemoryAad(id, 'last-result'), before.bodyCipher))?.text === lastResult;
      const stops = goalId ? (await goalIn(await store.timer(owner, goalId)))?.stops ?? [] : [], body = squash(parsed.body);
      waits = same || stops.some((stop) => body.includes(squash(stop))) || (!!parsed.next && await store.followUpRuns(owner, id) >= L.earnFollowUps);
      if (waits) next = null;
    }
    const pushAfter = standingPushAfter(now, agent.timeZone);
    let ask: StandingNewMessage | null = null, report: StandingNewMessage | null = null;
    if (parsed.ask) {
      const askId = uuid();
      ask = {
        id: askId, ownerId: owner, agentId: id, runId, dedupeKey: `${runId}:ask`, kind: 'ask', code: null,
        contentCipher: await cipher.seal(owner, standingMessageAad(id, askId), { title, question: parsed.ask.question, choices: parsed.ask.choices }),
        bodySha256: null, askExpiresAt: now + L.askTtlMs, state: 'new', push: 'pending', pushAfter, createdAt: now,
      };
    }
    if (parsed.say && parsed.body) {
      const reportId = uuid(), reportBody = standingFitReport(title, parsed.body), sha = await sha256(reportBody);
      const dropped = (await store.lastReportSha(owner, id)) === sha;
      report = {
        id: reportId, ownerId: owner, agentId: id, runId, dedupeKey: `${runId}:report`, kind: 'report', code: null,
        contentCipher: await cipher.seal(owner, standingMessageAad(id, reportId), { title, body: reportBody }), bodySha256: sha, askExpiresAt: null,
        state: dropped ? 'dropped' : 'new', push: dropped ? 'none' : 'pending', pushAfter: dropped ? 0 : pushAfter, createdAt: now,
      };
      if (!dropped) {
        const current = await store.memoryOne(owner, id, 'reported');
        const old = (current ? await openJson<{ items?: { title: string; at: number }[] }>(owner, standingMemoryAad(id, 'reported'), current.bodyCipher) : null)?.items ?? [];
        const items = [{ title, at: now }, ...old].slice(0, L.reportedKeep);
        const body = { items };
        memory.push({ path: 'reported', cipher: await cipher.seal(owner, standingMemoryAad(id, 'reported'), body), bytes: Math.min(utf8(JSON.stringify(body)), L.memoryFileBytes), writtenBy: 'system', confirmed: true });
      }
    }
    const followUp = next ? { id: uuid(), dueAt: now + next.minutes * 60_000, note: standingHead(next.reason, L.nextReasonChars), max: L.followUps } : null;
    const applied = await store.settleReturned({
      ownerId: owner, agentId: id, runId, now, memory, memoryFiles: L.memoryFiles, followUp, ask, report,
      answersBefore: agent.runningSince ?? now,
    });
    // 「ここまでできました」は、目的ごとに 1 回だけ。同じ回に試作の知らせか質問が届く時は、鳴らすのはそちらだけにする。
    if (applied && waits) await notice(agent, 'earn:reached', `earn:reached:${goalId ?? id}`, false, !!ask || report?.push === 'pending');
    log({ stage: 'settle', outcome: applied ? 'returned' : 'already', say: parsed.say, ask: !!parsed.ask, remember: parsed.remember.length, next: !!parsed.next, ignored: parsed.ignored, ...(v2 ? { uses: parsed.uses.length } : {}) });
  }
  async function settleRuns(scope: Scope): Promise<number> {
    let settled = 0;
    for (const agent of await store.running(L.settlesPerTick, scope.ownerId)) {
      try {
        const result = await settleOne(agent);
        if (result !== 'waiting') settled += 1;
        log({ stage: 'poll', outcome: result });
      } catch { log({ stage: 'poll', outcome: 'error' }); }
    }
    return settled;
  }

  // ---------------- 5.5 届ける ----------------
  async function dispatch(scope: Scope): Promise<number> {
    const now = deps.now();
    let pushed = 0;
    const zones = new Map<string, string>();
    for (const message of await store.duePushes(now, L.dispatchPerTick, scope.ownerId)) {
      try {
        if (message.kind === 'report') {
          const key = `${message.ownerId}\0${message.agentId}`;
          if (!zones.has(key)) zones.set(key, (await store.agent(message.ownerId, message.agentId))?.timeZone ?? 'UTC');
          const since = standingLocalDayStart(now, zones.get(key)!);
          if (await store.sentReports(message.ownerId, since, message.agentId) >= L.pushPerAgentDaily
            || await store.sentReports(message.ownerId, since) >= L.pushPerOwnerDaily) {
            await store.setPush(message.id, 'pending', 'skipped');
            continue;
          }
        }
        if (!deps.notify) { await store.setPush(message.id, 'pending', 'skipped'); continue; }
        // 鳴らす前に sent を取る（同じ知らせを 2 回鳴らさない。失敗しても送り直さない）。
        if (!await store.setPush(message.id, 'pending', 'sent')) continue;
        try { await deps.notify(message.ownerId, `standing:${message.id}`); pushed += 1; }
        catch { await store.setPush(message.id, 'sent', 'skipped'); }
      } catch { log({ stage: 'dispatch', outcome: 'error' }); }
    }
    return pushed;
  }

  // ---------------- 5.6 片付け ----------------
  async function sweep(scope: Scope): Promise<number> {
    const now = deps.now();
    let swept = 0;
    for (const ask of await store.expiredAsks(now, scope.ownerId)) {
      try {
        if (await store.expireAsk(ask.id, ask.revision)) {
          swept += 1;
          const agent = await store.agent(ask.ownerId, ask.agentId);
          await notice({ ownerId: ask.ownerId, agentId: ask.agentId, timeZone: agent?.timeZone ?? 'UTC' }, 'ask-expired', `ask-expired:${ask.id}`);
        }
      } catch { log({ stage: 'sweep', outcome: 'error' }); }
    }
    const lost = await store.expirePending(now - L.pendingTtlMs, now, scope.ownerId).catch(() => []);
    swept += lost.length;
    // 「稼ぐ」の Agent: 始まらないまま期限で消えた事を、黙っていない（1 日に 1 回まで）。見るだけの合図（schedule）が消えた時と、本人が止めている時は、言わない。
    const told = new Set<string>();
    for (const event of lost) {
      const key = `${event.ownerId}\0${event.agentId}`;
      if (event.source === 'schedule' || told.has(key)) continue;
      told.add(key);
      try {
        const agent = await store.agent(event.ownerId, event.agentId);
        if (agent && agent.state !== 'paused' && await isEarn(agent)) await dayNotice(agent, 'earn:expired');
      } catch { log({ stage: 'sweep', outcome: 'error' }); }
    }
    for (const agent of await store.idleAgents(now, L.idleMs, L.idleReports, scope.ownerId)) {
      try {
        if (await store.systemState(agent.ownerId, agent.agentId, 'paused', 'idle', now)) { swept += 1; await dayNotice(agent, 'paused:idle'); }
      } catch { log({ stage: 'sweep', outcome: 'error' }); }
    }
    return swept;
  }

  // ---------------- 5.7 合図と「進めて」 ----------------
  async function run(scope: Scope) {
    const timers = await fireTimers(scope).catch(() => 0);
    await sweep(scope).catch(() => 0);
    const settled = await settleRuns(scope).catch(() => 0);
    const started = await startRuns(scope).catch(() => 0);
    const pushed = await dispatch(scope).catch(() => 0);
    return { timers, started, settled, pushed };
  }
  async function tick(): Promise<{ disabled: true } | { timers: number; started: number; settled: number; pushed: number }> {
    if (!open) return { disabled: true };
    const counts = await run({});
    log({ stage: 'tick', ...counts });
    return counts;
  }
  /** 本人の画面から。20 秒以内の 2 回目は何もしない（ran: false）。 */
  async function pump(ownerId: string): Promise<{ ran: boolean; timers?: number; started?: number; settled?: number; pushed?: number }> {
    if (!open) return { ran: false };
    if (!await store.pump(ownerId, deps.now(), L.pumpMinMs)) return { ran: false };
    return { ran: true, ...await run({ ownerId }) };
  }

  return { enqueue, handNotice, fireTimers, startRuns, settleRuns, dispatch, sweep, tick, pump };
}
export type NoahStandingEngine = ReturnType<typeof createNoahStandingEngine>;
/** 画面に返す知らせの形に開く（開けない行は、題名と本文を空にして返す。行は隠さない）。 */
export async function openStandingMessage(cipher: NoahSnsCipher, message: StandingMessageRow) {
  let content: { title?: string; body?: string; question?: string; choices?: string[] } | null = null;
  let answer: string | null = null;
  if (message.contentCipher) { try { content = await cipher.open(message.ownerId, standingMessageAad(message.agentId, message.id), message.contentCipher); } catch { content = null; } }
  if (message.answerCipher) { try { answer = (await cipher.open<{ text?: string }>(message.ownerId, standingAnswerAad(message.agentId, message.id), message.answerCipher))?.text ?? null; } catch { answer = null; } }
  return {
    id: message.id, agentId: message.agentId, kind: message.kind, code: message.code,
    title: typeof content?.title === 'string' ? content.title : '', body: typeof content?.body === 'string' ? content.body : '',
    question: message.kind === 'ask' ? (typeof content?.question === 'string' ? content.question : '') : null,
    choices: message.kind === 'ask' && Array.isArray(content?.choices) ? content!.choices!.filter((c) => typeof c === 'string') : [],
    answer, state: message.state, revision: message.revision, createdAt: message.createdAt, askExpiresAt: message.askExpiresAt,
  };
}
