/**
 * 目的を持つ仕事の、共通の形（docs/precedents/rulings/eve-goal-agent.md の W-1）。
 * 単発・時刻指定・くり返し・新しい事があった時、の 4 つのきっかけを、同じ欄で表す。
 * ここは写すだけ。保存も送信もしない。写した物に、許可（confirm）・接続・操作の番号は入らない。
 * それらは、今ある入口が、本人の操作から受け取る。
 */
import { NOAH_STANDING_EVERY, NOAH_STANDING_LIMITS as L, standingChars, standingTimeZone } from './noah-standing-contract.ts';
import { scheduleSpec, type ScheduleSpec, type ScheduleTarget } from './noah-schedules.ts';

export const EVE_GOAL_TRIGGERS = ['once', 'at', 'every', 'new'] as const;
export type EveGoalTrigger =
  | { kind: 'once' }
  | { kind: 'at'; at: number }
  /** every は時刻が来たら動く。new は同じ間隔で見に行き、新しい事があった時だけ動く。 */
  | { kind: 'every' | 'new'; firstAt: number; everyMs: number };
export type EveGoal = {
  goal: string;
  trigger: EveGoalTrigger;
  inputs: string[];
  outputs: string[];
  acceptance: string[];
  /** 終わり方。達成と本人の停止は、いつも効く（外せない）。until は期限、runs は全部の回数の上限。 */
  end: { achieved: true; ownerStop: true; until: number | null; runs: number | null };
  dailyRuns: number;
};

const fail = (message: string): never => { throw Error(message); };
function keys(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('目的の形を確認してください');
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some((key) => !allowed.includes(key)) || allowed.some((key) => !Object.hasOwn(row, key))) fail('目的の欄を確認してください');
  return row;
}
function line(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 400 || /\p{Cc}/u.test(value)) fail('目的の文を確認してください');
  return (value as string).trim();
}
function lines(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > 12) fail('一覧は 1〜12 件にしてください');
  const list = (value as unknown[]).map(line);
  if (new Set(list).size !== list.length) fail('同じ文が 2 つあります');
  return list;
}
const time = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

function trigger(value: unknown): EveGoalTrigger {
  const kind = (value as { kind?: unknown } | null)?.kind;
  if (kind === 'once') { keys(value, ['kind']); return { kind }; }
  if (kind === 'at') {
    const { at } = keys(value, ['kind', 'at']);
    return time(at) ? { kind, at } : fail('時刻を確認してください');
  }
  if (kind === 'every' || kind === 'new') {
    const { firstAt, everyMs } = keys(value, ['kind', 'firstAt', 'everyMs']);
    if (!time(firstAt) || everyMs === 0 || !(NOAH_STANDING_EVERY as readonly unknown[]).includes(everyMs)) fail('間隔を確認してください');
    return { kind, firstAt: firstAt as number, everyMs: everyMs as number };
  }
  return fail('きっかけを確認してください');
}

/** 決まった欄だけを読む。知らない欄・足りない欄・範囲の外は断る。 */
export function eveGoal(value: unknown): EveGoal {
  const row = keys(value, ['goal', 'trigger', 'inputs', 'outputs', 'acceptance', 'end', 'dailyRuns']);
  const end = keys(row.end, ['achieved', 'ownerStop', 'until', 'runs']);
  if (end.achieved !== true || end.ownerStop !== true) fail('達成と本人の停止は外せません');
  if (end.until !== null && !time(end.until)) fail('期限を確認してください');
  if (end.runs !== null && (!time(end.runs) || end.runs > 100)) fail('回数の上限は 1〜100 にしてください');
  if (!time(row.dailyRuns) || row.dailyRuns > L.dailyRunsMax) fail(`1 日の上限は 1〜${L.dailyRunsMax} にしてください`);
  const goal: EveGoal = {
    goal: line(row.goal), trigger: trigger(row.trigger), inputs: lines(row.inputs), outputs: lines(row.outputs), acceptance: lines(row.acceptance),
    end: { achieved: true, ownerStop: true, until: end.until as number | null, runs: end.runs as number | null }, dailyRuns: row.dailyRuns as number,
  };
  const start = goal.trigger.kind === 'at' ? goal.trigger.at : goal.trigger.kind === 'once' ? null : goal.trigger.firstAt;
  if (start !== null && goal.end.until !== null && goal.end.until <= start) fail('期限は、始める時刻より後にしてください');
  if ((goal.trigger.kind === 'once' || goal.trigger.kind === 'at') && goal.end.runs !== null && goal.end.runs !== 1) fail('1 回だけの仕事です');
  // 条件は、次の仕事（lib/eve-next-work.ts）の 1 つの欄に全部入る長さにする。黙って落とさない。
  if (goal.acceptance.join('／').length > 400) fail('合格の条件は、全部で 400 字までにしてください');
  if (standingChars(goalRequest(goal)) > L.requestChars) fail(`目的の文は、全部で ${L.requestChars} 字までにしてください`);
  return goal;
}

/** 運び手に渡す依頼の文。きっかけが違っても、同じ目的なら同じ文になる。 */
export function goalRequest(goal: EveGoal): string {
  return ['目的: ' + goal.goal, ...([['渡す物', goal.inputs], ['成果', goal.outputs], ['合格の条件', goal.acceptance]] as const)
    .flatMap(([name, list]) => [name + ':', ...list.map((item) => '- ' + item)])].join('\n');
}

/** once → 今の 1 回の依頼（クラウドの入口の start の prompt）。期限を過ぎていたら断る。 */
export function goalAsk(value: unknown, now: number): { prompt: string } {
  const goal = eveGoal(value);
  if (goal.trigger.kind !== 'once') fail('1 回の依頼ではありません');
  if (goal.end.until !== null && goal.end.until <= now) fail('期限を過ぎています');
  return { prompt: goalRequest(goal) };
}

const DAY = 86_400_000;
/** at → 予定（lib/noah-schedules.ts）。期限が無い時は、時刻から 24 時間（今から 30 日まで）で受付を終える。 */
export function goalSchedule(value: unknown, target: ScheduleTarget, timeZone: string, now: number): ScheduleSpec {
  const goal = eveGoal(value);
  if (goal.trigger.kind !== 'at') return fail('時刻指定の仕事ではありません');
  const { at } = goal.trigger;
  return scheduleSpec({
    projectId: target.projectId, connectionId: target.connectionId, digest: target.digest, name: target.name,
    prompt: goalRequest(goal), firstAt: at, intervalMs: 0, maxRuns: 1,
    expiresAt: goal.end.until ?? Math.min(at + DAY, now + 30 * DAY), timeZone,
  }, now);
}

export type StandingGoalInput = {
  request: string; firstAt: number; everyMs: number; untilAt: number | null; dailyRuns: number; timeZone: string; trigger: 'every' | 'new';
};
/** every・new → 続けて任せる（/api/noah/standing の enable・update の、予定の欄）。最初の時刻の範囲は、入口が確かめる。 */
export function goalStanding(value: unknown, timeZone: string): StandingGoalInput {
  const goal = eveGoal(value);
  if (goal.trigger.kind !== 'every' && goal.trigger.kind !== 'new') return fail('続ける仕事ではありません');
  if (!standingTimeZone(timeZone)) fail('タイムゾーンを確認してください');
  const { kind, firstAt, everyMs } = goal.trigger, { until, runs } = goal.end;
  // 続けて任せるには、全部の回数の欄が無い。every は、その回数で終わる期限に直す。new は回数が時刻で決まらないので断る。
  if (kind === 'new' && runs !== null) fail('新しい事があった時だけ動く仕事は、回数でなく期限で終えてください');
  const last = runs === null ? null : firstAt + runs * everyMs - 1;
  const untilAt = until === null ? last : last === null ? until : Math.min(until, last);
  return { request: goalRequest(goal), firstAt, everyMs, untilAt, dailyRuns: goal.dailyRuns, timeZone, trigger: kind };
}
