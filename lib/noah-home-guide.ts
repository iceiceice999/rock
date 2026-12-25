/**
 * ホームの「場所を見る」案内（docs/precedents/rulings/noah-home.md の R-noah-home-05）。通信も保存もしない、決まった式だけ。
 * 指す部品には data-noah-guide の印を付ける。1 段に印が 2 つある時は、前の部品が無い時だけ、後ろを指す。
 * 場所の見つけ方の考えは管理者画面 Eye の案内と同じだが、Eye のコードは読み込まない（普通のホームの荷物に、管理者用のコードを入れない）。
 */
export type NoahGuideMark = 'card' | 'genre' | 'settings' | 'results' | 'eve';
/** 上から順に: 一番上の動く表紙のカード（無ければ最初のカード）・ジャンルの列（無ければ一覧の表示設定）・成果の所・Eve の入口。 */
export const NOAH_GUIDE_STEPS: readonly (readonly NoahGuideMark[])[] = [['card'], ['genre', 'settings'], ['results'], ['eve']];
/** もう一度開く入口（/noah/help）の行き先。 */
export const NOAH_HOME_GUIDE_HREF = '/noah?guide=1';

export const NOAH_GUIDE_TEXT: Record<NoahGuideMark, string> = {
  card: 'ここを押すと、この Agent の画面へ行きます。',
  genre: 'ここを押すと、その目的の Agent の一覧へ行きます。',
  settings: 'ここを押すと、一覧の並びを選べます。',
  results: 'ここを押すと、受け取った仕事へ行きます。',
  eve: 'ここを押すと、Eve の画面へ行きます。',
};

/** その段で指す、今見えている部品と、その印。部品が無ければ null。 */
export function noahGuideTarget<T>(step: number, root: { querySelectorAll(selector: string): ArrayLike<T> }, shown: (element: T) => boolean): { mark: NoahGuideMark; element: T } | null {
  for (const mark of NOAH_GUIDE_STEPS[step] ?? []) {
    const element = Array.from(root.querySelectorAll(`[data-noah-guide="${mark}"]`)).find(shown);
    if (element !== undefined) return { mark, element };
  }
  return null;
}
/** from の次（by が -1 なら前）で、部品がある段の番号。部品が無い段は飛ばす。もう無ければ null。 */
export function noahGuideStep(from: number, by: 1 | -1, has: (step: number) => boolean): number | null {
  for (let step = from + by; step >= 0 && step < NOAH_GUIDE_STEPS.length; step += by) if (has(step)) return step;
  return null;
}
