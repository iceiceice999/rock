/**
 * 掲載中の Agent の詳細の「一番上の箱」と「相場とニュース」の、通信しない式（作業票 297。設計: docs/noah/memo-20261214-design.md の 3 章）。
 * 本人（2026-12-14）: チャートは「小さくして下へ置く」。一番上は「新しい案の見本を 3 つ」。本人は実物を見て選ぶので、3 つとも本物の頁の上で動く。
 * d「成果」（数字が主役）。作業票 324。設計: docs/noah/memo-20261222-design.md の 4 章。
 * 画面は components/noah-detail-top.tsx と components/noah-market-glance.tsx。数は作らない（取れない数は null にして、画面は出さない）。
 */
import { marketDefaultMonth, marketPercent, marketProbability, type MarketActivity, type MarketItem } from './noah-market-view.ts';
import type { PointMarketPoint } from './noah-point-market.ts';

/** 見本の名前。a「ひとこと」（文字が主役）・b「やってみせる」（動きが主役）・c「箱」（物が主役）。 */
export type NoahDetailTopSample = 'a' | 'b' | 'c' | 'd';
export const NOAH_DETAIL_TOP_SAMPLES: readonly NoahDetailTopSample[] = ['a', 'b', 'c', 'd'];
/** 何も付いていない時の見本。本人が選んだら、この定数を替える（設計書 3.3・13 章の問い 1）。 */
export const NOAH_DETAIL_TOP_DEFAULT: NoahDetailTopSample = 'a';
/** a の 1 文の長さ（説明の先頭から取る字の数）。 */
export const NOAH_DETAIL_LINE_MAX = 60;
/** c の「箱の中身」に並べる、できる事の数。 */
export const NOAH_DETAIL_USES_MAX = 3;
/** 「相場とニュース」のニュースの行の数と、コメントから取る字の数。 */
export const NOAH_GLANCE_NEWS_MAX = 3;
export const NOAH_GLANCE_COMMENT_MAX = 40;

/** ?top= の値。知らない値・無い時は null（呼ぶ側が既定の見本にする）。 */
export function noahDetailTopParam(value: unknown): NoahDetailTopSample | null {
  return typeof value === 'string' && (NOAH_DETAIL_TOP_SAMPLES as readonly string[]).includes(value) ? value as NoahDetailTopSample : null;
}

/** ?view= の値。`market` の時だけ、作業票 276 の並び（市場のページ）。 */
export function noahDetailView(value: unknown): 'market' | null {
  return value === 'market' ? 'market' : null;
}

/** 字を、見た目の字の数（書記素）で切る。切った時は末尾に「…」。 */
export function noahClip(text: string, max: number): string {
  const clean = text.replace(/\s+/gu, ' ').trim();
  const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const chars = segmenter ? Array.from(segmenter.segment(clean), (part) => part.segment) : Array.from(clean);
  return chars.length <= max ? clean : `${chars.slice(0, max).join('').trimEnd()}…`;
}

/** 見本 d に出す本人の照合済み着金。 */
export type NoahDetailOutcome =
  | { kind: 'signed-out' }
  | { kind: 'paid'; paidYen: number; partial: boolean; matched: number | null; pending: number | null; costYen: number | null; netYen: number | null }
  | { kind: 'none'; pending: number | null }
  | { kind: 'over-limit' }
  | { kind: 'unknown' };

function observationNumber(value: unknown, allowNegative = false): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && (allowNegative || value >= 0));
}

export function noahDetailOutcome({ status, observation }: { status: number | null; observation: unknown }): NoahDetailOutcome {
  if (status === 401) return { kind: 'signed-out' };
  if (status !== 200 || !observation || typeof observation !== 'object') return { kind: 'unknown' };
  const { kind, state, paidYen, matchedWorkCount, pendingWorkCount, costYen, netYen } = observation as Record<string, unknown>;
  if (kind !== 'owner-observations' || (state !== 'observed' && state !== 'partial' && state !== 'unobserved' && state !== 'over-limit')
    || !observationNumber(paidYen) || !observationNumber(matchedWorkCount) || !observationNumber(pendingWorkCount)
    || !observationNumber(costYen) || !observationNumber(netYen, true)) return { kind: 'unknown' };
  if (state === 'over-limit') return { kind: 'over-limit' };
  if (state === 'unobserved' || paidYen === null) return { kind: 'none', pending: pendingWorkCount };
  const complete = costYen !== null && netYen !== null;
  return { kind: 'paid', paidYen, partial: state === 'partial', matched: matchedWorkCount, pending: pendingWorkCount,
    costYen: complete ? costYen : null, netYen: complete ? netYen : null };
}

export function noahDetailDoing({ standing, pending, now }: { standing?: { text: string; at: number } | null; pending?: number | null; now: number }): { text: string; at: number | null } | { pending: number } | null {
  if (standing) {
    const text = noahClip(standing.text, NOAH_DETAIL_LINE_MAX);
    if (text) return { text, at: Number.isFinite(standing.at) && standing.at <= now ? standing.at : null };
  }
  return typeof pending === 'number' && Number.isSafeInteger(pending) && pending >= 1 ? { pending } : null;
}

/** 「いま」に出してよい知らせの古さ（候補）。これより古い時は出さない。 */
export const NOAH_DETAIL_NOTICE_MS = 24 * 3_600_000;
/** fixed: Noah の決まった文（画面が、その言葉に訳す）。偽なら Agent が書いた文（訳さず、そのまま出す）。 */
export type NoahDetailNotice = { text: string; at: number; fixed: boolean };
/** 続けて任せるの返事（GET /api/noah/standing）のうち、見本 d が使う所。 */
type StandingNotice = { agentId: string; kind: string; code: string | null; title: string; body: string; question: string | null; state: string; createdAt: number };
/**
 * 見本 d の「いま」に出す知らせ。本人（ownerScope）の、その Agent（agentId が同じ物）の、一番新しい 1 つだけ。
 * 名前が似ている・同じ人の物、などの推測では結び付けない。本人の印が合わない時・開いていない時・当たる行が無い時は null（件数だけを出す）。
 * codeText は、決まった符号の知らせ（notice）を文にする式（components/noah-standing.tsx の standingCodeText）。
 */
export function noahDetailStanding({ view, ownerScope, agentId, codeText, now }: { view: unknown; ownerScope: string | null; agentId: string; codeText: (code: string | null) => string | null; now: number }): NoahDetailNotice | null {
  const v = view as { open?: unknown; ownerScope?: unknown; agents?: unknown; messages?: unknown } | null;
  if (!ownerScope || v?.open !== true || v.ownerScope !== ownerScope || !Array.isArray(v.messages)) return null;
  // 動いている（on）Agent だけ。止まっている・確かめが要る・一覧に無い時は「いま」と言わない。
  if (!Array.isArray(v.agents) || !(v.agents as { agentId?: unknown; state?: unknown }[]).some((agent) => agent?.agentId === agentId && agent.state === 'on')) return null;
  const latest = (v.messages as StandingNotice[])
    .filter((m) => m?.agentId === agentId && m.state !== 'dropped' && Number.isFinite(m.createdAt))
    .reduce<StandingNotice | null>((best, m) => (best && best.createdAt >= m.createdAt ? best : m), null);
  if (!latest || now - latest.createdAt > NOAH_DETAIL_NOTICE_MS) return null;
  const fixed = latest.kind === 'notice' ? codeText(latest.code) : latest.kind === 'ask' && latest.state === 'expired' ? codeText('ask-expired') : null;
  const text = fixed ?? (latest.kind === 'ask' ? latest.question : latest.title || latest.body);
  return text?.trim() ? { text, at: latest.createdAt, fixed: fixed !== null } : null;
}

/** 「つないだ人」。Pass の枚数、無ければ詳細の利用の数。1 より小さい時・数でない時は null（出さない）。 */
export function noahDetailHolders(input: { pass?: { holders: number } | null; users?: number | null }): number | null {
  const value = input.pass ? input.pass.holders : input.users;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? value : null;
}

/** 「コメント」の数。口コミの入口が返した数のまま。読めていない・数でない時は null（出さない）。0 は出す（入口が 0 と返した事実）。 */
export function noahDetailComments(summary: { comments: number } | null | undefined): number | null {
  const value = summary?.comments;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** 質の言葉（R-noah-detail-13）。responded: Noah の握手に、接続先が応答した。returned: 人が Noah から頼んで、動かし終えた記録がある（成果が空の時・画像が未受取の時も入るので、画面の言葉は「Noah から動かした記録あり」）。 */
export type NoahDetailQuality = 'responded' | 'returned';
/**
 * 上の箱の、数の隣に出す質の言葉。元にするのは、Noah が確かめた記録（握手の表の段。詳細の返事の connect.level）だけ。
 * 1 は「巡回の握手に応答した」、2 は「人が Noah から頼んで、動かし終えた」。点数は作らない。
 * 記録が無い時（0・数でない）と、今はつなげない物（badge が blocked）では、何も出さない。試験の記録は、今は無いので、その言葉も無い。
 */
export function noahDetailQuality(input: { level?: unknown; badge?: unknown }): NoahDetailQuality[] {
  if (input.badge === 'blocked' || (input.level !== 1 && input.level !== 2)) return [];
  return input.level === 2 ? ['responded', 'returned'] : ['responded'];
}

/** 見本 a の 1 文。ピンの「渡す物 → 返る物」、無ければ説明の先頭 60 字。どちらも無ければ null。 */
export function noahDetailLine(input: { pin?: { give: string; get: string } | null; summary?: string | null }): { give: string; get: string } | { text: string } | null {
  if (input.pin?.give && input.pin.get) return { give: input.pin.give, get: input.pin.get };
  const summary = input.summary?.trim();
  return summary ? { text: noahClip(summary, NOAH_DETAIL_LINE_MAX) } : null;
}

/** 見本 b の 3 コマの材料。「渡す物」と「返る物」。source は、どの材料から作ったか（試験と画面の札）。 */
export type NoahDetailDemo = { give: string; get: string; source: 'example' | 'starter' | 'pin' };

/**
 * 見本 b の材料の順（設計書 3.3）: 用途の例（guide.examples[0]）→ はじめの依頼例（starter）→ ピン（pin.give・pin.get）。
 * はじめの依頼例は返答の例を持たないので、返る物はピンの get か、説明の先頭を使う。どれも無い時は null（画面は a で出す）。
 */
export function noahDetailDemo(input: {
  example?: { input: string; output: string } | null; starter?: { input: string } | null; pin?: { give: string; get: string } | null; summary?: string | null;
}): NoahDetailDemo | null {
  if (input.example?.input && input.example.output) return { give: input.example.input, get: input.example.output, source: 'example' };
  const fallback = input.pin?.get || (input.summary?.trim() ? noahClip(input.summary, NOAH_DETAIL_LINE_MAX) : '');
  if (input.starter?.input && fallback) return { give: input.starter.input, get: fallback, source: 'starter' };
  if (input.pin?.give && input.pin.get) return { give: input.pin.give, get: input.pin.get, source: 'pin' };
  return null;
}

/** 出す見本。b は材料が無い Agent では a にする（設計書 3.3）。 */
export function noahDetailTopSample(requested: NoahDetailTopSample | null | undefined, material: { demo: NoahDetailDemo | null }): NoahDetailTopSample {
  const sample = requested ?? NOAH_DETAIL_TOP_DEFAULT;
  return sample === 'b' && !material.demo ? 'a' : sample;
}

/** 見本 c の「箱の中身」。できる事の名前を、重ねずに 3 つまで。 */
export function noahDetailUses(names: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const name of names) {
    const clean = name?.replace(/\s+/gu, ' ').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean); out.push(noahClip(clean, 24));
    if (out.length === NOAH_DETAIL_USES_MAX) break;
  }
  return out;
}

/** 日本時間の月（YYYY-MM）。 */
export function noahJstMonth(ms: number): string {
  const date = new Date(ms + 9 * 3_600_000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 「相場とニュース」の閉じた 1 行の見込み。市場が無い時は null。month が今月（日本時間）なら current が真。 */
export function noahGlanceOutlook(markets: readonly MarketItem[], now: number): { month: string; percent: number; current: boolean; market: MarketItem } | null {
  const month = marketDefaultMonth(markets);
  const market = markets.find((item) => item.month === month);
  if (!market) return null;
  return { month: market.month, percent: marketPercent(marketProbability(market)), current: market.month === noahJstMonth(now), market };
}

/** 小さい線（幅 120・高さ 40 など）の SVG の path の d。点が 2 つより少ない時は、真ん中の横線。縦は 0〜100% をそのまま使う（作った幅で数を大きく見せない）。 */
export function noahSparkPath(points: readonly PointMarketPoint[], width: number, height: number, pad = 2): string {
  const r = (value: number) => Math.round(value * 10) / 10;
  const y = (p: number) => r(pad + (1 - Math.min(1, Math.max(0, p))) * (height - pad * 2));
  if (points.length < 2) {
    const p = points[0]?.p ?? 0.5;
    return `M0,${y(p)}L${width},${y(p)}`;
  }
  const start = points[0].t, span = Math.max(1, points[points.length - 1].t - start);
  return points.map((point, i) => `${i ? 'L' : 'M'}${r(((point.t - start) / span) * width)},${y(point.p)}`).join('');
}

/** ニュースの 1 行。at が無い行（版の更新。家系図の版は時刻を持たない）は、時刻のある行の後に置く。 */
export type NoahGlanceNews =
  | { kind: 'trade'; at: number; buy: boolean; side: 'yes' | 'no'; units: number }
  | { kind: 'comment'; at: number; text: string }
  | { kind: 'version'; at: null; version: number };

/**
 * ニュースを、今ある記録だけから作る（設計書 3.4）。材料: 市場のアクティビティ（新しい順に届く）・いちばん新しいコメント・家系図の版の更新。
 * 新しい順。材料が無い行は作らない。3 行まで。
 */
export function noahGlanceNews(input: {
  activity?: readonly MarketActivity[] | null; comment?: { content: string; createdAt: number } | null; version?: number | null;
}): NoahGlanceNews[] {
  const dated: NoahGlanceNews[] = [];
  for (const line of input.activity ?? []) {
    if (!Number.isFinite(line.placedAt) || !Number.isSafeInteger(line.quantity) || line.quantity === 0) continue;
    dated.push({ kind: 'trade', at: line.placedAt, buy: line.quantity > 0, side: line.side, units: Math.abs(line.quantity) });
  }
  const content = input.comment?.content?.trim();
  if (content && Number.isFinite(input.comment!.createdAt)) dated.push({ kind: 'comment', at: input.comment!.createdAt, text: noahClip(content, NOAH_GLANCE_COMMENT_MAX) });
  dated.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const lines = dated.slice(0, NOAH_GLANCE_NEWS_MAX);
  if (lines.length < NOAH_GLANCE_NEWS_MAX && typeof input.version === 'number' && Number.isSafeInteger(input.version) && input.version > 1) lines.push({ kind: 'version', at: null, version: input.version });
  return lines;
}

/** 「相場とニュース」を描くか。市場もニュースも無い Agent では描かない（設計書 3.4）。 */
export function noahGlanceShown(input: { markets: readonly MarketItem[]; news: readonly NoahGlanceNews[] }): boolean {
  return input.markets.length > 0 || input.news.length > 0;
}
