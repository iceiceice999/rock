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
import { createRegistrationExecutor, createSourcesReadExecutor, readVenuePublicPage, registrationDestinationLevel, registrationHandoff, registrationOwnerSetting, registrationRuleLevel, registrationSealChoice, registrationSealSetting, type RegistrationStartCall } from './noah-hands-executors';
import { canonicalJson, sha256Hex } from './noah-connect-requirements';
import { noahRewardOrder } from './noah-reward-lens-server';
import { createNoahHandsRunner, type NoahHandsRunnerDeps, type StandingHands } from './noah-hands-runner';
import { esimCloudAccessStore } from './esim-cloud-access';
import { noahFirstEarningStore } from './noah-first-earning';
import { handNeedsRegistration, handRegistration, handSeat, withHandSeat, type HandRegistration } from './noah-hands-registration';
import { createNoahHandsStore } from './noah-hands-store';
import { personalAgents } from './noah-personal-agents';
import { noahProfileStore } from './noah-profile-server';
import { createNoahRegistrationApi, parseRegistrationProviders, registrationFingerprint, type ConfiguredRegistration } from './noah-registration';
import type { RegistrationAfterParts } from './noah-registration-after';
import { registrationProfileResolver, sealDeliverable } from './noah-registration-profile';
import { noahRegistrationRuntime } from './noah-registration-runtime-server';
import { noahRegistrationIdentityTrust } from './noah-registration-server';
import { noahIdentitySealEnabled, noahIdentitySealStore } from './noah-identity-seal-server';
import { noahReviewerAccess } from './noah-reviewer';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent';
import { NOAH_HAND_DISPATCH_CIPHER_INFO, createNoahHandDispatchStore, createProposalDispatchExecutor, type HandDispatchRef } from './noah-hands-dispatch';
import { noahHandRule } from './noah-hands-rule';
import { noahSnsCipher } from './noah-sns-accounts';
import { NOAH_HAND_SOURCES, type HandLevel, type HandName } from './noah-hands';

const ORIGIN = 'https://avoado.si';
type Config = Record<string, string | undefined>;
const config = () => env as unknown as Config;
export const noahHandsOpen = () => config().NOAH_HANDS === 'on';
const day = () => new Date().toISOString().slice(0, 10);
/** 相手の決まり。登録先の項目から段を出すので、本人確認の書類が要る登録は、いつも本人に渡る。 */
const ruleFor = (providers: readonly ConfiguredRegistration[]) => (hand: HandName, destination: string) => { const provider = providers.find((p) => p.id === destination); return noahHandRule(hand, destination, day(), provider && registrationRuleLevel(provider)); };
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

function registrationProviders(): ConfiguredRegistration[] {
  const runtime = noahRegistrationRuntime();
  return [...parseRegistrationProviders(config().NOAH_REGISTRATION_PROVIDERS).filter((p) => p.execution !== 'browser' && !runtime.providers.some((v) => v.id === p.id)), ...runtime.providers];
}
/** 預けた封から番号を渡せる登録先か（NOAH_IDENTITY_SEAL が閉じている間は、どこも渡せない）。 */
const sealable = (provider: ConfiguredRegistration) => noahIdentitySealEnabled() && sealDeliverable(provider, Date.now());
function destinations(providers: ConfiguredRegistration[]): { id: string; level: HandLevel }[] {
  return providers.flatMap((p) => { const level = registrationDestinationLevel(p, sealable(p)); return level === null ? [] : [{ id: p.id, level }]; });
}

/**
 * 手が頼んだ登録の受付の鍵（X-Noah-Registration-Key）。仕事 1 つごとに、本人と仕事の ID から HMAC で決める。
 * 本人は、手の記録の 1 行から、その仕事だけを開ける（ほかの仕事は、別の鍵なので開けない）。
 */
async function registrationJobKey(token: string, owner: string, jobId: string) {
  return (await registrationFingerprint(token, { purpose: 'noah-hands-registration', owner, job: jobId })).slice(0, 64);
}
/** 登録の受付の鍵の元（32 文字以上）。無い時は null で、手は登録を頼まず、尋ねもしない。 */
function registrationToken(): string | null {
  const token = config().NOAH_REGISTRATION_AGENT_TOKEN;
  return typeof token === 'string' && token.length >= 32 ? token : null;
}
/** 今ある登録の入口を、本人として開く。本人の「毎回確かめる」は越えない（confirmed: false）。 */
function registrationApi(providers: ConfiguredRegistration[], token: string, owner: string) {
  // 手の要求は、画面から来た物ではない。登録を実行する役にも、本人が誰かを渡す（渡さないと、サインインが無いと読まれて止まる）。
  const runtime = noahRegistrationRuntime(async () => owner);
  return createNoahRegistrationApi({
    db: database(), providers, executor: runtime.executor, accountStates: runtime.accountStates, token, waitUntil,
    resolveProfile: registrationProfileResolver(noahProfileStore(), async () => owner, false, noahIdentitySealEnabled() ? noahIdentitySealStore() : undefined, Date.now, noahRegistrationIdentityTrust()),
  });
}
/** 登録を頼む（値は渡さない。項目の名前と版だけ）。 */
function registrationStart(providers: ConfiguredRegistration[]): RegistrationStartCall | null {
  const token = registrationToken();
  if (!token) return null;
  return async (owner, body) => {
    const api = registrationApi(providers, token, owner);
    const key = await registrationJobKey(token, owner, String(body.id));
    const response = await api(new Request(`${ORIGIN}/api/noah/registration`, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Noah-Registration-Key': key, [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) },
      body: JSON.stringify(body),
    }));
    return { status: response.status, body: await response.json().catch(() => null) };
  };
}

/**
 * 登録エージェントが付いているか（読むだけ）。eSIM の人かは lib/noah-ark-server.ts と同じ listActive、試しの人かは初回の売上の状態で見る。
 * 初回の売上（NOAH_FIRST_EARNING）が閉じている間は、試しの人はいない。
 */
const registrationSeat = (owner: string) => handSeat(
  async () => (await esimCloudAccessStore(database(), env).listActive(owner)).length > 0,
  async () => (config().NOAH_FIRST_EARNING === 'true' ? noahFirstEarningStore(database()).status(await ownerScopeFor(owner), Date.now()) : null),
);
/** 登録エージェントが付いていて、その手に要る項目がそろっているか（門・手の記録の画面・端末へ渡す直前が、同じ物を見る）。 */
export const registrationNeeds = (providers: ConfiguredRegistration[]) => async (owner: string, hand: HandName, id: string): Promise<HandRegistration> => {
  if (!handNeedsRegistration(hand)) return { attached: true, missing: [] };
  const [{ profile }, seat] = await Promise.all([noahProfileStore().load(owner), registrationSeat(owner)]);
  return withHandSeat(handRegistration(profile, hand, providers.find((p) => p.id === id)?.fields), seat);
};

/** 手を動かす部品（閉じている時は undefined）。続けて任せる本体と、登録の後の見回りが、同じ物を使う。 */
function handsRunnerDeps(db: D1Database): NoahHandsRunnerDeps | undefined {
  if (!noahHandsOpen()) return undefined;
  const providers = registrationProviders();
  const known = destinations(providers);
  const profiles = noahProfileStore();
  const dove = noahDoveParts(db);
  const read = config().NOAH_WORK_SHARE_PUBLIC_READ === 'true' ? readVenuePublicPage : null;
  return {
    open: true, store: createNoahHandsStore({ db }), now: Date.now,
    // 登録の手は Dove と別なので、決まりはいつも渡す（応募の手は、Dove が閉じている間は unbound で止まる）。
    rule: ruleFor(providers),
    rewardOrder: (owner) => noahRewardOrder(owner, db),
    executors: {
      ...(dove ? { 'earn.proposal.send': createProposalDispatchExecutor(dove) } : {}),
      'earn.sources.read': createSourcesReadExecutor({ readPage: read }),
      'registration.start': createRegistrationExecutor({
        providers, start: registrationStart(providers), sealable,
        seal: async (owner, today) => registrationSealChoice(await noahIdentitySealStore().list(owner), today),
        profile: async (owner) => ({ revision: (await profiles.load(owner)).profile.revision }),
      }),
    },
    destination: (hand, id) => {
      if (hand === 'registration.start') { const d = known.find((k) => k.id === id); return d ? { level: d.level } : null; }
      return Object.hasOwn(NOAH_HAND_SOURCES, id) ? { level: 'none' } : null;
    },
    knownDestinations: () => known.map((d) => d.id),
    registration: registrationNeeds(providers),
    ownerSetting: async (owner, hand, id) => {
      const provider = providers.find((p) => p.id === id);
      if (hand !== 'registration.start' || !provider) return 'none';
      const { profile } = await profiles.load(owner);
      const setting = registrationOwnerSetting(profile, `registration:${provider.id}`, await sha256Hex(canonicalJson(provider)));
      return sealable(provider) ? registrationSealSetting(setting, true, await noahRegistrationIdentityTrust().level(owner)) : setting;
    },
  };
}
/** 続けて任せる本体に渡す手（閉じている時は undefined）。 */
export function noahHandsRunner(db: D1Database): StandingHands | undefined {
  const deps = handsRunnerDeps(db);
  return deps ? createNoahHandsRunner(deps) : undefined;
}
/** 登録の後の見回り（lib/noah-registration-after.ts）に渡す部品。手が閉じている時と、受付の鍵の元が無い時は null（尋ねない・頼み直さない）。 */
export function noahRegistrationAfterParts(db: D1Database): RegistrationAfterParts | null {
  const runner = handsRunnerDeps(db), token = registrationToken();
  if (!runner || !token) return null;
  const providers = registrationProviders();
  return {
    runner,
    // 状態を尋ねる GET を 1 回だけ。登録は送らない。結果は、登録の入口が仕事の記録に書き、見回りがそこから読む。
    check: async (owner, id) => {
      const url = new URL(`${ORIGIN}/api/noah/registration`);
      url.searchParams.set('job', id);
      const response = await registrationApi(providers, token, owner)(new Request(url, { headers: { 'X-Noah-Registration-Key': await registrationJobKey(token, owner, id) } }));
      await response.body?.cancel();
    },
  };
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
    const providers = registrationProviders();
    const dove = noahDoveParts(db);
    return createNoahHandsApi({
      open: true, authenticate: requestUser, store: createNoahHandsStore({ db }), ...(dove ? {
        rule: ruleFor(providers), dispatch: dove.store, dispatchCipher: dove.cipher,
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
      registration: registrationNeeds(providers),
      handoff: (id) => { const provider = providers.find((p) => p.id === id); return provider ? registrationHandoff(provider) : null; },
      registrationKey: (() => {
        const token = registrationToken();
        return token ? (owner: string, jobId: string) => registrationJobKey(token, owner, jobId) : undefined;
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
