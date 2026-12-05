// Noah shared compute pool: the part of a participant that is the same on every kind of
// device (Node on Linux and macOS, and a browser tab). It takes leased lots, runs them
// with the caller's `compute`, and reports the results. No platform API is used here.

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener('abort', stop, { once: true });
  });
}

/** Run one leased lot and report it. Returns 'accepted', 'returned', 'rejected' or 'skipped'. */
export async function processPoolLease({ lease, programs, api, signal, compute }) {
  const ids = { runId: lease.runId, leaseId: lease.leaseId };
  const program = programs[lease.workload];
  const lotMs = Math.min(lease.lotMs ?? 2_000, 30_000);
  let reported = false;
  try {
    // Only the pinned version of a known program runs. Anything else goes back to the pool.
    if (!program || program.sha256 !== lease.artifactSha256) return 'skipped';
    // `deadline` is on this device's clock (see workLoop). Extend a lease that is too short.
    if ((lease.deadline ?? Infinity) - Date.now() < lotMs + 2_000) {
      const beat = await api('heartbeat', ids, signal);
      if (beat.expiresAt - beat.now < lotMs + 1_000) return 'skipped';
    }
    const local = AbortSignal.any([signal, AbortSignal.timeout(lotMs + 1_000)]);
    const start = performance.now();
    const result = await compute(program, lease.input, { signal: local, lotMs });
    const elapsedMs = Math.ceil(performance.now() - start);
    signal.throwIfAborted();
    const reply = await api('complete', { ...ids, result, elapsedMs }, signal);
    reported = true;
    return reply.state;
  } finally {
    if (!reported) await api('release', ids, AbortSignal.timeout(3_000)).catch(() => {});
  }
}

/**
 * The work loop. Stops when aborted, when the device is no longer eligible, when the
 * pool sets this device aside, or when a limit set by the owner is reached.
 * @param {{
 *   api: (action: string, data: Record<string, unknown>, signal: AbortSignal) => Promise<any>,
 *   programs: Record<string, { sha256: string }>,
 *   signal: AbortSignal,
 *   compute: (program: any, input: unknown, options: { signal: AbortSignal, lotMs: number }) => Promise<unknown>,
 *   parallel?: number,
 *   maxLots?: number,
 *   isEligible?: (signal: AbortSignal) => Promise<boolean>,
 *   log?: (line: string) => void,
 *   pause?: (ms: number, signal: AbortSignal) => Promise<void>,
 * }} options
 */
export async function workLoop({ api, programs, signal, parallel = 1, maxLots = Infinity, isEligible = async () => true, log = () => {}, compute, pause = sleep }) {
  const workloads = Object.keys(programs);
  const totals = { lots: 0, accepted: 0, returned: 0, rejected: 0, skipped: 0 };
  if (!workloads.length) throw new Error('実行できるプログラムが見つかりません。');
  // `idle` counts polls with nothing offered (to wait longer). `useless` counts rounds in
  // which every offered lot had to be given back (to stop and say why).
  let idle = 0;
  let useless = 0;
  while (!signal.aborted && totals.lots < maxLots) {
    if (!(await isEligible(signal))) {
      log('参加条件を満たさなくなったので停止します。');
      break;
    }
    const reply = await api('claim', { max: Math.max(1, Math.min(parallel, maxLots - totals.lots)), workloads }, signal);
    if (reply.closing) {
      log('みんなの計算は、いま新しい仕事の配布を止めています。');
      break;
    }
    if (reply.quarantinedUntil) {
      log('検収で結果が一致しなかったため、この端末は ' + new Date(reply.quarantinedUntil).toLocaleString() + ' まで参加できません。');
      break;
    }
    if (!reply.leases?.length) {
      idle++;
      await pause(Math.min(Math.max(reply.retryAfterMs ?? 5_000, 1_000) * Math.min(idle, 4), 60_000), signal);
      continue;
    }
    idle = 0;
    // Lease times are the server's. Convert them once to this device's clock, so a wrong
    // device clock cannot make every lease look expired.
    const received = Date.now();
    for (const lease of reply.leases) lease.deadline = received + (lease.expiresAt - reply.now);
    const states = await Promise.allSettled(reply.leases.map((lease) => processPoolLease({ lease, programs, api, signal, compute })));
    let worked = 0;
    for (const state of states) {
      totals.lots++;
      if (state.status === 'fulfilled' && state.value in totals) totals[state.value]++;
      else totals.skipped++;
      if (state.status === 'fulfilled' && state.value !== 'skipped') worked++;
    }
    log(`ロット ${totals.lots} 件（合格 ${totals.accepted}、検収待ち ${totals.returned}、不一致 ${totals.rejected}）`);
    if (states.some((state) => state.status === 'rejected' && state.reason?.status === 403)) {
      log('この端末の登録が停止されました。');
      break;
    }
    if (worked) useless = 0;
    else if (++useless >= 3) {
      // Nothing offered can run here (another program version, or leases too short).
      log('この端末で実行できる仕事がありません。プログラムのファイルが最新か確認してください。');
      break;
    } else await pause(5_000 * useless, signal);
  }
  return totals;
}
