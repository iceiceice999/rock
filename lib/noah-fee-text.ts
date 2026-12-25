/**
 * 画面に出す、会社の手数料の決まりの文（審議の記録 noah-fees の R-noah-fees-01・R-noah-fees-03、W-noah-fees-2 の「画面の文」）。
 * 「何を売っても 0%」と読める文にしない。0% は、自分で作った Agent が使われた時・買い切りで売れた時だけ。
 * 率の正本は lib/noah-fee-policy.ts（0%・16%）と lib/sky-marketplace-policy.ts（Tool の 10%）。
 * この文の数字が正本と合う事は、tests/noah-fee-policy.test.mjs が確かめる。訳は lib/noah-i18n-help.ts。
 */
export const NOAH_FEE_RULE_TEXT =
  '自分で作ったAgentが使われた時・買い切りで売れた時、会社の手数料は0%です（決済の会社の実費は別です）。Agentを丸ごと売る時は、代金の16%です。AgentでないToolは10%です。';

/** Stripe の道の売る人の画面に出す 1 文（W-noah-fees-2 の条件 2）。 */
export const NOAH_STRIPE_TOOL_ONLY_TEXT =
  'この決済（Stripe）で売れるのは、AgentでないToolだけです。自分で作ったAgentの買い切りは、ここでは扱いません。';
