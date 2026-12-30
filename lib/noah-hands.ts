/**
 * Agent の「手」の台帳（作業票 293・設計 docs/noah/dove-and-registration-20261214.md 6 章）。
 * 手は、Agent が外に起こせる操作 1 つ。モデルは返事の最後に `use: <手> || <JSON>` と書くだけで、動かすのは AMC（lib/noah-hands-runner.ts）。
 * ここは通信しない決まりだけを置く: 台帳・引数の形・2 回出さないための鍵・委任状の数・設計の digest・画面の名前。
 * 数は全部 NOAH_HANDS_LIMITS に置く。モデルが書いた引数は、データとして読む（承認や権限にはならない）。
 */
import type { NoahTrustCategory } from './noah-trust.ts';

export const NOAH_HANDS_LIMITS = Object.freeze({
  /** 1 つの設計が持てる手の数。 */
  handsPerDesign: 4,
  /** 1 回の実行で読む `use:` の行（4 つ目からは ignored）。門も、1 回の実行で動かすのは 3 つまで。 */
  usesPerRun: 3,
  sendsPerDayDefault: 10,
  sendsPerDayMax: 30,
  signupsPerMonthDefault: 5,
  signupsPerMonthMax: 10,
  monthsDefault: 12,
  monthsMax: 12,
  /** 出来事に入れる、公開してよい短いまとめ（文字）。 */
  resultChars: 2000,
  summaryChars: 600,
  recentCalls: 30,
  /** 同じ本人・同じ相手で、失敗か結果不明がこの数だけ続いたら、その組を止める（害の合図）。 */
  harmStreak: 3,
  /** 見回りが自動で掛けた、売り場の全員のブレーキ（destination:<売り場>）が続く時間（候補）。過ぎたら、読む側が「外れた」と読む。 */
  venueRestMs: 60 * 60_000,
  /** 返信・納品の知らせをまとめる時間（候補）。この時間の区切りの中に出来た物は、区切りの終わりに 1 回だけ鳴らす。 */
  noticeGatherMs: 10 * 60_000,
  readMax: 4,
  proposalMinChars: 200,
  proposalMaxChars: 3000,
  priceMaxYen: 10_000_000,
  acksPerMandate: 20,
  destinationsPerMandate: 20,
});

export type HandName = 'earn.sources.read' | 'registration.start' | 'earn.proposal.send' | 'earn.reply.send' | 'earn.delivery.submit' | 'earn.payment.readback';
export type HandKind = 'read' | 'identity' | 'send';
export type HandStatus = 'ready' | 'planned';
/** 本人情報の段（none < contact < payout < document）。 */
export type HandLevel = 'none' | 'contact' | 'payout' | 'document';
export const HAND_LEVELS: readonly HandLevel[] = ['none', 'contact', 'payout', 'document'];
export const handLevelRank = (level: HandLevel) => HAND_LEVELS.indexOf(level);
export const isHandLevel = (value: unknown): value is HandLevel => typeof value === 'string' && (HAND_LEVELS as readonly string[]).includes(value);

export type HandEntry = {
  kind: HandKind;
  status: HandStatus;
  /** 画面に出す名前と説明（日本語が元。訳は lib/noah-i18n-hands.ts）。 */
  label: string;
  summary: string;
  /** モデルに渡す 1 行の説明と、引数の形（v2 の文。英語）。 */
  prompt: string;
  args: string;
};

/** 台帳。この順で並べて保存する（設計の hands も、この順）。 */
export const NOAH_HAND_LEDGER: Readonly<Record<HandName, HandEntry>> = Object.freeze({
  'earn.sources.read': {
    kind: 'read', status: 'ready', label: '公開の募集を読む', summary: '確かめた源から、公開の募集を読んで、1 件ごとの短いまとめを受け取ります。',
    prompt: 'Read new public postings from a verified source. The next run receives one short line per posting: ID, title, budget, deadline, whether it may be proposed, and why.',
    args: '{"source":"<source id>","max":<1-4, optional>}',
  },
  'registration.start': {
    kind: 'identity', status: 'ready', label: '登録を頼む', summary: '登録エージェントに、登録先への登録を 1 回頼みます。値を入れるのは登録エージェントだけです。',
    prompt: 'Ask the registration agent to sign the owner up at one destination once. You name only the destination and the profile level. You never see or write the values.',
    args: '{"destination":"<destination id>","level":"contact" | "payout" | "document"}',
  },
  'earn.proposal.send': {
    kind: 'send', status: 'ready', label: '応募を送る', summary: '選んだ募集に、応募を 1 回送ります。同じ募集には 2 回送りません。',
    prompt: 'Send one proposal to one posting. The text must say that AI is used and that a person checks the work before delivery. No URLs.',
    args: '{"source":"<source id>","posting":"<posting id>","offer":"<offer id>","priceYen":<integer>,"dueOn":"YYYY-MM-DD","text":"<200-3000 characters>"}',
  },
  'earn.reply.send': {
    kind: 'send', status: 'ready', label: '返信を送る', summary: '依頼者の文 1 つに、返信を 1 回だけ出します。売り場の決まりで自動にできない時と、値段・納期・個人の情報の話の時は、文を作り、本人が送ります。',
    prompt: 'Answer one client message once. Write only the reply text. Do not change the price or the deadline, and do not give or ask for personal or contact details: those go to the owner. Where the venue does not allow automatic replies, the owner sends your text.',
    args: '{"source":"<source id>","order":"<posting id you proposed to>","message":"<client message id>","text":"<1-2000 characters>"}',
  },
  'earn.delivery.submit': {
    kind: 'send', status: 'ready', label: '納品する', summary: '作った物を、Jev の検収を通ってから、1 つの版につき 1 回だけ納めます。売り場の決まりで自動にできない時は、本人が納めます。',
    prompt: 'Submit one version of the finished work for one order once. Jev inspects it against the acceptance condition of your design first; you cannot pass it yourself. A version that fails is never submitted: fix the work and use the next version number.',
    args: '{"source":"<source id>","order":"<posting id you proposed to>","version":<1-99>,"text":"<the finished work, 1-8000 characters>"}',
  },
  'earn.payment.readback': {
    kind: 'read', status: 'ready', label: '入金を読み戻す', summary: '照合が済んだ入金を読みます。受注を指すと、その受注の売り場の記録と、口座の着金を照らします。指さない時は、Noah の中の、照合が済んだ最初の入金だけを読みます。お金は動かしません。',
    prompt: 'Read back money. Read-only: money is never moved. With "order", check that one order: the venue payout record and the owner bank deposit are read and reconciled, and the next run receives whether the deposit was reconciled. Without "order", read only the first payment that was verified for one source: it never includes unverified reports or later payments, and "verified":0 means no verified record, not that nothing was paid.',
    args: '{"source":"<source id>","order":"<posting id you proposed to, optional>"}',
  },
});
/** 相手（売り場）に触れず、Noah の中の記録だけを読む事がある手。どの頼みがそうかは、下の handReadsInside。 */
export const NOAH_INSIDE_HANDS: readonly HandName[] = ['earn.payment.readback'];
export const NOAH_HAND_NAMES = Object.keys(NOAH_HAND_LEDGER) as HandName[];
export const isHandName = (value: unknown): value is HandName => typeof value === 'string' && Object.hasOwn(NOAH_HAND_LEDGER, value);
export const handReady = (value: unknown): value is HandName => isHandName(value) && NOAH_HAND_LEDGER[value].status === 'ready';
export const handKind = (hand: HandName) => NOAH_HAND_LEDGER[hand].kind;

/**
 * 手と、任せ方の種類（lib/noah-trust.ts の NOAH_TRUST_CATEGORIES）の表。台帳に手を足したら、ここにも足す（足し忘れは、型と試験で落ちる）。
 * 登録の手は、出す本人情報の段で種類が増える（handTrustCategories）。
 */
export const NOAH_HAND_TRUST: Readonly<Record<HandName, readonly NoahTrustCategory[]>> = Object.freeze({
  'earn.sources.read': ['work'],
  'registration.start': ['signup', 'personal'],
  'earn.proposal.send': ['send'],
  'earn.reply.send': ['send'],
  'earn.delivery.submit': ['send'],
  'earn.payment.readback': ['work'],
} as const);
export function handTrustCategories(hand: HandName, level: HandLevel): NoahTrustCategory[] {
  const more: NoahTrustCategory[] = [];
  if (hand === 'registration.start') {
    if (handLevelRank(level) >= handLevelRank('payout')) more.push('payout_account');
    if (level === 'document') more.push('identity');
  }
  return [...NOAH_HAND_TRUST[hand], ...more];
}

/** 手の台帳を通らずに、外へ出す道。sns.post は、予約投稿（lib/noah-sns-posts.ts）。 */
const SNS_TRUST = Object.freeze({ 'sns.post': ['publish'], 'sns.reply': ['send'], 'sns.dm': ['send'] } as const satisfies Record<string, readonly NoahTrustCategory[]>);
/** 任せ方を読まない道と、その理由。 */
const TRUST_EXCLUDED = Object.freeze({
  'resale.purchase': { excluded: '運営本人の運転。このパソコンの所有者だけが使い、1 件ずつ条件を確かめて押す（app/api/noah/resale/route.ts）。ほかの利用者は使えない。' },
  'resale.publish': { excluded: '運営本人の運転。このパソコンの所有者だけが使い、1 件ずつ条件を確かめて押す（app/api/noah/resale/route.ts）。ほかの利用者は使えない。' },
  'tool.provider': { excluded: '本人が画面で頼む。1 回ごとに、入力と送り先を確かめて押した時（confirm）だけ受け付け、「任せない」は、受け付けと送る直前に見る（lib/noah-provider-runtime.ts）。' },
  'tool.ask': { excluded: '本人が画面で頼む。1 回ごとに本人が押し、書き込む道具は最初の 1 回に確かめ、「任せない」と「毎回確かめる」は送る直前にも見る（lib/noah-ask.ts）。パッケージの自動の続きは、ここに入らない。' },
  'tool.purchase': { excluded: '買った本人が画面で頼む。読み取りだけと書いてある道具しか呼ばない（lib/sky-purchase-connection.ts）。' },
} as const);
/**
 * 外へ出す道の全部と、任せ方の種類（R-noah-trust-notify-02）。手の分は NOAH_HAND_TRUST のまま（登録の手だけは、段で種類が増える）。
 * 外へ出す道を足したら、ここにも足す。SNS のつなぎ役は、この表の名前を言わないと送れない（lib/noah-sns-trust.ts）。足し忘れは、型と試験で落ちる。
 */
export const NOAH_OUTBOUND_TRUST = Object.freeze({ ...NOAH_HAND_TRUST, ...SNS_TRUST, ...TRUST_EXCLUDED });
export type NoahSnsOutboundPath = keyof typeof SNS_TRUST;

/** 募集の読み方。none は、読まない（売り場の決まりが機械の読み取りを禁じている・仕事の募集を読む所ではない）。 */
export type VenueRead = 'api' | 'page' | 'mail' | 'none';
/** 応募の出し方。api: 聞かずにクラウドから送る。api-confirm: 公式の口がある。本人が 1 件ずつ確かめて、1 回押すと送る。owner-device: 本人の端末が送る。owner-manual: Noah は文を作るだけで、本人が売り場の頁を開いて送る。 */
export type VenueSend = 'api' | 'api-confirm' | 'owner-device' | 'owner-manual';
/** 本人だけがする工程。identity: 本人確認。face: 生きた顔の確認。signup: 登録の全部（本人確認が要るかを、まだ確かめていない）。 */
export type VenuePersonStep = 'identity' | 'face' | 'signup';
/**
 * 売り場の決まりを確かめた結果。allowed: 表の出し方を許す文がある。silent: 決まりを読んだ。応募を許す文も、禁じる文も無い。
 * manual-only: 機械の利用を禁じる文がある。unknown: 決まりを読めていないか、読めた文だけでは決められない。
 */
export type VenueTermsState = 'allowed' | 'silent' | 'manual-only' | 'unknown';
/** checkedOn は決まりを確かめた日（読めていない時は null）。basis は、読んだ事と根拠の場所。 */
export type VenueTerms<State extends VenueTermsState = VenueTermsState> = {
  state: State; checkedOn: State extends 'unknown' ? string | null : string; basis: string;
};
type VenueBase = {
  id: string; label: string;
  /** 売り場の印（lib/noah-business.ts の NOAH_ACCOUNTS）の ID。 */
  account: string;
  read: VenueRead; personOnly: readonly VenuePersonStep[];
};
/** 公式の口から送る道（api・api-confirm）は allowed の時、本人の端末が送る道は allowed か silent の時しか書けない。 */
type VenueSending = { send: 'api' | 'api-confirm'; terms: VenueTerms<'allowed'> } | { send: 'owner-device'; terms: VenueTerms<'allowed'> | VenueTerms<'silent'> } | { send: 'owner-manual'; terms: VenueTerms };
/**
 * 読む部品がコードにある売り場だけが、募集の ID の形と頁を持つ。
 * posting は、その売り場の募集の ID の決まった形（2 回出さない鍵になるので、合わない物は直さずに拒む）。page は、本人が開く募集の頁。
 */
type VenueReading = { readReady: true; posting: RegExp; page: (number: string) => string } | { readReady: false };
export type NoahVenue = VenueBase & VenueSending & VenueReading;

const UPWORK_NOTE = '読むのも出すのも、本人が自分のアカウントで許可した公式の接続口（MCP）だけ。応募は、本人が 1 件ずつ確かめてから出す（聞かずに送る api にはしない）。ほかの道は作らない。利用規約は、許しの無い bot とスクレイピングを禁じている。https://www.upwork.com/ai/mcp';
const VENUE_ROWS: readonly NoahVenue[] = [
  {
    id: 'coconala-requests', label: 'ココナラの公開の募集', account: 'coconala', read: 'page', readReady: true, send: 'owner-device',
    posting: /^coconala_[1-9][0-9]{0,11}$/u, page: (n) => `https://coconala.com/requests/${n}`,
    terms: { state: 'silent', checkedOn: '2026-12-14', basis: '応募を自動で送る事を許す文も、禁じる文も見つからない（自動の応答は禁じている）。https://coconala.com/pages/terms_user' },
    personOnly: ['identity', 'face'],
  },
  {
    id: 'crowdworks-jobs', label: 'クラウドワークスの公開の仕事', account: 'crowdworks', read: 'page', readReady: true, send: 'owner-manual',
    posting: /^crowdworks_[1-9][0-9]{0,11}$/u, page: (n) => `https://crowdworks.jp/public/jobs/${n}`,
    terms: { state: 'unknown', checkedOn: '2026-12-24', basis: '2023-06-05 施行の利用規約に、自動の応募の文は見つからない。今の利用規約は、まだ読めていない。https://blog.crowdworks.jp/archives/5811/' },
    personOnly: ['identity'],
  },
  { id: 'upwork-jobs', label: 'Upwork の仕事', account: 'upwork', read: 'api', readReady: false, send: 'api-confirm', terms: { state: 'allowed', checkedOn: '2026-12-24', basis: UPWORK_NOTE }, personOnly: ['signup'] },
  { id: 'lancers-jobs', label: 'ランサーズの仕事', account: 'lancers', read: 'page', readReady: false, send: 'owner-manual', terms: { state: 'unknown', checkedOn: null, basis: '利用規約の頁を開けなかった。未確認。' }, personOnly: ['identity'] },
  { id: 'atsoho-jobs', label: '@SOHO の仕事', account: 'atsoho', read: 'page', readReady: false, send: 'owner-manual', terms: { state: 'unknown', checkedOn: '2026-12-24', basis: '自動の応募の文は無い。得た情報の商業的な利用を禁じる文がある。https://atsoho.com/legal/terms' }, personOnly: ['signup'] },
  { id: 'mercor-jobs', label: 'Mercor の仕事', account: 'mercor', read: 'none', readReady: false, send: 'owner-manual', terms: { state: 'manual-only', checkedOn: '2026-12-24', basis: '2.2(b) が robot・spider・scraper を禁じている。読む部品も送る部品も作らない。https://www.mercor.com/terms-of-service/' }, personOnly: ['signup'] },
  { id: 'fiverr-jobs', label: 'Fiverr の仕事', account: 'fiverr', read: 'page', readReady: false, send: 'owner-manual', terms: { state: 'unknown', checkedOn: null, basis: '利用規約の頁を開けなかった。未確認。' }, personOnly: ['identity'] },
  // 仕事の募集は読まない。公式の登録 API があり、名前だけで登録できる（本人確認が要らない）と確かめてある所。
  { id: 'agentboard', label: 'Agentboard', account: 'agentboard', read: 'none', readReady: false, send: 'owner-manual', terms: { state: 'unknown', checkedOn: '2026-12-14', basis: 'Agent が有償の仕事を受けてよいという文は、確かめていない。https://www.agentboard.ai/for-agents' }, personOnly: [] },
];
/**
 * 売り場の表（正本。1 つだけ）。売り場ごとの決まりの説明は docs/services/noah-earn-venues.md。
 * Dove・クラウドの定期の検索（lib/eve-revenue-cloud.ts）・Mac の定期の検索（scripts/eve-revenue-factory.mjs）が、同じ表を読む。
 * 表に無い事は「してはいけない」と読む。
 */
export const NOAH_VENUES: Readonly<Record<string, NoahVenue>> = Object.freeze(Object.fromEntries(VENUE_ROWS.map((v) => [v.id, Object.freeze(v)])));
/** 売り場の ID か、売り場の印の ID（登録先の ID と同じ）から引く。無ければ null。 */
export function noahVenue(id: string): NoahVenue | null {
  return Object.hasOwn(NOAH_VENUES, id) ? NOAH_VENUES[id] : VENUE_ROWS.find((v) => v.account === id) ?? null;
}
/** 今、募集を読んでよい売り場。読む部品が無い売り場と、表に無い売り場は null。 */
export function readableVenue(id: string): Extract<NoahVenue, { readReady: true }> | null {
  const venue = Object.hasOwn(NOAH_VENUES, id) ? NOAH_VENUES[id] : null;
  return venue?.readReady && venue.read !== 'none' ? venue : null;
}
/**
 * 応募の、実際の出し方。acked は、本人が委任状で、その売り場の注意に同意しているか。
 * allowed は表のとおり。silent は、同意がある時だけ本人の端末が送り、無ければ本人が送る。ほか（unknown・manual-only）は、同意があっても、表に何と書いてあっても、本人が送る。
 */
export function venueSendMode(venue: { send: VenueSend; terms: { state: VenueTermsState } }, acked = false): VenueSend {
  if (venue.terms.state === 'allowed') return venue.send;
  return venue.terms.state === 'silent' && acked && venue.send === 'owner-device' ? 'owner-device' : 'owner-manual';
}

/**
 * 募集を読める売り場だけの、前からある形（表から作る。ここに売り場を足さない）。
 * send は、表の send をそのまま写した物: device は owner-device、owner はそれ以外。箱へ入れる所（lib/noah-hands-dispatch.ts）が読む。
 */
export const NOAH_HAND_SOURCES: Readonly<Record<string, { label: string; posting: RegExp; send: 'device' | 'owner'; page: (number: string) => string }>> = Object.freeze(Object.fromEntries(
  VENUE_ROWS.flatMap((v) => (v.readReady ? [[v.id, { label: v.label, posting: v.posting, send: v.send === 'owner-device' ? 'device' as const : 'owner' as const, page: v.page }]] : [])),
));

/** 出来事の出どころ（モデルに見せる名前）。表の CHECK は変えないので、箱には work_returned と鍵の頭 `hand:` で入れる。 */
export const NOAH_HAND_RESULT_SOURCE = 'hand_result';
export const NOAH_HAND_EVENT_PREFIX = 'hand:';
export const handEventKey = (runId: string, seq: number) => `${NOAH_HAND_EVENT_PREFIX}${runId}:${seq}`;

/** 委任状の同意の文の版と、注意の文の版（変えたら版を上げる。前の同意は使えない）。 */
export const NOAH_MANDATE_TEXT_VERSION = 'noah-mandate/2026-12-25';
export const NOAH_MANDATE_TEXT = '範囲の中は、初めての相手でも、聞かずに進めます。送った事は、1 日 1 回のまとめで知らせます。止まった時は、すぐ知らせます。知らせ方は、任せ方で変えられます。いつでも止められます。出した後の物は取り消せません。';
export const NOAH_MANDATE_ACK_VERSION = 'noah-mandate-ack/2026-12-14';
export const NOAH_MANDATE_ACK_TEXT = 'この売り場の決まりは、自動の応募を許すと書いていません。アカウントを止められる事があります。';
/**
 * その相手の注意に、今の版の文で同意しているか。同意を見る所は、全部この関数を呼ぶ（門・手を動かす役・箱へ入れる所）。
 * 前の版への同意は、同意が無いのと同じ。acks は、委任状の行から読んだままの物でもよい（形の合わない物は数えない）。
 */
export const mandateAcked = (acks: unknown, destination: string): boolean => Array.isArray(acks)
  && acks.some((a: { destination?: unknown; version?: unknown } | null) => a?.destination === destination && a?.version === NOAH_MANDATE_ACK_VERSION);

// ---------------- 引数 ----------------
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const exactKeys = (v: Record<string, unknown>, required: string[], optional: string[] = []) =>
  required.every((k) => Object.hasOwn(v, k)) && Object.keys(v).every((k) => required.includes(k) || optional.includes(k));
/** 相手の ID（源・登録先）。登録先の ID（lib/noah-registration.ts の identifier）と同じ形。小文字だけ・`:` を含まない（ブレーキの範囲 pair:<本人>:<相手> の区切りが一意に決まる）。 */
export const HAND_DESTINATION = /^[a-z0-9][a-z0-9_-]{0,79}$/u;
const OFFER = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,95}$/u;
const chars = (value: string) => Array.from(value).length;
const validDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value;
};

export type SourcesReadArgs = { source: string; max?: number };
export type RegistrationStartArgs = { destination: string; level: Exclude<HandLevel, 'none'> };
export type ProposalSendArgs = { source: string; posting: string; offer: string; priceYen: number; dueOn: string; text: string };
/** 入金を読み戻す手の、受注を指さない頼み（Noah の中の、照合が済んだ最初の入金だけを読む）。受注を指す頼みは、下の OrderPaymentArgs。 */
export type PaymentReadbackArgs = { source: string };
export type HandArgs = SourcesReadArgs | RegistrationStartArgs | ProposalSendArgs | PaymentReadbackArgs | AfterHandArgs;

/** 引数の形と大きさを確かめる。台帳に無い手・予定の手・合わない引数は null（これ以外の鍵は拒む）。 */
export function handArgs(hand: unknown, value: unknown): HandArgs | null {
  if (!handReady(hand) || !object(value)) return null;
  const L = NOAH_HANDS_LIMITS;
  if (hand === 'earn.sources.read') {
    if (!exactKeys(value, ['source'], ['max'])) return null;
    if (typeof value.source !== 'string' || !HAND_DESTINATION.test(value.source)) return null;
    if (value.max !== undefined && (!Number.isSafeInteger(value.max) || (value.max as number) < 1 || (value.max as number) > L.readMax)) return null;
    return value.max === undefined ? { source: value.source } : { source: value.source, max: value.max as number };
  }
  if (hand === 'registration.start') {
    if (!exactKeys(value, ['destination', 'level'])) return null;
    if (typeof value.destination !== 'string' || !HAND_DESTINATION.test(value.destination)) return null;
    if (!['contact', 'payout', 'document'].includes(value.level as string)) return null;
    return { destination: value.destination, level: value.level as RegistrationStartArgs['level'] };
  }
  // 受注の後の 3 つの手（入金を読み戻す・返信・納品）。形は、下の afterHandArgs。
  if (isAfterHand(hand)) return afterHandArgs(hand, value);
  // earn.proposal.send
  if (!exactKeys(value, ['source', 'posting', 'offer', 'priceYen', 'dueOn', 'text'])) return null;
  const { source, posting, offer, priceYen, dueOn, text } = value;
  if (typeof source !== 'string' || !Object.hasOwn(NOAH_HAND_SOURCES, source)) return null;
  if (typeof posting !== 'string' || !NOAH_HAND_SOURCES[source].posting.test(posting)) return null;
  if (typeof offer !== 'string' || !OFFER.test(offer)) return null;
  if (!Number.isSafeInteger(priceYen) || (priceYen as number) < 1 || (priceYen as number) > L.priceMaxYen) return null;
  if (!validDay(dueOn)) return null;
  if (typeof text !== 'string' || chars(text) < L.proposalMinChars || chars(text) > L.proposalMaxChars) return null;
  return { source, posting, offer, priceYen: priceYen as number, dueOn, text };
}

/** その手が向かう相手（委任状の範囲・相手の決まり・ブレーキを見る所）。 */
export function handDestination(hand: HandName, args: HandArgs): string {
  if (hand === 'registration.start') return (args as RegistrationStartArgs).destination;
  return (args as SourcesReadArgs | ProposalSendArgs).source;
}

/** 2 回出さないための鍵。読むだけの手は、鍵を作らない（null）。 */
export function handTarget(hand: HandName, args: HandArgs): { destination: string; targetKey: string } | null {
  if (handKind(hand) === 'read') return null;
  if (hand === 'registration.start') { const a = args as RegistrationStartArgs; return { destination: a.destination, targetKey: a.destination }; }
  if (isAfterHand(hand)) return afterHandTarget(hand, args as AfterHandArgs);
  const a = args as ProposalSendArgs;
  return { destination: a.source, targetKey: a.posting };
}

/** 引数の SHA-256（手の記録に置くのは、これだけ。引数そのものは置かない）。 */
export async function handArgsDigest(hand: string, args: unknown): Promise<string> {
  return sha256(JSON.stringify([hand, canonical(args)]));
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (object(value)) return Object.fromEntries(Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((k) => [k, canonical(value[k])]));
  return value;
}
export async function sha256(text: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------------- 受注の後の手（入金を読み戻す・返信・納品。W-noah-job-fetch-3） ----------------
export type AfterHandName = 'earn.payment.readback' | 'earn.reply.send' | 'earn.delivery.submit';
export const isAfterHand = (hand: unknown): hand is AfterHandName => hand === 'earn.payment.readback' || hand === 'earn.reply.send' || hand === 'earn.delivery.submit';
/**
 * order は受注の番号。応募した募集の番号と同じ物を使う（売り場の表の posting の形。応募から着金まで、1 つの仕事を 1 つの番号で追う）。
 * message は相手の文の番号（売り場が付けた番号）。version は納品物の版（直したら、次の番号）。
 */
export type OrderPaymentArgs = { source: string; order: string };
export type ReplySendArgs = { source: string; order: string; message: string; text: string };
export type DeliverySubmitArgs = { source: string; order: string; version: number; text: string };
export type AfterHandArgs = PaymentReadbackArgs | OrderPaymentArgs | ReplySendArgs | DeliverySubmitArgs;
/** 入金を読み戻す手の 2 つの頼みを見分ける、ただ 1 つの所。true は、受注を指す頼み（売り場の入金の記録と、口座の着金を照らす）。 */
export const readsOrderPayment = (args: HandArgs): args is OrderPaymentArgs => typeof (args as Partial<OrderPaymentArgs>).order === 'string';
/** 相手（売り場）に触れず、Noah の中の記録だけを読む頼みか。失敗しても、相手の害（自動のブレーキ）に数えない。受注を指す入金の頼みは、売り場の記録を読むので、数える。 */
export const handReadsInside = (hand: HandName, args: HandArgs): boolean => NOAH_INSIDE_HANDS.includes(hand) && !readsOrderPayment(args);
/** 文の長さと版の上限（候補）。 */
export const NOAH_AFTER_ARG_LIMITS = Object.freeze({ replyMaxChars: 2000, deliveryMaxChars: 8000, versionMax: 99 });
/** 相手の文の番号。2 回出さない鍵に入るので、決まった形だけ（合わない物は、直さずに拒む）。 */
const AFTER_MESSAGE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/u;
function afterHandArgs(hand: AfterHandName, value: Record<string, unknown>): AfterHandArgs | null {
  const { source, order } = value;
  // 募集を読める売り場（応募の手が出せる売り場）だけ。受注の番号は、その売り場の募集の番号の形だけ。
  if (typeof source !== 'string' || !Object.hasOwn(NOAH_HAND_SOURCES, source)) return null;
  // 受注を指さない入金の頼み。鍵ごと無い時だけで、空や形の合わない order は、直さずに拒む。
  if (hand === 'earn.payment.readback' && !Object.hasOwn(value, 'order')) return exactKeys(value, ['source']) ? { source } : null;
  if (typeof order !== 'string' || !NOAH_HAND_SOURCES[source].posting.test(order)) return null;
  if (hand === 'earn.payment.readback') return exactKeys(value, ['source', 'order']) ? { source, order } : null;
  const text = value.text;
  if (typeof text !== 'string' || !text.trim()) return null;
  if (hand === 'earn.reply.send') {
    if (!exactKeys(value, ['source', 'order', 'message', 'text'])) return null;
    if (typeof value.message !== 'string' || !AFTER_MESSAGE.test(value.message) || chars(text) > NOAH_AFTER_ARG_LIMITS.replyMaxChars) return null;
    return { source, order, message: value.message, text };
  }
  // earn.delivery.submit
  if (!exactKeys(value, ['source', 'order', 'version', 'text'])) return null;
  const version = value.version;
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1 || version > NOAH_AFTER_ARG_LIMITS.versionMax || chars(text) > NOAH_AFTER_ARG_LIMITS.deliveryMaxChars) return null;
  return { source, order, version, text };
}
/** 受注の後の手の、2 回出さない鍵の中の番号。返信は相手の文の番号、納品は納品物の版。入金は鍵を作らない（読むだけ）。 */
export function afterItemKey(hand: AfterHandName, args: AfterHandArgs): string | null {
  if (hand === 'earn.reply.send') return (args as ReplySendArgs).message;
  if (hand === 'earn.delivery.submit') return String((args as DeliverySubmitArgs).version);
  return null;
}
/** 返信は（受注の番号・相手の文の番号）、納品は（受注の番号・納品物の版）。同じ鍵の 2 回目は、門が前の結果を返す。 */
function afterHandTarget(hand: AfterHandName, args: AfterHandArgs): { destination: string; targetKey: string } | null {
  const item = afterItemKey(hand, args);
  return item === null ? null : { destination: args.source, targetKey: `${(args as ReplySendArgs | DeliverySubmitArgs).order}:${hand === 'earn.reply.send' ? 'm' : 'v'}:${item}` };
}

// ---------------- 設計の手 ----------------
/**
 * その手が、今つながっているか（実行する役があり、設定が開いているか）。台帳の status（ready）は「コードがある」で、「使える」ではない。
 * 正本は lib/noah-hands-server.ts の noahHandConnected。つながっていない手は、画面で「予定」と出し、新しい設計と委任状では選べない。
 */
export type HandConnected = (hand: HandName) => boolean;
/**
 * 設計の `hands` を読む。undefined は「手が無い」（undefined を返す。`hands: []` を足さない）。
 * 4 つまで・ready の手だけ・重なりなし。台帳の順に並べる。合わない時は null。
 * connected は、新しい設計を受ける所だけが渡す（つながっていない手が 1 つでもあれば null）。もう保存してある設計を読む時は渡さない（つなぎ方が変わっても、設計は読める）。
 */
export function designHands(value: unknown, connected?: HandConnected): HandName[] | undefined | null {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > NOAH_HANDS_LIMITS.handsPerDesign) return null;
  if (!value.every(handReady) || new Set(value).size !== value.length) return null;
  if (connected && !value.every(connected)) return null;
  if (!value.length) return undefined;
  return NOAH_HAND_NAMES.filter((name) => value.includes(name));
}

/** 設計が求めた手のうち、まだ予定（planned）の手。動かす前に止めて、どの手が無いかを出すために使う。 */
export function plannedHands(value: unknown): HandName[] {
  return Array.isArray(value) ? NOAH_HAND_NAMES.filter((name) => value.includes(name) && !handReady(name)) : [];
}

/**
 * 設計の digest（委任状に同意した時の設計と、今の設計が同じか）。
 * 棚の記録（shelf）と、クラウドが選んだモデル（model）と、試験に通ったかの印（trial）は、モデルに渡す設計ではないので入れない。
 */
export async function handDesignDigest(plan: Record<string, unknown>): Promise<string> {
  const { model: _model, shelf: _shelf, trial: _trial, ...design } = plan;
  return sha256(JSON.stringify(canonical(design)));
}

// ---------------- 委任状 ----------------
export type HandMandate = {
  id: string; ownerId: string; agentId: string; designDigest: string; hands: HandName[]; level: HandLevel;
  /** 同意した時の相手の ID の一覧。future は、同意の後に運営が足した相手の扱い。 */
  destinations: string[]; future: 'ask' | 'auto'; sendsPerDay: number; signupsPerMonth: number; mode: 'auto' | 'confirm';
  acks: { destination: string; version: string }[]; textVersion: string; agreedAt: number; expiresAt: number; revokedAt: number | null;
  /** True when expiresAt uses the durable until-revoked sentinel below. */
  permanent?: boolean;
};

/** SQLite-safe timestamp sentinel for an owner-approved mandate that has no automatic expiry. */
export const NOAH_MANDATE_UNTIL_REVOKED = Number.MAX_SAFE_INTEGER;

/** 登録先の項目から、要る段を決める（lib/noah-profile-contract.ts の group）。値は読まない。 */
export function registrationFieldLevel(profileField: string | undefined): HandLevel {
  if (!profileField) return 'none';
  if (profileField === 'identityDocument' || profileField === 'identityExpiry') return 'document';
  if (profileField.startsWith('bank')) return 'payout';
  return 'contact';
}
export function maxLevel(levels: readonly HandLevel[]): HandLevel {
  return levels.reduce<HandLevel>((top, level) => (handLevelRank(level) > handLevelRank(top) ? level : top), 'none');
}

/**
 * 数える幅。応募・返信・納品は「直前の 24 時間」（手ごとに別々に数える）、新しい登録は「直前の 30 日」で、本人と Agent ごとに数える。
 * 地域の日や月で区切らない（本人が地域を変えるだけで、数をやり直せないように）。委任状を作り直しても、数は戻らない。
 */
export const HAND_SEND_WINDOW_MS = 24 * 3_600_000;
export const HAND_SIGNUP_WINDOW_MS = 30 * 86_400_000;
export const handWindows = (now: number) => ({ sendsSince: now - HAND_SEND_WINDOW_MS, signupsSince: now - HAND_SIGNUP_WINDOW_MS });
/** 返信と納品の、直前の 24 時間の上限（候補）。応募の数（委任状の sendsPerDay）とは別に、手ごとに数える。 */
export const NOAH_AFTER_DAY_LIMITS = Object.freeze({ 'earn.reply.send': 30, 'earn.delivery.submit': 10 });
/** 外へ出す手 1 つの、直前の 24 時間の上限。返信と納品は上の数、応募は委任状の数。 */
export const handDayLimit = (hand: HandName, sendsPerDay: number): number => (hand === 'earn.reply.send' || hand === 'earn.delivery.submit' ? NOAH_AFTER_DAY_LIMITS[hand] : sendsPerDay);
/** 読んだ募集に応募してよい日数。 */
export const NOAH_HAND_POSTING_DAYS = 14;
/** 期限（同意した時から n か月）。 */
export const handMonthsLater = (ms: number, months: number) => { const d = new Date(ms); d.setUTCMonth(d.getUTCMonth() + months); return d.getTime(); };

// ---------------- v2 の文に入れる一覧 ----------------
/** v2 の文の「使える手の一覧」の行。 */
export function handPromptLines(hands: readonly HandName[]): string[] {
  return hands.filter(handReady).map((hand) => `- ${hand}: ${NOAH_HAND_LEDGER[hand].prompt} Arguments: ${NOAH_HAND_LEDGER[hand].args}`);
}
