/**
 * 任せ方（作業票 298・設計書 docs/noah/memo-20261214-design.md の 6 章・サービス定義 docs/services/noah-trust.md）。通信しない決まりだけ。
 * Agent が本人の代わりに何かをする時、その「種類」ごとに、本人が段（たずねる・知らせる・任せる）を決める。
 * 本人がまだ選んでいない種類（設定の行が無い）の「知らせる」は、1 件ごとに鳴らさず、1 日 1 回のまとめに入れる（R-noah-trust-notify-08）。
 * noahTrustDecide は、本人の段・種類の床・接続ごとの任せる範囲・上限額のうち、いちばん厳しい段を返す。
 * 任せ方は、門（Dove の設計書 docs/noah/dove-and-registration-20261214.md の 6.2）が委任状（同 6.3）を見た後に読む本人の好み。
 * 委任状の無い動きを通す力は持たない（設計書 2 章 K6）。
 * 表にも知らせにも、値そのもの（名前・口座番号・書類）は入れない。ここの確かめ（noahTrustTarget・noahTrustItems）がその門。
 */
import { NOAH_PROFILE_FIELDS, type DelegationMode } from './noah-profile-contract.ts';

/** 段。たずねる（待つ）・知らせる（待たずに進めて知らせる）・任せる（待たずに進める。知らせない）。 */
export const NOAH_TRUST_LEVELS = ['ask', 'tell', 'trust'] as const;
export type NoahTrustLevel = (typeof NOAH_TRUST_LEVELS)[number];
/** 決め方の答え。deny は接続ごとの「任せない」だけから出る。 */
export type NoahTrustDecision = 'deny' | NoahTrustLevel;

export const NOAH_TRUST_CATEGORY_CODES = ['money_out', 'payout_account', 'identity', 'personal', 'signup', 'send', 'publish', 'work'] as const;
export type NoahTrustCategory = (typeof NOAH_TRUST_CATEGORY_CODES)[number];

export type NoahTrustCategoryRule = {
  category: NoahTrustCategory;
  /** 種類の名前（日本語が元。画面は t() で訳す）。 */
  label: string;
  /** 例（日本語が元）。 */
  example: string;
  /** 本人が何も決めていない時の段。 */
  defaultLevel: NoahTrustLevel;
  /** 記録の床。tell の種類は、本人が「任せる」を選んでも、記録の行を必ず 1 つ残す（鳴らすかどうかは別）。null は床なし。 */
  floor: NoahTrustLevel | null;
  /** 真なら、「任せる」は 1 回の上限額がある時だけ選べる（money_out）。 */
  trustNeedsCap: boolean;
};

/**
 * 種類の表（設計書 6.1。既定と床は候補。変えるのは本人）。既定は 11-18 の決定（「完全自動化する」。送信は自動を初期値）に合わせ、
 * 待たずに進める段に寄せてある（設計書 2 章 K7）。たずねるのは、本人がその種類を「たずねる」にした時と、支払いだけ。
 */
export const NOAH_TRUST_CATEGORIES: readonly NoahTrustCategoryRule[] = [
  { category: 'money_out', label: 'お金を払う・送る', example: '購入・広告費・送金', defaultLevel: 'ask', floor: 'tell', trustNeedsCap: true },
  { category: 'payout_account', label: '受け取り口座を出す・変える', example: '報酬の受け取り口座の登録', defaultLevel: 'tell', floor: 'tell', trustNeedsCap: false },
  { category: 'identity', label: '身分証・本人確認の書類を出す', example: '身分証の画像の提出', defaultLevel: 'tell', floor: 'tell', trustNeedsCap: false },
  { category: 'personal', label: '名前・住所・電話・メールを出す', example: '会員登録の欄', defaultLevel: 'trust', floor: null, trustNeedsCap: false },
  { category: 'signup', label: '新しいサービスに登録する・規約に同意する', example: '仕事のサイトへの登録', defaultLevel: 'tell', floor: null, trustNeedsCap: false },
  { category: 'send', label: '応募・返信・納品を送る', example: '案件への応募', defaultLevel: 'tell', floor: null, trustNeedsCap: false },
  { category: 'publish', label: '人に見える所へ出す', example: '記事・投稿・出品', defaultLevel: 'tell', floor: null, trustNeedsCap: false },
  { category: 'work', label: '下ごしらえ', example: '調べる・下書き・加工', defaultLevel: 'trust', floor: null, trustNeedsCap: false },
];

/** 段の順と名前（日本語が元）。 */
export const NOAH_TRUST_LEVEL_LABELS = { ask: 'たずねる', tell: '知らせる', trust: '任せる' } as const satisfies Record<NoahTrustLevel, string>;

/** 待ちの期限（候補。設計書 6.3）。許可も、この期限の後には使えない。 */
export const NOAH_TRUST_WAIT_MS = 24 * 60 * 60 * 1000;
/** 1 日に、1 件ごとに鳴らす「知らせる」（本人が選んだ種類だけ）の上限（設計書 6.5。候補）。超えた分は、次の日のまとめに入れる。 */
export const NOAH_TRUST_TELL_PUSHES_PER_DAY = 20;
/** 1 人が同時に持てる、許可の待ちの数（候補）。超えたら、新しい動きを止めて知らせる。 */
export const NOAH_TRUST_WAITING_MAX = 50;
/** 知らせの前に止まった行を、鳴らし直す範囲（候補）と、1 回の合図で進める数（候補）。 */
export const NOAH_TRUST_RERING_AFTER_MS = 60_000;
export const NOAH_TRUST_RERING_UNTIL_MS = 24 * 60 * 60 * 1000;
export const NOAH_TRUST_TICK_ROWS = 50;
/** 送り先に断られた（5xx・429）知らせを、次に試すまでの間（候補。寄港日の知らせと同じ）。 */
export const NOAH_TRUST_PUSH_GAP_MS = 10 * 60_000;
/** 段を軽くした事の記録に使う、仕組みの名前と送り先の名前。 */
export const NOAH_TRUST_SETTING_SOURCE = 'noah-trust';
export const NOAH_TRUST_SETTING_TARGET = '任せ方の変更';
/** GET の recent の件数。 */
export const NOAH_TRUST_RECENT = 20;
/** 1 回の上限額の上限（最小単位。円なら 1,000 万円）。 */
export const NOAH_TRUST_CAP_MAX = 10_000_000;
/** 送り先の名前の長さ（設計書 6.3）。 */
export const NOAH_TRUST_TARGET_CHARS = 80;
/** 入口の body の上限（バイト）。 */
export const NOAH_TRUST_BODY_BYTES = 4096;
/** 閉じている時、種類 work 以外に返す via（画面の「進める」を本人が押した事を、許可として扱う）。 */
export const NOAH_TRUST_SCREEN_ONLY = 'screen-only' as const;

/** 項目の種類（値ではなく、種類の名前だけ）。登録情報の欄の名前と、書類・支払いの種類。 */
export const NOAH_TRUST_ITEM_KINDS: readonly string[] = [...Object.keys(NOAH_PROFILE_FIELDS), 'identityDocument', 'paymentCard', 'paymentAmount', 'message', 'file'];

const RANK: Record<NoahTrustDecision, number> = { trust: 0, tell: 1, ask: 2, deny: 3 };
const stricter = (a: NoahTrustDecision, b: NoahTrustDecision): NoahTrustDecision => (RANK[a] >= RANK[b] ? a : b);

export const noahTrustCategory = (value: unknown): value is NoahTrustCategory =>
  typeof value === 'string' && (NOAH_TRUST_CATEGORY_CODES as readonly string[]).includes(value);
export const noahTrustLevel = (value: unknown): value is NoahTrustLevel =>
  typeof value === 'string' && (NOAH_TRUST_LEVELS as readonly string[]).includes(value);
export function noahTrustRule(category: NoahTrustCategory): NoahTrustCategoryRule {
  return NOAH_TRUST_CATEGORIES.find((rule) => rule.category === category)!;
}

/**
 * その段を、その種類に保存してよいか（設計書 6.1・6.4）。よい時は null、だめな時は理由の文（日本語が元）。
 * money_out の「任せる」は、1 回の上限額がある時だけよい。記録の床がある種類の「任せる」は、noahTrustStored の形で保存する。
 */
export function noahTrustLevelProblem(category: NoahTrustCategory, level: NoahTrustLevel, capMinor: number | null): string | null {
  return noahTrustRule(category).trustNeedsCap && level === 'trust' && capMinor === null ? '任せる時は、1 回の上限額を決めてください。' : null;
}

/** 本人が選んだ段を、表の形にする。記録の床がある種類の「任せる」は、「知らせる」と「鳴らさない」（quiet）の組（行は必ず残る）。 */
export function noahTrustStored(category: NoahTrustCategory, level: NoahTrustLevel): { level: NoahTrustLevel; quiet: boolean } {
  return noahTrustRule(category).floor && level === 'trust' ? { level: 'tell', quiet: true } : { level, quiet: false };
}
/** 表の形を、本人が選んだ段に戻す。 */
export const noahTrustChosen = (stored: { level: NoahTrustLevel; quiet: boolean }): NoahTrustLevel => (stored.quiet ? 'trust' : stored.level);

/**
 * 記録の床がある種類（口座・身分証・支払い）の守りを、軽くしたか。軽くした時は、本人に必ず 1 回知らせる（乗っ取った人が、静かに下げるのを防ぐ）。
 * 段が下がった時と、支払いで、聞かずに進む額が増えた時（上限額を上げた・外した）。
 */
export function noahTrustEased(category: NoahTrustCategory, before: { level: NoahTrustLevel; capMinor: number | null }, after: { level: NoahTrustLevel; capMinor: number | null }): boolean {
  if (!noahTrustRule(category).floor) return false;
  if (RANK[after.level] < RANK[before.level]) return true;
  return after.level !== 'ask' && before.level !== 'ask' && (after.capMinor ?? Infinity) > (before.capMinor ?? Infinity);
}

/** 上限額の欄の確かめ。money_out だけが持てる。ほかは null だけ。 */
export function noahTrustCapProblem(category: NoahTrustCategory, capMinor: unknown): string | null {
  if (capMinor === null || capMinor === undefined) return null;
  if (category !== 'money_out') return '上限額は「お金を払う・送る」だけに決められます。';
  if (!Number.isSafeInteger(capMinor) || (capMinor as number) < 1 || (capMinor as number) > NOAH_TRUST_CAP_MAX) return '上限額を確認してください。';
  return null;
}

/** 画面の 3 つの段のうち、押せない段と理由（設計書 6.6）。今は、どの種類でも 3 つとも選べる（R-noah-trust-notify-03）。 */
export function noahTrustDisabledLevels(_category: NoahTrustCategory): Partial<Record<NoahTrustLevel, string>> {
  return {};
}

export type NoahTrustDecideInput = {
  category: NoahTrustCategory;
  /** 本人がその種類に決めた段。無ければ既定。 */
  level?: NoahTrustLevel | null;
  /** money_out の 1 回の上限額（最小単位）。 */
  capMinor?: number | null;
  /** 今ある「接続ごとの任せる範囲」（lib/noah-profile-contract.ts の DelegationMode）。null・undefined は制限なし。 */
  delegation?: DelegationMode | null;
  /** 今回の額（最小単位）。money_out で上限額がある時に比べる。 */
  amountMinor?: number | null;
};

/**
 * 決め方の式（設計書 6.2）。次の中でいちばん厳しい段を返す。
 * 1. 本人の段（無ければ既定） 2. 種類の床 3. 接続ごとの任せる範囲（deny は実行しない・confirm はたずねる・allow は制限なし）
 * 4. money_out で上限額がある時、額が上限を超える（または額が分からない）なら、たずねる。
 * money_out の「任せる」に上限額が無い時（保存では起きないが、表が壊れていた時）も、たずねる。
 */
export function noahTrustDecide(input: NoahTrustDecideInput): NoahTrustDecision {
  const rule = noahTrustRule(input.category);
  let out: NoahTrustDecision = input.level && noahTrustLevel(input.level) ? input.level : rule.defaultLevel;
  if (rule.floor) out = stricter(out, rule.floor);
  if (input.delegation === 'deny') out = stricter(out, 'deny');
  else if (input.delegation === 'confirm') out = stricter(out, 'ask');
  if (input.category === 'money_out') {
    const cap = input.capMinor ?? null, amount = input.amountMinor ?? null;
    if (cap !== null && (amount === null || !Number.isSafeInteger(amount) || amount > cap)) out = stricter(out, 'ask');
    if (cap === null && input.level === 'trust') out = stricter(out, 'ask');
  }
  return out;
}

/** 閉じている時の答え（設計書 6.4 の切り替え）。work だけ trust、ほかは ask（画面の「進める」を許可として扱う）。 */
export function noahTrustClosedDecision(category: NoahTrustCategory): { decision: 'trust' } | { decision: 'ask'; via: typeof NOAH_TRUST_SCREEN_ONLY } {
  return category === 'work' ? { decision: 'trust' } : { decision: 'ask', via: NOAH_TRUST_SCREEN_ONLY };
}

/**
 * 今ある「接続ごとの任せる範囲」（lib/noah-profile-store.ts の authorizeRevision と同じ読み方）を、1 つの段にする。今の動きは変えない（読むだけ）。
 * 全部の委任を止めている → deny。その接続と操作に「任せない」がある → deny。
 * その版（digest）の範囲が「確認して実行」か、範囲はあるが版が違う → confirm。「任せる」 → allow。範囲が無い → null（制限なし）。
 */
export function noahTrustDelegationOf(
  profile: { paused: boolean; grants: readonly { target: string; action: string; digest: string; mode: DelegationMode }[] },
  connection: { target: string; action: string; digest: string },
): DelegationMode | null {
  if (profile.paused) return 'deny';
  const grants = profile.grants.filter((g) => g.target === connection.target && g.action === connection.action);
  if (grants.some((g) => g.mode === 'deny')) return 'deny';
  if (!grants.length) return null;
  const grant = grants.find((g) => g.digest === connection.digest);
  if (!grant || grant.mode === 'confirm') return 'confirm';
  return 'allow';
}

/** 呼んだ仕組みの名前（例: reward-scout）。 */
export const noahTrustSource = (value: unknown): value is string => typeof value === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(value);
/** 呼んだ仕組みの中の番号・動きの鍵。値が入らないよう、記号つきの ID の形だけ。 */
export const noahTrustRef = (value: unknown, max = 120): value is string => typeof value === 'string' && value.length >= 1 && value.length <= max && /^[A-Za-z0-9][A-Za-z0-9:_.\-/]*$/.test(value);

/**
 * 送り先の名前（ドメインかサービス名。80 字まで）。値が入らないよう、メールの形（@）・6 桁以上続く数字・改行を断る。
 * よい時は整えた文、だめな時は null。
 */
export function noahTrustTarget(value: unknown): string | null {
  if (typeof value !== 'string' || /[\n\r\t]/.test(value)) return null;
  const text = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!text || text.length > NOAH_TRUST_TARGET_CHARS) return null;
  if (/@/.test(text) || /\d{6,}/.test(text.replace(/[\s-]/g, ''))) return null;
  if (!/^[\p{L}\p{N} ._\-・&'()]+$/u.test(text)) return null;
  return text;
}

/** 項目の種類の配列（重複を除いて並べる）。知らない種類があれば null。 */
export function noahTrustItems(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > NOAH_TRUST_ITEM_KINDS.length) return null;
  if (value.some((item) => typeof item !== 'string' || !NOAH_TRUST_ITEM_KINDS.includes(item))) return null;
  return [...new Set(value as string[])].sort();
}

/** 知らせの文（設計書 6.5）。「種類: 送り先」だけ。値は入れない。 */
export function noahTrustNoticeText(category: NoahTrustCategory, target: string): string {
  return `${noahTrustRule(category).label}: ${target}`;
}
/** 1 日のまとめの数（1 件ごとに鳴らさなかった物の合計）の文。 */
export const noahTrustMoreText = (n: number) => `ほか ${n} 件`;

/** push の source（記録に残る名前）。行の id と日付と数だけで、値は入らない。 */
export const noahTrustPushSource = (requestId: string) => `noah-trust:${requestId}`;
/** 待ちが上限に当たって、新しい動きを止めた知らせ（1 日 1 回）。 */
export const noahTrustFullSource = (day: string) => `noah-trust:full:${day}`;
/** 1 日のまとめ。数は入れない（数が変わっても、push の側が同じ 1 通と見分けて、2 回鳴らさない）。 */
export const noahTrustMoreSource = (day: string) => `noah-trust:more:${day}`;
/** UTC の日（YYYY-MM-DD）と、その日の始まり。 */
export const noahTrustDay = (at: number) => new Date(at).toISOString().slice(0, 10);
export const noahTrustDayStart = (at: number) => Date.UTC(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth(), new Date(at).getUTCDate());
