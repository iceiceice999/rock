/**
 * 後続入口（受け取り箱・SNS・拡張）が共有する fail-closed の返答。
 * 入力本文や外部状態を受け取らないので、描画時に保存・掲載・通信をしない。
 */
import {
  NOAH_MAKE_SEARCH_BUILD,
  noahMakeOnMiss,
  type NoahMakeOnMissAnswer,
} from './noah-make-on-miss.ts';

export function noahMakeEntryAnswer(): NoahMakeOnMissAnswer {
  return noahMakeOnMiss({
    candidates: [],
    connected: null,
    build: NOAH_MAKE_SEARCH_BUILD,
  });
}
