/** 作業票415。受信を確かめた1件から、既存の門が扱える固定の返事を作る。送信の権限は持たない。 */
import { matchNoahSnsRule, renderNoahSnsFixed, requireNoahSnsRule, type NoahSnsRule, type NoahSnsAccount,
  type NoahSnsEvent } from './noah-sns-core.ts';
import { authorizeNoahSnsSend } from './noah-sns-broker.ts';
import { instagramReplyLimits } from './noah-sns-instagram-limits.ts';
import { ownerScopeFor } from './owner-intent.ts';
import { handArgs, NOAH_VENUES, readableVenue } from './noah-hands.ts';
import { afterSendWay, afterVenueStamp, messageHold, replyOutOfScope, type AfterMessage } from './noah-hands-after.ts';

type Input = Readonly<Record<string, unknown>>;
const refuse = (): never => { throw Error('受信内容・本人の承認・返信できる範囲を確かめてください。'); };
function fields(value: unknown, keys: string[]): Input {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(value, k))) return refuse();
  return value as Input;
}

async function sns(raw: unknown, now: number) {
  const data = fields(raw, ['rule', 'account', 'event']);
  const rule = data.rule as NoahSnsRule, account = data.account as NoahSnsAccount, event = data.event as NoahSnsEvent;
  const approval = rule?.approval;
  if (!approval || !rule.ownerId || !Number.isSafeInteger(approval.approvedAt) ||
      !Number.isSafeInteger(event?.occurredAt) || event.occurredAt < approval.approvedAt || event.occurredAt > now ||
      (approval.startedAt ?? approval.approvedAt) > event.occurredAt || event.kind !== 'comment' ||
      event.isSelf !== false || event.isEcho !== false || !event.actorId || event.actorId === rule.accountId ||
      !event.eventKey || !event.text?.trim() || !Array.isArray(event.shares) || event.shares.length) return refuse();
  const spec = requireNoahSnsRule(rule.spec, instagramReplyLimits);
  if (spec.action !== 'reply' || spec.writing.mode !== 'fixed' || spec.writing.links.length ||
      spec.writing.replyTexts.length !== 1 || /[{}@<>]|https?:|www[.]/iu.test(spec.writing.replyTexts[0]) ||
      !matchNoahSnsRule(spec, event, now)) return refuse();
  const text = renderNoahSnsFixed(spec, 'reply', 0, event);
  // 受信文や相手の名前を返事や記録に移さない。Broker 自身が版・承認・有効期限・本人・文面を再検査する。
  if (text !== spec.writing.replyTexts[0] || replyOutOfScope(event.text, text)) return refuse();
  await authorizeNoahSnsSend({
    rule: { ...rule, spec }, account, event, now, adapter: instagramReplyLimits, ownerScope: await ownerScopeFor(rule.ownerId),
    outgoing: { provider: 'instagram', action: 'reply', text, accountId: rule.accountId, targetRef: event.targetRef },
  });
  return { text, route: 'sns.reply' };
}

function order(raw: unknown, blueprint: string, now: number) {
  const { source, order, message, client } = fields(raw, ['source', 'order', 'message', 'client']);
  if (typeof source !== 'string' || !Object.hasOwn(NOAH_VENUES, source) || !readableVenue(source)) return refuse();
  const venue = NOAH_VENUES[source];
  if (!blueprint.startsWith('gig:') || blueprint.split(':').length !== 3 || blueprint.split(':')[2] !== venue.account) return refuse();
  const received = fields(client, ['text', 'unanswered', 'attachments']) as AfterMessage;
  const text = 'ありがとうございます。内容を確認しました。';
  if (typeof received.text !== 'string' || messageHold(received) || replyOutOfScope(received.text, text) ||
      !handArgs('earn.reply.send', { source, order, message, text })) return refuse();
  const stamp = afterVenueStamp(venue, 'reply', new Date(now).toISOString().slice(0, 10));
  // この部品には送る口も、売り場の注意への同意もない。送り方は従来の表で確かめる。
  const way = afterSendWay({ venue, stamp, acked: false, desk: false });
  if (way.way !== 'owner' || way.why === 'rule_forbidden') return refuse();
  return { text, route: 'earn.reply.send' };
}

export async function evePrepareReply(input: Input) {
  const { blueprint, channel, now, receipt } = fields(input, ['blueprint', 'channel', 'now', 'receipt']);
  if (typeof blueprint !== 'string' || typeof now !== 'number' || !Number.isSafeInteger(now) || now <= 0) return refuse();
  const draft = channel === 'order' ? order(receipt, blueprint, now)
    : channel === 'sns' && blueprint.startsWith('tool:') ? await sns(receipt, now) : refuse();
  return { status: 'prepared', ...draft, ownerRequired: true, sent: false };
}
