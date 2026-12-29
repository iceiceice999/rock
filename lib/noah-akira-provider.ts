/**
 * アキラ決済の、決済の会社の型（W-noah-payments-2。決まり: R-noah-payments-02・06・09）。
 *
 * 線は、現金の出し入れで切る（R-noah-payments-09）。会社に頼むのは、下の 5 つだけ。帳簿の行・分け方・手数料の持ち方は、自前の側
 * （noah-akira-store・noah-akira・noah-akira-collect・noah-akira-payout）で決め、この型の実装には書かない。
 * 本番で使う会社は、まだ無い。Stripe の実装は、型の 1 つの見本と試験のために残し、本番では使わない（R-noah-payments-02）。
 * 会社との契約が済むまで、本物のお金を動かす機能は開けない（R-noah-payments-06）。
 *
 * 集金（noah-akira-collect）・払い出し（noah-akira-payout）・入口（noah-akira-api）は、この型だけを見る。会社の名前・番号の形・通知の形は、
 * 型の実装（今は lib/noah-akira-stripe.ts の 1 つ）の中に閉じる。会社を替える時は、実装を 1 つ足して、akiraProviderFor の行を替える。
 * 帳簿（noah-akira-store）の行は、どの会社でも同じ。
 * 会社を替える前に、2 つの準備が要る（まだ無い）。保存した番号（顧客・支払い方法・集金）がどの会社の物かを分ける列と、支払い方法の登録し直し。
 * 前の会社の番号は、新しい会社では読めない。
 *
 * - 請求する: ensureCustomer・setupCheckout・createPayment・confirmOffSession・payCheckout・capturePayment
 * - 預かる: 集めたお金は、渡すまで決済の会社の残高にある。readPayment・readCheckout・readSetup で読み直す
 * - 渡す: accountReady・transfer・findTransfers・readTransfer
 * - 返す: refund・cancelPayment・expireCheckout・readDispute
 * - 結果を受け取る: verifyNotice（署名）・readNotice（会社ごとの知らせを、同じ形に直す）
 *
 * お金は、通貨の印と、最小の単位の整数で持つ（円は 1 円、ドルは 1 セント）。帳簿の表は今、円だけを受け付ける（表の CHECK）。
 * 通貨の印を必ず付けるのは、円とドルの額を取り違えないため。帳簿と違う通貨の答えは、入金にしない（R-company-role-06・R-company-role-09）。
 *
 * 帳簿の道の名前（stripe_card・stripe_bank・stripe_connect。lib/noah-akira.ts の AKIRA_RAILS）は、表の CHECK にある昔からの名前。
 * 意味は「カード」「銀行振込」「受取先への送金」で、会社の名前としては読まない。会社が 1 つ増えて、どの会社の行かを分ける時は、列を足す。
 */
import type { AkiraRealm } from './noah-akira.ts';

export type AkiraCurrency = 'jpy' | 'usd';
/** 今の帳簿の通貨。noah_akira_lines の currency の CHECK と同じ。 */
export const AKIRA_LEDGER_CURRENCY = 'jpy' as const satisfies AkiraCurrency;
/** 通貨の印と、最小の単位の整数。 */
export type AkiraMoney = { currency: AkiraCurrency; amountMinor: number };

/** 帳簿の額を、決済の会社へ渡す形にする。 */
export function akiraLedgerMoney(amountMinor: number): AkiraMoney {
  return { currency: AKIRA_LEDGER_CURRENCY, amountMinor };
}

/** 決済の会社の答えが、帳簿の額と同じか。通貨が違えば、数が同じでも違う物。 */
export function akiraSameMoney(money: AkiraMoney, ledgerMinor: number): boolean {
  return money.currency === AKIRA_LEDGER_CURRENCY && money.amountMinor === ledgerMinor;
}

/** status は succeeded・processing・requires_action・canceled だけを見て決める。ほかの文字は「まだ分からない」と扱う。 */
export type AkiraProviderPayment = AkiraMoney & {
  id: string;
  status: string;
  receivedMinor: number;
  /** 仮売上のうち、まだ確定できる額（買い切り。task 219）。仮売上でない時は 0。 */
  capturableMinor: number;
  livemode: boolean;
  statementId: string | null;
  realm: AkiraRealm | null;
  attempt: number | null;
  /** 決済の実費（この支払いと同じ通貨の額）。まだ読めない時と、ほかの通貨の時は null。 */
  feeMinor: number | null;
  refundedMinor: number;
  disputed: boolean;
  chargeRef: string | null;
  /** 決めた印だけ（会社の文を入れない）。失敗していない時は null。 */
  failure: string | null;
};
export type AkiraProviderTransfer = AkiraMoney & { id: string; destination: string | null; reversed: boolean };
/** currency は amountMinor と feeMinor の両方の通貨。この通貨と読めない額は null にする。 */
export type AkiraProviderDispute = {
  id: string; status: string; currency: AkiraCurrency; amountMinor: number | null; paymentRef: string | null; statementId: string | null; feeMinor: number | null;
};

/** 会社ごとの知らせを直した、同じ形。中身は信じない（番号で読み直して決める。R1）。 */
export type AkiraNotice =
  | { kind: 'payment'; livemode: boolean; statementId: string }
  | { kind: 'dispute_opened' | 'dispute_closed'; livemode: boolean; disputeRef: string };

type Attempt = { statementId: string; attempt: number };

export interface AkiraProvider {
  /** 帳簿の actor に残す、会社の印。 */
  readonly id: string;
  readonly realm: AkiraRealm;
  /** 戻り先の URL の中で、会社が登録の番号に置き換える印。 */
  readonly setupReturnToken: string;
  /** 戻ってきた登録の番号が、この会社の番号の形か。 */
  acceptsSetupRef(value: string): boolean;

  ensureCustomer(ownerScope: string): Promise<string>;
  setupCheckout(input: { customer: string; ownerScope: string; round: number; returnTo: string }): Promise<{ sessionRef: string; url: string }>;
  readSetup(sessionRef: string): Promise<{ complete: boolean; customer: string | null; methodRef: string | null; label: string | null; paymentMark: string | null }>;
  createPayment(input: Attempt & AkiraMoney & { customer: string; methodRef: string }): Promise<string>;
  confirmOffSession(input: Attempt & { paymentRef: string }): Promise<void>;
  payCheckout(input: Attempt & AkiraMoney & {
    customer: string | null; label: string; save: boolean; returnTo: string; bank?: boolean;
    /** 真の時は、仮売上だけをする（capturePayment で確定するまで、お金は動かない）。 */
    hold?: boolean;
  }): Promise<{ sessionRef: string; url: string }>;
  /** 仮売上を確定する。答えは、呼んだ側が readPayment で読み直して決める。 */
  capturePayment(input: Attempt & AkiraMoney & { paymentRef: string }): Promise<void>;
  cancelPayment(input: Attempt & { paymentRef: string }): Promise<void>;
  expireCheckout(input: Attempt & { sessionRef: string }): Promise<void>;
  readPayment(paymentRef: string): Promise<AkiraProviderPayment>;
  readCheckout(sessionRef: string): Promise<{ status: string; paymentRef: string | null; statementId: string | null; /** まだ開いている画面の URL。閉じた時は null。 */ url: string | null }>;

  refund(input: AkiraMoney & { lineId: string; paymentRef: string }): Promise<{ refundRef: string; status: string }>;
  readDispute(disputeRef: string): Promise<AkiraProviderDispute>;

  accountReady(accountRef: string): Promise<boolean>;
  /** 会社がはっきり断った時だけ、status 422 の誤りを投げる。ほかの誤りは「分からない」。 */
  transfer(input: AkiraMoney & { payoutId: string; attempt: number; destination: string }): Promise<AkiraProviderTransfer>;
  findTransfers(input: { payoutId: string; attempt: number }): Promise<AkiraProviderTransfer[]>;
  readTransfer(transferRef: string): Promise<AkiraProviderTransfer>;

  /** 署名を確かめた知らせを、同じ形に直す。使わない知らせは null。 */
  readNotice(event: unknown): AkiraNotice | null;
}

/** 知らせの署名を確かめる。違えば投げる。鍵の部品が無くても（入口が閉じていても）使えるように、型の外に置く。 */
export type AkiraNoticeVerifier = (raw: string, headers: Headers, secret: string) => Promise<void>;
