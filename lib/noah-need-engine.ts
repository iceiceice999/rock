/**
 * 負を読んで道を出す、1 回の計算（task 176。設計は docs/noah/spec-176-need-resolution.md の 1 章の図）。
 *
 *   入口の出来事 ─▶ 数にする（文どうし）─▶ 流れにまとめて欄を読む ─▶ 流れの代表の文を数にする（検索クエリ）
 *        ─▶ カードとの合い方 ─▶ 役割の道 ─▶ ホームの 3 つ ／ Eve に頼む候補と設計図
 *
 * 端末の中で、Noah のホームを開いた時に 1 回呼ぶ。埋め込みはモデル（本番）か代わり（試験）を渡す。
 * カードの数（cardVectors）は、埋め込みと同じ物で作った物だけを渡す（違えば noahUnpackVectors が止める）。
 * cardVectors が無い時は、言葉の重なりの照合で合い方を出す（モデルを読み込めない端末のため）。
 */

import { eveNeedReplayFit, type EveReplay } from './eve-need-replay.ts';
import { eveNeedCoarse, eveNeedSpec, type EveNeedCoarseFrame, type EveNeedSpec } from './eve-need-spec.ts';
import type { NoahCardRole } from './noah-need-concepts.ts';
import { evePainTerms } from './eve-pain-intake.ts';
import { noahNeedEarnOffer, type NoahNeedEarnOffer } from './noah-need-earn.ts';
import type { NoahNeedEmbedder } from './noah-need-embed.ts';
import { NOAH_RECURRENCE_LABEL, noahNeedFrameEligible, noahNeedFrames, type NoahNeedFrame } from './noah-need-frame.ts';
import {
  noahBestFits, noahEmbeddingFits, noahLexicalFits, noahNeedFeedRoutes, noahNeedFrameQueryTexts, noahNeedRoute, noahNeedRouteGaps,
  type NoahCardProfile, type NoahNeedRoute, type NoahNeedRouteOptions,
} from './noah-need-route.ts';
import { NOAH_NEED_SOURCE_INFO, type NoahNeedEvent } from './noah-need-sources.ts';

export type NoahNeedEngineInput = {
  events: readonly NoahNeedEvent[];
  embedder: NoahNeedEmbedder;
  profiles: readonly NoahCardProfile[];
  /** カードの前計算の数（embedder と同じ物で作った物）。無ければ言葉の重なりで合わせる。 */
  cardVectors?: ReadonlyMap<string, Float32Array> | null;
  now: number;
  tzOffsetMinutes: number;
  options?: NoahNeedRouteOptions;
  /** 断った「Eve に頼む候補」（負の印と時刻）。30 日は出さない。 */
  gapDeclined?: readonly { signature: readonly string[]; at: number }[];
};

export type NoahNeedGapOffer = {
  frameId: string;
  /** Eve へ送る時の負の印（並べた言葉、8 つまで）。 */
  signature: string[];
  /** 本人に見せて直してもらう 1 文の下書き（本人の一番新しい言葉）。 */
  example: string;
  coarse: EveNeedCoarseFrame;
  sensitive: boolean;
  /** 本人の画面で見せる設計図の下書き（端末の中だけ。送るのは本人が押した 1 文と粗い欄と負の印だけ）。 */
  spec: EveNeedSpec;
  /** 道に足りない役割（Eve が作る段）。頼む時に一緒に送る（負の周期表が、作る順を決めるのに数える）。 */
  missing: NoahCardRole[];
  /** 設計図を本人の過去に当てた結果（端末の中だけ）。spec のきっかけは、当てた後の物。 */
  replay: EveReplay;
};

export type NoahNeedEngineResult = {
  frames: NoahNeedFrame[];
  routes: { frame: NoahNeedFrame; route: NoahNeedRoute }[];
  /** 稼ぎたい向きの負がある時の、「稼ぎたいの一言」の入口（1 つ目に出す）。無ければ null。その負の道は feed に入れない。 */
  earn: NoahNeedEarnOffer | null;
  /** ホームに出す道（3 つまで）。 */
  feed: NoahNeedRoute[];
  /** Eve に頼む候補（1 つ目だけを画面に出す）。 */
  gaps: NoahNeedGapOffer[];
};

const QUIET_DAYS = 30;
const DAY = 86_400_000;
const jaccard = (a: readonly string[], b: readonly string[]) => {
  const left = new Set(a);
  const both = b.filter((term) => left.has(term)).length;
  return both / (left.size + b.length - both || 1);
};

export async function noahNeedRun(input: NoahNeedEngineInput): Promise<NoahNeedEngineResult> {
  const { events, embedder, profiles, now } = input;
  const sameVectors = await embedder.embed(events.map((event) => event.text), 'same');
  const frames = noahNeedFrames({ events, vectors: sameVectors, sameThreshold: embedder.sameThreshold, now, tzOffsetMinutes: input.tzOffsetMinutes });
  const live = frames.filter((frame) => !frame.resolved);
  // 代表の文（3 つまで）を 1 つずつ比べ、カードごとに一番合う値を取る（つなげて比べると、関係の薄い文で薄まるため）。
  const queries = live.map((frame) => noahNeedFrameQueryTexts(frame, events));
  const flat = queries.flat();
  const flatVectors = input.cardVectors ? await embedder.embed(flat, 'query') : [];
  let cursor = 0;
  const routes = live.map((frame, index) => {
    const texts = queries[index];
    const vectors = flatVectors.slice(cursor, cursor + texts.length);
    cursor += texts.length;
    const fits = input.cardVectors ? noahBestFits(vectors.map((vector) => noahEmbeddingFits(vector, input.cardVectors as ReadonlyMap<string, Float32Array>))) : noahBestFits(texts.map((text) => noahLexicalFits(text, profiles)));
    return { frame, route: noahNeedRoute(frame, fits, profiles, events, input.options) };
  });
  // 稼ぎたい向きの流れは、Agent を並べる代わりに入口を 1 つ出す（強い流れの物。W-eve-need-resolution-7）。
  const earns = routes.flatMap(({ frame }) => { const offer = noahNeedEarnOffer(frame, events); return offer ? [{ strength: frame.strength, offer }] : []; })
    .sort((a, b) => b.strength - a.strength || a.offer.frameId.localeCompare(b.offer.frameId));
  const earnFrames = new Set(earns.map(({ offer }) => offer.frameId));
  const feed = noahNeedFeedRoutes(routes.filter(({ frame }) => !earnFrames.has(frame.id)), profiles);
  const quiet = (input.gapDeclined ?? []).filter((item) => now - item.at < QUIET_DAYS * DAY);
  const gaps: NoahNeedGapOffer[] = [];
  for (const { frame, route } of noahNeedRouteGaps(routes)) {
    const own = frame.events.map((index) => events[index]).sort((a, b) => b.at - a.at);
    // 長い語を先にし、ほかの語の一部（「不動産」の「不動」）は外す。
    const signature = [...new Set(own.flatMap((event) => [...evePainTerms(event.text)]))].sort((a, b) => b.length - a.length || a.localeCompare(b))
      .filter((term, index, list) => !list.slice(0, index).some((longer) => longer.includes(term))).slice(0, 8).sort();
    if (!signature.length || quiet.some((item) => jaccard(item.signature, signature) >= 0.5)) continue;
    const coarse = eveNeedCoarse(frame);
    // 下書きの 1 文は、本人が話した・調べた言葉があればその一番新しい物。無ければ（買った記録や明細だけの流れ）、流れの 1 文。
    const spoken = own.find((event) => ['told', 'searched'].includes(NOAH_NEED_SOURCE_INFO[event.source].voice));
    const example = (spoken ? spoken.text : `${own[0].text}（${frame.recurrence.period ? `${NOAH_RECURRENCE_LABEL[frame.recurrence.period]}の事` : '最近の事'}）`).slice(0, 200);
    // 設計図を、本人の過去に当てて合わせる（いつ動くかを、過去の負が起きた時から決める）。
    const fitted = eveNeedReplayFit(eveNeedSpec({ mode: 'personal', coarse, signature, brief: example, steps: route.steps }), frame, events, { now, tzOffsetMinutes: input.tzOffsetMinutes });
    gaps.push({ frameId: frame.id, signature, example, coarse, sensitive: frame.sensitive, spec: fitted.spec, missing: route.steps.filter((step) => step.build).map((step) => step.role), replay: fitted.replay });
  }
  return { frames, routes, earn: earns[0]?.offer ?? null, feed, gaps };
}

export { noahNeedFrameEligible };
