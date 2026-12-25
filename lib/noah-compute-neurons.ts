/**
 * クラウドへ回した計算を、本人のニューロンから引く口（R-noah-compute-pool-12、W-noah-compute-pool-5）。
 * 残りの正本は、無料のクラウドの受付（services/noah-cloud-agents/worker.mjs の NoahCloudBudget）。ここは呼ぶだけ。
 * 同じ仕事の番号では 1 回だけ引く。動かなかった時は戻す。みんなの計算の計算枠は、別の台帳で、ここでは触らない。
 */
import { noahCloudDigest } from './noah-cloud-contract.ts';

/** 収益 Agent の、似た募集を分ける計算 1 件の分（候補の数字。変えるのは本人）。 */
export const REVENUE_CLOUD_NEURONS = 1;
export const NEURONS_WAITING_TEXT = '計算の枠が戻るまで待っています';

export type NeuronMeter = {
  /** 引けた・前に引いてある時は true。残りが足りない時は false。読めない時は投げる（始めない）。 */
  charge(owner: string, jobId: string, neurons: number): Promise<boolean>;
  refund(owner: string, jobId: string): Promise<void>;
};

export function noahNeuronMeter(
  runtime: (body: Record<string, unknown>) => Promise<Response>,
): NeuronMeter {
  const call = async (body: Record<string, unknown>) => {
    const response = await runtime(body);
    await response.body?.cancel();
    return response;
  };
  return {
    async charge(owner, jobId, neurons) {
      const response = await call({ action: 'compute-charge', owner: await noahCloudDigest(owner), job: jobId, neurons });
      if (response.status === 429) return false;
      if (!response.ok) throw new Error('cloud_usage_unavailable');
      return true;
    },
    async refund(owner, jobId) {
      const response = await call({ action: 'compute-refund', owner: await noahCloudDigest(owner), job: jobId });
      if (!response.ok) throw new Error('cloud_usage_unavailable');
    },
  };
}
