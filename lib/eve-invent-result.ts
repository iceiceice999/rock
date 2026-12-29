import type { InventResult } from './eve-invent.ts';

/** 考えた商売を試した結果（作業票 417 の B4）。本人が、この中から 1 つを選ぶ。検収と入金を分ける。 */
export const EVE_INVENT_RESULT = '試した結果';
export const EVE_INVENT_RESULTS = {
  paid: '入金を確かめた', accepted: '検収が済んだ。入金はまだ', replied: '返事はあった。まだ決まらない', silent: '届いたが、返事がない',
  unreached: '相手に届いていない', unknown: '届いたか分からない', stop: 'この商売をやめる',
} as const;
export type EveInventResult = keyof typeof EVE_INVENT_RESULTS;
export const eveInventResult = (value: unknown): value is EveInventResult => typeof value === 'string' && Object.hasOwn(EVE_INVENT_RESULTS, value);
export const eveInventAsksResult = (step: { flow?: { outputs?: readonly string[] } }) => !!step.flow?.outputs?.includes(EVE_INVENT_RESULT);

/** 選んだ結果を、次の一手の式（inventNext）が読む形にする。 */
export const EVE_INVENT_OUTCOME: Readonly<Record<EveInventResult, InventResult>> = {
  paid: { measured: true, reached: true, replied: true, accepted: true, paid: true },
  accepted: { measured: true, reached: true, replied: true, accepted: true, paid: false },
  replied: { measured: true, reached: true, replied: true, accepted: false, paid: false },
  silent: { measured: true, reached: true, replied: false, accepted: false, paid: false },
  unreached: { measured: true, reached: false, replied: false, accepted: false, paid: false },
  unknown: { measured: false, reached: false, replied: false, accepted: false, paid: false },
  stop: { measured: false, reached: false, replied: false, accepted: false, paid: false, stopped: true },
};
