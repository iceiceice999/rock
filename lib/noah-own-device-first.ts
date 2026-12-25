/**
 * 計算する場所の 1 番目は、本人の端末（R-noah-compute-pool-13・04、W-noah-compute-pool-9）。
 * つながっている・空いている・その仕事ができる、の 3 つがそろう時だけ、本人の端末で動かす。
 * そろわない時と、途中で止まった時は、理由を 1 語で返す。呼ぶ側が、同じ仕事の番号で次の場所へ回す。
 * 自分の仕事なので、ここは計算枠にもニューロンにも触らない。
 */
export type OwnDevice = {
  deviceId: string;
  connected: boolean;
  /** 本人が使っていない。ほかの仕事も動かしていない。 */
  idle: boolean;
  /** この端末の力で動かせる仕事の種類。 */
  workloads: readonly string[];
};
export type OwnJob = { jobId: string; workload: string; input: unknown };
export type OwnDevices = {
  /** この本人の端末だけを返す。 */
  list(owner: string): Promise<readonly OwnDevice[]>;
  run(owner: string, deviceId: string, job: OwnJob, signal: AbortSignal): Promise<unknown>;
};
export type OwnSkip = '未接続' | '力不足' | '使用中' | '停止';

/** 端末へ仕事を渡す道は、作業票 184（先に 174・182）で作る。それまでは、つながっている端末は 0 台。 */
export const NO_OWN_DEVICES: OwnDevices = {
  list: async () => [],
  run: async () => { throw new Error('own device is not connected'); },
};

/** 本人の端末の返事を待つ長さ（候補の数字）。 */
export const OWN_DEVICE_WAIT_MS = 20_000;

export function chooseOwnDevice(
  devices: readonly OwnDevice[],
  workload: string,
): { deviceId: string } | { reason: OwnSkip } {
  const connected = devices.filter((d) => d.connected);
  if (!connected.length) return { reason: '未接続' };
  const able = connected.filter((d) => d.workloads.includes(workload));
  if (!able.length) return { reason: '力不足' };
  const free = able.find((d) => d.idle);
  return free ? { deviceId: free.deviceId } : { reason: '使用中' };
}

/**
 * accept は、答えの形を確かめて、使える形で返す（使えない答えは null）。
 * 待つ時間を過ぎた後に届いた答えは、捨てる（2 か所の答えを両方は使わない）。
 */
export async function runOnOwnDevice<T>(
  devices: OwnDevices,
  owner: string,
  job: OwnJob,
  accept: (answer: unknown) => T | null,
  waitMs = OWN_DEVICE_WAIT_MS,
): Promise<{ deviceId: string; result: T } | { reason: OwnSkip }> {
  const list = await devices.list(owner).catch(() => []);
  const chosen = chooseOwnDevice(list, job.workload);
  if ('reason' in chosen) return chosen;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([
      devices.run(owner, chosen.deviceId, job, controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('own device timeout')), waitMs);
      }),
    ]);
    const result = accept(answer);
    return result === null ? { reason: '停止' } : { deviceId: chosen.deviceId, result };
  } catch {
    return { reason: '停止' };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
