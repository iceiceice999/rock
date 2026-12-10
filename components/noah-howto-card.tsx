'use client';

/**
 * 初めての人に、一覧の 1 枚目で 1 回だけ見せる「使い方」の 4 行（docs/noah/spec-250-first-look.md の 4.4）。
 * 形（名前と引数）は、呼ぶ側（components/noah-pin-home.tsx）との約束。変えない。
 */
export function useNoahHowtoCard(): { show: boolean; dismiss: () => void } {
  return { show: false, dismiss: () => {} };
}

export default function NoahHowtoCard({ onClose }: { onClose: () => void }) {
  void onClose;
  return null;
}
