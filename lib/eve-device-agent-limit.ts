/**
 * 1 台の端末で、次にどの仕事を始めてよいかを決める芯（R-eve-local-llm-02・05、R-mii-hardware-04、W-eve-local-llm-4）。
 * 決めるだけで、始める・止める・送る・保存するコードは無い。
 *
 * - 上限に来たら、次の Agent は待つ。動いている物を止める答えは、どの入力でも返さない。空いたら、並び順に始める。
 * - 1 つが止まった時に始めないのは、それを待つ仕事（間に別の仕事を挟む物も）だけ。ほかは続ける。
 * - 数えるのは、この端末で今動いている数だけ。その人が持てる接続の数は、ここでは見ないし、減らさない。
 */

/** 候補。実機で測ってから決める。iPhone は「5〜6」の小さい方を使う（仮の決め）。上限の数を持つ場所は、ここ 1 つにする。 */
export const EVE_DEVICE_AGENT_LIMITS = Object.freeze({ iphone: 5, microcontroller: 30 });

/** 端末の種類は、登録した端末の記録から渡す（画面の自己申告で決めない）。数の決まっていない種類は、一番小さい数にする（仮の決め）。 */
export function eveDeviceAgentLimit(kind: string): number {
  return Object.hasOwn(EVE_DEVICE_AGENT_LIMITS, kind)
    ? EVE_DEVICE_AGENT_LIMITS[kind as keyof typeof EVE_DEVICE_AGENT_LIMITS]
    : Math.min(...Object.values(EVE_DEVICE_AGENT_LIMITS));
}

/** 1 件は、Agent 1 体が動く 1 回分。stopped は、本人が止めた物と、失敗して止まった物。 */
export type EveDeviceJob = {
  id: string;
  /** 先に終わっていないと始められない仕事の id。 */
  waitsFor: readonly string[];
  state: 'waiting' | 'running' | 'done' | 'stopped';
};
export type EveDeviceAgentPlan = {
  limit: number;
  /** 今、始めてよい物。 */
  start: string[];
  /** 始められるが、上限のため順番を待つ物。 */
  queued: string[];
  /** 前の仕事が終わるのを待つ物。 */
  pending: string[];
  /** 前の仕事が止まった・見つからない・互いに待ち合っているため、このままでは始まらない物。 */
  held: string[];
};

/**
 * 仕事は、頼まれた順に渡す。始める・終わる・止まるたびに呼び直す。
 * 使う側は、読む・この答えを得る・running と書くを、1 つのまとまりで行う（2 か所が同時に始めて、上限を超えないため）。
 */
export function planEveDeviceAgents(kind: string, jobs: readonly EveDeviceJob[]): EveDeviceAgentPlan {
  const byId = new Map(jobs.map(job => [job.id, job]));
  if (byId.size !== jobs.length) throw Error('同じ番号の仕事が 2 つあります。');

  // このまま進めば終われる物を、増えなくなるまで足す。残った物が held。
  const reachable = new Set(jobs.filter(job => job.state === 'done' || job.state === 'running').map(job => job.id));
  for (let before = -1; before !== reachable.size;) {
    before = reachable.size;
    for (const job of jobs) if (job.state === 'waiting' && job.waitsFor.every(id => reachable.has(id))) reachable.add(job.id);
  }

  const limit = eveDeviceAgentLimit(kind);
  let free = limit - jobs.filter(job => job.state === 'running').length;
  const plan: EveDeviceAgentPlan = { limit, start: [], queued: [], pending: [], held: [] };
  for (const job of jobs) {
    if (job.state !== 'waiting') continue;
    if (!reachable.has(job.id)) plan.held.push(job.id);
    else if (!job.waitsFor.every(id => byId.get(id)?.state === 'done')) plan.pending.push(job.id);
    else if (free > 0) { plan.start.push(job.id); free--; }
    else plan.queued.push(job.id);
  }
  return plan;
}
