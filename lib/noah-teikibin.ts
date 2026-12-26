/**
 * 定期便の台帳の、通信も保存もしない部分（task 124。仕様: docs/noah/spec-124-teikibin-ledger.md）。
 *
 * - 切り替えの読み方（NOAH_TEIKIBIN・NOAH_TEIKIBIN_KEY）、月の扱い（日本時間の暦の月）、入力の検査。
 * - 受け取り番号と、確かめた身元の鍵（HMAC。生の口座番号・回線番号は残さない）。
 * - 締めの計算。分け方は lib/sky-company-order.ts の settleCompanyOrder を、その月の合計で 1 回呼ぶ（新しい式は作らない）。
 *   その後に、有料の差し引き（等分が値段以上の時だけ）と、渡し方（現金か定期便か）を決める。
 * - お金は送らない。振込は運営が行い、台帳には結果だけを書く（AGENTS.md §6）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_VENUES } from './noah-hands.ts';
import {
  basicIncomeCoverage,
  CompanyOrderError,
  settleCompanyOrder,
  type CompanyOrderSettlement,
} from './sky-company-order.ts';

export const TEIKIBIN_ENTRY_KINDS = ['income', 'refund', 'platform_fee', 'direct_cost', 'creator_share'] as const;
export type TeikibinEntryKind = (typeof TEIKIBIN_ENTRY_KINDS)[number];
export const TEIKIBIN_SOURCES = ['coconala', 'noah', 'cloud', 'ai', 'bank', 'other'] as const;
export type TeikibinSource = (typeof TEIKIBIN_SOURCES)[number];
/**
 * 入金の元（どこから来たお金か）。入金の記録に、必ず 1 つ付ける（R-noah-distribution-04）。
 * 会社が受け取ってよい 3 つだけ（R-noah-fees-02。完成した製品の代金・eSIM の利用料・丸ごとの売り買いが成立した時の手数料）。
 * 応援と寄付は、作った人へ渡る（R-noah-fees-04）ので、ここに入らない。本人の名義の仕事の入金・入会の時に払うお金、という種類も作らない。
 */
export const TEIKIBIN_ORIGINS = ['product_price', 'esim_fee', 'title_sale_fee'] as const;
export type TeikibinOrigin = (typeof TEIKIBIN_ORIGINS)[number];
export const TEIKIBIN_ORIGIN_LABELS: Record<TeikibinOrigin, string> = {
  product_price: '完成した製品の代金',
  esim_fee: 'eSIM の利用料',
  title_sale_fee: '丸ごとの売り買いの手数料',
};
/** 本人の名義で仕事を受ける売り場（lib/noah-hands.ts の表の、売り場の印の ID）。ここから入ったお金は本人の物で、定期便の元に入れない。 */
const PERSONAL_JOB_VENUES: ReadonlySet<string> = new Set(Object.values(NOAH_VENUES).map((venue) => venue.account));
/**
 * 本人の名義の仕事の入金らしい記録か（R-noah-distribution-04。受入の条件 5「1 件も入らない」）。
 * 通ってきた所が仕事の売り場の時と、番号の頭が仕事の売り場の時（例 `coconala:order-1`・`upwork_123`）。
 */
export const teikibinPersonalJobIncome = (source: string, reference: string): boolean =>
  PERSONAL_JOB_VENUES.has(source) || PERSONAL_JOB_VENUES.has(/^([a-z0-9-]+?)(?:-(?:requests|jobs))?[:_/ -]/u.exec(reference.normalize('NFKC').toLowerCase())?.[1] ?? '');
export const TEIKIBIN_CONTRIBUTION_KINDS = ['compute', 'judgment', 'referral'] as const;
export type TeikibinContributionKind = (typeof TEIKIBIN_CONTRIBUTION_KINDS)[number];
export const TEIKIBIN_METHODS = ['bank_account', 'esim_line'] as const;
export type TeikibinMethod = (typeof TEIKIBIN_METHODS)[number];
export const TEIKIBIN_FORMS = ['cash', 'goods'] as const;
export type TeikibinForm = (typeof TEIKIBIN_FORMS)[number];
export type TeikibinPayoutState = 'none' | 'pending' | 'held' | 'paid';
export type TeikibinGoodsState = 'none' | 'pending' | 'assigned';

/** 数の上限（仕様書の R17 と 8 章）。 */
export const TEIKIBIN_LIMITS = {
  /** 1 か月に等分を受けられる人の数。 */
  people: 5000,
  /** 1 か月の、種類ごとの記録（入金・費用）と、寄与の行の数。 */
  rows: 5000,
  /** 書き込みの本文の大きさ（byte）。 */
  body: 4096,
  /** 利用者の画面に出す、締めた月の数。 */
  monthsShown: 24,
  /** 運営の画面の、受け取る人の一覧の 1 頁。 */
  peoplePage: 200,
  /** 運営の画面の、人ごとの結果の 1 頁。続きは、受け取り番号の順に次の頁で取る。 */
  payoutsPage: 500,
  /** 運営の画面の、月の記録（入金と費用・寄与）の 1 頁。続きは、新しい順に次の頁で取る。 */
  detailPage: 500,
  /** 記録できる最初の月。 */
  firstMonth: '2026-01',
  /** 締めの行を書く時の、1 文の人数と、1 回の batch の文の数（D1 の 1 文 100 個・1 回 50 文の上限の内）。 */
  rowsPerStatement: 9,
  statementsPerBatch: 45,
} as const;

/** 入金と費用の種類の、画面の言葉（運営の画面）。 */
export const TEIKIBIN_KIND_LABELS: Record<TeikibinEntryKind, string> = {
  income: '入金',
  refund: '返金',
  platform_fee: '手数料',
  direct_cost: '実費',
  creator_share: '作った人の分',
};
export const TEIKIBIN_SOURCE_LABELS: Record<TeikibinSource, string> = {
  coconala: 'ココナラ',
  noah: 'Noah',
  cloud: 'クラウド',
  ai: 'AI',
  bank: '銀行',
  other: 'その他',
};
export const TEIKIBIN_CONTRIBUTION_LABELS: Record<TeikibinContributionKind, string> = {
  compute: '計算資源',
  judgment: '人の確認',
  referral: '紹介',
};

// ---------------------------------------------------------------------------
// 切り替え
// ---------------------------------------------------------------------------

export type NoahTeikibinFlags = {
  /**
   * 利用者の画面と申し込みと有料の読み方を開けるか。切り替え NOAH_TEIKIBIN が true で、鍵 NOAH_TEIKIBIN_KEY が有効（32 文字以上）な時だけ真。
   * 要る D1 の表（TEIKIBIN_TABLES）があるかは、入口と有料の読み方が、読む前に確かめる（表が無ければ、閉じた物として扱う）。
   * 閉じている間は、審査者だけが使える。
   */
  open: boolean;
  /** NOAH_TEIKIBIN_KEY: 身元の HMAC の鍵（32 文字以上）。無ければ、受け取る人を確かめられない。 */
  key: string | null;
  /** 読めなかった値の説明。運営の画面に出す。 */
  warnings: string[];
};

/** 台帳の元の 5 つの表（drizzle/0055_noah_teikibin.sql）。運営の画面の全体は、これがあれば読める。 */
export const TEIKIBIN_LEDGER_TABLES = [
  'noah_teikibin_people',
  'noah_teikibin_entries',
  'noah_teikibin_contributions',
  'noah_teikibin_months',
  'noah_teikibin_lines',
] as const;
/** 台帳を開けるのに要る D1 の表（0055 の 5 つと、0071 の同意・訂正、0102 の入金の元）。表の名前で確かめる。1 つでも無ければ、利用者には閉じたままにする。 */
export const TEIKIBIN_TABLES = [...TEIKIBIN_LEDGER_TABLES, 'noah_teikibin_plan_consents', 'noah_teikibin_corrections', 'noah_teikibin_entry_origins'] as const;
/**
 * 「送った」の印と、戻ってきた振込の記録の表（drizzle/0144_noah_teikibin_sent.sql。W-noah-distribution-5）。
 * 利用者に開ける条件（TEIKIBIN_TABLES）には入れない。この 2 つが無い間（migration を当てる前）は、今ある口の返事を 1 文字も変えず、振込済みの記録は今までどおり書ける。
 * 戻ってきた振込の記録と、合計の上限の確かめは、表がある時だけ動く。
 */
export const TEIKIBIN_SENT_TABLES = ['noah_teikibin_sent_marks', 'noah_teikibin_sent_returns'] as const;
/**
 * 銀行で送る前に置く「送る予定」と、その終わりの表（drizzle/0145_noah_teikibin_send_claims.sql）。上の 2 つと同じく、利用者に開ける条件には入れない。
 * 予定は、「送った」の印の表と 4 つそろった時だけ使う。無い間は、今ある口の返事を 1 文字も変えない。
 */
export const TEIKIBIN_CLAIM_TABLES = ['noah_teikibin_send_claims', 'noah_teikibin_send_claim_ends'] as const;
/** 受け取り残高への取り込みが、銀行で送る予定の人に当たった。取り込みは、この人を飛ばして続ける。 */
export class TeikibinClaimed extends NoahAgentError {
  constructor() { super('銀行で送る予定の人です。受け取り残高へは入れません。', 409); }
}
/** 1 回に置ける「送る予定」の人数。 */
export const TEIKIBIN_CLAIMS_PER_RUN = 100;

export function parseNoahTeikibinFlags(env: Record<string, string | undefined>): NoahTeikibinFlags {
  const warnings: string[] = [];
  const raw = env.NOAH_TEIKIBIN;
  if (raw !== undefined && raw !== '' && raw !== 'true' && raw !== 'false') {
    warnings.push('NOAH_TEIKIBIN は true か false です。閉じた物として扱います。');
  }
  const text = env.NOAH_TEIKIBIN_KEY ?? '';
  const key = text.length >= 32 ? text : null;
  if (text !== '' && key === null) {
    warnings.push('NOAH_TEIKIBIN_KEY は 32 文字以上にしてください。受け取る人を確かめられません。');
  }
  if (raw === 'true' && key === null) {
    warnings.push('NOAH_TEIKIBIN は true ですが、鍵（NOAH_TEIKIBIN_KEY、32 文字以上）が無いので、利用者には閉じたままにしています。');
  }
  return { open: raw === 'true' && key !== null, key, warnings };
}

// ---------------------------------------------------------------------------
// 有料の同意の文面の版（spec-124 の 9.1 章）
// ---------------------------------------------------------------------------

/** 今の画面の、有料の同意の文面の版。同意の行に残す。文面を変えたら、ここを変える（古い版の画面からの同意は、読み直しを求める）。 */
/** 1 回線（親 1 人）について、締めで数えるこどもの上限（lib/noah-ark.ts の NOAH_ARK_LIMITS.children と同じ）。 */
export const TEIKIBIN_ARK_CHILDREN_MAX = 6;

export const TEIKIBIN_PLAN_TERMS_VERSION = '2026-12-04';
/** 金額を見せずに有料を選べた、前の画面（2026-11-22）の版。版を送らない古い送り方の同意に残す。 */
export const TEIKIBIN_PLAN_TERMS_LEGACY = '2026-11-22';

// ---------------------------------------------------------------------------
// 月（日本時間の暦の月。YYYY-MM）
// ---------------------------------------------------------------------------

const JST_OFFSET_MS = 9 * 3_600_000;
const MONTH = /^20\d{2}-(?:0[1-9]|1[0-2])$/u;

/** その時刻の、日本時間の月。 */
export function teikibinMonthOf(now: number): string {
  const date = new Date(now + JST_OFFSET_MS);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 前の月。 */
export function teikibinPreviousMonth(month: string): string {
  const year = Number(month.slice(0, 4)), number = Number(month.slice(5, 7));
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`;
}

/** 次の月。 */
export function teikibinNextMonth(month: string): string {
  const year = Number(month.slice(0, 4)), number = Number(month.slice(5, 7));
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
}

/** 記録できる月か（2026-01 から今の月まで。R4）。 */
export function teikibinMonth(value: unknown, now: number): string {
  if (typeof value !== 'string' || !MONTH.test(value) || value < TEIKIBIN_LIMITS.firstMonth || value > teikibinMonthOf(now)) {
    throw new NoahAgentError('月を確かめてください。');
  }
  return value;
}

// ---------------------------------------------------------------------------
// 入力の検査
// ---------------------------------------------------------------------------

function integer(value: unknown, min: number, max: number, message: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new NoahAgentError(message);
  return value;
}

/** 文字の欄。NFKC にそろえ、前後の空白を除く。制御文字は受けない。 */
function plain(value: unknown, min: number, max: number, message: string): string {
  if (typeof value !== 'string') throw new NoahAgentError(message);
  const text = value.normalize('NFKC').trim();
  if (text.length < min || text.length > max) throw new NoahAgentError(message);
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) throw new NoahAgentError(message);
  }
  return text;
}

export const teikibinAmount = (value: unknown) =>
  integer(value, 1, 1_000_000_000, '金額は 1 円以上 10 億円以下の整数で入力してください。');
export const teikibinBps = (value: unknown, label: string) =>
  integer(value, 0, 10_000, `${label}は 0 以上 10000 以下（1万分率）で入力してください。`);
export const teikibinPrice = (value: unknown): number | null =>
  value === null ? null : integer(value, 1, 1_000_000, '有料の値段は 1 円以上 100 万円以下の整数か、空にしてください。');
export const teikibinUnits = (value: unknown) =>
  integer(value, 0, 100_000_000, '検収に通った量は 0 以上 1 億以下の整数で入力してください。');
export const teikibinRate = (value: unknown) =>
  integer(value, 0, 1_000_000, '単価は 0 円以上 100 万円以下の整数で入力してください。');
export const teikibinReference = (value: unknown) => plain(value, 3, 120, '番号は 3〜120 文字で入力してください。');
export const teikibinNote = (value: unknown) =>
  value === undefined || value === '' ? '' : plain(value, 1, 200, 'メモは 200 文字までです。');
export const teikibinReason = (value: unknown) => plain(value, 2, 200, '理由を 2〜200 文字で入力してください。');

/**
 * 「送った」の印に付ける、振込の番号（W-noah-distribution-5）。運営が打つ文字なので、長さと文字の種類を限る:
 * 3〜64 文字。半角の英数字で始まり、英数字と . _ : # / - だけ。口座の番号や名前を書く欄にしないため、空白・かな・漢字は受けない。
 * 全角の英数字は、半角にそろえてから見る。この値は、ログにも URL にも入れない（POST の本文だけ）。
 */
const TRANSFER_REF = /^[A-Za-z0-9][A-Za-z0-9._:#/-]{2,63}$/u;
export const TEIKIBIN_TRANSFER_REF_RULE = '振込の番号は、3〜64 文字の半角の英数字と . _ : # / - で入力してください。口座の番号や名前は書きません。';
export function teikibinTransferRef(value: unknown, rule: string = TEIKIBIN_TRANSFER_REF_RULE): string {
  const text = typeof value === 'string' ? value.normalize('NFKC').trim() : '';
  if (!TRANSFER_REF.test(text)) throw new NoahAgentError(rule);
  return text;
}
/** 戻ってきた入金の番号（銀行の明細の番号）。使える文字は、振込の番号と同じ。無い・空の時も、この文で断る。 */
export const TEIKIBIN_RETURN_REF_RULE = '戻ってきた入金の番号（銀行の明細の番号）は、3〜64 文字の半角の英数字と . _ : # / - で入力してください。口座の番号や名前は書きません。';
export const teikibinReturnRef = (value: unknown) => teikibinTransferRef(value, TEIKIBIN_RETURN_REF_RULE);

/**
 * 受け取り残高へ入れた行の番号（akira:月:受け取り番号）の頭か。残高への取り込みだけが書く番号なので、運営が打つ番号では使わせない
 * （使えると、銀行で送った人が「取り込みの途中で止まった行」に見えて、残高にも同じ額が入る）。
 * 保存する時と同じにそろえてから（NFKC・前後の空白を除く）見る。全角の「ａｋｉｒａ：」も、保存すると半角になるため。
 * 大文字（AKIRA:）と大小まじりも断る。残高には入らないが、運営の画面で、残高の番号と紛れるため。コロンの無い番号（akira-0001 など）は断らない。
 */
export const teikibinBalanceRef = (value: unknown): boolean => typeof value === 'string' && value.normalize('NFKC').trim().toLowerCase().startsWith('akira:');

/**
 * 人数の上限（TEIKIBIN_LIMITS.people）に近づいた時の、運営への知らせ（W-noah-distribution-4）。上限そのものは変えない。
 * 数えるのは、締めが数える人と同じ（受け取りの確かめが済んで、止めていない人）。知らせる割合は候補の数（8 割）。
 * 届いていない間は null（運営の画面の返事は、今までと 1 文字も変わらない）。
 */
export const TEIKIBIN_PEOPLE_NOTICE_BPS = 8000;
export function teikibinPeopleNotice(verified: number): string | null {
  const limit = TEIKIBIN_LIMITS.people;
  const from = Math.ceil((limit * TEIKIBIN_PEOPLE_NOTICE_BPS) / 10_000);
  if (!Number.isSafeInteger(verified) || verified < from) return null;
  if (verified > limit) {
    return `確かめた人が ${verified} 人で、1 か月の上限（${limit} 人）を超えています。このままでは、月を締められません。上限を上げるのは、締めの計算の時間を測ってからです。`;
  }
  return `確かめた人が ${verified} 人で、1 か月の上限（${limit} 人）の 8 割（${from} 人）に届いています。上限を超えると、月を締められません。上限を上げるのは、締めの計算の時間を測ってからです。`;
}

export function teikibinOneOf<T extends string>(value: unknown, list: readonly T[], message: string): T {
  if (typeof value !== 'string' || !(list as readonly string[]).includes(value)) throw new NoahAgentError(message);
  return value as T;
}

/** 本人が同意する時に、画面に出ていた有料の値段（円）。 */
export const teikibinAgreedPrice = (value: unknown) => integer(value, 1, 1_000_000, '同意する値段を確かめてください。');
/** 本人が同意する時に、画面に出ていた文面の版。 */
export const teikibinTermsVersion = (value: unknown) => plain(value, 1, 40, '同意の文面の版を確かめてください。');

// ---------------------------------------------------------------------------
// 月の記録の頁（新しい順。続きの印は、前の頁の最後の行の、作った時刻と ID）
// ---------------------------------------------------------------------------

export type TeikibinCursor = { at: number; id: string };
const CURSOR = /^(\d{1,15})\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/u;

/** 続きの印の文字（例 `1796443200000.00000000-0000-4000-8000-000000000001`）。 */
export const teikibinCursorText = (row: { created_at: number; id: string }) => `${row.created_at}.${row.id}`;

/** 続きの印を読む。空なら最初の頁。 */
export function teikibinCursor(value: unknown): TeikibinCursor | null {
  if (value === null || value === undefined || value === '') return null;
  const match = typeof value === 'string' ? CURSOR.exec(value) : null;
  if (!match) throw new NoahAgentError('続きの印を確かめてください。');
  return { at: Number(match[1]), id: match[2] };
}

// ---------------------------------------------------------------------------
// 受け取り番号（8 文字。見間違えやすい I・L・O・0・1 を使わない）
// ---------------------------------------------------------------------------

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_CHARACTER = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$/u;

/** 新しい受け取り番号（例 K7QM-2XPA）。偏りが出ないよう、248 以上の byte は捨てる（31 × 8 = 248）。 */
export function teikibinNewCode(random: (size: number) => Uint8Array = (size) => crypto.getRandomValues(new Uint8Array(size))): string {
  const picked: string[] = [];
  while (picked.length < 8) {
    for (const byte of random(16)) {
      if (byte < 248 && picked.length < 8) picked.push(CODE_ALPHABET.charAt(byte % CODE_ALPHABET.length));
    }
  }
  return `${picked.slice(0, 4).join('')}-${picked.slice(4).join('')}`;
}

/** 運営が打った受け取り番号を、保存の形（XXXX-XXXX）にそろえる。 */
export function teikibinCode(value: unknown): string {
  if (typeof value !== 'string') throw new NoahAgentError('受け取り番号を確かめてください。');
  const compact = value.normalize('NFKC').toUpperCase().replace(/[\s-]/gu, '');
  if (!CODE_CHARACTER.test(compact)) throw new NoahAgentError('受け取り番号を確かめてください。');
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

// ---------------------------------------------------------------------------
// 身元の鍵（R9）
// ---------------------------------------------------------------------------

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * 確かめた身元（振込先の口座、または eSIM の回線）を、比べられる形にそろえる。
 * 空白とハイフンの違い・全角と半角・大文字と小文字の違いで、同じ口座が別人に見えないようにする。
 */
export function teikibinIdentityText(method: TeikibinMethod, raw: unknown): string {
  const text = plain(raw, 4, 200, '確かめる値を 4〜200 文字で入力してください。').toUpperCase().replace(/[\s\-‐‑‒–—―ー]/gu, '');
  if (text.length < 4) throw new NoahAgentError('確かめる値を 4〜200 文字で入力してください。');
  return `${method}\u0000${text}`;
}

/** 身元の HMAC-SHA256（16 進 64 文字）。生の値は、この関数の外へ出さない。 */
export async function teikibinIdentityKey(key: string, method: TeikibinMethod, raw: unknown): Promise<string> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', material, new TextEncoder().encode(`noah-teikibin-identity-v1\u0000${teikibinIdentityText(method, raw)}`));
  return hex(signature);
}

/** 値の SHA-256（16 進 64 文字）。締めの入力の要約に使う。 */
export async function teikibinDigest(value: unknown): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value))));
}

// ---------------------------------------------------------------------------
// 締めの計算（6 章）
// ---------------------------------------------------------------------------

export type TeikibinSums = Record<TeikibinEntryKind, number>;
export const emptyTeikibinSums = (): TeikibinSums => ({ income: 0, refund: 0, platform_fee: 0, direct_cost: 0, creator_share: 0 });

export type TeikibinCloseInput = {
  month: string;
  form: TeikibinForm;
  reserveBps: number;
  dividendBps: number;
  planPriceMinor: number | null;
  sums: TeikibinSums;
  /** 前に締めた月から回ってきた、割り切れなかった端数（円）。無ければ 0。 */
  carryInMinor?: number;
  /** 取り消していない寄与。personId は受け取る人の ID。 */
  contributions: readonly { id: string; personId: string; kind: TeikibinContributionKind; units: number; rate: number }[];
  /**
   * 締める時点で確かめてあり、止めていない人。planOptIn は、この締めの値段（planPriceMinor）に同意している時だけ真（R7）。
   * consentId は、差し引きの元にした同意の行（締めの結果に残す。要約には入れない）。
   */
  people: readonly { id: string; planOptIn: boolean; consentId?: string | null }[];
  /**
   * こどもの Ark（作業票 286。切り替え NOAH_ARK_CHILDREN が on の時だけ入れる。閉じている時は undefined のまま）。
   * 親（people の ID）ごとに、この締めで数えるこどもの数（0〜6）。こども 1 人は、等分の 1 人として数え、その分は親の受け取りに足す。
   */
  arkChildren?: readonly { personId: string; count: number }[];
};

export type TeikibinLine = {
  personId: string;
  feeMinor: number;
  dividendMinor: number;
  deductionMinor: number;
  cashMinor: number;
  goodsMinor: number;
  paidPlan: 0 | 1;
  payoutState: 'none' | 'pending';
  goodsState: 'none' | 'pending';
  /** こどもの Ark を数えた締めだけ: 数えたこどもの数と、dividendMinor のうち、こどもの分の額（親の分は dividendMinor − arkMinor）。 */
  arkChildren?: number;
  arkMinor?: number;
};

export type TeikibinSettlement = Omit<CompanyOrderSettlement, 'lines' | 'recordingAllowed' | 'payoutAllowed'>;

export type TeikibinClose = {
  input: TeikibinCloseInput;
  settlement: TeikibinSettlement;
  lines: TeikibinLine[];
  /** 有料の差し引きの合計（運営に残る）。 */
  deductionsMinor: number;
};

/** 締めの入力を、並びの違いで要約が変わらない形にする。 */
export function teikibinCanonicalInput(input: TeikibinCloseInput) {
  return {
    v: 1,
    month: input.month,
    form: input.form,
    reserveBps: input.reserveBps,
    dividendBps: input.dividendBps,
    planPriceMinor: input.planPriceMinor,
    sums: TEIKIBIN_ENTRY_KINDS.map((kind) => input.sums[kind]),
    carry: input.carryInMinor ?? 0,
    contributions: [...input.contributions]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((item) => [item.id, item.personId, item.kind, item.units, item.rate]),
    people: [...input.people]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((person) => [person.id, person.planOptIn ? 1 : 0]),
    // こどもの Ark は、切り替えが開いている時だけ入る（閉じている時の要約は、今までと 1 字も変わらない）。
    ...(input.arkChildren === undefined
      ? {}
      : {
          ark: [...input.arkChildren]
            .filter((item) => item.count > 0)
            .sort((a, b) => (a.personId < b.personId ? -1 : a.personId > b.personId ? 1 : 0))
            .map((item) => [item.personId, item.count]),
        }),
  };
}

/** こども n 人目の、等分の参加者の参照（親の ID の後に付ける。並べると親のすぐ後に来る）。 */
const arkRef = (personId: string, index: number) => `${personId}:ark:${index}`;
const ARK_REF = /^(.+):ark:[1-9]$/u;

/** 親ごとの、数えるこどもの数。親が等分を受けない（people に居ない）時と、0 人は入れない。6 人を超える・整数でない数は断る。 */
function arkCounts(input: TeikibinCloseInput): Map<string, number> {
  const people = new Set(input.people.map((person) => person.id));
  const counts = new Map<string, number>();
  for (const item of input.arkChildren ?? []) {
    if (!Number.isSafeInteger(item.count) || item.count < 0 || item.count > TEIKIBIN_ARK_CHILDREN_MAX || counts.has(item.personId)) {
      throw new NoahAgentError('こどもの数を確かめてください。', 409);
    }
    if (people.has(item.personId) && item.count > 0) counts.set(item.personId, item.count);
  }
  return counts;
}

/**
 * その月の合計から、人ごとの結果を決める。
 * 1. settleCompanyOrder: 入金 − 返金 − 手数料 − 実費（作った人の分を含む）− 予備 − 作業料 = 余剰。余剰 × 本人の分の率を、確かめた人で等分。
 *    全員が同じ額。人数で割り切れない端数は、だれにも寄せず、次に配当がある月の等分に足す（carryInMinor・carryOutMinor）。
 * 2. 差し引き: 値段があり、本人が有料を選び、等分が値段以上の時だけ（R7）。
 * 3. 渡し方: 現金の月は、作業料と等分の残りを現金で。定期便の月は、作業料だけ現金で、等分の残りを物で。
 */
export function teikibinClose(input: TeikibinCloseInput): TeikibinClose {
  if (input.people.length > TEIKIBIN_LIMITS.people || input.contributions.length > TEIKIBIN_LIMITS.rows) {
    throw new NoahAgentError('この月の数が上限を超えています。', 409);
  }
  const ark = arkCounts(input);
  if (input.sums.refund > input.sums.income) {
    throw new NoahAgentError('返金が入金を超えています。締める前に記録を確かめてください。', 409);
  }
  let settled: CompanyOrderSettlement;
  try {
    settled = settleCompanyOrder({
      orderId: `noah-teikibin-${input.month}`,
      cashReceivedMinor: input.sums.income,
      refundsMinor: input.sums.refund,
      platformFeeMinor: input.sums.platform_fee,
      directCostsMinor: input.sums.direct_cost + input.sums.creator_share,
      reserveBps: input.reserveBps,
      dividendBps: input.dividendBps,
      carryInMinor: input.carryInMinor ?? 0,
      contributions: input.contributions.map((item) => ({
        id: item.id,
        participantRef: item.personId,
        kind: item.kind,
        acceptedUnits: item.units,
        unitRateMinor: item.rate,
      })),
      // こどもの Ark（切り替えが開いている時だけ）: こども 1 人を、等分の 1 人として足す。閉じている時は、今までと同じ人だけ。
      dividendParticipants: [
        ...input.people.map((person) => person.id),
        ...[...ark].flatMap(([personId, count]) => Array.from({ length: count }, (_, index) => arkRef(personId, index + 1))),
      ],
    });
  } catch (error) {
    if (error instanceof CompanyOrderError) throw new NoahAgentError(`締めの計算ができません。${error.message}`, 409);
    throw error;
  }
  const optIn = new Map(input.people.map((person) => [person.id, person.planOptIn]));
  const price = input.planPriceMinor;
  // こどもの分は、親の行に足す（行は親 1 つ。こどもの数と、こどもの分の額を、行に別に残す）。
  const arkMinor = new Map<string, number>();
  for (const line of settled.lines) {
    const parent = ARK_REF.exec(line.participantRef)?.[1];
    if (parent !== undefined) arkMinor.set(parent, (arkMinor.get(parent) ?? 0) + line.dividendMinor);
  }
  const lines = settled.lines.filter((line) => !ARK_REF.test(line.participantRef)).map((line): TeikibinLine => {
    const children = ark.get(line.participantRef) ?? 0;
    const childrenMinor = arkMinor.get(line.participantRef) ?? 0;
    const dividendMinor = line.dividendMinor + childrenMinor;
    const deductionMinor = price !== null && optIn.get(line.participantRef) === true && dividendMinor >= price ? price : 0;
    const rest = dividendMinor - deductionMinor;
    const cashMinor = input.form === 'cash' ? line.feeMinor + rest : line.feeMinor;
    const goodsMinor = input.form === 'goods' ? rest : 0;
    return {
      personId: line.participantRef,
      feeMinor: line.feeMinor,
      dividendMinor,
      deductionMinor,
      cashMinor,
      goodsMinor,
      paidPlan: deductionMinor > 0 ? 1 : 0,
      payoutState: cashMinor > 0 ? 'pending' : 'none',
      goodsState: goodsMinor > 0 ? 'pending' : 'none',
      ...(children > 0 ? { arkChildren: children, arkMinor: childrenMinor } : {}),
    };
  });
  const total = (pick: (line: TeikibinLine) => number) => lines.reduce((sum, line) => sum + pick(line), 0);
  if (
    total((line) => line.cashMinor + line.goodsMinor + line.deductionMinor) !== total((line) => line.feeMinor + line.dividendMinor)
    || total((line) => line.dividendMinor) !== settled.dividendPoolMinor + (settled.carryInMinor ?? 0) - (settled.carryOutMinor ?? 0)
  ) {
    throw new NoahAgentError('締めの合計が合いません。', 409);
  }
  const { lines: _lines, recordingAllowed: _recording, payoutAllowed: _payout, ...settlement } = settled;
  return { input, settlement, lines, deductionsMinor: total((line) => line.deductionMinor) };
}

// ---------------------------------------------------------------------------
// 約束してよい額（運営の画面だけ。R14）
// ---------------------------------------------------------------------------

/** 締めた月の、等分に回した額（新しい順でも古い順でもよい）から、1 人に毎月約束してよい額。締めた月が無ければ null。 */
export function teikibinCoverage(pools: readonly number[], people: number, targetPerPersonMinor: number) {
  if (!pools.length || people < 1) return null;
  return basicIncomeCoverage({ monthlyDividendPoolsMinor: pools.slice(0, 120), participants: people, targetPerPersonMinor });
}

// ---------------------------------------------------------------------------
// 払い出しの一覧（CSV）
// ---------------------------------------------------------------------------

/** 振込待ちの一覧。Excel で文字が崩れないよう BOM を付ける。番号と月は英数字だけなので、引用符は要らない。 */
export function teikibinPayoutCsv(month: string, rows: readonly { code: string; cashMinor: number }[]): string {
  const lines = ['月,受け取り番号,金額（円）', ...rows.map((row) => `${month},${row.code},${row.cashMinor}`)];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
