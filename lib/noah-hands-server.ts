/**
 * 手の組み立て（作業票 293）。環境変数・D1・登録の入口・公開の募集の読み取りをつなぐ。環境変数を読むのは、この file だけ。
 * 開いているのは NOAH_HANDS === 'on' の時だけ。閉じている時は、入口は GET { open: false }・POST 404、続けて任せる本体には何も渡さない
 * （本体の動きと v1 の文は、今と 1 バイトも変わらない）。
 * - earn.sources.read は NOAH_WORK_SHARE_PUBLIC_READ === 'true' の時だけつながる（今ある「探す」と同じ読み方）。
 * - registration.start は、今ある登録の入口（createNoahRegistrationApi）を、サーバーの中から本人として呼ぶ。中身は変えない。
 *   値は、今ある registrationProfileResolver が送る直前に入れる。登録の受付の鍵（X-Noah-Registration-Key）は、本人ごとに HMAC で決める。
 * - earn.proposal.send は、NOAH_DOVE === 'on' で NOAH_HANDS_KEY（16 進 64 文字）が正しい時だけつながる（作業票 350）。
 *   つながっても、サーバーは売り場へ送らない。本人のパソコンに渡す箱へ入れるだけ。
 */
import { env, waitUntil } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { createNoahHandsApi } from './noah-hands-api';
import { createPaymentReadbackExecutor, createRegistrationExecutor, createSourcesReadExecutor, firstEarningStatus, readVenuePublicPage, registrationDestinationLevel, registrationHandoff, registrationOwnerSetting, type RegistrationStartCall } from './noah-hands-executors';
import { canonicalJson, sha256Hex } from './noah-connect-requirements';
import { noahRewardOrder } from './noah-reward-lens-server';
import { createNoahHandsRunner, handNeedsUserKey, type StandingHands } from './noah-hands-runner';
import { createNoahHandsStore } from './noah-hands-store';
import { personalAgents } from './noah-personal-agents';
import { noahProfileStore } from './noah-profile-server';
import { createNoahRegistrationApi, parseRegistrationProviders, registrationFingerprint, type ConfiguredRegistration } from './noah-registration';
import { registrationProfileResolver } from './noah-registration-profile';
import { noahRegistrationRuntime } from './noah-registration-runtime-server';
import { noahReviewerAccess } from './noah-reviewer';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent';
import { noahFirstEarningStore } from './noah-first-earning';
import { NOAH_HAND_DISPATCH_CIPHER_INFO, createNoahHandDispatchStore, createProposalDispatchExecutor, type HandDispatchRef } from './noah-hands-dispatch';
import { noahHandRule } from './noah-hands-rule';
import { noahSnsCipher } from './noah-sns-accounts';
import { createHandTrust } from './noah-hands-trust';
import { noahTrustService } from './noah-trust-server';
import { NOAH_HAND_SOURCES, type HandLevel, type HandName } from './noah-hands';

const ORIGIN = 'https://avoado.si';
type Config = Record<string, string | undefined>;
const config = () => env as unknown as Config;
export const noahHandsOpen = () => config().NOAH_HANDS === 'on';
const day = () => new Date().toISOString().slice(0, 10);
/** 相手の決まり。登録先の段（known）を渡すと、本人確認の書類が要る登録は、いつも本人に渡る。 */
const ruleFor = (known: readonly { id: string; level: HandLevel }[]) => (hand: HandName, destination: string) => noahHandRule(hand, destination, day(), known.find((d) => d.id === destination)?.level);
/** Dove（応募を本人のパソコンへ渡す）の部品。どれかが欠けたら null。 */
export function noahDoveParts(db: D1Database) {
  if (!noahHandsOpen() || config().NOAH_DOVE !== 'on') return null;
  const cipher = noahSnsCipher(config().NOAH_HANDS_KEY, NOAH_HAND_DISPATCH_CIPHER_INFO);
  return cipher ? { cipher, store: createNoahHandDispatchStore({ db }) } : null;
}
/** Eve が、応募の手を持つ設計を出してよいか。 */
export function noahDoveOpen() {
  try { return config().NOAH_STANDING === 'on' && noahDoveParts(database()) !== null; } catch { return false; }
}

function registrationProviders(): { providers: ConfiguredRegistration[]; runtime: ReturnType<typeof noahRegistrationRuntime> } {
  const runtime = noahRegistrationRuntime();
  const providers = [...parseRegistrationProviders(config().NOAH_REGISTRATION_PROVIDERS).filter((p) => p.execution !== 'browser' && !runtime.providers.some((v) => v.id === p.id)), ...runtime.providers];
  return { providers, runtime };
}
function destinations(providers: ConfiguredRegistration[]): { id: string; level: HandLevel }[] {
  return providers.flatMap((p) => { const level = registrationDestinationLevel(p); return level === null ? [] : [{ id: p.id, level }]; });
}

/**
 * 手が頼んだ登録の受付の鍵（X-Noah-Registration-Key）。仕事 1 つごとに、本人と仕事の ID から HMAC で決める。
 * 本人は、手の記録の 1 行から、その仕事だけを開ける（ほかの仕事は、別の鍵なので開けない）。
 */
async function registrationJobKey(token: string, owner: string, jobId: string) {
  return (await registrationFingerprint(token, { purpose: 'noah-hands-registration', owner, job: jobId })).slice(0, 64);
}
/** 今ある登録の入口を、本人として呼ぶ（値は渡さない。項目の名前と版だけ）。本人の「毎回確かめる」は越えない（confirmed: false）。 */
function registrationStart(providers: ConfiguredRegistration[], runtime: ReturnType<typeof noahRegistrationRuntime>): RegistrationStartCall | null {
  const token = config().NOAH_REGISTRATION_AGENT_TOKEN;
  if (typeof token !== 'string' || token.length < 32) return null;
  return async (owner, body, agentId) => {
    const id = String(body.id), key = await registrationJobKey(token, owner, id);
    // 受付の返事は、登録の実行を待たずに返る（いつも running）。実行が終わった所で状況を読み、本人の確かめ待ちなら、すぐ 1 回知らせる。
    const noticeNeedsUser = async () => {
      const reply = await api(new Request(`${ORIGIN}/api/noah/registration?job=${id}`, { headers: { 'X-Noah-Registration-Key': key } }));
      const { job } = await reply.json() as { job?: { state?: string } };
      if (job?.state !== 'needs_user') return;
      // 続けて任せるの組み立ては、この file を読む。輪にならないよう、使う時に読む。
      const { noahStandingService } = await import('./noah-standing-server');
      await noahStandingService().handNotice(owner, agentId, 'hands:needs-user', handNeedsUserKey(id));
    };
    const api: (request: Request) => Promise<Response> = createNoahRegistrationApi({
      db: database(), providers, executor: runtime.executor, accountStates: runtime.accountStates, token, waitUntil: (run) => waitUntil(run.then(noticeNeedsUser).catch(() => undefined)),
      resolveProfile: registrationProfileResolver(noahProfileStore(), async () => owner, false),
    });
    const response = await api(new Request(`${ORIGIN}/api/noah/registration`, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Noah-Registration-Key': key, [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) },
      body: JSON.stringify(body),
    }));
    return { status: response.status, body: await response.json().catch(() => null) };
  };
}

/** 続けて任せる本体に渡す手（閉じている時は undefined）。 */
export function noahHandsRunner(db: D1Database): StandingHands | undefined {
  if (!noahHandsOpen()) return undefined;
  const { providers, runtime } = registrationProviders();
  const known = destinations(providers);
  const profiles = noahProfileStore();
  const dove = noahDoveParts(db);
  const read = config().NOAH_WORK_SHARE_PUBLIC_READ === 'true' ? readVenuePublicPage : null;
  // 任せ方は、NOAH_TRUST が開いている時だけ読む（閉じている時の答えは「たずねる」なので、使うと委任状の動きが止まる）。
  const trust = noahTrustService();
  return createNoahHandsRunner({
    open: true, store: createNoahHandsStore({ db }), now: Date.now,
    // 登録の手は Dove と別なので、決まりはいつも渡す（応募の手は、Dove が閉じている間は unbound で止まる）。
    rule: ruleFor(known),
    rewardOrder: (owner) => noahRewardOrder(owner, db),
    ...(trust.open ? { trust: createHandTrust(trust) } : {}),
    executors: {
      ...(dove ? { 'earn.proposal.send': createProposalDispatchExecutor(dove) } : {}),
      'earn.sources.read': createSourcesReadExecutor({ readPage: read }),
      // 照合の記録（今ある「最初の入金」）が開いている時だけつながる。
      'earn.payment.readback': createPaymentReadbackExecutor({ status: firstEarningStatus(config().NOAH_FIRST_EARNING, () => noahFirstEarningStore(db)) }),
      'registration.start': createRegistrationExecutor({
        providers, start: registrationStart(providers, runtime),
        profile: async (owner) => {
          const { profile } = await profiles.load(owner);
          return { revision: profile.revision, documentIds: [...profile.documents].sort((a, b) => b.uploadedAt - a.uploadedAt).map((d) => d.id) };
        },
      }),
    },
    destination: (hand, id) => {
      if (hand === 'registration.start') { const d = known.find((k) => k.id === id); return d ? { level: d.level } : null; }
      return Object.hasOwn(NOAH_HAND_SOURCES, id) ? { level: 'none' } : null;
    },
    knownDestinations: () => known.map((d) => d.id),
    ownerSetting: async (owner, hand, id) => {
      const provider = providers.find((p) => p.id === id);
      if (hand !== 'registration.start' || !provider) return 'none';
      const { profile } = await profiles.load(owner);
      return registrationOwnerSetting(profile, `registration:${provider.id}`, await sha256Hex(canonicalJson(provider)));
    },
  });
}

/** 入口（/api/noah/hands）。 */
export function noahHandsService() {
  const c = config();
  const closed = createNoahHandsApi({
    open: false, authenticate: requestUser, store: createNoahHandsStore({ db: null }), agents: { get: async () => null }, destinations: () => [], isOperator: async () => false,
  });
  if (!noahHandsOpen()) return closed;
  try {
    const db = database();
    const { providers } = registrationProviders();
    const dove = noahDoveParts(db);
    return createNoahHandsApi({
      open: true, authenticate: requestUser, store: createNoahHandsStore({ db }), ...(dove ? {
        rule: ruleFor(destinations(providers)), dispatch: dove.store, dispatchCipher: dove.cipher,
        // 続けて任せるの組み立ては、この file を読む。輪にならないよう、使う時に読む。
        settled: async (ref: HandDispatchRef, state: 'sent' | 'failed') => {
          const { settleOwnerProposal } = await import('./noah-hands-device-server');
          await settleOwnerProposal(ref, state);
        },
      } : {}),
      agents: {
        async get(owner, id) {
          const record = await personalAgents(db).get(owner, id);
          return record ? { plan: record.noahAutomation.value as unknown as Record<string, unknown> } : null;
        },
      },
      destinations: () => destinations(providers),
      handoff: (id) => { const provider = providers.find((p) => p.id === id); return provider ? registrationHandoff(provider) : null; },
      registrationKey: (() => {
        const token = c.NOAH_REGISTRATION_AGENT_TOKEN;
        return typeof token === 'string' && token.length >= 32 ? (owner: string, jobId: string) => registrationJobKey(token, owner, jobId) : undefined;
      })(),
      isOperator: async (owner) => {
        const access = noahReviewerAccess(async () => owner, c.NOAH_REVIEWER_USER_IDS, c.NOAH_REVIEWER_OWNER_SCOPES);
        await access.authenticate(new Request(`${ORIGIN}/`));
        return access.reviewers.includes(owner);
      },
    });
  } catch {
    return closed;
  }
}
