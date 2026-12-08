/**
 * Noah の「先に出す」仕組み（task 176。設計は docs/services/noah-need-signals.md）。
 *
 * SNS の推薦は、本人の行動（検索・閲覧・反応）から「今この人が欲しい物」を推定して先に出す。
 * Noah は同じ形を、本人が Noah に預けた信号だけで作る。推定するのは「欲しい物」ではなく「負（困りごと）」で、
 * 出すのは広告ではなく、その負を消す部品（data/noah-part-cards.json の pain が書かれたカード）である。
 *
 * 流れは SNS の推薦と同じ 4 段（X が公開した推薦の骨組み: 候補 → 除外 → 点数 → 偏りの調整）。
 *  1. 信号を読む（noahNeedSignalsFrom*）: 本人が許した入口の文だけ。許していない入口と、受け身の収集は入口で捨てる。
 *  2. 負の推定（noahNeedProfile）: 文を部品のカードに当て、カードごとに「どれだけ今困っていそうか」を足す。
 *     古い信号は半減期で弱め、同じ日の同じ入口からは 1 回しか数えない（1 晩に 50 回検索しても 1 回）。日をまたいで繰り返す負ほど強い。
 *  3. 出す（noahNeedFeed）: 断った物・隠した物を除き、点の順に並べ、同じ相手の道具は 1 つまでにして、理由の 1 文を付ける。
 *  4. 合う物が無い負（noahNeedGaps）: どのカードにも確かに当たらなかった文を、似た言葉どうしでまとめる。
 *     これが Eve に「作って」と頼む候補になる（本人が押した時だけ外へ出る。lib/eve-need-birth.ts）。
 *
 * 決まり:
 *  - ここは通信も保存も時計もしない。時刻は呼ぶ側が渡す。同じ入力なら同じ結果。学習も乱数も使わない（lib/noah-shelf.ts と同じ）。
 *  - この計算は本人の端末（ブラウザー・mii・スマホのアプリ）の中で動かす。信号の文も、推定した負も、サーバーへ送らない。
 *  - 健康・お金・家族など、人に見られたくない負は「慎重」の印を付け、理由に本人の言葉を引かない。画面の外（通知・ロック画面）に出さない。
 *  - 推定した負は、提案にしか使わない。実行・課金・送信・登録の承認にはしない。
 */

import { eveMatchPainCards, evePainCardKey, evePainCards, evePainTerms, EVE_PAIN_MIN_COVERAGE, type EvePainMatch } from './eve-pain-intake.ts';
import type { NoahPartCard } from './noah-part-cards.ts';

// ---------------------------------------------------------------------------
// 1. 入口と同意
// ---------------------------------------------------------------------------

/**
 * 読んでよい入口。どれも、本人が自分の手か声で Noah・Eve に向けて出した物か、本人が自分で書き出して渡した物。
 *  - pain-entrance: 「困りごとから選ぶ」（/noah/pain）に話した・書いた文。
 *  - eve-talk: Eve に話した・書いた文（声は、呼びかけかボタンで始めた時だけ。端末の中で文字にした物）。
 *  - noah-search: Noah の中の検索窓に打った言葉。
 *  - history-import: 本人が Google や Chrome から書き出した検索履歴のファイル（端末の中で読み、検索した言葉だけを取り出す）。
 */
export const NOAH_NEED_SOURCES = ['pain-entrance', 'eve-talk', 'noah-search', 'history-import'] as const;
export type NoahNeedSource = (typeof NOAH_NEED_SOURCES)[number];

/**
 * 読まない入口。設計で受け付けない（同意があっても読まない）。
 *  - ambient-mic / background-audio: 呼びかけていない時のマイク。本人以外の人の声も入り、その人は同意していない（盗聴の法律に当たる）。
 *  - other-app-scrape: 他のアプリの画面や通知を読む事。
 *  - third-party-data: 広告会社などから買った行動のデータ。
 */
export const NOAH_NEED_REFUSED = ['ambient-mic', 'background-audio', 'other-app-scrape', 'third-party-data'] as const;

/** 入口ごとの本人の許可。初めは全部オフ。本人が設定（推薦の設定）で入口ごとにオンにする。 */
export type NoahNeedConsent = Readonly<Partial<Record<NoahNeedSource, boolean>>>;

export type NoahNeedSignal = {
  source: NoahNeedSource;
  /** 本人の言葉。300 文字まで読む。 */
  text: string;
  /** 出した時刻（ミリ秒）。 */
  at: number;
};

export class NoahNeedConsentError extends Error {}

/**
 * 命に関わる言葉（lib/noah-wish.ts の crisis と同じ言葉）。この言葉が入った信号は、推定に一切使わない。
 * エージェントを勧めず、願いの入口の「相談できる窓口」の案内（119・110 と公式の窓口の一覧）に任せる。端末にも残さない。
 */
const CRISIS = /死にたい|しにたい|消えたい|きえたい|自殺|じさつ|いなくなりたい|生きるのが(?:つらい|辛い|しんどい)|生きていたくない|自傷|リスカ/u;
/** 命に関わる言葉が入っているか。画面は、これが真なら推定に渡さず、願いの入口の窓口の案内を出す。 */
export const noahNeedIsCrisis = (text: string) => CRISIS.test(String(text ?? '').normalize('NFKC'));

/** 入口ごとの重み。本人が困りごととして話した物が一番強く、書き出した検索履歴が一番弱い（ついでに調べた物も混ざるため）。 */
export const NOAH_NEED_WEIGHT: Readonly<Record<NoahNeedSource, number>> = Object.freeze({
  'pain-entrance': 1,
  'eve-talk': 0.8,
  'noah-search': 0.6,
  'history-import': 0.35,
});

/** 入口ごとの半減期（日）。検索は気が変わりやすいので短く、話した困りごとは長く残す。 */
export const NOAH_NEED_HALF_LIFE_DAYS: Readonly<Record<NoahNeedSource, number>> = Object.freeze({
  'pain-entrance': 21,
  'eve-talk': 14,
  'noah-search': 7,
  'history-import': 10,
});

/** これより古い信号は読まない（日）。 */
export const NOAH_NEED_WINDOW_DAYS = 90;
/** 1 つの信号で読む文字の数。 */
export const NOAH_NEED_MAX_CHARS = 300;
/** 1 回に読む信号の数（新しい順）。端末の中で 1 件 10 ミリ秒ほどかかるので、上限を置く。 */
export const NOAH_NEED_MAX_SIGNALS = 400;

const DAY = 86_400_000;

/**
 * 信号をそろえる。許可の無い入口・読まない入口・窓の外・空の文・命に関わる言葉の入った文は捨てる。同じ入口の同じ文は、新しい方だけ残す。
 * 読まない入口の物が混ざっていたら、黙って捨てずに止める（呼ぶ側の作りの誤りなので）。
 */
export function noahNeedSignals(raw: readonly { source: string; text: string; at: number }[], consent: NoahNeedConsent, now: number): NoahNeedSignal[] {
  const refused = new Set<string>(NOAH_NEED_REFUSED);
  const allowed = new Set<string>(NOAH_NEED_SOURCES);
  const seen = new Map<string, NoahNeedSignal>();
  for (const item of raw) {
    if (refused.has(item.source)) throw new NoahNeedConsentError(`入口 ${item.source} は、設計で読みません。`);
    if (!allowed.has(item.source)) throw new NoahNeedConsentError(`入口 ${item.source} は、知らない入口です。`);
    const source = item.source as NoahNeedSource;
    if (consent[source] !== true) continue;
    if (!Number.isFinite(item.at) || item.at > now || now - item.at > NOAH_NEED_WINDOW_DAYS * DAY) continue;
    const text = String(item.text ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim().slice(0, NOAH_NEED_MAX_CHARS);
    if (!text || noahNeedIsCrisis(text)) continue;
    const key = `${source}\u0000${text.toLowerCase()}`;
    const before = seen.get(key);
    if (!before || before.at < item.at) seen.set(key, { source, text, at: item.at });
  }
  return [...seen.values()].sort((a, b) => b.at - a.at || a.source.localeCompare(b.source) || a.text.localeCompare(b.text)).slice(0, NOAH_NEED_MAX_SIGNALS);
}

// ---------------------------------------------------------------------------
// 1b. 本人が書き出した検索履歴を読む（端末の中だけ）
// ---------------------------------------------------------------------------

/** 検索の言葉を取り出せる検索サイトと、言葉が入る URL の欄。 */
const SEARCH_HOSTS: readonly [RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$/u, 'q'], [/(^|\.)bing\.com$/u, 'q'], [/(^|\.)duckduckgo\.com$/u, 'q'], [/(^|\.)search\.yahoo\.(co\.jp|com)$/u, 'p'],
  [/(^|\.)youtube\.com$/u, 'search_query'], [/(^|\.)ecosia\.org$/u, 'q'], [/(^|\.)search\.brave\.com$/u, 'q'],
];

/** URL が検索の頁なら、検索した言葉を返す。そうでなければ null（閲覧した頁そのものは読まない）。 */
export function noahSearchQueryFromUrl(url: string): string | null {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  for (const [pattern, field] of SEARCH_HOSTS) {
    if (!pattern.test(host)) continue;
    if (field === 'search_query' && !parsed.pathname.startsWith('/results')) return null;
    if (field === 'q' && /(^|\.)google\./u.test(host) && !/^\/(search|webhp)?$/u.test(parsed.pathname)) return null;
    const value = parsed.searchParams.get(field)?.trim();
    return value ? value.slice(0, NOAH_NEED_MAX_CHARS) : null;
  }
  return null;
}

/** Google の「マイアクティビティ」の書き出しの題名から、検索した言葉を取り出す（英語と日本語の書き方）。 */
function queryFromActivityTitle(title: string): string | null {
  const english = /^Searched for (.+)$/u.exec(title);
  if (english) return english[1].trim();
  const japanese = /^(.+?)\s*を検索しました$/u.exec(title);
  if (japanese) return japanese[1].replace(/^「(.+)」$/u, '$1').trim();
  return null;
}

/**
 * 書き出した検索履歴のファイル（JSON の文字）を読み、検索した言葉だけを信号にする。読める形は 2 つ。
 *  - Google Takeout の「マイアクティビティ → 検索」（配列。各行に title と time）。
 *  - Google Takeout の Chrome の「BrowserHistory.json」（{"Browser History": [{ url, time_usec }]}）。検索の頁の URL から言葉だけを取る。
 * 閲覧した頁の URL・題名は残さない。窓の外（90 日より古い物）は読まない。読めない形なら空。
 */
export function noahNeedSignalsFromHistoryExport(json: string, now: number): { source: 'history-import'; text: string; at: number }[] {
  let value: unknown;
  try { value = JSON.parse(json); } catch { return []; }
  const out: { source: 'history-import'; text: string; at: number }[] = [];
  const push = (text: string | null, at: number) => {
    if (text && Number.isFinite(at) && at <= now && now - at <= NOAH_NEED_WINDOW_DAYS * DAY) out.push({ source: 'history-import', text, at });
  };
  if (Array.isArray(value)) {
    for (const row of value) {
      if (!row || typeof row !== 'object') continue;
      const { title, time } = row as { title?: unknown; time?: unknown };
      if (typeof title !== 'string' || typeof time !== 'string') continue;
      push(queryFromActivityTitle(title), Date.parse(time));
    }
  } else if (value && typeof value === 'object' && Array.isArray((value as Record<string, unknown>)['Browser History'])) {
    for (const row of (value as { 'Browser History': unknown[] })['Browser History']) {
      if (!row || typeof row !== 'object') continue;
      const { url, time_usec } = row as { url?: unknown; time_usec?: unknown };
      if (typeof url !== 'string' || typeof time_usec !== 'number') continue;
      push(noahSearchQueryFromUrl(url), Math.floor(time_usec / 1000));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. 負の推定
// ---------------------------------------------------------------------------

/**
 * 人に見られたくない負の言葉。当たった信号から生まれた負は「慎重」にする。
 * 慎重な負は、理由に本人の言葉を引かず、通知・ロック画面・人と共有する画面に出さない。
 */
const SENSITIVE = /病|症|薬|痛|診|医|妊|生理|メンタル|うつ|鬱|不眠|眠れ|死|自殺|借金|ローン|返済|滞納|債務|破産|給料|年収|貯金|離婚|浮気|別れ|DV|虐待|いじめ|性|宗教|政治|障害|介護|葬|遺産|相続|逮捕|裁判|弁護士|depress|anxiety|debt|loan|divorce|pregnan|therapy|lawsuit/iu;

/** 人に見られたくない言葉が入っているか（端末に残すかどうかを決める所が使う）。 */
export const noahNeedIsSensitive = (text: string) => SENSITIVE.test(String(text ?? '').normalize('NFKC'));

export type NoahNeedHit = {
  /** 部品のカードの鍵（相手の id # 道具の名前）。 */
  cardKey: string;
  /** その日・その入口での 1 回の強さ（入口の重み × 当たりの割合 × 古さの弱め）。 */
  strength: number;
};

export type NoahNeedEntry = {
  cardKey: string;
  card: NoahPartCard;
  /** 推定した強さ。大きいほど、今困っていそう。 */
  strength: number;
  /** 当たった日の数（入口をまたいで数える）。繰り返しの強さを理由に使う。 */
  days: number;
  /** 当たった入口。 */
  sources: NoahNeedSource[];
  /** 理由に使える、本人の言葉（一番強かった信号の、当たった語）。慎重な時は使わない。 */
  terms: string[];
  /** 人に見られたくない負か。 */
  sensitive: boolean;
  /** 一番新しく当たった時刻。 */
  lastAt: number;
};

/** まだどのカードにも確かに当たらなかった信号（合う物が無い負の元）。 */
export type NoahNeedUnmet = { signal: NoahNeedSignal; terms: string[]; strength: number; sensitive: boolean };

export type NoahNeedProfile = { entries: NoahNeedEntry[]; unmet: NoahNeedUnmet[] };

/** 1 つの信号から読むカードの数。 */
const HITS_PER_SIGNAL = 3;
/** 2 位以下のカードは、1 位の点のこの割合以上の時だけ数える（ついでに当たった物を数えない）。 */
const SECOND_HIT_SHARE = 0.75;

const decay = (signal: NoahNeedSignal, now: number) => Math.pow(0.5, (now - signal.at) / (NOAH_NEED_HALF_LIFE_DAYS[signal.source] * DAY));
const dayOf = (at: number) => Math.floor(at / DAY);
const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** 確かに当たったか（eve-pain-intake.ts が自分で道を選ぶ時と同じ基準）。 */
const firmMatch = (match: EvePainMatch) => match.firm && match.coverage >= EVE_PAIN_MIN_COVERAGE;

/**
 * 信号から、本人の負を推定する。カードは pain が書かれた物だけを使う（推測で書いた困りごとで選ばない）。
 * 同じカードに、同じ日・同じ入口から何度当たっても、一番強い 1 回だけを数える。
 * どのカードにも確かに当たらなかった信号は unmet に入れる（合う物が無い負の元）。
 */
export function noahNeedProfile(signals: readonly NoahNeedSignal[], cards: readonly NoahPartCard[], now: number): NoahNeedProfile {
  const painCards = evePainCards(cards);
  const byKey = new Map(painCards.map((card) => [evePainCardKey(card), card]));
  // 同じ文を何度も当てない（書き出した検索履歴には同じ言葉が多い）。
  const matchCache = new Map<string, EvePainMatch[]>();
  const best = new Map<string, { strength: number; terms: string[]; signal: NoahNeedSignal; sensitive: boolean }>();
  const unmet: NoahNeedUnmet[] = [];
  for (const signal of signals) {
    const key = signal.text.toLowerCase();
    let matches = matchCache.get(key);
    if (!matches) { matches = eveMatchPainCards({ text: signal.text }, painCards, HITS_PER_SIGNAL); matchCache.set(key, matches); }
    const sensitive = SENSITIVE.test(signal.text);
    const weight = NOAH_NEED_WEIGHT[signal.source] * decay(signal, now);
    const firm = matches.filter(firmMatch);
    if (!firm.length) {
      const terms = [...evePainTerms(signal.text)].sort();
      if (terms.length) unmet.push({ signal, terms, strength: round3(weight), sensitive });
      continue;
    }
    const top = firm[0].score;
    for (const match of firm) {
      if (match.score < top * SECOND_HIT_SHARE) continue;
      const cardKey = evePainCardKey(match.card);
      const strength = weight * match.coverage;
      const slot = `${cardKey}\u0000${signal.source}\u0000${dayOf(signal.at)}`;
      const before = best.get(slot);
      // 理由に引くのは、本人の文に実際にある語だけ（照合のために足した英語の言い換えは引かない）。
      // 長い語を先にし、ほかの語の一部になっている語（「不動産」の「不動」）は外す。
      const own = match.terms
        .filter((term) => signal.text.toLowerCase().includes(term.toLowerCase()))
        .sort((a, b) => b.length - a.length || a.localeCompare(b))
        .filter((term, index, list) => !list.slice(0, index).some((longer) => longer.includes(term)));
      if (!before || before.strength < strength) best.set(slot, { strength, terms: own, signal, sensitive: sensitive || SENSITIVE.test(match.card.pain ?? '') });
    }
  }
  const entries = new Map<string, { strength: number; days: Set<number>; sources: Set<NoahNeedSource>; terms: string[]; termsStrength: number; sensitive: boolean; lastAt: number }>();
  for (const [slot, hit] of best) {
    const cardKey = slot.split('\u0000')[0];
    const entry = entries.get(cardKey) ?? { strength: 0, days: new Set<number>(), sources: new Set<NoahNeedSource>(), terms: [], termsStrength: -1, sensitive: false, lastAt: 0 };
    entry.strength += hit.strength;
    entry.days.add(dayOf(hit.signal.at));
    entry.sources.add(hit.signal.source);
    if (hit.strength > entry.termsStrength) { entry.terms = hit.terms.slice(0, 3); entry.termsStrength = hit.strength; }
    entry.sensitive ||= hit.sensitive;
    entry.lastAt = Math.max(entry.lastAt, hit.signal.at);
    entries.set(cardKey, entry);
  }
  return {
    entries: [...entries.entries()]
      .map(([cardKey, entry]) => ({
        cardKey,
        card: byKey.get(cardKey) as NoahPartCard,
        strength: round3(entry.strength),
        days: entry.days.size,
        sources: NOAH_NEED_SOURCES.filter((source) => entry.sources.has(source)),
        terms: entry.terms,
        sensitive: entry.sensitive,
        lastAt: entry.lastAt,
      }))
      .sort((a, b) => b.strength - a.strength || b.lastAt - a.lastAt || a.cardKey.localeCompare(b.cardKey)),
    unmet: unmet.sort((a, b) => b.strength - a.strength || b.signal.at - a.signal.at),
  };
}

// ---------------------------------------------------------------------------
// 3. 出す
// ---------------------------------------------------------------------------

/** ホームの「今きいていそうな物」に出す数。多く出すと、見張られている感じが強くなる。 */
export const NOAH_NEED_FEED_SIZE = 3;
/** 出すのに要る強さ（古くなって弱まった物を出さないため）。 */
export const NOAH_NEED_MIN_STRENGTH = 0.4;
/**
 * 1 日だけで出してよい入口。本人が困りごととして話した物（困りごとから選ぶ・Eve への話）だけ。
 * 検索（Noah の検索窓・書き出した履歴）は、ついでに調べた物も混ざるので、2 日以上に分けて当たった時だけ出す。
 */
export const NOAH_NEED_TOLD_SOURCES: readonly NoahNeedSource[] = ['pain-entrance', 'eve-talk'];
/** 出してよい負か（強さと、話した物か日をまたいだ繰り返しか）。 */
export const noahNeedEligible = (entry: Pick<NoahNeedEntry, 'strength' | 'days' | 'sources'>) =>
  entry.strength >= NOAH_NEED_MIN_STRENGTH && (entry.days >= 2 || entry.sources.some((source) => NOAH_NEED_TOLD_SOURCES.includes(source)));
/** 断った・隠した物を、次に出すまでの日数（Eve の生む候補と同じ 30 日。2026-12-04 の決定）。 */
export const NOAH_NEED_QUIET_DAYS = 30;

/** 負の台帳（lib/noah-pain-ledger.ts）で、このカードを通った道の成績。無ければ 1。 */
export type NoahNeedProof = (cardKey: string) => { runs: number; accepted: number } | null;

export type NoahNeedPick = {
  cardKey: string;
  card: NoahPartCard;
  score: number;
  /** 画面に出す理由の 1 文。 */
  reason: string;
  /** 人に見られたくない負か。通知・ロック画面・共有する画面には出さない。 */
  sensitive: boolean;
};

/**
 * 推定した負から、ホームに出す物を選ぶ。
 *  - 除外: 本人が断った・隠した物（30 日）、弱すぎる物と検索 1 日だけの物（noahNeedEligible）、読み取りだけでない道具（相手の所を書き換えうる物は勝手に勧めない）。
 *  - 点: 推定した強さ × 確かめた成績（負の台帳で「消えた」と記録された割合。Laplace 平滑化。記録が無ければ 1）× 確かめられる点が書いてあれば 1.1。
 *  - 偏りの調整: 同じ相手の道具は 1 つまで。
 */
export function noahNeedFeed(
  profile: NoahNeedProfile,
  options: { now: number; declined?: readonly { cardKey: string; at: number }[]; hidden?: readonly string[]; proof?: NoahNeedProof; size?: number },
): NoahNeedPick[] {
  const quiet = new Set((options.declined ?? []).filter((item) => options.now - item.at < NOAH_NEED_QUIET_DAYS * DAY).map((item) => item.cardKey));
  const hidden = new Set(options.hidden ?? []);
  const picks: NoahNeedPick[] = [];
  const servers = new Set<string>();
  const scored = profile.entries
    .filter((entry) => noahNeedEligible(entry) && !quiet.has(entry.cardKey) && !hidden.has(entry.card.server) && !hidden.has(entry.cardKey) && entry.card.readOnly)
    .map((entry) => {
      const proof = options.proof?.(entry.cardKey) ?? null;
      const proven = proof ? 2 * (proof.accepted + 1) / (proof.runs + 2) : 1;
      return { entry, score: round3(entry.strength * proven * (entry.card.evidence ? 1.1 : 1)) };
    })
    .sort((a, b) => b.score - a.score || b.entry.lastAt - a.entry.lastAt || a.entry.cardKey.localeCompare(b.entry.cardKey));
  for (const { entry, score } of scored) {
    if (picks.length >= (options.size ?? NOAH_NEED_FEED_SIZE)) break;
    if (servers.has(entry.card.server)) continue;
    servers.add(entry.card.server);
    picks.push({ cardKey: entry.cardKey, card: entry.card, score, reason: noahNeedReason(entry), sensitive: entry.sensitive });
  }
  return picks;
}

const SOURCE_WORD: Readonly<Record<NoahNeedSource, string>> = Object.freeze({
  'pain-entrance': '困りごととして話してくれた',
  'eve-talk': 'Eve に話してくれた',
  'noah-search': 'Noah で調べていた',
  'history-import': '検索していた',
});

/**
 * 理由の 1 文。本人が「なぜこれが出たか」を必ずわかるようにする（見張られている感じを減らし、違えば断れるように）。
 * 慎重な負は本人の言葉を引かず、入口だけを言う（横から画面を見られても中身がわからないように）。
 */
export function noahNeedReason(entry: Pick<NoahNeedEntry, 'terms' | 'days' | 'sources' | 'sensitive'>): string {
  const where = SOURCE_WORD[entry.sources[0] ?? 'noah-search'];
  if (entry.sensitive) return `最近${where}事に合いそうなので出しました。違えば「これじゃない」を押してください。`;
  const words = entry.terms.slice(0, 2).map((term) => `「${term}」`).join('');
  const repeat = entry.days >= 2 ? `${entry.days}日に分けて` : '';
  return `${words || '最近の言葉'}を${repeat}${where}ので出しました。`;
}

// ---------------------------------------------------------------------------
// 4. 合う物が無い負
// ---------------------------------------------------------------------------

/** 同じ負とみなす、言葉の重なり（Jaccard）。 */
export const NOAH_NEED_GAP_OVERLAP = 0.5;

export type NoahNeedGap = {
  /** 似た言葉をまとめた、負の印（並べた言葉。8 つまで）。Eve の作る列では、この印だけで同じ負を数える。 */
  signature: string[];
  /** 本人の言葉の代表（一番新しい物）。本人の画面にだけ出す。Eve へは本人が見て押した時だけ送る。 */
  example: string;
  strength: number;
  days: number;
  sensitive: boolean;
};

const jaccard = (a: readonly string[], b: readonly string[]) => {
  const left = new Set(a);
  const both = b.filter((term) => left.has(term)).length;
  return both / (left.size + b.length - both || 1);
};

/**
 * どのカードにも確かに当たらなかった信号を、似た言葉どうしでまとめ、強い順に返す。
 * まとめ方は貪欲法（強い信号から順に、重なりが一番大きい群へ入れる。0.5 未満なら新しい群）。同じ入力なら同じ結果。
 */
export function noahNeedGaps(profile: Pick<NoahNeedProfile, 'unmet'>, options: { declined?: readonly { signature: readonly string[]; at: number }[]; now: number }): NoahNeedGap[] {
  const groups: { terms: string[]; strength: number; days: Set<number>; sources: Set<NoahNeedSource>; example: NoahNeedSignal; sensitive: boolean }[] = [];
  for (const item of profile.unmet) {
    let target: (typeof groups)[number] | null = null;
    let overlap = 0;
    for (const group of groups) {
      const value = jaccard(group.terms, item.terms);
      if (value >= NOAH_NEED_GAP_OVERLAP && value > overlap) { target = group; overlap = value; }
    }
    if (!target) { groups.push({ terms: [...item.terms], strength: 0, days: new Set(), sources: new Set(), example: item.signal, sensitive: false }); target = groups[groups.length - 1]; }
    target.strength += item.strength;
    target.days.add(dayOf(item.signal.at));
    target.sources.add(item.signal.source);
    target.sensitive ||= item.sensitive;
    if (item.signal.at > target.example.at) target.example = item.signal;
  }
  const quiet = (options.declined ?? []).filter((item) => options.now - item.at < NOAH_NEED_QUIET_DAYS * DAY);
  return groups
    // 出す側と同じ規則: 話した物か、2 日以上に分けて当たった物だけ（noahNeedEligible）。
    .filter((group) => noahNeedEligible({ strength: group.strength, days: group.days.size, sources: [...group.sources] }))
    .map((group) => ({ signature: [...group.terms].sort().slice(0, 8), example: group.example.text, strength: round3(group.strength), days: group.days.size, sensitive: group.sensitive }))
    .filter((gap) => !quiet.some((item) => jaccard(item.signature, gap.signature) >= NOAH_NEED_GAP_OVERLAP))
    .sort((a, b) => b.strength - a.strength || b.days - a.days || a.signature.join(',').localeCompare(b.signature.join(',')));
}
