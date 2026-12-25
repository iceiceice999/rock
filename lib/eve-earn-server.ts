import { env } from 'cloudflare:workers';
import { createEveEarnApi } from './eve-earn-api';
import { database, requestUser } from './fund-store';
import { noahCreateRunForEarn } from './noah-create-server';
import { noahIsOperator, type NoahOperatorConfig } from './noah-operator';
import { noahProfileStore } from './noah-profile-server';
import { createNoahSnsStore } from './noah-sns-store';

/** 設定・本人の確かめ・登録情報・つながっている場所をつなぐ。運転の記録（run）は、1 人に 1 つ。今あるのは「仕事を作る」の記録だけ（NOAH_CREATE が閉じている時は null）。仕事を探す運転は、次の組 W-eve-earn-phrase-3 でつなぐ。 */
export const eveEarnRequest = (request: Request) => {
  const config = env as unknown as NoahOperatorConfig & { EVE_EARN_PHRASE?: string; EVE_EARN_BUTTON?: string };
  return createEveEarnApi({
    setting: config.EVE_EARN_PHRASE,
    buttonSetting: config.EVE_EARN_BUTTON,
    authenticate: requestUser,
    operator: (owner) => noahIsOperator(owner, config),
    profile: async (owner) => (await noahProfileStore().load(owner)).profile,
    accounts: async (owner) => {
      try { return (await createNoahSnsStore({ db: database() }).listAccounts(owner)).filter((account) => account.status === 'active').map((account) => account.provider); }
      catch { return []; } // つながりが読めない時は、つながっていない物として選ぶ。
    },
    run: noahCreateRunForEarn,
    now: Date.now,
  })(request);
};
