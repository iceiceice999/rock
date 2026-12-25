/**
 * みんなの計算の、参加と依頼の入口（R-noah-compute-pool-10・09、W-noah-compute-pool-10）。
 * 有効な Noah 用 eSIM の利用権が要る。登録が済んだ端末は、ここではなく、端末のトークンで入る。
 * 最初の入金を確かめるまでの試しの人は、eSIM の人と同じに扱う（仮の決め。R-noah-free-paid-03）。
 * 試しの設定（NOAH_FIRST_EARNING）が閉じている間は、試しの人を見ない。
 */
import { authenticateEsimCloudRequest, esimCloudAccessStore } from './esim-cloud-access.ts';
import { noahFirstEarningStore } from './noah-first-earning.ts';
import { ownerScopeFor } from './owner-intent.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;

export function computePoolAccess(deps: {
  db: Database;
  config: unknown;
  trialOpen: boolean;
  /** Noah にサインインした人（eSIM の印とは別）。 */
  signedIn: (request: Request) => Promise<string | null>;
  /** 差し替えは試験だけ。 */
  esim?: {
    authenticate: (request: Request) => Promise<string>;
    active: (user: string, now: number) => Promise<boolean>;
  };
}) {
  const esim = deps.esim ?? {
    authenticate: (request: Request) => authenticateEsimCloudRequest(request, deps.db, deps.config),
    active: async (user: string, now: number) =>
      (await esimCloudAccessStore(deps.db, deps.config).listActive(user, now)).length > 0,
  };
  /** 試しの間の人か。読めない時は、違うものとして扱う。 */
  async function onTrial(user: string, now: number) {
    if (!deps.trialOpen || user.startsWith('noah-browser:')) return false;
    try {
      const row = await noahFirstEarningStore(deps.db).status(await ownerScopeFor(user), now);
      return row !== null && row.stage !== 'bank_confirmed' && row.stage !== 'cancelled';
    } catch {
      return false;
    }
  }
  return {
    async authenticate(request: Request, now = Date.now()) {
      try {
        return await esim.authenticate(request);
      } catch (error) {
        if (!deps.trialOpen || !(error instanceof Error) || error.message !== 'UNAUTHORIZED') throw error;
        const user = await deps.signedIn(request);
        if (user && (await onTrial(user, now))) return user;
        throw error;
      }
    },
    entitled: async (user: string, now: number) =>
      (await esim.active(user, now).catch(() => false)) || onTrial(user, now),
  };
}
