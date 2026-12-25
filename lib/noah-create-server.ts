/**
 * 「仕事を作る」の組み立て（W-noah-job-create-4）。環境変数・D1・本人の確かめ・つないだインスタをつなぐ。
 *
 * まだ無い口は、偽物を入れない。計画と、画像と文を作る口は投げるだけにし、仕事は計画の前で待つ（canPlan: false。画面は「準備中」と出す）。
 * 仕事を進める定期の呼び出し（advanceDue・publishDue）は、まだどこからもつないでいない。つなぐ時は、notify も本物にする。
 */
import { env } from 'cloudflare:workers';
import { eveEarnFacts, type EveEarnRun } from './eve-earn-api';
import { database, requestUser } from './fund-store';
import { createNoahCreateApi, noahCreateEarnRun, noahCreateInstagramNeed, noahCreateTrust } from './noah-create-api';
import { createNoahCreateEngine, parseNoahCreateFlag } from './noah-create';
import { noahInfluencerKind } from './noah-create-influencer';
import { NOAH_CREATE_IG_PUBLISH_SCOPE, noahCreateInstagramPorts } from './noah-create-instagram';
import { NOAH_CREATE_FIRST_BLUEPRINT, noahCreateKindFor } from './noah-create-kinds';
import { NOAH_CREATE_OFFICIAL_RULES, noahCreateOfficialGate } from './noah-create-official-rules';
import { createNoahCreateReplyStore, createNoahCreateStore, type NoahCreateDb } from './noah-create-store';
import { noahProfileStore } from './noah-profile-server';
import { noahSnsCipher, noahSnsTokenAad } from './noah-sns-accounts';
import type { NoahSnsAccountWithToken } from './noah-sns-core';
import { IG_SCOPES, instagramReady } from './noah-sns-instagram';
import { createNoahSnsStore } from './noah-sns-store';
import { noahSnsOwnerTrust } from './noah-sns-server';
import { createNoahTrustStore } from './noah-trust-store';

const notReady = async (): Promise<never> => { throw new Error('noah_create_port_missing'); };

/** 本人確認は、「稼ぎたい」と同じ読み方の、登録情報の「ある・無い」（使ってよい・期限の中の書類がある）だけを見る（仮の決め）。読めない時は、足りないと見る。 */
async function hasIdentity(ownerId: string): Promise<boolean> {
  try { return eveEarnFacts((await noahProfileStore().load(ownerId)).profile, [], Date.now()).has.identity; } catch { return false; }
}

/**
 * 「稼ぎたい」（lib/eve-earn-server.ts）が読む、「作る」の仕事の記録。1 人の運転は 1 つなので、同じ記録を見せる。読むだけ。
 * 仮の決め: 種類ごとの進み具合の記録として、noah_create_runs を残す。続けて任せる仕組みが「作る」の工程を持てるようになったら、そこへ寄せる。
 */
export async function noahCreateRunForEarn(ownerId: string): Promise<EveEarnRun | null> {
  if (!parseNoahCreateFlag(env as unknown as Record<string, string | undefined>)) return null;
  try { return noahCreateEarnRun(await createNoahCreateStore(database() as unknown as NoahCreateDb).latestRun(ownerId, NOAH_CREATE_FIRST_BLUEPRINT)); }
  catch { return null; } // 記録が読めない時は、動いていると言わない。
}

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
      const instagram = noahCreateInstagramPorts({ config, fetch: (input, init) => fetch(input, init), account, ...noahSnsOwnerTrust() });
      return createNoahCreateEngine({
        open, store: createNoahCreateStore(database() as unknown as NoahCreateDb),
        kindFor: noahCreateKindFor([noahInfluencerKind({ ...instagram, plan: notReady, material: notReady })]),
        // この仕事に要る登録の項目の一覧は、まだ無い（登録の口は、登録先ごとの項目だけを持つ）。インスタは、公式の連携だけで足りる。
        registrationMissing: async () => [],
        // ログインと、紹介の申込の同意を記録する口は、まだ無い。無い間は、済んだと言わない（始めない）。
        ownerSteps: async ({ ownerId }) => ({ identity: await hasIdentity(ownerId), login: false, affiliateConsent: false }),
        official: (topic) => noahCreateOfficialGate(NOAH_CREATE_OFFICIAL_RULES.instagram, topic),
        trust: ({ ownerId, category }) => noahCreateTrust(category, {
          open: config.NOAH_TRUST === 'on', level: async () => (await createNoahTrustStore({ db: database() }).setting(ownerId, category))?.level ?? null,
        }),
        replyStore: createNoahCreateReplyStore(database() as unknown as NoahCreateDb),
        // told（出した後に知らせる口）は、知らせを保存して届ける本物ができるまでつながない。無い間、任せ方が「知らせる」の人の投稿と返事は出ない（守る側。仮の決め）。
        notify: notReady,
        // Broker と Wallet の門は、まだつないでいない。投げる間、芯は計画も投稿もしない。
        authorize: notReady,
      });
    },
    registrationPreparing: ['login', 'affiliate-consent'],
    instagramNeed: async (ownerId) => noahCreateInstagramNeed({
      canPublish: instagramReady(config).ok && (IG_SCOPES as readonly string[]).includes(NOAH_CREATE_IG_PUBLISH_SCOPE), now: Date.now(), accounts: await accounts(ownerId),
    }),
  });
}
