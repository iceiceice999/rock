'use client';

/**
 * ホームの数を 2 つ数える（docs/noah/spec-250-first-look.md の 5 章）。人を見分けない数だけ。入れた言葉は送らない。
 * 形（名前と引数）は、呼ぶ側（components/noah-pin-home.tsx）との約束。変えない。
 */
export function NoahHomeSignals(): null {
  return null;
}

/** 検索の結果（最初の頁）が来た時に呼ぶ。total は、その検索の全部の件数。 */
export function noahSearchSettled(query: string, total: number): void {
  void query; void total;
}
