/**
 * ホームの「場所を見る」案内（docs/precedents/rulings/noah-home.md の R-noah-home-05）。通信も保存もしない、決まった式だけ。
 * 段は「はじめての流れ」の 4 つ（見つける・接続する・頼む・受け取る）と同じ順。指す部品には data-noah-guide の印を付ける（1 つの部品が 2 つの段を持つ時は、空白で区切る）。
 * 場所の見つけ方の考えは管理者画面 Eye の案内と同じだが、Eye のコードは読み込まない（普通のホームの荷物に、管理者用のコードを入れない）。
 */
export const NOAH_GUIDE_PARTS = ['find', 'connect', 'ask', 'receive'] as const;
export type NoahGuidePart = typeof NOAH_GUIDE_PARTS[number];
/** もう一度開く入口（/noah/help）の行き先。 */
export const NOAH_HOME_GUIDE_HREF = '/noah?guide=1';

export const NOAH_GUIDE_TEXT: Record<NoahGuidePart, string> = {
  find: 'ここを押すと、やりたい事で Agent を絞り込めます。',
  connect: 'このカードを押すと、Agent の画面へ行きます。そこで「接続」を押します。',
  ask: 'このカードを押した先の画面で、やってほしい事を言葉で書いて送ります。',
  receive: '成果は、ここに届きます。届いた成果を押すと、中身が開きます。',
};

/** その段の印が付いた、今見えている部品。無ければ null。 */
export function noahGuideTarget<T>(part: NoahGuidePart, root: { querySelectorAll(selector: string): ArrayLike<T> }, shown: (element: T) => boolean): T | null {
  return Array.from(root.querySelectorAll(`[data-noah-guide~="${part}"]`)).find(shown) ?? null;
}
/** from の次（step が -1 なら前）で、部品がある段の番号。部品が無い段は飛ばす。もう無ければ null。 */
export function noahGuideStep(from: number, step: 1 | -1, has: (part: NoahGuidePart) => boolean): number | null {
  for (let index = from + step; index >= 0 && index < NOAH_GUIDE_PARTS.length; index += step) if (has(NOAH_GUIDE_PARTS[index])) return index;
  return null;
}
