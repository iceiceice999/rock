/**
 * SNS の拡張の、送る直前の確かめ（Broker。task 231 の手順 1）。サーバーだけが読む（lib/decision/policy.ts を画面に持ち込まない）。
 * 承認するのはルール（本人の 12-11 の決定）。1 通の文ではない。送る道は、必ずこの関数を通す。
 * この中で snsOutputGuard をもう一度通す（外から「通った」という印を受け取らない）。
 */
import { effectRequiresUserApproval } from './decision/policy.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import {
  matchNoahSnsRule, noahSnsActionSends, noahSnsSelfEvent, renderNoahSnsFixed, ruleSnapshotSha256, snsOutputGuard, NOAH_SNS_CONFIRMATION,
  type NoahSnsAccount, type NoahSnsAdapter, type NoahSnsEvent, type NoahSnsProvider, type NoahSnsRule, type NoahSnsSendAction,
} from './noah-sns-core.ts';
import { noahSnsProviderText } from './noah-sns-x-policy.ts';

export type NoahSnsOutgoing = { provider: NoahSnsProvider; accountId: string; targetRef: string; action: NoahSnsSendAction; text: string };
export type NoahSnsBudgetDecision = { ok: true } | { ok: false; reason: string };
function refuse(status = 409): never { throw new NoahAgentError('ルールを確かめて、もう一度動かしてください。', status); }
/**
 * 送る直前の確かめ。全部が合う時だけ通る。合わなければ NoahAgentError（409。従量のつなぎ役は 422）。
 * 承認するのはルール（本人の 12-11 の決定）。1 通の文ではない。送る道は、必ずこの関数を通す。
 */
export async function authorizeNoahSnsSend(input: { rule: NoahSnsRule; account: NoahSnsAccount; ownerScope: string; now: number; event: NoahSnsEvent; outgoing: NoahSnsOutgoing; adapter: Pick<NoahSnsAdapter, 'provider' | 'capabilities'>; budget?: NoahSnsBudgetDecision }): Promise<void> {
  const { rule, account, ownerScope, now, event, outgoing, adapter } = input;
  if (!effectRequiresUserApproval('external-write')) refuse();
  const approval = rule.approval;
  if (rule.state !== 'approved' || !approval || approval.ownerScope !== ownerScope || !ownerScope
    || approval.confirmation !== NOAH_SNS_CONFIRMATION || !(approval.expiresAt > now)) refuse();
  const sha = await ruleSnapshotSha256(rule);
  if (approval.snapshotSha256 !== sha || rule.snapshotSha256 !== sha) refuse();
  if (account.status !== 'active' || account.sending !== 'on' || account.ownerId !== rule.ownerId
    || account.provider !== rule.provider || account.accountId !== rule.accountId || !rule.accountId) refuse();
  if (adapter.provider !== rule.provider) refuse();
  if (outgoing.provider !== rule.provider || outgoing.accountId !== rule.accountId || event.provider !== rule.provider || event.accountId !== rule.accountId
    || !event.targetRef || outgoing.targetRef !== event.targetRef) refuse();
  if (!matchNoahSnsRule(rule.spec, event, now)) refuse();
  if (outgoing.action !== 'reply' && outgoing.action !== 'dm') refuse();
  if (!noahSnsActionSends(rule.spec.action, outgoing.action) || !adapter.capabilities.actions.includes(outgoing.action)) refuse();
  if (event.isEcho || (noahSnsSelfEvent(event) && !(event.isSelf && account.selfTest))) refuse();
  if (adapter.capabilities.pricing !== 'free' && input.budget?.ok !== true) throw new NoahAgentError('この送信には Wallet の料金・予算の確かめが要ります。', 422);
  if (rule.spec.writing.mode === 'fixed') {
    const texts = outgoing.action === 'reply' ? rule.spec.writing.replyTexts : rule.spec.writing.dmTexts;
    if (!texts.some((_, index) => noahSnsProviderText(rule.provider, outgoing.action, renderNoahSnsFixed(rule.spec, outgoing.action, index, event)) === outgoing.text)) refuse();
  }
  if (!snsOutputGuard({ text: outgoing.text, which: outgoing.action, spec: rule.spec, event, adapter }).ok) refuse();
}

