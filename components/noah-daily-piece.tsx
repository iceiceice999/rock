'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { NOAH_CHARACTERS_API, noahClosetNotice, type NoahClosetNotice } from './noah-character-view';
import { useNoahLocale } from './noah-locale';
import { loadNoahWorn } from './use-noah-worn';
import styles from './noah-daily-piece.module.css';

/** 本人が今見ている（裏の tab・先読みではない）。 */
const looking = () => typeof document !== 'undefined' && document.visibilityState === 'visible' && !(document as Document & { prerendering?: boolean }).prerendering;

async function drawToday(): Promise<NoahClosetNotice | null> {
  if (!(await loadNoahWorn(true))?.canDrawToday || !looking()) return null;
  const response = await fetch(NOAH_CHARACTERS_API, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'puzzle.draw' }),
  });
  // 同じ日の 2 回目（別の tab が先に引いた）や、失敗は、何も出さない。相棒のページの「今日のピース」は残る。
  if (response.status !== 200) return null;
  const result = await response.json() as { characterId?: unknown; name?: unknown };
  void loadNoahWorn(true);
  const names = new Map(typeof result.characterId === 'string' && typeof result.name === 'string' ? [[result.characterId, result.name]] : []);
  return noahClosetNotice('puzzle.draw', 200, result, names);
}

/**
 * その日の最初にホームを開いた時に、今日のピースを 1 回だけ自動で引き、小さい知らせで見せる（R-noah-character-03。W-noah-character-4）。
 * 引くのは、設定 NOAH_CHARACTERS が開いていて、画面を本人が見ている時だけ。1 日 1 回を守るのは入口（2 回目は 409）。
 */
export default function NoahDailyPiece() {
  const { t } = useNoahLocale();
  const [notice, setNotice] = useState<NoahClosetNotice | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    let gone = false, started = false;
    const start = () => {
      if (started || !looking()) return;
      started = true;
      drawToday().then(next => { if (!gone) setNotice(next); }, () => { /* 引けなくても、ホームは止めない。 */ });
    };
    start();
    document.addEventListener('visibilitychange', start);
    return () => { gone = true; document.removeEventListener('visibilitychange', start); };
  }, []);

  if (!notice) return null;
  const values = { ...notice.values, ...(typeof notice.values?.name === 'string' ? { name: t(notice.values.name) } : {}) };
  return <aside className={styles.note} data-noah-daily-piece="">
    <output>{t(notice.source, values)}</output>
    <Link href="/aries?from=companion" prefetch={false}>{t('パズルを見る')}</Link>
    <button type="button" onClick={() => setNotice(null)} aria-label={t('閉じる')}><span aria-hidden="true">×</span></button>
  </aside>;
}
