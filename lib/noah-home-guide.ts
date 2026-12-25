/**
 * ホームの「場所を見る」案内（docs/precedents/rulings/noah-home.md の R-noah-home-05）。通信も保存もしない、決まった式だけ。
 * 指す部品には data-noah-guide の印を付ける。1 段に印が 2 つある時は、前の部品が無い時だけ、後ろを指す。
 * 場所の見つけ方の考えは管理者画面 Eye の案内と同じだが、Eye のコードは読み込まない（普通のホームの荷物に、管理者用のコードを入れない）。
 */
export type NoahGuideMark = 'card' | 'genre' | 'settings' | 'results' | 'eve';
/**
 * ジャンルの列（無ければ一覧の表示設定）→ 一番上の動く表紙のカード（無ければ最初のカード）→ 成果の所 → Eve の入口。
 * 1 段目は、開いてすぐの画面に必ず見えている物にする（自動で出る時に、画面を動かさずに指すため）。
 */
export const NOAH_GUIDE_STEPS: readonly (readonly NoahGuideMark[])[] = [['genre', 'settings'], ['card'], ['results'], ['eve']];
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

/** 自動で 1 回出した印。cookie が使えない時だけ、開いている間の保存先に書く。 */
export const NOAH_GUIDE_COOKIE = 'noah_guide';
export const NOAH_GUIDE_SESSION_KEY = 'noah-guide-v1';
export type NoahGuideStore = {
  readCookie: () => string;
  writeCookie: () => void;
  session: Pick<Storage, 'getItem' | 'setItem'> | null;
};
/** 初めての人に自動で出してよいか。よい時は、その場で「出した」と書く（閉じる前に別の頁へ行っても、もう自動では出さない）。どこにも書けない時は、出さない。 */
export function noahGuideAutoOnce(store: NoahGuideStore): boolean {
  const seen = () => store.readCookie().split(';').some(part => part.trim().startsWith(`${NOAH_GUIDE_COOKIE}=`));
  try {
    if (seen()) return false;
    store.writeCookie();
    if (seen()) return true;
  } catch { /* cookie を使えない。下の保存先を見る。 */ }
  try {
    if (!store.session || store.session.getItem(NOAH_GUIDE_SESSION_KEY)) return false;
    store.session.setItem(NOAH_GUIDE_SESSION_KEY, 'seen');
    return true;
  } catch { return false; }
}

type Span = { top: number; bottom: number };
/** 箱の上端。指す物のすぐ下、入らなければすぐ上、どちらも入らなければ、指す物を隠す高さが小さい方の端。area は、頭の帯と下のボタンを除いた所。 */
export function noahGuideBoxTop(target: Span, height: number, area: Span, gap = 10): number {
  const low = Math.max(area.top, area.bottom - height), clamp = (top: number) => Math.min(low, Math.max(area.top, top));
  const covered = (top: number) => Math.max(0, Math.min(target.bottom, top + height) - Math.max(target.top, top));
  const below = clamp(target.bottom + gap), above = clamp(target.top - gap - height);
  return covered(below) <= covered(above) ? below : above;
}
