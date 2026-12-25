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

export type HandoffCause = 'timeout' | 'empty' | 'unreachable';
export type HandoffSwitch = { stepId: string; from: string; to: string; cause: HandoffCause; message: string };

export function engineLabel(engine: string) {
  if (engine === 'codex') return 'Codex';
  if (engine === 'claude') return 'Claude';
  return /^qwen/iu.test(engine) ? 'Qwen（' + engine + '）' : engine;
}
export const handoffMessage = (from: string, to: string) =>
  engineLabel(from) + ' から返事が無かったので、' + engineLabel(to).replace(/[a-z0-9]$/iu, '$& ') + 'で続けました。';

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

type Engine<T> = { engine: string; run: (signal: AbortSignal) => T | Promise<T> };
/**
 * 1つの工程を外のモデルに渡す。時間切れ・空・つながらない時だけ、next（席の次のモデル）で1回だけやり直す。
 * 時間切れの後に届いた返事は使わない。本人が止めた時は、どちらも止める。
 */
export async function handoffStep<T>({ stepId, first, next, signal, timeoutMs, book = createStepBook<T>(), onSwitch }: {
  stepId: string;
  first: Engine<T>;
  next: () => Engine<T> | null | Promise<Engine<T> | null>;
  signal: AbortSignal;
  timeoutMs: number;
  book?: ReturnType<typeof createStepBook<T>>;
  onSwitch?: (row: HandoffSwitch) => void;
}): Promise<{ engine: string; reply: T; switched: HandoffSwitch | null }> {
  signal.throwIfAborted();
  const turn = new AbortController();
  let cause: HandoffCause | null = null;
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
  const second = await untilAborted(Promise.resolve(next()), signal);
  if (!second) throw Error('続けるモデルがありません。');
  const switched = { stepId, from: first.engine, to: second.engine, cause, message: handoffMessage(first.engine, second.engine) };
  onSwitch?.(switched);
  const reply = await untilAborted(Promise.resolve().then(() => second.run(signal)), signal);
  return { ...book.settle(stepId, second.engine, reply), switched };
}
