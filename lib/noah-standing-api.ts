/**
 * 続けて任せる Agent の、本人の入口（作業票 290・仕様書 7 章。/api/noah/standing）。
 * 本人の確かめ・同じ Noah からの操作か・OWNER_SCOPE_HEADER・JSON だけ・返事の Cache-Control は、lib/noah-schedules.ts の handle と同じ形。
 * GET は何も変えない（仕事を始めない。「読んだ」印も付けない）。開いていない時は GET が { open: false }、POST は 404。
 * 本人の物でない id は 404（あるか無いかを、他人に教えない）。版（revision）が合わない時は 409。
 */
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahCloudId } from './noah-cloud-contract.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import {
  NOAH_STANDING_CONFIRM, NOAH_STANDING_EVERY, NOAH_STANDING_LIMITS as L, NOAH_STANDING_MEMORY_NAME, standingAnswerAad, standingChars, standingDailyRunsDefault,
  standingMemoryAad, standingMemoryPath, standingTimeZone, standingTimerAad, standingUtcDay,
} from './noah-standing-contract.ts';
import { eveGoal } from './eve-goal-contract.ts';
import { openStandingMessage, type NoahStandingEngine, type StandingAgents, type StandingRuntime } from './noah-standing-engine.ts';
import type { NoahStandingStore, StandingAgentRow } from './noah-standing-store.ts';

export type NoahStandingApiDeps = {
  /** 開いているか（仕様書 3 章）。偽なら D1 に触らない。 */
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  store: NoahStandingStore;
  engine: NoahStandingEngine;
  cipher: NoahSnsCipher;
  agents: StandingAgents;
  inspect: StandingRuntime['inspect'];
  /** 本人の任せ方（run）。確認が要る時は NoahAgentError 409 を投げる。 */
  authorize: (owner: string, digest: string) => Promise<void>;
  closedRuns: (owner: string) => Promise<boolean>;
  /** 運営の人か（人数の上限に数えられても、いつも始められる）。省くと、だれも運営ではない。 */
  staff?: (owner: string) => Promise<boolean>;
  /**
   * 操作 earn（W-eve-earn-phrase-3。「稼ぎたい」は、続けて任せる Agent を 1 つ作って起こす。lib/eve-earn-api.ts の createEveEarnAction）。
   * 返すのは、結果の符号。開いていない人・形の合わない求めには null（知らない操作と同じ返事になる）。渡さない時の動きは、今と同じ。
   */
  earn?: (owner: string, body: Record<string, unknown>) => Promise<string | null>;
  now?: () => number;
  uuid?: () => string;
};
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } });
const fail = (message: string, status = 400): never => { throw new NoahAgentError(message, status); };
/** 本人の任せ方が「毎回の確認」の時（409 と confirmationRequired: true を返す）。 */
class ConfirmationRequired extends NoahAgentError { constructor(message: string) { super(message, 409); } }
class StandingCapacityRefusal extends NoahAgentError {
  constructor() { super('今は、続けて任せられる人の数がいっぱいです。', 409); }
}
const KEYS: Record<string, string[]> = {
  enable: ['agentId', 'confirm', 'connectionId', 'request', 'firstAt', 'everyMs', 'untilAt', 'dailyRuns', 'timeZone', 'trigger', 'goal'],
  update: ['agentId', 'revision', 'confirm', 'request', 'firstAt', 'everyMs', 'untilAt', 'dailyRuns', 'timeZone', 'trigger', 'goal'],
  pause: ['agentId', 'revision'],
  resume: ['agentId', 'revision', 'confirm'],
  stop: ['agentId', 'revision'],
  runNow: ['agentId', 'commandId', 'text'],
  answer: ['messageId', 'revision', 'answer'],
  read: ['agentId'],
  ownerNotes: ['agentId', 'text'],
  goal: ['agentId', 'goal'],
  pauseWhenUnseen: ['agentId', 'on'],
  confirmNote: ['agentId', 'path'],
  forget: ['agentId', 'path'],
  cancelTimer: ['timerId', 'revision'],
  pump: [],
  earn: ['op', 'sendId', 'timeZone', 'pick', 'optionId', 'revision', 'sheetVersion', 'agreed', 'runId', 'stepId', 'answer', 'runRevision', 'problem', 'quiet', 'key'],
};
const revisionOf = (value: unknown) => (Number.isSafeInteger(value) && (value as number) >= 1 ? value as number : fail('版を確認してください。'));
const agentIdOf = (value: unknown) => (noahCloudId(value) ? value : fail('Agent を確認してください。'));
type ScheduleInput = { request: string; firstAt: number; everyMs: number; untilAt: number | null; dailyRuns: number; timeZone: string; trigger?: 'every' | 'new' };
/** 予定の依頼が持つ「稼ぐ」の目的。goalId は、その目的を初めに置いた予定の番号（回数や時刻を変えても、同じ目的）。 */
type EarnGoal = { earn: string; goalId: string; stops?: string[] };
function scheduleOf(b: Record<string, unknown>, now: number): ScheduleInput {
  const request = b.request, firstAt = b.firstAt, everyMs = b.everyMs, untilAt = b.untilAt ?? null, dailyRuns = b.dailyRuns, timeZone = b.timeZone;
  if (typeof request !== 'string' || !request.trim() || standingChars(request) > L.requestChars) fail('毎回の依頼を確認してください。');
  if (!Number.isSafeInteger(firstAt) || (firstAt as number) < now + L.firstAtMinMs || (firstAt as number) > now + L.firstAtMaxMs) fail('最初の時刻は、今から 1 分後から 30 日後までにしてください。');
  if (!(NOAH_STANDING_EVERY as readonly unknown[]).includes(everyMs)) fail('くり返しを確認してください。');
  if (untilAt !== null && (!Number.isSafeInteger(untilAt) || (untilAt as number) <= (firstAt as number))) fail('いつまでを確認してください。');
  if (!Number.isSafeInteger(dailyRuns) || (dailyRuns as number) < 1 || (dailyRuns as number) > L.dailyRunsMax) fail('1 日の上限を確認してください。');
  if (!standingTimeZone(timeZone)) fail('タイムゾーンを確認してください。');
  // new は、くり返しの予定だけ。省いた時は、時刻が来たら動く（update では、今の選び方のまま）。
  if (b.trigger !== undefined && b.trigger !== 'every' && !(b.trigger === 'new' && everyMs !== 0)) fail('動かすきっかけを確認してください。');
  return { request: request as string, firstAt: firstAt as number, everyMs: everyMs as number, untilAt: untilAt as number | null, dailyRuns: dailyRuns as number, timeZone: timeZone as string, ...(b.trigger === undefined ? {} : { trigger: b.trigger as 'every' | 'new' }) };
}

/** 本人が 1 文で書く「大きい目標」。形と検査は lib/eve-goal-contract.ts が持つ。省いた時は undefined（今のまま）、空の文は消す。 */
function goalOf(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && !value.trim()) return '';
  try {
    // 目標の 1 文だけを検査に渡す。ほかの欄は、形を満たすだけの値で、保存しない。
    return eveGoal({ goal: value, trigger: { kind: 'once' }, inputs: ['-'], outputs: ['-'], acceptance: ['-'], end: { achieved: true, ownerStop: true, until: null, runs: null }, dailyRuns: 1 }).goal;
  } catch { return fail(`大きい目標は、${L.goalChars} 文字までの 1 文にしてください。`); }
}

export function createNoahStandingApi(deps: NoahStandingApiDeps) {
  const now = deps.now ?? Date.now, uuid = deps.uuid ?? (() => crypto.randomUUID());
  const { store, cipher } = deps;
  const openText = async (owner: string, aad: string, text: string | null) => {
    if (!text) return null;
    try { return await cipher.open<{ text?: string; items?: unknown[]; trigger?: string; quietAt?: number; earn?: string; goalId?: string; stops?: string[] }>(owner, aad, text); } catch { return null; }
  };

  /** GET と同じ形の今の状態（何も変えない）。 */
  async function view(owner: string, ownerScope: string, filter: { agentId?: string; memory?: boolean }) {
    const at = now(), day = standingUtcDay(at);
    const rows = await store.ownerPlans(owner, filter.agentId);
    const unread = await store.unread(owner);
    const agents = [];
    for (const { agent: row, schedule, goalCipher } of rows) {
      const record = await deps.agents.get(owner, row.agentId).catch(() => null);
      const sealed = schedule ? await openText(owner, standingTimerAad(row.agentId, schedule.id), schedule.requestCipher) : null;
      const request = sealed?.text ?? '';
      const goal = (await openText(owner, standingMemoryAad(row.agentId, 'goal'), goalCipher))?.text ?? '';
      // 最後の回に新しい事が無かった時だけ、その時刻（画面に 1 行だけ出す。文は入れない）。
      const lastRow = await store.memoryOne(owner, row.agentId, 'last-result');
      const quietAt = lastRow ? (await openText(owner, standingMemoryAad(row.agentId, 'last-result'), lastRow.bodyCipher))?.quietAt : undefined;
      // 「稼ぐ」の目的を持つ Agent だけ、その依頼の文を付ける（画面が、文を変えると目的から外れる事を、先に言うため）。やめた物は、終わった予定から読む。
      const last = !schedule && row.reason === 'stopped' ? await store.lastOwnerSchedule(owner, row.agentId) : null;
      const earn = last ? await openText(owner, standingTimerAad(row.agentId, last.id), last.requestCipher) : sealed;
      agents.push({
        agentId: row.agentId, name: record?.name ?? '', state: row.state, reason: row.reason, revision: row.revision,
        running: row.runningRunId !== null, runsToday: row.runDay === day ? row.runCount : 0, dailyRuns: row.dailyRuns, timeZone: row.timeZone,
        schedule: schedule ? { id: schedule.id, dueAt: schedule.dueAt, everyMs: schedule.everyMs, untilAt: schedule.untilAt, request, state: schedule.state, ...(sealed?.trigger === 'new' ? { trigger: 'new' } : {}) } : null,
        followUps: (await store.followUps(owner, row.agentId)).map((t) => ({ id: t.id, dueAt: t.dueAt, note: t.note, revision: t.revision })),
        unread: unread[row.agentId] ?? 0, pauseWhenUnseen: row.pauseWhenUnseen, ...(goal ? { goal } : {}), ...(Number.isSafeInteger(quietAt) ? { quietAt } : {}), ...(typeof earn?.earn === 'string' ? { earnRequest: earn.text ?? '' } : {}),
      });
    }
    const messages = await Promise.all((await store.messages(owner, L.messagesInList, filter.agentId)).map((m) => openStandingMessage(cipher, m)));
    let memory: unknown[] | undefined;
    if (filter.agentId && filter.memory) {
      memory = [];
      for (const row of await store.memory(owner, filter.agentId)) {
        const body = await openText(owner, standingMemoryAad(filter.agentId, row.path), row.bodyCipher);
        memory.push({
          path: row.path, ...(row.path === 'reported' ? { items: Array.isArray(body?.items) ? body.items : [] } : { text: typeof body?.text === 'string' ? body.text : '' }),
          writtenBy: row.writtenBy, confirmed: row.confirmed, updatedAt: row.updatedAt,
        });
      }
    }
    // 初めの回数は、開いている Agent の設計で決まる（「稼ぐ」の印がある時は多い）。読めない時は、ふつうの回数。
    const design = filter.agentId ? await deps.agents.get(owner, filter.agentId).catch(() => null) : null;
    return {
      open: true, ownerScope, closedRuns: await deps.closedRuns(owner).then((v) => v === true, () => false),
      limits: { dailyRunsDefault: standingDailyRunsDefault(design?.plan.hands), dailyRunsMax: L.dailyRunsMax, agentsPerOwner: L.agentsPerOwner, requestChars: L.requestChars, ownerNotesChars: L.ownerNotesChars, answerChars: L.answerChars },
      agents, messages, ...(memory ? { memory } : {}),
    };
  }

  /** enable・resume の確かめ: 自分用 Agent が本人の物か・つながっているか・任せ方。 */
  async function check(owner: string, agentId: string, connectionId?: string) {
    const record = await deps.agents.get(owner, agentId);
    if (!record) fail('自分のAgentが見つかりません。', 404);
    const inspected = await deps.inspect(owner, agentId);
    if (!inspected.connected || !inspected.connectionId || (connectionId !== undefined && inspected.connectionId !== connectionId)) fail('接続を確認できません。接続し直してください。', 409);
    try { await deps.authorize(owner, inspected.digest); }
    catch (error) { if (error instanceof NoahAgentError && error.status === 409) throw new ConfirmationRequired(error.message); throw error; }
    return { record: record!, connectionId: inspected.connectionId!, digest: inspected.digest };
  }
  /**
   * 「稼ぐ」の印の Agent か。そうなら、依頼の文が同じ時は目的（稼ぎ方・目的の番号・止まる所）を引き継ぎ、変わった時は印も目的も外す。
   * 目的を持つ所は、予定の依頼の 1 つだけ（lib/eve-earn-agent.ts の goalOf が置いた物）。
   */
  async function earnGoal(owner: string, agentId: string, request: string): Promise<{ kept: EarnGoal | null; drop: boolean }> {
    if ((await store.earnAgent(owner))?.agentId !== agentId) return { kept: null, drop: false };
    const last = await store.lastOwnerSchedule(owner, agentId);
    const sealed = last ? await openText(owner, standingTimerAad(agentId, last.id), last.requestCipher) : null;
    if (!last || typeof sealed?.earn !== 'string' || sealed.text !== request) return { kept: null, drop: true };
    return { kept: { earn: sealed.earn, goalId: sealed.goalId ?? last.id, ...(sealed.stops ? { stops: sealed.stops } : {}) }, drop: false };
  }
  async function preparePlan(owner: string, agentId: string, s: ScheduleInput, goal: string | undefined, earn: { kept: EarnGoal | null; drop: boolean }) {
    const id = uuid();
    const requestCipher = await cipher.seal(owner, standingTimerAad(agentId, id), { text: s.request, ...(s.trigger === 'new' ? { trigger: 'new' } : {}), ...earn.kept });
    const preparedGoal = goal ? { cipher: await cipher.seal(owner, standingMemoryAad(agentId, 'goal'), { text: goal }), bytes: new TextEncoder().encode(goal).length, maxFiles: L.memoryFiles + 1 } : goal === '' ? null : undefined;
    return { id, ownerId: owner, agentId, dueAt: s.firstAt, everyMs: s.everyMs, untilAt: s.untilAt, requestCipher,
      now: now(), dailyRuns: s.dailyRuns, timeZone: s.timeZone, goal: preparedGoal, dropEarn: earn.drop };
  }
  /** 大きい目標を書く。書けるのは本人のこの入口だけ（Agent の返事からは書けない。standingAgentPath）。 */
  async function placeGoal(owner: string, agentId: string, goal: string | undefined) {
    if (goal === undefined) return;
    if (!goal) { await store.deleteMemory(owner, agentId, 'goal'); return; }
    // 記憶の数がいっぱいの時も、目標の 1 件は書ける。
    await store.putMemory({ ownerId: owner, agentId, path: 'goal', cipher: await cipher.seal(owner, standingMemoryAad(agentId, 'goal'), { text: goal }), bytes: new TextEncoder().encode(goal).length, writtenBy: 'owner', maxFiles: L.memoryFiles + 1, now: now() });
  }
  async function owned(owner: string, agentId: string) {
    const row = await store.agent(owner, agentId);
    if (!row) fail('続けて任せている Agent が見つかりません。', 404);
    return row!;
  }
  const sameRevision = (row: StandingAgentRow, revision: number) => { if (row.revision !== revision) fail('他の所で変わりました。読み直してください。', 409); };

  async function post(owner: string, b: Record<string, unknown>): Promise<{ agentId?: string; result?: Record<string, unknown>; status?: number }> {
    const action = b.action as string;
    if (action === 'enable') {
      const agentId = agentIdOf(b.agentId) as string;
      if (b.confirm !== NOAH_STANDING_CONFIRM || !noahCloudId(b.connectionId)) fail('依頼・間隔・上限を確かめてください。');
      const s = scheduleOf(b, now()), goal = goalOf(b.goal);
      const existing = await store.agent(owner, agentId);
      if (existing?.state === 'on') fail('もう続けて任せています。', 409);
      const counted = existing && !(existing.state === 'paused' && existing.reason === 'stopped');
      if (!counted && await store.countEntrusted(owner) >= L.agentsPerOwner) fail(`続けて任せられる Agent は ${L.agentsPerOwner} つまでです。`, 409);
      const checked = await check(owner, agentId, b.connectionId as string);
      // 開ける人数を、クラウドの枠から決める（W-noah-standing-3）。もう任せている人と、運営の人は、いつも始められる。
      const maxOwners = await deps.staff?.(owner).catch(() => false) ? undefined : L.ownersOpen;
      if (maxOwners !== undefined && !await store.seat(owner, maxOwners, { strict: true })) throw new StandingCapacityRefusal();
      const current = await store.ownerSchedule(owner, agentId);
      const earn = existing ? await earnGoal(owner, agentId, s.request) : { kept: null, drop: false };
      const plan = await preparePlan(owner, agentId, s, goal, earn);
      if (!await store.saveOwnerPlan({ ...plan, mode: 'enable', current, revision: existing?.revision ?? null, maxOwners, maxAgents: L.agentsPerOwner,
        connectionId: checked.connectionId, profileDigest: checked.digest, agentRevision: checked.record.revision })) {
        if ((await store.agent(owner, agentId))?.state === 'on') fail('もう続けて任せています。', 409);
        if (await store.countEntrusted(owner) >= L.agentsPerOwner) fail(`続けて任せられる Agent は ${L.agentsPerOwner} つまでです。`, 409);
        if (maxOwners !== undefined && !await store.seat(owner, maxOwners, { strict: true })) throw new StandingCapacityRefusal();
        fail('他の所で変わりました。読み直してください。', 409);
      }
      return { agentId, status: 201, ...(earn.drop ? { result: { earnReleased: true } } : {}) };
    }
    if (action === 'update') {
      const agentId = agentIdOf(b.agentId) as string, revision = revisionOf(b.revision);
      if (b.confirm !== NOAH_STANDING_CONFIRM) fail('依頼・間隔・上限を確かめてください。');
      const s = scheduleOf(b, now()), goal = goalOf(b.goal);
      const row = await owned(owner, agentId);
      sameRevision(row, revision);
      if (row.reason === 'stopped') fail('やめた Agent は、始め直してください。', 409);
      const current = await store.ownerSchedule(owner, agentId);
      if (s.trigger === undefined && s.everyMs !== 0 && current &&
        (await openText(owner, standingTimerAad(agentId, current.id), current.requestCipher))?.trigger === 'new') s.trigger = 'new';
      if (row.runningRunId) fail('実行中です。終わってから変えてください。', 409);
      const earn = await earnGoal(owner, agentId, s.request);
      const plan = await preparePlan(owner, agentId, s, goal, earn);
      if (!await store.saveOwnerPlan({ ...plan, mode: 'update', current, revision })) fail('他の所で変わりました。読み直してください。', 409);
      return { agentId, ...(earn.drop ? { result: { earnReleased: true } } : {}) };
    }
    if (action === 'pause' || action === 'stop') {
      const agentId = agentIdOf(b.agentId) as string, revision = revisionOf(b.revision);
      const row = await owned(owner, agentId);
      sameRevision(row, revision);
      if (action === 'pause' && row.reason === 'stopped') fail('やめた Agent です。', 409);
      const saved = action === 'stop' ? await store.stopAgent(owner, agentId, revision, now())
        : await store.updateAgent(owner, agentId, revision, { state: 'paused', reason: 'owner' }, now());
      if (!saved) fail('他の所で変わりました。読み直してください。', 409);
      return { agentId };
    }
    if (action === 'resume') {
      const agentId = agentIdOf(b.agentId) as string, revision = revisionOf(b.revision);
      if (b.confirm !== NOAH_STANDING_CONFIRM) fail('依頼・間隔・上限を確かめてください。');
      const row = await owned(owner, agentId);
      sameRevision(row, revision);
      if (row.state === 'on') fail('もう動いています。', 409);
      if (row.reason === 'stopped') fail('やめた Agent は、始め直してください。', 409);
      const checked = await check(owner, agentId);
      if (!await store.updateAgent(owner, agentId, revision, { state: 'on', reason: null, failStreak: 0, connectionId: checked.connectionId, profileDigest: checked.digest, agentRevision: checked.record.revision, approvedAt: now() }, now())) fail('他の所で変わりました。読み直してください。', 409);
      return { agentId };
    }
    if (action === 'runNow') {
      const agentId = agentIdOf(b.agentId) as string;
      if (!noahCloudId(b.commandId)) fail('操作IDを確認してください。');
      if (b.text !== undefined && (typeof b.text !== 'string' || standingChars(b.text) > L.eventPayloadChars)) fail('文を確認してください。');
      const row = await owned(owner, agentId);
      if (row.state !== 'on') fail('止まっています。再開してから動かしてください。', 409);
      const result = await deps.engine.enqueue({ ownerId: owner, agentId, source: 'owner_message', eventKey: `now:${b.commandId as string}`, payload: { at: now(), ...(typeof b.text === 'string' && b.text ? { text: b.text } : {}) } });
      if (!result.accepted) fail('止まっています。再開してから動かしてください。', 409);
      return { agentId, result };
    }
    if (action === 'answer') {
      if (!noahCloudId(b.messageId)) fail('質問を確認してください。');
      const revision = revisionOf(b.revision);
      if (typeof b.answer !== 'string' || !b.answer.trim() || standingChars(b.answer) > L.answerChars) fail(`答えは 1〜${L.answerChars} 文字にしてください。`);
      const message = await store.message(owner, b.messageId as string);
      if (!message || message.kind !== 'ask') fail('質問が見つかりません。', 404);
      if (message!.revision !== revision || !['new', 'read'].includes(message!.state) || (message!.askExpiresAt ?? 0) <= now()) fail('この質問には、もう答えられません。', 409);
      const sealed = await cipher.seal(owner, standingAnswerAad(message!.agentId, message!.id), { text: b.answer });
      if (!await store.answerAsk(owner, message!.id, revision, sealed, now())) fail('この質問には、もう答えられません。', 409);
      await deps.engine.enqueue({ ownerId: owner, agentId: message!.agentId, source: 'owner_reply', eventKey: `answer:${message!.id}`, payload: { at: now() } });
      return { agentId: message!.agentId };
    }
    if (action === 'read') {
      const agentId = agentIdOf(b.agentId) as string;
      await owned(owner, agentId);
      await store.markRead(owner, agentId, now());
      return { agentId };
    }
    if (action === 'ownerNotes') {
      const agentId = agentIdOf(b.agentId) as string;
      if (typeof b.text !== 'string' || standingChars(b.text) > L.ownerNotesChars) fail(`本人の決まりは ${L.ownerNotesChars} 文字までです。`);
      await owned(owner, agentId);
      if (!(b.text as string).trim()) { await store.deleteMemory(owner, agentId, 'owner-notes'); return { agentId }; }
      const text = b.text as string;
      const sealed = await cipher.seal(owner, standingMemoryAad(agentId, 'owner-notes'), { text });
      if (!await store.putMemory({ ownerId: owner, agentId, path: 'owner-notes', cipher: sealed, bytes: new TextEncoder().encode(text).length, writtenBy: 'owner', maxFiles: L.memoryFiles, now: now() })) fail(`記憶は ${L.memoryFiles} 件までです。使わない記憶を消してください。`, 409);
      return { agentId };
    }
    if (action === 'goal') {
      const agentId = agentIdOf(b.agentId) as string, goal = goalOf(b.goal);
      if (goal === undefined) fail('大きい目標を確認してください。');
      await owned(owner, agentId);
      await placeGoal(owner, agentId, goal);
      return { agentId };
    }
    if (action === 'pauseWhenUnseen') {
      const agentId = agentIdOf(b.agentId) as string;
      if (typeof b.on !== 'boolean') fail('「見ない時は止めて」を確認してください。');
      await owned(owner, agentId);
      await store.setPauseWhenUnseen(owner, agentId, b.on as boolean, now());
      return { agentId };
    }
    if (action === 'confirmNote') {
      const agentId = agentIdOf(b.agentId) as string;
      const path = b.path;
      if (typeof path !== 'string' || !path.startsWith('notes/') || !NOAH_STANDING_MEMORY_NAME.test(path.slice('notes/'.length))) fail('覚え書きを確認してください。');
      await owned(owner, agentId);
      if (!await store.confirmNote(owner, agentId, path as string, now())) fail('覚え書きが見つかりません。', 404);
      return { agentId };
    }
    if (action === 'forget') {
      const agentId = agentIdOf(b.agentId) as string;
      if (b.path !== undefined && !standingMemoryPath(b.path)) fail('記憶を確認してください。');
      await owned(owner, agentId);
      await store.deleteMemory(owner, agentId, b.path as string | undefined);
      return { agentId };
    }
    if (action === 'cancelTimer') {
      if (!noahCloudId(b.timerId)) fail('予定を確認してください。');
      const revision = revisionOf(b.revision);
      const timer = await store.timer(owner, b.timerId as string);
      if (!timer || timer.setBy !== 'agent') fail('予定が見つかりません。', 404);
      if (!await store.cancelFollowUp(owner, timer!.id, revision, now())) fail('他の所で変わりました。読み直してください。', 409);
      return { agentId: timer!.agentId };
    }
    if (action === 'earn') {
      // Agent の番号は受け取らない。動かすのは、確かめた本人の「稼ぐ」の Agent だけ。
      if (['sheetVersion', 'agreed', 'runId', 'stepId', 'answer', 'runRevision', 'problem', 'quiet', 'key'].some((key) => Object.hasOwn(b, key)) &&
          b.op !== 'button-start' && b.op !== 'button-answer' && b.op !== 'button-revoke' && b.op !== 'button-invent' && b.op !== 'button-invent-next') fail('操作を確認してください。');
      const earn = deps.earn ? await deps.earn(owner, b) : null;
      if (earn === null) fail('操作を確認してください。');
      return { result: { earn } };
    }
    // pump
    const pumped = await deps.engine.pump(owner);
    return { result: { ran: pumped.ran } };
  }

  return async function handle(request: Request): Promise<Response> {
    if (!deps.open) return request.method === 'GET' ? json({ open: false }) : json({ error: 'not_found' }, 404);
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner), url = new URL(request.url);
      if (request.method === 'GET') {
        const agentId = url.searchParams.get('personalAgentId');
        if (agentId !== null && !noahCloudId(agentId)) fail('Agent を確認してください。');
        return json(await view(owner, ownerScope, { agentId: agentId ?? undefined, memory: url.searchParams.get('memory') === '1' }));
      }
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') fail('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) fail('アカウントが変わりました。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) fail('JSONで操作してください。', 415);
      const b = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, L.bodyBytes))) as Record<string, unknown>;
      if (!b || typeof b !== 'object' || Array.isArray(b) || typeof b.action !== 'string' || !Object.hasOwn(KEYS, b.action)
        || Object.keys(b).some((k) => k !== 'action' && !KEYS[b.action as string].includes(k))) fail('操作を確認してください。');
      const done = await post(owner, b).catch(error => {
        if (error instanceof StandingCapacityRefusal) return error;
        throw error;
      });
      if (done instanceof StandingCapacityRefusal) {
        // 登録は保存していない。枠は誰かがやめるまで空かず、次回の時刻は決まっていない。
        return json({ error: done.message, code: 'standing_capacity', accepted: false, retryAt: null, ownerScope }, done.status);
      }
      // 始めた時・画面を開いた時（read・pump）に、閉じても続く人かを書き直す。書けなくても、操作の結果は変えない。
      await deps.engine.checkClosed(owner, L.closedCheckMs).catch(() => false);
      return json({ ...await view(owner, ownerScope, { agentId: b.action === 'pump' ? undefined : done.agentId }), ...(done.result ? { result: done.result } : {}) }, done.status ?? 200);
    } catch (e) {
      if (e instanceof ConfirmationRequired) return json({ error: e.message, confirmationRequired: true }, 409);
      return json(
        { error: e instanceof NoahAgentError ? e.message : e instanceof Error && e.message === 'UNAUTHORIZED' ? '本人の接続を確認してください。' : '続けて任せる設定を保存できません。' },
        e instanceof NoahAgentError ? e.status : e instanceof SyntaxError ? 400 : e instanceof Error && e.message === 'UNAUTHORIZED' ? 401 : 503,
      );
    }
  };
}
