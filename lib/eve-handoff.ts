// 本人がつないだ外のモデルへ渡した工程を、返事が無い時も止めずに続ける（R-eve-engine-router-06）。
// 続けるのは「返事が無い」時だけ。断った返事、形の合わない返事、理由の分からない失敗は、別のモデルへ回さない。
import type { EveOperation } from './eve-operation-model.ts';

/** 外のモデルの返事を待つ時間の上限（候補）。長い工程は、工程ごとに決める。 */
export const EVE_HANDOFF_TIMEOUT_MS = 60_000;
export type HandoffTimeouts = Partial<Record<EveOperation, number>>;
export const EVE_HANDOFF_TIMEOUTS: Readonly<HandoffTimeouts> = Object.freeze({ code: 110_000 });
export function handoffTimeoutMs(operation: EveOperation, timeouts: HandoffTimeouts = EVE_HANDOFF_TIMEOUTS) {
  const ms = timeouts[operation] ?? EVE_HANDOFF_TIMEOUT_MS;
  if (!Number.isSafeInteger(ms) || ms < 1 || ms > 600_000) throw Error('待つ時間の上限を確認してください。');
  return ms;
}

export type HandoffCause = 'timeout' | 'empty' | 'unreachable' | 'offline' | 'signed-out' | 'unanswered' | 'over-budget' | 'resting';
export const HANDOFF_CAUSES = ['timeout', 'empty', 'unreachable', 'offline', 'signed-out', 'unanswered', 'over-budget', 'resting'] as const;
/** 送る前に分かった理由。この時は、外へ何も送っていない。 */
export const UNSENT_CAUSES = ['offline', 'signed-out', 'unanswered', 'over-budget', 'resting'] as const;
/** 返事が無かった理由（外へは送った）。この後は、しばらく送らない。 */
export const SILENT_CAUSES = ['timeout', 'empty', 'unreachable'] as const;
export type HandoffSwitch = { stepId: string; from: string; to: string; cause: HandoffCause; message: string };

export function engineLabel(engine: string) {
  if (engine === 'codex') return 'Codex';
  if (engine === 'claude') return 'Claude';
  return /^qwen/iu.test(engine) ? 'Qwen（' + engine + '）' : engine;
}
function causeText(from: string, cause?: HandoffCause) {
  const name = engineLabel(from);
  if (cause === 'offline') return 'この端末がネットにつながっていないので、' + name + ' へは送らず、';
  if (cause === 'signed-out') return name + ' のログインを確かめられないので、送らず、';
  if (cause === 'unanswered') return '本人の確認が無かったので、' + name + ' へは送らず、';
  if (cause === 'over-budget') return '今日 ' + name + ' へ送る上限に届いたので、送らず、';
  if (cause === 'resting') return 'さきほど ' + name + ' から返事が無かったので、今は送らず、';
  return name + ' から返事が無かったので、';
}
export const handoffMessage = (from: string, to: string, cause?: HandoffCause) =>
  causeText(from, cause) + engineLabel(to).replace(/[a-z0-9]$/iu, '$& ') + 'で続けました。';
/** 決まりのファイルに「止める」とある時の文。 */
export const handoffHeldMessage = (from: string, cause: HandoffCause) =>
  causeText(from, cause) + '止めました（決まりのファイルのとおり）。';

const UNREACHABLE = new Set(['ENOENT', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']);
/** 返事が届かなかった事がはっきりしている失敗だけ。ほかの失敗は null（止めて、本人の確認を待つ）。 */
export function silenceOf(error: unknown): HandoffCause | null {
  const e = error as { name?: unknown; code?: unknown; refused?: unknown; cause?: { code?: unknown } } | null;
  if (!e || typeof e !== 'object' || e.refused) return null;
  if (e.name === 'TimeoutError') return 'timeout';
  return [e.code, e.cause?.code].some(code => typeof code === 'string' && UNREACHABLE.has(code)) ? 'unreachable' : null;
}
const isEmpty = (reply: unknown) => reply == null || (typeof reply === 'string' && !reply.trim());

/** 工程の番号ごとに、先に決まった返事だけを残す。 */
export function createStepBook<T>() {
  const settled = new Map<string, { engine: string; reply: T }>();
  return {
    settle(stepId: string, engine: string, reply: T) {
      if (!settled.has(stepId)) settled.set(stepId, { engine, reply });
      return settled.get(stepId)!;
    },
    get: (stepId: string) => settled.get(stepId),
  };
}

function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/** 外のモデルへ送る文字の数（メッセージの本文と、形の指定）。 */
export const handoffChars = (messages: ReadonlyArray<{ content?: string | null }>, schema?: unknown) =>
  messages.reduce((sum, message) => sum + (message.content ?? '').length, 0) + (schema ? JSON.stringify(schema).length : 0);

type Preflight = (signal: AbortSignal, info?: { chars: number }) => HandoffCause | null | undefined | Promise<HandoffCause | null | undefined>;
/** 送る前の確かめ。続けるためだけに使うので、確かめ自体の失敗と、送る前の理由でない値は無視する。 */
export async function unsentCause(preflight: Preflight, signal: AbortSignal): Promise<HandoffCause | null> {
  const found = await untilAborted(Promise.resolve().then(() => preflight(signal)), signal).catch(() => null);
  signal.throwIfAborted();
  return UNSENT_CAUSES.find(cause => cause === found) ?? null;
}

type Engine<T> = { engine: string; run: (signal: AbortSignal) => T | Promise<T> };
/**
 * 1つの工程を外のモデルに渡す。時間切れ・空・つながらない時だけ、next（席の次のモデル）で1回だけやり直す。
 * 時間切れの後に届いた返事は使わない。本人が止めた時は、どちらも止める。
 * preflight が送る前の理由を返した時は、first を呼ばずに next へ進む。continueOn が false の理由では、続けずに止める。
 */
export async function handoffStep<T>({ stepId, first, next, signal, timeoutMs, book = createStepBook<T>(), onSwitch, preflight, continueOn }: {
  stepId: string;
  first: Engine<T>;
  next: () => Engine<T> | null | Promise<Engine<T> | null>;
  signal: AbortSignal;
  timeoutMs: number;
  book?: ReturnType<typeof createStepBook<T>>;
  onSwitch?: (row: HandoffSwitch) => void;
  preflight?: Preflight;
  continueOn?: (cause: HandoffCause) => boolean;
}): Promise<{ engine: string; reply: T; switched: HandoffSwitch | null }> {
  signal.throwIfAborted();
  let cause: HandoffCause | null = preflight ? await unsentCause(preflight, signal) : null;
  if (!cause) {
    const turn = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // The deadline decides even when the engine ignores the abort and never settles.
      timer = setTimeout(() => turn.abort(new DOMException('Timed out', 'TimeoutError')), timeoutMs);
      const both = AbortSignal.any([signal, turn.signal]);
      const reply = await untilAborted(Promise.resolve().then(() => first.run(both)), both);
      signal.throwIfAborted();
      if (!isEmpty(reply)) return { ...book.settle(stepId, first.engine, reply), switched: null };
      cause = 'empty';
    } catch (error) {
      signal.throwIfAborted();
      cause = turn.signal.aborted ? 'timeout' : silenceOf(error);
      if (!cause) throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  if (continueOn?.(cause) === false) throw Object.assign(Error(handoffHeldMessage(first.engine, cause)), { held: cause });
  const second = await untilAborted(Promise.resolve(next()), signal);
  if (!second) throw Object.assign(Error('続けるモデルがありません。'), { stalled: cause });
  const switched = { stepId, from: first.engine, to: second.engine, cause, message: handoffMessage(first.engine, second.engine, cause) };
  onSwitch?.(switched);
  const reply = await untilAborted(Promise.resolve().then(() => second.run(signal)), signal);
  return { ...book.settle(stepId, second.engine, reply), switched };
}
