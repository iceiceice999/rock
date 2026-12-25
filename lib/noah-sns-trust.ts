/**
 * SNS へ外に出る物（返事・DM・予約投稿）の、ただ 1 つの門（docs/services/noah-trust.md）。種類は、外へ出す道の一覧（lib/noah-hands.ts の NOAH_OUTBOUND_TRUST）を読む。
 * 任せ方は、本人が動かしたルール・本人が「予約する」を押した投稿を、聞く・知らせる・黙って進めるのどれにするかだけを決める。承認の無い物を通す力は無い。
 * 許可は、同じ出来事（投稿）・同じ中身・同じする事にだけ使える。相手の名前と文は渡さない。
 */
import { NOAH_OUTBOUND_TRUST, type NoahSnsOutboundPath } from './noah-hands.ts';
import type { NoahSnsFetch, NoahSnsSendAction, NoahSnsSendDeps } from './noah-sns-core.ts';
import type { NoahTrustPass } from './noah-trust-api.ts';

export const NOAH_SNS_TRUST_SOURCE = 'noah-sns';
export type SnsTrustAction = NoahSnsSendAction | 'post';
const PATHS = { reply: 'sns.reply', dm: 'sns.dm', post: 'sns.post' } as const satisfies Record<SnsTrustAction, NoahSnsOutboundPath>;
export const noahSnsOutboundPath = (action: SnsTrustAction): NoahSnsOutboundPath => PATHS[action];

/**
 * eventId は、出来事か予約投稿の番号。version は、本人が承認した中身の印（ルールの指紋。投稿は、指紋と承認した時刻）。
 * resumed は、前に門を通った後、相手の会社がはっきり断って（上限）まだ送れていない続きの時だけ真にする（使った許可を、同じ 1 通の続きにだけ使う）。
 */
export type SnsTrustInput = { ownerId: string; eventId: string; version: string; actions: SnsTrustAction[]; label: string; resumed?: boolean };
/** wait は、本人の許可を待つ時。unread は、任せ方を読めない時（どちらも送らない。出来事は残り、後の合図がもう一度見る）。stop は、本人がやめた・期限が過ぎた時。 */
export type SnsTrustVerdict = 'run' | 'wait' | 'unread' | 'stop';
export type SnsTrust = (input: SnsTrustInput) => Promise<SnsTrustVerdict>;

export function createSnsTrust(service: { pass: NoahTrustPass }): SnsTrust {
  return async ({ ownerId, eventId, version, actions, label, resumed }) => {
    try {
      const { decision } = await service.pass(ownerId, actions.flatMap((action) => [...NOAH_OUTBOUND_TRUST[noahSnsOutboundPath(action)]]), {
        // 出来事 1 つに 1 回だけ。番号が変わらないので、使った許可で 2 回目は進まない。
        source: NOAH_SNS_TRUST_SOURCE, sourceRef: eventId, actionKey: `sns:${eventId}:${version}:${actions.join('-')}`,
        target: label, items: ['message'], ...(resumed ? { resumed } : {}),
      });
      return decision;
    } catch { return 'unread'; }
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
/**
 * 送る 1 回（返事と DM の両方を返す時も、合わせて 1 回）の門。本体と予約投稿は、これが作る通信だけを、つなぎ役に渡す。
 * 任せ方は、最初に外へ書く直前に 1 回だけ読み、答えを使い回す。trust が無い（NOAH_TRUST が閉じている）時は、道の名前だけを見る。
 * stopped が null でない時は、まだ何も外へ出ていない（つなぎ役の答えは見ない）。passed は、門が開いて、外へ書いたか。
 */
export function noahSnsGate(fetch: NoahSnsFetch, trust: SnsTrust | undefined, asked: SnsTrustInput, whichs: readonly SnsTrustAction[] = asked.actions) {
  let verdict: SnsTrustVerdict | null = null;
  return {
    deps: noahSnsSendDeps(fetch, whichs.map(noahSnsOutboundPath), async () => {
      verdict ??= trust ? await trust(asked) : 'run';
      return verdict === 'run';
    }),
    stopped: (): Exclude<SnsTrustVerdict, 'run'> | null => (verdict === 'run' ? null : verdict),
    passed: () => verdict === 'run',
  };
}
/** 読むだけの口（出たかの確かめ）に渡す通信。書き込み（GET のほか）は、通信の前に止まる。 */
export const noahSnsReadOnly = (fetch: NoahSnsFetch): NoahSnsFetch => async (url, init) => {
  if ((init?.method ?? 'GET').toUpperCase() !== 'GET') throw new Error('outbound-path');
  return fetch(url, init);
};
