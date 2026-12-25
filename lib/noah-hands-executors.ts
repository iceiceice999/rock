/**
 * 手の実行する役のうち、読む手と登録の手（作業票 293 の 3.6）。どれも、外との通信は外から渡す関数でだけ行う（試験では偽物を渡す）。
 * - earn.sources.read: 今ある公開の募集の読み取り（lib/noah-coconala-pages.ts）と、今ある triageGig（lib/sky-gig-desk.ts）。
 *   出来事に入れるのは、1 件ごとの「ID・題・予算・期限・出してよいか・理由」だけ。依頼者の名前と本文は入れない。
 * - registration.start: 今ある登録の入口（lib/noah-registration.ts の createNoahRegistrationApi）を呼ぶだけ。
 *   渡すのは、登録先の ID と項目の名前だけ。値は、今ある registrationProfileResolver が送る直前に入れる。
 * - earn.proposal.send は、この file には無い。NOAH_DOVE が開いている時だけ、lib/noah-hands-dispatch.ts の createProposalDispatchExecutor がつながる
 *   （組み立ては lib/noah-hands-server.ts。閉じている時は unbound）。サーバーは売り場へ送らず、箱へ入れるだけ。
 */
import type { HandOwnerSetting } from './noah-hand-gate.ts';
import type { HandExecutor } from './noah-hands-runner.ts';
import type { NoahProfile } from './noah-profile-contract.ts';
import { HAND_DESTINATION, NOAH_HANDS_LIMITS, maxLevel, readableVenue, registrationFieldLevel, type HandLevel, type RegistrationStartArgs, type SourcesReadArgs } from './noah-hands.ts';
import { COCONALA_BOARD_URL, postingFromCoconalaPage, readCoconalaBoard, readCoconalaPublicPage, readCoconalaRequest } from './noah-coconala-pages.ts';
import { CROWDWORKS_BOARD_URL, postingFromCrowdworksPage, readCrowdworksBoard, readCrowdworksPublicPage } from './noah-crowdworks-pages.ts';
import { pickPostingsToRead } from './noah-work-share.ts';
import type { ConfiguredRegistration } from './noah-registration.ts';
import type { NoahTrustLevel } from './noah-trust.ts';
import { COCONALA_DESK_POLICY, triageGig, type GigPosting } from './sky-gig-desk.ts';
import { SKY_GIG_CAPABILITIES, SKY_GIG_OFFERS } from './sky-gig-offers.ts';

const head = (text: string, n: number) => Array.from(text).slice(0, Math.max(0, n)).join('');

type VenueCard = { requestId: string; title: string; category: string; open: boolean; read: () => Promise<GigPosting> };
type ReadPage = (url: string) => Promise<string>;
/** 売り場ごとの読み方（一覧 → 1 件）。鍵は、売り場の表（NOAH_VENUES）で readReady が true の売り場と同じ。読んだ物は、必ず triageGig（中で screenPosting）を通してから選ぶ。 */
const VENUES: Readonly<Record<string, { prefix: string; cards: (readPage: ReadPage) => Promise<VenueCard[]> }>> = {
  'coconala-requests': { prefix: 'coconala_', cards: async (readPage) => readCoconalaBoard(await readPage(COCONALA_BOARD_URL)).map((card) => ({ ...card, read: async () => postingFromCoconalaPage(readCoconalaRequest(await readPage(card.url), card.url)) })) },
  'crowdworks-jobs': { prefix: 'crowdworks_', cards: async (readPage) => readCrowdworksBoard(await readPage(CROWDWORKS_BOARD_URL)).map((card) => ({ ...card, category: card.digest, read: async () => postingFromCrowdworksPage(await readPage(card.url), card) })) },
};
/** 読む部品がある売り場の ID。 */
export const VENUE_READER_IDS: readonly string[] = Object.keys(VENUES);
/** 公開の頁の読み手。知らない URL は読まない。 */
export const readVenuePublicPage = (url: string) => (url.startsWith('https://crowdworks.jp/') ? readCrowdworksPublicPage(url) : readCoconalaPublicPage(url));

/** 公開の募集を読む手。読む設定（NOAH_WORK_SHARE_PUBLIC_READ）が閉じている時は undefined（門で unbound）。 */
export function createSourcesReadExecutor(deps: { readPage: ((url: string) => Promise<string>) | null }): HandExecutor | undefined {
  const readPage = deps.readPage;
  if (!readPage) return undefined;
  return async (ctx, raw) => {
    const args = raw as SourcesReadArgs;
    const venue = readableVenue(args.source) && Object.hasOwn(VENUES, args.source) ? VENUES[args.source] : null;
    if (!venue) return { state: 'failed', summary: 'この源は、まだ読めません。' };
    const cards = await venue.cards(readPage);
    const lines: string[] = [];
    const postings: { posting: string; propose: boolean; floorYen: number | null }[] = [];
    for (const card of pickPostingsToRead(cards, [], args.max ?? NOAH_HANDS_LIMITS.readMax)) {
      try {
        const posting = await card.read();
        const triage = triageGig({ posting, offers: SKY_GIG_OFFERS, capabilities: SKY_GIG_CAPABILITIES, policy: COCONALA_DESK_POLICY, today: ctx.today });
        // 判定を置く（本人・Agent・源・募集の ID・判定・型の最低額・読んだ時刻。名前と本文は置かない）。
        postings.push({ posting: posting.id, propose: triage.decision === 'propose', floorYen: SKY_GIG_OFFERS.find((o) => o.id === triage.offerId)?.floorYen ?? null });
        const budget = posting.budgetMinYen === null && posting.budgetMaxYen === null ? '?' : `${posting.budgetMinYen ?? '?'}-${posting.budgetMaxYen ?? '?'}`;
        lines.push(JSON.stringify({
          id: posting.id, title: head(posting.title, 60), budgetYen: budget, closesOn: posting.closesOn, propose: triage.decision === 'propose',
          offer: triage.offerId, priceYen: triage.priceYen, deliverOn: triage.deliverOn, why: head(triage.reasons.join(' / '), 80),
        }));
      } catch { lines.push(JSON.stringify({ id: `${venue.prefix}${card.requestId}`, error: 'read' })); }
    }
    return { state: 'sent', summary: lines.length ? lines.join('\n') : 'no-new-postings', postings };
  };
}

/** 登録先の項目から、自動で頼めるか・要る段を決める。本人が書く欄（profileField の無い必須の欄・パスワード）がある登録先は、頼めない（null）。 */
/**
 * sealable: 預けた封から番号を渡せる登録先（lib/noah-hands-server.ts が、設定と根拠の日付を見て決める）。
 * その時は、番号の欄（seal: 'number'）が必須でも頼める。番号を出すので、段は document（委任状の範囲で止まる）。画像の欄は、封からも入れない。
 */
export function registrationDestinationLevel(provider: ConfiguredRegistration, sealable = false): HandLevel | null {
  if (!HAND_DESTINATION.test(provider.id)) return null;
  const sealed = (f: ConfiguredRegistration['fields'][number]) => sealable && f.seal === 'number';
  if (provider.fields.some((f) => f.type === 'password' || (f.required && !f.profileField && !sealed(f)))) return null;
  return maxLevel(provider.fields.map((f) => (sealed(f) ? 'document' : registrationFieldLevel(f.profileField))));
}
/** 相手の決まり（lib/noah-hands-rule.ts）に渡す段。封の番号は、文字の欄に入れるだけなので数えない。本人確認の工程がある売り場は、売り場の表が止める。 */
export const registrationRuleLevel = (provider: ConfiguredRegistration): HandLevel => maxLevel(provider.fields.map((f) => registrationFieldLevel(f.profileField)));
/** 番号を渡せる登録先で、「身分証」の段が「たずねる」の時は、手を動かさずに本人へ聞く（本人が決めた、より厳しい事は変えない）。 */
export const registrationSealSetting = (setting: HandOwnerSetting, sealable: boolean, level: NoahTrustLevel): HandOwnerSetting =>
  (sealable && level === 'ask' && (setting === 'none' || setting === 'allow') ? 'confirm' : setting);
/** 手が渡す封。期限が過ぎていない中で、いちばん新しく預けた物（仮の決め。登録の画面と同じ）。無ければ null。 */
export function registrationSealChoice(seals: readonly { id: string; expiresOn: string; createdAt: number }[], today: string): string | null {
  return seals.filter((s) => s.expiresOn >= today).sort((a, b) => b.createdAt - a.createdAt)[0]?.id ?? null;
}

/** 本人がする登録（手の記録の印が person_only）に渡す物。fields は、その画面に登録情報から入る項目の名前だけ（値は入れない）。url は、今ある登録の画面。 */
export type RegistrationHandoff = { name: string; url: string; fields: string[] };
export function registrationHandoff(provider: ConfiguredRegistration): RegistrationHandoff {
  return {
    name: provider.name, url: `/noah/registration?${new URLSearchParams(provider.agentIds[0] ? { agent: provider.agentIds[0] } : {})}`,
    fields: provider.fields.filter((f) => f.profileField && f.type !== 'password' && f.type !== 'file').map((f) => f.label),
  };
}

export type RegistrationStartCall = (owner: string, body: Record<string, unknown>) => Promise<{ status: number; body: unknown }>;
/**
 * 登録を頼む手。start は、今ある登録の入口（POST /api/noah/registration と同じ関数）を、サーバーの中から呼ぶ。
 * profile は、本人の登録情報の版だけを返す（値は返さない）。
 */
export function createRegistrationExecutor(deps: {
  providers: ConfiguredRegistration[];
  start: RegistrationStartCall | null;
  profile: (owner: string) => Promise<{ revision: number }>;
  /** 預けた封から番号を渡せる登録先か。省くと、渡せない。 */
  sealable?: (provider: ConfiguredRegistration) => boolean;
  /** 本人が預けた封のうち、渡す物の ID（中身は見ない）。無い・読めない時は null にして、番号は本人が登録先の画面で入れる。 */
  seal?: (owner: string, today: string) => Promise<string | null>;
}): HandExecutor | undefined {
  const start = deps.start;
  if (!start) return undefined;
  return async (ctx, raw) => {
    const args = raw as RegistrationStartArgs;
    const provider = deps.providers.find((p) => p.id === args.destination);
    const sealable = !!provider && (deps.sealable?.(provider) ?? false);
    if (!provider || registrationDestinationLevel(provider, sealable) === null) return { state: 'failed', summary: 'この登録先には、自動で頼めません。' };
    const profile = await deps.profile(ctx.ownerId);
    const fields = provider.fields.filter((f) => f.profileField && f.type !== 'password' && f.type !== 'file').map((f) => f.key);
    // 書類・画像の欄には、何も入れない。必須なら、頼まずに本人へ渡す。
    if (provider.fields.some((f) => f.type === 'file' && f.required)) return { state: 'failed', summary: `${provider.name}: 本人確認の書類は、本人が登録先の画面で直接出します。` };
    const sealId = sealable ? await deps.seal?.(ctx.ownerId, ctx.today).catch(() => null) ?? null : null;
    const body = {
      action: 'start', id: ctx.callId, providerId: provider.id, agentId: provider.agentIds[0], revision: provider.revision, termsVersion: provider.termsVersion,
      values: {}, consent: true, termsAccepted: true,
      profile: { revision: profile.revision, fields, ...(sealId ? { sealId, sealAuto: true } : {}) },
    };
    let reply: { status: number; body: unknown };
    try { reply = await start(ctx.ownerId, body); } catch { return { state: 'unknown', summary: `${provider.name}: 結果を確かめられませんでした。送り直していません。` }; }
    const job = (reply.body as { job?: { state?: unknown } } | null)?.job;
    const state = typeof job?.state === 'string' ? job.state : '';
    if (reply.status >= 200 && reply.status < 300) {
      if (state === 'failed') return { state: 'failed', summary: `${provider.name}: 登録できませんでした。` };
      if (state === 'unknown' || !state) return { state: 'unknown', summary: `${provider.name}: 結果を確かめられませんでした。送り直していません。` };
      return { state: 'sent', summary: `${provider.name}: 登録を頼みました（${state === 'needs_user' ? '本人の確かめが要ります' : state}）。` };
    }
    if (reply.status >= 400 && reply.status < 500) return { state: 'failed', summary: `${provider.name}: 受け付けられませんでした（${reply.status}）。` };
    return { state: 'unknown', summary: `${provider.name}: 結果を確かめられませんでした。送り直していません。` };
  };
}

/**
 * 本人がその登録先について決めた事を読む（lib/noah-profile-store.ts の authorizeRevision と同じ読み方。値は読まない）。
 * target は `registration:<登録先の ID>`、digest は登録先の条件の digest（今ある登録の入口と同じ作り方）。
 */
export function registrationOwnerSetting(profile: Pick<NoahProfile, 'paused' | 'grants'>, target: string, digest: string): HandOwnerSetting {
  if (profile.paused) return 'paused';
  const grants = profile.grants.filter((g) => g.target === target && g.action === 'register');
  if (grants.some((g) => g.mode === 'deny')) return 'deny';
  const grant = grants.find((g) => g.digest === digest);
  if (grant) return grant.mode === 'confirm' ? 'confirm' : 'allow';
  return grants.length ? 'changed' : 'none';
}
