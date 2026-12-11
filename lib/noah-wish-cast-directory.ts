/**
 * Noah の小さな Agent（その場で答える 12 個）を、一覧の中のカードにする（docs/noah/spec-251-first-result.md の 1.2。B1）。
 * 通信も保存もしない。一覧の API（lib/noah-agent-directory-api.ts）が、日本語の時だけ、一覧の前に足す。
 * 押すと /noah?helper=<id>（components/noah-wish-home.tsx の NoahWishView）を開く。小さな Agent の画面は、日本語の時だけ開く。
 */
import type { DirectoryEntry } from './noah-agent-directory.ts';
import { noahPinShape, type NoahPinTopic } from './noah-pins.ts';
import { NOAH_WISH_CAST } from './noah-wish-cast.ts';
import { NOAH_INSTANT_IDS, type NoahInstantId } from './noah-wish-instant.ts';
import type { NoahWishShelf } from './noah-wish.ts';

/** 棚（暮らし・仕事・学び）は、一覧の分野の id と同じ。違う値が棚に足されたら、ここで型の誤りになる。 */
const topicOf = (shelf: NoahWishShelf): NoahPinTopic => shelf;

/** 検索だけに使う言葉（漢字と言い換え）。画面には出さない。 */
export const NOAH_WISH_SEARCH_WORDS: Record<NoahInstantId, string> = {
  pick: '決める 選ぶ 迷う どっち くじ ルーレット 抽選 二択',
  list: 'やること やる事 todo タスク 予定 リスト 一覧 段取り 整理',
  split: '割り勘 割勘 わりかん ワリカン 精算 計算 飲み会 会計',
  days: 'あと何日 日数 カウントダウン 記念日 誕生日 締め切り 何日',
  menu: '献立 こんだて レシピ 料理 買い物 夕飯 晩ごはん 自炊 メニュー',
  snack: '食べたい おやつ ごはん 外食 ランチ 何食べる 小腹',
  letter: '手紙 メール 文章 お礼 お断り お詫び 返信 文面 挨拶',
  breath: '深呼吸 呼吸 落ち着く リラックス 緊張 不安 瞑想 休憩',
  pack: '持ち物 旅行 準備 荷物 チェックリスト 出張 キャンプ 忘れ物',
  cards: '単語 英単語 暗記 英語 勉強 覚える 単語帳 フラッシュカード 英会話 テスト 学習',
  clean: '掃除 そうじ 片付け 家事 大掃除 整理整頓',
  timer: 'タイマー 時間 計る ストップウォッチ カップ麺 ポモドーロ 集中',
};

/** 小さな Agent のカードの id（data/noah-home-front.json の id と同じ形）。 */
export const noahWishCastCardId = (id: NoahInstantId) => `noah-wish:${id}`;

/** 12 個のカード（NOAH_INSTANT_IDS の順）。 */
export function noahWishCastDirectory(): DirectoryEntry[] {
  return NOAH_INSTANT_IDS.map((id): DirectoryEntry => {
    const cast = NOAH_WISH_CAST[id], cardId = noahWishCastCardId(id);
    return {
      instant: id,
      searchWords: NOAH_WISH_SEARCH_WORDS[id],
      families: [],
      observedAt: 0,
      card: {
        id: cardId, name: cast.name, provider: 'Noah', summary: cast.does, summaryJa: cast.does, host: null, users: 0, oneTap: true,
        topic: topicOf(cast.shelf), shape: noahPinShape(cardId), savedIn: [], href: `/noah?helper=${id}`, external: false, instant: id,
      },
    };
  });
}
