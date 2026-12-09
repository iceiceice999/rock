/**
 * 負の読み取り（task 176。設計は docs/noah/spec-176-need-resolution.md の 3 章）。
 *
 * 入口から来た出来事（lib/noah-need-sources.ts）を、同じ負ごとの「流れ」にまとめ、1 つの流れを欄に分けて読む。
 *
 *  まとめ方: 古い出来事から順に、意味の近さ（同じ負とみなす値以上）・同じ物の繰り返しの印・言葉の重なり（半分以上）の
 *           どれかで一番近い流れへ入れる。どれにも当たらなければ新しい流れにする。
 *  欄:      種類（9）・段階（5 と、その道のり）・分野（18）・繰り返し（言葉・予定・間隔から）・期日・ひと月の損（分と円）・
 *           気持ちの強さ・時間帯と曜日・場所・試した物と結果・もう消えたか・慎重か。欄ごとに確からしさ（0〜1）と根拠を持つ。
 *  強さ:    入口の重み × 古さの弱め。同じ入口・同じ日は一番強い 1 回だけ。期日が近い・期日を過ぎた・消えなかった物は強める。
 *
 * ここは通信も保存も時計もしない（時刻と時差は呼ぶ側が渡す）。学習も乱数も使わない。同じ入力なら同じ結果。
 */

import {
  NOAH_NEED_DOMAINS, NOAH_PAIN_KINDS, NOAH_PAIN_STAGES, NOAH_NEED_DOMAIN_LABEL, NOAH_PAIN_KIND_LABEL, NOAH_PAIN_STAGE_LABEL,
  noahNeedConcepts, noahTopKey, type NoahNeedConcepts, type NoahNeedDomain, type NoahPainKind, type NoahPainStage, type NoahRecurrence,
} from './noah-need-concepts.ts';
import { noahCentroid, noahCosine, noahTextHash } from './noah-need-embed.ts';
import { NOAH_NEED_SOURCE_INFO, noahNeedEventSensitive, type NoahNeedEvent, type NoahNeedEventSource } from './noah-need-sources.ts';
import { evePainTerms } from './eve-pain-intake.ts';

const DAY = 86_400_000;
const round3 = (value: number) => Math.round(value * 1000) / 1000;

export type NoahTimeBucket = 'morning' | 'daytime' | 'evening' | 'night';
export const NOAH_TIME_BUCKET_LABEL: Readonly<Record<NoahTimeBucket, string>> = Object.freeze({ morning: '朝', daytime: '昼', evening: '夕方から夜', night: '深夜' });

export type NoahNeedFrame = {
  /** 流れの印（一番古い出来事から作る。窓の中に残る限り変わらない）。 */
  id: string;
  /** 入っている出来事（events の番号、古い順）。 */
  events: number[];
  strength: number;
  /** 出来事のあった日の数。 */
  days: number;
  /** 本人が言った出来事（told）を含むか。 */
  told: boolean;
  kind: { top: NoahPainKind | null; scores: Partial<Record<NoahPainKind, number>>; confidence: number };
  stage: { current: NoahPainStage | null; path: NoahPainStage[]; confidence: number };
  domain: { top: NoahNeedDomain | null; scores: Partial<Record<NoahNeedDomain, number>>; confidence: number };
  recurrence: { period: NoahRecurrence | null; everyDays: number | null; basis: 'words' | 'source' | 'intervals' | null };
  due: { at: number | null; inDays: number | null; overdue: boolean };
  /** ひと月あたりの損の見込み。basis に何から出したかを書く（見込みである事を画面にも出す）。 */
  loss: { minutesPerMonth: number | null; yenPerMonth: number | null; basis: string[] };
  /** 気持ちの強さ（0〜1）。強い言葉と、日をまたいだ繰り返しから。 */
  intensity: number;
  when: { bucket: NoahTimeBucket | null; weekend: boolean | null };
  where: 'home' | 'work' | 'away' | null;
  tried: { solved: string[]; notSolved: string[]; declined: string[]; abandoned: number };
  /** 「消えた」と記録された後に、新しい出来事が無い。 */
  resolved: boolean;
  sensitive: boolean;
  /** 理由に引ける本人の言葉（慎重な時は空）。 */
  words: string[];
  /** 根拠（新しい順に 5 つまで。慎重な時は文を出さない）。 */
  evidence: { source: NoahNeedEventSource; at: number; text: string | null }[];
  /** 欄をつないだ 1 文。 */
  summary: string;
};

export type NoahNeedFrameInput = {
  events: readonly NoahNeedEvent[];
  /** events と同じ順の、文どうしの近さ用の数（埋め込みの kind は 'same'）。 */
  vectors: readonly Float32Array[];
  /** 同じ負とみなす値（埋め込みの sameThreshold）。 */
  sameThreshold: number;
  now: number;
  /** 本人の時差（分。日本は 540）。時間帯と曜日に使う。 */
  tzOffsetMinutes: number;
};

/** 1 回あたりの手間の見込み（分）。本人の記録が無い時だけ使い、「見込み」と書く。 */
const MINUTES_PER_TIME: Readonly<Partial<Record<NoahPainKind, number>>> = Object.freeze({ time: 20, decide: 15, find: 10, forget: 10, unknown: 30, people: 10 });
const PER_MONTH: Readonly<Record<NoahRecurrence, number>> = Object.freeze({ daily: 30, weekly: 4.3, monthly: 1, yearly: 1 / 12 });

const jaccard = (a: ReadonlySet<string>, b: ReadonlySet<string>) => {
  let both = 0;
  for (const term of a) if (b.has(term)) both += 1;
  return both / (a.size + b.size - both || 1);
};

/** 入口が示す種類（言葉に出なくても、入口から言える物）。 */
function sourceKinds(event: NoahNeedEvent): Partial<Record<NoahPainKind, number>> {
  switch (event.source) {
    case 'money': return { money: 1 };
    case 'screen-time': return { time: 1 };
    case 'health': return { body: 1 };
    case 'purchase': return event.series ? { forget: 0.3, money: 0.2 } : {};
    case 'reminder': return event.overdue ? { forget: 0.8 } : { forget: 0.3 };
    case 'mail': return event.amountYen ? { money: 0.5 } : event.due ? { forget: 0.4 } : {};
    case 'calendar': return event.due ? { forget: 0.2 } : {};
    default: return {};
  }
}

const periodFromGap = (days: number): NoahRecurrence | null =>
  days >= 0.7 && days <= 1.5 ? 'daily' : days >= 5.5 && days <= 8.5 ? 'weekly' : days >= 26 && days <= 35 ? 'monthly' : days >= 340 && days <= 390 ? 'yearly' : null;

function bucketOf(hour: number): NoahTimeBucket {
  return hour >= 5 && hour < 10 ? 'morning' : hour >= 10 && hour < 17 ? 'daytime' : hour >= 17 && hour < 23 ? 'evening' : 'night';
}

const median = (list: number[]) => {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** 出来事を流れにまとめ、欄を読む。強い順に返す。 */
export function noahNeedFrames(input: NoahNeedFrameInput): NoahNeedFrame[] {
  const { events, vectors, sameThreshold, now, tzOffsetMinutes } = input;
  if (events.length !== vectors.length) throw new Error('出来事と数の数が合いません。');
  const order = events.map((_, index) => index).sort((a, b) => events[a].at - events[b].at || events[a].source.localeCompare(events[b].source) || events[a].text.localeCompare(events[b].text));
  const concepts = events.map((event) => noahNeedConcepts(event.text));
  const terms = events.map((event) => evePainTerms(event.text));

  // 1. まとめる。
  type Group = { members: number[]; centroid: Float32Array; series: Set<string>; terms: Set<string> };
  const groups: Group[] = [];
  for (const index of order) {
    const event = events[index];
    let best: Group | null = null;
    let bestScore = 0;
    for (const group of groups) {
      const cos = noahCosine(vectors[index], group.centroid);
      const sameSeries = !!event.series && group.series.has(event.series);
      const overlap = terms[index].size >= 2 ? jaccard(terms[index], group.terms) : 0;
      const score = sameSeries ? 2 : cos >= sameThreshold ? 1 + cos : overlap >= 0.5 ? 1 + overlap / 2 : 0;
      if (score > bestScore) { best = group; bestScore = score; }
    }
    if (!best) { best = { members: [], centroid: vectors[index], series: new Set(), terms: new Set() }; groups.push(best); }
    best.members.push(index);
    best.centroid = noahCentroid(best.members.map((member) => vectors[member]));
    if (event.series) best.series.add(event.series);
    for (const term of terms[index]) best.terms.add(term);
  }

  // 2. 欄を読む。
  const frames = groups.map((group) => frameOf(group.members, events, concepts, now, tzOffsetMinutes));
  return frames.sort((a, b) => b.strength - a.strength || b.days - a.days || a.id.localeCompare(b.id));
}

function frameOf(members: number[], events: readonly NoahNeedEvent[], concepts: readonly NoahNeedConcepts[], now: number, tz: number): NoahNeedFrame {
  const list = members.map((index) => ({ index, event: events[index], concept: concepts[index] }));
  const decay = (event: NoahNeedEvent) => Math.pow(0.5, (now - event.at) / (NOAH_NEED_SOURCE_INFO[event.source].halfLifeDays * DAY));
  const weightOf = (event: NoahNeedEvent) => NOAH_NEED_SOURCE_INFO[event.source].weight * decay(event);

  // 強さ: 同じ入口・同じ日は一番強い 1 回だけ。
  const best = new Map<string, number>();
  for (const { event } of list) {
    let w = weightOf(event);
    if (event.overdue) w *= 1.5;
    if (event.due && event.due > now && event.due - now <= 3 * DAY) w *= 1.3;
    if (event.outcome && (event.outcome.result === 'not-solved' || event.outcome.result === 'abandoned')) w *= 1.2;
    const slot = `${event.source}\u0000${Math.floor(event.at / DAY)}`;
    best.set(slot, Math.max(best.get(slot) ?? 0, w));
  }
  const strength = round3([...best.values()].reduce((sum, value) => sum + value, 0));
  const dayList = [...new Set(list.map(({ event }) => Math.floor((event.at + tz * 60_000) / DAY)))].sort((a, b) => a - b);
  const told = list.some(({ event }) => NOAH_NEED_SOURCE_INFO[event.source].voice === 'told');

  // 種類と分野（出来事の重み付きの合計）。
  const kindScores: Partial<Record<NoahPainKind, number>> = {};
  const domainScores: Partial<Record<NoahNeedDomain, number>> = {};
  for (const { event, concept } of list) {
    const w = NOAH_NEED_SOURCE_INFO[event.source].weight;
    const kinds = { ...sourceKinds(event) };
    for (const [key, value] of Object.entries(concept.kinds) as [NoahPainKind, number][]) kinds[key] = Math.max(kinds[key] ?? 0, value);
    for (const [key, value] of Object.entries(kinds) as [NoahPainKind, number][]) kindScores[key] = (kindScores[key] ?? 0) + value * w;
    for (const [key, value] of Object.entries(concept.domains) as [NoahNeedDomain, number][]) domainScores[key] = (domainScores[key] ?? 0) + value * w;
  }
  const share = <K extends string>(scores: Partial<Record<K, number>>, top: K | null) => {
    const total = Object.values<number>(scores as Record<string, number>).reduce((sum, value) => sum + value, 0);
    return top && total > 0 ? round3((scores[top] ?? 0) / total) : 0;
  };
  const kindTop = noahTopKey(kindScores, NOAH_PAIN_KINDS);
  const domainTop = noahTopKey(domainScores, NOAH_NEED_DOMAINS);

  // 段階: 出来事ごとの段階を古い順に並べた道のり。今の段階は、新しい物ほど重く数える。
  const path: NoahPainStage[] = [];
  const stageScores: Partial<Record<NoahPainStage, number>> = {};
  for (const { event, concept } of list) {
    // 同じ文に 2 つの段階がある時（「相場 比較」）は、進んだ方を取る。
    const top = noahTopKey(concept.stages, NOAH_PAIN_STAGES, true);
    if (!top) continue;
    if (path[path.length - 1] !== top) path.push(top);
    stageScores[top] = (stageScores[top] ?? 0) + decay(event) * NOAH_NEED_SOURCE_INFO[event.source].weight;
  }
  let current = noahTopKey(stageScores, NOAH_PAIN_STAGES);
  if (path.length) current = path[path.length - 1];
  let stageConfidence = share(stageScores, current);
  if (!current) {
    // 言葉に段階が出ない時は、種類から決める（確からしさは低い）。
    const fromKind: Partial<Record<NoahPainKind, NoahPainStage>> = { decide: 'compare', unknown: 'research', find: 'research', forget: 'keep', money: 'compare', time: 'keep' };
    current = kindTop ? fromKind[kindTop] ?? null : null;
    stageConfidence = current ? 0.3 : 0;
  }

  // 繰り返し: 言葉 → 入口（予定の繰り返し・毎月の支払い）→ 日の間隔、の順に見る。
  let period: NoahRecurrence | null = null;
  let basis: NoahNeedFrame['recurrence']['basis'] = null;
  const wordPeriods = list.map(({ concept }) => concept.recurrence).filter((value): value is NoahRecurrence => !!value);
  const sourcePeriods = list.map(({ event }) => event.recurrence).filter((value): value is NoahRecurrence => !!value);
  if (wordPeriods.length) { period = wordPeriods[wordPeriods.length - 1]; basis = 'words'; }
  else if (sourcePeriods.length) { period = sourcePeriods[sourcePeriods.length - 1]; basis = 'source'; }
  let everyDays: number | null = null;
  if (dayList.length >= 3) {
    const gaps = dayList.slice(1).map((day, i) => day - dayList[i]);
    const mid = median(gaps);
    const spread = Math.sqrt(gaps.reduce((sum, gap) => sum + (gap - mid) ** 2, 0) / gaps.length) / (mid || 1);
    if (spread < 0.35) { everyDays = mid; if (!period) { period = periodFromGap(mid); if (period) basis = 'intervals'; } }
  }

  // 期日。
  let dueAt: number | null = null;
  for (const { event, concept } of list) {
    const candidates = [event.due ?? null, concept.dueInDays !== null ? event.at + concept.dueInDays * DAY : null];
    for (const at of candidates) if (at !== null && at >= now - DAY && (dueAt === null || at < dueAt)) dueAt = at;
  }
  const overdue = list.some(({ event }) => event.overdue === true);

  // ひと月の損（見込み）。
  const lossBasis: string[] = [];
  let minutesPerMonth: number | null = null;
  let yenPerMonth: number | null = null;
  const screen = list.filter(({ event }) => event.source === 'screen-time' && event.minutes);
  if (screen.length) { minutesPerMonth = Math.round(median(screen.map(({ event }) => event.minutes as number)) * 4.3); lossBasis.push('スクリーンタイムの週の時間'); }
  else if (kindTop && MINUTES_PER_TIME[kindTop] && (period || dayList.length >= 2)) {
    const perMonth = period ? PER_MONTH[period] : Math.max(1, dayList.length * 30 / Math.max(30, (now - list[0].event.at) / DAY));
    minutesPerMonth = Math.round((MINUTES_PER_TIME[kindTop] as number) * perMonth);
    lossBasis.push(`1 回 ${MINUTES_PER_TIME[kindTop]} 分の見込み × ${period ? NOAH_RECURRENCE_LABEL[period] : `ひと月 ${Math.round(perMonth * 10) / 10} 回`}`);
  }
  const monthly = list.filter(({ event }) => event.source === 'money' && event.recurrence === 'monthly' && event.amountYen);
  const fees = list.filter(({ event }) => event.source === 'money' && !event.recurrence && event.amountYen);
  const buys = list.filter(({ event }) => event.source === 'purchase' && event.amountYen);
  if (monthly.length) {
    // 店（series）ごとの真ん中の額を足す。
    const bySeries = new Map<string, number[]>();
    for (const { event } of monthly) bySeries.set(event.series ?? event.text, [...(bySeries.get(event.series ?? event.text) ?? []), event.amountYen as number]);
    yenPerMonth = Math.round([...bySeries.values()].reduce((sum, list) => sum + median(list), 0));
    lossBasis.push(`毎月の支払いの明細（${bySeries.size} 件）`);
  }
  if (fees.length) {
    const months = Math.max(1, (now - Math.min(...fees.map(({ event }) => event.at))) / (30 * DAY));
    yenPerMonth = (yenPerMonth ?? 0) + Math.round(fees.reduce((sum, { event }) => sum + (event.amountYen as number), 0) / months);
    lossBasis.push('手数料の明細');
  }
  if (!monthly.length && !fees.length && buys.length >= 2) {
    const months = Math.max(1, (now - Math.min(...buys.map(({ event }) => event.at))) / (30 * DAY));
    yenPerMonth = Math.round(buys.reduce((sum, { event }) => sum + (event.amountYen as number), 0) / months);
    lossBasis.push('買った記録の金額');
  }

  // 気持ちの強さ。
  const emotion = Math.max(0, ...list.filter(({ event }) => NOAH_NEED_SOURCE_INFO[event.source].voice === 'told').map(({ concept }) => concept.emotion));
  const intensity = round3(Math.min(1, emotion * 0.6 + Math.min(1, dayList.length / 5) * 0.4));

  // 時間帯・曜日・場所（本人の行動の出来事だけ。測った物と届いた物は、時刻が本人の様子を表さないので数えない）。
  // 予定の時刻と注文の時刻は、困った時刻を表さないので数えない。
  const acts = list.filter(({ event }) => ['told', 'searched'].includes(NOAH_NEED_SOURCE_INFO[event.source].voice) || event.source === 'history-visit');
  let bucket: NoahTimeBucket | null = null;
  let weekend: boolean | null = null;
  if (acts.length >= 3) {
    const local = acts.map(({ event }) => new Date(event.at + tz * 60_000));
    const counts = new Map<NoahTimeBucket, number>();
    for (const date of local) counts.set(bucketOf(date.getUTCHours()), (counts.get(bucketOf(date.getUTCHours())) ?? 0) + 1);
    const [topBucket, topCount] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (topCount / acts.length >= 0.6) bucket = topBucket;
    const weekendShare = local.filter((date) => date.getUTCDay() === 0 || date.getUTCDay() === 6).length / local.length;
    weekend = weekendShare >= 0.7 ? true : weekendShare <= 0.15 ? false : null;
  }
  const places = list.map(({ event }) => event.place).filter((place): place is 'home' | 'work' | 'away' => !!place);
  const where = places.length ? [...new Set(places)].sort((a, b) => places.filter((p) => p === b).length - places.filter((p) => p === a).length || a.localeCompare(b))[0] : null;

  // 試した物と結果。
  const tried = { solved: [] as string[], notSolved: [] as string[], declined: [] as string[], abandoned: 0 };
  let lastSolved = -Infinity;
  for (const { event } of list) {
    if (!event.outcome) continue;
    const { cardKey, result } = event.outcome;
    if (result === 'solved') { tried.solved.push(cardKey); lastSolved = Math.max(lastSolved, event.at); }
    else if (result === 'not-solved') tried.notSolved.push(cardKey);
    else if (result === 'declined') tried.declined.push(cardKey);
    else tried.abandoned += 1;
  }
  const resolved = lastSolved > -Infinity && !list.some(({ event }) => event.at > lastSolved && !event.outcome && NOAH_NEED_SOURCE_INFO[event.source].voice !== 'measured');

  const sensitive = list.some(({ event }) => noahNeedEventSensitive(event));
  const words: string[] = [];
  if (!sensitive) for (const { index } of [...list].reverse()) {
    for (const term of [...evePainTerms(events[index].text)].sort((a, b) => b.length - a.length || a.localeCompare(b)))
      if (term.length >= 2 && !words.some((word) => word.includes(term)) && words.length < 4) words.push(term);
  }
  const evidence = [...list].reverse().slice(0, 5).map(({ event }) => ({ source: event.source, at: event.at, text: sensitive ? null : event.text }));
  const first = list[0].event;

  const frame: NoahNeedFrame = {
    id: noahTextHash(`${first.source}\u0000${first.text}\u0000${first.at}`),
    events: members.slice().sort((a, b) => events[a].at - events[b].at),
    strength,
    days: dayList.length,
    told,
    kind: { top: kindTop, scores: kindScores, confidence: share(kindScores, kindTop) },
    stage: { current, path, confidence: round3(stageConfidence) },
    domain: { top: domainTop, scores: domainScores, confidence: share(domainScores, domainTop) },
    recurrence: { period, everyDays, basis },
    due: { at: dueAt, inDays: dueAt === null ? null : Math.max(0, Math.ceil((dueAt - now) / DAY)), overdue },
    loss: { minutesPerMonth, yenPerMonth, basis: lossBasis },
    intensity,
    when: { bucket, weekend },
    where,
    tried,
    resolved,
    sensitive,
    words,
    evidence,
    summary: '',
  };
  frame.summary = noahNeedFrameSummary(frame);
  return frame;
}

export const NOAH_RECURRENCE_LABEL: Readonly<Record<NoahRecurrence, string>> = Object.freeze({ daily: '毎日', weekly: '毎週', monthly: '毎月', yearly: '毎年' });

/** 欄をつないだ 1 文（画面と、Eve の設計図の「負」の欄に使う）。慎重な時は、分野と言葉を出さない。 */
export function noahNeedFrameSummary(frame: NoahNeedFrame): string {
  const parts: string[] = [];
  if (!frame.sensitive && frame.domain.top) parts.push(`${NOAH_NEED_DOMAIN_LABEL[frame.domain.top]}の事で`);
  if (frame.kind.top) parts.push(`「${NOAH_PAIN_KIND_LABEL[frame.kind.top]}」という負`);
  const head = parts.length ? `${parts.join('、')}。` : '困りごと。';
  const tail: string[] = [];
  if (frame.stage.current) tail.push(`今は${NOAH_PAIN_STAGE_LABEL[frame.stage.current]}`);
  if (frame.recurrence.period) tail.push(`${NOAH_RECURRENCE_LABEL[frame.recurrence.period]}起きる`);
  if (frame.when.bucket) tail.push(`${frame.when.weekend === true ? '週末の' : frame.when.weekend === false ? '平日の' : ''}${NOAH_TIME_BUCKET_LABEL[frame.when.bucket]}に多い`);
  if (frame.due.overdue) tail.push('期日を過ぎている物がある');
  else if (frame.due.inDays !== null) tail.push(frame.due.inDays === 0 ? '期日は今日' : `期日まであと ${frame.due.inDays} 日`);
  const loss: string[] = [];
  if (frame.loss.minutesPerMonth) loss.push(frame.loss.minutesPerMonth >= 120 ? `ひと月に約 ${Math.round(frame.loss.minutesPerMonth / 60)} 時間` : `ひと月に約 ${frame.loss.minutesPerMonth} 分`);
  if (frame.loss.yenPerMonth) loss.push(`ひと月に約 ${frame.loss.yenPerMonth.toLocaleString('ja-JP')} 円`);
  if (loss.length) tail.push(`${loss.join('と')}かかっていそう（見込み）`);
  if (frame.tried.notSolved.length) tail.push(`試して消えなかった物が ${frame.tried.notSolved.length} つある`);
  return `${head}${tail.length ? `${tail.join('、')}。` : ''}`;
}

/** 先に出してよい流れか（強さと、言った物・日をまたいだ繰り返し・近い期日・過ぎた期日のどれか）。消えた流れは出さない。 */
export const NOAH_NEED_FRAME_MIN_STRENGTH = 0.4;
export function noahNeedFrameEligible(frame: NoahNeedFrame): boolean {
  if (frame.resolved || frame.strength < NOAH_NEED_FRAME_MIN_STRENGTH) return false;
  return frame.told || frame.days >= 2 || frame.due.overdue || (frame.due.inDays !== null && frame.due.inDays <= 3);
}
