/**
 * 受注の後の 3 つの手（入金を読み戻す・返信・納品）の決まり（W-noah-job-fetch-3。作る順は 入金 → 返信 → 納品）。
 * ここは通信しない。置くのは、数・送り方の決め方・返信の範囲の見分け方・着金の照らし方・外から渡す役の形だけ。
 * - 受注の番号は、応募した募集の番号と同じ物を使う（応募から着金まで、1 つの仕事を 1 つの番号で追う）。応募を送った記録が無い番号では、何もしない。
 * - 送り方は、売り場の表（lib/noah-hands.ts の NOAH_VENUES）と売り場の印（lib/noah-business.ts の NOAH_ACCOUNTS）の両方から決める。2 つが違う時は、厳しい方に従う。
 *   Noah が自分で送るのは、表が「クラウドから送ってよい」（api・allowed）で、印にもその操作を許す文があり、売り場の公式の口がつながっている時だけ。
 *   それ以外は、文を作るだけで、本人が売り場の頁を開いて送る。印が forbidden の操作（ココナラの返信など）も、こちら。
 * - 着金は、売り場の入金の記録と、本人の口座の着金が合った時だけ「照合済み」にする。合わない時・決められない時は、何も置かない。お金は動かさない。
 */
import { NOAH_ACCOUNTS, noahEarnRule, type NoahAccount, type NoahEarnOp, type NoahEarnRule } from './noah-business.ts';
import type { HandRuleVerdict } from './noah-hand-gate.ts';
import { NOAH_AFTER_DAY_LIMITS, NOAH_VENUES, isAfterHand, venueSendMode, type HandName, type NoahVenue } from './noah-hands.ts';
import { orderPersonHold } from './sky-gig-desk.ts';

/** 数は全部ここに置く。どれも候補（変えるのは本人）。 */
export const NOAH_AFTER_LIMITS = Object.freeze({
  /** 1 人の 1 つの Agent が、直前の 24 時間に出せる返信と納品（門と同じ数。1 件を表に足す文でも、もう一度見る）。 */
  repliesPerDay: NOAH_AFTER_DAY_LIMITS['earn.reply.send'],
  deliveriesPerDay: NOAH_AFTER_DAY_LIMITS['earn.delivery.submit'],
  /** 本人が送るのを待つ時間。過ぎた物は、送らずに閉じる。 */
  ownerWaitMs: 72 * 3_600_000,
  /** 結果が分からない時に、売り場の記録で確かめる間（1 分・5 分・30 分。3 回まで）。 */
  checkDelaysMs: [60_000, 5 * 60_000, 30 * 60_000] as readonly number[],
  /** 送っている途中のまま、これだけ過ぎた行は、結果が分からない物として確かめる。 */
  sendingStaleMs: 10 * 60_000,
  /** 売り場の口の 1 回の返事を待つ時間。過ぎたら、分からない物として扱う（送り直さない）。 */
  deskTimeoutMs: 10_000,
  /** 見回りが、売り場の記録を同時に確かめる数。 */
  deskParallel: 10,
  /** 売り場の全員を休ませる条件: この時間の中に、違う本人がこの人数以上、3 回確かめても分からず、届いた物が 0（続く時間は NOAH_HANDS_LIMITS.venueRestMs）。 */
  venueDownWindowMs: 60 * 60_000,
  venueDownOwners: 3,
  /** 売り場が払い出した日から、口座に入るまでに待つ日数。 */
  depositDays: 14,
  /** 納品の検収で、合格の条件に要る語（「〇〇」を含む、の〇〇）の数。これより少ない条件は、途中の物や別の物でも通るので、合格にしない。 */
  acceptanceWords: 2,
  sweepRows: 50,
  ownerRows: 30,
  paymentRows: 30,
});

export type AfterKind = 'reply' | 'delivery';
export const AFTER_KIND_HAND: Readonly<Record<AfterKind, HandName>> = Object.freeze({ reply: 'earn.reply.send', delivery: 'earn.delivery.submit' });
export const AFTER_KIND_OP: Readonly<Record<AfterKind, NoahEarnOp>> = Object.freeze({ reply: 'reply', delivery: 'deliver' });
/** auto: Noah が売り場の公式の口から送る。owner: 文を作るだけで、本人が送る。 */
export type AfterWay = 'auto' | 'owner';
/**
 * 本人が送る事になった理由の印。
 * rule_forbidden: 印に、自動を禁じる文がある。rule_unknown: 印が無い。rule_silent: 印に、許す文が無い。venue_manual: 表が「本人が送る」。
 * owner_confirm: 表が「本人が 1 件ずつ確かめて押す」。owner_device: 表が「本人の端末から」（返信と納品を端末が送る部品は、まだ無い）。no_desk: 売り場の公式の口がつながっていない。
 * ask_price・ask_due・ask_personal: 値段の変更・納期の変更・個人の情報の話なので、本人に聞く。ask_person: 本人が要る条件（電話・面談など）が出てきた。
 * not_plain: 上のどれとも決められないが、受け取りの確認だけの文ではない（下の plainReceipt）。
 * message_unread: 相手の文を読めなかったので、範囲を確かめられない。send_failed: 売り場が受け付けなかった。not_delivered: 売り場の記録に、2 回続けて無かった（届いていない）。まだ確かめている途中（unknown）の行に付いている時は、「前の 1 回は無かった」の意味。
 */
export type AfterWhy =
  | 'rule_forbidden' | 'rule_unknown' | 'rule_silent' | 'venue_manual' | 'owner_confirm' | 'owner_device' | 'no_desk'
  | 'ask_price' | 'ask_due' | 'ask_personal' | 'ask_person' | 'not_plain' | 'message_unread' | 'send_failed' | 'not_delivered';
export const AFTER_WHYS: readonly AfterWhy[] = [
  'rule_forbidden', 'rule_unknown', 'rule_silent', 'venue_manual', 'owner_confirm', 'owner_device', 'no_desk',
  'ask_price', 'ask_due', 'ask_personal', 'ask_person', 'not_plain', 'message_unread', 'send_failed', 'not_delivered',
];
export type AfterItemState = 'sending' | 'waiting_owner' | 'sent' | 'failed' | 'unknown' | 'declined' | 'expired';

// ---------------- 送り方 ----------------
type VenueWay = Pick<NoahVenue, 'send' | 'terms' | 'account' | 'read'>;
/** 売り場の印の判定（本人の口）。印が無い売り場は unknown。 */
export function afterVenueStamp(venue: Pick<NoahVenue, 'account'>, op: NoahEarnOp, today: string, accounts: readonly NoahAccount[] = NOAH_ACCOUNTS): NoahEarnRule {
  const account = accounts.find((a) => a.id === venue.account);
  return account ? noahEarnRule(account, op, 'own', today) : 'unknown';
}
/**
 * 返信・納品の、実際の送り方。売り場の表と売り場の印の、厳しい方に従う。
 * acked は、本人が委任状で、その売り場の注意に同意しているか。desk は、その売り場の公式の口（送る・確かめる）がつながっているか。
 * auto になるのは、表が api（聞かずにクラウドから送ってよい）で、印がその操作を allowed にしていて、口がつながっている時だけ。
 */
export function afterSendWay(input: { venue: Pick<VenueWay, 'send' | 'terms'>; stamp: NoahEarnRule; acked: boolean; desk: boolean }): { way: AfterWay; why: AfterWhy | null } {
  const owner = (why: AfterWhy) => ({ way: 'owner' as const, why });
  if (input.stamp === 'forbidden') return owner('rule_forbidden');
  if (input.stamp === 'unknown') return owner('rule_unknown');
  const mode = venueSendMode(input.venue, input.acked);
  if (mode === 'owner-manual') return owner('venue_manual');
  if (mode === 'api-confirm') return owner('owner_confirm');
  if (mode === 'owner-device') return owner('owner_device');
  // 表は api。印に、その操作を許す文（新しい根拠）がある時だけ進む。silent と、会社の口だけに効く accepted は、進めない。
  if (input.stamp !== 'allowed') return owner('rule_silent');
  return input.desk ? { way: 'auto', why: null } : owner('no_desk');
}

/**
 * 門の 4 つ目の条件（相手の決まり）に渡す判定。受注の後の 3 つの手だけに答える（ほかの手は lib/noah-hands-rule.ts）。
 * 表に無い売り場と、機械で読まない売り場（read: none）は unknown（門で止まる）。
 * 表にある売り場は allowed。送る・送らないは、実行する役が afterSendWay で決める: 本人が送る時、Noah はその売り場へ何も送らない。
 * Noah が送る時は、表と印の両方に許す文がある。
 */
export function noahAfterHandRule(hand: HandName, destination: string, venues: Readonly<Record<string, Pick<NoahVenue, 'read'>>> = NOAH_VENUES): HandRuleVerdict {
  if (!isAfterHand(hand)) return 'unknown';
  const venue = Object.hasOwn(venues, destination) ? venues[destination] : null;
  return venue && venue.read !== 'none' ? 'allowed' : 'unknown';
}

// ---------------- 返信の範囲 ----------------
const flat = (text: string) => text.normalize('NFKC').replace(/\s+/gu, ' ');
const PRICE = /値段|価格|金額|料金|予算|報酬|値引|値下|値上|割引|増額|減額|追加(?:の)?(?:料金|費用|請求)|見積|お安く|安くし|\d\s*(?:円|万)|[¥$€]\s*\d|\b(?:price|pricing|budget|discount|cheaper|quote|refund|extra (?:fee|charge|cost))\b/iu;
const DUE = /納期|締め?切|期限|期日|前倒し|延長|延期|間に合|早めて|早くして|急ぎ|遅れ|いつまで|\b(?:deadline|due date|extension|extend|postpone|delay(?:ed)?|sooner|rush|by (?:tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/iu;
const PERSONAL = /電話番号|携帯番号|住所|本名|氏名|フルネーム|生年月日|年齢|連絡先|メール(?:アドレス)?|\be-?mail\b|\bLINE\b|ライン(?:の)?(?:ID|交換)|口座|個人情報|マイナンバー|顔写真|直接(?:の)?(?:取引|連絡|やり取り)|外部(?:の)?(?:連絡|サイト|ツール)|[\w.+-]+@[\w-]+\.[\w.-]+|https?:\/\/|www\.|\d{2,4}[-‐ー\s]\d{2,4}[-‐ー\s]\d{3,4}|\b(?:phone number|home address|real name|date of birth|contact (?:details|info(?:rmation)?)|whatsapp|telegram|skype|bank account|off[- ]platform)\b/iu;
/**
 * 自動で送ってよい形: 受け取りの確認だけの文。止める言葉を並べる形では、言い換え（「半額で」「明日までに」「Discord で」など）がすり抜けるので、送ってよい言い方だけを並べる。
 * 文を「。」「、」や行で区切り、区切りの 1 つずつが、下のどれかに全部当たる時だけ true。1 つでも当たらなければ false（数字・日付・名前・約束・連絡先・通話の誘いは、どれにも当たらない）。
 * 聞いている文（？）は、いつも false。足す時は、約束・値段・日にち・本人の事を言わない言い方だけにする。
 */
const THANKS = '(?:(?:ご|お)?(?:連絡|返信|返事|確認|共有|回答|依頼|説明)(?:を|いただき|頂き|くださり|下さり|をいただき|を頂き|をくださり|を下さり)?|(?:どうも|誠に|本当に|早速))?(?:ありがとうございま(?:す|した)|有難うございま(?:す|した))';
const SEEN = '(?:(?:ご連絡|ご返信|内容|文|メッセージ|資料|素材|データ|条件)(?:を|は)?)?(?:確認(?:しました|いたしました|致しました|できました)|確かめました|受け取りました|拝見(?:しました|いたしました)|拝受しました)';
const RECEIPT_JA = new RegExp(`^(?:${[
  THANKS, SEEN, 'はい', '承知(?:しました|いたしました|致しました|です)?', '了解(?:です|しました|いたしました|致しました)?', 'かしこまりました', '(?:分|わ)かりました', '問題(?:ありません|ございません|ないです)',
  '(?:この|その)まま(?:作業を)?(?:進めます|続けます|お進めください|進めてください|お願いします|お願いいたします)', '(?:引き続き|今後とも|どうぞ|何卒)?よろしくお願い(?:します|いたします|致します|申し上げます)',
  'お世話になっております', 'お疲れ様です', '採用します',
].join('|')})$`, 'u');
const RECEIPT_EN = new RegExp(`^(?:${[
  '(?:many )?thanks?(?: you)?(?: (?:so|very) much| a lot)?(?: for (?:your|the) (?:message|reply|update|confirmation|note))?', 'hi|hello', 'ok(?:ay)?|got it|understood|noted|received|confirmed|great|perfect|sounds good|looks good|no problem',
  "(?:i(?: have|'ve)? )?(?:received|read|checked|reviewed|confirmed|got) (?:it|this|(?:your|the) (?:message|note|update|details|files?))", '(?:the|your) (?:outline|draft|result|table|file|list|work) looks (?:good|fine|great)',
  '(?:please )?(?:continue|proceed|go ahead)(?: as (?:is|agreed|planned))?', "i(?: will|'ll) (?:continue|proceed)(?: as (?:is|agreed|planned))?", "i(?: will|'ll) follow the (?:guidelines?|outline|instructions?)",
].join('|')})$`, 'iu');
export function plainReceipt(text: string): boolean {
  const whole = text.normalize('NFKC').replace(/[’‘]/gu, "'");
  if (/[?？]/u.test(whole)) return false;
  const parts = whole.split(/[。、.,!\n\r]+/u).map((part) => part.replace(/\s+/gu, ' ').trim()).filter(Boolean);
  return parts.length > 0 && parts.every((part) => RECEIPT_JA.test(part) || RECEIPT_EN.test(part));
}
/**
 * 返信が、委任状の範囲の外か。相手の文（clientText）と、作った返信（replyText）の両方を見る。
 * 自動で送ってよい（null）のは、両方が、受け取りの確認だけの文（plainReceipt）の時だけ。それ以外は、本人に回す印を返す。
 * 値段の変更（price）・納期の変更（due）・個人の情報（personal）・本人が要る条件（person。電話・面談など）は、本人に見せる理由を分けるための見分けで、これだけで送る・送らないを決めない。
 */
export function replyOutOfScope(clientText: string, replyText: string): 'ask_price' | 'ask_due' | 'ask_personal' | 'ask_person' | 'not_plain' | null {
  const both = `${flat(clientText)}\n${flat(replyText)}`;
  if (PERSONAL.test(both)) return 'ask_personal';
  if (PRICE.test(both)) return 'ask_price';
  if (DUE.test(both)) return 'ask_due';
  if (orderPersonHold([clientText, replyText])) return 'ask_person';
  return plainReceipt(clientText) && plainReceipt(replyText) ? null : 'not_plain';
}

// ---------------- 着金の照らし方 ----------------
/** 売り場の入金の記録（その受注の払い出し）。reference は売り場が付けた番号。grossYen = feeYen + netYen。paidOn は売り場が払い出した日。 */
export type VenuePayout = { reference: string; grossYen: number; feeYen: number; netYen: number; paidOn: string };
/** 本人の口座の着金。reference は銀行の取引の番号。postedOn は口座に入った日。 */
export type BankDeposit = { reference: string; amountYen: number; postedOn: string };
const REFERENCE = /^[A-Za-z0-9_-]{1,100}$/u;
const yen = (value: unknown, min: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= 1_000_000_000;
export const validDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value;
};
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
/** 形の合う入金の記録だけを通す（外から来た値を、そのまま信じない）。 */
export function validPayout(value: unknown, today: string): VenuePayout | null {
  const p = value as Partial<VenuePayout> | null;
  if (!p || typeof p !== 'object' || typeof p.reference !== 'string' || !REFERENCE.test(p.reference)) return null;
  if (!yen(p.grossYen, 1) || !yen(p.feeYen, 0) || !yen(p.netYen, 1) || p.grossYen !== p.feeYen + p.netYen) return null;
  if (!validDay(p.paidOn) || p.paidOn > today) return null;
  return { reference: p.reference, grossYen: p.grossYen, feeYen: p.feeYen, netYen: p.netYen, paidOn: p.paidOn };
}
export function validDeposit(value: unknown, today: string): BankDeposit | null {
  const d = value as Partial<BankDeposit> | null;
  if (!d || typeof d !== 'object' || typeof d.reference !== 'string' || !REFERENCE.test(d.reference)) return null;
  if (!yen(d.amountYen, 1) || !validDay(d.postedOn) || d.postedOn > today) return null;
  return { reference: d.reference, amountYen: d.amountYen, postedOn: d.postedOn };
}
export type ReconcileResult =
  | { state: 'reconciled'; deposit: BankDeposit }
  /** waiting: 合う着金が、まだ無い。ambiguous: 同じ額の着金が 2 つ以上あり、どれかを決められない（付けない）。 */
  | { state: 'waiting' | 'ambiguous' };
/**
 * 売り場の入金の記録 1 つに、口座の着金を照らす。合うのは、額が売り場の払い出しの額と同じで、払い出した日から depositDays 日の内に入った着金。
 * deposits には、もう別の受注に付いた着金を入れない（呼ぶ側が外す）。合う物がちょうど 1 つの時だけ、照合済みにする。
 */
export function reconcilePayment(payout: VenuePayout, deposits: readonly BankDeposit[], today: string): ReconcileResult {
  const from = dayMs(payout.paidOn), until = from + NOAH_AFTER_LIMITS.depositDays * 86_400_000;
  const seen = new Set<string>();
  const fit = deposits.filter((d) => {
    if (seen.has(d.reference)) return false;
    seen.add(d.reference);
    const at = dayMs(d.postedOn);
    return d.amountYen === payout.netYen && at >= from && at <= until && d.postedOn <= today;
  });
  if (fit.length === 1) return { state: 'reconciled', deposit: fit[0] };
  return { state: fit.length ? 'ambiguous' : 'waiting' };
}

/**
 * 番号の印を作る関数（HMAC-SHA256）。鍵は 16 進 64 文字（手の鍵 NOAH_HANDS_KEY）。鍵が正しくない時は null。
 * 着金の番号は短くて総当たりできるので、鍵の無いハッシュにはしない。scope は、着金なら本人、売り場の入金の記録なら売り場。
 */
export function afterDigester(keyHex: string | undefined): ((kind: 'payout' | 'deposit', scope: string, reference: string) => Promise<string>) | null {
  if (typeof keyHex !== 'string' || !/^[0-9a-f]{64}$/u.test(keyHex)) return null;
  const bytes = Uint8Array.from(keyHex.match(/../gu) ?? [], (pair) => Number.parseInt(pair, 16));
  let key: Promise<CryptoKey> | null = null;
  return async (kind, scope, reference) => {
    key ??= crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = await crypto.subtle.sign('HMAC', await key, new TextEncoder().encode(['noah-hand-after-v1', kind, scope, reference].join('\0')));
    return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
  };
}

/**
 * 照合が済んだ着金 1 つを、成果と採点へ渡す形にする（採点の台帳 lib/noah-proposal-scoring.ts の setOutcome の income と、同じ形の金額）。
 * venue は売り場の印の ID、postingRef は応募した募集の番号。reconciled はいつも true（照合していない物は、ここに来ない）。試算・見込みは入れない。
 */
export type AfterPaymentOutcome = {
  venue: string; source: string; postingRef: string; outcome: 'hired'; reconciled: true;
  income: { minor: number; currency: 'JPY' }; grossMinor: number; feeMinor: number; receivedOn: string; at: string;
};
export function afterPaymentOutcome(p: { source: string; order: string; grossYen: number; feeYen: number; bankYen: number; postedOn: string; reconciledAt: number }, venues: Readonly<Record<string, Pick<NoahVenue, 'account'>>> = NOAH_VENUES): AfterPaymentOutcome {
  return {
    venue: Object.hasOwn(venues, p.source) ? venues[p.source].account : p.source, source: p.source, postingRef: p.order, outcome: 'hired', reconciled: true,
    income: { minor: p.bankYen, currency: 'JPY' }, grossMinor: p.grossYen, feeMinor: p.feeYen, receivedOn: p.postedOn, at: new Date(p.reconciledAt).toISOString(),
  };
}

// ---------------- 外から渡す役 ----------------
/**
 * 売り場の公式の口（受注の後）。外との通信は、ここに渡す関数でだけ行う（試験では偽物を渡す）。売り場 1 つに 1 つ。
 * 今つながっている口は 0（増やす作業は W-noah-job-fetch-2・13）。口が無い売り場では、返信と納品は本人が送り、入金は読めない。
 */
export type AfterDesk = {
  /** その受注の、売り場の入金の記録。まだ払い出されていなければ null。読むだけ。 */
  payout?: (ownerId: string, order: string) => Promise<unknown>;
  /** 相手の文 1 つ（返信の前に読む）。無ければ null。 */
  message?: (ownerId: string, order: string, message: string) => Promise<{ text: string } | null>;
  /** 返信・納品を 1 回送る。key は 2 回出さない鍵（売り場の側でも、同じ鍵の 2 回目を受けない）。分からない時は unknown を返す（送り直さない）。 */
  send?: (input: { ownerId: string; kind: AfterKind; order: string; item: string; text: string; key: string }) => Promise<'sent' | 'failed' | 'unknown'>;
  /** 送った物が売り場の記録にあるかを確かめる（送らない）。absent は、確かに無い。 */
  receipt?: (input: { ownerId: string; kind: AfterKind; order: string; item: string; key: string }) => Promise<'sent' | 'absent' | 'unknown'>;
};
/** 売り場の口の返事を、決めた時間だけ待つ。過ぎたら例外（呼ぶ側が、分からない物として扱う）。1 件が返らなくても、残りを進めるため。 */
export async function deskAnswer<T>(work: () => Promise<T>, timeoutMs: number = NOAH_AFTER_LIMITS.deskTimeoutMs): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('desk-timeout')), timeoutMs); })]);
  } finally { clearTimeout(timer); }
}
/** 自動で送るのに要る 3 つ（相手の文を読む・送る・確かめる）がそろった口か。返信は相手の文も読む。 */
export const afterDeskSends = (desk: AfterDesk | null | undefined, kind: AfterKind): boolean => !!desk?.send && !!desk.receipt && (kind !== 'reply' || !!desk.message);
/** 本人の口座の着金を読む役（読むだけ）。from・to は YYYY-MM-DD。 */
export type AfterBank = { deposits: (ownerId: string, range: { from: string; to: string }) => Promise<unknown> };
/**
 * Jev の検収（納品の前）。判定するのは Jev で、作った Agent ではない（AGENTS.md §7）。pass の時だけ納める。
 * unknown は「合格の条件を機械で読めない・確かめられない」で、合格にしない。
 */
export type AfterJev = (input: { ownerId: string; agentId: string; source: string; order: string; version: number; text: string }) => Promise<'pass' | 'fail' | 'unknown'>;

/** 手の記録と出来事に入れる、公開してよい短い文（相手の文・返信の文・納品物・番号は入れない）。 */
export const AFTER_TEXT = Object.freeze({
  noProposal: 'この募集には、応募を送った記録がありません。何もしていません。',
  setup: '保存先の準備ができていません。何もしていません。',
  cap: '直前の 24 時間の数の上限です。何もしていません。',
  duplicate: '同じ物が、もう在ります。2 回は出しません。',
  ownerReply: '返信の文を作りました。本人が売り場の頁を開いて送ります。まだ相手には届いていません。',
  ownerDelivery: 'Jev の検収を通りました。本人が売り場の頁を開いて納めます。まだ相手には届いていません。',
  sentReply: '返信を 1 回送りました。',
  sentDelivery: 'Jev の検収を通った物を、1 回納めました。',
  sendFailed: '売り場が受け付けませんでした。送り直していません。文は、本人が送る一覧に入れました。',
  unknown: '結果を確かめられませんでした。送り直していません。売り場の記録で確かめます。',
  jevFail: 'Jev の検収を通りませんでした。納めていません。直して、新しい版の番号で出してください。',
  jevUnknown: 'Jev が、合格の条件を機械で確かめられませんでした。合格にしていません。納めていません。',
  noDesk: 'この売り場の入金の記録は、まだ読めません。',
  readFailed: '入金の記録を読めませんでした。',
});
