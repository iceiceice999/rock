/**
 * 1 回押しで作る流れの、決まった計算だけ（W-eve-search-to-build-1・2）。通信も保存も時計も持たない。
 */
import type { NoahLocale } from './noah-i18n-core.ts';
import type { JevTrialNeed } from './jev-trial.ts';

/**
 * 画面に出す進み方の印。Eve の画面の印は、この 1 組だけ（R-eve-search-to-build-10・W-eve-search-to-build-10）。
 * 名前は、Agent を作る画面の 4 つの工程と同じ「聞く・確かめ方・部品・作って試す」。
 */
export const EVE_ONE_TAP_STEPS = ['聞く', '確かめ方', '部品', '作って試す'] as const;
/**
 * 流れの中の段（EveOneTapView.done。0=まだ・1=言葉を送った・2=設計した・3=作った・4=試して通った）から、光らせる印の数を決める。
 * - 聞く: 言葉を受け取り、Eve が聞く事が残っていない時。設計が届いた時に終わる（Eve が質問を返した間は、まだ）。
 * - 確かめ方・部品: 合格の条件と、使う部品が、設計案に書いてある時。設計が届いた時に終わる。
 * - 作って試す: Agent ができて、試験に通った時。作っただけ・試しただけでは、光らせない。
 */
export function eveOneTapMarks(done: number): number {
  return done >= 4 ? 4 : done >= 2 ? 3 : 0;
}
/** 自動で作り直す回数（候補）。無限にくり返して、枠を使い切らないため。 */
export const EVE_ONE_TAP_REMAKES = 1;

export type EveOneTapView = {
  /** 流れの中で、本当に終わった段（0=まだ・1=言葉を送った・2=設計した・3=作った・4=試して通った）。画面の印の数は eveOneTapMarks で決める。 */
  done: number;
  /** running=進行中・ask=Eve の質問の答えを待つ・confirm=送る前の本人の確かめを待つ（毎回の確認を選んだ人）・full=枠が空くのを待つ・stopped=止まった・
   * other=同じ会話を、ほかの画面（タブ）が作っている・ended=ほかの画面で、この番が終わった。 */
  state: 'running' | 'ask' | 'confirm' | 'full' | 'stopped' | 'other' | 'ended';
  /** 試験に通ってできた、自分用 Agent の ID（done が 4 の時だけ）。 */
  made?: string;
  /** 自動の作り直しをした回数。 */
  remakes: number;
  /** 止まった理由（t へ渡す文）。 */
  note?: string;
  /** 試す回をクラウドが受け付けたか。受け付けた後だけ、画面を閉じても続く。 */
  cloud?: true;
  /** Jev の判定で足りなかった所。 */
  missing?: readonly JevTrialNeed[];
  /** 次に押せる物（1 つだけ）。 */
  next?: 'send' | 'build' | 'trial' | 'remake';
};

/** Eve への頼み方。会話の画面には出さず、送る文の後ろに付ける。Jev が機械で判定できる合格条件と、そのまま試せる入力例を書いてもらう。 */
export function eveOneTapRequest(words: string, locale: NoahLocale) {
  return words + '\n\n' + (locale === 'ja'
    ? '【設計案の書き方】input の最後に「例：」と書き、そのまま試せる短い入力例を続けてください。acceptance は「〇〇」を含む・△文字以内・△行以内・△行以上 の形だけで書き、「〇〇」を含む の条件を必ず 1 つ以上入れ、ほかの言い方を混ぜないでください（例: 「担当者」と「期限」を含む。20行以内）。目的がどうしても分からない時だけ、1 つ質問してください。'
    : '[How to write the design] End input with "Example: " followed by a short sample that can be tried as is. Write acceptance only in these forms, always with at least one includes, and with no other wording: includes "X"; at most N characters; at most N lines; at least N lines (e.g. includes "Owner" and "Deadline"; at most 20 lines). Ask one question only if the goal is truly unclear.');
}
/** 設計案の入力例。書かれていない時は null（今ある試運転の見本を使う）。 */
export function eveOneTapSample(input: string) {
  const sample = /(?:例|\bExample)\s*[:：]\s*([\s\S]+)$/iu.exec(input)?.[1]?.trim();
  return sample ? sample.slice(0, 1500) : null;
}
/**
 * 後からもう一度試す時（W-eve-search-to-build-12）に渡す入力。設計案の入力例が無い時は、試運転の見本と同じ文を使う。
 * 見本の文は、components/eve-studio.tsx の example と同じ（試験が、同じ事を確かめる）。
 */
export function eveOneTapTrialInput(plan: { name: string; summary: string; input: string }) {
  const sample = eveOneTapSample(plan.input);
  if (sample) return sample;
  const topic = [plan.name, plan.summary, plan.input].join(' ');
  if (/ニュース|news/i.test(topic)) return '架空のニュース3件です。\n1. 青空社が省電力チップを発表。消費電力を20%削減。https://example.org/a\n2. 南研究所が日本語音声データを公開。https://example.org/b\n3. 港市が自動運転バスの試験を開始。https://example.org/c';
  if (/問い合わせ|分類|classif/i.test(topic)) return '注文した本が予定日を過ぎても届きません。配送状況を確認したいです。';
  if (/比較|統合|比較表|compare/i.test(topic)) return '案Aは月3万円、納期は2週間。案Bは月2万円、納期は4週間。どちらも3人で使えます。';
  return '会議メモです。佐藤さんは12月20日までに見積書を直す。田中さんは会場を予約する。予約期限は未定。';
}
/**
 * その回が、設計案の入力例で試した回か（見直しの 6 番。R-eve-search-to-build-04）。plan は、保存してある設計。
 * 「試験に通った」の印は、この回の結果だけで替える。本人が別の文で動かした回の結果では、替えない。
 */
export const eveOneTapTrialRun = (plan: { name: string; summary: string; input: string }, prompt: unknown) =>
  typeof prompt === 'string' && prompt === eveOneTapTrialInput(plan);
/**
 * クラウドの理由を、画面に出してよい文にする。無い時と、英語の符号（not_found など。機械どうしの言葉）の時は、やさしい文に替える。
 * 英語の文（通信が切れた時に、ブラウザーが作る「Failed to fetch」など）も、そのまま出さない。Noah の理由の文は日本語なので、英語の文字だけの文は、知らない文とみなす。
 */
export const eveOneTapCloudReason = (reason: string | undefined) =>
  !reason?.trim() || /^[A-Za-z][A-Za-z0-9_-]*$/u.test(reason) ? 'クラウドで試せませんでした。時間をおいて、もう一度試してください。'
    : /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u.test(reason) ? '通信できませんでした。もう一度試してください。' : reason;
/** Jev の足りない所を、画面と Eve への頼みの両方に使う文と値にする。how が want の時は、守る条件の書き方。 */
export function eveOneTapNeedText(need: JevTrialNeed, how: 'missing' | 'want' = 'missing'): [string, Record<string, string | number>] {
  if (how === 'want' && need.kind !== 'refused') return need.kind === 'include' ? ['「{word}」を含む', { word: need.word }]
    : [{ maxChars: '{count} 文字以内', minChars: '{count} 文字以上', maxLines: '{count} 行以内', minLines: '{count} 行以上' }[need.kind], { count: need.count }];
  if (need.kind === 'refused') return ['作れないという返事でした', {}];
  if (need.kind === 'include') return ['「{word}」が入っていません', { word: need.word }];
  return [{ maxChars: '{count} 文字以内になっていません', minChars: '{count} 文字以上になっていません', maxLines: '{count} 行以内になっていません', minLines: '{count} 行以上になっていません' }[need.kind], { count: need.count }];
}
