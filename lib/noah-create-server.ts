/**
 * 「仕事を作る」の組み立て（W-noah-job-create-4）。環境変数・D1・本人の確かめ・つないだインスタをつなぐ。
 *
 * まだ無い口は、偽物を入れない。計画と、画像と文を作る口は投げるだけにし、仕事は計画の前で待つ（canPlan: false。画面は「準備中」と出す）。
 * 仕事を進める定期の呼び出し（advanceDue・publishDue）は、まだどこからもつないでいない。つなぐ時は、notify も本物にする。
 */
import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { createNoahCreateApi, noahCreateInstagramNeed } from './noah-create-api';
import { createNoahCreateEngine, parseNoahCreateFlag } from './noah-create';
import { noahInfluencerKind } from './noah-create-influencer';
import { NOAH_CREATE_IG_PUBLISH_SCOPE, noahCreateInstagramPorts } from './noah-create-instagram';
import { NOAH_CREATE_FIRST_BLUEPRINT, noahCreateKindFor } from './noah-create-kinds';
import { createNoahCreateStore, type NoahCreateDb } from './noah-create-store';
import { noahSnsCipher, noahSnsTokenAad } from './noah-sns-accounts';
import type { NoahSnsAccountWithToken } from './noah-sns-core';
import { IG_SCOPES, instagramReady } from './noah-sns-instagram';
import { createNoahSnsStore } from './noah-sns-store';

const notReady = async (): Promise<never> => { throw new Error('noah_create_port_missing'); };

export function noahCreateApi() {
  const config = env as unknown as Record<string, string | undefined>;
  const open = parseNoahCreateFlag(config);
  const accounts = async (ownerId: string) => (await createNoahSnsStore({ db: database() }).listAccounts(ownerId)).filter((account) => account.provider === 'instagram');
  /** 出せるアカウントを先に選ぶ。無ければ、1 つ目（切れている理由を芯に伝えるため）。 */
  async function account(ownerId: string): Promise<NoahSnsAccountWithToken | null> {
    const rows = await accounts(ownerId);
    const row = rows.find((item) => item.status === 'active' && item.sending === 'on' && item.scopes.includes(NOAH_CREATE_IG_PUBLISH_SCOPE)) ?? rows[0];
    const cipher = noahSnsCipher(config.NOAH_SNS_TOKEN_KEY);
    if (!row?.tokenCipher || !cipher) return null;
    const { tokenCipher, ...rest } = row;
    return { ...rest, token: await cipher.open(ownerId, noahSnsTokenAad('instagram', row.accountId), tokenCipher) };
  }
  return createNoahCreateApi({
    open, authenticate: requestUser, blueprintId: NOAH_CREATE_FIRST_BLUEPRINT, canPlan: false,
    engine() {
      const instagram = noahCreateInstagramPorts({ config, fetch: (input, init) => fetch(input, init), account });
      return createNoahCreateEngine({
        open, store: createNoahCreateStore(database() as unknown as NoahCreateDb),
        kindFor: noahCreateKindFor([noahInfluencerKind({ ...instagram, plan: notReady, material: notReady })]),
        // この仕事に要る登録の項目の一覧は、まだ無い（登録の口は、登録先ごとの項目だけを持つ）。インスタは、公式の連携だけで足りる。
        registrationMissing: async () => [],
        notify: notReady,
        // Broker と Wallet の門は、まだつないでいない。投げる間、芯は計画も投稿もしない。
        authorize: notReady,
      });
    },
    instagramNeed: async (ownerId) => noahCreateInstagramNeed({
      canPublish: instagramReady(config).ok && (IG_SCOPES as readonly string[]).includes(NOAH_CREATE_IG_PUBLISH_SCOPE), now: Date.now(), accounts: await accounts(ownerId),
    }),
  });
}
