'use client';

/**
 * 検索で、ぴったりの物が無く、近い物を出している時に、一覧の上に出す帯（docs/noah/spec-252-find-and-be-found.md の 2 章）。
 * 形（名前と引数）は、呼ぶ側（components/noah-pin-home.tsx）との約束。変えない。
 */
export default function NoahSearchNear({ query }: { query: string }) {
  void query;
  return null;
}
