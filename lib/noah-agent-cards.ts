import type { NoahCover } from './noah-cover';
import type { NoahCollectionItem, NoahCollectionRun } from './noah-collection.ts';
import type { NoahPinTopic } from './noah-pins.ts';
import type { NoahPin } from './noah-pin-scene.ts';
import type { NoahPinVideo } from './noah-pin-video.ts';
export type NoahAgentSource = Pick<NoahCollectionItem, 'source' | 'sourceUrl' | 'author' | 'metrics' | 'observedAt' | 'createdAt'>;
export type NoahAgentCard = {
  id: string; name: string; provider: string; summary: string; host: string | null; users: number; oneTap: boolean;
  topic: NoahPinTopic; shape: 0 | 1 | 2; savedIn: string[];
  marketplace?: { kind: 'package' | 'tool' | 'model'; key: string; label: string; cover?: { type: NoahCover['type']; url: string } };
  feedbackId?: string; href?: string; external?: boolean; sources?: NoahAgentSource[]; run?: NoahCollectionRun;
  /** Noah 自身の紹介の窓口（広告を含む）。カードの表に、送信先の名前の代わりに、その事を書く。送信先は詳細の画面に出す。 */
  notice?: 'noah-ad';
  /** 日本語の題・入れる物・返る物と、資料の図解（codex/tasks/131 で Luna Max が書き、確かめた物だけ）。無い時は、名前・説明・頭文字の面。 */
  pin?: NoahPin;
  /** 説明の日本語の 1 行（取り込みの summary_ja、無ければ同梱の写し lib/noah-summary-ja.ts）。英語の説明が変わった時は無い。 */
  summaryJa?: string | null;
  /** ピンの動画（集めた動画を 5〜8 秒・縦 3:4・音なしのループにした物。codex/tasks/132）。ある時は、図解の代わりに見えている間繰り返す。 */
  pinVideo?: NoahPinVideo;
  /** ピンの動画の上に重ねる、日本語の短い題（本人が配った動画の割り当て。lib/noah-assigned-pin-videos.ts）。日本語の表示の時だけ出す。 */
  pinVideoTitleJa?: string;
  /** Noah の小さな Agent（その場で答える 12 個。lib/noah-wish-cast-directory.ts）の印。値は小さな Agent の id。押すと /noah?helper=<id> を開く。 */
  instant?: string;
  /** Noah の中では頼めない、外で見つかっただけの Agent（仕様書 251 の 1.5）。カードに「紹介」の札を付ける。 */
  introduced?: true;
  /** 並びが「ランキング」の時の順位（1 から。同じ人数は同じ順位）。つないだ人がいないカードと、一覧を絞っている時には無い（lib/noah-directory-rank.ts）。 */
  rank?: number;
};
// カードの下の行の決まり（noahCardOrigin）は lib/noah-pins.ts（画面の試験の台が本物を使う、通信しない式の置き場）。
