/**
 * 考えた商売（lib/eve-invent.ts）を、稼ぐ運転で 1 周する（作業票 417 の B4・3.5）。設計は docs/services/eve-invent.md。
 *
 * 守る事:
 * - 足りない工程がある案は始めない。工程を消して「できる」に見せない。
 * - 同意・相手に渡す事・受け取り先・結果は、いつも本人の番。ここには、外へ出す工程が無い。
 * - 同時に動く考えた商売は 1 つ。3 つの枠（EVE_EARN_LIMIT）の外では進まない。
 * - 結果で替えるのは 1 つだけ（inventNext）。本人が押すまで、次を始めない。
 */
import { mediaKnownProblem, type MediaOutcome } from './eve-invent-media.ts';
import { EVE_VERIFIED } from './eve-combination-catalog.ts';
import type { EarnHistory } from './eve-earn-selection.ts';
import { INVENT_RUN_PROBLEM_MAX, INVENT_ROUTES, inventIdeas, inventNext, inventRunnable, type InventIdea, type InventNext, type InventRoute } from './eve-invent.ts';
import { EVE_INVENT_OUTCOME, EVE_INVENT_RESULT, eveInventResult, type EveInventResult } from './eve-invent-result.ts';
import { noahMoneyRoute, type NoahBlueprint } from './noah-business.ts';

const PREFIX = 'invent:';
export const eveInvents = (id?: string | null) => !!id && id.startsWith(PREFIX);
export const eveInventId = (key: string) => PREFIX + key.replaceAll('/', ':');
const keyOf = (id: string) => id.slice(PREFIX.length).replaceAll(':', '/');
/** 案 1 つの設計図。足りない工程がある案と、まだ作れない形は null。 */
export function eveInventPlan(idea: InventIdea): NoahBlueprint | null {
  if (!inventRunnable(idea)) return null;
  const from = (id: string, material: string) => ({ from: id, material });
  const steps: NoahBlueprint['steps'] = [
    { id: 'research', label: '困りごとの言葉を調べる', kind: 'auto', capability: 'research.market', after: [], flow: { inputs: ['公開情報・検索条件'], outputs: ['調査結果'] } },
    // 本文と表紙は、eveEarnDigitalSteps が make の前に足す。
    { id: 'make', label: '見本を作る', kind: 'auto', capability: 'product.digital', after: ['research'], flow: { inputs: ['調査結果'], outputs: ['デジタル商品'], dataFrom: [from('research', '調査結果')] } },
    { id: 'cover', label: '見本の表紙を作る', kind: 'auto', capability: 'content.image', after: ['make'], flow: { inputs: ['デジタル商品'], outputs: ['表紙・見本画像'], dataFrom: [from('make', 'デジタル商品')] } },
    { id: 'check', label: '見本を開いて確かめる', kind: 'review', reason: `渡す前に、本人が中身を確かめる。${idea.stop}`, after: ['make', 'cover'], flow: { inputs: ['デジタル商品'], outputs: ['確かめた見本'], dataFrom: [from('make', 'デジタル商品')], gate: true } },
    { id: 'agree', label: '相手や売り場の決まりを読み、同意する', kind: 'human', reason: 'AI で作った物を渡してよいかを、本人が決まりで確かめる。', after: ['check'], flow: { inputs: [], outputs: ['決まりへの同意'] } },
    { id: 'receive', label: 'お金の受け取り先を用意する', kind: 'human', reason: '受け取り先の登録は、本人がする。番号は Eve に渡さない。', after: ['check'], flow: { inputs: [], outputs: ['受け取り先の用意'] } },
    { id: 'hand', label: INVENT_ROUTES[idea.route].label, kind: 'human', reason: `${idea.title}。渡すのは本人。`, after: ['check', 'agree', 'receive'], flow: { inputs: ['確かめた見本'], outputs: ['渡した事'], dataFrom: [from('check', '確かめた見本')] } },
    { id: 'result', label: '試した結果を選ぶ', kind: 'human', reason: '検収だけでは、売上に数えない。', after: ['hand'], flow: { inputs: [], outputs: [EVE_INVENT_RESULT] } },
  ];
  const b = { id: eveInventId(idea.key), model: 'digital' as const, label: idea.title, accounts: [], steps, finance: false };
  return { ...b, money: noahMoneyRoute(b), evidence: [] };
}

const NOTE = { problem: 'テーマ', quiet: '公開を避ける', route: '届け方' } as const;
export type EveInventAsk = { problem: string; quiet: boolean };
/** 頼みの文。長い物・決まった形でない物は受け取らない。 */
export function eveInventAsk(problem: unknown, quiet: unknown): EveInventAsk | null {
  if (typeof problem !== 'string' || typeof quiet !== 'boolean') return null;
  const text = problem.normalize('NFC').replace(/\s+/gu, ' ').trim().replace(/[。.]+$/u, '');
  return text && text.length <= INVENT_RUN_PROBLEM_MAX ? { problem: text, quiet } : null;
}
export const eveInventInputs = (ask: EveInventAsk, idea: InventIdea) => ({ [NOTE.problem]: ask.problem, [NOTE.quiet]: ask.quiet ? 'はい' : 'いいえ', [NOTE.route]: idea.route });

/** 今すぐ始められる案だけ。画面とサーバーが、同じ式で作る。 */
export const eveInventIdeas = (ask: EveInventAsk, now: number, dropped: readonly string[] = [], skipRoutes: readonly InventRoute[] = []) =>
  inventIdeas({ problem: ask.problem, avoid: ask.quiet ? ['public-account', 'sns'] : [], dropped, skipRoutes, now }, EVE_VERIFIED as Parameters<typeof inventIdeas>[1])
    .filter(inventRunnable);

type Past = Pick<EarnHistory, 'row' | 'run'>;
const askOf = ({ run }: Past) => eveInventAsk(run.inputs[NOTE.problem], run.inputs[NOTE.quiet] === 'はい');
const resultOf = ({ run }: Past): EveInventResult | null => {
  const step = run.steps.result, value = (step?.output as { result?: unknown } | undefined)?.result;
  return step?.state === 'done' && eveInventResult(value) ? value : null;
};
/** 過去の自由記入・出典は返さない。既知の課題と試行結果だけを次の候補に反映する。 */
export function eveInventMediaResults(history: readonly Past[]): MediaOutcome[] {
  return history.filter(h => eveInvents(h.row.blueprintId) && h.row.state === 'finished')
    .sort((a, b) => a.row.updatedAt - b.row.updatedAt).flatMap(h => {
      const problem = askOf(h)?.problem, result = resultOf(h);
      return problem && mediaKnownProblem(problem) && result ? [{ problem, key: keyOf(h.row.blueprintId), result }] : [];
    }).slice(-256);
}
export type EveInventFollow = { runId: string; key: string; act: InventNext['act']; text: string; ask: EveInventAsk; idea: InventIdea | null };
/**
 * 一番新しい結果から、次の一手を 1 つ。始める物がある時だけ idea を付ける。同じ困りごとで前に試した案は、出し直さない。
 * 考えた商売がまだ動いている間は、次を出さない（1 つずつ比べるため）。
 */
export function eveInventFollow(history: readonly Past[], now: number): EveInventFollow | null {
  const mine = history.filter((h) => eveInvents(h.row.blueprintId)).sort((a, b) => b.row.createdAt - a.row.createdAt || b.row.updatedAt - a.row.updatedAt);
  if (mine.some((h) => h.row.state !== 'finished' && h.row.state !== 'stopped')) return null;
  const last = mine[0], result = last && resultOf(last), ask = last && askOf(last);
  if (!last || !result || !ask) return null;
  const key = keyOf(last.row.blueprintId), [payer, form, term] = key.split('/');
  const next = inventNext(EVE_INVENT_OUTCOME[result]);
  const same = mine.filter((h) => askOf(h)?.problem === ask.problem);
  const tried = same.map((h) => keyOf(h.row.blueprintId));
  const routes = same.filter((h) => keyOf(h.row.blueprintId) === key).map((h) => h.run.inputs[NOTE.route] as InventRoute);
  const idea = next.act === 'route' ? eveInventIdeas(ask, now, [], routes).find((i) => i.key === key)
    : next.act === 'payer' ? eveInventIdeas(ask, now, tried).find((i) => i.form === form && i.term === term)
    : next.act === 'offer' ? eveInventIdeas(ask, now, tried).find((i) => i.payer === payer && i.term === term)
    : undefined;
  const none = !idea && ['route', 'payer', 'offer'].includes(next.act) ? '今すぐ始められる別の案は、もうありません。' : '';
  return { runId: last.row.id, key, act: next.act, text: next.text + none, ask, idea: idea ?? null };
}

/** 枠の外で順番を待つ回。先に始めた 3 つが終わるまで、部品を呼ばない。 */
export function eveInventWaiting(row: EarnHistory['row'], active: readonly EarnHistory['row'][], limit: number) {
  return eveInvents(row.blueprintId) && active.filter((r) => r.id !== row.id && (r.createdAt < row.createdAt || r.createdAt === row.createdAt && r.id < row.id)).length >= limit;
}
