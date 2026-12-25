/**
 * 画面に出す、会社の手数料の決まりの文（審議の記録 noah-fees の R-noah-fees-01・R-noah-fees-03、W-noah-fees-2 の「画面の文」）。
 * 「何を売っても 0%」と読める文にしない。0% は、自分で作った Agent が使われた時・買い切りで売れた時だけ。
 * 率の正本は lib/noah-fee-policy.ts（0%・16%）と lib/sky-marketplace-policy.ts（Tool の 10%）。
 * この文の数字が正本と合う事は、tests/noah-fee-policy.test.mjs が確かめる。訳は lib/noah-i18n-help.ts。
 */
export const NOAH_FEE_RULE_TEXT =
  '自分で作ったAgentが使われた時・買い切りで売れた時、会社の手数料は0%です（決済の会社の実費は別です）。Agentを丸ごと売る時は、代金の16%です。AgentでないToolは10%です。';

/** テスト台帳の道の、売る人の画面の札。0% が、Agent の買い切りの率だと分かる文にする（「何を売っても 0%」と読ませない）。 */
export const NOAH_LEDGER_FEE_BADGE = 'Agentの買い切りの手数料 0%';

/** Stripe の道で、その Package がお金の側でどれか（lib/sky-package-kind.ts の skyPackageSaleKind）。seller は売る人の画面、buyer は売り場。 */
export const NOAH_SALE_KIND_TEXT = {
  seller: {
    tool: 'このPackageは、AgentでないToolとして扱います。手数料は10%です。',
    agent: 'このPackageは、利用者が作ったAgentです。この決済（Stripe）では販売できません。',
    unknown: 'このPackageは、AgentかToolかを決められないため、この決済（Stripe）では販売できません。Agentは、先にNoahに登録してください。',
  },
  buyer: {
    tool: 'これは、AgentでないToolです。Noahの手数料は10%で、価格に含まれます。',
    agent: 'これは、利用者が作ったAgentです。この決済（Stripe）では購入できません。',
    unknown: 'これは、AgentかToolかを決められないため、この決済（Stripe）では購入できません。',
  },
} as const;

/** Stripe の道の売る人の画面に出す 1 文（W-noah-fees-2 の条件 2）。 */
export const NOAH_STRIPE_TOOL_ONLY_TEXT =
  'この決済（Stripe）で売れるのは、AgentでないToolだけです。自分で作ったAgentの買い切りは、ここでは扱いません。';
