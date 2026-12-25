/**
 * 手の実行する役のうち、読む手と登録の手（作業票 293 の 3.6）。どれも、外との通信は外から渡す関数でだけ行う（試験では偽物を渡す）。
 * - earn.sources.read: 今ある公開の募集の読み取り（lib/noah-coconala-pages.ts）と、今ある triageGig（lib/sky-gig-desk.ts）。
 *   出来事に入れるのは、1 件ごとの「ID・題・予算・期限・出してよいか・理由」だけ。依頼者の名前と本文は入れない。
 * - registration.start: 今ある登録の入口（lib/noah-registration.ts の createNoahRegistrationApi）を呼ぶだけ。
 *   渡すのは、登録先の ID と項目の名前だけ。値は、今ある registrationProfileResolver が送る直前に入れる。
 * - earn.payment.readback: 今ある「最初の入金」の照合の記録（lib/noah-first-earning.ts）を読むだけ。外と通信しない。
 * - earn.proposal.send は、この file には無い。NOAH_DOVE が開いている時だけ、lib/noah-hands-dispatch.ts の createProposalDispatchExecutor がつながる
 *   （組み立ては lib/noah-hands-server.ts。閉じている時は unbound）。サーバーは売り場へ送らず、箱へ入れるだけ。
 */
import type { HandOwnerSetting } from './noah-hand-gate.ts';
import type { HandExecutor } from './noah-hands-runner.ts';
import { ownerScopeFor } from './owner-intent.ts';
import type { NoahProfile } from './noah-profile-contract.ts';
import { HAND_DESTINATION, NOAH_HANDS_LIMITS, NOAH_VENUES, maxLevel, readableVenue, registrationFieldLevel, type HandLevel, type PaymentReadbackArgs, type RegistrationStartArgs, type SourcesReadArgs } from './noah-hands.ts';
import { COCONALA_BOARD_URL, postingFromCoconalaPage, readCoconalaBoard, readCoconalaPublicPage, readCoconalaRequest } from './noah-coconala-pages.ts';
import { CROWDWORKS_BOARD_URL, postingFromCrowdworksPage, readCrowdworksBoard, readCrowdworksPublicPage } from './noah-crowdworks-pages.ts';
import { pickPostingsToRead } from './noah-work-share.ts';
import type { NoahSealPermit } from './noah-identity-permit.ts';
import type { ConfiguredRegistration } from './noah-registration.ts';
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

/**
 * 応募する募集の文を、もう 1 回読む（作業票 361。前に読んだ文は、どこにも残していない）。
 * 一覧に無い・締め切った・読めない時は null。例外を外へ出さない。
 */
export async function readVenuePosting(readPage: ReadPage, source: string, posting: string): Promise<GigPosting | null> {
  const venue = readableVenue(source) && Object.hasOwn(VENUES, source) ? VENUES[source] : null;
  if (!venue || !posting.startsWith(venue.prefix)) return null;
  try {
    const card = (await venue.cards(readPage)).find((c) => c.requestId === posting.slice(venue.prefix.length));
    if (!card?.open) return null;
    const read = await card.read();
    return read.id === posting ? read : null;
  } catch { return null; }
}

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

/** 照合の記録（lib/noah-first-earning.ts の status）のうち、この手が読む物。 */
export type VerifiedEarning = { stage: string; amountYen: number | null; bankDate: string | null; source: { venue: string; kind: string } | null };
/**
 * 照合の記録へのつなぎ。設定（NOAH_FIRST_EARNING）が 'true' の時だけ読む口を返す（ほかは null。表に触らない）。
 * 記録は本人の印（ownerScopeFor）で置いてあるので、本人の ID をその印に直して読む。
 */
export function firstEarningStatus(setting: string | undefined, store: () => { status: (scope: string, now: number) => Promise<VerifiedEarning | null> }) {
  return setting === 'true' ? async (owner: string, now: number) => store().status(await ownerScopeFor(owner), now) : null;
}
/**
 * 入金を読み戻す手。読むのは、Noah の中の「最初の入金」の照合の記録だけ（売り場にも銀行にもつながない。何も書かない）。
 * 数えるのは、照合が済んだ物（bank_confirmed）で、売り場が同じ物だけ。本人の申告（bank_reported）・注文だけの確認（order）・取り消した物は数えない。
 * 取引の番号・照合した人は出さない。記録の設定（NOAH_FIRST_EARNING）が閉じている時は undefined（門で unbound）。
 */
export function createPaymentReadbackExecutor(deps: { status: ((ownerId: string, now: number) => Promise<VerifiedEarning | null>) | null }): HandExecutor | undefined {
  const status = deps.status;
  if (!status) return undefined;
  return async (ctx, raw) => {
    const { source } = raw as PaymentReadbackArgs;
    let row: VerifiedEarning | null;
    try { row = await status(ctx.ownerId, ctx.now); } catch { return { state: 'failed', summary: '照合の記録を読めませんでした。入金の有無は分かりません。' }; }
    const paid = row?.stage === 'bank_confirmed' && row.amountYen !== null && row.bankDate !== null
      && (row.source?.kind === 'payout' || row.source?.kind === 'bank') && row.source.venue === NOAH_VENUES[source]?.account;
    return { state: 'sent', summary: JSON.stringify(paid ? { source, verified: 1, amountYen: row!.amountYen, receivedOn: row!.bankDate, kind: row!.source!.kind } : { source, verified: 0 }) };
  };
}

/** 登録先の項目から、自動で頼めるか・要る段を決める。本人が書く欄（profileField の無い必須の欄・パスワード）がある登録先は、頼めない（null）。身分証の番号（封から入れる欄）は、document の段。 */
export function registrationDestinationLevel(provider: ConfiguredRegistration): HandLevel | null {
  if (!HAND_DESTINATION.test(provider.id)) return null;
  if (provider.fields.some((f) => f.type === 'password' || (f.required && !f.profileField && !f.seal))) return null;
  return maxLevel(provider.fields.map((f) => (f.seal ? 'document' : registrationFieldLevel(f.profileField))));
}
/** 書類や顔の画像を求める登録先か。求める所は、段や委任状に関わらず、本人が登録先の画面で出す（R-noah-registration-agent-07）。 */
export const registrationNeedsImage = (provider: Pick<ConfiguredRegistration, 'fields'>) => provider.fields.some((f) => f.type === 'file' || f.profileField === 'identityDocument');

/** 本人がする登録（手の記録の印が person_only）に渡す物。fields は、その画面に登録情報から入る項目の名前だけ（値は入れない）。url は、今ある登録の画面。 */
export type RegistrationHandoff = { name: string; url: string; fields: string[] };
export function registrationHandoff(provider: ConfiguredRegistration): RegistrationHandoff {
  return {
    name: provider.name, url: `/noah/registration?${new URLSearchParams(provider.agentIds[0] ? { agent: provider.agentIds[0] } : {})}`,
    fields: provider.fields.filter((f) => f.profileField && f.type !== 'password' && f.type !== 'file').map((f) => f.label),
  };
}

/** agentId は、頼んだ Agent（後から本人の確かめ待ちになった時に、知らせを置く所）。 */
export type RegistrationStartCall = (owner: string, body: Record<string, unknown>, agentId: string) => Promise<{ status: number; body: unknown }>;
/**
 * 登録を頼む手。start は、今ある登録の入口（POST /api/noah/registration と同じ関数）を、サーバーの中から呼ぶ。
 * profile は、本人の登録情報の版と、保存した登録情報から入れられる項目の鍵だけを返す（値は返さない）。
 * identity は、番号を求める登録先の時に、預けた番号の封と、本人が先に出した 1 回分の許可を選ぶ。無い時・任せ方が「たずねる」の時は null で、番号を入れずに、本人へ画面を渡す。
 */
export function createRegistrationExecutor(deps: {
  providers: ConfiguredRegistration[];
  start: RegistrationStartCall | null;
  profile: (owner: string, provider: ConfiguredRegistration) => Promise<{ revision: number; fields: string[] }>;
  identity?: (owner: string, provider: ConfiguredRegistration, jobId: string) => Promise<{ sealId: string; permit: NoahSealPermit } | null>;
}): HandExecutor | undefined {
  const start = deps.start;
  if (!start) return undefined;
  return async (ctx, raw) => {
    const args = raw as RegistrationStartArgs;
    const provider = deps.providers.find((p) => p.id === args.destination);
    if (!provider || registrationDestinationLevel(provider) === null) return { state: 'failed', summary: 'この登録先には、自動で頼めません。' };
    if (registrationNeedsImage(provider)) return { state: 'failed', summary: `${provider.name}: 書類や顔の画像が要ります。本人が、登録先の画面で直接します。` };
    const profile = await deps.profile(ctx.ownerId, provider);
    const number = provider.fields.some((f) => f.seal) ? await deps.identity?.(ctx.ownerId, provider, ctx.callId).catch(() => null) ?? null : null;
    const body = {
      action: 'start', id: ctx.callId, providerId: provider.id, agentId: provider.agentIds[0], revision: provider.revision, termsVersion: provider.termsVersion,
      values: {}, consent: true, termsAccepted: true,
      profile: { revision: profile.revision, fields: profile.fields, ...(number ? { sealId: number.sealId, permit: number.permit } : {}) },
    };
    let reply: { status: number; body: unknown };
    try { reply = await start(ctx.ownerId, body, ctx.agentId); } catch { return { state: 'unknown', summary: `${provider.name}: 結果を確かめられませんでした。送り直していません。` }; }
    const job = (reply.body as { job?: { state?: unknown } } | null)?.job;
    const state = typeof job?.state === 'string' ? job.state : '';
    if (reply.status >= 200 && reply.status < 300) {
      if (state === 'failed') return { state: 'failed', summary: `${provider.name}: 登録できませんでした。` };
      if (state === 'unknown' || !state) return { state: 'unknown', summary: `${provider.name}: 結果を確かめられませんでした。送り直していません。` };
      return { state: 'sent', summary: `${provider.name}: 登録を頼みました（${state === 'needs_user' ? '本人の確かめが要ります' : state}）。`, ...(state === 'needs_user' ? { waitsOwner: true } : {}) };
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
