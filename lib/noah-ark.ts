/**
 * こどもの Ark と年輪の、通信も保存もしない部分（作業票 286。設計: docs/noah/pass-cabin-ark-20261213.md の 8 章）。
 *
 * - 月は、定期便と同じ日本時間の暦の月（`YYYY-MM`）。こどもは生まれた年と月だけを持つので、年は「誕生月が来たら 1 つ上がる」と数える。
 * - 年輪は、登録した月から、月に 1 つ。18 歳の誕生月の前の月まで（18 歳の誕生月に「卒業」）。お金ではない。売れない。記録だけ。
 * - 定期便の人数: 親 1 ＋ 数えるこどもの数。登録してから締めの月の終わりまでが 30 日より短いこどもは、その締めでは数えない
 *   （締めの直前に足す事を止める）。18 歳の誕生月の締めからは数えない。1 回線につき 6 人まで。
 * - 額や暮らしの約束は、ここにも画面にも書かない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { TEIKIBIN_ARK_CHILDREN_MAX, teikibinMonthOf, teikibinNextMonth } from './noah-teikibin.ts';

export const NOAH_ARK_LIMITS = {
  /** 1 回線（親 1 人）に登録できる、卒業していないこどもの数（候補）。 */
  children: TEIKIBIN_ARK_CHILDREN_MAX,
  /** 呼び名の字数。 */
  labelMax: 20,
  /** この年の誕生月に卒業する。 */
  graduationYears: 18,
  /** 登録から、締めの月の終わりまでに要る日数。 */
  settleDays: 30,
  /** 渡す時の合言葉が使える日数（候補）。 */
  handoverDays: 7,
} as const;

export type NoahArkState = 'active' | 'graduated' | 'removed';
export type NoahArkChild = { id: string; birthMonth: string | null; registeredAt: number; state: NoahArkState };

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/u;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const monthOfIndex = (index: number) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
const asMonth = (now: number | string) => (typeof now === 'string' ? now : teikibinMonthOf(now));

/** 月の始まり（日本時間の 1 日 0 時）の時刻。 */
export function noahArkMonthStart(month: string): number {
  return Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1) - JST_OFFSET_MS;
}

/** 年。誕生月が来たら 1 つ上がる（日は持たないので、誕生月の 1 日から数える）。now は時刻か `YYYY-MM`。 */
export function noahArkAge(birthMonth: string, now: number | string): number {
  return Math.floor((monthIndex(asMonth(now)) - monthIndex(birthMonth)) / 12);
}

/** 卒業する月（18 歳の誕生月）。 */
export function noahArkGraduationMonth(birthMonth: string): string {
  return monthOfIndex(monthIndex(birthMonth) + NOAH_ARK_LIMITS.graduationYears * 12);
}

/**
 * 本人へ渡せるか。18 歳の誕生月の、次の月から。
 * 誕生月の前の月の締めは、誕生月に入ってからする。その前に渡して登録を消すと、親に届く最後の 1 月分が数えられなくなるため。
 */
export function noahArkCanHandOver(birthMonth: string, now: number | string): boolean {
  return asMonth(now) > noahArkGraduationMonth(birthMonth);
}

/** 18 歳の誕生月より前か。 */
export function noahArkIsMinor(birthMonth: string, now: number | string): boolean {
  return asMonth(now) < noahArkGraduationMonth(birthMonth);
}

/**
 * 付けるべき年輪の月の一覧（古い順）。登録した月から、今の月と「卒業の前の月」の早い方まで。
 * 登録した月に既に 18 歳なら、空。
 */
export function noahArkRingsDue(registeredAt: number, birthMonth: string, now: number): string[] {
  const first = monthIndex(teikibinMonthOf(registeredAt));
  const last = Math.min(monthIndex(teikibinMonthOf(now)), monthIndex(noahArkGraduationMonth(birthMonth)) - 1);
  const months: string[] = [];
  for (let index = first; index <= last; index += 1) months.push(monthOfIndex(index));
  return months;
}

/**
 * このこどもを、その月の締めで数えるか。
 * 消していない・生まれた年月がある・その月に 18 歳の誕生月より前・登録してから、その月の終わりまでが 30 日以上。
 */
export function noahArkCounted(child: NoahArkChild, month: string): boolean {
  if (child.state === 'removed' || !child.birthMonth) return false;
  if (!noahArkIsMinor(child.birthMonth, month)) return false;
  return child.registeredAt + NOAH_ARK_LIMITS.settleDays * DAY_MS <= noahArkMonthStart(teikibinNextMonth(month));
}

/** その月の締めで、親 1 人を何人として数えるか（親 1 ＋ 数えるこども。こどもは 6 人まで）。 */
export function noahArkHeadcount(children: readonly NoahArkChild[], month: string): number {
  return 1 + Math.min(NOAH_ARK_LIMITS.children, children.filter((child) => noahArkCounted(child, month)).length);
}

// ---------------------------------------------------------------------------
// 入力の検査
// ---------------------------------------------------------------------------

/** 呼び名。前後の空白を除いて 1〜20 字（本名でなくてよい）。改行・制御文字は受けない。 */
export function noahArkLabel(value: unknown): string {
  const text = typeof value === 'string' ? value.normalize('NFC').trim() : '';
  // D1 の CHECK（length）と同じ、コードポイントの数で数える。
  const length = Array.from(text).length;
  if (!length || length > NOAH_ARK_LIMITS.labelMax || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(text)) {
    throw new NoahAgentError('呼び名は 1〜20 字で入れてください。', 400);
  }
  return text;
}

/** 生まれた年と月。未来の月と、今 18 歳以上になる月は受けない。 */
export function noahArkBirthMonth(value: unknown, now: number): string {
  if (typeof value !== 'string' || !MONTH.test(value)) throw new NoahAgentError('生まれた年と月を確かめてください。', 400);
  if (value > teikibinMonthOf(now)) throw new NoahAgentError('生まれた年と月を確かめてください。', 400);
  if (!noahArkIsMinor(value, now)) throw new NoahAgentError('18 歳になるまでのこどもだけを登録できます。', 400);
  return value;
}
