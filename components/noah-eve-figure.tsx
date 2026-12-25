'use client';
/**
 * 止まった Eve の絵を 1 つ出す部品（R-eve-character-02、W-eve-character-1）。
 * 絵は、ホームを歩く Eve と同じ 1 つのファイル（16 コマ × 2 段）の、立っている 1 コマ。絵が読めない時は、何も出さず、場所も空けない。
 * 本人が Eve を選ぶまで、Agent を作る画面のトラとは替えない（作業票 codex/tasks/362-eve-create-screen.md）。
 */
import { useState } from 'react';
import styles from './noah-eve-figure.module.css';

/** label が無い時は飾り（読み上げない）。同じ画面の 2 つ目からは、label を渡さない。 */
export default function NoahEveFigure({ size = 'page', label }: { size?: 'page' | 'band'; label?: string }) {
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return <span className={styles.figure} data-size={size} data-eve-figure="" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {/* oxlint-disable-next-line next/no-img-element -- 1 枚の点の絵から 1 コマだけを見せる。読めない時は、部品ごと消す。 */}
    <img src="/noah/mascots/eve-walk.png" alt="" ref={image => { if (image?.complete && image.naturalWidth === 0) setMissing(true); }} onError={() => setMissing(true)} />
  </span>;
}
