/**
 * 残りの枠を、右上の円と利用状況の画面に出すための純関数（通信しない・React を使わない）。
 * 数は `/api/noah/usage/allowances`（lib/noah-allowance.ts）の物だけを使う。設計は docs/noah/spec-129-usage-ring.md。
 */
import type { NoahAllowance, NoahAllowanceKind, NoahAllowancesView } from '@/lib/noah-allowance';
import type { NoahNeuronView } from '@/lib/noah-neuron';

type Translate = (source: string, values?: Record<string, string | number>) => string;

const KINDS: readonly NoahAllowanceKind[] = ['cloud-day', 'compute-month', 'spend-month', 'agents'];
const DAY_MS = 86_400_000;

export const NOAH_ALLOWANCE_TEXT: Record<NoahAllowanceKind, { short: string; title: string; about: string }> = {
  'cloud-day': {
    short: '今日のクラウド',
    title: '今日の無料クラウド',
    about: 'Noahのクラウドで動かした依頼の量です。1件を始める時に、1日の枠の {percent} を取り置きます。',
  },
  'compute-month': {
    short: '今月の計算',
    title: '今月の計算（専用クラウド）',
    about: 'eSIMの専用クラウドの月額に含まれる計算時間（CPU）です。使い切った後は、承認した上限額まで従量になります。',
  },
  'spend-month': {
    short: '今月の上限額',
    title: '今月の上限額（専用クラウド）',
    about: '基本料を除いた、今月の従量の額です（予約中を含みます）。上限に達すると、新しい実行は始まりません。',
  },
  agents: {
    short: 'つなげるAgent',
    title: 'つなげるAgent',
    about: 'いまつないでいるAgentの数です。',
  },
};

const integer = (value: unknown, min = 0) => typeof value === 'number' && Number.isSafeInteger(value) && value >= min;

function isAllowance(value: unknown): value is NoahAllowance {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return KINDS.includes(item.kind as NoahAllowanceKind)
    && integer(item.used) && (integer(item.limit, 1) || (item.kind === 'agents' && item.limit === null)) && typeof item.canStart === 'boolean'
    && (item.resetsAt === null || integer(item.resetsAt))
    && (item.reserve === undefined || integer(item.reserve))
    && (item.plan === undefined || item.plan === 'free' || item.plan === 'paid');
}

/** API の応答の形を確かめる。形の違う枠だけを捨て、ほかは使う（捨てた時は partial にする）。 */
export function readNoahAllowances(value: unknown): NoahAllowancesView | null {
  if (!value || typeof value !== 'object') return null;
  const body = value as Record<string, unknown>;
  if (!Array.isArray(body.allowances) || !integer(body.checkedAt)) return null;
  const seen = new Set<NoahAllowanceKind>();
  const allowances = body.allowances.filter((item): item is NoahAllowance => {
    if (!isAllowance(item) || seen.has(item.kind)) return false;
    seen.add(item.kind);
    return true;
  });
  const neurons = body.neurons === undefined ? null : readNoahNeuronView(body.neurons);
  return { allowances, checkedAt: body.checkedAt as number, partial: body.partial === true || allowances.length !== body.allowances.length, ...(neurons ? { neurons } : {}) };
}

/** 残りの割合（0〜1）。上限が無い（無限の）枠は、いつも 1。 */
export const noahAllowanceLeft = (allowance: NoahAllowance): number =>
  allowance.limit === null ? 1 : Math.max(0, Math.min(1, (allowance.limit - allowance.used) / allowance.limit));

/** 上限が無い（無限の）枠か。円は描かず、数だけ出す。 */
export const noahAllowanceUnlimited = (allowance: NoahAllowance): boolean => allowance.limit === null;

/**
 * 円に出す 1 つを選ぶ。計算の枠（今日のクラウド・今月の計算・今月の上限額）のうち、始められない物を先に、次に残りの少ない物。
 * 今月の計算を使い切った後は、従量が上限額から減っていくので、上限額の方を出す。計算の枠が無い時だけ、つなげる Agent を出す。
 */
export function noahPrimaryAllowance(list: readonly NoahAllowance[]): NoahAllowance | null {
  const spend = list.some(item => item.kind === 'spend-month');
  const compute = list.filter(item => item.kind !== 'agents' && !(item.kind === 'compute-month' && spend && item.limit !== null && item.used >= item.limit));
  const pool = compute.length ? compute : list;
  const score = (item: NoahAllowance) => (item.canStart ? noahAllowanceLeft(item) : -1);
  let best: NoahAllowance | null = null;
  for (const item of pool) if (!best || score(item) < score(best)) best = item;
  return best;
}

export type NoahAllowanceTone = 'ok' | 'low' | 'out';

/** 色の段。始められない → out。残りが 2 割以下（今月の計算を使い切って従量で続いている時を含む）→ low。 */
export function noahAllowanceTone(allowance: NoahAllowance): NoahAllowanceTone {
  if (!allowance.canStart) return 'out';
  return noahAllowanceLeft(allowance) <= 0.2 ? 'low' : 'ok';
}

/** 残りは切り捨てて見せる（使い切る前に 0% と出さない時だけ「<1%」）。 */
export function noahAllowancePercent(fraction: number, locale: string): string {
  const format = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const floored = Math.floor(Math.max(0, Math.min(1, fraction)) * 100) / 100;
  return floored === 0 && fraction > 0 ? `<${format.format(0.01)}` : format.format(floored);
}

/** 円の中や、大きい数字に出す値（Agent は残りの個数、ほかは残りの割合。無限の枠は ∞）。 */
export function noahAllowanceFigure(allowance: NoahAllowance, locale: string): string {
  if (allowance.limit === null) return '∞';
  return allowance.kind === 'agents'
    ? new Intl.NumberFormat(locale).format(Math.max(0, allowance.limit - allowance.used))
    : noahAllowancePercent(noahAllowanceLeft(allowance), locale);
}

export type NoahAllowanceClock = { now: number; timeZone?: string };

function clock(at: number, locale: string, { now, timeZone }: NoahAllowanceClock): string {
  const soon = at - now < DAY_MS;
  return new Intl.DateTimeFormat(locale, soon
    ? { hour: 'numeric', minute: '2-digit', timeZone }
    : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone }).format(at);
}

function relative(ms: number, locale: string): string {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return format.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  return hours < 48 ? format.format(hours, 'hour') : format.format(Math.round(hours / 24), 'day');
}

/** 「今日のクラウド · 残り 88%」の 1 行（円の説明と、読み上げに使う）。始められない時は、そう書く。 */
export function noahAllowanceSummary(allowance: NoahAllowance, t: Translate, locale: string, when: NoahAllowanceClock): string {
  const label = t(NOAH_ALLOWANCE_TEXT[allowance.kind].short);
  return `${label} · ${noahAllowanceStatus(allowance, t, locale, when)}`;
}

/** 大きく出す状態の文（残り、または始められない理由）。 */
export function noahAllowanceStatus(allowance: NoahAllowance, t: Translate, locale: string, when: NoahAllowanceClock): string {
  if (!allowance.canStart) {
    if (allowance.kind === 'cloud-day' && allowance.resetsAt !== null) return t('新しい依頼は {time} から', { time: clock(allowance.resetsAt, locale, when) });
    if (allowance.kind === 'spend-month') return t('今月の上限に達しました');
    if (allowance.kind === 'agents') return t('空きがありません');
  }
  if (allowance.limit === null) return t('無限');
  return allowance.kind === 'agents'
    ? t('残り {count} 個', { count: noahAllowanceFigure(allowance, locale) })
    : t('残り {value}', { value: noahAllowanceFigure(allowance, locale) });
}

/** いつ戻るか。時刻で戻らない枠（つなげる Agent）は、空きの作り方を書く。 */
export function noahAllowanceReset(allowance: Pick<NoahAllowance, 'resetsAt'>, t: Translate, locale: string, when: NoahAllowanceClock): string {
  if (allowance.resetsAt === null) return t('切ると空きができます');
  return t('{time} に戻ります（{relative}）', {
    time: clock(allowance.resetsAt, locale, when),
    relative: relative(allowance.resetsAt - when.now, locale),
  });
}

function duration(ms: number, locale: string): string {
  const seconds = ms / 1000;
  const [value, unit] = seconds < 120 ? [Math.round(seconds), 'second'] : seconds < 7200 ? [Math.round(seconds / 60), 'minute'] : [Math.round(seconds / 360) / 10, 'hour'];
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: 1 }).format(value);
}

/** 使った量と上限を、その枠の単位で書く。 */
export function noahAllowanceAmount(allowance: NoahAllowance, t: Translate, locale: string): string {
  const number = new Intl.NumberFormat(locale);
  switch (allowance.kind) {
    case 'cloud-day':
      return t('{used} / {limit} ニューロン', { used: number.format(allowance.used), limit: number.format(allowance.limit ?? 0) });
    case 'compute-month':
      return t('CPU {used} / {limit}', { used: duration(allowance.used, locale), limit: duration(allowance.limit ?? 0, locale) });
    case 'spend-month': {
      const usd = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' });
      return t('{used} / {limit}（基本料を除く）', { used: usd.format(allowance.used / 100), limit: usd.format((allowance.limit ?? 0) / 100) });
    }
    case 'agents':
      if (allowance.limit === null) return t('{used} 個をつないでいます（上限なし）', { used: number.format(allowance.used) });
      return t('{limit} 個のうち {used} 個をつないでいます', { used: number.format(allowance.used), limit: number.format(allowance.limit) });
  }
}

/** 料金ごとの数が開いている時（plan がある時）だけ、パッケージの中の接続を 1 個と数える（lib/noah-plan.ts の NOAH_LIVE_CARDS）。 */
const NOAH_AGENTS_BY_CARD = 'いまつないでいるAgentの数です。同じパッケージの中の接続は、まとめて1個と数えます。';

/** 上限が無い時（eSIM の人）。つなげる数は無限。1 分・1 日の安全のための柵だけは、そのまま効く。 */
const NOAH_AGENTS_UNLIMITED = 'いまつないでいるAgentの数です。eSIMの人は、つなげる数に上限がありません。同じパッケージの中の接続は、まとめて1個と数えます。';

/** その枠が何を数えるかの説明（状態によらない）。今日のクラウドは、1 件で取り置く割合も書く。 */
export function noahAllowanceAbout(allowance: NoahAllowance, t: Translate, locale: string): string {
  if (allowance.kind === 'agents' && allowance.plan) return t(allowance.limit === null ? NOAH_AGENTS_UNLIMITED : NOAH_AGENTS_BY_CARD);
  const percent = allowance.reserve === undefined || allowance.limit === null ? '' : noahAllowancePercent(Math.min(1, allowance.reserve / allowance.limit), locale);
  return t(NOAH_ALLOWANCE_TEXT[allowance.kind].about, { percent });
}

/** 注意が要る時だけの 1 文。今の状態で何が起きるか（なぜ始められないか・何が続くか）だけを書き、説明や状態の文と同じ事は繰り返さない。 */
export function noahAllowanceNote(allowance: NoahAllowance, t: Translate): string | null {
  if (allowance.kind === 'cloud-day' && !allowance.canStart) return t('残りが1件分より少ないため、新しい依頼は次のリセットまで始められません。実行中の依頼は続きます。');
  if (allowance.kind === 'compute-month' && allowance.limit !== null && allowance.used >= allowance.limit) return t('含まれる分を使い切りました。今の計算は従量で、今月の上限額から引かれます。');
  if (allowance.kind === 'spend-month' && !allowance.canStart) return t('今月の上限額に達したため、新しい実行は来月まで始まりません。');
  if (allowance.kind === 'agents' && !allowance.canStart) return t('新しいAgentは、どれかを切るまでつなげません。');
  return null;
}

/** プロフィールの「今日の無料クラウド枠の残り」に渡す形（今日のクラウドがある時だけ）。 */
export function noahCloudDayMeter(list: readonly NoahAllowance[]): { used: number; limit: number; resetsAt: number } | null {
  const day = list.find(item => item.kind === 'cloud-day');
  return day && day.resetsAt !== null && day.limit !== null ? { used: day.used, limit: day.limit, resetsAt: day.resetsAt } : null;
}

const whole = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** ニューロンのカードの数（作業票 283）の形を確かめる。違う時は null（カードは今の形のまま）。 */
export function readNoahNeuronView(value: unknown): NoahNeuronView | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const month = v.month as Record<string, unknown> | null, stored = v.stored as Record<string, unknown> | null, postpay = v.postpay as Record<string, unknown> | null;
  if (v.plan !== 'esim' && v.plan !== 'free') return null;
  if (month !== null && (!month || !whole(month.left) || !whole(month.included))) return null;
  if (!stored || !whole(stored.total) || !(stored.earliestExpiresAt === null || whole(stored.earliestExpiresAt))) return null;
  if (postpay !== null && (!postpay || !whole(postpay.usedMinor) || !whole(postpay.capMinor))) return null;
  return {
    plan: v.plan,
    month: month ? { left: month.left as number, included: month.included as number } : null,
    stored: { total: stored.total as number, earliestExpiresAt: stored.earliestExpiresAt as number | null },
    postpay: postpay ? { usedMinor: postpay.usedMinor as number, capMinor: postpay.capMinor as number } : null,
  };
}
