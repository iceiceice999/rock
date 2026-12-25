/**
 * SNS の返事（コメントと DM）と、本人の任せ方（docs/services/noah-trust.md）をつなぐ。種類は、外へ出す道の一覧（lib/noah-hands.ts の NOAH_OUTBOUND_TRUST）を読む。
 * 任せ方は、本人が動かしたルールが通した返事を、聞く・知らせる・黙って進めるのどれにするかだけを決める。ルールの無い返事を通す力は無い。
 * 許可は、同じ出来事・同じ中身のルール・同じする事にだけ使える。相手の名前と文は渡さない。
 */
import { NOAH_OUTBOUND_TRUST, type NoahSnsOutboundPath } from './noah-hands.ts';
import type { NoahSnsFetch, NoahSnsSendAction, NoahSnsSendDeps } from './noah-sns-core.ts';
import type { NoahTrustPass } from './noah-trust-api.ts';

export const NOAH_SNS_TRUST_SOURCE = 'noah-sns';
const PATHS = { reply: 'sns.reply', dm: 'sns.dm' } as const satisfies Record<NoahSnsSendAction, NoahSnsOutboundPath>;
export const noahSnsOutboundPath = (action: NoahSnsSendAction): NoahSnsOutboundPath => PATHS[action];

export type SnsTrustInput = { ownerId: string; eventId: string; ruleSha256: string; actions: NoahSnsSendAction[]; label: string };
/** wait は、本人の許可を待つか、任せ方を読めない時（どちらも送らない。出来事は残り、後の合図がもう一度見る）。stop は、本人がやめた・期限が過ぎた時。 */
export type SnsTrust = (input: SnsTrustInput) => Promise<'run' | 'wait' | 'stop'>;

export function createSnsTrust(service: { pass: NoahTrustPass }): SnsTrust {
  return async ({ ownerId, eventId, ruleSha256, actions, label }) => {
    try {
      const { decision } = await service.pass(ownerId, actions.flatMap((action) => [...NOAH_OUTBOUND_TRUST[noahSnsOutboundPath(action)]]), {
        // 出来事 1 つに 1 回だけ。番号が変わらないので、使った許可で 2 回目は進まない。
        source: NOAH_SNS_TRUST_SOURCE, sourceRef: eventId, actionKey: `sns:${eventId}:${ruleSha256}:${actions.join('-')}`,
        target: label, items: ['message'],
      });
      return decision;
    } catch { return 'wait'; }
  };
}

/** つなぎ役が外へ書く時の通信。道の名前を必ず言う。本体が許した道でなければ、通信の前に止まる。 */
export function noahSnsOutbound(path: NoahSnsOutboundPath, deps: NoahSnsSendDeps): NoahSnsFetch {
  return deps.outbound ? deps.outbound(path) : deps.fetch;
}
/**
 * 本体がつなぎ役の send に渡す通信。granted の道だけが通る。道の名前を言わない通信（fetch をそのまま使う）は通らない。
 * gate は本人の任せ方。外へ書く直前に聞き、真の時だけ通信する。
 */
export function noahSnsSendDeps(fetch: NoahSnsFetch, granted: readonly NoahSnsOutboundPath[], gate: () => Promise<boolean> = async () => true): NoahSnsSendDeps {
  const refuse: NoahSnsFetch = async () => { throw new Error('outbound-path'); };
  let held = false;
  const passed: NoahSnsFetch = async (url, init) => {
    if (!await gate()) { held = true; throw new Error('trust'); }
    return fetch(url, init);
  };
  return { fetch: refuse, outbound: (path) => (granted.includes(path) ? passed : refuse), held: () => held };
}
