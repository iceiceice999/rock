import { NoahAgentError } from './noah-agent-upload.ts';
import type { ComputePoolStore } from './noah-compute-pool-store.ts';
import { poolHash, poolWorkload, prepareLot } from './noah-compute-pool-workloads.ts';
import { noahAllowed, parseNoahFlags } from './noah-flags.ts';
import { noahShelfOptions, parseNoahShelfFlags } from './noah-shelf.ts';
import { createNoahShelfStore, type ShelfDependencies } from './noah-shelf-store.ts';
import { decideExecutionPlacement } from './sky-company-order.ts';

const SIGNATURE_WORKLOAD = 'public-text-signature-v1';

async function signatureLots(descriptions: readonly string[]) {
  const workload = poolWorkload(SIGNATURE_WORKLOAD);
  const seen = new Set<string>();
  const jobs: { requestId: string; lots: unknown[] }[] = [];
  for (const description of descriptions) {
    const { input } = prepareLot(workload, { docs: [description] });
    const lots = [input];
    const requestId = await poolHash({ workload: workload.id, lots });
    if (seen.has(requestId)) continue;
    seen.add(requestId);
    jobs.push({ requestId, lots });
  }
  return jobs;
}

export const COMPANY_BACKLOG_SOURCES = Object.freeze([
  {
    name: '棚の説明の署名づくり',
    workloadId: SIGNATURE_WORKLOAD,
    buildLots: signatureLots,
    valueExplanation: '公開棚の説明の重複を見つけ、棚の保守に使える結果を作る。',
    deadlineClass: 'day',
  },
] as const);

type BacklogDependencies = {
  db: ShelfDependencies['db'];
  env: Record<string, string | undefined>;
  submitCompany: ComputePoolStore['submitCompany'];
};

type PumpResult = {
  submitted: number;
  already: number;
  stopped: 'disabled' | 'backlog-full' | 'unavailable' | null;
  /** Cards skipped because they hold key-like text. Present only when there are any. */
  refused?: number;
};

/** Read the same anonymous, currently published shelf cards as the public catalog. */
export function createCompanyBacklog({ db, env, submitCompany }: BacklogDependencies) {
  async function pumpCompanyBacklog(now: number): Promise<PumpResult> {
    const shelfFlags = parseNoahShelfFlags(env);
    const visible = noahShelfOptions(shelfFlags, {
      reviewer: false, deviceOnline: false, recommendations: false,
    }).visible;
    if (!visible || !noahAllowed(parseNoahFlags(env), 'list', false))
      return { submitted: 0, already: 0, stopped: 'disabled' };

    const shelf = createNoahShelfStore({ db, now: () => now, chains: shelfFlags.chains });
    const { shelves } = await shelf.list();
    const descriptions = shelves.flatMap(({ cards }) => cards.map(({ promise }) => promise));
    // The published shelf is an operator-reviewed public source, with no customer payload.
    const placement = decideExecutionPlacement({
      aiUse: 'allowed', dataMayLeaveCompany: true,
      containsPersonalOrSecretData: false, humanReviewRequired: false,
    });
    let submitted = 0;
    let already = 0;
    let refused = 0;
    const result = (stopped: PumpResult['stopped']): PumpResult =>
      ({ submitted, already, stopped, ...(refused ? { refused } : {}) });

    for (const source of COMPANY_BACKLOG_SOURCES) {
      for (const job of await source.buildLots(descriptions)) {
        try {
          const result = await submitCompany({
            ...job, workloadId: source.workloadId, deadlineClass: source.deadlineClass,
            placement, dataScope: 'public', now,
          });
          if (result.already) already++;
          else submitted++;
        } catch (error) {
          if (!(error instanceof NoahAgentError)) throw error;
          // This card holds key-like text (R-noah-compute-pool-06). The other cards still go.
          if (error.status === 403) { refused++; continue; }
          if (error.status === 503) return result('disabled');
          if (error.status === 429) return result('backlog-full');
          if (error.status === 409) return result('unavailable');
          throw error;
        }
      }
    }
    return result(null);
  }

  return { pumpCompanyBacklog };
}
