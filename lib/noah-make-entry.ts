/**
 * 後続入口（受け取り箱・SNS・拡張）が共有する fail-closed の返答。
 * 入力本文だけを端末内で受け取り、描画時に保存・掲載・通信をしない。
 */
import { noahMakeSearchAnswer, type NoahMakeOnMissAnswer } from './noah-make-on-miss.ts';

/** Apply the same local no-result decision to a later entry. Empty input has no decision. */
export function noahMakeEntryAnswer(words: string): NoahMakeOnMissAnswer | null {
  return noahMakeSearchAnswer(words);
}
