import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahReviewerAccess } from './noah-reviewer';
import { POOL_DEFAULTS } from './noah-compute-pool-config';
import { noahComputePoolConfig, noahComputePoolHandler } from './noah-compute-pool-server';
import { readCoconalaPublicPage } from './noah-coconala-pages';
import { createWorkSharePool, type WorkShareApiDependencies } from './noah-work-share-api';

/**
 * 「仕事・配給」の入口の依存（docs/services/noah-work-share.md）。環境変数を読むのは、この file だけ。
 * - NOAH_WORK_SHARE=true で、参加者の操作（参加・答え）を開く。閉の間も、審査者（運営）は使える。
 * - NOAH_WORK_SHARE_PUBLIC_READ=true の時だけ、運営の「探す」でココナラの公開募集を読む（初期値は閉。貼り付けはいつでも使える）。
 * - NOAH_WORK_SHARE_SELLER_NAME は提案の下書きの名乗り（未設定なら「（出品者名）」のまま。送る前に本人が直す）。
 * - 端末の計算は、みんなの計算（NOAH_COMPUTE_POOL が on の時だけ受け付ける）に送る。群と 1 つの塊に要る端末の数は、あちらの設定のまま。
 * - 審査者は NOAH_REVIEWER_USER_IDS と NOAH_REVIEWER_OWNER_SCOPES から読む（ほかの運営の入口と同じ）。
 */
export async function noahWorkShareDependencies(): Promise<WorkShareApiDependencies> {
  const config = env as unknown as Record<string, string | undefined>;
  const pool = await noahComputePoolConfig();
  const seller = config.NOAH_WORK_SHARE_SELLER_NAME?.trim();
  return {
    db: database(),
    now: Date.now,
    open: config.NOAH_WORK_SHARE === 'true',
    company: { name: seller && seller.length <= 60 ? seller : '（出品者名）' },
    poolCohort: pool?.cohort ?? null,
    compute: createWorkSharePool(noahComputePoolHandler(), { replication: pool?.replication ?? POOL_DEFAULTS.replication }),
    readPage: config.NOAH_WORK_SHARE_PUBLIC_READ === 'true' ? (url) => readCoconalaPublicPage(url) : null,
    ...noahReviewerAccess(
      (request) => requestUser(request, { allowEsimCloudIdentity: false, allowDeviceSession: false }),
      config.NOAH_REVIEWER_USER_IDS,
      config.NOAH_REVIEWER_OWNER_SCOPES,
    ),
  };
}
