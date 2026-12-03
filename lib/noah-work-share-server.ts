import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahReviewerAccess } from './noah-reviewer';
import { noahSharedComputeHandler, noahSharedComputeSettings } from './noah-shared-compute-server';
import { readCoconalaPublicPage } from './noah-coconala-pages';
import { createWorkShareCompute, type WorkShareApiDependencies } from './noah-work-share-api';

/**
 * 「仕事・配給」の入口の依存（docs/services/noah-work-share.md）。環境変数を読むのは、この file だけ。
 * - NOAH_WORK_SHARE=true で、参加者の操作（参加・答え）を開く。閉の間も、審査者（運営）は使える。
 * - NOAH_WORK_SHARE_PUBLIC_READ=true の時だけ、運営の「探す」でココナラの公開募集を読む（初期値は閉。貼り付けはいつでも使える）。
 * - NOAH_WORK_SHARE_SELLER_NAME は提案の下書きの名乗り（未設定なら「（出品者名）」のまま。送る前に本人が直す）。
 * - 審査者は NOAH_REVIEWER_USER_IDS と NOAH_REVIEWER_OWNER_SCOPES から読む（ほかの運営の入口と同じ）。
 */
export async function noahWorkShareDependencies(): Promise<WorkShareApiDependencies> {
  const config = env as unknown as Record<string, string | undefined>;
  const compute = await noahSharedComputeSettings();
  const handler = await noahSharedComputeHandler();
  const seller = config.NOAH_WORK_SHARE_SELLER_NAME?.trim();
  return {
    db: database(),
    now: Date.now,
    open: config.NOAH_WORK_SHARE === 'true',
    company: { name: seller && seller.length <= 60 ? seller : '（出品者名）' },
    // 依頼する人の環境: 試行の 2 人に入っていれば試行、そうでなければ月額（Eve の工程を受ける設定の時だけ）。参加型の計算の入口と同じ決まり。
    environment: (ownerScope, now) => {
      const pilot = compute.pilot;
      if (pilot && now < pilot.expiresAt && pilot.owners.includes(ownerScope)) return { mode: 'pilot', accountId: pilot.id };
      return compute.scope && compute.paidEve ? { mode: compute.scope.mode, accountId: compute.scope.accountId } : null;
    },
    compute: createWorkShareCompute(handler),
    readPage: config.NOAH_WORK_SHARE_PUBLIC_READ === 'true' ? (url) => readCoconalaPublicPage(url) : null,
    ...noahReviewerAccess(
      (request) => requestUser(request, { allowEsimCloudIdentity: false, allowDeviceSession: false }),
      config.NOAH_REVIEWER_USER_IDS,
      config.NOAH_REVIEWER_OWNER_SCOPES,
    ),
  };
}
