/**
 * 昭和の画面（作業票 280 の 2.2）で止めた動画に、表紙の 1 枚目の絵を出す（docs/precedents/rulings/noah-home.md の R-noah-home-11・W-noah-home-9）。
 * 止めるかどうか（昭和の殻の中の、自分で動く飾りの動画だけ）は、components/noah-era.tsx が決める。ここは、止め方だけ。通信も保存もしない（画面の部品ではない、決まった式だけ）。
 * - 絵がもう出ている動画: 止めて、頭へ戻す（1 枚目の絵になる）。
 * - まだ絵が無く、最初の絵（poster）がある動画: すぐ止める（poster が出たままになる。動画は読ませない）。
 * - まだ絵が無く、poster も無い動画: 今止めると、何も描かれない箱になる。1 枚目が読めた所で止めて、頭へ戻す。
 */

/** 止める動画（HTMLVideoElement のうち、ここで使う所だけ）。 */
export type NoahStillVideo = {
  poster: string; readyState: number; currentTime: number; paused: boolean;
  pause(): void;
  addEventListener(type: 'loadeddata' | 'error' | 'emptied', listener: () => void): void;
  removeEventListener(type: 'loadeddata' | 'error' | 'emptied', listener: () => void): void;
};
/** 今の位置の絵が読めている（HTMLMediaElement.HAVE_CURRENT_DATA）。 */
const HAVE_CURRENT_DATA = 2;

export function createNoahStillVideos() {
  // 1 枚目を待っている動画と、その待ちをやめる関数。
  const waiting = new Map<NoahStillVideo, () => void>();
  const rewind = (video: NoahStillVideo) => {
    try { if (video.currentTime !== 0) video.currentTime = 0; } catch { /* まだ動かせない時は、今の絵のまま。 */ }
  };
  /** 動画を止めて、1 枚目の絵を出す。同じ動画に何回呼んでもよい。 */
  function hold(video: NoahStillVideo) {
    if (video.readyState >= HAVE_CURRENT_DATA) { video.pause(); rewind(video); return; }
    if (video.poster) { video.pause(); return; }
    // 動いていない動画は、止める物が無い。待っている動画は、そのまま待つ。
    if (video.paused || waiting.has(video)) return;
    const release = () => {
      waiting.delete(video);
      video.removeEventListener('loadeddata', done);
      video.removeEventListener('error', release);
      video.removeEventListener('emptied', release);
    };
    function done() { release(); video.pause(); rewind(video); }
    waiting.set(video, release);
    video.addEventListener('loadeddata', done);
    // 読めなかった・中身を外された動画は、待つのをやめる（次に動き出した時に、もう一度ここへ来る）。
    video.addEventListener('error', release);
    video.addEventListener('emptied', release);
  }
  return {
    hold,
    /** 待っている数（試験用）。 */
    waiting: () => waiting.size,
    /** 待ちを全部やめる（時代が変わった時・画面を離れる時）。動画は、そのまま動く。 */
    clear() { for (const release of waiting.values()) release(); },
  };
}
