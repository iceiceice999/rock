/**
 * Spider の見張り（作業 W-noah-eye-6）。「いつ数え直すか・いつ止めるか・帯の印に何を出すか」だけを決める。
 * DOM には触らない（数える・描く・時計・見張りは、呼ぶ側が渡す）。見張るのは画面の部品だけで、見ている人の事は受け取らない。
 */

/** 何も変わらなくても数え直す間（ミリ秒。候補）。 */
export const SPIDER_BEAT_MS = 10_000;
/** 部品が変わってから数え直すまでの間（ミリ秒。候補）。続けて変わっても、この間に 1 回だけ数える。 */
export const SPIDER_SOON_MS = 400;

/** open: 横の欄が開いている。visible: タブが表にある。still: 動きを減らす設定。 */
export type SpiderState = { open: boolean; visible: boolean; still: boolean };

export const spiderRuns = (state: SpiderState): boolean => state.open && state.visible && !state.still;

/** 帯の印。問題が 0 の時は数を出さない。動くのは、見張っている間だけ。 */
export const spiderMark = (trouble: number, running: boolean): { count: string; moving: boolean } =>
  ({ count: trouble > 0 ? String(trouble) : '', moving: running });

export type SpiderWatchParts = {
  state: () => SpiderState;
  /** 数え直して、描く。 */
  count: () => void;
  /** 動き始めた・止まった時（印の動きを変える）。 */
  changed: (running: boolean) => void;
  /** 部品の変化を見張り始める。返す関数で、見張りをやめる。 */
  observe: (onChange: () => void) => () => void;
  setTimer: (run: () => void, ms: number) => number;
  clearTimer: (id: number) => void;
};
export type SpiderWatch = {
  /** 欄・タブ・設定のどれかが変わった時に呼ぶ。何回呼んでも、時計と見張りは 1 つずつ。counted: 呼ぶ側がいま数えた。 */
  sync(counted?: boolean): void;
  running(): boolean;
  /** Eye を閉じる時。この後は、もう動かない。 */
  stop(): void;
};

export function createSpiderWatch(parts: SpiderWatchParts): SpiderWatch {
  let unobserve: (() => void) | null = null, beat: number | null = null, soon: number | null = null, ended = false;
  const drop = (id: number | null) => { if (id !== null) parts.clearTimer(id); return null; };
  function halt() {
    beat = drop(beat); soon = drop(soon);
    if (!unobserve) return;
    const off = unobserve; unobserve = null;
    off(); parts.changed(false);
  }
  function arm() { beat = drop(beat); beat = parts.setTimer(recount, SPIDER_BEAT_MS); }
  function recount() {
    soon = drop(soon);
    if (!unobserve) return;
    // 知らせの来ない閉じ方があっても、次に数える前に必ず止まる。
    if (!spiderRuns(parts.state())) { halt(); return; }
    arm();
    parts.count();
  }
  const onChange = () => { if (unobserve && soon === null) soon = parts.setTimer(recount, SPIDER_SOON_MS); };
  return {
    sync(counted = false) {
      if (ended || !spiderRuns(parts.state())) { halt(); return; }
      if (unobserve) return;
      unobserve = parts.observe(onChange);
      parts.changed(true);
      arm();
      if (!counted) parts.count();
    },
    running: () => unobserve !== null,
    stop() { ended = true; halt(); },
  };
}
