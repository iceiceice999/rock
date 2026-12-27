/**
 * 手の実行する役のうち、読む手と登録の手（作業票 293 の 3.6）。どれも、外との通信は外から渡す関数でだけ行う（試験では偽物を渡す）。
 * - earn.sources.read: 今ある公開の募集の読み取り（lib/noah-coconala-pages.ts）と、今ある triageGig（lib/sky-gig-desk.ts）。
 *   出来事に入れるのは、1 件ごとの「ID・題・予算・期限・出してよいか・理由」だけ。依頼者の名前と本文は入れない。
 * - registration.start: 今ある登録の入口（lib/noah-registration.ts の createNoahRegistrationApi）を呼ぶだけ。
 *   渡すのは、登録先の ID と項目の名前だけ。値は、今ある registrationProfileResolver が送る直前に入れる。
 * - earn.payment.readback: 手は 1 つで、頼みの形で中身を振り分ける（createPaymentReadback）。受注を指さない頼みは、今ある「最初の入金」の照合の記録（lib/noah-first-earning.ts）を読むだけ。外と通信しない。
 * - earn.proposal.send は、この file には無い。NOAH_DOVE が開いている時だけ、lib/noah-hands-dispatch.ts の createProposalDispatchExecutor がつながる
 *   （組み立ては lib/noah-hands-server.ts。閉じている時は unbound）。サーバーは売り場へ送らず、箱へ入れるだけ。
 * - 受注の後の 3 つの手（W-noah-job-fetch-3。決まりは lib/noah-hands-after.ts、保存は lib/noah-hands-after-store.ts）は、この file の下の方に置く。
 *   earn.payment.readback のうち、受注を指す頼み: 売り場の入金の記録と、本人の口座の着金を読んで照らす。読むだけ。お金は動かさない。
 *   earn.reply.send・earn.delivery.submit: 表と印の両方が許し、売り場の公式の口がある時だけ、1 回送る。それ以外は、文を作り、本人が送る一覧に入れる。
 *   納品は、Jev の検収を通った物だけ。結果が分からない送信は、送り直さない（見回りが、売り場の記録で確かめる）。
 */
import type { HandOwnerSetting } from './noah-hand-gate.ts';
import type { HandExecutor, HandExecutorContext, HandExecutorResult } from './noah-hands-runner.ts';
import { ownerScopeFor } from './owner-intent.ts';
import type { NoahProfile } from './noah-profile-contract.ts';
import { HAND_DESTINATION, NOAH_HANDS_LIMITS, NOAH_VENUES, maxLevel, readableVenue, readsOrderPayment, registrationFieldLevel, sha256, type HandArgs, type HandLevel, type NoahVenue, type PaymentReadbackArgs, type RegistrationStartArgs, type SourcesReadArgs } from './noah-hands.ts';
import type { DeliverySubmitArgs, OrderPaymentArgs, ReplySendArgs } from './noah-hands.ts';
import {
  AFTER_KIND_OP, AFTER_TEXT, NOAH_AFTER_LIMITS, afterDeskSends, afterPayoutScope, afterSendWay, afterVenueStamp, depositCandidates, depositRange, deskAnswer, foreignPayout, messageHold, payoutTooOld, readDeposits, readPayout, reconcilePayment, replyOutOfScope, samePayerSources, usablePayers, venuePayers,
  type AfterBank, type AfterDesk, type AfterJev, type AfterKind, type AfterWay, type AfterWhy, type BankDeposit, type PaymentOpenWhy,
} from './noah-hands-after.ts';
import type { AfterPayment, NoahHandsAfterStore } from './noah-hands-after-store.ts';
import { NoahHandsUnavailable } from './noah-hands-store.ts';
import type { NoahEarnOp, NoahEarnRule } from './noah-business.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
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
export function createSourcesReadExecutor(deps: {
  readPage: ((url: string) => Promise<string>) | null;
  /** 手が確認した同じ募集をこの実行の中でだけ使う。保存するのは従来の判定だけ。 */
  capture?: (posting: GigPosting, today: string) => void;
}): HandExecutor | undefined {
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
        if (deps.capture) {
          if (triage.decision === 'propose' && triage.offerId === 'manual-doc') deps.capture(posting, ctx.today);
          // 稼ぐ運転の記録には、依頼者が付けた題や本文、価格、判定理由の原文を残さない。
          lines.push(JSON.stringify({ id: posting.id, propose: triage.decision === 'propose' }));
          continue;
        }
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
 * 入金を読み戻す手の、受注を指さない頼み。読むのは、Noah の中の「最初の入金」の照合の記録だけ（売り場にも銀行にもつながない。何も書かない）。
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

// ---------------- 受注の後の手（入金を読み戻す・返信・納品。W-noah-job-fetch-3） ----------------

/** 3 つの手に共通の、外から渡す物。 */
export type AfterHandDeps = {
  store: NoahHandsAfterStore;
  /** 売り場の表（省くと lib/noah-hands.ts の NOAH_VENUES）。 */
  venue?: (source: string) => NoahVenue | null;
  /** 売り場の公式の口。つながっていない売り場は null。 */
  desk: (source: string) => AfterDesk | null;
};
const tableVenue = (source: string): NoahVenue | null => (Object.hasOwn(NOAH_VENUES, source) ? NOAH_VENUES[source] : null);
/** 売り場と銀行の日付は、日本の日付（YYYY-MM-DD）で比べる。 */
const jstDay = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);

/** 照らした結果が「照合済み」でない時の、理由の印。 */
const PAYMENT_OPEN_WHY = { ambiguous: 'ambiguous', waiting: 'no_deposit', unreadable: 'bank_unreadable', payer_unreadable: 'payer_unreadable' } as const satisfies Record<string, PaymentOpenWhy>;

/**
 * 入金を読み戻す手の、受注を指す頼み。bank（本人の口座の着金を読む役）と digest（番号を HMAC にする関数）が無い時は undefined（門で unbound）。
 * 出来事に入れるのは、受注の番号・照合が済んだか・額・口座に入った日だけ。着金の番号と口座の番号は、どこにも出さない。
 * 照合が済むのは、売り場の払い出しの額と同じ額で、振込の名義が売り場の名義と合う着金が、まだ別の受注に付いていない物の中に、ちょうど 1 つある時だけ。
 * 売り場の名義を置いていない時と、名義を読めない銀行では、照合済みにしない。
 */
export function createOrderPaymentExecutor(deps: AfterHandDeps & {
  bank: AfterBank | null;
  /** 番号の印（サーバーの鍵の HMAC-SHA256）。scope は、着金なら本人、売り場の入金の記録なら売り場と本人。 */
  digest: ((kind: 'payout' | 'deposit', scope: string, reference: string) => Promise<string>) | null;
  /** 売り場の振込の名義（省くと lib/noah-hands-after.ts の NOAH_VENUE_PAYERS）。 */
  payers?: (source: string) => readonly string[];
  uuid?: () => string;
}): HandExecutor | undefined {
  const { bank, digest } = deps;
  if (!bank || !digest) return undefined;
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  return async (ctx, raw) => {
    const args = raw as OrderPaymentArgs;
    const line = (value: Record<string, unknown>) => JSON.stringify({ order: args.order, ...value });
    const done = (p: Pick<AfterPayment, 'bankYen' | 'feeYen' | 'grossYen' | 'postedOn'>): HandExecutorResult => ({ state: 'sent', summary: line({ reconciled: true, bankYen: p.bankYen, feeYen: p.feeYen, grossYen: p.grossYen, postedOn: p.postedOn }) });
    const open = (why: PaymentOpenWhy): HandExecutorResult => ({ state: 'sent', summary: line({ reconciled: false, why }) });
    // 置く表（0141）がまだ無い時は、売り場の口も本人の口座も読まない。
    if (!await deps.store.available()) return open('setup');
    // 同じ受注の 2 回目は、前の結果を返すだけ（もう一度は読まない）。
    const before = await deps.store.payment(ctx.ownerId, args.source, args.order);
    if (before) return done(before);
    // ここから下で「照合済みでない」と答える時は、理由の印を付けて sent で返す。failed は、売り場が形の合わない記録を返した時だけ
    // （failed が続くと、同じ売り場への応募まで止まる。口が無い・銀行が読めない・まだ払い出されていない、は売り場の失敗ではない）。
    if (!await deps.store.proposalSent(ctx.ownerId, args.source, args.order)) return open('no_proposal');
    const desk = deps.desk(args.source);
    if (!desk?.payout) return open('no_desk');
    const day = jstDay(ctx.now), payersOf = deps.payers ?? venuePayers, payers = payersOf(args.source);
    let record: unknown;
    try { record = await desk.payout(ctx.ownerId, args.order); } catch { return open('desk_unreadable'); }
    if (record === null || record === undefined) return open('no_payout');
    const reading = readPayout(record, day);
    // 円でないだけの記録は、照らさずに理由の印で返す（売り場の失敗ではないので、応募を止めない）。
    if (reading.state === 'bad' && foreignPayout(record)) return open('payout_currency');
    if (reading.state === 'bad') return { state: 'failed', summary: AFTER_TEXT.readFailed };
    if (reading.state !== 'ok') return open(reading.state === 'zero' ? 'payout_zero' : 'payout_later');
    const payout = reading.payout;
    if (payoutTooOld(payout, day)) return open('payout_old');
    // 売り場の名義を置いていない時（空白だけの名前しか無い時も）は、照合済みにできない。口座も読まない。
    if (!usablePayers(payers).length) return open('payer_unreadable');
    // 口座に頼むのは、照らす期間（払い出した日から 14 日の内で、今日まで）だけ。
    const range = depositRange(payout, day);
    let deposits: BankDeposit[] | 'too_many' | null;
    try { deposits = readDeposits(await bank.deposits(ctx.ownerId, range), day); } catch { return open('bank_unreadable'); }
    // 形の合わない物が 1 つでもあれば、この回は付けない（黙って減らさない）。多すぎる時も、付けない。
    if (!deposits) return open('bank_unreadable');
    if (deposits === 'too_many') return open('too_many');
    // 先に、額・日・名義で候補を絞る（通信は無い）。印を作るのも、表に聞くのも、候補だけ。名義の読めない着金が、額と日の合う物の中にある時は、付けない。
    const near = depositCandidates(payout, deposits, payers, day);
    if (!near) return open('payer_unreadable');
    const payoutDigest = await digest('payout', afterPayoutScope(ctx.ownerId, args.source), payout.reference);
    const digests = await Promise.all(near.map((d) => digest('deposit', ctx.ownerId, d.reference)));
    const used = await deps.store.used(ctx.ownerId, args.source, { deposits: digests, payout: payoutDigest });
    // 付けない時も、同時に来た同じ受注が先に照合を済ませていれば、その結果を返す（同じ受注の答えを、2 つに割らない）。
    const unless = async (why: PaymentOpenWhy) => { const now = await deps.store.payment(ctx.ownerId, args.source, args.order); return now ? done(now) : open(why); };
    // 同じ売り場の入金の記録が、もう別の受注に付いている時は、付けない。
    if (used.payout) return unless('payout_used');
    // 1 つの着金を、2 つの受注に付けない: もう付いた着金は、照らす前に外す。
    const free = near.filter((_, index) => !used.deposits.has(digests[index]));
    const result = reconcilePayment(payout, free, payers, day);
    if (result.state !== 'reconciled') return unless(PAYMENT_OPEN_WHY[result.state]);
    const row = { bankYen: result.deposit.amountYen, feeYen: payout.feeYen, grossYen: payout.grossYen, postedOn: result.deposit.postedOn };
    // 数の守りに渡す数（もう付いた着金も入れて数える）。鍵が替わっても、銀行が番号を付け替えても、行の数は着金の数を超えない。
    const seen = { onDay: near.filter((d) => d.postedOn === row.postedOn).length, from: range.from, until: range.to, inRange: near.length, sources: samePayerSources(args.source, payersOf) };
    let added: boolean;
    try {
      added = await deps.store.addPayment({
        id: uuid(), ownerId: ctx.ownerId, agentId: ctx.agentId, source: args.source, order: args.order, ...row, paidOn: payout.paidOn,
        payoutDigest, depositDigest: digests[near.indexOf(result.deposit)], callId: ctx.callId, now: ctx.now, seen,
      });
    } catch (error) { if (error instanceof NoahHandsUnavailable) return open('setup'); throw error; }
    // 入らなかった時: 同時に来た同じ受注が先に入ったなら、その結果を返す。着金か入金の記録が別の受注に付いたなら、付けない。
    return added ? done(row) : unless('deposit_used');
  };
}

/**
 * 入金を読み戻す手（1 つ）の、実行する役。頼みの形で、中身を振り分ける（見分けるのは lib/noah-hands.ts の readsOrderPayment の 1 つ）。
 * - order: 受注を指す頼み（createOrderPaymentExecutor）。- first: 受注を指さない頼み（createPaymentReadbackExecutor）。
 * つながっていない方の頼みは、門で unbound になる（bound）。もう片方の読み方で、代わりに答えない。両方ともつながっていない時は undefined。
 */
export function createPaymentReadback(routes: { first: HandExecutor | undefined; order: HandExecutor | undefined }): HandExecutor | undefined {
  if (!routes.first && !routes.order) return undefined;
  const route = (args: HandArgs) => (readsOrderPayment(args) ? routes.order : routes.first);
  const run: HandExecutor = async (ctx, args) => {
    const chosen = route(args);
    // 門が先に止めるので、ふつうは通らない。通っても、読んでいない事を、入金が無いとは書かない。
    return chosen ? chosen(ctx, args) : inside('この頼み方の入金は、まだ読めません。入金の有無は分かりません。');
  };
  run.bound = (args) => route(args) !== undefined;
  return run;
}

/** 本人が送る一覧と、売り場へ送る時に使う中身（暗号にして置く）。 */
export type AfterPayload = { kind: AfterKind; source: string; order: string; item: string; text: string };
export const afterPayloadAad = (callId: string) => `after:${callId}`;
/** 返信と納品の手に、共通で渡す物。 */
export type AfterSendDeps = AfterHandDeps & {
  cipher: NoahSnsCipher;
  /** 売り場の印の判定（省くと lib/noah-hands-after.ts の afterVenueStamp）。 */
  stamp?: (venue: NoahVenue, op: NoahEarnOp, today: string) => NoahEarnRule;
  /** 本人が委任状で、その売り場の注意に同意しているか。 */
  acked: (ownerId: string, agentId: string, source: string) => Promise<boolean>;
  /** 本人にしかできない事（本人が送る物）が出た時の知らせ。続けて出た物は、受け取る側がまとめて 1 回にする（key は、どの 1 件の事か）。 */
  notice?: (ownerId: string, agentId: string, key: string) => Promise<void>;
  /** 委任状の範囲の中で、Noah が送った事の知らせ（R-noah-job-fetch-15）。続けて送った物は、受け取る側がまとめて 1 回にする。 */
  sentNotice?: (ownerId: string, agentId: string) => Promise<void>;
  /** 売り場の口の返事を待つ時間（省くと NOAH_AFTER_LIMITS.deskTimeoutMs）。 */
  deskTimeoutMs?: number;
  now?: () => number;
};
export const afterNoticeKey = (callId: string) => `hands:after:${callId}`;
/** 外へ何も出さずに止まった（害の合図に数えない）。 */
const inside = (summary: string): HandExecutorResult => ({ state: 'failed', summary, external: false });

/** 返信・納品の送り方を決める所（下の afterSend と、任せ方を重ねるかを見る afterOwnerSends が、同じ 1 つを使う）。売り場の表に無い時は null。 */
type AfterWayDeps = Pick<AfterSendDeps, 'venue' | 'desk' | 'stamp'>;
function afterWayOf(deps: AfterWayDeps, kind: AfterKind, source: string, today: string, acked: boolean): { way: AfterWay; why: AfterWhy | null; desk: AfterDesk | null } | null {
  const venue = (deps.venue ?? tableVenue)(source);
  if (!venue) return null;
  const desk = deps.desk(source), stamp = (deps.stamp ?? afterVenueStamp)(venue, AFTER_KIND_OP[kind], today);
  return { ...afterSendWay({ venue, stamp, acked, desk: afterDeskSends(desk, kind) }), desk };
}
/**
 * その返信・納品が、本人が自分で送る道へ入るか。その道では、本人が 1 件ずつ押すので、任せ方の「たずねる」を重ねない（lib/noah-hands-runner.ts。応募は lib/noah-hands-dispatch.ts の handOwnerSends）。
 * 売り場の表に無い相手は false。
 */
export const afterOwnerSends = (deps: AfterWayDeps) => (hand: 'earn.reply.send' | 'earn.delivery.submit', source: string, today: string, acked: boolean): boolean =>
  afterWayOf(deps, hand === 'earn.reply.send' ? 'reply' : 'delivery', source, today, acked)?.way === 'owner';

/**
 * 返信・納品の 1 件を、送るか、本人が送る一覧に入れる。
 * 鍵（本人・種類・売り場・受注・番号）を表に取れた 1 つだけが、先へ進む。Noah が送るのは 1 回だけで、結果が分からない時は送り直さない。
 * 本人が送る物と、結果が分からない物は pending で返す（手の記録は claimed のまま）。進めるのは、本人の答え・期限・見回り（lib/noah-hands-after-store.ts）。送っていない物を sent と書かない。
 */
async function afterSend(deps: AfterSendDeps, ctx: HandExecutorContext, input: { kind: AfterKind; source: string; order: string; item: string; text: string }): Promise<HandExecutorResult> {
  const L = NOAH_AFTER_LIMITS, kind = input.kind, reply = kind === 'reply';
  const acked = await deps.acked(ctx.ownerId, ctx.agentId, input.source).catch(() => false);
  const decided = afterWayOf(deps, kind, input.source, ctx.today, acked);
  if (!decided) return inside('この売り場は、売り場の表にありません。何もしていません。');
  const desk = decided.desk;
  let way: AfterWay = decided.way, why: AfterWhy | null = decided.why;
  // 任せ方を聞かずに通した物（ownerSends）は、後から売り場の口がつながっても、Noah は送らない。
  if (ctx.ownerSends && way === 'auto') { way = 'owner'; why = 'owner_confirm'; }
  if (way === 'auto' && reply) {
    // 相手の文を読む。範囲の外（値段の変更・納期の変更・個人の情報）なら、送らずに本人に聞く。ほかにも答えていない文がある時・添付がある時・読めない時も、本人に回す。
    const client = await deskAnswer(() => desk!.message!(ctx.ownerId, input.order, input.item), deps.deskTimeoutMs).catch(() => null);
    const outside = client && typeof client.text === 'string' ? replyOutOfScope(client.text, input.text) ?? messageHold(client) : 'message_unread';
    if (outside) { way = 'owner'; why = outside; }
  }
  const text = input.text.trim();
  const payload: AfterPayload = { kind, source: input.source, order: input.order, item: input.item, text };
  const payloadSha256 = await sha256(JSON.stringify(payload));
  const payloadCipher = await deps.cipher.seal(ctx.ownerId, afterPayloadAad(ctx.callId), payload);
  const perDay = reply ? L.repliesPerDay : L.deliveriesPerDay;
  const now = deps.now ?? Date.now;
  // 相手の文を読む口が無い売り場では、相手の文の番号が本物かを確かめられない。下書きは、同じ受注に 1 つだけ（lib/noah-hands-after-server.ts の noahAfterHeld と同じ決まりを、足す文の中でも見る）。
  const single = reply && !desk?.message;
  const add = () => deps.store.add({ callId: ctx.callId, kind, source: input.source, order: input.order, item: input.item, way, why, payloadCipher, payloadSha256, state: way === 'auto' ? 'sending' : 'waiting_owner', now: ctx.now, perDay, at: now(), single });
  let added: boolean;
  try {
    if (await deps.store.count(ctx.ownerId, ctx.agentId, kind, ctx.now - 86_400_000) >= perDay) return inside(AFTER_TEXT.cap);
    added = await add();
    if (!added && way === 'auto') {
      // 門を通った後（相手の文を読んでいる間・検収の間）に、本人が委任状を止めた・ブレーキが掛かった。送らない。
      if (!await deps.store.sendable(ctx.callId, now())) return inside(AFTER_TEXT.stopped);
      // 同じ受注に、まだ片付いていない返信がある。この返信も、自動では送らずに、本人が送る一覧へ回す。
      if (reply && await deps.store.replyOpen(ctx.callId, input.source, input.order)) { way = 'owner'; why = 'reply_waiting'; added = await add(); }
    }
  } catch (error) { if (error instanceof NoahHandsUnavailable) return inside(AFTER_TEXT.setup); throw error; }
  if (!added) return inside(single && await deps.store.replyWaiting(ctx.ownerId, input.source, input.order, ctx.now) ? AFTER_TEXT.waiting : AFTER_TEXT.duplicate);
  const tell = () => deps.notice?.(ctx.ownerId, ctx.agentId, afterNoticeKey(ctx.callId)).catch(() => undefined);
  if (way === 'owner') {
    await tell();
    return { state: 'pending', summary: reply ? AFTER_TEXT.ownerReply : AFTER_TEXT.ownerDelivery };
  }
  // ここから先は、鍵を取れた 1 つだけが通る。売り場へ送るのは、この 1 回だけ。
  let out: 'sent' | 'failed' | 'unknown';
  try {
    const answer = await deskAnswer(() => desk!.send!({ ownerId: ctx.ownerId, kind, order: input.order, item: input.item, text, key: ctx.callId }), deps.deskTimeoutMs);
    out = answer === 'sent' || answer === 'failed' ? answer : 'unknown';
  } catch { out = 'unknown'; }
  try {
    if (out === 'sent') {
      await deps.store.finish(ctx.callId, ['sending'], 'sent', now());
      await deps.sentNotice?.(ctx.ownerId, ctx.agentId).catch(() => undefined);
      return { state: 'sent', summary: reply ? AFTER_TEXT.sentReply : AFTER_TEXT.sentDelivery };
    }
    if (out === 'failed') {
      // 確かに届いていない。送り直さない。文は、本人が送る一覧へ回す。
      await deps.store.toOwner(ctx.callId, ['sending'], 'send_failed');
      await tell();
      return { state: 'failed', summary: AFTER_TEXT.sendFailed };
    }
    await deps.store.markUnknown(ctx.callId, now() + L.checkDelaysMs[0]);
  } catch { /* 売り場へ渡した後に、記録だけが書けなかった。1 件は sending のまま残り、見回りが売り場の記録で確かめる。 */ }
  return { state: 'pending', unsure: true, summary: AFTER_TEXT.unknown };
}

/** 返信の手。応募を送った記録がある募集の、相手の文 1 つに、1 回だけ。 */
export function createReplySendExecutor(deps: AfterSendDeps): HandExecutor {
  return async (ctx, raw) => {
    const args = raw as ReplySendArgs;
    if (!await deps.store.proposalSent(ctx.ownerId, args.source, args.order)) return inside(AFTER_TEXT.noProposal);
    return afterSend(deps, ctx, { kind: 'reply', source: args.source, order: args.order, item: args.message, text: args.text });
  };
}

/**
 * 納品の手。jev（Jev の検収）が無い時は undefined（門で unbound）: 検収を通さずに納める道を作らない。
 * 合格を出すのは Jev で、作った Agent の言葉（引数）では合格にならない（AGENTS.md §7）。通らなかった版は、本人の一覧にも出さない。
 */
export function createDeliverySubmitExecutor(deps: AfterSendDeps & {
  jev: AfterJev | null;
  /** 合格の条件を機械で読めない事を、本人に知らせる（同じ委任状につき 1 回だけ）。 */
  unreadable?: (ownerId: string, agentId: string) => Promise<void>;
}): HandExecutor | undefined {
  const jev = deps.jev;
  if (!jev) return undefined;
  return async (ctx, raw) => {
    const args = raw as DeliverySubmitArgs;
    if (!await deps.store.proposalSent(ctx.ownerId, args.source, args.order)) return inside(AFTER_TEXT.noProposal);
    const verdict = await jev({ ownerId: ctx.ownerId, agentId: ctx.agentId, source: args.source, order: args.order, version: args.version, text: args.text }).catch(() => 'down' as const);
    // 合格の条件を機械で読めない時は、直せるのは本人だけなので、本人に知らせる。Jev が答えなかった時（down）は、条件のせいではないので知らせない。
    if (verdict === 'unknown') await deps.unreadable?.(ctx.ownerId, ctx.agentId).catch(() => undefined);
    if (verdict !== 'pass') return inside(verdict === 'fail' ? AFTER_TEXT.jevFail : AFTER_TEXT.jevUnknown);
    return afterSend(deps, ctx, { kind: 'delivery', source: args.source, order: args.order, item: String(args.version), text: args.text });
  };
}
