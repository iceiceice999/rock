/**
 * 合う物が無い負を頼んだ後に、本人の画面へ出す文と形（W-eve-need-resolution-1・2・9）。
 * 画面（components/noah-need-panel.tsx）とサーバーの両方が読む。通信も保存も時計も持たない。
 */
import { EVE_SHARED_BUILD_MIN_PEOPLE, eveNeedOffer } from './eve-need-birth.ts';
import { eveNeedReplayFit, type EveReplay } from './eve-need-replay.ts';
import { eveNeedSpec, type EveNeedCoarseFrame } from './eve-need-spec.ts';
import { evePainTerms } from './eve-pain-intake.ts';
import { NOAH_NEED_DOMAIN_LABEL, NOAH_PAIN_KIND_LABEL, NOAH_PAIN_STAGE_LABEL } from './noah-need-concepts.ts';
import type { NoahNeedGapOffer } from './noah-need-engine.ts';
import { NOAH_RECURRENCE_LABEL, NOAH_TIME_BUCKET_LABEL, type NoahNeedFrame } from './noah-need-frame.ts';
import type { NoahNeedEvent } from './noah-need-sources.ts';

export type EveNeedBuildState = 'queued' | 'building' | 'trial' | 'offered' | 'accepted' | 'declined' | 'failed';
export const EVE_NEED_BUILD_ACTIONS = ['accept', 'decline', 'solved'] as const;
export type EveNeedBuildAction = (typeof EVE_NEED_BUILD_ACTIONS)[number];
export const EVE_NEED_TYPE_TRIAL_TEXT = '例題に通った型で用意しました。自分用 Agent の画面から試運転できます。';
/** 作れなかった理由。表には、この鍵だけを書く。 */
export const EVE_NEED_FAIL_TEXT = Object.freeze({
  missing: '頼みの文が見つからないので、作れませんでした。明日もう一度頼めます。',
  stopped: '3 回試しましたが、途中で止まりました。明日もう一度頼めます。',
  build: '3 回試しましたが、作れませんでした。Eve の画面で、自分で直しながら作れます。',
  trial: '3 回作りましたが、試験に通りませんでした。Eve の画面で、自分で直しながら作れます。',
  full: '自分用 Agent の数が上限に達しているので、作れませんでした。',
  authorize: 'クラウドで動かす許可を確かめられませんでした。登録情報の画面で確かめてから、明日もう一度頼めます。',
});
export type EveNeedFailReason = keyof typeof EVE_NEED_FAIL_TEXT;

/** 本人の画面へ返す、頼み 1 つの様子。本人の物だけを、本人にだけ返す。 */
export type EveNeedBuildView = {
  id: string;
  state: EveNeedBuildState;
  /** 画面に出す 1 文。 */
  text: string;
  agentId: string | null;
  needsTrial?: true;
  solved: boolean;
  createdAt: number;
  signature: string[];
  coarse: EveNeedCoarseFrame | null;
  sensitive: boolean;
};

/** 画面からの答えを読む。答えの形でなければ null（頼みとして読む）。 */
export function eveNeedBuildAnswer(value: unknown): { id: string; action: EveNeedBuildAction } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { id, action, ...rest } = value as Record<string, unknown>;
  return typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id) && EVE_NEED_BUILD_ACTIONS.includes(action as EveNeedBuildAction) && !Object.keys(rest).length
    ? { id, action: action as EveNeedBuildAction } : null;
}

export function eveNeedBuildText(row: { state: EveNeedBuildState; people: number; reason: string | null; tomorrow: boolean; solved: boolean }, name: string): string {
  switch (row.state) {
    case 'queued':
      if (row.reason === 'renew') return '頼みの文の保存期限が過ぎました。続けるには、もう一度頼みの文を送ってください。';
      return row.tomorrow ? '次の受付枠を待っています。' : '順番を待っています。';
    case 'building': return 'Eve が作っています。';
    case 'trial': return row.tomorrow ? '次の試行枠を待っています。' : '作った物を、試しています。';
    case 'offered': return eveNeedOffer(row.people >= EVE_SHARED_BUILD_MIN_PEOPLE
      ? { action: 'build-shared', kind: 'gap', key: '', people: row.people, signature: [], weight: 0 }
      : { action: 'trial-personal', kind: 'gap', key: '', person: '', brief: '', weight: 0 }, name);
    case 'accepted': return row.solved ? `「${name}」で、困りごとが消えました。` : `「${name}」を使っています。困りごとは消えましたか？`;
    case 'declined': return 'いらないと答えました。';
    case 'failed': return EVE_NEED_FAIL_TEXT[row.reason && Object.hasOwn(EVE_NEED_FAIL_TEXT, row.reason) ? row.reason as EveNeedFailReason : 'build'];
  }
}

/** 画面に出す 1 文。慎重な負は、Agent の名前（困り方と分野から付く）を出さない。 */
export function eveNeedBuildLine(build: Pick<EveNeedBuildView, 'state' | 'text' | 'solved' | 'sensitive'>): string {
  if (!build.sensitive || build.text === EVE_NEED_TYPE_TRIAL_TEXT) return build.text;
  if (build.state === 'offered') return '頼まれた物を、試しに作っておきました。使う？';
  if (build.state === 'accepted') return build.solved ? '困りごとが消えました。' : '頼まれた物を使っています。困りごとは消えましたか？';
  return build.text;
}

/** 「なぜこれか」。読んだ欄のうち、決め手になった 2 つ。粗い欄が読めなかった時は、手がかりになった言葉（負の印）を 2 つまで。慎重な負は、中身を出さない。 */
export function eveNeedWhy(coarse: EveNeedCoarseFrame | null, sensitive: boolean, signature: readonly string[] = []): string {
  if (sensitive) return 'あなたが頼んだ事に合わせました。中身は、ここには出しません。';
  const fields = coarse ? [
    coarse.kind && `困り方は「${NOAH_PAIN_KIND_LABEL[coarse.kind]}」`,
    coarse.domain && `分野は「${NOAH_NEED_DOMAIN_LABEL[coarse.domain]}」`,
    coarse.period && `起きる間は「${NOAH_RECURRENCE_LABEL[coarse.period]}」`,
    coarse.stage && `今の段階は「${NOAH_PAIN_STAGE_LABEL[coarse.stage]}」`,
    coarse.bucket && `時間帯は「${NOAH_TIME_BUCKET_LABEL[coarse.bucket]}」`,
  ].filter(Boolean).slice(0, 2) : [];
  if (fields.length) return `${fields.join('、')}と読みました。`;
  const terms = signature.filter((term) => term.trim()).slice(0, 2);
  return terms.length ? `手がかりの言葉は${terms.map((term) => `「${term}」`).join('')}と読みました。` : 'あなたが書いた文から選びました。';
}
export const EVE_NEED_REPLAY_UNKNOWN = 'まだ数えられません。';
/**
 * 過去に当てた結果の 1 文（端末の中だけ）。本当の記録から数えた時だけ、数の入った文を返す。
 * 結果が無い時・記録が足りない時・慎重な負は、数を出さない。
 * 決まった時刻に自分で動く仕組みはまだ無いので、「動かしていれば」と前に付ける。合う時刻が無かった文には付けない。
 */
export function eveNeedReplayText(replay: (Pick<EveReplay, 'basis' | 'occurrences' | 'sentence'> & Partial<Pick<EveReplay, 'best'>>) | null, sensitive: boolean): string {
  if (sensitive || !replay || replay.basis === 'none' || replay.occurrences <= 0 || !replay.sentence) return EVE_NEED_REPLAY_UNKNOWN;
  if (replay.basis === 'before-due') return `期日の前に動かしていれば: ${replay.sentence}`;
  return replay.best?.covered === 0 ? replay.sentence : `合う時刻に動かしていれば: ${replay.sentence}`;
}

/** 端末の中の過去の記録。frames の events は、この events の番号を指す。サーバーへ送る形には入れない。 */
export type EveNeedPast = { frames: readonly NoahNeedFrame[]; events: readonly NoahNeedEvent[]; now: number; tzOffsetMinutes: number };
/** 頼んだ負と同じ流れとみなす、負の印の重なり。 */
const SAME_NEED = 0.5;

/** 届いた物を、同じ負の過去の記録に当てる（端末の中だけ）。同じ負の記録が無い時と、慎重な負は null。 */
export function eveNeedBuildReplay(build: Pick<EveNeedBuildView, 'signature' | 'coarse' | 'sensitive'>, past: EveNeedPast | null): EveReplay | null {
  if (!past || build.sensitive || !build.coarse || !build.signature.length) return null;
  let best: NoahNeedFrame | null = null, bestShare = 0;
  for (const frame of past.frames) {
    if (frame.sensitive) continue;
    const terms = new Set(frame.events.flatMap((index) => [...evePainTerms(past.events[index].text)]));
    const share = build.signature.filter((term) => terms.has(term)).length / build.signature.length;
    if (share >= SAME_NEED && share > bestShare) { best = frame; bestShare = share; }
  }
  if (!best) return null;
  const spec = eveNeedSpec({ mode: 'personal', coarse: build.coarse, signature: build.signature, brief: null });
  return eveNeedReplayFit(spec, best, past.events, past).replay;
}

/**
 * 画面が Eve へ頼む時に送る本文。送るのは、負の印・本人が直した 1 文・慎重か・粗い欄・足りない役割だけ。
 * 過去の記録（replay・設計図・出来事）は、渡されても写さない。
 */
export function eveNeedRequestBody(gap: Pick<NoahNeedGapOffer, 'signature' | 'sensitive' | 'coarse' | 'missing'>, brief: string) {
  const { kind, stage, domain, period, bucket } = gap.coarse;
  return {
    signature: gap.signature, brief: brief.trim().slice(0, 200), sensitive: gap.sensitive, frame: { kind, stage, domain, period, bucket },
    ...(gap.missing.length ? { missing: gap.missing } : {}),
  };
}

/** 頼んだ直後の 1 文。作る処理が閉じている間と、同じ日にもう終わっていて列に入らなかった時（tomorrow）は、作ると言わない（R-eve-need-resolution-02）。 */
export function eveNeedSentText(mode: 'building' | 'manual' | 'tomorrow'): string {
  if (mode === 'tomorrow') return '今日はもう頼めません。明日また頼めます。';
  return mode === 'building'
    ? 'Eveに頼みました。試運転まで作り、使い始める前に確認してもらいます。'
    : '頼みを受け付けました。まだ自動では作れません。今すぐ作る時は、Eve の画面で続けられます。';
}
