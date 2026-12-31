import { env, waitUntil } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config';
import { noahReviewerAccess } from './noah-reviewer';
import { createNoahAkiraCollect } from './noah-akira-collect';
import { createNoahAkiraStore } from './noah-akira-store';
import type { AkiraProvider } from './noah-akira-provider';
import { akiraStripe, readAkiraStripeConfig, verifyAkiraStripeNotice } from './noah-akira-stripe';
import type { AkiraRealm } from './noah-akira';
import { parseNoahTeikibinFlags } from './noah-teikibin';
import { parseNoahMarketRules } from './noah-market-config';
import { noahAgentFactsFromDb } from './noah-title-market-facts';
import { noahTitleDoneHook } from './noah-title-control';
import { createNoahTeikibinStore } from './noah-teikibin-store';
import { parseNoahSupportFlag } from './noah-support';
import { readPoolConfig } from './noah-compute-pool-config';
import { noahPushService } from './noah-push-server';

/** 定期便の口（task 216）。定期便の切り替えが開いている時だけ。表が無い時は、口の側が「無い」と扱う。 */
function teikibinPort(config: Record<string, string | undefined>) {
  const flags = parseNoahTeikibinFlags(config);
  if (!flags.open) return null;
  const store = createNoahTeikibinStore({ db: database(), now: Date.now });
  return { planDeductionFor: store.planDeductionFor, markPaid: store.markPaid, claimedCodes: store.claimedCodes };
}

/**
 * 決済の会社の部品。鍵が無い・realm と鍵の種類が違う時は null（鍵の値は、どこにも出さない）。本物のお金（live）では、契約した会社の実装がまだ無いので、いつも null。
 * 決済の会社を替える時は、この関数と、下の noahAkiraWebhookDependencies の secret・verify を替える（R-noah-payments-02。契約が済むまで、本物のお金は開けない。R-noah-payments-06）。
 * その前に、保存した番号（顧客・支払い方法・集金）がどの会社の物かを分ける列と、支払い方法の登録し直しが要る（まだ無い）。
 */
function akiraProviderFor(config: Record<string, string | undefined>, realm: AkiraRealm): AkiraProvider | null {
  try {
    return akiraStripe(readAkiraStripeConfig(config, realm));
  } catch {
    return null;
  }
}

/** 一般の人に見せる試算の評価額（task 274 の 1.3）が開いているか。詳細の画面が、閉じている時に入口を呼ばないために使う。表があるかは、入口が見る。 */
export function noahWorthPublicOpen(): boolean {
  const config = env as unknown as Record<string, string | undefined>;
  const flags = parseAkiraFlags(config), rules = parseAkiraRules(config.NOAH_AKIRA_RULES), market = parseNoahMarketRules(config.NOAH_MARKET_RULES);
  return flags.open && !rules.invalid && rules.titleOpen && market.worthPublic && !market.invalid;
}

/**
 * アキラ決済の入口の依存（task 211）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_AKIRA=on の時だけ。live は、さらに SKY_PAYMENTS_MODE=live と NOAH_AKIRA_LIVE=approved の時だけ（R27）。
 */
export function noahAkiraDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  const flags = parseAkiraFlags(config);
  return {
    db: database(),
    now: Date.now,
    rules: parseAkiraRules(config.NOAH_AKIRA_RULES),
    portDaySeed: config.NOAH_PORT_DAY_SEED,
    // 後払いの上限に届いた時の知らせ（今ある画面外の知らせ。同じ印は 1 回だけ）。返事を待たせない。
    onCapReached: async (owner: string, source: string) => { waitUntil(noahPushService().notifyOwner(owner, source).catch(() => false)); },
    flags,
    stripe: akiraProviderFor(config, flags.realm),
    teikibin: teikibinPort(config),
    // 売り場（task 222）。NOAH_MARKET_RULES が無い時は閉。
    market: parseNoahMarketRules(config.NOAH_MARKET_RULES),
    agentFacts: noahAgentFactsFromDb(database()),
    // 名義の売り買いの終わりに、運用の権限を買った人へ渡す（task 223 の段 2）。
    titleControl: true,
    // 応援（作業票 284）。NOAH_SUPPORT=on の時だけ開く。お礼のニューロンは、計算枠の台帳（みんなの計算の設定）が開いている時に渡す。
    support: { open: parseNoahSupportFlag(config), pool: readPoolConfig(env as unknown as Record<string, unknown>) },
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES),
  };
}

/** 通知の入口の依存（task 213）。開いていない・鍵が無い時は、署名を確かめた後に何もしない。 */
export function noahAkiraWebhookDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  const flags = parseAkiraFlags(config);
  const rules = parseAkiraRules(config.NOAH_AKIRA_RULES);
  const secret = config.NOAH_AKIRA_STRIPE_WEBHOOK_SECRET;
  return {
    secret: typeof secret === 'string' && /^whsec_[A-Za-z0-9]+$/u.test(secret) ? secret : null,
    verify: verifyAkiraStripeNotice,
    open: () => flags.open && !rules.invalid,
    collect: () => {
      if (!flags.open || rules.invalid) return null;
      const provider = akiraProviderFor(config, flags.realm);
      if (!provider) return null;
      // 通知から売り買いが終わる時も、運用の権限を渡す（入口と同じ口。task 223 の段 2）。
      const market = parseNoahMarketRules(config.NOAH_MARKET_RULES);
      const done = noahTitleDoneHook(database(), Date.now, () => rules.titleOpen && market.careOpen && !market.invalid);
      const store = createNoahAkiraStore({ db: database(), now: Date.now, rules, realm: flags.realm, portDaySeed: config.NOAH_PORT_DAY_SEED, onTitleDone: done.hook });
      done.bind(store);
      return createNoahAkiraCollect(store, provider, Date.now);
    },
  };
}
