/**
 * 過去で試す（task 177。設計は docs/noah/spec-177-pain-table-and-replay.md の 3 章）。
 *
 * ふつうのエージェントは、作った後に未来を待って、効いたかどうかを知る。Noah の端末には、その負が「いつ起きたか」の記録がもうある。
 * だから、作ったエージェントを使い始める前に、「これが過去にあったら、困る前に届いていたか」を数えられる。
 *
 *  1. 負の流れ（lib/noah-need-frame.ts）の出来事から、負が起きた時を取り出す（1 日に 1 回。期日のある物は別に数える）。
 *  2. きっかけの候補を、決まった表から全部作る（毎週なら 7 曜日 × 10 の時刻 ＝ 70 通り）。LLM は使わない。0 円。
 *  3. 候補ごとに過去へ当て、「困る前に届いた回数」と「空振りの回数」を数える。一番良い候補を、設計図のきっかけにする。
 *  4. 本人には、作った事ではなく、過去の結果を 1 文で言う: 「過去 4 回のうち 4 回、困る約 3 時間前に届いていました。」
 *
 * 同じ設計図をほかの人が受け取った時も、その人の端末で、その人の過去に当て直す（合わせ直し）。
 * 動くのは設計図だけで、過去の記録は端末から出ない。
 *
 * 数えられるのは「いつ動くか」が合っていたかまで。中身の良さは、過去の文（pastInputs）で端末の中で試運転して、Jev が判定する。
 * 起きた時の記録は、本人が話した・調べた時刻で、負が起きた時刻そのものではない（近い目安）。画面でも「目安」と言う。
 * ここは通信も保存も時計もしない。学習も乱数も使わない。同じ入力なら同じ結果。
 */

import type { NoahRecurrence } from './noah-need-concepts.ts';
import type { EveNeedSpec } from './eve-need-spec.ts';
import type { NoahNeedFrame } from './noah-need-frame.ts';
import { NOAH_NEED_SOURCE_INFO, type NoahNeedEvent } from './noah-need-sources.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** 試す時刻（本人の時差での時）。 */
export const EVE_REPLAY_HOURS = [6, 7, 8, 12, 17, 18, 19, 20, 21, 22] as const;
/** 過去に当てるのに要る、負が起きた日の数。これより少ない時は、初めの案のままにする。 */
export const EVE_REPLAY_MIN_OCCURRENCES = 3;
/** 届いてから困るまでに要る、最短の間。 */
const MIN_LEAD = 30 * 60_000;
/** 「困る前に届いた」と数える、一番長い間（繰り返しごと）。 */
const MAX_LEAD: Readonly<Record<'daily' | 'weekly' | 'monthly', number>> = Object.freeze({ daily: 6 * HOUR, weekly: DAY, monthly: 5 * DAY });
/** 同じ点の候補から選ぶ時の、ちょうど良い間の目安。 */
const TARGET_LEAD: Readonly<Record<'daily' | 'weekly' | 'monthly', number>> = Object.freeze({ daily: 2 * HOUR, weekly: 3 * HOUR, monthly: 2 * DAY });
/** 空振り（届いたのに、その後に負の記録が無い回）の重さ。記録は負の一部しか写さないので、軽くする。 */
const WASTE_WEIGHT = 0.15;
const WEEKDAY = ['日', '月', '火', '水', '木', '金', '土'] as const;

export type EveReplayScore = {
  cron: string;
  label: string;
  /** 困る前に届いた回数。 */
  covered: number;
  /** 動いた回数（最初の負から最後の負までの間）。 */
  fires: number;
  /** 空振りの回数。 */
  wasted: number;
  /** 届いてから困るまでの間の真ん中の値（分）。届いた回が無ければ null。 */
  medianLeadMinutes: number | null;
  score: number;
};

export type EveReplay = {
  basis: 'schedule' | 'before-due' | 'none';
  /** 当てた、負が起きた回数。 */
  occurrences: number;
  /** 試した候補の数。 */
  tried: number;
  best: EveReplayScore | null;
  /** 設計図の初めの案（時間帯だけから決めた時刻）の結果。 */
  baseline: EveReplayScore | null;
  /** 本人に言う 1 文。当てられなかった時は null。 */
  sentence: string | null;
  /** 中身の試運転に使う、過去の本人の文（新しい順に 3 つまで）。端末の中だけで使う。慎重な流れでは空。 */
  pastInputs: { at: number; text: string }[];
};

type Occurrence = { at: number; text: string };
type Variant = { cron: string; label: string; match: (localDay: number) => boolean; hour: number };

const median = (list: readonly number[]) => {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** 予定の時刻で当てる出来事か（期日の無い、本人の行動か支払い。Noah での結果と、週ごとに測った物は時刻が負を表さない）。 */
const timed = (event: NoahNeedEvent) => !event.outcome && event.due == null && event.source !== 'screen-time' && event.source !== 'health';

/** 負が起きた時（本人の時差での 1 日に 1 回、その日の一番早い出来事）。古い順。 */
export function eveReplayOccurrences(frame: Pick<NoahNeedFrame, 'events'>, events: readonly NoahNeedEvent[], tzOffsetMinutes: number): Occurrence[] {
  const byDay = new Map<number, Occurrence>();
  for (const index of frame.events) {
    const event = events[index];
    if (!timed(event)) continue;
    const day = Math.floor((event.at + tzOffsetMinutes * 60_000) / DAY);
    const before = byDay.get(day);
    if (!before || event.at < before.at) byDay.set(day, { at: event.at, text: event.text });
  }
  return [...byDay.values()].sort((a, b) => a.at - b.at);
}

function variants(period: 'daily' | 'weekly' | 'monthly'): Variant[] {
  const out: Variant[] = [];
  if (period === 'daily') for (const hour of EVE_REPLAY_HOURS) out.push({ cron: `0 ${hour} * * *`, label: `毎日 ${hour} 時`, match: () => true, hour });
  // 1970-01-01 は木曜日（4）。
  if (period === 'weekly') for (let dow = 0; dow < 7; dow += 1) for (const hour of EVE_REPLAY_HOURS)
    out.push({ cron: `0 ${hour} * * ${dow}`, label: `毎週${WEEKDAY[dow]}曜の ${hour} 時`, match: (day) => (((day + 4) % 7) + 7) % 7 === dow, hour });
  if (period === 'monthly') for (let dom = 1; dom <= 28; dom += 1) for (const hour of [8, 20])
    out.push({ cron: `0 ${hour} ${dom} * *`, label: `毎月 ${dom} 日の ${hour} 時`, match: (day) => new Date(day * DAY).getUTCDate() === dom, hour });
  return out;
}

/** 設計図の cron（「0 時 日 月 曜日」）を、試せる形にする。読めない形は null。 */
function variantFromCron(cron: string | null, label: string): { variant: Variant; period: 'daily' | 'weekly' | 'monthly' } | null {
  const found = /^0 (\d{1,2}) (\*|\d{1,2}) \* (\*|[0-6])$/u.exec(cron ?? '');
  if (!found) return null;
  const hour = Number(found[1]);
  if (found[2] !== '*') { const dom = Number(found[2]); return { period: 'monthly', variant: { cron: cron as string, label, hour, match: (day) => new Date(day * DAY).getUTCDate() === dom } }; }
  if (found[3] !== '*') { const dow = Number(found[3]); return { period: 'weekly', variant: { cron: cron as string, label, hour, match: (day) => (((day + 4) % 7) + 7) % 7 === dow } }; }
  return { period: 'daily', variant: { cron: cron as string, label, hour, match: () => true } };
}

function evaluate(variant: Variant, period: 'daily' | 'weekly' | 'monthly', occurrences: readonly Occurrence[], tzOffsetMinutes: number): EveReplayScore {
  const tz = tzOffsetMinutes * 60_000;
  const maxLead = MAX_LEAD[period];
  const first = occurrences[0].at;
  const last = occurrences[occurrences.length - 1].at;
  const fires: number[] = [];
  for (let day = Math.floor((first - maxLead + tz) / DAY); day <= Math.floor((last + tz) / DAY); day += 1) {
    if (!variant.match(day)) continue;
    const at = day * DAY + variant.hour * HOUR - tz;
    if (at >= first - maxLead && at <= last) fires.push(at);
  }
  const used = new Set<number>();
  const leads: number[] = [];
  for (const occurrence of occurrences) {
    let fire: number | null = null;
    for (const at of fires) if (at <= occurrence.at - MIN_LEAD) fire = at;
    if (fire === null || occurrence.at - fire > maxLead) continue;
    used.add(fire);
    leads.push(occurrence.at - fire);
  }
  const wasted = fires.length - used.size;
  const score = leads.length / occurrences.length - WASTE_WEIGHT * (fires.length ? wasted / fires.length : 0);
  return {
    cron: variant.cron, label: variant.label, covered: leads.length, fires: fires.length, wasted,
    medianLeadMinutes: leads.length ? Math.round(median(leads) / 60_000) : null, score: Math.round(score * 1000) / 1000,
  };
}

const leadWords = (minutes: number) => (minutes < 90 ? `約 ${Math.round(minutes / 5) * 5} 分前` : minutes < 36 * 60 ? `約 ${Math.round(minutes / 60)} 時間前` : `約 ${Math.round(minutes / 1440)} 日前`);

/**
 * 設計図を、本人の過去に当てて合わせる。きっかけが予定（schedule）の時は、候補を全部試して一番良い物に替える。
 * きっかけが期日の前（before-due）の時は、期日のあった物と、実際に期日を過ぎた物を数える。声で呼ぶ物は当てない。
 */
export function eveNeedReplayFit(
  spec: EveNeedSpec,
  frame: Pick<NoahNeedFrame, 'events' | 'sensitive' | 'recurrence'>,
  events: readonly NoahNeedEvent[],
  options: { now: number; tzOffsetMinutes: number },
): { spec: EveNeedSpec; replay: EveReplay } {
  const own = frame.events.map((index) => events[index]);
  const pastInputs = frame.sensitive ? [] : own
    .filter((event) => !event.outcome && ['told', 'searched'].includes(NOAH_NEED_SOURCE_INFO[event.source].voice))
    .sort((a, b) => b.at - a.at)
    .filter((event, index, list) => list.findIndex((other) => other.text === event.text) === index)
    .slice(0, 3)
    .map((event) => ({ at: event.at, text: event.text }));
  const none: EveReplay = { basis: 'none', occurrences: 0, tried: 0, best: null, baseline: null, sentence: null, pastInputs };

  if (spec.trigger.type === 'before-due') {
    const due = own.filter((event) => typeof event.due === 'number');
    if (!due.length) return { spec, replay: none };
    const missed = due.filter((event) => event.overdue === true || (event.due as number) < options.now).length;
    const days = spec.trigger.beforeDays ?? 3;
    const sentence = missed
      ? `期日のあった ${due.length} 件のうち、期日を過ぎた ${missed} 件は、期日の ${days} 日前に知らせていたはずです（目安）。`
      : `期日のある ${due.length} 件を、期日の ${days} 日前に知らせます。`;
    return { spec, replay: { ...none, basis: 'before-due', occurrences: due.length, tried: 1, sentence } };
  }

  const base = spec.trigger.type === 'schedule' ? variantFromCron(spec.trigger.cron, spec.trigger.label) : null;
  const period: NoahRecurrence | null = base?.period ?? frame.recurrence.period;
  if (!base || !period || period === 'yearly') return { spec, replay: none };
  const occurrences = eveReplayOccurrences(frame, events, options.tzOffsetMinutes);
  if (occurrences.length < EVE_REPLAY_MIN_OCCURRENCES) return { spec, replay: { ...none, occurrences: occurrences.length } };

  const baseline = evaluate(base.variant, period, occurrences, options.tzOffsetMinutes);
  const target = TARGET_LEAD[period] / 60_000;
  // 点の高い順。同じ点なら、届いてから困るまでの間が目安（毎週なら 3 時間）に近い順。
  const order = (a: EveReplayScore, b: EveReplayScore) => b.score - a.score
    || Math.abs((a.medianLeadMinutes ?? Infinity) - target) - Math.abs((b.medianLeadMinutes ?? Infinity) - target);
  const scored = variants(period).map((variant) => evaluate(variant, period, occurrences, options.tzOffsetMinutes))
    .sort((a, b) => order(a, b) || a.cron.localeCompare(b.cron));
  // 初めの案と点も間も同じなら、替えない（理由の無い変更をしない）。
  const best = order(scored[0], baseline) < 0 ? scored[0] : baseline;
  const spanDays = Math.max(1, Math.round((occurrences[occurrences.length - 1].at - occurrences[0].at) / DAY) + 1);
  const sentence = best.covered
    ? `過去 ${spanDays} 日の ${occurrences.length} 回のうち ${best.covered} 回、困る${leadWords(best.medianLeadMinutes as number)}に届いていました（目安）。${best.wasted ? `空振りは ${best.wasted} 回。` : ''}`
    : `過去 ${spanDays} 日の ${occurrences.length} 回には、合う時刻が見つかりませんでした。呼んだ時に動きます。`;
  const tuned: EveNeedSpec = best.covered
    ? { ...spec, trigger: { type: 'schedule', label: best.label, cron: best.cron, beforeDays: null }, examples: [...spec.examples, ...pastInputs.filter((item) => !spec.examples.some((example) => example.input === item.text)).map((item) => ({ input: item.text, expect: spec.proof.check }))] }
    : spec;
  return { spec: tuned, replay: { basis: 'schedule', occurrences: occurrences.length, tried: scored.length + 1, best, baseline, sentence, pastInputs } };
}
