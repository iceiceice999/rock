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
  standingEventAad, standingFitReport, standingHead, standingLocalDayStart, standingLocalMonth, standingMonthlyRing, standingMemoryAad, standingMessageAad, standingNextDue, standingNextUtcMidnight,
  standingPushAfter, standingSpread, standingStartsPerTick, standingTimerAad, standingUtcDay, type NoahStandingDigestBody, type NoahStandingSource,
} from './noah-standing-contract.ts';
import { STANDING_GAVE_UP, type NoahStandingStore, type StandingAgentRow, type StandingMessageRow, type StandingNewMessage, type StandingTimerRow } from './noah-standing-store.ts';
import { wakeWork } from './eve-next-work.ts';
import { NOAH_HANDS_LIMITS, NOAH_HAND_EVENT_PREFIX, NOAH_HAND_RESULT_SOURCE, noahVenue } from './noah-hands.ts';
import type { StandingHands } from './noah-hands-runner.ts';
import { ownerScopeFor } from './owner-intent.ts';

export type StandingStartOutcome =
  | { kind: 'admitted'; state: string; text?: string; error?: string }
  | { kind: 'not-started'; why: 'quota' | 'quota-all' | 'full' | 'busy' | 'other' }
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
  /** 最初の入金が確かめられて、試しが終わった時刻（終わっていない・試しでない時は null）。省くと、戻った知らせは出さない。 */
  trialEndedAt?(owner: string): Promise<number | null>;
  notify?: (owner: string, source: string) => Promise<void>;
  /** since より後に、1 日のまとめ（lib/noah-daily-digest-server.ts）を送ったか。送った日は、report を鳴らさない（同じ日に 2 通にしない。受信箱には残る）。 */
  digested?: (owner: string, since: number) => Promise<boolean>;
  log?: (line: Record<string, unknown>) => void;
  /** 予定の時刻を後ろへずらす幅の上限。省くと NOAH_STANDING_LIMITS.scheduleSpreadMs。 */
  spreadMs?: number;
  /** 続けて任せるを人で限っている時だけ渡る（作業票 412 の D7）。偽の人の Agent は、始める前の確かめより先に止める（確かめが要る状態にも、枠切れの知らせにもしない。開けると続く）。 */
  allows?: (ownerId: string) => Promise<boolean>;
  /** 開いているか（仕様書 3 章）。偽なら tick と pump は D1 に触らない。省くと真。 */
  open?: boolean;
  /** 手（作業票 293。lib/noah-hands-runner.ts）。設定 NOAH_HANDS が閉じている間は渡さない（渡さない時の動きは、今と 1 バイトも変わらない）。 */
  hands?: StandingHands;
  /** 既定は未設定。既存の稼ぐ予定と開始の合図だけを、1 工程の実行役へ渡す。 */
  earnEngine?: {
    open(owner: string): Promise<boolean>;
    advance(agent: StandingAgentRow, until: number, notify: (at: number) => Promise<void>): Promise<boolean>;
  };
  /**
   * 始める前の、Agent ごとの確かめ（W-eve-earn-phrase-3。lib/eve-earn-agent.ts の eveEarnPreflight）。
   * - 'authorize': その理由で「確かめが要ります」にして、始めない。
   * - 'later': 確かめが読めない。'closed': 設定が閉じている。どちらも、今回は始めない。失敗にも、確かめの要る物にも数えない。
   *   出来事は startRetryMs だけ待たせる（待ちの列の先頭に居続けて、ほかの Agent の番を使わないように）。待たせている間も、期限（pendingTtlMs）は進む。
   * 「稼ぐ」の Agent の出来事が消えた事を知らせる時も、文を選ぶために呼ぶ（'closed' かどうかだけを見る）。
   * null または未設定なら、そのまま続ける。読み取り例外は、'later' と同じ。
   */
  preflight?: (agent: StandingAgentRow) => Promise<'authorize' | 'later' | 'closed' | null>;
};
/** until は、この段が使ってよい時刻の終わり（過ぎたら、残りは次の合図へ回す）。 */
type Scope = { ownerId?: string; until?: number };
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
  const spreadMs = deps.spreadMs ?? L.scheduleSpreadMs;
  const late = (scope: Scope) => scope.until !== undefined && deps.now() >= scope.until;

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
  const isEarn = async (agent: StandingAgentRow) => await maybeEarn(agent) === true;
  /** 「稼ぐ」の印の Agent か。読めなかった時は null（出来事を黙って消さない側に倒すため）。 */
  const maybeEarn = async (agent: StandingAgentRow): Promise<boolean | null> => {
    try { return (await store.earnAgent(agent.ownerId))?.agentId === agent.agentId; } catch { return null; }
  };

  /** Noah からの知らせの行（文は置かず、符号だけ）。 */
  function noticeRow(agent: Pick<StandingAgentRow, 'ownerId' | 'agentId' | 'timeZone'>, code: string, dedupeKey: string, immediate = false, more: { id?: string; silent?: boolean; pushAfter?: number } = {}): StandingNewMessage {
    const now = deps.now();
    return {
      id: more.id ?? uuid(), ownerId: agent.ownerId, agentId: agent.agentId, runId: null, dedupeKey: standingHead(dedupeKey, 120), kind: 'notice', code,
      contentCipher: null, bodySha256: null, askExpiresAt: null, state: 'new', push: more.silent ? 'none' : 'pending', pushAfter: more.pushAfter ?? (immediate ? now : standingPushAfter(now, agent.timeZone)), createdAt: now,
    };
  }
  /** Noah からの知らせ。書けなくても、先へ進む。 */
  async function notice(...input: Parameters<typeof noticeRow>) {
    await store.insertMessage(noticeRow(...input)).catch(() => false);
  }
  /** 後から届いた手の結果の知らせ（作業票 350。lib/noah-hands-device-server.ts から）。その Agent が無ければ何もしない。immediate が false の時は、夜を避ける。 */
  async function handNotice(ownerId: string, agentId: string, code: string, dedupeKey: string, immediate = true) {
    const agent = await store.agent(ownerId, agentId);
    if (agent) await notice(agent, code, dedupeKey, immediate);
  }
  /**
   * 続けて出る知らせを、まとめて 1 回にする（返信・納品。W-noah-job-fetch-3）。今の区切りの終わりに鳴らし、夜なら朝まで待つ。鳴らす時刻が同じ物は、1 つの知らせになる。
   * 区切りの終わりに鳴らすので、知らせの後に、同じ区切りの物が黙って増える事は無い。
   */
  async function gatherNotice(ownerId: string, agentId: string, code: string) {
    const agent = await store.agent(ownerId, agentId);
    if (!agent) return;
    const slot = NOAH_HANDS_LIMITS.noticeGatherMs, at = standingPushAfter((Math.floor(deps.now() / slot) + 1) * slot, agent.timeZone);
    await notice(agent, code, `${code}:${String(at)}`, false, { pushAfter: at });
  }
  const dayRow = (agent: StandingAgentRow, code: string, keyOf = code) => noticeRow(agent, code, `${keyOf}:${standingUtcDay(deps.now())}`);
  const dayNotice = (agent: StandingAgentRow, code: string) => notice(agent, code, `${code}:${standingUtcDay(deps.now())}`);
  /**
   * 「稼ぐ」の Agent の出来事が、始まらないまま・失敗で消える時の知らせの行。1 日に 1 回まで。
   * 設定が閉じている時は、「もう一度『稼ぎたい』と送ると」と誘わない文の符号にする（送っても、何も起きないため）。鍵は同じなので、2 つは出ない。
   * notice と違い、書けなかった事を飲み込まない: 書けない時は、出来事も消さない（受入 13）。
   */
  async function earnRow(agent: StandingAgentRow, code: 'earn:expired' | 'earn:failed') {
    const shut = await deps.preflight?.(agent).catch(() => null) === 'closed';
    return dayRow(agent, shut ? `${code}-closed` : code, code);
  }
  /** 失敗で消える時に、消す文と同じまとまりで書く知らせ。「稼ぐ」でないと分かっている時は undefined（今までどおり）。 */
  async function lostNotice(agent: StandingAgentRow, status: 'failed' | 'unknown') {
    if (await maybeEarn(agent) === false) return undefined;
    return { ...(status === 'unknown' ? { notice: dayRow(agent, 'unknown-run'), always: true as const } : { notice: await earnRow(agent, 'earn:failed') }), paused: dayRow(agent, 'paused:failures'), limit: L.failuresToPause };
  }

  // ---------------- 5.1 出来事を足す ----------------
  async function enqueue(input: { ownerId: string; agentId: string; source: NoahStandingSource; eventKey: string; payload: EventPayload; notBefore?: number; timer?: Pick<StandingTimerRow, 'id' | 'revision'> }): Promise<{ accepted: boolean; duplicate?: boolean; merged?: boolean }> {
    if (!NOAH_STANDING_SOURCES.includes(input.source) || typeof input.eventKey !== 'string' || input.eventKey.length < 3 || input.eventKey.length > 300) return { accepted: false };
    const payload: EventPayload = { at: Number.isSafeInteger(input.payload?.at) ? input.payload.at : deps.now() };
    if (typeof input.payload?.text === 'string' && input.payload.text) payload.text = standingHead(input.payload.text, L.eventPayloadChars);
    if (typeof input.payload?.request === 'string' && input.payload.request) payload.request = standingHead(input.payload.request, L.requestChars);
    if (input.payload?.trigger === 'new') payload.trigger = 'new';
    const sealed = await cipher.seal(input.ownerId, standingEventAad(input.agentId, input.eventKey), payload);
    const outcome = await store.enqueueEvent({ id: uuid(), ownerId: input.ownerId, agentId: input.agentId, source: input.source, eventKey: input.eventKey, payloadCipher: sealed, now: deps.now(), notBefore: input.notBefore, timer: input.timer });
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
      if (late(scope)) break;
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
          await enqueue({ ownerId: timer.ownerId, agentId: timer.agentId, source: timer.kind, eventKey: `timer:${timer.id}:${timer.dueAt}`, payload, timer,
            // 同じ時刻に全員が重ならないように、本人が決めた時刻から少し後ろへずらす（毎回同じ幅）。
            ...(timer.kind === 'schedule' ? { notBefore: timer.dueAt + standingSpread(timer.agentId, spreadMs) } : {}) });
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
  /** もう伝えた事のうち、入力に入れる分（新しい順）。返事の follows の番号は、この並びで数える。 */
  const toldItems = (items: { title?: string; at?: number; id?: string }[]) => items.filter((i) => typeof i?.title === 'string' && Number.isSafeInteger(i.at)).slice(0, L.reportedInInput);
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
    let goal = '', ownerNotes = '', lastResult = '';
    let alreadyTold: { title: string; at: number }[] = [];
    const progress: { name: string; text: string }[] = [], notes: { name: string; text: string }[] = [];
    for (const row of memory) {
      if (row.path === 'goal') goal = await text(row.path, row.bodyCipher);
      else if (row.path === 'owner-notes') ownerNotes = await text(row.path, row.bodyCipher);
      else if (row.path === 'last-result') lastResult = await text(row.path, row.bodyCipher);
      else if (row.path === 'reported') {
        const items = (await openJson<{ items?: { title?: string; at?: number }[] }>(owner, standingMemoryAad(id, row.path), row.bodyCipher))?.items ?? [];
        alreadyTold = toldItems(items).map((i) => ({ title: i.title!, at: i.at! }));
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
      goal, now: deps.now(), timeZone: agent.timeZone, request, wokenBy, answers, ownerNotes,
      progress: progress.slice(-L.progressInInput), alreadyTold, lastResult, notes: notes.slice(-L.notesInInput),
    }, (context) => render(plan, context), NOAH_CLOUD_LIMITS.promptBytes);
  }

  // ---------------- 5.3 実行を始める ----------------
  async function attention(agent: StandingAgentRow, why: string) {
    if (await store.systemState(agent.ownerId, agent.agentId, 'attention', why, deps.now())) await dayNotice(agent, `attention:${why}`);
  }
  /** モデルを呼ばずに終えた「新しい事が無い回」の印を、前の回の成果の行に足す（文は変えない。R-noah-standing-03）。 */
  async function markQuiet(agent: StandingAgentRow, now: number): Promise<void> {
    const owner = agent.ownerId, id = agent.agentId, aad = standingMemoryAad(id, 'last-result');
    const row = await store.memoryOne(owner, id, 'last-result');
    const old = row ? await openJson<{ text?: string; at?: number }>(owner, aad, row.bodyCipher) : null;
    if (row && !old) return; // 開けない成果を、空の文で上書きしない。
    const text = old?.text ?? '';
    await store.putMemory({ ownerId: owner, agentId: id, path: 'last-result', cipher: await cipher.seal(owner, aad, { ...old, text, quietAt: now }), bytes: utf8(text), writtenBy: 'system', maxFiles: L.memoryFiles, now });
  }
  /** 判断の門。取った（か、取る前に読んだ）出来事の中に、新しい仕事があるか。runId は、取った後だけ（その実行自身を数えない）。開けない予定は、今までと同じ予定として扱う。 */
  async function hasNewWork(agent: StandingAgentRow, events: Awaited<ReturnType<NoahStandingStore['claimEvents']>>, runId = ''): Promise<boolean> {
    const wakes = await Promise.all(events.map(async (event) => {
      const payload = event.source === 'schedule' ? await openJson<EventPayload>(agent.ownerId, standingEventAad(agent.agentId, event.eventKey), event.payloadCipher) : null;
      return { id: event.id, source: event.source, ...(payload?.trigger === 'new' ? { trigger: 'new' as const } : {}) };
    }));
    if (wakeWork(wakes) !== 'review') return false;
    // 「稼ぐ」の Agent が、自分で置いた予定だけで起きた時は、続けて earnFollowUps 回まで（新しい事が無いのに、モデルを呼び続けない）。
    if (!wakes.some((wake) => wake.source === 'follow_up') || wakes.some((wake) => wake.source !== 'follow_up' && wake.trigger !== 'new')) return true;
    return !await isEarn(agent) || await store.followUpRuns(agent.ownerId, agent.agentId, runId) < L.earnFollowUps;
  }
  /**
   * 待ちの出来事を取り、判断の門を通す。新しい仕事が無い回（モデルを使わない見張り）は、ここで終える。
   * 起きる回数（markStarted）にも、クラウドの枠（runtime.start）にも数えない。上限と枠を使い切った時は、取る前に watchOnly で見る。
   * 途中で失敗した時は、まだ何も始めていないので、取った物を待ちに戻してから投げる（印を残すと、後で「結果が分からない」失敗になる）。
   */
  async function takeWork(agent: StandingAgentRow, now: number) {
    const runId = uuid();
    try {
      if (!await store.claimRunning(agent.ownerId, agent.agentId, runId, now, agent.revision)) return 'busy-owner' as const;
      const events = await store.claimEvents(agent.ownerId, agent.agentId, runId, now, L.eventsPerRun, now - L.pendingTtlMs);
      if (!events.length) { await store.releaseRunning(agent.ownerId, agent.agentId, runId, now); return 'empty' as const; }
      if (!await hasNewWork(agent, events, runId)) {
        await markQuiet(agent, now).catch(() => { log({ stage: 'quiet', outcome: 'error' }); });
        await store.finishEvents(runId, 'skipped', 'no-new-work', now);
        await store.releaseRunning(agent.ownerId, agent.agentId, runId, now);
        return 'no-new-work' as const;
      }
      // 始める時の目的の番号を、この実行の出来事に残す（「稼ぐ」の Agent だけ。受付が分かるまでは ~ 付き）。
      const schedule = await store.ownerSchedule(agent.ownerId, agent.agentId), goal = await goalIn(schedule);
      if (goal) await store.markRunGoal(runId, `~${goal.goalId}`);
      return { runId, events, schedule, goal };
    } catch (error) { return undo(agent, runId, now, error); }
  }
  /** 取った出来事を、時の来た待ちのまま戻す（始めていない。回数も失敗の数も増やさない）。同じ本人のほかの Agent が待っていれば、その後ろに並ぶ。 */
  const putBack = (agent: StandingAgentRow, runId: string, now: number) => store.returnRun(agent.ownerId, agent.agentId, runId, now, { later: true });
  /**
   * 途中で失敗した時に、取った物を待ちに戻してから、その失敗を投げ直す。
   * 使ってよいのは、受付（runtime.start）に渡す前と、受付が「始めていない」と答えた後だけ。受付の返事が分からない時・受け付けた後には使わない（2 回動く）。
   * answered は、受付が答えた後。受付を呼び続けないように、試した数を足して、startRetryMs だけ待たせる。
   */
  async function undo(agent: StandingAgentRow, runId: string, now: number, error: unknown, answered?: { giveUpAfter?: number }): Promise<never> {
    await (answered ? store.returnRun(agent.ownerId, agent.agentId, runId, now, { notBefore: now + L.startRetryMs, bump: true, ...answered }) : putBack(agent, runId, now))
      .catch(() => { log({ stage: 'put-back', outcome: 'error' }); });
    throw error;
  }
  /**
   * 上限か枠を使い切った時に、始めずに見る。モデルを使わない見張りだけなら、いつもどおり終えて、その結果を返す（枠切れとは言わない）。
   * 仕事が待っている時は null。その時は読むだけで、実行の印も出来事も取らない（途中で切れても、待ちのまま残る）。
   */
  async function watchOnly(agent: StandingAgentRow, now: number): Promise<string | null> {
    const waiting = await store.pendingEvents(agent.ownerId, agent.agentId, now, L.eventsPerRun, now - L.pendingTtlMs);
    if (!waiting.length) return 'empty';
    if (await hasNewWork(agent, waiting)) return null;
    const taken = await takeWork(agent, now);
    if (typeof taken === 'string') return taken;
    // 読んでから取るまでの間に、仕事が来た。
    await putBack(agent, taken.runId, now).catch((error: unknown) => undo(agent, taken.runId, now, error));
    return null;
  }
  async function ownerTurn(agent: StandingAgentRow, at: number) {
    // まとめの有無と、その日の上限は通常の report と同じ道で判定する。
    const id = uuid(), day = standingLocalDayStart(at, agent.timeZone);
    const report = noticeRow(agent, 'earn:reached', `earn:turn:${day}`, false, { id });
    const contentCipher = await cipher.seal(agent.ownerId, standingMessageAad(agent.agentId, id), {
      title: 'あなたの番です', body: '稼ぐ運転で、あなたの確認が必要な工程があります。手順と返す物を一覧で確認できます。',
    });
    await store.insertMessage({ ...report, kind: 'report', code: null, contentCipher });
  }
  async function startOne(agent: StandingAgentRow, scope: Scope, slot: { used: boolean }): Promise<string> {
    const now = deps.now(), day = standingUtcDay(now);
    if (deps.allows && !await deps.allows(agent.ownerId)) { await store.deferPending(agent.ownerId, agent.agentId, now + L.startRetryMs, { held: true }); return 'closed'; }
    // A watch-only tick can finish locally, even when the run provider or its connection is unavailable.
    let earn = false;
    if (deps.earnEngine && await deps.earnEngine.open(agent.ownerId) && await isEarn(agent)) {
      const waiting = await store.pendingEvents(agent.ownerId, agent.agentId, now, L.eventsPerRun, now - L.pendingTtlMs);
      earn = waiting.some((e) => e.source === 'schedule' || (e.source === 'owner_message' && /^earn(?:-(?:resume|switch|button))?:/u.test(e.eventKey)));
      if (earn && (slot.used || late(scope) || !deps.preflight)) return 'later';
    }
    if (!earn) {
      const watched = await watchOnly(agent, now);
      if (watched !== null) return watched;
    }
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
      const stop = await deps.preflight(agent).catch(() => 'later' as const);
      if (stop === 'later' || stop === 'closed') { await store.deferPending(agent.ownerId, agent.agentId, now + L.startRetryMs, { held: true }); return stop; }
      if (stop) { await attention(agent, stop); return 'attention'; }
    }
    if (earn && deps.earnEngine) {
      const owner = agent.ownerId, id = agent.agentId, runId = uuid();
      if (late(scope) || !await store.claimRunning(owner, id, runId, now, agent.revision)) return 'busy-owner';
      slot.used = true;
      try {
        const events = await store.claimEvents(owner, id, runId, now, L.eventsPerRun, now - L.pendingTtlMs, true);
        if (!events.length) return 'empty';
        const advanced = await deps.earnEngine.advance(agent, scope.until ?? now + L.tickMs, (at) => ownerTurn(agent, at));
        if (!advanced) {
          // 回の作成前・時刻待ち・保存の競合では、開始の合図を消費しない。
          const after = deps.now();
          await store.returnRun(owner, id, runId, after, { notBefore: after + L.startRetryMs });
          return 'later';
        }
        await store.markStarted(owner, id, runId, day, deps.now());
        await store.finishEvents(runId, 'done', null, deps.now());
        return 'earn-step';
      } finally {
        // 未完了の合図だけ待ちに戻す。部品の再呼出しは回のリース・版・呼び出し印で防ぐ。
        await store.returnPreparation(owner, id, runId, deps.now());
      }
    }
    const taken = await takeWork(agent, now);
    if (typeof taken === 'string') return taken;
    const { runId, goal } = taken;
    // 受付に断られ切ったのに、終える文を書けなかった物。受付は呼ばずに、終える所だけをやり直す。一緒に取った新しい頼みは、回数を足さずに待ちへ戻し、次の回に聞く。
    if (taken.events.some((event) => event.attempts >= STANDING_GAVE_UP)) return refused(agent, runId, now, STANDING_GAVE_UP - 1, null).catch((error: unknown) => undo(agent, runId, now, error));
    // 入力を組む所までは、まだ何も始めていない。失敗したら、取った物を待ちに戻す（次の合図で、やり直す）。
    const input = await buildInput(agent, record.plan, taken, now).catch((error: unknown) => undo(agent, runId, now, error));
    if (!input) return 'too-large';
    // ここから先は「送ったかもしれない」。準備の間に本人が設定を変えた・止めた時は、送らずに戻す。
    if (!await store.beginDispatch(agent.ownerId, agent.agentId, runId, agent.revision + 1, deps.now()).catch((error: unknown) => undo(agent, runId, now, error))) {
      await putBack(agent, runId, now).catch((error: unknown) => undo(agent, runId, now, error));
      return 'busy-owner';
    }
    const { v2, render, context } = input;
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
    // 受付が「始めていない」と答えた。片付けの途中で失敗しても、印を残さない（残すと、5 分後に「結果が分からない」失敗になる）。
    if (outcome.kind !== 'uncertain') return notStarted(agent, taken, outcome, after);
    // 受付の返事が分からない: 出来事も印もそのまま。受ける段（5.4）が確かめる。送り直さない。
    return 'uncertain';
  }
  /** 取った実行の、入力を組む。長すぎて組めない時は、知らせて終えて、null。 */
  async function buildInput(agent: StandingAgentRow, plan: SavedPersonalPlan, { runId, events, schedule }: Exclude<Awaited<ReturnType<typeof takeWork>>, string>, now: number) {
    // 手を持つ回（設定が開いていて、設計に手があり、生きている委任状がある回）だけ v2 の文。それ以外は今の v1 のまま。
    const v2 = deps.hands ? await deps.hands.prepare({ ownerId: agent.ownerId, agentId: agent.agentId, runId, plan }).catch(() => null) : null;
    // 手が止まったまま v1 で動く時は、本人に 1 回知らせる（同じ鍵の知らせは 1 行にしかならない）。
    const halted = v2 ? null : await deps.hands?.stopped?.({ ownerId: agent.ownerId, agentId: agent.agentId, plan }).catch(() => null);
    if (halted) await notice(agent, halted.code, halted.key, halted.immediate);
    const render = v2?.render ?? personalStandingPrompt;
    const context = await buildContext(agent, plan, events, schedule, render);
    if (context !== null) return { v2, render, context };
    // 知らせと終える文は、1 つのまとまり（書けない時は、待ちに戻って、後でやり直す）。
    await store.skipRun(agent.ownerId, agent.agentId, runId, 'too-large', now, dayRow(agent, 'too-large'));
    return null;
  }
  /** 受付が「始めていない」と答えた実行を、片付ける。知らせ・出来事・実行の印は、1 つのまとまりで書く。書けなかった時は、試した数を足して、少し待たせる。 */
  async function notStarted(agent: StandingAgentRow, { runId, events }: Exclude<Awaited<ReturnType<typeof takeWork>>, string>, outcome: Extract<StandingStartOutcome, { kind: 'not-started' | 'attention' }>, after: number): Promise<string> {
    let retries: number = L.startRetries;
    // もう 1 回やり直しても書けない時は、知らせだけをあきらめて戻す（出来事は消えない。書けない間、受付を呼び続けない）。書けたのに返事だけが失われた時は、2 回目は何も変えない。
    const back = async (how: Parameters<NoahStandingStore['returnRun']>[4]) => {
      const write = (more = {}) => store.returnRun(agent.ownerId, agent.agentId, runId, after, { ...how, ...more });
      await write().catch(() => write()).catch(() => write({ notice: undefined }));
    };
    try {
      if (outcome.kind === 'attention') {
        await back({ notBefore: after, attention: outcome.why, notice: dayRow(agent, `attention:${outcome.why}`) });
        return 'attention';
      }
      if (outcome.why === 'quota' || outcome.why === 'quota-all') {
        // quota-all は、みんなの分の枠が無い（本人の枠ではない）。どちらも、待ちは消さず、枠が戻る時刻に続ける。
        await back({ notBefore: standingNextUtcMidnight(after), reset: await isEarn(agent), notice: dayRow(agent, outcome.why) });
        return outcome.why;
      }
      if (outcome.why === 'full') {
        // 同時に動かせる数がいっぱい。失敗ではないので、回数も失敗の数も増やさず、時の来た待ちのまま戻す（次の合図で、また見る）。
        await back({});
        return 'full';
      }
      // 「稼ぐ」の Agent: ほかの理由で受け付けられない時（busy。受付係の失敗・一時の混雑）は、次の日へすぐ回らないよう、およそ 1 時間やり直し、
      // それでも空かなければ、失敗にせず、quota と同じに次の日へ回す。
      const crowded = outcome.why === 'busy' && await isEarn(agent);
      if (crowded) retries = L.earnStartRetries;
      if (crowded && events.some((event) => event.attempts >= retries)) {
        await back({ notBefore: standingNextUtcMidnight(after), reset: true, notice: dayRow(agent, 'earn:full') });
        return 'quota';
      }
      return await refused(agent, runId, after, retries);
    } catch (error) {
      // 断られ切った物だけを、受付を呼ばずに終える印にする。次の日へ回す所だった物は、回数を越えさせず、もう一度聞く。
      const final = outcome.kind === 'not-started' && (outcome.why === 'busy' || outcome.why === 'other') && retries === L.startRetries;
      return undo(agent, runId, after, error, final ? { giveUpAfter: retries } : {});
    }
  }
  /** 受付に断られた出来事を待ちに戻し、maxAttempts を越えた物は失敗で終える。「稼ぐ」の Agent（かもしれない物）は、出来事が消える時の知らせまでを、同じまとまりで書く。 */
  async function refused(agent: StandingAgentRow, runId: string, now: number, maxAttempts: number, retryAt: number | null = now + L.startRetryMs): Promise<string> {
    const failed = await store.returnFailedStart(agent.ownerId, agent.agentId, runId, retryAt, now, maxAttempts, await lostNotice(agent, 'failed'));
    if (failed > 0) await maybePause(agent);
    return failed > 0 ? 'not-started-failed' : 'not-started';
  }
  /**
   * fail_streak に数えるのは、Agent 自身の実行の失敗（始まらない・返事が読めない）だけ（W-noah-standing-10）。
   * 外の売り場の失敗は、手の記録と noah_hand_brakes の側で数え、その相手だけを止める（lib/noah-hands-runner.ts の noahHandHarm）。ここには足さない。
   */
  async function maybePause(agent: StandingAgentRow) {
    if (await store.pauseOnFailures(agent.ownerId, agent.agentId, L.failuresToPause, deps.now())) await dayNotice(agent, 'paused:failures');
  }
  async function startRuns(scope: Scope): Promise<number> {
    const now = deps.now();
    let started = 0, tried = 0, allOut = false;
    const earnSlot = { used: false };
    // 全員の合図では、待っている人の数に合わせて、始める数を変える。
    const max = scope.ownerId ? L.startsPerTick : standingStartsPerTick(await store.waitingOwners(now, now - L.pendingTtlMs));
    for (const agent of await store.candidates(now, scope.ownerId ? max : L.candidatesPerTick + max, scope.ownerId, L.startRetries, max, now - L.pendingTtlMs)) {
      // 前の段が時間を使い切っていても、1 人は見る（始める段が、毎回 0 件にならないように）。
      if (started >= max || (tried > 0 && late(scope))) break;
      tried += 1;
      try {
        // 全員の合図では、閉じても続く人の物だけ。始める直前にも確かめる（契約が切れた人を動かさない）。
        if (!scope.ownerId && await checkClosedStatus(agent.ownerId, L.closedCheckMs) !== true) continue;
        if (allOut) {
          // みんなの分の枠が無いと分かった後は、クラウドへ聞かずに、枠が戻る時刻まで待たせる。
          if (await watchOnly(agent, now) !== null) continue;
          await store.deferPending(agent.ownerId, agent.agentId, standingNextUtcMidnight(now));
          await dayNotice(agent, 'quota-all');
          continue;
        }
        const result = await startOne(agent, scope, earnSlot);
        // 同時に動かせる数がいっぱいなら、この合図では、もう始めない（残りの人を呼んでも、断られるだけ）。
        if (result === 'full') { log({ stage: 'start', outcome: result }); break; }
        // 仕事が無かった Agent は、始めた数に入れない（待っている人の番を使わない）。
        if (!['busy-owner', 'empty', 'no-new-work', 'later', 'closed'].includes(result)) started += 1;
        if (result === 'quota-all') allOut = true;
        log({ stage: 'start', outcome: result });
      } catch { log({ stage: 'start', outcome: 'error' }); }
    }
    return started;
  }
  /** 閉じても続く人かを書き直す（始める時・画面を開いた時・closedCheckMs ごと）。 */
  async function checkClosedStatus(ownerId: string, minAgeMs = 0): Promise<boolean | null> {
    const value = await Promise.resolve().then(() => deps.closedRuns(ownerId)).then((v) => v === true, () => null);
    const now = deps.now();
    await store.setClosed(ownerId, value, now, minAgeMs);
    // 読めない人は自動の列で間を空ける。本人が画面から進める場合と、出来事の期限は同じまま。
    if (value === null) await store.delayAutomaticCheck(ownerId, now, now + L.closedCheckMs);
    if (value === false) await trialEndedNotice(ownerId).catch(() => { log({ stage: 'trial-ended', outcome: 'error' }); });
    return value;
  }
  async function checkClosed(ownerId: string, minAgeMs = 0): Promise<boolean> {
    return await checkClosedStatus(ownerId, minAgeMs) === true;
  }
  /**
   * 試しが終わって「開いている間だけ」に戻った事を、本人に 1 回だけ知らせる（W-noah-standing-1）。
   * 知らせの id を本人から決めるので、Agent がいくつあっても、確かめが重なっても、行は 1 つ（id は主キー）。
   * 入金の後に任せ始めた人は、戻った事にならないので知らせない。
   * 入金の確認から時間がたった人（その時は eSIM で続いていて、後で eSIM をやめた人など）には、古い理由を言わない。
   */
  async function trialEndedNotice(ownerId: string): Promise<void> {
    const endedAt = await deps.trialEndedAt?.(ownerId) ?? null;
    if (endedAt === null || deps.now() - endedAt > L.trialEndedNoticeMs) return;
    const h = await sha256(`noah-standing:trial-ended:${ownerId}`);
    const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
    if (await store.message(ownerId, id)) return;
    const agent = (await store.agents(ownerId)).find((a) => a.state === 'on' && a.createdAt <= endedAt);
    if (agent) await notice(agent, 'trial-ended', 'trial-ended', false, { id });
  }
  async function refreshClosed(scope: Scope): Promise<void> {
    for (const ownerId of await store.closedToCheck(deps.now() - L.closedCheckMs, L.closedChecksPerTick)) {
      if (late(scope)) break;
      await checkClosedStatus(ownerId).catch(() => { log({ stage: 'closed', outcome: 'error' }); });
    }
  }

  // ---------------- 5.4 受ける ----------------
  async function failRun(agent: StandingAgentRow, runId: string, status: 'failed' | 'unknown') {
    if (!await store.failRun(agent.ownerId, agent.agentId, runId, status, deps.now(), await lostNotice(agent, status))) return;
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
    // 手の知らせと結果は、どれも use: の行から出る。受け直した回・途中で失敗した回（結果が返らない）も、手のあった回として扱う。
    const usedHands = v2 && parsed.uses.length > 0;
    if (v2 && deps.hands) {
      // 手（作業票 293）: 受け終える前に、use: を 1 つずつ門に通す。2 回受けても、同じ実行の同じ番は 1 回だけ動く。
      try {
        const acted = await deps.hands.act({ ownerId: owner, agentId: id, runId, plan: record?.plan ?? null, uses: parsed.uses });
        for (const event of acted.events) await enqueue({ ownerId: owner, agentId: id, source: 'work_returned', eventKey: event.eventKey, payload: { at: now, text: event.text } });
        for (const n of acted.notices) await notice(agent, n.code, n.key, n.immediate);
      } catch { log({ stage: 'hands', outcome: 'error' }); }
    }
    // もう伝えた事。続き（follows）の番号は、この回の入力に入れた並びで数える。
    const told = await store.memoryOne(owner, id, 'reported');
    const old = (told ? await openJson<{ items?: { title: string; at: number; id?: string }[] }>(owner, standingMemoryAad(id, 'reported'), told.bodyCipher) : null)?.items ?? [];
    const title = parsed.title || standingHead(record?.name ?? '', L.titleChars);
    const memory: Parameters<NoahStandingStore['settleReturned']>[0]['memory'] = [];
    for (const item of parsed.remember) {
      memory.push({ path: item.path, cipher: await cipher.seal(owner, standingMemoryAad(id, item.path), { text: item.text }), bytes: utf8(item.text), writtenBy: 'agent', confirmed: item.path.startsWith('progress/') });
    }
    const lastResult = standingHead(parsed.body, L.lastResultChars);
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
        follows: parsed.follows ? toldItems(old)[parsed.follows - 1]?.id ?? null : null,
      };
      if (!dropped) {
        const items = [{ title, at: now, id: reportId }, ...old].slice(0, L.reportedKeep);
        const body = { items };
        memory.push({ path: 'reported', cipher: await cipher.seal(owner, standingMemoryAad(id, 'reported'), body), bytes: Math.min(utf8(JSON.stringify(body)), L.memoryFileBytes), writtenBy: 'system', confirmed: true });
      }
    }
    // 新しい事が無い回（質問も、新しい成果も、手の結果も無い）は、鳴らさず、画面に 1 行だけ出す時刻を残す（R-noah-standing-03）。
    const quiet = !ask && !usedHands && (!report || report.state === 'dropped');
    memory.push({ path: 'last-result', cipher: await cipher.seal(owner, standingMemoryAad(id, 'last-result'), { text: lastResult, at: now, ...(quiet ? { quietAt: now } : {}) }), bytes: utf8(lastResult), writtenBy: 'system', confirmed: true });
    const followUp = next ? { id: uuid(), dueAt: now + next.minutes * 60_000, note: standingHead(next.reason, L.nextReasonChars), max: L.followUps } : null;
    const applied = await store.settleReturned({
      ownerId: owner, agentId: id, runId, now, memory, memoryFiles: L.memoryFiles, followUp, ask, report,
      answersBefore: agent.runningSince ?? now,
    });
    // 「ここまでできました」は、目的ごとに 1 回だけ。同じ回に試作の知らせか質問が届く時は、鳴らすのはそちらだけにする。
    if (applied && waits) await notice(agent, 'earn:reached', `earn:reached:${goalId ?? id}`, false, { silent: !!ask || report?.push === 'pending' });
    log({ stage: 'settle', outcome: applied ? 'returned' : 'already', say: parsed.say, ask: !!parsed.ask, remember: parsed.remember.length, next: !!parsed.next, ignored: parsed.ignored, ...(v2 ? { uses: parsed.uses.length } : {}) });
  }
  async function settleRuns(scope: Scope): Promise<number> {
    let settled = 0, seen = 0;
    for (const agent of await store.running(L.settlesPerTickMax, scope.ownerId, deps.now() - L.missingGraceMs)) {
      // 時間を超えたら、残りは次の合図へ回す（見ていない順なので、同じ物ばかりにならない）。1 件は、いつも見る。
      if (seen > 0 && late(scope)) break;
      seen += 1;
      try {
        if (agent.preparing) {
          // まだ送っていない実行。ほかの合図が、今まさに送り始めた時は、何も変えない（returnPreparation が、送る前の印を確かめる）。
          await store.returnPreparation(agent.ownerId, agent.agentId, agent.runningRunId!, deps.now());
          log({ stage: 'poll', outcome: 'preparation-returned' });
          continue;
        }
        await store.markPolled(agent.ownerId, agent.agentId, agent.runningRunId!, deps.now());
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
    const agents = new Map<string, StandingAgentRow | null>();
    const agentOf = async (message: StandingMessageRow) => {
      const key = `${message.ownerId}\0${message.agentId}`;
      if (!agents.has(key)) agents.set(key, await store.agent(message.ownerId, message.agentId));
      return agents.get(key) ?? null;
    };
    for (const message of await store.duePushes(now, L.dispatchPerTick, scope.ownerId)) {
      try {
        const agent = await agentOf(message);
        // 月 1 回のまとめの間は、止まった時と、本人にしかできない事だけを鳴らす。ほかは画面に残し、まとめに入れる。
        if (agent?.digest === 'month') {
          const ring = standingMonthlyRing(message.kind, message.code);
          // once の数え始め: まとめに変わるのは、早くても最後に開いた時刻の idleMs 後。それより前（day の間）に鳴らした分は数えない。
          if (ring === 'never' || (ring === 'once' && await store.rangNotice(message.ownerId, message.agentId, message.code!, agent.lastOpenedAt + L.idleMs))) {
            await store.setPush(message.id, 'pending', 'skipped');
            continue;
          }
        }
        if (message.kind === 'report') {
          const since = standingLocalDayStart(now, agent?.timeZone ?? 'UTC');
          if (await store.sentReports(message.ownerId, since, message.agentId) >= L.pushPerAgentDaily
            || await store.sentReports(message.ownerId, since) >= L.pushPerOwnerDaily
            || await deps.digested?.(message.ownerId, since)) {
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
  /** 月 1 回のまとめ（W-noah-standing-9）。同じ月の 2 つ目は、知らせの一意の鍵（digest:<その土地の月>）で入らない。 */
  async function monthlyDigests(scope: Scope): Promise<number> {
    const now = deps.now();
    let made = 0;
    // どの土地でも、もう始まっている月（UTC−12 の時刻で見る）。
    const month = standingUtcDay(now - 12 * 3_600_000).slice(0, 7);
    for (const { agent, lastAt } of await store.digestDue(month, now - L.digestGapMs, L.digestsPerTick, scope.ownerId)) {
      if (made > 0 && late(scope)) break;
      try {
        const owner = agent.ownerId, agentId = agent.agentId, since = Math.max(agent.lastOpenedAt, lastAt ?? 0), id = uuid();
        const facts = await store.digestFacts(owner, agentId, await ownerScopeFor(owner), since, now);
        const digest: NoahStandingDigestBody = {
          since, ...(facts.runs === null ? {} : { runs: facts.runs }), ...(facts.incomeYen ? { incomeYen: facts.incomeYen } : {}),
          ...(facts.venues?.length ? { venues: facts.venues.slice(0, L.digestVenues).map((v) => noahVenue(v)?.label ?? v) } : {}),
          ...(facts.permitUntil !== null && facts.permitUntil > since && facts.permitUntil <= now + L.digestPermitMs ? { permitUntil: facts.permitUntil } : {}),
        };
        if (await store.insertMessage({
          id, ownerId: owner, agentId, runId: null, dedupeKey: `digest:${standingLocalMonth(now, agent.timeZone)}`, kind: 'notice', code: 'digest',
          contentCipher: await cipher.seal(owner, standingMessageAad(agentId, id), { digest }), bodySha256: null, askExpiresAt: null,
          state: 'new', push: 'pending', pushAfter: standingPushAfter(now, agent.timeZone), createdAt: now,
        })) made += 1;
      } catch { log({ stage: 'digest', outcome: 'error' }); }
    }
    return made;
  }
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
    // 待ちの期限が切れて消える分を、先に知らせる。知らせきれない数の時は、残りを次の合図で知らせてから消す。
    // 「稼ぐ」の Agent には、expired の代わりに earn:expired を出す（2 つは出さない）。開いている間だけ進む人と、確かめが要る状態の物にも出す。1 日に 1 回まで。
    // 見るだけの合図（schedule）と、それだけでは起こさない手の結果だけが消える時・本人が止めている時は、言わない。
    const since = now - L.pendingTtlMs;
    const earning = await store.expiredEarnAgents(since, L.expiredPerTick, scope.ownerId).catch(() => null);
    // 知らせていない「稼ぐ」の Agent が、まだ残っているかもしれない（数が上限か、読めなかった）。その分は、この合図では消さない。
    const earnLeft = earning === null || earning.length >= L.expiredPerTick;
    // 知らせと消す文は、1 つのまとまり。書けなかった Agent の分だけを残して、次の合図でやり直す（その間、期限の切れた物は始めない）。
    const untold: StandingAgentRow[] = [];
    const held = (agent: StandingAgentRow) => untold.some((left) => left.ownerId === agent.ownerId && left.agentId === agent.agentId);
    for (const agent of earning ?? []) {
      try { swept += await store.expireTold(since, now, await earnRow(agent, 'earn:expired')); }
      catch { untold.push(agent); log({ stage: 'sweep', outcome: 'error' }); }
    }
    const lost = await store.expiredAgents(since, L.expiredPerTick, scope.ownerId).catch(() => null);
    for (const agent of lost ?? []) {
      if (held(agent)) continue;
      try {
        const earn = await maybeEarn(agent);
        // 「稼ぐ」の物かを読めない時は、どの文で知らせるかが分からない。
        if (earn === null) untold.push(agent);
        else if (!earn) swept += await store.expireTold(since, now, dayRow(agent, 'expired'));
        else if (!earnLeft) swept += await store.expirePending(since, now, { ownerId: agent.ownerId, agentId: agent.agentId });
      } catch { untold.push(agent); log({ stage: 'sweep', outcome: 'error' }); }
    }
    // 残り（開いている間だけ進む人の分など）は、人数が多くても 1 つの文で消す。
    if (lost !== null && lost.length < L.expiredPerTick && earning !== null) swept += await store.expirePending(since, now, { ownerId: scope.ownerId, exceptEarn: earnLeft, except: untold }).catch(() => 0);
    for (const agent of await store.idleAgents(now, L.idleMs, L.idleReports, scope.ownerId)) {
      try {
        // 開かれなくても止めない。知らせを月 1 回のまとめにする。止めるのは、本人が「見ない時は止めて」を選んだ時だけ（R-noah-standing-06）。
        if (!agent.pauseWhenUnseen) { if (await store.startMonthly(agent.ownerId, agent.agentId, now - L.idleMs, now)) swept += 1; }
        else if (await store.systemState(agent.ownerId, agent.agentId, 'paused', 'idle', now)) { swept += 1; await dayNotice(agent, 'paused:idle'); }
      } catch { log({ stage: 'sweep', outcome: 'error' }); }
    }
    swept += await monthlyDigests(scope).catch(() => 0);
    return swept;
  }

  // ---------------- 5.7 合図と「進めて」 ----------------
  async function run(scope: Scope) {
    // 時間の上限（tickMs）を段ごとに分ける。前の段が長くても、始める段の時間が残るように。
    const from = deps.now(), by = (part: number) => ({ ...scope, until: from + L.tickMs * part });
    const timers = await fireTimers(by(0.3)).catch(() => 0);
    await sweep(by(0.45)).catch(() => 0);
    const settled = await settleRuns(by(0.6)).catch(() => 0);
    if (!scope.ownerId) await refreshClosed(by(0.75)).catch(() => undefined);
    const started = await startRuns(by(1)).catch(() => 0);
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

  return { enqueue, handNotice, gatherNotice, checkClosed, fireTimers, startRuns, settleRuns, dispatch, sweep, tick, pump };
}
export type NoahStandingEngine = ReturnType<typeof createNoahStandingEngine>;
/** 画面に返す知らせの形に開く（開けない行は、題名と本文を空にして返す。行は隠さない）。 */
export async function openStandingMessage(cipher: NoahSnsCipher, message: StandingMessageRow) {
  let content: { title?: string; body?: string; question?: string; choices?: string[]; digest?: NoahStandingDigestBody } | null = null;
  let answer: string | null = null;
  if (message.contentCipher) { try { content = await cipher.open(message.ownerId, standingMessageAad(message.agentId, message.id), message.contentCipher); } catch { content = null; } }
  if (message.answerCipher) { try { answer = (await cipher.open<{ text?: string }>(message.ownerId, standingAnswerAad(message.agentId, message.id), message.answerCipher))?.text ?? null; } catch { answer = null; } }
  return {
    id: message.id, agentId: message.agentId, kind: message.kind, code: message.code,
    title: typeof content?.title === 'string' ? content.title : '', body: typeof content?.body === 'string' ? content.body : '',
    question: message.kind === 'ask' ? (typeof content?.question === 'string' ? content.question : '') : null,
    choices: message.kind === 'ask' && Array.isArray(content?.choices) ? content!.choices!.filter((c) => typeof c === 'string') : [],
    answer, state: message.state, revision: message.revision, createdAt: message.createdAt, askExpiresAt: message.askExpiresAt, follows: message.follows,
    ...(message.kind === 'notice' && message.code === 'digest' && content?.digest ? { digest: content.digest } : {}),
  };
}
