/**
 * 自分用 Agent のクラウドの仕事に付ける、工程の種類と Jev の検収の結果（W-eve-model-shelf-1。R-eve-model-shelf-05・06）。
 *
 * - 通信も保存もしない純関数だけ。書く所は lib/noah-cloud-api.ts（頼んだ時に工程と合格条件を写し、終わった時に 1 回だけ判定を書く）。
 * - 判定するのは Jev の式 jevTrialVerdict（lib/jev-trial.ts）だけ。モデルには聞かない。Eve はここに合格を書かない（AGENTS.md §7）。
 * - 合格条件に、機械で読めない所がある時・頼んだ時の写しが無い時・止めた時は「未検収（unchecked）」。「返った」だけの件を合格にしない。
 * - 合格条件は、頼んだ時の設計の写しを使う。後から設計を直しても、前の仕事の判定は変わらない。
 * - 工程の名前は、Eve が設計に書いた workload だけ。文から推し量らない（無ければ null）。
 * - 影の計算（lib/eve-step-shadow.ts）と、学習の入口（acceptedByJev・evaluationVersion・stepRef の元）が、同じ記録を読む。
 */
import { eveChatWorkloads } from './eve-chat.ts';
import { jevTrialVerdict } from './jev-trial.ts';

/** 判定の式の版。lib/jev-trial.ts の読み方を変えたら、版も変える。 */
export const EVE_WORK_JUDGE = 'jev-trial/1' as const;
const VERDICTS = ['accepted', 'rejected', 'unchecked'] as const;
export type EveWorkVerdict = typeof VERDICTS[number];
/** 頼んだ時の写し。 */
export type EveWorkStep = { stepRef: typeof eveChatWorkloads[number] | null; acceptance: string };
/** 終わった時の判定。judge は、判定しなかった時も「どの式で見たか」を残す。 */
export type EveWorkAcceptance = { verdict: EveWorkVerdict; judge: typeof EVE_WORK_JUDGE; checkedAt: number };

/** 工程の名前。Eve が書いた workload がある時だけ。本文から推し量らない。 */
export function eveStepRef(plan: unknown): typeof eveChatWorkloads[number] | null {
  const workload = plan && typeof plan === 'object' && !Array.isArray(plan) ? (plan as { workload?: unknown }).workload : undefined;
  return eveChatWorkloads.find((value) => value === workload) ?? null;
}

export function eveWorkStep(plan: { workload?: unknown; acceptance: string }): EveWorkStep {
  return { stepRef: eveStepRef(plan), acceptance: plan.acceptance };
}

/**
 * 終わった仕事 1 件の判定。returned は成果の文を、failed は「何も届かなかった」として空の文を、合格条件に当てる。
 * cancelled・unknown は、できたかどうかを見ていないので unchecked。
 */
export function judgeEveWork(step: EveWorkStep | undefined, outcome: { state: string; text?: string }, at: number): EveWorkAcceptance {
  const result = (verdict: EveWorkVerdict): EveWorkAcceptance => ({ verdict, judge: EVE_WORK_JUDGE, checkedAt: at });
  if (!step || !['returned', 'failed'].includes(outcome.state)) return result('unchecked');
  const { verdict } = jevTrialVerdict(step.acceptance, outcome.state === 'returned' ? outcome.text ?? '' : '');
  return result(verdict === 'pass' ? 'accepted' : verdict === 'fail' ? 'rejected' : 'unchecked');
}

/** 保存した判定を、影の計算の欄（true・false・null）へ写す。形が違う物・未検収は null。 */
export function eveWorkAccepted(value: unknown): boolean | null {
  const saved = value as Partial<EveWorkAcceptance> | null | undefined;
  if (!saved || typeof saved !== 'object' || saved.judge !== EVE_WORK_JUDGE) return null;
  return saved.verdict === 'accepted' ? true : saved.verdict === 'rejected' ? false : null;
}
